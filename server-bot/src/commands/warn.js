import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

const WARN_ACCENT = 0xe74c3c;

export const data = new SlashCommandBuilder()
  .setName('warn')
  .setDescription('إصدار إنذار رسمي لعضو وتحديث سجل التحذيرات')
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .addUserOption((opt) =>
    opt
      .setName('user')
      .setDescription('العضو المراد إنذاره')
      .setRequired(true)
  )
  .addStringOption((opt) =>
    opt
      .setName('reason')
      .setDescription('سبب الإنذار')
      .setRequired(true)
  )
  .addBooleanOption((opt) =>
    opt
      .setName('dm_only')
      .setDescription('إرسال الإنذار على الخاص فقط بدون إرساله لروم اللوج')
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
  const dmOnly = interaction.options.getBoolean('dm_only') ?? false;
  const moderator = interaction.user;

  if (targetUser.bot) {
    return interaction.reply({
      content: '❌ لا يمكن إصدار إنذار لحساب بوت.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (targetUser.id === moderator.id) {
    return interaction.reply({
      content: '❌ لا يمكنك إصدار إنذار لنفسك.',
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const store = loadStore() || {};
  store.warnings ??= {};
  store.warnings[interaction.guildId] ??= {};
  store.warnings[interaction.guildId][targetUser.id] ??= [];

  const warningEntry = {
    id: `warn_${Date.now()}`,
    moderatorId: moderator.id,
    reason,
    source: 'slash_warn',
    createdAt: new Date().toISOString(),
  };

  store.warnings[interaction.guildId][targetUser.id].push(warningEntry);
  saveStore(store);

  const totalWarnings = store.warnings[interaction.guildId][targetUser.id].length;

  const dmEmbed = new EmbedBuilder()
    .setColor(WARN_ACCENT)
    .setDescription(
      [
        '# 🚨 إنذار رسمي',
        '',
        `## السيرفر: ${interaction.guild.name}`,
        '## القانون يطبق على الكل',
        `• **السبب:** ${reason}`,
        `• **إجمالي الإنذارات:** \`${totalWarnings}\``,
        `• **رقم الإنذار:** \`${warningEntry.id}\``,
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

  let logSent = false;
  if (!dmOnly) {
    const logChannelId = store.guildConfigs?.[interaction.guildId]?.warnLogChannelId;
    if (logChannelId) {
      const logChannel = await interaction.guild.channels.fetch(logChannelId).catch(() => null);
      if (logChannel?.isTextBased()) {
        const logEmbed = new EmbedBuilder()
          .setColor(WARN_ACCENT)
          .setDescription(
            [
              '# 🚨 سجل إنذار رسمي',
              '',
              `## العضو: ${targetUser}`,
              '## القانون يطبق على الكل',
              `• **المعرف:** \`${targetUser.id}\``,
              `• **المشرف:** ${moderator}`,
              `• **السبب:** ${reason}`,
              `• **إجمالي الإنذارات:** \`${totalWarnings}\``,
              `• **الرسالة الخاصة:** ${dmDelivered ? 'تم الإرسال' : 'تعذر الإرسال'}`,
            ].join('\n')
          )
          .setTimestamp();

        if (process.env.BANNER_URL) logEmbed.setImage(process.env.BANNER_URL);
        const sent = await logChannel.send({ embeds: [logEmbed] }).catch(() => null);
        if (sent) logSent = true;
      }
    }
  }

  const replyEmbed = new EmbedBuilder()
    .setColor(WARN_ACCENT)
    .setDescription(
      [
        '# ✅ تم إصدار الإنذار',
        '',
        `## العضو: ${targetUser}`,
        '## القانون يطبق على الكل',
        `• **إجمالي الإنذارات:** \`${totalWarnings}\``,
        `• **السبب:** ${reason}`,
        `• **الخاص:** ${dmDelivered ? 'تم الإرسال' : 'تعذر الإرسال'}`,
        `• **روم اللوج:** ${dmOnly ? 'تم التخطي (خاص فقط)' : logSent ? 'تم الإرسال' : 'غير مضبوط'}`,
      ].join('\n')
    )
    .setTimestamp();

  if (process.env.BANNER_URL) replyEmbed.setImage(process.env.BANNER_URL);

  return interaction.editReply({ embeds: [replyEmbed] });
}
