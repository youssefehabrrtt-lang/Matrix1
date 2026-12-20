import { loadStore, saveStore } from '../services/store.js';

function isStaffTicketMessage(message, ticket) {
  if (message.author.id === ticket.userId || message.author.id === ticket.ownerId) {
    return false;
  }

  const member = message.member;
  if (!member) return true;

  if (
    member.permissions?.has?.('Administrator') ||
    member.permissions?.has?.('ManageGuild') ||
    member.permissions?.has?.('ManageChannels')
  ) {
    return true;
  }

  const roleNames = member.roles?.cache?.map((r) => r.name.toLowerCase()) || [];
  return roleNames.some((n) =>
    ['support', 'staff', 'mod', 'moderator', 'admin', 'سبورت', 'دعم', 'إدارة'].some((k) =>
      n.includes(k)
    )
  );
}

export async function handleTicketMessage(message) {
  try {
    if (!message?.author || message.author.bot || !message.guild) return;

    const channelName = message.channel?.name || '';
    const isTicketChannel =
      channelName.startsWith('ticket-') ||
      channelName.startsWith('🎫ticket-') ||
      channelName.includes('ticket-');

    if (!isTicketChannel) return;

    const store = loadStore() || {};
    if (!Array.isArray(store.tickets)) {
      store.tickets = [];
    }

    const ticket = store.tickets.find((t) => t.channelId === message.channel.id);
    if (!ticket) return;
    if (ticket.status === 'closed' || ticket.status === 'deleted') return;

    if (!Array.isArray(ticket.messages)) {
      ticket.messages = [];
    }

    const attachmentsUrls = message.attachments?.size
      ? [...message.attachments.values()].map((att) => att.url)
      : [];

    const contentText = message.content?.trim()
      ? message.content.trim()
      : attachmentsUrls.length
        ? '[مرفق]'
        : '[إيمبد / رسالة بدون نص]';

    const nowIso = new Date().toISOString();

    ticket.messages.push({
      id: message.id,
      authorId: message.author.id,
      authorTag: message.author.tag,
      content: contentText,
      attachments: attachmentsUrls,
      timestamp: nowIso,
    });

    ticket.lastMessageAt = nowIso;

    if (isStaffTicketMessage(message, ticket)) {
      ticket.lastStaffId = message.author.id;
      ticket.assignedTo ??= message.author.id;
      ticket.staffParticipants = [
        ...new Set([...(ticket.staffParticipants || []), message.author.id]),
      ];
    }

    saveStore(store);
  } catch (err) {
    console.error('[TICKET MESSAGE LOG ERROR]:', err);
  }
}
