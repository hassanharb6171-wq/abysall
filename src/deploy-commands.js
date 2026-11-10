const { REST, Routes } = require('discord.js');
const config = require('./config');
const { loadCommands } = require('./loader');

(async () => {
  if (!config.token || !config.clientId) {
    console.error('DISCORD_TOKEN und CLIENT_ID müssen in der .env stehen.');
    process.exit(1);
  }

  const body = [...loadCommands().values()].map((c) => c.data.toJSON());
  const rest = new REST().setToken(config.token);
  const route = config.devGuildId
    ? Routes.applicationGuildCommands(config.clientId, config.devGuildId)
    : Routes.applicationCommands(config.clientId);

  await rest.put(route, { body });
  console.log(`✅ ${body.length} Commands registriert (${config.devGuildId ? 'Dev-Server' : 'global'}).`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
