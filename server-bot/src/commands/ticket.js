import { SlashCommandBuilder, ChannelType, PermissionFlagsBits, EmbedBuilder } from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';
import { CHANNEL_NAMES } from '../config/structure.js';

export const data = new SlashCommandBuilder()
  .setName('ticket')
  .setDescription('فتح تذكرة دعم أو شكوى جديدة')
  .addStringOption((o) => o.setName('type').setDescription('نوع التذكرة').setRequired(true))
  .addStringOption((o) => o.setName('subject').setDescription('تفاصيل مختصرة').setRequired(true));

export async function execute(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const type = interaction.options.getString('type');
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

  const record = {
    id,
    userId: interaction.user.id,
    userTag: interaction.user.tag,
    channelId: channel.id,
    type,
    subject,
    status: 'open',
    createdAt: new Date().toISOString(),
    messages: [],
  };

  store.tickets.push(record);
  saveStore(store);

  await channel.send({
    embeds: [
      new EmbedBuilder()
        .setColor(0x57f287)
        .setDescription(
          `# تذكرة #${id}\n## النوع: ${type}\n- **الفتح بواسطة:** <@${interaction.user.id}>\n- **الموضوع:** ${subject}`
        ),
    ],
  });

  const archiveChannel = guild.channels.cache.find((c) => c.name === CHANNEL_NAMES.ticketsArchive);
  if (archiveChannel?.isTextBased()) {
    await archiveChannel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(0x5865f2)
          .setDescription(
            `# سجل تذكرة #${id}\n- **العضو:** <@${interaction.user.id}> (${interaction.user.tag})\n- **النوع:** ${type}\n- **الموضوع:** ${subject}\n- **الروم:** ${channel}`
          ),
      ],
    });
  }

  await interaction.client.logger.sendLog(guild, CHANNEL_NAMES.ticketsLog, {
    title: `فتح تذكرة #${id}`,
    subtitle: type,
    description: `فتحها <@${interaction.user.id}> — ${subject}`,
    color: 0x57f287,
  });

  await interaction.editReply(`✅ تم فتح التذكرة: ${channel}`);
}
