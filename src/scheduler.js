const db = require('./db');
const { card, payload, updatePayload, button, val, ButtonStyle } = require('./ui');

// ---------- Giveaway-Darstellung ----------
function giveawayCard(g, entryCount, { ended = false, winners = [] } = {}) {
  const endTs = Math.floor(g.ends / 1000);
  return card({
    icon: '🎉',
    title: ended ? `Giveaway beendet: ${g.prize}` : `Giveaway: ${g.prize}`,
    description: ended
      ? winners.length
        ? `Gewonnen haben: ${winners.map((id) => `<@${id}>`).join(', ')}`
        : 'Leider gab es keine Teilnehmer.'
      : 'Klicke auf den Button, um teilzunehmen. Ein zweiter Klick zieht deine Teilnahme zurück.',
    fields: [
      { icon: '🏆', label: 'Gewinner', value: val(g.winners) },
      { icon: '👥', label: 'Teilnehmer', value: val(entryCount) },
      { icon: '⏰', label: ended ? 'Beendet' : 'Endet', value: `<t:${endTs}:R>` },
      { icon: '👤', label: 'Gestartet von', value: `<@${g.host_id}>` },
    ],
    rows: ended ? [] : [[button('gw:join', 'Teilnehmen', '🎉', ButtonStyle.Success)]],
    footer: `Giveaway #${g.id}`,
  });
}

function pickWinners(ids, count) {
  const pool = [...ids];
  const out = [];
  while (out.length < count && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out;
}

async function endGiveaway(client, g, { reroll = false } = {}) {
  const ids = db.entries(g.id);
  const winners = pickWinners(ids, g.winners);
  if (!reroll) db.markGiveawayEnded(g.id);

  const channel = await client.channels.fetch(g.channel_id).catch(() => null);
  if (!channel) return winners;
  const msg = g.message_id ? await channel.messages.fetch(g.message_id).catch(() => null) : null;
  if (msg && !reroll) await msg.edit(updatePayload(giveawayCard(g, ids.length, { ended: true, winners }))).catch(() => {});

  await channel
    .send(
      payload(
        card({
          icon: '🏆',
          title: reroll ? 'Neue Gewinner' : 'Giveaway vorbei',
          description: winners.length ? `${winners.map((id) => `<@${id}>`).join(', ')} – herzlichen Glückwunsch zu **${g.prize}**!` : `Für **${g.prize}** gab es keine Teilnehmer.`,
        }),
        { mentions: winners }
      )
    )
    .catch(() => {});
  return winners;
}

async function tick(client) {
  for (const g of db.dueGiveaways()) await endGiveaway(client, g).catch((e) => console.error('Giveaway-Fehler:', e));

  for (const r of db.dueReminders()) {
    db.deleteReminder(r.id);
    const channel = await client.channels.fetch(r.channel_id).catch(() => null);
    const c = card({ icon: '⏰', title: 'Erinnerung', description: `<@${r.user_id}> ${r.text}` });
    if (channel?.send) await channel.send(payload(c, { mentions: [r.user_id] })).catch(() => {});
  }
}

function start(client) {
  setInterval(() => tick(client).catch((e) => console.error('Scheduler-Fehler:', e)), 15_000);
}

module.exports = { start, endGiveaway, giveawayCard, pickWinners };
