const { SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { randInt } = require('../xp');
const { ITEMS, RARITY, byId, findItem, roll, fmtItem, sortedInventory, invValue, itemChoices } = require('../items');
const { card, payload, notice, val } = require('../ui');
const { fmtNum } = require('../util');

const FISH_COOLDOWN = 5 * 60_000;
const WEEK = 7 * 86_400_000;
const CRATE_PRICE = 500;
const SELL_RATE = 0.8;
const sellPrice = (it) => Math.max(1, Math.floor(it.value * SELL_RATE));
const avatar = (u) => u.displayAvatarURL({ size: 256, extension: 'png' });
const BUYABLE = ITEMS.filter((i) => i.buy).sort((a, b) => a.buy - b.buy);
const FISH_POOL = ITEMS.filter((i) => i.fish);

// Gesamtvermögen je Member (Coins + Bank + Inventarwert) für den Flex-Rang
function worthBoard(guildId) {
  const totals = new Map();
  for (const u of db.db.prepare('SELECT user_id, coins + bank AS c FROM users WHERE guild_id = ?').all(guildId)) totals.set(u.user_id, u.c);
  for (const r of db.guildInventories(guildId)) {
    const it = byId.get(r.item_id);
    if (it) totals.set(r.user_id, (totals.get(r.user_id) ?? 0) + it.value * r.qty);
  }
  return totals;
}

const itemOption = (name = 'item', description = 'Item') => (o) => o.setName(name).setDescription(description).setRequired(true).setAutocomplete(true);

module.exports = {
  commands: [
    {
      module: 'economy',
      data: new SlashCommandBuilder().setName('shop').setDescription('Zeigt den Shop').setDMPermission(false),
      async execute(interaction) {
        const lines = BUYABLE.map((i) => `${RARITY[i.rarity].emoji} ${i.emoji} **${i.name}** · ${val(fmtNum(i.buy) + ' 🪙')}`);
        await interaction.reply(
          payload(
            card({
              icon: '🛒',
              title: 'Shop',
              description: lines.join('\n'),
              body: `📦 **Crate** · ${val(fmtNum(CRATE_PRICE) + ' 🪙')} → \`/crate\` (zufälliges Item, mit Chance auf Legendäres!)\n🎣 **Angeln** · gratis → \`/fish\` (alle 5 Minuten)`,
              footer: `Kaufen: /buy · Verkaufen: /sell (${Math.round(SELL_RATE * 100)} % vom Wert) · Tauschen: /trade`,
            })
          )
        );
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder()
        .setName('buy')
        .setDescription('Kauf ein Item im Shop')
        .setDMPermission(false)
        .addStringOption(itemOption())
        .addIntegerOption((o) => o.setName('anzahl').setDescription('Wie viele? (Standard 1)').setMinValue(1).setMaxValue(100)),
      async autocomplete(interaction) {
        await interaction.respond(itemChoices(BUYABLE, interaction.options.getFocused()));
      },
      async execute(interaction) {
        const it = byId.get(interaction.options.getString('item')) ?? findItem(interaction.options.getString('item'));
        const qty = interaction.options.getInteger('anzahl') ?? 1;
        if (!it?.buy) return interaction.reply(notice('🛒', 'Nicht im Shop', 'Dieses Item kannst du nicht kaufen. Du findest es mit `/crate` oder `/fish`.'));
        const total = it.buy * qty;
        if (!db.spendCoins(interaction.guildId, interaction.user.id, total)) {
          return interaction.reply(notice('🪙', 'Zu wenig Coins', `Du brauchst ${val(fmtNum(total))} Coins.`));
        }
        db.addItem(interaction.guildId, interaction.user.id, it.id, qty);
        await interaction.reply(payload(card({ icon: '✅', title: 'Gekauft', description: `${fmtItem(it, qty)} für ${val(fmtNum(total) + ' 🪙')}` })));
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder()
        .setName('sell')
        .setDescription('Verkaufe ein Item aus deinem Inventar')
        .setDMPermission(false)
        .addStringOption(itemOption())
        .addIntegerOption((o) => o.setName('anzahl').setDescription('Wie viele? (Standard 1)').setMinValue(1))
        .addBooleanOption((o) => o.setName('alle').setDescription('Alle davon verkaufen')),
      async autocomplete(interaction) {
        const mine = db.getInventory(interaction.guildId, interaction.user.id).map((r) => byId.get(r.item_id)).filter(Boolean);
        await interaction.respond(itemChoices(mine, interaction.options.getFocused()));
      },
      async execute(interaction) {
        const { guildId, user } = interaction;
        const it = byId.get(interaction.options.getString('item')) ?? findItem(interaction.options.getString('item'));
        if (!it) return interaction.reply(notice('❌', 'Unbekanntes Item', 'Wähle ein Item aus der Liste.'));
        const have = db.itemQty(guildId, user.id, it.id);
        const qty = interaction.options.getBoolean('alle') ? have : interaction.options.getInteger('anzahl') ?? 1;
        if (qty < 1 || !db.removeItem(guildId, user.id, it.id, qty)) {
          return interaction.reply(notice('🎒', 'Nicht genug', `Du hast nur ${val(have)}× ${it.name}.`));
        }
        const gain = sellPrice(it) * qty;
        db.addCoins(guildId, user.id, gain);
        await interaction.reply(payload(card({ icon: '💰', title: 'Verkauft', description: `${fmtItem(it, qty)} für ${val('+' + fmtNum(gain) + ' 🪙')}` })));
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder()
        .setName('inventory')
        .setDescription('Zeigt dein Inventar (oder das eines anderen)')
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Anderer Member')),
      async execute(interaction) {
        const user = interaction.options.getUser('user') ?? interaction.user;
        if (user.bot) return interaction.reply(notice('🤖', 'Bots haben kein Inventar', 'Frag einen echten Member.'));
        const rows = db.getInventory(interaction.guildId, user.id);
        const sorted = sortedInventory(rows);
        const me = db.getUser(interaction.guildId, user.id);
        const lines = sorted.slice(0, 20).map(({ item, qty }) => `${RARITY[item.rarity].emoji} ${fmtItem(item, qty)} · ${val(fmtNum(item.value * qty))}`);
        if (sorted.length > 20) lines.push(`… und **${sorted.length - 20}** weitere Items`);

        await interaction.reply(
          payload(
            card({
              icon: '🎒',
              title: `Inventar von ${user.displayName ?? user.username}`,
              description: lines.join('\n') || 'Leer. Hol dir Items mit `/fish`, `/crate` oder im `/shop`.',
              thumbnail: avatar(user),
              fields: [
                { icon: '💎', label: 'Inventarwert', value: val(fmtNum(invValue(rows)) + ' 🪙') },
                { icon: '📦', label: 'Items', value: val(fmtNum(rows.reduce((a, r) => a + r.qty, 0))) },
                { icon: '🪙', label: 'Coins', value: val(fmtNum(me.coins)) },
                { icon: '🏦', label: 'Bank', value: val(fmtNum(me.bank)) },
              ],
              footer: 'Angeben mit /flex · Tauschen mit /trade',
            })
          )
        );
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder().setName('flex').setDescription('Zeig allen, was du hast 💎').setDMPermission(false),
      async execute(interaction) {
        const { guildId, user } = interaction;
        const rows = db.getInventory(guildId, user.id);
        const best = sortedInventory(rows)
          .sort((a, b) => b.item.value - a.item.value)
          .slice(0, 3);
        const me = db.getUser(guildId, user.id);
        const board = worthBoard(guildId);
        const mine = board.get(user.id) ?? 0;
        const rank = [...board.values()].filter((v) => v > mine).length + 1;

        const lines = best.map(({ item, qty }, i) => `${['🥇', '🥈', '🥉'][i]} ${RARITY[item.rarity].emoji} ${fmtItem(item, qty)} · ${RARITY[item.rarity].label}`);
        await interaction.reply(
          payload(
            card({
              icon: '💎',
              title: `${user.displayName ?? user.username} flext!`,
              description: lines.length ? `**Meine besten Items**\n${lines.join('\n')}` : 'Noch nichts zum Angeben … aber das ändert sich bald. 😏',
              thumbnail: avatar(user),
              fields: [
                { icon: '👑', label: 'Gesamtvermögen', value: val(fmtNum(mine) + ' 🪙') },
                { icon: '🏆', label: 'Reichtum-Rang', value: val('#' + rank) },
                { icon: '🪙', label: 'Coins + Bank', value: val(fmtNum(me.coins + me.bank)) },
                { icon: '🎒', label: 'Inventarwert', value: val(fmtNum(invValue(rows))) },
              ],
            })
          )
        );
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder().setName('crate').setDescription(`Öffne eine Crate (${CRATE_PRICE} Coins)`).setDMPermission(false),
      async execute(interaction) {
        const { guildId, user } = interaction;
        if (!db.spendCoins(guildId, user.id, CRATE_PRICE)) {
          return interaction.reply(notice('🪙', 'Zu wenig Coins', `Eine Crate kostet ${val(CRATE_PRICE)} Coins.`));
        }
        const it = roll(ITEMS);
        db.addItem(guildId, user.id, it.id, 1);
        const r = RARITY[it.rarity];
        const hype = r.order >= 4 ? '\n## 🎆 JACKPOT! 🎆' : r.order === 3 ? '\n✨ Starker Fund!' : '';
        await interaction.reply(
          payload(
            card({
              icon: '📦',
              title: 'Crate geöffnet',
              description: `# ${it.emoji}\n**${it.name}** · ${r.emoji} ${r.label}${hype}`,
              thumbnail: avatar(user),
              fields: [{ icon: '💎', label: 'Wert', value: val(fmtNum(it.value) + ' 🪙') }],
              footer: `Kosten: ${CRATE_PRICE} Coins · /inventory zeigt alle deine Items`,
            })
          )
        );
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder().setName('fish').setDescription('Geh angeln (alle 5 Minuten)').setDMPermission(false),
      async execute(interaction) {
        const { guildId, user } = interaction;
        const row = db.getUser(guildId, user.id);
        const wait = row.last_fish + FISH_COOLDOWN - Date.now();
        if (wait > 0) return interaction.reply(notice('🎣', 'Die Fische schlafen noch', `Wieder angeln <t:${Math.floor((row.last_fish + FISH_COOLDOWN) / 1000)}:R>.`));
        db.setCooldown(guildId, user.id, 'last_fish');

        const it = roll(FISH_POOL);
        db.addItem(guildId, user.id, it.id, 1);
        const r = RARITY[it.rarity];
        await interaction.reply(
          payload(
            card({
              icon: '🎣',
              title: r.order >= 2 ? 'Dicker Fang!' : 'Du hast etwas gefangen',
              description: `${fmtItem(it)} · ${r.emoji} ${r.label}\nWert: ${val(fmtNum(it.value) + ' 🪙')}`,
              thumbnail: avatar(user),
            })
          )
        );
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder().setName('weekly').setDescription('Hol dir deine Wochenbelohnung').setDMPermission(false),
      async execute(interaction) {
        const { guildId, user } = interaction;
        const row = db.getUser(guildId, user.id);
        if (row.last_weekly + WEEK > Date.now()) {
          return interaction.reply(notice('⏳', 'Noch nicht bereit', `Deine nächste Wochenbelohnung gibt es <t:${Math.floor((row.last_weekly + WEEK) / 1000)}:R>.`));
        }
        db.setCooldown(guildId, user.id, 'last_weekly');
        const coins = randInt(800, 1500);
        const it = roll(ITEMS);
        db.addCoins(guildId, user.id, coins);
        db.addItem(guildId, user.id, it.id, 1);
        await interaction.reply(
          payload(
            card({
              icon: '🎁',
              title: 'Wochenbelohnung!',
              thumbnail: avatar(user),
              fields: [
                { icon: '🪙', label: 'Coins', value: val('+' + fmtNum(coins)) },
                { icon: '📦', label: 'Bonus-Item', value: `${fmtItem(it)} ${RARITY[it.rarity].emoji}` },
              ],
            })
          )
        );
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder()
        .setName('deposit')
        .setDescription('Zahle Coins auf die Bank ein (vor /rob geschützt)')
        .setDMPermission(false)
        .addIntegerOption((o) => o.setName('betrag').setDescription('Coins').setMinValue(1))
        .addBooleanOption((o) => o.setName('alles').setDescription('Alles einzahlen')),
      async execute(interaction) {
        const { guildId, user } = interaction;
        const me = db.getUser(guildId, user.id);
        const amount = interaction.options.getBoolean('alles') ? me.coins : interaction.options.getInteger('betrag');
        if (!amount || amount < 1 || !db.deposit(guildId, user.id, amount)) {
          return interaction.reply(notice('🏦', 'Nicht möglich', 'Gib einen Betrag an, den du im Portemonnaie hast (oder wähle `alles`).'));
        }
        const now = db.getUser(guildId, user.id);
        await interaction.reply(payload(card({ icon: '🏦', title: 'Eingezahlt', fields: [{ icon: '➕', label: 'Betrag', value: val(fmtNum(amount)) }, { icon: '🏦', label: 'Bank', value: val(fmtNum(now.bank)) }, { icon: '🪙', label: 'Portemonnaie', value: val(fmtNum(now.coins)) }] }), { ephemeral: true }));
      },
    },

    {
      module: 'economy',
      data: new SlashCommandBuilder()
        .setName('withdraw')
        .setDescription('Hebe Coins von der Bank ab')
        .setDMPermission(false)
        .addIntegerOption((o) => o.setName('betrag').setDescription('Coins').setMinValue(1))
        .addBooleanOption((o) => o.setName('alles').setDescription('Alles abheben')),
      async execute(interaction) {
        const { guildId, user } = interaction;
        const me = db.getUser(guildId, user.id);
        const amount = interaction.options.getBoolean('alles') ? me.bank : interaction.options.getInteger('betrag');
        if (!amount || amount < 1 || !db.withdraw(guildId, user.id, amount)) {
          return interaction.reply(notice('🏦', 'Nicht möglich', 'So viel liegt nicht auf deiner Bank.'));
        }
        const now = db.getUser(guildId, user.id);
        await interaction.reply(payload(card({ icon: '🏦', title: 'Abgehoben', fields: [{ icon: '➖', label: 'Betrag', value: val(fmtNum(amount)) }, { icon: '🏦', label: 'Bank', value: val(fmtNum(now.bank)) }, { icon: '🪙', label: 'Portemonnaie', value: val(fmtNum(now.coins)) }] }), { ephemeral: true }));
      },
    },
  ],
};
