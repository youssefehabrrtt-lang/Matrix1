import 'dotenv/config';
import { Client, GatewayIntentBits, Collection, EmbedBuilder } from 'discord.js';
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
  client.commands.set(cmd.data.name, cmd);
}

registerAuditLogs(client, client.logger);

client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand()) {
    const cmd = client.commands.get(interaction.commandName);
    if (!cmd) return;
    await cmd.execute(interaction);
    return;
  }

  // قائمة، أزرار، ونماذج التذاكر (Wicks-style)
  if (
    (interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit()) &&
    interaction.customId?.startsWith('ticket_')
  ) {
    return ticketCmd.handleComponent(interaction);
  }

  if (interaction.isButton()) {
    // أزرار الموسيقى
    if (interaction.customId.startsWith('music_')) {
      const action = interaction.customId.replace('music_', '');
      const music = interaction.client.music;

      if (action === 'pause') {
        const res = music.togglePause(interaction.guildId);
        return interaction.reply({
          content: res === 'paused' ? '⏸️ تم الإيقاف المؤقت.' : res === 'resumed' ? '▶️ تم الاستكمال.' : '⚠️ لا يوجد تشغيل.',
          ephemeral: true,
        });
      }
      if (action === 'skip') {
        return interaction.reply({ content: music.skip(interaction.guildId) ? '⏭️ تم التخطي.' : '⚠️ لا يوجد تشغيل.', ephemeral: true });
      }
      if (action === 'loop') {
        const res = music.toggleLoop(interaction.guildId);
        return interaction.reply({ content: res === null ? '⚠️ لا يوجد تشغيل.' : res ? '🔁 التكرار مفعّل.' : '➡️ التكرار مغلق.', ephemeral: true });
      }
      if (action === 'queue') {
        const state = music.getQueue(interaction.guildId);
        if (!state || !state.tracks.length) {
          return interaction.reply({ content: '📭 القائمة فارغة.', ephemeral: true });
        }
        const list = state.tracks
          .slice(0, 10)
          .map((t, i) => `**${i === 0 ? '▶️ الآن' : i + '.'}** ${t.title}`)
          .join('\n');
        return interaction.reply({
          embeds: [new EmbedBuilder().setColor(0x5865f2).setDescription(`# 📜 قائمة الموسيقى\n${list}`)],
          ephemeral: true,
        });
      }
      if (action === 'stop') {
        return interaction.reply({ content: music.stop(interaction.guildId) ? '⏹️ تم الإيقاف ومغادرة الروم.' : '⚠️ غير متصل.', ephemeral: true });
      }
      return;
    }

    // أزرار الإجازات
    const [prefix, action, id] = interaction.customId.split('_');
    if (prefix !== 'vac') return;

    const store = loadStore();
    const record = store.vacations.find((v) => v.id === id);
    if (!record) return interaction.reply({ content: 'الطلب غير موجود.', ephemeral: true });

    record.status = action === 'approve' ? 'approved' : 'rejected';
    saveStore(store);

    const statusText = record.status === 'approved' ? 'تمت الموافقة ✅' : 'تم الرفض ❌';
    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setColor(record.status === 'approved' ? 0x57f287 : 0xed4245)
          .setDescription(`# طلب إجازة #${id}\n## الحالة: ${statusText}\nبواسطة <@${interaction.user.id}>`),
      ],
      components: [],
    });
  }
});

client.on('guildMemberAdd', (member) => handleMemberJoin(member, client.logger));
client.on('messageCreate', (message) => handleTicketMessage(message));

startWebServer();
client.login(process.env.DISCORD_TOKEN);
