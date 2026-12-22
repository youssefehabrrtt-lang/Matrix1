import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { SoftWarningService } from '../services/softWarningService.js';
import { loadStore } from '../services/store.js';
import { getLogChannelId } from './build.js';

const PURPLE_ACCENT = 0x8b5cf6;

export const data = new SlashCommandBuilder()
  .setName('softwarn')
  .setDescription('إدارة الإنذارات الخفيفة (Soft Warn)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .addSubcommand((s) =>
    s
      .setName('add')
      .setDescription('إعطاء سوفت وورن لعضو')
      .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('السبب').setRequired(false))
  )
  .addSubcommand((s) =>
    s
      .setName('list')
      .setDescription('عرض سوفت وورن عضو')
      .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
  )
  .addSubcommand((s) =>
    s
      .setName('clear')
      .setDescription('مسح سوفت وورن عضو')
      .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
  );

async function sendSoftWarnLog(guild, type, payload) {
  if (!guild) return;
  const store = loadStore() || {};
  const channelId = getLogChannelId(store, guild.id, type);
  if (!channelId) return;

  const channel =
    guild.channels.cache.get(channelId) ||
    (await guild.channels.fetch(channelId).catch(() => null));
  if (!channel || !channel.isTextBased()) return;

  const embed = new EmbedBuilder()
    .setColor(payload.color ?? 0xf39c12)
    .setDescription(payload.lines.join('\n'))
    .setTimestamp();

  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);

  await channel.send({ embeds: [embed] }).catch(() => null);
}

export async function execute(interaction) {
  if (!interaction.guildId || !interaction.guild) {
    return interaction.reply({
      content: '❌ هذا الأمر يعمل داخل السيرفر فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const sub = interaction.options.getSubcommand();
  const targetUser = interaction.options.getUser('user', true);
  const service =
    interaction.client.softWarnings ||
    new SoftWarningService({ warningService: interaction.client.warnings });

  if (sub === 'add') {
    const reason = interaction.options.getString('reason') || 'مخالفة قواعد السيرفر';
    const res = await service.issueSoftWarning({
      client: interaction.client,
      guild: interaction.guild,
      targetUser,
      moderator: interaction.user,
      reason,
    });

    await sendSoftWarnLog(interaction.guild, 'softwarn', {
      color: res.escalated ? 0xe74c3c : 0xf39c12,
      lines: [
        res.escalated ? '# ⚡ تصعيد سوفت وورن إلى تحذير رسمي' : '# ⚠️ لوج السوفت وورن',
        '',
        `## العضو: <@${targetUser.id}> (${targetUser.tag || targetUser.id})`,
        `• **العدد:** ${res.count}/${res.threshold}`,
        `• **السبب:** ${reason}`,
        `• **بواسطة:** <@${interaction.user.id}>`,
        `• **إشعار الخاص:** ${res.dmSent ? 'تم' : 'لم يتم'}`,
      ],
    });

    if (res.escalated) {
      await sendSoftWarnLog(interaction.guild, 'warn', {
        color: 0xe74c3c,
        lines: [
          '# 🚨 لوج التحذيرات (تصعيد تلقائي)',
          '',
          `## العضو: <@${targetUser.id}> (${targetUser.tag || targetUser.id})`,
          `• **المصدر:** تصعيد من السوفت وورن (${res.count}/${res.threshold})`,
          `• **السبب:** ${reason}`,
          `• **بواسطة:** <@${interaction.user.id}>`,
        ],
      });
    }

    return interaction.reply({
      content: res.escalated
        ? `⚡ تم تسجيل السوفت وورن وتصعيد ${targetUser} تلقائياً إلى تحذير رسمي.`
        : `✅ تم إعطاء سوفت وورن لـ ${targetUser} (${res.count}/${res.threshold})${res.dmSent ? ' وتم إشعاره بالخاص.' : '.'}`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'list') {
    const list = service.listWarnings(interaction.guildId, targetUser.id);
    const lines = list.length
      ? list.map((w, i) => `**${i + 1}.** ${w.reason} — <@${w.moderatorId}>`)
      : ['لا يوجد سوفت وورن مسجل.'];

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(PURPLE_ACCENT)
          .setDescription(`# 📋 سجل السوفت وورن\n## <@${targetUser.id}>\n${lines.join('\n')}`),
      ],
      flags: MessageFlags.Ephemeral,
    });
  }

  const removed = service.clearWarnings(interaction.guildId, targetUser.id);

  await sendSoftWarnLog(interaction.guild, 'softwarn', {
    color: 0x2ecc71,
    lines: [
      '# 🧹 مسح سجل السوفت وورن',
      '',
      `## العضو: <@${targetUser.id}> (${targetUser.tag || targetUser.id})`,
      `• **عدد السجلات المحذوفة:** ${removed}`,
      `• **بواسطة:** <@${interaction.user.id}>`,
    ],
  });

  return interaction.reply({
    content: `🧹 تم مسح **${removed}** سوفت وورن من ${targetUser}.`,
    flags: MessageFlags.Ephemeral,
  });
}
