const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const db = require('../db');
const { progress } = require('../xp');
const { applyLevelRoles } = require('../levels');
const { card, payload, notice, val } = require('../ui');
const { fmtNum } = require('../util');

const memberOf = (interaction, user) => interaction.guild.members.fetch(user.id).catch(() => null);

module.exports = {
  commands: [
    {
      module: 'leveling',
      data: new SlashCommandBuilder()
        .setName('xp')
        .setDescription('XP von Membern verwalten (Admin)')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .setDMPermission(false)
        .addSubcommand((s) =>
          s.setName('add').setDescription('XP hinzufügen')
            .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
            .addIntegerOption((o) => o.setName('menge').setDescription('XP').setRequired(true).setMinValue(1).setMaxValue(10_000_000))
        )
        .addSubcommand((s) =>
          s.setName('remove').setDescription('XP abziehen')
            .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
            .addIntegerOption((o) => o.setName('menge').setDescription('XP').setRequired(true).setMinValue(1).setMaxValue(10_000_000))
        )
        .addSubcommand((s) =>
          s.setName('set').setDescription('XP auf einen Wert setzen')
            .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
            .addIntegerOption((o) => o.setName('menge').setDescription('XP').setRequired(true).setMinValue(0).setMaxValue(10_000_000))
        )
        .addSubcommand((s) =>
          s.setName('reset').setDescription('Setzt XP, Coins und Statistik zurück')
            .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        ),

      async execute(interaction) {
        const sub = interaction.options.getSubcommand();
        const user = interaction.options.getUser('user');
        if (user.bot) return interaction.reply(notice('🤖', 'Nicht möglich', 'Bots sammeln keine XP.'));
        const g = interaction.guildId;

        let row;
        if (sub === 'reset') {
          db.resetUser(g, user.id);
          return interaction.reply(payload(card({ icon: '♻️', title: 'Zurückgesetzt', description: `<@${user.id}> startet wieder bei Level 0.` }), { mentions: [] }));
        }
        const amount = interaction.options.getInteger('menge');
        if (sub === 'add') row = db.addXp(g, user.id, amount);
        else if (sub === 'remove') row = db.addXp(g, user.id, -amount);
        else row = db.setXp(g, user.id, amount);

        const p = progress(row.xp);
        const roles = await applyLevelRoles(interaction.guild, await memberOf(interaction, user), p.level);
        await interaction.reply(
          payload(
            card({
              icon: '✨',
              title: 'XP aktualisiert',
              thumbnail: user.displayAvatarURL({ size: 256, extension: 'png' }),
              fields: [
                { icon: '👤', label: 'Member', value: `<@${user.id}>` },
                { icon: '✨', label: 'Gesamt-XP', value: val(fmtNum(row.xp)) },
                { icon: '⭐', label: 'Level', value: val(p.level) },
                ...(roles.length ? [{ icon: '🎭', label: 'Neue Rollen', value: roles.map((r) => `<@&${r}>`).join(' ') }] : []),
              ],
            }),
            { mentions: [] }
          )
        );
      },
    },

    {
      module: 'leveling',
      data: new SlashCommandBuilder().setName('rewards').setDescription('Zeigt die Level-Belohnungen des Servers').setDMPermission(false),
      async execute(interaction) {
        const list = db.levelRoles(interaction.guildId);
        await interaction.reply(
          payload(
            card({
              icon: '🎭',
              title: 'Level-Belohnungen',
              description: list.length
                ? list.map((r) => `⭐ **Level ${r.level}** → <@&${r.role_id}>`).join('\n')
                : 'Es gibt noch keine Belohnungen. Admins richten sie im Dashboard ein.',
            }),
            { mentions: [] }
          )
        );
      },
    },
  ],
};
