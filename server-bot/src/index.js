import 'dotenv/config';
import {
  Client,
  GatewayIntentBits,
  Collection,
  EmbedBuilder,
  MessageFlags,
  REST,
  Routes,
} from 'discord.js';
import { LoggerService } from './services/LoggerService.js';
import { MusicService } from './services/MusicService.js';
import { loadStore, saveStore } from './services/store.js';
import { startWebServer } from './web/server.js';
import { handleMemberJoin } from './events/guildMemberAdd.js';
import { handleTicketMessage } from './events/messageCreate.js';
import { registerAuditLogs } from './events/auditLogs.js';
import * as buildCmd from './commands/build.js';
import * as shiftCmd from './commands/shift.js';
import * as vacationCmd from './commands/vacation.js';
import * as ticketCmd from './commands/ticket.js';
import * as musicCmd from './commands/music.js';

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

for (const cmd of [buildCmd, shiftCmd, vacationCmd, ticketCmd, musicCmd]) {
  if (cmd?.data?.name && typeof cmd.execute === 'function') {
    client.commands.set(cmd.data.name, cmd);
  }
}

registerAuditLogs(client, client.logger);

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
    console.log(`Registered ${body.length} guild slash commands for ${process.env.GUILD_ID}.`);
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
      music.skip(interaction.guildId) ? '⏭️ تم التخطي.' : '⚠️ لا يوجد تشغيل.'
    );
  }

  if (action === 'loop') {
    const res = music.toggleLoop(interaction.guildId);
    const msg =
      res === null
        ? '⚠️ لا يوجد تشغيل.'
        : res
          ? '🔁 التكرار مفعّل.'
          : '➡️ التكرار مغلق.';
    return sendEphemeral(interaction, msg);
  }

  if (action === 'queue') {
    const state = music.getQueue(interaction.guildId);
    if (!state || !state.tracks?.length) {
      return sendEphemeral(interaction, '📭 القائمة فارغة.');
    }

    const list = state.tracks
      .slice(0, 10)
      .map((t, i) => `**${i === 0 ? '▶️ الآن' : `${i}.`}** ${t.title}`)
      .join('\n');

    return sendEphemeral(interaction, {
      embeds: [
        new EmbedBuilder()
          .setColor(0x5865f2)
          .setDescription(`# 📜 قائمة الموسيقى\n${list}`),
      ],
    });
  }

  if (action === 'stop') {
    return sendEphemeral(
      interaction,
      music.stop(interaction.guildId)
        ? '⏹️ تم الإيقاف ومغادرة الروم.'
        : '⚠️ غير متصل.'
    );
  }
}

async function handleVacationButton(interaction) {
  const [, action, id] = interaction.customId.split('_');
  if (!id || (action !== 'approve' && action !== 'reject')) return;

  const store = loadStore();
  const record = store.vacations?.find((v) => v.id === id);
  if (!record) {
    return sendEphemeral(interaction, 'الطلب غير موجود.');
  }

  record.status = action === 'approve' ? 'approved' : 'rejected';
  saveStore(store);

  const statusText =
    record.status === 'approved' ? 'تمت الموافقة ✅' : 'تم الرفض ❌';

  await interaction.update({
    embeds: [
      new EmbedBuilder()
        .setColor(record.status === 'approved' ? 0x57f287 : 0xed4245)
        .setDescription(
          `# طلب إجازة #${id}\n## الحالة: ${statusText}\nبواسطة <@${interaction.user.id}>`
        ),
    ],
    components: [],
  });
}

client.on('interactionCreate', async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      const cmd = client.commands.get(interaction.commandName);
      if (!cmd) return;
      await cmd.execute(interaction);
      return;
    }

    if (
      (interaction.isButton() ||
        interaction.isStringSelectMenu() ||
        interaction.isModalSubmit()) &&
      interaction.customId?.startsWith('ticket_')
    ) {
      await ticketCmd.handleComponent(interaction);
      return;
    }

    if (interaction.isButton()) {
      if (interaction.customId?.startsWith('music_')) {
        await handleMusicButton(interaction);
        return;
      }

      if (interaction.customId?.startsWith('vac_')) {
        await handleVacationButton(interaction);
      }
    }
  } catch (error) {
    console.error('Interaction error:', error);
    if (interaction.isRepliable()) {
      await sendEphemeral(interaction, '❌ حدث خطأ أثناء تنفيذ هذا الإجراء.').catch(
        () => {}
      );
    }
  }
});

client.on('guildMemberAdd', (member) => handleMemberJoin(member, client.logger));
client.on('messageCreate', (message) => handleTicketMessage(message));

client.once('clientReady', async (c) => {
  console.log(`Logged in as ${c.user.tag}`);
  try {
    await registerSlashCommands(c);
  } catch (err) {
    console.error('Failed to register slash commands:', err);
  }
});

startWebServer();
client.login(process.env.DISCORD_TOKEN);
