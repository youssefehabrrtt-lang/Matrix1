import {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags,
} from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';
import { sendPointsLog } from '../services/pointsLogger.js';

const BANNER_URL = process.env.POINTS_BANNER_URL || process.env.BANNER_URL || '';
const PURPLE_ACCENT = 0x8b5cf6;

export const data = new SlashCommandBuilder()
  .setName('points')
  .setDescription('إدارة وعرض نقاط الأعضاء')
  .addSubcommand((sub) =>
    sub
      .setName('balance')
      .setDescription('عرض رصيد النقاط الخاص بك أو بعضو')
      .addUserOption((opt) =>
        opt.setName('user').setDescription('العضو (اختياري)').setRequired(false)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('leaderboard')
      .setDescription('عرض أعلى الأعضاء في النقاط')
      .addIntegerOption((opt) =>
        opt
          .setName('limit')
          .setDescription('عدد الأعضاء (افتراضي 10)')
          .setMinValue(1)
          .setMaxValue(25)
          .setRequired(false)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('add')
      .setDescription('إضافة نقاط لعضو (للإدارة)')
      .addUserOption((opt) =>
        opt.setName('user').setDescription('العضو').setRequired(true)
      )
      .addNumberOption((opt) =>
        opt.setName('amount').setDescription('عدد النقاط').setRequired(true)
      )
      .addStringOption((opt) =>
        opt.setName('reason').setDescription('السبب').setRequired(false)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('remove')
      .setDescription('خصم نقاط من عضو (للإدارة)')
      .addUserOption((opt) =>
        opt.setName('user').setDescription('العضو').setRequired(true)
      )
      .addNumberOption((opt) =>
        opt.setName('amount').setDescription('عدد النقاط').setRequired(true)
      )
      .addStringOption((opt) =>
        opt.setName('reason').setDescription('السبب').setRequired(false)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('set')
      .setDescription('تعيين رصيد نقاط عضو مباشرة (للإدارة)')
      .addUserOption((opt) =>
        opt.setName('user').setDescription('العضو').setRequired(true)
      )
      .addNumberOption((opt) =>
        opt.setName('amount').setDescription('الرصيد الجديد').setRequired(true)
      )
      .addStringOption((opt) =>
        opt.setName('reason').setDescription('السبب').setRequired(false)
      )
  );

function isAdmin(member) {
  return Boolean(
    member?.permissions?.has(PermissionFlagsBits.Administrator) ||
      member?.permissions?.has(PermissionFlagsBits.ManageGuild)
  );
}

function resolvePointsLogChannelId(guildId, contextChannelId) {
  if (contextChannelId) return contextChannelId;
  const store = loadStore() || {};
  const cfg = store?.guildConfigs?.[guildId] || {};
  return (
    cfg.pointsLogChannelId ||
    cfg.modLogChannelId ||
    process.env.POINTS_LOG_CHANNEL_ID ||
    null
  );
}

function getStoreUserPoints(guildId, userId) {
  const store = loadStore() || {};
  store.pointsUsers ??= {};
  const key = `${guildId}:${userId}`;
  store.pointsUsers[key] ??= {
    guild_id: guildId,
    user_id: userId,
    balance: 0,
    voice_seconds_acc: 0,
  };
  return store.pointsUsers[key];
}

function getStoreLeaderboard(guildId, limit) {
  const store = loadStore() || {};
  const users = Object.values(store.pointsUsers || {}).filter(
    (u) => String(u?.guild_id) === String(guildId)
  );
  return users
    .sort((a, b) => Number(b?.balance || 0) - Number(a?.balance || 0))
    .slice(0, limit);
}

async function applyStoreBalanceMutation({
  guildId,
  userId,
  sub,
  amount,
  reason,
  interactionId,
}) {
  const store = loadStore() || {};
  store.pointsUsers ??= {};
  store.pointTransactions ??= [];

  const key = `${guildId}:${userId}`;
  store.pointsUsers[key] ??= {
    guild_id: guildId,
    user_id: userId,
    balance: 0,
    voice_seconds_acc: 0,
  };

  const current = Number(store.pointsUsers[key].balance || 0);
  let earnedForLog = 0;
  let nextBalance = current;

  if (sub === 'add') {
    earnedForLog = amount;
    nextBalance = Number((current + amount).toFixed(2));
  } else if (sub === 'remove') {
    nextBalance = Math.max(0, Number((current - amount).toFixed(2)));
    earnedForLog = Number((nextBalance - current).toFixed(2));
  } else if (sub === 'set') {
    nextBalance = Number(amount.toFixed(2));
    earnedForLog = Number((nextBalance - current).toFixed(2));
  }

  store.pointsUsers[key].balance = nextBalance;
  store.pointTransactions.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    guild_id: guildId,
    user_id: userId,
    delta: earnedForLog,
    source: `admin_${sub}`,
    reference_id: `admin:${interactionId}`,
    reason,
    created_at: new Date().toISOString(),
  });

  saveStore(store);
  return { earnedForLog, nextBalance };
}

export async function execute(interaction, context = {}) {
  const guildId = interaction.guildId;
  if (!guildId) {
    return interaction.reply({
      content: '❌ هذا الأمر يعمل داخل السيرفر فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const pointsService = context.pointsService || interaction.client?.points;
  const pointsLogChannelId = resolvePointsLogChannelId(
    guildId,
    context.pointsLogChannelId
  );
  const sub = interaction.options.getSubcommand();

  if (sub === 'balance') {
    const targetUser = interaction.options.getUser('user') || interaction.user;
    const row =
      typeof pointsService?.getOrCreateUserPoints === 'function'
        ? await pointsService.getOrCreateUserPoints(guildId, targetUser.id)
        : getStoreUserPoints(guildId, targetUser.id);
    const balance = Number(row?.balance || 0);

    const embed = new EmbedBuilder()
      .setColor(PURPLE_ACCENT)
      .setTitle('💎 رصيد النقاط')
      .setDescription(
        `**العضو:** <@${targetUser.id}>\n**الرصيد الحالي:** \`${balance}\` نقطة`
      )
      .setTimestamp();

    if (BANNER_URL) embed.setImage(BANNER_URL);

    return interaction.reply({
      embeds: [embed],
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'leaderboard') {
    const limit = interaction.options.getInteger('limit') || 10;
    const rows =
      typeof pointsService?.getLeaderboard === 'function'
        ? await pointsService.getLeaderboard(guildId, limit)
        : getStoreLeaderboard(guildId, limit);

    if (!rows?.length) {
      return interaction.reply({
        content: '📭 لا توجد بيانات نقاط مسجلة في السيرفر بعد.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const lines = rows.map(
      (u, idx) =>
        `**${idx + 1}.** <@${u.user_id}> — \`${Number(u.balance || 0)}\` نقطة`
    );

    const embed = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle('🏆 لوحة صدارة النقاط')
      .setDescription(lines.join('\n'))
      .setTimestamp();

    if (BANNER_URL) embed.setImage(BANNER_URL);

    return interaction.reply({
      embeds: [embed],
    });
  }

  if (!isAdmin(interaction.member)) {
    return interaction.reply({
      content: '❌ هذا الأمر متاح للإدارة فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const targetUser = interaction.options.getUser('user');
  const amount = Number(interaction.options.getNumber('amount'));
  const reason = interaction.options.getString('reason') || 'تعديل إداري';

  if (!Number.isFinite(amount) || amount < 0) {
    return interaction.reply({
      content: '❌ أدخل رقماً صحيحاً غير سالب.',
      flags: MessageFlags.Ephemeral,
    });
  }

  let earnedForLog = 0;
  let nextBalance = 0;

  if (typeof pointsService?.transaction === 'function') {
    await pointsService.transaction(async (tx) => {
      const row = await tx.getOrCreateUserPoints(guildId, targetUser.id);
      const current = Number(row?.balance || 0);

      if (sub === 'add') {
        earnedForLog = amount;
        nextBalance = Number((current + amount).toFixed(2));
        await tx.setBalance(guildId, targetUser.id, nextBalance);
        await tx.insertTransaction({
          guildId,
          userId: targetUser.id,
          delta: amount,
          source: 'admin_add',
          referenceId: `admin:${interaction.id}`,
          reason,
        });
      } else if (sub === 'remove') {
        nextBalance = Math.max(0, Number((current - amount).toFixed(2)));
        earnedForLog = Number((nextBalance - current).toFixed(2));
        await tx.setBalance(guildId, targetUser.id, nextBalance);
        await tx.insertTransaction({
          guildId,
          userId: targetUser.id,
          delta: earnedForLog,
          source: 'admin_remove',
          referenceId: `admin:${interaction.id}`,
          reason,
        });
      } else if (sub === 'set') {
        nextBalance = Number(amount.toFixed(2));
        earnedForLog = Number((nextBalance - current).toFixed(2));
        await tx.setBalance(guildId, targetUser.id, nextBalance);
        await tx.insertTransaction({
          guildId,
          userId: targetUser.id,
          delta: earnedForLog,
          source: 'admin_set',
          referenceId: `admin:${interaction.id}`,
          reason,
        });
      }
    });
  } else {
    const res = await applyStoreBalanceMutation({
      guildId,
      userId: targetUser.id,
      sub,
      amount,
      reason,
      interactionId: interaction.id,
    });
    earnedForLog = res.earnedForLog;
    nextBalance = res.nextBalance;
  }

  if (pointsLogChannelId) {
    await sendPointsLog({
      client: interaction.client,
      guild: interaction.guild,
      logChannelId: pointsLogChannelId,
      userId: targetUser.id,
      actorId: interaction.user.id,
      earned: earnedForLog,
      balance: nextBalance,
      source: `admin_${sub}`,
      reason: `${reason} (بواسطة ${interaction.user.tag})`,
    }).catch(() => {});
  }

  return interaction.reply({
    content: `✅ تم تحديث نقاط <@${targetUser.id}> — الرصيد الحالي: \`${nextBalance}\`.`,
    flags: MessageFlags.Ephemeral,
  });
}
