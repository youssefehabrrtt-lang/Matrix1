import { SlashCommandBuilder, ChannelType, PermissionFlagsBits, EmbedBuilder } from 'discord.js';
import { SERVER_STRUCTURE } from '../config/structure.js';

export const data = new SlashCommandBuilder()
  .setName('build')
  .setDescription('بناء هيكل السيرفر من structure.js')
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

    const parent = await guild.channels.create({
      name: categoryName,
      type: ChannelType.GuildCategory,
    });
    created++;

    for (const ch of cat.channels || cat.text || []) {
      const name = typeof ch === 'string' ? ch : ch.name;
      if (!name) continue;
      await guild.channels.create({ name, type: ChannelType.GuildText, parent: parent.id });
      created++;
    }

    for (const vc of cat.voice || []) {
      const name = typeof vc === 'string' ? vc : vc.name;
      if (!name) continue;
      await guild.channels.create({ name, type: ChannelType.GuildVoice, parent: parent.id });
      created++;
    }
  }

  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setDescription(`# تم بناء السيرفر\n## تم إنشاء ${created} عنصر`);

  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);
  await interaction.editReply({ embeds: [embed] });
}
