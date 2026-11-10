const { SlashCommandBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');
const db = require('../db');
const { byId, parseItems, offerLines } = require('../items');
const { card, payload, updatePayload, notice, button, ButtonStyle } = require('../ui');

const EXPIRE_MS = 15 * 60_000;
const isLive = (t) => t.status === 'open' || t.status === 'pending';

// ---------- Eingabefenster (Modal) für ein Angebot ----------
function offerModal(customId, title, prefill = null) {
  const items = new TextInputBuilder()
    .setCustomId('items')
    .setLabel('Items (eins pro Zeile, z. B. Diamant x2)')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(400)
    .setPlaceholder('Diamant x2\nPokal');
  const coins = new TextInputBuilder()
    .setCustomId('coins')
    .setLabel('Coins (optional)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(10)
    .setPlaceholder('0');

  if (prefill) {
    const text = Object.entries(prefill.items ?? {}).map(([id, qty]) => `${byId.get(id)?.name ?? id} x${qty}`).join('\n');
    if (text) items.setValue(text);
    if (prefill.coins) coins.setValue(String(prefill.coins));
  }
  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title.slice(0, 45))
    .addComponents(new ActionRowBuilder().addComponents(items), new ActionRowBuilder().addComponents(coins));
}

// Liest und prüft ein Angebot aus dem Modal (Besitz wird geprüft)
function readOffer(interaction, userId) {
  const { items, unknown } = parseItems(interaction.fields.getTextInputValue('items'));
  const coinsRaw = interaction.fields.getTextInputValue('coins').replace(/[.\s]/g, '');
  const coins = coinsRaw ? Number.parseInt(coinsRaw, 10) : 0;

  if (unknown.length) return { error: `Diese Items kenne ich nicht: ${unknown.map((u) => `\`${u}\``).join(', ')}` };
  if (!Number.isFinite(coins) || coins < 0 || coins > 1_000_000_000) return { error: 'Ungültiger Coin-Betrag.' };
  if (!coins && !Object.keys(items).length) return { error: 'Dein Angebot ist leer.' };
  for (const [id, qty] of Object.entries(items)) {
    if (db.itemQty(interaction.guildId, userId, id) < qty) return { error: `Du hast nicht genug **${byId.get(id).name}** (nötig: ${qty}).` };
  }
  if (coins > db.getUser(interaction.guildId, userId).coins) return { error: 'Du hast nicht genug Coins im Portemonnaie (Bank-Coins zählen nicht).' };
  return { offer: { coins, items } };
}

// ---------- Karte ----------
const TITLES = { open: 'Trade-Anfrage', pending: 'Trade-Angebot', done: 'Trade abgeschlossen', cancelled: 'Trade abgebrochen', expired: 'Trade abgelaufen', failed: 'Trade fehlgeschlagen' };
const ICONS = { open: '🤝', pending: '🤝', done: '✅', cancelled: '🚫', expired: '⌛', failed: '⚠️' };

function tradeCard(t, note = null) {
  const status = t.status;
  const descriptions = {
    open: `<@${t.a_id}> möchte mit <@${t.b_id}> tauschen. <@${t.b_id}>, trage dein Angebot ein!`,
    pending: `<@${t.b_id}> hat ein Angebot gemacht. <@${t.a_id}>, nimmst du an?`,
    done: 'Beide Seiten haben ihre Sachen erhalten. 🎉',
    cancelled: 'Der Trade wurde abgelehnt oder abgebrochen.',
    expired: 'Der Trade war länger als 15 Minuten offen.',
    failed: note ?? 'Der Tausch konnte nicht durchgeführt werden.',
  };
  const body =
    `📤 **<@${t.a_id}> gibt:**\n${offerLines(t.a_offer)}\n\n` +
    `📥 **<@${t.b_id}> gibt:**\n${t.b_offer ? offerLines(t.b_offer) : '⏳ noch kein Angebot'}`;

  const rows = [];
  if (status === 'open') {
    rows.push([button(`trade:offer:${t.id}`, 'Angebot abgeben', '📝', ButtonStyle.Primary), button(`trade:cancel:${t.id}`, 'Ablehnen', '❌', ButtonStyle.Danger)]);
  } else if (status === 'pending') {
    rows.push([
      button(`trade:accept:${t.id}`, 'Annehmen', '✅', ButtonStyle.Success),
      button(`trade:offer:${t.id}`, 'Angebot ändern', '📝'),
      button(`trade:cancel:${t.id}`, 'Ablehnen', '❌', ButtonStyle.Danger),
    ]);
  }
  return card({ icon: ICONS[status], title: `${TITLES[status]} #${t.id}`, description: descriptions[status], body, rows, footer: isLive(t) ? 'Gültig für 15 Minuten · Nur die Beteiligten können klicken' : undefined });
}

function failReason(err) {
  const m = String(err?.message ?? err);
  let x;
  if ((x = m.match(/^COINS:(\d+)$/))) return `<@${x[1]}> hat nicht mehr genug Coins.`;
  if ((x = m.match(/^ITEM:(\d+):(\w+)$/))) return `<@${x[1]}> hat **${byId.get(x[2])?.name ?? x[2]}** nicht mehr.`;
  return 'Beim Tausch ist ein Fehler aufgetreten.';
}

// ---------- Buttons ----------
async function tradeButton(interaction, action, idStr) {
  const t = db.getTrade(Number(idStr));
  if (!t || t.guild_id !== interaction.guildId) return interaction.reply(notice('❌', 'Trade nicht gefunden', 'Diesen Trade gibt es nicht mehr.'));
  if (!isLive(t)) return interaction.reply(notice('ℹ️', 'Trade beendet', 'Dieser Trade ist nicht mehr aktiv.'));

  const uid = interaction.user.id;
  const isA = uid === t.a_id;
  const isB = uid === t.b_id;
  if (!isA && !isB) return interaction.reply(notice('🔒', 'Nicht dein Trade', 'Nur die beiden Beteiligten können hier klicken.'));

  if (Date.now() - t.created > EXPIRE_MS) {
    db.setTradeStatus(t.id, 'expired');
    return interaction.update(updatePayload(tradeCard({ ...t, status: 'expired' })));
  }

  if (action === 'cancel') {
    db.setTradeStatus(t.id, 'cancelled');
    return interaction.update(updatePayload(tradeCard({ ...t, status: 'cancelled' })));
  }

  if (action === 'offer') {
    if (!isB) return interaction.reply(notice('📝', 'Nur für den Empfänger', `Nur <@${t.b_id}> kann ein Angebot abgeben.`));
    return interaction.showModal(offerModal(`trade:offer:${t.id}`, 'Dein Angebot', t.b_offer));
  }

  if (action === 'accept') {
    if (!isA) return interaction.reply(notice('✅', 'Nur der Anbieter', `Nur <@${t.a_id}> kann das Angebot annehmen.`));
    if (t.status !== 'pending' || !t.b_offer) return interaction.reply(notice('⏳', 'Noch kein Angebot', 'Warte, bis die andere Person ein Angebot abgegeben hat.'));
    try {
      const res = db.swapTrade(t.guild_id, t.a_id, t.a_offer, t.b_id, t.b_offer, t.id);
      if (!res.ok) return interaction.reply(notice('⚠️', 'Nicht möglich', res.error));
    } catch (e) {
      db.setTradeStatus(t.id, 'failed');
      return interaction.update(updatePayload(tradeCard({ ...t, status: 'failed' }, failReason(e))));
    }
    return interaction.update(updatePayload(tradeCard({ ...t, status: 'done' })));
  }
}

// ---------- Modals ----------
async function tradeModal(interaction, kind, arg) {
  // kind "new": Anbieter hat das Fenster nach /trade abgeschickt; arg = ID des Empfängers
  if (kind === 'new') {
    const read = readOffer(interaction, interaction.user.id);
    if (read.error) return interaction.reply(notice('❌', 'Angebot ungültig', read.error));
    const id = db.createTrade({ guildId: interaction.guildId, aId: interaction.user.id, bId: arg, aOffer: read.offer, channelId: interaction.channelId });
    const t = db.getTrade(id);
    await interaction.reply(payload(tradeCard(t), { mentions: [arg] }));
    const msg = await interaction.fetchReply();
    db.setTradeMessage(id, msg.id);
    return;
  }

  // kind "offer": Empfänger gibt sein Gegenangebot ab; arg = Trade-ID
  if (kind === 'offer') {
    const t = db.getTrade(Number(arg));
    if (!t || t.guild_id !== interaction.guildId || !isLive(t)) return interaction.reply(notice('ℹ️', 'Trade beendet', 'Dieser Trade ist nicht mehr aktiv.'));
    if (interaction.user.id !== t.b_id) return interaction.reply(notice('🔒', 'Nicht dein Trade', 'Nur der Empfänger kann ein Angebot abgeben.'));
    if (Date.now() - t.created > EXPIRE_MS) {
      db.setTradeStatus(t.id, 'expired');
      return interaction.reply(notice('⌛', 'Abgelaufen', 'Dieser Trade ist abgelaufen.'));
    }
    const read = readOffer(interaction, interaction.user.id);
    if (read.error) return interaction.reply(notice('❌', 'Angebot ungültig', read.error));
    db.setBOffer(t.id, read.offer);
    return interaction.update(updatePayload(tradeCard(db.getTrade(t.id))));
  }
}

module.exports = {
  buttons: { trade: tradeButton },
  modals: { trade: tradeModal },

  commands: [
    {
      module: 'economy',
      data: new SlashCommandBuilder()
        .setName('trade')
        .setDescription('Tausche Items und Coins mit einem anderen Member')
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Mit wem?').setRequired(true)),
      async execute(interaction) {
        const target = interaction.options.getUser('user');
        if (target.bot || target.id === interaction.user.id) {
          return interaction.reply(notice('🤝', 'Nicht möglich', 'Such dir einen anderen Member zum Tauschen.'));
        }
        await interaction.showModal(offerModal(`trade:new:${target.id}`, `Dein Angebot an ${target.displayName ?? target.username}`));
      },
    },
  ],
};
