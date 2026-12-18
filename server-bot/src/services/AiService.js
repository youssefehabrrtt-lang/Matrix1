import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const MAX_HISTORY_TURNS = 10;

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

  /**
   * يرجع كائن:
   * {
   *   reply: string,
   *   modAction: { type: 'ban' | 'warn' | 'soft_warn', target: string, reason: string } | null
   * }
   */
  async ask(key, userMessage, username = 'مستخدم', options = {}) {
    const ai = this._getClient();
    const canModerate = Boolean(options.canModerate);
    const history = this._getHistory(key);

    const systemPrompt = [
      'أنت مساعد ذكاء اصطناعي داخل سيرفر ديسكورد. التزم دائماً بالرد باللغة العربية فقط مهما كانت لغة سؤال المستخدم أو الكلمات التي يكتبها. اجعل أسلوبك واضحاً، ودوداً، منظماً، ومباشراً دون تكلف أو إطالة مملة.',
      canModerate
        ? [
            'المستخدم الحالي يملك صلاحية تنفيذ إجراءات إدارية في السيرفر.',
            'إذا طلب المستخدم بوضوح عمل بان (حظر/ban) أو تحذير (warn) أو سوفت وورن (soft warn / تحذير خفيف / تحذير شفوي) لشخص معين، أضف في نهاية ردك سطراً واحداً فقط بالصيغة التالية حرفياً بدون أقواس إضافية:',
            '[MOD_ACTION:{"type":"ban|warn|soft_warn","target":"معرف أو منشن أو اسم العضو","reason":"السبب"}]',
            'إذا لم يطلب إجراءً إدارياً، فلا تضع [MOD_ACTION:...]. اجعل نص الرد العربي طبيعياً وواضحاً.',
          ].join('\n')
        : 'المستخدم الحالي لا يملك صلاحية تنفيذ أوامر إدارية (بان أو تحذير أو سوفت وورن). إذا طلب ذلك، اعتذر له بلطف وبالعربية فقط ولا تضع أي [MOD_ACTION:...].',
    ].join('\n\n');

    const transcriptText = history
      .map((item) => `${item.role === 'user' ? 'المستخدم' : 'المساعد'}: ${item.text}`)
      .join('\n');

    const composedInput = transcriptText
      ? `سجل المحادثة السابق:\n${transcriptText}\n\nالرسالة الحالية من [${username}]: ${userMessage}`
      : `[${username}]: ${userMessage}`;

    const interaction = await ai.interactions.create({
      model: DEFAULT_MODEL,
      systemInstruction: systemPrompt,
      input: composedInput,
    });

    const rawText =
      (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) ||
      (Array.isArray(interaction?.outputs)
        ? interaction.outputs
            .map((out) => out?.text || '')
            .join('')
            .trim()
        : '') ||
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
        text: `[${username}]: ${userMessage}`,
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
