import { EmbedBuilder } from 'discord.js';

const BANNER_URL = 'https://example.com/points-banner.png'; // ضع رابط البانر المباشر هنا

export async function onTicketRated({
  client,
  pointsService,
  logChannelId,
  guildId,
  ticketId,
  staffId,
  ratedById,
  rating,
  comment,
}) {
  const result = await pointsService.handleTicketRating({
    guildId,
    ticketId,
    staffId,
    rating,
    comment,
  });

  if (!result.awarded || !logChannelId) return result;

  const channel = await client.channels.fetch(logChannelId).catch(() => null);
  if (!channel?.isTextBased()) return result;

  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setDescription(
      [
        '# 🏆 مكافأة تقييم تيكيت',
        '## تم إضافة نقطة جديدة بنجاح',
        `**المسؤول:** <@${staffId}>`,
        `**رقم التيكيت:** \`#${ticketId}\``,
        `**التقييم:** ${rating} من 5`,
        `**المقيّم:** <@${ratedById}>`,
        comment ? `**الملاحظة:** ${comment}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    )
    .setImage(BANNER_URL)
    .setTimestamp();

  await channel.send({ embeds: [embed] });
  return result;
}
