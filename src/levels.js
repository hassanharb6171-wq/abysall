const db = require('./db');
const { progress } = require('./xp');

// Vergibt alle Level-Rollen bis einschließlich `level`. Gibt die neu vergebenen Rollen-IDs zurück.
async function applyLevelRoles(guild, member, level) {
  const earned = [];
  if (!member) return earned;
  for (const lr of db.levelRoles(guild.id)) {
    if (lr.level > level || member.roles.cache.has(lr.role_id)) continue;
    const role = guild.roles.cache.get(lr.role_id);
    if (!role) continue;
    try {
      await member.roles.add(role, `Level ${lr.level} erreicht`);
      earned.push(role.id);
    } catch {
      /* fehlende Rechte / Rollenhierarchie – ignorieren */
    }
  }
  return earned;
}

const levelOf = (xp) => progress(xp).level;

module.exports = { applyLevelRoles, levelOf };
