// Deutsch Deck · convierte a opción múltiple las preguntas del banco común que no lo son (huecos, respuestas escritas,
// parejas y construir frase), para que el juego —que solo tiene botones— use el mismo banco que los demás juegos.
//
// Las opciones falsas salen de la misma familia que la respuesta: artículos con artículos, formas del mismo verbo,
// preposiciones con preposiciones, números con números… Nunca es falsa una que el banco da por buena, y si la frase
// tiene un «Sie ___» ambiguo, las dos formas cuentan como acierto (server/bank/ambig.ts).
import { third, twoWays } from '../server/bank/ambig.ts';

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rngOf = (seed) => { let a = hash(seed) || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const shuffled = (xs, r) => { const a = xs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const bare = (s) => s.replace(/[.,!?;:«»"„“]+/g, '').replace(/\s+/g, ' ').toLowerCase().trim();
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const isCap = (s) => /^[A-ZÄÖÜ]/.test(s);

// ───────── Familias de palabras ─────────
const POSS_BASE = ['mein', 'dein', 'sein', 'ihr', 'unser', 'euer'];
const FAMILIES = [
  ['der', 'die', 'das', 'den', 'dem', 'des'],
  ['ein', 'eine', 'einen', 'einem', 'einer', 'eines'],
  ['kein', 'keine', 'keinen', 'keinem', 'keiner', 'keines'],
  ...POSS_BASE.map((b) => (b === 'euer' ? ['euer', 'eure', 'euren', 'eurem', 'eurer'] : ['', 'e', 'en', 'em', 'er'].map((e) => b + e))),
  ['dieser', 'diese', 'dieses', 'diesen', 'diesem'],
  ['habe', 'hast', 'hat', 'haben', 'habt', 'bin', 'bist', 'ist', 'sind', 'seid'],
  ['im', 'ins', 'am', 'ans', 'zum', 'zur', 'beim', 'vom', 'in', 'an', 'auf', 'mit', 'zu', 'bei', 'nach', 'von', 'aus', 'für', 'ohne', 'um', 'gegen', 'durch', 'über', 'unter', 'vor', 'hinter', 'neben', 'zwischen', 'seit', 'ab', 'bis'],
  ['ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr', 'mich', 'dich', 'ihn', 'uns', 'euch', 'mir', 'dir', 'ihm', 'ihnen', 'Ihnen'],
  ['weil', 'dass', 'wenn', 'obwohl', 'ob', 'als', 'denn', 'aber', 'deshalb', 'trotzdem', 'damit', 'bevor', 'nachdem', 'sondern', 'oder', 'und'],
  ['wer', 'was', 'wo', 'wohin', 'woher', 'wann', 'wie', 'warum', 'welche', 'welcher', 'welches', 'wie viel', 'wie viele'],
  ['an', 'auf', 'aus', 'ein', 'mit', 'um', 'zu', 'ab', 'vor', 'weg', 'zurück', 'fern', 'los', 'her', 'hin'],
  ['eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'hundert', 'tausend'],
  ['rot', 'blau', 'grün', 'gelb', 'schwarz', 'weiß', 'braun', 'grau', 'orange', 'rosa', 'lila'],
  ['e', 'st', 't', 'en', 'n', 'et', 'est'],
  ['sehr', 'viel', 'ein bisschen', 'gar nicht', 'oft', 'nie', 'immer', 'manchmal', 'gern', 'lieber', 'am liebsten'],
];
const PARTICLES = ['weh', 'an', 'auf', 'aus', 'ein', 'mit', 'um', 'zu', 'ab', 'vor', 'weg', 'zurück', 'fern', 'los', 'her', 'hin'];
function familyOf(answer, topic) {
  const a = answer.toLowerCase();
  if (topic === 'trennbar' && PARTICLES.includes(a)) return PARTICLES;
  // las de los posesivos y artículos se reconocen aunque lleven mayúscula
  return FAMILIES.find((f) => f.map((x) => x.toLowerCase()).includes(a)) ?? null;
}

// ───────── Formas de un verbo ─────────
const MODAL_DU = { können: 'kannst', müssen: 'musst', wollen: 'willst', dürfen: 'darfst', sollen: 'sollst', mögen: 'magst', möchten: 'möchtest', sein: 'bist', haben: 'hast', werden: 'wirst', wissen: 'weißt' };
const MODAL_ICH = { können: 'kann', müssen: 'muss', wollen: 'will', dürfen: 'darf', sollen: 'soll', mögen: 'mag', möchten: 'möchte', sein: 'bin', haben: 'habe', werden: 'werde', wissen: 'weiß' };
const IHR = { sein: 'seid', haben: 'habt', können: 'könnt', müssen: 'müsst', wollen: 'wollt', dürfen: 'dürft', sollen: 'sollt', mögen: 'mögt', möchten: 'möchtet', werden: 'werdet', wissen: 'wisst' };
const SEP = ['weh', 'zurück', 'zusammen', 'vorbei', 'weiter', 'spazieren', 'kennen', 'statt', 'teil', 'fest', 'fern', 'nach', 'auf', 'aus', 'ein', 'mit', 'vor', 'weg', 'los', 'her', 'hin', 'ab', 'an', 'um', 'zu'];
/** «aufstehen» → ['auf', 'stehen']; los no separables, ['', inf]. */
const splitSep = (inf) => { for (const p of SEP) if (inf.startsWith(p) && inf.length - p.length >= 4 && !/^(en|n)$/.test(inf.slice(p.length))) return [p, inf.slice(p.length)]; return ['', inf]; };
const stemOf = (inf) => (/[^e](el|er)n$/.test(inf) ? inf.slice(0, -1) : inf.replace(/e?n$/, ''));
const needsE = (stem) => /[td]$/.test(stem) || /[^aeiouäöülrhmn][mn]$/.test(stem);
/** Presente de ich, du, er, wir/sie, ihr (en ese orden, aunque se repitan). */
export function presentForms(inf) {
  if (!/^[a-zäöüß]{3,}n$/.test(inf)) return [];
  const { sg, pl } = third(inf), stem = stemOf(inf), e = needsE(stem) ? 'e' : '';
  const du = MODAL_DU[inf] ?? (/[sßzx]$/.test(stem) ? `${stem}t` : sg.endsWith('st') ? sg : `${sg.slice(0, -1)}st`);
  return [MODAL_ICH[inf] ?? `${stem}e`, du, sg, pl, IHR[inf] ?? `${stem}${e}t`];
}
/** Imperativo de du, ihr y Sie: «lesen» → lies, lest, lesen. */
function imperativeForms(inf) {
  const forms = presentForms(inf); if (!forms.length) return [];
  const [, du, sg] = forms, stem = stemOf(inf), vowel = /i/.test(sg) && !/i/.test(stem);       // e → i / ie: gib, lies, nimm, sprich
  return [...new Set([inf === 'sein' ? 'sei' : vowel ? sg.slice(0, -1) : stem, forms[4], inf, du])];
}
/** Errores típicos con el Partizip II: débil por fuerte y al revés, el «ge-» en mal sitio, y el infinitivo. */
function participleWrongs(answer, inf) {
  const out = [];
  const m = /^(.*?)ge(.+)(en|t)$/.exec(answer);
  if (m) { const [, pre, mid, end] = m; out.push(`${pre}ge${mid}${end === 't' ? 'en' : 't'}`); if (pre) out.push(`ge${pre}${mid}${end}`); }
  if (inf) { const [pre, base] = splitSep(inf), st = stemOf(base); out.push(`${pre}ge${st}t`, `${pre}ge${st}en`, inf, third(inf).sg); }
  return out;
}
/** Formas falsas de un verbo según lo que se pregunta: presente, imperativo o Partizip II (las separables, por partes). */
export function verbWrongs(answer, inf, topic) {
  if (!inf || !(/^[a-zäöüß]{3,}(en|ern|eln|un)$/.test(inf) || inf === 'sein')) return [];
  const [pre, base] = splitSep(inf), low = answer.toLowerCase();
  const pres = [...new Set(presentForms(base))], withPre = (xs) => (pre && low.startsWith(pre) ? xs.map((f) => pre + f) : xs);
  if (withPre(pres).includes(low)) return withPre(pres);
  if (topic === 'imperativ' || imperativeForms(base).includes(low)) return imperativeForms(base);
  return participleWrongs(low, inf);
}
/** El infinitivo que da la pista: «(können)» o «Präsens de «geben»». En vocabulario las comillas llevan la palabra en español: ahí no hay pista. */
const VERB_TOPICS = ['praesens', 'perfekt', 'modal', 'trennbar', 'imperativ', 'nebensatz', 'dativ', 'akkusativ', 'satzbau'];
const hintOf = (topic, ...texts) => { if (!VERB_TOPICS.includes(topic)) return null; for (const t of texts) { const m = /\(([a-zäöüß]{3,}n)\)|«([a-zäöüß]{3,}n)»/.exec(t ?? ''); if (m) return m[1] ?? m[2]; } return null; };

/** Hasta `n` opciones falsas para `answer`, sin ninguna de las que el banco da por buenas. */
function wrongsFor(answer, ok, { hint, topic, topicAnswers, seed, n = 3 }) {
  const r = rngOf(seed), okBare = new Set(ok.map(bare)), out = [];
  const push = (list) => { for (const w of shuffled(list.filter(Boolean), r)) { const x = isCap(answer) && !isCap(w) && answer !== 'Ihnen' ? cap(w) : w; if (out.length < n && !okBare.has(bare(x)) && !out.some((o) => bare(o) === bare(x))) out.push(x); } };
  const fam = familyOf(answer, topic);
  if (fam) push(fam);
  else if (hint) push(verbWrongs(answer, hint, topic));
  else if (/^(.*?)ge.+(en|t)$/.test(answer)) push(participleWrongs(answer.toLowerCase(), null));   // Partizip II sin pista
  // Si aún faltan, respuestas del mismo tema y de la misma forma (un Partizip II con otro, una frase con otra…)
  const shape = (w) => (/^(.*?)ge.+(en|t)$/.test(w) ? 'pp' : w.includes(' ') ? 'multi' : 'one');
  if (out.length < n && topicAnswers) push(topicAnswers.filter((w) => Math.abs(w.length - answer.length) <= 4 && isCap(w) === isCap(answer) && shape(w) === shape(answer) && !familyOf(w)));
  return out;
}

// ───────── Conversores ─────────
/** Hueco (uno o dos) → opción múltiple. */
export function gapToMc(q, topicAnswers) {
  if (q.gaps.length > 2) return null;
  const hint = hintOf(q.topic, q.prompt, q.text);
  if (q.gaps.length === 1) {
    const ok = q.gaps[0], answer = ok[0], wrongs = wrongsFor(answer, ok, { hint, topic: q.topic, topicAnswers, seed: q.id });
    if (wrongs.length < 2) return null;
    const p = /^(Completa|Rellena|Escribe)\b/i.test(q.prompt) || q.prompt.length > 50 ? q.text : `${q.prompt.replace(/:$/, '')}: ${q.text}`;
    return withAlso({ p, o: [answer, ...wrongs] });
  }
  // Dos huecos: cada opción es la pareja completa («hat · eingekauft»); las falsas cambian una pieza o las dos
  const [a, b] = q.gaps, wa = wrongsFor(a[0], a, { hint, topic: q.topic, topicAnswers, seed: `${q.id}a`, n: 2 }), wb = wrongsFor(b[0], b, { hint, topic: q.topic, topicAnswers, seed: `${q.id}b`, n: 2 });
  if (!wa.length || !wb.length) return null;
  const opts = [`${a[0]} · ${b[0]}`, `${wa[0]} · ${b[0]}`, `${a[0]} · ${wb[0]}`, `${wa[1] ?? wa[0]} · ${wb[1] ?? wb[0]}`];
  return { p: q.text, o: [...new Set(opts)] };
}
/** Respuesta escrita corta (vocabulario, Partizip II, colores…) → opción múltiple. Las frases largas, con orden de palabras. */
export function writeToMc(q, topicAnswers, orderDistractors) {
  const answer = q.accept[0];
  if (answer.split(' ').length >= 4) { // frase entera (unir con weil, obwohl…): las falsas son errores de orden típicos
    const okB = q.accept.map(bare), wrongs = orderDistractors(answer).filter((s, i, xs) => !okB.includes(bare(s)) && xs.indexOf(s) === i);
    return wrongs.length >= 2 ? { p: q.prompt, o: [answer, ...wrongs.slice(0, 2)], cols: 1 } : null;
  }
  // Falsas de la misma clase de palabra: sustantivos del mismo género, verbos con verbos, el resto (adjetivos, adverbios…) entre sí
  const art = /^(der|die|das) /.exec(answer)?.[1], kind = (w) => (/^(der|die|das) /.test(w) ? 'n' : /^[a-zäöüß]+(en|ern|eln)$/.test(w) ? 'v' : /^[a-zäöüß]+$/.test(w) ? 'a' : 'x');
  const pool = art ? topicAnswers.filter((w) => w.startsWith(`${art} `)) : topicAnswers.filter((w) => kind(w) === kind(answer));
  const wrongs = wrongsFor(answer, q.accept, { hint: hintOf(q.topic, q.prompt), topic: q.topic, topicAnswers: pool, seed: q.id });
  return wrongs.length >= 2 ? { p: asChoice(q.prompt), o: [answer, ...wrongs] } : null;
}
/** «Escribe en alemán, con artículo: «el banco»» → «el banco» en alemán. Un botón no se escribe. */
const asChoice = (p) => p.replace(/^Escribe en alemán(, con artículo)?:\s*(.+)$/, '$2 en alemán').replace(/^Escribe el (número|Partizip II)/, 'El $1').replace(/^Escribe /, 'Elige ');
/** Parejas → hasta tres preguntas «X → ?» con las otras parejas como falsas. */
export function matchToMc(q) {
  if (q.pairs.length < 4) return [];
  const r = rngOf(q.id), rights = q.pairs.map((p) => p[1]);
  const translate = /traducción|significa|tradu/i.test(q.prompt);
  return shuffled(q.pairs, r).slice(0, 3).map(([l, rt]) => ({ p: translate ? `¿Qué significa «${l}»?` : `«${l}» →`, o: [rt, ...shuffled(rights.filter((x) => x !== rt), r).slice(0, 3)] }));
}
/** Construir frase → elegir la frase bien construida. */
export function buildToMc(q, orderDistractors) {
  const ok = q.accept[0], okB = q.accept.map(bare);
  const wrongs = orderDistractors(ok).filter((s, i, xs) => !okB.includes(bare(s)) && xs.indexOf(s) === i);
  return wrongs.length >= 2 ? { p: `${q.prompt.replace(/[.:]$/, '')}: ¿cuál está bien?`, o: [ok, ...wrongs.slice(0, 2)], cols: 1 } : null;
}
/** Si el enunciado tiene un «Sie ___» ambiguo, las dos formas cuentan (índices en «k»). */
function withAlso(item) {
  const q = twoWays({ id: 'x', type: 'mc', topic: 'praesens', diff: 'easy', src: 'bank', explain: '', prompt: item.p, options: item.o, answer: 0 });
  return q.also?.length ? { ...item, k: q.also } : item;
}
