import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const INTERACTION_TIMEOUT_MS = 15000;
const FALLBACK_TIMEOUT_MS = 25000;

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
    this.lastInteractionIds = new Map();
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
    this.lastInteractionIds.delete(key);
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
      ? 'أجب بالعربية فقط بإيجاز ووضوح. إذا طلب المستخدم عمل بان أو تحذير أو سوفت وورن لعضو، أضف في النهاية سطراً واحداً فقط: [MOD_ACTION:{"type":"ban|warn|soft_warn","target":"العضو","reason":"السبب"}]'
      : 'أجب بالعربية فقط بإيجاز ووضوح. لا تضع أي [MOD_ACTION:...]. إذا طلب المستخدم بان أو تحذير أو سوفت وورن، اعتذر بلطف بالعربية فقط.';
  }

  async _askViaInteractions(ai, { key, userMessage, username, systemPrompt }) {
    const previousInteractionId = this.lastInteractionIds.get(key) || undefined;
    const startedAt = Date.now();

    const interaction = await ai.interactions.create(
      {
        model: DEFAULT_MODEL,
        system_instruction: systemPrompt,
        input: `[${username}]: ${userMessage}`,
        ...(previousInteractionId
          ? { previous_interaction_id: previousInteractionId }
          : {}),
      },
      {
        signal: AbortSignal.timeout(INTERACTION_TIMEOUT_MS),
      }
    );

    console.log(`[AI TIMING interactions]: ${Date.now() - startedAt}ms`);

    if (interaction?.id) {
      this.lastInteractionIds.set(key, interaction.id);
    }

    const outputsList = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
    const lastOutputText = outputsList.length
      ? outputsList[outputsList.length - 1]?.text || ''
      : '';

    return (
      (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) ||
      lastOutputText.trim() ||
      outputsList
        .map((out) => out?.text || '')
        .join('')
        .trim() ||
      ''
    );
  }

  async _askViaGenerateContent(ai, { key, userMessage, username, systemPrompt }) {
    const history = this._getHistory(key);
    const recent = history.slice(-6);
    const transcript = recent
      .map((item) => `${item.role === 'user' ? 'المستخدم' : 'المساعد'}: ${item.text}`)
      .join('\n');

    const promptText = transcript
      ? `${transcript}\n[${username}]: ${userMessage}`
      : `[${username}]: ${userMessage}`;

    const startedAt = Date.now();
    const response = await ai.models.generateContent(
      {
        model: DEFAULT_MODEL,
        contents: promptText,
        config: {
          systemInstruction: systemPrompt,
        },
      },
      {
        signal: AbortSignal.timeout(FALLBACK_TIMEOUT_MS),
      }
    );

    console.log(`[AI TIMING generateContent fallback]: ${Date.now() - startedAt}ms`);

    const text = String(response?.text || '').trim();
    if (text) {
      history.push({ role: 'user', text: userMessage }, { role: 'model', text });
      if (history.length > 8) history.splice(0, history.length - 8);
    }

    return text;
  }

  async ask(key, userMessage, username = 'مستخدم', options = {}) {
    const ai = this._getClient();
    const canModerate = Boolean(options.canModerate);
    const systemPrompt = this._buildSystemPrompt(canModerate);

    let rawText = '';
    try {
      rawText = await this._askViaInteractions(ai, {
        key,
        userMessage,
        username,
        systemPrompt,
      });
    } catch (err) {
      if (!isTimeoutOrNetworkError(err)) {
        throw err;
      }
      console.warn('[AI INTERACTIONS TIMEOUT -> FALLBACK generateContent]:', err.message);
      rawText = await this._askViaGenerateContent(ai, {
        key,
        userMessage,
        username,
        systemPrompt,
      });
    }

    if (!rawText) {
      rawText = 'لم أتمكن من صياغة رد مناسب في هذه اللحظة.';
    }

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

    return {
      reply: cleanReply || 'تم تنفيذ الطلب بنجاح.',
      modAction,
    };
  }
}
