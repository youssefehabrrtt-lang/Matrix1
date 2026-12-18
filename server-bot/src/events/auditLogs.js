import { CHANNEL_NAMES } from '../config/structure.js';

export function registerAuditLogs(client, logger) {
  client.on('messageDelete', async (message) => {
    if (!message.guild || message.author?.bot) return;
    await logger.sendLog(message.guild, '💬┃لوج-الرسائل', {
      title: 'حذف رسالة',
      subtitle: `بواسطة ${message.author?.tag || 'غير معروف'}`,
      description: `**الروم:** ${message.channel}\n**المحتوى:** ${message.content || '[مرفق أو فارغ]'}`,
      color: 0xed4245,
    });
  });

  client.on('messageUpdate', async (oldMsg, newMsg) => {
    if (!newMsg.guild || newMsg.author?.bot) return;
    if (oldMsg.content === newMsg.content) return;
    await logger.sendLog(newMsg.guild, '💬┃لوج-الرسائل', {
      title: 'تعديل رسالة',
      subtitle: `بواسطة ${newMsg.author?.tag}`,
      description: `**الروم:** ${newMsg.channel}\n**قبل:** ${oldMsg.content || '-'}\n**بعد:** ${newMsg.content || '-'}`,
      color: 0xfee75c,
    });
  });

  client.on('guildMemberRemove', async (member) => {
    await logger.sendLog(member.guild, CHANNEL_NAMES.leave, {
      title: 'مغادرة عضو',
      subtitle: member.user.tag,
      description: `غادر <@${member.id}> السيرفر.`,
      color: 0x99aab5,
    });
    await logger.sendLog(member.guild, '👤┃لوج-الأعضاء', {
      title: 'خروج عضو',
      subtitle: member.user.tag,
      description: `**ID:** ${member.id}`,
      color: 0xed4245,
    });
  });

  client.on('guildBanAdd', async (ban) => {
    await logger.sendLog(ban.guild, '🔨┃لوج-الباند-والطرد', {
      title: 'حظر عضو (Ban)',
      subtitle: ban.user.tag,
      description: `تم حظر <@${ban.user.id}> (${ban.user.id}).`,
      color: 0xed4245,
    });
  });

  client.on('voiceStateUpdate', async (oldState, newState) => {
    const member = newState.member || oldState.member;
    if (!member || member.user.bot) return;
    const guild = newState.guild || oldState.guild;

    if (!oldState.channelId && newState.channelId) {
      await logger.sendLog(guild, '🎙️┃لوج-الصوت', {
        title: 'دخول روم صوتي',
        subtitle: member.user.tag,
        description: `دخل إلى **${newState.channel?.name}**`,
        color: 0x57f287,
      });
    } else if (oldState.channelId && !newState.channelId) {
      await logger.sendLog(guild, '🎙️┃لوج-الصوت', {
        title: 'خروج من روم صوتي',
        subtitle: member.user.tag,
        description: `خرج من **${oldState.channel?.name}**`,
        color: 0xed4245,
      });
    }
  });
}
