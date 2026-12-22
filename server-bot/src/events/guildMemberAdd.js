import { EmbedBuilder } from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';
import { CHANNEL_NAMES } from '../config/structure.js';

const PURPLE_ACCENT = 0x8b5cf6;
const DEFAULT_JOIN_WINDOW_MS = 10_000;
const DEFAULT_MAX_JOINS = 5;

function ensureAntiRaidConfig(store) {
  store.antiRaid ??= {};
  if (typeof store.antiRaid.enabled !== 'boolean') {
    store.antiRaid.enabled = false;
  }

  const joinWindowMs =
    Number(store.antiRaid.joinWindowMs) > 0
      ? Number(store.antiRaid.joinWindowMs)
      : DEFAULT_JOIN_WINDOW_MS;
  const maxJoins =
    Number(store.antiRaid.maxJoins) > 0
      ? Number(store.antiRaid.maxJoins)
      : DEFAULT_MAX_JOINS;

  store.antiRaid.joinWindowMs = joinWindowMs;
  store.antiRaid.maxJoins = maxJoins;
  store.antiRaid.recentJoins = Array.isArray(store.antiRaid.recentJoins)
    ? store.antiRaid.recentJoins
    : [];

  return {
    enabled: store.antiRaid.enabled,
    joinWindowMs,
    maxJoins,
  };
}

export async function handleMemberJoin(member, logger) {
  if (!member?.guild || !member?.user) return;

  const store = loadStore() || {};
  const now = Date.now();
  const { enabled, joinWindowMs, maxJoins } = ensureAntiRaidConfig(store);

  store.antiRaid.recentJoins = store.antiRaid.recentJoins.filter(
    (entry) =>
      (typeof entry === 'number' && now - entry < joinWindowMs) ||
      (entry &&
        typeof entry.timestamp === 'number' &&
        now - entry.timestamp < joinWindowMs)
  );
  store.antiRaid.recentJoins.push({
    guildId: member.guild.id,
    timestamp: now,
  });
  saveStore(store);

  const guildJoinsCount = store.antiRaid.recentJoins.filter(
    (entry) =>
      (typeof entry === 'object' && entry.guildId === member.guild.id) ||
      typeof entry === 'number'
  ).length;

  if (enabled && !member.user.bot && guildJoinsCount >= maxJoins) {
    const kicked = member.kickable
      ? await member
          .kick('Anti-Raid protection triggered')
          .then(() => true)
          .catch(() => false)
      : false;

    if (typeof logger?.sendLog === 'function') {
      await logger
        .sendLog(member.guild, CHANNEL_NAMES.securityLog, {
          title: 'تنبيه حماية Anti-Raid',
          subtitle: 'دخول جماعي مشبوه',
          description: kicked
            ? `تم طرد ${member.user.tag} تلقائيًا بسبب تجاوز حد الدخول السريع.`
            : `تعذر طرد ${member.user.tag} تلقائيًا (تحقق من صلاحيات أو ترتيب رتبة البوت).`,
          color: 0xed4245,
        })
        .catch(() => null);
    }
    return;
  }

  const welcomeChannel =
    member.guild.channels.cache.find((c) => c.name === CHANNEL_NAMES.welcome) ||
    (await member.guild.channels
      .fetch()
      .then((col) => col.find((c) => c?.name === CHANNEL_NAMES.welcome) || null)
      .catch(() => null));

  if (welcomeChannel?.isTextBased()) {
    const displayName = member.user.globalName || member.user.username || member.id;
    const embed = new EmbedBuilder()
      .setColor(PURPLE_ACCENT)
      .setDescription(
        `# أهلاً بك في السيرفر\n## ${displayName}\nنتمنى لك وقتًا ممتعًا، ولا تنسَ قراءة القوانين.`
      );
    if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);

    await welcomeChannel
      .send({ content: `<@${member.id}>`, embeds: [embed] })
      .catch(() => null);
  }
}
