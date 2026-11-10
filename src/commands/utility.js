const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const db = require('../db');
const { bar } = require('../xp');
const scheduler = require('../scheduler');
const { card, payload, updatePayload, notice, button, val, ButtonStyle } = require('../ui');
const { parseDuration } = require('../util');

// ---------------- Umfragen ----------------
const NUM = ['1️⃣', '2️⃣', '3️⃣', '4️⃣'];

function pollCard(question, options, counts) {
  const total = counts.reduce((a, b) => a + b, 0);
  const lines = options.map((o, i) => {
    const pct = total ? Math.round((counts[i] / total) * 100) : 0;
    return `${NUM[i]} **${o}**\n${bar(counts[i], total || 1, 14)} ${val(counts[i])} · ${pct}%`;
  });
  return card({
    icon: '📊',
    title: question,
    description: lines.join('\n\n'),
    rows: [options.map((o, i) => button(`poll:${i}`, o.slice(0, 40), NUM[i], ButtonStyle.Secondary))],
    footer: `${total} Stimme${total === 1 ? '' : 'n'} · Abstimmung änderbar`,
  });
}

async function pollButton(interaction, idx) {
  const poll = db.getPoll(interaction.message.id);
  if (!poll) return interaction.reply(notice('📊', 'Umfrage nicht gefunden', 'Diese Umfrage ist nicht mehr aktiv.'));
  db.votePoll(poll.message_id, interaction.user.id, Number(idx));
  const counts = db.pollCounts(poll.message_id, poll.options.length);
  await interaction.update(updatePayload(pollCard(poll.question, poll.options, counts)));
}

// ---------------- Giveaways ----------------
async function giveawayButton(interaction) {
  const g = db.getGiveawayByMessage(interaction.message.id);
  if (!g || g.ended || g.ends <= Date.now()) return interaction.reply(notice('🎉', 'Giveaway beendet', 'Hier kann man nicht mehr teilnehmen.'));
  const joined = db.toggleEntry(g.id, interaction.user.id);
  await interaction.update(updatePayload(scheduler.giveawayCard(g, db.entries(g.id).length)));
  await interaction.followUp(joined ? notice('🍀', 'Du bist dabei!', 'Viel Glück!') : notice('👋', 'Teilnahme zurückgezogen', 'Du bist nicht mehr im Lostopf.'));
}

module.exports = {
  buttons: { poll: pollButton, gw: giveawayButton },

  commands: [
    {
      data: new SlashCommandBuilder()
        .setName('poll')
        .setDescription('Erstellt eine Umfrage mit Buttons')
        .setDMPermission(false)
        .addStringOption((o) => o.setName('frage').setDescription('Die Frage').setRequired(true).setMaxLength(200))
        .addStringOption((o) => o.setName('option1').setDescription('Option 1').setRequired(true).setMaxLength(80))
        .addStringOption((o) => o.setName('option2').setDescription('Option 2').setRequired(true).setMaxLength(80))
        .addStringOption((o) => o.setName('option3').setDescription('Option 3').setMaxLength(80))
        .addStringOption((o) => o.setName('option4').setDescription('Option 4').setMaxLength(80)),
      async execute(interaction) {
        const question = interaction.options.getString('frage');
        const options = [1, 2, 3, 4].map((n) => interaction.options.getString(`option${n}`)).filter(Boolean);
        await interaction.reply(payload(pollCard(question, options, options.map(() => 0))));
        const msg = await interaction.fetchReply();
        db.createPoll(msg.id, interaction.guildId, question, options);
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('remind')
        .setDescription('Erinnert dich später an etwas')
        .addStringOption((o) => o.setName('in').setDescription('Zeit: 10m, 2h, 1d, 1h30m').setRequired(true))
        .addStringOption((o) => o.setName('text').setDescription('Woran?').setRequired(true).setMaxLength(300)),
      async execute(interaction) {
        const ms = parseDuration(interaction.options.getString('in'));
        if (!ms || ms < 10_000 || ms > 30 * 86_400_000) {
          return interaction.reply(notice('⏰', 'Ungültige Zeit', 'Nutze z. B. `10m`, `2h`, `1d` oder `1h30m` (10 Sekunden bis 30 Tage).'));
        }
        const at = Date.now() + ms;
        db.addReminder(interaction.user.id, interaction.channelId, interaction.options.getString('text'), at);
        await interaction.reply(notice('⏰', 'Erinnerung gespeichert', `Ich melde mich <t:${Math.floor(at / 1000)}:R>.`, { ephemeral: false }));
      },
    },

    {
      data: new SlashCommandBuilder()
        .setName('giveaway')
        .setDescription('Giveaways verwalten')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .setDMPermission(false)
        .addSubcommand((s) =>
          s
            .setName('start')
            .setDescription('Startet ein Giveaway')
            .addStringOption((o) => o.setName('preis').setDescription('Was gibt es zu gewinnen?').setRequired(true).setMaxLength(100))
            .addStringOption((o) => o.setName('dauer').setDescription('z. B. 30m, 2h, 1d').setRequired(true))
            .addIntegerOption((o) => o.setName('gewinner').setDescription('Anzahl Gewinner (Standard 1)').setMinValue(1).setMaxValue(10))
        )
        .addSubcommand((s) =>
          s.setName('end').setDescription('Beendet ein Giveaway sofort').addIntegerOption((o) => o.setName('id').setDescription('Giveaway-Nummer (steht im Footer)').setRequired(true))
        )
        .addSubcommand((s) =>
          s.setName('reroll').setDescription('Zieht neue Gewinner').addIntegerOption((o) => o.setName('id').setDescription('Giveaway-Nummer').setRequired(true))
        ),
      async execute(interaction) {
        const sub = interaction.options.getSubcommand();

        if (sub === 'start') {
          const ms = parseDuration(interaction.options.getString('dauer'));
          if (!ms || ms < 30_000 || ms > 30 * 86_400_000) {
            return interaction.reply(notice('⏰', 'Ungültige Dauer', 'Nutze z. B. `30m`, `2h` oder `1d` (30 Sekunden bis 30 Tage).'));
          }
          const id = db.createGiveaway({
            guildId: interaction.guildId,
            channelId: interaction.channelId,
            prize: interaction.options.getString('preis'),
            winners: interaction.options.getInteger('gewinner') ?? 1,
            ends: Date.now() + ms,
            hostId: interaction.user.id,
          });
          const g = db.getGiveaway(id);
          await interaction.reply(payload(scheduler.giveawayCard(g, 0)));
          const msg = await interaction.fetchReply();
          db.setGiveawayMessage(id, msg.id);
          return;
        }

        const g = db.getGiveaway(interaction.options.getInteger('id'));
        if (!g || g.guild_id !== interaction.guildId) return interaction.reply(notice('❌', 'Nicht gefunden', 'Dieses Giveaway gibt es hier nicht.'));

        if (sub === 'end') {
          if (g.ended) return interaction.reply(notice('❌', 'Schon beendet', 'Nutze `/giveaway reroll`, um neu zu ziehen.'));
          await interaction.reply(notice('✅', 'Wird beendet', `Giveaway #${g.id} wird ausgelost.`));
          return scheduler.endGiveaway(interaction.client, g);
        }

        if (!g.ended) return interaction.reply(notice('❌', 'Läuft noch', 'Beende das Giveaway zuerst mit `/giveaway end`.'));
        await interaction.reply(notice('🎲', 'Neu gezogen', `Neue Gewinner für Giveaway #${g.id} werden verkündet.`));
        return scheduler.endGiveaway(interaction.client, g, { reroll: true });
      },
    },
  ],
};
