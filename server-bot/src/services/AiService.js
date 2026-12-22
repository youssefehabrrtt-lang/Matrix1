import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const REQUEST_TIMEOUT_MS = 12000;
const MAX_HISTORY_TURNS = 4;
const MAX_RETRIES = 1;
const CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 ساعة

function isTransientError(err) {
  const status = Number(err?.status || err?.statusCode || 0);
  if ([429, 500, 502, 503, 504].includes(status)) return true;

  const name = String(err?.name || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    name.includes('Timeout') ||
    name.includes('Abort') ||
    /429|503|unavailable|high demand|timed out|timeout|aborted|fetch failed|econnreset|etimedout|network/.test(
      msg
    )
  );
}

function normalizeCacheKey(text, canModerate) {
  return `${canModerate ? 'mod' : 'std'}:${String(text || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')}`;
}

export class AiService {
  constructor() {
    this.histories = new Map();
    this.cache = new Map();
    this._client = null;
    this._cachedKey = null;
  }

  getApiKey() {
    return (
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      process.env.AI_API_KEY ||
      null
    );
  }

  hasFallbackConfig() {
    return Boolean(
      process.env.FALLBACK_API_KEY &&
        process.env.FALLBACK_BASE_URL &&
        process.env.FALLBACK_MODEL
    );
  }

  isConfigured() {
    return Boolean(this.getApiKey() || this.hasFallbackConfig());
  }

  _getClient() {
    const apiKey = this.getApiKey();
    if (!apiKey) return null;

    if (!this._client || this._cachedKey !== apiKey) {
      this._client = new GoogleGenAI({ apiKey });
      this._cachedKey = apiKey;
    }
    return this._client;
  }

  clearHistory(key) {
    this.histories.delete(key);
  }

  _getHistory(key) {
    if (!this.histories.has(key)) {
      this.histories.set(key, []);
    }
    return this.histories.get(key);
  }

  _getCached(key) {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value;
  }

  _setCached(key, value) {
    if (this.cache.size > 500) {
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }
    this.cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  }

  _buildSystemPrompt(canModerate) {
    return canModerate
      ? 'أجب بالعربية فقط بإيجاز ووضوح وسرعة. إذا طلب المستخدم عمل بان أو تحذير أو سوفت وورن لعضو، أضف في النهاية سطراً واحداً فقط: [MOD_ACTION:{"type":"ban|warn|soft_warn","target":"العضو","reason":"السبب"}]'
      : 'أجب بالعربية فقط بإيجاز ووضوح وسرعة. لا تضع أي [MOD_ACTION:...]. إذا طلب المستخدم بان أو تحذير أو سوفت وورن، اعتذر بلطف بالعربية فقط.';
  }

  async _generateGemini(ai, contents, systemInstruction) {
    let lastErr;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      const startedAt = Date.now();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        const response = await ai.models.generateContent({
          model: DEFAULT_MODEL,
          contents,
          config: {
            systemInstruction,
            maxOutputTokens: 450,
            abortSignal: controller.signal,
          },
        });
        console.log(`[AI TIMING gemini]: ${Date.now() - startedAt}ms (attempt ${attempt + 1})`);
        return String(response?.text || '').trim();
      } catch (err) {
        lastErr = err;
        console.warn(`[AI GEMINI ATTEMPT ${attempt + 1} FAILED]:`, err?.status || err?.message);
        if (!isTransientError(err) || attempt === MAX_RETRIES) throw err;
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      } finally {
        clearTimeout(timeoutId);
      }
    }
    throw lastErr;
  }

  async _generateFallback(promptText, systemInstruction) {
    if (!this.hasFallbackConfig()) return null;

    const apiKey = process.env.FALLBACK_API_KEY;
    const baseUrl = process.env.FALLBACK_BASE_URL;
    const model = process.env.FALLBACK_MODEL;

    const startedAt = Date.now();
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: 450,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: promptText },
        ],
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!res.ok) {
      throw new Error(`Fallback HTTP ${res.status}`);
    }
    const data = await res.json();
    console.log(`[AI TIMING fallback]: ${Date.now() - startedAt}ms`);
    return String(data?.choices?.[0]?.message?.content || '').trim();
  }

  async ask(key, userMessage, username = 'مستخدم', options = {}) {
    const canModerate = Boolean(options.canModerate);
    const systemPrompt = this._buildSystemPrompt(canModerate);
    const history = this._getHistory(key);
    const wasEmptyHistory = history.length === 0;

    const cacheKey = normalizeCacheKey(userMessage, canModerate);
    const cached = wasEmptyHistory ? this._getCached(cacheKey) : null;
    if (cached) {
      return { reply: cached, modAction: null };
    }

    const recent = history.slice(-(MAX_HISTORY_TURNS * 2));
    const transcript = recent
      .map((item) => `${item.role === 'user' ? 'المستخدم' : 'المساعد'}: ${item.text}`)
      .join('\n');

    const promptText = transcript
      ? `${transcript}\n[${username}]: ${userMessage}`
      : `[${username}]: ${userMessage}`;

    const ai = this._getClient();
    let rawText = '';

    try {
      if (!ai) throw new Error('No Gemini key');
      rawText = await this._generateGemini(ai, promptText, systemPrompt);
    } catch (err) {
      const fallbackText = await this._generateFallback(promptText, systemPrompt).catch(() => null);
      if (!fallbackText) throw err;
      rawText = fallbackText;
    }

    rawText = rawText || 'لم أتمكن من صياغة رد مناسب في هذه اللحظة.';

    let modAction = null;
    const actionMatch = rawText.match(/\[MOD_ACTION:(\{[\s\S]*?\})\]/);
    let cleanReply = rawText;

    if (actionMatch) {
      cleanReply = rawText.replace(actionMatch[0], '').trim();
      if (canModerate) {
        try {
          const parsed = JSON.parse(actionMatch[1]);
          if (parsed && ['ban', 'warn', 'soft_warn'].includes(parsed.type) && parsed.target) {
            modAction = {
              type: parsed.type,
              target: String(parsed.target).trim(),
              reason: String(parsed.reason || 'لم يُذكر سبب').trim(),
            };
          }
        } catch {
          modAction = null;
        }
      }
    }

    const finalReply = cleanReply || 'تم تنفيذ الطلب بنجاح.';

    history.push({ role: 'user', text: userMessage }, { role: 'model', text: finalReply });
    if (history.length > MAX_HISTORY_TURNS * 2) {
      history.splice(0, history.length - MAX_HISTORY_TURNS * 2);
    }

    if (wasEmptyHistory && !modAction) {
      this._setCached(cacheKey, finalReply);
    }

    return { reply: finalReply, modAction };
  }
}
