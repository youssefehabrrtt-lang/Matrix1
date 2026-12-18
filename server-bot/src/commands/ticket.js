import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  AttachmentBuilder,
} from 'discord.js';
import {
  loadStore,
  getNextTicketNumber,
  resetTicketCounter,
  createTicketRecord,
  getTicketByChannelId,
  updateTicketRecord,
} from '../services/store.js';

const DEFAULT_BANNER_URL =
  'https://cdn.discordapp.com/attachments/1572375680455417999/1583531764377456792/Gemini_Generated_Image_995a0da61139a497.jpeg?ex=6b26ba61&is=6b2568e1&hm=7992f33fe480b0d2df700e0f93ff1aaa3a88b29929d504012128aef0733b4e62';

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
  },
  support: {
    id: 'support',
    label: 'دعم فني',
    emoji: '🛠️',
    description: 'افتح تذكرة للتحدث مع الدعم الفني',
    welcomeNote: 'تفضل بشرح مشكلتك أو سؤالك وسيتواصل معك فريق الدعم هنا.',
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
  return getEnvValue('TICKET_BANNER_URL', 'ticket_banner_url') || DEFAULT_BANNER_URL;
}

function getPanelColor() {
  const raw = getEnvValue('TICKET_PANEL_COLOR', 'ticket_panel_color');
  if (!raw) return 0x5865f2;

  const cleaned = raw.replace(/^#/, '');
  const parsed = Number.parseInt(cleaned, 16);
  if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 0xffffff) {
    return parsed;
  }

  const numeric = Number(raw);
  if (!Number.isNaN(numeric) && numeric >= 0 && numeric <= 0xffffff) {
    return numeric;
  }

  return 0x5865f2;
}

function getStaffRoleId() {
  return getEnvValue('TICKET_STAFF_ROLE_ID', 'ticket_staff_role_id');
}

function getLogChannelId() {
  return getEnvValue('TICKET_LOG_CHANNEL_ID', 'ticket_log_channel_id');
}

function isStaff(member) {
  if (!member) return false;
  if (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageChannels)
  ) {
    return true;
  }
  const staffRoleId = getStaffRoleId();
  return staffRoleId ? member.roles?.cache?.has(staffRoleId) : false;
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
    const claimed = t.claimedTag || (t.claimedBy ? `<@${t.claimedBy}>` : 'لم تُستلم');
    const status = formatTicketStatus(t.status);
    const msgsCount = Array.isArray(t.messages) ? t.messages.length : 0;
    const created = t.createdAt ? new Date(t.createdAt).toLocaleString('ar-EG') : 'غير محدد';

    return [
      `• **تيكت #${num}** | القسم: **${type}** | الحالة: ${status}`,
      `  العضو: ${owner} | المستلم: ${claimed} | الرسائل: ${msgsCount} | الفتح: ${created}`,
    ].join('\n');
  });

  const textFileLines = ordered.map((t) => {
    const msgs = Array.isArray(t.messages) ? t.messages : [];
    const msgDump = msgs.length
      ? msgs
          .map(
            (m) =>
              `    [${m.timestamp ? new Date(m.timestamp).toLocaleString('ar-EG') : ''}] ${m.authorTag || m.authorId}: ${m.content}`
          )
          .join('\n')
      : '    (لا توجد رسائل مسجلة)';

    return [
      `========================================`,
      `تيكت رقم: #${t.number ?? '?'} | النوع: ${t.typeLabel || t.type || 'تذكرة'} | الحالة: تم فتح التذكرة (${t.status || 'open'})`,
      `صاحب التذكرة: ${t.ownerTag || t.ownerId || 'غير معروف'}`,
      `المستلم: ${t.claimedTag || t.claimedBy || 'لم تُستلم'}`,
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

async function buildTranscriptAttachment(channel, ticketRecord) {
  const storedMessages = Array.isArray(ticketRecord?.messages) ? ticketRecord.messages : [];
  let lines = [];

  if (storedMessages.length > 0) {
    lines = storedMessages.map((msg) => {
      const time = msg.timestamp ? new Date(msg.timestamp).toLocaleString('ar-EG') : '';
      const attachments =
        Array.isArray(msg.attachments) && msg.attachments.length
          ? ` [مرفقات: ${msg.attachments.join(', ')}]`
          : '';
      return `[${time}] ${msg.authorTag || msg.authorId}: ${msg.content || '(بدون نص)'}${attachments}`;
    });
  } else {
    const messages = await channel.messages.fetch({ limit: 100 });
    const sorted = [...messages.values()].sort(
      (a, b) => a.createdTimestamp - b.createdTimestamp
    );
    lines = sorted.map((msg) => {
      const time = new Date(msg.createdTimestamp).toLocaleString('ar-EG');
      const attachments = msg.attachments.size
        ? ` [مرفقات: ${[...msg.attachments.values()].map((a) => a.url).join(', ')}]`
        : '';
      return `[${time}] ${msg.author?.tag ?? msg.authorId}: ${msg.content || '(بدون نص)'}${attachments}`;
    });
  }

  const header = [
    `سجل التذكرة رقم: #${ticketRecord?.number ?? 'غير معروف'}`,
    `القسم: ${ticketRecord?.typeLabel ?? 'تذكرة'}`,
    `صاحب التذكرة: ${ticketRecord?.ownerTag ?? ticketRecord?.ownerId ?? 'غير معروف'}`,
    `المستلم: ${ticketRecord?.claimedTag ?? (ticketRecord?.claimedBy ? `<@${ticketRecord.claimedBy}>` : 'لم يتم الاستلام')}`,
    `تاريخ الحفظ: ${new Date().toISOString()}`,
    '====================================================',
    '',
  ].join('\n');

  const content = header + (lines.length ? lines.join('\n') : 'لا توجد رسائل مسجلة.');
  return new AttachmentBuilder(Buffer.from(content, 'utf8'), {
    name: `ticket-${ticketRecord?.number ?? channel.id}-transcript.txt`,
  });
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
    sub
      .setName('logs')
      .setDescription('عرض جميع لوجات وسجلات التذاكر المحفوظة')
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
      const store = loadStore();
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
  const staffRoleId = getStaffRoleId();

  const permissionOverwrites = [
    {
      id: interaction.guild.roles.everyone.id,
      deny: [PermissionFlagsBits.ViewChannel],
    },
    {
      id: interaction.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
      ],
    },
    {
      id: interaction.client.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    },
  ];

  if (staffRoleId) {
    permissionOverwrites.push({
      id: staffRoleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
      ],
    });
  }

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

  const logChannelId = getLogChannelId();
  if (logChannelId) {
    const logChannel = interaction.guild.channels.cache.get(logChannelId);
    if (logChannel?.isTextBased()) {
