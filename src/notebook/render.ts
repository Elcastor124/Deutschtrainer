// Pintado LISO de una página (estilo anime, con suavizado) sobre la rejilla lógica PAGE_W×PAGE_H escalada a la hoja del libro 3D.
// Mismo modelo y mismas capas que el formato: papel → subrayador → objetos (texto, cajas, notas, sellos) → tinta.
// La goma borra tinta y subrayador (destination-out); los objetos se quitan enteros desde el editor.
import { PAGE_H, PAGE_W, decodePoints, type MindOp, type Op, type PageDoc, type Paper } from '../../shared/notebooks.ts';
import { ADVANCE, LINE_H, layoutText } from './font.ts';

export interface Colors { ink: string[]; note: string[]; noteEdge: string; paper: string; grid: string; rule: string; margin: string; mono: string; outline: string }
export function readColors(root: Element = document.documentElement): Colors {
  const cs = getComputedStyle(root), v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    ink: Array.from({ length: 10 }, (_, k) => v(`--dt-nb-ink-${k}`)), note: Array.from({ length: 4 }, (_, k) => v(`--dt-nb-note-${k}`)),
    noteEdge: v('--dt-nb-note-edge'), paper: v('--dt-nb-paper'), grid: v('--dt-nb-paper-line'), rule: v('--dt-nb-paper-rule'),
    margin: v('--dt-nb-paper-margin'), mono: v('--dt-mono') || 'monospace', outline: v('--dt-nb-outline'),
  };
}

export interface Layers { hl: HTMLCanvasElement; obj: HTMLCanvasElement; ink: HTMLCanvasElement }
const layer = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const makeLayers = (w: number, h: number): Layers => ({ hl: layer(w, h), obj: layer(w, h), ink: layer(w, h) });
const ctxOf = (c: HTMLCanvasElement) => c.getContext('2d')!;

/** k = píxeles de lienzo por unidad lógica. Los puntos van al centro de su celda (+0,5). */
function path(g: CanvasRenderingContext2D, pts: [number, number][], k: number) {
  g.beginPath();
  pts.forEach(([x, y], i) => { const X = (x + 0.5) * k, Y = (y + 0.5) * k; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); });
  if (pts.length === 1) g.lineTo((pts[0][0] + 0.5) * k + 0.01, (pts[0][1] + 0.5) * k);
}
/** Trazo con grosor variable (presión): segmento a segmento. */
export function strokeSeg(g: CanvasRenderingContext2D, a: [number, number], b: [number, number], w: number, k: number) {
  g.lineWidth = Math.max(1, w * k * 0.9);
  g.beginPath(); g.moveTo((a[0] + 0.5) * k, (a[1] + 0.5) * k); g.lineTo((b[0] + 0.5) * k + (a[0] === b[0] && a[1] === b[1] ? 0.01 : 0), (b[1] + 0.5) * k); g.stroke();
}
const STAMPS = ['✓', '✗', '★', '?', '!', '♥'];
const STAMP_INK = [3, 2, 4, 1, 2, 2];

export function drawOp(op: Op, L: Layers, k: number, c: Colors) {
  switch (op.t) {
    case 's': {
      const g = ctxOf(op.hl ? L.hl : L.ink), pts = decodePoints(op.p);
      g.strokeStyle = c.ink[op.c]; g.lineCap = 'round'; g.lineJoin = 'round';
      if (op.q && pts.length > 1) { for (let i = 1; i < pts.length; i++) strokeSeg(g, pts[i - 1], pts[i], (op.q[i - 1] + op.q[i]) / 2, k); }
      else { g.lineWidth = Math.max(1, op.w * k * (op.hl ? 2.2 : 0.9)); path(g, pts, k); g.stroke(); }
      break;
    }
    case 'e': {
      const pts = decodePoints(op.p);
      for (const cv of [L.ink, L.hl]) {
        const g = ctxOf(cv); g.save(); g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineJoin = 'round';
        g.lineWidth = op.w * k * 1.2; path(g, pts, k); g.stroke(); g.restore();
      }
      break;
    }
    case 'x': text(ctxOf(L.obj), op.s, op.x, op.y, op.z, c.ink[op.c], PAGE_W - op.x, k, c); break;
    case 'r': case 'o': {
      const g = ctxOf(L.obj); g.lineWidth = Math.max(1.5, k); g.strokeStyle = c.ink[op.c];
      g.beginPath();
      if (op.t === 'r') g.roundRect(op.x * k, op.y * k, op.w * k, op.h * k, 3 * k);
      else g.ellipse((op.x + op.w / 2) * k, (op.y + op.h / 2) * k, (op.w / 2) * k, (op.h / 2) * k, 0, 0, Math.PI * 2);
      if (op.f !== undefined) { g.fillStyle = c.ink[op.f]; g.globalAlpha = 0.25; g.fill(); g.globalAlpha = 1; }
      g.stroke();
      break;
    }
    case 'l': {
      const g = ctxOf(L.obj); g.lineWidth = Math.max(1.5, k); g.strokeStyle = c.ink[op.c]; g.lineCap = 'round';
      const [x1, y1, x2, y2] = [op.x1, op.y1, op.x2, op.y2].map((v) => (v + 0.5) * k);
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      const head = (fx: number, fy: number, tx: number, ty: number) => {
        const a = Math.atan2(ty - fy, tx - fx);
        g.beginPath(); g.moveTo(tx + Math.cos(a + 2.6) * 6 * k, ty + Math.sin(a + 2.6) * 6 * k); g.lineTo(tx, ty); g.lineTo(tx + Math.cos(a - 2.6) * 6 * k, ty + Math.sin(a - 2.6) * 6 * k); g.stroke();
      };
      if (op.a & 1) head(x1, y1, x2, y2);
      if (op.a & 2) head(x2, y2, x1, y1);
      break;
    }
    case 'n': {
      const g = ctxOf(L.obj);
      g.fillStyle = c.note[op.c]; g.strokeStyle = c.noteEdge; g.lineWidth = Math.max(1, k * 0.8);
      g.beginPath(); g.roundRect(op.x * k, op.y * k, op.w * k, op.h * k, 2 * k); g.fill(); g.stroke();
      text(g, op.s, op.x + 3, op.y + 3, 1, c.ink[0], op.w - 5, k, c);
      break;
    }
    case 'k': bubble(ctxOf(L.obj), op, k, c); break;
    case 'm': {
      const g = ctxOf(L.obj); g.fillStyle = c.ink[STAMP_INK[op.k]]; g.font = `${9 * k}px ${c.mono}`; g.textBaseline = 'top';
      g.fillText(STAMPS[op.k], op.x * k, op.y * k);
      break;
    }
  }
}
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, z: 1 | 2, color: string, maxW: number, k: number, c: Colors) {
  // Monoespaciada a 10 unidades (avance 6 = 0,6 em): coincide con layoutText, que usa el modelo para la goma y la selección.
  g.fillStyle = color; g.font = `${10 * z * k}px ${c.mono}`; g.textBaseline = 'top';
  layoutText(s, maxW, z).lines.forEach((ln, row) => {
    [...ln].forEach((ch, col) => g.fillText(ch, (x + col * ADVANCE * z) * k, (y + 1 + row * LINE_H * z) * k));
  });
}

/** Papel: liso, cuadriculado (8 u) o rayado (12 u, el interlineado del texto) con margen. */
export function drawPaper(g: CanvasRenderingContext2D, paper: Paper, k: number, c: Colors) {
  const w = PAGE_W * k, h = PAGE_H * k;
  g.fillStyle = c.paper; g.fillRect(0, 0, w, h);
  g.lineWidth = Math.max(1, k * 0.35);
  if (paper === 'grid') {
    g.strokeStyle = c.grid; g.beginPath();
    for (let x = 8; x < PAGE_W; x += 8) { g.moveTo(x * k, 0); g.lineTo(x * k, h); }
    for (let y = 8; y < PAGE_H; y += 8) { g.moveTo(0, y * k); g.lineTo(w, y * k); }
    g.stroke();
  } else if (paper === 'lined') {
    g.strokeStyle = c.rule; g.beginPath();
    for (let y = 24; y < PAGE_H; y += 12) { g.moveTo(0, y * k); g.lineTo(w, y * k); }
    g.stroke();
    g.strokeStyle = c.margin; g.beginPath(); g.moveTo(18 * k, 0); g.lineTo(18 * k, h); g.stroke();
  }
}

// ───────────── mapa mental: ramas curvas que se afinan y burbujas con brillo (estilo anime) ─────────────
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function branch(g: CanvasRenderingContext2D, from: MindOp, to: MindOp, depth: number, k: number, c: Colors) {
  const fx = from.x + from.w / 2, fy = from.y + from.h / 2, tx = to.x + to.w / 2, ty = to.y + to.h / 2;
  const dx = tx - fx, dy = ty - fy, horiz = Math.abs(dx) >= Math.abs(dy) * 0.8;
  const sx = horiz ? fx + Math.sign(dx) * from.w * 0.42 : fx, sy = horiz ? fy : fy + Math.sign(dy) * from.h * 0.4;
  const ex = horiz ? tx - Math.sign(dx) * to.w / 2 : tx, ey = horiz ? ty : ty - Math.sign(dy) * to.h / 2;
  const c1 = horiz ? [lerp(sx, ex, 0.55), sy] : [sx, lerp(sy, ey, 0.55)], c2 = horiz ? [lerp(sx, ex, 0.45), ey] : [ex, lerp(sy, ey, 0.45)];
  const N = 26, pts: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t;
    pts.push([u * u * u * sx + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * ex, u * u * u * sy + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * ey]);
  }
  const w0 = depth <= 1 ? 5.2 : depth === 2 ? 3.4 : 2.4, w1 = 1.5;
  g.lineCap = 'round'; g.lineJoin = 'round';
  // contorno de tinta y después el color: la rama se ve «dibujada», como en un anime
  for (const pass of [0, 1]) {
    g.strokeStyle = pass ? c.ink[to.c] : c.outline;
    for (let i = 1; i < pts.length; i++) {
      g.lineWidth = (lerp(w0, w1, i / N) + (pass ? 0 : 1.3)) * k;
      g.beginPath(); g.moveTo(pts[i - 1][0] * k, pts[i - 1][1] * k); g.lineTo(pts[i][0] * k, pts[i][1] * k); g.stroke();
    }
  }
}
function bubble(g: CanvasRenderingContext2D, n: MindOp, k: number, c: Colors) {
  const root = n.z === 2, r = Math.min(n.h / 2, root ? 9 : 7);
  const X = n.x * k, Y = n.y * k, Wd = n.w * k, Hd = n.h * k, R = r * k;
  // sombra de pegatina
  g.save(); g.globalAlpha = 0.22; g.fillStyle = c.outline; g.beginPath(); g.roundRect(X + 1.4 * k, Y + 1.8 * k, Wd, Hd, R); g.fill(); g.restore();
  // relleno: la idea central, del color lleno; las demás, en tono pastel de su rama
  g.fillStyle = c.ink[n.c]; g.beginPath(); g.roundRect(X, Y, Wd, Hd, R); g.fill();
  if (!root) { g.save(); g.globalAlpha = 0.74; g.fillStyle = c.paper; g.beginPath(); g.roundRect(X, Y, Wd, Hd, R); g.fill(); g.restore(); }
  // brillo arriba a la izquierda
  g.save(); g.globalAlpha = root ? 0.35 : 0.6; g.strokeStyle = c.paper; g.lineCap = 'round'; g.lineWidth = 1.6 * k;
  g.beginPath(); g.moveTo(X + R * 0.9, Y + 2.6 * k); g.lineTo(X + Math.min(Wd * 0.35, R + 18 * k), Y + 2.6 * k); g.stroke(); g.restore();
  // contorno de tinta (más grueso en la idea central)
  g.strokeStyle = c.outline; g.lineWidth = (root ? 1.6 : 1.1) * k; g.beginPath(); g.roundRect(X, Y, Wd, Hd, R); g.stroke();
  // texto centrado (monoespaciada: el tamaño del nodo sale de layoutText)
  const z = root ? 1.25 : 1, lines = layoutText(n.s || ' ', 100, 1).lines;
  g.fillStyle = root ? c.paper : c.outline; g.font = `${root ? 700 : 600} ${10 * z * k}px ${c.mono}`; g.textBaseline = 'middle';
  lines.forEach((ln, row) => {
    const lw = [...ln].length * ADVANCE * z * k;
    g.fillText(ln, X + Wd / 2 - lw / 2, Y + (4 * z + LINE_H * z * (row + 0.5)) * k);
  });
}
function depthOf(n: MindOp, byId: Map<number, MindOp>) { let d = 0; for (let p = n.p; p !== undefined && d < 64; p = byId.get(p)?.p) d++; return d; }

/** Capas a partir del documento (sin la operación que se está editando). */
export function buildLayers(doc: PageDoc, L: Layers, k: number, c: Colors, skipId?: number) {
  for (const cv of [L.hl, L.obj, L.ink]) ctxOf(cv).clearRect(0, 0, cv.width, cv.height);
  // Primero todas las ramas del mapa mental (debajo de las burbujas), luego todo en su orden.
  const nodes = new Map<number, MindOp>();
  for (const op of doc.ops) if (op.t === 'k') nodes.set(op.i, op);
  const g = ctxOf(L.obj);
  for (const n of nodes.values()) { const par = n.p !== undefined ? nodes.get(n.p) : undefined; if (par) branch(g, par, n, depthOf(n, nodes), k, c); }
  for (const op of doc.ops) if (op.i !== skipId) drawOp(op, L, k, c);
}
/** Compone papel + capas en el lienzo visible. */
export function compose(g: CanvasRenderingContext2D, paper: Paper, L: Layers, k: number, c: Colors) {
  drawPaper(g, paper, k, c);
  g.save(); g.globalAlpha = 0.42; g.drawImage(L.hl, 0, 0); g.restore();
  g.drawImage(L.obj, 0, 0); g.drawImage(L.ink, 0, 0);
}
export const PAGE_SIZE = { w: PAGE_W, h: PAGE_H };
