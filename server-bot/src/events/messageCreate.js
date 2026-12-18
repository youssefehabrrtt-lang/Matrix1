import { loadStore, saveStore } from '../services/store.js';

export async function handleTicketMessage(message) {
  if (!message?.author || message.author.bot || !message.guild) return;
  if (!message.channel?.name?.startsWith('ticket-')) return;

  const store = loadStore();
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

  ticket.messages.push({
    id: message.id,
    authorId: message.author.id,
    authorTag: message.author.tag,
    content: contentText,
    attachments: attachmentsUrls,
    timestamp: new Date().toISOString(),
  });

  ticket.lastMessageAt = new Date().toISOString();

  saveStore(store);
}
