import { PermissionFlagsBits } from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

function getConfiguredStaffRoleIds(store, guildId) {
  const ids = new Set();
  for (const key of [
    'TICKET_STAFF_ROLE_ID',
    'UPPER_MANAGEMENT_ROLE_ID',
    'VACATION_APPROVER_ROLE_ID',
  ]) {
    const val = process.env[key];
    if (val && String(val).trim()) ids.add(String(val).trim());
  }

  const roleIds = store?.guildConfigs?.[guildId]?.roleIds || {};
  for (const name of ['Owner', 'Upper │ Management', 'MC │ Staff', 'Mod', 'Trainee Moderator']) {
    if (roleIds[name]) ids.add(roleIds[name]);
  }
  return ids;
}

function isStaffTicketMessage(message, ticket, store) {
  const ownerId = ticket.ownerId || ticket.userId;
  if (ownerId && message.author.id === ownerId) {
    return false;
  }

  const member = message.member;
  if (!member) return true;

  if (
    member.permissions?.has?.(PermissionFlagsBits.Administrator) ||
    member.permissions?.has?.(PermissionFlagsBits.ManageGuild) ||
    member.permissions?.has?.(PermissionFlagsBits.ManageChannels)
  ) {
    return true;
  }

  const configuredIds = getConfiguredStaffRoleIds(store, message.guildId);
  if (configuredIds.size && member.roles?.cache?.some((r) => configuredIds.has(r.id))) {
    return true;
  }

  const roleNames = member.roles?.cache?.map((r) => String(r.name || '').toLowerCase()) || [];
  return roleNames.some((n) =>
    ['support', 'staff', 'mod', 'moderator', 'admin', 'سبورت', 'دعم', 'إدارة'].some((k) =>
      n.includes(k)
    )
  );
}

export async function handleTicketMessage(message) {
  try {
    if (!message?.author || message.author.bot || !message.guild || !message.channel) {
      return;
    }

    const channelName = String(message.channel.name || '');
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

    if (ticket.messages.some((m) => m.id === message.id)) {
      return;
    }

    const attachmentsUrls = message.attachments?.size
      ? [...message.attachments.values()].map((att) => att.url).filter(Boolean)
      : [];

    const contentText = message.partial
      ? '[رسالة قديمة غير محفوظة في الكاش]'
      : message.content?.trim()
        ? message.content.trim()
        : attachmentsUrls.length
          ? '[مرفق]'
          : '[إيمبد / رسالة بدون نص]';

    const nowIso = new Date().toISOString();

    ticket.messages.push({
      id: message.id,
      authorId: message.author.id,
      authorTag: message.author.tag || message.author.username || message.author.id,
      content: contentText,
      attachments: attachmentsUrls,
      timestamp: nowIso,
    });

    ticket.lastMessageAt = nowIso;

    if (isStaffTicketMessage(message, ticket, store)) {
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

export async function execute(message) {
  await handleTicketMessage(message);
}
