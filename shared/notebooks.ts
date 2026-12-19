// Libretas de estudio: constantes, formato de página v1 y validador estricto. Lo usan el servidor (antes de guardar) y el cliente.
// Una página es una lista de operaciones vectoriales sobre una rejilla lógica de PAGE_W×PAGE_H píxeles (enteros, sin suavizado).
// Los colores se guardan como índices de la paleta (los valores viven en src/design/tokens.css: --dt-nb-ink-0…9).
// Ver docs/LIBRETAS.md.

export type NotebookKind = 'study' | 'exam';
/** Cuántas libretas tiene cada alumno y de qué tipo es cada hueco (cambiar el reparto = cambiar esta lista). */
export const NOTEBOOK_LAYOUT: readonly NotebookKind[] = ['study', 'study', 'study', 'exam', 'exam'];
export const MAX_NOTEBOOKS = NOTEBOOK_LAYOUT.length;
export const MAX_PAGES = 30;
/** Página vertical (3:4): cabe en el panel lateral y en un móvil en vertical. */
export const PAGE_W = 240;
export const PAGE_H = 320;
export const SCHEMA_VERSION = 1;
export const PAPERS = ['plain', 'grid', 'lined'] as const;
export type Paper = (typeof PAPERS)[number];
/** Tintas (0…9), colores de nota adhesiva (0…3), sellos (0…5). */
export const INK_COUNT = 10;
export const NOTE_COLORS = 4;
export const STAMPS = 6;
export const MAX_TITLE = 40;
/** Topes por página (además del tamaño comprimido, que limita el servidor). `docBytes` = JSON descomprimido. */
export const DOC_LIMITS = { ops: 4000, pointsPage: 60_000, pointsStroke: 4000, textOp: 600, textPage: 8000, docBytes: 1_000_000, mindText: 120, mindMin: 12 } as const;

export const kindOf = (slot: number): NotebookKind | null => NOTEBOOK_LAYOUT[slot] ?? null;
export const isSlot = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < MAX_NOTEBOOKS;
/** «p» + 9 minúsculas o cifras: nunca coincide con claves como __proto__ ni con rutas. */
export const isPageId = (v: unknown): v is string => typeof v === 'string' && /^p[a-z0-9]{9}$/.test(v);

// ───────────── operaciones ─────────────
/** Trazo de lápiz. `p` = [x0, y0, dx1, dy1, …] (enteros, delta-codificados). `q` = grosor por punto (presión). `hl` = subrayador. */
export interface StrokeOp { t: 's'; i: number; c: number; w: number; p: number[]; q?: number[]; hl?: 1 }
/** Goma: borra tinta y subrayado a su paso (no las cajas, textos ni notas: esos se quitan enteros desde el editor). */
export interface EraseOp { t: 'e'; i: number; w: number; p: number[] }
/** Texto (se pinta con la fuente de píxeles; `z` = escala 1 o 2). Saltos de línea con \n. */
export interface TextOp { t: 'x'; i: number; x: number; y: number; c: number; z: 1 | 2; s: string }
/** Caja (`r`) o elipse (`o`); `f` = tinta de relleno opcional. */
export interface BoxOp { t: 'r' | 'o'; i: number; x: number; y: number; w: number; h: number; c: number; f?: number }
/** Línea o flecha. `a`: 0 sin puntas · 1 al final · 2 al principio · 3 ambas. `from`/`to`: id de lo que conecta. */
export interface LineOp { t: 'l'; i: number; x1: number; y1: number; x2: number; y2: number; c: number; a: 0 | 1 | 2 | 3; from?: number; to?: number }
/** Nota adhesiva con texto. `c` = color de nota (0…3). */
export interface NoteOp { t: 'n'; i: number; x: number; y: number; w: number; h: number; c: number; s: string }
/** Sello (✓ ✗ ★ ? ! ♥). */
export interface StampOp { t: 'm'; i: number; x: number; y: number; k: number }
/** Nodo de mapa mental: burbuja con texto; `p` = nodo padre (la rama se dibuja sola). `z` = 2 para la idea central. */
export interface MindOp { t: 'k'; i: number; x: number; y: number; w: number; h: number; c: number; s: string; p?: number; z?: 2 }
export type Op = StrokeOp | EraseOp | TextOp | BoxOp | LineOp | NoteOp | StampOp | MindOp;
export interface PageDoc { v: 1; paper: Paper; ops: Op[] }

export const emptyPage = (paper: Paper = 'grid'): PageDoc => ({ v: 1, paper, ops: [] });

/** [[x, y], …] → [x0, y0, dx1, dy1, …] */
export function encodePoints(pts: readonly (readonly [number, number])[]): number[] {
  const out: number[] = [];
  let px = 0, py = 0;
  pts.forEach(([x, y], k) => { if (k === 0) out.push(x, y); else out.push(x - px, y - py); px = x; py = y; });
  return out;
}
export function decodePoints(p: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  let x = 0, y = 0;
  for (let k = 0; k + 1 < p.length; k += 2) { x = k === 0 ? p[0] : x + p[k]; y = k === 0 ? p[1] : y + p[k + 1]; out.push([x, y]); }
  return out;
}

// Controles, marcas de dirección (pueden disfrazar el texto) y caracteres de anchura cero. \n sí se admite.
const BAD_CHARS = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/;
/** Limpia texto escrito o pegado para que pase el validador: \r\n → \n, tabulador → espacio, sin controles. */
export function cleanNoteText(s: string): string {
  return s.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(new RegExp(BAD_CHARS.source, 'g'), '');
}

// ───────────── validación ─────────────
export type Validation = { ok: true; doc: PageDoc; stats: { ops: number; points: number; chars: number } } | { ok: false; error: string };

class Invalid extends Error {}
const fail = (msg: string): never => { throw new Invalid(msg); };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const int = (v: unknown, lo: number, hi: number, what: string): number => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : fail(`Valor no válido en ${what}.`));
function keys(o: Record<string, unknown>, required: string[], optional: string[] = []) {
  for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) fail(`Campo desconocido «${k.slice(0, 20)}».`);
  for (const k of required) if (!(k in o)) fail(`Falta el campo «${k}».`);
}
function text(v: unknown, min: number, max: number = DOC_LIMITS.textOp): string {
  if (typeof v !== 'string') return fail('El texto no es válido.');
  if (v.length < min || v.length > max) return fail(`Cada texto admite como mucho ${max} caracteres.`);
  if (BAD_CHARS.test(v)) return fail('El texto contiene caracteres no permitidos.');
  return v;
}
const X = (v: unknown, what: string) => int(v, 0, PAGE_W - 1, what);
const Y = (v: unknown, what: string) => int(v, 0, PAGE_H - 1, what);
function size(o: Record<string, unknown>) {
  const x = X(o.x, 'x'), y = Y(o.y, 'y');
  const w = int(o.w, 1, PAGE_W - x, 'ancho'), h = int(o.h, 1, PAGE_H - y, 'alto');
  return { x, y, w, h };
}
function points(p: unknown, stats: { points: number }): number[] {
  if (!Array.isArray(p) || p.length < 2 || p.length % 2 !== 0) return fail('Trazo sin puntos válidos.');
  const n = p.length / 2;
  if (n > DOC_LIMITS.pointsStroke) fail(`Un trazo admite como mucho ${DOC_LIMITS.pointsStroke} puntos.`);
  stats.points += n;
  if (stats.points > DOC_LIMITS.pointsPage) fail(`La página admite como mucho ${DOC_LIMITS.pointsPage} puntos.`);
  let x = 0, y = 0;
  for (let k = 0; k < p.length; k += 2) {
    const a = p[k], b = p[k + 1];
    if (!Number.isInteger(a) || !Number.isInteger(b)) fail('Coordenada no entera.');
    x = k === 0 ? a : x + a; y = k === 0 ? b : y + b;
    if (x < 0 || x >= PAGE_W || y < 0 || y >= PAGE_H) fail('Un trazo sale de la página.');
  }
  return p.slice() as number[];
}

/** Valida un documento de página ya descomprimido y parseado. Devuelve una copia limpia (solo los campos conocidos). */
export function validatePageDoc(raw: unknown): Validation {
  const stats = { ops: 0, points: 0, chars: 0 };
  try {
    if (!isObj(raw)) fail('La página no es un objeto.');
    const d = raw as Record<string, unknown>;
    keys(d, ['v', 'paper', 'ops']);
    if (d.v !== SCHEMA_VERSION) fail('Versión de página desconocida.');
    if (!(PAPERS as readonly unknown[]).includes(d.paper)) fail('Tipo de papel desconocido.');
    if (!Array.isArray(d.ops)) fail('Faltan las operaciones.');
    const list = d.ops as unknown[];
    if (list.length > DOC_LIMITS.ops) fail(`La página admite como mucho ${DOC_LIMITS.ops} operaciones.`);
    const ids = new Set<number>();
    const links: number[] = [];
    const mind = new Map<number, number | undefined>(); // nodo → padre
    const ops: Op[] = [];
    for (const r of list) {
      if (!isObj(r)) fail('Operación no válida.');
      const o = r as Record<string, unknown>;
      const i = int(o.i, 1, 2 ** 31 - 1, 'id');
      if (ids.has(i)) fail('Dos operaciones con el mismo id.');
      ids.add(i);
      let op: Op;
      switch (o.t) {
        case 's': {
          keys(o, ['t', 'i', 'c', 'w', 'p'], ['q', 'hl']);
          const p = points(o.p, stats);
          op = { t: 's', i, c: int(o.c, 0, INK_COUNT - 1, 'color'), w: int(o.w, 1, 4, 'grosor'), p };
          if ('q' in o) {
            if (!Array.isArray(o.q) || o.q.length !== p.length / 2) fail('Presión no válida.');
            op.q = (o.q as unknown[]).map((v) => int(v, 1, 4, 'presión'));
          }
          if ('hl' in o) { if (o.hl !== 1) fail('Subrayador no válido.'); op.hl = 1; }
          break;
        }
        case 'e':
          keys(o, ['t', 'i', 'w', 'p']);
          op = { t: 'e', i, w: int(o.w, 1, 4, 'grosor'), p: points(o.p, stats) };
          break;
        case 'x': {
          keys(o, ['t', 'i', 'x', 'y', 'c', 'z', 's']);
          const s = text(o.s, 1); stats.chars += s.length;
          op = { t: 'x', i, x: X(o.x, 'x'), y: Y(o.y, 'y'), c: int(o.c, 0, INK_COUNT - 1, 'color'), z: int(o.z, 1, 2, 'tamaño') as 1 | 2, s };
          break;
        }
        case 'r': case 'o': {
          keys(o, ['t', 'i', 'x', 'y', 'w', 'h', 'c'], ['f']);
          op = { t: o.t as 'r' | 'o', i, ...size(o), c: int(o.c, 0, INK_COUNT - 1, 'color') };
          if ('f' in o) op.f = int(o.f, 0, INK_COUNT - 1, 'relleno');
          break;
        }
        case 'l': {
          keys(o, ['t', 'i', 'x1', 'y1', 'x2', 'y2', 'c', 'a'], ['from', 'to']);
          op = { t: 'l', i, x1: X(o.x1, 'x1'), y1: Y(o.y1, 'y1'), x2: X(o.x2, 'x2'), y2: Y(o.y2, 'y2'), c: int(o.c, 0, INK_COUNT - 1, 'color'), a: int(o.a, 0, 3, 'flecha') as 0 | 1 | 2 | 3 };
          if ('from' in o) { op.from = int(o.from, 1, 2 ** 31 - 1, 'conector'); links.push(op.from); }
          if ('to' in o) { op.to = int(o.to, 1, 2 ** 31 - 1, 'conector'); links.push(op.to); }
          break;
        }
        case 'n': {
          keys(o, ['t', 'i', 'x', 'y', 'w', 'h', 'c', 's']);
          const s = text(o.s, 0); stats.chars += s.length;
          op = { t: 'n', i, ...size(o), c: int(o.c, 0, NOTE_COLORS - 1, 'color de nota'), s };
          break;
        }
        case 'k': {
          keys(o, ['t', 'i', 'x', 'y', 'w', 'h', 'c', 's'], ['p', 'z']);
          const b = size(o);
          if (b.w < DOC_LIMITS.mindMin || b.h < DOC_LIMITS.mindMin * 0.75) fail('Nodo demasiado pequeño.');
          const s = text(o.s, 0, DOC_LIMITS.mindText); stats.chars += s.length;
          op = { t: 'k', i, ...b, c: int(o.c, 0, INK_COUNT - 1, 'color'), s };
          if ('p' in o) op.p = int(o.p, 1, 2 ** 31 - 1, 'nodo padre');
          if ('z' in o) { if (o.z !== 2) fail('Tamaño de nodo no válido.'); op.z = 2; }
          mind.set(i, op.p);
          break;
        }
        case 'm':
          keys(o, ['t', 'i', 'x', 'y', 'k']);
          op = { t: 'm', i, x: X(o.x, 'x'), y: Y(o.y, 'y'), k: int(o.k, 0, STAMPS - 1, 'sello') };
          break;
        default: return fail('Tipo de operación desconocido.');
      }
      if (stats.chars > DOC_LIMITS.textPage) fail(`La página admite como mucho ${DOC_LIMITS.textPage} caracteres de texto.`);
      ops.push(op);
    }
    for (const id of links) if (!ids.has(id)) fail('Un conector apunta a algo que no existe.');
    // Mapa mental: cada padre es otro nodo y no hay ciclos (es un árbol).
    for (const [id, parent] of mind) {
      if (parent === undefined) continue;
      if (!mind.has(parent)) fail('Un nodo cuelga de algo que no es un nodo.');
      const seen = new Set([id]);
      for (let up: number | undefined = parent; up !== undefined; up = mind.get(up)) { if (seen.has(up)) fail('El mapa mental tiene un ciclo.'); seen.add(up); }
    }
    stats.ops = ops.length;
    return { ok: true, doc: { v: 1, paper: d.paper as Paper, ops }, stats };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    throw e;
  }
}

/** Exámenes que abren las libretas de examen («cualquier examen», también el simulacro que el alumno empieza solo).
 *  `minutes`: duración máxima con margen; pasado ese tiempo (más la cortesía del servidor) la sesión caduca sola.
 *  `allowPaste`: si se puede pegar texto en la libreta durante ese examen. Las libretas de examen se conservan
 *  entre exámenes (no se vacían al empezar otro): el alumno las vacía cuando quiere. */
export const EXAM_RULES: Readonly<Record<string, { label: string; minutes: number; allowPaste: boolean }>> = {
  'horen-001': { label: 'Hörverstehen 001', minutes: 75, allowPaste: true },
  'horen-002': { label: 'Hörverstehen 002', minutes: 75, allowPaste: true },
  'horen-003': { label: 'Hörverstehen 003', minutes: 75, allowPaste: true },
  'horen-004': { label: 'Hörverstehen 004', minutes: 75, allowPaste: true },
  'lesen-001': { label: 'Leseverstehen 001', minutes: 75, allowPaste: true },
  'lesen-002': { label: 'Leseverstehen 002', minutes: 75, allowPaste: true },
  'lesen-003': { label: 'Leseverstehen 003', minutes: 75, allowPaste: true },
  'road-a1-a2': { label: 'Die erste Prüfung (A1/A2)', minutes: 120, allowPaste: true },
};
export const isExamId = (id: unknown): id is string => typeof id === 'string' && Object.prototype.hasOwnProperty.call(EXAM_RULES, id);
