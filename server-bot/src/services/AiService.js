import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const MAX_HISTORY_TURNS = 4;
const MAX_RETRIES = 1;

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
      this._client = new GoogleGenAI({
        apiKey,
        httpOptions: {
          timeout: 60000,
        },
      });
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

  async _createInteractionWithRetry(ai, payload) {
    let lastErr;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      try {
        return await ai.interactions.create(payload);
      } catch (err) {
        lastErr = err;
        if (!isTimeoutOrNetworkError(err) || attempt === MAX_RETRIES) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    throw lastErr;
  }

  async ask(key, userMessage, username = 'مستخدم', options = {}) {
    const ai = this._getClient();
    const canModerate = Boolean(options.canModerate);
    const history = this._getHistory(key);

    const systemPrompt = canModerate
      ? 'أجب بالعربية فقط بإيجاز ووضوح. إذا طلب المستخدم عمل بان أو تحذير أو سوفت وورن لعضو، أضف في النهاية سطراً واحداً فقط: [MOD_ACTION:{"type":"ban|warn|soft_warn","target":"العضو","reason":"السبب"}]'
      : 'أجب بالعربية فقط بإيجاز ووضوح. لا تضع أي [MOD_ACTION:...]. إذا طلب المستخدم بان أو تحذير أو سوفت وورن، اعتذر بلطف بالعربية فقط.';

    const recentHistory = history.slice(-(MAX_HISTORY_TURNS * 2));
    const transcriptText = recentHistory
      .map((item) => `${item.role === 'user' ? 'المستخدم' : 'المساعد'}: ${item.text}`)
      .join('\n');

    const composedInput = transcriptText
      ? `${transcriptText}\n[${username}]: ${userMessage}`
      : `[${username}]: ${userMessage}`;

    const interaction = await this._createInteractionWithRetry(ai, {
      model: DEFAULT_MODEL,
      system_instruction: systemPrompt,
      input: composedInput,
    });

    const outputsList = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
    const lastOutputText = outputsList.length
      ? outputsList[outputsList.length - 1]?.text || ''
      : '';

    const rawText =
      (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) ||
      lastOutputText.trim() ||
      outputsList
        .map((out) => out?.text || '')
        .join('')
        .trim() ||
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

    history.push(
      {
        role: 'user',
        text: userMessage,
      },
      {
        role: 'model',
        text: cleanReply || rawText,
      }
    );

    if (history.length > MAX_HISTORY_TURNS * 2) {
      history.splice(0, history.length - MAX_HISTORY_TURNS * 2);
    }

    return {
      reply: cleanReply || 'تم تنفيذ الطلب بنجاح.',
      modAction,
    };
  }
}
