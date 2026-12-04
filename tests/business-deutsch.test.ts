// «Business-Deutsch · Kaufen und verkaufen» — clase nativa de negocios y venta (A1–A2, 75 min).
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

/** Número en letra como se dice un precio en alemán (hundert/tausend sin «ein», como en clase). */
function zahl(n: number): string {
  const E = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
  const Z = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
  const pre = (k: number) => (k === 1 ? '' : zahl(k));
  if (n >= 1000) return pre(Math.floor(n / 1000)) + 'tausend' + (n % 1000 ? zahl(n % 1000) : '');
  if (n >= 100) return pre(Math.floor(n / 100)) + 'hundert' + (n % 100 ? zahl(n % 100) : '');
  if (n < 20) return E[n];
  return (n % 10 ? (n % 10 === 1 ? 'ein' : E[n % 10]) + 'und' : '') + Z[Math.floor(n / 10)];
}
function preis(p: string): string {
  const [eur, ct] = p.replace(' €', '').replace('.', '').split(',').map(Number);
  if (!eur) return `${zahl(ct)} Cent`;
  return ct ? `${zahl(eur)} Euro ${zahl(ct)}` : `${zahl(eur)} Euro`;
}

describe('Business-Deutsch · contenido', () => {
  it('20 diapositivas con minutaje continuo de 0 a 75 y notas del profesor', () => {
    const sections = [...html.matchAll(/<section class="slide[^"]*"[^>]*data-min="([^"]+)" data-note="([^"]+)"/g)];
    expect(sections).toHaveLength(20);
    const spans = sections.map((s) => s[1].split('–').map(Number));
    expect(spans[0][0]).toBe(0);
    expect(spans.at(-1)![1]).toBe(75);
    for (let i = 1; i < spans.length; i++) expect(spans[i][0], `diapositiva ${i + 1}`).toBe(spans[i - 1][1]);
    for (const [a, b] of spans) expect(b).toBeGreaterThan(a);
    for (const s of sections) expect(s[2].length).toBeGreaterThan(40);
    expect(html).toContain('<title>Business-Deutsch · Kaufen und verkaufen</title>');
  });

  it('vocabulario de la empresa con el artículo correcto', () => {
    expect(Object.fromEntries(constant<[string, string, string][]>('WORDS').map(([a, w]) => [w, a]))).toEqual({
      Kunde: 'der', Kundin: 'die', Verkäufer: 'der', Firma: 'die', Produkt: 'das', Preis: 'der',
      Angebot: 'das', Rabatt: 'der', Rechnung: 'die', Kassenbon: 'der', Kasse: 'die', Garantie: 'die',
    });
  });

  it('cada precio va escrito en letra exactamente como se dice', () => {
    const prices = constant<[string, string][]>('PRICES');
    expect(prices).toHaveLength(11);
    for (const [p, w] of prices) expect(w, p).toBe(preis(p));
  });

  it('huecos: tres opciones y la solución correcta de cada frase', () => {
    const gaps = constant<[string, string[], number][]>('GAPS');
    for (const [, o, k] of gaps) { expect(o).toHaveLength(3); expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThan(3); }
    expect(gaps.map(([s, o, k]) => s.replace('___', o[k]))).toEqual([
      'Was kosten die Äpfel?', 'Ich hätte gern einen Kaffee.', 'Kann ich mit Karte bezahlen?', 'Haben Sie das auch in Größe M?',
      'Das ist mir zu teuer. Haben Sie etwas Billigeres?', 'Können Sie mir bitte helfen?', 'Heute gibt es 20 Prozent Rabatt.',
      'Die Hose ist zu klein. Ich möchte sie umtauschen.',
    ]);
  });

  it('escaleras de cortesía de menos a más y diálogo de venta que alterna vendedor/cliente', () => {
    const lad = constant<{ tag: string; s: string[] }[]>('HOEFLICH');
    expect(lad).toHaveLength(3);
    for (const l of lad) { expect(l.s).toHaveLength(4); for (let k = 1; k < 4; k++) expect(l.s[k].length).toBeGreaterThan(l.s[k - 1].length); }
    const dlg = constant<[string, 'V' | 'K', string][]>('DIALOG');
    expect(dlg).toHaveLength(10);
    expect(dlg[0][1]).toBe('V');
    for (let i = 1; i < dlg.length; i++) expect(dlg[i][1]).not.toBe(dlg[i - 1][1]);
  });

  it('productos, comparación, regateo y ticket coherentes', () => {
    const products = constant<{ n: string; p: string; adj: string[]; s: string }[]>('PRODUCTS');
    expect(products.map((p) => [p.n, p.p])).toEqual([['die Trinkflasche', '14,90 €'], ['der Müsliriegel', '1,80 €'], ['die Handyhülle', '9,99 €'], ['die Stofftasche', '6,00 €']]);
    for (const p of products) { expect(p.adj).toHaveLength(3); expect(p.s).toMatch(/, (weil|deshalb|denn) /); }
    expect(constant<string[][]>('COMPARE').every((r) => r.length === 3)).toBe(true);
    for (const [, start, min] of constant<[string, string, string][]>('NEGO')) expect(Number(min)).toBeLessThan(Number(start));
    // Reklamation: 29,00 + 3,50 = 32,50
    expect(html).toContain('<span>SUMME EUR</span><span>32,50</span>');
    expect(constant<Record<string, string[]>>('TWISTS')).toMatchObject({ laden: expect.any(Array), rekla: expect.any(Array) });
    expect(constant<Record<string, string[]>>('TWISTS').laden).toHaveLength(4);
    expect(constant<Record<string, string[]>>('TWISTS').rekla).toHaveLength(3);
  });

  it('Fehlerwerkstatt: frases con error y su corrección exacta', () => {
    expect(constant<[string, string][]>('FEHLER')).toEqual([
      ['Was kostet die Äpfel?', 'Was kosten die Äpfel?'],
      ['Können Sie mir hilfst?', 'Können Sie mir helfen?'],
      ['Das ist mehr billig als das andere Modell.', 'Das ist billiger als das andere Modell.'],
      ['Ich möchte umtauschen die Hose.', 'Ich möchte die Hose umtauschen.'],
      ['Ich hätte gern ein Kaffee.', 'Ich hätte gern einen Kaffee.'],
      ['Gestern ich habe eine Mütze gekauft.', 'Gestern habe ich eine Mütze gekauft.'],
      ['Das kostet zwanzig Euros.', 'Das kostet zwanzig Euro.'],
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
    expect(e).toMatchObject({ title: 'Business-Deutsch · Kaufen und verkaufen', file: '/presentaciones/business-deutsch.html', level: 'A1–A2',
      category: 'Business', kind: 'Unterricht / Business-Deutsch', duration: '75 Minuten', unit: 2 });
    expect(createHash('sha256').update(html.replace(/\r\n?/g, '\n')).digest('hex')).toBe(e.sha256);
    expect(parseCatalog(raw).filter((p) => p.category === 'Business').map((p) => p.id)).toEqual(['business-deutsch']);
  });

  it('curso: sesión complementaria en «Ver» de la Lektion 2 (Auf der Bank), sin nueva Lektion ni pasos nuevos', () => {
    expect(COURSE).toHaveLength(9);
    const u = COURSE.find((x) => x.id === 'bank')!;
    expect(u.n).toBe(2);
    expect(u.presentation).toBe('bank');
    expect(u.steps.map((s) => s.id)).toEqual(['bank:ver', 'bank:practicar', 'bank:repaso']);
    expect(u.steps[0].extra).toContainEqual({ label: 'Business-Deutsch · Kaufen und verkaufen (75 min)', href: '/presentaciones/business-deutsch.html', external: true });
    expect(courseOrder('business-deutsch')).toBeGreaterThan(courseOrder('bank'));
    expect(courseOrder('business-deutsch')).toBeLessThan(courseOrder('bank') + 1);
    // La sesión de Sprechen de la Lektion 8 sigue igual
    expect(COURSE.find((x) => x.id === 'mein-alltag')!.steps[0].extra.map((l) => l.href)).toContain('/presentaciones/deutsch-ohne-grenzen.html');
  });

  it('biblioteca: estantería «Negocios» con la categoría Business', () => {
    const lib = readFileSync(resolve(root, 'src/views/Library.tsx'), 'utf8');
    expect(lib).toContain("{ id: 'negocios', label: 'Negocios', de: 'Kaufen und verkaufen', level: 'A1–A2', category: 'Business' }");
  });
});
