import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import * as buildCmd from './commands/build.js';
import * as shiftCmd from './commands/shift.js';
import * as vacationCmd from './commands/vacation.js';
import * as ticketCmd from './commands/ticket.js';
import * as musicCmd from './commands/music.js';

const commands = [
  buildCmd.data.toJSON(),
  shiftCmd.data.toJSON(),
  vacationCmd.data.toJSON(),
  ticketCmd.data.toJSON(),
  musicCmd.data.toJSON(),
];

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

const route = process.env.GUILD_ID
  ? Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID)
  : Routes.applicationCommands(process.env.CLIENT_ID);

await rest.put(route, { body: commands });
console.log('Slash commands deployed successfully.');
