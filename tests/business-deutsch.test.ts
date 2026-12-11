// «Business-Deutsch · Verkaufen wie ein Profi» — clase nativa de venta (A1–A2, 75 min: 51 de venta + 24 de repaso del Tema 1).
// Comprueba minutaje y notas, que los datos de clase son correctos (precios en letra, artículos, soluciones),
// que no usa red, IA, imágenes externas ni audio, y la integración en curso + biblioteca sin cambiar la ruta.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { COURSE, courseOrder } from '../src/course.ts';
import { parseCatalog } from '../src/catalog.ts';

const root = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(root, 'public/presentaciones/business-deutsch.html'), 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
const constant = <T>(name: string): T => {
  const m = script.match(new RegExp(`^const ${name}=(.*);$`, 'm'));
  if (!m) throw new Error('falta ' + name);
  return JSON.parse(m[1]) as T;
};
const raw = JSON.parse(readFileSync(resolve(root, 'public/presentaciones/catalogo.json'), 'utf8')) as Record<string, unknown>[];

describe('Business-Deutsch · contenido', () => {
  it('cada diapositiva abre y cierra sus <div> (si no, las siguientes quedan fuera del #deck y no se pueden alcanzar)', () => {
    const blocks = [...html.matchAll(/<section class="slide[\s\S]*?<\/section>/g)].map((m) => m[0]);
    expect(blocks).toHaveLength(20);
    blocks.forEach((b, k) => expect((b.match(/<div\b/g) ?? []).length, `diapositiva ${k + 1}`).toBe((b.match(/<\/div>/g) ?? []).length));
  });
  it('20 diapositivas con minutaje continuo de 0 a 75 y notas del profesor', () => {
    const sections = [...html.matchAll(/<section class="slide[^"]*"[^>]*data-min="([^"]+)" data-note="([^"]+)"/g)];
    expect(sections).toHaveLength(20);
    const spans = sections.map((s) => s[1].split('–').map(Number));
    expect(spans[0][0]).toBe(0);
    expect(spans.at(-1)![1]).toBe(75);
    for (let i = 1; i < spans.length; i++) expect(spans[i][0], `diapositiva ${i + 1}`).toBe(spans[i - 1][1]);
    for (const [a, b] of spans) expect(b).toBeGreaterThan(a);
    for (const s of sections) expect(s[2].length).toBeGreaterThan(40);
      });

  it('vocabulario de venta con el artículo correcto (sin repetir el de otras Lektionen)', () => {
    expect(Object.fromEntries(constant<[string, string, string][]>('WORDS').map(([a, w]) => [w, a]))).toEqual({
      Vorteil: 'der', Nutzen: 'der', Zielgruppe: 'die', Sonderangebot: 'das', Werbung: 'die', Marke: 'die',
      Umsatz: 'der', Gewinn: 'der', Bestellung: 'die', Lieferung: 'die', Einwand: 'der', Qualität: 'die',
    });
  });

  it('centrada en vender: sin du/Sie, precios ni Reklamation (ya están en Bank y Deutsch ohne Grenzen)', () => {
    for (const t of ['Kassenbon', 'Reklamation', 'du <span class="soft">oder</span> Sie', 'Preise sagen', 'umtauschen']) expect(html).not.toContain(t);
    expect(html).toContain('<title>Business-Deutsch · Verkaufen wie ein Profi</title>');
  });

  it('Komparativ y Superlativ correctos', () => {
    expect(Object.fromEntries(constant<[string, string][]>('PRICES'))).toEqual({
      billig: 'billiger · am billigsten', schnell: 'schneller · am schnellsten', leicht: 'leichter · am leichtesten', modern: 'moderner · am modernsten',
      praktisch: 'praktischer · am praktischsten', groß: 'größer · am größten', stark: 'stärker · am stärksten', teuer: 'teurer · am teuersten',
      gut: 'besser · am besten', viel: 'mehr · am meisten', gern: 'lieber · am liebsten',
    });
  });

  it('escaleras Merkmal → Vorteil (deshalb) → Nutzen → Imperativ; diálogo de venta que alterna vendedor/cliente', () => {
    const lad = constant<{ tag: string; s: string[] }[]>('HOEFLICH');
    expect(lad).toHaveLength(3);
    for (const l of lad) {
      expect(l.s).toHaveLength(4);
      for (let k = 1; k < 4; k++) expect(l.s[k].startsWith(l.s[k - 1].replace(/\.$/, '').split(',')[0])).toBe(true);
      expect(l.s[1]).toMatch(/, deshalb /); expect(l.s[2]).toContain('Das heißt für Sie:');
    }
    const dlg = constant<[string, 'V' | 'K', string][]>('DIALOG');
    expect(dlg).toHaveLength(10);
    expect(dlg[0][1]).toBe('V');
    for (let i = 1; i < dlg.length; i++) expect(dlg[i][1]).not.toBe(dlg[i - 1][1]);
    expect(dlg.map((d) => d[0])).toEqual(expect.arrayContaining(['Bedarf', 'Nutzen', 'Einwand', 'Zusatz']));
  });

  it('Imperativ en los anuncios, objeciones con respuesta y regateo coherente', () => {
    const products = constant<{ n: string; p: string; s: string }[]>('PRODUCTS');
    expect(products.map((p) => [p.n, p.p])).toEqual([['die Trinkflasche', '14,90 €'], ['der Müsliriegel', '1,80 €'], ['die Handyhülle', '9,99 €'], ['die Stofftasche', '6,00 €']]);
    for (const p of products) expect(p.s).toMatch(/\b(Probieren|Essen|Schützen|Kaufen|Sagen) Sie\b/);
    const k = constant<string[]>('REKLA_K'), v = constant<string[]>('REKLA_V');
    expect(k).toHaveLength(5); expect(v).toHaveLength(5);
    for (const [, start, min] of constant<[string, string, string][]>('NEGO')) expect(Number(min)).toBeLessThan(Number(start));
    expect(constant<Record<string, string[]>>('TWISTS').laden).toHaveLength(4);
    expect(constant<Record<string, string[]>>('TWISTS').rekla).toHaveLength(3);
  });

  it('repaso de 24 minutos (51–75) con la gramática del Tema 1 y soluciones exactas', () => {
    const sections = [...html.matchAll(/<section class="slide[^"]*"[^>]*data-min="([^"]+)"[^>]*data-help="([^"]+)"/g)];
    expect(sections.slice(16).map((x) => [x[1], x[2]])).toEqual([['51–58', 'quiz'], ['58–65', 'fehler'], ['65–71', 'blitz'], ['71–75', 'default']]);
    const gaps = constant<[string, string[], number][]>('GAPS');
    for (const [, o, k] of gaps) { expect(o).toHaveLength(3); expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThan(3); }
    expect(gaps.map(([s, o, k]) => s.replace('___', o[k]))).toEqual([
      'Ich empfehle Ihnen den Rucksack hier.', 'Ich zeige der Kundin das neue Modell.', 'Gestern haben wir 50 Flaschen verkauft.',
      'Der Kunde ist gestern in den Laden gekommen.', 'Sie können das Produkt eine Woche testen.', 'Wir rufen Sie morgen an.',
      'Ich kaufe hier, weil die Qualität gut ist.', 'Frau Lorenz, ist das Ihre Tasche?',
    ]);
    expect(constant<[string, string][]>('FEHLER')).toEqual([
      ['Gestern ich habe drei Fahrräder verkauft.', 'Gestern habe ich drei Fahrräder verkauft.'],
      ['Der Kunde kauft das Handy, weil es ist billig.', 'Der Kunde kauft das Handy, weil es billig ist.'],
      ['Ich muss morgen den Kunden rufen an.', 'Ich muss morgen den Kunden anrufen.'],
      ['Wir sind 100 Flaschen verkauft.', 'Wir haben 100 Flaschen verkauft.'],
      ['Ich gebe die Kundin einen Rabatt.', 'Ich gebe der Kundin einen Rabatt.'],
      ['Das ist mein Firma.', 'Das ist meine Firma.'],
      ['Ich fahre mit der Zug zur Messe.', 'Ich fahre mit dem Zug zur Messe.'],
      ['Unser Produkt ist mehr gut als das andere.', 'Unser Produkt ist besser als das andere.'],
    ]);
    expect(constant<string[]>('CHECK')).toHaveLength(8);
  });

  it('no usa red, IA, imágenes externas ni audio; respeta reduced motion; los temporizadores no pasan de diapositiva', () => {
    expect(script).not.toMatch(/fetch\(|XMLHttpRequest|openrouter|\/api\/|WebSocket/i);
    expect(script).toContain("s.src='/klaus/klaus-renderer.js'");
    expect(html).not.toMatch(/<img\s|<audio|autoplay/);
    expect(script).not.toMatch(/setInterval\([^)]*go\(|setTimeout\([^)]*go\(/);
    expect(html).toContain('prefers-reduced-motion');
    expect(html).not.toContain('\r');
  });
});

describe('Business-Deutsch · integración', () => {
  it('catálogo: entrada Business con metadatos y huella SHA-256 correcta', () => {
    const e = raw.find((x) => x.id === 'business-deutsch')!;
    expect(e).toMatchObject({ title: 'Business-Deutsch · Verkaufen wie ein Profi', file: '/presentaciones/business-deutsch.html', level: 'A1–A2',
      category: 'Business', kind: 'Unterricht / Business-Deutsch', duration: '75 Minuten', unit: 2 });
    expect(createHash('sha256').update(html.replace(/\r\n?/g, '\n')).digest('hex')).toBe(e.sha256);
    expect(parseCatalog(raw).filter((p) => p.category === 'Business').map((p) => p.id)).toEqual(['business-deutsch']);
  });

  it('curso: sesión complementaria en «Ver» de la Lektion 2 (Auf der Bank), sin nueva Lektion ni pasos nuevos', () => {
    expect(COURSE.some((x) => x.id === 'business-deutsch' || x.presentation === 'business-deutsch')).toBe(false);
    const u = COURSE.find((x) => x.id === 'bank')!;
    expect(u.n).toBe(2);
    expect(u.presentation).toBe('bank');
    expect(u.steps.map((s) => s.id)).toEqual(['bank:ver', 'bank:practicar', 'bank:repaso']);
    expect(u.steps[0].extra).toContainEqual({ label: 'Business-Deutsch · Verkaufen wie ein Profi (75 min)', href: '/presentaciones/business-deutsch.html', external: true });
    expect(courseOrder('business-deutsch')).toBeGreaterThan(courseOrder('bank'));
    expect(courseOrder('business-deutsch')).toBeLessThan(courseOrder('bank') + 1);
    // La sesión de Sprechen de la Lektion 8 sigue igual
    expect(COURSE.find((x) => x.id === 'mein-alltag')!.steps[0].extra.map((l) => l.href)).toContain('/presentaciones/deutsch-ohne-grenzen.html');
  });

  it('biblioteca: estantería «Negocios» con la categoría Business', () => {
    const lib = readFileSync(resolve(root, 'src/views/Library.tsx'), 'utf8');
    expect(lib).toContain("{ id: 'negocios', label: 'Negocios', de: 'Verkaufen wie ein Profi', level: 'A1–A2', category: 'Business' }");
  });
});
