import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { SoftWarningService } from '../services/softWarningService.js';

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

export async function execute(interaction) {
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
          .setColor(0xf1c40f)
          .setDescription(`# 📋 سجل السوفت وورن\n## <@${targetUser.id}>\n${lines.join('\n')}`),
      ],
      flags: MessageFlags.Ephemeral,
    });
  }

  const removed = service.clearWarnings(interaction.guildId, targetUser.id);
  return interaction.reply({
    content: `🧹 تم مسح **${removed}** سوفت وورن من ${targetUser}.`,
    flags: MessageFlags.Ephemeral,
  });
}
