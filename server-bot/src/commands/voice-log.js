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

export const data = new SlashCommandBuilder()
  .setName('voice-log')
  .setDescription('فتح لوحة تحكم الغرفة الصوتية داخل الفويس (Private/Public، إدخال، طرد، كتم)')
  .addChannelOption((o) =>
    o
      .setName('channel')
      .setDescription('الغرفة الصوتية (اختياري - الافتراضي غرفتك الحالية)')
      .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
      .setRequired(false)
  );

function buildPanelPayload(voiceChannel, isPrivate, ownerId) {
  const embed = new EmbedBuilder()
    .setColor(isPrivate ? 0xe67e22 : 0x2ecc71)
    .setDescription(
      [
        `# 🎛️ لوحة تحكم الفويس — <#${voiceChannel.id}>`,
        `## الحالة الحالية: ${isPrivate ? '🔒 Private (مخفي/مقيد)' : '🔓 Public (عام)'}`,
        `• **المسؤول:** <@${ownerId}>`,
        '• **إدخال عضو:** اختر العضو من القائمة أو اضغط "إدخال عضو" لفتح الروم له.',
        '• **طرد / كتم / فك كتم:** اختر العضو من القائمة أو استخدم الأزرار.',
      ].join('\n')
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

export async function execute(interaction) {
  const guild = interaction.guild;
  if (!guild) {
    return interaction.reply({
      content: '❌ هذا الأمر يعمل داخل سيرفر فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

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
  const current = store.voiceControl[voiceChannel.id] || {
    isPrivate: false,
    ownerId: interaction.user.id,
    prevOverwrites: null,
  };
  current.ownerId = current.ownerId || interaction.user.id;
  store.voiceControl[voiceChannel.id] = current;
  saveStore(store);

  const payload = buildPanelPayload(voiceChannel, Boolean(current.isPrivate), current.ownerId);

  // إرسال اللوحة داخل الشات الخاص بالغرفة الصوتية
  await voiceChannel.send(payload).catch(async () => {
    await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  });

  if (!interaction.replied && !interaction.deferred) {
    await interaction.reply({
      content: `✅ تم إرسال لوحة التحكم داخل الفويس <#${voiceChannel.id}>.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

async function resolveVoiceChannel(guild, channelId) {
  const ch = await guild.channels.fetch(channelId).catch(() => null);
  if (!ch || ![ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(ch.type)) {
    return null;
  }
  return ch;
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
  };

  const actorMember =
    interaction.member ?? (await guild.members.fetch(interaction.user.id).catch(() => null));
  const isAdmin = Boolean(actorMember?.permissions?.has?.(PermissionFlagsBits.Administrator));
  const isOwner = state.ownerId === interaction.user.id;

  if (!isAdmin && !isOwner) {
    await interaction.reply({
      content: '❌ التحكم في لوحة الفويس مخصص لصاحب الروم أو الإدارة فقط.',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  // Select Menu: إدخال عضو مباشرة
  if (interaction.isUserSelectMenu() && prefix === 'vlog_select_allow') {
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      await interaction.reply({
        content: '❌ البوت يحتاج صلاحية Manage Channels.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    const targetId = interaction.values?.[0];
    await voiceChannel.permissionOverwrites.edit(targetId, {
      ViewChannel: true,
      Connect: true,
      Speak: true,
    });
    await interaction.reply({
      content: `✅ تم إدخال/السماح لـ <@${targetId}> في <#${voiceChannel.id}>.`,
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  // Buttons: Private / Public / Refresh
  if (interaction.isButton()) {
    if (prefix === 'vlog_private') {
      if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels)) {
        await interaction.reply({
          content: '❌ البوت يحتاج صلاحية Manage Channels.',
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
      await voiceChannel.permissionOverwrites.edit(guild.id, {
        ViewChannel: false,
        Connect: false,
      });
      await voiceChannel.permissionOverwrites.edit(interaction.user.id, {
        ViewChannel: true,
        Connect: true,
        Speak: true,
      });
      state.isPrivate = true;
      store.voiceControl[voiceChannel.id] = state;
      saveStore(store);

      await interaction.update(buildPanelPayload(voiceChannel, true, state.ownerId));
      return true;
    }

    if (prefix === 'vlog_public') {
      if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels)) {
        await interaction.reply({
          content: '❌ البوت يحتاج صلاحية Manage Channels.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      if (state.prevOverwrites?.length) {
        await voiceChannel.permissionOverwrites.set(
          state.prevOverwrites.map((po) => ({
            id: po.id,
            type: po.type,
            allow: BigInt(po.allow),
            deny: BigInt(po.deny),
          }))
        );
      } else {
        await voiceChannel.permissionOverwrites.edit(guild.id, {
          ViewChannel: null,
          Connect: null,
        });
      }
      state.isPrivate = false;
      state.prevOverwrites = null;
      store.voiceControl[voiceChannel.id] = state;
      saveStore(store);

      await interaction.update(buildPanelPayload(voiceChannel, false, state.ownerId));
      return true;
    }

    if (prefix === 'vlog_refresh') {
      await interaction.update(
        buildPanelPayload(voiceChannel, Boolean(state.isPrivate), state.ownerId)
      );
      return true;
    }

    // فتح Modals لإدخال / إخراج / كتم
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

  // Modal Submits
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
      await voiceChannel.permissionOverwrites.edit(userId, {
        ViewChannel: true,
        Connect: true,
        Speak: true,
      });
      await interaction.reply({
        content: `✅ تم السماح لـ <@${userId}> بالدخول والظهور في <#${voiceChannel.id}>.`,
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
      if (!target?.voice?.channelId || target.voice.channelId !== voiceChannel.id) {
        await interaction.reply({
          content: '⚠️ العضو مش موجود داخل هذا الروم الصوتي.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      await target.voice.disconnect('Disconnected via /voice-log panel');
      await interaction.reply({
        content: `✅ تم إخراج <@${userId}> من <#${voiceChannel.id}>.`,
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
      if (!target?.voice?.channelId || target.voice.channelId !== voiceChannel.id) {
        await interaction.reply({
          content: '⚠️ العضو مش موجود داخل هذا الروم الصوتي.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }
      await target.voice.setMute(shouldMute, 'Muted/Unmuted via /voice-log panel');
      await interaction.reply({
        content: shouldMute ? `🔇 تم كتم <@${userId}>.` : `🔊 تم فك كتم <@${userId}>.`,
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
  }

  return false;
}
