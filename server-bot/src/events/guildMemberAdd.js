import { EmbedBuilder } from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';
import { CHANNEL_NAMES } from '../config/structure.js';

export async function handleMemberJoin(member, logger) {
  const store = loadStore();
  const now = Date.now();
  const { joinWindowMs, maxJoins } = store.antiRaid;

  store.antiRaid.recentJoins = store.antiRaid.recentJoins.filter((t) => now - t < joinWindowMs);
  store.antiRaid.recentJoins.push(now);
  saveStore(store);

  if (store.antiRaid.enabled && store.antiRaid.recentJoins.length >= maxJoins) {
    await member.kick('Anti-Raid protection triggered').catch(() => null);
    await logger.sendLog(member.guild, CHANNEL_NAMES.securityLog, {
      title: 'تنبيه حماية Anti-Raid',
      subtitle: 'دخول جماعي مشبوه',
      description: `تم طرد ${member.user.tag} تلقائيًا بسبب تجاوز حد الدخول السريع.`,
      color: 0xed4245,
    });
    return;
  }

  const welcomeChannel = member.guild.channels.cache.find((c) => c.name === CHANNEL_NAMES.welcome);
  if (welcomeChannel?.isTextBased()) {
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setDescription(
        `# أهلاً بك في السيرفر\n## ${member.user.username}\nنتمنى لك وقتًا ممتعًا، ولا تنسَ قراءة القوانين.`
      );
    if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);
    await welcomeChannel.send({ content: `<@${member.id}>`, embeds: [embed] }).catch(() => null);
  }
}
