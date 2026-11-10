const { SlashCommandBuilder } = require('discord.js');
const { randInt } = require('../xp');
const { card, payload, val } = require('../ui');

module.exports = {
  module: 'fun',
  data: new SlashCommandBuilder()
    .setName('dice')
    .setDescription('Würfle einen oder mehrere Würfel')
    .addIntegerOption((o) => o.setName('seiten').setDescription('Seiten pro Würfel (Standard 6)').setMinValue(2).setMaxValue(1000))
    .addIntegerOption((o) => o.setName('anzahl').setDescription('Anzahl der Würfel (Standard 1)').setMinValue(1).setMaxValue(10)),

  async execute(interaction) {
    const sides = interaction.options.getInteger('seiten') ?? 6;
    const count = interaction.options.getInteger('anzahl') ?? 1;
    const rolls = Array.from({ length: count }, () => randInt(1, sides));
    const sum = rolls.reduce((a, b) => a + b, 0);

    const c = card({
      icon: '🎲',
      title: `${count}× W${sides}`,
      fields: [
        { icon: '🎯', label: 'Würfe', value: rolls.map((r) => val(r)).join(' ') },
        { icon: '➕', label: 'Summe', value: val(sum) },
      ],
    });
    await interaction.reply(payload(c));
  },
};
