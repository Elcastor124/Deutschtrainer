// Dónde cae el librito abierto (lo comparten la escena 3D y el editor que se superpone a su página derecha).
// Medidas del modelo (scene3d.ts): tapa W×H = 125×166, hoja 120×160 (3:4). Con el libro abierto y de frente, en unidades del
// modelo, las tapas van de x = hoja.x − 129 a hoja.x + 121 y sobresalen 3 por arriba y por abajo de la hoja.
export interface Rect { x: number; y: number; w: number; h: number }
export const BAR_H = 70;
const LEFT = 129, RIGHT = 121, OVER = 3, PAGE_U = 120, PAGE_V = 160;

export interface OpenLayout { s: number; sheet: Rect; left: Rect; book: Rect }

/** `desk`: abajo a la derecha, sin tapar la parte de arriba (boceto del usuario). `full`: centrado y lo más grande posible. */
export function openLayout(vw: number, vh: number, mode: 'desk' | 'full' = 'desk'): OpenLayout {
  const narrow = vw <= 700;
  const top = mode === 'full' || narrow ? 56 : vw <= 1100 ? vh * 0.22 : vh * 0.3;
  const bottom = vh - BAR_H - 14;
  const maxW = narrow ? vw - 16 : mode === 'full' ? vw * 0.94 : vw * (vw <= 1100 ? 0.7 : 0.62);
  // En móvil solo cabe la página derecha: la mitad izquierda del libro queda fuera de la pantalla.
  const s = Math.max(0.6, Math.min((bottom - top) / (PAGE_V + 2 * OVER), maxW / (narrow ? RIGHT + 8 : LEFT + RIGHT)));
  const w = PAGE_U * s, h = PAGE_V * s;
  const right = narrow ? (vw + w) / 2 + 4 * s : mode === 'full' ? (vw + (LEFT + RIGHT) * s) / 2 - (RIGHT - PAGE_U) * s : vw - vw * 0.015 - (RIGHT - PAGE_U) * s;
  const x = right - w, y = bottom - OVER * s - h;
  // Página izquierda (la última hoja pasada, plana): de hoja.x − 121,5 a hoja.x − 1,5 en unidades del modelo.
  return { s, sheet: { x, y, w, h }, left: { x: x - 121.5 * s, y, w, h }, book: { x: x - LEFT * s, y: y - OVER * s, w: (LEFT + RIGHT) * s, h: h + 2 * OVER * s } };
}

/** Giro, escala y desplazamiento del libro abierto (los mismos que aplica la escena 3D). */
export interface BookXf { dx: number; dy: number; k: number; rot: number }
/** Sin mover, girar ni escalar. Vive aquí (no en scene3d.ts) para que el editor no arrastre la escena 3D a su fichero. */
export const NO_XF: BookXf = { dx: 0, dy: 0, k: 1, rot: 0 };
/** Deshace `translate(dx,dy) rotate(rot) scale(k)` aplicado alrededor de `pivot`: de la pantalla a las coordenadas del libro
 *  sin transformar. Se calcula aquí en vez de fiarse de offsetX, que no todos los navegadores corrigen igual con transformaciones. */
export function toBook(px: number, py: number, pivot: { x: number; y: number }, t: BookXf): [number, number] {
  const ux = px - pivot.x - t.dx, uy = py - pivot.y - t.dy;
  const c = Math.cos(-t.rot), s = Math.sin(-t.rot);
  return [pivot.x + (ux * c - uy * s) / t.k, pivot.y + (ux * s + uy * c) / t.k];
}

/** Que el libro movido no se quede fuera de la pantalla (al arrastrarlo o al encoger la ventana): la página en la que se
 *  escribe queda entera a la vista (con su giro y su escala) y, si no cabe, al menos su centro. Por la izquierda el libro sí
 *  puede salirse (en móvil la mitad izquierda queda fuera adrede). Pivote = el del editor. */
export function clampXf<T extends BookXf>(t: T, lay: OpenLayout, vw: number, vh: number): T {
  const { sheet: S } = lay;
  const px = S.x + 58.5 * lay.s, py = S.y + S.h / 2;
  const c = Math.cos(t.rot), sn = Math.sin(t.rot);
  // Esquinas de la página respecto al pivote, ya giradas y escaladas.
  const pts = [[S.x, S.y], [S.x + S.w, S.y], [S.x, S.y + S.h], [S.x + S.w, S.y + S.h]].map(([x, y]) => {
    const ux = (x - px) * t.k, uy = (y - py) * t.k; return [ux * c - uy * sn, ux * sn + uy * c];
  });
  const maxX = Math.max(...pts.map((p) => p[0])), minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
  const fit = (lo: number, hi: number, v: number, loC: number, hiC: number) => (lo <= hi ? Math.max(lo, Math.min(hi, v)) : Math.max(loC, Math.min(hiC, v)));
  const mx = Math.min(120, vw * 0.2);
  const dx = fit(mx - px, vw - 8 - px - maxX, t.dx, mx - px, vw - mx - px);
  const dy = fit(56 - py - minY, vh - BAR_H - 8 - py - maxY, t.dy, 80 - py, vh - BAR_H - 40 - py);
  return dx === t.dx && dy === t.dy ? t : { ...t, dx, dy };
}
