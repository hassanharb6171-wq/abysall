const { Events, MessageFlags } = require('discord.js');
const db = require('../db');
const { notice } = require('../ui');

const MODULE_LABEL = { leveling: 'Leveling', economy: 'Economy', fun: 'Fun & Games', music: 'Musik' };

// Prüft, ob das Modul eines Commands auf dem Server aktiv ist (im Dashboard schaltbar)
function moduleOff(interaction, mod) {
  if (!mod || !interaction.guildId) return false;
  return db.getSettings(interaction.guildId)[`m_${mod}`] === 0;
}

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction) {
    const { commands, buttons, modals } = interaction.client;

    try {
      if (interaction.isChatInputCommand()) {
        const command = commands.get(interaction.commandName);
        if (!command) return;
        if (moduleOff(interaction, command.module)) {
          return interaction.reply(notice('🔒', 'Modul deaktiviert', `Das Modul **${MODULE_LABEL[command.module]}** ist auf diesem Server ausgeschaltet.`));
        }
        db.bumpUsage(interaction.guildId, 'commands');
        return await command.execute(interaction);
      }

      if (interaction.isAutocomplete()) {
        const command = commands.get(interaction.commandName);
        if (command?.autocomplete) await command.autocomplete(interaction).catch(() => interaction.respond([]).catch(() => {}));
        return;
      }

      if (interaction.isModalSubmit()) {
        const [prefix, ...parts] = interaction.customId.split(':');
        const handler = modals.get(prefix);
        db.bumpUsage(interaction.guildId, 'modals');
        if (handler) return await handler(interaction, ...parts);
        return;
      }

      if (interaction.isButton()) {
        const [prefix, ...parts] = interaction.customId.split(':');
        const handler = buttons.get(prefix);
        db.bumpUsage(interaction.guildId, 'buttons');
        if (handler) return await handler(interaction, ...parts);
      }
    } catch (err) {
      console.error(`Fehler bei ${interaction.commandName ?? interaction.customId}:`, err);
      const msg = notice('⚠️', 'Da ist etwas schiefgelaufen', 'Bitte versuche es gleich noch einmal.');
      if (interaction.deferred || interaction.replied) await interaction.followUp({ ...msg, flags: msg.flags | MessageFlags.Ephemeral }).catch(() => {});
      else await interaction.reply(msg).catch(() => {});
    }
  },
};
