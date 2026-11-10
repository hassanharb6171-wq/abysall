const {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  ThumbnailBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');

const text = (content) => new TextDisplayBuilder().setContent(content);
const sep = (divider = true, big = false) =>
  new SeparatorBuilder()
    .setDivider(divider)
    .setSpacing(big ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);

// Wert als "Pill" hervorheben (Inline-Code)
const val = (v) => `\`${v}\``;

// Echte Farben gibt es in Discord nur über ANSI-Codeblöcke.
const ANSI = { gray: 30, red: 31, green: 32, yellow: 33, blue: 34, pink: 35, cyan: 36, white: 37 };
const ansi = (lines) =>
  '```ansi\n' +
  lines.map(([label, value, color = 'cyan']) => `\u001b[0;37m${label}: \u001b[1;${ANSI[color]}m${value}\u001b[0m`).join('\n') +
  '\n```';

// Discord erlaubt nur gültige https-Bild-URLs – alles andere weglassen
const okUrl = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);

/**
 * Baut einen Components-V2-Container.
 * o: { icon, title, description, thumbnail, fields:[{icon,label,value}], body, banner,
 *      buttons:[ButtonBuilder] oder rows:[[ButtonBuilder,...],...], footer, accent }
 * Kein accent => keine farbige Seitenlinie.
 */
function card(o) {
  const c = new ContainerBuilder();
  if (o.accent != null) c.setAccentColor(o.accent);

  const head = [text(`## ${o.icon ? o.icon + ' ' : ''}**${o.title}**`)];
  if (o.description) head.push(text(o.description));

  if (okUrl(o.thumbnail)) {
    c.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(...head)
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(o.thumbnail))
    );
  } else {
    c.addTextDisplayComponents(...head);
  }

  if (o.fields?.length) {
    c.addSeparatorComponents(sep());
    c.addTextDisplayComponents(
      text(o.fields.map((f) => `${f.icon} **${f.label}:** ${f.value}`).join('\n'))
    );
  }

  if (o.body) {
    c.addSeparatorComponents(sep());
    c.addTextDisplayComponents(text(o.body));
  }

  if (okUrl(o.banner)) {
    c.addSeparatorComponents(sep(false));
    c.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(o.banner))
    );
  }

  const rows = o.rows ?? (o.buttons?.length ? [o.buttons] : []);
  if (rows.length) {
    c.addSeparatorComponents(sep());
    for (const row of rows) {
      if (row.length) c.addActionRowComponents(new ActionRowBuilder().addComponents(...row.slice(0, 5)));
    }
  }

  if (o.footer) c.addTextDisplayComponents(text(`-# ${o.footer}`));
  return c;
}

// Nachricht-Payload für interaction.reply / channel.send / update / edit
function payload(containers, { ephemeral = false, mentions = [], roles = [] } = {}) {
  const list = Array.isArray(containers) ? containers : [containers];
  return {
    components: list,
    flags: MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0),
    allowedMentions: { users: mentions, roles, parse: [] },
  };
}

// Für interaction.update()/message.edit(): kein Ephemeral-Flag nötig
const updatePayload = (containers, mentions = []) => payload(containers, { mentions });

const button = (id, label, emoji, style = ButtonStyle.Secondary, disabled = false) => {
  const b = new ButtonBuilder().setCustomId(id).setStyle(style).setDisabled(disabled);
  if (label) b.setLabel(label);
  if (emoji) b.setEmoji(emoji);
  return b;
};

const linkButton = (url, label, emoji) =>
  new ButtonBuilder().setURL(url).setLabel(label).setEmoji(emoji).setStyle(ButtonStyle.Link);

// Kurze Statusmeldung (Fehler, Erfolg, Info)
function notice(icon, title, description, opts = {}) {
  return payload(card({ icon, title, description }), { ephemeral: opts.ephemeral ?? true });
}

module.exports = { card, payload, updatePayload, notice, button, linkButton, text, sep, val, ansi, ButtonStyle };
