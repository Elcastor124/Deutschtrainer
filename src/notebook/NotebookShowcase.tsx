// Vitrina de tapas: todas las skins del librito en una cuadrícula, girando (mismo modelo 3D y mismo shader que el de la esquina).
// El 3D va detrás; delante, un botón por tapa con su nombre (ratón o teclado): encima = se acerca, brilla y entreabre la tapa;
// pulsar = saltito y se elige esa tapa. Sin WebGL quedan los botones con los nombres.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { SKINS as ALL_SKINS, skinColors, type Skin, type SkinId } from './skins.ts';
import type { Showcase } from './scene3d.ts';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const CELL = 160; // ancho mínimo de cada celda (px)

/** `only` + `cell`: lupa para revisar unas pocas tapas en grande (/preview/libreta?tapas=fuego,kernel). */
export function NotebookShowcase({ current, onPick, only, cell = CELL }: { current: SkinId; onPick: (id: SkinId) => void; only?: Skin[]; cell?: number }) {
  const SKINS = only?.length ? only : ALL_SKINS;
  const box = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sc = useRef<Showcase | null>(null);
  const [cols, setCols] = useState(6);
  // La escena 3D llega más tarde (import dinámico): al crearla usa las columnas de AHORA, no las del primer render.
  const colsRef = useRef(cols); colsRef.current = cols;
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => setCols(Math.max(2, Math.min(SKINS.length, Math.floor(el.clientWidth / cell))));
    fit();
    const ro = new ResizeObserver(() => { fit(); sc.current?.resize(); }); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    let live = true;
    import('./scene3d.ts').then(({ createShowcase }) => {
      if (!live || !canvas.current) return;
      sc.current = createShowcase(canvas.current, SKINS.map((skin) => ({ skin, colors: skinColors(skin) })), { reduced: reduced() });
      sc.current.columns(colsRef.current);
    }).catch(() => { /* sin WebGL: solo los botones */ });
    return () => { live = false; sc.current?.dispose(); sc.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { sc.current?.columns(cols); requestAnimationFrame(() => sc.current?.resize()); }, [cols]);
  const pick = (i: number) => { sc.current?.select(i); onPick(SKINS[i].id); };
  const rows = Math.ceil(SKINS.length / cols);
  return (
    <section ref={box} className="nb-showcase" aria-label="Vitrina de tapas" style={{ '--cols': cols, '--rows': rows } as CSSProperties}>
      <canvas ref={canvas} className="nb-showcase-3d" aria-hidden="true" />
      <div className="nb-showcase-grid" role="radiogroup" aria-label="Tapa de tu libreta">
        {SKINS.map((s, i) => (
          <button key={s.id} type="button" role="radio" aria-checked={current === s.id} className="nb-showcase-cell" onClick={() => pick(i)}
            onPointerEnter={() => sc.current?.hover(i)} onPointerLeave={() => sc.current?.hover(null)} onFocus={() => sc.current?.hover(i)} onBlur={() => sc.current?.hover(null)}>
            <span className="nb-showcase-name">{s.name}{current === s.id && <em>Elegida</em>}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
