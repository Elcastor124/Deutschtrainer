// Arte del librito dibujado por código (sin imágenes), estilo anime: colores planos, contorno de tinta, brillos.
// Lo usan la escena 3D (texturas de páginas, guardas, cantos y destellos) y la vista sin WebGL (tapa plana).
import type { Skin, SkinColors } from './skins.ts';

export const TEX_W = 240;
export const TEX_H = 320;
type G = CanvasRenderingContext2D;

function rounded(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
export function star(g: G, cx: number, cy: number, r: number, inner = 0.45, points = 5) {
  g.beginPath();
  for (let k = 0; k < points * 2; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / points, rr = k % 2 ? r * inner : r;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath();
}

/** Página en blanco, IGUAL que la hoja del editor (render.ts, papel rayado): crema, renglones cada 12 y margen en 18. */
export function drawPage(g: G, c: SkinColors, _variant = 0, w = TEX_W, h = TEX_H) {
  const k = w / 240;
  g.fillStyle = c.paper; g.fillRect(0, 0, w, h);
  g.strokeStyle = c.rule; g.lineWidth = Math.max(1, k * 0.7);
  g.beginPath(); for (let y = 24; y < 320; y += 12) { g.moveTo(0, y * k); g.lineTo(w, y * k); } g.stroke();
  g.strokeStyle = c.margin; g.beginPath(); g.moveTo(18 * k, 0); g.lineTo(18 * k, h); g.stroke();
}
/** Guardas (interior de la tapa): lunares del color de acento sobre la tapa. */
export function drawInside(g: G, c: SkinColors, w = TEX_W, h = TEX_H) {
  g.fillStyle = c.base; g.fillRect(0, 0, w, h);
  g.fillStyle = c.accent; g.globalAlpha = 0.45;
  for (let y = 12, row = 0; y < h; y += 24, row++) for (let x = (row % 2) * 12 + 12; x < w; x += 24) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
}
/** Canto de las hojas: crema con rayas finas. */
export function drawEdge(g: G, c: SkinColors, w = 64, h = 64, columns = false) {
  g.fillStyle = c.edge; g.fillRect(0, 0, w, h);
  g.fillStyle = c.edgeDark;
  for (let k = 3; k < (columns ? w : h); k += 6) { if (columns) g.fillRect(k, 0, 1, h); else g.fillRect(0, k, w, 1); }
}
/** Destello de cuatro puntas (sprite). */
export function drawSparkle(g: G, c: SkinColors, size = 64) {
  const m = size / 2;
  g.clearRect(0, 0, size, size);
  g.fillStyle = c.sparkle; g.strokeStyle = c.outline; g.lineWidth = 3; g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(m, 4); g.quadraticCurveTo(m + 5, m - 5, size - 4, m); g.quadraticCurveTo(m + 5, m + 5, m, size - 4); g.quadraticCurveTo(m - 5, m + 5, 4, m); g.quadraticCurveTo(m - 5, m - 5, m, 4);
  g.closePath(); g.fill(); g.stroke();
}

/** Tapa plana (vista sin WebGL): el mismo diseño que el shader, dibujado en 2D. */
export function drawCover(g: G, c: SkinColors, skin: Skin, w = TEX_W / 2, h = TEX_H / 2) {
  g.clearRect(0, 0, w, h);
  g.lineJoin = 'round';
  rounded(g, 3, 3, w - 6, h - 6, 8); g.fillStyle = c.base; g.fill(); g.lineWidth = 4; g.strokeStyle = c.outline; g.stroke();
  g.fillStyle = c.dark; g.fillRect(3, 6, 8, h - 12); // lomo
  if (skin.pattern === 1) {
    for (let y = 16; y < h - 12; y += 9) for (let x = 18; x < w - 12; x += 9) { g.fillStyle = (x * 7 + y * 13) % 5 === 0 ? c.accent : c.dark; g.fillRect(x, y, 5, 5); }
  } else {
    g.setLineDash([5, 4]); g.lineWidth = 2; g.strokeStyle = c.accent; rounded(g, 18, 12, w - 30, h - 24, 6); g.stroke(); g.setLineDash([]);
    star(g, w / 2 + 4, h * 0.38, w * 0.15); g.fillStyle = c.gold; g.fill(); g.lineWidth = 3; g.strokeStyle = c.outline; g.stroke();
    rounded(g, w / 2 - 22, h * 0.62, 52, 16, 5); g.fillStyle = c.accent; g.fill(); g.stroke();
  }
  if (skin.strap) { g.fillStyle = c.dark; g.fillRect(w * 0.62, h * 0.52, w * 0.38 - 3, 14); g.fillStyle = c.buckle; rounded(g, w * 0.6, h * 0.5, 16, 18, 3); g.fill(); g.lineWidth = 2; g.strokeStyle = c.outline; g.stroke(); }
  g.strokeStyle = c.shine; g.lineWidth = 6; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(w * 0.25, 10); g.lineTo(w * 0.08 + 6, h * 0.3); g.stroke(); g.globalAlpha = 1;
}
