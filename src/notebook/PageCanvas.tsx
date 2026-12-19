// Hoja editable: se superpone exactamente a la página derecha del librito 3D abierto (estilo anime, trazo liso).
// Entrada con Pointer Events (ratón, lápiz con presión, dedo), rechazo de palma cuando hay lápiz y sin desplazar la página al dibujar.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { DOC_LIMITS, PAGE_H, PAGE_W, cleanNoteText, type MindOp, type PageDoc, type TextOp } from '../../shared/notebooks.ts';
import { PageModel, opBounds, type DrawTool } from './model.ts';
import { buildLayers, compose, makeLayers, strokeSeg, type Colors, type Layers } from './render.ts';
import { LINE_H } from './font.ts';
import { toBook, type BookXf, type Rect } from './layout.ts';

export type Tool = DrawTool | 'text' | 'mind';
interface TextEdit { x: number; y: number; id?: number; value: string; node?: boolean }
export interface CanvasProps {
  model: PageModel; ver: number; colors: Colors; rect: Rect;
  /** Escala con que se ve el libro (el lienzo se pinta a esa resolución para que no se vea borroso). */
  zoom?: number;
  /** Transformación del libro y su pivote (coordenadas del panel): con ellos el puntero se lleva a la página sin offsetX. */
  xf?: BookXf; pivot?: { x: number; y: number };
  tool: Tool; color: number; size: number; textSize: 1 | 2; allowPaste: boolean; label: string;
  onChange: () => void; onNotice: (text: string) => void;
  /** El lienzo visible (para la foto de la hoja al pasar página en 3D). */
  canvasRef?: (c: HTMLCanvasElement | null) => void;
  /** Mapa mental: nodo seleccionado (los colores de la barra lo recolorean). */
  selected?: number | null; onSelect?: (id: number | null) => void;
}

export function PageCanvas({ model, ver, colors, rect, zoom = 1, xf, pivot, tool, color, size, textSize, allowPaste, label, onChange, onNotice, canvasRef, selected = null, onSelect }: CanvasProps) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const layers = useRef<Layers | null>(null);
  const pointer = useRef<number | null>(null);
  const last = useRef<[number, number] | null>(null);
  const lastPen = useRef(0);
  const frame = useRef(0);
  const [edit, setEdit] = useState<TextEdit | null>(null);
  const drag = useRef<{ id: number; x0: number; y0: number; moved: boolean; wasSel: boolean } | null>(null);
  const dpr = Math.min(3, (window.devicePixelRatio || 1) * zoom);
  const pw = Math.max(1, Math.round(rect.w * dpr)), ph = Math.max(1, Math.round(rect.h * dpr));
  const k = pw / PAGE_W;

  function render() {
    frame.current = 0;
    const c = canvas.current, L = layers.current; if (!c || !L) return;
    compose(c.getContext('2d')!, model.paper, L, k, colors);
  }
  const request = () => { if (!frame.current) frame.current = requestAnimationFrame(render); };
  /** Rehacer las capas ya (arrastrando nodos: sin pasar por el estado del panel hasta soltar). */
  function rebuild() { if (layers.current) { buildLayers(model.toDoc(), layers.current, k, colors, edit?.id); request(); } }

  // ── mapa mental ──
  function editNode(n: MindOp) { onSelect?.(n.i); setEdit({ x: n.x, y: n.y, id: n.i, value: n.s, node: true }); }
  function addChild(parent: number | null, sibling = false) {
    const par = parent !== null ? model.node(parent) : null;
    const under = sibling && par ? (par.p ?? par.i) : par?.i;
    const n = model.addNode(PAGE_W / 2, PAGE_H / 2, color, '', under);
    onChange(); editNode(n);
  }
  function mindDown(e: RPointerEvent<HTMLCanvasElement>, x: number, y: number) {
    const hit = model.nodeAt(x, y);
    if (hit) {
      canvas.current!.setPointerCapture(e.pointerId); pointer.current = e.pointerId;
      drag.current = { id: hit.i, x0: x, y0: y, moved: false, wasSel: selected === hit.i };
      onSelect?.(hit.i); model.beginMove();
      return;
    }
    if (selected !== null) { onSelect?.(null); return; }
    // Hueco vacío sin nada seleccionado: nueva idea central donde se ha pulsado.
    const n = model.addNode(x, y, color, '');
    onChange(); editNode(n);
  }

  // Capas a la resolución de la hoja; se rehacen al cambiar de página, de tamaño o al editar un texto (ese no se pinta).
  useEffect(() => {
    if (!layers.current || layers.current.ink.width !== pw || layers.current.ink.height !== ph) layers.current = makeLayers(pw, ph);
    buildLayers(model.toDoc(), layers.current, k, colors, edit?.id);
    render();
  }, [model, ver, colors, pw, ph, edit?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (frame.current) cancelAnimationFrame(frame.current); }, []);

  // Coordenadas del puntero en la página. Con el libro girado o escalado se deshace la transformación (toBook) a partir del
  // origen del panel, que no se transforma; sin datos, offsetX/Y.
  const pos = (e: { offsetX: number; offsetY: number; clientX: number; clientY: number }): [number, number] => {
    const c = canvas.current!;
    let fx = e.offsetX / c.clientWidth, fy = e.offsetY / c.clientHeight;
    const host = xf && pivot ? c.closest('.nb-xf')?.parentElement : null;
    if (host && xf && pivot) {
      const o = host.getBoundingClientRect();
      const [bx, by] = toBook(e.clientX - o.left, e.clientY - o.top, pivot, xf);
      fx = (bx - rect.x) / rect.w; fy = (by - rect.y) / rect.h;
    }
    const x = Math.floor(fx * PAGE_W), y = Math.floor(fy * PAGE_H);
    return [Math.max(0, Math.min(PAGE_W - 1, x)), Math.max(0, Math.min(PAGE_H - 1, y))];
  };
  const pressure = (e: PointerEvent) => (e.pointerType === 'pen' && e.pressure > 0 ? Math.max(1, Math.min(4, Math.round(size * (0.4 + e.pressure * 1.2)))) : undefined);

  function paintSeg(a: [number, number], b: [number, number], w: number) {
    const L = layers.current; if (!L) return;
    if (tool === 'eraser') {
      for (const cv of [L.ink, L.hl]) { const g = cv.getContext('2d')!; g.save(); g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; strokeSeg(g, a, b, size * 1.33, k); g.restore(); }
      return;
    }
    const g = (tool === 'marker' ? L.hl : L.ink).getContext('2d')!;
    g.strokeStyle = colors.ink[color]; g.lineCap = 'round'; g.lineJoin = 'round';
    strokeSeg(g, a, b, tool === 'marker' ? w * 2.4 : w, k);
  }
  function down(e: RPointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === 'pen') lastPen.current = performance.now();
    if (e.pointerType === 'touch' && performance.now() - lastPen.current < 1500) return; // rechazo de palma
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (pointer.current !== null) return;
    e.preventDefault();
    const [x, y] = pos(e.nativeEvent);
    if (tool === 'mind') { if (!edit) mindDown(e, x, y); return; }
    if (tool === 'text') {
      const hit = model.objectAt(x, y, 'x') as TextOp | null;
      setEdit(hit ? { x: hit.x, y: hit.y, id: hit.i, value: hit.s } : { x, y, value: '' });
      return;
    }
    if (edit) return;
    canvas.current!.setPointerCapture(e.pointerId);
    pointer.current = e.pointerId;
    const q = pressure(e.nativeEvent);
    model.beginStroke(tool, x, y, { c: color, w: size, q });
    last.current = [x, y];
    paintSeg([x, y], [x, y], q ?? size);
    request();
  }
  function move(e: RPointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === 'pen') lastPen.current = performance.now();
    const d = drag.current;
    if (d && e.pointerId === pointer.current) {
      const [x, y] = pos(e.nativeEvent);
      if (!d.moved && Math.abs(x - d.x0) + Math.abs(y - d.y0) < 3) return;
      d.moved = true; model.moveBranch(d.id, x - d.x0, y - d.y0); rebuild();
      return;
    }
    if (e.pointerId !== pointer.current || !last.current) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const p = pos(ev), q = pressure(ev);
      if (!model.extendStroke(p[0], p[1], q)) continue;
      paintSeg(last.current, p, q ?? size); last.current = p;
    }
    request();
  }
  function up(e: RPointerEvent<HTMLCanvasElement>) {
    if (e.pointerId !== pointer.current) return;
    pointer.current = null; last.current = null;
    const d = drag.current;
    if (d) {
      drag.current = null; model.endMove();
      if (d.moved) onChange();
      else if (d.wasSel) { const n = model.node(d.id); if (n) editNode(n); } // segundo clic en el nodo elegido = escribir
      return;
    }
    if (e.type === 'pointercancel') model.cancelStroke(); else model.endStroke();
    onChange(); // también rehace las capas (una goma que no tocó nada no deja rastro)
  }

  function commit() {
    const ed = edit; if (!ed) return;
    setEdit(null);
    if (ed.node && ed.id !== undefined) {
      const s = cleanNoteText(ed.value).replace(/\s+/g, ' ').trim().slice(0, DOC_LIMITS.mindText);
      const old = model.node(ed.id);
      if (old && !s) { model.removeOp(ed.id); onChange(); onSelect?.(null); }   // una idea sin texto no se queda
      else if (old && old.s !== s) { model.updateNode(ed.id, { s }); onChange(); }
      canvas.current?.focus();
      return;
    }
    const s = cleanNoteText(ed.value).replace(/\s+$/, '').slice(0, DOC_LIMITS.textOp);
    if (ed.id !== undefined) { const old = model.ops.find((o) => o.i === ed.id) as TextOp | undefined; if (old && old.s !== s) { model.updateText(ed.id, s); onChange(); } }
    else if (s) { model.addText(ed.x, ed.y, color, textSize, s); onChange(); }
    canvas.current?.focus();
  }
  function editKey(e: RKeyboardEvent<HTMLTextAreaElement>) {
    e.stopPropagation(); // los atajos de la libreta (y de la presentación) no actúan mientras se escribe
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey || edit?.node))) { e.preventDefault(); commit(); }
  }
  /** Teclado: Intro abre un texto nuevo debajo de lo que ya hay (sin ratón también se puede escribir). */
  function canvasKey(e: RKeyboardEvent<HTMLCanvasElement>) {
    if (tool === 'mind' && !edit) {
      const n = selected !== null ? model.node(selected) : null;
      let done = true;
      if (e.key === 'Tab' && n) addChild(n.i);                                  // Tab = rama hija
      else if (e.key === 'Enter' && n) addChild(n.i, true);                     // Intro = rama hermana
      else if (e.key === 'Enter') addChild(null);                               // Intro sin nada = idea central
      else if ((e.key === 'Delete' || e.key === 'Backspace') && n) { model.removeOp(n.i); onSelect?.(null); onChange(); }
      else if (e.key === 'F2' && n) editNode(n);
      else if (e.key === 'Escape' && n) onSelect?.(null);
      else done = false;
      if (done) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (e.key !== 'Enter' || edit) return;
    e.preventDefault();
    const bottom = model.ops.reduce((m, o) => Math.max(m, opBounds(o).y1), -1);
    setEdit({ x: 8, y: Math.min(PAGE_H - 12, bottom + 4), value: '' });
  }

  const u = rect.w / PAGE_W; // px CSS por unidad
  const z = edit?.id !== undefined ? ((model.ops.find((o) => o.i === edit.id) as TextOp | undefined)?.z ?? textSize) : textSize;
  const editNodeOp = edit?.node && edit.id !== undefined ? model.node(edit.id) : null;
  const editStyle: CSSProperties | undefined = editNodeOp ? (() => {
    const w = Math.max(editNodeOp.w, 90), x = Math.max(0, Math.min(PAGE_W - w, editNodeOp.x + editNodeOp.w / 2 - w / 2)), zz = editNodeOp.z === 2 ? 1.25 : 1;
    return { left: x * u, top: editNodeOp.y * u, width: w * u, minHeight: editNodeOp.h * u, fontSize: 10 * zz * u, lineHeight: `${LINE_H * zz * u}px`, borderColor: colors.ink[editNodeOp.c] };
  })() : edit ? {
    left: edit.x * u, top: edit.y * u, width: (PAGE_W - edit.x) * u, fontSize: 10 * z * u, lineHeight: `${LINE_H * z * u}px`, color: colors.ink[color],
  } : undefined;
  const sel = tool === 'mind' && selected !== null && !edit ? model.node(selected) : null;
  const texts = model.ops.filter((o): o is TextOp => o.t === 'x');
  return (
    <div className="nb-sheet" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}>
      <canvas ref={(c) => { canvas.current = c; canvasRef?.(c); }} className={`nb-canvas is-${tool}`} width={pw} height={ph} tabIndex={0} role="img" aria-label={label}
        onKeyDown={canvasKey} onDoubleClick={(e) => { if (tool !== 'mind') return; const [x, y] = pos(e.nativeEvent); const n = model.nodeAt(x, y); if (n) editNode(n); }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} />
      <i className="nb-gutter" aria-hidden="true" />
      {sel && (
        <div className="nb-node-sel" style={{ left: sel.x * u - 4, top: sel.y * u - 4, width: sel.w * u + 8, height: sel.h * u + 8 }}>
          <button type="button" className="nb-node-btn is-add" onClick={() => addChild(sel.i)} aria-label="Añadir una rama (Tab)" title="Añadir rama (Tab)">+</button>
          <button type="button" className="nb-node-btn is-sib" onClick={() => addChild(sel.i, true)} aria-label="Añadir una idea hermana (Intro)" title="Idea hermana (Intro)">↧</button>
          <button type="button" className="nb-node-btn is-del" onClick={() => { model.removeOp(sel.i); onSelect?.(null); onChange(); }} aria-label="Borrar esta idea y sus ramas (Supr)" title="Borrar (Supr)">×</button>
        </div>
      )}
      {edit && (
        <textarea className={`nb-textedit${edit.node ? ' is-node' : ''}`} autoFocus value={edit.value} maxLength={DOC_LIMITS.textOp} aria-label="Texto de la página (Ctrl+Intro o Esc para terminar)" style={editStyle}
          onChange={(e) => setEdit({ ...edit, value: e.target.value })} onBlur={commit} onKeyDown={editKey}
          onPaste={(e) => { if (!allowPaste) { e.preventDefault(); onNotice('En este examen no se puede pegar texto en la libreta.'); } }}
          onDrop={(e) => { if (!allowPaste) e.preventDefault(); }} />
      )}
      {texts.length > 0 && <ul className="nb-sr">{texts.map((t) => <li key={t.i}>{t.s}</li>)}</ul>}
    </div>
  );
}

/** Página de solo lectura (la izquierda del libro abierto = la página anterior). Al pulsarla se vuelve a ella. */
export function PageView({ doc, colors, rect, zoom = 1, label, onOpen, canvasRef }: { doc: PageDoc; colors: Colors; rect: Rect; zoom?: number; label: string; onOpen: () => void; canvasRef?: (c: HTMLCanvasElement | null) => void }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const dpr = Math.min(3, (window.devicePixelRatio || 1) * zoom);
  const pw = Math.max(1, Math.round(rect.w * dpr)), ph = Math.max(1, Math.round(rect.h * dpr));
  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const L = makeLayers(pw, ph), k = pw / PAGE_W;
    buildLayers(doc, L, k, colors);
    compose(c.getContext('2d')!, doc.paper, L, k, colors);
  }, [doc, colors, pw, ph]);
  return (
    <button type="button" className="nb-sheet nb-leftpage" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} onClick={onOpen} aria-label={label} title="Volver a esta página">
      <canvas ref={(c) => { canvas.current = c; canvasRef?.(c); }} width={pw} height={ph} aria-hidden="true" />
      <i className="nb-gutter is-right" aria-hidden="true" />
    </button>
  );
}
