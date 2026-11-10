const { SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { randInt } = require('../xp');
const { card, payload, updatePayload, notice, button, linkButton, val, ButtonStyle } = require('../ui');
const { fetchJson, memeText } = require('../util');

const SUBS = { memes: '😂 memes', dankmemes: '💀 dankmemes', wholesomememes: '🥰 wholesomememes', ProgrammerHumor: '💻 ProgrammerHumor', me_irl: '🫠 me_irl', ich_iel: '🇩🇪 ich_iel' };
const pick = (a) => a[randInt(0, a.length - 1)];

async function memeCard(sub, nsfwOk) {
  for (let i = 0; i < 4; i++) {
    const m = await fetchJson(`https://meme-api.com/gimme/${encodeURIComponent(sub)}`, 6000).catch(() => null);
    if (!m?.url) continue;
    if ((m.nsfw || m.spoiler) && !nsfwOk) continue;
    return card({
      icon: '😂',
      title: String(m.title).slice(0, 200),
      banner: m.url,
      fields: [{ icon: '👍', label: 'Upvotes', value: val(m.ups ?? 0) }, { icon: '📌', label: 'Subreddit', value: `r/${m.subreddit}` }],
      rows: [[button(`meme:next:${sub}`, 'Nächstes Meme', '🔄', ButtonStyle.Primary), linkButton(m.postLink, 'Auf Reddit', '🔗')]],
    });
  }
  return null;
}

async function memeNext(interaction, _action, sub) {
  await interaction.deferUpdate();
  const c = await memeCard(sub, interaction.channel?.nsfw === true);
  if (!c) return interaction.followUp(notice('😵', 'Kein Meme gefunden', 'Der Meme-Dienst antwortet gerade nicht. Versuch es gleich nochmal.'));
  await interaction.editReply(updatePayload(c));
}

// ---------- Witze & Trivia (ohne externe API) ----------
const JOKES = [
  'Warum können Geister so schlecht lügen? Weil man sie so leicht durchschaut.',
  'Was macht ein Pirat am Computer? Er drückt die Enter-Taste.',
  'Treffen sich zwei Magnete. Sagt der eine: „Ich weiß gar nicht, was ich anziehen soll."',
  'Wieso nehmen Programmierer immer eine Leiter mit? Damit sie auf höhere Ebenen kommen.',
  'Was ist grün und klopft an die Tür? Ein Klopfsalat.',
  'Warum ging der Pilz nicht zur Party? Er war kein Fungi.',
  'Es gibt 10 Arten von Menschen: die, die Binär verstehen, und die, die es nicht tun.',
  'Warum ist Software wie ein Kühlschrank? Wenn man sie öffnet, kommt Licht raus – und manchmal riecht es komisch.',
  'Was sagt ein Null zu einer Acht? „Schicker Gürtel!"',
  'Wie nennt man einen Bumerang, der nicht zurückkommt? Stock.',
  'Was ist der Lieblingssport von Bugs? Debuggen … sie mögen ihn gar nicht.',
  'Der Server ist wie meine Motivation: Nach 5 Minuten schon down.',
];

const TRIVIA = [
  ['Wie viele Planeten hat unser Sonnensystem?', ['7', '8', '9', '10'], 1],
  ['Was ist die Hauptstadt von Australien?', ['Sydney', 'Melbourne', 'Canberra', 'Perth'], 2],
  ['Welches Element hat das chemische Symbol „Au"?', ['Silber', 'Gold', 'Aluminium', 'Argon'], 1],
  ['In welchem Jahr fiel die Berliner Mauer?', ['1987', '1989', '1991', '1993'], 1],
  ['Wie viele Spieler hat eine Fußballmannschaft auf dem Feld?', ['9', '10', '11', '12'], 2],
  ['Welcher ist der größte Ozean der Erde?', ['Atlantik', 'Indischer Ozean', 'Pazifik', 'Arktischer Ozean'], 2],
  ['Wer malte die Mona Lisa?', ['Michelangelo', 'Da Vinci', 'Raffael', 'Van Gogh'], 1],
  ['Wie viele Bits hat ein Byte?', ['4', '8', '16', '32'], 1],
  ['Welches Tier ist das schnellste an Land?', ['Löwe', 'Gepard', 'Pferd', 'Antilope'], 1],
  ['Welche Programmiersprache wurde von Brendan Eich entwickelt?', ['Java', 'Python', 'JavaScript', 'C#'], 2],
  ['Wie heißt der höchste Berg der Erde?', ['K2', 'Mount Everest', 'Kilimandscharo', 'Mont Blanc'], 1],
  ['Wie viele Kontinente gibt es (nach gängiger Zählung)?', ['5', '6', '7', '8'], 2],
  ['Welches Gas atmen Pflanzen bei der Photosynthese auf?', ['Sauerstoff', 'Stickstoff', 'Kohlendioxid', 'Wasserstoff'], 2],
  ['Wie viel ist 12 × 12?', ['124', '132', '144', '156'], 2],
  ['Welches Land hat die meisten Einwohner (2024)?', ['USA', 'Indien', 'China', 'Indonesien'], 1],
];
const trivia = new Map(); // messageId -> { correct, answered:Set, created }
const LETTERS = ['A', 'B', 'C', 'D'];

function triviaCard(q, state = null) {
  const [text, opts, correct] = q;
  const rows = [opts.map((o, i) => button(`trivia:${i}`, `${LETTERS[i]}: ${o}`.slice(0, 80), undefined, state ? (i === correct ? ButtonStyle.Success : ButtonStyle.Secondary) : ButtonStyle.Primary, !!state))];
  return card({ icon: '🧠', title: 'Trivia', description: `**${text}**`, rows, footer: state ? state : 'Richtig = +50 Coins · nur der erste Klick zählt' });
}

async function triviaButton(interaction, idx) {
  const t = trivia.get(interaction.message.id);
  if (!t || Date.now() - t.created > 10 * 60_000) return interaction.reply(notice('⌛', 'Abgelaufen', 'Starte eine neue Frage mit `/trivia`.'));
  if (interaction.user.id !== t.owner) return interaction.reply(notice('🧠', 'Nicht deine Frage', 'Starte mit `/trivia` deine eigene.'));
  trivia.delete(interaction.message.id);
  const right = Number(idx) === t.q[2];
  if (right) db.addCoins(interaction.guildId, interaction.user.id, 50);
  await interaction.update(updatePayload(triviaCard(t.q, right ? '✅ Richtig! +50 Coins' : `❌ Falsch – richtig war: ${t.q[1][t.q[2]]}`)));
}

module.exports = {
  buttons: { meme: memeNext, trivia: triviaButton },

  commands: [
    {
      module: 'fun',
      data: new SlashCommandBuilder()
        .setName('meme')
        .setDescription('Zeigt dir ein zufälliges Meme')
        .addStringOption((o) => o.setName('quelle').setDescription('Subreddit (Standard: memes)').addChoices(...Object.entries(SUBS).map(([v, n]) => ({ name: n, value: v })))),
      async execute(interaction) {
        await interaction.deferReply();
        const c = await memeCard(interaction.options.getString('quelle') ?? 'memes', interaction.channel?.nsfw === true);
        if (!c) return interaction.editReply(notice('😵', 'Kein Meme gefunden', 'Der Meme-Dienst antwortet gerade nicht. Versuch es gleich nochmal.'));
        await interaction.editReply(payload(c));
      },
    },
    {
      module: 'fun',
      data: new SlashCommandBuilder()
        .setName('memegen')
        .setDescription('Erstelle dein eigenes Meme mit Text')
        .addStringOption((o) =>
          o.setName('vorlage').setDescription('Meme-Vorlage').setRequired(true).addChoices(
            { name: 'Drake', value: 'drake' }, { name: 'Distracted Boyfriend', value: 'db' }, { name: 'Two Buttons', value: 'ds' },
            { name: 'Change My Mind', value: 'cmm' }, { name: 'Buzz Lightyear', value: 'buzz' }, { name: 'Doge', value: 'doge' },
            { name: 'Futurama Fry', value: 'fry' }, { name: 'Roll Safe', value: 'rollsafe' }, { name: 'Success Kid', value: 'success' }, { name: 'Is This a Pigeon', value: 'pigeon' }
          )
        )
        .addStringOption((o) => o.setName('oben').setDescription('Text oben').setRequired(true).setMaxLength(80))
        .addStringOption((o) => o.setName('unten').setDescription('Text unten').setMaxLength(80)),
      async execute(interaction) {
        const t = interaction.options.getString('vorlage');
        const url = `https://api.memegen.link/images/${t}/${memeText(interaction.options.getString('oben'))}/${memeText(interaction.options.getString('unten') ?? '_')}.png`;
        await interaction.reply(payload(card({ icon: '🖼️', title: 'Dein Meme', banner: url, footer: `Erstellt von ${interaction.user.username}` })));
      },
    },
    {
      module: 'fun',
      data: new SlashCommandBuilder().setName('joke').setDescription('Ein (schlechter) Witz'),
      async execute(interaction) {
        await interaction.reply(payload(card({ icon: '🤡', title: 'Witz', description: pick(JOKES) })));
      },
    },
    {
      module: 'fun',
      data: new SlashCommandBuilder().setName('trivia').setDescription('Beantworte eine Quizfrage und gewinne 50 Coins').setDMPermission(false),
      async execute(interaction) {
        const q = pick(TRIVIA);
        await interaction.reply(payload(triviaCard(q)));
        const msg = await interaction.fetchReply();
        trivia.set(msg.id, { q, owner: interaction.user.id, created: Date.now() });
      },
    },
  ],
};
