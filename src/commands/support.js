const { SlashCommandBuilder } = require('discord.js');
const support = require('../support');
const ai = require('../ai');
const db = require('../db');
const { card, payload, notice, val } = require('../ui');

module.exports = {
  buttons: { sup: support.onButton },

  commands: [
    {
      data: new SlashCommandBuilder().setName('ask').setDescription('Stell dem KI-Support eine Frage').setDMPermission(false)
        .addStringOption((o) => o.setName('frage').setDescription('Deine Frage').setRequired(true).setMaxLength(500)),
      async execute(interaction) {
        const cfg = ai.getConfig(interaction.guildId);
        if (!cfg.enabled) return interaction.reply(notice('🤖', 'KI-Support ist aus', 'Ein Admin kann ihn im Dashboard einschalten.'));
        await interaction.deferReply();
        try {
          const r = await ai.answer(interaction.guild, interaction.user.id, interaction.options.getString('frage'), 'cmd');
          await interaction.editReply(payload(ai.answerCard(r.text, cfg.name, r.escalate ? 'Ich bin mir nicht sicher – ein Teammitglied schaut drauf.' : 'KI-Antwort – bei Unklarheiten frag das Team.'), { mentions: [] }));
          if (r.escalate && cfg.staffRole) {
            await interaction.followUp({ content: `<@&${cfg.staffRole}> ${interaction.user} braucht Hilfe.`, allowedMentions: { roles: [cfg.staffRole], users: [] } }).catch(() => {});
          }
        } catch (e) {
          await interaction.editReply(payload(card({ icon: '⚠️', title: 'KI nicht erreichbar', description: e.message })));
        }
      },
    },
    {
      data: new SlashCommandBuilder().setName('supportstatus').setDescription('Zeigt die Support-Warteschlange').setDMPermission(false),
      async execute(interaction) {
        const cfg = support.getConfig(interaction.guildId);
        if (!cfg.enabled) return interaction.reply(notice('🎧', 'Support-Warteraum ist aus', 'Ein Admin richtet ihn im Dashboard ein.'));
        const st = db.supportStats(interaction.guildId);
        const waiting = db.waitingSupport(interaction.guildId);
        await interaction.reply(
          payload(
            card({
              icon: '🎧',
              title: 'Support-Warteraum',
              description: waiting.length ? waiting.map((w, i) => `**${i + 1}.** <@${w.user_id}> · <t:${Math.floor(w.joined / 1000)}:R>`).join('\n') : 'Niemand wartet gerade. ✨',
              fields: [
                { icon: '📥', label: 'Anfragen (7 Tage)', value: val(st.total) },
                { icon: '✅', label: 'Bearbeitet', value: val(st.handled) },
                { icon: '⏱️', label: 'Ø Wartezeit', value: val(st.avgWaitMs ? Math.round(st.avgWaitMs / 1000) + ' s' : '–') },
              ],
              footer: cfg.waitChannel ? `Warteraum: <#${cfg.waitChannel}>` : undefined,
            }),
            { mentions: [] }
          )
        );
      },
    },
  ],
};
