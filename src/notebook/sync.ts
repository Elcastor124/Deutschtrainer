// Cola de guardado de las libretas: autoguardado por página con espera (1,5 s tras el último cambio), un envío a la vez por página,
// reintentos con espera creciente si no hay conexión, conflictos de versión (rev) sin sobrescribir en silencio y copia local de lo
// pendiente para no perder nada al recargar. La copia local va por cuenta (`owner`, un hash opaco que da el servidor) y se purga al
// cerrar sesión: en un ordenador compartido otro alumno no ve lo de otro.

export type SyncStatus = 'saved' | 'saving' | 'offline' | 'error';
export interface ServerPage { id: string; rev: number; data: string; bytes: number; at: number }
export interface PendingItem { slot: number; pageId: string; baseRev: number; data: string; bytes: number; after?: string }
export type QueueEvent =
  | { type: 'status'; status: SyncStatus }
  | { type: 'saved'; slot: number; pageId: string; rev: number; notebook: unknown; usage?: number }
  | { type: 'conflict'; slot: number; pageId: string; current: ServerPage | null }
  | { type: 'reload'; slot: number; pageId: string; current: ServerPage | null }
  | { type: 'limit'; slot: number; pageId: string; code: string; error: string }
  | { type: 'locked'; slot: number; pageId: string; error: string }
  | { type: 'auth'; error: string };
type Encode = () => Promise<{ data: string; bytes: number }>;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export interface QueueDeps { fetch?: typeof fetch; storage?: Store | null; owner: string; debounceMs?: number }

const BACKOFF = [1000, 2000, 4000, 8000, 16_000, 30_000];
interface PageState {
  slot: number; pageId: string; rev: number; after?: string;
  encode?: Encode; item?: PendingItem; inflight?: Promise<void>; again?: boolean;
  timer?: ReturnType<typeof setTimeout>; retry?: ReturnType<typeof setTimeout>; attempt: number; offline?: boolean;
  blocked?: 'conflict' | 'limit' | 'locked' | 'auth'; conflict?: ServerPage | null;
}

export class SaveQueue {
  #fetch: typeof fetch;
  #storage: Store | null;
  #key: string;
  #debounce: number;
  #pages = new Map<string, PageState>();
  #listeners = new Set<(e: QueueEvent) => void>();
  #status: SyncStatus = 'saved';
  #dead = false;

  constructor({ fetch: f = globalThis.fetch.bind(globalThis), storage = null, owner, debounceMs = 1500 }: QueueDeps) {
    this.#fetch = f; this.#storage = storage; this.#key = `dt:nb:q:${owner}`; this.#debounce = debounceMs;
    try {
      const raw = JSON.parse(storage?.getItem(this.#key) ?? 'null') as { items?: PendingItem[] } | null;
      for (const it of raw?.items ?? []) {
        if (!it || !Number.isInteger(it.slot) || typeof it.pageId !== 'string' || typeof it.data !== 'string' || !Number.isInteger(it.baseRev)) continue;
        this.#pages.set(`${it.slot}:${it.pageId}`, { slot: it.slot, pageId: it.pageId, rev: it.baseRev, after: it.after, item: it, attempt: 0 });
      }
    } catch { /* copia local ilegible: se ignora */ }
    this.#refresh();
  }

  get status() { return this.#status; }
  on(fn: (e: QueueEvent) => void) { this.#listeners.add(fn); return () => { this.#listeners.delete(fn); }; }
  #emit(e: QueueEvent) { for (const fn of this.#listeners) { try { fn(e); } catch { /* un oyente roto no para la cola */ } } }
  #refresh() {
    const all = [...this.#pages.values()];
    const s: SyncStatus = all.some((p) => p.blocked) ? 'error' : all.some((p) => p.offline) ? 'offline'
      : all.some((p) => p.item || p.encode || p.inflight || p.timer) ? 'saving' : 'saved';
    if (s !== this.#status) { this.#status = s; this.#emit({ type: 'status', status: s }); }
  }
  #persist() {
    if (!this.#storage) return;
    const items = [...this.#pages.values()].map((p) => p.item).filter((x): x is PendingItem => !!x);
    try { if (items.length) this.#storage.setItem(this.#key, JSON.stringify({ items })); else this.#storage.removeItem(this.#key); }
    catch { /* almacenamiento lleno o bloqueado: lo pendiente sigue en memoria */ }
  }
  #state(slot: number, pageId: string, baseRev = 0): PageState {
    const k = `${slot}:${pageId}`;
    let p = this.#pages.get(k);
    if (!p) { p = { slot, pageId, rev: baseRev, attempt: 0 }; this.#pages.set(k, p); }
    return p;
  }

  /** Última versión conocida del servidor para esa página. */
  rev(slot: number, pageId: string) { return this.#pages.get(`${slot}:${pageId}`)?.rev; }
  /** Lo pendiente de enviar para esa página (p. ej. recuperado tras recargar), o null. */
  pendingFor(slot: number, pageId: string): PendingItem | null { return this.#pages.get(`${slot}:${pageId}`)?.item ?? null; }
  /** ¿Hay algo de esa página que no ha llegado al servidor? */
  isDirty(slot: number, pageId: string) { const p = this.#pages.get(`${slot}:${pageId}`); return !!(p && (p.item || p.encode || p.inflight)); }

  /** La página cambió: se guarda 1,5 s después del último cambio. `encode` se llama al enviar (siempre la versión más reciente). */
  schedule(slot: number, pageId: string, baseRev: number, encode: Encode, after?: string) {
    if (this.#dead) return;
    const p = this.#state(slot, pageId, baseRev);
    p.encode = encode; if (after) p.after = after;
    if (p.blocked === 'limit') p.blocked = undefined; // tras un cambio se vuelve a intentar (quizá ya cabe)
    if (p.timer) clearTimeout(p.timer);
    p.timer = setTimeout(() => { p.timer = undefined; void this.#send(p); }, this.#debounce);
    this.#refresh();
  }
  /** Envía ya todo lo pendiente (al cerrar la libreta, al volver la conexión o tras recargar). */
  async flushNow() {
    const jobs: Promise<void>[] = [];
    for (const p of this.#pages.values()) {
      if (p.timer) { clearTimeout(p.timer); p.timer = undefined; }
      if (p.retry) { clearTimeout(p.retry); p.retry = undefined; }
      if (p.encode || p.item) jobs.push(this.#send(p));
      else if (p.inflight) jobs.push(p.inflight);
    }
    await Promise.all(jobs);
    this.#refresh();
  }

  async #prepare(p: PageState) {
    if (p.encode) {
      const enc = p.encode; p.encode = undefined;
      const { data, bytes } = await enc();
      p.item = { slot: p.slot, pageId: p.pageId, baseRev: p.rev, data, bytes, ...(p.after ? { after: p.after } : {}) };
      this.#persist();
    } else if (p.item) p.item = { ...p.item, baseRev: p.rev };
  }

  #send(p: PageState): Promise<void> {
    if (this.#dead || p.blocked) return Promise.resolve();
    if (p.inflight) { p.again = true; return p.inflight; }
    const run = (async () => {
      await this.#prepare(p);
      const item = p.item; if (!item) return;
      let res: Response | null = null, body: Record<string, unknown> = {};
      try {
        res = await this.#fetch(`/api/notebooks/${item.slot}/page/${item.pageId}`, {
          method: 'POST', cache: 'no-store', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...this.#session() },
          body: JSON.stringify({ baseRev: item.baseRev, data: item.data, ...(item.after ? { after: item.after } : {}) }),
        });
        body = await res.json().catch(() => ({}));
      } catch { res = null; }
      if (this.#dead) return;
      if (!res) return this.#retry(p, true);
      p.offline = false;
      if (res.ok) {
        const page = body.page as { rev: number };
        p.rev = page.rev; p.attempt = 0; p.after = undefined;
        if (p.item === item) p.item = undefined;
        this.#persist();
        this.#emit({ type: 'saved', slot: p.slot, pageId: p.pageId, rev: page.rev, notebook: body.notebook, usage: body.usage as number | undefined });
        return;
      }
      const error = typeof body.error === 'string' ? body.error : 'No se pudo guardar la página.';
      if (res.status === 409) {
        const current = (body.current ?? null) as ServerPage | null;
        if (current && current.data === item.data) { p.rev = current.rev; if (p.item === item) p.item = undefined; this.#persist(); this.#emit({ type: 'saved', slot: p.slot, pageId: p.pageId, rev: current.rev, notebook: null }); return; }
        p.blocked = 'conflict'; p.conflict = current;
        this.#emit({ type: 'conflict', slot: p.slot, pageId: p.pageId, current });
        return;
      }
      if (res.status === 413) { p.blocked = 'limit'; this.#emit({ type: 'limit', slot: p.slot, pageId: p.pageId, code: String(body.code ?? 'page'), error }); return; }
      // Página que el servidor no acepta (p. ej. una versión del editor más nueva que la del servidor): avisar y esperar a un cambio.
      if (res.status === 400) { p.blocked = 'limit'; this.#emit({ type: 'limit', slot: p.slot, pageId: p.pageId, code: 'invalid', error }); return; }
      if (res.status === 403) { p.blocked = 'locked'; this.#emit({ type: 'locked', slot: p.slot, pageId: p.pageId, error }); return; }
      if (res.status === 401) { p.blocked = 'auth'; this.#emit({ type: 'auth', error }); return; }
      if (res.status === 429) { const s = Number(res.headers.get('retry-after')) || Number(body.retryAfter) || 10; return this.#retry(p, false, s * 1000); }
      // 502/503/504: el servidor no responde detrás del proxy (reinicio, despliegue): para el alumno es «sin conexión».
      return this.#retry(p, res.status >= 502 && res.status <= 504); // 5xx u otros: se reintenta
    })().finally(() => {
      p.inflight = undefined; this.#refresh();
      if (p.again && !p.blocked) { p.again = false; if (!p.timer) void this.#send(p); }
    });
    p.inflight = run;
    this.#refresh();
    return run;
  }
  #retry(p: PageState, offline: boolean, wait?: number) {
    p.offline = offline;
    const ms = wait ?? BACKOFF[Math.min(p.attempt, BACKOFF.length - 1)];
    p.attempt++;
    if (p.retry) clearTimeout(p.retry);
    p.retry = setTimeout(() => { p.retry = undefined; void this.#send(p); }, ms);
  }
  #session(): Record<string, string> {
    try { const s = this.#storage?.getItem('dt:student-session'); return s ? { 'X-Student-Session': s } : {}; } catch { return {}; }
  }

  /** Resolver un conflicto: «mine» impone lo local sobre la versión del servidor; «server» descarta lo local y adopta la del servidor. */
  async resolve(slot: number, pageId: string, choice: 'mine' | 'server') {
    const p = this.#pages.get(`${slot}:${pageId}`);
    if (!p || p.blocked !== 'conflict') return;
    const current = p.conflict ?? null;
    p.rev = current?.rev ?? 0; p.blocked = undefined; p.conflict = undefined;
    if (choice === 'mine') { await this.#send(p); this.#refresh(); return; }
    p.item = undefined; p.encode = undefined;
    if (p.timer) { clearTimeout(p.timer); p.timer = undefined; }
    this.#persist();
    this.#emit({ type: 'reload', slot, pageId, current });
    this.#refresh();
  }
  /** Tras un aviso de límite, de bloqueo o de sesión: permitir un nuevo intento manual. */
  unblock(slot: number, pageId: string) { const p = this.#pages.get(`${slot}:${pageId}`); if (p && p.blocked && p.blocked !== 'conflict') { p.blocked = undefined; void this.#send(p); } }
  /** Página borrada: se olvida lo pendiente de ella. */
  forget(slot: number, pageId: string) {
    const p = this.#pages.get(`${slot}:${pageId}`); if (!p) return;
    if (p.timer) clearTimeout(p.timer); if (p.retry) clearTimeout(p.retry);
    this.#pages.delete(`${slot}:${pageId}`); this.#persist(); this.#refresh();
  }
  /** Cierre de sesión: se borra TODO lo local de esta cuenta (también lo no enviado). */
  purge() {
    for (const p of this.#pages.values()) { if (p.timer) clearTimeout(p.timer); if (p.retry) clearTimeout(p.retry); }
    this.#pages.clear(); this.#dead = true;
    try { this.#storage?.removeItem(this.#key); } catch { /* nada */ }
    this.#refresh();
  }
  /** Para la cola sin borrar la copia local (la página se cierra o se recarga). */
  dispose() { for (const p of this.#pages.values()) { if (p.timer) clearTimeout(p.timer); if (p.retry) clearTimeout(p.retry); } this.#dead = true; }
}
