const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const db = require('../db');
const { card, payload, notice, val } = require('../ui');
const { fetchJson, calc, fmtNum } = require('../util');
const config = require('../config');

const WMO = { 0: 'Klar ☀️', 1: 'Überwiegend klar 🌤️', 2: 'Teils bewölkt ⛅', 3: 'Bedeckt ☁️', 45: 'Nebel 🌫️', 48: 'Reifnebel 🌫️', 51: 'Nieselregen 🌦️', 53: 'Nieselregen 🌦️', 55: 'Starker Nieselregen 🌧️', 61: 'Regen 🌧️', 63: 'Regen 🌧️', 65: 'Starker Regen 🌧️', 71: 'Schnee 🌨️', 73: 'Schnee 🌨️', 75: 'Starker Schnee ❄️', 80: 'Schauer 🌦️', 81: 'Schauer 🌧️', 82: 'Heftige Schauer ⛈️', 95: 'Gewitter ⛈️', 96: 'Gewitter mit Hagel ⛈️', 99: 'Gewitter mit Hagel ⛈️' };

module.exports = {
  commands: [
    {
      data: new SlashCommandBuilder().setName('weather').setDescription('Wetter für eine Stadt')
        .addStringOption((o) => o.setName('stadt').setDescription('z. B. Berlin').setRequired(true).setMaxLength(60)),
      async execute(interaction) {
        await interaction.deferReply();
        const q = interaction.options.getString('stadt');
        const geo = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=de`).catch(() => null);
        const place = geo?.results?.[0];
        if (!place) return interaction.editReply(notice('🌍', 'Ort nicht gefunden', `Zu „${q}“ habe ich nichts gefunden.`));
        const w = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`).catch(() => null);
        const c = w?.current;
        if (!c) return interaction.editReply(notice('⚠️', 'Wetterdienst nicht erreichbar', 'Versuch es gleich nochmal.'));
        await interaction.editReply(payload(card({
          icon: '🌤️', title: `Wetter in ${place.name}`, description: `## ${Math.round(c.temperature_2m)} °C · ${WMO[c.weather_code] ?? '—'}\n${place.country ?? ''}${place.admin1 ? ' · ' + place.admin1 : ''}`,
          fields: [
            { icon: '🌡️', label: 'Gefühlt', value: val(Math.round(c.apparent_temperature) + ' °C') },
            { icon: '💧', label: 'Luftfeuchte', value: val(c.relative_humidity_2m + ' %') },
            { icon: '💨', label: 'Wind', value: val(Math.round(c.wind_speed_10m) + ' km/h') },
            { icon: '📈', label: 'Heute', value: val(`${Math.round(w.daily.temperature_2m_min[0])}° – ${Math.round(w.daily.temperature_2m_max[0])}°`) },
          ],
        })));
      },
    },
    {
      data: new SlashCommandBuilder().setName('calc').setDescription('Taschenrechner')
        .addStringOption((o) => o.setName('rechnung').setDescription('z. B. (2+3)*4^2').setRequired(true).setMaxLength(100)),
      async execute(interaction) {
        const expr = interaction.options.getString('rechnung');
        let res;
        try { res = calc(expr); } catch { res = null; }
        if (res === null || !Number.isFinite(res)) return interaction.reply(notice('🧮', 'Ungültige Rechnung', 'Erlaubt: + − * / ^ % und Klammern.'));
        await interaction.reply(payload(card({ icon: '🧮', title: 'Ergebnis', description: `\`${expr}\`\n## = ${val(fmtNum(Math.round(res * 1e8) / 1e8))}` })));
      },
    },
    {
      data: new SlashCommandBuilder().setName('qr').setDescription('Erstellt einen QR-Code')
        .addStringOption((o) => o.setName('text').setDescription('Text oder Link').setRequired(true).setMaxLength(300)),
      async execute(interaction) {
        const url = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&margin=10&data=${encodeURIComponent(interaction.options.getString('text'))}`;
        await interaction.reply(payload(card({ icon: '🔳', title: 'Dein QR-Code', banner: url })));
      },
    },
    {
      data: new SlashCommandBuilder().setName('color').setDescription('Zeigt eine Farbe')
        .addStringOption((o) => o.setName('hex').setDescription('z. B. #5865f2').setRequired(true).setMaxLength(7)),
      async execute(interaction) {
        const hex = interaction.options.getString('hex').replace('#', '').toLowerCase();
        if (!/^[0-9a-f]{6}$/.test(hex)) return interaction.reply(notice('🎨', 'Ungültig', 'Gib eine Hex-Farbe mit 6 Stellen an, z. B. `5865f2`.'));
        const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
        await interaction.reply(payload(card({
          icon: '🎨', title: `#${hex.toUpperCase()}`, banner: `https://placehold.co/600x200/${hex}/${hex}.png`,
          fields: [{ icon: '🔢', label: 'RGB', value: val(`${r}, ${g}, ${b}`) }, { icon: '🔟', label: 'Dezimal', value: val(parseInt(hex, 16)) }],
        })));
      },
    },
    {
      data: new SlashCommandBuilder().setName('afk').setDescription('Setze dich auf AFK – der Bot meldet es, wenn dich jemand pingt').setDMPermission(false)
        .addStringOption((o) => o.setName('grund').setDescription('Warum?').setMaxLength(100)),
      async execute(interaction) {
        const reason = interaction.options.getString('grund') ?? 'AFK';
        db.setAfk(interaction.guildId, interaction.user.id, reason);
        await interaction.reply(payload(card({ icon: '💤', title: 'Du bist jetzt AFK', description: reason }), { mentions: [] }));
      },
    },
    {
      data: new SlashCommandBuilder().setName('invite').setDescription('Lade Abyss auf deinen Server ein'),
      async execute(interaction) {
        const url = `${config.dashboardUrl}/add`;
        await interaction.reply(payload(card({ icon: '💌', title: 'Abyss einladen', description: `[Hier klicken](${url})` })));
      },
    },
  ],
};
