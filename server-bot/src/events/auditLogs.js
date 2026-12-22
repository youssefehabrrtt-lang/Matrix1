import { CHANNEL_NAMES } from '../config/structure.js';

const LOG_KEYS = {
  messages: CHANNEL_NAMES.messagesLog || '💬┃لوج-الرسائل',
  members: CHANNEL_NAMES.membersLog || '👤┃لوج-الأعضاء',
  ban: CHANNEL_NAMES.banLog || '🔨┃لوج-الباند-والطرد',
  voice: CHANNEL_NAMES.voiceLog || '🎙️┃لوج-الصوت',
  leave: CHANNEL_NAMES.leave || '👋┃leave',
};

function safeSendLog(logger, guild, channelKey, payload) {
  if (!guild || typeof logger?.sendLog !== 'function') return Promise.resolve();
  return logger.sendLog(guild, channelKey, payload).catch((err) => {
    console.warn(`[AUDIT LOG WARN] ${channelKey}:`, err?.message || err);
  });
}

export function registerAuditLogs(client, logger) {
  if (!client || typeof logger?.sendLog !== 'function') return;
  if (client.__auditLogsRegistered) return;
  client.__auditLogsRegistered = true;

  client.on('messageDelete', async (message) => {
    if (!message?.guild || message.author?.bot) return;

    const channelText = message.channel ? `${message.channel}` : 'غير معروف';
    const contentText = message.partial
      ? '[رسالة قديمة غير محفوظة في الكاش]'
      : message.content || '[مرفق أو فارغ]';

    await safeSendLog(logger, message.guild, LOG_KEYS.messages, {
      title: 'حذف رسالة',
      subtitle: `بواسطة ${message.author?.tag || 'غير معروف'}`,
      description: `**الروم:** ${channelText}\n**المحتوى:** ${contentText}`,
      color: 0xed4245,
    });
  });

  client.on('messageUpdate', async (oldMsg, newMsg) => {
    if (!newMsg?.guild || newMsg.author?.bot) return;
    if (!oldMsg?.partial && !newMsg?.partial && oldMsg?.content === newMsg?.content) return;

    const beforeText = oldMsg?.partial ? '[غير متاح في الكاش]' : oldMsg?.content || '-';
    const afterText = newMsg?.partial ? '[غير متاح في الكاش]' : newMsg?.content || '-';
    if (beforeText === afterText) return;

    const channelText = newMsg.channel ? `${newMsg.channel}` : 'غير معروف';

    await safeSendLog(logger, newMsg.guild, LOG_KEYS.messages, {
      title: 'تعديل رسالة',
      subtitle: `بواسطة ${newMsg.author?.tag || 'غير معروف'}`,
      description: `**الروم:** ${channelText}\n**قبل:** ${beforeText}\n**بعد:** ${afterText}`,
      color: 0xfee75c,
    });
  });

  client.on('guildMemberRemove', async (member) => {
    if (!member?.guild) return;
    const tag = member.user?.tag || member.id;

    await safeSendLog(logger, member.guild, LOG_KEYS.leave, {
      title: 'مغادرة عضو',
      subtitle: tag,
      description: `غادر <@${member.id}> السيرفر.`,
      color: 0x99aab5,
    });

    await safeSendLog(logger, member.guild, LOG_KEYS.members, {
      title: 'خروج عضو',
      subtitle: tag,
      description: `**ID:** ${member.id}`,
      color: 0xed4245,
    });
  });

  client.on('guildBanAdd', async (ban) => {
    if (!ban?.guild || !ban?.user) return;

    await safeSendLog(logger, ban.guild, LOG_KEYS.ban, {
      title: 'حظر عضو (Ban)',
      subtitle: ban.user.tag || ban.user.id,
      description: `تم حظر <@${ban.user.id}> (${ban.user.id}).`,
      color: 0xed4245,
    });
  });

  client.on('voiceStateUpdate', async (oldState, newState) => {
    const member = newState?.member || oldState?.member;
    if (!member || member.user?.bot) return;
    const guild = newState?.guild || oldState?.guild;
    if (!guild) return;

    const tag = member.user?.tag || member.id;

    if (!oldState?.channelId && newState?.channelId) {
      await safeSendLog(logger, guild, LOG_KEYS.voice, {
        title: 'دخول روم صوتي',
        subtitle: tag,
        description: `دخل إلى **${newState.channel?.name || newState.channelId}**`,
        color: 0x57f287,
      });
    } else if (oldState?.channelId && !newState?.channelId) {
      await safeSendLog(logger, guild, LOG_KEYS.voice, {
        title: 'خروج من روم صوتي',
        subtitle: tag,
        description: `خرج من **${oldState.channel?.name || oldState.channelId}**`,
        color: 0xed4245,
      });
    }
  });
}
