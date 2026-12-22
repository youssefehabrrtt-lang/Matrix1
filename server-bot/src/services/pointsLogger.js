import { EmbedBuilder } from 'discord.js';
import { loadStore } from './store.js';

const FALLBACK_BANNER_URL =
  'https://cdn.discordapp.com/attachments/1572375680455417999/1583531764377456792/Gemini_Generated_Image_995a0da61139a497.jpeg?ex=6b26ba61&is=6b2568e1&hm=7992f33fe480b0d2df700e0f93ff1aaa3a88b29929d504012128aef0733b4e62';

const DEFAULT_BANNER_URL =
  process.env.POINTS_BANNER_URL ||
  process.env.BANNER_URL ||
  FALLBACK_BANNER_URL;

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

function resolveGuildAndChannel(client, guild, logChannelId, store) {
  if (guild) {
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
  const numericEarned = Number(earned);
  if (!client || !userId || !Number.isFinite(numericEarned) || numericEarned === 0) return;

  const store = loadStore() || {};
  const { guild: resolvedGuild, channelId } = resolveGuildAndChannel(
    client,
    guild,
    logChannelId,
    store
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

  const sign = numericEarned > 0 ? `+${numericEarned}` : `${numericEarned}`;
  const sourceLabel = SOURCE_LABELS[source] || 'نقاط';

  const actorLine = actorId
    ? `**الإداري / المصدر:** <@${actorId}> — رتبته: ${getTopRoleLabel(actorMember)}`
    : '**الإداري / المصدر:** النظام التلقائي';

  const cleanExtraLines = Array.isArray(extraLines) ? extraLines.filter(Boolean) : [];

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
        `**رصيدك الحالي:** **${balance ?? 0}** نقطة`,
        `**السبب:** ${reason || 'غير محدد'}`,
        ...cleanExtraLines,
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
    (targetGuild && store?.guildConfigs?.[targetGuild.id]?.pointsBannerUrl) ||
    DEFAULT_BANNER_URL;

  if (bannerUrl) embed.setImage(bannerUrl);

  await channel.send({ content: `<@${userId}>`, embeds: [embed] }).catch(() => null);
}
