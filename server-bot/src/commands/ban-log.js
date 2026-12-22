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

function buildSafeDescription(lines, maxLength = 3900) {
  const output = [];
  let currentLength = 0;

  for (const line of lines) {
    const addition = output.length ? `\n\n${line}` : line;
    if (currentLength + addition.length > maxLength) break;
    output.push(line);
    currentLength += addition.length;
  }

  return output.join('\n\n');
}

export async function execute(interaction) {
  const limit = interaction.options.getInteger('limit') || 10;
  const store = loadStore() || {};
  const guildId = interaction.guildId;

  const logs = Array.isArray(store.aiModLogs)
    ? store.aiModLogs.filter(
        (entry) =>
          entry?.type === 'ban' &&
          (!guildId || !entry.guildId || entry.guildId === guildId)
      )
    : [];

  const banLogChannelId = guildId
    ? getLogChannelId(store, guildId, 'ban')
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
    const moderatorText = entry.moderatorId ? `<@${entry.moderatorId}>` : 'غير معروف';

    return [
      `**${idx + 1}.** <@${entry.targetId}> (${entry.targetTag || entry.targetId})`,
      `• **السبب:** ${entry.reason || 'غير محدد'}`,
      `• **بواسطة:** ${moderatorText} — \`${date}\``,
    ].join('\n');
  });

  const description = buildSafeDescription(lines);
  if (banLogChannelId) {
    lines.length && null;
  }

  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle('🔨 سجل عمليات البان')
    .setDescription(
      banLogChannelId
        ? `${description}\n\n📌 **روم اللوج المربوط:** <#${banLogChannelId}>`
        : description
    )
    .setFooter({ text: `المعروض: ${recent.length} من أصل ${logs.length}` })
    .setTimestamp();

  return interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
  });
}
