const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const config = require('../config');
const db = require('../db');
const music = require('../music');
const { card, payload, notice, button, linkButton, val, ButtonStyle } = require('../ui');
const { fmtNum } = require('../util');

// Button-Aktion -> Command, der ausgeführt wird
const NAV = { rank: 'rank', top: 'leaderboard', daily: 'daily', help: 'help' };

// Das Panel ist die "Visitenkarte" des Bots: Container + Section/Thumbnail + Liste + Banner + Buttons.
module.exports = {
  data: new SlashCommandBuilder()
    .setName('panel')
    .setDescription('Postet das Abyss-Panel in diesen Kanal')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),

  async execute(interaction) {
    const stats = db.guildStats(interaction.guildId);

    const c = card({
      icon: '🚀',
      title: 'Abyss – dein Community-Hub',
      description:
        'Sammle XP, steige im Level auf, zocke, höre Musik und rocke den Server. Alles Wichtige findest du direkt hier – ein Klick genügt.',
      thumbnail: config.logoUrl,
      fields: [
        { icon: '⭐', label: 'Aktive Member', value: val(fmtNum(stats.users)) },
        { icon: '💬', label: 'Nachrichten gezählt', value: val(fmtNum(stats.messages)) },
        { icon: '✨', label: 'Gesammelte XP', value: val(fmtNum(stats.xp)) },
        { icon: '🪙', label: 'Coins im Umlauf', value: val(fmtNum(stats.coins)) },
        { icon: '🎵', label: 'Musik', value: val(music.isReady() ? 'Bereit · /play' : 'Nicht verfügbar') },
        { icon: '📡', label: 'Status', value: val('Online') },
      ],
      banner: config.bannerUrl,
      buttons: [
        button('nav:rank', 'Mein Rang', '🏅', ButtonStyle.Primary),
        button('nav:top', 'Bestenliste', '🏆'),
        button('nav:daily', 'Daily', '🎁', ButtonStyle.Success),
        button('nav:help', 'Hilfe', '📖'),
        linkButton(config.dashboardUrl, 'Dashboard', '🌐'),
      ],
      footer: 'Abyss · Level · Economy · Fun · Musik · Moderation',
    });

    await interaction.reply(payload(c));
  },

  buttons: {
    async nav(interaction, action) {
      const command = interaction.client.commands.get(NAV[action]);
      if (!command) return;
      if (command.module && db.getSettings(interaction.guildId)[`m_${command.module}`] === 0) {
        return interaction.reply(notice('🔒', 'Modul deaktiviert', 'Dieses Modul ist auf diesem Server ausgeschaltet.'));
      }
      return command.execute(interaction);
    },
  },
};
