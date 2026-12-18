import { SlashCommandBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('music')
  .setDescription('تشغيل مقطع صوتي في غرفة الموسيقى')
  .addStringOption((o) => o.setName('query').setDescription('اسم المقطع أو الرابط').setRequired(true));

export async function execute(interaction) {
  const query = interaction.options.getString('query');
  const voiceChannel =
    interaction.member?.voice?.channel ||
    interaction.guild.channels.cache.find((c) => c.name === 'غرفة الموسيقى');

  if (!voiceChannel || !voiceChannel.isVoiceBased()) {
    return interaction.reply({ content: '⚠️ ادخل غرفة الموسيقى أولًا أو تأكد من وجودها.', ephemeral: true });
  }

  await interaction.deferReply();
  try {
    const track = await interaction.client.music.playTrack(interaction.guild, voiceChannel, query);
    await interaction.editReply(`🎶 يتم الآن تشغيل: **${track.title}** في **${voiceChannel.name}**.`);
  } catch (err) {
    await interaction.editReply(`❌ تعذر التشغيل: ${err.message}`);
  }
}
