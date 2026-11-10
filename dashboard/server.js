const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const { ChannelType } = require('discord.js');
const config = require('../src/config');
const db = require('../src/db');
const music = require('../src/music');
const { progress } = require('../src/xp');
const { applyLevelRoles } = require('../src/levels');
const ai = require('../src/ai');
const support = require('../src/support');
const automod = require('../src/automod');

const API = 'https://discord.com/api/v10';
const ID = /^\d{15,25}$/;
const MUSIC_ACTIONS = ['toggle', 'pause', 'resume', 'skip', 'back', 'stop', 'shuffle', 'loop', 'volume', 'vol+', 'vol-'];

// Manage Guild (0x20) oder Administrator (0x8)
const canManage = (g) => g.owner || (BigInt(g.permissions) & 0x20n) !== 0n || (BigInt(g.permissions) & 0x8n) !== 0n;

module.exports = function startDashboard(client) {
  if (!config.clientId || !config.clientSecret) {
    console.warn('⚠️  CLIENT_ID/CLIENT_SECRET fehlen – Dashboard wird nicht gestartet.');
    return;
  }

  const app = express();
  const redirectUri = `${config.dashboardUrl}/callback`;
  const https = config.dashboardUrl.startsWith('https');

  app.disable('x-powered-by');
  if (https) app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use(express.json({ limit: '50kb' }));
  app.use(
    session({
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000, secure: https },
    })
  );

  // Fügt Nutzer nach der Autorisierung (Scope guilds.join) automatisch dem Community-Server hinzu
  let joinGuildId = null;
  async function joinServer(userId, accessToken) {
    if (!joinGuildId) {
      const inv = await client.fetchInvite(config.joinInvite);
      joinGuildId = inv.guild?.id;
    }
    if (!joinGuildId || !client.guilds.cache.has(joinGuildId)) throw new Error('Bot ist nicht auf dem Ziel-Server');
    const r = await fetch(`${API}/guilds/${joinGuildId}/members/${userId}`, {
      method: 'PUT',
      headers: { Authorization: `Bot ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ access_token: accessToken }),
    });
    if (!r.ok && r.status !== 204) throw new Error(`Discord antwortete ${r.status}`);
  }

  // ---------- Auth ----------
  // Bot hinzufügen: Wer den Bot per Autorisierung auf einen Server holt, wird automatisch auch dem Community-Server hinzugefügt
  app.get('/add', (req, res) => {
    const state = crypto.randomBytes(16).toString('hex');
    req.session.state = state;
    const params = {
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'bot applications.commands identify guilds guilds.join',
      permissions: '1374812499191',
      state,
    };
    const gid = String(req.query.guild_id ?? '');
    if (/^\d{15,25}$/.test(gid)) Object.assign(params, { guild_id: gid, disable_guild_select: 'true' });
    res.redirect(`https://discord.com/oauth2/authorize?${new URLSearchParams(params)}`);
  });

  app.get('/login', (req, res) => {
    const state = crypto.randomBytes(16).toString('hex');
    req.session.state = state;
    const url = new URL('https://discord.com/oauth2/authorize');
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'identify guilds guilds.join',
      state,
      prompt: 'none',
    }).toString();
    res.redirect(url.toString());
  });

  app.get('/callback', async (req, res) => {
    const { code, state } = req.query;
    if (!code || !state || state !== req.session.state) return res.status(400).send('Ungültige Anfrage. Bitte erneut einloggen.');
    delete req.session.state;
    try {
      const tokenRes = await fetch(`${API}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          grant_type: 'authorization_code',
          code: String(code),
          redirect_uri: redirectUri,
        }),
      });
      if (!tokenRes.ok) throw new Error('Token-Austausch fehlgeschlagen');
      const { access_token } = await tokenRes.json();
      const headers = { Authorization: `Bearer ${access_token}` };
      const [user, guilds] = await Promise.all([
        fetch(`${API}/users/@me`, { headers }).then((r) => r.json()),
        fetch(`${API}/users/@me/guilds`, { headers }).then((r) => r.json()),
      ]);
      joinServer(user.id, access_token).catch((e) => console.warn('[join] fehlgeschlagen:', e.message));
      req.session.user = { id: user.id, name: user.global_name || user.username, avatar: user.avatar };
      req.session.guilds = guilds.filter(canManage).map((g) => ({ id: g.id, name: g.name, icon: g.icon }));
      res.redirect('/');
    } catch (err) {
      console.error('OAuth-Fehler:', err);
      res.status(500).send('Login fehlgeschlagen.');
    }
  });

  app.get('/logout', (req, res) => req.session.destroy(() => res.redirect('/')));

  // ---------- Middleware ----------
  const requireAuth = (req, res, next) => (req.session.user ? next() : res.status(401).json({ error: 'Nicht eingeloggt' }));

  // Schreibende Requests müssen JSON sein (schützt vor Cross-Site-Formularen)
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method) && !req.is('application/json')) {
      return res.status(415).json({ error: 'Content-Type muss application/json sein' });
    }
    next();
  });

  const guildAccess = (req, res, next) => {
    const allowed = req.session.guilds?.some((g) => g.id === req.params.id);
    const guild = client.guilds.cache.get(req.params.id);
    if (!allowed) return res.status(403).json({ error: 'Keine Berechtigung für diesen Server' });
    if (!guild) return res.status(404).json({ error: 'Der Bot ist nicht auf diesem Server' });
    req.guild = guild;
    next();
  };

  const wrap = (fn) => (req, res) =>
    Promise.resolve(fn(req, res)).catch((e) => {
      console.error('API-Fehler:', e);
      res.status(500).json({ error: 'Interner Fehler' });
    });

  const invite = (guildId) => `${config.dashboardUrl}/add?guild_id=${guildId}`;

  const int = (v, min, max, fallback) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  // Nutzerdaten für Listen (aus Cache, sonst nachladen)
  async function who(id) {
    const user = await client.users.fetch(id).catch(() => null);
    return {
      name: user?.globalName || user?.username || 'Unbekannt',
      avatar: user?.displayAvatarURL({ size: 64, extension: 'png' }) ?? null,
    };
  }
  async function memberRow(guild, r) {
    const p = progress(r.xp);
    return { id: r.user_id, ...(await who(r.user_id)), xp: r.xp, level: p.level, messages: r.messages, coins: r.coins, warnings: db.listWarnings(guild.id, r.user_id, 100).length };
  }

  // ---------- API: Bot & Server ----------
  app.get('/api/me', requireAuth, (req, res) => {
    res.json({
      user: req.session.user,
      guilds: req.session.guilds.map((g) => ({ ...g, botIn: client.guilds.cache.has(g.id), invite: invite(g.id) })),
    });
  });

  app.get('/api/bot', requireAuth, (req, res) => {
    res.json({
      name: client.user.username,
      avatar: client.user.displayAvatarURL({ size: 128, extension: 'png' }),
      guilds: client.guilds.cache.size,
      users: client.guilds.cache.reduce((a, g) => a + g.memberCount, 0),
      ping: client.ws.ping,
      uptime: Math.floor(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1048576),
      commands: client.commands.size,
      music: { ready: music.isReady(), active: music.activeCount() },
    });
  });

  app.get('/api/guilds/:id', requireAuth, guildAccess, wrap(async (req, res) => {
    const g = req.guild;
    const topRows = db.top(g.id, 5);
    res.json({
      guild: { id: g.id, name: g.name, icon: g.iconURL({ size: 128, extension: 'png' }), members: g.memberCount, joined: g.members.me?.joinedTimestamp ?? null },
      settings: db.getSettings(g.id),
      stats: db.guildStats(g.id),
      daily: db.getDaily(g.id, 14),
      features: { ai: ai.getConfig(g.id).enabled, support: support.getConfig(g.id).enabled, automod: automod.getConfig(g.id).enabled, sticky: db.listSticky(g.id).length > 0, logs: !!db.getSettings(g.id).log_channel, welcome: !!db.getSettings(g.id).welcome_enabled },
      topMembers: await Promise.all(topRows.map((r) => memberRow(g, r))),
      levelRoles: db.levelRoles(g.id),
      channels: g.channels.cache
        .filter((c) => c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement)
        .map((c) => ({ id: c.id, name: c.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      voiceChannels: g.channels.cache
        .filter((c) => c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice)
        .map((c) => ({ id: c.id, name: c.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      categories: g.channels.cache.filter((c) => c.type === ChannelType.GuildCategory).map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name)),
      roles: g.roles.cache
        .filter((r) => r.id !== g.id && !r.managed)
        .map((r) => ({ id: r.id, name: r.name, color: r.hexColor, assignable: r.position < g.members.me.roles.highest.position }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    });
  }));

  app.put('/api/guilds/:id/settings', requireAuth, guildAccess, (req, res) => {
    const b = req.body ?? {};
    const current = db.getSettings(req.guild.id);
    const channelOk = (id) => (id && req.guild.channels.cache.has(id) ? id : null);
    const roleOk = (id) => (id && req.guild.roles.cache.has(id) ? id : null);
    const flag = (v, cur) => (v === undefined ? cur : v ? 1 : 0);
    const str = (v, cur, max) => (v === undefined ? cur : String(v).slice(0, max) || cur);

    const patch = {
      levelup_enabled: flag(b.levelup_enabled, current.levelup_enabled),
      levelup_channel: b.levelup_channel === undefined ? current.levelup_channel : channelOk(b.levelup_channel),
      levelup_text: str(b.levelup_text, current.levelup_text, 300),
      xp_min: int(b.xp_min, 1, 500, current.xp_min),
      xp_max: int(b.xp_max, 1, 500, current.xp_max),
      xp_cooldown: int(b.xp_cooldown, 0, 3600, current.xp_cooldown),
      welcome_enabled: flag(b.welcome_enabled, current.welcome_enabled),
      welcome_channel: b.welcome_channel === undefined ? current.welcome_channel : channelOk(b.welcome_channel),
      welcome_text: str(b.welcome_text, current.welcome_text, 500),
      log_channel: b.log_channel === undefined ? current.log_channel : channelOk(b.log_channel),
      autorole: b.autorole === undefined ? current.autorole : roleOk(b.autorole),
      m_leveling: flag(b.m_leveling, current.m_leveling),
      m_economy: flag(b.m_economy, current.m_economy),
      m_fun: flag(b.m_fun, current.m_fun),
      m_music: flag(b.m_music, current.m_music),
      music_volume: int(b.music_volume, 0, 100, current.music_volume),
    };
    res.json(db.setSettings(req.guild.id, patch));
  });

  // ---------- API: Level-Rollen ----------
  app.post('/api/guilds/:id/levelroles', requireAuth, guildAccess, (req, res) => {
    const level = Number.parseInt(req.body?.level, 10);
    const role = req.guild.roles.cache.get(String(req.body?.role_id));
    if (!Number.isFinite(level) || level < 1 || level > 500 || !role) return res.status(400).json({ error: 'Ungültiges Level oder ungültige Rolle' });
    if (role.position >= req.guild.members.me.roles.highest.position) return res.status(400).json({ error: 'Die Bot-Rolle muss über dieser Rolle stehen' });
    db.setLevelRole(req.guild.id, level, role.id);
    res.json(db.levelRoles(req.guild.id));
  });

  app.delete('/api/guilds/:id/levelroles/:level', requireAuth, guildAccess, (req, res) => {
    db.removeLevelRole(req.guild.id, Number.parseInt(req.params.level, 10));
    res.json(db.levelRoles(req.guild.id));
  });

  // ---------- API: Mitglieder ----------
  app.get('/api/guilds/:id/leaderboard', requireAuth, guildAccess, wrap(async (req, res) => {
    const by = req.query.by === 'coins' ? 'coins' : 'xp';
    const rows = db.top(req.guild.id, 50, 0, by);
    const list = await Promise.all(rows.map(async (r, i) => ({ rank: i + 1, ...(await memberRow(req.guild, r)) })));
    res.json(list);
  }));

  // Suche: Name/Nickname (Discord-Suche) oder Top 25
  app.get('/api/guilds/:id/members', requireAuth, guildAccess, wrap(async (req, res) => {
    const q = String(req.query.q ?? '').trim().slice(0, 32);
    let rows;
    if (q) {
      const found = ID.test(q)
        ? [await req.guild.members.fetch(q).catch(() => null)].filter(Boolean)
        : [...(await req.guild.members.search({ query: q, limit: 10 })).values()];
      rows = found.filter((m) => !m.user.bot).map((m) => db.getUser(req.guild.id, m.id));
    } else {
      rows = db.top(req.guild.id, 25);
    }
    res.json(await Promise.all(rows.map((r) => memberRow(req.guild, r))));
  }));

  const memberGuard = wrap(async (req, res, next) => {
    if (!ID.test(req.params.uid)) return res.status(400).json({ error: 'Ungültige Nutzer-ID' });
    const member = await req.guild.members.fetch(req.params.uid).catch(() => null);
    if (!member || member.user.bot) return res.status(404).json({ error: 'Member nicht gefunden' });
    req.member = member;
    next();
  });

  // XP/Coins ändern: { mode: 'add' | 'remove' | 'set', amount }
  const adjust = (kind) =>
    wrap(async (req, res) => {
      const { mode } = req.body ?? {};
      const amount = int(req.body?.amount, 0, 10_000_000, NaN);
      if (!['add', 'remove', 'set'].includes(mode) || Number.isNaN(amount)) return res.status(400).json({ error: 'Ungültige Eingabe' });
      const g = req.guild.id;
      const uid = req.member.id;
      let row;
      if (kind === 'xp') {
        row = mode === 'set' ? db.setXp(g, uid, amount) : db.addXp(g, uid, mode === 'add' ? amount : -amount);
        await applyLevelRoles(req.guild, req.member, progress(row.xp).level);
      } else {
        const cur = db.getUser(g, uid).coins;
        row = db.addCoins(g, uid, mode === 'set' ? amount - cur : mode === 'add' ? amount : -amount);
      }
      res.json(await memberRow(req.guild, row));
    });

  app.post('/api/guilds/:id/members/:uid/xp', requireAuth, guildAccess, memberGuard, adjust('xp'));
  app.post('/api/guilds/:id/members/:uid/coins', requireAuth, guildAccess, memberGuard, adjust('coins'));
  app.post('/api/guilds/:id/members/:uid/reset', requireAuth, guildAccess, memberGuard, wrap(async (req, res) => {
    db.resetUser(req.guild.id, req.member.id);
    res.json(await memberRow(req.guild, db.getUser(req.guild.id, req.member.id)));
  }));

  // ---------- API: Verwarnungen ----------
  app.get('/api/guilds/:id/warnings', requireAuth, guildAccess, wrap(async (req, res) => {
    const rows = db.listWarnings(req.guild.id, null, 50);
    res.json(
      await Promise.all(
        rows.map(async (w) => ({ id: w.id, reason: w.reason, created: w.created, user: { id: w.user_id, ...(await who(w.user_id)) }, mod: { id: w.mod_id, ...(await who(w.mod_id)) } }))
      )
    );
  }));

  app.delete('/api/guilds/:id/warnings/:wid', requireAuth, guildAccess, (req, res) => {
    const ok = db.deleteWarning(req.guild.id, int(req.params.wid, 1, Number.MAX_SAFE_INTEGER, 0));
    res.status(ok ? 200 : 404).json({ ok });
  });

  // ---------- API: Status & Statistik ----------
  app.get('/api/status', requireAuth, (req, res) => {
    res.json({ aiKey: !!config.ai.key, aiModel: config.ai.model, messageContent: config.messageContent, joinInvite: config.joinInvite, dashboardUrl: config.dashboardUrl });
  });

  app.get('/api/guilds/:id/stats', requireAuth, guildAccess, (req, res) => {
    const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
    const daily = db.getDaily(req.guild.id, days);
    const sum = (k) => daily.reduce((a, d) => a + d[k], 0);
    res.json({ days, daily, totals: { messages: sum('messages'), commands: sum('commands'), buttons: sum('buttons'), modals: sum('modals'), ai: sum('ai'), xp: sum('xp') } });
  });

  // Gemeinsame Prüfer für Kanäle/Rollen
  const pickers = (guild) => ({
    text: (id) => { const c = id && guild.channels.cache.get(String(id)); return c && (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement) ? c.id : null; },
    voice: (id) => { const c = id && guild.channels.cache.get(String(id)); return c && (c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice) ? c.id : null; },
    category: (id) => { const c = id && guild.channels.cache.get(String(id)); return c?.type === ChannelType.GuildCategory ? c.id : null; },
    role: (id) => (id && guild.roles.cache.has(String(id)) && String(id) !== guild.id ? String(id) : null),
  });
  const txt = (v, max) => String(v ?? '').slice(0, max);

  // ---------- API: KI-Support ----------
  app.get('/api/guilds/:id/ai', requireAuth, guildAccess, (req, res) => {
    res.json({ config: ai.getConfig(req.guild.id), aiKey: !!config.ai.key, messageContent: config.messageContent, model: config.ai.model, provider: config.ai.label, usage: db.getDaily(req.guild.id, 30).reduce((a, d) => a + d.ai, 0) });
  });

  app.put('/api/guilds/:id/ai', requireAuth, guildAccess, (req, res) => {
    const b = req.body ?? {};
    const pk = pickers(req.guild);
    const cur = ai.getConfig(req.guild.id);
    const next = {
      enabled: b.enabled === undefined ? cur.enabled : !!b.enabled,
      channels: Array.isArray(b.channels) ? b.channels.map(pk.text).filter(Boolean).slice(0, 10) : cur.channels,
      mention: b.mention === undefined ? cur.mention : !!b.mention,
      name: b.name === undefined ? cur.name : txt(b.name, 40) || cur.name,
      instructions: b.instructions === undefined ? cur.instructions : txt(b.instructions, 1500),
      knowledge: b.knowledge === undefined ? cur.knowledge : txt(b.knowledge, 8000),
      language: b.language === undefined ? cur.language : txt(b.language, 30) || cur.language,
      staffRole: b.staffRole === undefined ? cur.staffRole : pk.role(b.staffRole),
      escalate: b.escalate === undefined ? cur.escalate : !!b.escalate,
      cooldown: int(b.cooldown, 2, 300, cur.cooldown),
    };
    db.setFeature(req.guild.id, 'ai', next);
    res.json({ config: next });
  });

  // Testfrage direkt im Dashboard
  app.post('/api/guilds/:id/ai/test', requireAuth, guildAccess, wrap(async (req, res) => {
    const q = txt(req.body?.question, 500).trim();
    if (!q) return res.status(400).json({ error: 'Bitte eine Frage eingeben.' });
    try {
      const r = await ai.answer(req.guild, `dash-${req.session.user.id}`, q, 'dashboard');
      res.json({ text: r.text, escalate: r.escalate });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  }));

  // ---------- API: Support-Warteraum ----------
  app.get('/api/guilds/:id/support', requireAuth, guildAccess, wrap(async (req, res) => {
    const rows = db.recentSupport(req.guild.id, 25);
    const sessions = await Promise.all(rows.map(async (r) => ({
      id: r.id, status: r.status, joined: r.joined, accepted: r.accepted, ended: r.ended,
      user: { id: r.user_id, ...(await who(r.user_id)) },
      staff: r.staff_id ? { id: r.staff_id, ...(await who(r.staff_id)) } : null,
    })));
    res.json({ config: support.getConfig(req.guild.id), stats: db.supportStats(req.guild.id), sessions });
  }));

  app.put('/api/guilds/:id/support', requireAuth, guildAccess, (req, res) => {
    const b = req.body ?? {};
    const pk = pickers(req.guild);
    const cur = support.getConfig(req.guild.id);
    const next = {
      enabled: b.enabled === undefined ? cur.enabled : !!b.enabled,
      waitChannel: b.waitChannel === undefined ? cur.waitChannel : pk.voice(b.waitChannel),
      staffChannel: b.staffChannel === undefined ? cur.staffChannel : pk.text(b.staffChannel),
      staffRole: b.staffRole === undefined ? cur.staffRole : pk.role(b.staffRole),
      category: b.category === undefined ? cur.category : pk.category(b.category),
      greeting: b.greeting === undefined ? cur.greeting : txt(b.greeting, 300),
    };
    if (next.enabled && (!next.waitChannel || !next.staffChannel)) return res.status(400).json({ error: 'Wähle Warteraum und Team-Kanal, bevor du das System aktivierst.' });
    db.setFeature(req.guild.id, 'support', next);
    res.json({ config: next });
  });

  // ---------- API: AutoMod ----------
  app.get('/api/guilds/:id/automod', requireAuth, guildAccess, (req, res) => res.json({ config: automod.getConfig(req.guild.id) }));

  app.put('/api/guilds/:id/automod', requireAuth, guildAccess, wrap(async (req, res) => {
    const b = req.body ?? {};
    const pk = pickers(req.guild);
    const cur = automod.getConfig(req.guild.id);
    const next = {
      enabled: b.enabled === undefined ? cur.enabled : !!b.enabled,
      invites: b.invites === undefined ? cur.invites : !!b.invites,
      links: b.links === undefined ? cur.links : !!b.links,
      spam: b.spam === undefined ? cur.spam : !!b.spam,
      mentionLimit: int(b.mentionLimit, 0, 50, cur.mentionLimit),
      words: Array.isArray(b.words) ? b.words.map((w) => txt(w, 50).trim()).filter(Boolean).slice(0, 300) : cur.words,
      exemptRoles: Array.isArray(b.exemptRoles) ? b.exemptRoles.map(pk.role).filter(Boolean).slice(0, 20) : cur.exemptRoles,
    };
    db.setFeature(req.guild.id, 'automod', next);
    const result = await automod.sync(req.guild, next);
    res.json({ config: next, ...result });
  }));

  // ---------- API: Sticky-Nachrichten ----------
  app.get('/api/guilds/:id/sticky', requireAuth, guildAccess, (req, res) => res.json(db.listSticky(req.guild.id).map((s) => ({ channel_id: s.channel_id, title: s.title, text: s.text }))));

  app.put('/api/guilds/:id/sticky', requireAuth, guildAccess, wrap(async (req, res) => {
    const pk = pickers(req.guild);
    const channelId = pk.text(req.body?.channel_id);
    const text = txt(req.body?.text, 1800).trim();
    if (!channelId || !text) return res.status(400).json({ error: 'Kanal und Text werden benötigt.' });
    db.setSticky(req.guild.id, channelId, txt(req.body?.title, 80), text);
    // sofort einmal posten
    const ch = req.guild.channels.cache.get(channelId);
    const cur = db.getSticky(req.guild.id, channelId);
    try {
      if (cur.last_id) await ch.messages.delete(cur.last_id).catch(() => {});
      const { card, payload } = require('../src/ui');
      const sent = await ch.send(payload(card({ icon: '📌', title: cur.title || 'Wichtig', description: cur.text }), { mentions: [] }));
      db.setStickyLast(req.guild.id, channelId, sent.id);
    } catch {
      return res.status(400).json({ error: 'Gespeichert, aber ich darf in diesem Kanal nicht schreiben.' });
    }
    res.json(db.listSticky(req.guild.id).map((s) => ({ channel_id: s.channel_id, title: s.title, text: s.text })));
  }));

  app.delete('/api/guilds/:id/sticky/:channel', requireAuth, guildAccess, wrap(async (req, res) => {
    const cur = db.getSticky(req.guild.id, req.params.channel);
    if (cur?.last_id) await req.guild.channels.cache.get(req.params.channel)?.messages.delete(cur.last_id).catch(() => {});
    db.removeSticky(req.guild.id, req.params.channel);
    res.json(db.listSticky(req.guild.id).map((s) => ({ channel_id: s.channel_id, title: s.title, text: s.text })));
  }));

  // ---------- API: Musik ----------
  app.get('/api/guilds/:id/music', requireAuth, guildAccess, (req, res) => res.json(music.snapshot(req.guild.id)));

  app.post('/api/guilds/:id/music/:action', requireAuth, guildAccess, wrap(async (req, res) => {
    if (!MUSIC_ACTIONS.includes(req.params.action)) return res.status(400).json({ error: 'Unbekannte Aktion' });
    try {
      await music.control(req.guild.id, req.params.action, req.body?.value);
      res.json(music.snapshot(req.guild.id));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  }));

  app.use(express.static(path.join(__dirname, 'public')));

  const server = app.listen(config.port, () => console.log(`🌐 Dashboard läuft auf ${config.dashboardUrl} (Port ${config.port})`));
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n❌ Port ${config.port} ist belegt – läuft der Bot schon in einem anderen Fenster?`);
      console.error('   Zwei Instanzen mit demselben Token antworten doppelt (Fehler "Interaction has already been acknowledged").');
      console.error('   Beende alle alten Instanzen (PowerShell: Get-Process node | Stop-Process) und starte neu.\n');
    } else {
      console.error('Dashboard-Fehler:', err);
    }
  });
};
