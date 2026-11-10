const { SlashCommandBuilder } = require('discord.js');
const config = require('../config');
const { card, payload, linkButton } = require('../ui');

module.exports = {
  data: new SlashCommandBuilder().setName('help').setDescription('Alle Commands im Überblick'),

  async execute(interaction) {
    const c = card({
      icon: '📖',
      title: 'Hilfe',
      description: 'Alle Commands beginnen mit `/`. Einstellungen, Module und Statistiken gibt es im Dashboard.',
      thumbnail: config.logoUrl,
      body: [
        '### 🏅 Level',
        '`/rank` `/profile` `/leaderboard` `/rewards`',
        '### 🪙 Economy',
        '`/daily` `/weekly` `/work` `/fish` `/crate` `/balance` `/deposit` `/withdraw` `/give` `/slots` `/coinflip` `/rob`',
        '### 🎒 Items & Handel',
        '`/shop` `/buy` `/sell` `/inventory` `/flex` `/trade`',
        '### 🎮 Fun & Games',
        '`/blackjack` `/trivia` `/rps` `/8ball` `/dice` `/ship` `/choose` `/roast` `/compliment` `/joke` `/meme` `/memegen`',
        '### 💞 Aktionen (mit GIF)',
        '`/hug` `/kiss` `/kill` `/slap` `/pat` `/highfive` `/action` `/interactions`',
        '### 🎵 Musik',
        '`/play` `/pause` `/resume` `/skip` `/back` `/stop` `/queue` `/nowplaying` `/volume` `/loop` `/shuffle` `/remove`',
        '### 🧰 Utility',
        '`/weather` `/calc` `/qr` `/color` `/afk` `/poll` `/remind` `/avatar` `/userinfo` `/serverinfo` `/botinfo` `/ping` `/invite`',
        '### 🛡️ Moderation',
        '`/warn` `/warnings` `/unwarn` `/clearwarns` `/timeout` `/kick` `/ban` `/unban` `/clear` `/nuke` `/slowmode` `/lock` `/unlock`',
        '### 🧩 Admin',
        '`/announce` `/say` `/role` `/nick` `/coins` `/item` `/xpevent` `/setlogs` `/panel` `/giveaway` `/xp` `/musicdebug`',
      ].join('\n'),
      buttons: [linkButton(config.dashboardUrl, 'Dashboard öffnen', '🌐')],
    });
    await interaction.reply(payload(c)); // normale Nachricht im Kanal, für alle sichtbar
  },
};
