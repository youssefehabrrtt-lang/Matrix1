import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import * as storeModule from '../services/store.js';

const storeApi = storeModule.default ?? storeModule;

async function loadStore() {
  if (typeof storeModule.readStore === 'function') return (await storeModule.readStore()) ?? {};
  if (typeof storeApi.read === 'function') return (await storeApi.read()) ?? {};
  if (typeof storeApi.getAll === 'function') return (await storeApi.getAll()) ?? {};
  return storeApi.data ?? {};
}

async function saveStore(data) {
  if (typeof storeModule.writeStore === 'function') return storeModule.writeStore(data);
  if (typeof storeApi.write === 'function') return storeApi.write(data);
  if (typeof storeApi.save === 'function') return storeApi.save(data);
}

export const data = new SlashCommandBuilder()
  .setName('shift')
  .setDescription('إدارة دوام المشرفين')
  .addSubcommand((s) => s.setName('start').setDescription('بدء الدوام'))
  .addSubcommand((s) => s.setName('end').setDescription('إنهاء الدوام'))
  .addSubcommand((s) => s.setName('status').setDescription('عرض حالة الدوام'));

export async function execute(interaction) {
  const sub = interaction.options.getSubcommand();
  const state = await loadStore();
  state.shifts ??= {};

  const userId = interaction.user.id;
  const now = Date.now();
  const current = state.shifts[userId];

  if (sub === 'start') {
    if (current?.active) {
      return interaction.reply({ content: 'أنت مسجل دخول في دوام بالفعل.', ephemeral: true });
    }
    state.shifts[userId] = { active: true, startedAt: now, totalMs: current?.totalMs || 0 };
    await saveStore(state);
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0x3498db).setDescription('# بدء الدوام\n## تم تسجيل دخولك بنجاح')],
    });
  }

  if (sub === 'end') {
    if (!current?.active) {
      return interaction.reply({ content: 'لا يوجد دوام نشط لتسجيل خروجه.', ephemeral: true });
    }
    const elapsed = now - current.startedAt;
    state.shifts[userId] = {
      active: false,
      startedAt: null,
      totalMs: (current.totalMs || 0) + elapsed,
    };
    await saveStore(state);
    const mins = Math.max(1, Math.round(elapsed / 60000));
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0xe67e22).setDescription(`# إنهاء الدوام\n## مدة الجلسة: ${mins} دقيقة`)],
    });
  }

  const totalMins = Math.round((current?.totalMs || 0) / 60000);
  return interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x9b59b6)
        .setDescription(`# حالة الدوام\n## الحالة: ${current?.active ? 'نشط' : 'متوقف'}\nالإجمالي: ${totalMins} دقيقة`),
    ],
    ephemeral: true,
  });
}
