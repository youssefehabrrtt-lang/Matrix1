import { Events, MessageFlags } from 'discord.js';
import { handleComponent as handleVoiceLogComponent } from '../commands/voice-log.js';

export const name = Events.InteractionCreate;
export const once = false;

export async function execute(interaction) {
  try {
    if (
      interaction.isButton() ||
      interaction.isUserSelectMenu() ||
      interaction.isModalSubmit()
    ) {
      if (interaction.customId?.startsWith('vlog_')) {
        const handled = await handleVoiceLogComponent(interaction);
        if (handled) return;
      }
    }

    if (interaction.isChatInputCommand()) {
      const command = interaction.client.commands?.get(interaction.commandName);
      if (!command?.execute) return;
      await command.execute(interaction);
    }
  } catch (err) {
    console.error('[INTERACTION CREATE ERROR]', err);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction
        .reply({ content: '❌ حصل خطأ أثناء تنفيذ التفاعل.', flags: MessageFlags.Ephemeral })
        .catch(() => {});
    }
  }
}
