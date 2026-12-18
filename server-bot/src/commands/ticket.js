import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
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

export const data = new SlashCommandBuilder()
  .setName('ticket')
  .setDescription('إرسال لوحة التذاكر والتقديم على فريق التيكت')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels);

export function buildTicketPanelEmbed() {
  const embed = new EmbedBuilder()
    .setColor(0x2b2d31)
    .setDescription(
      [
        '# مركز التذاكر — Matrix',
        '## الدعم الفني والتقديم على فريق التيكت',
        '',
        'نرحب بجميع المتقدمين للانضمام إلى فريق التيكت في ماتريكس. يرجى قراءة رسالة التقديم بعناية والتأكد من استيفاء جميع الشروط قبل إرسال طلبك.',
        '',
        '* **الالتزام والجدية:** الالتزام بالجدية والانضباط أثناء التقديم.',
        '* **الوضوح والمصداقية:** الإجابة عن جميع الأسئلة بوضوح وصدق.',
        '* **منع التكرار:** عدم التكرار أو التقديم أكثر من مرة.',
        '',
        '> سيتم مراجعة جميع الطلبات من قِبل الإدارة، وسيتم التواصل مع المقبولين لاستكمال إجراءات القبول. نتمنى التوفيق لجميع المتقدمين.',
      ].join('\n'),
    );

  if (BANNER_URL) {
    embed.setImage(BANNER_URL);
  }

  return embed;
}

export function buildTicketPanelRows() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('ticket_apply_btn')
        .setLabel('تقديم على فريق التيكت')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('ticket_support_btn')
        .setLabel('فتح تذكرة دعم فني')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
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
  await interaction.channel.send({
    embeds: [buildTicketPanelEmbed()],
    components: buildTicketPanelRows(),
  });

  return interaction.reply({
    content: 'تم إرسال لوحة التذاكر بنجاح.',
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

async function createTicketChannel(interaction, { type, answers = null }) {
  const store = loadStore();
  store.tickets ??= [];

  const existing = store.tickets.find(
    (t) => t.userId === interaction.user.id && t.status === 'open' && t.type === type,
  );
  if (existing) {
    return interaction.reply({
      content: `لديك تذكرة مفتوحة بالفعل: <#${existing.channelId}>`,
      ephemeral: true,
    });
  }

  const safeName = `${type === 'apply' ? 'apply' : 'ticket'}-${interaction.user.username}`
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

  if (STAFF_ROLE_ID) {
    overwrites.push({
      id: STAFF_ROLE_ID,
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
    parent: CATEGORY_ID || undefined,
    permissionOverwrites: overwrites,
  });

  const ticketRecord = {
    id: channel.id,
    channelId: channel.id,
    userId: interaction.user.id,
    type,
    status: 'open',
    claimedBy: null,
    createdAt: Date.now(),
    answers,
  };

  store.tickets.push(ticketRecord);
  saveStore(store);

  const lines = [
    type === 'apply' ? '# طلب انضمام — فريق التيكت' : '# تذكرة دعم فني',
    `## فتحها: <@${interaction.user.id}>`,
    '',
  ];

  if (answers) {
    lines.push(
      `* **الاسم والعمر:** ${answers.age}`,
      `* **الخبرة:** ${answers.experience}`,
      `* **التفرغ اليومي:** ${answers.availability}`,
      `* **سبب التقديم:** ${answers.reason}`,
      '',
    );
  } else {
    lines.push('اشرح مشكلتك أو استفسارك بالتفصيل وسيقوم فريق الدعم بالرد عليك.');
  }

  const mention = STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}> <@${interaction.user.id}>` : `<@${interaction.user.id}>`;

  await channel.send({
    content: mention,
    embeds: [new EmbedBuilder().setColor(0x5865f2).setDescription(lines.join('\n'))],
    components: buildTicketControlRows(null),
  });

  await sendLog(interaction.guild, {
    embeds: [
      new EmbedBuilder()
        .setColor(0x2ecc71)
        .setDescription(
          `# فتح تذكرة\n## النوع: ${type === 'apply' ? 'تقديم' : 'دعم فني'}\n* **العضو:** <@${interaction.user.id}>\n* **الروم:** <#${channel.id}>`,
        ),
    ],
  });

  return interaction.reply({
    content: `تم فتح التذكرة بنجاح: <#${channel.id}>`,
    ephemeral: true,
  });
}

export async function handleComponent(interaction) {
  if (interaction.isButton()) {
    if (interaction.customId === 'ticket_apply_btn') {
      const modal = new ModalBuilder()
        .setCustomId('ticket_apply_modal')
        .setTitle('نموذج التقديم على فريق التيكت');

      const ageInput = new TextInputBuilder()
        .setCustomId('age')
        .setLabel('الاسم والعمر')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const expInput = new TextInputBuilder()
        .setCustomId('experience')
        .setLabel('خبرتك السابقة في التذاكر أو الإدارة')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true);

      const availInput = new TextInputBuilder()
        .setCustomId('availability')
        .setLabel('عدد ساعات التفرغ اليومي')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const reasonInput = new TextInputBuilder()
        .setCustomId('reason')
        .setLabel('لماذا تريد الانضمام إلى Matrix؟')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true);

      modal.addComponents(
        new ActionRowBuilder().addComponents(ageInput),
        new ActionRowBuilder().addComponents(expInput),
        new ActionRowBuilder().addComponents(availInput),
        new ActionRowBuilder().addComponents(reasonInput),
      );

      return interaction.showModal(modal);
    }

    if (interaction.customId === 'ticket_support_btn') {
      return createTicketChannel(interaction, { type: 'support' });
    }

    if (interaction.customId === 'ticket_claim_btn') {
      if (STAFF_ROLE_ID && !interaction.member.roles.cache.has(STAFF_ROLE_ID)) {
        return interaction.reply({ content: 'هذا الزر مخصص لفريق التيكت فقط.', ephemeral: true });
      }

      const store = loadStore();
      store.tickets ??= [];
      const ticket = store.tickets.find((t) => t.channelId === interaction.channel.id && t.status === 'open');
      if (!ticket) {
        return interaction.reply({ content: 'تعذر العثور على بيانات التذكرة.', ephemeral: true });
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

  if (interaction.isModalSubmit() && interaction.customId === 'ticket_apply_modal') {
    const answers = {
      age: interaction.fields.getTextInputValue('age'),
      experience: interaction.fields.getTextInputValue('experience'),
      availability: interaction.fields.getTextInputValue('availability'),
      reason: interaction.fields.getTextInputValue('reason'),
    };
    return createTicketChannel(interaction, { type: 'apply', answers });
  }
}
