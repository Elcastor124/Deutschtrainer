// Libretas de estudio · cliente (módulos puros, sin DOM): compresión, modelo del editor (deshacer/rehacer, goma),
// medida del texto y la cola de guardado (espera, reintentos, sin conexión, conflictos, persistencia local).
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_W, decodePoints, encodePoints, validatePageDoc, type PageDoc, type TextOp } from '../shared/notebooks.ts';
import { decodePage, encodePage } from '../src/notebook/codec.ts';
import { BRANCH_INKS, PageModel, UNDO_LIMIT, simplify } from '../src/notebook/model.ts';
import { layoutText } from '../src/notebook/font.ts';
import { clampXf, openLayout, toBook, type BookXf } from '../src/notebook/layout.ts';
import { SaveQueue, type QueueEvent } from '../src/notebook/sync.ts';
import { flushExamNotes, setExamFlush, trackExamFlush } from '../src/notebook/exam-bus.ts';

const doc = (ops: PageDoc['ops'] = [], paper: PageDoc['paper'] = 'grid'): PageDoc => ({ v: 1, paper, ops });

describe('compresión (CompressionStream gzip + base64)', () => {
  it('ida y vuelta, y el servidor (zlib) entiende lo que comprime el navegador y al revés', async () => {
    const d = doc([{ t: 'x', i: 1, x: 3, y: 4, c: 2, z: 1, s: 'Grüß dich! ¿Qué tal?' }, { t: 's', i: 2, c: 0, w: 1, p: encodePoints([[1, 1], [9, 9]]) }]);
    const { data, bytes } = await encodePage(d);
    expect(bytes).toBe(Buffer.from(data, 'base64').length);
    expect(JSON.parse(gunzipSync(Buffer.from(data, 'base64')).toString('utf8'))).toEqual(d);
    expect(await decodePage(data)).toEqual(d);
    expect(await decodePage(gzipSync(Buffer.from(JSON.stringify(d))).toString('base64'))).toEqual(d);
  });
  it('rechaza una página que no cumple el esquema', async () => {
    const bad = gzipSync(Buffer.from(JSON.stringify({ v: 1, paper: 'grid', ops: [{ t: 's', i: 1, c: 0, w: 1, p: [999, 0] }] }))).toString('base64');
    await expect(decodePage(bad)).rejects.toThrow(/página/i);
  });
});

describe('modelo del editor', () => {
  it('simplify: quita duplicados y puntos alineados, conserva extremos y esquinas', () => {
    const line: [number, number][] = Array.from({ length: 50 }, (_, k) => [10 + k, 20]);
    expect(simplify([...line, [59, 20], [59, 20]])).toEqual([0, 49]);
    const ell: [number, number][] = [...Array.from({ length: 10 }, (_, k): [number, number] => [k, 0]), ...Array.from({ length: 10 }, (_, k): [number, number] => [9, k + 1])];
    const kept = simplify(ell).map((k) => ell[k]);
    expect(kept[0]).toEqual([0, 0]); expect(kept[kept.length - 1]).toEqual([9, 10]); expect(kept).toContainEqual([9, 0]);
    expect(kept.length).toBe(3);
  });
  it('trazo → operación delta-codificada; deshacer y rehacer', () => {
    const m = new PageModel(doc());
    m.beginStroke('pen', 10, 10, { c: 3, w: 2 });
    for (let k = 1; k <= 20; k++) m.extendStroke(10 + k, 10 + (k > 10 ? k - 10 : 0));
    const op = m.endStroke();
    expect(op).toMatchObject({ t: 's', c: 3, w: 2 });
    const pts = decodePoints((op as { p: number[] }).p);
    expect(pts[0]).toEqual([10, 10]); expect(pts[pts.length - 1]).toEqual([30, 20]); expect(pts.length).toBe(3);
    expect(m.ops).toHaveLength(1);
    expect(m.undo()).toBe(true); expect(m.ops).toHaveLength(0); expect(m.canRedo).toBe(true);
    expect(m.redo()).toBe(true); expect(m.ops).toHaveLength(1);
    m.undo(); m.addText(5, 5, 0, 1, 'neu'); expect(m.canRedo).toBe(false);
    expect(validatePageDoc(m.toDoc()).ok).toBe(true);
  });
  it('presión: grosor por punto solo si varía; un toque sin movimiento deja un punto', () => {
    const m = new PageModel(doc());
    m.beginStroke('pen', 50, 50, { c: 0, w: 2, q: 1 }); m.extendStroke(60, 50, 3); m.extendStroke(70, 55, 4);
    expect(m.endStroke()).toMatchObject({ q: [1, 3, 4] });
    m.beginStroke('pen', 5, 5, { c: 0, w: 2, q: 2 }); m.extendStroke(6, 5, 2);
    expect(m.endStroke()).not.toHaveProperty('q');
    m.beginStroke('pen', 100, 100, { c: 0, w: 1 });
    expect(decodePoints((m.endStroke() as { p: number[] }).p)).toEqual([[100, 100]]);
  });
  it('subrayador y límite de la página (los puntos fuera se recortan al borde)', () => {
    const m = new PageModel(doc());
    m.beginStroke('marker', 230, 10, { c: 5, w: 4 }); m.extendStroke(400, -20);
    const op = m.endStroke() as { hl?: 1; p: number[] };
    expect(op.hl).toBe(1);
    expect(decodePoints(op.p)).toEqual([[230, 10], [PAGE_W - 1, 0]]);
  });
  it('la goma borra tinta (operación «e») y quita entero el texto que toca; deshacer lo devuelve todo', () => {
    const m = new PageModel(doc());
    m.addText(20, 20, 0, 1, 'Hallo');
    m.beginStroke('pen', 100, 100, { c: 0, w: 1 }); m.extendStroke(120, 100); m.endStroke();
    m.beginStroke('eraser', 18, 24, { c: 0, w: 3 }); m.extendStroke(30, 24); m.endStroke();
    expect(m.ops.map((o) => o.t)).toEqual(['s']); // el texto se quitó; no había tinta bajo la goma → sin operación «e»
    m.beginStroke('eraser', 110, 95, { c: 0, w: 3 }); m.extendStroke(110, 105); m.endStroke();
    expect(m.ops.map((o) => o.t)).toEqual(['s', 'e']);
    m.undo(); m.undo();
    expect(m.ops.map((o) => o.t)).toEqual(['x', 's']);
  });
  it(`pila de deshacer acotada a ${UNDO_LIMIT} pasos`, () => {
    const m = new PageModel(doc());
    for (let k = 0; k < UNDO_LIMIT + 25; k++) m.addText(0, 0, 0, 1, `t${k}`);
    let n = 0; while (m.undo()) n++;
    expect(n).toBe(UNDO_LIMIT);
    expect(m.ops).toHaveLength(25);
  });
  it('cambiar el papel se puede deshacer; editar un texto lo reemplaza', () => {
    const m = new PageModel(doc());
    m.setPaper('lined'); expect(m.paper).toBe('lined'); m.undo(); expect(m.paper).toBe('grid');
    const t = m.addText(1, 1, 0, 1, 'alt');
    m.updateText(t.i, 'neu'); expect((m.ops[0] as TextOp).s).toBe('neu');
    m.updateText(t.i, ''); expect(m.ops).toHaveLength(0);
    m.undo(); expect((m.ops[0] as TextOp).s).toBe('neu');
    expect(m.version).toBeGreaterThan(0);
  });
});

describe('mapa mental', () => {
  const mk = () => new PageModel(doc());
  it('idea central + hijos: se colocan solos a los lados, cada rama de un color, y el documento es válido', () => {
    const m = mk();
    const root = m.addNode(120, 160, 0, 'Akkusativ');
    expect(root).toMatchObject({ t: 'k', z: 2 });
    expect(root.p).toBeUndefined();
    const a = m.addNode(0, 0, 0, 'den', root.i), b = m.addNode(0, 0, 0, 'die', root.i), c = m.addNode(0, 0, 0, 'das', root.i);
    expect([a, b, c].map((n) => n.p)).toEqual([root.i, root.i, root.i]);
    expect([a.c, b.c, c.c]).toEqual(BRANCH_INKS.slice(0, 3));
    const right = (n: { x: number; w: number }) => n.x + n.w / 2 > root.x + root.w / 2;
    expect(right(a)).toBe(true); expect(right(b)).toBe(false);          // alternan derecha / izquierda
    const g = m.addNode(0, 0, 0, 'Hund', a.i);
    expect(g.c).toBe(a.c);                                              // los nietos heredan el color de su rama
    // y siguen hacia fuera o, si la hoja no da para más, en cascada debajo de su padre (nunca encima de él)
    const overlap = (p: typeof a, q: typeof a) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
    expect(overlap(g, a)).toBe(false); expect(overlap(g, root)).toBe(false);
    expect(g.x > a.x || g.y >= a.y + a.h).toBe(true);
    expect(validatePageDoc(m.toDoc()).ok).toBe(true);
  });
  it('las ideas se crean vacías y crecen al escribir: al crecer no pisan a nadie (se recolocan solas)', () => {
    const m = mk();
    const r = m.addNode(120, 200, 0, ''); m.updateNode(r.i, { s: 'Akkusativ' });
    const texts = ['der → den', 'die → die', 'das → das', 'Präpositionen'];
    const kids = texts.map((t) => { const n = m.addNode(0, 0, 0, '', r.i); m.updateNode(n.i, { s: t }); return n.i; });
    for (const t of ['durch, für', 'gegen, ohne, um']) { const n = m.addNode(0, 0, 0, '', kids[3]); m.updateNode(n.i, { s: t }); }
    const nodes = m.ops.filter((o) => o.t === 'k') as { x: number; y: number; w: number; h: number }[];
    for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) {
      const p = nodes[a], q = nodes[b];
      expect(p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h, `${a}/${b}`).toBe(false);
    }
    expect(validatePageDoc(m.toDoc()).ok).toBe(true);
  });
  it('editar el texto ajusta el tamaño sin mover el centro; vacío = se quita con su rama', () => {
    const m = mk();
    const r = m.addNode(120, 160, 0, 'A'); const k = m.addNode(0, 0, 0, 'B', r.i);
    const cx = r.x + r.w / 2;
    m.updateNode(r.i, { s: 'Eine viel längere Idee' });
    const r2 = m.node(r.i)!;
    expect(r2.w).toBeGreaterThan(r.w); expect(Math.abs(r2.x + r2.w / 2 - cx)).toBeLessThanOrEqual(1);
    m.updateNode(r.i, { c: 5 }); expect(m.node(r.i)!.c).toBe(5);
    m.updateNode(r.i, { s: '   ' });
    expect(m.node(r.i)).toBeNull(); expect(m.node(k.i)).toBeNull();
    m.undo(); expect(m.node(r.i)).not.toBeNull(); expect(m.node(k.i)).not.toBeNull();
  });
  it('arrastrar mueve la rama entera dentro de la página, y se deshace en un solo paso', () => {
    const m = mk();
    const r = m.addNode(120, 160, 0, 'Wurzel'); const k = m.addNode(0, 0, 0, 'Ast', r.i); const g = m.addNode(0, 0, 0, 'Blatt', k.i);
    const before = m.toDoc();
    m.beginMove(); m.moveBranch(k.i, -5, 10); m.moveBranch(k.i, -10, 20); m.endMove();
    const dx = m.node(k.i)!.x - k.x, dy = m.node(k.i)!.y - k.y;
    expect(dy).toBe(20); expect(dx).toBeLessThan(0);                    // se movió (lo que dejó la página)
    expect(m.node(g.i)!.x - g.x).toBe(dx); expect(m.node(g.i)!.y - g.y).toBe(dy); // la rama entera, igual
    expect(m.node(r.i)!.x).toBe(r.x);                                   // el padre no
    m.beginMove(); m.moveBranch(r.i, -999, 0); m.endMove();
    expect(Math.min(...m.ops.map((o) => (o as { x: number }).x))).toBe(0);
    m.undo(); m.undo();
    expect(m.toDoc()).toEqual(before);
  });
  it('la goma que toca un nodo lo quita con todo lo que cuelga de él', () => {
    const m = mk();
    const r = m.addNode(120, 160, 0, 'Wurzel'); const k = m.addNode(0, 0, 0, 'Ast', r.i); m.addNode(0, 0, 0, 'Blatt', k.i);
    m.beginStroke('eraser', k.x + 2, k.y + 2, { c: 0, w: 2 }); m.extendStroke(k.x + 4, k.y + 3); m.endStroke();
    expect(m.ops.map((o) => o.i)).toEqual([r.i]);
    expect(validatePageDoc(m.toDoc()).ok).toBe(true);
  });
});

describe('medida del texto', () => {
  it('ajusta las líneas al ancho que queda en la página, partiendo por palabras', () => {
    const l = layoutText('Ich wohne in Berlin und arbeite bei einer Bank.', PAGE_W - 60, 1);
    expect(l.lines.length).toBe(2);
    for (const line of l.lines) expect(line.length * 6).toBeLessThanOrEqual(PAGE_W - 60);
    expect(layoutText('a\nb', 0, 2).lines).toEqual(['a', 'b']);
    expect(layoutText('x', 0, 2).h).toBe(24);
  });
});

describe('cola de guardado', () => {
  type Call = { url: string; body: any };
  let calls: Call[]; let replies: ((c: Call) => Response | Promise<Response>)[]; let storage: Map<string, string>; let events: QueueEvent[];
  const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fakeFetch = (async (url: string, init: RequestInit) => {
    const c = { url, body: JSON.parse(String(init.body)) }; calls.push(c);
    const r = replies.shift(); if (!r) throw new TypeError('Failed to fetch'); return r(c);
  }) as unknown as typeof fetch;
  const store = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k) };
  const ok = (rev: number) => () => res(200, { page: { id: 'pabcdefghi', rev, bytes: 10, at: 1 }, notebook: { slot: 0 }, usage: 10 });
  const enc = (s: string) => async () => ({ data: Buffer.from(s).toString('base64'), bytes: s.length });
  const make = () => { const q = new SaveQueue({ fetch: fakeFetch, storage: store, owner: 'own1' }); q.on((e) => events.push(e)); return q; };
  beforeEach(() => { vi.useFakeTimers(); calls = []; replies = []; storage = new Map(); events = []; });
  afterEach(() => { vi.useRealTimers(); });

  it('espera 1,5 s desde el último cambio y envía solo la última versión', async () => {
    const q = make(); replies.push(ok(1));
    q.schedule(0, 'pabcdefghi', 0, enc('v1'));
    await vi.advanceTimersByTimeAsync(1000);
    q.schedule(0, 'pabcdefghi', 0, enc('v2'));
    await vi.advanceTimersByTimeAsync(1400);
    expect(calls).toHaveLength(0);
    expect(q.status).toBe('saving');
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/notebooks/0/page/pabcdefghi');
    expect(calls[0].body).toEqual({ baseRev: 0, data: Buffer.from('v2').toString('base64') });
    expect(q.status).toBe('saved');
    expect(q.rev(0, 'pabcdefghi')).toBe(1);
    expect(storage.size).toBe(0);
  });

  it('sin conexión: guarda en local, reintenta con espera creciente y se recupera', async () => {
    const q = make();
    q.schedule(1, 'pabcdefghi', 3, enc('offline'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(q.status).toBe('offline');
    expect([...storage.values()][0]).toContain(Buffer.from('offline').toString('base64'));
    await vi.advanceTimersByTimeAsync(1000); // 1.er reintento (falla otra vez)
    expect(calls).toHaveLength(2);
    replies.push(ok(4));
    await vi.advanceTimersByTimeAsync(1999);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(3);
    expect(q.status).toBe('saved'); expect(storage.size).toBe(0);
  });

  it('servidor caído detrás del proxy (502/503/504): se ve «sin conexión» y se sube al volver; un 500 no', async () => {
    const q = make();
    replies.push(() => res(502, { error: 'Bad Gateway' }));
    q.schedule(0, 'pabcdefghi', 0, enc('caido'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(q.status).toBe('offline');
    replies.push(ok(1));
    await vi.advanceTimersByTimeAsync(1000);
    expect(q.status).toBe('saved'); expect(storage.size).toBe(0);
    replies.push(() => res(500, { error: 'boom' }));
    q.schedule(0, 'pabcdefghi', 1, enc('otro'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(q.status).toBe('saving');
  });

  it('flushNow envía ya (al cerrar la libreta) sin esperar', async () => {
    const q = make(); replies.push(ok(1));
    q.schedule(0, 'pabcdefghi', 0, enc('x'));
    await q.flushNow();
    expect(calls).toHaveLength(1);
  });

  it('conflicto: avisa con la versión del servidor; «conservar la mía» reenvía sobre esa versión', async () => {
    const q = make();
    replies.push(() => res(409, { error: 'cambió', code: 'conflict', current: { id: 'pabcdefghi', rev: 7, data: 'U0VSVkVS', bytes: 6, at: 1 } }));
    q.schedule(0, 'pabcdefghi', 5, enc('mine'));
    await vi.advanceTimersByTimeAsync(1500);
    const c = events.find((e) => e.type === 'conflict');
    expect(c).toMatchObject({ type: 'conflict', slot: 0, pageId: 'pabcdefghi', current: { rev: 7 } });
    expect(q.status).toBe('error');
    // Mientras no se resuelva, no se envía nada más de esa página.
    q.schedule(0, 'pabcdefghi', 5, enc('mine2'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(1);
    replies.push(ok(8));
    await q.resolve(0, 'pabcdefghi', 'mine');
    expect(calls[1].body).toMatchObject({ baseRev: 7, data: Buffer.from('mine2').toString('base64') });
    expect(q.status).toBe('saved');
  });

  it('«conservar la del servidor» descarta lo local y adopta su rev', async () => {
    const q = make();
    replies.push(() => res(409, { code: 'conflict', current: { id: 'pabcdefghi', rev: 9, data: 'QQ==', bytes: 1, at: 1 } }));
    q.schedule(0, 'pabcdefghi', 2, enc('mine'));
    await vi.advanceTimersByTimeAsync(1500);
    await q.resolve(0, 'pabcdefghi', 'server');
    expect(q.rev(0, 'pabcdefghi')).toBe(9); expect(storage.size).toBe(0); expect(q.status).toBe('saved');
  });

  it('una respuesta perdida no crea un conflicto falso (el servidor ya tiene exactamente lo mismo)', async () => {
    const q = make(); const data = Buffer.from('same').toString('base64');
    replies.push(() => res(409, { code: 'conflict', current: { id: 'pabcdefghi', rev: 1, data, bytes: 4, at: 1 } }));
    q.schedule(0, 'pabcdefghi', 0, enc('same'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(events.some((e) => e.type === 'conflict')).toBe(false);
    expect(q.rev(0, 'pabcdefghi')).toBe(1); expect(q.status).toBe('saved');
  });

  it('límite superado: avisa con el mensaje del servidor y conserva lo escrito en local', async () => {
    const q = make();
    replies.push(() => res(413, { error: 'Esta libreta está llena', code: 'notebook' }));
    q.schedule(0, 'pabcdefghi', 0, enc('big'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(events.find((e) => e.type === 'limit')).toMatchObject({ code: 'notebook', error: 'Esta libreta está llena' });
    expect(storage.size).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(1); // no insiste solo
  });

  it('página rechazada por el servidor (400): avisa con su mensaje, conserva lo escrito y no reintenta en bucle', async () => {
    const q = make();
    replies.push(() => res(400, { error: 'La página no es válida: Tipo de operación desconocido.' }));
    q.schedule(0, 'pabcdefghi', 0, enc('rara'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(events.find((e) => e.type === 'limit')).toMatchObject({ code: 'invalid', error: 'La página no es válida: Tipo de operación desconocido.' });
    expect(q.status).toBe('error'); expect(storage.size).toBe(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls).toHaveLength(1);
  });

  it('tras recargar la página, lo pendiente se recupera del almacenamiento local y se envía; al cerrar sesión se purga', async () => {
    const q1 = make();
    q1.schedule(2, 'pzzzzzzzzz', 4, enc('pendiente'));
    await vi.advanceTimersByTimeAsync(1500); // falla: sin conexión
    q1.dispose(); // la pestaña se recarga
    const q2 = make();
    expect(q2.pendingFor(2, 'pzzzzzzzzz')).toMatchObject({ baseRev: 4, data: Buffer.from('pendiente').toString('base64') });
    replies.push(ok(5));
    await q2.flushNow();
    expect(calls.at(-1)!.body).toMatchObject({ baseRev: 4 });
    expect(storage.size).toBe(0);
    const q3 = make(); q3.schedule(0, 'pabcdefghi', 0, enc('x')); await vi.advanceTimersByTimeAsync(1500);
    expect(storage.size).toBe(1);
    // Otra cuenta en el mismo navegador no ve lo pendiente de la primera.
    const other = new SaveQueue({ fetch: fakeFetch, storage: store, owner: 'own2' });
    expect(other.pendingFor(0, 'pabcdefghi')).toBeNull();
    q3.purge(); expect(storage.size).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(storage.size).toBe(0); // purgar también para los reintentos
  });
});

describe('puntero sobre el libro girado y escalado', () => {
  const pivot = { x: 500, y: 400 };
  // La transformación CSS del panel, aplicada a mano: pivote + T + R·k·(p − pivote).
  const css = (p: [number, number], t: BookXf): [number, number] => {
    const ux = (p[0] - pivot.x) * t.k, uy = (p[1] - pivot.y) * t.k, c = Math.cos(t.rot), s = Math.sin(t.rot);
    return [pivot.x + t.dx + ux * c - uy * s, pivot.y + t.dy + ux * s + uy * c];
  };
  it('toBook deshace exactamente lo que hace la transformación del libro', () => {
    for (const t of [{ dx: 0, dy: 0, k: 1, rot: 0 }, { dx: -120, dy: 35, k: 0.6, rot: -0.4 }, { dx: 10, dy: -5, k: 1.9, rot: Math.PI / 2 }, { dx: 0, dy: 0, k: 1, rot: Math.PI }]) {
      for (const p of [[500, 400], [610, 300], [420, 690]] as [number, number][]) {
        const [x, y] = toBook(...css(p, t), pivot, t);
        expect(x).toBeCloseTo(p[0], 6); expect(y).toBeCloseTo(p[1], 6);
      }
    }
  });
  it('sin transformación, la pantalla y el libro coinciden', () => {
    expect(toBook(123, 456, pivot, { dx: 0, dy: 0, k: 1, rot: 0 })).toEqual([123, 456]);
  });
});

describe('el libro movido no se sale de la pantalla', () => {
  it('clampXf deja el centro dentro de la zona útil y no toca lo que ya está dentro', () => {
    const lay = openLayout(1200, 800);
    const inside = { dx: -100, dy: -50, k: 1, rot: 0.2 };
    expect(clampXf(inside, lay, 1200, 800)).toBe(inside);
    // Movido muy a la derecha y abajo: la página de escribir queda entera dentro (borde derecho y de abajo).
    const far = clampXf({ dx: 5000, dy: 5000, k: 1, rot: 0 }, lay, 1200, 800);
    expect(lay.sheet.x + lay.sheet.w + far.dx).toBeLessThanOrEqual(1200 - 8 + 1e-9);
    expect(lay.sheet.y + lay.sheet.h + far.dy).toBeLessThanOrEqual(800 - 70 - 8 + 1e-9);
    // Girado: ninguna esquina de la página sale por la derecha.
    const rot = clampXf({ dx: 5000, dy: 0, k: 1.3, rot: 0.4 }, lay, 1200, 800);
    const pv = { x: lay.sheet.x + 58.5 * lay.s, y: lay.sheet.y + lay.sheet.h / 2 };
    for (const [x, y] of [[lay.sheet.x + lay.sheet.w, lay.sheet.y], [lay.sheet.x + lay.sheet.w, lay.sheet.y + lay.sheet.h]]) {
      const ux = (x - pv.x) * 1.3, uy = (y - pv.y) * 1.3;
      expect(pv.x + rot.dx + ux * Math.cos(0.4) - uy * Math.sin(0.4)).toBeLessThanOrEqual(1200 - 8 + 1e-6);
    }
    const back = clampXf({ dx: -5000, dy: -5000, k: 1, rot: 0 }, lay, 1200, 800);
    expect(lay.sheet.x + 58.5 * lay.s + back.dx).toBeGreaterThanOrEqual(120);
    expect(lay.sheet.y + lay.sheet.h / 2 + back.dy).toBeGreaterThanOrEqual(80);
  });
});

describe('fin de examen: primero lo pendiente de la libreta (exam-bus)', () => {
  it('espera al «enviar ya» de la libreta montada y a los envíos apuntados al desmontarse', async () => {
    const order: string[] = [];
    let done1!: () => void, done2!: () => void;
    const off = setExamFlush(() => new Promise<void>((ok) => { done1 = () => { order.push('flush'); ok(); }; }));
    trackExamFlush(new Promise<void>((ok) => { done2 = () => { order.push('unmount'); ok(); }; }));
    const p = flushExamNotes().then(() => order.push('finish'));
    await Promise.resolve();
    expect(order).toEqual([]);
    done2(); await new Promise((r) => setTimeout(r, 0)); expect(order).toEqual(['unmount']);
    done1(); await p; expect(order).toEqual(['unmount', 'flush', 'finish']);
    off();
  });
  it('sin libreta montada resuelve en el acto; un envío que falla o se cuelga no impide avisar del fin', async () => {
    await expect(flushExamNotes()).resolves.toBeUndefined();
    const off = setExamFlush(() => Promise.reject(new Error('sin red')));
    await expect(flushExamNotes()).resolves.toBeUndefined();
    off();
    const off2 = setExamFlush(() => new Promise(() => {}));
    vi.useFakeTimers();
    try {
      const p = flushExamNotes(8000);
      await vi.advanceTimersByTimeAsync(8000);
      await expect(p).resolves.toBeUndefined();
    } finally { vi.useRealTimers(); off2(); }
  });
  it('quitar el registro solo quita el propio (una libreta nueva ya montada sigue registrada)', async () => {
    let calls = 0;
    const offOld = setExamFlush(() => { calls += 10; return undefined; });
    const offNew = setExamFlush(() => { calls += 1; return undefined; });
    offOld();
    await flushExamNotes(); expect(calls).toBe(1);
    offNew();
    await flushExamNotes(); expect(calls).toBe(1);
  });
});

describe('la libreta en toda la web', () => {
  it('se añade a las presentaciones antes del último </body>, una sola vez', async () => {
    const { withNotebook } = await import('../shared/notebook-embed.ts');
    const html = '<html><body><p>a</p><script>x("</body>")</script></body></html>';
    const out = withNotebook(html);
    expect(out).toBe('<html><body><p>a</p><script>x("</body>")</script><script type="module" src="/notebook-embed.js"></script></body></html>');
    expect(withNotebook(out)).toBe(out);
    expect(withNotebook('<p>sin body</p>', '/x.js')).toBe('<p>sin body</p><script type="module" src="/x.js"></script>');
  });
  it('sale en las páginas de estudio y no en exámenes, juegos, profesor ni vistas previas', async () => {
    const { studyRoute } = await import('../src/notebook/StudyNotebook.tsx');
    for (const p of ['/', '/curso', '/tema/1', '/biblioteca', '/teoria/lek-1', '/unterricht', '/practica', '/mision', '/hablar', '/escribir', '/mi']) expect(studyRoute(p), p).toBe(true);
    for (const p of ['/examenes', '/examenes/horen-001', '/deck', '/jugar', '/jenga', '/profesor', '/preview/libreta', '/klaus', '/ranking', '/p/ABC']) expect(studyRoute(p), p).toBe(false);
  });
});
