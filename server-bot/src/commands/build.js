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

const PURPLE_ACCENT = 0x8b5cf6;
const RULES_ACCENT = 0xf1c40f;
const WELCOME_ACCENT = 0x2b2d31;
const SOCIAL_ACCENT = 0xf1c40f;

const DEFAULT_WELCOME_BANNER_URL = '';

const RULES_BANNER_URL = process.env.RULES_BANNER_URL || process.env.BANNER_URL || '';
const WELCOME_BANNER_URL =
  process.env.WELCOME_BANNER_URL || process.env.BANNER_URL || DEFAULT_WELCOME_BANNER_URL;
const SOCIAL_BANNER_URL = process.env.SOCIAL_BANNER_URL || process.env.BANNER_URL || '';

const DEFAULT_LIVE_ACCOUNT_URL = 'https://kick.com/matrix332';
const SOCIAL_LIVE_ACCOUNT_URL =
  process.env.SOCIAL_LIVE_ACCOUNT_URL || process.env.KICK_LIVE_URL || DEFAULT_LIVE_ACCOUNT_URL;
const SOCIAL_TIKTOK_URL = process.env.SOCIAL_TIKTOK_URL || '';
const SOCIAL_LIVE_WEBHOOK_URL = process.env.SOCIAL_LIVE_WEBHOOK_URL || '';
const SOCIAL_TIKTOK_WEBHOOK_URL = process.env.SOCIAL_TIKTOK_WEBHOOK_URL || '';
const SOCIAL_ACCOUNT_WEBHOOK_URL = process.env.SOCIAL_ACCOUNT_WEBHOOK_URL || '';

const SOCIAL_ACCOUNTS_TEXT =
  process.env.SOCIAL_ACCOUNTS_TEXT ||
  [
    `• **Kick:** ${SOCIAL_LIVE_ACCOUNT_URL}`,
    SOCIAL_TIKTOK_URL ? `• **TikTok:** ${SOCIAL_TIKTOK_URL}` : '• **TikTok:** في انتظار إضافة الرابط.',
  ].join('\n');

const RULES_EMBED_TEXT = [
  'الالتزام بالنظام واجب على الجميع.',
  '',
  '**1. الاحترام:** الاحترام المتبادل ومنع الإساءة أو الاستفزاز. •',
  '',
  '**2. الروابط والسبام:** ممنوع السبام أو نشر الروابط المشبوهة خارج القنوات المخصصة. •',
  '',
  '**3. التذاكر والخاص:** الالتزام بفتح تيكيت للمشاكل والطلبات وعدم إزعاج الإدارة في الخاص. •',
  '',
  '**4. الرومات الصوتية:** في الرومات الصوتية يُمنع التلاعب أو الإزعاج أو استغلال الصلاحيات. •',
  '',
  '**5. القرارات الإدارية:** القرار الإداري يُنفذ أولاً، والاعتراض يكون عبر القنوات الرسمية. •',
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

// مساعد موحد لقراءة روم اللوج الصحيح في ban / warn / softwarn / points / ticket / voice
export function getLogChannelId(store, guildId, type) {
  const cfg = store?.guildConfigs?.[guildId] || {};
  const map = {
    ban: cfg.banLogChannelId || store?.banLogChannelId,
    warn: cfg.warnLogChannelId || store?.warnLogChannelId,
    softwarn: cfg.softWarnLogChannelId || store?.softWarnLogChannelId,
    points: cfg.pointsLogChannelId || store?.pointsLogChannelId,
    ticket: cfg.ticketLogChannelId || store?.ticketLogChannelId,
    ticketTranscript: cfg.ticketTranscriptChannelId || store?.ticketTranscriptChannelId,
    voice: cfg.voiceLogChannelId || store?.voiceLogChannelId,
    mod: cfg.modLogChannelId || store?.modLogChannelId,
  };
  return map[type] || map.mod || null;
}

export function buildLiveStreamPayload({ streamUrl, accountUrl, text } = {}) {
  const targetUrl = streamUrl || accountUrl || SOCIAL_LIVE_ACCOUNT_URL || DEFAULT_LIVE_ACCOUNT_URL;
  const heading = text || 'إحنا فاتحين دلوقتي';
  const lines = [heading];
  if (targetUrl) lines.push(targetUrl);

  const embed = new EmbedBuilder()
    .setColor(SOCIAL_ACCENT)
    .setAuthor({ name: '🎬 | Live • Now' })
    .setDescription(targetUrl ? `${heading}\n${targetUrl}` : heading)
    .setTimestamp();

  if (SOCIAL_BANNER_URL) embed.setImage(SOCIAL_BANNER_URL);

  return {
    content: `@everyone\n${lines.join('\n')}`,
    embeds: [embed],
    allowedMentions: { parse: ['everyone'] },
  };
}

export function buildWelcomePayload(member, refs = {}) {
  const guild = member.guild;
  const user = member.user;
  const guildName = guild?.name || 'Server';
  const rulesMention = refs.rulesChannelId ? `<#${refs.rulesChannelId}>` : '#rules';
  const chatMention = refs.chatChannelId ? `<#${refs.chatChannelId}>` : '#general';
  const feedMention = refs.liveChannelId ? `<#${refs.liveChannelId}>` : '#live-now';
  const ticketMention = refs.vacationChannelId ? `<#${refs.vacationChannelId}>` : '#ticket';

  const embed = new EmbedBuilder()
    .setColor(WELCOME_ACCENT)
    .setTitle('Welcome!')
    .setAuthor({
      name: `${guildName} • أهلاً بك`,
      iconURL: guild?.iconURL({ extension: 'png', size: 128 }) || undefined,
    })
    .setThumbnail(user.displayAvatarURL({ extension: 'png', size: 256 }))
    .setDescription(
      [
        `**${guildName}** في أهلاً بك <@${user.id}>`,
        'نورت السيرفر يا غالي ✨',
        '',
        `say hi in ${chatMention}`,
        '',
        '📖 **مرشد السيرفر**',
        `• القوانين: ${rulesMention}`,
        `• البث والمنشورات: ${feedMention}`,
        `• الشات العام: ${chatMention}`,
        `• التذاكر والطلبات: ${ticketMention}`,
        '',
        `**WELCOME TO ${guildName}**`,
      ].join('\n')
    )
    .addFields(
      {
        name: 'User',
        value: `${user.username}\n(${user.id})`,
        inline: true,
      },
      {
        name: 'Member Count',
        value: `${guild?.memberCount ?? 0}`,
        inline: true,
      }
    )
    .setTimestamp();

  if (WELCOME_BANNER_URL) {
    embed.setImage(WELCOME_BANNER_URL);
  }

  return {
    content: `<@${user.id}>`,
    embeds: [embed],
  };
}

export const everyoneCommandData = new SlashCommandBuilder()
  .setName('everyone')
  .setDescription('إرسال إشعار مع @everyone (أو إشعار بث إحنا فاتحين دلوقتي)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
  .addStringOption((opt) =>
    opt
      .setName('message')
      .setDescription('الرسالة (الافتراضي: إحنا فاتحين دلوقتي)')
      .setRequired(false)
  )
  .addStringOption((opt) =>
    opt
      .setName('url')
      .setDescription('رابط البث أو الحساب (الافتراضي: https://kick.com/matrix332)')
      .setRequired(false)
  )
  .addChannelOption((opt) =>
    opt
      .setName('channel')
      .setDescription('الروم المستهدف (الافتراضي: Live • Now أو الروم الحالي)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(false)
  )
  .addBooleanOption((opt) =>
    opt
      .setName('live_mode')
      .setDescription('تنسيق إشعار البث في Live • Now (الافتراضي: نعم)')
      .setRequired(false)
  );

export async function executeEveryoneCommand(interaction) {
  const guild = interaction.guild;
  if (!guild) return;

  const store = loadStore() || {};
  const cfg = store?.guildConfigs?.[guild.id] || {};
  const customMessage = interaction.options.getString('message')?.trim() || 'إحنا فاتحين دلوقتي';
  const url = interaction.options.getString('url')?.trim() || '';
  const liveMode = interaction.options.getBoolean('live_mode') ?? true;

  const targetChannel =
    interaction.options.getChannel('channel') ||
    (cfg.liveChannelId ? await guild.channels.fetch(cfg.liveChannelId).catch(() => null) : null) ||
    interaction.channel;

  if (!targetChannel || typeof targetChannel.send !== 'function') {
    return interaction.reply({
      content: '⚠️ لم يتم العثور على روم صالح للإرسال.',
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  if (liveMode) {
    const payload = buildLiveStreamPayload({
      streamUrl: url,
      accountUrl: cfg.liveAccountUrl || SOCIAL_LIVE_ACCOUNT_URL,
      text: customMessage,
    });
    await targetChannel.send(payload);
  } else {
    const resolvedUrl = url || cfg.liveAccountUrl || SOCIAL_LIVE_ACCOUNT_URL;
    const body = resolvedUrl ? `${customMessage}\n${resolvedUrl}` : customMessage;
    await targetChannel.send({
      content: `@everyone\n${body}`,
      allowedMentions: { parse: ['everyone'] },
    });
  }

  await interaction.editReply({
    content: `✅ تم إرسال الإشعار مع @everyone في <#${targetChannel.id}>.`,
  });
}

export const data = new SlashCommandBuilder()
  .setName('build')
  .setDescription('بناء هيكل السيرفر أو التراجع عن كل ما أضافه /build')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sub) =>
    sub
      .setName('run')
      .setDescription('بناء السيرفر والرولات ونشر القواعد والترحيب والسوشيال واللوحات')
      .addBooleanOption((opt) =>
        opt
          .setName('include_rules')
          .setDescription('إرسال قوانين السيرفر بالستايل الجديد (الافتراضي: نعم)')
          .setRequired(false)
      )
      .addBooleanOption((opt) =>
        opt
          .setName('include_welcome')
          .setDescription('إرسال لوحة الترحيب في روم الترحيب (الافتراضي: نعم)')
          .setRequired(false)
      )
      .addBooleanOption((opt) =>
        opt
          .setName('include_social')
          .setDescription('إرسال لوحات Social Media وتجهيز webhooks الإشعارات (الافتراضي: نعم)')
          .setRequired(false)
      )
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

function matchChannelRole(channelName, detected, categoryName = '') {
  const n = normalizeChannelName(channelName);
  const cat = normalizeChannelName(categoryName);

  // تجاهل روم "تيكيتات الإدارة" القديمة نهائياً
  if (n.includes('تيكيتات-الادارة') || n.includes('تيكيتات-الإدارة')) {
    return null;
  }

  if (
    !detected.welcomeChannelId &&
    (n.includes('welcome') || n.includes('ترحيب') || (cat.includes('info') && n.includes('wel')))
  ) {
    detected.welcomeChannelId = channelName;
    return 'welcome';
  }
  if (!detected.rulesChannelId && (n.includes('rules') || n.includes('قواعد') || n.includes('قوانين'))) {
    detected.rulesChannelId = channelName;
    return 'rules';
  }
  if (!detected.vacationChannelId && (n.includes('vacation') || n.includes('اجاز') || n.includes('إجاز'))) {
    detected.vacationChannelId = channelName;
    return 'vacation';
  }
  if (!detected.chatChannelId && (n.includes('chat') || n.includes('general') || n.includes('شات') || n.includes('عام'))) {
    detected.chatChannelId = channelName;
    return 'chat';
  }
  if (!detected.aiChannelId && (n.includes('ai') || n.includes('ذكاء'))) {
    detected.aiChannelId = channelName;
    return 'ai';
  }

  // رومات Social Media
  if (!detected.liveChannelId && (n.includes('live') || n.includes('feed') || n.includes('بث'))) {
    detected.liveChannelId = channelName;
    return 'live';
  }
  if (!detected.tiktokChannelId && (n.includes('tiktok') || n.includes('تيك-توك') || n.includes('تيكتوك'))) {
    detected.tiktokChannelId = channelName;
    return 'tiktok';
  }
  if (!detected.accountChannelId && (n.includes('account') || n.includes('accounts') || n.includes('حساب'))) {
    detected.accountChannelId = channelName;
    return 'account';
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
  if (!detected.voiceLogChannelId && (n.includes('voice') || n.includes('صوت'))) {
    detected.voiceLogChannelId = channelName;
    return 'voiceLog';
  }
  if (!detected.modLogChannelId && (n.includes('log') || n.includes('لوج') || n.includes('سجل'))) {
    detected.modLogChannelId = channelName;
    return 'modLog';
  }

  return null;
}

function resolveChannelType(ch) {
  if (typeof ch === 'object' && ch !== null) {
    if (ch.type === ChannelType.GuildVoice || ch.type === 'voice') {
      return ChannelType.GuildVoice;
    }
    if (ch.type === ChannelType.GuildStageVoice || ch.type === 'stage') {
      return ChannelType.GuildStageVoice;
    }
  }
  return ChannelType.GuildText;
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
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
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
  const guildIcon = channel.guild?.iconURL({ extension: 'png', size: 128 }) || null;
  const embed = new EmbedBuilder()
    .setColor(RULES_ACCENT)
    .setAuthor({
      name: '📜 | Rules • server',
      ...(guildIcon ? { iconURL: guildIcon } : {}),
    })
    .setDescription(RULES_EMBED_TEXT)
    .setFooter({ text: 'By : Owner   •   To : @everyone' })
    .setTimestamp();

  if (RULES_BANNER_URL) embed.setImage(RULES_BANNER_URL);
  await channel.send({ embeds: [embed] });
}

async function publishWelcome(channel, member, refs) {
  const payload = buildWelcomePayload(member, refs);
  await channel.send(payload);
}

async function ensureChannelWebhook(channel, name) {
  if (!channel || typeof channel.fetchWebhooks !== 'function') return null;
  const hooks = await channel.fetchWebhooks().catch(() => null);
  const existing = hooks?.find((h) => h.name === name && h.owner?.id === channel.client?.user?.id);
  if (existing) return existing.url;
  const created = await channel
    .createWebhook({ name, reason: 'إشعارات تلقائية عبر /build run' })
    .catch(() => null);
  return created?.url || null;
}

async function publishSocialPanels(channelsByRole, webhookUrls = {}) {
  if (channelsByRole.live) {
    const livePayload = buildLiveStreamPayload({
      accountUrl: SOCIAL_LIVE_ACCOUNT_URL,
      text: 'إحنا فاتحين دلوقتي',
    });
    await channelsByRole.live.send(livePayload);
  }

  if (channelsByRole.tiktok) {
    const tiktokEmbed = new EmbedBuilder()
      .setColor(SOCIAL_ACCENT)
      .setAuthor({ name: '⭕ | TikTok' })
      .setDescription(
        SOCIAL_TIKTOK_URL
          ? `TikTok:\n${SOCIAL_TIKTOK_URL}`
          : 'سيتم إضافة رابط TikTok هنا.'
      )
      .setTimestamp();
    if (SOCIAL_BANNER_URL) tiktokEmbed.setImage(SOCIAL_BANNER_URL);
    await channelsByRole.tiktok.send({ embeds: [tiktokEmbed] });
  }

  if (channelsByRole.account) {
    const accountEmbed = new EmbedBuilder()
      .setColor(SOCIAL_ACCENT)
      .setAuthor({ name: '💠 | Account' })
      .setDescription(SOCIAL_ACCOUNTS_TEXT)
      .setTimestamp();
    if (SOCIAL_BANNER_URL) accountEmbed.setImage(SOCIAL_BANNER_URL);
    await channelsByRole.account.send({ embeds: [accountEmbed] });
  }
}

async function publishVacationPanel(channel) {
  if (typeof vacationCmd.buildVacationPanelPayload === 'function') {
    const payload = await vacationCmd.buildVacationPanelPayload();
    if (payload && (payload.embeds?.length || payload.components?.length || payload.content)) {
      await channel.send(payload);
      return;
    }
  }

  const embed = new EmbedBuilder()
    .setColor(PURPLE_ACCENT)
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

export async function execute(interaction) {
  const guild = interaction.guild;
  if (!guild) return;

  const subcommand = interaction.options.getSubcommand();
  if (subcommand === 'unbuild') {
    return handleBuildUnbuild(interaction, guild);
  }

  const includeRules = interaction.options.getBoolean('include_rules') ?? true;
  const includeWelcome = interaction.options.getBoolean('include_welcome') ?? true;
  const includeSocial = interaction.options.getBoolean('include_social') ?? true;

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
  store.buildSnapshots ??= {};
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

  // 1. بناء الكاتيجوريات والرومات (مع دعم الغرف الصوتية الحقيقية)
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
      const channelType = resolveChannelType(ch);

      const { channel, created } = await getOrCreateChannel(guild, {
        name,
        type: channelType,
        parentId: parent.id,
      });
      if (created) {
        createdChannels++;
        if (!snapshot.channelIds.includes(channel.id)) snapshot.channelIds.push(channel.id);
      }

      if (channelType === ChannelType.GuildText) {
        const role = matchChannelRole(name, detected, categoryName);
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

  // 3. تجهيز webhooks السوشيال (إن أمكن) وحفظ أرقام الرومات واللوجات والرولات في store.js
  const webhookUrls = {
    live:
      SOCIAL_LIVE_WEBHOOK_URL ||
      (channelsByRole.live ? await ensureChannelWebhook(channelsByRole.live, 'Live Feed') : null),
    tiktok:
      SOCIAL_TIKTOK_WEBHOOK_URL ||
      (channelsByRole.tiktok ? await ensureChannelWebhook(channelsByRole.tiktok, 'TikTok Feed') : null),
    account:
      SOCIAL_ACCOUNT_WEBHOOK_URL ||
      (channelsByRole.account ? await ensureChannelWebhook(channelsByRole.account, 'Accounts Feed') : null),
  };

  store.guildConfigs ??= {};
  const prevCfg = store.guildConfigs[guild.id] || {};
  const resolvedTicketLogId = channelsByRole.ticketLog?.id || prevCfg.ticketLogChannelId || null;
  const resolvedTicketTranscriptId =
    channelsByRole.ticketTranscript?.id || prevCfg.ticketTranscriptChannelId || null;

  store.guildConfigs[guild.id] = {
    ...prevCfg,
    welcomeChannelId: channelsByRole.welcome?.id || prevCfg.welcomeChannelId || null,
    rulesChannelId: channelsByRole.rules?.id || prevCfg.rulesChannelId || null,
    vacationChannelId: channelsByRole.vacation?.id || prevCfg.vacationChannelId || null,
    chatChannelId: channelsByRole.chat?.id || prevCfg.chatChannelId || null,
    liveChannelId: channelsByRole.live?.id || prevCfg.liveChannelId || null,
    liveAccountUrl: SOCIAL_LIVE_ACCOUNT_URL || prevCfg.liveAccountUrl || DEFAULT_LIVE_ACCOUNT_URL,
    tiktokChannelId: channelsByRole.tiktok?.id || prevCfg.tiktokChannelId || null,
    tiktokUrl: SOCIAL_TIKTOK_URL || prevCfg.tiktokUrl || null,
    accountChannelId: channelsByRole.account?.id || prevCfg.accountChannelId || null,
    socialWebhooks: {
      ...(prevCfg.socialWebhooks || {}),
      ...(webhookUrls.live ? { live: webhookUrls.live } : {}),
      ...(webhookUrls.tiktok ? { tiktok: webhookUrls.tiktok } : {}),
      ...(webhookUrls.account ? { account: webhookUrls.account } : {}),
    },
    ticketLogChannelId: resolvedTicketLogId,
    ticketTranscriptChannelId: resolvedTicketTranscriptId,
    aiChannelId: channelsByRole.ai?.id || prevCfg.aiChannelId || null,
    pointsLogChannelId: channelsByRole.pointsLog?.id || prevCfg.pointsLogChannelId || null,
    banLogChannelId: channelsByRole.banLog?.id || prevCfg.banLogChannelId || null,
    warnLogChannelId: channelsByRole.warnLog?.id || prevCfg.warnLogChannelId || null,
    softWarnLogChannelId:
      channelsByRole.softWarnLog?.id || prevCfg.softWarnLogChannelId || null,
    voiceLogChannelId: channelsByRole.voiceLog?.id || prevCfg.voiceLogChannelId || null,
    modLogChannelId: channelsByRole.modLog?.id || prevCfg.modLogChannelId || null,
    roleIds,
    updatedAt: new Date().toISOString(),
  };

  if (channelsByRole.ai?.id) {
    store.aiChannelId = channelsByRole.ai.id;
  }

  store.buildSnapshots[guild.id] = snapshot;
  saveStore(store);

  // 4. نشر القواعد والترحيب والسوشيال واللوحات تلقائياً (بدون تذاكر أو شِفت)
  if (includeRules && channelsByRole.rules) await publishRules(channelsByRole.rules);
  if (includeWelcome && channelsByRole.welcome) {
    await publishWelcome(channelsByRole.welcome, interaction.member, {
      rulesChannelId: channelsByRole.rules?.id,
      chatChannelId: channelsByRole.chat?.id,
      liveChannelId: channelsByRole.live?.id,
      vacationChannelId: channelsByRole.vacation?.id,
    });
  }
  if (includeSocial) await publishSocialPanels(channelsByRole, webhookUrls);
  if (channelsByRole.vacation) await publishVacationPanel(channelsByRole.vacation);

  const summaryLines = [
    '# تم بناء السيرفر والرولات',
    `## قنوات جديدة: ${createdChannels} | رولات جديدة: ${createdRoles} | إسناد: ${assignedCount}`,
    channelsByRole.welcome
      ? `• الترحيب: <#${channelsByRole.welcome.id}> (${includeWelcome ? 'تم النشر' : 'تم التخطي'})`
      : null,
    channelsByRole.rules
      ? `• القواعد: <#${channelsByRole.rules.id}> (${includeRules ? 'تم النشر' : 'تم التخطي'})`
      : null,
    channelsByRole.live ? `• البث (Live • Now): <#${channelsByRole.live.id}>` : null,
    channelsByRole.tiktok ? `• تيك توك: <#${channelsByRole.tiktok.id}>` : null,
    channelsByRole.account ? `• الحسابات: <#${channelsByRole.account.id}>` : null,
    channelsByRole.vacation ? `• الإجازات: <#${channelsByRole.vacation.id}>` : null,
    resolvedTicketLogId ? `• لوج التذاكر: <#${resolvedTicketLogId}>` : null,
    resolvedTicketTranscriptId ? `• سجل التذاكر: <#${resolvedTicketTranscriptId}>` : null,
    channelsByRole.ai ? `• الذكاء الاصطناعي: <#${channelsByRole.ai.id}>` : null,
    channelsByRole.pointsLog ? `• لوج النقاط: <#${channelsByRole.pointsLog.id}>` : null,
    channelsByRole.banLog ? `• لوج البان: <#${channelsByRole.banLog.id}>` : null,
    channelsByRole.warnLog ? `• لوج التحذيرات: <#${channelsByRole.warnLog.id}>` : null,
    channelsByRole.softWarnLog
      ? `• لوج السوفت وورن: <#${channelsByRole.softWarnLog.id}>`
      : null,
    channelsByRole.voiceLog ? `• لوج الفويس: <#${channelsByRole.voiceLog.id}>` : null,
    missingMembers.length
      ? `• أعضاء لم يُعثر عليهم (استبدلهم بـ User ID): ${missingMembers.join('، ')}`
      : null,
    '• لحذف كل ما أضافه هذا الأمر: `/build unbuild confirm:UNBUILD`',
  ].filter(Boolean);

  const embed = new EmbedBuilder()
    .setColor(PURPLE_ACCENT)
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
