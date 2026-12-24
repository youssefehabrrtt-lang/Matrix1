import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

const BAN_ACCENT = 0xb91c1c;
const BAN_KICK_EMOJI = process.env.BAN_KICK_EMOJI || '🦵⚽';

export const data = new SlashCommandBuilder()
  .setName('ban')
  .setDescription('حظر عضو من السيرفر وتسجيله في سجل الحظر')
  .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
  .addUserOption((opt) =>
    opt
      .setName('user')
      .setDescription('العضو المراد حظره')
      .setRequired(true)
  )
  .addStringOption((opt) =>
    opt
      .setName('reason')
      .setDescription('سبب الحظر')
      .setRequired(true)
  )
  .addIntegerOption((opt) =>
    opt
      .setName('delete_days')
      .setDescription('حذف رسائل العضو خلال الأيام الماضية (0 - 7)')
      .setMinValue(0)
      .setMaxValue(7)
      .setRequired(false)
  );

export async function execute(interaction) {
  if (!interaction.guildId || !interaction.guild) {
    return interaction.reply({
      content: '❌ هذا الأمر يعمل داخل السيرفر فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const targetUser = interaction.options.getUser('user', true);
  const reason = interaction.options.getString('reason', true);
  const deleteDays = interaction.options.getInteger('delete_days') ?? 0;
  const moderator = interaction.user;

  if (targetUser.id === interaction.client.user.id) {
    return interaction.reply({
      content: '❌ لا يمكنني حظر نفسي.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (targetUser.id === moderator.id) {
    return interaction.reply({
      content: '❌ لا يمكنك حظر نفسك.',
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const targetMember = await interaction.guild.members
    .fetch(targetUser.id)
    .catch(() => null);

  if (targetMember && !targetMember.bannable) {
    return interaction.editReply({
      content: '❌ لا أملك صلاحية حظر هذا العضو (رتبته أعلى مني أو مساوية لي).',
    });
  }

  const dmEmbed = new EmbedBuilder()
    .setColor(BAN_ACCENT)
    .setDescription(
      [
        `# ${BAN_KICK_EMOJI} تم حظرك من السيرفر`,
        '',
        `## السيرفر: ${interaction.guild.name}`,
        '## القانون يطبق على الكل',
        `• **السبب:** ${reason}`,
        `• **بواسطة:** ${moderator.tag}`,
      ].join('\n')
    )
    .setTimestamp();

  if (process.env.BANNER_URL) dmEmbed.setImage(process.env.BANNER_URL);

  let dmDelivered = true;
  try {
    await targetUser.send({ embeds: [dmEmbed] });
  } catch {
    dmDelivered = false;
  }

  let banError = null;
  try {
    await interaction.guild.members.ban(targetUser.id, {
      reason: `${reason} | By ${moderator.tag} (${moderator.id})`,
      deleteMessageSeconds: deleteDays * 86400,
    });
  } catch (err) {
    banError = err;
  }

  if (banError) {
    return interaction.editReply({
      content: `❌ تعذر حظر ${targetUser.tag}. تأكد من صلاحية \`Ban Members\` وترتيب رتبة البوت.`,
    });
  }

  const store = loadStore() || {};
  store.bans ??= {};
  store.bans[interaction.guildId] ??= {};
  store.bans[interaction.guildId][targetUser.id] ??= [];

  const banEntry = {
    id: `ban_${Date.now()}`,
    moderatorId: moderator.id,
    reason,
    deleteDays,
    source: 'slash_ban',
    createdAt: new Date().toISOString(),
  };

  store.bans[interaction.guildId][targetUser.id].push(banEntry);
  saveStore(store);

  const totalBans = store.bans[interaction.guildId][targetUser.id].length;

  let logStatus = 'غير مضبوط';
  const guildConfig = store.guildConfigs?.[interaction.guildId] || {};
  const logChannelId = guildConfig.banLogChannelId || guildConfig.warnLogChannelId;

  if (logChannelId) {
    const logChannel = await interaction.guild.channels
      .fetch(logChannelId)
      .catch(() => null);

    if (logChannel?.isTextBased()) {
      const logEmbed = new EmbedBuilder()
        .setColor(BAN_ACCENT)
        .setDescription(
          [
            `# ${BAN_KICK_EMOJI} سجل حظر رسمي`,
            '',
            `## العضو: ${targetUser}`,
            '## القانون يطبق على الكل',
            `• **المعرف:** \`${targetUser.id}\``,
            `• **المشرف:** ${moderator}`,
            `• **السبب:** ${reason}`,
            `• **حذف رسائل:** \`${deleteDays}\` يوم`,
            `• **رقم الحظر:** \`${banEntry.id}\``,
            `• **إجمالي مرات الحظر:** \`${totalBans}\``,
            `• **الرسالة الخاصة:** ${dmDelivered ? 'تم الإرسال' : 'تعذر الإرسال'}`,
          ].join('\n')
        )
        .setTimestamp();

      if (process.env.BANNER_URL) logEmbed.setImage(process.env.BANNER_URL);
      const sent = await logChannel.send({ embeds: [logEmbed] }).catch(() => null);
      logStatus = sent ? 'تم الإرسال' : 'تعذر الإرسال (تحقق من صلاحيات الروم)';
    } else {
      logStatus = 'تعذر الوصول للروم';
    }
  }

  const replyEmbed = new EmbedBuilder()
    .setColor(BAN_ACCENT)
    .setDescription(
      [
        `# ${BAN_KICK_EMOJI} تم حظر العضو`,
        '',
        `## العضو: ${targetUser}`,
        '## القانون يطبق على الكل',
        `• **السبب:** ${reason}`,
        `• **حذف رسائل:** \`${deleteDays}\` يوم`,
        `• **الخاص:** ${dmDelivered ? 'تم الإرسال' : 'تعذر الإرسال'}`,
        `• **روم اللوج:** ${logStatus}`,
      ].join('\n')
    )
    .setTimestamp();

  if (process.env.BANNER_URL) replyEmbed.setImage(process.env.BANNER_URL);

  return interaction.editReply({ embeds: [replyEmbed] });
}
