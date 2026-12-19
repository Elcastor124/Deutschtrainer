// Libretas de estudio: el editor que se coloca ENCIMA del librito 3D abierto (la hoja derecha), con pestañas para las 5 libretas,
// título y estado sobre el libro, y la barra de herramientas de lado a lado abajo. Se abre en la ÚLTIMA página escrita; al cambiar
// de página, el libro 3D pasa la hoja (onTurn). Montable dentro de la app (React) o en una página suelta. Ver docs/LIBRETAS.md.
import { createPortal } from 'react-dom';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { INK_COUNT, MAX_TITLE, emptyPage, type PageDoc, type Paper } from '../../shared/notebooks.ts';
import { decodePage, encodePage } from './codec.ts';
import { PageModel } from './model.ts';
import { readColors } from './render.ts';
import { openLayout, type Rect } from './layout.ts';
import { NO_XF, type BookXf as Xf } from './layout.ts';
import { SaveQueue, type QueueEvent, type SyncStatus } from './sync.ts';
import { PageCanvas, PageView, type Tool } from './PageCanvas.tsx';
import { Icon, type IconName } from './icons.tsx';
import { SKINS, type SkinId } from './skins.ts';
import * as api from './api.ts';
import { setExamFlush, trackExamFlush } from './exam-bus.ts';
import './notebook.css';

const INK_NAMES = ['grafito', 'azul', 'rojo', 'verde', 'oro', 'violeta', 'naranja', 'sepia', 'gris', 'turquesa'];
const PAPER_NAMES: Record<Paper, string> = { plain: 'Liso', grid: 'Cuadriculado', lined: 'Rayado' };
const TOOLS: { id: Tool; icon: IconName; name: string; key: string }[] = [
  { id: 'pen', icon: 'pen', name: 'Pincel', key: 'P' },
  { id: 'marker', icon: 'marker', name: 'Subrayar', key: 'M' },
  { id: 'eraser', icon: 'eraser', name: 'Goma', key: 'E' },
  { id: 'text', icon: 'text', name: 'Texto', key: 'T' },
  { id: 'mind', icon: 'mindmap', name: 'Mapa mental', key: 'K' },
];
const STATUS: Record<SyncStatus, string> = { saved: 'Guardado', saving: 'Guardando…', offline: 'Sin conexión · se guardará al volver', error: 'Revisa el aviso' };
const kindName = (k: 'study' | 'exam') => (k === 'study' ? 'estudio' : 'examen');
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* privado */ } } };
const viewport = () => ({ w: document.documentElement.clientWidth || window.innerWidth, h: document.documentElement.clientHeight || window.innerHeight });
/** Índice de la página escrita más recientemente (la libreta se abre por ahí). */
export const lastWritten = (pages: { at: number }[]) => pages.reduce((best, p, k) => (p.at > (pages[best]?.at ?? -1) ? k : best), 0);

interface PageRef { id: string; rev: number; local?: boolean }
interface Banner { tone: 'warn' | 'info'; text: string }
interface Confirm { text: string; yes: string; run: () => void }
export type Mode = 'desk' | 'full';

export interface NotebookPanelProps {
  onClose: () => void; initialSlot?: number; loginHref?: string;
  /** Mientras el libro 3D anima, el editor ya existe (cargando) pero no se ve. */
  hidden?: boolean;
  /** Listo para abrir: en qué página (índice) se abrirá. El libro 3D pasa ese número de hojas. */
  onReady?: (info: { page: number }) => void;
  /** Pasar hoja en 3D (con la foto de la página actual al ir hacia delante). */
  onTurn?: (dir: 1 | -1, snapshot: HTMLCanvasElement | null) => Promise<void>;
  mode: Mode; onMode: (m: Mode) => void;
  skin?: SkinId; onSkin?: (id: SkinId) => void;
  /** Colocación del libro abierto (mover, girar, escalar); `done` = al soltar. */
  xf?: Xf; onXf?: (xf: Xf, done: boolean) => void;
}

export function NotebookPanel({ onClose, initialSlot, loginHref = '/entrar', hidden = false, onReady, onTurn, mode, onMode, skin, onSkin, xf = NO_XF, onXf }: NotebookPanelProps) {
  const [phase, setPhase] = useState<'loading' | 'login' | 'error' | 'ready'>('loading');
  const [fatal, setFatal] = useState('');
  const [list, setList] = useState<api.NotebookList | null>(null);
  const [slot, setSlot] = useState(-1);
  const [pages, setPages] = useState<PageRef[]>([]);
  const [pageIdx, setPageIdx] = useState(0);
  const [model, setModel] = useState<PageModel | null>(null);
  const [leftDoc, setLeftDoc] = useState<PageDoc | null>(null);
  const [ver, setVer] = useState(0);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(2);
  const [textSize, setTextSize] = useState<1 | 2>(1);
  const [status, setStatus] = useState<SyncStatus>('saved');
  const [banner, setBanner] = useState<Banner | null>(null);
  const [conflict, setConflict] = useState<{ slot: number; pageId: string } | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [title, setTitleText] = useState('');
  const [turning, setTurning] = useState(false);
  const [selNode, setSelNode] = useState<number | null>(null);
  const [vp, setVp] = useState(viewport);
  const queue = useRef<SaveQueue | null>(null);
  const current = useRef<{ slot: number; pageId: string; model: PageModel } | null>(null);
  const sheetCanvas = useRef<HTMLCanvasElement | null>(null);
  const leftCanvas = useRef<HTMLCanvasElement | null>(null);
  /** Páginas ya abiertas en esta visita (con su deshacer): volver a ellas es instantáneo y la izquierda nunca va por detrás. */
  const opened = useRef(new Map<string, PageModel>());
  const readySent = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const colors = useMemo(() => readColors(), []);
  const L = openLayout(vp.w, vp.h, mode);

  const nb = list && slot >= 0 ? list.notebooks[slot] : null;
  const open = nb && !nb.locked ? nb : null;
  const page = pages[pageIdx];
  const ready = (pageNo: number) => { if (!readySent.current) { readySent.current = true; onReady?.({ page: pageNo }); } };

  useEffect(() => { const on = () => setVp(viewport()); addEventListener('resize', on); return () => removeEventListener('resize', on); }, []);

  // ── cargar la lista y crear la cola (una por cuenta: `owner`) ──
  useEffect(() => {
    let live = true;
    api.listNotebooks().then((l) => {
      if (!live) return;
      const q = new SaveQueue({ storage: localStorage, owner: l.owner });
      queue.current = q;
      setList(l); setPhase('ready');
      const first = initialSlot !== undefined && !l.notebooks[initialSlot]?.locked ? initialSlot : l.notebooks.findIndex((n) => !n.locked);
      setSlot(first);
      if (first < 0) ready(0);
      void q.flushNow(); // lo que quedó pendiente de otra visita (sin conexión, recarga…)
    }).catch((e: api.ApiError) => {
      if (!live) return;
      if (e.status === 401) setPhase('login'); else { setFatal(e.message); setPhase('error'); }
      ready(0);
    });
    return () => {
      live = false; const q = queue.current;
      // Al desmontarse, el fin del examen (si lo hay) espera también a este último envío.
      if (q) trackExamFlush(q.flushNow().finally(() => q.dispose()));
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Mientras está montada, el examen puede pedirle «envía ya lo pendiente» antes de avisar del fin (exam-bus.ts).
  useEffect(() => setExamFlush(() => queue.current?.flushNow()), []);

  // ── eventos de la cola ──
  useEffect(() => {
    const q = queue.current; if (!q) return;
    setStatus(q.status);
    return q.on((e: QueueEvent) => {
      if (e.type === 'status') setStatus(e.status);
      else if (e.type === 'saved') {
        // Una página guardada que aquí no estaba (p. ej. pendiente de otra visita y enviada al abrir): se añade en su sitio.
        const nbMeta = e.notebook && typeof e.notebook === 'object' ? e.notebook as api.OpenNotebook : null;
        setPages((ps) => {
          if (e.slot !== current.current?.slot) return ps;
          if (ps.some((p) => p.id === e.pageId)) return ps.map((p) => (p.id === e.pageId ? { ...p, rev: e.rev, local: false } : p));
          if (!nbMeta) return ps;
          const server = nbMeta.pages.map((p) => ({ id: p.id, rev: p.rev }));
          return [...server, ...ps.filter((p) => p.local && !server.some((x) => x.id === p.id))];
        });
        if (e.notebook && typeof e.notebook === 'object') setList((l) => (l ? { ...l, usage: e.usage ?? l.usage, notebooks: l.notebooks.map((n) => (n.slot === e.slot ? e.notebook as api.OpenNotebook : n)) } : l));
      } else if (e.type === 'conflict') setConflict({ slot: e.slot, pageId: e.pageId });
      else if (e.type === 'reload') {
        const c = current.current;
        if (c && c.slot === e.slot && c.pageId === e.pageId) {
          void (e.current ? decodePage(e.current.data) : Promise.resolve(emptyPage())).then((d) => { c.model.replace(d); setVer((v) => v + 1); }).catch(() => setBanner({ tone: 'warn', text: 'No se pudo leer la versión del servidor.' }));
        }
      } else if (e.type === 'limit') setBanner({ tone: 'warn', text: e.error });
      else if (e.type === 'locked') setBanner({ tone: 'warn', text: `${e.error} Lo que escribiste sigue guardado en este navegador.` });
      else if (e.type === 'auth') setPhase('login');
    });
  }, [phase]);

  // ── al cerrar sesión en otra parte de la web: se borra lo local de esta cuenta ──
  useEffect(() => {
    const onAccount = () => { if (!store.get('dt:student-session')) { queue.current?.purge(); setPhase('login'); } };
    const onOnline = () => { void queue.current?.flushNow(); };
    const onHide = () => { if (document.visibilityState === 'hidden') void queue.current?.flushNow(); };
    addEventListener('dt:account', onAccount); addEventListener('online', onOnline); document.addEventListener('visibilitychange', onHide);
    return () => { removeEventListener('dt:account', onAccount); removeEventListener('online', onOnline); document.removeEventListener('visibilitychange', onHide); };
  }, []);

  // ── al cambiar de libreta: sus páginas (o una nueva en blanco), abierta por la última escrita ──
  useEffect(() => {
    if (!open) return;
    setTitleText(open.title);
    const refs: PageRef[] = open.pages.map((p) => ({ id: p.id, rev: p.rev }));
    if (!refs.length) refs.push({ id: api.newPageId(), rev: 0, local: true });
    const k = open.pages.length ? lastWritten(open.pages) : 0;
    setPages(refs); setPageIdx(k);
    ready(k);
  }, [slot, list === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── al cambiar de página: lo pendiente en local, o lo del servidor, o una página en blanco ──
  useEffect(() => {
    if (!open || !page || !queue.current) return;
    let live = true;
    const q = queue.current, id = page.id, s = slot;
    const docOf = (ref: PageRef, paper: Paper): Promise<PageDoc> => {
      const known = opened.current.get(`${s}:${ref.id}`); if (known) return Promise.resolve(known.toDoc());
      const pending = q.pendingFor(s, ref.id);
      return pending ? decodePage(pending.data) : ref.local ? Promise.resolve(emptyPage(paper)) : api.getPage(s, ref.id).then((p) => decodePage(p.data));
    };
    // La página de la izquierda (la anterior), solo para verla: mismo papel y mismo pintado que la derecha.
    const prev = pages[pageIdx - 1];
    setLeftDoc(null);
    if (prev) docOf(prev, 'lined').then((d) => { if (live) setLeftDoc(d); }).catch(() => { if (live) setLeftDoc(emptyPage('lined')); });
    const known = opened.current.get(`${s}:${id}`);
    const load = known ? Promise.resolve(null) : docOf(page, (current.current?.model.paper) ?? 'lined');
    load.then((doc) => {
      if (!live) return;
      const m = known ?? new PageModel(doc!);
      opened.current.set(`${s}:${id}`, m);
      current.current = { slot: s, pageId: id, model: m };
      setModel(m); setVer((v) => v + 1);
    }).catch((e: Error & { status?: number }) => {
      if (!live) return;
      if (e.status === 404) { const m = new PageModel(emptyPage('lined')); opened.current.set(`${s}:${id}`, m); current.current = { slot: s, pageId: id, model: m }; setModel(m); return; }
      setBanner({ tone: 'warn', text: e.message });
    });
    return () => { live = false; };
  }, [slot, page?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** La página cambió: autoguardado (la cola espera 1,5 s desde el último cambio). */
  const changed = useCallback(() => {
    const c = current.current, q = queue.current; if (!c || !q) return;
    setVer((v) => v + 1);
    const ref = pages.find((p) => p.id === c.pageId);
    const k = pages.findIndex((p) => p.id === c.pageId);
    const after = ref?.local && k > 0 ? pages[k - 1].id : undefined;
    const m = c.model;
    q.schedule(c.slot, c.pageId, q.rev(c.slot, c.pageId) ?? ref?.rev ?? 0, () => encodePage(m.toDoc()), after);
  }, [pages]);

  /** Pasar hoja en 3D (si hay libro) y luego mostrar la otra página. */
  async function turnTo(k: number, next?: PageRef[]) {
    if (turning) return;
    void queue.current?.flushNow();
    const dir = k > pageIdx ? 1 : -1;
    setBanner(null);
    if (onTurn) { setTurning(true); await onTurn(dir, dir > 0 ? sheetCanvas.current : leftCanvas.current); }
    if (next) setPages(next);
    setPageIdx(k); setTurning(false);
  }
  function goPage(k: number) { if (k >= 0 && k < pages.length && k !== pageIdx) void turnTo(k); }
  function addPage() {
    if (!list || pages.length >= list.maxPages) { setBanner({ tone: 'info', text: `Una libreta tiene como mucho ${list?.maxPages ?? 30} páginas.` }); return; }
    const ref: PageRef = { id: api.newPageId(), rev: 0, local: true };
    void turnTo(pageIdx + 1, [...pages.slice(0, pageIdx + 1), ref, ...pages.slice(pageIdx + 1)]);
  }
  function removePage() {
    const p = page; if (!p) return;
    setConfirm({
      text: `¿Borrar la página ${pageIdx + 1}? No se puede deshacer.`, yes: 'Borrar página',
      run: async () => {
        queue.current?.forget(slot, p.id); opened.current.delete(`${slot}:${p.id}`);
        try { if (!p.local) { const r = await api.deletePage(slot, p.id); setList((l) => (l ? { ...l, notebooks: l.notebooks.map((n) => (n.slot === slot ? r.notebook : n)) } : l)); } }
        catch (e) { setBanner({ tone: 'warn', text: (e as Error).message }); return; }
        const rest = pages.filter((x) => x.id !== p.id);
        if (!rest.length) rest.push({ id: api.newPageId(), rev: 0, local: true });
        setPages(rest); setPageIdx(Math.min(pageIdx, rest.length - 1));
      },
    });
  }
  function wipe(kind: 'clear' | 'delete') {
    setConfirm({
      text: kind === 'clear' ? '¿Vaciar esta libreta? Se borran todas sus páginas de verdad (también del servidor). No se puede deshacer.'
        : '¿Eliminar esta libreta? Se borran sus páginas y su título de verdad. No se puede deshacer.',
      yes: kind === 'clear' ? 'Vaciar libreta' : 'Eliminar libreta',
      run: async () => {
        for (const p of pages) { queue.current?.forget(slot, p.id); opened.current.delete(`${slot}:${p.id}`); }
        try {
          const r = kind === 'clear' ? await api.clearNotebook(slot) : await api.deleteNotebook(slot);
          setList((l) => (l ? { ...l, notebooks: l.notebooks.map((n) => (n.slot === slot ? r.notebook : n)) } : l));
          setTitleText(r.notebook.title);
          setPages([{ id: api.newPageId(), rev: 0, local: true }]); setPageIdx(0);
        } catch (e) { setBanner({ tone: 'warn', text: (e as Error).message }); }
      },
    });
  }
  async function saveTitle() {
    if (!open || title.trim() === open.title) return;
    try { const r = await api.setTitle(slot, title); setList((l) => (l ? { ...l, notebooks: l.notebooks.map((n) => (n.slot === slot ? r.notebook : n)) } : l)); setTitleText(r.notebook.title); }
    catch (e) { setBanner({ tone: 'warn', text: (e as Error).message }); }
  }
  function pickNotebook(n: api.NotebookInfo) {
    if (n.locked) { setBanner({ tone: 'info', text: n.reason === 'exam-only' ? 'Esta libreta solo se abre durante un examen.' : 'Durante el examen solo puedes usar las libretas de examen.' }); return; }
    if (n.slot === slot) return;
    void queue.current?.flushNow();
    setBanner(null); setSlot(n.slot);
  }
  async function close() { await queue.current?.flushNow(); onClose(); }
  /** Color: el de la herramienta y, en el mapa mental, también el del nodo elegido. */
  function pickColor(c: number) {
    setColor(c);
    if (tool === 'mind' && selNode !== null && model?.node(selNode)) { model.updateNode(selNode, { c }); changed(); }
  }
  useEffect(() => { setSelNode(null); }, [page?.id, tool]);
  const undo = () => { if (model?.undo()) changed(); };
  const redo = () => { if (model?.redo()) changed(); };
  const setPaper = (p: Paper) => { if (model) { model.setPaper(p); changed(); } };

  // ── teclado (solo con el foco dentro de la libreta: no interfiere con la presentación) ──
  function keys(e: RKeyboardEvent<HTMLElement>) {
    const t = e.target as HTMLElement;
    const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT';
    const mod = e.ctrlKey || e.metaKey;
    let done = true;
    if (e.key === 'Escape' && !typing) { if (confirm) setConfirm(null); else if (conflict) done = false; else void close(); }
    else if (mod && !typing && e.key.toLowerCase() === 'z') { if (e.shiftKey) redo(); else undo(); }
    else if (mod && !typing && e.key.toLowerCase() === 'y') redo();
    else if (!typing && e.key === 'PageDown') goPage(pageIdx + 1);
    else if (!typing && e.key === 'PageUp') goPage(pageIdx - 1);
    else if (!typing && !mod && !e.altKey && TOOLS.some((x) => x.key === e.key.toUpperCase())) setTool(TOOLS.find((x) => x.key === e.key.toUpperCase())!.id);
    else done = false;
    if (done) e.preventDefault();
    // Ninguna tecla sale de la libreta: escribir aquí no debe pasar diapositivas ni disparar atajos de la página de debajo
    // (las presentaciones usan flechas, espacio, D, P, N…).
    e.stopPropagation();
  }
  useEffect(() => { if (!hidden) (root.current?.querySelector('.nb-canvas') as HTMLElement | null)?.focus(); }, [phase, hidden, model]);
  // Con la libreta abierta, la página de debajo no recibe teclas: si una tecla no va a la libreta (el foco se quedó en la
  // página), se detiene antes de llegar a nadie (fase de captura en window) y el foco vuelve a la libreta. Así no pasan
  // diapositivas ni se abren los atajos de las presentaciones (D, P, N, flechas, espacio…) mientras se escribe.
  useEffect(() => {
    if (hidden) return;
    const guard = (e: KeyboardEvent) => {
      const el = root.current;
      if (!el || (e.target instanceof Node && el.contains(e.target))) return;
      e.stopPropagation();
      if (e.type === 'keydown') {
        if (e.key !== 'Tab') e.preventDefault();
        (el.querySelector('.nb-canvas') as HTMLElement | null)?.focus();
      }
    };
    for (const t of ['keydown', 'keyup', 'keypress'] as const) addEventListener(t, guard, true);
    return () => { for (const t of ['keydown', 'keyup', 'keypress'] as const) removeEventListener(t, guard, true); };
  }, [hidden]);

  const pageLabel = open && page ? `Página ${pageIdx + 1} de ${pages.length} de la libreta ${slot + 1}${open.title ? ` «${open.title}»` : ''}. ${model ? `${model.ops.length} elementos.` : 'Cargando.'} Dibuja con el ratón, el lápiz o el dedo; Intro añade un texto.` : 'Libreta';
  const tools = phase === 'ready' && !!open && !!model;
  const S: Rect = L.sheet, B: Rect = L.book;
  const at = (r: Rect): CSSProperties => ({ left: r.x, top: r.y, width: r.w, height: r.h });
  // Centro del libro (sin mover): ahí gira y escala, igual que el modelo 3D.
  const cx = S.x + 58.5 * L.s, cy = S.y + S.h / 2;
  const xfStyle: CSSProperties = { transformOrigin: `${cx}px ${cy}px`, transform: `translate(${xf.dx}px, ${xf.dy}px) rotate(${xf.rot}rad) scale(${xf.k})` };
  const moved = xf.dx !== 0 || xf.dy !== 0 || xf.k !== 1 || xf.rot !== 0;

  /** Arrastrar el libro (por su borde), girarlo o escalarlo con los simbolitos. Todo en coordenadas de pantalla. */
  function grab(kind: 'move' | 'rotate' | 'scale') {
    return (e: RPointerEvent<HTMLElement>) => {
      if (!onXf || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault(); e.stopPropagation();
      const el = e.currentTarget; el.setPointerCapture(e.pointerId);
      const x0 = e.clientX, y0 = e.clientY, start = xf;
      const C = { x: cx + start.dx, y: cy + start.dy };
      const a0 = Math.atan2(y0 - C.y, x0 - C.x), d0 = Math.max(10, Math.hypot(x0 - C.x, y0 - C.y));
      let last = start;
      const onMove = (ev: PointerEvent) => {
        let next = start;
        if (kind === 'move') {
          const dx = start.dx + ev.clientX - x0, dy = start.dy + ev.clientY - y0;
          next = { ...start, dx: Math.max(40 - cx, Math.min(vp.w - 40 - cx, dx)), dy: Math.max(40 - cy, Math.min(vp.h - 110 - cy, dy)) };
        } else if (kind === 'rotate') {
          let rot = start.rot + Math.atan2(ev.clientY - C.y, ev.clientX - C.x) - a0;
          rot = Math.atan2(Math.sin(rot), Math.cos(rot));
          for (const snap of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) if (Math.abs(rot - snap) < 0.07) rot = snap; // se «engancha» al derecho
          next = { ...start, rot };
        } else {
          next = { ...start, k: Math.max(0.55, Math.min(1.9, start.k * Math.hypot(ev.clientX - C.x, ev.clientY - C.y) / d0)) };
        }
        last = next; onXf(next, false);
      };
      const onUp = () => { el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerup', onUp); el.removeEventListener('pointercancel', onUp); onXf(last, true); };
      el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
    };
  }
  function nudge(e: RKeyboardEvent<HTMLElement>, kind: 'move' | 'rotate' | 'scale') {
    if (!onXf) return;
    const step = e.shiftKey ? 4 : 1, k = e.key;
    let next: Xf | null = null;
    if (kind === 'move' && k.startsWith('Arrow')) next = { ...xf, dx: xf.dx + (k === 'ArrowLeft' ? -10 : k === 'ArrowRight' ? 10 : 0) * step, dy: xf.dy + (k === 'ArrowUp' ? -10 : k === 'ArrowDown' ? 10 : 0) * step };
    if (kind === 'rotate' && (k === 'ArrowLeft' || k === 'ArrowRight')) next = { ...xf, rot: xf.rot + (k === 'ArrowRight' ? 0.05 : -0.05) * step };
    if (kind === 'scale' && (k === 'ArrowUp' || k === 'ArrowDown' || k === '+' || k === '-')) next = { ...xf, k: Math.max(0.55, Math.min(1.9, xf.k + (k === 'ArrowUp' || k === '+' ? 0.05 : -0.05) * step)) };
    if (next) { e.preventDefault(); e.stopPropagation(); onXf(next, true); }
  }
  const inv = 1 / xf.k; // los simbolitos no cambian de tamaño al escalar el libro

  // Portal a <body>: fuera de las capas animadas de la página (un `position: fixed` dentro de un `transform` quedaría atrapado).
  // La capa no captura el puntero: solo la hoja, las pestañas y la barra; el resto de la pantalla sigue siendo usable.
  return createPortal(
    <div ref={root} className="dt-nb" data-mode={mode} data-skin={skin ?? 'cuero'} data-hidden={hidden || undefined} onKeyDown={keys}>
      <div className="nb-xf" style={xfStyle}>
      {onXf && <div className="nb-grab" style={{ left: B.x - 14, top: B.y - 14, width: B.w + 28, height: B.h + 28 }} onPointerDown={grab('move')} title="Arrastra para mover el libro" aria-hidden="true" />}
      {onXf && (
        <div className="nb-handles" aria-label="Colocar el libro" role="group">
          <button type="button" className="nb-handle is-move" style={{ left: B.x - 22, top: B.y + B.h / 2, transform: `translate(-50%, -50%) scale(${inv})` }} onPointerDown={grab('move')} onKeyDown={(e) => nudge(e, 'move')} aria-label="Mover el libro (arrastra o usa las flechas)" title="Mover"><Icon name="move" size={16} /></button>
          <button type="button" className="nb-handle is-rot" style={{ left: B.x - 22, top: B.y + 16, transform: `translate(-50%, -50%) scale(${inv})` }} onPointerDown={grab('rotate')} onKeyDown={(e) => nudge(e, 'rotate')} aria-label="Girar el libro (arrastra o flechas izquierda y derecha)" title="Girar"><Icon name="rotate" size={16} /></button>
          <button type="button" className="nb-handle is-scale" style={{ left: B.x - 22, top: B.y + B.h - 16, transform: `translate(-50%, -50%) scale(${inv})` }} onPointerDown={grab('scale')} onKeyDown={(e) => nudge(e, 'scale')} aria-label="Cambiar el tamaño del libro (arrastra o flechas arriba y abajo)" title="Tamaño"><Icon name="scale" size={16} /></button>
          {moved && <button type="button" className="nb-handle is-reset" style={{ left: B.x - 22, top: B.y + 56, transform: `translate(-50%, -50%) scale(${inv})` }} onClick={() => onXf(NO_XF, true)} aria-label="Volver a colocar el libro como estaba" title="Como estaba"><Icon name="reset" size={16} /></button>}
        </div>
      )}
      <section className="nb-book" role="dialog" aria-modal="false" aria-label="Tu libreta" style={at(B)}>
        <div className="nb-headline" style={{ left: 0, top: -46, width: Math.max(220, B.w - 200) }}>
          {open ? (
            <input className="nb-title" value={title} maxLength={MAX_TITLE} placeholder={`Libreta ${slot + 1} · ${kindName(open.kind)}`} aria-label="Título de la libreta"
              onChange={(e) => setTitleText(e.target.value)} onBlur={() => void saveTitle()} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          ) : <span className="nb-title is-empty">Libretas</span>}
          <span className={`nb-status s-${status}`} role="status" aria-live="polite"><i aria-hidden="true" />{STATUS[status]}</span>
        </div>
        <nav className="nb-tabs" aria-label="Tus libretas" style={{ right: 10, top: -30 }}>
          {list?.notebooks.map((n) => {
            const name = n.locked ? `Libreta ${n.slot + 1}, bloqueada: ${n.reason === 'exam-only' ? 'solo en exámenes' : 'no se usa durante el examen'}` : `Libreta ${n.slot + 1} (${kindName(n.kind)})${n.title ? `: ${n.title}` : ''}`;
            if (list.exam.active && n.kind === 'study') return null; // en un examen, las de estudio ni se ven
            return (
              <button key={n.slot} type="button" className={`nb-tab k-${n.kind}${n.locked ? ' is-locked' : ''}`} aria-pressed={n.slot === slot} aria-label={name} title={name} onClick={() => pickNotebook(n)}>
                <span className="nb-tab-n">{n.slot + 1}</span>
                {n.locked && <Icon name="lock" size={12} />}
              </button>
            );
          })}
        </nav>
      </section>

      {tools && !turning ? (
        <PageCanvas model={model} ver={ver} colors={colors} rect={S} zoom={xf.k} xf={xf} pivot={{ x: cx, y: cy }} tool={tool} color={color} size={size} textSize={textSize}
          allowPaste={list?.exam.allowPaste !== false} label={pageLabel} onChange={changed} onNotice={(text) => setBanner({ tone: 'info', text })}
          canvasRef={(c) => { sheetCanvas.current = c; }} selected={selNode} onSelect={setSelNode} />
      ) : !turning && (
        <div className="nb-sheet is-msg" style={at(S)}>
          {phase === 'loading' && <p className="nb-msg" role="status">Abriendo tus libretas…</p>}
          {phase === 'login' && <p className="nb-msg">Para usar tus libretas tienes que <a href={loginHref}>iniciar sesión</a>.</p>}
          {phase === 'error' && <p className="nb-msg" role="alert">{fatal}</p>}
          {phase === 'ready' && !open && <p className="nb-msg">{list?.exam.active ? 'Elige una libreta de examen.' : 'Elige una libreta.'}</p>}
          {phase === 'ready' && open && <p className="nb-msg" role="status">Abriendo la página…</p>}
        </div>
      )}

      {tools && !turning && pageIdx > 0 && leftDoc && (
        <PageView doc={leftDoc} colors={colors} rect={L.left} zoom={xf.k} label={`Página ${pageIdx}: volver a ella`} onOpen={() => goPage(pageIdx - 1)}
          canvasRef={(c) => { leftCanvas.current = c; }} />
      )}

      {banner && (
        <div className={`nb-banner t-${banner.tone}`} role={banner.tone === 'warn' ? 'alert' : 'status'} style={{ left: S.x + 8, width: S.w - 16, top: S.y + S.h - 90 }}>
          <p>{banner.text}</p>
          <button type="button" className="nb-btn" onClick={() => setBanner(null)} aria-label="Cerrar aviso"><Icon name="close" size={14} /></button>
        </div>
      )}
      </div>
      {conflict && (
        <div className="nb-dialog" role="alertdialog" aria-labelledby="nb-conflict-t" aria-describedby="nb-conflict-d">
          <div className="nb-dialog-box">
            <h3 id="nb-conflict-t">Esta página cambió en otro sitio</h3>
            <p id="nb-conflict-d">Se editó en otra pestaña o en otro dispositivo mientras escribías aquí. ¿Qué versión quieres conservar? La otra se perderá.</p>
            <div className="nb-dialog-actions">
              <button type="button" className="nb-cta" onClick={() => { const c = conflict; setConflict(null); void queue.current?.resolve(c.slot, c.pageId, 'server'); }}>Conservar la del servidor</button>
              <button type="button" className="nb-cta is-alt" onClick={() => { const c = conflict; setConflict(null); void queue.current?.resolve(c.slot, c.pageId, 'mine'); }}>Conservar la mía</button>
            </div>
          </div>
        </div>
      )}
      {confirm && (
        <div className="nb-dialog" role="alertdialog" aria-labelledby="nb-confirm-t">
          <div className="nb-dialog-box">
            <h3 id="nb-confirm-t">{confirm.text}</h3>
            <div className="nb-dialog-actions">
              <button type="button" className="nb-cta is-danger" autoFocus onClick={() => { const c = confirm; setConfirm(null); c.run(); }}>{confirm.yes}</button>
              <button type="button" className="nb-cta is-alt" onClick={() => setConfirm(null)}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      <div className="nb-bar" role="toolbar" aria-label="Herramientas de la libreta">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tool === t.id} className="nb-key" onClick={() => setTool(t.id)} disabled={!tools} aria-label={`${t.name} (${t.key})`} title={`${t.name} (${t.key})`}>
            <Icon name={t.icon} /><span>{t.name}</span>
          </button>
        ))}
        <i className="nb-sep" aria-hidden="true" />
        <div className="nb-group nb-inks" role="group" aria-label="Color">
          {Array.from({ length: INK_COUNT }, (_, c) => (
            <button key={c} type="button" aria-pressed={color === c} className="nb-ink" disabled={!tools} style={{ '--ink': `var(--dt-nb-ink-${c})` } as CSSProperties} onClick={() => pickColor(c)} aria-label={`Tinta ${INK_NAMES[c]}`} title={INK_NAMES[c]} />
          ))}
        </div>
        <div className="nb-group" role="group" aria-label={tool === 'text' ? 'Tamaño del texto' : 'Grosor'}>
          {tool === 'text'
            ? ([1, 2] as const).map((z) => <button key={z} type="button" aria-pressed={textSize === z} className="nb-key is-sq" disabled={!tools} onClick={() => setTextSize(z)} aria-label={z === 1 ? 'Texto normal' : 'Texto grande'}><b>{z === 1 ? 'a' : 'A'}</b></button>)
            : [1, 2, 3].map((w) => <button key={w} type="button" aria-pressed={size === w} className="nb-key is-sq nb-size" disabled={!tools} onClick={() => setSize(w)} aria-label={['Fino', 'Medio', 'Grueso'][w - 1]}><i style={{ '--w': `${w * 3}px` } as CSSProperties} aria-hidden="true" /></button>)}
        </div>
        <i className="nb-sep" aria-hidden="true" />
        <button type="button" className="nb-key is-sq" onClick={undo} disabled={!model?.canUndo} aria-label="Deshacer (Ctrl+Z)" title="Deshacer (Ctrl+Z)"><Icon name="undo" /></button>
        <button type="button" className="nb-key is-sq" onClick={redo} disabled={!model?.canRedo} aria-label="Rehacer (Ctrl+Y)" title="Rehacer (Ctrl+Y)"><Icon name="redo" /></button>
        <i className="nb-sep" aria-hidden="true" />
        <div className="nb-group nb-pages" role="group" aria-label="Páginas">
          <button type="button" className="nb-key is-sq" onClick={() => goPage(pageIdx - 1)} disabled={!open || pageIdx === 0 || turning} aria-label="Página anterior (RePág)"><Icon name="prev" /></button>
          <span className="nb-pageno" aria-live="polite">{open ? `${pageIdx + 1} / ${pages.length}` : '–'}</span>
          <button type="button" className="nb-key is-sq" onClick={() => goPage(pageIdx + 1)} disabled={!open || pageIdx >= pages.length - 1 || turning} aria-label="Página siguiente (AvPág)"><Icon name="next" /></button>
          <button type="button" className="nb-key is-sq" onClick={addPage} disabled={!open || turning} aria-label="Añadir una página después de esta" title="Añadir página"><Icon name="plus" /></button>
        </div>
        <i className="nb-sep" aria-hidden="true" />
        <details className="nb-more">
          <summary className="nb-key" aria-label="Más opciones de la libreta"><Icon name="more" /><span>Más</span></summary>
          <div className="nb-menu">
            <label className="nb-menu-row">Papel
              <select value={model?.paper ?? 'lined'} disabled={!tools} onChange={(e) => setPaper(e.target.value as Paper)} aria-label="Papel de esta página">
                {(Object.keys(PAPER_NAMES) as Paper[]).map((p) => <option key={p} value={p}>{PAPER_NAMES[p]}</option>)}
              </select>
            </label>
            {onSkin && (
              <label className="nb-menu-row">Tapa
                <select value={skin} onChange={(e) => onSkin(e.target.value as SkinId)} aria-label="Tapa del cuaderno">
                  {SKINS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                </select>
              </label>
            )}
            <button type="button" onClick={() => onMode(mode === 'desk' ? 'full' : 'desk')}>{mode === 'desk' ? 'Libro más grande' : 'Libro en la esquina'}</button>
            <button type="button" onClick={removePage} disabled={!open}>Borrar esta página…</button>
            <button type="button" onClick={() => wipe('clear')} disabled={!open}>Vaciar libreta…</button>
            <button type="button" onClick={() => wipe('delete')} disabled={!open}>Eliminar libreta…</button>
          </div>
        </details>
        <button type="button" className="nb-key is-exit" onClick={() => void close()} aria-label="Salir de la libreta (Esc)" title="Salir (Esc)"><Icon name="close" /><span>Salir</span></button>
      </div>
    </div>,
    document.body,
  );
}
