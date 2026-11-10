const { Events, ActivityType } = require('discord.js');
const scheduler = require('../scheduler');

module.exports = {
  name: Events.ClientReady,
  once: true,
  execute(client) {
    console.log(`✅ Eingeloggt als ${client.user.tag} auf ${client.guilds.cache.size} Server(n).`);
    client.user.setActivity('/help · Abyss 🚀', { type: ActivityType.Playing });
    require('../support').cleanup();
    scheduler.start(client); // Giveaways & Erinnerungen
  },
};
