import { SlashCommandBuilder, ChannelType, PermissionFlagsBits, EmbedBuilder } from 'discord.js';
import { SERVER_STRUCTURE } from '../config/structure.js';

export const data = new SlashCommandBuilder()
  .setName('build')
  .setDescription('بناء هيكل السيرفر الكامل بالرموز والفئات المحددة')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const guild = interaction.guild;
  if (!guild) return;

  const categories = Array.isArray(SERVER_STRUCTURE)
    ? SERVER_STRUCTURE
    : Object.entries(SERVER_STRUCTURE || {}).map(([name, cfg]) => ({ name, ...(cfg || {}) }));

  let created = 0;

  for (const cat of categories) {
    const categoryName = cat.category || cat.name;
    if (!categoryName) continue;

    const categoryChannel = await guild.channels.create({
      name: categoryName,
      type: ChannelType.GuildCategory,
    });
    created++;

    const textChannels = cat.channels || cat.text || [];
    for (const ch of textChannels) {
      const name = typeof ch === 'string' ? ch : ch.name;
      if (!name) continue;
      await guild.channels.create({
        name,
        type: ChannelType.GuildText,
        parent: categoryChannel.id,
      });
      created++;
    }

    const voiceChannels = cat.voice || [];
    for (const vc of voiceChannels) {
      const name = typeof vc === 'string' ? vc : vc.name;
      if (!name) continue;
      await guild.channels.create({
        name,
        type: ChannelType.GuildVoice,
        parent: categoryChannel.id,
      });
      created++;
    }
  }

  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setDescription(`# تم بناء السيرفر\n## العدد الإجمالي للقنوات والفئات: ${created}`);

  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);
  await interaction.editReply({ embeds: [embed] });
}
