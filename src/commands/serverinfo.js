const { SlashCommandBuilder } = require('discord.js');
const { card, payload, val } = require('../ui');

module.exports = {
  data: new SlashCommandBuilder().setName('serverinfo').setDescription('Infos über den Server').setDMPermission(false),

  async execute(interaction) {
    const g = interaction.guild;
    const owner = await g.fetchOwner().catch(() => null);
    const created = Math.floor(g.createdTimestamp / 1000);

    const c = card({
      icon: '🏰',
      title: g.name,
      description: g.description ?? undefined,
      thumbnail: g.iconURL({ size: 256, extension: 'png' }) ?? undefined,
      fields: [
        { icon: '👑', label: 'Owner', value: owner ? `<@${owner.id}>` : val('unbekannt') },
        { icon: '👥', label: 'Member', value: val(g.memberCount.toLocaleString('de-DE')) },
        { icon: '💬', label: 'Kanäle', value: val(g.channels.cache.size) },
        { icon: '🎭', label: 'Rollen', value: val(g.roles.cache.size - 1) },
        { icon: '🚀', label: 'Boosts', value: val(g.premiumSubscriptionCount ?? 0) },
        { icon: '📅', label: 'Erstellt', value: `<t:${created}:D>` },
      ],
      banner: g.bannerURL({ size: 1024, extension: 'png' }) ?? undefined,
    });
    await interaction.reply(payload(c, { ephemeral: true }));
  },
};
