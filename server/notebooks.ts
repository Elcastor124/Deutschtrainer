// Libretas de estudio (/api/notebooks): hasta MAX_NOTEBOOKS libretas por cuenta de alumno, con páginas vectoriales comprimidas.
//   GET  /api/notebooks                              lista (huecos, tipo, bloqueo, páginas con rev y tamaño, uso, límites)
//   GET  /api/notebooks/:slot/page/:id               { id, rev, data (gzip en base64), bytes, at }
//   POST /api/notebooks/:slot/page/:id               { baseRev, data, after? } → guarda (crea con baseRev 0); 409 si rev no coincide
//   POST /api/notebooks/:slot/page/:id/delete        borra la página
//   POST /api/notebooks/:slot/title    { title }     · POST /api/notebooks/:slot/clear (vaciar) · POST /api/notebooks/:slot/delete (eliminar)
//   POST /api/notebooks/exam/start     { examId } → { exam: { …, token } } · POST /api/notebooks/exam/finish { token } (solo la ficha vigente)
// SEGURIDAD: la cuenta sale SOLO de la sesión (cookie/cabecera, identify()); ningún id de la URL nombra a otra cuenta y ninguna ruta de
// fichero se construye con texto del cliente. Escrituras: JSON del mismo origen (sameOriginJson) y límite de ritmo por cuenta e IP.
// Cada página se descomprime (con tope, en asíncrono) y se valida con el esquema estricto antes de guardarla. El contenido de las
// páginas NUNCA se escribe en los logs. Libretas `exam`: solo con un examen activo de ESA cuenta (lo decide el servidor: ExamGate).
// ALMACÉN: un fichero de primer nivel por (cuenta, libreta) en DATA_DIR → nb-<cuenta>-<hueco>.json, para que cloud-sync lo copie.
// Se lee bajo demanda (nada al arrancar). Borrar = sobrescribir con {"v":1,"deleted":true}: cloud-sync no borra filas en Supabase
// y, si se desvinculara el fichero, la copia antigua volvería al reiniciar. Ver docs/LIBRETAS.md (y la migración a Postgres).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzip } from 'node:zlib';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  DOC_LIMITS, MAX_PAGES, MAX_TITLE, NOTEBOOK_LAYOUT, PAGE_H, PAGE_W, cleanNoteText, isExamId, isPageId, kindOf, validatePageDoc, type NotebookKind,
} from '../shared/notebooks.ts';
import { sameOriginJson } from './cookies.ts';
import { identify } from './play-api.ts';
import { SlidingLimiter, envInt } from './limits.ts';
import type { AccountStore } from './accounts.ts';

const MIN = 60_000;
const ACCOUNT_RE = /^acc_[0-9a-f]{32}$/;

// ───────────── modelo y almacén ─────────────
export interface PageRec { id: string; rev: number; data: string; bytes: number; at: number }
export interface PageMeta { id: string; rev: number; bytes: number; at: number }
export interface NotebookMeta { slot: number; kind: NotebookKind; locked: false; title: string; rev: number; pages: PageMeta[]; bytes: number; at: number }
export interface NotebookLimits {
  /** Bytes comprimidos por página, por libreta y por cuenta. */ page: number; notebook: number; account: number;
  /** Bytes en disco de todas las libretas del servidor (protege el disco). */ total: number;
  savesPerMin: number; savesPerIpMin: number; readsPerMin: number;
  /** Avisos de inicio/fin de examen por cuenta y minuto (límite propio: no gastan el de guardar páginas). */ examPerMin: number;
}
export type PutResult =
  | { ok: true; page: PageMeta; notebook: NotebookMeta }
  | { ok: false; reason: 'conflict'; current: PageRec | null }
  | { ok: false; reason: 'pages' | 'notebook' | 'account' | 'total' };
export interface PutInput { baseRev: number; data: string; bytes: number; after?: string; now: number; limits: Pick<NotebookLimits, 'notebook' | 'account' | 'total'> }

/** Interfaz de almacenamiento: la implementación en ficheros es la primera; una en Postgres puede sustituirla sin tocar el cliente. */
export interface NotebookStore {
  list(account: string): Promise<NotebookMeta[]>;
  getPage(account: string, slot: number, pageId: string): Promise<PageRec | null>;
  /** Guarda (o crea, con baseRev 0) una página. Comprueba la versión y los topes de forma atómica. */
  putPage(account: string, slot: number, pageId: string, input: PutInput): Promise<PutResult>;
  deletePage(account: string, slot: number, pageId: string, now: number): Promise<NotebookMeta>;
  setTitle(account: string, slot: number, title: string, now: number): Promise<NotebookMeta>;
  /** Vaciar: borra todas las páginas (conserva el título). */
  clear(account: string, slot: number, now: number): Promise<NotebookMeta>;
  /** Eliminar: borra la libreta entera; el hueco queda en blanco. */
  remove(account: string, slot: number): Promise<NotebookMeta>;
  /** Baja de la cuenta: borra todas sus libretas. */
  forget(account: string): void;
  accountBytes(account: string): Promise<number>;
  totalBytes(): number;
  flush(): void;
}

interface FilePage { rev: number; data: string; bytes: number; at: number }
interface FileNotebook { v: 1; title: string; rev: number; order: string[]; pages: Record<string, FilePage>; at: number }
const TOMBSTONE = JSON.stringify({ v: 1, deleted: true });
/** Lo que ocupa en disco (aprox.): base64 + metadatos. Sirve para el tope global. */
const diskOf = (nb: FileNotebook | null) => (nb ? 200 + nb.title.length * 2 + nb.order.reduce((s, id) => s + (nb.pages[id]?.data.length ?? 0) + 80, 0) : TOMBSTONE.length);
const bytesOf = (nb: FileNotebook | null) => (nb ? nb.order.reduce((s, id) => s + (nb.pages[id]?.bytes ?? 0), 0) : 0);
const blank = (now: number): FileNotebook => ({ v: 1, title: '', rev: 0, order: [], pages: Object.create(null), at: now });
function meta(slot: number, nb: FileNotebook | null): NotebookMeta {
  return {
    slot, kind: kindOf(slot)!, locked: false, title: nb?.title ?? '', rev: nb?.rev ?? 0,
    pages: nb ? nb.order.map((id) => ({ id, rev: nb.pages[id].rev, bytes: nb.pages[id].bytes, at: nb.pages[id].at })) : [],
    bytes: bytesOf(nb), at: nb?.at ?? 0,
  };
}
/** Lectura defensiva de un fichero (puede venir de una copia restaurada): lo que no encaje se descarta. */
function parseFile(text: string): FileNotebook | null {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  const o = raw as Partial<FileNotebook> & { deleted?: boolean };
  if (!o || typeof o !== 'object' || o.v !== 1 || o.deleted || !Array.isArray(o.order) || !o.pages || typeof o.pages !== 'object') return null;
  const pages: Record<string, FilePage> = Object.create(null);
  const order: string[] = [];
  for (const id of o.order) {
    const p = (o.pages as Record<string, FilePage>)[id];
    if (!isPageId(id) || pages[id] || !p || !Number.isInteger(p.rev) || typeof p.data !== 'string' || !Number.isInteger(p.bytes)) continue;
    pages[id] = { rev: p.rev, data: p.data, bytes: p.bytes, at: Number(p.at) || 0 };
    order.push(id);
  }
  return { v: 1, title: typeof o.title === 'string' ? o.title.slice(0, MAX_TITLE) : '', rev: Number.isInteger(o.rev) ? o.rev! : 0, order: order.slice(0, MAX_PAGES), pages, at: Number(o.at) || 0 };
}

interface Entry { nb: FileNotebook | null; dirty: boolean; disk: number }
/** Primera implementación: un fichero JSON atómico (tmp + rename, 0600) por (cuenta, libreta), con caché pequeña en memoria. */
export class FileNotebookStore implements NotebookStore {
  readonly dir: string;
  #cache = new Map<string, Entry>();
  #disk = new Map<string, number>();
  #total = 0;
  #timer: NodeJS.Timeout | null = null;
  readonly maxCached: number;
  constructor(dataDir: string, { maxCached = 200 } = {}) {
    this.dir = dataDir; this.maxCached = maxCached;
    mkdirSync(dataDir, { recursive: true });
    // Solo tamaños (stat), sin leer contenido: el arranque no depende de cuántas libretas haya.
    for (const f of readdirSync(dataDir)) {
      if (!/^nb-acc_[0-9a-f]{32}-\d\.json$/.test(f)) continue;
      try { const n = statSync(join(dataDir, f)).size; this.#disk.set(f, n); this.#total += n; } catch { /* desapareció */ }
    }
  }
  /** Libretas cargadas en memoria ahora mismo (para pruebas y diagnóstico). */
  get loaded() { return this.#cache.size; }
  #file(account: string, slot: number) {
    if (!ACCOUNT_RE.test(account) || kindOf(slot) === null) throw new Error('Identificador de libreta no válido.');
    return `nb-${account}-${slot}.json`;
  }
  #get(account: string, slot: number): Entry {
    const f = this.#file(account, slot);
    let e = this.#cache.get(f);
    if (e) { this.#cache.delete(f); this.#cache.set(f, e); return e; }
    let nb: FileNotebook | null = null;
    const path = join(this.dir, f);
    if (existsSync(path)) {
      try { nb = parseFile(readFileSync(path, 'utf8')); } catch (err) { console.error('[notebooks] no se pudo leer una libreta:', (err as Error).name); }
    }
    e = { nb, dirty: false, disk: this.#disk.get(f) ?? 0 };
    this.#cache.set(f, e);
    this.#evict();
    return e;
  }
  #evict() {
    if (this.#cache.size <= this.maxCached) return;
    for (const [k, e] of this.#cache) { if (this.#cache.size <= this.maxCached) break; if (!e.dirty) this.#cache.delete(k); }
  }
  #touch(account: string, slot: number, e: Entry) {
    const f = this.#file(account, slot);
    const est = diskOf(e.nb);
    this.#total += est - e.disk; e.disk = est; this.#disk.set(f, est);
    e.dirty = true;
    if (!this.#timer) { this.#timer = setTimeout(() => { this.#timer = null; this.flush(); }, 300); this.#timer.unref?.(); }
  }
  async list(account: string) { return NOTEBOOK_LAYOUT.map((_, slot) => meta(slot, this.#get(account, slot).nb)); }
  async getPage(account: string, slot: number, pageId: string): Promise<PageRec | null> {
    const nb = this.#get(account, slot).nb; const p = nb && isPageId(pageId) ? nb.pages[pageId] : undefined;
    return p ? { id: pageId, rev: p.rev, data: p.data, bytes: p.bytes, at: p.at } : null;
  }
  async accountBytes(account: string) { let n = 0; for (let s = 0; s < NOTEBOOK_LAYOUT.length; s++) n += bytesOf(this.#get(account, s).nb); return n; }
  totalBytes() { return this.#total; }
  async putPage(account: string, slot: number, pageId: string, { baseRev, data, bytes, after, now, limits }: PutInput): Promise<PutResult> {
    const e = this.#get(account, slot);
    const cur = e.nb?.pages[pageId];
    if ((cur?.rev ?? 0) !== baseRev) return { ok: false, reason: 'conflict', current: cur ? { id: pageId, rev: cur.rev, data: cur.data, bytes: cur.bytes, at: cur.at } : null };
    const nb = e.nb ?? blank(now);
    if (!cur && nb.order.length >= MAX_PAGES) return { ok: false, reason: 'pages' };
    const delta = bytes - (cur?.bytes ?? 0);
    if (bytesOf(nb) + delta > limits.notebook) return { ok: false, reason: 'notebook' };
    if (delta > 0 && (await this.accountBytes(account)) + delta > limits.account) return { ok: false, reason: 'account' };
    const diskDelta = data.length - (cur?.data.length ?? 0) + (cur ? 0 : 80) + (e.nb ? 0 : 200);
    if (diskDelta > 0 && this.#total + diskDelta > limits.total) return { ok: false, reason: 'total' };
    nb.pages[pageId] = { rev: baseRev + 1, data, bytes, at: now };
    if (!cur) {
      const k = after ? nb.order.indexOf(after) : -1;
      if (k >= 0) nb.order.splice(k + 1, 0, pageId); else nb.order.push(pageId);
      nb.rev++;
    }
    nb.at = now; e.nb = nb;
    this.#touch(account, slot, e);
    return { ok: true, page: { id: pageId, rev: baseRev + 1, bytes, at: now }, notebook: meta(slot, nb) };
  }
  async deletePage(account: string, slot: number, pageId: string, now: number) {
    const e = this.#get(account, slot);
    if (e.nb && e.nb.pages[pageId]) {
      delete e.nb.pages[pageId]; e.nb.order = e.nb.order.filter((x) => x !== pageId); e.nb.rev++; e.nb.at = now;
      this.#touch(account, slot, e);
    }
    return meta(slot, e.nb);
  }
  async setTitle(account: string, slot: number, title: string, now: number) {
    const e = this.#get(account, slot);
    e.nb ??= blank(now); e.nb.title = title; e.nb.rev++; e.nb.at = now;
    this.#touch(account, slot, e);
    return meta(slot, e.nb);
  }
  async clear(account: string, slot: number, now: number) {
    const e = this.#get(account, slot);
    if (e.nb && e.nb.order.length) { e.nb.pages = Object.create(null); e.nb.order = []; e.nb.rev++; e.nb.at = now; this.#touch(account, slot, e); }
    return meta(slot, e.nb);
  }
  async remove(account: string, slot: number) {
    const e = this.#get(account, slot);
    if (e.nb || existsSync(join(this.dir, this.#file(account, slot)))) { e.nb = null; this.#touch(account, slot, e); }
    return meta(slot, null);
  }
  forget(account: string) {
    if (!ACCOUNT_RE.test(account)) return;
    for (let slot = 0; slot < NOTEBOOK_LAYOUT.length; slot++) {
      const f = this.#file(account, slot);
      if (!existsSync(join(this.dir, f)) && !this.#cache.get(f)?.nb) continue;
      const e = this.#get(account, slot); e.nb = null; this.#touch(account, slot, e);
    }
  }
  /** Escribe lo pendiente (también al apagar el servidor). */
  flush() {
    if (this.#timer) { clearTimeout(this.#timer); this.#timer = null; }
    for (const [f, e] of this.#cache) {
      if (!e.dirty) continue;
      const text = e.nb ? JSON.stringify(e.nb) : TOMBSTONE;
      const path = join(this.dir, f), tmp = `${path}.${process.pid}.tmp`;
      try {
        writeFileSync(tmp, text, { mode: 0o600 }); renameSync(tmp, path);
        e.dirty = false;
        const n = Buffer.byteLength(text); this.#total += n - e.disk; e.disk = n; this.#disk.set(f, n);
      } catch (err) { console.error('[notebooks] no se pudo guardar una libreta:', (err as Error).name); }
    }
    this.#evict();
  }
}

// ───────────── examen ─────────────
/** ¿Tiene ESTA cuenta un examen activo ahora? Lo decide el servidor (fase C: sesiones de examen). null = no. */
export interface ExamGate {
  active(accountId: string): { examId: string; allowPaste: boolean } | null;
  /** Prórroga tras terminar: las libretas de examen aún admiten escrituras (el último guardado de la cola). Opcional. */
  lingering?(accountId: string): boolean;
}
/** Puerta con inicio y fin pedidos por el cliente (server/exam-sessions.ts). Sin estos métodos, las rutas de examen dan 404. */
export interface ExamControl extends ExamGate {
  state(accountId: string): { examId: string; allowPaste: boolean; startedAt: number; until: number; token: string } | null;
  start(accountId: string, examId: string): { examId: string; allowPaste: boolean; startedAt: number; until: number; token: string };
  /** Termina solo si `token` es la ficha vigente; devuelve si terminó. */
  finish(accountId: string, token: string): boolean;
}
const TOKEN_RE = /^[0-9a-f]{32}$/;

// ───────────── HTTP ─────────────
export function notebookLimits(env: NodeJS.ProcessEnv = process.env): NotebookLimits {
  return {
    page: envInt('NOTEBOOK_PAGE_MAX_KB', 100, env) * 1024,
    notebook: envInt('NOTEBOOK_MAX_KB', 3072, env) * 1024,
    account: envInt('NOTEBOOK_ACCOUNT_MAX_KB', 15_360, env) * 1024,
    total: envInt('NOTEBOOK_TOTAL_MAX_MB', 600, env) * 1024 * 1024,
    savesPerMin: envInt('NOTEBOOK_SAVES_PER_MIN', 60, env),
    savesPerIpMin: envInt('NOTEBOOK_SAVES_PER_IP_MIN', 300, env),
    readsPerMin: envInt('NOTEBOOK_READS_PER_MIN', 240, env),
    examPerMin: envInt('NOTEBOOK_EXAM_PER_MIN', 20, env),
  };
}

const MESSAGES = {
  page: (kb: number) => `Esta página es demasiado grande para guardarla (máximo ${kb} KB comprimidos). Borra algo o sigue en otra página: lo escrito no se pierde.`,
  pages: `Esta libreta ya tiene ${MAX_PAGES} páginas. Borra alguna o usa otra libreta.`,
  notebook: (kb: number) => `Esta libreta está llena (máximo ${Math.round(kb / 1024 * 10) / 10} MB). Borra alguna página o usa otra libreta: lo escrito no se pierde.`,
  account: (kb: number) => `Tus libretas están llenas (máximo ${Math.round(kb / 1024)} MB entre todas). Borra páginas que ya no necesites.`,
  total: 'El servidor no admite más páginas ahora mismo. Tu página sigue en el editor; avisa a tu profesor.',
};

class HttpError extends Error { status: number; code?: string; extra?: Record<string, unknown>; constructor(status: number, msg: string, code?: string, extra?: Record<string, unknown>) { super(msg); this.status = status; this.code = code; this.extra = extra; } }
const deny = (status: number, msg: string, code?: string, extra?: Record<string, unknown>): never => { throw new HttpError(status, msg, code, extra); };

function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  if (res.headersSent) return void res.end();
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(body));
}
async function readBody(req: IncomingMessage, max: number, tooBig = 'La petición es demasiado grande.'): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []; let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > max) deny(413, tooBig, 'page');
    chunks.push(c as Buffer);
  }
  let v: unknown;
  try { v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return deny(400, 'JSON no válido.'); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) deny(400, 'Se esperaba un objeto JSON.');
  return v as Record<string, unknown>;
}
const gunzipCapped = (buf: Buffer, max: number) => new Promise<Buffer>((ok, ko) => gunzip(buf, { maxOutputLength: max }, (e, out) => (e ? ko(e) : ok(out))));
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;

export interface NotebooksDeps {
  accounts: AccountStore; guard: { ip(req: IncomingMessage): string }; store: NotebookStore; exam: ExamGate | ExamControl;
  limits?: Partial<NotebookLimits>; env?: NodeJS.ProcessEnv; now?: () => number;
}

export function createNotebooksApi({ accounts, guard, store, exam, limits: over = {}, env = process.env, now = Date.now }: NotebooksDeps) {
  const L: NotebookLimits = { ...notebookLimits(env), ...over };
  const saves = new SlidingLimiter(L.savesPerMin, MIN), savesIp = new SlidingLimiter(L.savesPerIpMin, MIN), reads = new SlidingLimiter(L.readsPerMin, MIN);
  const examCalls = new SlidingLimiter(L.examPerMin, MIN);
  const sweeper = setInterval(() => { saves.sweep(); savesIp.sweep(); reads.sweep(); examCalls.sweep(); }, 10 * MIN); sweeper.unref?.();
  const ownerOf = (id: string) => createHash('sha256').update(`dt-notebook:${id}`).digest('hex').slice(0, 16);

  /** Bloqueo de un hueco para esta cuenta ahora mismo (null = abierta). `write`: es una escritura (cuenta la prórroga). */
  function lock(accountId: string, slot: number, write = false): 'exam-only' | 'exam-running' | null {
    const ex = exam.active(accountId);
    // Prórroga tras terminar: solo ESCRITURAS en las de examen, para que el último guardado de la cola llegue. Leer y la
    // lista ya las dan por cerradas (el libro de examen ya no se muestra).
    if (kindOf(slot) === 'exam') return ex || (write && exam.lingering?.(accountId)) ? null : 'exam-only';
    // Las de estudio se abren en cuanto termina el examen, también durante la prórroga: si siguieran bloqueadas, un guardado
    // de estudio en ese minuto recibiría 403 y la cola (sync.ts) lo dejaría parado como «locked» hasta recargar.
    return ex ? 'exam-running' : null;
  }
  const LOCK_MSG = { 'exam-only': 'Esta libreta solo se abre durante un examen.', 'exam-running': 'Durante el examen solo puedes usar las libretas de examen.' };

  async function route(req: IncomingMessage, res: ServerResponse, path: string) {
    const who = identify(accounts, req);
    if (who.kind !== 'account') return deny(401, 'Inicia sesión para usar tus libretas.');
    const acc = who.account.id;
    const ip = guard.ip(req);
    const write = req.method === 'POST';
    // Examen: empezar (o reanudar) y terminar. Solo cambia qué libretas están abiertas; nunca toca su contenido.
    // Va ANTES de los límites de guardado y con el suyo propio: avisar del examen no resta guardados de páginas.
    if (path === '/api/notebooks/exam/start' || path === '/api/notebooks/exam/finish') {
      const ctl = 'start' in exam ? exam : null;
      if (!ctl) return deny(404, 'No existe.');
      if (!write) return deny(405, 'Método no permitido.');
      if (!sameOriginJson(req)) deny(403, 'Petición no válida.');
      if (!examCalls.take(acc)) deny(429, 'Demasiadas peticiones. Espera un momento.', 'rate', { retryAfter: examCalls.retryAfter(acc) });
      const body = await readBody(req, 512);
      if (path.endsWith('/finish')) {
        // Sin la ficha vigente no se termina nada (aviso rezagado de otra pestaña o de un efecto anterior): 200 con el estado actual.
        const ended = typeof body.token === 'string' && TOKEN_RE.test(body.token) ? ctl.finish(acc, body.token) : false;
        const cur = ctl.state(acc);
        return json(res, 200, { ended, exam: cur ? { active: true, examId: cur.examId, allowPaste: cur.allowPaste, until: cur.until } : { active: false, allowPaste: true } });
      }
      if (!isExamId(body.examId)) deny(400, 'Ese examen no existe.');
      const st = ctl.start(acc, body.examId as string);
      return json(res, 200, { exam: { active: true, examId: st.examId, allowPaste: st.allowPaste, until: st.until, token: st.token } });
    }
    if (write) {
      if (!sameOriginJson(req)) deny(403, 'Petición no válida.');
      for (const [lim, key] of [[saves, acc], [savesIp, ip]] as const) {
        if (!lim.take(key)) deny(429, `Vas muy rápido guardando. Espera ${lim.retryAfter(key)} s; lo escrito no se pierde.`, 'rate', { retryAfter: lim.retryAfter(key) });
      }
    } else if (req.method === 'GET') {
      if (!reads.take(acc)) deny(429, 'Demasiadas peticiones. Espera un momento.', 'rate', { retryAfter: reads.retryAfter(acc) });
    } else return deny(405, 'Método no permitido.');

    if (path === '/api/notebooks') {
      if (write) return deny(405, 'Método no permitido.');
      const ex = exam.active(acc);
      const list = await store.list(acc);
      return json(res, 200, {
        owner: ownerOf(acc), maxPages: MAX_PAGES, page: { w: PAGE_W, h: PAGE_H },
        limits: { page: L.page, notebook: L.notebook, account: L.account },
        usage: list.reduce((s, n) => s + n.bytes, 0),
        exam: { active: !!ex, allowPaste: ex ? ex.allowPaste : true },
        notebooks: list.map((n) => { const why = lock(acc, n.slot); return why ? { slot: n.slot, kind: n.kind, locked: true, reason: why } : n; }),
      });
    }
    const m = /^\/api\/notebooks\/(\d)\/(?:page\/([^/]+)(\/delete)?|(title|clear|delete))$/.exec(path);
    const slot = m ? Number(m[1]) : -1;
    if (!m || kindOf(slot) === null || (m[2] !== undefined && !isPageId(m[2]))) return deny(404, 'No existe.');
    const why = lock(acc, slot, write);
    if (why) deny(403, LOCK_MSG[why], 'locked');
    const pageId = m[2], t = now();

    if (pageId && !m[3]) {
      if (!write) {
        const p = await store.getPage(acc, slot, pageId);
        return p ? json(res, 200, p) : deny(404, 'Esa página no existe.', 'missing');
      }
      const body = await readBody(req, Math.ceil(L.page / 3) * 4 + 2048, MESSAGES.page(Math.round(L.page / 1024)));
      const { baseRev, data, after } = body;
      if (!Number.isInteger(baseRev) || (baseRev as number) < 0) deny(400, 'Versión no válida.');
      if (after !== undefined && !isPageId(after)) deny(400, 'Posición no válida.');
      if (typeof data !== 'string' || !data || data.length % 4 !== 0 || !B64.test(data)) deny(400, 'La página no se pudo leer.');
      const gz = Buffer.from(data as string, 'base64');
      if (gz.length > L.page) deny(413, MESSAGES.page(Math.round(L.page / 1024)), 'page');
      let text: string;
      try { text = (await gunzipCapped(gz, DOC_LIMITS.docBytes)).toString('utf8'); } catch (e) {
        if ((e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE' || e instanceof RangeError) deny(413, MESSAGES.page(Math.round(L.page / 1024)), 'page');
        return deny(400, 'La página no se pudo leer.');
      }
      let doc: unknown;
      try { doc = JSON.parse(text); } catch { return deny(400, 'La página no se pudo leer.'); }
      const v = validatePageDoc(doc);
      if (!v.ok) deny(400, `La página no es válida: ${v.error}`);
      const r = await store.putPage(acc, slot, pageId, { baseRev: baseRev as number, data: data as string, bytes: gz.length, after: after as string | undefined, now: t, limits: L });
      if (!r.ok) {
        if (r.reason === 'conflict') return deny(409, 'Esta página cambió en otra pestaña o dispositivo.', 'conflict', { current: r.current });
        const msg = r.reason === 'pages' ? MESSAGES.pages : r.reason === 'notebook' ? MESSAGES.notebook(L.notebook / 1024) : r.reason === 'account' ? MESSAGES.account(L.account / 1024) : MESSAGES.total;
        return deny(413, msg, r.reason);
      }
      return json(res, 200, { page: r.page, notebook: r.notebook, usage: await store.accountBytes(acc) });
    }
    if (!write) return deny(405, 'Método no permitido.');
    const body = await readBody(req, 1024);
    if (pageId) return json(res, 200, { notebook: await store.deletePage(acc, slot, pageId, t) });
    if (m[4] === 'title') {
      if (typeof body.title !== 'string') deny(400, 'Título no válido.');
      const title = cleanNoteText(body.title as string).replace(/\n/g, ' ').trim();
      if (title.length > MAX_TITLE) deny(400, `El título admite como mucho ${MAX_TITLE} caracteres.`);
      return json(res, 200, { notebook: await store.setTitle(acc, slot, title, t) });
    }
    if (m[4] === 'clear') return json(res, 200, { notebook: await store.clear(acc, slot, t) });
    return json(res, 200, { notebook: await store.remove(acc, slot) });
  }

  const handler = (req: IncomingMessage, res: ServerResponse): boolean => {
    const path = new URL(req.url || '/', 'http://x').pathname;
    if (path !== '/api/notebooks' && !path.startsWith('/api/notebooks/')) return false;
    if (new URL(req.url || '/', 'http://x').search) { json(res, 404, { error: 'No existe.' }); return true; }
    route(req, res, path).catch((e: unknown) => {
      if (e instanceof HttpError) return json(res, e.status, { error: e.message, ...(e.code ? { code: e.code } : {}), ...e.extra }, e.status === 429 ? { 'Retry-After': String(e.extra?.retryAfter ?? 60) } : {});
      console.error('[notebooks] error interno:', (e as Error)?.name ?? 'desconocido');
      json(res, 500, { error: 'Error interno al guardar la libreta. Inténtalo de nuevo.' });
    });
    return true;
  };
  return Object.assign(handler, {
    flush: () => store.flush(),
    forget: (id: string) => store.forget(id),
    limits: L,
  });
}
