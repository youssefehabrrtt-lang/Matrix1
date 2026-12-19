import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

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
  const channel = interaction.options.getChannel('channel', true);
  const store = loadStore();

  store.guildConfigs ??= {};
  store.guildConfigs[interaction.guildId] ??= {};
  store.guildConfigs[interaction.guildId].softWarnLogChannelId = channel.id;
  store.guildConfigs[interaction.guildId].updatedAt = new Date().toISOString();
  saveStore(store);

  return interaction.reply({
    content: `✅ تم تعيين ${channel} كروم لوج السوفت وورن.`,
    flags: MessageFlags.Ephemeral,
  });
}
