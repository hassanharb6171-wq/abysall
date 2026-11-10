const { SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { randInt, bar } = require('../xp');
const { card, payload, updatePayload, notice, button, val, ButtonStyle } = require('../ui');
const { fmtNum } = require('../util');

// ---------------- Blackjack ----------------
const SUITS = ['♠️', '♥️', '♦️', '♣️'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const games = new Map(); // "guild:user" -> Spiel
const GAME_TTL = 10 * 60_000;

function newDeck() {
  const deck = SUITS.flatMap((s) => RANKS.map((r) => ({ r, s })));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
function handValue(hand) {
  let total = 0;
  let aces = 0;
  for (const { r } of hand) {
    if (r === 'A') { aces++; total += 11; }
    else if (['J', 'Q', 'K'].includes(r)) total += 10;
    else total += Number(r);
  }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return total;
}
const show = (hand) => hand.map((c) => `\`${c.r}${c.s}\``).join(' ');

function bjCard(game, interaction, outcome = null) {
  const done = outcome !== null;
  const pv = handValue(game.player);
  const dealerShown = done ? `${show(game.dealer)}  (${handValue(game.dealer)})` : `${show([game.dealer[0]])} \`❓\``;
  const titles = {
    blackjack: ['🃏', 'Blackjack!'], win: ['🎉', 'Gewonnen!'], lose: ['💸', 'Verloren'], push: ['🤝', 'Unentschieden'], bust: ['💥', 'Überkauft'],
  };
  const [icon, title] = done ? titles[outcome.kind] : ['🃏', 'Blackjack'];
  const fields = [
    { icon: '🤵', label: 'Dealer', value: dealerShown },
    { icon: '🙋', label: 'Du', value: `${show(game.player)}  (${pv})` },
  ];
  if (game.bet > 0) fields.push({ icon: '🪙', label: done ? 'Ergebnis' : 'Einsatz', value: val(done ? (outcome.net >= 0 ? '+' : '') + fmtNum(outcome.net) : fmtNum(game.bet)) });

  return card({
    icon,
    title,
    thumbnail: interaction.user.displayAvatarURL({ size: 256, extension: 'png' }),
    fields,
    rows: done ? [] : [[button(`bj:hit:${game.owner}`, 'Karte', '🃏', ButtonStyle.Primary), button(`bj:stand:${game.owner}`, 'Halten', '✋', ButtonStyle.Success)]],
  });
}

function settle(guildId, game) {
  const pv = handValue(game.player);
  const natural = game.player.length === 2 && pv === 21;
  while (handValue(game.dealer) < 17) game.dealer.push(game.deck.pop());
  const dv = handValue(game.dealer);

  let kind;
  let payout = 0;
  if (pv > 21) kind = 'bust';
  else if (natural && !(game.dealer.length === 2 && dv === 21)) { kind = 'blackjack'; payout = Math.floor(game.bet * 2.5); }
  else if (dv > 21 || pv > dv) { kind = 'win'; payout = game.bet * 2; }
  else if (pv === dv) { kind = 'push'; payout = game.bet; }
  else kind = 'lose';

  if (payout > 0) db.addCoins(guildId, game.owner, payout);
  return { kind, net: payout - game.bet };
}

async function bjButton(interaction, action, owner) {
  if (interaction.user.id !== owner) return interaction.reply(notice('🃏', 'Nicht dein Spiel', 'Starte mit `/blackjack` dein eigenes Spiel.'));
  const key = `${interaction.guildId}:${owner}`;
  const game = games.get(key);
  if (!game || Date.now() - game.created > GAME_TTL) {
    games.delete(key);
    return interaction.reply(notice('⌛', 'Spiel abgelaufen', 'Starte ein neues mit `/blackjack`.'));
  }

  if (action === 'hit') {
    game.player.push(game.deck.pop());
    if (handValue(game.player) <= 21) return interaction.update(updatePayload(bjCard(game, interaction)));
  }
  const outcome = settle(interaction.guildId, game);
  games.delete(key);
  return interaction.update(updatePayload(bjCard(game, interaction, outcome)));
}

// ---------------- Sprüche ----------------
const ROASTS = [
  'Du bist wie ein WLAN-Signal im Keller: Man weiß, dass du da bist, aber es bringt nichts.',
  'Dein Ping ist so hoch, dass deine Witze erst morgen ankommen.',
  'Du bist der Grund, warum Anleitungen Bilder haben.',
  'Du hast so viel Selbstvertrauen wie ein Tutorial-Boss.',
  'Wenn Faulheit eine Sportart wäre, würdest du trotzdem zu spät kommen.',
  'Du bist das menschliche Äquivalent von „Neustart erforderlich“.',
];
const COMPLIMENTS = [
  'Du bringst jeden Server zum Leuchten.',
  'Du bist das Upgrade, das niemand kommen sah – im besten Sinne.',
  'Mit dir ist jeder Voice-Chat besser.',
  'Du hast mehr Style als jedes Custom-Emoji.',
  'Dein Humor ist 10/10, kein Bug, nur Features.',
  'Du bist die Art Mensch, für die man gern Rollen vergibt.',
];
const pick = (arr) => arr[randInt(0, arr.length - 1)];

function shipPercent(a, b) {
  const s = [a, b].sort().join('');
  let h = 7;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 101;
  return h;
}

module.exports = {
  buttons: { bj: bjButton },

  commands: [
    {
      module: 'fun',
      data: new SlashCommandBuilder()
        .setName('rps')
        .setDescription('Schere, Stein, Papier gegen den Bot')
        .addStringOption((o) =>
          o.setName('wahl').setDescription('Deine Wahl').setRequired(true).addChoices({ name: '✊ Stein', value: 'stein' }, { name: '✋ Papier', value: 'papier' }, { name: '✌️ Schere', value: 'schere' })
        ),
      async execute(interaction) {
        const e = { stein: '✊', papier: '✋', schere: '✌️' };
        const beats = { stein: 'schere', papier: 'stein', schere: 'papier' };
        const me = interaction.options.getString('wahl');
        const bot = pick(Object.keys(e));
        const res = me === bot ? 'Unentschieden' : beats[me] === bot ? 'Du gewinnst!' : 'Ich gewinne!';
        await interaction.reply(
          payload(
            card({
              icon: me === bot ? '🤝' : beats[me] === bot ? '🎉' : '🤖',
              title: res,
              fields: [
                { icon: '🙋', label: 'Du', value: val(`${e[me]} ${me}`) },
                { icon: '🤖', label: 'Bot', value: val(`${e[bot]} ${bot}`) },
              ],
            })
          )
        );
      },
    },

    {
      module: 'fun',
      data: new SlashCommandBuilder()
        .setName('blackjack')
        .setDescription('Spiele Blackjack gegen den Dealer')
        .setDMPermission(false)
        .addIntegerOption((o) => o.setName('einsatz').setDescription('Coins (0 = nur zum Spaß)').setMinValue(0).setMaxValue(5000)),
      async execute(interaction) {
        const key = `${interaction.guildId}:${interaction.user.id}`;
        const running = games.get(key);
        if (running && Date.now() - running.created < GAME_TTL) {
          return interaction.reply(notice('🃏', 'Du spielst schon', 'Beende erst dein laufendes Spiel (Buttons in der Nachricht).'));
        }

        const bet = interaction.options.getInteger('einsatz') ?? 0;
        if (bet > 0 && !db.spendCoins(interaction.guildId, interaction.user.id, bet)) {
          return interaction.reply(notice('🪙', 'Zu wenig Coins', 'Du hast nicht genug Coins für diesen Einsatz.'));
        }

        const deck = newDeck();
        const game = { owner: interaction.user.id, deck, player: [deck.pop(), deck.pop()], dealer: [deck.pop(), deck.pop()], bet, created: Date.now() };
        games.set(key, game);

        // Natürliches Blackjack endet sofort
        if (handValue(game.player) === 21) {
          const outcome = settle(interaction.guildId, game);
          games.delete(key);
          return interaction.reply(payload(bjCard(game, interaction, outcome)));
        }
        await interaction.reply(payload(bjCard(game, interaction)));
      },
    },

    {
      module: 'fun',
      data: new SlashCommandBuilder()
        .setName('ship')
        .setDescription('Wie gut passen zwei Member zusammen?')
        .addUserOption((o) => o.setName('user1').setDescription('Person 1').setRequired(true))
        .addUserOption((o) => o.setName('user2').setDescription('Person 2 (Standard: du)')),
      async execute(interaction) {
        const a = interaction.options.getUser('user1');
        const b = interaction.options.getUser('user2') ?? interaction.user;
        const pct = shipPercent(a.id, b.id);
        const verdict = pct >= 90 ? 'Seelenverwandte! 💍' : pct >= 70 ? 'Das funkt gewaltig 🔥' : pct >= 50 ? 'Da geht was 😏' : pct >= 30 ? 'Mit etwas Arbeit … 🤔' : 'Eher nicht 🥶';
        await interaction.reply(
          payload(card({ icon: '💘', title: 'Love-O-Meter', description: `<@${a.id}> ❤️ <@${b.id}>\n${bar(pct, 100, 16)} ${val(pct + '%')}\n**${verdict}**` }), { mentions: [] })
        );
      },
    },

    {
      module: 'fun',
      data: new SlashCommandBuilder()
        .setName('choose')
        .setDescription('Der Bot entscheidet für dich')
        .addStringOption((o) => o.setName('optionen').setDescription('Mit Komma trennen: Pizza, Burger, Sushi').setRequired(true).setMaxLength(300)),
      async execute(interaction) {
        const opts = interaction.options.getString('optionen').split(',').map((s) => s.trim()).filter(Boolean);
        if (opts.length < 2) return interaction.reply(notice('🤔', 'Zu wenig Auswahl', 'Gib mindestens zwei Optionen an, getrennt mit Komma.'));
        await interaction.reply(payload(card({ icon: '🎯', title: 'Meine Wahl', description: `**${pick(opts)}**`, footer: `Aus ${opts.length} Optionen` })));
      },
    },

    {
      module: 'fun',
      data: new SlashCommandBuilder()
        .setName('roast')
        .setDescription('Ein (freundlicher) Spruch für jemanden')
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Opfer').setRequired(true)),
      async execute(interaction) {
        const u = interaction.options.getUser('user');
        await interaction.reply(payload(card({ icon: '🔥', title: 'Roast', description: `<@${u.id}>, ${pick(ROASTS)}`, footer: 'Nur Spaß!' }), { mentions: [] }));
      },
    },

    {
      module: 'fun',
      data: new SlashCommandBuilder()
        .setName('compliment')
        .setDescription('Mach jemandem ein Kompliment')
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Empfänger').setRequired(true)),
      async execute(interaction) {
        const u = interaction.options.getUser('user');
        await interaction.reply(payload(card({ icon: '💖', title: 'Kompliment', description: `<@${u.id}>, ${pick(COMPLIMENTS)}` }), { mentions: [] }));
      },
    },

  ],
};
