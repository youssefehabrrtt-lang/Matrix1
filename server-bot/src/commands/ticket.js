import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  AttachmentBuilder,
} from 'discord.js';
import {
  loadStore,
  saveStore,
  getNextTicketNumber,
  resetTicketCounter,
  createTicketRecord,
  getTicketByChannelId,
  updateTicketRecord,
} from '../services/store.js';
import { sendPointsLog } from '../services/pointsLogger.js';

const DEFAULT_BANNER_URL =
  'https://cdn.discordapp.com/attachments/1572375680455417999/1583531764377456792/Gemini_Generated_Image_995a0da61139a497.jpeg?ex=6b26ba61&is=6b2568e1&hm=7992f33fe480b0d2df700e0f93ff1aaa3a88b29929d504012128aef0733b4e62';

const RATING_POINTS_MAP = {
  5: 1,
  4: 1,
  3: 0.5,
  2: 0.5,
  1: 0,
};

const TICKET_TYPES = {
  suggestion: {
    id: 'suggestion',
    label: 'اقتراح',
    emoji: '💡',
    description: 'افتح تذكرة للتحدث حول اقتراحك مباشرة',
    welcomeNote: 'تفضل بطرح اقتراحك أو التحدث مباشرة مع الإدارة هنا.',
  },
  partnership: {
    id: 'partnership',
    label: 'شراكة',
    emoji: '🤝',
    description: 'افتح تذكرة للتحدث بخصوص الشراكة والتعاون',
    welcomeNote: 'تفضل بالتحدث مباشرة حول تفاصيل الشراكة المقترحة.',
  },
  mod: {
    id: 'mod',
    label: 'تقديم مود',
    emoji: '🛡️',
    description: 'افتح تذكرة للتحدث بخصوص التقديم على الإشراف (مود)',
    welcomeNote: 'تفضل بالبدء في الحديث بخصوص التقديم على رتبة مود.',
  },
  ticket_team: {
    id: 'ticket_team',
    label: 'تقديم على فريق التيكت',
    emoji: '🎟️',
    description: 'افتح تذكرة للتحدث بخصوص الانضمام لفريق التذاكر',
    welcomeNote: 'تفضل بالحديث مباشرة بخصوص التقديم على فريق التذاكر.',
  },
  complaint: {
    id: 'complaint',
    label: 'شكوى',
    emoji: '📣',
    description: 'افتح تذكرة للتحدث حول شكوى أو ملاحظة',
    welcomeNote: 'تفضل بشرح شكواك أو التحدث مباشرة مع الإدارة بسرية ووضوح.',
    allowOpenerClaim: false,
    allowOpenerClose: false,
  },
  support: {
    id: 'support',
    label: 'دعم فني',
    emoji: '🛠️',
    description: 'افتح تذكرة للتحدث مع الدعم الفني',
    welcomeNote: 'تفضل بشرح مشكلتك أو سؤالك وسيتواصل معك فريق الدعم هنا.',
  },
  vacation: {
    id: 'vacation',
    label: 'إجازة',
    emoji: '🏖️',
    description: 'تقديم طلب إجازة رسمي وتحديد السبب بانتظار الإدارة العليا',
    welcomeNote: 'يرجى توضيح سبب طلب الإجازة بوضوح وانتظار قرار الإدارة العليا.',
    allowOpenerClaim: false,
    allowOpenerClose: false,
  },
};

function getEnvValue(...keys) {
  for (const key of keys) {
    if (process.env[key] && String(process.env[key]).trim() !== '') {
      return String(process.env[key]).trim();
    }
  }
  return null;
}

function getBannerUrl() {
  return (
    getEnvValue('TICKET_BANNER_URL', 'ticket_banner_url', 'BANNER_URL') ||
    DEFAULT_BANNER_URL
  );
}

function getRatingBannerUrl() {
  return (
    getEnvValue(
      'TICKET_RATING_BANNER_URL',
      'ticket_rating_banner_url',
      'BANNER_URL',
      'TICKET_BANNER_URL'
    ) || DEFAULT_BANNER_URL
  );
}

function getPanelColor() {
  const raw = getEnvValue('TICKET_PANEL_COLOR', 'ticket_panel_color');
  if (!raw) return 0x8b5cf6;

  const cleaned = raw.replace(/^#/, '');
  const parsed = Number.parseInt(cleaned, 16);
  if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 0xffffff) {
    return parsed;
  }

  const numeric = Number(raw);
  if (!Number.isNaN(numeric) && numeric >= 0 && numeric <= 0xffffff) {
    return numeric;
  }

  return 0x8b5cf6;
}

function getStaffRoleId() {
  return getEnvValue('TICKET_STAFF_ROLE_ID', 'ticket_staff_role_id');
}

function getTicketTypeConfig(guildId, typeKey) {
  const store = loadStore() || {};
  const guildCfg = store?.guildConfigs?.[guildId] || {};
  const baseType = TICKET_TYPES[typeKey] || TICKET_TYPES.support;
  const customType = guildCfg?.ticketSettings?.types?.[typeKey] || {};

  const fallbackRoleIds = [
    getStaffRoleId(),
    guildCfg?.roleIds?.Owner,
    guildCfg?.roleIds?.['Upper │ Management'],
    guildCfg?.roleIds?.['MC │ Staff'],
  ].filter(Boolean);

  const normalizeIds = (arr) =>
    Array.isArray(arr) ? arr.map(String).filter(Boolean) : [];

  const viewRoleIds = normalizeIds(customType.viewRoleIds);
  const claimRoleIds = normalizeIds(customType.claimRoleIds);
  const closeRoleIds = normalizeIds(customType.closeRoleIds);

  return {
    viewRoleIds: viewRoleIds.length ? viewRoleIds : fallbackRoleIds,
    claimRoleIds: claimRoleIds.length
      ? claimRoleIds
      : viewRoleIds.length
        ? viewRoleIds
        : fallbackRoleIds,
    closeRoleIds: closeRoleIds.length
      ? closeRoleIds
      : claimRoleIds.length
        ? claimRoleIds
        : viewRoleIds.length
          ? viewRoleIds
          : fallbackRoleIds,
    allowOpenerClaim:
      typeof customType.allowOpenerClaim === 'boolean'
        ? customType.allowOpenerClaim
        : Boolean(baseType.allowOpenerClaim ?? false),
    allowOpenerClose:
      typeof customType.allowOpenerClose === 'boolean'
        ? customType.allowOpenerClose
        : Boolean(baseType.allowOpenerClose ?? false),
    logChannelId: customType.logChannelId || null,
    transcriptChannelId: customType.transcriptChannelId || null,
  };
}

function getLogChannelId(guildId, typeKey = null) {
  const store = loadStore() || {};
  const cfg = store?.guildConfigs?.[guildId] || {};
  const customLog = typeKey ? cfg?.ticketSettings?.types?.[typeKey]?.logChannelId : null;
  return (
    customLog ||
    cfg.ticketLogChannelId ||
    getEnvValue('TICKET_LOG_CHANNEL_ID', 'ticket_log_channel_id')
  );
}

function getTranscriptChannelId(guildId, typeKey = null) {
  const store = loadStore() || {};
  const cfg = store?.guildConfigs?.[guildId] || {};
  const customTranscript = typeKey
    ? cfg?.ticketSettings?.types?.[typeKey]?.transcriptChannelId
    : null;
  return (
    customTranscript ||
    cfg.ticketTranscriptChannelId ||
    getEnvValue('TICKET_TRANSCRIPT_CHANNEL_ID', 'ticket_transcript_channel_id') ||
    getLogChannelId(guildId, typeKey)
  );
}

function buildTicketTranscriptUrl(ticketRecord, transcriptId) {
  const baseUrl = (
    getEnvValue('WEB_BASE_URL', 'PUBLIC_WEB_URL', 'APP_URL') || ''
  ).replace(/\/+$/, '');
  if (!baseUrl) return null;
  const key = encodeURIComponent(
    String(transcriptId || ticketRecord?.number || ticketRecord?.channelId || '')
  );
  return `${baseUrl}/tickets/${key}`;
}

function getPointsLogChannelId(guildId) {
  const store = loadStore() || {};
  const cfg = store?.guildConfigs?.[guildId] || {};
  return (
    cfg.pointsLogChannelId ||
    cfg.modLogChannelId ||
    getEnvValue('POINTS_LOG_CHANNEL_ID', 'points_log_channel_id')
  );
}

function getPointsForRating(rating) {
  return RATING_POINTS_MAP[Number(rating)] ?? 0;
}

function resolveTicketStaffId(ticketRecord) {
  return (
    ticketRecord?.claimedBy ||
    ticketRecord?.lastStaffId ||
    ticketRecord?.assignedTo ||
    null
  );
}

function hasAnyRole(member, roleIds = []) {
  if (!member?.roles?.cache || !Array.isArray(roleIds) || !roleIds.length) return false;
  return roleIds.some((id) => member.roles.cache.has(String(id)));
}

function isAdmin(member) {
  if (!member) return false;
  return Boolean(
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
      member.permissions?.has(PermissionFlagsBits.ManageChannels)
  );
}

function canClaimTicket(member, ticketRecord) {
  if (!member) return false;
  const typeKey = ticketRecord?.type || 'support';
  const cfg = getTicketTypeConfig(member.guild?.id || ticketRecord?.guildId, typeKey);

  if (ticketRecord?.ownerId && member.id === ticketRecord.ownerId && !cfg.allowOpenerClaim) {
    return false;
  }
  if (isAdmin(member)) return true;
  return hasAnyRole(member, cfg.claimRoleIds);
}

function canCloseTicket(member, ticketRecord) {
  if (!member) return false;
  const typeKey = ticketRecord?.type || 'support';
  const cfg = getTicketTypeConfig(member.guild?.id || ticketRecord?.guildId, typeKey);

  if (ticketRecord?.ownerId && member.id === ticketRecord.ownerId && !cfg.allowOpenerClose) {
    return false;
  }
  if (isAdmin(member)) return true;
  return hasAnyRole(member, cfg.closeRoleIds);
}

async function replyEphemeral(interaction, payload) {
  const data = typeof payload === 'string' ? { content: payload } : { ...payload };
  data.flags = MessageFlags.Ephemeral;

  if (interaction.replied || interaction.deferred) {
    return interaction.followUp(data);
  }
  return interaction.reply(data);
}

function buildPanelEmbed() {
  const typesLines = Object.values(TICKET_TYPES).map(
    (t) => `• ${t.emoji} **${t.label}:** ${t.description}`
  );

  return new EmbedBuilder()
    .setColor(getPanelColor())
    .setTitle('🎫 نظام التذاكر')
    .setDescription(
      [
        'اختر القسم المناسب من القائمة بالأسفل لفتح التذكرة والبدء في الحديث مباشرة:',
        '',
        ...typesLines,
      ].join('\n')
    )
    .setImage(getBannerUrl())
    .setTimestamp();
}

function buildPanelComponents() {
  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId('ticket_open_select')
    .setPlaceholder('اختر نوع التذكرة لبدء الحديث...')
    .addOptions(
      Object.values(TICKET_TYPES).map((type) => ({
        label: type.label,
        value: type.id,
        emoji: type.emoji,
        description: type.description,
      }))
    );

  return [new ActionRowBuilder().addComponents(selectMenu)];
}

function buildTicketControlRows(ticketRecord) {
  const claimed = Boolean(ticketRecord?.claimedBy);

  const claimBtn = new ButtonBuilder()
    .setCustomId('ticket_claim')
    .setLabel(claimed ? 'تم الاستلام' : 'استلام التذكرة')
    .setEmoji('🙋')
    .setStyle(claimed ? ButtonStyle.Secondary : ButtonStyle.Primary)
    .setDisabled(claimed);

  const closeSaveBtn = new ButtonBuilder()
    .setCustomId('ticket_close_save')
    .setLabel('إغلاق وحفظ السجل')
    .setEmoji('💾')
    .setStyle(ButtonStyle.Success);

  const deleteBtn = new ButtonBuilder()
    .setCustomId('ticket_delete_channel')
    .setLabel('إغلاق التشانل تماماً')
    .setEmoji('🔒')
    .setStyle(ButtonStyle.Danger);

  return [new ActionRowBuilder().addComponents(claimBtn, closeSaveBtn, deleteBtn)];
}

function formatTicketStatus(status) {
  if (status === 'open') return 'تم فتح التذكرة (مفتوحة) 🟢';
  if (status === 'closed') return 'مغلقة 🟡';
  if (status === 'deleted') return 'محذوفة 🔴';
  return status || 'غير معروف';
}

function buildAllTicketsReport(tickets) {
  const ordered = [...tickets].sort((a, b) => (b.number || 0) - (a.number || 0));

  const lines = ordered.map((t) => {
    const num = t.number ?? '?';
    const type = t.typeLabel || t.type || 'تذكرة';
    const owner = t.ownerTag || (t.ownerId ? `<@${t.ownerId}>` : 'غير معروف');
    const staffId = resolveTicketStaffId(t);
    const claimed = t.claimedTag || (staffId ? `<@${staffId}>` : 'لم تُستلم');
    const status = formatTicketStatus(t.status);
    const msgsCount = Array.isArray(t.messages) ? t.messages.length : 0;
    const created = t.createdAt ? new Date(t.createdAt).toLocaleString('ar-EG') : 'غير محدد';
    const ratingText = t.rating ? ` | التقييم: ${t.rating}⭐` : '';

    return [
      `• **تيكت #${num}** | القسم: **${type}** | الحالة: ${status}${ratingText}`,
      `  العضو: ${owner} | المستلم: ${claimed} | الرسائل: ${msgsCount} | الفتح: ${created}`,
    ].join('\n');
  });

  const textFileLines = ordered.map((t) => {
    const msgs = Array.isArray(t.messages) ? t.messages : [];
    const staffId = resolveTicketStaffId(t);
    const msgDump = msgs.length
      ? msgs
          .map(
            (m) =>
              `    [${m.timestamp ? new Date(m.timestamp).toLocaleString('ar-EG') : ''}] ${m.authorTag || m.authorId}: ${m.content}`
          )
          .join('\n')
      : '    (لا توجد رسائل مسجلة)';

    return [
      '========================================',
      `تيكت رقم: #${t.number ?? '?'} | النوع: ${t.typeLabel || t.type || 'تذكرة'} | الحالة: ${formatTicketStatus(t.status)}`,
      `صاحب التذكرة: ${t.ownerTag || t.ownerId || 'غير معروف'}`,
      `المستلم: ${t.claimedTag || staffId || 'لم تُستلم'}`,
      `التقييم: ${t.rating ? `${t.rating}/5` : 'لم يُقيّم'}`,
      `تاريخ الفتح: ${t.createdAt || 'غير محدد'}`,
      `الرسائل (${msgs.length}):`,
      msgDump,
    ].join('\n');
  });

  const attachment = new AttachmentBuilder(
    Buffer.from(textFileLines.join('\n\n'), 'utf8'),
    { name: 'all-tickets-logs.txt' }
  );

  return { ordered, lines, attachment };
}

async function collectTranscriptMessages(channel, ticketRecord) {
  const storedMessages = Array.isArray(ticketRecord?.messages) ? ticketRecord.messages : [];
  if (storedMessages.length > 0) {
    return storedMessages.map((msg) => ({
      authorId: msg.authorId || '',
      authorTag: msg.authorTag || msg.authorId || 'مستخدم',
      content: msg.content || '',
      attachments: Array.isArray(msg.attachments) ? msg.attachments : [],
      timestamp: msg.timestamp || new Date().toISOString(),
    }));
  }

  const messages = await channel.messages.fetch({ limit: 100 });
  const sorted = [...messages.values()].sort(
    (a, b) => a.createdTimestamp - b.createdTimestamp
  );

  return sorted.map((msg) => ({
    authorId: msg.author?.id || '',
    authorTag: msg.author?.tag || msg.authorId || 'مستخدم',
    content: msg.content || '',
    attachments: [...msg.attachments.values()].map((a) => a.url),
    timestamp: new Date(msg.createdTimestamp).toISOString(),
  }));
}

async function buildTranscriptAttachment(channel, ticketRecord, collectedMessages = null) {
  const msgs = collectedMessages || (await collectTranscriptMessages(channel, ticketRecord));
  const lines = msgs.map((msg) => {
    const time = msg.timestamp ? new Date(msg.timestamp).toLocaleString('ar-EG') : '';
    const attachments =
      Array.isArray(msg.attachments) && msg.attachments.length
        ? ` [مرفقات: ${msg.attachments.join(', ')}]`
        : '';
    return `[${time}] ${msg.authorTag || msg.authorId}: ${msg.content || '(بدون نص)'}${attachments}`;
  });

  const staffId = resolveTicketStaffId(ticketRecord);
  const header = [
    `سجل التذكرة رقم: #${ticketRecord?.number ?? 'غير معروف'}`,
    `القسم: ${ticketRecord?.typeLabel ?? 'تذكرة'}`,
    `صاحب التذكرة: ${ticketRecord?.ownerTag ?? ticketRecord?.ownerId ?? 'غير معروف'}`,
    `المستلم: ${ticketRecord?.claimedTag ?? (staffId ? `<@${staffId}>` : 'لم يتم الاستلام')}`,
    `تاريخ الحفظ: ${new Date().toISOString()}`,
    '====================================================',
    '',
  ].join('\n');

  const content = header + (lines.length ? lines.join('\n') : 'لا توجد رسائل مسجلة.');
  return new AttachmentBuilder(Buffer.from(content, 'utf8'), {
    name: `ticket-${ticketRecord?.number ?? channel.id}-transcript.txt`,
  });
}

async function applyRatingPoints({
  interaction,
  guildId,
  ticketRecord,
  rating,
  comment = '',
}) {
  const staffId = resolveTicketStaffId(ticketRecord);
  const ticketId = ticketRecord?.number ?? ticketRecord?.channelId ?? interaction.channelId;
  const pointsEarned = getPointsForRating(rating);

  if (!staffId) {
    return { awarded: false, points: 0, balance: null, reason: 'NO_STAFF' };
  }

  if (pointsEarned <= 0) {
    return { awarded: false, points: 0, balance: null, reason: 'RATING_ONE' };
  }

  const pointsService = interaction.client.points;
  const refId = `ticket_rating:${guildId}:${ticketId}`;
  const pointsLogChannelId = getPointsLogChannelId(guildId);

  if (pointsService?.handleTicketRating) {
    const res = await pointsService.handleTicketRating({
      guildId,
      ticketId: `${guildId}:${ticketId}`,
      staffId,
      rating,
      points: pointsEarned,
      comment,
    });

    if (res?.awarded) {
      await sendPointsLog({
        client: interaction.client,
        guild: interaction.guild,
        logChannelId: pointsLogChannelId,
        userId: staffId,
        actorId: interaction.user.id,
        earned: res.points ?? pointsEarned,
        balance: res.balance ?? 0,
        source: 'ticket_rating',
        reason: `مخلص تيكيت \`#${ticketId}\` والتقييم **${rating} ⭐**${comment ? ` — ${comment}` : ''}`,
        extraLines: [
          `**رقم التيكيت:** \`#${ticketId}\``,
          `**المقيّم:** <@${interaction.user.id}>`,
        ],
      }).catch(() => {});
    }

    return {
      awarded: Boolean(res?.awarded),
      points: res?.points ?? pointsEarned,
      balance: res?.balance ?? null,
      reason: res?.reason,
    };
  }

  const store = loadStore() || {};
  if (!store.pointsUsers) store.pointsUsers = {};
  if (!Array.isArray(store.pointTransactions)) store.pointTransactions = [];

  const already = store.pointTransactions.some(
    (t) => t.guild_id === guildId && t.reference_id === refId
  );
  if (already) {
    return { awarded: false, points: 0, balance: null, reason: 'ALREADY_REWARDED' };
  }

  const key = `${guildId}:${staffId}`;
  if (!store.pointsUsers[key]) {
    store.pointsUsers[key] = {
      guild_id: guildId,
      user_id: staffId,
      balance: 0,
      voice_seconds_acc: 0,
    };
  }

  const nextBalance = Number(((store.pointsUsers[key].balance || 0) + pointsEarned).toFixed(2));
  store.pointsUsers[key].balance = nextBalance;
  store.pointTransactions.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    guild_id: guildId,
    user_id: staffId,
    delta: pointsEarned,
    source: 'ticket_rating',
    reference_id: refId,
    reason: `مخلص تيكيت #${ticketId} والتقييم ${rating} ⭐`,
    created_at: new Date().toISOString(),
  });
  saveStore(store);

  await sendPointsLog({
    client: interaction.client,
    guild: interaction.guild,
    logChannelId: pointsLogChannelId,
    userId: staffId,
    actorId: interaction.user.id,
    earned: pointsEarned,
    balance: nextBalance,
    source: 'ticket_rating',
    reason: `مخلص تيكيت \`#${ticketId}\` والتقييم **${rating} ⭐**${comment ? ` — ${comment}` : ''}`,
    extraLines: [
      `**رقم التيكيت:** \`#${ticketId}\``,
      `**المقيّم:** <@${interaction.user.id}>`,
    ],
  }).catch(() => {});

  return { awarded: true, points: pointsEarned, balance: nextBalance };
}

function buildTicketPermissionOverwrites(guild, clientUserId, openerId, typeKey) {
  const cfg = getTicketTypeConfig(guild.id, typeKey);

  // إخفاء ومنع الكتابة/القراءة تماماً عن @everyone
  const overwrites = [
    {
      id: guild.roles.everyone.id,
      deny: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    },
    // صاحب التذكرة فقط (بالإضافة للرولات المحددة) يمكنه الرؤية والكتابة
    {
      id: openerId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
      ],
    },
    {
      id: clientUserId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    },
  ];

  // الرولات المسموح لها برؤية التذكرة والكتابة فيها
  for (const roleId of cfg.viewRoleIds) {
    overwrites.push({
      id: roleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
      ],
    });
  }

  return overwrites;
}

export const data = new SlashCommandBuilder()
  .setName('ticket')
  .setDescription('إدارة نظام التذاكر')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
  .addSubcommand((sub) =>
    sub
      .setName('panel')
      .setDescription('إرسال لوحة فتح التذاكر في هذا الروم')
      .addChannelOption((opt) =>
        opt
          .setName('channel')
          .setDescription('الروم المطلوب إرسال اللوحة فيه')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(false)
      )
  )
  .addSubcommand((sub) =>
    sub.setName('logs').setDescription('عرض جميع لوجات وسجلات التذاكر المحفوظة')
  )
  .addSubcommand((sub) =>
    sub
      .setName('reset-counter')
      .setDescription('تصفير عداد أرقام التذاكر أو ضبط رقم البداية')
      .addIntegerOption((opt) =>
        opt
          .setName('start-from')
          .setDescription('الرقم الذي سيبدأ منه العداد الجديد (الافتراضي 0 ليبدأ من 1)')
          .setMinValue(0)
          .setRequired(false)
      )
  );

export async function execute(interaction) {
  try {
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'panel') {
      const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
      await targetChannel.send({
        embeds: [buildPanelEmbed()],
        components: buildPanelComponents(),
      });

      return replyEphemeral(interaction, `✅ تم إرسال لوحة التذاكر في ${targetChannel}.`);
    }

    if (subcommand === 'logs') {
      const store = loadStore() || {};
      const tickets = Array.isArray(store.tickets) ? store.tickets : [];

      if (!tickets.length) {
        return replyEphemeral(interaction, '📭 لا توجد أي لوجات أو سجلات تذاكر محفوظة حتى الآن.');
      }

      const { ordered, lines, attachment } = buildAllTicketsReport(tickets);
      const previewText = lines.slice(0, 15).join('\n');
      const description =
        previewText.length > 3800
          ? `${previewText.slice(0, 3780)}\n... (راجع الملف المرفق للاطلاع على كامل السجل)`
          : previewText;

      const embed = new EmbedBuilder()
        .setColor(getPanelColor())
        .setTitle(`📋 لوجات التذاكر (الإجمالي: ${ordered.length})`)
        .setDescription(description)
        .setTimestamp();

      return replyEphemeral(interaction, {
        embeds: [embed],
        files: [attachment],
      });
    }

    if (subcommand === 'reset-counter') {
      const startFrom = interaction.options.getInteger('start-from') ?? 0;
      const current = resetTicketCounter(startFrom);
      return replyEphemeral(
        interaction,
        `🔄 تم ضبط عداد التذاكر على **${current}**. التذكرة القادمة ستكون رقم **#${current + 1}** (\`🎫ticket-${current + 1}\`).`
      );
    }
  } catch (err) {
    console.error('[TICKET EXECUTE ERROR]:', err);
    return replyEphemeral(interaction, `❌ حدث خطأ في أمر التذاكر: ${err.message}`);
  }
}

async function createTicketChannel(interaction, typeKey) {
  const typeInfo = TICKET_TYPES[typeKey] || TICKET_TYPES.support;
  const ticketNumber = getNextTicketNumber();
  const channelName = `🎫ticket-${ticketNumber}`;

  const permissionOverwrites = buildTicketPermissionOverwrites(
    interaction.guild,
    interaction.client.user.id,
    interaction.user.id,
    typeInfo.id
  );

  const ticketChannel = await interaction.guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    permissionOverwrites,
  });

  const avatarUrl = interaction.user.displayAvatarURL({ extension: 'png', size: 256 });

  const record = createTicketRecord({
    number: ticketNumber,
    channelId: ticketChannel.id,
    guildId: interaction.guildId,
    ownerId: interaction.user.id,
    ownerTag: interaction.user.tag,
    type: typeInfo.id,
    typeLabel: typeInfo.label,
    claimedBy: null,
    claimedTag: null,
    status: 'open',
    logNote: 'تم فتح التذكرة',
    messages: [],
    createdAt: new Date().toISOString(),
  });

  const ticketEmbed = new EmbedBuilder()
    .setColor(getPanelColor())
    .setAuthor({
      name: `🎫 ${typeInfo.emoji} ${typeInfo.label} — تيكت #${ticketNumber}`,
      iconURL: avatarUrl,
    })
    .setDescription(
      [
        `مرحباً <@${interaction.user.id}>، ${typeInfo.welcomeNote}`,
        '',
        `**القسم:** ${typeInfo.label}`,
        `**رقم التذكرة:** #${ticketNumber}`,
        `**صاحب التذكرة:** <@${interaction.user.id}>`,
        `**الحالة:** مفتوحة`,
      ].join('\n')
    )
    .setThumbnail(avatarUrl)
    .setImage(getBannerUrl())
    .setTimestamp();

  await ticketChannel.send({
    embeds: [ticketEmbed],
    components: buildTicketControlRows(record),
  });

  const logChannelId = getLogChannelId(interaction.guildId, typeInfo.id);
  if (logChannelId) {
    const logChannel = interaction.guild.channels.cache.get(logChannelId);
    if (logChannel?.isTextBased()) {
      const openLogEmbed = new EmbedBuilder()
        .setColor(getPanelColor())
        .setTitle(`🎫 تم فتح التذكرة #${ticketNumber}`)
        .setDescription(
          [
            `**القسم:** ${typeInfo.label}`,
            `**صاحب التذكرة:** <@${interaction.user.id}>`,
            `**التشانل:** <#${ticketChannel.id}>`,
          ].join('\n')
        )
        .setTimestamp();

      await logChannel.send({ embeds: [openLogEmbed] }).catch(() => {});
    }
  }

  return replyEphemeral(interaction, `✅ ${ticketChannel}`);
}

export async function handleComponent(interaction) {
  try {
    if (interaction.isStringSelectMenu() && interaction.customId === 'ticket_open_select') {
      const selectedType = interaction.values?.[0] || 'support';

      if (selectedType === 'vacation') {
        const modal = new ModalBuilder()
          .setCustomId('ticket_vacation_modal')
          .setTitle('طلب إجازة رسمي');

        const reasonInput = new TextInputBuilder()
          .setCustomId('vacation_reason_input')
          .setLabel('لماذا تطلب الإجازة؟')
          .setPlaceholder('يرجى كتابة سبب طلب الإجازة بشكل رسمي وواضح...')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1000);

        modal.addComponents(new ActionRowBuilder().addComponents(reasonInput));
        return await interaction.showModal(modal);
      }

      return await createTicketChannel(interaction, selectedType);
    }

    if (interaction.isModalSubmit() && interaction.customId === 'ticket_vacation_modal') {
      const reason = interaction.fields.getTextInputValue('vacation_reason_input')?.trim();
      const ticketNumber = getNextTicketNumber();
      const channelName = `🎫ticket-${ticketNumber}`;
      const logChannelId = getLogChannelId(interaction.guildId, 'vacation');

      const permissionOverwrites = buildTicketPermissionOverwrites(
        interaction.guild,
        interaction.client.user.id,
        interaction.user.id,
        'vacation'
      );

      const ticketChannel = await interaction.guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        permissionOverwrites,
      });

      const store = loadStore() || {};
      if (!Array.isArray(store.vacations)) store.vacations = [];
      const vacId = String(ticketNumber);
      store.vacations.push({
        id: vacId,
        ticketNumber,
        channelId: ticketChannel.id,
        userId: interaction.user.id,
        userTag: interaction.user.tag,
        reason,
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      saveStore(store);

      createTicketRecord({
        number: ticketNumber,
        channelId: ticketChannel.id,
        guildId: interaction.guildId,
        ownerId: interaction.user.id,
        ownerTag: interaction.user.tag,
        type: 'vacation',
        typeLabel: 'إجازة',
        claimedBy: null,
        claimedTag: null,
        status: 'open',
        logNote: 'تم فتح التذكرة (طلب إجازة)',
        messages: [
          {
            authorId: interaction.user.id,
            authorTag: interaction.user.tag,
            content: `سبب طلب الإجازة: ${reason}`,
            timestamp: new Date().toISOString(),
          },
        ],
        createdAt: new Date().toISOString(),
      });

      const avatarUrl = interaction.user.displayAvatarURL({ extension: 'png', size: 256 });

      const vacEmbed = new EmbedBuilder()
        .setColor(getPanelColor())
        .setAuthor({
          name: `🏖️ طلب إجازة رسمي — تيكت #${ticketNumber}`,
          iconURL: avatarUrl,
        })
        .setDescription(
          [
            `حضرة العضو <@${interaction.user.id}>، تم قيد طلب إجازتكم رسمياً لدى الإدارة العليا.`,
            '**يرجى التكرم بالانتظار لحين صدور قرار الموافقة أو الرفض من قِبل الإدارة العليا.**',
            '',
            `**مقدم الطلب:** <@${interaction.user.id}>`,
            `**السبب:** ${reason}`,
            `**الحالة:** قيد نظر الإدارة العليا ⏳`,
          ].join('\n')
        )
        .setThumbnail(avatarUrl)
        .setImage(getBannerUrl())
        .setTimestamp();

      const upperMgmtRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`vac_approve_${vacId}`)
          .setLabel('موافقة الإدارة العليا')
          .setEmoji('✅')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`vac_reject_${vacId}`)
          .setLabel('رفض الإدارة العليا')
          .setEmoji('❌')
          .setStyle(ButtonStyle.Danger)
      );

      await ticketChannel.send({
        embeds: [vacEmbed],
        components: [upperMgmtRow, ...buildTicketControlRows({ claimedBy: null })],
      });

      if (logChannelId) {
        const logChannel = interaction.guild.channels.cache.get(logChannelId);
        if (logChannel?.isTextBased()) {
          await logChannel
            .send({
              embeds: [
                new EmbedBuilder()
                  .setColor(getPanelColor())
                  .setTitle(`🏖️ تم فتح تيكت إجازة #${ticketNumber}`)
                  .setDescription(
                    [
                      `**مقدم الطلب:** <@${interaction.user.id}>`,
                      `**السبب:** ${reason}`,
                      `**الحالة:** بانتظار الإدارة العليا`,
                    ].join('\n')
                  )
                  .setTimestamp(),
              ],
            })
            .catch(() => {});
        }
      }

      return replyEphemeral(
        interaction,
        `✅ تم قيد طلب إجازتكم (${ticketChannel})، يرجى التكرم بالانتظار لحين موافقة أو رفض الإدارة العليا.`
      );
    }

    if (!interaction.isButton()) return;

    if (interaction.customId?.startsWith('ticket_rate_')) {
      const match = interaction.customId.match(/^ticket_rate_([1-5])_(\d{15,22})_(.+)$/);
      if (!match) return;

      const rating = Number(match[1]);
      const guildId = match[2];
      const ticketKey = match[3];

      const store = loadStore() || {};
      const tickets = Array.isArray(store.tickets) ? store.tickets : [];
      const ticketRecord = tickets.find(
        (t) =>
          String(t.guildId) === String(guildId) &&
          (String(t.number) === String(ticketKey) || String(t.channelId) === String(ticketKey))
      );

      if (!ticketRecord) {
        return replyEphemeral(interaction, '⚠️ لم يتم العثور على بيانات هذه التذكرة.');
      }

      if (ticketRecord.rating) {
        return replyEphemeral(
          interaction,
          `⚠️ تم تقييم هذه التذكرة مسبقاً (${ticketRecord.rating}⭐).`
        );
      }

      updateTicketRecord(ticketRecord.channelId, {
        rating,
        ratedBy: interaction.user.id,
        ratedAt: new Date().toISOString(),
      });

      const staffIdForRating = resolveTicketStaffId(ticketRecord);
      const reward = await applyRatingPoints({
        interaction,
        guildId,
        ticketRecord,
        rating,
      });

      await interaction.update({ components: [] }).catch(() => {});

      const rewardText = reward.awarded
        ? `وتم إضافة **+${reward.points}** نقطة للمسؤول <@${staffIdForRating}>.`
        : 'ولم تُضف نقاط إضافية لهذا التقييم.';

      return replyEphemeral(
        interaction,
        `✅ شكراً لتقييمك (${rating}⭐)، ${rewardText}`
      );
    }

    const ticketRecord = getTicketByChannelId(interaction.channelId);

    if (interaction.customId === 'ticket_claim') {
      if (!canClaimTicket(interaction.member, ticketRecord)) {
        return replyEphemeral(
          interaction,
          '❌ لا تملك صلاحية استلام هذه التذكرة (غير مسموح لصاحب التذكرة أو لغير الرولات المحددة).'
        );
      }

      if (ticketRecord?.claimedBy) {
        return replyEphemeral(
          interaction,
          `⚠️ هذه التذكرة مستلمة بالفعل بواسطة <@${ticketRecord.claimedBy}>.`
        );
      }

      const updated = updateTicketRecord(interaction.channelId, {
        claimedBy: interaction.user.id,
        claimedTag: interaction.user.tag,
      });

      await replyEphemeral(interaction, `✅ تم استلام التذكرة بواسطة <@${interaction.user.id}>.`);

      if (interaction.message) {
        const baseEmbed = interaction.message.embeds?.[0]
          ? EmbedBuilder.from(interaction.message.embeds[0])
          : new EmbedBuilder().setColor(getPanelColor());

        baseEmbed.setDescription(
          [
            `تم استلام التذكرة بواسطة <@${interaction.user.id}>، تفضلوا بالمتابعة والحديث هنا.`,
            '',
            `**القسم:** ${updated?.typeLabel ?? 'تذكرة'}`,
            `**رقم التذكرة:** #${updated?.number ?? ''}`,
            `**صاحب التذكرة:** ${updated?.ownerId ? `<@${updated.ownerId}>` : 'غير معروف'}`,
            `**المستلم:** <@${interaction.user.id}>`,
            `**الحالة:** قيد المتابعة`,
          ].join('\n')
        );

        await interaction.message.edit({
          embeds: [baseEmbed],
          components: buildTicketControlRows(updated),
        });
      }
      return;
    }

    if (interaction.customId === 'ticket_close_save') {
      if (!canCloseTicket(interaction.member, ticketRecord)) {
        return replyEphemeral(
          interaction,
          '❌ لا تملك صلاحية إغلاق هذه التذكرة (غير مسموح لصاحب التذكرة أو لغير الرولات المحددة).'
        );
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const collectedMessages = await collectTranscriptMessages(interaction.channel, ticketRecord);
      const attachment = await buildTranscriptAttachment(
        interaction.channel,
        ticketRecord,
        collectedMessages
      );

      const updatedRecord =
        updateTicketRecord(interaction.channelId, {
          status: 'closed',
          closedBy: interaction.user.id,
          closedByTag: interaction.user.tag,
          closedAt: new Date().toISOString(),
          messages: collectedMessages,
        }) || ticketRecord;

      const staffIdForRating = resolveTicketStaffId(updatedRecord);
      const transcriptId = String(updatedRecord?.number ?? interaction.channelId);

      const freshStore = loadStore() || {};
      freshStore.ticketTranscripts ??= {};
      freshStore.ticketTranscripts[transcriptId] = {
        ...(updatedRecord || {}),
        id: transcriptId,
        messages: collectedMessages,
        savedAt: new Date().toISOString(),
      };
      saveStore(freshStore);

      const transcriptChannelId = getTranscriptChannelId(
        interaction.guildId,
        updatedRecord?.type
      );
      const reviewUrl = buildTicketTranscriptUrl(updatedRecord, transcriptId);

      if (transcriptChannelId) {
        const transcriptChannel = interaction.guild.channels.cache.get(transcriptChannelId);
        if (transcriptChannel?.isTextBased()) {
          const logEmbed = new EmbedBuilder()
            .setColor(getPanelColor())
            .setTitle(`💾 تم إغلاق وحفظ سجل التذكرة #${transcriptId}`)
            .setDescription(
              [
                `**القسم:** ${updatedRecord?.typeLabel ?? 'تذكرة'}`,
                `**صاحب التذكرة:** ${updatedRecord?.ownerId ? `<@${updatedRecord.ownerId}>` : 'غير معروف'}`,
                `**المستلم:** ${staffIdForRating ? `<@${staffIdForRating}>` : 'لم تُستلم'}`,
                `**أغلقها:** <@${interaction.user.id}>`,
                `**عدد الرسائل:** ${collectedMessages.length}`,
              ].join('\n')
            )
            .setTimestamp();

          const components = [];
          if (reviewUrl) {
            components.push(
              new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                  .setLabel('Review Ticket')
                  .setStyle(ButtonStyle.Link)
                  .setURL(reviewUrl)
              )
            );
          }

          await transcriptChannel
            .send({
              embeds: [logEmbed],
              files: [attachment],
              components,
            })
            .catch(() => {});
        }
      }

      if (updatedRecord?.ownerId) {
        const ownerUser = await interaction.client.users
          .fetch(updatedRecord.ownerId)
          .catch(() => null);
        if (ownerUser) {
          const ratingEmbed = new EmbedBuilder()
            .setColor(getPanelColor())
            .setTitle(`⭐ تقييم التذكرة #${transcriptId}`)
            .setDescription(
              `تم إغلاق تذكرتك في **${interaction.guild.name}**. يُرجى تقييم الخدمة من 1 إلى 5.`
            )
            .setImage(getRatingBannerUrl())
            .setTimestamp();

          const ratingButtons = [5, 4, 3, 2, 1].map((score) =>
            new ButtonBuilder()
              .setCustomId(`ticket_rate_${score}_${interaction.guildId}_${transcriptId}`)
              .setLabel(`${score}`)
              .setEmoji('⭐')
              .setStyle(
                score >= 4
                  ? ButtonStyle.Success
                  : score >= 2
                    ? ButtonStyle.Primary
                    : ButtonStyle.Danger
              )
          );

          await ownerUser
            .send({
              embeds: [ratingEmbed],
              components: [new ActionRowBuilder().addComponents(ratingButtons)],
            })
            .catch(() => {});
        }
      }

      await interaction.editReply({
        content: `✅ تم حفظ السجل وإغلاق التذكرة #${transcriptId}. سيتم حذف الروم خلال 5 ثوانٍ.`,
      });

      setTimeout(() => {
        interaction.channel?.delete('تم إغلاق وحفظ التذكرة').catch(() => {});
      }, 5000);
      return;
    }

    if (interaction.customId === 'ticket_delete_channel') {
      if (!canCloseTicket(interaction.member, ticketRecord)) {
        return replyEphemeral(
          interaction,
          '❌ لا تملك صلاحية حذف هذه التذكرة (غير مسموح لصاحب التذكرة أو لغير الرولات المحددة).'
        );
      }

      updateTicketRecord(interaction.channelId, {
        status: 'deleted',
        deletedBy: interaction.user.id,
        deletedAt: new Date().toISOString(),
      });

      await replyEphemeral(interaction, '🔒 سيتم حذف التشانل الآن...');
      await interaction.channel?.delete('إغلاق التشانل تماماً').catch(() => {});
      return;
    }
  } catch (err) {
    console.error('[TICKET COMPONENT ERROR]:', err);
    return replyEphemeral(interaction, `❌ حدث خطأ أثناء تنفيذ الإجراء: ${err.message}`);
  }
}
