const { Events } = require('discord.js');
const db = require('../db');
const { progress, randInt } = require('../xp');
const { applyLevelRoles } = require('../levels');
const { card, payload, val } = require('../ui');
const ai = require('../ai');
const sticky = require('../sticky');

module.exports = {
  name: Events.MessageCreate,
  async execute(message) {
    if (message.author.bot || !message.guild) return;

    const guildId = message.guild.id;
    sticky.handle(message);
    ai.handleMessage(message); // läuft im Hintergrund
    const settings = db.getSettings(guildId);

    // AFK: Rückkehr erkennen, Erwähnungen von AFK-Membern melden
    if (db.clearAfk(guildId, message.author.id)) {
      message.reply(payload(card({ icon: '👋', title: 'Willkommen zurück', description: 'Dein AFK-Status wurde entfernt.' }), { mentions: [] })).catch(() => {});
    }
    for (const u of message.mentions.users.values()) {
      const afk = u.bot ? null : db.getAfk(guildId, u.id);
      if (afk) message.reply(payload(card({ icon: '💤', title: `${u.displayName ?? u.username} ist AFK`, description: `${afk.reason}
seit <t:${Math.floor(afk.since / 1000)}:R>` }), { mentions: [] })).catch(() => {});
    }

    // Aktivität zählt immer (Dashboard-Chart), XP nur wenn das Leveling-Modul aktiv ist
    if (!settings.m_leveling) {
      db.bumpDaily(guildId, 1, 0);
      return;
    }

    const row = db.getUser(guildId, message.author.id);
    if (Date.now() - row.last_msg < settings.xp_cooldown * 1000) {
      db.bumpDaily(guildId, 1, 0);
      return;
    }

    const min = Math.min(settings.xp_min, settings.xp_max);
    const max = Math.max(settings.xp_min, settings.xp_max);
    const boost = Date.now() < settings.xp_boost_until ? settings.xp_boost_mult : 1;
    const gain = randInt(min, max) * boost;

    const before = progress(row.xp).level;
    const updated = db.addXp(guildId, message.author.id, gain, true);
    db.bumpDaily(guildId, 1, gain);
    const after = progress(updated.xp).level;
    if (after <= before) return;

    const earned = await applyLevelRoles(message.guild, message.member, after);
    if (!settings.levelup_enabled) return;

    const channel = (settings.levelup_channel && message.guild.channels.cache.get(settings.levelup_channel)) || message.channel;
    const text = settings.levelup_text
      .replaceAll('{user}', `<@${message.author.id}>`)
      .replaceAll('{level}', String(after))
      .replaceAll('{server}', message.guild.name);

    const c = card({
      icon: '🎉',
      title: 'Level up!',
      description: text,
      thumbnail: message.author.displayAvatarURL({ size: 256, extension: 'png' }),
      fields: [
        { icon: '⭐', label: 'Neues Level', value: val(after) },
        { icon: '✨', label: 'Gesamt-XP', value: val(updated.xp.toLocaleString('de-DE')) },
        ...(earned.length ? [{ icon: '🎭', label: 'Neue Rolle', value: earned.map((id) => `<@&${id}>`).join(' ') }] : []),
      ],
    });
    await channel.send(payload(c, { mentions: [message.author.id] })).catch(() => {});
  },
};
