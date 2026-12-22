import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

function ensureGuildAiConfig(store, guildId) {
  if (!store.guildConfigs) store.guildConfigs = {};
  if (!store.guildConfigs[guildId]) {
    store.guildConfigs[guildId] = {};
  }
  return store.guildConfigs[guildId];
}

export function setGuildAiChannels(guildId, {
  aiChannelId,
  banLogChannelId,
  warnLogChannelId,
  softWarnLogChannelId,
  pointsLogChannelId,
  modLogChannelId,
  rulesChannelId,
  vacationChannelId,
  ticketChannelId,
} = {}) {
  const store = loadStore();
  const cfg = ensureGuildAiConfig(store, guildId);

  if (aiChannelId !== undefined) {
    cfg.aiChannelId = aiChannelId;
    store.aiChannelId = aiChannelId;
  }
  if (banLogChannelId !== undefined) cfg.banLogChannelId = banLogChannelId;
  if (warnLogChannelId !== undefined) cfg.warnLogChannelId = warnLogChannelId;
  if (softWarnLogChannelId !== undefined) cfg.softWarnLogChannelId = softWarnLogChannelId;
  if (pointsLogChannelId !== undefined) cfg.pointsLogChannelId = pointsLogChannelId;
  if (modLogChannelId !== undefined) cfg.modLogChannelId = modLogChannelId;
  if (rulesChannelId !== undefined) cfg.rulesChannelId = rulesChannelId;
  if (vacationChannelId !== undefined) cfg.vacationChannelId = vacationChannelId;
  if (ticketChannelId !== undefined) cfg.ticketChannelId = ticketChannelId;

  cfg.updatedAt = new Date().toISOString();
  saveStore(store);
  return cfg;
}

export function getAiConfig(guildId) {
  const store = loadStore();
  const cfg = store.guildConfigs?.[guildId] || {};

  // الأولوية لإعدادات السيرفر المحفوظة (من /build أو /ai set-channel)، ثم .env كـ fallback
  const aiChannelId =
    cfg.aiChannelId ||
    store.aiChannelId ||
    (process.env.AI_CHANNEL_ID && String(process.env.AI_CHANNEL_ID).trim()) ||
    null;

  const banLogChannelId =
    cfg.banLogChannelId ||
    (process.env.AI_BAN_LOG_CHANNEL_ID &&
      String(process.env.AI_BAN_LOG_CHANNEL_ID).trim()) ||
    (process.env.BAN_LOG_CHANNEL_ID &&
      String(process.env.BAN_LOG_CHANNEL_ID).trim()) ||
    null;

  const warnLogChannelId =
    cfg.warnLogChannelId ||
    (process.env.AI_WARN_LOG_CHANNEL_ID &&
      String(process.env.AI_WARN_LOG_CHANNEL_ID).trim()) ||
    (process.env.WARN_LOG_CHANNEL_ID &&
      String(process.env.WARN_LOG_CHANNEL_ID).trim()) ||
    null;

  const softWarnLogChannelId =
    cfg.softWarnLogChannelId ||
    (process.env.AI_SOFT_WARN_LOG_CHANNEL_ID &&
      String(process.env.AI_SOFT_WARN_LOG_CHANNEL_ID).trim()) ||
    (process.env.SOFT_WARN_LOG_CHANNEL_ID &&
      String(process.env.SOFT_WARN_LOG_CHANNEL_ID).trim()) ||
    null;

  const allowedRoleIds = new Set(
    Array.isArray(cfg.allowedRoleIds) ? cfg.allowedRoleIds : []
  );
  if (process.env.AI_ADMIN_ROLE_ID) {
    for (const id of String(process.env.AI_ADMIN_ROLE_ID)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)) {
      allowedRoleIds.add(id);
    }
  }

  const allowedUserIds = new Set(
    Array.isArray(cfg.allowedUserIds) ? cfg.allowedUserIds : []
  );
  if (process.env.AI_ADMIN_USER_IDS) {
    for (const id of String(process.env.AI_ADMIN_USER_IDS)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)) {
      allowedUserIds.add(id);
    }
  }

  return {
    aiChannelId,
    banLogChannelId,
    warnLogChannelId,
    softWarnLogChannelId,
    pointsLogChannelId:
      cfg.pointsLogChannelId ||
      (process.env.POINTS_LOG_CHANNEL_ID &&
        String(process.env.POINTS_LOG_CHANNEL_ID).trim()) ||
      null,
    modLogChannelId:
      cfg.modLogChannelId ||
      (process.env.MOD_LOG_CHANNEL_ID &&
        String(process.env.MOD_LOG_CHANNEL_ID).trim()) ||
      null,
    allowedRoleIds,
    allowedUserIds,
  };
}

export function canUseAiModeration(member, guildId) {
  if (!member) return false;
  if (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.BanMembers)
  ) {
    return true;
  }

  const { allowedRoleIds, allowedUserIds } = getAiConfig(guildId);
  if (allowedUserIds.has(member.id)) return true;
  if (member.roles?.cache?.some((r) => allowedRoleIds.has(r.id))) return true;

  return false;
}

export const data = new SlashCommandBuilder()
  .setName('ai')
  .setDescription('إعدادات شات الذكاء الاصطناعي وصلاحيات الإدارة واللوجات')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sub) =>
    sub
      .setName('set-channel')
      .setDescription('تحديد روم شات AI التلقائي')
      .addChannelOption((opt) =>
        opt
          .setName('channel')
          .setDescription('الروم المخصص لشات AI')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('set-logs')
      .setDescription('تحديد رومات لوج البان والتحذيرات والسوفت وورن لشات AI')
      .addChannelOption((opt) =>
        opt
          .setName('ban-log')
          .setDescription('روم لوج البان')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(false)
      )
      .addChannelOption((opt) =>
        opt
          .setName('warn-log')
          .setDescription('روم لوج التحذيرات')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(false)
      )
      .addChannelOption((opt) =>
        opt
          .setName('soft-warn-log')
          .setDescription('روم لوج السوفت وورن')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(false)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('allow-user')
      .setDescription('إضافة أو إزالة شخص مسموح له بتنفيذ البان والتحذيرات من شات AI')
      .addUserOption((opt) =>
        opt.setName('user').setDescription('العضو المحدد').setRequired(true)
      )
      .addStringOption((opt) =>
        opt
          .setName('mode')
          .setDescription('إضافة أو إزالة')
          .addChoices(
            { name: 'إضافة (allow)', value: 'add' },
            { name: 'إزالة (remove)', value: 'remove' }
          )
          .setRequired(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('allow-role')
      .setDescription('إضافة أو إزالة رتبة مسموح لها بتنفيذ البان والتحذيرات من شات AI')
      .addRoleOption((opt) =>
        opt.setName('role').setDescription('الرتبة المحددة').setRequired(true)
      )
      .addStringOption((opt) =>
        opt
          .setName('mode')
          .setDescription('إضافة أو إزالة')
          .addChoices(
            { name: 'إضافة (allow)', value: 'add' },
            { name: 'إزالة (remove)', value: 'remove' }
          )
          .setRequired(true)
      )
  )
  .addSubcommand((sub) =>
    sub.setName('disable').setDescription('إيقاف روم شات AI التلقائي')
  )
  .addSubcommand((sub) =>
    sub.setName('clear').setDescription('مسح سجل المحادثة الحالي في شات AI')
  )
  .addSubcommand((sub) =>
    sub.setName('reset').setDescription('إعادة ضبط ذاكرة المحادثة في هذا الروم')
  );

export async function execute(interaction) {
  if (!interaction.guildId) {
    return interaction.reply({
      content: '❌ هذا الأمر يعمل داخل السيرفر فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const sub = interaction.options.getSubcommand();
  const store = loadStore() || {};
  const cfg = ensureGuildAiConfig(store, interaction.guildId);

  if (sub === 'set-channel') {
    const channel = interaction.options.getChannel('channel', true);
    cfg.aiChannelId = channel.id;
    cfg.updatedAt = new Date().toISOString();
    store.aiChannelId = channel.id;
    saveStore(store);

    return interaction.reply({
      content: `✅ تم تعيين ${channel} كروم شات AI.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'set-logs') {
    const banLog = interaction.options.getChannel('ban-log');
    const warnLog = interaction.options.getChannel('warn-log');
    const softWarnLog = interaction.options.getChannel('soft-warn-log');

    if (!banLog && !warnLog && !softWarnLog) {
      return interaction.reply({
        content: '⚠️ اختر على الأقل روم لوج البان أو التحذيرات أو السوفت وورن.',
        flags: MessageFlags.Ephemeral,
      });
    }

    if (banLog) cfg.banLogChannelId = banLog.id;
    if (warnLog) cfg.warnLogChannelId = warnLog.id;
    if (softWarnLog) cfg.softWarnLogChannelId = softWarnLog.id;
    cfg.updatedAt = new Date().toISOString();
    saveStore(store);

    const parts = [];
    if (banLog) parts.push(`• لوج البان: ${banLog}`);
    if (warnLog) parts.push(`• لوج التحذيرات: ${warnLog}`);
    if (softWarnLog) parts.push(`• لوج السوفت وورن: ${softWarnLog}`);

    return interaction.reply({
      content: `✅ تم تحديث رومات اللوج بنجاح:\n${parts.join('\n')}`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'allow-user') {
    const user = interaction.options.getUser('user', true);
    const mode = interaction.options.getString('mode', true);
    const list = new Set(Array.isArray(cfg.allowedUserIds) ? cfg.allowedUserIds : []);

    if (mode === 'add') list.add(user.id);
    else list.delete(user.id);

    cfg.allowedUserIds = [...list];
    cfg.updatedAt = new Date().toISOString();
    saveStore(store);

    return interaction.reply({
      content:
        mode === 'add'
          ? `✅ تم السماح لـ <@${user.id}> بتنفيذ البان والتحذيرات والسوفت وورن من شات AI.`
          : `🗑️ تم إزالة <@${user.id}> من قائمة المسموح لهم بتنفيذ الإجراءات من شات AI.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'allow-role') {
    const role = interaction.options.getRole('role', true);
    const mode = interaction.options.getString('mode', true);
    const list = new Set(Array.isArray(cfg.allowedRoleIds) ? cfg.allowedRoleIds : []);

    if (mode === 'add') list.add(role.id);
    else list.delete(role.id);

    cfg.allowedRoleIds = [...list];
    cfg.updatedAt = new Date().toISOString();
    saveStore(store);

    return interaction.reply({
      content:
        mode === 'add'
          ? `✅ تم السماح لرتبة ${role} بتنفيذ البان والتحذيرات والسوفت وورن من شات AI.`
          : `🗑️ تم إزالة رتبة ${role} من قائمة المسموح لهم بتنفيذ الإجراءات من شات AI.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'disable') {
    cfg.aiChannelId = null;
    cfg.updatedAt = new Date().toISOString();
    store.aiChannelId = null;
    saveStore(store);

    return interaction.reply({
      content: '🔕 تم إيقاف روم شات AI التلقائي.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'clear' || sub === 'reset') {
    const historyKey = `${interaction.guildId}:${interaction.channelId}`;
    const aiService = interaction.client?.ai;

    if (aiService) {
      if (typeof aiService.clearHistory === 'function') {
        aiService.clearHistory(historyKey);
      } else if (typeof aiService.resetHistory === 'function') {
        aiService.resetHistory(historyKey);
      } else if (aiService.histories instanceof Map) {
        aiService.histories.delete(historyKey);
        aiService.histories.delete(interaction.channelId);
      }
    }

    let clearedStore = false;
    for (const bucketKey of ['aiHistories', 'aiConversations']) {
      const bucket = store[bucketKey];
      if (!bucket || typeof bucket !== 'object') continue;
      for (const key of [historyKey, interaction.channelId]) {
        if (Object.prototype.hasOwnProperty.call(bucket, key)) {
          delete bucket[key];
          clearedStore = true;
        }
      }
    }
    if (clearedStore) {
      saveStore(store);
    }

    return interaction.reply({
      content: '🧹 تم مسح سجل المحادثة في هذا الروم.',
      flags: MessageFlags.Ephemeral,
    });
  }
}
