import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

export const data = new SlashCommandBuilder()
  .setName('vacation')
  .setDescription('تقديم طلب إجازة أو مراجعة الإجازات')
  .addSubcommand((s) =>
    s
      .setName('request')
      .setDescription('تقديم طلب إجازة')
      .addIntegerOption((o) => o.setName('days').setDescription('عدد الأيام').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('سبب الإجازة').setRequired(true))
  )
  .addSubcommand((s) => s.setName('list').setDescription('عرض طلبات الإجازة'));

export async function execute(interaction) {
  const sub = interaction.options.getSubcommand();
  const store = loadStore();

  if (sub === 'request') {
    const days = interaction.options.getInteger('days');
    const reason = interaction.options.getString('reason');
    const id = String(store.vacations.length + 1);

    const record = {
      id,
      userId: interaction.user.id,
      days,
      reason,
      status: 'pending',
    };
    store.vacations.push(record);
    saveStore(store);

    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setDescription(
        `# طلب إجازة #${id}\n## مقدم الطلب: <@${interaction.user.id}>\n- **المدة:** ${days} يوم\n- **السبب:** ${reason}\n- **الحالة:** قيد المراجعة`
      );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`vac_approve_${id}`).setLabel('قبول').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`vac_reject_${id}`).setLabel('رفض').setStyle(ButtonStyle.Danger)
    );

    const adminChannel = interaction.guild.channels.cache.find((c) => c.name === 'لوحة-الإجازات');
    if (adminChannel?.isTextBased()) {
      await adminChannel.send({ embeds: [embed], components: [row] });
    }

    return interaction.reply({ content: `✅ تم إرسال طلب الإجازة رقم **#${id}**.`, ephemeral: true });
  }

  const lines = store.vacations
    .slice(-10)
    .reverse()
    .map((v) => `#${v.id} — <@${v.userId}> — ${v.days} يوم — **${v.status}**`);

  return interaction.reply({
    embeds: [new EmbedBuilder().setColor(0x5865f2).setDescription(`# سجل الإجازات\n${lines.join('\n') || 'لا توجد طلبات.'}`)],
    ephemeral: true,
  });
}
