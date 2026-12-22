import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

const PURPLE_ACCENT = 0x8b5cf6;

export const data = new SlashCommandBuilder()
  .setName('soft-warn-log')
  .setDescription('تحديد تشانل لوج السوفت وورن')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption((o) =>
    o
      .setName('channel')
      .setDescription('تشانل اللوج')
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(true)
  );

export async function execute(interaction) {
  if (!interaction.guildId) {
    return interaction.reply({
      content: '❌ هذا الأمر يعمل داخل السيرفر فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const channel = interaction.options.getChannel('channel', true);
  const store = loadStore() || {};

  store.guildConfigs ??= {};
  store.guildConfigs[interaction.guildId] ??= {};
  store.guildConfigs[interaction.guildId].softWarnLogChannelId = channel.id;
  store.guildConfigs[interaction.guildId].updatedAt = new Date().toISOString();
  saveStore(store);

  const embed = new EmbedBuilder()
    .setColor(PURPLE_ACCENT)
    .setDescription(
      [
        '# ⚠️ تم تحديث لوج السوفت وورن',
        '',
        `## الروم المحددة: ${channel}`,
        `• **المعرف:** \`${channel.id}\``,
      ].join('\n')
    );

  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);

  return interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
  });
}
