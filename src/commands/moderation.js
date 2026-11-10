const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const db = require('../db');
const { card, payload, notice, val } = require('../ui');
const modlog = require('../modlog');

function canAct(interaction, target) {
  if (target.id === interaction.user.id) return 'Du kannst das nicht bei dir selbst tun.';
  if (target.id === interaction.guild.ownerId) return 'Der Server-Owner ist geschützt.';
  const me = interaction.guild.members.me;
  if (target.roles.highest.position >= me.roles.highest.position) return 'Meine Rolle ist nicht hoch genug.';
  if (interaction.guild.ownerId !== interaction.user.id && target.roles.highest.position >= interaction.member.roles.highest.position)
    return 'Deine Rolle ist nicht hoch genug.';
  return null;
}

const done = (icon, title, target, reason) =>
  payload(
    card({
      icon,
      title,
      thumbnail: target.displayAvatarURL({ size: 256, extension: 'png' }),
      fields: [
        { icon: '👤', label: 'Member', value: `<@${target.id}>` },
        { icon: '📝', label: 'Grund', value: reason },
      ],
    })
  );

module.exports = {
  canAct,
  done,

  commands: [
    {
      data: new SlashCommandBuilder()
        .setName('kick')
        .setDescription('Kickt einen Member')
        .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addStringOption((o) => o.setName('grund').setDescription('Grund').setMaxLength(300)),
      async execute(interaction) {
        const target = await interaction.guild.members.fetch(interaction.options.getUser('user').id).catch(() => null);
        if (!target) return interaction.reply(notice('❌', 'Nicht gefunden', 'Der Member ist nicht auf dem Server.'));
        const err = canAct(interaction, target);
        if (err) return interaction.reply(notice('⛔', 'Nicht möglich', err));
        const reason = interaction.options.getString('grund') ?? 'Kein Grund angegeben';
        await target.kick(`${interaction.user.tag}: ${reason}`);
        modlog.log(interaction.guild, { icon: '👢', title: 'Kick', mod: interaction.user.id, target: target.id, reason });
        await interaction.reply(done('👢', 'Member gekickt', target.user, reason));
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('ban')
        .setDescription('Bannt einen Member')
        .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addStringOption((o) => o.setName('grund').setDescription('Grund').setMaxLength(300)),
      async execute(interaction) {
        const user = interaction.options.getUser('user');
        const target = await interaction.guild.members.fetch(user.id).catch(() => null);
        if (target) {
          const err = canAct(interaction, target);
          if (err) return interaction.reply(notice('⛔', 'Nicht möglich', err));
        }
        const reason = interaction.options.getString('grund') ?? 'Kein Grund angegeben';
        await interaction.guild.members.ban(user.id, { reason: `${interaction.user.tag}: ${reason}` });
        modlog.log(interaction.guild, { icon: '🔨', title: 'Ban', mod: interaction.user.id, target: user.id, reason });
        await interaction.reply(done('🔨', 'Member gebannt', user, reason));
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('timeout')
        .setDescription('Setzt einen Member in den Timeout')
        .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addIntegerOption((o) => o.setName('minuten').setDescription('Dauer in Minuten (0 = aufheben)').setRequired(true).setMinValue(0).setMaxValue(40320))
        .addStringOption((o) => o.setName('grund').setDescription('Grund').setMaxLength(300)),
      async execute(interaction) {
        const target = await interaction.guild.members.fetch(interaction.options.getUser('user').id).catch(() => null);
        if (!target) return interaction.reply(notice('❌', 'Nicht gefunden', 'Der Member ist nicht auf dem Server.'));
        const err = canAct(interaction, target);
        if (err) return interaction.reply(notice('⛔', 'Nicht möglich', err));
        const minutes = interaction.options.getInteger('minuten');
        const reason = interaction.options.getString('grund') ?? 'Kein Grund angegeben';
        await target.timeout(minutes === 0 ? null : minutes * 60 * 1000, `${interaction.user.tag}: ${reason}`);
        modlog.log(interaction.guild, { icon: '🔇', title: minutes === 0 ? 'Timeout aufgehoben' : `Timeout (${minutes} min)`, mod: interaction.user.id, target: target.id, reason });
        await interaction.reply(
          done(minutes === 0 ? '🔊' : '🔇', minutes === 0 ? 'Timeout aufgehoben' : `Timeout: ${minutes} min`, target.user, reason)
        );
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('clear')
        .setDescription('Löscht Nachrichten im Kanal')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
        .setDMPermission(false)
        .addIntegerOption((o) => o.setName('anzahl').setDescription('1–100').setRequired(true).setMinValue(1).setMaxValue(100))
        .addUserOption((o) => o.setName('user').setDescription('Nur Nachrichten dieser Person')),
      async execute(interaction) {
        const n = interaction.options.getInteger('anzahl');
        const only = interaction.options.getUser('user');
        await interaction.deferReply({ flags: 64 });
        let deleted;
        if (only) {
          const recent = await interaction.channel.messages.fetch({ limit: 100 });
          deleted = await interaction.channel.bulkDelete([...recent.filter((m) => m.author.id === only.id).values()].slice(0, n), true);
        } else deleted = await interaction.channel.bulkDelete(n, true);
        modlog.log(interaction.guild, { icon: '🧹', title: 'Clear', mod: interaction.user.id, target: only?.id, extra: [{ icon: '🗑️', label: 'Nachrichten', value: `${deleted.size} in <#${interaction.channelId}>` }] });
        await interaction.editReply(notice('🧹', 'Aufgeräumt', `${val(deleted.size)} Nachrichten gelöscht (ältere als 14 Tage löscht Discord nicht).`));
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('warn')
        .setDescription('Verwarnt einen Member')
        .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addStringOption((o) => o.setName('grund').setDescription('Grund').setRequired(true).setMaxLength(300)),
      async execute(interaction) {
        const user = interaction.options.getUser('user');
        const reason = interaction.options.getString('grund');
        if (user.bot || user.id === interaction.user.id) return interaction.reply(notice('⛔', 'Nicht möglich', 'Diesen Account kannst du nicht verwarnen.'));
        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        if (member) {
          const err = canAct(interaction, member);
          if (err) return interaction.reply(notice('⛔', 'Nicht möglich', err));
        }
        const count = db.addWarning(interaction.guildId, user.id, interaction.user.id, reason);
        modlog.log(interaction.guild, { icon: '⚠️', title: `Verwarnung #${count}`, mod: interaction.user.id, target: user.id, reason });
        await interaction.reply(done('⚠️', `Verwarnung #${count}`, user, reason));
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('warnings')
        .setDescription('Zeigt die Verwarnungen eines Members')
        .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)),
      async execute(interaction) {
        const user = interaction.options.getUser('user');
        const list = db.listWarnings(interaction.guildId, user.id, 10);
        await interaction.reply(
          payload(
            card({
              icon: '📋',
              title: `Verwarnungen: ${user.displayName ?? user.username}`,
              thumbnail: user.displayAvatarURL({ size: 256, extension: 'png' }),
              description: list.length
                ? list.map((w) => `**#${w.id}** · <t:${Math.floor(w.created / 1000)}:d> · von <@${w.mod_id}>\n> ${w.reason}`).join('\n')
                : 'Keine Verwarnungen. Saubere Weste! ✨',
            }),
            { ephemeral: true }
          )
        );
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('clearwarns')
        .setDescription('Löscht alle Verwarnungen eines Members')
        .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
        .setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)),
      async execute(interaction) {
        const n = db.clearWarnings(interaction.guildId, interaction.options.getUser('user').id);
        await interaction.reply(notice('🧼', 'Verwarnungen gelöscht', `${val(n)} Einträge entfernt.`));
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('unban')
        .setDescription('Hebt einen Bann auf')
        .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
        .setDMPermission(false)
        .addStringOption((o) => o.setName('user_id').setDescription('ID des gebannten Users').setRequired(true))
        .addStringOption((o) => o.setName('grund').setDescription('Grund').setMaxLength(300)),
      async execute(interaction) {
        const id = interaction.options.getString('user_id').trim();
        const reason = interaction.options.getString('grund') ?? 'Kein Grund angegeben';
        const ok = await interaction.guild.members.unban(id, `${interaction.user.tag}: ${reason}`).then(() => true).catch(() => false);
        if (!ok) return interaction.reply(notice('❌', 'Nicht gefunden', 'Diese ID ist nicht gebannt (oder ungültig).'));
        modlog.log(interaction.guild, { icon: '🔓', title: 'Unban', mod: interaction.user.id, target: id, reason });
        await interaction.reply(notice('🔓', 'Bann aufgehoben', `<@${id}> ist wieder frei.`, { ephemeral: false }));
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('unwarn')
        .setDescription('Löscht eine einzelne Verwarnung')
        .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
        .setDMPermission(false)
        .addIntegerOption((o) => o.setName('id').setDescription('Warn-ID aus /warnings').setRequired(true).setMinValue(1)),
      async execute(interaction) {
        const ok = db.deleteWarning(interaction.guildId, interaction.options.getInteger('id'));
        await interaction.reply(ok ? notice('🧼', 'Verwarnung gelöscht', 'Der Eintrag wurde entfernt.') : notice('❌', 'Nicht gefunden', 'Diese ID gibt es auf diesem Server nicht.'));
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('nuke')
        .setDescription('Leert den Kanal komplett (Kanal wird neu erstellt)')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .setDMPermission(false),
      async execute(interaction) {
        const ch = interaction.channel;
        if (!ch.clone) return interaction.reply(notice('❌', 'Nicht möglich', 'Dieser Kanaltyp kann nicht neu erstellt werden.'));
        await interaction.deferReply({ flags: 64 });
        const fresh = await ch.clone({ reason: `Nuke von ${interaction.user.tag}` });
        await fresh.setPosition(ch.position).catch(() => {});
        modlog.log(interaction.guild, { icon: '☢️', title: 'Nuke', mod: interaction.user.id, extra: [{ icon: '💬', label: 'Kanal', value: `#${ch.name}` }] });
        await ch.delete(`Nuke von ${interaction.user.tag}`).catch(() => {});
        await fresh.send(payload(card({ icon: '☢️', title: 'Kanal genuked', description: `Frisch geputzt von <@${interaction.user.id}>.` }))).catch(() => {});
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('slowmode')
        .setDescription('Stellt den Slowmode des Kanals ein')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .setDMPermission(false)
        .addIntegerOption((o) => o.setName('sekunden').setDescription('0 = aus, max. 21600').setRequired(true).setMinValue(0).setMaxValue(21600)),
      async execute(interaction) {
        const s = interaction.options.getInteger('sekunden');
        await interaction.channel.setRateLimitPerUser(s, `Slowmode von ${interaction.user.tag}`);
        await interaction.reply(notice('🐌', s === 0 ? 'Slowmode aus' : 'Slowmode aktiv', s === 0 ? 'Alle dürfen wieder normal schreiben.' : `Nachrichten alle ${val(s + ' s')} pro Person.`, { ephemeral: false }));
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('lock')
        .setDescription('Sperrt den Kanal für @everyone')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .setDMPermission(false),
      async execute(interaction) {
        await interaction.channel.permissionOverwrites.edit(interaction.guild.id, { SendMessages: false }, { reason: `Lock von ${interaction.user.tag}` });
        await interaction.reply(notice('🔒', 'Kanal gesperrt', 'Mit `/unlock` wieder freigeben.', { ephemeral: false }));
      },
    },
    {
      data: new SlashCommandBuilder()
        .setName('unlock')
        .setDescription('Gibt den Kanal wieder frei')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .setDMPermission(false),
      async execute(interaction) {
        await interaction.channel.permissionOverwrites.edit(interaction.guild.id, { SendMessages: null }, { reason: `Unlock von ${interaction.user.tag}` });
        await interaction.reply(notice('🔓', 'Kanal freigegeben', 'Alle dürfen wieder schreiben.', { ephemeral: false }));
      },
    },
  ],
};
