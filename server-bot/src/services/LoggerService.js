import { EmbedBuilder } from 'discord.js';
import { loadStore } from './store.js';

const PURPLE_ACCENT = 0x8b5cf6;

function resolveConfigChannelId(store, guildId, channelName) {
  const cfg = store?.guildConfigs?.[guildId] || {};
  const raw = String(channelName || '');

  if (raw.includes('leave') || raw.includes('مغادرة')) {
    return cfg.leaveChannelId || cfg.modLogChannelId || null;
  }
  if (raw.includes('لوج-الرسائل') || raw.includes('messages')) {
    return cfg.messageLogChannelId || cfg.modLogChannelId || null;
  }
  if (raw.includes('لوج-الأعضاء') || raw.includes('members')) {
    return cfg.memberLogChannelId || cfg.modLogChannelId || null;
  }
  if (raw.includes('لوج-الباند') || raw.includes('ban')) {
    return cfg.banLogChannelId || cfg.modLogChannelId || null;
  }
  if (raw.includes('لوج-الصوت') || raw.includes('voice')) {
    return cfg.voiceLogChannelId || cfg.modLogChannelId || null;
  }
  if (raw.includes('لوج-الحماية') || raw.includes('security')) {
    return cfg.securityLogChannelId || cfg.modLogChannelId || null;
  }
  return cfg.modLogChannelId || null;
}

export class LoggerService {
  constructor(client) {
    this.client = client;
  }

  async sendLog(
    guild,
    channelName,
    { title, subtitle, description, color = PURPLE_ACCENT, fields = [] } = {}
  ) {
    if (!guild || !channelName) return;

    let channel = null;
    const store = loadStore() || {};
    const configuredId = resolveConfigChannelId(store, guild.id, channelName);

    if (configuredId) {
      channel =
        guild.channels.cache.get(configuredId) ||
        (await guild.channels.fetch(configuredId).catch(() => null));
    }

    if (!channel) {
      const target = String(channelName).trim();
      channel =
        guild.channels.cache.find((c) => c?.name === target) ||
        guild.channels.cache.find((c) => c?.name && c.name.includes(target)) ||
        null;
    }

    if (!channel || !channel.isTextBased()) return;

    const lines = [
      title ? `# ${title}` : null,
      subtitle ? `## ${subtitle}` : null,
      description || null,
    ].filter(Boolean);

    const embed = new EmbedBuilder()
      .setColor(color)
      .setDescription(lines.join('\n') || '—')
      .setTimestamp();

    if (Array.isArray(fields) && fields.length > 0) {
      embed.addFields(fields);
    }

    if (process.env.BANNER_URL) {
      embed.setImage(process.env.BANNER_URL);
    }

    await channel.send({ embeds: [embed] }).catch(() => null);
  }
}
