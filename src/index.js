const fs = require('node:fs');
const path = require('node:path');
const { Client, Collection, GatewayIntentBits } = require('discord.js');
const config = require('./config');
const { loadCommands, loadButtons, loadModals } = require('./loader');
const music = require('./music');
const startDashboard = require('../dashboard/server');

if (!config.token) {
  console.error('DISCORD_TOKEN fehlt. Kopiere .env.example nach .env und trage deine Werte ein.');
  process.exit(1);
}

const eventsDir = path.join(__dirname, 'events');

function createClient() {
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildVoiceStates, // Musik
      GatewayIntentBits.GuildMembers, // privilegiert: im Developer Portal aktivieren (Willkommen, Auto-Rolle, Member-Suche)
      // Damit die KI in ihrem Kanal auf jede Nachricht antworten kann. Wird nichts aktiviert, startet der Bot
      // automatisch ohne diesen Intent (Antworten dann nur bei @Erwähnung und /ask).
      ...(config.messageContent ? [GatewayIntentBits.MessageContent] : []),
    ],
  });
  client.commands = new Collection(loadCommands());
  client.buttons = loadButtons();
  client.modals = loadModals();
  for (const file of fs.readdirSync(eventsDir).filter((f) => f.endsWith('.js'))) {
    const event = require(path.join(eventsDir, file));
    if (event.once) client.once(event.name, (...args) => event.execute(...args));
    else client.on(event.name, (...args) => event.execute(...args));
  }
  return client;
}

process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));
// Ein Fehler im Sprach-/Musikteil soll nicht den ganzen Bot beenden
process.on('uncaughtException', (err) => {
  console.error('Unerwarteter Fehler:', err);
  if (/DAVE|davey/i.test(String(err?.message))) {
    console.error('👉 Für Sprachkanäle fehlt ein Paket. Führe aus: npm install @snazzah/davey');
  }
});


async function start() {
  let client = createClient();
  try {
    await client.login(config.token);
  } catch (err) {
    if (config.messageContent && /disallowed intents/i.test(String(err?.message))) {
      console.warn('\n⚠️  „Message Content Intent“ ist im Developer Portal nicht aktiv.');
      console.warn('   Die KI antwortet deshalb vorerst nur auf @Erwähnungen und /ask.');
      console.warn('   Aktivieren: discord.com/developers → deine App → Bot → „Message Content Intent“ AN → Speichern → Bot neu starten.\n');
      config.messageContent = false;
      await client.destroy().catch(() => {});
      client = createClient();
      await client.login(config.token);
    } else {
      throw err;
    }
  }
  await music.init(client); // Musik ist optional: Fehler hier stoppen den Bot nicht
  startDashboard(client);
}

start().catch((err) => {
  console.error('❌ Login fehlgeschlagen:', err?.message ?? err);
  process.exit(1);
});
