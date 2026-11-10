const { SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { randInt } = require('../xp');
const { card, payload, updatePayload, notice, val } = require('../ui');
const { sleep, fmtNum } = require('../util');

const HOUR = 3_600_000;
const JOBS = [
  'Du hast als Barista 200 Latte Macchiato serviert',
  'Du hast einen Bug im Produktivsystem gefixt',
  'Du hast Pizza ausgeliefert (und nur einmal die Hausnummer verwechselt)',
  'Du hast einen Server gemoddet und niemand hat gemeckert',
  'Du hast Memes für einen Kunden designt',
  'Du hast Streetfood verkauft',
  'Du hast Gitarre in der Fußgängerzone gespielt',
  'Du hast als DJ den Club zum Beben gebracht',
];
const SLOT_SYMBOLS = ['💎', '7️⃣', '🍒', '🍋', '🔔', '🍇', '⭐'];
const spin = () => SLOT_SYMBOLS[randInt(0, SLOT_SYMBOLS.length - 1)];

const avatar = (u) => u.displayAvatarURL({ size: 256, extension: 'png' });

module.exports = {
  commands: [
    {
      module: 'economy',
      data: new SlashCommandBuilder()
        .setName('balance')
        .setDescription('Zeigt deine Coins')
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Anderer Member')),
      async execute(interaction) {
        const user = interaction.options.getUser('user') ?? interaction.user;
        const row = db.getUser(interaction.guildId, user.id);
        const richer = db.db.prepare('SELECT COUNT(*) + 1 AS r FROM users WHERE guild_id = ? AND coins > ?').get(interaction.guildId, row.coins).r;
        await interaction.reply(
          payload(
            card({
              icon: '🪙',
              title: `Konto von ${user.displayName ?? user.username}`,
              thumbnail: avatar(user),
              fields: [
                { icon: '💰', label: 'Coins', value: val(fmtNum(row.coins)) },
                { icon: '🏦', label: 'Bank', value: val(fmtNum(row.bank)) },
                { icon: '🏆', label: 'Reichtum-Rang', value: val(`#${richer}`) },
              ],
            })
          )
        );
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder().setName('work').setDescription('Arbeite für Coins (alle 60 Minuten)').setDMPermission(false),
      async execute(interaction) {
        const { guildId, user } = interaction;
        const row = db.getUser(guildId, user.id);
        const wait = row.last_work + HOUR - Date.now();
        if (wait > 0) {
          return interaction.reply(notice('⏳', 'Du bist noch müde', `Du kannst wieder <t:${Math.floor((row.last_work + HOUR) / 1000)}:R> arbeiten.`));
        }
        const earned = randInt(60, 180);
        db.setCooldown(guildId, user.id, 'last_work');
        db.addCoins(guildId, user.id, earned);
        await interaction.reply(
          payload(
            card({
              icon: '💼',
              title: 'Feierabend!',
              description: `${JOBS[randInt(0, JOBS.length - 1)]}.`,
              thumbnail: avatar(user),
              fields: [{ icon: '🪙', label: 'Verdient', value: val(`+${earned}`) }],
            })
          )
        );
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder()
        .setName('give')
        .setDescription('Schenke jemandem Coins')
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Empfänger').setRequired(true))
        .addIntegerOption((o) => o.setName('betrag').setDescription('Coins').setRequired(true).setMinValue(1).setMaxValue(1_000_000)),
      async execute(interaction) {
        const target = interaction.options.getUser('user');
        const amount = interaction.options.getInteger('betrag');
        if (target.bot || target.id === interaction.user.id) {
          return interaction.reply(notice('❌', 'Nicht möglich', 'Du kannst weder dir selbst noch Bots Coins geben.'));
        }
        if (!db.spendCoins(interaction.guildId, interaction.user.id, amount)) {
          return interaction.reply(notice('🪙', 'Zu wenig Coins', 'Du hast nicht genug Coins.'));
        }
        db.addCoins(interaction.guildId, target.id, amount);
        await interaction.reply(
          payload(card({ icon: '🎁', title: 'Überwiesen', description: `<@${interaction.user.id}> schenkt <@${target.id}> ${val(fmtNum(amount))} Coins.` }), { mentions: [target.id] })
        );
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder()
        .setName('slots')
        .setDescription('Spiele am Spielautomaten')
        .setDMPermission(false)
        .addIntegerOption((o) => o.setName('einsatz').setDescription('10–10000 Coins').setRequired(true).setMinValue(10).setMaxValue(10_000)),
      async execute(interaction) {
        const bet = interaction.options.getInteger('einsatz');
        if (!db.spendCoins(interaction.guildId, interaction.user.id, bet)) {
          return interaction.reply(notice('🪙', 'Zu wenig Coins', 'Du hast nicht genug Coins für diesen Einsatz.'));
        }

        await interaction.reply(payload(card({ icon: '🎰', title: 'Slots', description: '## 🎰 ┃ 🎰 ┃ 🎰\nDie Walzen drehen sich …' })));
        await sleep(1300);

        const r = [spin(), spin(), spin()];
        let mult = 0; // Nettogewinn als Vielfaches des Einsatzes
        if (r[0] === r[1] && r[1] === r[2]) mult = r[0] === '💎' ? 10 : r[0] === '7️⃣' ? 7 : 4;
        else if (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]) mult = 1;

        const win = mult > 0;
        if (win) db.addCoins(interaction.guildId, interaction.user.id, bet * (1 + mult));

        await interaction.editReply(
          updatePayload(
            card({
              icon: win ? '🎉' : '💸',
              title: mult >= 7 ? 'JACKPOT!' : win ? 'Gewonnen!' : 'Verloren',
              description: `## ${r.join(' ┃ ')}`,
              fields: [{ icon: '🪙', label: win ? 'Gewinn' : 'Verlust', value: val(`${win ? '+' : '-'}${fmtNum(win ? bet * mult : bet)}`) }],
              footer: 'Zwei gleiche Symbole: ×2 · Drei gleiche: ×5 · 7️⃣7️⃣7️⃣: ×8 · 💎💎💎: ×11',
            })
          )
        );
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder()
        .setName('rob')
        .setDescription('Versuche, jemanden auszurauben (Risiko!)')
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Opfer').setRequired(true)),
      async execute(interaction) {
        const { guildId, user } = interaction;
        const target = interaction.options.getUser('user');
        if (target.bot || target.id === user.id) return interaction.reply(notice('❌', 'Nicht möglich', 'Such dir ein anderes Opfer.'));

        const me = db.getUser(guildId, user.id);
        const victim = db.getUser(guildId, target.id);
        const cd = 2 * HOUR;
        if (me.last_rob + cd > Date.now()) {
          return interaction.reply(notice('🕵️', 'Die Polizei beobachtet dich', `Nächster Versuch <t:${Math.floor((me.last_rob + cd) / 1000)}:R>.`));
        }
        if (me.coins < 100) return interaction.reply(notice('🪙', 'Zu arm', 'Du brauchst mindestens 100 Coins als Sicherheit (für die Strafe).'));
        if (victim.coins < 100) return interaction.reply(notice('🪙', 'Lohnt sich nicht', `<@${target.id}> hat kaum etwas zu holen.`));

        db.setCooldown(guildId, user.id, 'last_rob');

        if (Math.random() < 0.45) {
          const loot = Math.max(1, Math.floor((victim.coins * randInt(10, 25)) / 100));
          db.spendCoins(guildId, target.id, loot);
          db.addCoins(guildId, user.id, loot);
          return interaction.reply(
            payload(card({ icon: '🥷', title: 'Raubüberfall geglückt', description: `Du erbeutest ${val(fmtNum(loot))} Coins von <@${target.id}>.` }), { mentions: [target.id] })
          );
        }
        const fine = Math.min(me.coins, randInt(50, 150));
        db.spendCoins(guildId, user.id, fine);
        db.addCoins(guildId, target.id, fine);
        await interaction.reply(
          payload(card({ icon: '🚔', title: 'Erwischt!', description: `Du zahlst ${val(fmtNum(fine))} Coins Strafe an <@${target.id}>.` }), { mentions: [target.id] })
        );
      },
    },
  ],
};
