// Deutsch Deck: junta games/deck/* en una sola página (public/deck/index.html) con las fuentes, el motor de Klaus
// y la bolsa de preguntas sacada del banco de la web. Se ejecuta con `npm run deck` (y al compilar).
//  - Opción múltiple del banco (sin las de lectura, que necesitan su texto), por dificultad: easy → Leicht, medium → Mittel,
//    hard/special → Schwer.
//  - Schwer se completa con «Fehlerjagd» (¿qué palabra está mal?) y «ordena la frase» convertidas en opción múltiple.
//  - Más las preguntas propias del juego (games/deck/extra-questions.mjs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBank } from '../server/bank/index.ts';
import { EXTRA } from '../games/deck/extra-questions.mjs';
import { KLAUS_SKINS } from '../shared/klaus-skins.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'games', 'deck');

/** Grupos de temas que se eligen al empezar (y en la sala de clase). */
export const GROUPS = {
  wortschatz: { de: 'Wortschatz', es: 'der/die/das y vocabulario', of: ['vocab'] },
  praesens: { de: 'Präsens', es: 'presente y verbos separables', of: ['praesens', 'trennbar'] },
  perfekt: { de: 'Perfekt', es: 'haben/sein + Partizip II', of: ['perfekt'] },
  akkusativ: { de: 'Akkusativ', es: 'einen · keinen · keine', of: ['akkusativ'] },
  dativ: { de: 'Dativ', es: 'dativo y preposiciones', of: ['dativ', 'praep'] },
  possessiv: { de: 'Possessivartikel', es: 'mein · dein · sein · ihr', of: ['possessiv'] },
  modal: { de: 'Modalverben', es: 'können · müssen · wollen', of: ['modal'] },
  imperativ: { de: 'Imperativ', es: 'Komm! · Kommt! · Kommen Sie!', of: ['imperativ'] },
  komparativ: { de: 'Komparativ', es: 'schneller als · am schnellsten', of: ['adjektiv', 'komparativ'] },
  nebensatz: { de: 'Nebensätze', es: 'weil · dass · wenn · orden', of: ['nebensatz', 'satzbau'] },
  alltag: { de: 'Alltag', es: 'presentarse, horas, diálogos', of: ['alltag', 'vorstellen'] },
};
const groupOf = (topic) => Object.entries(GROUPS).find(([, g]) => g.of.includes(topic))?.[0] ?? null;
const LEVEL = { easy: 'leicht', medium: 'mittel', hard: 'schwer', special: 'schwer' };
const clean = (s) => s.replace(/\s+/g, ' ').trim();
const bare = (s) => s.replace(/[.,!?;:«»"„“]+/g, '').toLowerCase().trim();

const SUB = /^(weil|dass|wenn|obwohl|ob|als|damit|bevor|nachdem|während|da)$/i;
/** Errores de orden típicos (no revoltijos): verbo en 2.ª posición dentro de la subordinada, sujeto antes del verbo tras
 * la subordinada, verbo y sujeto cambiados tras un complemento, partícula separable pegada al verbo. Conserva la coma. */
export function orderDistractors(ok) {
  const end = /[.?!]$/.test(ok) ? ok.slice(-1) : '.', body = ok.replace(/[.?!]$/, '');
  const [c1, ...rest] = body.split(/,\s*/), c2 = rest.join(', ');
  const w1 = c1.split(' '), w2 = c2 ? c2.split(' ') : null, out = [];
  const mk = (a, b) => { const s = a.join(' ') + (b ? `, ${b.join(' ')}` : ''); return s.charAt(0).toUpperCase() + s.slice(1) + end; };
  if (w2 && SUB.test(w1[0])) { // la subordinada va delante: «Weil ich Hunger habe, esse ich …»
    if (w2.length >= 2) out.push(mk(w1, [w2[1], w2[0], ...w2.slice(2)]));
    if (w1.length >= 3) out.push(mk([w1[0], w1.at(-1), ...w1.slice(1, -1)], w2));
  } else if (w2 && w2.length >= 3 && SUB.test(w2[0])) { // detrás: «…, weil ich schlecht geschlafen habe»
    out.push(mk(w1, [w2[0], w2[1], w2.at(-1), ...w2.slice(2, -1)]));
    out.push(mk(w1, [w2[0], w2.at(-1), ...w2.slice(1, -1)]));
  }
  const w = w2 ? null : w1, PRON = /^(ich|du|er|sie|es|wir|ihr|man)$/i;
  if (w && w.length >= 4 && SUB.test(w[0])) { // subordinada sola: «Weil mein Wecker nicht geklingelt hat.»
    const at = PRON.test(w[1]) ? 2 : 3;
    out.push(mk([...w.slice(0, at), w.at(-1), ...w.slice(at, -1)]), mk([w[0], w.at(-1), ...w.slice(1, -1)]));
  } else if (w && w.length >= 4) { // principal: el verbo conjugado al final · la última palabra justo detrás de la primera
    out.push(mk([w[0], ...w.slice(2), w[1]]), mk([w[0], w.at(-1), ...w.slice(1, -1)]));
  }
  return out;
}

export function buildPool() {
  const pool = { leicht: [], mittel: [], schwer: [] };
  const seen = new Set();
  const add = (lvl, q) => { const k = `${q.p}|${q.o.join('/')}`; if (seen.has(k)) return; seen.add(k); pool[lvl].push(q); };
  for (const q of loadBank().values()) {
    if (q.topic === 'lesen' || (q.tags ?? []).some((t) => t.startsWith('text:'))) continue;
    const g = groupOf(q.topic); if (!g) continue;
    const x = clean(q.why ?? q.explain ?? '');
    if (q.type === 'mc') {
      if (q.swatch || q.options.length < 2 || q.options.length > 4 || q.prompt.length > 120 || q.options.some((o) => o.length > 70)) continue;
      // La correcta, primera (el juego baraja). Las «fijas» (haben/sein, der/die/das…) conservan su orden.
      const o = q.fixed ? q.options.slice() : [q.options[q.answer], ...q.options.filter((_, i) => i !== q.answer)];
      const lvl = LEVEL[q.diff];
      if (q.options.length === 2 && lvl !== 'leicht') continue; // a cara o cruz solo en las fáciles
      const long = o.some((s) => s.length > 28);
      add(lvl, { t: g, p: clean(q.prompt), o, ...(q.fixed ? { a: q.answer, f: 1 } : {}), x, ...(long ? { cols: 1 } : {}), ...(/[¿¡áéíóúñ]/i.test(q.prompt) ? { es: 1 } : {}) });
    } else if (q.type === 'error') {
      const words = q.tokens.map((t) => t.replace(/[.,!?;:]+$/, ''));
      const wrong = words[q.wrong];
      const others = words.filter((w, i, a) => i !== q.wrong && w.length > 2 && bare(w) !== bare(wrong) && a.findIndex((x) => bare(x) === bare(w)) === i);
      if (others.length < 2) continue;
      const pickN = others.filter((_, i) => i % Math.max(1, Math.floor(others.length / 3)) === 0).slice(0, 3);
      add('schwer', { t: g, p: `¿Qué palabra está mal? «${q.tokens.join(' ')}»`, o: [wrong, ...pickN], x: clean(`${x} Correcto: ${q.fix[0]}.`), es: 1 });
    } else if (q.type === 'order') {
      const ok = q.accept[0]; if (q.tokens.length < 4 || q.tokens.length > 11) continue;
      const right = q.accept.map(bare), wrongs = orderDistractors(ok).filter((s, i, a) => !right.includes(bare(s)) && a.indexOf(s) === i);
      if (wrongs.length < 2) continue;
      add('schwer', { t: g, p: '¿Qué orden es correcto?', o: [ok, ...wrongs.slice(0, 2)], x, cols: 1, es: 1 });
    }
  }
  for (const q of EXTRA) add(q.d, { t: q.t, p: q.p, o: q.o, x: q.x, ...(q.cols ? { cols: q.cols } : {}), ...(q.es ? { es: 1 } : {}) });
  return pool;
}

function build() {
  const pool = buildPool();
  const read = (f) => readFileSync(join(SRC, f), 'utf8');
  const font = (family, file, weight) =>
    `@font-face{font-family:'${family}';font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${readFileSync(join(ROOT, 'node_modules', file)).toString('base64')}) format('woff2')}`;
  const fonts = [
    font('Space Grotesk Variable', '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2', '300 700'),
    font('Doto Variable', '@fontsource-variable/doto/files/doto-latin-wght-normal.woff2', '100 900'),
    font('Barlow Condensed', '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2', '700'),
    font('Barlow Condensed', '@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2', '800'),
  ].join('\n');
  const klaus = readFileSync(join(ROOT, 'public/klaus/klaus-renderer.js'), 'utf8').replaceAll('</script', '<\\/script');
  const skins = Object.fromEntries(KLAUS_SKINS.map((k) => [k.id, { label: k.label, rarity: k.rarity, accent: k.accent }]));
  // Música: la prepara «python -m music.compiler web …» en public/deck/music (MP3 + music.json). Sin ella, el juego va en silencio.
  const musicFile = join(ROOT, 'public', 'deck', 'music', 'music.json');
  const music = existsSync(musicFile) ? JSON.parse(readFileSync(musicFile, 'utf8')) : null;
  const data = `const MUSIC = ${JSON.stringify(music)};\nconst SKINDEF = ${JSON.stringify(skins)};\nconst POOL = ${JSON.stringify(pool)};\nconst GROUPS = ${JSON.stringify(Object.fromEntries(Object.entries(GROUPS).map(([k, g]) => [k, { de: g.de, es: g.es }])))};\n`;
  const js = ['core.js', 'cards.js', 'jokers.js', 'klaus.js', 'net.js', 'flow.js', 'shop.js', 'duel.js'].map(read).join('\n');
  const html = read('index.html')
    .replace('/*FONTS*/', () => fonts)
    .replace('/*CSS*/', () => read('style.css'))
    .replace('/*KLAUS*/', () => klaus)
    .replace('/*JS*/', () => `(() => {\n'use strict';\n${data}${js}\n})();`.replaceAll('</script', '<\\/script'));
  const outDir = join(ROOT, 'public', 'deck');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'index.html'), html);
  const n = Object.fromEntries(Object.entries(pool).map(([k, v]) => [k, v.length]));
  const byGroup = {}; for (const l of Object.values(pool)) for (const q of l) byGroup[q.t] = (byGroup[q.t] ?? 0) + 1;
  console.log(`public/deck/index.html · ${Math.round(html.length / 1024)} KB · preguntas`, n, byGroup);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) build();
