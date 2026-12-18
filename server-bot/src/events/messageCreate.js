import { loadStore, saveStore } from '../services/store.js';

export async function handleTicketMessage(message) {
  try {
    if (!message?.author || message.author.bot || !message.guild) return;

    const channelName = message.channel?.name || '';
    const isTicketChannel =
      channelName.startsWith('ticket-') ||
      channelName.startsWith('🎫ticket-') ||
      channelName.includes('ticket-');

    if (!isTicketChannel) return;

    const store = loadStore();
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

    saveStore(store);
  } catch (err) {
    console.error('[TICKET MESSAGE LOG ERROR]:', err);
  }
}
