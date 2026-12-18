import { loadStore, saveStore } from '../services/store.js';

export async function handleTicketMessage(message) {
  if (message.author.bot || !message.guild) return;
  if (!message.channel?.name?.startsWith('ticket-')) return;

  const store = loadStore();
  const ticket = store.tickets.find((t) => t.channelId === message.channel.id);
  if (!ticket) return;

  ticket.messages.push({
    authorId: message.author.id,
    authorTag: message.author.tag,
    content: message.content || '[مرفق/إيمبد]',
    timestamp: new Date().toISOString(),
  });

  saveStore(store);
}
