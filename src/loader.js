const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, 'commands');
const files = () => fs.readdirSync(dir).filter((f) => f.endsWith('.js'));

// Lädt alle Commands aus src/commands (eine Datei kann mehrere über `commands: []` exportieren).
// Jeder Command kann `module` ('leveling' | 'economy' | 'fun' | 'music') setzen, damit er im Dashboard abschaltbar ist.
function loadCommands() {
  const map = new Map();
  for (const file of files()) {
    const mod = require(path.join(dir, file));
    const list = mod.commands ?? [mod];
    for (const cmd of list) {
      if (cmd?.data && typeof cmd.execute === 'function') map.set(cmd.data.name, cmd);
    }
  }
  return map;
}

// Button-Handler: eine Datei exportiert `buttons: { prefix: async (interaction, ...parts) => {} }`
// customId-Format: "prefix:teil1:teil2"
function loadButtons() {
  const map = new Map();
  for (const file of files()) {
    const mod = require(path.join(dir, file));
    for (const [prefix, handler] of Object.entries(mod.buttons ?? {})) map.set(prefix, handler);
  }
  return map;
}

// Modal-Handler (Eingabefenster): `modals: { prefix: async (interaction, ...parts) => {} }`
function loadModals() {
  const map = new Map();
  for (const file of files()) {
    const mod = require(path.join(dir, file));
    for (const [prefix, handler] of Object.entries(mod.modals ?? {})) map.set(prefix, handler);
  }
  return map;
}

module.exports = { loadCommands, loadButtons, loadModals };
