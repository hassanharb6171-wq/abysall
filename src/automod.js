const { AutoModerationRuleEventType, AutoModerationRuleTriggerType, AutoModerationActionType } = require('discord.js');
const db = require('./db');

const PREFIX = 'Abyss · ';
const DEFAULTS = { enabled: false, invites: true, links: false, spam: true, mentionLimit: 0, words: [], exemptRoles: [] };
const getConfig = (guildId) => db.getFeature(guildId, 'automod', DEFAULTS);

// Nutzt Discords eigenes AutoMod (kein Message-Content-Intent nötig, wirkt sofort und serverseitig).
async function sync(guild, cfg) {
  const result = { created: 0, errors: [] };
  const existing = await guild.autoModerationRules.fetch().catch((e) => {
    result.errors.push('Regeln konnten nicht gelesen werden – dem Bot fehlt „Server verwalten“.');
    return null;
  });
  if (!existing) return result;
  for (const r of existing.values()) if (r.name.startsWith(PREFIX)) await r.delete('Abyss AutoMod-Sync').catch(() => {});
  if (!cfg.enabled) return result;

  const logId = db.getSettings(guild.id).log_channel;
  const actions = [{ type: AutoModerationActionType.BlockMessage, metadata: { customMessage: 'Diese Nachricht wurde vom Abyss-AutoMod blockiert.' } }];
  if (logId && guild.channels.cache.has(logId)) actions.push({ type: AutoModerationActionType.SendAlertMessage, metadata: { channel: logId } });
  const exemptRoles = cfg.exemptRoles.filter((id) => guild.roles.cache.has(id)).slice(0, 20);
  const base = { eventType: AutoModerationRuleEventType.MessageSend, actions, enabled: true, exemptRoles, reason: 'Abyss AutoMod' };

  const rules = [];
  if (cfg.invites) rules.push({ name: `${PREFIX}Invite-Links`, triggerType: AutoModerationRuleTriggerType.Keyword, triggerMetadata: { regexPatterns: ['(discord\\.gg|discord(app)?\\.com/invite)/[a-z0-9-]+'] } });
  if (cfg.links) rules.push({ name: `${PREFIX}Links`, triggerType: AutoModerationRuleTriggerType.Keyword, triggerMetadata: { regexPatterns: ['https?://\\S+'] } });
  const words = cfg.words.map((w) => w.trim().toLowerCase()).filter(Boolean).slice(0, 500);
  if (words.length) rules.push({ name: `${PREFIX}Wortfilter`, triggerType: AutoModerationRuleTriggerType.Keyword, triggerMetadata: { keywordFilter: words.map((w) => `*${w}*`) } });
  if (cfg.spam) rules.push({ name: `${PREFIX}Spam`, triggerType: AutoModerationRuleTriggerType.Spam });
  if (cfg.mentionLimit > 0) rules.push({ name: `${PREFIX}Mass-Mentions`, triggerType: AutoModerationRuleTriggerType.MentionSpam, triggerMetadata: { mentionTotalLimit: Math.min(50, cfg.mentionLimit) } });

  for (const rule of rules) {
    try {
      await guild.autoModerationRules.create({ ...base, ...rule });
      result.created++;
    } catch (e) {
      result.errors.push(`${rule.name.replace(PREFIX, '')}: ${e.message}`);
    }
  }
  return result;
}

module.exports = { DEFAULTS, getConfig, sync };
