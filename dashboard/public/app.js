'use strict';
// ---------- Helfer ----------
const $ = (s, r = document) => r.querySelector(s);
function add(el, kids) { for (const k of kids.flat(Infinity)) { if (k == null || k === false) continue; el.append(k.nodeType ? k : document.createTextNode(String(k))); } }
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  add(el, kids);
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  for (const k of kids.flat()) if (k != null) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
const fmt = (n) => Number(n ?? 0).toLocaleString('de-DE');
const dateFmt = (ms) => new Date(ms).toLocaleDateString('de-DE');
const timeFmt = (ms) => new Date(ms).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const safeUrl = (u) => (/^https:\/\//.test(u || '') ? u : '');

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401) { state.me = null; render(); throw new Error('Nicht eingeloggt'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Fehler ' + res.status);
  return data;
}
function toast(msg, err = false) {
  const t = h('div', { class: 'toast' + (err ? ' err' : '') }, msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), err ? 6000 : 3000);
}
// Führt eine Aktion aus und zeigt Fehler als Toast
async function run(fn, ok) {
  try { const r = await fn(); if (ok) toast(ok); return r; } catch (e) { toast(e.message, true); return null; }
}

const state = { me: null, status: null, gid: null, tab: 'overview', data: null, timer: null };
const gp = (p = '') => `/guilds/${state.gid}${p}`;
const G = () => state.data;

// ---------- UI-Bausteine ----------
function Toggle(checked) {
  const input = h('input', { type: 'checkbox' });
  input.checked = !!checked;
  return Object.assign(h('label', { class: 'toggle' }, input, h('i')), { input });
}
const Switch = (tg, label, hint) => h('div', { class: 'switch' }, tg, h('div', {}, h('div', { style: 'font-weight:600' }, label), hint && h('div', { class: 'hint', style: 'margin:0' }, hint)));
const Field = (label, input, hint) => h('div', { class: 'field' }, h('label', {}, label), input, hint && h('div', { class: 'hint' }, hint));
function Select(options, value, empty) {
  const s = h('select', {}, empty != null && h('option', { value: '' }, empty), options.map((o) => h('option', { value: o.id }, o.label)));
  s.value = value ?? '';
  return s;
}
const chanOpts = (list, prefix = '# ') => list.map((c) => ({ id: c.id, label: prefix + c.name }));
const roleOpts = (list) => list.map((r) => ({ id: r.id, label: '@' + r.name }));
function Chips(items, selected) {
  const set = new Set(selected);
  const el = h('div', { class: 'chips' }, items.map((i) => {
    const c = h('span', { class: 'chip' + (set.has(i.id) ? ' on' : ''), onclick: () => { set.has(i.id) ? set.delete(i.id) : set.add(i.id); c.classList.toggle('on'); } }, i.label);
    return c;
  }));
  return Object.assign(el, { get: () => [...set] });
}
const Avatar = (url, name) => (safeUrl(url) ? h('img', { class: 'av', src: url, alt: '' }) : h('div', { class: 'av' }, (name || '?')[0].toUpperCase()));
const Btn = (label, onclick, cls = '') => h('button', { class: 'btn ' + cls, onclick }, label);
function SaveBtn(label, fn, ok = 'Gespeichert ✓') {
  const b = h('button', { class: 'btn' }, label);
  b.addEventListener('click', async () => { b.disabled = true; try { await run(fn, ok); } finally { b.disabled = false; } });
  return b;
}
async function saveSettings(patch) {
  const s = await api(gp('/settings'), { method: 'PUT', body: patch });
  G().settings = s;
  return s;
}

// ---------- Charts ----------
function areaChart(daily, key) {
  const W = 640, H = 380, top = 14, bottom = 28, padX = 8;
  const max = Math.max(1, ...daily.map((d) => d[key]));
  const x = (i) => padX + (i * (W - 2 * padX)) / Math.max(1, daily.length - 1);
  const y = (v) => top + (1 - v / max) * (H - top - bottom);
  const pts = daily.map((d, i) => [x(i), y(d[key])]);
  // sanfte Kurve
  let line = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) { const [px, py] = pts[i - 1], [cx, cy] = pts[i], mx = (px + cx) / 2; line += ` C${mx},${py} ${mx},${cy} ${cx},${cy}`; }
  const area = `${line} L${pts.at(-1)[0]},${H - bottom} L${pts[0][0]},${H - bottom} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (daily.length - 1)));
  const gridY = [0, 0.5, 1].map((f) => top + f * (H - top - bottom));
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': 'Aktivität über Zeit' },
    svg('defs', {}, svg('linearGradient', { id: 'ag', x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: '0%', 'stop-color': 'var(--accent)', 'stop-opacity': '.35' }), svg('stop', { offset: '100%', 'stop-color': 'var(--accent)', 'stop-opacity': '0' }))),
    gridY.map((gy) => svg('line', { x1: 0, x2: W, y1: gy, y2: gy, stroke: 'var(--border)', 'stroke-dasharray': '3 5' })),
    svg('path', { d: area, fill: 'url(#ag)' }),
    svg('path', { d: line, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.5, 'stroke-linecap': 'round' }),
    pts.map((p, i) => svg('circle', { cx: p[0], cy: p[1], r: 9, fill: 'transparent' }, svg('title', {}, `${daily[i].day.slice(8)}.${daily[i].day.slice(5, 7)}.: ${fmt(daily[i][key])}`))),
    ticks.map((i) => svg('text', { x: x(i), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === daily.length - 1 ? 'end' : 'middle', fill: 'var(--muted)', 'font-size': 11, 'font-family': 'var(--mono)' }, `${daily[i].day.slice(8)}/${daily[i].day.slice(5, 7)}`)));
}
function donut(parts) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const R = 70, C = 2 * Math.PI * R;
  let off = 0;
  const top = [...parts].sort((a, b) => b.value - a.value)[0];
  return svg('svg', { viewBox: '0 0 200 200', width: 200, height: 200, role: 'img', 'aria-label': 'Aktivität nach Typ' },
    svg('circle', { cx: 100, cy: 100, r: R, fill: 'none', stroke: 'var(--card2)', 'stroke-width': 24 }),
    total ? parts.filter((p) => p.value > 0).map((p) => {
      const len = (p.value / total) * C;
      const c = svg('circle', { cx: 100, cy: 100, r: R, fill: 'none', stroke: p.color, 'stroke-width': 24, 'stroke-dasharray': `${Math.max(0, len - 2)} ${C - len + 2}`, 'stroke-dashoffset': -off, transform: 'rotate(-90 100 100)' }, svg('title', {}, `${p.label}: ${fmt(p.value)}`));
      off += len; return c;
    }) : null,
    svg('text', { x: 100, y: 98, 'text-anchor': 'middle', 'font-size': 26, 'font-weight': 800, fill: 'var(--text)' }, total ? fmt(top.value) : '–'),
    svg('text', { x: 100, y: 118, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)', 'font-family': 'var(--mono)' }, total ? top.label.toUpperCase() : 'KEINE DATEN'));
}

// ---------- Navigation ----------
const TABS = [
  ['overview', '📊', 'Übersicht', null],
  ['modules', '🧩', 'Module', 'Community'],
  ['leveling', '⭐', 'Leveling', 'Community'],
  ['roles', '🎭', 'Level-Rollen', 'Community'],
  ['welcome', '👋', 'Willkommen & Logs', 'Community', null, 'welcome'],
  ['members', '👥', 'Member', 'Community'],
  ['top', '🏆', 'Bestenliste', 'Community'],
  ['ai', '🤖', 'KI-Support', 'Support', 'NEU', 'ai'],
  ['support', '🎧', 'Support-Warteraum', 'Support', 'NEU', 'support'],
  ['warns', '⚠️', 'Verwarnungen', 'Support'],
  ['automod', '🛡️', 'AutoMod', 'Moderation', 'NEU', 'automod'],
  ['sticky', '📌', 'Sticky-Nachrichten', 'Moderation', 'NEU', 'sticky'],
  ['music', '🎵', 'Musik', 'Unterhaltung'],
];
const go = (hash) => { location.hash = hash; };

// ---------- Rendering ----------
function render() {
  clearInterval(state.timer);
  const app = $('#app');
  if (!state.me) return app.replaceChildren(loginView());
  const m = location.hash.match(/^#\/g\/(\d+)(?:\/(\w+))?/);
  if (!m) { state.gid = null; return app.replaceChildren(pickerView()); }
  state.tab = TABS.some((t) => t[0] === m[2]) ? m[2] : 'overview';
  if (state.gid !== m[1] || !state.data) {
    state.gid = m[1]; state.data = null;
    app.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'muted' }, 'Lade Server …')));
    api(gp()).then((d) => { state.data = d; render(); }).catch((e) => { toast(e.message, true); go('#/'); });
    return;
  }
  app.replaceChildren(shellView());
}

function themeToggle() {
  const dark = document.documentElement.dataset.theme === 'dark';
  return h('button', { onclick: () => { const next = dark ? 'light' : 'dark'; document.documentElement.dataset.theme = next; try { localStorage.setItem('abyss-theme', next); } catch {} render(); } }, dark ? '☀️' : '🌙', dark ? ' Hell' : ' Dunkel');
}

function loginView() {
  return h('div', { class: 'login' }, h('div', { class: 'card' },
    h('div', { style: 'font-size:44px' }, '🌌'),
    h('h1', { class: 'page-title' }, 'Abyss'),
    h('p', { class: 'page-sub', style: 'margin-bottom:24px' }, 'Das Dashboard für deinen Server: Level, Support, KI und mehr.'),
    h('a', { class: 'btn accent', href: '/login', style: 'text-decoration:none' }, 'Mit Discord anmelden'),
    h('p', { class: 'hint', style: 'margin-top:18px' }, 'Mit der Anmeldung wirst du automatisch dem Abyss-Community-Server hinzugefügt.'),
    h('div', { style: 'margin-top:14px' }, h('span', { class: 'chip', onclick: () => { const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = d; try { localStorage.setItem('abyss-theme', d); } catch {} } }, '🌙 / ☀️'))));
}

function gIcon(g, size) {
  return safeUrl(g.icon) ? h('img', { class: 'gicon', src: g.icon, alt: '', style: size ? `width:${size}px;height:${size}px` : '' }) : h('div', { class: 'gicon', style: size ? `width:${size}px;height:${size}px` : '' }, (g.name || '?')[0].toUpperCase());
}
const iconUrl = (g) => (g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128` : '');

function pickerView() {
  const q = h('input', { class: 'search', type: 'search', placeholder: 'Server suchen …' });
  const list = h('div');
  const draw = () => {
    const term = q.value.trim().toLowerCase();
    const guilds = state.me.guilds.filter((g) => g.name.toLowerCase().includes(term));
    const inst = guilds.filter((g) => g.botIn), not = guilds.filter((g) => !g.botIn);
    const card = (g) => {
      const base = { id: g.id, name: g.name, icon: iconUrl(g) };
      return g.botIn
        ? h('a', { class: 'scard', href: `#/g/${g.id}/overview` }, gIcon(base), h('div', {}, h('b', {}, g.name), h('span', {}, h('span', { style: 'color:var(--green)' }, '●'), ' Bot aktiv')))
        : h('a', { class: 'scard off', href: g.invite, target: '_blank', rel: 'noopener' }, gIcon(base), h('div', {}, h('b', {}, g.name), h('span', {}, '↗ Klicken zum Hinzufügen')));
    };
    list.replaceChildren(
      h('div', { class: 'sec-label' }, h('span', { class: 'dot' }), h('span', { class: 'mono' }, `Bot installiert (${inst.length})`)),
      inst.length ? h('div', { class: 'sgrid' }, inst.map(card)) : h('div', { class: 'empty' }, 'Abyss ist auf keinem deiner Server. Füge ihn unten hinzu.'),
      h('div', { class: 'sec-label' }, h('span', { class: 'dot off' }), h('span', { class: 'mono' }, `Bot nicht installiert – klicken zum Hinzufügen (${not.length})`)),
      not.length ? h('div', { class: 'sgrid' }, not.map(card)) : null);
  };
  q.addEventListener('input', draw);
  draw();
  return h('div', { class: 'picker' },
    h('div', { class: 'picker-head' },
      h('div', {}, h('h1', { class: 'page-title' }, 'Deine Server'), h('p', { class: 'page-sub', style: 'margin:0' }, 'Wähle einen Server, um Abyss einzustellen.')),
      h('div', { class: 'row' }, q, h('button', { class: 'btn ghost sm', onclick: () => { const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = d; try { localStorage.setItem('abyss-theme', d); } catch {} render(); } }, '🌙'), h('a', { class: 'btn ghost sm', href: '/logout', style: 'text-decoration:none' }, 'Abmelden'))),
    list);
}

function shellView() {
  const g = G().guild, feat = G().features || {};
  const search = h('input', { class: 'search', type: 'search', placeholder: 'Suchen …' });
  const nav = h('nav', { class: 'nav' });
  const drawNav = () => {
    const term = search.value.trim().toLowerCase();
    nav.replaceChildren();
    let group = null;
    for (const [key, ico, label, grp, badge, fk] of TABS) {
      if (term && !label.toLowerCase().includes(term)) continue;
      if (grp !== group && grp) { nav.append(h('h6', {}, grp)); }
      group = grp;
      nav.append(h('a', { class: key === state.tab ? 'on' : '', href: `#/g/${g.id}/${key}`, onclick: () => $('.side')?.classList.remove('open') }, h('span', { class: 'ni' }, ico), label, badge && !feat[fk] ? h('span', { class: 'nb' }, badge) : null, fk && feat[fk] ? h('span', { class: 'nd', title: 'aktiv' }) : null));
    }
  };
  search.addEventListener('input', drawNav);
  drawNav();
  const view = h('main', { class: 'main' });
  const side = h('aside', { class: 'side' },
    h('div', { class: 'side-brand' }, gIcon(g), h('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, g.name)),
    search, nav,
    h('div', { class: 'side-foot' }, h('a', { href: '#/' }, '←', ' Zurück zu den Servern'), h('a', { href: '/logout' }, '⎋', ' Abmelden'), themeToggle(), h('div', { class: 'copy' }, '© 2026 Abyss · ' + state.me.user.name)));
  const burger = h('button', { class: 'burger', 'aria-label': 'Menü', onclick: () => side.classList.toggle('open') }, '☰');
  const fn = { overview: tabOverview, modules: tabModules, leveling: tabLeveling, roles: tabRoles, welcome: tabWelcome, members: tabMembers, top: tabTop, ai: tabAI, support: tabSupport, warns: tabWarns, automod: tabAutomod, sticky: tabSticky, music: tabMusic }[state.tab];
  Promise.resolve(fn(view)).catch((e) => view.append(h('div', { class: 'notice' }, e.message)));
  return h('div', { class: 'shell' }, burger, side, view);
}
const Title = (t, sub) => [h('h1', { class: 'page-title' }, t), h('p', { class: 'page-sub' }, sub || '')];

// ---------- Übersicht ----------
async function tabOverview(el) {
  const d = G(), s = d.stats;
  el.append(...Title(`Willkommen zurück, ${state.me.user.name}`, 'Alles läuft rund. Hier ist dein Überblick.'));
  const last = d.daily.slice(-5), mx = Math.max(1, ...last.map((x) => x.messages));
  const week = d.daily.slice(-7).reduce((a, x) => a + x.messages, 0);
  const stat = (ico, num, label, badge, bars) => h('div', { class: 'card stat' }, h('div', { class: 'ico' }, ico), badge && h('span', { class: 'badge' }, badge),
    h('div', {}, h('div', { class: 'num' }, fmt(num)), h('div', { class: 'mono' }, label)), bars && h('div', { class: 'bars' }, bars.map((b) => h('i', { style: `height:${6 + (b / mx) * 40}px` }))));
  el.append(h('div', { class: 'grid g4' },
    stat('👥', d.guild.members, 'Member', `${fmt(week)} Nachr./7 T`, last.map((x) => x.messages)),
    stat('#️⃣', d.channels.length + d.voiceChannels.length, 'Kanäle', `${d.categories.length} Kategorien`, null),
    stat('🛡️', d.roles.length, 'Rollen', `${d.levelRoles.length} Level-Rollen`, null),
    h('div', { class: 'card stat dark' }, h('div', { class: 'ico' }, '📅'), h('b', {}, 'Bot beigetreten: ' + (d.guild.joined ? dateFmt(d.guild.joined) : '–')))));

  // Aktivität + Donut
  const chartBox = h('div'), typeBox = h('div');
  let days = 30;
  const draw = async () => {
    const st = await run(() => api(gp(`/stats?days=${days}`)));
    if (!st) return;
    const total = st.daily.reduce((a, x) => a + x.messages, 0);
    chartBox.replaceChildren(
      h('div', { class: 'head' }, h('div', {}, h('h3', {}, 'Aktivität über Zeit'), h('div', { class: 'mono' }, `${fmt(total)} Nachrichten · Ø ${fmt(Math.round(total / days))} pro Tag`)),
        h('div', { class: 'range' }, [7, 30, 90].map((n) => h('button', { class: n === days ? 'on' : '', onclick: () => { days = n; draw(); } }, n + ' Tage')))),
      areaChart(st.daily, 'messages'));
    const parts = [
      { label: 'Slash-Commands', value: st.totals.commands, color: '#c026d3' }, { label: 'Button-Klicks', value: st.totals.buttons, color: '#6366f1' },
      { label: 'Eingabefenster', value: st.totals.modals, color: '#16a34a' }, { label: 'KI-Antworten', value: st.totals.ai, color: '#f59e0b' },
    ];
    const sum = parts.reduce((a, p) => a + p.value, 0);
    typeBox.replaceChildren(h('h3', {}, `Nutzung nach Typ (${days} Tage)`), h('div', { class: 'sub' }, 'Wie dein Team und deine Member den Bot nutzen'),
      h('div', { class: 'donut-wrap' }, donut(parts), h('div', { class: 'legend' }, parts.map((p) => h('div', { class: 'li' }, h('span', {}, h('i', { style: `background:${p.color}` }), p.label), h('b', {}, `${fmt(p.value)} (${sum ? Math.round((p.value / sum) * 100) : 0}%)`), h('div', { class: 'bar' }, h('em', { style: `width:${sum ? (p.value / sum) * 100 : 0}%;background:${p.color}` })))))));
  };
  const c1 = h('div', { class: 'card' }, chartBox), c2 = h('div', { class: 'card' }, typeBox);
  el.append(h('div', { class: 'grid g2', style: 'margin-top:18px' }, c1, c2));
  draw();

  // Module-Status + Top
  const S = d.settings, F = d.features;
  const items = [['Leveling', S.m_leveling, 'leveling'], ['Economy', S.m_economy, 'modules'], ['Fun & Games', S.m_fun, 'modules'], ['Musik', S.m_music, 'music'], ['KI-Support', F.ai, 'ai'], ['Support-Warteraum', F.support, 'support'], ['AutoMod', F.automod, 'automod'], ['Sticky', F.sticky, 'sticky'], ['Mod-Logs', F.logs, 'welcome'], ['Willkommen', F.welcome, 'welcome']];
  const on = items.filter((i) => i[1]).length;
  el.append(h('div', { class: 'grid g2e', style: 'margin-top:18px' },
    h('div', { class: 'card' }, h('div', { class: 'head' }, h('div', {}, h('h3', {}, 'Funktions-Status'), h('div', { class: 'mono' }, `${on} von ${items.length} aktiv`)), Btn('Verwalten', () => go(`#/g/${d.guild.id}/modules`), 'sm')),
      h('div', { class: 'progress', style: 'margin:14px 0 18px' }, h('i', { style: `width:${(on / items.length) * 100}%` })),
      h('div', { class: 'chips' }, items.map(([n, v, t]) => h('span', { class: 'chip' + (v ? ' on' : ''), onclick: () => go(`#/g/${d.guild.id}/${t}`) }, (v ? '● ' : '○ ') + n)))),
    h('div', { class: 'card' }, h('h3', {}, 'Top-Member'), h('div', { class: 'sub' }, `${fmt(s.messages)} Nachrichten insgesamt · ${fmt(s.users)} Member mit XP`),
      d.topMembers.length ? d.topMembers.map((m, i) => h('div', { class: 'qitem' }, h('span', { class: 'n' }, ['🥇', '🥈', '🥉'][i] || i + 1), h('div', { class: 'who t' }, Avatar(m.avatar, m.name), m.name), h('span', { class: 'pill' }, 'Lvl ' + m.level), h('span', { class: 'muted' }, fmt(m.xp) + ' XP'))) : h('div', { class: 'empty' }, 'Noch keine Aktivität. Schreib eine Nachricht!'))));
}

// ---------- Module ----------
function tabModules(el) {
  const s = G().settings;
  el.append(...Title('Module', 'Schalte ganze Bereiche des Bots für diesen Server ein oder aus.'));
  const mods = [['m_leveling', '⭐', 'Leveling', 'XP für Nachrichten, /rank, Level-Rollen'], ['m_economy', '🪙', 'Economy', 'Coins, Shop, Inventar, Trade, Glücksspiele'], ['m_fun', '🎮', 'Fun & Games', 'Memes, Aktionen mit GIFs, Quiz, Blackjack'], ['m_music', '🎵', 'Musik', '/play, Warteschlange, Steuerung im Dashboard']];
  const tg = Object.fromEntries(mods.map(([k]) => [k, Toggle(s[k])]));
  el.append(h('div', { class: 'card' }, mods.map(([k, ico, n, d]) => Switch(tg[k], `${ico} ${n}`, d)),
    SaveBtn('Speichern', () => saveSettings(Object.fromEntries(mods.map(([k]) => [k, tg[k].input.checked])))) ));
}

// ---------- Leveling ----------
function tabLeveling(el) {
  const s = G().settings;
  el.append(...Title('Leveling', 'XP, Level-up-Nachrichten und Cooldown.'));
  const on = Toggle(s.levelup_enabled), ch = Select(chanOpts(G().channels), s.levelup_channel, 'Aktueller Kanal');
  const text = h('textarea', {}, s.levelup_text);
  const min = h('input', { type: 'number', min: 1, max: 500, value: s.xp_min }), max = h('input', { type: 'number', min: 1, max: 500, value: s.xp_max }), cd = h('input', { type: 'number', min: 0, max: 3600, value: s.xp_cooldown });
  el.append(h('div', { class: 'card' },
    Switch(on, 'Level-up-Nachrichten', 'Der Bot gratuliert, sobald jemand aufsteigt.'),
    h('div', { class: 'cols' }, Field('Kanal', ch), Field('XP-Cooldown (Sekunden)', cd)),
    Field('Text', text, 'Platzhalter: {user}, {level}, {server}'),
    h('div', { class: 'cols' }, Field('XP pro Nachricht (min)', min), Field('XP pro Nachricht (max)', max)),
    SaveBtn('Speichern', () => saveSettings({ levelup_enabled: on.input.checked, levelup_channel: ch.value || null, levelup_text: text.value, xp_min: min.value, xp_max: max.value, xp_cooldown: cd.value }))));
}

// ---------- Level-Rollen ----------
function tabRoles(el) {
  el.append(...Title('Level-Rollen', 'Belohne Member automatisch mit Rollen, wenn sie ein Level erreichen.'));
  const list = h('div');
  const draw = () => {
    const lr = G().levelRoles;
    list.replaceChildren(lr.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Level'), h('th', {}, 'Rolle'), h('th', {}))), h('tbody', {}, lr.map((r) => {
      const role = G().roles.find((x) => x.id === r.role_id);
      return h('tr', {}, h('td', {}, h('span', { class: 'pill yellow' }, 'Level ' + r.level)), h('td', {}, role ? '@' + role.name : h('span', { class: 'muted' }, 'Rolle gelöscht')),
        h('td', { style: 'text-align:right' }, Btn('Entfernen', async () => { const r2 = await run(() => api(gp(`/levelroles/${r.level}`), { method: 'DELETE' })); if (r2) { G().levelRoles = r2; draw(); } }, 'danger sm')));
    }))) : h('div', { class: 'empty' }, 'Noch keine Belohnungen angelegt.'));
  };
  const lvl = h('input', { type: 'number', min: 1, max: 500, placeholder: 'z. B. 10' }), role = Select(G().roles.map((r) => ({ id: r.id, label: '@' + r.name + (r.assignable ? '' : ' (zu hoch)') })), '', 'Rolle wählen …');
  el.append(h('div', { class: 'card' }, h('h3', {}, 'Neue Belohnung'), h('div', { class: 'row', style: 'margin-top:12px' }, Field('Ab Level', lvl), Field('Rolle', role),
    Btn('Hinzufügen', async () => { const r = await run(() => api(gp('/levelroles'), { method: 'POST', body: { level: lvl.value, role_id: role.value } }), 'Hinzugefügt ✓'); if (r) { G().levelRoles = r; draw(); } })),
    h('div', { class: 'hint' }, 'Die Bot-Rolle muss in der Rollenliste über der Belohnungs-Rolle stehen.')), h('div', { class: 'card', style: 'margin-top:18px' }, list));
  draw();
}

// ---------- Willkommen & Logs ----------
function tabWelcome(el) {
  const s = G().settings;
  el.append(...Title('Willkommen & Logs', 'Begrüßung, Auto-Rolle und Mod-Log-Kanal.'));
  const on = Toggle(s.welcome_enabled), ch = Select(chanOpts(G().channels), s.welcome_channel, 'Kein Kanal'), text = h('textarea', {}, s.welcome_text);
  const role = Select(roleOpts(G().roles.filter((r) => r.assignable)), s.autorole, 'Keine Auto-Rolle'), log = Select(chanOpts(G().channels), s.log_channel, 'Kein Log');
  el.append(h('div', { class: 'card' }, Switch(on, 'Neue Member begrüßen'), h('div', { class: 'cols' }, Field('Willkommens-Kanal', ch), Field('Auto-Rolle', role)),
    Field('Text', text, 'Platzhalter: {user}, {server}, {count}'), Field('Mod-Log-Kanal', log, 'Kick, Ban, Warns, Coins, Rollen und AutoMod-Treffer landen hier.'),
    SaveBtn('Speichern', () => saveSettings({ welcome_enabled: on.input.checked, welcome_channel: ch.value || null, welcome_text: text.value, autorole: role.value || null, log_channel: log.value || null }))));
}

// ---------- Member ----------
function tabMembers(el) {
  el.append(...Title('Member', 'Suche Member und verwalte XP, Coins und Fortschritt.'));
  const q = h('input', { class: 'search', type: 'search', placeholder: 'Name, Nickname oder ID …', style: 'max-width:420px' }), box = h('div', { class: 'card', style: 'margin-top:18px' });
  const draw = async () => {
    const rows = await run(() => api(gp(`/members?q=${encodeURIComponent(q.value)}`)));
    if (!rows) return;
    box.replaceChildren(rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Member', 'Level', 'XP', 'Coins', 'Warns', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, h('div', { class: 'who' }, Avatar(r.avatar, r.name), r.name)), h('td', {}, h('span', { class: 'pill yellow' }, r.level)), h('td', {}, fmt(r.xp)), h('td', {}, fmt(r.coins)), h('td', {}, r.warnings || '–'), h('td', { style: 'text-align:right' }, Btn('Bearbeiten', () => memberDialog(r, draw), 'ghost sm'))))))) : h('div', { class: 'empty' }, 'Niemand gefunden.'));
  };
  let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 350); });
  el.append(q, box); draw();
}
function memberDialog(r, done) {
  const dlg = h('dialog');
  const block = (kind, label) => {
    const mode = Select([{ id: 'add', label: 'Hinzufügen' }, { id: 'remove', label: 'Entfernen' }, { id: 'set', label: 'Setzen auf' }], 'add'), amount = h('input', { type: 'number', min: 0, max: 10000000, value: 100 });
    return h('div', { class: 'field' }, h('label', {}, label), h('div', { class: 'row' }, mode, amount, Btn('OK', async () => { const x = await run(() => api(gp(`/members/${r.id}/${kind}`), { method: 'POST', body: { mode: mode.value, amount: amount.value } }), 'Aktualisiert ✓'); if (x) { Object.assign(r, x); done(); dlg.close(); } }, 'sm')));
  };
  dlg.append(h('div', { class: 'who', style: 'margin-bottom:16px;font-size:18px' }, Avatar(r.avatar, r.name), r.name), block('xp', `XP (aktuell ${fmt(r.xp)})`), block('coins', `Coins (aktuell ${fmt(r.coins)})`),
    h('div', { class: 'row', style: 'justify-content:space-between;margin-top:8px' }, Btn('Alles zurücksetzen', async () => { if (!confirm('XP, Coins und Items dieses Members zurücksetzen?')) return; if (await run(() => api(gp(`/members/${r.id}/reset`), { method: 'POST', body: {} }), 'Zurückgesetzt ✓')) { done(); dlg.close(); } }, 'danger sm'), Btn('Schließen', () => dlg.close(), 'ghost sm')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}

// ---------- Bestenliste ----------
async function tabTop(el) {
  el.append(...Title('Bestenliste', 'Die Top 50 deines Servers.'));
  const by = tabTop.by || 'xp';
  const rows = await run(() => api(gp(`/leaderboard?by=${by}`)));
  if (!rows) return;
  el.append(h('div', { class: 'card' }, h('div', { class: 'head' }, h('h3', {}, 'Top 50'), Select([{ id: 'xp', label: 'nach XP' }, { id: 'coins', label: 'nach Coins' }], by)),
    rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['#', 'Member', 'Level', 'XP', 'Nachrichten', 'Coins'].map((t) => h('th', {}, t)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank), h('td', {}, h('div', { class: 'who' }, Avatar(r.avatar, r.name), r.name)), h('td', {}, h('span', { class: 'pill yellow' }, r.level)), h('td', {}, fmt(r.xp)), h('td', {}, fmt(r.messages)), h('td', {}, fmt(r.coins))))))) : h('div', { class: 'empty' }, 'Noch keine Daten.')));
  $('select', el).addEventListener('change', (e) => { tabTop.by = e.target.value; render(); });
}

// ---------- Verwarnungen ----------
async function tabWarns(el) {
  el.append(...Title('Verwarnungen', 'Alle aktiven Verwarnungen auf einen Blick.'));
  const box = h('div', { class: 'card' });
  const draw = async () => {
    const rows = await run(() => api(gp('/warnings')));
    if (!rows) return;
    box.replaceChildren(rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['ID', 'Member', 'Grund', 'Von', 'Datum', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, rows.map((w) => h('tr', {}, h('td', {}, '#' + w.id), h('td', {}, h('div', { class: 'who' }, Avatar(w.user.avatar, w.user.name), w.user.name)), h('td', {}, w.reason), h('td', {}, w.mod.name), h('td', {}, dateFmt(w.created)),
        h('td', { style: 'text-align:right' }, Btn('Löschen', async () => { if (await run(() => api(gp(`/warnings/${w.id}`), { method: 'DELETE' }), 'Gelöscht ✓')) draw(); }, 'danger sm'))))))) : h('div', { class: 'empty' }, 'Keine Verwarnungen – saubere Weste! ✨'));
  };
  el.append(box); draw();
}

// ---------- Musik ----------
function tabMusic(el) {
  el.append(...Title('Musik', 'Steuere die Wiedergabe live. Starten kannst du Songs mit /play.'));
  const box = h('div'), s = G().settings;
  el.append(box);
  const act = async (a, v) => { const snap = await run(() => api(gp(`/music/${encodeURIComponent(a)}`), { method: 'POST', body: { value: v } })); if (snap) drawMusic(snap); };
  const mv = h('input', { type: 'number', min: 0, max: 100, value: s.music_volume, style: 'max-width:120px' });
  const settingsCard = h('div', { class: 'card', style: 'margin-top:18px' }, h('h3', {}, 'Standard-Lautstärke'), h('div', { class: 'row', style: 'margin-top:10px' }, mv, SaveBtn('Speichern', () => saveSettings({ music_volume: mv.value }))), h('div', { class: 'hint' }, 'Gilt für neue Wiedergaben.'));
  const drawMusic = (m) => {
    if (!m.available) return box.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'empty' }, '🎵 Musik ist nicht verfügbar: ' + (m.reason || 'unbekannt'))), settingsCard);
    if (!m.playing) return box.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'empty' }, '🎵 Gerade läuft nichts. Starte mit /play in einem Sprachkanal.')), settingsCard);
    const t = m.track, vol = h('input', { type: 'range', min: 0, max: 100, value: m.volume });
    vol.addEventListener('change', () => act('volume', Number(vol.value)));
    box.replaceChildren(h('div', { class: 'card' }, h('h3', {}, m.paused ? '⏸️ Pausiert' : '🎵 Läuft gerade'), h('div', { class: 'sub' }, m.channel ? '🔊 ' + m.channel : ''),
      h('div', { class: 'player' }, h('div', { class: 'cover', style: safeUrl(t.thumbnail) ? `background-image:url('${encodeURI(t.thumbnail).replace(/['()]/g, '')}')` : '' }, safeUrl(t.thumbnail) ? '' : '🎶'),
        h('div', { style: 'flex:1;min-width:220px' }, h('div', { style: 'font-size:20px;font-weight:800;letter-spacing:-.02em' }, t.title), h('div', { class: 'hint' }, `${t.author ?? ''} · von ${t.requestedBy ?? '–'}`),
          m.progress && [h('div', { class: 'progress', style: 'margin-top:10px' }, h('i', { style: `width:${Math.min(100, m.progress.percent)}%` })), h('div', { class: 'hint' }, `${m.progress.current} / ${m.progress.total}`)],
          h('div', { class: 'controls' }, Btn('⏮️', () => act('back'), 'ghost sm'), Btn(m.paused ? '▶️' : '⏸️', () => act('toggle'), 'sm'), Btn('⏭️', () => act('skip'), 'ghost sm'), Btn('⏹️', () => act('stop'), 'danger sm'), Btn('🔁 ' + m.repeatLabel, () => act('loop'), 'ghost sm'), Btn('🔀', () => act('shuffle'), 'ghost sm'), '🔊', vol)))),
      h('div', { class: 'card', style: 'margin-top:18px' }, h('h3', {}, 'Warteschlange'), h('div', { class: 'sub' }, `${m.queueSize} Song${m.queueSize === 1 ? '' : 's'}`),
        m.queue.length ? m.queue.map((q, i) => h('div', { class: 'qitem' }, h('span', { class: 'n' }, i + 1), h('span', { class: 't' }, q.title), h('span', { class: 'pill' }, q.duration ?? '–'))) : h('div', { class: 'hint' }, 'Danach ist die Queue leer.')), settingsCard);
  };
  const poll = async () => { try { drawMusic(await api(gp('/music'))); } catch { /* ignorieren */ } };
  poll();
  state.timer = setInterval(() => { if (document.activeElement?.type !== 'range' && document.activeElement !== mv) poll(); }, 5000);
}

// ---------- KI-Support ----------
async function tabAI(el) {
  el.append(...Title('KI-Support', 'Eine KI beantwortet Fragen deiner Member – mit dem Wissen, das du hier hinterlegst.'));
  const r = await run(() => api(gp('/ai')));
  if (!r) return;
  const c = r.config, d = G();
  if (!r.aiKey) el.append(h('div', { class: 'notice info' }, '💡 ', h('b', {}, 'FAQ-Modus: '), 'Du brauchst keinen Key. Der Bot sucht die passende Antwort in deinem ', h('b', {}, 'Server-Wissen'), '. Schreibe es als Frage/Antwort-Paare, getrennt durch eine Leerzeile:', h('pre', { style: 'margin:8px 0 0;white-space:pre-wrap;font-family:var(--mono);font-size:12px' }, 'F: Wie werde ich Supporter?\nA: Bewirb dich im Kanal #team.\n\nF: Wann gibt es Events?\nA: Jeden Freitag um 20 Uhr.'), h('div', { style: 'margin-top:8px' }, 'Später kannst du eine echte KI dazuschalten, indem jemand ab 18 einen kostenlosen ', h('b', {}, 'GEMINI_API_KEY'), ' erstellt.')));
  if (!r.messageContent) el.append(h('div', { class: 'notice' }, '⚠️ Der ', h('b', {}, 'Message Content Intent'), ' ist nicht aktiv – die KI kann Nachrichten im Kanal deshalb noch nicht lesen und antwortet nur auf @Erwähnungen und /ask. Aktivieren: Discord Developer Portal → deine App → ', h('b', {}, 'Bot'), ' → „Message Content Intent“ einschalten → speichern → Bot neu starten.'));

  const on = Toggle(c.enabled), men = Toggle(c.mention), esc = Toggle(c.escalate);
  const name = h('input', { type: 'text', maxlength: 40, value: c.name }), lang = h('input', { type: 'text', maxlength: 30, value: c.language }), cd = h('input', { type: 'number', min: 2, max: 300, value: c.cooldown });
  const chans = Chips(chanOpts(d.channels), c.channels), role = Select(roleOpts(d.roles), c.staffRole, 'Keine Rolle');
  const instr = h('textarea', { placeholder: 'z. B. Duze die Member. Sei locker, aber höflich. Verweise bei Beschwerden immer an das Team.' }, c.instructions);
  const know = h('textarea', { style: 'min-height:260px', placeholder: 'F: Wie bewerbe ich mich als Supporter?\nA: Im Kanal #bewerbung mit dem Formular …\n\nF: Wie komme ich zu einer Rolle?\nA: Über /rewards siehst du alle Level-Belohnungen.' }, c.knowledge);

  el.append(h('div', { class: 'grid g2' },
    h('div', { class: 'stack' },
      h('div', { class: 'card' }, h('h3', {}, 'Allgemein'), h('div', { class: 'sub' }, `${r.provider ?? ''} · Modell: ${r.model} · ${fmt(r.usage)} Antworten in 30 Tagen`),
        Switch(on, 'KI-Support aktiv'),
        Field('📍 KI-Kanal: Hier antwortet die KI automatisch', chans, 'Klicke einen oder mehrere Kanäle an. Sobald dort jemand schreibt oder fragt, antwortet die KI von selbst.'),
        h('div', { class: 'cols' }, Field('Name der KI', name), Field('Sprache', lang)),
        Switch(men, 'Antwortet auch auf @Erwähnungen', 'Funktioniert überall, auch ohne Message-Content-Intent.'),
        h('div', { class: 'cols' }, Field('Pause pro Nutzer (Sekunden)', cd), Field('Support-Rolle bei Unsicherheit', role)),
        Switch(esc, 'Team rufen, wenn die KI nicht weiter weiß', 'Die Support-Rolle wird dann erwähnt.')),
      h('div', { class: 'card' }, h('h3', {}, 'Server-Wissen (FAQ)'), h('div', { class: 'sub' }, 'Je genauer, desto besser. Die KI erfindet nichts, was hier nicht steht.'), know,
        h('h3', { style: 'margin-top:18px' }, 'Ton & Regeln'), instr),
      SaveBtn('Speichern', () => api(gp('/ai'), { method: 'PUT', body: { enabled: on.input.checked, mention: men.input.checked, escalate: esc.input.checked, name: name.value, language: lang.value, cooldown: cd.value, channels: chans.get(), staffRole: role.value || null, instructions: instr.value, knowledge: know.value } }))),
    testCard()));
}
function testCard() {
  const q = h('input', { type: 'text', placeholder: 'Teste eine Frage …', maxlength: 500 }), out = h('div');
  const ask = async () => {
    if (!q.value.trim()) return;
    out.replaceChildren(h('div', { class: 'bubble muted' }, 'Die KI denkt nach …'));
    try { const r = await api(gp('/ai/test'), { method: 'POST', body: { question: q.value } }); out.replaceChildren(h('div', { class: 'bubble' }, r.text), r.escalate ? h('div', { class: 'hint' }, '⚠️ Hier würde das Team gerufen.') : null); }
    catch (e) { out.replaceChildren(h('div', { class: 'notice' }, e.message)); }
  };
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') ask(); });
  return h('div', { class: 'card', style: 'align-self:start;position:sticky;top:24px' }, h('h3', {}, 'Live-Test'), h('div', { class: 'sub' }, 'So würde die KI antworten (speichere vorher, damit dein Wissen genutzt wird).'), h('div', { class: 'row' }, q, Btn('Fragen', ask, 'sm')), out);
}

// ---------- Support-Warteraum ----------
async function tabSupport(el) {
  el.append(...Title('Support-Warteraum', 'Member betreten einen Sprachkanal, dein Team wird benachrichtigt und holt sie in einen privaten Kanal.'));
  const r = await run(() => api(gp('/support')));
  if (!r) return;
  const c = r.config, d = G();
  const wait = (ms) => (ms < 60000 ? Math.round(ms / 1000) + ' s' : Math.round(ms / 60000) + ' min');
  const stats = h('div', { class: 'grid g4' });
  const sessions = h('div', { class: 'card', style: 'margin-top:18px' });
  const draw = (r) => {
    const st = r.stats, mk = (ico, n, l) => h('div', { class: 'card stat' }, h('div', { class: 'ico' }, ico), h('div', {}, h('div', { class: 'num', style: 'font-size:40px' }, n), h('div', { class: 'mono' }, l)));
    stats.replaceChildren(mk('⏳', st.waiting, 'Wartend jetzt'), mk('📥', st.total, 'Anfragen (7 Tage)'), mk('✅', st.handled, 'Bearbeitet'), mk('⏱️', st.avgWaitMs ? wait(st.avgWaitMs) : '–', 'Ø Wartezeit'));
    const pills = { waiting: ['yellow', 'Wartet'], active: ['green', 'Läuft'], done: ['', 'Beendet'], left: ['red', 'Verlassen'], dismissed: ['', 'Verworfen'] };
    sessions.replaceChildren(h('div', { class: 'head' }, h('h3', {}, 'Letzte Anfragen'), Btn('Aktualisieren', refresh, 'ghost sm')),
      r.sessions.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Nutzer', 'Status', 'Betreut von', 'Zeit', 'Wartezeit'].map((t) => h('th', {}, t)))),
        h('tbody', {}, r.sessions.map((s) => h('tr', {}, h('td', {}, h('div', { class: 'who' }, Avatar(s.user.avatar, s.user.name), s.user.name)), h('td', {}, h('span', { class: 'pill ' + pills[s.status][0] }, pills[s.status][1])), h('td', {}, s.staff ? s.staff.name : '–'), h('td', {}, timeFmt(s.joined)), h('td', {}, s.accepted ? wait(s.accepted - s.joined) : '–')))))) : h('div', { class: 'empty' }, 'Noch keine Anfragen. Tritt zum Testen dem Warteraum bei.'));
  };
  const refresh = async () => { const x = await run(() => api(gp('/support'))); if (x) draw(x); };
  draw(r);

  const on = Toggle(c.enabled), wc = Select(chanOpts(d.voiceChannels, '🔊 '), c.waitChannel, 'Sprachkanal wählen …'), sc = Select(chanOpts(d.channels), c.staffChannel, 'Textkanal wählen …');
  const role = Select(roleOpts(d.roles), c.staffRole, 'Keine Rolle'), cat = Select(chanOpts(d.categories, '📁 '), c.category, 'Kategorie des Warteraums');
  const greet = h('textarea', { style: 'min-height:80px', maxlength: 300, placeholder: 'Optionaler Text in der Team-Benachrichtigung …' }, c.greeting);
  el.append(stats, h('div', { class: 'grid g2', style: 'margin-top:18px' },
    h('div', { class: 'card' }, h('h3', {}, 'Einrichtung'), h('div', { class: 'sub' }, 'Der Bot braucht „Mitglieder verschieben“ und „Kanäle verwalten“.'),
      Switch(on, 'Support-Warteraum aktiv'), h('div', { class: 'cols' }, Field('Warteraum (Sprachkanal)', wc), Field('Team-Kanal (Benachrichtigung)', sc)),
      h('div', { class: 'cols' }, Field('Support-Rolle (darf annehmen)', role), Field('Kategorie für private Kanäle', cat)), Field('Nachricht ans Team', greet),
      SaveBtn('Speichern', async () => { await api(gp('/support'), { method: 'PUT', body: { enabled: on.input.checked, waitChannel: wc.value || null, staffChannel: sc.value || null, staffRole: role.value || null, category: cat.value || null, greeting: greet.value } }); G().features.support = on.input.checked; })),
    h('div', { class: 'card', style: 'align-self:start' }, h('h3', {}, 'So funktioniert es'),
      h('ol', { style: 'padding-left:20px;line-height:1.8;margin:12px 0 0' }, h('li', {}, 'Ein Member betritt den Warteraum.'), h('li', {}, 'Dein Team bekommt eine Karte mit Ping im Team-Kanal.'), h('li', {}, 'Ein Teammitglied klickt auf „Annehmen“.'), h('li', {}, 'Der Bot erstellt einen privaten Sprachkanal und verschiebt den Member (und das Teammitglied, falls es im Voice ist).'), h('li', {}, 'Ist der Kanal leer oder wird „Beenden“ geklickt, räumt der Bot auf.')),
      h('div', { class: 'hint', style: 'margin-top:12px' }, 'Mit /supportstatus sieht jeder die aktuelle Warteschlange.'))), sessions);
  state.timer = setInterval(refresh, 10000);
}

// ---------- AutoMod ----------
async function tabAutomod(el) {
  el.append(...Title('AutoMod', 'Nutzt Discords eigenes AutoMod: Nachrichten werden blockiert, bevor sie jemand sieht.'));
  const r = await run(() => api(gp('/automod')));
  if (!r) return;
  const c = r.config, d = G();
  const on = Toggle(c.enabled), inv = Toggle(c.invites), links = Toggle(c.links), spam = Toggle(c.spam);
  const ml = h('input', { type: 'number', min: 0, max: 50, value: c.mentionLimit, style: 'max-width:140px' });
  const words = h('textarea', { placeholder: 'Ein Wort pro Zeile …' }, c.words.join('\n'));
  const ex = Chips(roleOpts(d.roles), c.exemptRoles), result = h('div');
  el.append(h('div', { class: 'card' },
    Switch(on, 'AutoMod aktiv', 'Beim Speichern werden die Regeln direkt bei Discord angelegt („Abyss · …“).'),
    h('div', { class: 'cols' }, h('div', {}, Switch(inv, 'Invite-Links blocken', 'discord.gg/… und discord.com/invite/…'), Switch(links, 'Alle Links blocken', 'Jeder http(s)-Link wird geblockt.'), Switch(spam, 'Spam-Filter', 'Discords Erkennung für Spam-Nachrichten.')),
      h('div', {}, Field('Mass-Mention-Limit', ml, '0 = aus. Blockt Nachrichten mit mehr Erwähnungen als dieser Wert.'), Field('Ausgenommene Rollen', ex, 'Diese Rollen ignoriert das AutoMod (z. B. Team).'))),
    Field('Verbotene Wörter', words, 'Teile von Wörtern zählen mit (z. B. „idiot“ blockt auch „Vollidioten“).'),
    SaveBtn('Speichern & bei Discord anwenden', async () => {
      const x = await api(gp('/automod'), { method: 'PUT', body: { enabled: on.input.checked, invites: inv.input.checked, links: links.input.checked, spam: spam.input.checked, mentionLimit: ml.value, words: words.value.split('\n'), exemptRoles: ex.get() } });
      G().features.automod = on.input.checked;
      result.replaceChildren(x.errors?.length ? h('div', { class: 'notice' }, h('b', {}, 'Nicht alles hat geklappt:'), h('ul', {}, x.errors.map((e) => h('li', {}, e)))) : h('div', { class: 'notice info' }, `✅ ${x.created} Regel${x.created === 1 ? '' : 'n'} bei Discord aktiv.`));
    }, 'Angewendet ✓'), result));
}

// ---------- Sticky ----------
async function tabSticky(el) {
  el.append(...Title('Sticky-Nachrichten', 'Eine Nachricht, die immer ganz unten im Kanal bleibt – ideal für Regeln und Hinweise.'));
  const list = h('div', { class: 'card', style: 'margin-top:18px' });
  const draw = (rows) => list.replaceChildren(h('h3', {}, 'Aktive Sticky-Nachrichten'), rows.length ? rows.map((s) => {
    const ch = G().channels.find((c) => c.id === s.channel_id);
    return h('div', { class: 'qitem' }, h('div', { class: 't' }, h('b', {}, '#' + (ch?.name ?? 'gelöschter Kanal')), h('div', { class: 'hint' }, (s.title ? s.title + ' · ' : '') + s.text.slice(0, 120))),
      Btn('Entfernen', async () => { const x = await run(() => api(gp(`/sticky/${s.channel_id}`), { method: 'DELETE' }), 'Entfernt ✓'); if (x) { G().features.sticky = x.length > 0; draw(x); } }, 'danger sm'));
  }) : h('div', { class: 'empty' }, 'Noch keine Sticky-Nachrichten.'));
  const rows = await run(() => api(gp('/sticky')));
  if (!rows) return;
  const ch = Select(chanOpts(G().channels), '', 'Kanal wählen …'), title = h('input', { type: 'text', maxlength: 80, placeholder: 'z. B. Regeln' }), text = h('textarea', { maxlength: 1800, placeholder: 'Text der Nachricht …' });
  el.append(h('div', { class: 'card' }, h('h3', {}, 'Neue Sticky-Nachricht'), h('div', { class: 'cols', style: 'margin-top:12px' }, Field('Kanal', ch), Field('Titel', title)), Field('Text', text, 'Ein Kanal kann eine Sticky-Nachricht haben. Speichern überschreibt die alte.'),
    SaveBtn('Posten & festpinnen', async () => { const x = await api(gp('/sticky'), { method: 'PUT', body: { channel_id: ch.value, title: title.value, text: text.value } }); G().features.sticky = true; draw(x); text.value = ''; }, 'Gepostet ✓')), list);
  draw(rows);
}

// ---------- Start ----------
window.addEventListener('hashchange', () => { if (state.me) render(); });
(async () => {
  try { state.me = await api('/me'); } catch { state.me = null; }
  if (state.me) { try { state.status = await api('/status'); } catch {} }
  render();
})();
