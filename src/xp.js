// MEE6-ähnliche Kurve: XP für den Sprung von Level L auf L+1
const needed = (level) => 5 * level * level + 50 * level + 100;

// Gesamt-XP -> Level, aktueller Fortschritt, benötigte XP für das nächste Level
function progress(totalXp) {
  let level = 0;
  let rest = totalXp;
  while (rest >= needed(level)) {
    rest -= needed(level);
    level++;
  }
  return { level, current: rest, needed: needed(level) };
}

function bar(current, total, size = 12) {
  const filled = Math.max(0, Math.min(size, Math.round((current / total) * size)));
  return '▰'.repeat(filled) + '▱'.repeat(size - filled);
}

const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

module.exports = { needed, progress, bar, randInt };
