import 'dotenv/config';
import { Client, GatewayIntentBits, Collection, EmbedBuilder } from 'discord.js';
import { LoggerService } from './services/LoggerService.js';
import { MusicService } from './services/MusicService.js';
import { loadStore, saveStore } from './services/store.js';
import { startWebServer } from './web/server.js';
import { handleMemberJoin } from './events/guildMemberAdd.js';
import { handleTicketMessage } from './events/messageCreate.js';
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
  ],
});

client.commands = new Collection();
client.logger = new LoggerService(client);
client.music = new MusicService();

for (const cmd of [buildCmd, shiftCmd, vacationCmd, ticketCmd, musicCmd]) {
  client.commands.set(cmd.data.name, cmd);
}

client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand()) {
    const cmd = client.commands.get(interaction.commandName);
    if (!cmd) return;
    await cmd.execute(interaction);
    return;
  }

  if (interaction.isButton()) {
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
