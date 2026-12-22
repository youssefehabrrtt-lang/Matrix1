import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} from 'discord.js';
import {
  loadStore,
  saveStore,
  getNextTicketNumber,
  createTicketRecord,
} from '../services/store.js';

const DEFAULT_VACATION_BANNER =
  process.env.VACATION_BANNER_URL ||
  process.env.TICKET_BANNER_URL ||
  'https://cdn.discordapp.com/attachments/1572375680455417999/1583553694367219712/Gemini_Generated_Image_54b56726152f2fe1.jpeg?ex=6b26cecd&is=6b257d4d&hm=8226319e9cd8b540cc07a73bebf7cdf76f45809ba729d81a7bb3bf9bb74ed55f';

const PURPLE_ACCENT = 0x8b5cf6;

function getVacationColor() {
  const raw =
    process.env.VACATION_PANEL_COLOR ||
    process.env.TICKET_PANEL_COLOR ||
    '8b5cf6';
  const cleaned = String(raw).replace(/^#/, '').trim();
  const parsed = Number.parseInt(cleaned, 16);
  if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 0xffffff) {
    return parsed;
  }
  return PURPLE_ACCENT;
}

function getVacationLogChannelId(guildId) {
  if (
    process.env.VACATION_LOG_CHANNEL_ID &&
    String(process.env.VACATION_LOG_CHANNEL_ID).trim() !== ''
  ) {
    return String(process.env.VACATION_LOG_CHANNEL_ID).trim();
  }
  const store = loadStore() || {};
  return (
    store.guildConfigs?.[guildId]?.vacationLogChannelId ||
    store.vacationLogChannelId ||
    null
  );
}

function setVacationLogChannelId(guildId, channelId) {
  const store = loadStore() || {};
  store.vacationLogChannelId = channelId;
  store.guildConfigs ??= {};
  store.guildConfigs[guildId] ??= {};
  store.guildConfigs[guildId].vacationLogChannelId = channelId;
  store.guildConfigs[guildId].updatedAt = new Date().toISOString();
  saveStore(store);
}

function getStaffRoleId() {
  return (
    process.env.UPPER_MANAGEMENT_ROLE_ID ||
    process.env.VACATION_APPROVER_ROLE_ID ||
    process.env.TICKET_STAFF_ROLE_ID ||
    null
  );
}

export function buildVacationPanelPayload() {
  const embed = new EmbedBuilder()
    .setColor(getVacationColor())
    .setTitle('🏖️ نظام طلبات الإجازة')
    .setDescription(
      [
        'اضغط على الزر بالأسفل لتقديم طلب إجازة رسمي وتحديد **السبب** و**مدة الإجازة**.',
        'سيتم إرسال الطلب مباشرة إلى لوج الإجازات للإدارة العليا للمراجعة والبتّ فيه.',
      ].join('\n')
    )
    .setImage(DEFAULT_VACATION_BANNER)
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('vac_open_modal')
      .setLabel('تقديم طلب إجازة')
      .setEmoji('🏖️')
      .setStyle(ButtonStyle.Primary)
  );

  return { embeds: [embed], components: [row] };
}

export function buildVacationModal() {
  const modal = new ModalBuilder()
    .setCustomId('vac_submit_modal')
    .setTitle('تقديم طلب إجازة رسمي');

  const reasonInput = new TextInputBuilder()
    .setCustomId('vac_reason_input')
    .setLabel('ما هو سبب طلب الإجازة؟')
    .setPlaceholder('اكتب سبب طلب الإجازة بشكل رسمي وواضح...')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(1000);

  const durationInput = new TextInputBuilder()
    .setCustomId('vac_duration_input')
    .setLabel('ما هي مدة الإجازة؟')
    .setPlaceholder('مثال: 3 أيام / أسبوع / من تاريخ كذا إلى كذا...')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(200);

  modal.addComponents(
    new ActionRowBuilder().addComponents(reasonInput),
    new ActionRowBuilder().addComponents(durationInput)
  );

  return modal;
}

export const data = new SlashCommandBuilder()
  .setName('vacation')
  .setDescription('إدارة نظام الإجازات')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
  .addSubcommand((sub) =>
    sub
      .setName('panel')
      .setDescription('إرسال لوحة طلب الإجازة مع البانر')
      .addChannelOption((opt) =>
        opt
          .setName('channel')
          .setDescription('الروم المطلوب إرسال لوحة الإجازة فيه')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(false)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('set-log')
      .setDescription('تحديد تشانل لوج الإجازات التلقائي للإدارة العليا')
      .addChannelOption((opt) =>
        opt
          .setName('channel')
          .setDescription('تشانل لوج الإجازات')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(true)
      )
  );

export async function execute(interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === 'panel') {
    const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
    await targetChannel.send(buildVacationPanelPayload());
    return interaction.reply({
      content: `✅ تم إرسال لوحة طلب الإجازة في ${targetChannel}.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'set-log') {
    if (!interaction.guildId) {
      return interaction.reply({
        content: '❌ هذا الأمر يعمل داخل السيرفر فقط.',
        flags: MessageFlags.Ephemeral,
      });
    }
    const logChannel = interaction.options.getChannel('channel', true);
    setVacationLogChannelId(interaction.guildId, logChannel.id);
    return interaction.reply({
      content: `✅ تم تحديد ${logChannel} كروم تلقائي للوج الإجازات.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

export async function handleVacationComponent(interaction) {
  if (interaction.isButton() && interaction.customId === 'vac_open_modal') {
    return interaction.showModal(buildVacationModal());
  }

  if (interaction.isModalSubmit() && interaction.customId === 'vac_submit_modal') {
    const reason = interaction.fields.getTextInputValue('vac_reason_input')?.trim();
    const duration = interaction.fields.getTextInputValue('vac_duration_input')?.trim();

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

    const vacId = String(ticketNumber);
    const store = loadStore() || {};
    store.vacations ??= [];
    store.vacations.push({
      id: vacId,
      guildId: interaction.guildId,
      ticketNumber,
      channelId: ticketChannel.id,
      userId: interaction.user.id,
      userTag: interaction.user.tag,
      reason,
      duration,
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
          content: `السبب: ${reason} | المدة: ${duration}`,
          timestamp: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
    });

    const avatarUrl = interaction.user.displayAvatarURL({ extension: 'png', size: 256 });

    const ticketEmbed = new EmbedBuilder()
      .setColor(getVacationColor())
      .setAuthor({
        name: `🏖️ طلب إجازة — تيكت #${ticketNumber}`,
        iconURL: avatarUrl,
      })
      .setDescription(
        [
          `حضرة العضو <@${interaction.user.id}>، تم تسجيل طلب إجازتكم رسمياً.`,
          '**يرجى الانتظار لحين موافقة أو رفض الإدارة العليا على طلب إجازتك.**',
          '',
          `**مقدم الطلب:** <@${interaction.user.id}>`,
          `**السبب:** ${reason}`,
          `**مدة الإجازة:** ${duration}`,
          `**الحالة:** قيد انتظار الإدارة العليا ⏳`,
        ].join('\n')
      )
      .setThumbnail(avatarUrl)
      .setImage(DEFAULT_VACATION_BANNER)
      .setTimestamp();

    const actionRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`vac_approve_${vacId}`)
        .setLabel('موافقة على الإجازة')
        .setEmoji('✅')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`vac_reject_${vacId}`)
        .setLabel('رفض الإجازة')
        .setEmoji('❌')
        .setStyle(ButtonStyle.Danger)
    );

    await ticketChannel.send({
      embeds: [ticketEmbed],
      components: [actionRow],
    });

    const logChannelId = getVacationLogChannelId(interaction.guildId);
    if (logChannelId) {
      const logChannel =
        interaction.guild.channels.cache.get(logChannelId) ||
        (await interaction.guild.channels.fetch(logChannelId).catch(() => null));
      if (logChannel?.isTextBased()) {
        const logEmbed = new EmbedBuilder()
          .setColor(getVacationColor())
          .setTitle(`📋 لوج إجازة جديد — #${ticketNumber}`)
          .setDescription(
            [
              `**من فتح التذكرة:** <@${interaction.user.id}> (${interaction.user.tag})`,
              `**السبب:** ${reason}`,
              `**مدة الإجازة:** ${duration}`,
              `**التشانل:** <#${ticketChannel.id}>`,
              `**الحالة:** قيد الانتظار ⏳`,
            ].join('\n')
          )
          .setThumbnail(avatarUrl)
          .setTimestamp();

        await logChannel
          .send({
            embeds: [logEmbed],
            components: [actionRow],
          })
          .catch(() => {});
      }
    }

    return interaction.reply({
      content: `✅ تم إرسال طلب إجازتك (${ticketChannel})، يرجى الانتظار حتى موافقة أو رفض الإدارة العليا.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}
