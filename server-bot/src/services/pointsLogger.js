import { EmbedBuilder } from 'discord.js';
import { loadStore } from './store.js';

const DEFAULT_BANNER_URL =
  process.env.POINTS_BANNER_URL ||
  process.env.BANNER_URL ||
  'https://example.com/points-banner.png';

const SOURCE_LABELS = {
  voice_hour: 'تواجد صوتي (ساعة كاملة)',
  support_voice_hour: 'ساعة في فويس السبورت',
  ai_reviewed_timeout: 'تايم أوت بعد مراجعة البوت',
  ticket_rating: 'تقييم تيكيت',
  admin_adjust: 'تعديل إداري',
  admin_add: 'إضافة إدارية',
  admin_remove: 'خصم إداري',
  admin_set: 'تعيين رصيد إداري',
};

function getTopRoleLabel(member) {
  if (!member?.roles?.cache) return 'غير متوفر';
  const role = member.roles.highest;
  if (!role || role.id === member.guild?.id) return 'بدون رتبة';
  return `${role} (\`${role.name}\`)`;
}

function resolveGuildAndChannel(client, guild, logChannelId) {
  if (guild) {
    const store = loadStore() || {};
    const cfg = store?.guildConfigs?.[guild.id] || {};
    const resolvedId =
      logChannelId ||
      cfg.pointsLogChannelId ||
      cfg.modLogChannelId ||
      process.env.POINTS_LOG_CHANNEL_ID ||
      null;
    return { guild, channelId: resolvedId };
  }

  if (logChannelId) {
    for (const g of client.guilds.cache.values()) {
      if (g.channels.cache.has(logChannelId)) {
        return { guild: g, channelId: logChannelId };
      }
    }
  }

  return { guild: null, channelId: logChannelId || null };
}

export async function sendPointsLog({
  client,
  guild = null,
  logChannelId = null,
  userId,
  actorId = null,
  earned,
  balance,
  source,
  reason,
  extraLines = [],
}) {
  if (!client || !userId || !earned) return;

  const { guild: resolvedGuild, channelId } = resolveGuildAndChannel(
    client,
    guild,
    logChannelId
  );
  if (!channelId) return;

  const channel =
    resolvedGuild?.channels?.cache?.get(channelId) ||
    (await client.channels.fetch(channelId).catch(() => null));
  if (!channel?.isTextBased()) return;

  const targetGuild = resolvedGuild || channel.guild;
  const targetMember = targetGuild
    ? await targetGuild.members.fetch(userId).catch(() => null)
    : null;
  const targetUser =
    targetMember?.user || (await client.users.fetch(userId).catch(() => null));

  const actorMember =
    actorId && targetGuild
      ? await targetGuild.members.fetch(actorId).catch(() => null)
      : null;

  const avatarUrl =
    targetUser?.displayAvatarURL?.({ extension: 'png', size: 256 }) || null;

  const numericEarned = Number(earned);
  const sign = numericEarned > 0 ? `+${numericEarned}` : `${numericEarned}`;
  const sourceLabel = SOURCE_LABELS[source] || 'نقاط';

  const actorLine = actorId
    ? `**الإداري / المصدر:** <@${actorId}> — رتبته: ${getTopRoleLabel(actorMember)}`
    : '**الإداري / المصدر:** النظام التلقائي';

  const embed = new EmbedBuilder()
    .setColor(numericEarned > 0 ? 0x2ecc71 : 0xe67e22)
    .setDescription(
      [
        '# ⭐ سجل النقاط',
        `## ${sourceLabel}`,
        `**العضو:** <@${userId}>`,
        `**رتبة العضو:** ${getTopRoleLabel(targetMember)}`,
        actorLine,
        `**النقاط المضافة:** \`${sign}\``,
        `**رصيدك الحالي:** **${balance}** نقطة`,
        `**السبب:** ${reason}`,
        ...extraLines,
      ].join('\n')
    )
    .setTimestamp();

  if (avatarUrl) {
    embed.setThumbnail(avatarUrl);
    embed.setAuthor({
      name: targetUser?.tag || targetUser?.username || userId,
      iconURL: avatarUrl,
    });
  }

  const bannerUrl =
    targetGuild &&
    loadStore()?.guildConfigs?.[targetGuild.id]?.pointsBannerUrl
      ? loadStore().guildConfigs[targetGuild.id].pointsBannerUrl
      : DEFAULT_BANNER_URL;

  if (bannerUrl) embed.setImage(bannerUrl);

  await channel.send({ content: `<@${userId}>`, embeds: [embed] });
}
