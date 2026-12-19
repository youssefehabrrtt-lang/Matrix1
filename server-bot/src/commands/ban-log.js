import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

export const data = new SlashCommandBuilder()
  .setName('ban-log')
  .setDescription('تحديد تشانل لوج البان التلقائي لشات AI')
  .setNameLocalization('ar', 'لوج-البان')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption((opt) =>
    opt
      .setName('channel')
      .setDescription('تشانل لوج البان')
      .setNameLocalization('ar', 'الروم')
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(true)
  );

export async function execute(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const store = loadStore();

  if (!store.guildConfigs) store.guildConfigs = {};
  if (!store.guildConfigs[interaction.guildId]) {
    store.guildConfigs[interaction.guildId] = {};
  }

  store.guildConfigs[interaction.guildId].banLogChannelId = channel.id;
  store.guildConfigs[interaction.guildId].updatedAt = new Date().toISOString();
  saveStore(store);

  return interaction.reply({
    content: `✅ تم تعيين ${channel} كروم لوج البان التلقائي. أي بان يتم من شات AI سيتنقل هناك فوراً.`,
    flags: MessageFlags.Ephemeral,
  });
}
