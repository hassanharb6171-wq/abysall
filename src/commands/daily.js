const { SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { randInt } = require('../xp');
const { card, payload, val } = require('../ui');

const DAY = 24 * 60 * 60 * 1000;

module.exports = {
  module: 'economy',
  data: new SlashCommandBuilder().setName('daily').setDescription('Hol dir deine tägliche Belohnung').setDMPermission(false),

  async execute(interaction) {
    const { guildId, user } = interaction;
    const row = db.getUser(guildId, user.id);
    const now = Date.now();

    if (now - row.last_daily < DAY) {
      const next = Math.floor((row.last_daily + DAY) / 1000);
      return interaction.reply(
        payload(card({ icon: '⏳', title: 'Schon abgeholt', description: `Deine nächste Belohnung gibt es <t:${next}:R>.` }), { ephemeral: true })
      );
    }

    const coins = randInt(150, 250);
    const xp = 100;
    db.db.prepare('UPDATE users SET last_daily = ? WHERE guild_id = ? AND user_id = ?').run(now, guildId, user.id);
    db.addCoins(guildId, user.id, coins);
    db.addXp(guildId, user.id, xp);

    const c = card({
      icon: '🎁',
      title: 'Daily abgeholt!',
      description: 'Komm morgen wieder vorbei.',
      thumbnail: user.displayAvatarURL({ size: 256, extension: 'png' }),
      fields: [
        { icon: '🪙', label: 'Coins', value: val(`+${coins}`) },
        { icon: '✨', label: 'XP', value: val(`+${xp}`) },
      ],
    });
    await interaction.reply(payload(c, { ephemeral: !interaction.isChatInputCommand() }));
  },
};
