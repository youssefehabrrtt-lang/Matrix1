import {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags,
} from 'discord.js';
import { sendPointsLog } from '../services/pointsLogger.js';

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

export async function execute(interaction, context = {}) {
  const pointsService = context.pointsService || interaction.client?.points;
  const pointsLogChannelId = context.pointsLogChannelId || null;
  const guildId = interaction.guildId;
  const sub = interaction.options.getSubcommand();

  if (!pointsService) {
    return interaction.reply({
      content: '⚠️ خدمة النقاط غير مفعلة حالياً.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'balance') {
    const targetUser = interaction.options.getUser('user') || interaction.user;
    const row = await pointsService.getOrCreateUserPoints(guildId, targetUser.id);
    const balance = Number(row?.balance || 0);

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x5865f2)
          .setTitle('💎 رصيد النقاط')
          .setDescription(`**العضو:** <@${targetUser.id}>\n**الرصيد الحالي:** \`${balance}\` نقطة`)
          .setTimestamp(),
      ],
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'leaderboard') {
    const limit = interaction.options.getInteger('limit') || 10;
    const rows = await pointsService.getLeaderboard(guildId, limit);

    if (!rows?.length) {
      return interaction.reply({
        content: '📭 لا توجد بيانات نقاط مسجلة في السيرفر بعد.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const lines = rows.map(
      (u, idx) => `**${idx + 1}.** <@${u.user_id}> — \`${Number(u.balance || 0)}\` نقطة`
    );

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xf59e0b)
          .setTitle('🏆 لوحة صدارة النقاط')
          .setDescription(lines.join('\n'))
          .setTimestamp(),
      ],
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
      earnedForLog = -amount;
      nextBalance = Math.max(0, Number((current - amount).toFixed(2)));
      await tx.setBalance(guildId, targetUser.id, nextBalance);
      await tx.insertTransaction({
        guildId,
        userId: targetUser.id,
        delta: -amount,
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

  if (pointsLogChannelId) {
    await sendPointsLog({
      client: interaction.client,
      logChannelId: pointsLogChannelId,
      userId: targetUser.id,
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
