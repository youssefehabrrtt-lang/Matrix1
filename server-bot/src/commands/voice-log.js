import {
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits,
  MessageFlags,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  UserSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

const AFK_IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 دقيقة
const PURPLE_ACCENT = 0x8b5cf6;
const closingPrivateChannels = new Set();
const afkTimers = new Map();

export const data = new SlashCommandBuilder()
  .setName('voice-log')
  .setDescription('إدارة لوحة تحكم الغرفة الصوتية وقائمة مشاهدة الغرفة الخاصة')
  .addSubcommand((sub) =>
    sub
      .setName('panel')
      .setDescription('فتح لوحة تحكم الغرفة الصوتية داخل الفويس (Private/Public، إدخال، طرد، كتم)')
      .addChannelOption((o) =>
        o
          .setName('channel')
          .setDescription('الغرفة الصوتية (اختياري - الافتراضي غرفتك الحالية)')
          .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
          .setRequired(false)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('edit')
      .setDescription('تعديل خانة الرولات والأشخاص المسموح لهم برؤية الغرفة الخاصة الجديدة')
      .addStringOption((o) =>
        o
          .setName('mode')
          .setDescription('إضافة أو إزالة')
          .setRequired(true)
          .addChoices(
            { name: 'إضافة (allow)', value: 'allow' },
            { name: 'إزالة (remove)', value: 'remove' }
          )
      )
      .addRoleOption((o) =>
        o
          .setName('role')
          .setDescription('رتبة مسموح لها تشوف الغرفة الخاصة')
          .setRequired(false)
      )
      .addUserOption((o) =>
        o
          .setName('user')
          .setDescription('عضو مسموح له يشوف الغرفة الخاصة')
          .setRequired(false)
      )
      .addChannelOption((o) =>
        o
          .setName('channel')
          .setDescription('الغرفة الصوتية (اختياري - الافتراضي غرفتك الحالية)')
          .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
          .setRequired(false)
      )
  );

function getVoiceLogChannelId(store, guildId) {
  const cfg = store?.guildConfigs?.[guildId] || {};
  return cfg.voiceLogChannelId || cfg.modLogChannelId || null;
}

function getAfkChannelId(guild, store) {
  const cfg = store?.guildConfigs?.[guild.id] || {};
  return cfg.afkChannelId || guild.afkChannelId || null;
}

function isMemberIdleAfk(voiceState) {
  if (!voiceState) return false;
  return Boolean(
    voiceState.selfDeaf ||
      voiceState.serverDeaf ||
      voiceState.selfMute ||
      voiceState.serverMute ||
      voiceState.suppress
  );
}

function getAfkTimerKey(guildId, userId) {
  return `${guildId}:${userId}`;
}

function clearAfkTimer(guildId, userId) {
  const key = getAfkTimerKey(guildId, userId);
  const existing = afkTimers.get(key);
  if (existing) {
    clearTimeout(existing);
    afkTimers.delete(key);
  }
}

export function clearAllAfkTimers() {
  for (const timer of afkTimers.values()) {
    clearTimeout(timer);
  }
  afkTimers.clear();
}

function scheduleAfkMove(guild, userId, targetChannelId) {
  const key = getAfkTimerKey(guild.id, userId);
  if (afkTimers.has(key)) return;

  const timer = setTimeout(async () => {
    afkTimers.delete(key);
    try {
      const freshGuild = await guild.client.guilds.fetch(guild.id).catch(() => guild);
      const member = await freshGuild.members.fetch(userId).catch(() => null);
      if (!member || member.user?.bot) return;

      const currentChannelId = member.voice?.channelId;
      if (!currentChannelId || currentChannelId !== targetChannelId) return;
      if (!isMemberIdleAfk(member.voice)) return;

      const store = loadStore() || {};
      const afkChannelId = getAfkChannelId(freshGuild, store);
      if (!afkChannelId || currentChannelId === afkChannelId) return;

      await member.voice
        .setChannel(afkChannelId, 'نقل تلقائي إلى AFK بعد 15 دقيقة من السكون')
        .catch(() => {});

      await sendVoiceActionLog(
        freshGuild,
        store,
        currentChannelId,
        [
          `• **الإجراء:** نقل عضو AFK إلى <#${afkChannelId}> بعد 15 دقيقة سكون`,
          `• **العضو:** <@${member.id}>`,
        ],
        0x95a5a6
      );
    } catch {
      // تجاهل أي خطأ أثناء النقل التلقائي
    }
  }, AFK_IDLE_TIMEOUT_MS);

  if (typeof timer.unref === 'function') timer.unref();
  afkTimers.set(key, timer);
}

// خانة مستقلة خاصة فقط بمن يُسمح له برؤية/دخول التشانل الخاصة الجديدة
function getPrivateViewAccess(guild, store) {
  const cfg = store?.guildConfigs?.[guild.id] || {};
  cfg.voicePrivateAccess ??= { roleIds: [], userIds: [] };

  const envRoles = String(process.env.VOICE_PRIVATE_VIEW_ROLE_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const envUsers = String(process.env.VOICE_PRIVATE_VIEW_USER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  const roleIds = [
    ...new Set([
      ...(Array.isArray(cfg.voicePrivateAccess.roleIds) ? cfg.voicePrivateAccess.roleIds : []),
      ...envRoles,
    ]),
  ];
  const userIds = [
    ...new Set([
      ...(Array.isArray(cfg.voicePrivateAccess.userIds) ? cfg.voicePrivateAccess.userIds : []),
      ...envUsers,
    ]),
  ];

  return { roleIds, userIds };
}

async function sendVoiceActionLog(guild, store, voiceChannelId, lines, color = PURPLE_ACCENT) {
  const logChannelId = getVoiceLogChannelId(store, guild.id);
  if (!logChannelId) return;

  const logChannel =
    guild.channels.cache.get(logChannelId) ||
    (await guild.channels.fetch(logChannelId).catch(() => null));
  if (!logChannel || !logChannel.isTextBased()) return;

  const embed = new EmbedBuilder()
    .setColor(color)
    .setDescription(
      [
        `# 🎛️ لوج الفويس — <#${voiceChannelId}>`,
        '',
        ...lines,
      ].join('\n')
    )
    .setTimestamp();

  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);

  await logChannel.send({ embeds: [embed] }).catch(() => {});
}

function buildPanelPayload(voiceChannel, isPrivate, ownerId, privateChannelId = null) {
  const embed = new EmbedBuilder()
    .setColor(isPrivate ? PURPLE_ACCENT : 0x2ecc71)
    .setDescription(
      [
        `# 🎛️ لوحة تحكم الفويس — <#${voiceChannel.id}>`,
        `## الحالة الحالية: ${isPrivate ? '🔒 Private (تشانل خاص جديد)' : '🔓 Public (عام)'}`,
        privateChannelId ? `• **الغرفة الخاصة الحالية:** <#${privateChannelId}>` : null,
        `• **المسؤول:** <@${ownerId}>`,
        '• **إدخال عضو:** اختر العضو من القائمة أو اضغط "إدخال عضو" لفتح الروم له.',
        '• **طرد / كتم / فك كتم:** اختر العضو من القائمة أو استخدم الأزرار.',
        '• **قائمة مشاهدة التشانل الخاص:** تعدّل عبر `/voice-log edit`.',
        '• **الإغلاق التلقائي:** تُحذف الغرفة الخاصة فور خروج الجميع، ويُنقل AFK بعد 15 دقيقة سكون.',
      ]
        .filter(Boolean)
        .join('\n')
    );

  if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`vlog_private:${voiceChannel.id}`)
      .setLabel('Private')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`vlog_public:${voiceChannel.id}`)
      .setLabel('Public')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`vlog_allow_modal:${voiceChannel.id}`)
      .setLabel('إدخال عضو')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`vlog_kick_modal:${voiceChannel.id}`)
      .setLabel('إخراج عضو')
      .setStyle(ButtonStyle.Danger)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`vlog_mute_modal:${voiceChannel.id}`)
      .setLabel('كتم / فك كتم')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`vlog_refresh:${voiceChannel.id}`)
      .setLabel('تحديث اللوحة')
      .setStyle(ButtonStyle.Secondary)
  );

  const selectRow = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder()
      .setCustomId(`vlog_select_allow:${voiceChannel.id}`)
      .setPlaceholder('اختر عضو لإدخاله (حتى لو الروم Private)...')
      .setMinValues(1)
      .setMaxValues(1)
  );

  return { embeds: [embed], components: [row1, row2, selectRow] };
}

async function resolveVoiceChannel(guild, channelId) {
  if (!channelId) return null;
  const ch = await guild.channels.fetch(channelId).catch(() => null);
  if (!ch || ![ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(ch.type)) {
    return null;
  }
  return ch;
}

async function restoreSourceOverwrites(sourceChannel, state) {
  if (!sourceChannel) return;
  if (state?.prevOverwrites?.length) {
    await sourceChannel.permissionOverwrites
      .set(
        state.prevOverwrites.map((po) => ({
          id: po.id,
          type: po.type,
          allow: BigInt(po.allow),
          deny: BigInt(po.deny),
        }))
      )
      .catch(() => {});
  } else {
    await sourceChannel.permissionOverwrites
      .edit(sourceChannel.guild.id, { ViewChannel: null, Connect: null })
      .catch(() => {});
  }
}

export async function handleVoiceStateUpdate(oldState, newState) {
  const guild = newState.guild || oldState.guild;
  if (!guild) return;

  const store = loadStore() || {};
  const voiceControl = store.voiceControl || {};
  const entries = Object.entries(voiceControl);
  if (!entries.length) return;

  const afkChannelId = getAfkChannelId(guild, store);
  const member = newState.member || oldState.member;

  // إدارة مؤقت الـ 15 دقيقة للـ AFK داخل الغرف الخاصة
  if (member && !member.user?.bot) {
    const currentChannelId = newState.channelId;
    const matchedPrivate = currentChannelId
      ? entries.find(([, st]) => st?.privateChannelId === currentChannelId)
      : null;

    if (
      matchedPrivate &&
      afkChannelId &&
      currentChannelId !== afkChannelId &&
      isMemberIdleAfk(newState)
    ) {
      scheduleAfkMove(guild, member.id, currentChannelId);
    } else {
      clearAfkTimer(guild.id, member.id);
    }
  }

  // إغلاق تلقائي للغرفة الخاصة فور خروج جميع الأعضاء (غير البوتات)
  const leftChannelId = oldState.channelId;
  if (!leftChannelId || closingPrivateChannels.has(leftChannelId)) return;

  const matched = entries.find(([, st]) => st?.privateChannelId === leftChannelId);
  if (!matched) return;

  const [sourceChannelId, state] = matched;
  const privateChannel = await resolveVoiceChannel(guild, leftChannelId);
  if (!privateChannel) return;

  const humanMembers = [...privateChannel.members.values()].filter((m) => !m.user?.bot);
  if (humanMembers.length > 0) return;

  closingPrivateChannels.add(leftChannelId);
  try {
    const sourceChannel = await resolveVoiceChannel(guild, sourceChannelId);
    await restoreSourceOverwrites(sourceChannel, state);

    await privateChannel
      .delete('إغلاق تلقائي للغرفة الخاصة بعد خروج الجميع')
      .catch(() => {});

    const freshStore = loadStore() || {};
    freshStore.voiceControl ??= {};
    if (freshStore.voiceControl[sourceChannelId]) {
      freshStore.voiceControl[sourceChannelId] = {
        ...freshStore.voiceControl[sourceChannelId],
        isPrivate: false,
        privateChannelId: null,
        prevOverwrites: null,
      };
      saveStore(freshStore);
    }

    await sendVoiceActionLog(
      guild,
      freshStore,
      sourceChannelId,
      [
        `• **الإجراء:** إغلاق تلقائي للغرفة الخاصة \`${privateChannel.name}\` بعد خروج الجميع`,
      ],
      0xe74c3c
    );
  } finally {
    closingPrivateChannels.delete(leftChannelId);
  }
}

export async function execute(interaction) {
  const guild = interaction.guild;
  if (!guild) {
    return interaction.reply({
      content: '❌ هذا الأمر يعمل داخل سيرفر فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const subcommand = interaction.options.getSubcommand();
  const member = await guild.members.fetch(interaction.user.id).catch(() => null);
  const voiceChannel =
    interaction.options.getChannel('channel') || member?.voice?.channel || null;

  if (
    !voiceChannel ||
    ![ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(voiceChannel.type)
  ) {
    return interaction.reply({
      content: '⚠️ لازم تكون جوه غرفة صوتية أو تختارها في `channel`.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const store = loadStore() || {};
  store.voiceControl ??= {};
  store.guildConfigs ??= {};
  store.guildConfigs[guild.id] ??= {};
  store.guildConfigs[guild.id].voicePrivateAccess ??= { roleIds: [], userIds: [] };

  const current = store.voiceControl[voiceChannel.id] || {
    isPrivate: false,
    ownerId: interaction.user.id,
    prevOverwrites: null,
    privateChannelId: null,
  };
  current.ownerId = current.ownerId || interaction.user.id;

  if (subcommand === 'edit') {
    const mode = interaction.options.getString('mode', true);
    const role = interaction.options.getRole('role');
    const user = interaction.options.getUser('user');

    if (!role && !user) {
      return interaction.reply({
        content: '⚠️ اختر `role` أو `user` على الأقل.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const access = store.guildConfigs[guild.id].voicePrivateAccess;
    const roleSet = new Set(Array.isArray(access.roleIds) ? access.roleIds : []);
    const userSet = new Set(Array.isArray(access.userIds) ? access.userIds : []);

    const changes = [];
    const privateChannel =
      current.privateChannelId && (await resolveVoiceChannel(guild, current.privateChannelId));

    if (role) {
      if (mode === 'allow') {
        roleSet.add(role.id);
        changes.push(`• إضافة رتبة للرؤية: <@&${role.id}>`);
        if (privateChannel) {
          await privateChannel.permissionOverwrites
            .edit(role.id, { ViewChannel: true, Connect: true, Speak: true })
            .catch(() => {});
        }
      } else {
        roleSet.delete(role.id);
        changes.push(`• إزالة رتبة من الرؤية: <@&${role.id}>`);
        if (privateChannel) {
          await privateChannel.permissionOverwrites.delete(role.id).catch(() => {});
        }
      }
    }

    if (user) {
      if (mode === 'allow') {
        userSet.add(user.id);
        changes.push(`• إضافة عضو للرؤية: <@${user.id}>`);
        if (privateChannel) {
          await privateChannel.permissionOverwrites
            .edit(user.id, { ViewChannel: true, Connect: true, Speak: true })
            .catch(() => {});
        }
      } else {
        userSet.delete(user.id);
        changes.push(`• إزالة عضو من الرؤية: <@${user.id}>`);
        if (privateChannel) {
          await privateChannel.permissionOverwrites.delete(user.id).catch(() => {});
        }
      }
    }

    access.roleIds = [...roleSet];
    access.userIds = [...userSet];
    store.guildConfigs[guild.id].updatedAt = new Date().toISOString();

    store.voiceControl[voiceChannel.id] = current;
    saveStore(store);

    await sendVoiceActionLog(
      guild,
      store,
      voiceChannel.id,
      [
        `• **الإجراء:** تعديل خانة رؤية الغرفة الخاصة (${mode})`,
        ...changes,
        `• **بواسطة:** <@${interaction.user.id}>`,
      ],
      0x3498db
    );

    return interaction.reply({
      content: `✅ تم تحديث خانة رؤية الغرفة الخاصة لـ <#${voiceChannel.id}>:\n${changes.join('\n')}`,
      flags: MessageFlags.Ephemeral,
    });
  }

  store.voiceControl[voiceChannel.id] = current;
  saveStore(store);

  const payload = buildPanelPayload(
    voiceChannel,
    Boolean(current.isPrivate),
    current.ownerId,
    current.privateChannelId
  );

  const sentInVoice = await voiceChannel.send(payload).catch(() => null);

  if (sentInVoice) {
    return interaction.reply({
      content: `✅ تم إرسال لوحة التحكم داخل الفويس <#${voiceChannel.id}>.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  return interaction.reply({
    ...payload,
    content: '⚠️ تعذر الإرسال داخل الغرفة الصوتية مباشرة، تم عرض اللوحة هنا:',
    flags: MessageFlags.Ephemeral,
  });
}

function parseUserId(raw) {
  const m = String(raw || '')
    .trim()
    .match(/^(?:<@!?)?(\d{15,22})>?$/);
  return m ? m[1] : null;
}

export async function handleComponent(interaction) {
  const guild = interaction.guild;
  if (!guild) return false;

  const [prefix, channelId] = String(interaction.customId || '').split(':');
  if (!prefix?.startsWith('vlog_') || !channelId) return false;

  const voiceChannel = await resolveVoiceChannel(guild, channelId);
  if (!voiceChannel) {
    await interaction.reply({
      content: '❌ الغرفة الصوتية غير موجودة.',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const botMember =
    guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  const store = loadStore() || {};
  store.voiceControl ??= {};
  const state = store.voiceControl[voiceChannel.id] || {
    isPrivate: false,
    ownerId: interaction.user.id,
    prevOverwrites: null,
    privateChannelId: null,
  };

  const activeVoiceChannel =
    (state.privateChannelId && (await resolveVoiceChannel(guild, state.privateChannelId))) ||
    voiceChannel;

  if (interaction.isUserSelectMenu() && prefix === 'vlog_select_allow') {
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      await interaction.reply({
        content: '❌ البوت يحتاج صلاحية Manage Channels.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    const targetId = interaction.values?.[0];
    await activeVoiceChannel.permissionOverwrites.edit(targetId, {
      ViewChannel: true,
      Connect: true,
      Speak: true,
    });

    await sendVoiceActionLog(
      guild,
      store,
      activeVoiceChannel.id,
      [
        `• **الإجراء:** إدخال عضو عبر القائمة`,
        `• **العضو:** <@${targetId}>`,
        `• **بواسطة:** <@${interaction.user.id}>`,
      ],
      0x3498db
    );

    await interaction.reply({
      content: `✅ تم إدخال/السماح لـ <@${targetId}> في <#${activeVoiceChannel.id}>.`,
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (interaction.isButton()) {
    if (prefix === 'vlog_private') {
      if (
        !botMember?.permissions.has(PermissionFlagsBits.ManageChannels) ||
        !botMember?.permissions.has(PermissionFlagsBits.MoveMembers)
      ) {
        await interaction.reply({
          content: '❌ البوت يحتاج صلاحيتي Manage Channels و Move Members.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      if (!state.prevOverwrites) {
        state.prevOverwrites = [...voiceChannel.permissionOverwrites.cache.values()].map(
          (po) => ({
            id: po.id,
            type: po.type,
            allow: po.allow.bitfield.toString(),
            deny: po.deny.bitfield.toString(),
          })
        );
      }

      let privateChannel =
        state.privateChannelId && (await resolveVoiceChannel(guild, state.privateChannelId));

      if (!privateChannel) {
        const { roleIds, userIds } = getPrivateViewAccess(guild, store);

        const overwrites = [
          {
            id: guild.id,
            deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect],
          },
          {
            id: interaction.user.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.Connect,
              PermissionFlagsBits.Speak,
            ],
          },
          ...roleIds.map((roleId) => ({
            id: roleId,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.Connect,
              PermissionFlagsBits.Speak,
            ],
          })),
          ...userIds.map((userId) => ({
            id: userId,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.Connect,
              PermissionFlagsBits.Speak,
            ],
          })),
        ];

        if (botMember?.id) {
          overwrites.push({
            id: botMember.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.Connect,
              PermissionFlagsBits.MoveMembers,
              PermissionFlagsBits.ManageChannels,
            ],
          });
        }

        privateChannel = await guild.channels.create({
          name: `🔒-${voiceChannel.name}`.slice(0, 100),
          type: ChannelType.GuildVoice,
          parent: voiceChannel.parentId || null,
          bitrate: voiceChannel.bitrate,
          userLimit: voiceChannel.userLimit,
          permissionOverwrites: overwrites,
          reason: 'إنشاء غرفة صوتية خاصة جديدة عبر /voice-log',
        });
      }

      const afkChannelId = getAfkChannelId(guild, store);
      const membersToMove = [...voiceChannel.members.values()];
      let movedCount = 0;
      let scheduledAfkCount = 0;

      for (const m of membersToMove) {
        if (m.user?.bot) continue;
        await privateChannel.permissionOverwrites.edit(m.id, {
          ViewChannel: true,
          Connect: true,
          Speak: true,
        });
        await m.voice.setChannel(privateChannel.id, 'نقل إلى الغرفة الخاصة').catch(() => {});
        movedCount++;

        if (afkChannelId && isMemberIdleAfk(m.voice)) {
          scheduleAfkMove(guild, m.id, privateChannel.id);
          scheduledAfkCount++;
        }
      }

      state.isPrivate = true;
      state.privateChannelId = privateChannel.id;
      store.voiceControl[voiceChannel.id] = state;
      saveStore(store);

      await sendVoiceActionLog(
        guild,
        store,
        voiceChannel.id,
        [
          `• **الإجراء:** إنشاء غرفة خاصة <#${privateChannel.id}> ونقل الأعضاء`,
          `• **عدد المنقولين:** ${movedCount}`,
          scheduledAfkCount ? `• **أعضاء بدأ لهم مؤقت AFK (15 د):** ${scheduledAfkCount}` : null,
          `• **بواسطة:** <@${interaction.user.id}>`,
        ].filter(Boolean),
        0xe67e22
      );

      await privateChannel
        .send(buildPanelPayload(voiceChannel, true, state.ownerId, privateChannel.id))
        .catch(() => {});

      await interaction.update(
        buildPanelPayload(voiceChannel, true, state.ownerId, privateChannel.id)
      );
      return true;
    }

    if (prefix === 'vlog_public') {
      if (
        !botMember?.permissions.has(PermissionFlagsBits.ManageChannels) ||
        !botMember?.permissions.has(PermissionFlagsBits.MoveMembers)
      ) {
        await interaction.reply({
          content: '❌ البوت يحتاج صلاحيتي Manage Channels و Move Members.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      const privateChannel =
        state.privateChannelId && (await resolveVoiceChannel(guild, state.privateChannelId));

      let movedBack = 0;
      if (privateChannel) {
        for (const m of [...privateChannel.members.values()]) {
          clearAfkTimer(guild.id, m.id);
          await m.voice.setChannel(voiceChannel.id, 'إرجاع إلى الغرفة العامة').catch(() => {});
          movedBack++;
        }
      }

      await restoreSourceOverwrites(voiceChannel, state);

      if (privateChannel) {
        await privateChannel.delete('إغلاق الغرفة الخاصة بعد العودة لـ Public').catch(() => {});
      }

      state.isPrivate = false;
      state.privateChannelId = null;
      state.prevOverwrites = null;
      store.voiceControl[voiceChannel.id] = state;
      saveStore(store);

      await sendVoiceActionLog(
        guild,
        store,
        voiceChannel.id,
        [
          `• **الإجراء:** تحويل إلى **Public** وإرجاع الأعضاء`,
          `• **عدد الراجعين:** ${movedBack}`,
          `• **بواسطة:** <@${interaction.user.id}>`,
        ],
        0x2ecc71
      );

      await interaction.update(buildPanelPayload(voiceChannel, false, state.ownerId, null));
      return true;
    }

    if (prefix === 'vlog_refresh') {
      await interaction.update(
        buildPanelPayload(
          voiceChannel,
          Boolean(state.isPrivate),
          state.ownerId,
          state.privateChannelId
        )
      );
      return true;
    }

    if (
      prefix === 'vlog_allow_modal' ||
      prefix === 'vlog_kick_modal' ||
      prefix === 'vlog_mute_modal'
    ) {
      const titles = {
        vlog_allow_modal: 'إدخال عضو للغرفة الصوتية',
        vlog_kick_modal: 'إخراج عضو من الغرفة الصوتية',
        vlog_mute_modal: 'كتم / فك كتم عضو في الفويس',
      };
      const modal = new ModalBuilder()
        .setCustomId(`${prefix.replace('_modal', '_submit')}:${channelId}`)
        .setTitle(titles[prefix]);

      const userInput = new TextInputBuilder()
        .setCustomId('user_id')
        .setLabel('User ID أو Mention للعضو')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const rows = [new ActionRowBuilder().addComponents(userInput)];

      if (prefix === 'vlog_mute_modal') {
        const muteInput = new TextInputBuilder()
          .setCustomId('mute_state')
          .setLabel('اكتب: mute أو unmute')
          .setStyle(TextInputStyle.Short)
          .setValue('mute')
          .setRequired(true);
        rows.push(new ActionRowBuilder().addComponents(muteInput));
      }

      modal.addComponents(...rows);
      await interaction.showModal(modal);
      return true;
    }
  }

  if (interaction.isModalSubmit()) {
    const userId = parseUserId(interaction.fields.getTextInputValue('user_id'));
    if (!userId) {
      await interaction.reply({
        content: '⚠️ User ID غير صحيح.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    if (prefix === 'vlog_allow_submit') {
      if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels)) {
        await interaction.reply({
          content: '❌ البوت يحتاج صلاحية Manage Channels.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      await activeVoiceChannel.permissionOverwrites.edit(userId, {
        ViewChannel: true,
        Connect: true,
        Speak: true,
      });

      await sendVoiceActionLog(
        guild,
        store,
        activeVoiceChannel.id,
        [
          `• **الإجراء:** إدخال عضو`,
          `• **العضو:** <@${userId}>`,
          `• **بواسطة:** <@${interaction.user.id}>`,
        ],
        0x3498db
      );

      await interaction.reply({
        content: `✅ تم السماح لـ <@${userId}> بالدخول والظهور في <#${activeVoiceChannel.id}>.`,
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    if (prefix === 'vlog_kick_submit') {
      if (!botMember?.permissions.has(PermissionFlagsBits.MoveMembers)) {
        await interaction.reply({
          content: '❌ البوت يحتاج صلاحية Move Members.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      const target = await guild.members.fetch(userId).catch(() => null);
      if (!target?.voice?.channelId || target.voice.channelId !== activeVoiceChannel.id) {
        await interaction.reply({
          content: '⚠️ العضو مش موجود داخل هذا الروم الصوتي.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      clearAfkTimer(guild.id, target.id);
      await target.voice.disconnect('Disconnected via /voice-log panel');

      await sendVoiceActionLog(
        guild,
        store,
        activeVoiceChannel.id,
        [
          `• **الإجراء:** إخراج عضو من الفويس`,
          `• **العضو:** <@${userId}>`,
          `• **بواسطة:** <@${interaction.user.id}>`,
        ],
        0xe74c3c
      );

      await interaction.reply({
        content: `✅ تم إخراج <@${userId}> من <#${activeVoiceChannel.id}>.`,
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    if (prefix === 'vlog_mute_submit') {
      if (!botMember?.permissions.has(PermissionFlagsBits.MuteMembers)) {
        await interaction.reply({
          content: '❌ البوت يحتاج صلاحية Mute Members.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      const mode = String(interaction.fields.getTextInputValue('mute_state') || '')
        .trim()
        .toLowerCase();
      const shouldMute = mode !== 'unmute' && mode !== 'off' && mode !== 'فك';
      const target = await guild.members.fetch(userId).catch(() => null);
      if (!target?.voice?.channelId || target.voice.channelId !== activeVoiceChannel.id) {
        await interaction.reply({
          content: '⚠️ العضو مش موجود داخل هذا الروم الصوتي.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      await target.voice.setMute(shouldMute, 'Muted/Unmuted via /voice-log panel');

      await sendVoiceActionLog(
        guild,
        store,
        activeVoiceChannel.id,
        [
          `• **الإجراء:** ${shouldMute ? 'كتم عضو' : 'فك كتم عضو'}`,
          `• **العضو:** <@${userId}>`,
          `• **بواسطة:** <@${interaction.user.id}>`,
        ],
        shouldMute ? 0x9b59b6 : 0x2ecc71
      );

      await interaction.reply({
        content: shouldMute ? `🔇 تم كتم <@${userId}>.` : `🔊 تم فك كتم <@${userId}>.`,
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
  }

  return false;
}
