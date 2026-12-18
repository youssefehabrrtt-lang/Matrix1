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

export function getAiConfig(guildId) {
  const store = loadStore();
  const cfg = store.guildConfigs?.[guildId] || {};

  const aiChannelId =
    (process.env.AI_CHANNEL_ID && String(process.env.AI_CHANNEL_ID).trim()) ||
    cfg.aiChannelId ||
    store.aiChannelId ||
    null;

  const banLogChannelId =
    (process.env.AI_BAN_LOG_CHANNEL_ID &&
      String(process.env.AI_BAN_LOG_CHANNEL_ID).trim()) ||
    cfg.banLogChannelId ||
    null;

  const warnLogChannelId =
    (process.env.AI_WARN_LOG_CHANNEL_ID &&
      String(process.env.AI_WARN_LOG_CHANNEL_ID).trim()) ||
    cfg.warnLogChannelId ||
    null;

  const softWarnLogChannelId =
    (process.env.AI_SOFT_WARN_LOG_CHANNEL_ID &&
      String(process.env.AI_SOFT_WARN_LOG_CHANNEL_ID).trim()) ||
    cfg.softWarnLogChannelId ||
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
        opt
          .setName('user')
          .setDescription('العضو المحدد')
          .setRequired(true)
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
        opt
          .setName('role')
          .setDescription('الرتبة المحددة')
          .setRequired(true)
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
      .setName('disable')
      .setDescription('إيقاف روم شات AI التلقائي')
  )
  .addSubcommand((sub) =>
    sub
      .setName('clear')
      .setDescription('مسح سجل المحادثة الحالي في شات AI')
  );

export async function execute(interaction) {
  const sub = interaction.options.getSubcommand();
  const store = loadStore();
  const cfg = ensureGuildAiConfig(store, interaction.guildId);

  if (sub === 'set-channel') {
    const channel = interaction.options.getChannel('channel', true);
    cfg.aiChannelId = channel.id;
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

    if (mode === 'add') {
      list.add(user.id);
    } else {
      list.delete(user.id);
    }

    cfg.allowedUserIds = [...list];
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

    if (mode === 'add') {
      list.add(role.id);
    } else {
      list.delete(role.id);
    }

    cfg.allowedRoleIds = [...list];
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
    store.aiChannelId = null;
    saveStore(store);

    return interaction.reply({
      content: '🔕 تم إيقاف روم شات AI التلقائي.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'clear') {
    const historyKey = `${interaction.guildId}:${interaction.channelId}`;
    interaction.client.ai?.clearHistory(historyKey);

    return interaction.reply({
      content: '🧹 تم مسح سجل المحادثة في هذا الروم.',
      flags: MessageFlags.Ephemeral,
    });
  }
}
