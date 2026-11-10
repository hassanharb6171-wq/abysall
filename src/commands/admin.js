const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const db = require('../db');
const { byId, findItem, itemChoices, ITEMS, fmtItem } = require('../items');
const { card, payload, notice, val } = require('../ui');
const { fmtNum, parseDuration } = require('../util');
const modlog = require('../modlog');
const { canAct } = require('./moderation');

const ADMIN = PermissionFlagsBits.Administrator;
const MANAGE = PermissionFlagsBits.ManageGuild;
const av = (u) => u.displayAvatarURL({ size: 256, extension: 'png' });

module.exports = {
  commands: [
    {
      data: new SlashCommandBuilder().setName('announce').setDescription('Postet eine schöne Ankündigung')
        .setDefaultMemberPermissions(MANAGE).setDMPermission(false)
        .addStringOption((o) => o.setName('titel').setDescription('Titel').setRequired(true).setMaxLength(100))
        .addStringOption((o) => o.setName('text').setDescription('Text (\\n = Zeilenumbruch)').setRequired(true).setMaxLength(1500))
        .addChannelOption((o) => o.setName('kanal').setDescription('Ziel-Kanal (Standard: hier)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
        .addRoleOption((o) => o.setName('ping').setDescription('Rolle erwähnen'))
        .addStringOption((o) => o.setName('bild').setDescription('Bild-URL (Banner)')),
      async execute(interaction) {
        const ch = interaction.options.getChannel('kanal') ?? interaction.channel;
        const role = interaction.options.getRole('ping');
        const text = interaction.options.getString('text').replaceAll('\\n', '\n');
        const banner = interaction.options.getString('bild');
        const sent = await ch.send(payload(card({ icon: '📢', title: interaction.options.getString('titel'), description: text, banner: banner ?? undefined, footer: `Von ${interaction.user.username}` }), { roles: role ? [role.id] : [] })).catch(() => null);
        if (!sent) return interaction.reply(notice('❌', 'Fehlgeschlagen', 'Ich darf in diesem Kanal nicht schreiben.'));
        if (role) await ch.send({ content: `<@&${role.id}>`, allowedMentions: { roles: [role.id] } }).catch(() => {});
        await interaction.reply(notice('📢', 'Gepostet', `In <#${ch.id}> veröffentlicht.`));
      },
    },
    {
      data: new SlashCommandBuilder().setName('say').setDescription('Der Bot schreibt eine Nachricht')
        .setDefaultMemberPermissions(MANAGE).setDMPermission(false)
        .addStringOption((o) => o.setName('text').setDescription('Text').setRequired(true).setMaxLength(1800)),
      async execute(interaction) {
        await interaction.channel.send({ content: interaction.options.getString('text'), allowedMentions: { parse: [] } }).catch(() => {});
        await interaction.reply(notice('💬', 'Gesendet', 'Nachricht wurde geschrieben.'));
      },
    },
    {
      data: new SlashCommandBuilder().setName('role').setDescription('Rolle geben oder entfernen')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles).setDMPermission(false)
        .addStringOption((o) => o.setName('aktion').setDescription('Geben oder entfernen').setRequired(true).addChoices({ name: 'Geben', value: 'add' }, { name: 'Entfernen', value: 'remove' }))
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addRoleOption((o) => o.setName('rolle').setDescription('Rolle').setRequired(true)),
      async execute(interaction) {
        const member = await interaction.guild.members.fetch(interaction.options.getUser('user').id).catch(() => null);
        const role = interaction.options.getRole('rolle');
        if (!member) return interaction.reply(notice('❌', 'Nicht gefunden', 'Member nicht auf dem Server.'));
        const me = interaction.guild.members.me;
        if (role.managed || role.position >= me.roles.highest.position) return interaction.reply(notice('⛔', 'Nicht möglich', 'Diese Rolle kann ich nicht vergeben.'));
        if (interaction.guild.ownerId !== interaction.user.id && role.position >= interaction.member.roles.highest.position) return interaction.reply(notice('⛔', 'Nicht möglich', 'Die Rolle ist höher als deine.'));
        const add = interaction.options.getString('aktion') === 'add';
        await (add ? member.roles.add(role, interaction.user.tag) : member.roles.remove(role, interaction.user.tag));
        modlog.log(interaction.guild, { icon: '🎭', title: add ? 'Rolle vergeben' : 'Rolle entfernt', mod: interaction.user.id, target: member.id, extra: [{ icon: '🎭', label: 'Rolle', value: `<@&${role.id}>` }] });
        await interaction.reply(payload(card({ icon: '🎭', title: add ? 'Rolle vergeben' : 'Rolle entfernt', description: `<@&${role.id}> → <@${member.id}>` }), { mentions: [] }));
      },
    },
    {
      data: new SlashCommandBuilder().setName('nick').setDescription('Ändert den Spitznamen eines Members')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames).setDMPermission(false)
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addStringOption((o) => o.setName('name').setDescription('Neuer Name (leer = zurücksetzen)').setMaxLength(32)),
      async execute(interaction) {
        const member = await interaction.guild.members.fetch(interaction.options.getUser('user').id).catch(() => null);
        if (!member) return interaction.reply(notice('❌', 'Nicht gefunden', 'Member nicht auf dem Server.'));
        const err = member.id === interaction.user.id ? null : canAct(interaction, member);
        if (err) return interaction.reply(notice('⛔', 'Nicht möglich', err));
        await member.setNickname(interaction.options.getString('name') || null, interaction.user.tag).catch(() => null);
        await interaction.reply(notice('✏️', 'Spitzname geändert', `<@${member.id}> heißt jetzt **${member.displayName}**.`, { ephemeral: false }));
      },
    },
    {
      data: new SlashCommandBuilder().setName('coins').setDescription('Coins eines Members verwalten')
        .setDefaultMemberPermissions(ADMIN).setDMPermission(false)
        .addStringOption((o) => o.setName('aktion').setDescription('Was tun?').setRequired(true).addChoices({ name: 'Hinzufügen', value: 'add' }, { name: 'Entfernen', value: 'remove' }, { name: 'Setzen', value: 'set' }))
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addIntegerOption((o) => o.setName('betrag').setDescription('Betrag').setRequired(true).setMinValue(0).setMaxValue(1_000_000_000)),
      async execute(interaction) {
        const { guildId } = interaction;
        const u = interaction.options.getUser('user');
        const n = interaction.options.getInteger('betrag');
        const act = interaction.options.getString('aktion');
        const cur = db.getUser(guildId, u.id).coins;
        const delta = act === 'add' ? n : act === 'remove' ? -Math.min(n, cur) : n - cur;
        if (delta >= 0) db.addCoins(guildId, u.id, delta); else db.spendCoins(guildId, u.id, -delta);
        modlog.log(interaction.guild, { icon: '🪙', title: 'Coins geändert', mod: interaction.user.id, target: u.id, extra: [{ icon: '🪙', label: 'Änderung', value: `${delta >= 0 ? '+' : ''}${fmtNum(delta)}` }] });
        await interaction.reply(payload(card({ icon: '🪙', title: 'Coins aktualisiert', thumbnail: av(u), description: `<@${u.id}> hat jetzt ${val(fmtNum(cur + delta))} Coins (${delta >= 0 ? '+' : ''}${fmtNum(delta)}).` }), { mentions: [], ephemeral: true }));
      },
    },
    {
      data: new SlashCommandBuilder().setName('item').setDescription('Items an Member geben oder entfernen')
        .setDefaultMemberPermissions(ADMIN).setDMPermission(false)
        .addStringOption((o) => o.setName('aktion').setDescription('Was tun?').setRequired(true).addChoices({ name: 'Geben', value: 'give' }, { name: 'Wegnehmen', value: 'take' }))
        .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
        .addStringOption((o) => o.setName('item').setDescription('Item').setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName('anzahl').setDescription('Anzahl (Standard 1)').setMinValue(1).setMaxValue(1000)),
      async autocomplete(interaction) { await interaction.respond(itemChoices(ITEMS, interaction.options.getFocused())); },
      async execute(interaction) {
        const it = byId.get(interaction.options.getString('item')) ?? findItem(interaction.options.getString('item'));
        if (!it) return interaction.reply(notice('❌', 'Unbekanntes Item', 'Wähle ein Item aus der Liste.'));
        const u = interaction.options.getUser('user');
        const n = interaction.options.getInteger('anzahl') ?? 1;
        const give = interaction.options.getString('aktion') === 'give';
        if (give) db.addItem(interaction.guildId, u.id, it.id, n);
        else if (!db.removeItem(interaction.guildId, u.id, it.id, n)) return interaction.reply(notice('🎒', 'Nicht genug', 'So viele hat die Person nicht.'));
        modlog.log(interaction.guild, { icon: '📦', title: give ? 'Item vergeben' : 'Item entfernt', mod: interaction.user.id, target: u.id, extra: [{ icon: '📦', label: 'Item', value: fmtItem(it, n) }] });
        await interaction.reply(notice('📦', give ? 'Item vergeben' : 'Item entfernt', `${fmtItem(it, n)} · <@${u.id}>`));
      },
    },
    {
      data: new SlashCommandBuilder().setName('setlogs').setDescription('Legt den Mod-Log-Kanal fest')
        .setDefaultMemberPermissions(MANAGE).setDMPermission(false)
        .addChannelOption((o) => o.setName('kanal').setDescription('Leer lassen = Logs aus').addChannelTypes(ChannelType.GuildText)),
      async execute(interaction) {
        const ch = interaction.options.getChannel('kanal');
        db.setSettings(interaction.guildId, { log_channel: ch?.id ?? null });
        await interaction.reply(notice('📜', ch ? 'Mod-Log aktiv' : 'Mod-Log aus', ch ? `Einträge landen in <#${ch.id}>.` : 'Es wird nichts mehr geloggt.'));
      },
    },
    {
      data: new SlashCommandBuilder().setName('xpevent').setDescription('Doppel-XP-Event starten oder beenden')
        .setDefaultMemberPermissions(MANAGE).setDMPermission(false)
        .addSubcommand((s) => s.setName('start').setDescription('Startet ein XP-Event')
          .addIntegerOption((o) => o.setName('faktor').setDescription('XP-Multiplikator').setRequired(true).setMinValue(2).setMaxValue(10))
          .addStringOption((o) => o.setName('dauer').setDescription('z. B. 30m, 2h, 1d').setRequired(true)))
        .addSubcommand((s) => s.setName('stop').setDescription('Beendet das Event'))
        .addSubcommand((s) => s.setName('status').setDescription('Zeigt das aktuelle Event')),
      async execute(interaction) {
        const g = interaction.guildId;
        const sub = interaction.options.getSubcommand();
        if (sub === 'start') {
          const ms = parseDuration(interaction.options.getString('dauer'));
          if (!ms || ms < 60_000 || ms > 14 * 86_400_000) return interaction.reply(notice('⏱️', 'Ungültige Dauer', 'Zwischen 1 Minute und 14 Tagen, z. B. `2h`.'));
          const f = interaction.options.getInteger('faktor');
          db.setXpBoost(g, f, Date.now() + ms);
          return interaction.reply(payload(card({ icon: '⚡', title: `${f}× XP-Event gestartet!`, description: `Bis <t:${Math.floor((Date.now() + ms) / 1000)}:f> (<t:${Math.floor((Date.now() + ms) / 1000)}:R>) gibt es **${f}× XP** pro Nachricht. Los geht's!` })));
        }
        if (sub === 'stop') { db.setXpBoost(g, 1, 0); return interaction.reply(notice('⚡', 'Event beendet', 'XP laufen wieder normal.')); }
        const s = db.getSettings(g);
        const on = Date.now() < s.xp_boost_until;
        await interaction.reply(notice('⚡', on ? 'Event läuft' : 'Kein Event', on ? `${s.xp_boost_mult}× XP, endet <t:${Math.floor(s.xp_boost_until / 1000)}:R>.` : 'Starte eins mit `/xpevent start`.'));
      },
    },
  ],
};
