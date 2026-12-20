import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { sendPointsLog } from '../services/pointsLogger.js';

const RATING_BANNER_URL =
  process.env.TICKET_RATING_BANNER_URL ||
  process.env.BANNER_URL ||
  'https://example.com/ticket-rating-banner.png'; // استبدله برابط البانر المباشر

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

export function buildRatingPanel({ guildId, ticketKey, staffId, ownerId }) {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setDescription(
      [
        `# ⭐ تقييم التذكرة #${ticketKey}`,
        `## قيّم تجربة الدعم مع <@${staffId}>`,
        '• **5⭐** أو **4⭐** ← **+1 نقطة شِفت**',
        '• **3⭐** أو **2⭐** ← **+0.5 نقطة شِفت**',
        '• **1⭐** ← **0 نقطة**',
      ].join('\n')
    )
    .setImage(RATING_BANNER_URL)
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    ...[5, 4, 3, 2, 1].map((score) =>
      new ButtonBuilder()
        .setCustomId(`ticket_rate_${score}_${guildId}_${ticketKey}`)
        .setLabel(`${score}`)
        .setEmoji('⭐')
        .setStyle(
          score >= 4
            ? ButtonStyle.Success
            : score >= 2
              ? ButtonStyle.Primary
              : ButtonStyle.Danger
        )
    )
  );

  return {
    content: ownerId ? `<@${ownerId}>` : undefined,
    embeds: [embed],
    components: [row],
  };
}

/**
 * يُستدعى عند تقييم التيكيت بعد إغلاقه أو حله.
 * يمنح النقاط حسب التقييم:
 * - 5 أو 4 => 1 نقطة
 * - 3 أو 2 => 0.5 نقطة
 * - 1 => 0 نقطة
 */
export async function handleTicketRated({
  client,
  guild = null,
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
            `**التقييم:** ${numericRating} ⭐`,
            comment ? `**الملاحظة:** ${comment}` : null,
            `**حالة النقاط:** ${
              result.awarded ? `تمت إضافة +${result.points} نقطة` : 'لم تُضف نقاط'
            }`,
          ]
            .filter(Boolean)
            .join('\n')
        )
        .setImage(RATING_BANNER_URL)
        .setTimestamp();

      await alertChannel.send({ embeds: [ratingEmbed] }).catch(console.error);
    }
  }

  if (!result.awarded || (result.points ?? 0) <= 0) {
    return result;
  }

  const reason = `مخلص تيكيت \`#${ticketId}\` والتقييم **${numericRating} ⭐**${
    comment ? ` — ${comment}` : ''
  }`;

  await sendPointsLog({
    client,
    guild,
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
