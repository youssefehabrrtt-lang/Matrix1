import { EmbedBuilder } from 'discord.js';

const BANNER_URL = 'https://example.com/points-banner.png'; // استبدله برابط البانر المباشر

const SOURCE_LABELS = {
  voice_hour: 'تواجد صوتي (ساعة كاملة)',
  ticket_rating: 'تقييم تيكيت (5 من 5)',
  admin_adjust: 'تعديل إداري',
};

export async function sendPointsLog({
  client,
  logChannelId,
  userId,
  earned,
  balance,
  source,
  reason,
  extraLines = [],
}) {
  if (!logChannelId || !earned) return;

  const channel = await client.channels.fetch(logChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;

  const sign = earned > 0 ? `+${earned}` : `${earned}`;
  const sourceLabel = SOURCE_LABELS[source] || 'نقاط';

  const embed = new EmbedBuilder()
    .setColor(earned > 0 ? 0x2ecc71 : 0xe67e22)
    .setDescription(
      [
        '# ⭐ سجل النقاط',
        `## ${sourceLabel}`,
        `**العضو:** <@${userId}>`,
        `**النقاط المضافة:** \`${sign}\``,
        `**رصيدك الحالي:** **${balance}** نقطة`,
        `**السبب:** ${reason}`,
        ...extraLines,
      ].join('\n')
    )
    .setImage(BANNER_URL)
    .setTimestamp();

  await channel.send({ content: `<@${userId}>`, embeds: [embed] });
}
