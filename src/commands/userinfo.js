const { SlashCommandBuilder } = require('discord.js');
const { card, payload, val } = require('../ui');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('userinfo')
    .setDescription('Infos über einen Member')
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('Member')),

  async execute(interaction) {
    const user = interaction.options.getUser('user') ?? interaction.user;
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    const created = Math.floor(user.createdTimestamp / 1000);

    const fields = [
      { icon: '🆔', label: 'ID', value: val(user.id) },
      { icon: '📅', label: 'Account erstellt', value: `<t:${created}:D> (<t:${created}:R>)` },
    ];
    if (member?.joinedTimestamp) {
      const joined = Math.floor(member.joinedTimestamp / 1000);
      fields.push({ icon: '📥', label: 'Server beigetreten', value: `<t:${joined}:D> (<t:${joined}:R>)` });
      const roles = member.roles.cache.filter((r) => r.id !== interaction.guildId).map((r) => `<@&${r.id}>`);
      fields.push({ icon: '🎭', label: 'Rollen', value: roles.length ? roles.slice(0, 10).join(' ') : val('keine') });
    }

    const c = card({
      icon: '👤',
      title: member?.displayName ?? user.username,
      description: user.bot ? 'Dieser Account ist ein Bot.' : undefined,
      thumbnail: user.displayAvatarURL({ size: 256, extension: 'png' }),
      fields,
    });
    await interaction.reply(payload(c, { ephemeral: true }));
  },
};
