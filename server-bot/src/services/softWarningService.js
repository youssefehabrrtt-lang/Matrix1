import { EmbedBuilder } from 'discord.js';
import { loadStore, saveStore } from './store.js';

const DEFAULT_THRESHOLD = 3;
const SOFT_WARN_ACCENT = 0xf1c40f;

function getBannerUrl() {
  return process.env.SOFT_WARN_BANNER_URL || process.env.BANNER_URL || null;
}

export class SoftWarningService {
  constructor({ warningService = null, threshold = DEFAULT_THRESHOLD } = {}) {
    this.warningService = warningService;
    this.threshold = threshold;
  }

  getLogChannelId(guildId) {
    const store = loadStore() || {};
    return (
      store?.guildConfigs?.[guildId]?.softWarnLogChannelId ||
      store?.guildConfigs?.[guildId]?.warnLogChannelId ||
      process.env.SOFT_WARN_LOG_CHANNEL_ID ||
      process.env.WARN_LOG_CHANNEL_ID ||
      null
    );
  }

  listWarnings(guildId, userId) {
    const store = loadStore() || {};
    return store?.softWarnings?.[guildId]?.[userId] || [];
  }

  async issueSoftWarning({
    client,
    guild,
    targetUser,
    moderator,
    reason,
    threshold = this.threshold,
  }) {
    const store = loadStore() || {};
    store.softWarnings ??= {};
    store.softWarnings[guild.id] ??= {};
    store.softWarnings[guild.id][targetUser.id] ??= [];

    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      reason: reason || 'مخالفة قواعد السيرفر',
      moderatorId: moderator.id,
      moderatorTag: moderator.tag,
      createdAt: new Date().toISOString(),
    };

    store.softWarnings[guild.id][targetUser.id].push(entry);
    saveStore(store);

    const list = store.softWarnings[guild.id][targetUser.id];
    const count = list.length;

    const embed = new EmbedBuilder()
      .setColor(SOFT_WARN_ACCENT)
      .setDescription(
        [
          '# ⚠️ إنذار خفيف (Soft Warn)',
          '## القانون يطبق على الكل',
          `**العضو:** <@${targetUser.id}>`,
          `**بواسطة:** <@${moderator.id}>`,
          `**العدد الحالي:** ${count} / ${threshold}`,
          `**السبب:** ${entry.reason}`,
        ].join('\n')
      )
      .setTimestamp();

    const bannerUrl = getBannerUrl();
    if (bannerUrl) embed.setImage(bannerUrl);

    // إرسال DM للعضو
    const dmSent = await targetUser
      .send({ embeds: [embed] })
      .then(() => true)
      .catch(() => false);

    // إرسال اللوج في روم السوفت وورن
    const logChannelId = this.getLogChannelId(guild.id);
    if (logChannelId) {
      const logCh =
        guild.channels.cache.get(logChannelId) ||
        (await guild.channels.fetch(logChannelId).catch(() => null));
      if (logCh?.isTextBased()) {
        await logCh.send({ embeds: [embed] }).catch(() => {});
      }
    }

    // تصعيد تلقائي للتحذير الرسمي عند بلوغ الحد
    let escalated = false;
    if (count >= threshold) {
      const freshStore = loadStore() || store;
      freshStore.softWarnings ??= {};
      freshStore.softWarnings[guild.id] ??= {};
      freshStore.softWarnings[guild.id][targetUser.id] = [];
      saveStore(freshStore);
      escalated = true;

      const escalationReason = `تصعيد تلقائي بعد ${threshold} سوفت وورن — آخر سبب: ${entry.reason}`;
      const warningSvc = this.warningService || client?.warnings;

      if (warningSvc?.issueWarning) {
        await warningSvc
          .issueWarning({
            client,
            guild,
            targetUser,
            moderator,
            reason: escalationReason,
          })
          .catch(() => {});
      }
    }

    return { entry, count, threshold, dmSent, escalated };
  }

  clearWarnings(guildId, userId) {
    const store = loadStore() || {};
    if (!store?.softWarnings?.[guildId]?.[userId]) return 0;
    const removed = store.softWarnings[guildId][userId].length;
    delete store.softWarnings[guildId][userId];
    saveStore(store);
    return removed;
  }
}
