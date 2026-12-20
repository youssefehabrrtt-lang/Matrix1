import 'dotenv/config';
import {
  Client,
  GatewayIntentBits,
  Collection,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags,
  REST,
  Routes,
} from 'discord.js';
import { LoggerService } from './services/LoggerService.js';
import { MusicService } from './services/MusicService.js';
import { AiService } from './services/AiService.js';
import { PointsService } from './services/pointsService.js';
import { SoftWarningService } from './services/softWarningService.js';
import { VoiceTracker } from './services/voiceTracker.js';
import { sendPointsLog } from './services/pointsLogger.js';
import { loadStore, saveStore } from './services/store.js';
import { startWebServer } from './web/server.js';
import { handleMemberJoin } from './events/guildMemberAdd.js';
import { handleTicketMessage } from './events/messageCreate.js';
import { registerAuditLogs } from './events/auditLogs.js';
import * as buildCmd from './commands/build.js';
import * as shiftCmd from './commands/shift.js';
import * as vacationCmd from './commands/vacation.js';
import * as vacationLogsCmd from './commands/vacation-logs.js';
import * as ticketCmd from './commands/ticket.js';
import * as musicCmd from './commands/music.js';
import * as aiCmd from './commands/ai.js';
import * as aiResetCmd from './commands/ai-reset.js';
import * as banLogCmd from './commands/ban-log.js';
import * as warnLogCmd from './commands/warn-log.js';
import * as softWarnLogCmd from './commands/soft-warn-log.js';
import * as softWarnCmd from './commands/softwarn.js';
import * as pointsCmd from './commands/points.js';
import * as voiceLogCmd from './commands/voice-log.js';
import { getAiConfig, canUseAiModeration } from './commands/ai.js';

process.on('unhandledRejection', (err) => {
  console.error('[UNHANDLED REJECTION]:', err);
});

process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION]:', err);
});

function getGuildConfig(guildId) {
  const store = loadStore();
  const cfg = store?.guildConfigs?.[guildId] || {};
  const aiCfg = getAiConfig(guildId) || {};

  return {
    pointsLogChannelId: cfg.pointsLogChannelId || process.env.POINTS_LOG_CHANNEL_ID || null,
    shiftChannelId: cfg.shiftChannelId || process.env.SHIFT_CHANNEL_ID || null,
    shiftLogChannelId:
      cfg.shiftLogChannelId ||
      cfg.pointsLogChannelId ||
      process.env.SHIFT_LOG_CHANNEL_ID ||
      null,
    aiChannelId: cfg.aiChannelId || aiCfg.aiChannelId || process.env.AI_CHANNEL_ID || null,
    banLogChannelId:
      cfg.banLogChannelId || aiCfg.banLogChannelId || process.env.BAN_LOG_CHANNEL_ID || null,
    warnLogChannelId:
      cfg.warnLogChannelId || aiCfg.warnLogChannelId || process.env.WARN_LOG_CHANNEL_ID || null,
    softWarnLogChannelId:
      cfg.softWarnLogChannelId ||
      aiCfg.softWarnLogChannelId ||
      process.env.SOFT_WARN_LOG_CHANNEL_ID ||
      null,
    voiceLogChannelId:
      cfg.voiceLogChannelId || process.env.VOICE_LOG_CHANNEL_ID || null,
    modLogChannelId: cfg.modLogChannelId || process.env.MOD_LOG_CHANNEL_ID || null,
    rulesText: cfg.rulesText || null,
  };
}

// محوّل بسيط لربط PointsService بملف store.js الحالي بدون كسر أي شيء
const storeAdapter = {
  async transaction(fn) {
    const store = loadStore();
    if (!store.pointsUsers) store.pointsUsers = {};
    if (!Array.isArray(store.pointTransactions)) store.pointTransactions = [];

    const tx = {
      async getOrCreateUserPoints(guildId, userId) {
        const key = `${guildId}:${userId}`;
        if (!store.pointsUsers[key]) {
          store.pointsUsers[key] = {
            guild_id: guildId,
            user_id: userId,
            balance: 0,
            voice_seconds_acc: 0,
          };
        }
        return store.pointsUsers[key];
      },
      async updateVoiceAcc(guildId, userId, remainderSeconds) {
        const row = await tx.getOrCreateUserPoints(guildId, userId);
        row.voice_seconds_acc = remainderSeconds;
      },
      async incrementBalance(guildId, userId, delta) {
        const row = await tx.getOrCreateUserPoints(guildId, userId);
        row.balance = Number(((row.balance || 0) + Number(delta)).toFixed(2));
      },
      async setBalance(guildId, userId, nextBalance) {
        const row = await tx.getOrCreateUserPoints(guildId, userId);
        row.balance = Number(Number(nextBalance).toFixed(2));
      },
      async hasTransaction(guildId, referenceId) {
        return store.pointTransactions.some(
          (t) => t.guild_id === guildId && t.reference_id === referenceId
        );
      },
      async insertTransaction({ guildId, userId, delta, source, referenceId, reason }) {
        store.pointTransactions.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          guild_id: guildId,
          user_id: userId,
          delta,
          source,
          reference_id: referenceId,
          reason,
          created_at: new Date().toISOString(),
        });
      },
      async getTodayPointsBySource(guildId, userId, source) {
        const today = new Date().toISOString().slice(0, 10);
        return store.pointTransactions
          .filter(
            (t) =>
              t.guild_id === guildId &&
              t.user_id === userId &&
              t.source === source &&
              String(t.created_at).startsWith(today)
          )
          .reduce((sum, t) => sum + Number(t.delta || 0), 0);
      },
      async getLeaderboard(guildId, limit) {
        return Object.values(store.pointsUsers)
          .filter((u) => u.guild_id === guildId)
          .sort((a, b) => (b.balance || 0) - (a.balance || 0))
          .slice(0, limit);
      },
    };

    const result = await fn(tx);
    saveStore(store);
    return result;
  },
  async getOrCreateUserPoints(guildId, userId) {
    return storeAdapter.transaction((tx) => tx.getOrCreateUserPoints(guildId, userId));
  },
  async getLeaderboard(guildId, limit) {
    return storeAdapter.transaction((tx) => tx.getLeaderboard(guildId, limit));
  },
};

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
  ],
});

client.commands = new Collection();
client.logger = new LoggerService(client);
client.music = new MusicService();
client.ai = new AiService();
client.points = new PointsService(storeAdapter);
client.softWarnings = new SoftWarningService({
  warningService: client.warnings || null,
});

client.voiceTracker = new VoiceTracker(client.points, {
  dailyVoiceCapPoints: Number(process.env.DAILY_VOICE_CAP_POINTS || 12),
  flushIntervalMs: 60_000,
});

client.voiceTracker.onPointsAwarded = async ({
  guildId,
  userId,
  earned,
  balance,
  source,
  reason,
}) => {
  if (!guildId) return;
  const guild = client.guilds.cache.get(guildId) || null;
  const { pointsLogChannelId } = getGuildConfig(guildId);
  await sendPointsLog({
    client,
    guild,
    logChannelId: pointsLogChannelId,
    userId,
    actorId: null,
    earned,
    balance,
    source,
    reason,
  }).catch((err) => console.error('[VOICE POINTS LOG ERROR]:', err));
};

for (const cmd of [
  buildCmd,
  shiftCmd,
  vacationCmd,
  vacationLogsCmd,
  ticketCmd,
  musicCmd,
  aiCmd,
  aiResetCmd,
  banLogCmd,
  warnLogCmd,
  softWarnLogCmd,
  softWarnCmd,
  pointsCmd,
  voiceLogCmd,
]) {
  if (cmd?.data?.name && typeof cmd.execute === 'function') {
    client.commands.set(cmd.data.name, cmd);
  }
}

registerAuditLogs(client, client.logger);

function getUpperMgmtRoleId() {
  return (
    process.env.UPPER_MANAGEMENT_ROLE_ID ||
    process.env.VACATION_APPROVER_ROLE_ID ||
    process.env.TICKET_STAFF_ROLE_ID ||
    null
  );
}

function isUpperManagement(member) {
  if (!member) return false;
  if (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageGuild)
  ) {
    return true;
  }
  const roleId = getUpperMgmtRoleId();
  return roleId ? member.roles?.cache?.has(roleId) : false;
}

async function resolveGuildMember(guild, rawTarget) {
  if (!guild || !rawTarget) return null;
  const cleaned = String(rawTarget).trim();
  const idMatch = cleaned.match(/^<@!?(\d{15,22})>$/) \vert{}\vert{} cleaned.match(/^(\d{15,22})$/);
  if (idMatch) {
    return (
      guild.members.cache.get(idMatch[1]) ||
      (await guild.members.fetch(idMatch[1]).catch(() => null))
    );
  }

  const normalized = cleaned.replace(/^@/, '').toLowerCase();
  const cachedMatch = guild.members.cache.find(
    (m) =>
      m.user.username.toLowerCase() === normalized ||
      m.displayName.toLowerCase() === normalized ||
      m.user.tag.toLowerCase() === normalized
  );
  if (cachedMatch) return cachedMatch;

  const members = await guild.members.fetch().catch(() => null);
  if (!members) return null;

  return (
    members.find(
      (m) =>
        m.user.username.toLowerCase() === normalized ||
        m.displayName.toLowerCase() === normalized ||
        m.user.tag.toLowerCase() === normalized
    ) || null
  );
}

async function sendRulesDmOnViolation(guild, targetUser, reason, aiSummary) {
  const cfg = getGuildConfig(guild.id);
  const rulesText =
    cfg.rulesText ||
    '1. احترام جميع الأعضاء وعدم الشتم أو الإساءة.\n2. الالتزام بتوجيهات الإدارة.\n3. عدم نشر محتوى مخالف أو مزعج.';

  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setDescription(
      [
        '# ⛔ إشعار مخالفة وقوانين السيرفر',
        '',
        `## السبب: ${reason || 'مخالفة قواعد السيرفر'}`,
        `• **السيرفر:** ${guild.name}`,
        aiSummary ? `• **مراجعة البوت:** ${aiSummary}` : null,
        '',
        '## 📜 القوانين',
        rulesText,
      ]
        .filter(Boolean)
        .join('\n')
    )
    .setTimestamp();

  const bannerUrl = process.env.RULES_BANNER_URL || process.env.BANNER_URL;
  if (bannerUrl) embed.setImage(bannerUrl);

  return targetUser
    .send({ embeds: [embed] })
    .then(() => true)
    .catch(() => false);
}

async function executeAiModeration(message, modAction) {
  const guild = message.guild;
  const cfg = getGuildConfig(guild.id);
  const targetMember = await resolveGuildMember(guild, modAction.target);

  if (!targetMember) {
    return {
      ok: false,
      summary: `لم أتمكن من العثور على العضو (${modAction.target}) في السيرفر.`,
    };
  }

  if (targetMember.id === message.author.id) {
    return {
      ok: false,
      summary: 'لا يمكن تنفيذ هذا الإجراء على نفسك.',
    };
  }

  if (targetMember.id === guild.members.me?.id) {
    return {
      ok: false,
      summary: 'لا يمكن تنفيذ هذا الإجراء على البوت.',
    };
  }

  if (modAction.type === 'ban') {
    if (!targetMember.bannable) {
      return {
        ok: false,
        summary: `لا أملك صلاحية كافية لعمل بان لـ <@${targetMember.id}>.`,
      };
    }

    await targetMember.ban({
      reason: `${modAction.reason} (بواسطة ${message.author.tag} عبر شات AI)`,
    });

    const store = loadStore();
    if (!Array.isArray(store.aiModLogs)) store.aiModLogs = [];
    store.aiModLogs.push({
      type: 'ban',
      targetId: targetMember.id,
      targetTag: targetMember.user.tag,
      moderatorId: message.author.id,
      moderatorTag: message.author.tag,
      reason: modAction.reason,
      createdAt: new Date().toISOString(),
    });
    saveStore(store);

    if (cfg.banLogChannelId) {
      const banCh = guild.channels.cache.get(cfg.banLogChannelId);
      if (banCh?.isTextBased()) {
        await banCh
          .send({
            embeds: [
              new EmbedBuilder()
                .setColor(0xed4245)
                .setTitle('🔨 لوج بان — شات AI')
                .setDescription(
                  [
                    `**العضو المحظور:** <@${targetMember.id}> (${targetMember.user.tag})`,
                    `**السبب:** ${modAction.reason}`,
                    `**تم بواسطة:** <@${message.author.id}>`,
                  ].join('\n')
                )
                .setTimestamp(),
            ],
          })
          .catch((err) => console.error('[BAN LOG SEND ERROR]:', err));
      }
    }

    return {
      ok: true,
      summary: `تم عمل بان لـ <@${targetMember.id}> بنجاح — السبب: ${modAction.reason}.`,
    };
  }

  if (modAction.type === 'timeout') {
    const durationMs = Number(modAction.durationMs || 10 * 60 * 1000);
    if (!targetMember.moderatable) {
      return {
        ok: false,
        summary: `لا أملك صلاحية كافية لإعطاء تايم أوت لـ <@${targetMember.id}>.`,
      };
    }

    await targetMember.timeout(
      durationMs,
      `${modAction.reason} (بواسطة ${message.author.tag} عبر شات AI)`
    );

    const dmSent = await sendRulesDmOnViolation(
      guild,
      targetMember.user,
      modAction.reason,
      modAction.reviewSummary || 'تم تأكيد المخالفة بعد مراجعة البوت.'
    );

    const refId = `timeout_ai:${guild.id}:${targetMember.id}:${message.id}`;
    const reward = await storeAdapter.transaction(async (tx) => {
      const already = await tx.hasTransaction(guild.id, refId);
      if (already) return { awarded: false, balance: 0 };
      await tx.incrementBalance(guild.id, message.author.id, 1);
      await tx.insertTransaction({
        guildId: guild.id,
        userId: message.author.id,
        delta: 1,
        source: 'ai_reviewed_timeout',
        referenceId: refId,
        reason: `تايم أوت مراجع للعضو <@${targetMember.id}> — ${modAction.reason}`,
      });
      const row = await tx.getOrCreateUserPoints(guild.id, message.author.id);
      return { awarded: true, balance: row.balance };
    });

    if (reward.awarded) {
      await sendPointsLog({
        client: message.client,
        guild,
        logChannelId: cfg.pointsLogChannelId,
        userId: message.author.id,
        actorId: message.author.id,
        earned: 1,
        balance: reward.balance,
        source: 'ai_reviewed_timeout',
        reason: `تايم أوت مراجع للعضو <@${targetMember.id}> — ${modAction.reason}`,
        extraLines: [`**إشعار القوانين في الخاص:** ${dmSent ? 'تم' : 'مقفول'}`],
      }).catch(() => {});
    }

    return {
      ok: true,
      summary: `تم إعطاء تايم أوت لـ <@${targetMember.id}>${reward.awarded ? ' وإضافة +1 نقطة للإداري بعد مراجعة البوت' : ''}.`,
    };
  }

  const isSoft = modAction.type === 'soft_warn';

  if (isSoft && message.client.softWarnings?.issueSoftWarning) {
    const res = await message.client.softWarnings.issueSoftWarning({
      client: message.client,
      guild,
      targetUser: targetMember.user,
      moderator: message.author,
      reason: `${modAction.reason} (عبر شات AI)`,
    });

    return {
      ok: true,
      summary: res.escalated
        ? `تم تسجيل سوفت وورن وتصعيد <@${targetMember.id}> تلقائياً إلى تحذير رسمي.`
        : `تم تسجيل سوفت وورن (${res.count}/${res.threshold}) لـ <@${targetMember.id}> — السبب: ${modAction.reason}.`,
    };
  }

  const store = loadStore();
  if (!Array.isArray(store.warnings)) store.warnings = [];
  store.warnings.push({
    severity: isSoft ? 'soft' : 'normal',
    targetId: targetMember.id,
    targetTag: targetMember.user.tag,
    moderatorId: message.author.id,
    moderatorTag: message.author.tag,
    reason: modAction.reason,
    createdAt: new Date().toISOString(),
  });
  saveStore(store);

  const targetLogChannelId = isSoft
    ? cfg.softWarnLogChannelId || cfg.warnLogChannelId
    : cfg.warnLogChannelId;

  if (targetLogChannelId) {
    const warnCh = guild.channels.cache.get(targetLogChannelId);
    if (warnCh?.isTextBased()) {
      await warnCh
        .send({
          embeds: [
            new EmbedBuilder()
              .setColor(isSoft ? 0xfee75c : 0xf59e0b)
              .setTitle(isSoft ? '🟡 لوج سوفت وورن — شات AI' : '🚨 لوج تحذير — شات AI')
              .setDescription(
                [
                  `**النوع:** ${isSoft ? 'سوفت وورن (تحذير خفيف)' : 'تحذير'}`,
                  `**العضو:** <@${targetMember.id}> (${targetMember.user.tag})`,
                  `**السبب:** ${modAction.reason}`,
                  `**تم بواسطة:** <@${message.author.id}>`,
                ].join('\n')
              )
              .setTimestamp(),
          ],
        })
        .catch((err) => console.error('[WARN LOG SEND ERROR]:', err));
    }
  }

  return {
    ok: true,
    summary: `تم تسجيل ${isSoft ? 'سوفت وورن' : 'تحذير'} لـ <@${targetMember.id}> — السبب: ${modAction.reason}.`,
  };
}

function splitDiscordMessage(text, maxLen = 1950) {
  if (text.length <= maxLen) return [text];
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + maxLen, text.length);
    if (end < text.length) {
      const lastNewline = text.lastIndexOf('\n', end);
      if (lastNewline > start + 400) {
        end = lastNewline;
      }
    }
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

async function registerSlashCommands(botClient) {
  if (!process.env.DISCORD_TOKEN) {
    console.warn('DISCORD_TOKEN is missing; skipping slash command registration.');
    return;
  }

  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  const body = [...botClient.commands.values()].map((cmd) => cmd.data.toJSON());

  if (process.env.GUILD_ID) {
    await rest.put(
      Routes.applicationGuildCommands(botClient.user.id, process.env.GUILD_ID),
      { body }
    );
    console.log(
      `Registered ${body.length} guild slash commands for ${process.env.GUILD_ID}.`
    );
  } else {
    await rest.put(Routes.applicationCommands(botClient.user.id), { body });
    console.log(`Registered ${body.length} global slash commands.`);
  }
}

async function sendEphemeral(interaction, payload) {
  const data = typeof payload === 'string' ? { content: payload } : { ...payload };
  data.flags = MessageFlags.Ephemeral;

  if (interaction.replied || interaction.deferred) {
    return interaction.followUp(data);
  }
  return interaction.reply(data);
}

async function handleMusicButton(interaction) {
  const action = interaction.customId.replace('music_', '');
  const music = interaction.client.music;

  if (action === 'pause') {
    const res = music.togglePause(interaction.guildId);
    const msg =
      res === 'paused'
        ? '⏸️ تم الإيقاف المؤقت.'
        : res === 'resumed'
          ? '▶️ تم الاستكمال.'
          : '⚠️ لا يوجد تشغيل.';
    return sendEphemeral(interaction, msg);
  }

  if (action === 'skip') {
    return sendEphemeral(
      interaction,
      music.skip(interaction.guildId) ? '⏭️ تم التخط
