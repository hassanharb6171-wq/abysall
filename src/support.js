const { ChannelType, PermissionFlagsBits: P } = require('discord.js');
const db = require('./db');
const { card, payload, updatePayload, notice, button, ButtonStyle } = require('./ui');

const DEFAULTS = {
  enabled: false,
  waitChannel: null, // Sprachkanal „Support-Warteraum"
  staffChannel: null, // Textkanal, in dem das Team benachrichtigt wird
  staffRole: null, // Rolle, die gepingt wird und annehmen darf
  category: null, // Kategorie für die privaten Support-Kanäle (Standard: Kategorie des Warteraums)
  greeting: '',
};
const getConfig = (guildId) => db.getFeature(guildId, 'support', DEFAULTS);

const fmtWait = (ms) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);

function sessionCard(s, cfg) {
  const waiting = s.status === 'waiting';
  const titles = { waiting: ['🎧', 'Support-Anfrage'], active: ['💬', 'Support läuft'], done: ['✅', 'Support beendet'], left: ['🚪', 'Hat den Warteraum verlassen'], dismissed: ['🗑️', 'Anfrage verworfen'] };
  const [icon, title] = titles[s.status] ?? titles.waiting;
  const position = waiting ? db.waitingSupport(s.guild_id).findIndex((x) => x.id === s.id) + 1 : 0;
  const fields = [{ icon: '👤', label: 'Nutzer', value: `<@${s.user_id}>` }, { icon: '⏱️', label: waiting ? 'Wartet seit' : 'Beigetreten', value: `<t:${Math.floor(s.joined / 1000)}:R>` }];
  if (waiting && position) fields.push({ icon: '🔢', label: 'Position', value: `#${position}` });
  if (s.staff_id) fields.push({ icon: '🛡️', label: 'Betreut von', value: `<@${s.staff_id}>` });
  if (s.accepted) fields.push({ icon: '⌛', label: 'Wartezeit', value: fmtWait(s.accepted - s.joined) });
  if (s.temp_channel && s.status === 'active') fields.push({ icon: '🔊', label: 'Kanal', value: `<#${s.temp_channel}>` });

  const rows = [];
  if (waiting) rows.push([button(`sup:accept:${s.id}`, 'Annehmen', '✅', ButtonStyle.Success), button(`sup:close:${s.id}`, 'Verwerfen', '🗑️', ButtonStyle.Secondary)]);
  if (s.status === 'active') rows.push([button(`sup:close:${s.id}`, 'Beenden', '🛑', ButtonStyle.Danger)]);
  return card({ icon, title, description: waiting ? cfg.greeting || 'Jemand wartet im Support-Warteraum.' : undefined, fields, rows });
}

async function editCard(client, s, cfg) {
  if (!s.channel_id || !s.message_id) return;
  const ch = await client.channels.fetch(s.channel_id).catch(() => null);
  const msg = await ch?.messages?.fetch(s.message_id).catch(() => null);
  await msg?.edit(updatePayload(sessionCard(db.getSupport(s.id), cfg))).catch(() => {});
}

async function onJoin(guild, member, cfg) {
  if (db.activeSupportByUser(guild.id, member.id)) return;
  const staffCh = cfg.staffChannel && (await guild.channels.fetch(cfg.staffChannel).catch(() => null));
  if (!staffCh?.isTextBased()) return;
  const id = db.createSupport(guild.id, member.id);
  const s = db.getSupport(id);
  const sent = await staffCh
    .send({
      ...payload(sessionCard(s, cfg), { mentions: [], roles: cfg.staffRole ? [cfg.staffRole] : [] }),
    })
    .catch(() => null);
  if (!sent) return db.updateSupport(id, { status: 'dismissed', ended: Date.now() });
  if (cfg.staffRole) staffCh.send({ content: `<@&${cfg.staffRole}> 🎧 <@${member.id}> wartet im Support-Warteraum!`, allowedMentions: { roles: [cfg.staffRole] } }).catch(() => {});
  db.updateSupport(id, { message_id: sent.id, channel_id: staffCh.id });
}

async function closeSession(guild, s, status) {
  const cfg = getConfig(guild.id);
  if (s.temp_channel) await guild.channels.delete(s.temp_channel, 'Support beendet').catch(() => {});
  db.updateSupport(s.id, { status, ended: Date.now(), temp_channel: null });
  await editCard(guild.client, { ...s, temp_channel: null }, cfg);
}

// voiceStateUpdate
async function onVoiceState(oldS, newS) {
  const guild = newS.guild ?? oldS.guild;
  const member = newS.member ?? oldS.member;
  if (!guild || !member || member.user.bot) return;
  const cfg = getConfig(guild.id);
  if (!cfg.enabled || !cfg.waitChannel) return;

  if (newS.channelId === cfg.waitChannel && oldS.channelId !== cfg.waitChannel) return onJoin(guild, member, cfg);

  if (oldS.channelId === cfg.waitChannel && newS.channelId !== cfg.waitChannel) {
    const s = db.activeSupportByUser(guild.id, member.id);
    if (s?.status === 'waiting') {
      db.updateSupport(s.id, { status: 'left', ended: Date.now() });
      await editCard(guild.client, s, cfg);
    }
  }

  // Privater Support-Kanal leer → aufräumen
  if (oldS.channelId && oldS.channelId !== newS.channelId) {
    const s = db.supportByTemp(oldS.channelId);
    if (s) {
      const ch = guild.channels.cache.get(oldS.channelId);
      if (!ch || ch.members.filter((m) => !m.user.bot).size === 0) await closeSession(guild, s, 'done');
    }
  }
}

const isStaff = (member, cfg) =>
  member.permissions.has(P.ManageGuild) || member.permissions.has(P.Administrator) || (cfg.staffRole && member.roles.cache.has(cfg.staffRole));

// Buttons: sup:accept:<id> / sup:close:<id>
async function onButton(interaction, action, idStr) {
  const guild = interaction.guild;
  const cfg = getConfig(guild.id);
  const s = db.getSupport(Number(idStr));
  if (!s || s.guild_id !== guild.id) return interaction.reply(notice('❌', 'Nicht gefunden', 'Diese Anfrage gibt es nicht mehr.'));
  if (!isStaff(interaction.member, cfg)) return interaction.reply(notice('🔒', 'Nur fürs Team', 'Dafür brauchst du die Support-Rolle.'));

  if (action === 'close') {
    if (s.status !== 'waiting' && s.status !== 'active') return interaction.reply(notice('ℹ️', 'Schon beendet', 'Diese Anfrage ist nicht mehr aktiv.'));
    await interaction.deferUpdate();
    return closeSession(guild, s, s.status === 'waiting' ? 'dismissed' : 'done');
  }

  if (action === 'accept') {
    if (s.status !== 'waiting') return interaction.reply(notice('ℹ️', 'Schon vergeben', 'Jemand hat diese Anfrage bereits angenommen.'));
    const user = await guild.members.fetch(s.user_id).catch(() => null);
    if (!user?.voice?.channelId || user.voice.channelId !== cfg.waitChannel) {
      db.updateSupport(s.id, { status: 'left', ended: Date.now() });
      await interaction.update(updatePayload(sessionCard(db.getSupport(s.id), cfg)));
      return;
    }
    const wait = guild.channels.cache.get(cfg.waitChannel);
    const me = guild.members.me.id;
    const allow = [P.ViewChannel, P.Connect, P.Speak];
    let temp;
    try {
      temp = await guild.channels.create({
        name: `🎧 ${user.displayName}`.slice(0, 90),
        type: ChannelType.GuildVoice,
        parent: cfg.category || wait?.parentId || null,
        reason: `Support für ${user.user.tag}`,
        permissionOverwrites: [
          { id: guild.id, deny: [P.ViewChannel] },
          { id: user.id, allow },
          { id: interaction.user.id, allow },
          { id: me, allow: [...allow, P.MoveMembers, P.ManageChannels] },
          ...(cfg.staffRole ? [{ id: cfg.staffRole, allow }] : []),
        ],
      });
    } catch (e) {
      return interaction.reply(notice('⚠️', 'Kanal nicht erstellt', 'Mir fehlt „Kanäle verwalten“ oder die Rechte in der Kategorie.'));
    }
    const moved = await user.voice.setChannel(temp).then(() => true).catch(() => false);
    if (!moved) {
      await temp.delete().catch(() => {});
      return interaction.reply(notice('⚠️', 'Verschieben fehlgeschlagen', 'Mir fehlt „Mitglieder verschieben“.'));
    }
    if (interaction.member.voice?.channelId) await interaction.member.voice.setChannel(temp).catch(() => {});
    db.updateSupport(s.id, { status: 'active', staff_id: interaction.user.id, accepted: Date.now(), temp_channel: temp.id });
    return interaction.update(updatePayload(sessionCard(db.getSupport(s.id), cfg)));
  }
}

// Beim Start: Anfragen aus der Zeit vor dem Neustart sind nicht mehr gültig
function cleanup() {
  db.db.prepare("UPDATE support_sessions SET status = 'left', ended = ? WHERE status = 'waiting'").run(Date.now());
}

module.exports = { DEFAULTS, getConfig, onVoiceState, onButton, cleanup };
