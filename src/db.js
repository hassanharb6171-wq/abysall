// Eingebautes SQLite von Node (>= 22.13) – keine native Installation nötig
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

const db = new DatabaseSync(path.join(__dirname, '..', 'data.db'));
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  messages INTEGER NOT NULL DEFAULT 0,
  coins INTEGER NOT NULL DEFAULT 0,
  last_daily INTEGER NOT NULL DEFAULT 0,
  last_msg INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS settings (
  guild_id TEXT PRIMARY KEY,
  levelup_enabled INTEGER NOT NULL DEFAULT 1,
  levelup_channel TEXT,
  xp_min INTEGER NOT NULL DEFAULT 15,
  xp_max INTEGER NOT NULL DEFAULT 25,
  xp_cooldown INTEGER NOT NULL DEFAULT 60,
  welcome_enabled INTEGER NOT NULL DEFAULT 0,
  welcome_channel TEXT,
  welcome_text TEXT NOT NULL DEFAULT 'Willkommen {user} auf **{server}**! Du bist Mitglied Nr. {count}.'
);
CREATE TABLE IF NOT EXISTS level_roles (
  guild_id TEXT NOT NULL,
  level INTEGER NOT NULL,
  role_id TEXT NOT NULL,
  PRIMARY KEY (guild_id, level)
);
CREATE TABLE IF NOT EXISTS daily_stats (
  guild_id TEXT NOT NULL,
  day TEXT NOT NULL,
  messages INTEGER NOT NULL DEFAULT 0,
  xp INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, day)
);
CREATE TABLE IF NOT EXISTS warnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  mod_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS giveaways (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT,
  prize TEXT NOT NULL,
  winners INTEGER NOT NULL DEFAULT 1,
  ends INTEGER NOT NULL,
  host_id TEXT NOT NULL,
  ended INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS giveaway_entries (
  giveaway_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (giveaway_id, user_id)
);
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  text TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS polls (
  message_id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  question TEXT NOT NULL,
  options TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS poll_votes (
  message_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  option INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id)
);
CREATE TABLE IF NOT EXISTS inventory (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, item_id)
);
CREATE TABLE IF NOT EXISTS trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  a_id TEXT NOT NULL,
  b_id TEXT NOT NULL,
  a_offer TEXT NOT NULL,
  b_offer TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  channel_id TEXT,
  message_id TEXT,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS afk (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  since INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS action_counts (
  guild_id TEXT NOT NULL,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  action TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, from_id, to_id, action)
);
`);

// ---- Migration: neue Spalten für bestehende Datenbanken (v1 -> v2) ----
function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
}
ensureColumn('daily_stats', 'commands', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('daily_stats', 'buttons', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('daily_stats', 'modals', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('daily_stats', 'ai', 'INTEGER NOT NULL DEFAULT 0');
db.exec(`
CREATE TABLE IF NOT EXISTS feature_config (
  guild_id TEXT NOT NULL,
  feature TEXT NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (guild_id, feature)
);
CREATE TABLE IF NOT EXISTS support_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  staff_id TEXT,
  joined INTEGER NOT NULL,
  accepted INTEGER,
  ended INTEGER,
  status TEXT NOT NULL DEFAULT 'waiting',
  temp_channel TEXT,
  message_id TEXT,
  channel_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_support_guild ON support_sessions (guild_id, status);
CREATE TABLE IF NOT EXISTS sticky (
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  last_id TEXT,
  PRIMARY KEY (guild_id, channel_id)
);
`);
ensureColumn('users', 'last_work', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'last_rob', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('settings', 'm_leveling', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('settings', 'm_economy', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('settings', 'm_fun', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('settings', 'm_music', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('settings', 'autorole', 'TEXT');
ensureColumn('settings', 'levelup_text', "TEXT NOT NULL DEFAULT '🎉 {user} ist jetzt **Level {level}**. Weiter so!'");
ensureColumn('settings', 'music_volume', 'INTEGER NOT NULL DEFAULT 100');
// Einmalig: bisherigen Standardwert 50 auf 100 anheben (spätere eigene Einstellungen bleiben erhalten)
if (db.prepare('PRAGMA user_version').get().user_version < 2) {
  db.exec('UPDATE settings SET music_volume = 100 WHERE music_volume = 50; PRAGMA user_version = 2;');
}

ensureColumn('users', 'bank', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'last_weekly', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'last_fish', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('settings', 'xp_boost_until', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('settings', 'xp_boost_mult', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('settings', 'log_channel', 'TEXT');

const SETTING_KEYS = [
  'levelup_enabled', 'levelup_channel', 'levelup_text', 'xp_min', 'xp_max', 'xp_cooldown',
  'welcome_enabled', 'welcome_channel', 'welcome_text', 'autorole',
  'm_leveling', 'm_economy', 'm_fun', 'm_music', 'music_volume', 'log_channel',
];

// ---------------- Einstellungen ----------------
function getSettings(guildId) {
  // Lautstärke explizit setzen, weil bestehende Datenbanken in der Spalte noch den alten Standardwert 50 haben
  db.prepare('INSERT OR IGNORE INTO settings (guild_id, music_volume) VALUES (?, 100)').run(guildId);
  return db.prepare('SELECT * FROM settings WHERE guild_id = ?').get(guildId);
}

function setSettings(guildId, patch) {
  getSettings(guildId);
  for (const key of SETTING_KEYS) {
    if (patch[key] === undefined) continue;
    db.prepare(`UPDATE settings SET ${key} = ? WHERE guild_id = ?`).run(patch[key], guildId);
  }
  return getSettings(guildId);
}

// ---------------- User / XP / Coins ----------------
function getUser(guildId, userId) {
  db.prepare('INSERT OR IGNORE INTO users (guild_id, user_id) VALUES (?, ?)').run(guildId, userId);
  return db.prepare('SELECT * FROM users WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
}

function addXp(guildId, userId, amount, countMessage = false) {
  getUser(guildId, userId);
  db.prepare(
    `UPDATE users SET xp = MAX(0, xp + ?), messages = messages + ?, last_msg = CASE WHEN ? THEN ? ELSE last_msg END
     WHERE guild_id = ? AND user_id = ?`
  ).run(amount, countMessage ? 1 : 0, countMessage ? 1 : 0, Date.now(), guildId, userId);
  return getUser(guildId, userId);
}

function setXp(guildId, userId, xp) {
  getUser(guildId, userId);
  db.prepare('UPDATE users SET xp = ? WHERE guild_id = ? AND user_id = ?').run(Math.max(0, Math.floor(xp)), guildId, userId);
  return getUser(guildId, userId);
}

function addCoins(guildId, userId, amount) {
  getUser(guildId, userId);
  db.prepare('UPDATE users SET coins = MAX(0, coins + ?) WHERE guild_id = ? AND user_id = ?').run(amount, guildId, userId);
  return getUser(guildId, userId);
}

// Zieht Coins nur ab, wenn genug da sind. true = Abbuchung erfolgt.
function spendCoins(guildId, userId, amount) {
  getUser(guildId, userId);
  const res = db
    .prepare('UPDATE users SET coins = coins - ? WHERE guild_id = ? AND user_id = ? AND coins >= ?')
    .run(amount, guildId, userId, amount);
  return res.changes > 0;
}

function setCooldown(guildId, userId, column, ts = Date.now()) {
  if (!['last_daily', 'last_work', 'last_rob', 'last_weekly', 'last_fish'].includes(column)) throw new Error('Ungültige Spalte');
  getUser(guildId, userId);
  db.prepare(`UPDATE users SET ${column} = ? WHERE guild_id = ? AND user_id = ?`).run(ts, guildId, userId);
}

function resetUser(guildId, userId) {
  db.prepare('DELETE FROM users WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
}

function rankOf(guildId, xp) {
  return db.prepare('SELECT COUNT(*) + 1 AS rank FROM users WHERE guild_id = ? AND xp > ?').get(guildId, xp).rank;
}

function top(guildId, limit = 10, offset = 0, by = 'xp') {
  const col = ({ coins: 'coins', messages: 'messages' })[by] ?? 'xp';
  const lim = Math.max(1, Math.floor(Number(limit)) || 10);
  const off = Math.max(0, Math.floor(Number(offset)) || 0);
  return db
    .prepare(`SELECT * FROM users WHERE guild_id = ? ORDER BY ${col} DESC LIMIT ${lim} OFFSET ${off}`)
    .all(guildId);
}

function countUsers(guildId) {
  return db.prepare('SELECT COUNT(*) AS n FROM users WHERE guild_id = ?').get(guildId).n;
}

function guildStats(guildId) {
  return db
    .prepare(
      'SELECT COUNT(*) AS users, COALESCE(SUM(xp),0) AS xp, COALESCE(SUM(messages),0) AS messages, COALESCE(SUM(coins),0) AS coins FROM users WHERE guild_id = ?'
    )
    .get(guildId);
}

// ---------------- Level-Rollen ----------------
function levelRoles(guildId) {
  return db.prepare('SELECT level, role_id FROM level_roles WHERE guild_id = ? ORDER BY level').all(guildId);
}
function setLevelRole(guildId, level, roleId) {
  db.prepare('INSERT OR REPLACE INTO level_roles (guild_id, level, role_id) VALUES (?, ?, ?)').run(guildId, level, roleId);
}
function removeLevelRole(guildId, level) {
  db.prepare('DELETE FROM level_roles WHERE guild_id = ? AND level = ?').run(guildId, level);
}

// ---------------- Tagesstatistik ----------------
const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

function bumpDaily(guildId, messages, xp) {
  db.prepare(
    `INSERT INTO daily_stats (guild_id, day, messages, xp) VALUES (?, ?, ?, ?)
     ON CONFLICT(guild_id, day) DO UPDATE SET messages = messages + excluded.messages, xp = xp + excluded.xp`
  ).run(guildId, dayKey(), messages, xp);
}

// Nutzung zählen: kind = 'commands' | 'buttons' | 'modals' | 'ai'
const USAGE = new Set(['commands', 'buttons', 'modals', 'ai']);
function bumpUsage(guildId, kind) {
  if (!guildId || !USAGE.has(kind)) return;
  db.prepare(
    `INSERT INTO daily_stats (guild_id, day, ${kind}) VALUES (?, ?, 1)
     ON CONFLICT(guild_id, day) DO UPDATE SET ${kind} = ${kind} + 1`
  ).run(guildId, dayKey());
}

// Letzte N Tage, fehlende Tage mit 0 aufgefüllt
function getDaily(guildId, days = 14) {
  const rows = db
    .prepare('SELECT day, messages, xp, commands, buttons, modals, ai FROM daily_stats WHERE guild_id = ? ORDER BY day DESC LIMIT ?')
    .all(guildId, days);
  const map = new Map(rows.map((r) => [r.day, r]));
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = dayKey(new Date(Date.now() - i * 86400000));
    const r = map.get(day);
    out.push({ day, messages: r?.messages ?? 0, xp: r?.xp ?? 0, commands: r?.commands ?? 0, buttons: r?.buttons ?? 0, modals: r?.modals ?? 0, ai: r?.ai ?? 0 });
  }
  return out;
}

// ---------------- Verwarnungen ----------------
function addWarning(guildId, userId, modId, reason) {
  db.prepare('INSERT INTO warnings (guild_id, user_id, mod_id, reason, created) VALUES (?, ?, ?, ?, ?)').run(
    guildId, userId, modId, reason, Date.now()
  );
  return db.prepare('SELECT COUNT(*) AS n FROM warnings WHERE guild_id = ? AND user_id = ?').get(guildId, userId).n;
}
function listWarnings(guildId, userId = null, limit = 50) {
  const lim = Math.max(1, Math.floor(Number(limit)) || 50);
  return userId
    ? db.prepare(`SELECT * FROM warnings WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT ${lim}`).all(guildId, userId)
    : db.prepare(`SELECT * FROM warnings WHERE guild_id = ? ORDER BY id DESC LIMIT ${lim}`).all(guildId);
}
function deleteWarning(guildId, id) {
  return db.prepare('DELETE FROM warnings WHERE guild_id = ? AND id = ?').run(guildId, id).changes > 0;
}
function clearWarnings(guildId, userId) {
  return db.prepare('DELETE FROM warnings WHERE guild_id = ? AND user_id = ?').run(guildId, userId).changes;
}

// ---------------- Giveaways ----------------
function createGiveaway({ guildId, channelId, prize, winners, ends, hostId }) {
  const res = db
    .prepare('INSERT INTO giveaways (guild_id, channel_id, prize, winners, ends, host_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(guildId, channelId, prize, winners, ends, hostId);
  return Number(res.lastInsertRowid);
}
function setGiveawayMessage(id, messageId) {
  db.prepare('UPDATE giveaways SET message_id = ? WHERE id = ?').run(messageId, id);
}
function getGiveaway(id) {
  return db.prepare('SELECT * FROM giveaways WHERE id = ?').get(id);
}
function getGiveawayByMessage(messageId) {
  return db.prepare('SELECT * FROM giveaways WHERE message_id = ?').get(messageId);
}
function dueGiveaways(now = Date.now()) {
  return db.prepare('SELECT * FROM giveaways WHERE ended = 0 AND ends <= ? AND message_id IS NOT NULL').all(now);
}
function markGiveawayEnded(id) {
  db.prepare('UPDATE giveaways SET ended = 1 WHERE id = ?').run(id);
}
// true = jetzt eingetragen, false = Teilnahme zurückgezogen
function toggleEntry(giveawayId, userId) {
  const exists = db.prepare('SELECT 1 AS x FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?').get(giveawayId, userId);
  if (exists) {
    db.prepare('DELETE FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?').run(giveawayId, userId);
    return false;
  }
  db.prepare('INSERT INTO giveaway_entries (giveaway_id, user_id) VALUES (?, ?)').run(giveawayId, userId);
  return true;
}
function entries(giveawayId) {
  return db.prepare('SELECT user_id FROM giveaway_entries WHERE giveaway_id = ?').all(giveawayId).map((r) => r.user_id);
}

// ---------------- Erinnerungen ----------------
function addReminder(userId, channelId, text, at) {
  db.prepare('INSERT INTO reminders (user_id, channel_id, text, at) VALUES (?, ?, ?, ?)').run(userId, channelId, text, at);
}
function dueReminders(now = Date.now()) {
  return db.prepare('SELECT * FROM reminders WHERE at <= ?').all(now);
}
function deleteReminder(id) {
  db.prepare('DELETE FROM reminders WHERE id = ?').run(id);
}

// ---------------- Umfragen ----------------
function createPoll(messageId, guildId, question, options) {
  db.prepare('INSERT OR REPLACE INTO polls (message_id, guild_id, question, options) VALUES (?, ?, ?, ?)').run(
    messageId, guildId, question, JSON.stringify(options)
  );
}
function getPoll(messageId) {
  const row = db.prepare('SELECT * FROM polls WHERE message_id = ?').get(messageId);
  return row ? { ...row, options: JSON.parse(row.options) } : null;
}
function votePoll(messageId, userId, option) {
  db.prepare('INSERT OR REPLACE INTO poll_votes (message_id, user_id, option) VALUES (?, ?, ?)').run(messageId, userId, option);
}
function pollCounts(messageId, optionCount) {
  const counts = Array(optionCount).fill(0);
  for (const r of db.prepare('SELECT option, COUNT(*) AS n FROM poll_votes WHERE message_id = ? GROUP BY option').all(messageId)) {
    if (r.option < optionCount) counts[r.option] = r.n;
  }
  return counts;
}

// ---------------- Transaktionen ----------------
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* ignorieren */ }
    throw e;
  }
}

// ---------------- Bank ----------------
function deposit(guildId, userId, amount) {
  getUser(guildId, userId);
  return db
    .prepare('UPDATE users SET coins = coins - ?, bank = bank + ? WHERE guild_id = ? AND user_id = ? AND coins >= ?')
    .run(amount, amount, guildId, userId, amount).changes > 0;
}
function withdraw(guildId, userId, amount) {
  getUser(guildId, userId);
  return db
    .prepare('UPDATE users SET bank = bank - ?, coins = coins + ? WHERE guild_id = ? AND user_id = ? AND bank >= ?')
    .run(amount, amount, guildId, userId, amount).changes > 0;
}

// ---------------- Inventar ----------------
function getInventory(guildId, userId) {
  return db.prepare('SELECT item_id, qty FROM inventory WHERE guild_id = ? AND user_id = ? AND qty > 0').all(guildId, userId);
}
function itemQty(guildId, userId, itemId) {
  return db.prepare('SELECT qty FROM inventory WHERE guild_id = ? AND user_id = ? AND item_id = ?').get(guildId, userId, itemId)?.qty ?? 0;
}
function addItem(guildId, userId, itemId, qty = 1) {
  db.prepare(
    `INSERT INTO inventory (guild_id, user_id, item_id, qty) VALUES (?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id, item_id) DO UPDATE SET qty = qty + excluded.qty`
  ).run(guildId, userId, itemId, qty);
}
// true = abgezogen, false = nicht genug vorhanden
function removeItem(guildId, userId, itemId, qty = 1) {
  const ok = db
    .prepare('UPDATE inventory SET qty = qty - ? WHERE guild_id = ? AND user_id = ? AND item_id = ? AND qty >= ?')
    .run(qty, guildId, userId, itemId, qty).changes > 0;
  if (ok) db.prepare('DELETE FROM inventory WHERE guild_id = ? AND user_id = ? AND item_id = ? AND qty <= 0').run(guildId, userId, itemId);
  return ok;
}
function guildInventories(guildId) {
  return db.prepare('SELECT user_id, item_id, qty FROM inventory WHERE guild_id = ? AND qty > 0').all(guildId);
}

// ---------------- Trades ----------------
function createTrade({ guildId, aId, bId, aOffer, channelId }) {
  const r = db
    .prepare('INSERT INTO trades (guild_id, a_id, b_id, a_offer, channel_id, created) VALUES (?, ?, ?, ?, ?, ?)')
    .run(guildId, aId, bId, JSON.stringify(aOffer), channelId ?? null, Date.now());
  return Number(r.lastInsertRowid);
}
function getTrade(id) {
  const t = db.prepare('SELECT * FROM trades WHERE id = ?').get(id);
  return t ? { ...t, a_offer: JSON.parse(t.a_offer), b_offer: t.b_offer ? JSON.parse(t.b_offer) : null } : null;
}
function setTradeMessage(id, messageId) {
  db.prepare('UPDATE trades SET message_id = ? WHERE id = ?').run(messageId, id);
}
function setBOffer(id, offer) {
  return db.prepare("UPDATE trades SET b_offer = ?, status = 'pending' WHERE id = ? AND status IN ('open', 'pending')").run(JSON.stringify(offer), id).changes > 0;
}
function setTradeStatus(id, status) {
  db.prepare('UPDATE trades SET status = ? WHERE id = ?').run(status, id);
}
// Führt den Tausch atomar aus. Wirft bei fehlenden Coins/Items ("COINS:<uid>" / "ITEM:<uid>:<item>") und rollt alles zurück.
function swapTrade(guildId, aId, aOffer, bId, bOffer, tradeId) {
  return tx(() => {
    const st = db.prepare("UPDATE trades SET status = 'done' WHERE id = ? AND status = 'pending'").run(tradeId);
    if (st.changes === 0) return { ok: false, error: 'Der Trade ist nicht mehr offen.' };

    const give = (from, to, offer) => {
      const coins = Math.max(0, Math.floor(offer?.coins ?? 0));
      if (coins > 0) {
        const r = db.prepare('UPDATE users SET coins = coins - ? WHERE guild_id = ? AND user_id = ? AND coins >= ?').run(coins, guildId, from, coins);
        if (r.changes === 0) throw new Error(`COINS:${from}`);
        getUser(guildId, to);
        db.prepare('UPDATE users SET coins = coins + ? WHERE guild_id = ? AND user_id = ?').run(coins, guildId, to);
      }
      for (const [itemId, qty] of Object.entries(offer?.items ?? {})) {
        if (!removeItem(guildId, from, itemId, qty)) throw new Error(`ITEM:${from}:${itemId}`);
        addItem(guildId, to, itemId, qty);
      }
    };
    give(aId, bId, aOffer);
    give(bId, aId, bOffer);
    return { ok: true };
  });
}

// ---------------- AFK ----------------
function setAfk(guildId, userId, reason) {
  db.prepare('INSERT OR REPLACE INTO afk (guild_id, user_id, reason, since) VALUES (?, ?, ?, ?)').run(guildId, userId, reason, Date.now());
}
function getAfk(guildId, userId) {
  return db.prepare('SELECT reason, since FROM afk WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ?? null;
}
function clearAfk(guildId, userId) {
  return db.prepare('DELETE FROM afk WHERE guild_id = ? AND user_id = ?').run(guildId, userId).changes > 0;
}

// ---------------- Aktionen (/hug, /kiss, …) ----------------
function bumpAction(guildId, fromId, toId, action) {
  db.prepare(
    `INSERT INTO action_counts (guild_id, from_id, to_id, action, n) VALUES (?, ?, ?, ?, 1)
     ON CONFLICT(guild_id, from_id, to_id, action) DO UPDATE SET n = n + 1`
  ).run(guildId, fromId, toId, action);
  return db.prepare('SELECT n FROM action_counts WHERE guild_id = ? AND from_id = ? AND to_id = ? AND action = ?').get(guildId, fromId, toId, action).n;
}

// ---------------- Feature-Konfiguration (KI, Support, AutoMod …) ----------------
function getFeature(guildId, feature, defaults = {}) {
  const row = db.prepare('SELECT json FROM feature_config WHERE guild_id = ? AND feature = ?').get(guildId, feature);
  let saved = {};
  try { saved = row ? JSON.parse(row.json) : {}; } catch { /* kaputt → Defaults */ }
  return { ...defaults, ...saved };
}
function setFeature(guildId, feature, value) {
  db.prepare('INSERT OR REPLACE INTO feature_config (guild_id, feature, json) VALUES (?, ?, ?)').run(guildId, feature, JSON.stringify(value));
}

// ---------------- Support-Warteraum ----------------
function createSupport(guildId, userId) {
  return Number(db.prepare('INSERT INTO support_sessions (guild_id, user_id, joined) VALUES (?, ?, ?)').run(guildId, userId, Date.now()).lastInsertRowid);
}
const getSupport = (id) => db.prepare('SELECT * FROM support_sessions WHERE id = ?').get(id) ?? null;
function activeSupportByUser(guildId, userId) {
  return db.prepare("SELECT * FROM support_sessions WHERE guild_id = ? AND user_id = ? AND status IN ('waiting','active') ORDER BY id DESC").get(guildId, userId) ?? null;
}
function supportByTemp(channelId) {
  return db.prepare("SELECT * FROM support_sessions WHERE temp_channel = ? AND status = 'active'").get(channelId) ?? null;
}
function updateSupport(id, patch) {
  const keys = Object.keys(patch).filter((k) => ['staff_id', 'accepted', 'ended', 'status', 'temp_channel', 'message_id', 'channel_id'].includes(k));
  if (!keys.length) return;
  db.prepare(`UPDATE support_sessions SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => patch[k]), id);
}
function waitingSupport(guildId) {
  return db.prepare("SELECT * FROM support_sessions WHERE guild_id = ? AND status = 'waiting' ORDER BY joined").all(guildId);
}
function recentSupport(guildId, limit = 25) {
  return db.prepare('SELECT * FROM support_sessions WHERE guild_id = ? ORDER BY id DESC LIMIT ?').all(guildId, limit);
}
function supportStats(guildId) {
  const since = Date.now() - 7 * 86_400_000;
  const r = db.prepare(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN accepted IS NOT NULL THEN 1 ELSE 0 END) AS handled,
            AVG(CASE WHEN accepted IS NOT NULL THEN accepted - joined END) AS avg_wait
       FROM support_sessions WHERE guild_id = ? AND joined > ?`
  ).get(guildId, since);
  return { total: r.total ?? 0, handled: r.handled ?? 0, avgWaitMs: Math.round(r.avg_wait ?? 0), waiting: waitingSupport(guildId).length };
}

// ---------------- Sticky-Nachrichten ----------------
const getSticky = (guildId, channelId) => db.prepare('SELECT * FROM sticky WHERE guild_id = ? AND channel_id = ?').get(guildId, channelId) ?? null;
const listSticky = (guildId) => db.prepare('SELECT * FROM sticky WHERE guild_id = ?').all(guildId);
const setSticky = (guildId, channelId, title, text) =>
  db.prepare('INSERT INTO sticky (guild_id, channel_id, title, text) VALUES (?, ?, ?, ?) ON CONFLICT(guild_id, channel_id) DO UPDATE SET title = excluded.title, text = excluded.text').run(guildId, channelId, title, text);
const setStickyLast = (guildId, channelId, messageId) => db.prepare('UPDATE sticky SET last_id = ? WHERE guild_id = ? AND channel_id = ?').run(messageId, guildId, channelId);
const removeSticky = (guildId, channelId) => db.prepare('DELETE FROM sticky WHERE guild_id = ? AND channel_id = ?').run(guildId, channelId).changes > 0;

// ---------------- XP-Event ----------------
function setXpBoost(guildId, mult, until) {
  getSettings(guildId);
  db.prepare('UPDATE settings SET xp_boost_mult = ?, xp_boost_until = ? WHERE guild_id = ?').run(mult, until, guildId);
}

module.exports = {
  db, tx, getSettings, setSettings,
  deposit, withdraw,
  getInventory, itemQty, addItem, removeItem, guildInventories,
  createTrade, getTrade, setTradeMessage, setBOffer, setTradeStatus, swapTrade,
  setAfk, getAfk, clearAfk, bumpAction, setXpBoost, bumpUsage,
  getFeature, setFeature,
  createSupport, getSupport, activeSupportByUser, supportByTemp, updateSupport, waitingSupport, recentSupport, supportStats,
  getSticky, listSticky, setSticky, setStickyLast, removeSticky,
  getUser, addXp, setXp, addCoins, spendCoins, setCooldown, resetUser, rankOf, top, countUsers, guildStats,
  levelRoles, setLevelRole, removeLevelRole,
  bumpDaily, getDaily,
  addWarning, listWarnings, deleteWarning, clearWarnings,
  createGiveaway, setGiveawayMessage, getGiveaway, getGiveawayByMessage, dueGiveaways, markGiveawayEnded, toggleEntry, entries,
  addReminder, dueReminders, deleteReminder,
  createPoll, getPoll, votePoll, pollCounts,
};
