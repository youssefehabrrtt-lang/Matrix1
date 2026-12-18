import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
  AttachmentBuilder,
} from 'discord.js';
import { loadStore } from '../services/store.js';

function getUpperMgmtRoleId() {
  return (
    process.env.UPPER_MANAGEMENT_ROLE_ID ||
    process.env.VACATION_APPROVER_ROLE_ID ||
    process.env.TICKET_STAFF_ROLE_ID ||
    null
  );
}

function canViewVacationLogs(member) {
  if (!member) return false;
  if (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageGuild)
  ) {
    return true;
  }
  const roleId = getUpperMgmtRoleId();
  return roleId ? member.roles?.cache?.has(roleId) : false;
}

function formatVacStatus(status) {
  if (status === 'approved') return 'موافقة الإدارة العليا ✅';
  if (status === 'rejected') return 'رفض الإدارة العليا ❌';
  return 'قيد نظر الإدارة العليا ⏳';
}

export const data = new SlashCommandBuilder()
  .setName('vacation-logs')
  .setDescription('عرض سجل لوج الإجازات للإدارة العليا')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction) {
  if (!canViewVacationLogs(interaction.member)) {
    return interaction.reply({
      content: '❌ هذا الأمر مخصص للإدارة العليا فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const store = loadStore();
  const vacations = Array.isArray(store.vacations) ? store.vacations : [];

  if (!vacations.length) {
    return interaction.reply({
      content: '📭 لا توجد أي سجلات إجازات حتى الآن.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const ordered = [...vacations].reverse();

  const lines = ordered.map((v, idx) => {
    const num = v.ticketNumber || v.id || idx + 1;
    const user = v.userTag || (v.userId ? `<@${v.userId}>` : 'غير معروف');
    const status = formatVacStatus(v.status);
    const reviewer = v.reviewedBy ? `<@${v.reviewedBy}>` : 'لم يُبتّ بعد';
    const date = v.createdAt ? new Date(v.createdAt).toLocaleString('ar-EG') : 'غير محدد';

    return [
      `• **إجازة #${num}** | العضو: ${user} | الحالة: ${status}`,
      `  السبب: ${v.reason || 'غير مذكور'} | قرار الإدارة: ${reviewer} | التاريخ: ${date}`,
    ].join('\n');
  });

  const textReport = ordered
    .map(
      (v, idx) =>
        `إجازة #${v.ticketNumber || v.id || idx + 1} | العضو: ${v.userTag || v.userId} | الحالة: ${v.status || 'pending'}\nالسبب: ${v.reason || ''}\nالقرار بواسطة: ${v.reviewedBy || 'لا يوجد'}\nالتاريخ: ${v.createdAt || ''}`
    )
    .join('\n----------------------------------------\n');

  const attachment = new AttachmentBuilder(Buffer.from(textReport, 'utf8'), {
    name: 'vacation-logs.txt',
  });

  const preview = lines.slice(0, 15).join('\n');
  const description =
    preview.length > 3800
      ? `${preview.slice(0, 3780)}\n... (راجع الملف المرفق لكامل اللوج)`
      : preview;

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`🏖️ لوج الإجازات — الإدارة العليا (${ordered.length})`)
    .setDescription(description)
    .setTimestamp();

  return interaction.reply({
    embeds: [embed],
    files: [attachment],
    flags: MessageFlags.Ephemeral,
  });
}
