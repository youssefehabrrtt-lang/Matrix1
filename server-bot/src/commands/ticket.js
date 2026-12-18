import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

const BANNER_URL = process.env.TICKET_BANNER_URL || '';
const LOG_CHANNEL_ID = process.env.TICKET_LOG_CHANNEL_ID || '';
const STAFF_ROLE_ID = process.env.TICKET_STAFF_ROLE_ID || '';
const CATEGORY_ID = process.env.TICKET_CATEGORY_ID || '';
const PANEL_CHANNEL_ID = process.env.TICKET_PANEL_CHANNEL_ID || '';
const PANEL_COLOR = Number(process.env.TICKET_PANEL_COLOR || 0x5865f2);

export const TICKET_TYPES = {
  support: {
    label: 'دعم فني',
    emoji: '🛠️',
    description: 'فتح تذكرة للمساعدة وحل المشاكل التقنية',
    prefix: 'support',
    kind: 'ticket',
    title: 'تذكرة دعم فني',
    color: 0x3498db,
    intro: 'اشرح مشكلتك أو استفسارك بالتفصيل وسيقوم فريق الدعم بالرد عليك.',
  },
  complaint: {
    label: 'شكوى',
    emoji: '🚨',
    description: 'تقديم شكوى رسمية لمراجعتها بسرية من الإدارة',
    prefix: 'complaint',
    kind: 'modal',
    modalTitle: 'نموذج تقديم شكوى',
    title: 'تذكرة شكوى',
    color: 0xe67e22,
    q1: 'الطرف المعني أو اسم الشكوى',
    q2: 'تفاصيل الشكوى والأدلة إن وجدت',
    q3: 'الوقت أو التاريخ التقريبي',
    q4: 'المطلوب من الإدارة',
  },
  ticket_apply: {
    label: 'تقديم على فريق التيكت',
    emoji: '🎟️',
    description: 'الانضمام إلى فريق الدعم والتذاكر في Matrix',
    prefix: 'apply-ticket',
    kind: 'modal',
    modalTitle: 'تقديم فريق التيكت',
    title: 'طلب انضمام — فريق التيكت',
    color: 0x5865f2,
    q1: 'الاسم والعمر',
    q2: 'خبرتك السابقة في التذاكر',
    q3: 'ساعات التفرغ اليومي',
    q4: 'لماذا تريد الانضمام إلى Matrix؟',
  },
  mod_apply: {
    label: 'تقديم مود',
    emoji: '🛡️',
    description: 'التقديم على رتبة إشراف ومتابعة الشات',
    prefix: 'apply-mod',
    kind: 'modal',
    modalTitle: 'تقديم إشراف (Mod)',
    title: 'طلب انضمام — فريق المود',
    color: 0x2ecc71,
    q1: 'الاسم والعمر',
    q2: 'خبرتك في الإشراف وتطبيق القوانين',
    q3: 'ساعات التفرغ اليومي',
    q4: 'كيف تتعامل مع المخالفين بهدوء؟',
  },
  admin_apply: {
    label: 'تقديم إداري',
    emoji: '👑',
    description: 'التقديم على المناصب الإدارية والتنظيمية',
    prefix: 'apply-admin',
    kind: 'modal',
    modalTitle: 'تقديم إداري (Admin)',
    title: 'طلب انضمام — الإدارة',
    color: 0x9b59b6,
    q1: 'الاسم والعمر',
    q2: 'خبراتك الإدارية والقيادية السابقة',
    q3: 'أفكارك لتطوير السيرفر',
    q4: 'مدى التزامك بالاجتماعات والمتابعة',
  },
  suggestion: {
    label: 'اقتراح / شراكة',
    emoji: '💡',
    description: 'مناقشة فكرة جديدة أو طلب تعاون مع Matrix',
    prefix: 'idea',
    kind: 'ticket',
    title: 'تذكرة اقتراح أو شراكة',
    color: 0x1abc9c,
    intro: 'اكتب تفاصيل الاقتراح أو الشراكة والهدف منها بوضوح.',
  },
};

export const data = new SlashCommandBuilder()
  .setName('ticket')
  .setDescription('إرسال لوحة التذاكر والتقديم المنظمة')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels);

export function buildTicketPanelEmbed() {
  const embed = new EmbedBuilder()
    .setColor(PANEL_COLOR)
    .setDescription(
      [
        '# 🎫 مركز التذاكر — MATRIX',
        '## **الدعم الفني، الشكاوى، والتقديمات**',
        '━━━━━━━━━━━━━━━━━━━━',
        '**نرحب بجميع المتقدمين والزوار في ماتريكس.** يرجى قراءة الشروط بعناية قبل اختيار القسم المناسب من القائمة بالأسفل.',
        '',
        '### **الأقسام المتاحة**',
        '* 🛠️ **دعم فني:** حل المشاكل التقنية والاستفسارات.',
        '* 🚨 **شكوى:** إرسال شكوى رسمية بسرية للإدارة.',
        '* 🎟️ **تقديم على فريق التيكت:** الانضمام لفريق الدعم.',
        '* 🛡️ **تقديم مود:** إشراف ومتابعة الشات.',
        '* 👑 **تقديم إداري:** المناصب الإدارية والتنظيمية.',
        '* 💡 **اقتراح / شراكة:** أفكار جديدة أو تعاون.',
        '',
        '### **شروط مهمة**',
        '* **الجدية والوضوح:** الإجابة عن جميع الأسئلة بصدق ودقة.',
        '* **منع التكرار:** عدم فتح أكثر من تذكرة في نفس القسم.',
        '* **المراجعة:** تُراجع الطلبات والشكاوى من قِبل الإدارة المختصة.',
        '━━━━━━━━━━━━━━━━━━━━',
        '> **سيتم التواصل مع المقبولين لاستكمال إجراءات القبول — بالتوفيق للجميع.**',
      ].join('\n'),
    );

  if (BANNER_URL) embed.setImage(BANNER_URL);
  return embed;
}

export function buildTicketPanelRows() {
  const options = Object.entries(TICKET_TYPES).map(([value, cfg]) => ({
    label: cfg.label,
    emoji: cfg.emoji,
    description: cfg.description,
    value,
  }));

  const menu = new StringSelectMenuBuilder()
    .setCustomId('ticket_type_select')
    .setPlaceholder('✨ اختر نوع التذكرة أو التقديم من هنا...')
    .addOptions(options);

  return [new ActionRowBuilder().addComponents(menu)];
}

function buildTicketControlRows(claimedById = null) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('ticket_claim_btn')
        .setLabel(claimedById ? 'تم الاستلام' : 'استلام التذكرة')
        .setStyle(claimedById ? ButtonStyle.Success : ButtonStyle.Primary)
        .setDisabled(Boolean(claimedById)),
      new ButtonBuilder()
        .setCustomId('ticket_close_btn')
        .setLabel('إغلاق وحفظ السجل')
        .setStyle(ButtonStyle.Danger),
    ),
  ];
}

export async function execute(interaction) {
  const targetChannel = PANEL_CHANNEL_ID
    ? await interaction.guild.channels.fetch(PANEL_CHANNEL_ID).catch(() => interaction.channel)
    : interaction.channel;

  await targetChannel.send({
    embeds: [buildTicketPanelEmbed()],
    components: buildTicketPanelRows(),
  });

  return interaction.reply({
    content: `تم إرسال لوحة التذاكر في <#${targetChannel.id}>.`,
    ephemeral: true,
  });
}

async function sendLog(guild, payload) {
  if (!LOG_CHANNEL_ID) return;
  const channel = await guild.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (channel?.isTextBased()) {
    await channel.send(payload).catch(() => null);
  }
}

function getRoleForType(type) {
  const map = {
    support: process.env.TICKET_SUPPORT_ROLE_ID,
    complaint: process.env.TICKET_COMPLAINT_ROLE_ID,
    ticket_apply: process.env.TICKET_APPLY_ROLE_ID,
    mod_apply: process.env.TICKET_MOD_ROLE_ID,
    admin_apply: process.env.TICKET_ADMIN_ROLE_ID,
    suggestion: process.env.TICKET_SUGGESTION_ROLE_ID,
  };
  return map[type] || STAFF_ROLE_ID || '';
}

function getCategoryForType(type) {
  const map = {
    support: process.env.TICKET_SUPPORT_CATEGORY_ID,
    complaint: process.env.TICKET_COMPLAINT_CATEGORY_ID,
    ticket_apply: process.env.TICKET_APPLY_CATEGORY_ID,
    mod_apply: process.env.TICKET_MOD_CATEGORY_ID,
    admin_apply: process.env.TICKET_ADMIN_CATEGORY_ID,
    suggestion: process.env.TICKET_SUGGESTION_CATEGORY_ID,
  };
  return map[type] || CATEGORY_ID || undefined;
}

async function createTicketChannel(interaction, { type, answers = null }) {
  const cfg = TICKET_TYPES[type];
  if (!cfg) {
    return interaction.reply({ content: 'نوع التذكرة غير معروف.', ephemeral: true });
  }

  const store = loadStore();
  store.tickets ??= [];

  const existing = store.tickets.find(
    (t) => t.userId === interaction.user.id && t.status === 'open' && t.type === type,
  );
  if (existing) {
    return interaction.reply({
      content: `لديك تذكرة مفتوحة بالفعل في هذا القسم: <#${existing.channelId}>`,
      ephemeral: true,
    });
  }

  const roleId = getRoleForType(type);
  const categoryId = getCategoryForType(type);

  const safeName = `${cfg.prefix}-${interaction.user.username}`
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '')
    .slice(0, 90);

  const overwrites = [
    { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: interaction.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
      ],
    },
  ];

  if (roleId) {
    overwrites.push({
      id: roleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels,
      ],
    });
  }

  const channel = await interaction.guild.channels.create({
    name: safeName || `ticket-${Date.now()}`,
    type: ChannelType.GuildText,
    parent: categoryId,
    permissionOverwrites: overwrites,
  });

  store.tickets.push({
    id: channel.id,
    channelId: channel.id,
    userId: interaction.user.id,
    type,
    status: 'open',
    claimedBy: null,
    createdAt: Date.now(),
    answers,
  });
  saveStore(store);

  const lines = [`# ${cfg.emoji} ${cfg.title}`, `## **فتحها:** <@${interaction.user.id}>`, ''];

  if (answers) {
    lines.push(
      `* **${cfg.q1}:** ${answers.q1}`,
      `* **${cfg.q2}:** ${answers.q2}`,
      `* **${cfg.q3}:** ${answers.q3}`,
      `* **${cfg.q4}:** ${answers.q4}`,
      '',
    );
  } else {
    lines.push(cfg.intro);
  }

  const mention = roleId ? `<@&${roleId}> <@${interaction.user.id}>` : `<@${interaction.user.id}>`;

  await channel.send({
    content: mention,
    embeds: [new EmbedBuilder().setColor(cfg.color).setDescription(lines.join('\n'))],
    components: buildTicketControlRows(null),
  });

  await sendLog(interaction.guild, {
    embeds: [
      new EmbedBuilder()
        .setColor(cfg.color)
        .setDescription(
          `# فتح تذكرة\n## القسم: ${cfg.label}\n* **العضو:** <@${interaction.user.id}>\n* **الروم:** <#${channel.id}>`,
        ),
    ],
  });

  return interaction.reply({
    content: `تم فتح التذكرة بنجاح: <#${channel.id}>`,
    ephemeral: true,
  });
}

export async function handleComponent(interaction) {
  if (interaction.isStringSelectMenu() && interaction.customId === 'ticket_type_select') {
    const type = interaction.values[0];
    const cfg = TICKET_TYPES[type];
    if (!cfg) {
      return interaction.reply({ content: 'الاختيار غير متاح.', ephemeral: true });
    }

    if (cfg.kind === 'ticket') {
      return createTicketChannel(interaction, { type });
    }

    const modal = new ModalBuilder()
      .setCustomId(`ticket_modal_${type}`)
      .setTitle(cfg.modalTitle);

    const fields = [
      new TextInputBuilder().setCustomId('q1').setLabel(cfg.q1).setStyle(TextInputStyle.Short).setRequired(true),
      new TextInputBuilder().setCustomId('q2').setLabel(cfg.q2).setStyle(TextInputStyle.Paragraph).setRequired(true),
      new TextInputBuilder().setCustomId('q3').setLabel(cfg.q3).setStyle(TextInputStyle.Short).setRequired(true),
      new TextInputBuilder().setCustomId('q4').setLabel(cfg.q4).setStyle(TextInputStyle.Paragraph).setRequired(true),
    ];

    modal.addComponents(...fields.map((f) => new ActionRowBuilder().addComponents(f)));
    return interaction.showModal(modal);
  }

  if (interaction.isButton()) {
    if (interaction.customId === 'ticket_claim_btn') {
      const store = loadStore();
      store.tickets ??= [];
      const ticket = store.tickets.find((t) => t.channelId === interaction.channel.id && t.status === 'open');
      if (!ticket) {
        return interaction.reply({ content: 'تعذر العثور على بيانات التذكرة.', ephemeral: true });
      }

      const requiredRole = getRoleForType(ticket.type);
      if (requiredRole && !interaction.member.roles.cache.has(requiredRole)) {
        return interaction.reply({ content: 'هذا الزر مخصص للفريق المسؤول عن هذا القسم فقط.', ephemeral: true });
      }

      ticket.claimedBy = interaction.user.id;
      saveStore(store);

      await interaction.message.edit({ components: buildTicketControlRows(interaction.user.id) });
      await interaction.reply({ content: `تم استلام التذكرة بواسطة <@${interaction.user.id}>.` });

      await sendLog(interaction.guild, {
        embeds: [
          new EmbedBuilder()
            .setColor(0x3498db)
            .setDescription(`# استلام تذكرة\n* **المسؤول:** <@${interaction.user.id}>\n* **الروم:** <#${interaction.channel.id}>`),
        ],
      });
      return;
    }

    if (interaction.customId === 'ticket_close_btn') {
      const store = loadStore();
      store.tickets ??= [];
      const ticket = store.tickets.find((t) => t.channelId === interaction.channel.id && t.status === 'open');
      if (ticket) {
        ticket.status = 'closed';
        ticket.closedBy = interaction.user.id;
        ticket.closedAt = Date.now();
        saveStore(store);
      }

      const fetched = await interaction.channel.messages.fetch({ limit: 100 }).catch(() => null);
      const transcriptText = fetched
        ? [...fetched.values()]
            .reverse()
            .map((m) => `[${m.createdAt.toISOString()}] ${m.author.tag}: ${m.content || '[Embed/Attachment]'}`)
            .join('\n')
        : 'لا توجد رسائل محفوظة.';

      await sendLog(interaction.guild, {
        embeds: [
          new EmbedBuilder()
            .setColor(0xe74c3c)
            .setDescription(
              `# إغلاق تذكرة\n* **أُغلقت بواسطة:** <@${interaction.user.id}>\n* **الروم:** \`${interaction.channel.name}\``,
            ),
        ],
        files: [
          {
            attachment: Buffer.from(transcriptText, 'utf8'),
            name: `${interaction.channel.name}-transcript.txt`,
          },
        ],
      });

      await interaction.reply({ content: 'سيتم إغلاق التذكرة خلال 5 ثوانٍ...' });
      setTimeout(() => {
        interaction.channel.delete().catch(() => null);
      }, 5000);
    }
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith('ticket_modal_')) {
    const type = interaction.customId.replace('ticket_modal_', '');
    const answers = {
      q1: interaction.fields.getTextInputValue('q1'),
      q2: interaction.fields.getTextInputValue('q2'),
      q3: interaction.fields.getTextInputValue('q3'),
      q4: interaction.fields.getTextInputValue('q4'),
    };
    return createTicketChannel(interaction, { type, answers });
  }
}
