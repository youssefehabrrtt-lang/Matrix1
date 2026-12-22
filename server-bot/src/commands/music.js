import { SlashCommandBuilder, EmbedBuilder, MessageFlags } from 'discord.js';
import { CHANNEL_NAMES } from '../config/structure.js';

const PURPLE_ACCENT = 0x8b5cf6;

export const data = new SlashCommandBuilder()
  .setName('music')
  .setDescription('نظام الموسيقى (تشغيل، تخطي، إيقاف، صوت، قائمة)')
  .addSubcommand((s) =>
    s
      .setName('play')
      .setDescription('تشغيل مقطع بالاسم أو الرابط')
      .addStringOption((o) =>
        o.setName('query').setDescription('اسم المقطع أو الرابط').setRequired(true)
      )
  )
  .addSubcommand((s) => s.setName('skip').setDescription('تخطي المقطع الحالي'))
  .addSubcommand((s) => s.setName('pause').setDescription('إيقاف مؤقت أو استكمال'))
  .addSubcommand((s) => s.setName('loop').setDescription('تفعيل أو إلغاء التكرار'))
  .addSubcommand((s) => s.setName('queue').setDescription('عرض قائمة الانتظار'))
  .addSubcommand((s) => s.setName('stop').setDescription('إيقاف الموسيقى ومغادرة الروم'))
  .addSubcommand((s) =>
    s
      .setName('volume')
      .setDescription('تعديل مستوى الصوت (0 - 200)')
      .addIntegerOption((o) =>
        o
          .setName('level')
          .setDescription('نسبة الصوت')
          .setMinValue(0)
          .setMaxValue(200)
          .setRequired(true)
      )
  );

export async function execute(interaction) {
  const sub = interaction.options.getSubcommand();
  const music = interaction.client.music;

  if (!music) {
    return interaction.reply({
      content: '⚠️ خدمة الموسيقى غير مفعّلة حالياً.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'play') {
    const query = interaction.options.getString('query', true);
    const voiceChannel =
      interaction.member?.voice?.channel ||
      interaction.guild?.channels.cache.find(
        (c) => c.isVoiceBased() && c.name === CHANNEL_NAMES?.musicVoice
      );

    if (!voiceChannel || !voiceChannel.isVoiceBased()) {
      return interaction.reply({
        content: '⚠️ ادخل غرفة الموسيقى أولًا.',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();
    try {
      const { track, position } = await music.playTrack(
        interaction.guild,
        voiceChannel,
        interaction.channel,
        query,
        interaction.user.tag
      );

      if (position === 1) {
        await interaction.editReply(
          `🎶 بدأ التشغيل في **${voiceChannel.name}**: **${track?.title || query}**`
        );
      } else {
        await interaction.editReply(
          `➕ أضيف إلى القائمة (#${position}): **${track?.title || query}**`
        );
      }
    } catch (err) {
      await interaction.editReply(`❌ تعذر التشغيل: ${err.message}`);
    }
    return;
  }

  if (sub === 'skip') {
    const skipped = music.skip(interaction.guildId);
    return interaction.reply({
      content: skipped ? '⏭️ تم التخطي.' : '⚠️ لا يوجد تشغيل حالي.',
      flags: skipped ? undefined : MessageFlags.Ephemeral,
    });
  }

  if (sub === 'pause') {
    const res = music.togglePause(interaction.guildId);
    if (!res) {
      return interaction.reply({
        content: '⚠️ لا يوجد تشغيل حالي.',
        flags: MessageFlags.Ephemeral,
      });
    }
    return interaction.reply(res === 'paused' ? '⏸️ تم الإيقاف المؤقت.' : '▶️ تم الاستكمال.');
  }

  if (sub === 'loop') {
    const res = music.toggleLoop(interaction.guildId);
    if (res === null) {
      return interaction.reply({
        content: '⚠️ لا يوجد تشغيل حالي.',
        flags: MessageFlags.Ephemeral,
      });
    }
    return interaction.reply(res ? '🔁 تم تفعيل التكرار.' : '➡️ تم إلغاء التكرار.');
  }

  if (sub === 'volume') {
    const level = interaction.options.getInteger('level', true);
    const res = music.setVolume(interaction.guildId, level);
    if (res === null) {
      return interaction.reply({
        content: '⚠️ لا يوجد تشغيل حالي.',
        flags: MessageFlags.Ephemeral,
      });
    }
    return interaction.reply(`🔊 تم ضبط الصوت على **${res}%**.`);
  }

  if (sub === 'queue') {
    const state = music.getQueue(interaction.guildId);
    if (!state || !Array.isArray(state.tracks) || !state.tracks.length) {
      return interaction.reply({
        content: '📭 القائمة فارغة.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const list = state.tracks
      .slice(0, 10)
      .map((t, i) => `**${i === 0 ? '▶️ الآن' : `${i}.`}** ${t.title} (${t.duration || '-'})`)
      .join('\n');

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(PURPLE_ACCENT)
          .setDescription(`# 📜 قائمة الموسيقى\n${list}`),
      ],
    });
  }

  if (sub === 'stop') {
    const stopped = music.stop(interaction.guildId);
    return interaction.reply({
      content: stopped ? '⏹️ تم الإيقاف ومغادرة الروم.' : '⚠️ البوت غير متصل.',
      flags: stopped ? undefined : MessageFlags.Ephemeral,
    });
  }
}
