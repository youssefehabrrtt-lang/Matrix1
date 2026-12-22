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

const RULES_BANNER_URL = process.env.RULES_BANNER_URL || process.env.BANNER_URL || '';

const RULES_EMBED_TEXT = [
  '# 📜 قوانين السيرفر',
  '',
  '## الالتزام بالنظام واجب على الجميع',
  '',
  '# 1. الاحترام المتبادل ومنع الإساءة أو الاستفزاز.',
  '',
  '# 2. ممنوع السبام أو نشر الروابط المشبوهة خارج القنوات المخصصة.',
  '',
  '# 3. الالتزام بفتح تيكيت للمشاكل والطلبات وعدم إزعاج الإدارة في الخاص.',
  '',
  '# 4. في الشِفتات والرومات الصوتية: يُمنع التلاعب أو استغلال النقاط.',
  '',
  '# 5. القرار الإداري يُنفذ أولاً، والاعتراض يكون عبر القنوات الرسمية.',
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
    color: 0x111214,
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

// مساعد موحد لقراءة روم اللوج الصحيح في ban / warn / softwarn / shift / points / ticket
export function getLogChannelId(store, guildId, type) {
  const cfg = store?.guildConfigs?.[guildId] || {};
  const map = {
    ban: cfg.banLogChannelId || store?.banLogChannelId,
    warn: cfg.warnLogChannelId || store?.warnLogChannelId,
    softwarn: cfg.softWarnLogChannelId || store?.softWarnLogChannelId,
    points: cfg.pointsLogChannelId || cfg.shiftLogChannelId || store?.pointsLogChannelId,
    shift: cfg.shiftLogChannelId || cfg.pointsLogChannelId,
    ticket: cfg.ticketLogChannelId || store?.ticketLogChannelId,
    ticketTranscript: cfg.ticketTranscriptChannelId || store?.ticketTranscriptChannelId,
    mod: cfg.modLogChannelId || store?.modLogChannelId,
  };
  return map[type] || map.mod || null;
}

export const data = new SlashCommandBuilder()
  .setName('build')
  .setDescription('بناء هيكل السيرفر أو التراجع عن كل ما أضافه /build')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sub) =>
    sub
      .setName('run')
      .setDescription('بناء السيرفر والرولات ونشر القواعد واللوحات وحفظ سجل الإضافات')
  )
  .addSubcommand((sub) =>
    sub
      .setName('unbuild')
      .setDescription('حذف كل الرولات والتشانلات والكاتيجوريز التي أضافها /build فقط')
      .addStringOption((o) =>
        o
          .setName('confirm')
          .setDescription('اكتب UNBUILD للتأكيد')
          .setRequired(true)
      )
  );

function normalizeChannelName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
}

function matchChannelRole(channelName, detected) {
  const n = normalizeChannelName(channelName);

  // تجاهل روم "تيكيتات الإدارة" القديمة نهائياً
  if (n.includes('تيكيتات-الادارة') || n.includes('تيكيتات-الإدارة')) {
    return null;
  }

  if (!detected.rulesChannelId && (n.includes('rules') || n.includes('قواعد') || n.includes('قوانين'))) {
    detected.rulesChannelId = channelName;
    return 'rules';
  }
  if (!detected.vacationChannelId && (n.includes('vacation') || n.includes('اجاز') || n.includes('إجاز'))) {
    detected.vacationChannelId = channelName;
    return 'vacation';
  }
  if (
    !detected.ticketChannelId &&
    (n.includes('فتح-التذكرة') ||
      n.includes('فتح-التذكره') ||
      n.includes('ticket') ||
      n.includes('تيكيت') ||
      n.includes('دعم')) &&
    !n.includes('log') &&
    !n.includes('لوج') &&
    !n.includes('سجل') &&
    !n.includes('transcript')
  ) {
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

  // اللوجات المتخصصة أولاً قبل اللوج العام
  if (
    !detected.ticketTranscriptChannelId &&
    (n.includes('transcript') || n.includes('سجل-التذاكر') || n.includes('سجل-التيكيت'))
  ) {
    detected.ticketTranscriptChannelId = channelName;
    return 'ticketTranscript';
  }
  if (
    !detected.ticketLogChannelId &&
    (n.includes('ticket-log') ||
      n.includes('لوج-التذاكر') ||
      n.includes('لوج-التيكيت') ||
      (n.includes('تذاكر') && (n.includes('log') || n.includes('لوج') || n.includes('سجل'))))
  ) {
    detected.ticketLogChannelId = channelName;
    return 'ticketLog';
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
  if (existing) return { channel: existing, created: false };
  const channel = await guild.channels.create({ name, type: ChannelType.GuildCategory });
  return { channel, created: true };
}

async function getOrCreateChannel(guild, { name, type, parentId }) {
  const existing = guild.channels.cache.find(
    (c) => c.type === type && c.name === name && c.parentId === parentId
  );
  if (existing) return { channel: existing, created: false };
  const channel = await guild.channels.create({ name, type, parent: parentId });
  return { channel, created: true };
}

async function getOrCreateRole(guild, { name, color }) {
  const existing = guild.roles.cache.find((r) => r.name === name);
  if (existing) {
    if (existing.color !== color) {
      await existing.setColor(color).catch((err) => {
        console.warn(`[BUILD ROLE COLOR WARN] ${name}:`, err?.message || err);
      });
    }
    return { role: existing, created: false };
  }
  const role = await guild.roles.create({
    name,
    color,
    mentionable: false,
    reason: 'إنشاء تلقائي عبر /build run',
  });
  return { role, created: true };
}

async function applyStaffCategoryPermissions(guild, category, roleIds) {
  const staffRoleIds = [
    roleIds.Owner,
    roleIds['Upper │ Management'],
    roleIds['MC │ Staff'],
  ].filter(Boolean);

  const overwrites = [
    {
      id: guild.roles.everyone.id,
      deny: [PermissionFlagsBits.ViewChannel],
    },
    ...staffRoleIds.map((roleId) => ({
      id: roleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.SendMessages,
      ],
    })),
  ];

  await category.permissionOverwrites.set(overwrites).catch((err) => {
    console.warn(`[BUILD PERMS WARN] ${category.name}:`, err?.message || err);
  });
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
  if (RULES_BANNER_URL) embed.setImage(RULES_BANNER_URL);
  await channel.send({ embeds: [embed] });
}

async function publishVacationPanel(channel) {
  if (typeof vacationCmd.buildVacationPanel === 'function') {
    const payload = await vacationCmd.buildVacationPanel();
    if (payload && (payload.embeds?.length || payload.components?.length || payload.content)) {
      await channel.send(payload);
      return;
    }
  }

  const embed = new EmbedBuilder()
    .setColor(0x3498db)
    .setDescription(
      [
        '# 🏖️ لوحة طلبات الإجازة',
        '',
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
    if (payload && (payload.embeds?.length || payload.components?.length || payload.content)) {
      await channel.send(payload);
      return;
    }
  }

  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setDescription(
      [
        '# 🎫 فتح التذكرة',
        '',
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
  const guild = interaction.guild;
  if (!guild) return;

  const subcommand = interaction.options.getSubcommand();
  if (subcommand === 'unbuild') {
    return handleBuildUnbuild(interaction, guild);
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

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
  const privateCategories = [];

  const store = loadStore() || {};
  store.buildSnapshots = store.buildSnapshots || {};
  const prevSnapshot = store.buildSnapshots[guild.id] || {
    categoryIds: [],
    channelIds: [],
    roleIds: [],
  };

  const snapshot = {
    categoryIds: [...prevSnapshot.categoryIds],
    channelIds: [...prevSnapshot.channelIds],
    roleIds: [...prevSnapshot.roleIds],
    createdAt: new Date().toISOString(),
  };

  // 1. بناء الكاتيجوريات والرومات
  for (const cat of categories) {
    const categoryName = cat.category || cat.name;
    if (!categoryName) continue;

    const { channel: parent, created: catCreated } = await getOrCreateCategory(guild, categoryName);
    if (catCreated) {
      createdChannels++;
      if (!snapshot.categoryIds.includes(parent.id)) snapshot.categoryIds.push(parent.id);
    }
    if (cat.privateToStaff) {
      privateCategories.push(parent);
    }

    for (const ch of cat.channels || cat.text || []) {
      const name = typeof ch === 'string' ? ch : ch.name;
      if (!name) continue;
      const isVoice = typeof ch === 'object' && ch.type === 'voice';

      const { channel, created } = await getOrCreateChannel(guild, {
        name,
        type: isVoice ? ChannelType.GuildVoice : ChannelType.GuildText,
        parentId: parent.id,
      });
      if (created) {
        createdChannels++;
        if (!snapshot.channelIds.includes(channel.id)) snapshot.channelIds.push(channel.id);
      }

      if (!isVoice) {
        const role = matchChannelRole(name, detected);
        if (role) channelsByRole[role] = channel;
      }
    }

    for (const vc of cat.voice || []) {
      const name = typeof vc === 'string' ? vc : vc.name;
      if (!name) continue;

      const { channel, created } = await getOrCreateChannel(guild, {
        name,
        type: ChannelType.GuildVoice,
        parentId: parent.id,
      });
      if (created) {
        createdChannels++;
        if (!snapshot.channelIds.includes(channel.id)) snapshot.channelIds.push(channel.id);
      }
    }
  }

  // 2. إنشاء الرولات وإسناد الأعضاء
  const roleIds = {};
  const fetchedCacheRef = { attempted: false, members: null };

  for (const roleCfg of ROLES_CONFIG) {
    const { role, created } = await getOrCreateRole(guild, roleCfg);
    roleIds[roleCfg.name] = role.id;
    if (created) {
      createdRoles++;
      if (!snapshot.roleIds.includes(role.id)) snapshot.roleIds.push(role.id);
    }

    for (const memberQuery of roleCfg.members || []) {
      const member = await findGuildMemberByQuery(guild, memberQuery, fetchedCacheRef);
      if (!member) {
        missingMembers.push(`${roleCfg.name}: ${memberQuery}`);
        continue;
      }
      if (!member.roles.cache.has(role.id)) {
        await member.roles.add(role.id, 'إسناد تلقائي عبر /build run').catch((err) => {
          console.warn(`[BUILD ROLE ASSIGN WARN] ${roleCfg.name} -> ${member.id}:`, err?.message || err);
        });
        assignedCount++;
      }
    }
  }

  for (const category of privateCategories) {
    await applyStaffCategoryPermissions(guild, category, roleIds);
  }

  // 3. حفظ أرقام الرومات واللوجات والرولات والـ snapshot في store.js
  store.guildConfigs = store.guildConfigs || {};
  const prevCfg = store.guildConfigs[guild.id] || {};
  const resolvedTicketLogId = channelsByRole.ticketLog?.id || prevCfg.ticketLogChannelId || null;
  const resolvedTicketTranscriptId =
    channelsByRole.ticketTranscript?.id || prevCfg.ticketTranscriptChannelId || null;

  store.guildConfigs[guild.id] = {
    ...prevCfg,
    rulesChannelId: channelsByRole.rules?.id || prevCfg.rulesChannelId || null,
    vacationChannelId: channelsByRole.vacation?.id || prevCfg.vacationChannelId || null,
    ticketChannelId: channelsByRole.ticket?.id || prevCfg.ticketChannelId || null,
    ticketLogChannelId: resolvedTicketLogId,
    ticketTranscriptChannelId: resolvedTicketTranscriptId,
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

  store.buildSnapshots[guild.id] = snapshot;
  saveStore(store);

  // 4. نشر القواعد واللوحات تلقائياً
  if (channelsByRole.rules) await publishRules(channelsByRole.rules);
  if (channelsByRole.vacation) await publishVacationPanel(channelsByRole.vacation);
  if (channelsByRole.ticket) await publishTicketPanel(channelsByRole.ticket);
  if (channelsByRole.shift) {
    await publishShiftPanel(channelsByRole.shift, {
      guildId: guild.id,
      logChannelId: channelsByRole.pointsLog?.id || null,
    });
  }
  if (resolvedTicketLogId && typeof ticketCmd.publishTicketControlPanel === 'function') {
    await ticketCmd.publishTicketControlPanel(guild, resolvedTicketLogId).catch((err) => {
      console.error('[BUILD TICKET CONTROL PANEL ERROR]:', err);
    });
  }

  const summaryLines = [
    '# تم بناء السيرفر والرولات',
    `## قنوات جديدة: ${createdChannels} | رولات جديدة: ${createdRoles} | إسناد: ${assignedCount}`,
    channelsByRole.rules ? `• القواعد: <#${channelsByRole.rules.id}>` : null,
    channelsByRole.vacation ? `• الإجازات: <#${channelsByRole.vacation.id}>` : null,
    channelsByRole.ticket ? `• فتح التذكرة: <#${channelsByRole.ticket.id}>` : null,
    resolvedTicketLogId ? `• لوج التذاكر: <#${resolvedTicketLogId}>` : null,
    resolvedTicketTranscriptId ? `• سجل التذاكر: <#${resolvedTicketTranscriptId}>` : null,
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
    '• لحذف كل ما أضافه هذا الأمر: `/build unbuild confirm:UNBUILD`',
  ].filter(Boolean);

  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setDescription(summaryLines.join('\n'));

  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);
  await interaction.editReply({ embeds: [embed] });
}

async function handleBuildUnbuild(interaction, guild) {
  const confirm = interaction.options.getString('confirm', true).trim();
  if (confirm !== 'UNBUILD') {
    return interaction.reply({
      content: '⚠️ تم الإلغاء. اكتب `UNBUILD` في خيار `confirm` للتأكيد.',
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const store = loadStore() || {};
  const snapshot = store.buildSnapshots?.[guild.id];
  if (!snapshot) {
    return interaction.editReply({
      content: 'ℹ️ لا يوجد سجل عناصر محفوظة من `/build run` لهذا السيرفر.',
    });
  }

  let deletedChannels = 0;
  let deletedCategories = 0;
  let deletedRoles = 0;
  let failedCount = 0;

  for (const chId of [...(snapshot.channelIds || [])].reverse()) {
    const ch = await guild.channels.fetch(chId).catch(() => null);
    if (!ch) continue;
    try {
      await ch.delete('تراجع عبر /build unbuild');
      deletedChannels++;
    } catch {
      failedCount++;
    }
  }

  for (const catId of [...(snapshot.categoryIds || [])].reverse()) {
    const cat = await guild.channels.fetch(catId).catch(() => null);
    if (!cat) continue;
    try {
      await cat.delete('تراجع عبر /build unbuild');
      deletedCategories++;
    } catch {
      failedCount++;
    }
  }

  for (const roleId of [...(snapshot.roleIds || [])].reverse()) {
    const role = await guild.roles.fetch(roleId).catch(() => null);
    if (!role) continue;
    if (!role.editable || role.managed) {
      failedCount++;
      continue;
    }
    try {
      await role.delete('تراجع عبر /build unbuild');
      deletedRoles++;
    } catch {
      failedCount++;
    }
  }

  delete store.buildSnapshots[guild.id];
  if (store.guildConfigs?.[guild.id]) {
    store.guildConfigs[guild.id] = {
      ...store.guildConfigs[guild.id],
      roleIds: {},
      unbuiltAt: new Date().toISOString(),
    };
  }
  saveStore(store);

  const embed = new EmbedBuilder()
    .setColor(0xe67e22)
    .setDescription(
      [
        '# 🧹 تم تنفيذ /build unbuild',
        `## رومات محذوفة: ${deletedChannels} | كاتيجوريز: ${deletedCategories} | رولات: ${deletedRoles}`,
        failedCount ? `• عناصر تعذّر حذفها أو غير قابلة للإدارة: ${failedCount}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    );

  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);
  await interaction.editReply({ embeds: [embed] });
}
