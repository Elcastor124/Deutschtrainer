// Preguntas con dos respuestas buenas: «Sie ___ am Montag. (kaufen)» admite «kauft» (sie = ella) y «kaufen» (Sie =
// usted/ustedes, sie = ellos). Al principio de la frase la mayúscula no distingue «sie» de «Sie», y en medio de la
// frase «sie» en minúscula puede ser ella o ellos. Aquí se detectan esos casos y se acepta también la otra forma.
//
// Se aplica a todo el banco al cargarlo (bank/index.ts), así que vale en todos los juegos que lo usan. No cambia ids.
import type { Question } from '../../shared/types.ts';

/** 3.ª persona del singular de los verbos irregulares (y los que cambian la vocal). */
const SG: Record<string, string> = {
  sein: 'ist', haben: 'hat', werden: 'wird', wissen: 'weiß', können: 'kann', müssen: 'muss', wollen: 'will', dürfen: 'darf', sollen: 'soll', mögen: 'mag', möchten: 'möchte',
  lesen: 'liest', sehen: 'sieht', sprechen: 'spricht', essen: 'isst', nehmen: 'nimmt', geben: 'gibt', helfen: 'hilft', treffen: 'trifft', vergessen: 'vergisst', fahren: 'fährt',
  schlafen: 'schläft', laufen: 'läuft', tragen: 'trägt', waschen: 'wäscht', fallen: 'fällt', halten: 'hält', lassen: 'lässt', empfehlen: 'empfiehlt', werfen: 'wirft',
  brechen: 'bricht', gefallen: 'gefällt', fangen: 'fängt', backen: 'bäckt', raten: 'rät', schlagen: 'schlägt', wachsen: 'wächst', stehlen: 'stiehlt', sterben: 'stirbt',
  treten: 'tritt', einladen: 'lädt', vorlesen: 'liest', fernsehen: 'sieht', anfangen: 'fängt', abfahren: 'fährt', mitnehmen: 'nimmt', ausgeben: 'gibt',
};
const PL: Record<string, string> = { sein: 'sind' };

/** «kaufen» → { sg: 'kauft', pl: 'kaufen' }. Regla general con las excepciones de arriba. */
export function third(inf: string): { sg: string; pl: string } {
  if (SG[inf]) return { sg: SG[inf], pl: PL[inf] ?? inf };
  const stem = /[^e](el|er)n$/.test(inf) ? inf.slice(0, -1) : inf.replace(/e?n$/, '');
  // arbeiten → arbeitet, finden → findet, öffnen → öffnet, atmen → atmet (pero kommen → kommt, lernen → lernt)
  const sg = /[td]$/.test(stem) || /[^aeiouäöülrhmn][mn]$/.test(stem) ? `${stem}et` : `${stem}t`;
  return { sg, pl: inf };
}

const IS_INF = /^[a-zäöüß]{3,}(en|ern|eln)$/;
/** El sujeto del hueco es «Sie» a principio de frase o «sie» en minúscula: puede ser ella, ellos o usted. */
function ambiguousBefore(before: string): boolean { return /(^|[.!?:]\s+|[„«"]\s*)Sie\s+$/.test(before) || /(^|[\s(])sie\s+$/.test(before); }
function ambiguousAfter(after: string): boolean { return /^\s+sie([\s.,!?]|$)/.test(after); }

/** Las formas que valen además de `ok`, a partir del infinitivo que da la pista o de las propias opciones. */
function partners(ok: string, hint: string | undefined, pool: string[]): string[] {
  const infs = new Set<string>(hint ? [hint] : pool.filter((o) => IS_INF.test(o)));
  if (['ist', 'sind'].includes(ok)) infs.add('sein');
  if (['hat', 'haben'].includes(ok)) infs.add('haben');
  for (const [inf, sg] of Object.entries(SG)) if (sg === ok) infs.add(inf);
  const out: string[] = [];
  for (const inf of infs) {
    const { sg, pl } = third(inf);
    if (ok === sg) out.push(pl); else if (ok === pl) out.push(sg);
  }
  return out;
}

/** Devuelve la pregunta con la otra respuesta válida añadida, o la misma si no hace falta. */
export function twoWays<T extends Question>(q: T): T {
  if (q.type === 'mc') {
    const parts = q.prompt.split('___');
    if (parts.length !== 2 || !(ambiguousBefore(parts[0]) || ambiguousAfter(parts[1]))) return q;
    const hint = /\(([a-zäöüß]+)\)/.exec(q.prompt)?.[1], ok = q.options[q.answer];
    const also = partners(ok, hint, q.options).map((p) => q.options.indexOf(p)).filter((i) => i >= 0 && i !== q.answer);
    return also.length ? { ...q, also: [...new Set([...(q.also ?? []), ...also])] } : q;
  }
  if (q.type === 'gap') {
    const parts = q.text.split('___'); let changed = false;
    const gaps = q.gaps.map((alts, i) => {
      if (!(ambiguousBefore(parts[i]) || ambiguousAfter(parts[i + 1] ?? ''))) return alts;
      const hint = /\(([a-zäöüß]+)\)/.exec(parts[i + 1] ?? '')?.[1] ?? /\(([a-zäöüß]+)\)/.exec(q.text)?.[1];
      const add = alts.flatMap((a) => partners(a, hint, [])).filter((p) => !alts.includes(p));
      if (add.length) changed = true; return [...alts, ...add];
    });
    return changed ? { ...q, gaps } : q;
  }
  if (q.type === 'write') {
    const parts = q.prompt.split('___');
    if (parts.length !== 2 || !(ambiguousBefore(parts[0]) || ambiguousAfter(parts[1]))) return q;
    const hint = /\(([a-zäöüß]+)\)/.exec(q.prompt)?.[1];
    const add = q.accept.flatMap((a) => partners(a, hint, [])).filter((p) => !q.accept.includes(p));
    return add.length ? { ...q, accept: [...q.accept, ...add] } : q;
  }
  return q;
}
