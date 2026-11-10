const { SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { progress, bar } = require('../xp');
const { card, payload, val, ansi } = require('../ui');

module.exports = {
  module: 'leveling',
  data: new SlashCommandBuilder()
    .setName('rank')
    .setDescription('Zeigt Level, XP und Rang')
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('Anderer Member').setRequired(false)),

  async execute(interaction) {
    // Funktioniert für Slash-Command und für den Panel-Button (dort gibt es keine options)
    const user = interaction.options?.getUser?.('user') ?? interaction.user;
    if (user.bot) {
      return interaction.reply(payload(card({ icon: '🤖', title: 'Bots sammeln keine XP' }), { ephemeral: true }));
    }

    const row = db.getUser(interaction.guildId, user.id);
    const p = progress(row.xp);
    const rank = db.rankOf(interaction.guildId, row.xp);

    const c = card({
      icon: '🏅',
      title: user.displayName ?? user.username,
      description: `${bar(p.current, p.needed)}  ${val(`${p.current} / ${p.needed} XP`)}`,
      thumbnail: user.displayAvatarURL({ size: 256, extension: 'png' }),
      fields: [
        { icon: '🏆', label: 'Rang', value: val(`#${rank}`) },
        { icon: '⭐', label: 'Level', value: val(p.level) },
        { icon: '✨', label: 'Gesamt-XP', value: val(row.xp.toLocaleString('de-DE')) },
        { icon: '💬', label: 'Nachrichten', value: val(row.messages.toLocaleString('de-DE')) },
        { icon: '🪙', label: 'Coins', value: val(row.coins.toLocaleString('de-DE')) },
      ],
      body: ansi([
        ['Noch bis Level ' + (p.level + 1), `${p.needed - p.current} XP`, 'green'],
      ]),
    });

    await interaction.reply(payload(c, { ephemeral: !interaction.isChatInputCommand() }));
  },
};
