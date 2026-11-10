const { Events, AuditLogEvent } = require('discord.js');
const config = require('../config');
const { card, payload, linkButton } = require('../ui');

// Wird der Bot über „App hinzufügen" auf einen Server geholt, kennt Discord dabei keinen Access-Token des Nutzers –
// ihn direkt in einen Server zu setzen ist technisch nicht möglich. Stattdessen schicken wir dem, der den Bot
// hinzugefügt hat, eine DM mit dem Einladungslink zum Community-Server.
module.exports = {
  name: Events.GuildCreate,
  async execute(guild) {
    let adder = null;
    try {
      const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.BotAdd, limit: 5 });
      adder = logs.entries.find((e) => e.target?.id === guild.client.user.id)?.executor ?? null;
    } catch {
      /* kein Audit-Log-Recht */
    }
    adder ??= await guild.fetchOwner().then((m) => m.user).catch(() => null);
    if (!adder) return;

    await adder
      .send(
        payload(
          card({
            icon: '🌌',
            title: `Danke, dass du ${config.name} zu ${guild.name} geholt hast!`,
            description: 'Komm auch auf unseren Community-Server – Support, Updates und Events.',
            buttons: [linkButton(`https://discord.gg/${config.joinInvite}`, 'Server beitreten', '🚀')],
          })
        )
      )
      .catch(() => {});
  },
};
