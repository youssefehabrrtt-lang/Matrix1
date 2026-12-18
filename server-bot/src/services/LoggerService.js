import { EmbedBuilder } from 'discord.js';

const BANNER_URL = process.env.BANNER_URL || '';

export class LoggerService {
  constructor(client) {
    this.client = client;
  }

  async sendLog(guild, channelName, { title, subtitle, description, color = 0x5865f2, fields = [] }) {
    if (!guild) return;
    const channel = guild.channels.cache.find((c) => c.name.includes(channelName));
    if (!channel || !channel.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setColor(color)
      .setDescription([`# ${title}`, subtitle ? `## ${subtitle}` : null, description || null].filter(Boolean).join('\n'))
      .setTimestamp();

    if (fields.length) embed.addFields(fields);
    if (BANNER_URL) embed.setImage(BANNER_URL);

    await channel.send({ embeds: [embed] }).catch(() => null);
  }
}
