const db = require('./db');
const { card, payload } = require('./ui');

// Schreibt einen Eintrag in den Mod-Log-Kanal (im Dashboard oder mit /setlogs einstellbar)
async function log(guild, { icon = '🛡️', title, mod, target, reason, extra = [] }) {
  try {
    const id = db.getSettings(guild.id).log_channel;
    const channel = id && (guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null)));
    if (!channel?.isTextBased()) return;
    const fields = [];
    if (mod) fields.push({ icon: '🛡️', label: 'Moderator', value: `<@${mod}>` });
    if (target) fields.push({ icon: '👤', label: 'Betroffen', value: `<@${target}>` });
    if (reason) fields.push({ icon: '📝', label: 'Grund', value: reason });
    await channel.send(payload(card({ icon, title, fields: [...fields, ...extra], footer: new Date().toLocaleString('de-DE') }))).catch(() => {});
  } catch {
    /* Logging darf nie Commands zerstören */
  }
}

module.exports = { log };
