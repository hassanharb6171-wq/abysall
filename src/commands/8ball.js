const { SlashCommandBuilder } = require('discord.js');
const { randInt } = require('../xp');
const { card, payload, val } = require('../ui');

const answers = [
  'Es ist sicher.', 'Ohne Zweifel.', 'Ja, definitiv.', 'Du kannst dich darauf verlassen.', 'Sieht gut aus.',
  'Die Zeichen stehen auf Ja.', 'Frag später noch einmal.', 'Dazu sage ich jetzt lieber nichts.',
  'Konzentriere dich und frag erneut.', 'Verlass dich nicht darauf.', 'Meine Antwort ist nein.',
  'Sehr zweifelhaft.', 'Die Aussichten sind nicht gut.',
];

module.exports = {
  module: 'fun',
  data: new SlashCommandBuilder()
    .setName('8ball')
    .setDescription('Stell der magischen Kugel eine Frage')
    .addStringOption((o) => o.setName('frage').setDescription('Deine Frage').setRequired(true).setMaxLength(200)),

  async execute(interaction) {
    const q = interaction.options.getString('frage');
    const c = card({
      icon: '🎱',
      title: 'Magische 8-Ball',
      fields: [
        { icon: '❓', label: 'Frage', value: q },
        { icon: '💬', label: 'Antwort', value: `**${answers[randInt(0, answers.length - 1)]}**` },
      ],
    });
    await interaction.reply(payload(c));
  },
};
