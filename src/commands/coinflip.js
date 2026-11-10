const { SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { card, payload, val } = require('../ui');

module.exports = {
  module: 'economy',
  data: new SlashCommandBuilder()
    .setName('coinflip')
    .setDescription('Wirf eine Münze und setze Coins')
    .setDMPermission(false)
    .addStringOption((o) =>
      o.setName('seite').setDescription('Kopf oder Zahl').setRequired(true).addChoices({ name: 'Kopf', value: 'kopf' }, { name: 'Zahl', value: 'zahl' })
    )
    .addIntegerOption((o) => o.setName('einsatz').setDescription('Coins (0 = nur zum Spaß)').setMinValue(0).setMaxValue(100000)),

  async execute(interaction) {
    const side = interaction.options.getString('seite');
    const bet = interaction.options.getInteger('einsatz') ?? 0;
    const row = db.getUser(interaction.guildId, interaction.user.id);

    if (bet > row.coins) {
      return interaction.reply(payload(card({ icon: '🪙', title: 'Zu wenig Coins', description: `Du hast nur ${val(row.coins)} Coins.` }), { ephemeral: true }));
    }

    const result = Math.random() < 0.5 ? 'kopf' : 'zahl';
    const won = result === side;
    if (bet > 0) db.addCoins(interaction.guildId, interaction.user.id, won ? bet : -bet);

    const c = card({
      icon: won ? '🎉' : '💸',
      title: won ? 'Gewonnen!' : 'Verloren!',
      description: `Die Münze zeigt **${result === 'kopf' ? 'Kopf' : 'Zahl'}**.`,
      fields: bet > 0 ? [{ icon: '🪙', label: won ? 'Gewinn' : 'Verlust', value: val((won ? '+' : '-') + bet) }] : undefined,
    });
    await interaction.reply(payload(c));
  },
};
