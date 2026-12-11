// «Deutsch ohne Grenzen · Einfach sprechen!» — Sprechtraining 01 (presentación nativa, 75 min).
// Comprueba el contenido pedido por el profesor (bancos de preguntas, misiones, imprevistos, soluciones),
// que no se usa ninguna API de IA ni autoplay, y la integración en curso + biblioteca sin cambiar la ruta.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { COURSE, courseOrder } from '../src/course.ts';
import { parseCatalog } from '../src/catalog.ts';

const root = resolve(import.meta.dirname, '..');
const FILE = 'public/presentaciones/deutsch-ohne-grenzen.html';
const html = readFileSync(resolve(root, FILE), 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
const constant = <T>(name: string): T => {
  const m = script.match(new RegExp(`^const ${name}=(.*);$`, 'm'));
  if (!m) throw new Error('falta ' + name);
  return JSON.parse(m[1]) as T;
};
const raw = JSON.parse(readFileSync(resolve(root, 'public/presentaciones/catalogo.json'), 'utf8')) as Record<string, unknown>[];

describe('Deutsch ohne Grenzen · contenido', () => {
  it('tiene 20 diapositivas con minutaje y notas del profesor, de 0 a 75 minutos', () => {
    const sections = [...html.matchAll(/<section class="slide[^"]*"[^>]*data-min="([^"]+)" data-note="([^"]+)"/g)];
    expect(sections).toHaveLength(20);
    expect(sections[0][1].startsWith('0')).toBe(true);
    expect(sections[19][1].endsWith('75')).toBe(true);
    for (const s of sections) expect(s[2].length).toBeGreaterThan(40);
  });

  it('incluye los textos clave de portada y cierre', () => {
    for (const t of ['Heute sprechen wir Deutsch.', 'Du musst nicht perfekt sprechen. Du musst dich verständlich machen.',
      'Einfach sprechen!', 'Jedes Gespräch<br>bringt dich weiter', 'Habla durante dos minutos en alemán sobre lo que has hecho hoy.']) expect(html).toContain(t);
  });

  it('bancos de preguntas completos: 8 de calentamiento, 7 de seguimiento y 20 rápidas sin duplicados', () => {
    const wie = constant<string[]>('WIE'), sf = constant<string[]>('SCHNELL'), fol = constant<string[]>('FOLLOW');
    expect(wie).toHaveLength(8); expect(fol).toHaveLength(7); expect(sf).toHaveLength(20);
    expect(new Set(sf).size).toBe(20);
    expect(sf).toContain('Was würdest du mit 100 Euro kaufen?');
    for (const q of [...wie, ...sf, ...fol]) expect(q.endsWith('?')).toBe(true);
  });

  it('Werkzeugkiste con las cuatro familias de expresiones', () => {
    const tools = constant<[string, string, string[]][]>('TOOLS');
    expect(tools.map((t) => t[2].length)).toEqual([4, 7, 4, 5]);
    expect(tools.flatMap((t) => t[2])).toContain('Kannst du bitte langsamer sprechen?');
  });

  it('escaleras de ampliación: ejemplo dado + Perfekt, Modalverben, trennbare Verben/Possessivartikel; seis retos', () => {
    const lad = constant<{ tag: string; s: string[] }[]>('LADDER');
    expect(lad).toHaveLength(4);
    expect(lad[0].s[3]).toBe('Ich spiele normalerweise am Wochenende Fußball mit meinen Freunden, weil es Spaß macht. Danach gehen wir oft etwas essen.');
    expect(lad.map((l) => l.tag).join(' ')).toMatch(/Perfekt.*Modalverben.*Trennbare Verben.*Possessivartikel/);
    for (const l of lad) {
      expect(l.s).toHaveLength(4);
      for (let k = 1; k < 4; k++) expect(l.s[k].length).toBeGreaterThan(l.s[k - 1].length);
      expect(l.s[2]).toMatch(/, weil /);
    }
    expect(constant<string[]>('CHALL')).toHaveLength(6);
  });

  it('tres escenas de Bildbeschreibung con sus preguntas y una historia en tres tiempos', () => {
    const sc = constant<Record<string, { q: string[]; v: string[] }>>('SCENES');
    expect(Object.keys(sc)).toEqual(['markt', 'cafe', 'bahnhof']);
    expect(sc.markt.q).toHaveLength(7); expect(sc.cafe.q).toHaveLength(6); expect(sc.bahnhof.q).toHaveLength(6);
    expect(constant<[string, string, string[]][]>('STORY').map((s) => s[0])).toEqual(['Vergangenheit', 'Gegenwart', 'Zukunft']);
    // Ilustraciones originales en SVG dentro del HTML (sin imágenes externas ni de stock)
    expect(html).not.toMatch(/<img\s/);
    expect((html.match(/<svg class="art /g) ?? []).length).toBeGreaterThanOrEqual(10);
  });

  it('cinco misiones con sus imprevistos (4/4/4/3) y Mit Freunden sin solución única', () => {
    const m = constant<Record<string, { x: string[]; todo: string[]; v: string[] }>>('MISSIONS');
    expect(Object.keys(m)).toEqual(['hotel', 'restaurant', 'bahnhof', 'geschaeft', 'freunde']);
    expect([m.hotel.x.length, m.restaurant.x.length, m.bahnhof.x.length, m.geschaeft.x.length]).toEqual([4, 4, 4, 3]);
    expect(m.hotel.x).toContain('Das Zimmer ist erst ab 15 Uhr frei.');
    expect(m.bahnhof.x).toContain('Der Zug hat 30 Minuten Verspätung.');
    expect(m.geschaeft.x).toContain('Der Mitarbeiter fragt nach dem Kassenbon.');
    expect(m.freunde.x).toHaveLength(0);
    expect(constant<string[]>('PLANS')).toHaveLength(6);
    expect(constant<[string, string][]>('FRIENDS').map((f) => f[1])).toContain('Ich habe nur 15 Euro.');
    // Carta y panel ficticios coherentes: precios con coma decimal, horarios ordenados
    for (const [, items] of constant<[string, [string, string][]][]>('MENU')) for (const [, p] of items) expect(p).toMatch(/^\d{1,2},\d0$/);
    const times = constant<string[][]>('TRAINS').map((t) => t[0]);
    expect([...times].sort()).toEqual(times);
  });

  it('libre: 8 temas con 4–6 preguntas, 6 preguntas de apoyo y 4–3–2 adaptado (prep · 3 · 2 · 1 min)', () => {
    const th = constant<[string, string[]][]>('THEMEN');
    expect(th).toHaveLength(8);
    for (const [, q] of th) { expect(q.length).toBeGreaterThanOrEqual(4); expect(q.length).toBeLessThanOrEqual(6); }
    expect(constant<string[]>('WE')).toHaveLength(6);
    expect(script).toContain('const ROUNDS=[["Vorbereitung",60],["Runde 1",180],["Runde 2",120],["Runde 3",60]]');
  });

  it('Fehlerwerkstatt: frases de reserva con su corrección exacta', () => {
    expect(constant<[string, string][]>('FEHLER')).toEqual([
      ['Ich muss morgen einkaufe.', 'Ich muss morgen einkaufen.'],
      ['Gestern ich habe Fußball gespielt.', 'Gestern habe ich Fußball gespielt.'],
      ['Ich stehe jeden Tag um sieben Uhr.', 'Ich stehe jeden Tag um sieben Uhr auf.'],
      ['Ich möchte mein Bruder anrufen.', 'Ich möchte meinen Bruder anrufen.'],
      ['Ich lerne Deutsch, weil es ist interessant.', 'Ich lerne Deutsch, weil es interessant ist.'],
    ]);
    expect(constant<string[]>('RUBRIC')).toHaveLength(6);
  });

  it('no usa APIs de IA ni red: solo localStorage, el renderer local de Klaus y sin audio automático', () => {
    expect(script).not.toMatch(/fetch\(|XMLHttpRequest|openrouter|\/api\/|WebSocket/i);
    expect(script).toContain("s.src='/klaus/klaus-renderer.js'");
    expect(html).not.toMatch(/<audio|autoplay/);
    // Los temporizadores nunca pasan de diapositiva
    expect(script).not.toMatch(/setInterval\([^)]*go\(|setTimeout\([^)]*go\(/);
    expect(html).toContain('prefers-reduced-motion');
  });
});

describe('Deutsch ohne Grenzen · integración', () => {
  it('catálogo: entrada válida con metadatos y huella SHA-256 correcta', () => {
    const e = raw.find((x) => x.id === 'deutsch-ohne-grenzen')!;
    expect(e).toMatchObject({ title: 'Deutsch ohne Grenzen · Einfach sprechen!', file: '/presentaciones/deutsch-ohne-grenzen.html', level: 'A1–A2',
      category: 'Sprechen', kind: 'Unterricht / Kommunikationstraining', duration: '75 Minuten', unit: 8 });
    expect(e.topics).toEqual(['Sprechen', 'Alltag', 'Wortschatz', 'Satzbau', 'Kommunikation', 'Modalverben', 'Perfekt']);
    expect(createHash('sha256').update(html.replace(/\r\n?/g, '\n')).digest('hex')).toBe(e.sha256);
    expect(parseCatalog(raw).find((p) => p.id === 'deutsch-ohne-grenzen')?.category).toBe('Sprechen');
    expect(parseCatalog(raw).filter((p) => p.category === 'Sprechen').map((p) => p.id)).toEqual(['deutsch-ohne-grenzen']);
  });

  it('curso: sesión complementaria en «Ver» de la Lektion 8, sin nueva Lektion ni pasos nuevos', () => {
    expect(COURSE.some((x) => x.id === 'deutsch-ohne-grenzen' || x.presentation === 'deutsch-ohne-grenzen')).toBe(false);
    const u = COURSE.find((x) => x.id === 'mein-alltag')!;
    expect(u.n).toBe(8);
    expect(u.presentation).toBe('mein-alltag');
    expect(u.steps.map((s) => s.id)).toEqual(['mein-alltag:ver', 'mein-alltag:practicar', 'mein-alltag:repaso']);
    expect(u.steps[0].extra).toContainEqual({ label: 'Sprechtraining · Deutsch ohne Grenzen (75 min)', href: '/presentaciones/deutsch-ohne-grenzen.html', external: true });
    expect(courseOrder('deutsch-ohne-grenzen')).toBeGreaterThan(courseOrder('mein-alltag'));
    expect(courseOrder('deutsch-ohne-grenzen')).toBeLessThan(courseOrder('mein-alltag') + 1);
  });
});
