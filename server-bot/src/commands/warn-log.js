import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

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
  const channel = interaction.options.getChannel('channel', true);
  const store = loadStore();

  if (!store.guildConfigs) store.guildConfigs = {};
  if (!store.guildConfigs[interaction.guildId]) {
    store.guildConfigs[interaction.guildId] = {};
  }
  store.guildConfigs[interaction.guildId].warnLogChannelId = channel.id;
  saveStore(store);

  return interaction.reply({
    content: `✅ تم تعيين ${channel} كروم لوج التحذيرات التلقائي. أي تحذير يتم من شات AI سيتنقل هناك فوراً.`,
    flags: MessageFlags.Ephemeral,
  });
}
