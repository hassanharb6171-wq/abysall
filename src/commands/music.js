const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { QueryType } = require('discord-player');
const db = require('../db');
const music = require('../music');
const { card, payload, updatePayload, notice, val } = require('../ui');

const err = (title, msg) => notice('🎵', title, msg);

// Nutzer muss im Sprachkanal sein (und im gleichen wie der Bot)
function checkVoice(interaction) {
  const vc = interaction.member?.voice?.channel;
  if (!vc) return { error: err('Kein Sprachkanal', 'Tritt zuerst einem Sprachkanal bei.') };
  const botVc = interaction.guild.members.me?.voice?.channel;
  if (botVc && botVc.id !== vc.id) return { error: err('Falscher Kanal', `Ich spiele gerade in <#${botVc.id}>.`) };
  return { vc };
}

const unavailable = () =>
  err('Musik nicht verfügbar', `Der Musik-Player konnte nicht gestartet werden: ${music.getStatus().reason ?? 'unbekannter Fehler'}\nPrüfe die Konsole des Bots.`);

// Wrapper für einfache Steuer-Commands
const simple = (name, description, action, okText, extra = (b) => b) => ({
  module: 'music',
  data: extra(new SlashCommandBuilder().setName(name).setDescription(description).setDMPermission(false)),
  async execute(interaction) {
    if (!music.isReady()) return interaction.reply(unavailable());
    const v = checkVoice(interaction);
    if (v.error) return interaction.reply(v.error);
    try {
      await music.control(interaction.guildId, action);
      await interaction.reply(payload(card({ icon: okText[0], title: okText[1] }), { ephemeral: false }));
    } catch (e) {
      await interaction.reply(err('Nicht möglich', e.message));
    }
  },
});

const commands = [
  {
    module: 'music',
    data: new SlashCommandBuilder()
      .setName('play')
      .setDescription('Spielt einen Song oder eine Playlist (Name oder Link)')
      .setDMPermission(false)
      .addStringOption((o) => o.setName('suche').setDescription('Songname oder Link').setRequired(true).setMaxLength(300)),

    async execute(interaction) {
      if (!music.isReady()) return interaction.reply(unavailable());
      const v = checkVoice(interaction);
      if (v.error) return interaction.reply(v.error);

      const perms = v.vc.permissionsFor(interaction.guild.members.me);
      if (!perms?.has(PermissionFlagsBits.Connect) || !perms?.has(PermissionFlagsBits.Speak)) {
        return interaction.reply(err('Keine Rechte', 'Mir fehlen die Rechte **Verbinden** und **Sprechen** in diesem Kanal.'));
      }

      await interaction.deferReply();
      const query = interaction.options.getString('suche');
      const settings = db.getSettings(interaction.guildId);

      try {
        const player = music.getPlayer();
        const isUrl = /^https?:\/\//i.test(query.trim());
        const yt = music.youtubeSearchEngine();
        const errors = [];

        // Sucht nur (spielt noch nichts ab). Gibt { r, label } zurück oder null.
        const trySearch = async (label, engine, q = query) => {
          try {
            const r = await player.search(q, { requestedBy: interaction.user, searchEngine: engine });
            if (r?.tracks?.length) return { r, label };
            errors.push(`${label}: keine Treffer`);
          } catch (e) {
            errors.push(`${label}: ${String(e?.message ?? e).split('\n')[0].slice(0, 140)}`);
          }
          return null;
        };

        // Songnamen: YouTube (volle Songs) → Auto → SoundCloud. Links gehen direkt an Auto.
        let found = null;
        if (!isUrl && yt) found = await trySearch('YouTube', yt);
        if (!found) found = await trySearch('Auto', QueryType.AUTO);
        if (!found && !isUrl) found = await trySearch('SoundCloud', QueryType.SOUNDCLOUD_SEARCH);
        if (!found) throw new Error(errors.join(' | ') || 'Keine Treffer');

        // Spotify/Apple Music liefern nur 30-Sekunden-Vorschauen → denselben Song auf YouTube suchen
        let { r: search, label } = found;
        const firstTrack = search.tracks[0];
        if (yt && !search.playlist && ['spotify', 'apple_music'].includes(firstTrack.source)) {
          const alt = await trySearch('YouTube (Ersatz)', yt, `${firstTrack.author} ${firstTrack.title}`);
          if (alt) ({ r: search, label } = alt);
        }
        console.log(`🔎 /play "${query}" → ${search.tracks[0].source} (${label})${errors.length ? ' | ' + errors.join(' | ') : ''}`);

        const { track, searchResult } = await player.play(v.vc, search, {
          requestedBy: interaction.user,
          nodeOptions: {
            metadata: { channel: interaction.channel, requestedBy: interaction.user },
            volume: settings.music_volume,
            selfDeaf: true,
            leaveOnEmpty: true,
            leaveOnEmptyCooldown: 60_000,
            leaveOnEnd: true,
            leaveOnEndCooldown: 60_000,
            leaveOnStop: true,
          },
        });

        const playlist = searchResult?.playlist;
        const c = card({
          icon: '➕',
          title: playlist ? 'Playlist hinzugefügt' : 'Zur Queue hinzugefügt',
          description: playlist
            ? `**${playlist.title ?? 'Playlist'}** · ${val(searchResult.tracks.length + ' Songs')}`
            : `**[${track.title}](${track.url})**`,
          thumbnail: track.thumbnail,
          fields: [
            { icon: '🎤', label: 'Künstler', value: val(track.author ?? 'Unbekannt') },
            { icon: '⏱️', label: 'Dauer', value: val(track.duration ?? '–') },
          ],
          footer: `Quelle: ${track.source ?? label}${errors.length ? ` · ${errors.join(' | ').slice(0, 220)}` : ''}`,
        });
        await interaction.editReply(updatePayload(c));
      } catch (e) {
        console.error('Play-Fehler:', e);
        await interaction.editReply(
          updatePayload(
            card({
              icon: '❌',
              title: 'Nichts gefunden oder nicht abspielbar',
              description: music.getStatus().youtube
                ? 'Versuche einen anderen Suchbegriff oder einen direkten Link (YouTube, SoundCloud, …).'
                : 'YouTube ist gerade nicht geladen (Details in der Bot-Konsole). Nutze einen **SoundCloud-Link** oder einen Songnamen.',
            })
          )
        );
      }
    },
  },

  {
    module: 'music',
    data: new SlashCommandBuilder()
      .setName('musicdebug')
      .setDescription('Diagnose: Warum hört man nichts? (Admin)')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .setDMPermission(false),
    async execute(interaction) {
      if (!music.isReady()) return interaction.reply(unavailable());
      const d = music.debugInfo(interaction.guild);

      const hints = [];
      if (!d.playing) hints.push('Starte zuerst einen Song mit `/play` und führe den Befehl dann erneut aus.');
      else {
        if (d.voiceStatus !== 'ready') hints.push(`Die Sprachverbindung ist **${d.voiceStatus}** statt **ready**. Das deutet auf Firewall, VPN oder IPv6 hin (UDP-Verkehr blockiert) oder auf ein DAVE-Problem.`);
        if (d.serverMute) hints.push('Der Bot ist **serverstumm**. Rechtsklick auf den Bot → „Stummschaltung aufheben“.');
        if (d.suppress) hints.push('Der Bot ist **unterdrückt** (Stage-Kanal). Gib ihm das Rederecht.');
        if (d.volume === 0) hints.push('Die Lautstärke ist **0**. Nutze `/volume 80`.');
        if (d.voiceStatus === 'ready' && d.audioStatus === 'playing') {
          hints.push('Verbindung und Player sind in Ordnung. **Führe den Befehl in ~5 Sekunden nochmal aus:** Ändert sich die Position, sendet der Bot Audio. Dann liegt es bei dir lokal: Rechtsklick auf den Bot im Sprachkanal → Benutzerlautstärke prüfen, und Discord → Einstellungen → Sprache → Ausgabegerät.');
        }
        if (d.audioStatus === 'buffering' || d.audioStatus === 'idle') hints.push(`Der Audio-Player steht auf **${d.audioStatus}**: Der Stream (FFmpeg) liefert keine Daten.`);
      }

      const c = card({
        icon: '🩺',
        title: 'Musik-Diagnose',
        fields: [
          { icon: '🔌', label: 'Sprachverbindung', value: val(d.voiceStatus) },
          { icon: '🎧', label: 'Audio-Player', value: val(d.audioStatus) },
          { icon: '⏱️', label: 'Position', value: val(d.position ?? '–') },
          { icon: '🔊', label: 'Lautstärke', value: val(d.volume ?? '–') },
          { icon: '📻', label: 'Quelle', value: val(d.source ?? '–') },
          { icon: '🔈', label: 'Kanal', value: val(d.channel ?? '–') },
          { icon: '🎬', label: 'FFmpeg', value: val(d.ffmpeg.length > 40 ? '…' + d.ffmpeg.slice(-38) : d.ffmpeg) },
          { icon: '▶️', label: 'YouTube', value: val(d.youtube ? 'geladen' : 'nicht geladen') },
        ],
        body: hints.length ? hints.map((h) => `• ${h}`).join('\n') : 'Keine Auffälligkeiten.',
      });
      await interaction.reply(payload(c, { ephemeral: true }));
    },
  },

  simple('pause', 'Pausiert die Musik', 'pause', ['⏸️', 'Pausiert']),
  simple('resume', 'Setzt die Musik fort', 'resume', ['▶️', 'Weiter geht’s']),
  simple('skip', 'Überspringt den aktuellen Song', 'skip', ['⏭️', 'Übersprungen']),
  simple('back', 'Spielt den vorherigen Song', 'back', ['⏮️', 'Zurück zum vorherigen Song']),
  simple('stop', 'Stoppt die Musik und leert die Queue', 'stop', ['⏹️', 'Gestoppt']),
  simple('shuffle', 'Mischt die Warteschlange', 'shuffle', ['🔀', 'Queue gemischt']),

  {
    module: 'music',
    data: new SlashCommandBuilder().setName('nowplaying').setDescription('Zeigt den aktuellen Song').setDMPermission(false),
    async execute(interaction) {
      const q = music.getQueue(interaction.guildId);
      if (!q?.currentTrack) return interaction.reply(err('Stille', 'Es läuft gerade nichts.'));
      await interaction.reply(payload(music.npCard(q)));
    },
  },

  {
    module: 'music',
    data: new SlashCommandBuilder().setName('queue').setDescription('Zeigt die Warteschlange').setDMPermission(false),
    async execute(interaction) {
      const q = music.getQueue(interaction.guildId);
      if (!q?.currentTrack) return interaction.reply(err('Stille', 'Die Queue ist leer.'));
      await interaction.reply(payload(music.queueCard(q), { ephemeral: true }));
    },
  },

  {
    module: 'music',
    data: new SlashCommandBuilder()
      .setName('volume')
      .setDescription('Stellt die Lautstärke ein (0–100)')
      .setDMPermission(false)
      .addIntegerOption((o) => o.setName('prozent').setDescription('0–100').setRequired(true).setMinValue(0).setMaxValue(100)),
    async execute(interaction) {
      if (!music.isReady()) return interaction.reply(unavailable());
      const v = checkVoice(interaction);
      if (v.error) return interaction.reply(v.error);
      try {
        const vol = interaction.options.getInteger('prozent');
        await music.control(interaction.guildId, 'volume', vol);
        await interaction.reply(payload(card({ icon: '🔊', title: `Lautstärke: ${vol}%` })));
      } catch (e) {
        await interaction.reply(err('Nicht möglich', e.message));
      }
    },
  },

  {
    module: 'music',
    data: new SlashCommandBuilder()
      .setName('loop')
      .setDescription('Wiederholungsmodus')
      .setDMPermission(false)
      .addIntegerOption((o) =>
        o
          .setName('modus')
          .setDescription('Modus')
          .setRequired(true)
          .addChoices({ name: 'Aus', value: 0 }, { name: 'Song', value: 1 }, { name: 'Queue', value: 2 }, { name: 'Autoplay', value: 3 })
      ),
    async execute(interaction) {
      if (!music.isReady()) return interaction.reply(unavailable());
      const v = checkVoice(interaction);
      if (v.error) return interaction.reply(v.error);
      try {
        const mode = interaction.options.getInteger('modus');
        await music.control(interaction.guildId, 'loop', mode);
        await interaction.reply(payload(card({ icon: '🔁', title: `Loop: ${music.REPEAT[mode]}` })));
      } catch (e) {
        await interaction.reply(err('Nicht möglich', e.message));
      }
    },
  },

  {
    module: 'music',
    data: new SlashCommandBuilder()
      .setName('remove')
      .setDescription('Entfernt einen Song aus der Queue')
      .setDMPermission(false)
      .addIntegerOption((o) => o.setName('position').setDescription('Position laut /queue').setRequired(true).setMinValue(1)),
    async execute(interaction) {
      if (!music.isReady()) return interaction.reply(unavailable());
      const v = checkVoice(interaction);
      if (v.error) return interaction.reply(v.error);
      try {
        const t = await music.control(interaction.guildId, 'remove', interaction.options.getInteger('position'));
        await interaction.reply(payload(card({ icon: '🗑️', title: 'Entfernt', description: `**${t.title}**` })));
      } catch (e) {
        await interaction.reply(err('Nicht möglich', e.message));
      }
    },
  },
];

// Buttons der Now-Playing-Karte: customId "music:<aktion>"
const buttons = {
  async music(interaction, action) {
    if (!music.isReady()) return interaction.reply(unavailable());

    if (action === 'queue') {
      const q = music.getQueue(interaction.guildId);
      if (!q?.currentTrack) return interaction.reply(err('Stille', 'Die Queue ist leer.'));
      return interaction.reply(payload(music.queueCard(q), { ephemeral: true }));
    }

    const v = checkVoice(interaction);
    if (v.error) return interaction.reply(v.error);

    try {
      await music.control(interaction.guildId, action);
    } catch (e) {
      return interaction.reply(err('Nicht möglich', e.message));
    }

    // Karte aktualisieren (Pause-Status, Loop, Lautstärke); bei Skip/Stop kommt die neue Karte über das Player-Event
    const q = music.getQueue(interaction.guildId);
    if (['toggle', 'loop', 'shuffle', 'vol+', 'vol-'].includes(action) && q?.currentTrack) {
      return interaction.update(updatePayload(music.npCard(q)));
    }
    return interaction.deferUpdate();
  },
};

module.exports = { commands, buttons };
