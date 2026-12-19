import fs from 'node:fs';
import path from 'node:path';
import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  AttachmentBuilder,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';
import { sendPointsLog } from '../services/pointsLogger.js';

const SHIFT_BANNER_URL = process.env.SHIFT_BANNER_URL || null;
const SHIFT_BANNER_FILE = path.resolve(process.cwd(), 'assets', 'shift-banner.png');

function buildBannerPayload() {
  if (SHIFT_BANNER_URL && /^https?:\/\//i.test(SHIFT_BANNER_URL)) {
    return { imageUrl: SHIFT_BANNER_URL, files: [] };
  }
  if (fs.existsSync(SHIFT_BANNER_FILE)) {
    const fileName = 'shift-banner.png';
    return {
      imageUrl: `attachment://${fileName}`,
      files: [new AttachmentBuilder(SHIFT_BANNER_FILE, { name: fileName })],
    };
  }
  return { imageUrl: null, files: [] };
}

function getShiftLogChannelId(guildId) {
  const store = loadStore();
  return (
    store?.guildConfigs?.[guildId]?.shiftLogChannelId ||
    process.env.SHIFT_LOG_CHANNEL_ID ||
    null
  );
}

function getPointsLogChannelId(guildId) {
  const store = loadStore();
  return (
    store?.guildConfigs?.[guildId]?.pointsLogChannelId ||
    process.env.POINTS_LOG_CHANNEL_ID ||
    null
  );
}

export function buildShiftPanelEmbed() {
  const { imageUrl } = buildBannerPayload();
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setDescription(
      [
        '# 🕒 لوحة الشِفت والدوام',
        '## سجّل دخولك أو غادر الشِفت من الأزرار بالأسفل',
        'سيتم تسجيل وقت الدخول والخروج وحساب مدة الشِفت تلقائياً.',
      ].join('\n')
    );

  if (imageUrl) embed.setImage(imageUrl);
  return embed;
}

export function buildShiftPanelComponents() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('shift_start_btn')
        .setLabel('تسجيل الدخول في الشِفت')
        .setEmoji('🟢')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId('shift_end_btn')
        .setLabel('مغادرة الشِفت')
        .setEmoji('🔴')
        .setStyle(ButtonStyle.Danger)
    ),
  ];
}

async function sendShiftLogEmbed(guild, embed, files = []) {
  const logChannelId = getShiftLogChannelId(guild.id);
  if (!logChannelId) return;
  const ch = guild.channels.cache.get(logChannelId);
  if (ch?.isTextBased()) {
    await ch.send({ embeds: [embed], files }).catch(() => {});
  }
}

async function startShiftForUser(interaction) {
  const store = loadStore();
  store.shifts ??= {};
  const guildShifts = (store.shifts[interaction.guildId] ??= {});
  const userId = interaction.user.id;
  const current = guildShifts[userId];

  if (current?.active) {
    return interaction.reply({
      content: '⚠️ أنت مسجل دخول في شِفت بالفعل.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const now = Date.now();
  guildShifts[userId] = {
    active: true,
    startedAt: now,
    totalMs: current?.totalMs || 0,
  };
  saveStore(store);

  const { imageUrl, files } = buildBannerPayload();
  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setDescription(
      [
        '# 🟢 تسجيل الدخول في الشِفت',
        `## المشرف: <@${userId}>`,
        `**وقت البدء:** <t:${Math.floor(now / 1000)}:F>`,
      ].join('\n')
    );
  if (imageUrl) embed.setImage(imageUrl);

  await sendShiftLogEmbed(interaction.guild, embed, files);

  return interaction.reply({
    embeds: [embed],
    files,
    flags: MessageFlags.Ephemeral,
  });
}

async function endShiftForUser(interaction) {
  const store = loadStore();
  store.shifts ??= {};
  const guildShifts = (store.shifts[interaction.guildId] ??= {});
  const userId = interaction.user.id;
  const current = guildShifts[userId];

  if (!current?.active) {
    return interaction.reply({
      content: '⚠️ لا يوجد شِفت نشط لتسجيل مغادرته.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const now = Date.now();
  const elapsed = now - current.startedAt;
  const nextTotalMs = (current.totalMs || 0) + elapsed;

  guildShifts[userId] = {
    active: false,
    startedAt: null,
    totalMs: nextTotalMs,
  };
  saveStore(store);

  const mins = Math.max(1, Math.round(elapsed / 60000));
  const totalMins = Math.round(nextTotalMs / 60000);

  const earnedPoints = Number((mins / 60).toFixed(2));
  let newBalance = null;

  if (earnedPoints > 0 && interaction.client.points?.addPoints) {
    const res = await interaction.client.points
      .addPoints({
        guildId: interaction.guildId,
        userId,
        delta: earnedPoints,
        source: 'shift',
        referenceId: `shift:${interaction.guildId}:${userId}:${now}`,
        reason: `إنهاء شِفت بمدة ${mins} دقيقة`,
      })
      .catch(() => null);
    if (res?.balance !== undefined) newBalance = res.balance;
  }

  const { imageUrl, files } = buildBannerPayload();
  const embed = new EmbedBuilder()
    .setColor(0xe67e22)
    .setDescription(
      [
        '# 🔴 مغادرة الشِفت',
        `## المشرف: <@${userId}>`,
        `**مدة الجلسة:** ${mins} دقيقة`,
        `**إجمالي الدوام:** ${totalMins} دقيقة`,
        earnedPoints > 0 ? `**نقاط الشِفت المحتسبة:** +${earnedPoints}` : null,
      ]
        .filter(Boolean)
        .join('\n')
    );
  if (imageUrl) embed.setImage(imageUrl);

  await sendShiftLogEmbed(interaction.guild, embed, files);

  if (earnedPoints > 0 && newBalance !== null) {
    const pointsLogChannelId = getPointsLogChannelId(interaction.guildId);
    await sendPointsLog({
      client: interaction.client,
      logChannelId: pointsLogChannelId,
      userId,
      earned: earnedPoints,
      balance: newBalance,
      source: 'shift',
      reason: `إنهاء شِفت بمدة ${mins} دقيقة`,
    }).catch(() => {});
  }

  return interaction.reply({
    embeds: [embed],
    files,
    flags: MessageFlags.Ephemeral,
  });
}

export const data = new SlashCommandBuilder()
  .setName('shift')
  .setDescription('إدارة دوام المشرفين ولوحة الشِفت')
  .addSubcommand((s) => s.setName('start').setDescription('بدء الدوام'))
  .addSubcommand((s) => s.setName('end').setDescription('إنهاء الدوام'))
  .addSubcommand((s) => s.setName('status').setDescription('عرض حالة الدوام'))
  .addSubcommand((s) =>
    s
      .setName('log')
      .setDescription('إرسال لوحة الشِفت بأزرار الدخول والمغادرة وتعيين روم اللوج')
      .addChannelOption((o) =>
        o
          .setName('channel')
          .setDescription('الروم المطلوب إرسال اللوحة فيه')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(false)
      )
      .addChannelOption((o) =>
        o
          .setName('log-channel')
          .setDescription('روم لوج تسجيل الدخول والمغادرة')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(false)
      )
  );

export async function execute(interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === 'start') return startShiftForUser(interaction);
  if (sub === 'end') return endShiftForUser(interaction);

  if (sub === 'log') {
    const isAdmin =
      interaction.member?.permissions?.has(PermissionFlagsBits.Administrator) ||
      interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild);

    if (!isAdmin) {
      return interaction.reply({
        content: '❌ هذا الأمر مخصص للإدارة فقط.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const panelChannel = interaction.options.getChannel('channel') || interaction.channel;
    const logChannel = interaction.options.getChannel('log-channel');

    if (logChannel) {
      const store = loadStore();
      store.guildConfigs ??= {};
      store.guildConfigs[interaction.guildId] ??= {};
      store.guildConfigs[interaction.guildId].shiftLogChannelId = logChannel.id;
      saveStore(store);
    }

    const { files } = buildBannerPayload();
    await panelChannel.send({
      embeds: [buildShiftPanelEmbed()],
      components: buildShiftPanelComponents(),
      files,
    });

    return interaction.reply({
      content: `✅ تم إرسال لوحة الشِفت في ${panelChannel}${logChannel ? ` وتم تعيين ${logChannel} كروم للوج.` : '.'}`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const store = loadStore();
  const current = store?.shifts?.[interaction.guildId]?.[interaction.user.id];
  const totalMins = Math.round((current?.totalMs || 0) / 60000);

  return interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x9b59b6)
        .setDescription(
          [
            '# حالة الدوام',
            `## الحالة: ${current?.active ? 'نشط' : 'متوقف'}`,
            `**الإجمالي:** ${totalMins} دقيقة`,
          ].join('\n')
        ),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleShiftComponent(interaction) {
  if (!interaction.isButton()) return;
  if (interaction.customId === 'shift_start_btn') return startShiftForUser(interaction);
  if (interaction.customId === 'shift_end_btn') return endShiftForUser(interaction);
}
