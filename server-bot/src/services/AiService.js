import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const REQUEST_TIMEOUT_MS = 25000;
const MAX_HISTORY_TURNS = 4;

function isTimeoutOrNetworkError(err) {
  const name = String(err?.name || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    name.includes('Timeout') ||
    name.includes('Abort') ||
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

    try {
      return await ai.models.generateContent(payload, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      if (!isTimeoutOrNetworkError(err)) {
        throw err;
      }
      console.warn('[AI RETRY generateContent]:', err.message);
      return await ai.models.generateContent(payload, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    }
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

    const startedAt = Date.now();
    const response = await this._generateWithRetry(ai, promptText, systemPrompt);
    console.log(`[AI TIMING generateContent]: ${Date.now() - startedAt}ms`);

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
