// «Auf die Plätze!» — Lektion 9 (75 min): cierra A1 con el imperativo (Klaus imp-01) y abre A2 con el comparativo
// y el superlativo (Klaus adj-01). Comprueba que las tablas coinciden con las de Klaus, que los resultados de atletismo
// y las frases que los comentan no se contradicen, que no usa red, IA, imágenes ni audio, y la integración en curso y biblioteca.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { COURSE, courseOrder } from '../src/course.ts';
import { parseCatalog } from '../src/catalog.ts';
import { LESSONS, lessonById } from '../server/ai/lessons.ts';

const root = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(root, 'public/presentaciones/auf-die-plaetze.html'), 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
const constant = <T>(name: string): T => {
  const m = script.match(new RegExp(`^const ${name}=(.*);$`, 'm'));
  if (!m) throw new Error('falta ' + name);
  return JSON.parse(m[1]) as T;
};
const raw = JSON.parse(readFileSync(resolve(root, 'public/presentaciones/catalogo.json'), 'utf8')) as Record<string, unknown>[];
type Table = { columns: string[]; rows: [string, string[]][] };
type Gap = [string, string[], number];
type Disc = { id: string; name: string; low: boolean; res: [string, number, string][]; qa: [string, string][] };
const klausTable = (lesson: string, id: string) => {
  const a = lessonById(lesson)!.activities.find((x) => x.id === id) as unknown as { columns: string[]; rows: { label: string; cells: string[] }[] };
  return { columns: a.columns.slice(1), rows: a.rows.map((r) => [r.label, r.cells]) };
};

describe('Auf die Plätze! · minutaje y estructura', () => {
  it('cada diapositiva abre y cierra sus <div> (si no, las siguientes quedan fuera del #deck y no se pueden alcanzar)', () => {
    const blocks = [...html.matchAll(/<section class="slide[\s\S]*?<\/section>/g)].map((m) => m[0]);
    expect(blocks).toHaveLength(20);
    blocks.forEach((b, k) => expect((b.match(/<div\b/g) ?? []).length, `diapositiva ${k + 1}`).toBe((b.match(/<\/div>/g) ?? []).length));
  });
  it('20 diapositivas con minutaje continuo de 0 a 75, notas del profesor y ayuda de Klaus en cada una', () => {
    const sections = [...html.matchAll(/<section class="slide[^"]*"[^>]*>/g)].map((m) => m[0]);
    expect(sections).toHaveLength(20);
    const spans = sections.map((s) => s.match(/data-min="([^"]+)"/)![1].split('–').map(Number));
    expect(spans[0][0]).toBe(0);
    expect(spans.at(-1)![1]).toBe(75);
    for (let k = 1; k < spans.length; k++) expect(spans[k][0], `diapositiva ${k + 1}`).toBe(spans[k - 1][1]);
    for (const [a, b] of spans) expect(b).toBeGreaterThan(a);
    const hints = constant<Record<string, string[]>>('HINTS');
    for (const s of sections) {
      expect(s.match(/data-note="([^"]+)"/)![1].length).toBeGreaterThan(40);
      const help = s.match(/data-help="([^"]+)"/)?.[1] ?? 'default';
      expect(hints[help], help).toBeDefined();
    }
  });

  it('las funciones de Espacio (data-sp) y R (data-r) existen en el script', () => {
    const fns = [...html.matchAll(/data-(?:sp|r)="([A-Za-z]+)"/g)].map((m) => m[1]);
    expect(fns.length).toBeGreaterThan(8);
    for (const f of new Set(fns)) expect(script, f).toMatch(new RegExp(`function ${f}\\(`));
  });

  it('A1 termina hoy (imperativo) y A2 empieza con comparativo y superlativo', () => {
    expect(html).toContain('<title>Auf die Plätze! · Imperativ, Komparativ und Superlativ</title>');
    const a1 = LESSONS.filter((l) => l.level === 'A1').map((l) => l.unit.replace(/^A1 · /, ''));
    expect(constant<string[]>('A1LIST')).toEqual(a1);
    expect(LESSONS.filter((l) => l.level === 'A1').at(-1)!.id).toBe('imp-01');
  });
});

describe('Auf die Plätze! · coherencia con las clases de Klaus', () => {
  it('la tabla del imperativo es la de Klaus (imp-g1)', () => {
    expect(constant<Table>('IMP_TABLE')).toEqual(klausTable('imp-01', 'imp-g1'));
  });

  it('la tabla de adjetivos tiene las mismas formas que la de Klaus (adj-g1)', () => {
    const mine = constant<Table>('ADJ_TABLE');
    const klaus = klausTable('adj-01', 'adj-g1');
    expect(mine.rows.map((r) => r[1])).toEqual(klaus.rows.map((r) => r[1]));
  });

  it('el truco de du: se tacha «du» y -st (o -t en lesen); a → ä no pasa al imperativo', () => {
    for (const [inf, du, stem, end, imp] of constant<string[][]>('MORPH')) {
      if (inf === 'sein') { expect(imp).toBe('Sei!'); continue; }
      expect(du).toBe('du ');
      expect(['st', 't']).toContain(end);
      const base = stem.replace('ä', 'a').replace('äu', 'au');
      expect(imp, inf).toBe(base[0].toUpperCase() + base.slice(1) + '!');
    }
    expect(constant<string[][]>('MORPH').map((m) => m[4])).toEqual(['Komm!', 'Mach!', 'Nimm!', 'Sprich!', 'Lies!', 'Fahr!', 'Lauf!', 'Sei!']);
  });

  it('las reglas coinciden con las del tutor: -er + als (nunca wie ni «mehr»), so … wie, am …-sten', () => {
    const tutor = readFileSync(resolve(root, 'server/tutor.ts'), 'utf8');
    expect(tutor).toContain('adjetivo + -er + als');
    expect(tutor).toContain('am + adjetivo + -sten');
    const correct = [
      ...constant<Gap[]>('ALSWIE').map(([q, o, k]) => q.replace('___', o[k])),
      ...constant<Gap[]>('ADJ_GAPS').map(([q, o, k]) => q.replace('___', o[k])),
      ...constant<[string, string | null, string][]>('FEHLER').map(([w, ok]) => ok ?? w),
      ...constant<Disc[]>('DISC').flatMap((d) => d.qa.map((x) => x[1])),
    ];
    for (const s of correct) {
      expect(s, s).not.toMatch(/\b(schneller|langsamer|weiter|höher|größer|kälter|stärker|länger|besser|lieber|mehr|älter|jünger|kleiner) wie\b/);
      expect(s, s).not.toMatch(/\bmehr (schnell|stark|gern|gut|groß|alt|weit|hoch)\b/);
      expect(s, s).not.toMatch(/\bso \w+ als\b/);
    }
  });
});

describe('Auf die Plätze! · datos de clase', () => {
  it('ejercicios: la respuesta está entre las opciones y las soluciones son correctas', () => {
    const imp = constant<Gap[]>('IMP_GAPS');
    const adj = constant<Gap[]>('ADJ_GAPS');
    const aw = constant<Gap[]>('ALSWIE');
    for (const [q, o, k] of [...imp, ...adj, ...aw]) {
      expect(q).toContain('___');
      expect(k, q).toBeGreaterThanOrEqual(0);
      expect(k, q).toBeLessThan(o.length);
      expect(new Set(o).size).toBe(o.length);
    }
    expect(imp.map(([, o, k]) => o[k])).toEqual(['wirf', 'seid', 'kommen Sie', 'fahr', 'sprich', 'hört', 'nimm', 'fangen']);
    expect(adj.map(([, o, k]) => o[k])).toEqual(['länger', 'kältesten', 'lieber', 'meisten', 'besser', 'stärker', 'schnellsten', 'höher']);
    expect(aw.map(([, o, k]) => o[k])).toEqual(['wie', 'als', 'wie', 'als', 'wie', 'als']);
  });

  it('los resultados de atletismo están ordenados y las frases del podio dicen la verdad', () => {
    const disc = constant<Disc[]>('DISC');
    expect(disc.map((d) => d.name)).toEqual(['100-m-Lauf', 'Weitsprung', 'Hochsprung', 'Ballwurf']);
    const val: Record<string, Record<string, number>> = {};
    for (const d of disc) {
      const v = d.res.map((r) => r[1]);
      expect([...v].sort((a, b) => (d.low ? a - b : b - a))).toEqual(v);
      expect(new Set(d.res.map((r) => r[0]))).toEqual(new Set(['Mia', 'Ela', 'Jonas', 'Ben']));
      for (const [, x, label] of d.res) expect(label.replace(',', '.')).toContain(String(x));
      val[d.id] = Object.fromEntries(d.res.map((r) => [r[0], d.low ? -r[1] : r[1]]));   // más alto = mejor
      // «X … am …-sten» nombra al primero (o al último con langsamsten)
      for (const [, a] of d.qa) {
        const m = a.match(/^(\w+) \w+ am (\w+)\./);
        if (m) expect(m[1], a).toBe(m[2] === 'langsamsten' ? d.res.at(-1)![0] : d.res[0][0]);
        const c = a.match(/(\w+) \w+ (?:schneller|weiter|höher) als (\w+)\./);
        if (c) expect(val[d.id][c[1]], a).toBeGreaterThan(val[d.id][c[2]]);
        const n = a.match(/(\w+) \w+ nicht so \w+ wie (\w+)\./);
        if (n) expect(val[d.id][n[1]], a).toBeLessThan(val[d.id][n[2]]);
      }
    }
    // Frases sueltas que citan los mismos resultados
    expect(val.sprint.Mia).toBeGreaterThan(val.sprint.Jonas);              // Mia ist schneller als Jonas.
    expect(val.sprint.Ben).toBeLessThan(val.sprint.Ela);                   // Ben ist nicht so schnell wie Ela.
    expect(val.wurf.Jonas).toBeGreaterThan(val.wurf.Ben);                  // Jonas wirft weiter als Ben.
    expect(disc.find((d) => d.id === 'hoch')!.res[0][0]).toBe('Ela');      // Videobeweis: Ela springt am höchsten.
    expect(html).toContain('Ben ist <mark>nicht so schnell wie</mark> Mia.');
  });

  it('Videobeweis: 10 escenas, 8 con error y 2 correctas, cada una con explicación', () => {
    const f = constant<[string, string | null, string][]>('FEHLER');
    expect(f).toHaveLength(10);
    expect(f.filter(([, ok]) => ok === null)).toHaveLength(2);
    for (const [w, ok, why] of f) {
      expect(why.length).toBeGreaterThan(10);
      if (ok) expect(ok).not.toBe(w);
    }
  });

  it('imperativos de las tarjetas: verbos separables con el prefijo al final y Sie detrás del verbo', () => {
    for (const [, who, de] of [...constant<string[][]>('TRENN'), ...constant<string[][]>('SPRINT')]) {
      expect(de).toMatch(/!$/);
      if (who === 'Sie') expect(de).toMatch(/^\w+en Sie /);
      else expect(de).not.toMatch(/\b(du|ihr)\b/);
    }
    expect(constant<string[][]>('TRENN').map((t) => t[2])).toEqual(['Steh auf!', 'Macht mit!', 'Fangen Sie an!', 'Hör zu!', 'Hört auf!', 'Gib den Ball ab!']);
    for (const [, ihr] of constant<string[][]>('CMDS')) expect(ihr).toMatch(/^¡/);
    for (const [de] of constant<string[][]>('CMDS')) expect(de).toMatch(/^[A-ZÄÖÜ]\w*t\b/);   // forma de ihr
  });

  it('Trainer-Tipps: formas de du, ihr y Sie coherentes con el truco', () => {
    const t = constant<string[][]>('TIPPS');
    expect(t.length).toBeGreaterThanOrEqual(8);
    for (const [inf, , ihr, sie] of t) {
      expect(sie).toBe(inf[0].toUpperCase() + inf.slice(1) + ' Sie');
      expect(ihr.endsWith('t')).toBe(true);
    }
    expect(Object.fromEntries(t.map((x) => [x[0], x[1]]))).toMatchObject({ laufen: 'Lauf', sprechen: 'Sprich', schlafen: 'Schlaf', werfen: 'Wirf', lesen: 'Lies' });
  });
});

describe('Auf die Plätze! · seguridad y accesibilidad', () => {
  it('sin red, IA, imágenes ni audio; respeta reduced motion; guarda con su propio prefijo', () => {
    for (const bad of ['fetch(', '/api/', '<img', '<audio', 'autoplay', 'XMLHttpRequest', 'WebSocket']) expect(html, bad).not.toContain(bad);
    expect(html).toContain('prefers-reduced-motion');
    expect(script).toContain("localStorage.getItem('adp:'+k)");
    expect(html).not.toContain("'biz:");
    expect(html).not.toContain('\r\n');
    expect(html).toContain('/klaus/klaus-renderer.js');
  });

  it('enlaza a las clases de Klaus y a la práctica de los dos temas', () => {
    expect(html).toContain('href="/unterricht?leccion=imp-01"');
    expect(html).toContain('href="/unterricht?leccion=adj-01"');
    expect(html).toContain('href="/practica?temas=imperativ,adjektiv"');
  });
});

describe('Auf die Plätze! · integración', () => {
  it('catálogo: Lektion 9 con huella SHA-256 correcta', () => {
    const e = raw.find((x) => x.id === 'auf-die-plaetze')!;
    expect(e).toMatchObject({ file: '/presentaciones/auf-die-plaetze.html', unit: 9, level: 'A1 → A2' });
    expect(createHash('sha256').update(html.replace(/\r\n?/g, '\n')).digest('hex')).toBe(e.sha256);
    expect(parseCatalog(raw).map((p) => p.id)).toContain('auf-die-plaetze');
  });

  it('curso: Lektion 9 antes del simulacro, con las dos clases de Klaus que faltaban', () => {
    const u = COURSE.find((x) => x.id === 'auf-die-plaetze')!;
    expect(u.n).toBe(9);
    expect(COURSE.at(-1)!.id).toBe('road-to-b1');
    expect(u.presentation).toBe('auf-die-plaetze');
    expect(u.klaus).toEqual(['imp-01', 'adj-01']);
    expect(u.topics).toEqual(['imperativ', 'adjektiv']);
    expect(courseOrder('auf-die-plaetze')).toBeGreaterThan(courseOrder('deutsch-ohne-grenzen'));
    // Ahora todas las clases de Klaus están en el curso
    const used = new Set(COURSE.flatMap((c) => c.klaus ?? []));
    for (const l of LESSONS) expect(used.has(l.id), l.id).toBe(true);
  });

  it('Business-Deutsch remite a la Lektion 9 en vez de presentar la gramática como nueva', () => {
    const biz = readFileSync(resolve(root, 'public/presentaciones/business-deutsch.html'), 'utf8');
    expect(biz).not.toContain('Grammatik neu');
    expect(biz).not.toContain('Gramática nueva');
    expect(biz.match(/Lektion 9 «Auf die Plätze!»/g)).toHaveLength(2);
  });
});
