const { SlashCommandBuilder } = require('discord.js');
const { card, payload } = require('../ui');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('avatar')
    .setDescription('Zeigt das Profilbild eines Members')
    .addUserOption((o) => o.setName('user').setDescription('Member')),

  async execute(interaction) {
    const user = interaction.options.getUser('user') ?? interaction.user;
    const url = user.displayAvatarURL({ size: 1024, extension: 'png' });
    const c = card({ icon: '🖼️', title: `Avatar von ${user.displayName ?? user.username}`, banner: url });
    await interaction.reply(payload(c));
  },
};
