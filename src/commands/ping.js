const { SlashCommandBuilder } = require('discord.js');
const { card, payload, val } = require('../ui');

module.exports = {
  data: new SlashCommandBuilder().setName('ping').setDescription('Zeigt die Latenz des Bots'),

  async execute(interaction) {
    const ws = interaction.client.ws.ping;
    const c = card({
      icon: '🏓',
      title: 'Pong!',
      fields: [
        { icon: '📡', label: 'Gateway', value: val(`${ws} ms`) },
        { icon: '⏱️', label: 'Laufzeit', value: val(`${Math.floor(process.uptime() / 60)} min`) },
      ],
    });
    await interaction.reply(payload(c, { ephemeral: true }));
  },
};
