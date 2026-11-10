const { SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { card, payload, notice, val } = require('../ui');
const { fetchJson } = require('../util');

// Aktion → [Verb-Text, Emoji, waifu.pics-Kategorie, nekos.best-Kategorie, nicht bei sich selbst?]
const ACTIONS = {
  hug: ['umarmt', '🤗', 'hug', 'hug', false],
  kiss: ['küsst', '💋', 'kiss', 'kiss', false],
  kill: ['tötet', '🔪', 'kill', 'shoot', true],
  slap: ['schlägt', '👋', 'slap', 'slap', true],
  pat: ['streichelt', '🥰', 'pat', 'pat', false],
  highfive: ['gibt ein High Five an', '🙌', 'highfive', 'highfive', false],
  bite: ['beißt', '😬', 'bite', 'bite', true],
  cuddle: ['kuschelt mit', '🫂', 'cuddle', 'cuddle', false],
  poke: ['stupst', '👉', 'poke', 'poke', false],
  bonk: ['bonkt', '🔨', 'bonk', 'punch', true],
  kick: ['tritt', '🦶', 'kick', 'kick', true],
  yeet: ['yeetet', '🚀', 'yeet', 'yeet', true],
  lick: ['leckt', '👅', 'lick', 'lick', false],
  wave: ['winkt', '👋', 'wave', 'wave', false],
  dance: ['tanzt mit', '💃', 'dance', 'dance', false],
  cry: ['weint wegen', '😭', 'cry', 'cry', false],
  smile: ['lächelt', '😊', 'smile', 'smile', false],
};
const SELF_TEXT = {
  hug: 'umarmt sich selbst', kiss: 'küsst sich selbst im Spiegel', pat: 'streichelt sich selbst', highfive: 'gibt sich selbst ein High Five',
  cuddle: 'kuschelt mit dem Kissen', poke: 'stupst sich selbst', lick: 'leckt sich selbst … okay', wave: 'winkt in die Runde', dance: 'tanzt alleine', cry: 'weint ganz allein', smile: 'lächelt vor sich hin',
};
const BOT_TEXT = 'Ich bin nur ein Bot, aber danke! 🤖';

async function gifFor(key) {
  const [, , waifu, neko] = ACTIONS[key];
  const a = await fetchJson(`https://api.waifu.pics/sfw/${waifu}`, 5000).catch(() => null);
  if (a?.url) return a.url;
  const b = await fetchJson(`https://nekos.best/api/v2/${neko}`, 5000).catch(() => null);
  return b?.results?.[0]?.url ?? null;
}

async function runAction(interaction, key) {
  const [verb, emoji, , , noSelf] = ACTIONS[key];
  const from = interaction.user;
  const to = interaction.options.getUser('user') ?? from;

  if (noSelf && to.id === from.id) return interaction.reply(notice(emoji, 'Lass das', `Du kannst das nicht bei dir selbst machen. Such dir jemand anderen!`));
  if (to.bot && to.id === interaction.client.user.id && noSelf) return interaction.reply(notice('🛡️', 'Nope', 'Mich kriegst du nicht. 😎'));

  await interaction.deferReply();
  const url = await gifFor(key);
  const self = to.id === from.id;
  const text = self ? `**${from.displayName ?? from.username}** ${SELF_TEXT[key] ?? verb}` : `**${from.displayName ?? from.username}** ${verb} **${to.displayName ?? to.username}**`;
  const n = self ? null : db.bumpAction(interaction.guildId, from.id, to.id, key);
  await interaction.editReply(
    payload(
      card({
        icon: emoji,
        title: text,
        description: n ? `${val(n + '×')} insgesamt` : undefined,
        banner: url ?? undefined,
        footer: url ? undefined : 'GIF-Dienst gerade nicht erreichbar',
      }),
      { mentions: [] }
    )
  );
}

const single = (key, desc) => ({
  module: 'fun',
  data: new SlashCommandBuilder().setName(key).setDescription(desc).setDMPermission(false).addUserOption((o) => o.setName('user').setDescription('An wen?').setRequired(true)),
  execute: (i) => runAction(i, key),
});

module.exports = {
  commands: [
    single('hug', 'Umarme jemanden 🤗'),
    single('kiss', 'Küss jemanden 💋'),
    single('kill', 'Töte jemanden (nur Spaß!) 🔪'),
    single('slap', 'Gib jemandem eine Ohrfeige 👋'),
    single('pat', 'Streichle jemanden 🥰'),
    single('highfive', 'Gib jemandem ein High Five 🙌'),
    {
      module: 'fun',
      data: new SlashCommandBuilder()
        .setName('action')
        .setDescription('Weitere Aktionen mit GIF')
        .setDMPermission(false)
        .addStringOption((o) =>
          o.setName('aktion').setDescription('Was willst du tun?').setRequired(true).addChoices(
            ...['bite', 'cuddle', 'poke', 'bonk', 'kick', 'yeet', 'lick', 'wave', 'dance', 'cry', 'smile'].map((k) => ({ name: `${ACTIONS[k][1]} ${k}`, value: k }))
          )
        )
        .addUserOption((o) => o.setName('user').setDescription('An wen? (Standard: du selbst)')),
      execute: (i) => runAction(i, i.options.getString('aktion')),
    },
    {
      module: 'fun',
      data: new SlashCommandBuilder().setName('interactions').setDescription('Wie oft hast du andere umarmt, geküsst, …?').setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Anderer Member')),
      async execute(interaction) {
        const u = interaction.options.getUser('user') ?? interaction.user;
        const rows = db.db.prepare('SELECT action, SUM(n) AS given FROM action_counts WHERE guild_id = ? AND from_id = ? GROUP BY action ORDER BY given DESC').all(interaction.guildId, u.id);
        const recv = db.db.prepare('SELECT action, SUM(n) AS got FROM action_counts WHERE guild_id = ? AND to_id = ? GROUP BY action ORDER BY got DESC').all(interaction.guildId, u.id);
        const fmt = (list, k) => list.map((r) => `${ACTIONS[r.action]?.[1] ?? '•'} ${r.action} · ${val(r[k] + '×')}`).join('\n') || '–';
        await interaction.reply(
          payload(
            card({
              icon: '💞',
              title: `Interaktionen von ${u.displayName ?? u.username}`,
              thumbnail: u.displayAvatarURL({ size: 256, extension: 'png' }),
              fields: [{ icon: '📤', label: 'Verteilt', value: fmt(rows, 'given') }, { icon: '📥', label: 'Erhalten', value: fmt(recv, 'got') }],
            })
          )
        );
      },
    },
  ],
};
