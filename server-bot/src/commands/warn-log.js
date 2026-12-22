import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

const WARN_ACCENT = 0xe74c3c;

export const data = new SlashCommandBuilder()
  .setName('warn-log')
  .setDescription('تحديد تشانل لوج التحذيرات التلقائي لشات AI')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption((opt) =>
    opt
      .setName('channel')
      .setDescription('تشانل لوج التحذيرات')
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
  store.guildConfigs[interaction.guildId].warnLogChannelId = channel.id;
  store.guildConfigs[interaction.guildId].updatedAt = new Date().toISOString();
  saveStore(store);

  const embed = new EmbedBuilder()
    .setColor(WARN_ACCENT)
    .setDescription(
      [
        '# 🚨 تم تحديث لوج التحذيرات',
        '',
        `## الروم المحددة: ${channel}`,
        '• أي تحذير يتم من شات AI أو تصعيد من السوفت وورن سيتنقل هنا فوراً.',
        `• **المعرف:** \`${channel.id}\``,
      ].join('\n')
    );

  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);

  return interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
  });
}
