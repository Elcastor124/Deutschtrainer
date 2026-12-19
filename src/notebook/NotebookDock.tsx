// El librito (3D, estilo anime) en la esquina inferior derecha y la libreta abierta ENCIMA de ese mismo libro.
// Clic (o Alt+L) → se carga la libreta (sin verse) → el libro se inclina, sube, se suelta el cinturón, la tapa gira sobre el lomo y
// pasan las hojas desde la tapa hasta la última página escrita; entonces aparece el editor sobre su página derecha.
// Cambiar de página = el libro pasa la hoja. Salir = al revés. Sin WebGL: libro plano y sin animación; con «reducir movimiento»,
// sin animación. Todo va en un portal a <body> para no quedar atrapado en las capas animadas de la página.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NotebookPanel, type Mode } from './NotebookPanel.tsx';
import { clampXf, openLayout } from './layout.ts';
import { TEX_H, TEX_W, drawCover } from './bookart.ts';
import { skinById, skinColors, type SkinId } from './skins.ts';
import type { BookScene, Rect, Xf } from './scene3d.ts';

type Phase = 'closed' | 'opening' | 'open' | 'closing';
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* privado */ } } };
/** Cómo dejó el alumno el libro abierto la última vez (mover, girar, escalar). */
function savedXf(): Xf {
  try { const v = JSON.parse(store.get('dt:nb:xf') ?? 'null'); if (v && [v.dx, v.dy, v.k, v.rot].every(Number.isFinite)) return { dx: v.dx, dy: v.dy, k: Math.max(0.55, Math.min(1.9, v.k)), rot: v.rot }; } catch { /* nada */ }
  return { dx: 0, dy: 0, k: 1, rot: 0 };
}
const vp = () => ({ w: document.documentElement.clientWidth || window.innerWidth, h: document.documentElement.clientHeight || window.innerHeight });

export interface NotebookDockProps { loginHref?: string; startOpen?: boolean }

export function NotebookDock({ loginHref, startOpen = false }: NotebookDockProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const flat = useRef<HTMLCanvasElement>(null);
  const scene = useRef<BookScene | null>(null);
  const [phase, setPhase] = useState<Phase>('closed');
  const [mode3d, setMode3d] = useState<'loading' | '3d' | 'flat'>('loading');
  const [dock, setDock] = useState<Rect | null>(null);
  const [skin, setSkin] = useState<SkinId>(() => skinById(store.get('dt:nb:skin')).id);
  const [mode, setMode] = useState<Mode>(() => (store.get('dt:nb:mode') === 'full' ? 'full' : 'desk'));
  const [xf, setXf] = useState<Xf>(savedXf);
  const xfRef = useRef(xf); xfRef.current = xf;
  const modeRef = useRef(mode); modeRef.current = mode;
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const sheet = () => { const v = vp(); return openLayout(v.w, v.h, modeRef.current).sheet; };
  /** El libro movido siempre queda a la vista en la ventana actual. */
  const fit = (x: Xf): Xf => { const v = vp(); return clampXf(x, openLayout(v.w, v.h, modeRef.current), v.w, v.h); };

  // Escena 3D bajo demanda (three.js no entra en el bundle inicial). Si falla (sin WebGL), libro plano.
  useEffect(() => {
    let live = true;
    import('./scene3d.ts').then(({ createBookScene }) => {
      if (!live || !canvas.current) return;
      // ?lento=8 alarga las animaciones (para revisarlas fotograma a fotograma); no cambia nada más.
      const slow = Number(new URLSearchParams(location.search).get('lento')) || 1;
      const s = createBookScene(canvas.current, { reduced: reduced(), slow });
      scene.current = s;
      s.setSkin(skinById(skin), skinColors(skinById(skin)));
      setDock(s.dockRect()); setMode3d('3d');
    }).catch(() => { if (live) setMode3d('flat'); });
    const onResize = () => {
      const s = scene.current; if (!s) return;
      s.resize();
      if (phaseRef.current === 'open') { const x = fit(xfRef.current); if (x !== xfRef.current) { xfRef.current = x; setXf(x); } s.place(sheet(), x); } else setDock(s.dockRect());
    };
    addEventListener('resize', onResize);
    return () => { live = false; removeEventListener('resize', onResize); scene.current?.dispose(); scene.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    store.set('dt:nb:skin', skin);
    const s = skinById(skin);
    scene.current?.setSkin(s, skinColors(s));
    const c = flat.current?.getContext('2d');
    if (c) drawCover(c, skinColors(s), s);
  }, [skin, mode3d, phase]);
  useEffect(() => { store.set('dt:nb:mode', mode); if (phaseRef.current === 'open') scene.current?.place(sheet(), xfRef.current); }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  /** El alumno mueve, gira o escala el libro: el 3D le sigue en el acto; se recuerda al soltar. */
  const onXf = useCallback((want: Xf, done: boolean) => {
    const next = fit(want);
    setXf(next); xfRef.current = next;
    scene.current?.place(sheet(), next);
    if (done) store.set('dt:nb:xf', JSON.stringify(next));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Otra parte de la página puede cambiar la tapa (p. ej. el selector de la vista previa): evento «dt:nb-skin».
  useEffect(() => {
    const on = (e: Event) => setSkin(skinById((e as CustomEvent<string>).detail).id);
    addEventListener('dt:nb-skin', on);
    return () => removeEventListener('dt:nb-skin', on);
  }, []);

  const openBook = useCallback(() => { if (phaseRef.current === 'closed') setPhase('opening'); }, []);
  /** La libreta ya sabe en qué página se abre: el libro pasa esas hojas y aterriza; después aparece el editor. */
  const onReady = useCallback(async ({ page }: { page: number }) => {
    const x = fit(xfRef.current); if (x !== xfRef.current) { xfRef.current = x; setXf(x); }
    await scene.current?.open(sheet(), reduced() ? 0 : page, x);
    setPhase('open');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onTurn = useCallback(async (dir: 1 | -1, snap: HTMLCanvasElement | null) => { await scene.current?.turn(dir, snap); }, []);
  const closeBook = useCallback(async () => {
    const sc = scene.current;
    setPhase('closing');
    if (sc) { await sc.close(); setDock(sc.dockRect()); }
    setPhase('closed');
  }, []);

  // Empieza o termina un examen: cambian las libretas que se pueden usar. Si el libro está abierto se cierra (lo escrito ya
  // queda en la cola de guardado) y al volver a abrirlo se carga la lista nueva.
  useEffect(() => {
    const on = () => { if (phaseRef.current === 'open') void closeBook(); };
    addEventListener('dt:exam', on);
    return () => removeEventListener('dt:exam', on);
  }, [closeBook]);
  useEffect(() => { if (startOpen && mode3d !== 'loading') openBook(); }, [mode3d]); // eslint-disable-line react-hooks/exhaustive-deps
  // Mandos externos (la vitrina de la vista previa): abrir, cerrar y cámara lenta.
  useEffect(() => {
    const onOpen = () => openBook();
    const onClose = () => { if (phaseRef.current === 'open') void closeBook(); };
    const onSlow = (e: Event) => scene.current?.setSlow(Number((e as CustomEvent<number>).detail) || 1);
    addEventListener('dt:nb-open', onOpen); addEventListener('dt:nb-close', onClose); addEventListener('dt:nb-slow', onSlow);
    return () => { removeEventListener('dt:nb-open', onOpen); removeEventListener('dt:nb-close', onClose); removeEventListener('dt:nb-slow', onSlow); };
  }, [openBook, closeBook]);
  // Atajo para abrir y cerrar: Alt+L.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.key.toLowerCase() !== 'l') return;
      e.preventDefault();
      if (phaseRef.current === 'closed') openBook(); else if (phaseRef.current === 'open') void closeBook();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [openBook, closeBook]);

  return createPortal(
    <>
      <canvas ref={canvas} className="nb-scene" aria-hidden="true" data-on={mode3d === '3d' || undefined} />
      {phase === 'closed' && mode3d !== 'loading' && (
        <button type="button" className={`nb-dock${mode3d === 'flat' ? ' is-flat' : ''}`} onClick={openBook}
          aria-label="Abrir tu libreta (Alt+L)" title="Tu libreta (Alt+L)"
          style={mode3d === '3d' && dock ? { left: dock.x, top: dock.y, width: dock.w, height: dock.h } : undefined}
          onPointerEnter={() => scene.current?.hover(true)} onPointerLeave={() => scene.current?.hover(false)}
          onFocus={() => scene.current?.hover(true)} onBlur={() => scene.current?.hover(false)}>
          {mode3d === 'flat' && <canvas ref={flat} width={TEX_W / 2} height={TEX_H / 2} aria-hidden="true" />}
          <span className="nb-dock-label">Libreta</span>
        </button>
      )}
      {phase !== 'closed' && (
        <NotebookPanel hidden={phase !== 'open'} onReady={onReady} onTurn={mode3d === '3d' && !reduced() ? onTurn : undefined} onClose={() => void closeBook()}
          loginHref={loginHref} mode={mode} onMode={setMode} skin={skin} onSkin={setSkin} xf={xf} onXf={onXf} />
      )}
    </>,
    document.body,
  );
}
