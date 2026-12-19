import { EmbedBuilder } from 'discord.js';
import { sendPointsLog } from '../services/pointsLogger.js';

const BANNER_URL = 'https://example.com/ticket-rating-banner.png'; // استبدله برابط البانر المباشر

/**
 * يستدعى عند تقييم التيكيت بعد إغلاقه أو حله.
 * يمنح نقطة واحدة للمسؤول إذا كان التقييم 5 من 5 ولم تُمنح من قبل لنفس التيكيت.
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
    return { awarded: false, reason: 'بيانات التيكيت غير مكتملة' };
  }

  const numericRating = Number(rating);

  const result = await pointsService.handleTicketRating({
    guildId,
    ticketId,
    staffId,
    rating: numericRating,
    comment,
  });

  // إشعار اختياري في روم تقييمات عام لو حابب توثيق كل التقييمات حتى لو أقل من 5
  if (alertChannelId) {
    const alertChannel = await client.channels.fetch(alertChannelId).catch(() => null);
    if (alertChannel?.isTextBased()) {
      const ratingEmbed = new EmbedBuilder()
        .setColor(numericRating >= 5 ? 0x2ecc71 : 0xf39c12)
        .setDescription(
          [
            '# 📝 تقييم تيكيت جديد',
            `## التيكيت رقم \`#${ticketId}\``,
            `**المسؤول:** <@${staffId}>`,
            `**المقيّم:** <@${ratedById}>`,
            `**التقييم:** ${numericRating} من 5`,
            comment ? `**الملاحظة:** ${comment}` : null,
            `**حالة النقطة:** ${result.awarded ? 'تمت إضافة +1 نقطة' : 'لم تُضف نقطة'}`,
          ]
            .filter(Boolean)
            .join('\n')
        )
        .setImage(BANNER_URL)
        .setTimestamp();

      await alertChannel.send({ embeds: [ratingEmbed] }).catch(console.error);
    }
  }

  if (!result.awarded) {
    return result;
  }

  const reason = `مخلص تيكيت \`#${ticketId}\` والتقييم **${numericRating} من 5**${
    comment ? ` — ${comment}` : ''
  }`;

  await sendPointsLog({
    client,
    logChannelId: pointsLogChannelId,
    userId: staffId,
    earned: result.points ?? 1,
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
