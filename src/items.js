// Item-Katalog, Seltenheiten und Helfer für Inventar, Shop, Crates und Trades

const RARITY = {
  common: { label: 'Gewöhnlich', emoji: '⚪', weight: 55, order: 0 },
  uncommon: { label: 'Ungewöhnlich', emoji: '🟢', weight: 28, order: 1 },
  rare: { label: 'Selten', emoji: '🔵', weight: 12, order: 2 },
  epic: { label: 'Episch', emoji: '🟣', weight: 4, order: 3 },
  legendary: { label: 'Legendär', emoji: '🟠', weight: 0.9, order: 4 },
  mythic: { label: 'Mythisch', emoji: '🔴', weight: 0.1, order: 5 },
};

// value = Marktwert (zählt im Inventarwert), buy = Shop-Preis (nur wenn kaufbar), fish = kann geangelt werden
const ITEMS = [
  { id: 'boot', name: 'Alter Stiefel', emoji: '🥾', rarity: 'common', value: 5, fish: true },
  { id: 'scrap', name: 'Schrott', emoji: '🔩', rarity: 'common', value: 8, fish: true },
  { id: 'fish', name: 'Fisch', emoji: '🐟', rarity: 'common', value: 20, fish: true },
  { id: 'cookie', name: 'Keks', emoji: '🍪', rarity: 'common', value: 15, buy: 60 },
  { id: 'clover', name: 'Glücksklee', emoji: '🍀', rarity: 'common', value: 25, buy: 120 },
  { id: 'tropic', name: 'Tropenfisch', emoji: '🐠', rarity: 'uncommon', value: 70, fish: true },
  { id: 'silver', name: 'Silbermünze', emoji: '🥈', rarity: 'uncommon', value: 90 },
  { id: 'nazar', name: 'Nazar-Amulett', emoji: '🧿', rarity: 'uncommon', value: 120 },
  { id: 'controller', name: 'Controller', emoji: '🎮', rarity: 'uncommon', value: 150, buy: 700 },
  { id: 'pearl', name: 'Perle', emoji: '🦪', rarity: 'rare', value: 650, fish: true },
  { id: 'diamond', name: 'Diamant', emoji: '💎', rarity: 'rare', value: 500, buy: 1800 },
  { id: 'trophy', name: 'Pokal', emoji: '🏆', rarity: 'rare', value: 600, buy: 2200 },
  { id: 'crystal', name: 'Kristallkugel', emoji: '🔮', rarity: 'rare', value: 550 },
  { id: 'chest', name: 'Schatztruhe', emoji: '🧰', rarity: 'epic', value: 3800, fish: true },
  { id: 'crown', name: 'Krone', emoji: '👑', rarity: 'epic', value: 3000, buy: 12000 },
  { id: 'dragon', name: 'Drachenei', emoji: '🐉', rarity: 'epic', value: 3500 },
  { id: 'rocket', name: 'Rakete', emoji: '🚀', rarity: 'epic', value: 3200, buy: 14000 },
  { id: 'unicorn', name: 'Einhorn', emoji: '🦄', rarity: 'legendary', value: 20000 },
  { id: 'phoenix', name: 'Phönixfeder', emoji: '🪶', rarity: 'legendary', value: 22000 },
  { id: 'galaxy', name: 'Galaxie', emoji: '🌌', rarity: 'legendary', value: 25000 },
  { id: 'banana', name: 'Goldene Banane', emoji: '🍌', rarity: 'mythic', value: 150000 },
  { id: 'hole', name: 'Schwarzes Loch', emoji: '🕳️', rarity: 'mythic', value: 250000 },
];

const byId = new Map(ITEMS.map((i) => [i.id, i]));

// "Glücksklee" -> "glucksklee" (ohne Akzente/Sonderzeichen), für tolerantes Suchen
const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, '')
    .trim();

function findItem(text) {
  const n = norm(text);
  if (!n) return null;
  return (
    ITEMS.find((i) => i.id === n || norm(i.name) === n) ??
    ITEMS.find((i) => norm(i.name).startsWith(n)) ??
    ITEMS.find((i) => norm(i.name).includes(n)) ??
    null
  );
}

// "Diamant x2, 3x Pokal\nFisch" -> { items: { diamond: 2, trophy: 3, fish: 1 }, unknown: [...] }
function parseItems(text) {
  const items = {};
  const unknown = [];
  for (let raw of String(text ?? '').split(/[\n,;]+/)) {
    raw = raw.trim();
    if (!raw) continue;
    let qty = 1;
    let name = raw;
    let m;
    if ((m = raw.match(/^(\d+)\s*[x×*]?\s*(.+)$/i))) {
      qty = Number(m[1]);
      name = m[2];
    } else if ((m = raw.match(/^(.+?)\s*[x×*]\s*(\d+)$/i))) {
      name = m[1];
      qty = Number(m[2]);
    }
    const it = findItem(name);
    if (!it || qty < 1 || qty > 1_000_000) {
      unknown.push(raw);
      continue;
    }
    items[it.id] = (items[it.id] ?? 0) + qty;
  }
  return { items, unknown };
}

// Zufälliges Item aus einem Pool: erst Seltenheit nach Gewicht, dann Item
function roll(pool = ITEMS) {
  const rarities = [...new Set(pool.map((i) => i.rarity))];
  const total = rarities.reduce((a, r) => a + RARITY[r].weight, 0);
  let x = Math.random() * total;
  let chosen = rarities[rarities.length - 1];
  for (const r of rarities) {
    x -= RARITY[r].weight;
    if (x <= 0) {
      chosen = r;
      break;
    }
  }
  const list = pool.filter((i) => i.rarity === chosen);
  return list[Math.floor(Math.random() * list.length)];
}

const fmtItem = (it, qty) => `${it.emoji} **${it.name}**${qty != null ? ` ×${Number(qty).toLocaleString('de-DE')}` : ''}`;

// Inventar-Zeilen [{item_id, qty}] -> [{item, qty}] sortiert: selten zuerst, dann wertvoll
function sortedInventory(rows) {
  return rows
    .map((r) => ({ item: byId.get(r.item_id), qty: r.qty }))
    .filter((r) => r.item)
    .sort((a, b) => RARITY[b.item.rarity].order - RARITY[a.item.rarity].order || b.item.value - a.item.value);
}

const invValue = (rows) => rows.reduce((sum, r) => sum + (byId.get(r.item_id)?.value ?? 0) * r.qty, 0);

// Autocomplete-Auswahl (max. 25) aus einer Item-Liste
function itemChoices(items, focused = '') {
  const n = norm(focused);
  return items
    .filter((i) => !n || norm(i.name).includes(n) || i.id.includes(n))
    .slice(0, 25)
    .map((i) => ({ name: `${i.emoji} ${i.name}`, value: i.id }));
}

// Angebot { coins, items: {id: qty} } -> mehrzeiliger Text
function offerLines(offer) {
  const lines = [];
  if (offer?.coins > 0) lines.push(`🪙 **${Number(offer.coins).toLocaleString('de-DE')}** Coins`);
  for (const [id, qty] of Object.entries(offer?.items ?? {})) {
    const it = byId.get(id);
    if (it) lines.push(fmtItem(it, qty));
  }
  return lines.join('\n') || '–';
}

module.exports = { RARITY, ITEMS, byId, norm, findItem, parseItems, roll, fmtItem, sortedInventory, invValue, itemChoices, offerLines };
