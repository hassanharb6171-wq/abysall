require('dotenv').config();

const dashboardUrl = (process.env.DASHBOARD_URL || 'http://localhost:3000').replace(/\/$/, '');

// KI-Anbieter: Anthropic (bezahlt) oder kostenlose Anbieter Gemini / Groq. Erster gesetzter Key gewinnt (oder AI_PROVIDER).
function resolveAi() {
  const E = process.env;
  const providers = {
    gemini: { label: 'Google Gemini (kostenlos)', key: E.GEMINI_API_KEY, base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash', kind: 'openai' },
    groq: { label: 'Groq (kostenlos)', key: E.GROQ_API_KEY, base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', kind: 'openai' },
    anthropic: { label: 'Anthropic Claude', key: E.ANTHROPIC_API_KEY, model: 'claude-haiku-5-5', kind: 'anthropic' },
  };
  const order = E.AI_PROVIDER && providers[E.AI_PROVIDER] ? [E.AI_PROVIDER] : ['gemini', 'groq', 'anthropic'];
  const name = order.find((n) => providers[n].key) ?? null;
  if (!name) return { name: null, key: null, model: null, label: 'FAQ-Modus (ohne KI-Key)' };
  return { name, ...providers[name], model: E.AI_MODEL || providers[name].model };
}

module.exports = {
  name: 'Abyss',
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.CLIENT_ID,
  clientSecret: process.env.CLIENT_SECRET,
  devGuildId: process.env.DEV_GUILD_ID || null,
  joinInvite: (process.env.JOIN_INVITE || 'elitedistrict').replace(/^.*\//, ''),
  messageContent: process.env.MESSAGE_CONTENT !== 'false',
  ai: resolveAi(),
  youtubeCookie: process.env.YOUTUBE_COOKIE || null,
  dashboardUrl,
  port: Number(process.env.PORT) || 3000,
  sessionSecret: process.env.SESSION_SECRET || 'change-me',
  bannerUrl:
    process.env.BANNER_URL ||
    'https://placehold.co/1200x400/1e1f22/5865f2/png?text=ABYSS+%C2%B7+Level+%C2%B7+Musik+%C2%B7+Fun',
  logoUrl:
    process.env.LOGO_URL ||
    'https://placehold.co/256x256/5865f2/ffffff/png?text=A',
  colors: {
    blurple: 0x5865f2,
    green: 0x57f287,
    yellow: 0xfee75c,
    red: 0xed4245,
  },
};
