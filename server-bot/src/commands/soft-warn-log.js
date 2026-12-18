import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

export const data = new SlashCommandBuilder()
  .setName('soft-warn-log')
  .setDescription('تحديد تشانل لوج السوفت وورن التلقائي لشات AI')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption((opt) =>
    opt
      .setName('channel')
      .setDescription('تشانل لوج السوفت وورن')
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
  store.guildConfigs[interaction.guildId].softWarnLogChannelId = channel.id;
  saveStore(store);

  return interaction.reply({
    content: `✅ تم تعيين ${channel} كروم لوج السوفت وورن التلقائي. أي سوفت وورن يتم من شات AI سيتنقل هناك فوراً.`,
    flags: MessageFlags.Ephemeral,
  });
}
