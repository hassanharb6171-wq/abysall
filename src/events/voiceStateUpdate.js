const { Events } = require('discord.js');
const support = require('../support');

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState) {
    await support.onVoiceState(oldState, newState).catch((e) => console.error('[support] Fehler:', e));
  },
};
