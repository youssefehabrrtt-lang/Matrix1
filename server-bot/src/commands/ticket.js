import { SlashCommandBuilder, ChannelType, PermissionFlagsBits, EmbedBuilder } from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

export const data = new SlashCommandBuilder()
  .setName('ticket')
  .setDescription('فتح تذكرة دعم جديدة')
  .addStringOption((o) => o.setName('subject').setDescription('موضوع التذكرة').setRequired(true));

export async function execute(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const subject = interaction.options.getString('subject');
  const guild = interaction.guild;

  const store = loadStore();
  const id = String(store.tickets.length + 1);

  const staffRole = guild.roles.cache.find((r) => r.name === 'Staff');
  const overwrites = [
    { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
  ];
  if (staffRole) {
    overwrites.push({ id: staffRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] });
  }

  const channel = await guild.channels.create({
    name: `ticket-${id}`,
    type: ChannelType.GuildText,
    permissionOverwrites: overwrites,
  });

  store.tickets.push({
    id,
    userId: interaction.user.id,
    channelId: channel.id,
    subject,
    status: 'open',
    messages: [],
  });
  saveStore(store);

  await channel.send({
    embeds: [
      new EmbedBuilder()
        .setColor(0x57f287)
        .setDescription(`# تذكرة #${id}\n## ${subject}\nفتحها <@${interaction.user.id}>. سيتم الرد عليك قريبًا.`),
    ],
  });

  await interaction.editReply(`✅ تم فتح التذكرة: ${channel}`);
}
