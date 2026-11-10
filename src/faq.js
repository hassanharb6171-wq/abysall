// FAQ-Modus: beantwortet Fragen ohne KI und ohne Key, indem die passendste Frage aus dem Server-Wissen gesucht wird.
// Format im Dashboard (Server-Wissen), Einträge durch eine Leerzeile getrennt:
//   F: Wie werde ich Supporter?
//   A: Bewirb dich im Kanal #team.
const STOP = new Set('der die das ein eine einen einem einer und oder aber ich du er sie es wir ihr ist sind war bin bist wie was wo wer wann warum wieso kann kannst koennen muss soll in im am an auf zu zum zur von mit für fuer bei nach aus um den dem des mein meine mich mir dir wird werden hat haben nicht kein keine auch noch nur mal bitte hallo hi hey gibt gibts es wenn dann dass das the is a to how what'.split(' '));

const norm = (s) => s.toLowerCase().replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss');
function tokens(s) {
  return norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.slice(0, 5)); // grobe Wortstämme
}

// -> [{ q, a, qt:Set, at:Set }]
function parse(knowledge) {
  const entries = [];
  for (const block of String(knowledge ?? '').split(/\n\s*\n/)) {
    const lines = block.trim().split('\n');
    const qi = lines.findIndex((l) => /^\s*(f|q|frage)\s*[:.)-]/i.test(l));
    const ai = lines.findIndex((l) => /^\s*(a|antwort)\s*[:.)-]/i.test(l));
    let q, a;
    if (qi >= 0 && ai > qi) {
      q = lines.slice(qi, ai).join(' ').replace(/^\s*(f|q|frage)\s*[:.)-]\s*/i, '').trim();
      a = lines.slice(ai).join('\n').replace(/^\s*(a|antwort)\s*[:.)-]\s*/i, '').trim();
    } else if (lines.length >= 2) {
      q = lines[0].trim(); // erste Zeile = Thema/Frage, Rest = Antwort
      a = lines.slice(1).join('\n').trim();
    }
    if (q && a) entries.push({ q, a, qt: new Set(tokens(q)), at: new Set(tokens(a)) });
  }
  return entries;
}

// Gibt { text } oder null zurück, wenn nichts Passendes gefunden wurde
function answer(knowledge, question) {
  const qt = new Set(tokens(question));
  if (!qt.size) return null;
  let best = null;
  for (const e of parse(knowledge)) {
    let hit = 0, hitA = 0;
    for (const t of qt) { if (e.qt.has(t)) hit++; else if (e.at.has(t)) hitA += 0.4; }
    const score = (hit + hitA) / Math.sqrt(qt.size * Math.max(1, e.qt.size));
    if (!best || score > best.score) best = { score, e };
  }
  return best && best.score >= 0.4 ? { text: best.e.a, matched: best.e.q, score: best.score } : null;
}

module.exports = { parse, answer };
