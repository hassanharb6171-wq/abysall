// Kleine Helfer, die mehrere Commands brauchen

// "10m", "2h", "1d", "1h30m", "45s" -> Millisekunden (null bei ungültiger Eingabe)
function parseDuration(input) {
  const re = /(\d+)\s*([smhd])/gi;
  const unit = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  const cleaned = String(input).toLowerCase().replace(/\s+/g, '');
  let total = 0;
  let consumed = '';
  let m;
  while ((m = re.exec(cleaned))) {
    total += Number(m[1]) * unit[m[2].toLowerCase()];
    consumed += m[0];
  }
  return total > 0 && consumed === cleaned ? total : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmtNum = (n) => Number(n ?? 0).toLocaleString('de-DE');

// JSON von einer Web-API holen (mit Timeout)
async function fetchJson(url, ms = 8000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'AbyssBot/2.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Sicherer Taschenrechner (kein eval): Zahlen und + - * / ^ % ( )
function calc(input) {
  const s = String(input).replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/');
  if (s.length > 100 || !/^[\d+\-*/^%().\s]+$/.test(s)) throw new Error('Ungültiger Ausdruck. Erlaubt: Zahlen und + - * / ^ % ( )');
  const tokens = s.match(/\d+(?:\.\d+)?|\.\d+|[()+\-*/^%]/g) ?? [];
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseExpr() {
    let v = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = next();
      const r = parseTerm();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  function parseTerm() {
    let v = parseUnary();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = next();
      const r = parseUnary();
      if ((op === '/' || op === '%') && r === 0) throw new Error('Durch 0 kann man nicht teilen.');
      v = op === '*' ? v * r : op === '/' ? v / r : v % r;
    }
    return v;
  }
  function parseUnary() {
    if (peek() === '-') {
      next();
      return -parseUnary();
    }
    if (peek() === '+') {
      next();
      return parseUnary();
    }
    return parsePow();
  }
  function parsePow() {
    const base = parseAtom();
    if (peek() === '^') {
      next();
      return Math.pow(base, parseUnary());
    }
    return base;
  }
  function parseAtom() {
    const t = next();
    if (t === undefined) throw new Error('Der Ausdruck ist unvollständig.');
    if (t === '(') {
      const v = parseExpr();
      if (next() !== ')') throw new Error('Eine Klammer fehlt.');
      return v;
    }
    if (/^[\d.]/.test(t)) return parseFloat(t);
    throw new Error(`Unerwartetes Zeichen: ${t}`);
  }

  const v = parseExpr();
  if (pos < tokens.length) throw new Error('Unerwartete Zeichen am Ende.');
  if (!Number.isFinite(v)) throw new Error('Das Ergebnis ist zu groß oder nicht definiert.');
  return v;
}

// Text für api.memegen.link kodieren (Leerzeichen -> _, ? -> ~q, …)
function memeText(t) {
  const map = { ' ': '_', _: '__', '-': '--', '?': '~q', '&': '~a', '%': '~p', '#': '~h', '/': '~s', '\\': '~b', '<': '~l', '>': '~g', '"': "''", '\n': '~n' };
  const out = [...String(t ?? '').trim()].map((ch) => map[ch] ?? ch).join('');
  return encodeURIComponent(out) || '_';
}

module.exports = { parseDuration, sleep, fmtNum, fetchJson, calc, memeText };
