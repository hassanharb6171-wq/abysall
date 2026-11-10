const { Events } = require('discord.js');
const db = require('../db');
const { card, payload, val } = require('../ui');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member) {
    const s = db.getSettings(member.guild.id);

    // Auto-Rolle
    if (s.autorole && !member.user.bot) {
      const role = member.guild.roles.cache.get(s.autorole);
      if (role) await member.roles.add(role, 'Auto-Rolle (Abyss)').catch(() => {});
    }

    if (!s.welcome_enabled || !s.welcome_channel) return;
    const channel = member.guild.channels.cache.get(s.welcome_channel);
    if (!channel) return;

    const text = s.welcome_text
      .replaceAll('{user}', `<@${member.id}>`)
      .replaceAll('{server}', member.guild.name)
      .replaceAll('{count}', String(member.guild.memberCount));

    const c = card({
      icon: '👋',
      title: 'Neues Mitglied',
      description: text,
      thumbnail: member.user.displayAvatarURL({ size: 256, extension: 'png' }),
      fields: [{ icon: '👥', label: 'Member', value: val(member.guild.memberCount) }],
    });
    await channel.send(payload(c, { mentions: [member.id] })).catch(() => {});
  },
};
