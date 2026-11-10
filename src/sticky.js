const db = require('./db');
const { card, payload } = require('./ui');

const timers = new Map();

// Hält die Sticky-Nachricht ganz unten: nach neuen Nachrichten wird sie neu gepostet (gebündelt alle 4 s)
function handle(message) {
  const s = db.getSticky(message.guild.id, message.channelId);
  if (!s) return;
  clearTimeout(timers.get(message.channelId));
  timers.set(
    message.channelId,
    setTimeout(async () => {
      timers.delete(message.channelId);
      try {
        const cur = db.getSticky(message.guild.id, message.channelId);
        if (!cur) return;
        if (cur.last_id) await message.channel.messages.delete(cur.last_id).catch(() => {});
        const sent = await message.channel.send(payload(card({ icon: '📌', title: cur.title || 'Wichtig', description: cur.text }), { mentions: [] }));
        db.setStickyLast(message.guild.id, message.channelId, sent.id);
      } catch {
        /* keine Rechte im Kanal */
      }
    }, 4000)
  );
}

module.exports = { handle };
