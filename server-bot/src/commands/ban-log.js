import {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags,
} from 'discord.js';
import { loadStore } from '../services/store.js';
import { getLogChannelId } from './build.js';

export const data = new SlashCommandBuilder()
  .setName('ban-log')
  .setDescription('عرض سجل عمليات البان المسجلة في السيرفر')
  .addIntegerOption((opt) =>
    opt
      .setName('limit')
      .setDescription('عدد السجلات المراد عرضها (افتراضي 10)')
      .setMinValue(1)
      .setMaxValue(25)
      .setRequired(false)
  )
  .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers);

export async function execute(interaction) {
  const limit = interaction.options.getInteger('limit') || 10;
  const store = loadStore() || {};
  const logs = Array.isArray(store.aiModLogs)
    ? store.aiModLogs.filter((entry) => entry.type === 'ban')
    : [];

  const banLogChannelId = interaction.guild
    ? getLogChannelId(store, interaction.guild.id, 'ban')
    : null;

  if (!logs.length) {
    return interaction.reply({
      content: '📭 لا توجد سجلات بان مسجلة حالياً.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const recent = logs.slice(-limit).reverse();
  const lines = recent.map((entry, idx) => {
    const date = entry.createdAt
      ? new Date(entry.createdAt).toLocaleString('ar-EG')
      : 'غير معروف';
    return [
      `**${idx + 1}.** <@${entry.targetId}> (${entry.targetTag || entry.targetId})`,
      `• **السبب:** ${entry.reason || 'غير محدد'}`,
      `• **بواسطة:** <@${entry.moderatorId}> — \`${date}\``,
    ].join('\n');
  });

  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle('🔨 سجل عمليات البان')
    .setDescription(lines.join('\n\n').slice(0, 4000))
    .setTimestamp();

  if (banLogChannelId) {
    embed.setFooter({ text: `روم لوج البان المربوطة: #${banLogChannelId}` });
  }

  return interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
  });
}
