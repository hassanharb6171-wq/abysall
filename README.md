# Abyss

Level-, Economy-, Fun-, **Musik**- und Moderations-Bot mit **Discord Components V2** (Container, Section, Thumbnail, Media Gallery, Action Rows – keine Embeds) und einem Web-Dashboard.

## Features

| Bereich | Commands |
|---|---|
| 🏅 Level | `/rank` `/leaderboard` `/rewards` |
| 🪙 Economy | `/daily` `/work` `/balance` `/give` `/slots` `/coinflip` `/rob` |
| 🎮 Fun & Games | `/blackjack` `/rps` `/8ball` `/dice` `/ship` `/choose` `/roast` `/compliment` `/action` |
| 🎵 Musik | `/play` `/pause` `/resume` `/skip` `/back` `/stop` `/queue` `/nowplaying` `/volume` `/loop` `/shuffle` `/remove` |
| 🧰 Utility | `/poll` `/remind` `/avatar` `/userinfo` `/serverinfo` `/botinfo` `/ping` `/help` |
| 🛡️ Moderation | `/warn` `/warnings` `/clearwarns` `/timeout` `/kick` `/ban` `/clear` `/slowmode` `/lock` `/unlock` |
| 🧩 Admin | `/panel` `/giveaway` (start, end, reroll) `/xp` (add, remove, set, reset) |

Dazu: Level-Rollen, Willkommensnachricht, Auto-Rolle und eine Now-Playing-Karte mit Buttons (Pause, Skip, Loop, Shuffle, Lautstärke, Queue).

## Dashboard

- Discord-Login, Serverauswahl, Bot-Status in der Seitenleiste
- **Übersicht** mit Aktivitäts-Chart (14 Tage) und Top 5
- **Module** je Server ein- und ausschaltbar (Leveling, Economy, Fun, Musik)
- **Leveling** (XP, Cooldown, Level-Up-Text), **Level-Rollen**, **Willkommen & Auto-Rolle**
- **Member**: suchen, XP/Coins setzen, hinzufügen, abziehen, zurücksetzen
- **Verwarnungen** ansehen und löschen
- **Musik** live steuern (Play/Pause, Skip, Loop, Shuffle, Lautstärke, Queue)
- **Bestenliste** nach XP oder Coins

## Einrichtung

Voraussetzung: **Node.js 22.13 oder neuer**. Die Datenbank nutzt das in Node eingebaute SQLite, es wird nichts Natives kompiliert. Eine Warnung „SQLite is an experimental feature“ beim Start ist harmlos.

1. Im [Developer Portal](https://discord.com/developers/applications) eine Application anlegen.
2. **Bot** → Token kopieren, **Server Members Intent** aktivieren.
3. **OAuth2** → Client Secret kopieren und unter *Redirects* `http://localhost:3000/callback` eintragen, **Save Changes** nicht vergessen.
4. `.env.example` nach `.env` kopieren und Werte eintragen.
5. Starten:

   ```bash
   npm install
   npm run deploy
   npm start
   ```

6. Bot einladen (Scopes `bot` + `applications.commands`), `/panel` ausführen, Dashboard unter `http://localhost:3000` öffnen.

> Mit `DEV_GUILD_ID` in der `.env` sind neue Commands sofort da. Ohne Wert werden sie global registriert (dauert bis zu einer Stunde).

## Musik

Funktioniert mit `discord-player` v7. FFmpeg (`ffmpeg-static`) und Opus (`mediaplex`) werden über npm mitinstalliert.

- Discord verschlüsselt Sprachkanäle jetzt per „DAVE“. Dafür ist das Paket `@snazzah/davey` nötig (steht in der `package.json`). Kommt der Fehler „DAVE protocol support requires the @snazzah/davey package“, hilft `npm install @snazzah/davey`.
- **„Cannot find module 'simple-ytdl-core'“:** `npm install simple-ytdl-core bgutils-js@4 googlevideo@4 youtubei.js` (steht auch in der `package.json`).
- **Nur eine Instanz starten!** Läuft derselbe Bot zweimal (alter Ordner, zweites Fenster), meldet die Konsole `EADDRINUSE` (Port belegt) und Discord-Fehler wie „Interaction has already been acknowledged“. Alte Instanzen beenden: `Get-Process node | Stop-Process`.
- **„Failed to extract signature decipher algorithm“ / „No results found“:** YouTube hat sein System geändert, die YouTube-Bibliothek ist dann veraltet. Hilft meist: `npm install youtubei.js@latest discord-player-youtubei@latest`. Bis dahin sucht der Bot bei „nichts gefunden“ automatisch auf SoundCloud.
- **Grüner Ring, aber komplett stumm (kein Fehler):** Ursache ist sehr wahrscheinlich `@snazzah/davey` ab Version 0.2.0 (Nov 2026), die Sprach-Verschlüsselung klappt dann nicht mehr. Die `package.json` pinnt deshalb auf `~0.1.0`. In der Konsole beim „Musik-Check“ muss unter `DAVE` eine Version `0.1.x` stehen. Manuell: `npm install @snazzah/davey@0.1.7` (falls nicht gefunden: `npm install "@snazzah/davey@<0.2.0"`).
- **Bot ist im Kanal, aber Stille:** Starte einen Song und führe `/musicdebug` aus (zweimal, ~5 Sekunden Abstand). Der Befehl zeigt Sprachverbindung, Audio-Player und Position und erklärt die wahrscheinliche Ursache. In der Konsole erscheinen dazu `[voice]`- und `[audio]`-Zeilen. Nach dem Update einmal `npm run deploy` ausführen.
- **Ohne YouTube-Extractor** (Konsole: „YouTube-Extractor nicht geladen“) findet `/play` bei Songnamen kaum etwas. Zum Testen der Audio-Kette funktioniert ein direkter **SoundCloud-Link**.
- **Man hört nichts?** Beim Start steht in der Konsole ein „Musik-Check“ mit FFmpeg, Opus und Verschlüsselung (alles sollte gefunden sein). Abspielfehler zeigt der Bot jetzt im Chat. Mehr Details gibt es mit `MUSIC_DEBUG=1` in der `.env`. Prüfe außerdem, dass der Bot nicht serverstumm ist und im Kanal **Sprechen** darf.
- Der Bot muss im Sprachkanal **Verbinden** und **Sprechen** dürfen.
- Quellen: YouTube, SoundCloud, Spotify-Links (über Suche), Direktlinks.
- Falls etwas beim Start nicht lädt, steht der Grund in der Konsole. Der Rest des Bots läuft trotzdem, und `/play` meldet „Musik nicht verfügbar“.
- **YouTube blockiert Server und Heim-IPs gelegentlich.** Dann hilft ein Cookie: in `.env` als `YOUTUBE_COOKIE` eintragen. Falls der YouTube-Extractor Pakete vermisst: `npm install simple-ytdl-core bgutils-js googlevideo`.
- Hinweis: YouTube-Streaming widerspricht den YouTube-Nutzungsbedingungen. Nutze es auf eigene Verantwortung, und für einen öffentlichen Bot sind lizenzierte Quellen die sauberere Wahl.

## Eigene Bilder

`BANNER_URL` (ca. 1200×400) und `LOGO_URL` (quadratisch) in der `.env` setzen, direkte https-Links zu PNG/JPG/GIF.

## Struktur

```
src/
  index.js          Start, Events, Commands, Musik
  ui.js             Components-V2-Helfer (card(), payload(), Buttons)
  db.js             SQLite (node:sqlite) inkl. Migration alter Datenbanken
  music.js          Player, Now-Playing-Karte, Steuerung (auch fürs Dashboard)
  scheduler.js      Giveaways und Erinnerungen
  commands/         eine Datei je Bereich
  events/           ready, interactionCreate, messageCreate, guildMemberAdd
dashboard/
  server.js         Express + Discord OAuth2 + API
  public/index.html Oberfläche
```

## Neuen Command hinzufügen

Datei in `src/commands/` anlegen. Exportiere `data` (SlashCommandBuilder) und `execute(interaction)`, optional `module: 'fun'` (dann im Dashboard abschaltbar) und `buttons: { prefix: handler }` für Buttons mit `customId` `prefix:…`. Danach `npm run deploy`. Mehrere Commands pro Datei gehen über `commands: [...]`.

## Hinweise

- Die Bot-Rolle muss in der Rollenliste **über** Belohnungs- und Moderationsrollen stehen.
- Hinter HTTPS `DASHBOARD_URL` auf die https-Adresse setzen (Cookies werden dann `secure`).
- Die Datenbank liegt in `data.db`. Zum Sichern einfach die Datei kopieren. Beim Update bleiben alle Daten erhalten, neue Spalten werden automatisch ergänzt.


## Neu in dieser Version

- **Items & Handel:** `/shop` `/buy` `/sell` `/inventory` `/flex` `/crate` `/fish` `/weekly` `/deposit` `/withdraw` und `/trade` (Angebot per Eingabefenster, Gegenangebot, Annehmen/Ablehnen, atomarer Tausch).
- **Aktionen mit GIF:** `/hug` `/kiss` `/kill` `/slap` `/pat` `/highfive` und `/action` (bite, cuddle, poke, bonk, kick, yeet, …) – GIFs von waifu.pics (Fallback nekos.best).
- **Memes & Fun:** `/meme`, `/memegen`, `/joke`, `/trivia`.
- **Utility:** `/weather` `/calc` `/qr` `/color` `/afk` `/profile` `/invite`.
- **Admin & Moderation:** `/announce` `/say` `/role` `/nick` `/coins` `/item` `/xpevent` `/setlogs` `/unban` `/unwarn` `/nuke`, `/clear` mit User-Filter, Mod-Log-Kanal (auch im Dashboard).
- **Auto-Join:** Wer Abyss über den Einladungslink (`<DASHBOARD_URL>/add`, auch `/invite`) autorisiert oder sich im Dashboard anmeldet, wird automatisch dem Server aus `JOIN_INVITE` (Standard: `elitedistrict`) hinzugefügt. Voraussetzung: Abyss ist auf diesem Server, und im Developer Portal ist der Redirect gesetzt. Der Scope `guilds.join` wird auf dem Discord-Zustimmungsbildschirm angezeigt.
- Nach dem Update einmal `npm.cmd run deploy` ausführen (neue Commands, 93 von max. 100).
- Meme-, GIF-, Wetter- und QR-Commands nutzen externe Dienste und brauchen Internet.


## Neues Dashboard, KI-Support & Support-Warteraum

- **Dashboard** komplett neu: heller Look mit Sidebar, Dunkelmodus, Aktivitäts-Chart (7/30/90 Tage), Nutzungs-Donut, Funktions-Status und Server-Auswahl.
- **KI-Support** (Dashboard → Support → KI-Support): Wissen/FAQ und Ton hinterlegen, Kanäle wählen, Live-Test. Braucht einen KI-Key in der `.env`: kostenlos `GEMINI_API_KEY` (aistudio.google.com/apikey) oder `GROQ_API_KEY` (console.groq.com), bezahlt `ANTHROPIC_API_KEY`. Ohne `MESSAGE_CONTENT=true` antwortet die KI auf @Erwähnungen und `/ask`; mit der Option liest sie alle Nachrichten in den gewählten Kanälen (dafür im Developer Portal unter *Bot* den **Message Content Intent** aktivieren).
- **Support-Warteraum**: Member betreten einen Sprachkanal → Team bekommt eine Karte mit Ping → „Annehmen“ erstellt einen privaten Sprachkanal und verschiebt den Member. Bot-Rechte: *Mitglieder verschieben*, *Kanäle verwalten*.
- **AutoMod**: legt Discords eigene AutoMod-Regeln an (Invite-Links, Links, Spam, Mass-Mentions, Wortfilter). Bot-Recht: *Server verwalten*.
- **Sticky-Nachrichten**: bleiben ganz unten im Kanal.
- Der Einladungslink (`/add`) fragt jetzt mehr Rechte an (u. a. Server verwalten, Mitglieder verschieben, Kanäle verwalten). Auf bestehenden Servern den Bot einmal über `/add` neu autorisieren oder die Rechte in der Rollenverwaltung ergänzen.
- Nach dem Update: `npm.cmd run deploy` (95 von max. 100 Commands).

### KI-Kanal
Im Dashboard unter **KI-Support** wählst du den Kanal („📍 KI-Kanal“). Sobald dort jemand schreibt oder fragt, antwortet die KI automatisch. Dafür braucht der Bot den **Message Content Intent** (Developer Portal → Bot → einschalten). Ist er aus, startet der Bot trotzdem und das Dashboard zeigt einen Hinweis.
