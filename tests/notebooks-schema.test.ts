// Libretas de estudio · formato de página v1: códec delta de puntos y validador estricto (lo usa el servidor antes de guardar).
import { describe, expect, it } from 'vitest';
import {
  DOC_LIMITS, MAX_NOTEBOOKS, MAX_PAGES, NOTEBOOK_LAYOUT, PAGE_H, PAGE_W, cleanNoteText, decodePoints, emptyPage, encodePoints, isPageId, validatePageDoc,
  type PageDoc,
} from '../shared/notebooks.ts';

const stroke = (pts: [number, number][], extra: Record<string, unknown> = {}) => ({ t: 's', i: 1, c: 0, w: 1, p: encodePoints(pts), ...extra });
const doc = (ops: unknown[], extra: Record<string, unknown> = {}) => ({ v: 1, paper: 'grid', ops, ...extra });
const bad = (raw: unknown) => { const r = validatePageDoc(raw); expect(r.ok).toBe(false); return r.ok ? '' : r.error; };

describe('constantes de las libretas', () => {
  it('5 libretas: 3 de estudio y 2 de examen, 30 páginas, página vertical 240×320', () => {
    expect(MAX_NOTEBOOKS).toBe(5);
    expect(NOTEBOOK_LAYOUT).toEqual(['study', 'study', 'study', 'exam', 'exam']);
    expect(NOTEBOOK_LAYOUT).toHaveLength(MAX_NOTEBOOKS);
    expect(MAX_PAGES).toBe(30);
    expect([PAGE_W, PAGE_H]).toEqual([240, 320]);
  });
  it('ids de página: «p» + 9 minúsculas/cifras; nada que pueda ser una clave peligrosa', () => {
    expect(isPageId('pabc123xyz')).toBe(true);
    for (const s of ['__proto__', 'constructor', 'pABC123xyz', 'p12345678', 'p1234567890', '../p123456', 'q123456789', 7]) expect(isPageId(s)).toBe(false);
  });
});

describe('códec delta de puntos', () => {
  it('ida y vuelta: primer punto absoluto y luego diferencias enteras', () => {
    const pts: [number, number][] = [[10, 20], [11, 20], [13, 22], [13, 22], [0, 319], [239, 0]];
    const enc = encodePoints(pts);
    expect(enc.slice(0, 4)).toEqual([10, 20, 1, 0]);
    expect(decodePoints(enc)).toEqual(pts);
  });
});

describe('validatePageDoc', () => {
  it('acepta un documento con todos los tipos de operación', () => {
    const full = doc([
      stroke([[1, 1], [5, 5], [9, 2]], { i: 1, q: [1, 2, 3] }),
      { t: 's', i: 2, c: 9, w: 4, p: encodePoints([[100, 100], [120, 100]]), hl: 1 },
      { t: 'e', i: 3, w: 3, p: encodePoints([[2, 2], [3, 3]]) },
      { t: 'x', i: 4, x: 10, y: 40, c: 1, z: 2, s: 'Ich heiße Ana.\n¿Qué tal? Straße, Äpfel' },
      { t: 'r', i: 5, x: 10, y: 10, w: 50, h: 30, c: 2, f: 3 },
      { t: 'o', i: 6, x: 70, y: 10, w: 40, h: 40, c: 2 },
      { t: 'l', i: 7, x1: 60, y1: 25, x2: 70, y2: 30, c: 0, a: 1, from: 5, to: 6 },
      { t: 'n', i: 8, x: 150, y: 200, w: 60, h: 60, c: 1, s: 'Akkusativ!' },
      { t: 'm', i: 9, x: 200, y: 290, k: 2 },
    ]);
    const r = validatePageDoc(full);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) { expect(r.stats.ops).toBe(9); expect(r.stats.points).toBe(3 + 2 + 2); expect(r.stats.chars).toBeGreaterThan(20); expect(r.doc.ops).toHaveLength(9); }
  });
  it('mapa mental: nodos con padre (árbol), texto y color; rechaza padres que no existen, ciclos y nodos fuera de la página', () => {
    const node = (i: number, extra: Record<string, unknown> = {}) => ({ t: 'k', i, x: 80, y: 100, w: 60, h: 18, c: 1, s: `Idee ${i}`, ...extra });
    const ok = validatePageDoc(doc([node(1, { z: 2 }), node(2, { p: 1, x: 150 }), node(3, { p: 2, y: 140 })]));
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.doc.ops[1]).toEqual({ t: 'k', i: 2, x: 150, y: 100, w: 60, h: 18, c: 1, s: 'Idee 2', p: 1 });
    bad(doc([node(1, { p: 9 })]));                       // padre inexistente
    bad(doc([node(1, { p: 2 }), node(2, { p: 1 })]));      // ciclo
    bad(doc([node(1, { p: 1 })]));                       // padre de sí mismo
    bad(doc([{ t: 'x', i: 1, x: 0, y: 0, c: 0, z: 1, s: 'a' }, node(2, { p: 1 })])); // el padre tiene que ser un nodo
    bad(doc([node(1, { x: 200, w: 60 })]));              // sale de la página
    bad(doc([node(1, { w: 8 })]));                       // demasiado pequeño
    bad(doc([node(1, { s: 'x'.repeat(121) })]));         // texto demasiado largo para un nodo
    bad(doc([node(1, { z: 3 })]));
  });
  it('la página vacía es válida', () => { expect(validatePageDoc(emptyPage()).ok).toBe(true); expect(emptyPage('lined').paper).toBe('lined'); });

  it('rechaza lo que no encaja en el esquema', () => {
    bad(null); bad([]); bad('x');
    bad(doc([], { v: 2 }));
    bad(doc([], { paper: 'dots' }));
    bad(doc([], { extra: 1 }));
    bad({ v: 1, paper: 'grid' });
    bad(doc([{ t: 'z', i: 1 }]));
    bad(doc([stroke([[1, 1]], { extra: true })]));
    bad(doc([stroke([[1, 1]], { c: 10 })]));
    bad(doc([stroke([[1, 1]], { c: -1 })]));
    bad(doc([stroke([[1, 1]], { w: 0 })]));
    bad(doc([stroke([[1, 1]], { w: 5 })]));
    bad(doc([stroke([[1, 1]], { i: 1.5 })]));
    bad(doc([stroke([[1, 1]], { hl: 2 })]));
    bad(doc([stroke([[1, 1], [2, 2]], { q: [1] })]));
    bad(doc([stroke([[1, 1], [2, 2]], { q: [1, 9] })]));
    bad(doc([{ t: 's', i: 1, c: 0, w: 1, p: [1.5, 2] }]));
    bad(doc([{ t: 's', i: 1, c: 0, w: 1, p: [1] }]));
    bad(doc([{ t: 's', i: 1, c: 0, w: 1, p: [] }]));
    bad(doc([{ t: 's', i: 1, c: 0, w: 1, p: '1,2' }]));
    bad(doc([stroke([[1, 1]]), stroke([[2, 2]])])); // ids repetidos
    bad(doc([{ t: 'x', i: 1, x: 0, y: 0, c: 0, z: 3, s: 'hola' }]));
    bad(doc([{ t: 'x', i: 1, x: 0, y: 0, c: 0, z: 1, s: 5 }]));
    bad(doc([{ t: 'r', i: 1, x: 0, y: 0, w: 0, h: 10, c: 0 }]));
    bad(doc([{ t: 'l', i: 1, x1: 0, y1: 0, x2: 10, y2: 10, c: 0, a: 4 }]));
    bad(doc([{ t: 'l', i: 1, x1: 0, y1: 0, x2: 10, y2: 10, c: 0, a: 1, from: 99 }])); // conector a un id inexistente
    bad(doc([{ t: 'n', i: 1, x: 0, y: 0, w: 10, h: 10, c: 4, s: '' }]));
    bad(doc([{ t: 'm', i: 1, x: 0, y: 0, k: 6 }]));
  });

  it('rechaza coordenadas fuera de la página, también si salen por acumulación de diferencias', () => {
    bad(doc([stroke([[PAGE_W, 0]])]));
    bad(doc([stroke([[0, PAGE_H]])]));
    bad(doc([{ t: 's', i: 1, c: 0, w: 1, p: [230, 10, 5, 0, 5, 0] }]));
    bad(doc([{ t: 's', i: 1, c: 0, w: 1, p: [1, 1, -2, 0] }]));
    bad(doc([{ t: 'x', i: 1, x: 240, y: 0, c: 0, z: 1, s: 'a' }]));
    bad(doc([{ t: 'r', i: 1, x: 200, y: 0, w: 41, h: 10, c: 0 }]));
    bad(doc([{ t: 's', i: 1, c: 0, w: 1, p: [1, 1, Number.MAX_SAFE_INTEGER, 0, -Number.MAX_SAFE_INTEGER, 0] }]));
  });

  it('aplica los topes de tamaño (operaciones, puntos, texto)', () => {
    expect(bad(doc(Array.from({ length: DOC_LIMITS.ops + 1 }, (_, i) => stroke([[1, 1]], { i: i + 1 }))))).toMatch(/operaciones/);
    const long: [number, number][] = Array.from({ length: DOC_LIMITS.pointsStroke + 1 }, (_, i) => [i % 2, 0]);
    expect(bad(doc([stroke(long)]))).toMatch(/puntos/);
    expect(bad(doc([{ t: 'x', i: 1, x: 0, y: 0, c: 0, z: 1, s: 'a'.repeat(DOC_LIMITS.textOp + 1) }]))).toMatch(/texto/);
    const many = Array.from({ length: 14 }, (_, i) => ({ t: 'x', i: i + 1, x: 0, y: 0, c: 0, z: 1, s: 'b'.repeat(DOC_LIMITS.textOp) }));
    expect(bad(doc(many))).toMatch(/texto/);
  });

  it('no deja pasar claves de prototipo ni caracteres de control en el texto', () => {
    const evil = JSON.parse('{"v":1,"paper":"grid","ops":[],"__proto__":{"x":1}}');
    bad(evil);
    // El servidor guarda lo que valida tal cual: el cliente limpia el texto con cleanNoteText antes de guardar.
    for (const s of ['a\u0000b', 'a‮b', 'a\tb', 'a\rb', 'a​b']) bad(doc([{ t: 'x', i: 1, x: 0, y: 0, c: 0, z: 1, s }]));
    expect(cleanNoteText('a\u0000b‮c\td\r\ne​')).toBe('abc d\ne');
    expect(validatePageDoc(doc([{ t: 'x', i: 1, x: 0, y: 0, c: 0, z: 1, s: cleanNoteText('a\u0000b‮c\td\r\ne') }])).ok).toBe(true);
  });

  it('devuelve un documento nuevo y limpio (no el objeto recibido)', () => {
    const raw = doc([stroke([[1, 1], [2, 2]])]);
    const r = validatePageDoc(raw);
    expect(r.ok && r.doc !== (raw as unknown as PageDoc)).toBe(true);
  });
});
