// Musik-Kern: Player-Setup, Events, Steuerung. Wird von den Slash-Commands, den Buttons und dem Dashboard genutzt.
// Alles ist optional: Fehlen Pakete/FFmpeg, startet der Bot trotzdem und meldet "Musik nicht verfügbar".
const config = require('./config');
const { bar } = require('./xp');
const { card, payload, updatePayload, button, val, ButtonStyle } = require('./ui');

let player = null;
const status = { ready: false, reason: 'Noch nicht gestartet', youtube: false };
const REPEAT = ['Aus', 'Song', 'Queue', 'Autoplay'];

const safe = (fn, fallback = null) => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

async function init(client) {
  // FFmpeg aus dem npm-Paket fest verdrahten (sonst findet der Player es unter Windows oft nicht)
  try {
    const ff = require('ffmpeg-static');
    // Nur verwenden, wenn die Datei wirklich existiert (npm blockiert deren Download-Skript manchmal)
    if (ff && !process.env.FFMPEG_PATH && require('node:fs').existsSync(ff)) process.env.FFMPEG_PATH = ff;
  } catch {
    /* ffmpeg-static nicht installiert – System-FFmpeg wird versucht */
  }

  try {
    const { Player } = require('discord-player');
    const { DefaultExtractors } = require('@discord-player/extractor');
    player = new Player(client);
    await player.extractors.loadMulti(DefaultExtractors);
    // Abhängigkeits-Bericht: zeigt, ob FFmpeg, Opus und Verschlüsselung gefunden wurden
    console.log('🔎 Musik-Check:\n' + player.scanDeps());
  } catch (err) {
    status.reason = err.message;
    console.warn('⚠️  Musik deaktiviert:', err.message);
    return;
  }

  try {
    const mod = require('discord-player-youtubei');
    // Je nach Paketversion heißt die Klasse anders
    const Extractor = mod.YoutubeiExtractor ?? mod.YoutubeExtractor ?? mod.default;
    if (!Extractor) throw new Error(`Keine Extractor-Klasse gefunden (Exporte: ${Object.keys(mod).join(', ') || 'keine'})`);
    await player.extractors.register(Extractor, config.youtubeCookie ? { cookie: config.youtubeCookie } : {});
    status.youtube = true;
  } catch (err) {
    console.warn(`⚠️  YouTube-Extractor nicht geladen: ${err.message.split('\n')[0]}`);
    if (/Cannot find module/i.test(err.message)) {
      console.warn('   👉 Es fehlen Pakete. Führe aus: npm install simple-ytdl-core bgutils-js@4 googlevideo@4 youtubei.js');
    }
  }

  registerEvents();
  status.ready = true;
  status.reason = null;
  console.log(`🎵 Musik bereit (YouTube: ${status.youtube ? 'ja' : 'nein'}).`);
}

function registerEvents() {
  const send = (queue, content) => queue.metadata?.channel?.send(content).catch(() => {});

  // Statuswechsel der Sprachverbindung und des Audio-Players in die Konsole schreiben (Fehlersuche bei "Stille")
  const watch = (queue) => {
    const d = queue.dispatcher;
    if (!d || d.__absoluteWatched) return;
    d.__absoluteWatched = true;
    d.voiceConnection?.on?.('stateChange', (o, n) => console.log(`[voice] Verbindung: ${o.status} → ${n.status}`));
    d.audioPlayer?.on?.('stateChange', (o, n) => console.log(`[audio] Player: ${o.status} → ${n.status}`));
    if (process.env.MUSIC_DEBUG) d.voiceConnection?.on?.('debug', (m) => console.log('[voice-debug]', m));
  };
  player.events.on('connection', watch);

  player.events.on('playerStart', (queue, track) => {
    watch(queue);
    console.log(`▶️  Spiele: ${track.title} (${track.source ?? '?'})`);
    send(queue, payload(npCard(queue, track)));
  });

  player.events.on('emptyQueue', (queue) =>
    send(queue, payload(card({ icon: '✅', title: 'Queue abgespielt', description: 'Füge mit `/play` neue Songs hinzu.' })))
  );

  player.events.on('playerError', (queue, error) => {
    console.error('Musik-Fehler (playerError):', error);
    send(queue, payload(card({ icon: '⚠️', title: 'Abspielfehler', description: `Dieser Song konnte nicht abgespielt werden.\n\`${String(error?.message ?? error).slice(0, 300)}\`` })));
  });

  // Song wurde übersprungen, weil der Stream nicht geladen werden konnte (häufigster Grund für "Stille")
  player.events.on('playerSkip', (queue, track, reason, description) => {
    console.error(`Musik-Skip: "${track?.title}" – ${reason}: ${description}`);
    send(queue, payload(card({ icon: '⏭️', title: 'Song übersprungen', description: `**${track?.title ?? 'Song'}** konnte nicht geladen werden.\n\`${String(description ?? reason).slice(0, 300)}\`` })));
  });

  player.events.on('error', (queue, error) => {
    console.error('Queue-Fehler:', error);
    send(queue, payload(card({ icon: '⚠️', title: 'Player-Fehler', description: `\`${String(error?.message ?? error).slice(0, 300)}\`` })));
  });

  if (process.env.MUSIC_DEBUG) player.events.on('debug', (queue, msg) => console.log('[music]', msg));
}

const isReady = () => status.ready;
const getStatus = () => ({ ...status });
const getPlayer = () => player;

function getQueue(guildId) {
  if (!status.ready) return null;
  return require('discord-player').useQueue(guildId);
}

const fmtTrack = (t) => ({
  title: t.title,
  author: t.author,
  url: t.url,
  duration: t.duration,
  thumbnail: t.thumbnail,
  requestedBy: t.requestedBy?.username ?? null,
});

// ---------- Darstellung ----------
function npCard(queue, track = queue.currentTrack) {
  const ts = safe(() => queue.node.getTimestamp());
  const paused = safe(() => queue.node.isPaused(), false);
  const vol = safe(() => queue.node.volume, 100);
  const upcoming = safe(() => queue.tracks.size, 0);

  const progress = ts?.total?.label
    ? `${bar(Number(ts.progress) || 0, 100, 16)}\n${val(ts.current.label)} / ${val(ts.total.label)}`
    : null;

  return card({
    icon: paused ? '⏸️' : '🎵',
    title: paused ? 'Pausiert' : 'Läuft gerade',
    description: `**[${track.title}](${track.url})**${progress ? '\n' + progress : ''}`,
    thumbnail: track.thumbnail,
    fields: [
      { icon: '🎤', label: 'Künstler', value: val(track.author ?? 'Unbekannt') },
      { icon: '⏱️', label: 'Dauer', value: val(track.duration ?? '–') },
      { icon: '🙋', label: 'Angefragt von', value: track.requestedBy ? `<@${track.requestedBy.id}>` : val('–') },
      { icon: '🔁', label: 'Loop', value: val(REPEAT[queue.repeatMode] ?? 'Aus') },
      { icon: '🔊', label: 'Lautstärke', value: val(`${vol}%`) },
      { icon: '📻', label: 'Quelle', value: val(track.source ?? '–') },
      { icon: '📜', label: 'Als Nächstes', value: val(`${upcoming} Song${upcoming === 1 ? '' : 's'}`) },
    ],
    rows: [
      [
        button('music:toggle', paused ? 'Weiter' : 'Pause', paused ? '▶️' : '⏸️', ButtonStyle.Primary),
        button('music:back', null, '⏮️'),
        button('music:skip', null, '⏭️'),
        button('music:stop', null, '⏹️', ButtonStyle.Danger),
      ],
      [
        button('music:loop', null, '🔁'),
        button('music:shuffle', null, '🔀'),
        button('music:vol-', null, '🔉'),
        button('music:vol+', null, '🔊'),
        button('music:queue', null, '📜'),
      ],
    ],
  });
}

function queueCard(queue) {
  const tracks = queue.tracks.toArray();
  const lines = tracks.slice(0, 10).map((t, i) => `**${i + 1}.** [${t.title}](${t.url}) · ${val(t.duration)}`);
  if (tracks.length > 10) lines.push(`… und **${tracks.length - 10}** weitere`);
  const cur = queue.currentTrack;
  return card({
    icon: '📜',
    title: 'Warteschlange',
    description: cur ? `**Jetzt:** [${cur.title}](${cur.url}) · ${val(cur.duration)}` : undefined,
    thumbnail: cur?.thumbnail,
    body: lines.length ? lines.join('\n') : 'Danach ist die Queue leer.',
    footer: `Loop: ${REPEAT[queue.repeatMode] ?? 'Aus'}`,
  });
}

// ---------- Steuerung (Slash-Commands, Buttons, Dashboard) ----------
// Wirft Error mit deutscher Meldung, wenn die Aktion nicht möglich ist.
async function control(guildId, action, value) {
  if (!status.ready) throw new Error('Musik ist nicht verfügbar.');
  const q = getQueue(guildId);
  if (!q || !q.currentTrack) throw new Error('Es läuft gerade keine Musik.');

  switch (action) {
    case 'toggle':
      q.node.setPaused(!q.node.isPaused());
      break;
    case 'pause':
      q.node.setPaused(true);
      break;
    case 'resume':
      q.node.setPaused(false);
      break;
    case 'skip':
      await q.node.skip();
      break;
    case 'back':
      if (!q.history?.previousTrack) throw new Error('Es gibt keinen vorherigen Song.');
      await q.history.back();
      break;
    case 'stop':
      q.delete();
      break;
    case 'shuffle':
      if (q.tracks.size < 2) throw new Error('Zum Mischen braucht die Queue mindestens 2 Songs.');
      q.tracks.shuffle();
      break;
    case 'loop': {
      const next = value != null ? Number(value) : (q.repeatMode + 1) % 3;
      q.setRepeatMode(Math.min(3, Math.max(0, next)));
      break;
    }
    case 'volume': {
      const v = Math.min(100, Math.max(0, Math.round(Number(value))));
      if (Number.isNaN(v)) throw new Error('Ungültige Lautstärke.');
      q.node.setVolume(v);
      break;
    }
    case 'vol+':
      q.node.setVolume(Math.min(100, (q.node.volume ?? 100) + 10));
      break;
    case 'vol-':
      q.node.setVolume(Math.max(0, (q.node.volume ?? 100) - 10));
      break;
    case 'remove': {
      const idx = Number(value) - 1;
      const t = q.tracks.toArray()[idx];
      if (!t) throw new Error('Diese Position gibt es nicht.');
      q.removeTrack(idx);
      return t;
    }
    default:
      throw new Error('Unbekannte Aktion.');
  }
  return q;
}

// Zustand für das Dashboard
function snapshot(guildId) {
  if (!status.ready) return { available: false, reason: status.reason };
  const q = getQueue(guildId);
  if (!q || !q.currentTrack) return { available: true, playing: false };
  const ts = safe(() => q.node.getTimestamp());
  return {
    available: true,
    playing: true,
    paused: safe(() => q.node.isPaused(), false),
    volume: safe(() => q.node.volume, 50),
    repeat: q.repeatMode,
    repeatLabel: REPEAT[q.repeatMode] ?? 'Aus',
    channel: q.channel?.name ?? null,
    progress: ts ? { current: ts.current?.label, total: ts.total?.label, percent: Number(ts.progress) || 0 } : null,
    track: fmtTrack(q.currentTrack),
    queue: q.tracks.toArray().slice(0, 25).map(fmtTrack),
    queueSize: q.tracks.size,
  };
}

// Diagnose für /musicdebug
function debugInfo(guild) {
  const q = getQueue(guild.id);
  const me = guild.members.me;
  const ts = q ? safe(() => q.node.getTimestamp()) : null;
  return {
    ready: status.ready,
    youtube: status.youtube,
    ffmpeg: process.env.FFMPEG_PATH || 'System-FFmpeg',
    playing: !!q?.currentTrack,
    voiceStatus: safe(() => q.dispatcher.voiceConnection.state.status, 'keine Verbindung'),
    audioStatus: safe(() => q.dispatcher.audioPlayer.state.status, 'unbekannt'),
    volume: q ? safe(() => q.node.volume) : null,
    position: ts?.current?.label ?? null,
    source: q?.currentTrack?.source ?? null,
    channel: me?.voice?.channel?.name ?? null,
    serverMute: me?.voice?.serverMute ?? false,
    suppress: me?.voice?.suppress ?? false,
  };
}

// Suchmaschine "nur YouTube" (liefert volle Songs statt 30-Sekunden-Vorschauen von SoundCloud/Spotify)
function youtubeSearchEngine() {
  if (!status.ready || !status.youtube) return null;
  const store = player?.extractors?.store;
  const ext = store && [...store.values()].find((e) => /youtube/i.test(e.identifier));
  return ext ? `ext:${ext.identifier}` : null;
}

function activeCount() {
  if (!status.ready) return 0;
  return safe(() => player.queues.cache.size, 0);
}

module.exports = { youtubeSearchEngine, debugInfo, init, isReady, getStatus, getPlayer, getQueue, control, snapshot, npCard, queueCard, activeCount, REPEAT };
