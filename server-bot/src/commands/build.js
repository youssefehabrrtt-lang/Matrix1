import {
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} from 'discord.js';
import { SERVER_STRUCTURE } from '../config/structure.js';
import { loadStore, saveStore } from '../services/store.js';
import * as vacationCmd from './vacation.js';
import * as ticketCmd from './ticket.js';
import { publishShiftPanel } from './shift.js';

const RULES_EMBED_TEXT = [
  '# 📜 قوانين السيرفر',
  '## الالتزام بالنظام واجب على الجميع',
  '1. الاحترام المتبادل ومنع الإساءة أو الاستفزاز.',
  '2. ممنوع السبام أو نشر الروابط المشبوهة خارج القنوات المخصصة.',
  '3. الالتزام بفتح تيكيت للمشاكل والطلبات وعدم إزعاج الإدارة في الخاص.',
  '4. في الشِفتات والرومات الصوتية: يُمنع التلاعب أو استغلال النقاط.',
  '5. القرار الإداري يُنفذ أولاً، والاعتراض يكون عبر القنوات الرسمية.',
].join('\n');

// تعريف الرولات المطلوبة (استبدل الأسماء بـ IDs حقيقية لو عندك لتأكيد الإسناد 100%)
const ROLES_CONFIG = [
  {
    name: 'Owner',
    color: 0x9b59b6,
    members: ['زياد', 'حمو البوص', 'ماتركس', 'يوسف إيهاب', 'بودي', 'عبد الرحمن'],
  },
  {
    name: 'MC │ Developer',
    color: 0x3b0000,
    members: [],
  },
  {
    name: 'MC │ Designer',
    color: 0xffffff,
    members: ['زياد', 'بودي'],
  },
  {
    name: 'Upper │ Management',
    color: 0x9b59b6,
    members: [],
  },
  {
    name: 'MC │ Staff',
    color: 0x000000,
    members: [],
  },
  {
    name: 'Ex-Mod',
    color: 0xe74c3c,
    members: [],
  },
  {
    name: 'Mod',
    color: 0x9b59b6,
    members: [],
  },
  {
    name: 'Trainee Moderator',
    color: 0xf1c40f,
    members: [],
  },
  {
    name: 'MC │ VIP',
    color: 0xf1c40f,
    members: [],
  },
  {
    name: 'MC │ OG Member',
    color: 0xffc329,
    members: [],
  },
  {
    name: '✅ Member',
    color: 0x57f287,
    members: [],
  },
  {
    name: 'Girl',
    color: 0xe91a63,
    members: [],
  },
  {
    name: 'Boy',
    color: 0x3498bd,
    members: [],
  },
];

export const data = new SlashCommandBuilder()
  .setName('build')
  .setDescription('بناء هيكل السيرفر والرولات ونشر القواعد واللوحات وربط اللوجات تلقائياً')
  .setNameLocalization('ar', 'بناء')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

function normalizeChannelName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
}

function matchChannelRole(channelName, detected) {
  const n = normalizeChannelName(channelName);

  if (!detected.rulesChannelId && (n.includes('rules') || n.includes('قواعد') || n.includes('قوانين'))) {
    detected.rulesChannelId = channelName;
    return 'rules';
  }
  if (!detected.vacationChannelId && (n.includes('vacation') || n.includes('اجاز') || n.includes('إجاز'))) {
    detected.vacationChannelId = channelName;
    return 'vacation';
  }
  if (!detected.ticketChannelId && (n.includes('ticket') || n.includes('تيكيت') || n.includes('دعم'))) {
    detected.ticketChannelId = channelName;
    return 'ticket';
  }
  if (!detected.shiftChannelId && (n.includes('shift') || n.includes('شفت') || n.includes('دوام'))) {
    detected.shiftChannelId = channelName;
    return 'shift';
  }
  if (!detected.aiChannelId && (n.includes('ai') || n.includes('ذكاء'))) {
    detected.aiChannelId = channelName;
    return 'ai';
  }
  if (!detected.pointsLogChannelId && (n.includes('points') || n.includes('نقاط'))) {
    detected.pointsLogChannelId = channelName;
    return 'pointsLog';
  }
  if (!detected.banLogChannelId && (n.includes('ban') || n.includes('بان'))) {
    detected.banLogChannelId = channelName;
    return 'banLog';
  }
  if (!detected.softWarnLogChannelId && (n.includes('soft') || n.includes('سوفت'))) {
    detected.softWarnLogChannelId = channelName;
    return 'softWarnLog';
  }
  if (!detected.warnLogChannelId && (n.includes('warn') || n.includes('تحذير') || n.includes('وورن'))) {
    detected.warnLogChannelId = channelName;
    return 'warnLog';
  }
  if (!detected.modLogChannelId && (n.includes('log') || n.includes('لوج') || n.includes('سجل'))) {
    detected.modLogChannelId = channelName;
    return 'modLog';
  }
  return null;
}

async function getOrCreateCategory(guild, name) {
  const existing = guild.channels.cache.find(
    (c) => c.type === ChannelType.GuildCategory && c.name === name
  );
  if (existing) return existing;
  return guild.channels.create({ name, type: ChannelType.GuildCategory });
}

async function getOrCreateChannel(guild, { name, type, parentId }) {
  const existing = guild.channels.cache.find(
    (c) => c.type === type && c.name === name && c.parentId === parentId
  );
  if (existing) return existing;
  return guild.channels.create({ name, type, parent: parentId });
}

async function getOrCreateRole(guild, { name, color }) {
  const existing = guild.roles.cache.find((r) => r.name === name);
  if (existing) {
    if (existing.color !== color) {
      await existing.setColor(color).catch(() => {});
    }
    return { role: existing, created: false };
  }
  const role = await guild.roles.create({
    name,
    color,
    mentionable: false,
    reason: 'إنشاء تلقائي عبر /build',
  });
  return { role, created: true };
}

async function findGuildMemberByQuery(guild, query, fetchedCacheRef) {
  const cleaned = String(query || '').trim();
  if (!cleaned) return null;

  const idMatch = cleaned.match(/^<@!?(\d{15,22})>$/) || cleaned.match(/^(\d{15,22})$/);
  if (idMatch) {
    return (
      guild.members.cache.get(idMatch[1]) ||
      (await guild.members.fetch(idMatch[1]).catch(() => null))
    );
  }

  const lower = cleaned.toLowerCase();
  const matchInCollection = (col) =>
    col.find(
      (m) =>
        m.displayName?.toLowerCase() === lower ||
        m.user?.username?.toLowerCase() === lower ||
        m.user?.globalName?.toLowerCase() === lower
    ) || null;

  const cached = matchInCollection(guild.members.cache);
  if (cached) return cached;

  if (!fetchedCacheRef.attempted) {
    fetchedCacheRef.attempted = true;
    fetchedCacheRef.members = await guild.members.fetch().catch(() => null);
  }

  return fetchedCacheRef.members ? matchInCollection(fetchedCacheRef.members) : null;
}

async function publishRules(channel) {
  const embed = new EmbedBuilder().setColor(0x2b2d31).setDescription(RULES_EMBED_TEXT);
  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);
  await channel.send({ embeds: [embed] });
}

async function publishVacationPanel(channel) {
  if (typeof vacationCmd.buildVacationPanel === 'function') {
    const payload = await vacationCmd.buildVacationPanel();
    await channel.send(payload);
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(0x3498db)
    .setDescription(
      [
        '# 🏖️ لوحة طلبات الإجازة',
        '## قدّم طلب إجازتك من الزر بالأسفل',
        'سيتم مراجعة الطلب من قِبل الإدارة العليا والرد عليه في نفس السياق.',
      ].join('\n')
    );
  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('vac_open_modal')
      .setLabel('تقديم طلب إجازة')
      .setStyle(ButtonStyle.Primary)
  );

  await channel.send({ embeds: [embed], components: [row] });
}

async function publishTicketPanel(channel) {
  if (typeof ticketCmd.buildTicketPanel === 'function') {
    const payload = await ticketCmd.buildTicketPanel();
    await channel.send(payload);
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setDescription(
      [
        '# 🎫 نظام التيكيتات',
        '## افتح تيكيت للدعم أو الاستفسارات',
        'بعد حل المشكلة يمكنك تقييم الخدمة لتحديد نقاط الشِفت.',
      ].join('\n')
    );
  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket_open')
      .setLabel('فتح تيكيت')
      .setStyle(ButtonStyle.Success)
  );

  await channel.send({ embeds: [embed], components: [row] });
}

export async function execute(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guild = interaction.guild;
  if (!guild) return;

  const categories = Array.isArray(SERVER_STRUCTURE)
    ? SERVER_STRUCTURE
    : Object.entries(SERVER_STRUCTURE || {}).map(([name, cfg]) => ({
        name,
        ...(cfg || {}),
      }));

  let createdChannels = 0;
  let createdRoles = 0;
  let assignedCount = 0;
  const missingMembers = [];
  const detected = {};
  const channelsByRole = {};

  // 1. بناء الكاتيجوريات والرومات
  for (const cat of categories) {
    const categoryName = cat.category || cat.name;
    if (!categoryName) continue;

    const existedBefore = guild.channels.cache.some(
      (c) => c.type === ChannelType.GuildCategory && c.name === categoryName
    );
    const parent = await getOrCreateCategory(guild, categoryName);
    if (!existedBefore) createdChannels++;

    for (const ch of cat.channels || cat.text || []) {
      const name = typeof ch === 'string' ? ch : ch.name;
      if (!name) continue;

      const chExisted = guild.channels.cache.some(
        (c) => c.type === ChannelType.GuildText && c.name === name && c.parentId === parent.id
      );
      const channel = await getOrCreateChannel(guild, {
        name,
        type: ChannelType.GuildText,
        parentId: parent.id,
      });
      if (!chExisted) createdChannels++;

      const role = matchChannelRole(name, detected);
      if (role) channelsByRole[role] = channel;
    }

    for (const vc of cat.voice || []) {
      const name = typeof vc === 'string' ? vc : vc.name;
      if (!name) continue;

      const vcExisted = guild.channels.cache.some(
        (c) => c.type === ChannelType.GuildVoice && c.name === name && c.parentId === parent.id
      );
      await getOrCreateChannel(guild, {
        name,
        type: ChannelType.GuildVoice,
        parentId: parent.id,
      });
      if (!vcExisted) createdChannels++;
    }
  }

  // 2. إنشاء الرولات وإسناد الأعضاء
  const roleIds = {};
  const fetchedCacheRef = { attempted: false, members: null };

  for (const roleCfg of ROLES_CONFIG) {
    const { role, created } = await getOrCreateRole(guild, roleCfg);
    roleIds[roleCfg.name] = role.id;
    if (created) createdRoles++;

    for (const memberQuery of roleCfg.members || []) {
      const member = await findGuildMemberByQuery(guild, memberQuery, fetchedCacheRef);
      if (!member) {
        missingMembers.push(`${roleCfg.name}: ${memberQuery}`);
        continue;
      }
      if (!member.roles.cache.has(role.id)) {
        await member.roles.add(role.id, 'إسناد تلقائي عبر /build').catch(() => {});
        assignedCount++;
      }
    }
  }

  // 3. نشر القواعد واللوحات تلقائياً
  if (channelsByRole.rules) await publishRules(channelsByRole.rules);
  if (channelsByRole.vacation) await publishVacationPanel(channelsByRole.vacation);
  if (channelsByRole.ticket) await publishTicketPanel(channelsByRole.ticket);
  if (channelsByRole.shift) {
    await publishShiftPanel(channelsByRole.shift, {
      guildId: guild.id,
      logChannelId: channelsByRole.pointsLog?.id || null,
    });
  }

  // 4. حفظ أرقام الرومات واللوجات والرولات في store.js
  const store = loadStore();
  store.guildConfigs = store.guildConfigs || {};
  const prevCfg = store.guildConfigs[guild.id] || {};

  store.guildConfigs[guild.id] = {
    ...prevCfg,
    rulesChannelId: channelsByRole.rules?.id || prevCfg.rulesChannelId || null,
    vacationChannelId: channelsByRole.vacation?.id || prevCfg.vacationChannelId || null,
    ticketChannelId: channelsByRole.ticket?.id || prevCfg.ticketChannelId || null,
    shiftChannelId: channelsByRole.shift?.id || prevCfg.shiftChannelId || null,
    shiftLogChannelId:
      channelsByRole.pointsLog?.id || prevCfg.shiftLogChannelId || null,
    aiChannelId: channelsByRole.ai?.id || prevCfg.aiChannelId || null,
    pointsLogChannelId: channelsByRole.pointsLog?.id || prevCfg.pointsLogChannelId || null,
    banLogChannelId: channelsByRole.banLog?.id || prevCfg.banLogChannelId || null,
    warnLogChannelId: channelsByRole.warnLog?.id || prevCfg.warnLogChannelId || null,
    softWarnLogChannelId:
      channelsByRole.softWarnLog?.id || prevCfg.softWarnLogChannelId || null,
    modLogChannelId: channelsByRole.modLog?.id || prevCfg.modLogChannelId || null,
    roleIds,
    updatedAt: new Date().toISOString(),
  };

  if (channelsByRole.ai?.id) {
    store.aiChannelId = channelsByRole.ai.id;
  }

  saveStore(store);

  const summaryLines = [
    '# تم بناء السيرفر والرولات',
    `## قنوات جديدة: ${createdChannels} | رولات جديدة: ${createdRoles} | إسناد: ${assignedCount}`,
    channelsByRole.rules ? `• القواعد: <#${channelsByRole.rules.id}>` : null,
    channelsByRole.vacation ? `• الإجازات: <#${channelsByRole.vacation.id}>` : null,
    channelsByRole.ticket ? `• التيكيتات: <#${channelsByRole.ticket.id}>` : null,
    channelsByRole.shift ? `• لوحة الشِفت: <#${channelsByRole.shift.id}>` : null,
    channelsByRole.ai ? `• الذكاء الاصطناعي: <#${channelsByRole.ai.id}>` : null,
    channelsByRole.pointsLog ? `• لوج النقاط والشِفتات: <#${channelsByRole.pointsLog.id}>` : null,
    channelsByRole.banLog ? `• لوج البان: <#${channelsByRole.banLog.id}>` : null,
    channelsByRole.warnLog ? `• لوج التحذيرات: <#${channelsByRole.warnLog.id}>` : null,
    channelsByRole.softWarnLog
      ? `• لوج السوفت وورن: <#${channelsByRole.softWarnLog.id}>`
      : null,
    missingMembers.length
      ? `• أعضاء لم يُعثر عليهم (استبدلهم بـ User ID): ${missingMembers.join('، ')}`
      : null,
  ].filter(Boolean);

  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setDescription(summaryLines.join('\n'));

  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);
  await interaction.editReply({ embeds: [embed] });
}
