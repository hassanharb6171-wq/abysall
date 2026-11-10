const { SlashCommandBuilder } = require('discord.js');
const music = require('../music');
const { card, payload, val } = require('../ui');
const { fmtNum } = require('../util');

const fmtUptime = (s) => {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${d ? d + 'd ' : ''}${h}h ${m}m`;
};

module.exports = {
  data: new SlashCommandBuilder().setName('botinfo').setDescription('Statistiken über den Bot'),

  async execute(interaction) {
    const c = interaction.client;
    const users = c.guilds.cache.reduce((a, g) => a + g.memberCount, 0);
    const card1 = card({
      icon: '🤖',
      title: 'Abyss',
      description: 'Level, Economy, Fun, Musik & Moderation in einem Bot.',
      thumbnail: c.user.displayAvatarURL({ size: 256, extension: 'png' }),
      fields: [
        { icon: '🏰', label: 'Server', value: val(fmtNum(c.guilds.cache.size)) },
        { icon: '👥', label: 'Member', value: val(fmtNum(users)) },
        { icon: '⌨️', label: 'Commands', value: val(c.commands.size) },
        { icon: '📡', label: 'Ping', value: val(`${c.ws.ping} ms`) },
        { icon: '⏱️', label: 'Laufzeit', value: val(fmtUptime(process.uptime())) },
        { icon: '🧠', label: 'RAM', value: val(`${Math.round(process.memoryUsage().rss / 1048576)} MB`) },
        { icon: '🎵', label: 'Aktive Player', value: val(music.activeCount()) },
        { icon: '🟢', label: 'Node.js', value: val(process.version) },
      ],
    });
    await interaction.reply(payload(card1, { ephemeral: true }));
  },
};
