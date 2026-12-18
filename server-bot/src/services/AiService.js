import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const REQUEST_TIMEOUT_MS = 15000;
const MAX_HISTORY_TURNS = 4;
const MAX_RETRIES = 2;

function isTransientError(err) {
  const status = Number(err?.status || err?.statusCode || 0);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }

  const name = String(err?.name || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    name.includes('Timeout') ||
    name.includes('Abort') ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('network')
  );
}

export class AiService {
  constructor() {
    this.histories = new Map();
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

  isConfigured() {
    return Boolean(this.getApiKey());
  }

  _getClient() {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new Error('لم يتم ضبط مفتاح GEMINI_API_KEY في متغيرات البيئة.');
    }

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

  _buildSystemPrompt(canModerate) {
    return canModerate
      ? 'أجب بالعربية فقط بإيجاز ووضوح وسرعة. إذا طلب المستخدم عمل بان أو تحذير أو سوفت وورن لعضو، أضف في النهاية سطراً واحداً فقط: [MOD_ACTION:{"type":"ban|warn|soft_warn","target":"العضو","reason":"السبب"}]'
      : 'أجب بالعربية فقط بإيجاز ووضوح وسرعة. لا تضع أي [MOD_ACTION:...]. إذا طلب المستخدم بان أو تحذير أو سوفت وورن، اعتذر بلطف بالعربية فقط.';
  }

  async _generateWithRetry(ai, contents, systemInstruction) {
    const payload = {
      model: DEFAULT_MODEL,
      contents,
      config: {
        systemInstruction,
        maxOutputTokens: 700,
      },
    };

    let lastErr;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      const startedAt = Date.now();
      try {
        const response = await ai.models.generateContent(payload, {
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        console.log(`[AI TIMING generateContent]: ${Date.now() - startedAt}ms (attempt ${attempt + 1})`);
        return response;
      } catch (err) {
        lastErr = err;
        console.warn(
          `[AI ATTEMPT ${attempt + 1} FAILED in ${Date.now() - startedAt}ms]:`,
          err?.status || err?.name || err?.message
        );
        if (!isTransientError(err) || attempt === MAX_RETRIES) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
    throw lastErr;
  }

  async ask(key, userMessage, username = 'مستخدم', options = {}) {
    const ai = this._getClient();
    const canModerate = Boolean(options.canModerate);
    const systemPrompt = this._buildSystemPrompt(canModerate);
    const history = this._getHistory(key);

    const recent = history.slice(-(MAX_HISTORY_TURNS * 2));
    const transcript = recent
      .map((item) => `${item.role === 'user' ? 'المستخدم' : 'المساعد'}: ${item.text}`)
      .join('\n');

    const promptText = transcript
      ? `${transcript}\n[${username}]: ${userMessage}`
      : `[${username}]: ${userMessage}`;

    const response = await this._generateWithRetry(ai, promptText, systemPrompt);

    const rawText =
      String(response?.text || '').trim() ||
      'لم أتمكن من صياغة رد مناسب في هذه اللحظة.';

    let modAction = null;
    let cleanReply = rawText;

    const actionMatch = rawText.match(/\[MOD_ACTION:(\{[\s\S]*?\})\]/);
    if (actionMatch && canModerate) {
      try {
        const parsed = JSON.parse(actionMatch[1]);
        if (
          parsed &&
          ['ban', 'warn', 'soft_warn'].includes(parsed.type) &&
          parsed.target
        ) {
          modAction = {
            type: parsed.type,
            target: String(parsed.target).trim(),
            reason: String(parsed.reason || 'لم يُذكر سبب').trim(),
          };
        }
      } catch {
        modAction = null;
      }
      cleanReply = rawText.replace(actionMatch[0], '').trim();
    }

    const finalReply = cleanReply || 'تم تنفيذ الطلب بنجاح.';

    history.push(
      { role: 'user', text: userMessage },
      { role: 'model', text: finalReply }
    );
    if (history.length > MAX_HISTORY_TURNS * 2) {
      history.splice(0, history.length - MAX_HISTORY_TURNS * 2);
    }

    return {
      reply: finalReply,
      modAction,
    };
  }
}
