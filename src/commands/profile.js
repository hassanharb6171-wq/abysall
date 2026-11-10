const { SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { progress, bar } = require('../xp');
const { invValue } = require('../items');
const { card, payload, val } = require('../ui');
const { fmtNum } = require('../util');

module.exports = {
  commands: [
    {
      data: new SlashCommandBuilder().setName('profile').setDescription('Dein kompletter Profil-Überblick').setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Anderer Member')),
      async execute(interaction) {
        const u = interaction.options.getUser('user') ?? interaction.user;
        const g = interaction.guildId;
        const row = db.getUser(g, u.id);
        const p = progress(row.xp);
        const inv = db.getInventory(g, u.id);
        const afk = db.getAfk(g, u.id);
        const warns = db.listWarnings(g, u.id, 100).length;
        await interaction.reply(payload(card({
          icon: '🪪', title: `Profil von ${u.displayName ?? u.username}`, thumbnail: u.displayAvatarURL({ size: 256, extension: 'png' }),
          description: `**Level ${p.level}** · ${bar(p.current, p.needed, 14)}\n${fmtNum(p.current)} / ${fmtNum(p.needed)} XP${afk ? `\n💤 AFK: ${afk.reason}` : ''}`,
          fields: [
            { icon: '🏆', label: 'XP-Rang', value: val('#' + db.rankOf(g, row.xp)) },
            { icon: '💬', label: 'Nachrichten', value: val(fmtNum(row.messages)) },
            { icon: '🪙', label: 'Coins + Bank', value: val(fmtNum(row.coins + row.bank)) },
            { icon: '🎒', label: 'Inventarwert', value: val(fmtNum(invValue(inv))) },
            ...(warns ? [{ icon: '⚠️', label: 'Verwarnungen', value: val(warns) }] : []),
          ],
        }), { mentions: [] }));
      },
    },
  ],
};
