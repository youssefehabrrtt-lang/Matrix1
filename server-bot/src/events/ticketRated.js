import { EmbedBuilder } from 'discord.js';
import { sendPointsLog } from '../services/pointsLogger.js';

const BANNER_URL = 'https://example.com/ticket-rating-banner.png'; // استبدله برابط البانر المباشر

const RATING_POINTS_MAP = {
  5: 1,
  4: 1,
  3: 0.5,
  2: 0.5,
  1: 0,
};

export function getPointsForRating(rating) {
  const numeric = Number(rating);
  return RATING_POINTS_MAP[numeric] ?? 0;
}

/**
 * يستدعى عند تقييم التيكيت بعد إغلاقه أو حله.
 * يمنح النقاط حسب التقييم:
 * 5 أو 4 => 1 نقطة
 * 3 أو 2 => 0.5 نقطة
 * 1 => 0 نقطة
 */
export async function handleTicketRated({
  client,
  pointsService,
  pointsLogChannelId,
  alertChannelId = null,
  guildId,
  ticketId,
  staffId,
  ratedById,
  rating,
  comment = '',
}) {
  if (!guildId || !ticketId || !staffId) {
    return { awarded: false, points: 0, reason: 'بيانات التيكيت غير مكتملة' };
  }

  const numericRating = Number(rating);
  const pointsToAward = getPointsForRating(numericRating);

  const result = await pointsService.handleTicketRating({
    guildId,
    ticketId,
    staffId,
    rating: numericRating,
    points: pointsToAward,
    comment,
  });

  if (alertChannelId) {
    const alertChannel = await client.channels.fetch(alertChannelId).catch(() => null);
    if (alertChannel?.isTextBased()) {
      const ratingEmbed = new EmbedBuilder()
        .setColor(pointsToAward >= 1 ? 0x2ecc71 : pointsToAward > 0 ? 0xf1c40f : 0xe74c3c)
        .setDescription(
          [
            '# 📝 تقييم تيكيت جديد',
            `## التيكيت رقم \`#${ticketId}\``,
            `**المسؤول:** <@${staffId}>`,
            `**المقيّم:** <@${ratedById}>`,
            `**التقييم:** ${numericRating} من 5`,
            comment ? `**الملاحظة:** ${comment}` : null,
            `**حالة النقاط:** ${
              result.awarded ? `تمت إضافة +${result.points} نقطة` : 'لم تُضف نقاط'
            }`,
          ]
            .filter(Boolean)
            .join('\n')
        )
        .setImage(BANNER_URL)
        .setTimestamp();

      await alertChannel.send({ embeds: [ratingEmbed] }).catch(console.error);
    }
  }

  if (!result.awarded || (result.points ?? 0) <= 0) {
    return result;
  }

  const reason = `مخلص تيكيت \`#${ticketId}\` والتقييم **${numericRating} من 5**${
    comment ? ` — ${comment}` : ''
  }`;

  await sendPointsLog({
    client,
    logChannelId: pointsLogChannelId,
    userId: staffId,
    earned: result.points,
    balance: result.balance ?? 0,
    source: 'ticket_rating',
    reason,
    extraLines: [
      `**رقم التيكيت:** \`#${ticketId}\``,
      `**المقيّم:** <@${ratedById}>`,
    ],
  });

  return result;
}
