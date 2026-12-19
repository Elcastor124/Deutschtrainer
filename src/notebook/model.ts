// Modelo de una página en el editor (puro, sin DOM): operaciones, trazo en curso, goma, texto, papel y deshacer/rehacer acotado.
import { DOC_LIMITS, PAGE_H, PAGE_W, decodePoints, encodePoints, type MindOp, type Op, type PageDoc, type Paper, type StrokeOp, type TextOp } from '../../shared/notebooks.ts';
import { LINE_H, layoutText } from './font.ts';

export const UNDO_LIMIT = 200;
export type DrawTool = 'pen' | 'marker' | 'eraser';
type Pt = [number, number];
export interface Box { x0: number; y0: number; x1: number; y1: number }

const clampX = (x: number) => Math.max(0, Math.min(PAGE_W - 1, Math.round(x)));
const clampY = (y: number) => Math.max(0, Math.min(PAGE_H - 1, Math.round(y)));

/** Índices de los puntos que se conservan: sin repetidos consecutivos y sin los que caen en la recta (Douglas–Peucker, ε = 0,5 px). */
export function simplify(pts: readonly Pt[], eps = 0.5): number[] {
  const uniq: number[] = [];
  pts.forEach((p, k) => { const last = uniq.length ? pts[uniq[uniq.length - 1]] : null; if (!last || last[0] !== p[0] || last[1] !== p[1]) uniq.push(k); });
  if (uniq.length <= 2) return uniq;
  const keep = new Uint8Array(uniq.length); keep[0] = 1; keep[uniq.length - 1] = 1;
  const stack: [number, number][] = [[0, uniq.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[uniq[a]], [bx, by] = pts[uniq[b]];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    let far = -1, dmax = eps;
    for (let k = a + 1; k < b; k++) {
      const [px, py] = pts[uniq[k]];
      const d = Math.abs(dx * (ay - py) - dy * (ax - px)) / len;
      if (d > dmax) { dmax = d; far = k; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return uniq.filter((_, k) => keep[k]);
}

/** Caja que ocupa una operación (píxeles, inclusiva). */
export function opBounds(op: Op): Box {
  switch (op.t) {
    case 's': case 'e': {
      const pts = decodePoints(op.p);
      const w = op.t === 's' && op.q ? Math.max(op.w, ...op.q) : op.w;
      const lo = Math.floor((w - 1) / 2), hi = w - 1 - lo;
      let x0 = PAGE_W, y0 = PAGE_H, x1 = 0, y1 = 0;
      for (const [x, y] of pts) { x0 = Math.min(x0, x - lo); y0 = Math.min(y0, y - lo); x1 = Math.max(x1, x + hi); y1 = Math.max(y1, y + hi); }
      return { x0, y0, x1, y1 };
    }
    case 'x': { const l = layoutText(op.s, PAGE_W - op.x, op.z); return { x0: op.x, y0: op.y, x1: op.x + Math.max(l.w, 1) - 1, y1: op.y + l.h - 1 }; }
    case 'r': case 'o': case 'n': case 'k': return { x0: op.x, y0: op.y, x1: op.x + op.w - 1, y1: op.y + op.h - 1 };
    case 'l': return { x0: Math.min(op.x1, op.x2) - 3, y0: Math.min(op.y1, op.y2) - 3, x1: Math.max(op.x1, op.x2) + 3, y1: Math.max(op.y1, op.y2) + 3 };
    case 'm': return { x0: op.x, y0: op.y, x1: op.x + 6, y1: op.y + 6 };
  }
}
const inBox = (b: Box, x: number, y: number, pad: number) => x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad;

/** Todos los píxeles del recorrido (Bresenham entre puntos consecutivos). */
export function pathPixels(pts: readonly Pt[], visit: (x: number, y: number) => void) {
  if (pts.length === 1) return visit(pts[0][0], pts[0][1]);
  for (let k = 1; k < pts.length; k++) line(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], visit);
}
export function line(x0: number, y0: number, x1: number, y1: number, visit: (x: number, y: number) => void) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) {
    visit(x, y);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

/** Ids de todos los nodos que cuelgan (a cualquier profundidad) de los dados. */
export function descendants(ops: readonly Op[], roots: Iterable<number>): Set<number> {
  const kids = new Map<number, number[]>();
  for (const o of ops) if (o.t === 'k' && o.p !== undefined) { const l = kids.get(o.p) ?? []; l.push(o.i); kids.set(o.p, l); }
  const out = new Set<number>(), stack = [...roots];
  while (stack.length) for (const c of kids.get(stack.pop()!) ?? []) if (!out.has(c)) { out.add(c); stack.push(c); }
  return out;
}
/** Tamaño de un nodo según su texto (ancho máximo 100 u, líneas de 12 u; la idea central, más grande). */
export function nodeSize(s: string, z?: 2): { w: number; h: number } {
  const k = z === 2 ? 1.25 : 1;
  const l = layoutText(s || ' ', 100, 1);
  return { w: Math.max(DOC_LIMITS.mindMin + 12, Math.round(l.w * k + 14 * k)), h: Math.round(l.lines.length * LINE_H * k + 8 * k) };
}
/** Paleta de las ramas que salen de la idea central (azul, rojo, verde, oro, violeta, naranja, turquesa). */
export const BRANCH_INKS = [1, 2, 3, 4, 5, 6, 9];

interface Live { tool: DrawTool; pts: Pt[]; q: number[]; hasQ: boolean; c: number; w: number }
interface Snap { ops: Op[]; paper: Paper }
const isObject = (o: Op) => o.t !== 's' && o.t !== 'e';

export class PageModel {
  ops: Op[];
  paper: Paper;
  /** Sube con cada cambio: el editor lo usa para saber que hay algo que guardar. */
  version = 0;
  #undo: Snap[] = [];
  #redo: Snap[] = [];
  #live: Live | null = null;
  #next: number;
  constructor(doc: PageDoc) {
    this.ops = doc.ops.slice(); this.paper = doc.paper;
    this.#next = this.ops.reduce((m, o) => Math.max(m, o.i), 0) + 1;
  }
  get live(): Readonly<Live> | null { return this.#live; }
  get canUndo() { return this.#undo.length > 0; }
  get canRedo() { return this.#redo.length > 0; }
  toDoc(): PageDoc { return { v: 1, paper: this.paper, ops: this.ops.slice() }; }
  /** Sustituye todo (p. ej. «conservar la versión del servidor»): se olvidan deshacer y rehacer. */
  replace(doc: PageDoc) { this.ops = doc.ops.slice(); this.paper = doc.paper; this.#undo = []; this.#redo = []; this.#live = null; this.#next = this.ops.reduce((m, o) => Math.max(m, o.i), 0) + 1; this.version++; }

  #commit(ops: Op[], paper: Paper = this.paper) {
    this.#undo.push({ ops: this.ops, paper: this.paper });
    if (this.#undo.length > UNDO_LIMIT) this.#undo.shift();
    this.#redo = [];
    this.ops = ops; this.paper = paper; this.version++;
  }
  undo(): boolean {
    const s = this.#undo.pop(); if (!s) return false;
    this.#redo.push({ ops: this.ops, paper: this.paper }); this.ops = s.ops; this.paper = s.paper; this.version++;
    return true;
  }
  redo(): boolean {
    const s = this.#redo.pop(); if (!s) return false;
    this.#undo.push({ ops: this.ops, paper: this.paper }); this.ops = s.ops; this.paper = s.paper; this.version++;
    return true;
  }

  beginStroke(tool: DrawTool, x: number, y: number, { c, w, q }: { c: number; w: number; q?: number }) {
    this.#live = { tool, pts: [[clampX(x), clampY(y)]], q: [q ?? w], hasQ: q !== undefined, c, w };
  }
  /** Añade un punto (false si cae en el mismo píxel que el anterior). */
  extendStroke(x: number, y: number, q?: number): boolean {
    const l = this.#live; if (!l) return false;
    const p: Pt = [clampX(x), clampY(y)], last = l.pts[l.pts.length - 1];
    if (last[0] === p[0] && last[1] === p[1]) return false;
    l.pts.push(p); l.q.push(q ?? l.w); if (q !== undefined) l.hasQ = true;
    return true;
  }
  cancelStroke() { this.#live = null; }
  endStroke(): Op | null {
    const l = this.#live; this.#live = null;
    if (!l) return null;
    const keep = simplify(l.pts);
    const pts = keep.map((k) => l.pts[k]), q = keep.map((k) => l.q[k]);
    if (l.tool === 'eraser') return this.#erase(pts, l.w);
    const op: StrokeOp = { t: 's', i: this.#next++, c: l.c, w: l.w, p: encodePoints(pts) };
    if (l.hasQ) { if (q.some((v) => v !== q[0])) op.q = q; else op.w = q[0]; }
    if (l.tool === 'marker') op.hl = 1;
    this.#commit([...this.ops, op]);
    return op;
  }
  /** Goma: quita enteros los objetos que toca y borra la tinta a su paso (operación «e» solo si pasa por encima de algún trazo). */
  #erase(pts: Pt[], w: number): Op | null {
    const pad = Math.ceil(w / 2);
    const boxes = this.ops.map((o) => [o, opBounds(o)] as const);
    const hit = new Set<number>(); let ink = false;
    pathPixels(pts, (x, y) => {
      for (const [o, b] of boxes) {
        if (!inBox(b, x, y, pad)) continue;
        if (isObject(o)) hit.add(o.i); else if (o.t === 's') ink = true;
      }
    });
    if (!hit.size && !ink) return null;
    const next = this.#without(hit);
    let op: Op | null = null;
    if (ink) { op = { t: 'e', i: this.#next++, w, p: encodePoints(pts) }; next.push(op); }
    this.#commit(next);
    return op;
  }
  /** Lista sin esos ids; los conectores que apuntaban a ellos se quedan como líneas sueltas. */
  #without(ids: Set<number>): Op[] {
    for (const d of descendants(this.ops, ids)) ids.add(d); // quitar un nodo del mapa quita su rama entera
    return this.ops.filter((o) => !ids.has(o.i)).map((o) => {
      if (o.t !== 'l' || (!(o.from && ids.has(o.from)) && !(o.to && ids.has(o.to)))) return o;
      const c = { ...o }; if (c.from && ids.has(c.from)) delete c.from; if (c.to && ids.has(c.to)) delete c.to; return c;
    });
  }

  addText(x: number, y: number, c: number, z: 1 | 2, s: string): TextOp {
    const op: TextOp = { t: 'x', i: this.#next++, x: clampX(x), y: clampY(y), c, z, s };
    this.#commit([...this.ops, op]);
    return op;
  }
  /** Cambia el texto de una operación; con texto vacío la quita. */
  updateText(id: number, s: string) {
    if (!s) return this.removeOp(id);
    this.#commit(this.ops.map((o) => (o.i === id && (o.t === 'x' || o.t === 'n') ? { ...o, s } : o)));
  }
  removeOp(id: number) { if (this.ops.some((o) => o.i === id)) this.#commit(this.#without(new Set([id]))); }
  setPaper(p: Paper) { if (p !== this.paper) this.#commit(this.ops, p); }
  // ───────────── mapa mental ─────────────
  #fit(n: MindOp): MindOp {
    const x = Math.max(0, Math.min(PAGE_W - n.w, n.x)), y = Math.max(0, Math.min(PAGE_H - n.h, n.y));
    return { ...n, x, y };
  }
  node(id: number): MindOp | null { const o = this.ops.find((x) => x.i === id); return o && o.t === 'k' ? o : null; }
  /** Nueva idea (sin padre = idea central, más grande). Se centra en (cx, cy) o, con padre, se coloca sola junto a él. */
  addNode(cx: number, cy: number, c: number, s: string, parent?: number): MindOp {
    const par = parent !== undefined ? this.node(parent) : null;
    const z: 2 | undefined = par ? undefined : 2;
    const { w, h } = nodeSize(s, z);
    let n: MindOp = { t: 'k', i: this.#next++, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h, c, s };
    if (z) n.z = 2;
    if (par) {
      n.p = par.i;
      const spot = this.#childSpot(par, w, h);
      n = { ...n, x: spot.x, y: spot.y, c: par.p === undefined ? BRANCH_INKS[this.#children(par.i).length % BRANCH_INKS.length] : par.c };
    }
    n = this.#fit(n);
    this.#commit([...this.ops, n]);
    return n;
  }
  #children(id: number) { return this.ops.filter((o): o is MindOp => o.t === 'k' && o.p === id); }
  /**
   * Sitio para un hijo nuevo, en abanico: los de la idea central, alrededor (derecha, izquierda, diagonales, arriba y abajo);
   * los demás, hacia fuera (alejándose de la idea central). Se prueba cada dirección a varias distancias y se elige la primera
   * que cabe en la hoja sin pisar ningún otro nodo.
   */
  #childSpot(par: MindOp, w: number, h: number, skip?: number): { x: number; y: number } {
    const nodes = this.ops.filter((o): o is MindOp => o.t === 'k' && o.i !== skip);
    const kids = this.#children(par.i).filter((k) => k.i !== skip);
    const pcx = par.x + par.w / 2, pcy = par.y + par.h / 2;
    const deg = Math.PI / 180;
    let angles: number[];
    if (par.p === undefined) {
      const fan = [0, 180, -50, 50, -130, 130, -90, 90, -25, 25, -155, 155];
      angles = [...fan.slice(kids.length % fan.length), ...fan.slice(0, kids.length % fan.length)].map((a) => a * deg);
    } else {
      const up = this.node(par.p)!;
      const base = Math.atan2(pcy - (up.y + up.h / 2), pcx - (up.x + up.w / 2));
      angles = [0, -35, 35, -65, 65, -95, 95].map((a) => base + a * deg);
    }
    const free = (x: number, y: number) => nodes.every((n) => x + w + 3 <= n.x || n.x + n.w + 3 <= x || y + h + 3 <= n.y || n.y + n.h + 3 <= y);
    let best: { x: number; y: number } | null = null;
    for (const m of [1, 1.4, 1.9, 2.5]) {
      for (const a of angles) {
        const rx = (par.w / 2 + w / 2 + 12) * m, ry = (par.h / 2 + h / 2 + 12) * m;
        let x = pcx + Math.cos(a) * rx - w / 2, y = pcy + Math.sin(a) * ry - h / 2;
        x = Math.round(Math.max(0, Math.min(PAGE_W - w, x))); y = Math.round(Math.max(0, Math.min(PAGE_H - h, y)));
        best ??= { x, y };
        if (free(x, y)) return { x, y };
      }
    }
    // Hoja llena: debajo de todo lo que hay, a la altura del padre.
    const bottom = Math.max(...nodes.map((n) => n.y + n.h)) + 8;
    return bottom + h <= PAGE_H ? { x: Math.round(Math.max(0, Math.min(PAGE_W - w, pcx - w / 2))), y: bottom } : best!;
  }
  /** Cambiar el texto (se ajusta el tamaño manteniendo el centro) o el color de un nodo. Texto vacío = se quita con su rama. */
  updateNode(id: number, patch: { s?: string; c?: number }) {
    const n = this.node(id); if (!n) return;
    if (patch.s !== undefined && !patch.s.trim()) return this.removeOp(id);
    const s = patch.s ?? n.s;
    const { w, h } = nodeSize(s, n.z);
    let next = this.#fit({ ...n, s, c: patch.c ?? n.c, w, h, x: Math.round(n.x + n.w / 2 - w / 2), y: Math.round(n.y + n.h / 2 - h / 2) });
    // Al crecer, si pisa a otra idea (que no sea de su propia rama), se busca otro sitio junto a su padre.
    const mine = descendants(this.ops, [id]); mine.add(id);
    const hits = this.ops.some((o) => o.t === 'k' && !mine.has(o.i) && next.x < o.x + o.w + 2 && o.x < next.x + next.w + 2 && next.y < o.y + o.h + 2 && o.y < next.y + next.h + 2);
    const par = n.p !== undefined ? this.node(n.p) : null;
    if (hits && par && mine.size === 1) next = { ...next, ...this.#childSpot(par, w, h, id) };
    this.#commit(this.ops.map((o) => (o.i === id ? next : o)));
  }
  /** Arrastrar: mientras dura, se mueve la rama sin guardar paso de deshacer; al soltar, un único paso. */
  #gesture: Op[] | null = null;
  beginMove() { this.#gesture = this.ops; }
  moveBranch(id: number, dx: number, dy: number) {
    const base = this.#gesture ?? this.ops;
    const ids = descendants(base, [id]); ids.add(id);
    const moved = base.filter((o): o is MindOp => o.t === 'k' && ids.has(o.i));
    // La rama entera se queda dentro de la página.
    const minX = Math.min(...moved.map((n) => n.x)), maxX = Math.max(...moved.map((n) => n.x + n.w));
    const minY = Math.min(...moved.map((n) => n.y)), maxY = Math.max(...moved.map((n) => n.y + n.h));
    const ddx = Math.max(-minX, Math.min(PAGE_W - maxX, Math.round(dx))), ddy = Math.max(-minY, Math.min(PAGE_H - maxY, Math.round(dy)));
    this.ops = base.map((o) => (o.t === 'k' && ids.has(o.i) ? { ...o, x: o.x + ddx, y: o.y + ddy } : o));
    this.version++;
  }
  endMove() {
    const g = this.#gesture; this.#gesture = null;
    if (!g || g === this.ops) return;
    const now = this.ops; this.ops = g; this.#commit(now);
  }
  /** Nodo bajo un punto (el de más arriba). */
  nodeAt(x: number, y: number): MindOp | null {
    for (let k = this.ops.length - 1; k >= 0; k--) { const o = this.ops[k]; if (o.t === 'k' && x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h) return o; }
    return null;
  }

  /** Texto (u objeto) bajo un punto, el de más arriba. */
  objectAt(x: number, y: number, t?: Op['t']): Op | null {
    for (let k = this.ops.length - 1; k >= 0; k--) { const o = this.ops[k]; if (isObject(o) && (!t || o.t === t) && inBox(opBounds(o), x, y, 1)) return o; }
    return null;
  }
}
