import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
  AttachmentBuilder,
} from 'discord.js';
import { loadStore } from '../services/store.js';

const PURPLE_ACCENT = 0x8b5cf6;

function getUpperMgmtRoleId(guildId, store) {
  const envRoleId =
    process.env.UPPER_MANAGEMENT_ROLE_ID ||
    process.env.VACATION_APPROVER_ROLE_ID ||
    process.env.TICKET_STAFF_ROLE_ID ||
    null;

  if (envRoleId) return envRoleId;
  return store?.guildConfigs?.[guildId]?.roleIds?.['Upper │ Management'] || null;
}

function canViewVacationLogs(member, store) {
  if (!member) return false;
  if (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageGuild)
  ) {
    return true;
  }
  const roleId = getUpperMgmtRoleId(member.guild?.id, store);
  return roleId ? member.roles?.cache?.has(roleId) : false;
}

function formatVacStatus(status) {
  if (status === 'approved') return 'موافقة الإدارة العليا ✅';
  if (status === 'rejected') return 'رفض الإدارة العليا ❌';
  return 'قيد نظر الإدارة العليا ⏳';
}

function buildSafePreview(lines, maxLength = 3750) {
  const output = [];
  let current = 0;

  for (const line of lines.slice(0, 15)) {
    const addition = output.length ? `\n${line}` : line;
    if (current + addition.length > maxLength) {
      output.push('... (راجع الملف المرفق لكامل اللوج)');
      break;
    }
    output.push(line);
    current += addition.length;
  }

  return output.join('\n');
}

export const data = new SlashCommandBuilder()
  .setName('vacation-logs')
  .setDescription('عرض سجل لوج الإجازات للإدارة العليا')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction) {
  const store = loadStore() || {};

  if (!canViewVacationLogs(interaction.member, store)) {
    return interaction.reply({
      content: '❌ هذا الأمر مخصص للإدارة العليا فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const guildId = interaction.guildId;
  const allVacations = Array.isArray(store.vacations) ? store.vacations : [];
  const vacations = guildId
    ? allVacations.filter((v) => !v?.guildId || v.guildId === guildId)
    : allVacations;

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

  const cfg = store?.guildConfigs?.[guildId] || {};
  const logChannelId = cfg.vacationLogChannelId || cfg.modLogChannelId || null;
  const preview = buildSafePreview(lines);
  const description = logChannelId
    ? `${preview}\n\n📌 **روم اللوج المربوط:** <#${logChannelId}>`
    : preview;

  const embed = new EmbedBuilder()
    .setColor(PURPLE_ACCENT)
    .setTitle(`🏖️ لوج الإجازات — الإدارة العليا (${ordered.length})`)
    .setDescription(description)
    .setFooter({ text: `الإجمالي: ${ordered.length}` })
    .setTimestamp();

  return interaction.reply({
    embeds: [embed],
    files: [attachment],
    flags: MessageFlags.Ephemeral,
  });
}
