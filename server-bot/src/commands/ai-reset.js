import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

export const data = new SlashCommandBuilder()
  .setName('ai-reset')
  .setDescription('مسح سجل محادثة الذكاء الاصطناعي في الروم الحالي')
  .addChannelOption((opt) =>
    opt
      .setName('channel')
      .setDescription('الروم المراد تصفير ذاكرة الـ AI فيه (اختياري)')
      .setRequired(false)
  );

export async function execute(interaction) {
  const member = interaction.member;
  const isStaff =
    member?.permissions?.has(PermissionFlagsBits.Administrator) ||
    member?.permissions?.has(PermissionFlagsBits.ManageGuild) ||
    member?.permissions?.has(PermissionFlagsBits.ManageChannels);

  if (!isStaff) {
    return interaction.reply({
      content: '❌ هذا الأمر متاح للإدارة والمشرفين فقط.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
  const guildId = interaction.guildId;
  const channelId = targetChannel?.id;
  const historyKey = `${guildId}:${channelId}`;

  // مسح الذاكرة من خدمة AiService لو متاحة على الـ client
  const aiService = interaction.client?.ai;
  if (aiService) {
    if (typeof aiService.resetHistory === 'function') {
      aiService.resetHistory(historyKey);
    } else if (typeof aiService.clearHistory === 'function') {
      aiService.clearHistory(historyKey);
    } else if (aiService.histories instanceof Map) {
      aiService.histories.delete(historyKey);
    } else if (aiService.conversations instanceof Map) {
      aiService.conversations.delete(historyKey);
    }
  }

  // تنظيف أي سجل مخزن في store.json لو موجود
  const store = loadStore() || {};
  let clearedStore = false;
  if (store.aiHistories && Object.prototype.hasOwnProperty.call(store.aiHistories, historyKey)) {
    delete store.aiHistories[historyKey];
    clearedStore = true;
  }
  if (store.aiConversations && Object.prototype.hasOwnProperty.call(store.aiConversations, historyKey)) {
    delete store.aiConversations[historyKey];
    clearedStore = true;
  }
  if (clearedStore) {
    saveStore(store);
  }

  return interaction.reply({
    content: `✅ تم تصفير سجل محادثة الذكاء الاصطناعي في <#${channelId}>.`,
    flags: MessageFlags.Ephemeral,
  });
}
