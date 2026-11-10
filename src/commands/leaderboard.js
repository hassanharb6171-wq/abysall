const { SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { progress } = require('../xp');
const { card, payload, val } = require('../ui');
const { fmtNum } = require('../util');

const medals = ['🥇', '🥈', '🥉'];

module.exports = {
  module: 'leveling',
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Die Top 10 des Servers')
    .setDMPermission(false)
    .addStringOption((o) =>
      o.setName('sortierung').setDescription('Wonach sortieren?').addChoices({ name: 'XP / Level', value: 'xp' }, { name: 'Coins', value: 'coins' }, { name: 'Nachrichten', value: 'messages' })
    ),

  async execute(interaction) {
    const by = interaction.options?.getString?.('sortierung') ?? 'xp';
    const rows = db.top(interaction.guildId, 10, 0, by);
    if (!rows.length) {
      return interaction.reply(
        payload(card({ icon: '🏆', title: 'Bestenliste', description: 'Noch niemand hat XP gesammelt. Schreib die erste Nachricht!' }), { ephemeral: true })
      );
    }

    const lines = await Promise.all(
      rows.map(async (r, i) => {
        const member = await interaction.guild.members.fetch(r.user_id).catch(() => null);
        const name = member ? member.displayName : `<@${r.user_id}>`;
        const tail = by === 'coins' ? val(fmtNum(r.coins) + ' 🪙') : `Level ${val(progress(r.xp).level)} · ${val(fmtNum(r.xp) + ' XP')}`;
        return `${medals[i] ?? `**${i + 1}.**`} **${name}** · ${tail}`;
      })
    );

    const first = await interaction.guild.members.fetch(rows[0].user_id).catch(() => null);

    const c = card({
      icon: by === 'coins' ? '💰' : '🏆',
      title: `${by === 'coins' ? 'Reichste' : 'Beste'} · ${interaction.guild.name}`,
      description: lines.join('\n'),
      thumbnail: first?.displayAvatarURL({ size: 256, extension: 'png' }) ?? interaction.guild.iconURL({ size: 256, extension: 'png' }) ?? undefined,
      footer: 'Die komplette Liste findest du im Dashboard',
    });

    await interaction.reply(payload(c, { ephemeral: !interaction.isChatInputCommand() }));
  },
};
