// Deutsch Deck · salas de clase. El juego corre entero en el navegador (public/deck/index.html); el servidor solo
// junta a la clase: el profesor crea la sala (código de 4 letras), los alumnos entran con su nombre, el profesor da la
// salida y cada alumno informa de su partida. Gana la mejor partida (puntos de la run) de cada alumno.
//  - Todos juegan con la misma semilla: las mismas cartas y las mismas preguntas en el mismo orden.
//  - La sala dura lo que diga el profesor (5–45 min). Al acabar el tiempo se cierra sola y queda el podio.
//  - Crear sala pasa por el mismo control que las salas de los otros juegos (guard.admitCreate: clave o sesión de profe
//    si TEACHER_AUTH=required, límite por IP y tope global). Las salas vacías o terminadas liberan su hueco pronto.
//  - Antiabuso: altas por IP, tamaño de petición, nombres limpios, valores acotados. Las acciones con secreto (informe,
//    botones del profe) responden igual si la sala no existe que si el secreto no vale: no sirven para adivinar códigos.
//    Las puntuaciones las calcula el navegador: es un juego de clase, no un examen (ver docs/DEUTSCH_DECK.md).
// Se guarda en DATA_DIR/deck.json para sobrevivir a un reinicio en mitad de la clase.
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { SlidingLimiter } from './limits.ts';
import { TOPICS } from '../shared/rules.ts';
import type { Topic } from '../shared/types.ts';

/** Temas del Deck: los del banco común (shared/rules.ts) menos la lectura. Salen de ahí: un tema nuevo del banco entra solo
 * en el Deck y en sus salas. Son los mismos que GROUPS de scripts/build-deck.mjs (lo comprueba un test). */
export const DECK_GROUPS: readonly Topic[] = (Object.keys(TOPICS) as Topic[]).filter((t) => t !== 'lesen');
export const DECK_LIMITS = { players: 60, minMinutes: 3, maxMinutes: 45, roomTtlMs: 12 * 3_600_000, emptyTtlMs: 3_600_000, endedTtlMs: 2 * 3_600_000, maxRooms: 300, createPerHour: 10, joinPer10Min: 80, name: 16 } as const;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface DeckPlayer {
  id: string; name: string; token: string; joinedAt: number; seen: number;
  best: number; bestStage: number; score: number; stage: number; runs: number; correct: number; answered: number;
  /** Aciertos y preguntas por tema (para el resumen del profe). */
  tq?: Record<string, [number, number]>;
  /** Puntos sumados en todas sus partidas (para el objetivo común de la clase). */
  earned?: number;
  /** Cartas de otros jugadores que aún no ha recibido. */
  inbox?: DeckHex[];
  lastAct?: number;
}
/** Carta de interacción: Zeitbombe, Taschendieb, Nebel o Geschenk. */
export interface DeckHex { id: string; kind: DeckAct; from: string; at: number }
export const DECK_ACTS = ['bomb', 'thief', 'fog', 'gift'] as const;
export type DeckAct = (typeof DECK_ACTS)[number];
/** Objetivo común: cada «tramo» de puntos de toda la clase da fichas a todos. Crece con el número de jugadores. */
export const goalStep = (players: number) => 1200 * Math.max(2, players);
export interface DeckRoom {
  code: string; key: string; seed: string; topics: string[]; minutes: number; createdAt: number; owner?: string;
  status: 'lobby' | 'live' | 'ended'; startedAt?: number; endsAt?: number; players: DeckPlayer[];
  /** Últimas interacciones (para el proyector). */
  feed?: { at: number; kind: DeckAct; from: string; to: string }[];
}
export interface DeckPublic {
  code: string; status: DeckRoom['status']; topics: string[]; minutes: number; seed: string; now: number; endsAt: number | null;
  /** Aciertos y preguntas de toda la clase por tema. */
  stats: Record<string, [number, number]>;
  /** Objetivo común: puntos de toda la clase, tamaño de cada tramo y tramos conseguidos. */
  goal: { total: number; step: number; reached: number };
  feed: { at: number; kind: DeckAct; from: string; to: string }[];
  players: { id: string; name: string; best: number; stage: number; bestStage: number; score: number; runs: number; correct: number; answered: number; live: boolean }[];
}

class DeckError extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }
const fail = (status: number, msg: string): never => { throw new DeckError(status, msg); };
/** Comparación en tiempo constante de secretos (token del alumno, clave del profe). */
export function sameSecret(a: unknown, b: string): boolean {
  if (typeof a !== 'string' || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
const int = (v: unknown, lo: number, hi: number, name: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(400, `Valor no válido: ${name}.`);
  return Math.max(lo, Math.min(hi, Math.round(v as number)));
};

/** Nombre visible: sin controles ni etiquetas, espacios normalizados, 1–16 caracteres. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, DECK_LIMITS.name).trim();
}
function cleanTopics(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw.filter((t): t is string => typeof t === 'string' && (DECK_GROUPS as readonly string[]).includes(t)) : [];
  return list.length ? [...new Set(list)] : [...DECK_GROUPS];
}

export class DeckRooms {
  rooms = new Map<string, DeckRoom>();
  readonly file: string | null;
  now: () => number;
  #timer: ReturnType<typeof setTimeout> | null = null;
  constructor(opts: { dataDir?: string; now?: () => number } = {}) {
    this.now = opts.now ?? Date.now;
    this.file = opts.dataDir ? join(opts.dataDir, 'deck.json') : null;
    if (this.file && existsSync(this.file)) {
      try {
        const raw = JSON.parse(readFileSync(this.file, 'utf8'));
        if (raw?.version === 1 && Array.isArray(raw.rooms)) for (const r of raw.rooms as DeckRoom[]) this.rooms.set(r.code, r);
      } catch (e) { console.error('[deck] no se pudo leer deck.json; se empieza vacío:', (e as Error).message); }
    }
    this.sweep();
  }
  save() {
    if (!this.file || this.#timer) return;
    this.#timer = setTimeout(() => { this.#timer = null; this.flush(); }, 400);
    this.#timer.unref?.();
  }
  flush() {
    if (!this.file) return;
    if (this.#timer) { clearTimeout(this.#timer); this.#timer = null; }
    try {
      mkdirSync(join(this.file, '..'), { recursive: true });
      const tmp = `${this.file}.${randomBytes(4).toString('hex')}.tmp`;
      writeFileSync(tmp, JSON.stringify({ version: 1, rooms: [...this.rooms.values()] }), { mode: 0o600 });
      renameSync(tmp, this.file);
    } catch (e) { console.error('[deck] no se pudo guardar deck.json:', (e as Error).message); }
  }
  /** Fuera: salas de más de 12 h, salas sin nadie tras 1 h y salas terminadas hace más de 2 h. */
  sweep() {
    const t = this.now();
    for (const [code, r] of this.rooms) {
      this.#tick(r);
      const old = t - r.createdAt > DECK_LIMITS.roomTtlMs;
      const empty = !r.players.length && t - r.createdAt > DECK_LIMITS.emptyTtlMs;
      const done = r.status === 'ended' && t - (r.endsAt ?? r.createdAt) > DECK_LIMITS.endedTtlMs;
      if (old || empty || done) this.rooms.delete(code);
    }
  }
  /** Cierra la sala si ya pasó la hora. */
  #tick(r: DeckRoom) { if (r.status === 'live' && r.endsAt && this.now() >= r.endsAt) { r.status = 'ended'; this.save(); } }

  create(topics: unknown, minutes: unknown, owner?: string): DeckRoom {
    this.sweep();
    if (this.rooms.size >= DECK_LIMITS.maxRooms) fail(503, 'Hay demasiadas salas abiertas ahora mismo. Prueba en unos minutos.');
    let code = '';
    do { code = Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''); } while (this.rooms.has(code));
    const r: DeckRoom = {
      code, key: randomBytes(18).toString('base64url'), seed: randomBytes(6).toString('hex'), topics: cleanTopics(topics),
      minutes: typeof minutes === 'number' ? int(minutes, DECK_LIMITS.minMinutes, DECK_LIMITS.maxMinutes, 'minutos') : 15,
      createdAt: this.now(), status: 'lobby', players: [], ...(owner ? { owner } : {}),
    };
    this.rooms.set(code, r); this.save();
    return r;
  }
  get(code: unknown): DeckRoom | null {
    if (typeof code !== 'string' || !/^[A-Z2-9]{4}$/.test(code.toUpperCase())) return null;
    const r = this.rooms.get(code.toUpperCase()) ?? null;
    if (r) this.#tick(r);
    return r;
  }
  #owner(r: DeckRoom, key: unknown) { if (!sameSecret(key, r.key)) fail(403, 'Solo quien creó la sala puede hacer esto.'); }
  start(r: DeckRoom, key: unknown, topics?: unknown, minutes?: unknown) {
    this.#owner(r, key);
    if (r.status === 'live') return r;
    if (topics !== undefined) r.topics = cleanTopics(topics);
    if (minutes !== undefined) r.minutes = int(minutes, DECK_LIMITS.minMinutes, DECK_LIMITS.maxMinutes, 'minutos');
    // Otra ronda en la misma sala: misma gente, partida nueva (otra semilla y marcadores a cero).
    if (r.status === 'ended') { r.seed = randomBytes(6).toString('hex'); r.feed = []; for (const p of r.players) Object.assign(p, { best: 0, bestStage: 0, score: 0, stage: 0, runs: 0, correct: 0, answered: 0, tq: {}, earned: 0, inbox: [] }); }
    r.status = 'live'; r.startedAt = this.now(); r.endsAt = r.startedAt + r.minutes * 60_000; this.save();
    return r;
  }
  end(r: DeckRoom, key: unknown) {
    this.#owner(r, key);
    if (r.status !== 'ended') { r.status = 'ended'; r.endsAt = this.now(); this.save(); }
    return r;
  }
  /** Minutos extra con la sala en marcha (o reabrirla si se acabó hace nada). */
  extend(r: DeckRoom, key: unknown, minutes: unknown) {
    this.#owner(r, key);
    const m = int(minutes, 1, 15, 'minutos');
    if (r.status !== 'live') fail(409, 'La sala no está en marcha.');
    r.endsAt = (r.endsAt ?? this.now()) + m * 60_000; this.save();
    return r;
  }
  join(r: DeckRoom, rawName: unknown): DeckPlayer {
    const base = cleanName(rawName);
    if (!base) fail(400, 'Escribe tu nombre.');
    if (r.status === 'ended') fail(409, 'Esta sala ya ha terminado.');
    if (r.players.length >= DECK_LIMITS.players) fail(409, 'La sala está llena.');
    let name = base, n = 2;
    const taken = (s: string) => r.players.some((p) => p.name.toLowerCase() === s.toLowerCase());
    while (taken(name)) name = `${base.slice(0, DECK_LIMITS.name - 3)} ${n++}`;
    const t = this.now();
    const p: DeckPlayer = { id: randomBytes(5).toString('hex'), name, token: randomBytes(18).toString('base64url'), joinedAt: t, seen: t, best: 0, bestStage: 0, score: 0, stage: 0, runs: 0, correct: 0, answered: 0 };
    r.players.push(p); this.save();
    return p;
  }
  player(r: DeckRoom, token: unknown): DeckPlayer {
    const p = r.players.find((x) => sameSecret(token, x.token));
    return p ?? fail(401, 'No estás en esta sala. Vuelve a entrar con el código.');
  }
  /** Informe de la partida de un alumno. `run` cuenta las partidas: una nueva empieza su marcador de cero. */
  report(r: DeckRoom, token: unknown, b: Record<string, unknown>) {
    const p = this.player(r, token);
    p.seen = this.now();
    if (r.status !== 'live') return p; // fuera de tiempo no cuenta
    const score = int(b.score, 0, 1e9, 'puntos'), stage = int(b.stage, 1, 99, 'ronda'), run = int(b.run, 1, 999, 'partida');
    // Puntos nuevos de verdad: lo que sube la partida en curso, o todo si es una partida nueva (para el objetivo común).
    const gain = run > p.runs ? score : run === p.runs ? Math.max(0, score - p.score) : 0;
    p.earned = Math.min(1e9, (p.earned ?? 0) + gain);
    if (run >= p.runs) { p.runs = run; p.score = score; p.stage = stage; }
    if (score > p.best || (score === p.best && stage > p.bestStage)) { p.best = score; p.bestStage = stage; }
    p.correct = int(b.correct, 0, 100_000, 'aciertos'); p.answered = Math.max(p.correct, int(b.answered, 0, 100_000, 'preguntas'));
    if (b.topics && typeof b.topics === 'object' && !Array.isArray(b.topics)) {
      const tq: Record<string, [number, number]> = {};
      for (const [t, v] of Object.entries(b.topics as Record<string, unknown>)) {
        if (!(DECK_GROUPS as readonly string[]).includes(t) || !Array.isArray(v) || v.length !== 2) continue;
        const n = int(v[1], 0, 100_000, 'preguntas'); tq[t] = [Math.min(n, int(v[0], 0, 100_000, 'aciertos')), n];
      }
      p.tq = tq;
    }
    this.save();
    return p;
  }
  /** Un jugador manda una carta a otro. Una cada 8 s por jugador; el buzón guarda como mucho 6. */
  act(r: DeckRoom, token: unknown, kind: unknown, target: unknown) {
    const p = this.player(r, token);
    if (r.status !== 'live') fail(409, 'La sala no está en marcha.');
    if (typeof kind !== 'string' || !(DECK_ACTS as readonly string[]).includes(kind)) fail(400, 'Esa carta no existe.');
    const to = typeof target === 'string' ? r.players.find((x) => x.id === target) : undefined;
    if (!to || to.id === p.id) fail(400, 'Elige a otro jugador de la sala.');
    const t = this.now();
    if (p.lastAct && t - p.lastAct < 8000) fail(429, 'Espera unos segundos antes de mandar otra carta.');
    const inbox = (to!.inbox ??= []);
    if (inbox.length >= 6) fail(409, `${to!.name} ya tiene demasiadas cartas pendientes.`);
    p.lastAct = t;
    inbox.push({ id: randomBytes(4).toString('hex'), kind: kind as DeckAct, from: p.name, at: t });
    (r.feed ??= []).push({ at: t, kind: kind as DeckAct, from: p.name, to: to!.name }); if (r.feed.length > 20) r.feed.splice(0, r.feed.length - 20);
    this.save();
    return p;
  }
  /** Entrega (y vacía) el buzón de un jugador. */
  takeInbox(p: DeckPlayer): DeckHex[] { const out = p.inbox ?? []; if (out.length) { p.inbox = []; this.save(); } return out; }
  view(r: DeckRoom): DeckPublic {
    this.#tick(r);
    const t = this.now();
    const players = r.players.map((p) => ({ id: p.id, name: p.name, best: p.best, stage: p.stage, bestStage: p.bestStage, score: p.score, runs: p.runs, correct: p.correct, answered: p.answered, live: t - p.seen < 25_000 }))
      .sort((a, b) => b.best - a.best || b.bestStage - a.bestStage || b.correct - a.correct || a.name.localeCompare(b.name));
    const stats: Record<string, [number, number]> = {};
    for (const p of r.players) for (const [k, [ok, n]] of Object.entries(p.tq ?? {})) { const s = (stats[k] ??= [0, 0]); s[0] += ok; s[1] += n; }
    const total = r.players.reduce((m, p) => m + (p.earned ?? 0), 0), step = goalStep(r.players.length);
    return { code: r.code, status: r.status, topics: r.topics, minutes: r.minutes, seed: r.seed, now: t, endsAt: r.endsAt ?? null, players, stats,
      goal: { total, step, reached: Math.floor(total / step) }, feed: (r.feed ?? []).slice(-8) };
  }
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 2048) fail(413, 'Petición demasiado grande.'); }
  try {
    const v: unknown = JSON.parse(raw || '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) fail(400, 'Se esperaba un objeto JSON.');
    return v as Record<string, unknown>;
  } catch (e) { if (e instanceof DeckError) throw e; return fail(400, 'JSON no válido.'); }
}

/** Rutas: POST /api/deck/room · GET /api/deck/room/CODE · POST /api/deck/room/CODE/{join|report|start|end|extend}. */
export interface DeckGuard {
  roomLookupBlocked(ip: string): boolean;
  roomMiss(ip: string): void;
  admitCreate?(kind: 'deck', ip: string, count: number, teacherKey?: unknown, verifiedTeacher?: string | null): { ok: true; owner?: string } | { ok: false; status: number; error: string };
  teacherFromRequest?(req: Pick<IncomingMessage, 'headers'>): string | null;
}
export function createDeckHandler(opts: { dataDir?: string; now?: () => number; ip?: (req: IncomingMessage) => string; guard?: DeckGuard } = {}) {
  const store = new DeckRooms({ dataDir: opts.dataDir, now: opts.now });
  const now = opts.now ?? Date.now;
  const createLimit = new SlidingLimiter(DECK_LIMITS.createPerHour, 3_600_000, now);
  const joinLimit = new SlidingLimiter(DECK_LIMITS.joinPer10Min, 600_000, now);
  const ipOf = opts.ip ?? ((req: IncomingMessage) => req.socket.remoteAddress ?? '?');
  const misses = new Map<string, number>();
  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(JSON.stringify(body));
  };
  async function route(req: IncomingMessage, res: ServerResponse, path: string) {
    const ip = ipOf(req);
    if (path === '/api/deck/room') {
      if (req.method !== 'POST') return send(res, 405, { error: 'Método no permitido.' });
      store.sweep();
      let owner: string | undefined;
      if (opts.guard?.admitCreate) {
        const adm = opts.guard.admitCreate('deck', ip, store.rooms.size, req.headers['x-teacher-key'], opts.guard.teacherFromRequest?.(req) ?? null);
        if (!adm.ok) return send(res, adm.status, { error: adm.error });
        owner = adm.owner;
      }
      if (!createLimit.take(ip)) return send(res, 429, { error: 'Has creado muchas salas seguidas. Espera un poco.' });
      const b = await readBody(req);
      const r = store.create(b.topics, b.minutes, owner);
      return send(res, 200, { key: r.key, room: store.view(r) });
    }
    const m = /^\/api\/deck\/room\/([A-Za-z2-9]{4})(?:\/(join|report|start|end|extend|act))?$/.exec(path);
    if (!m) return send(res, 404, { error: 'No existe.' });
    const action = m[2];
    // El freno contra adivinar códigos solo mira lo que se puede hacer sin secreto (ver la sala y entrar): una clase entera
    // comparte la IP del wifi, y los informes y los botones del profe ya llevan su token o su clave.
    const open = !action || action === 'join';
    if (open && opts.guard?.roomLookupBlocked(ip)) return send(res, 429, { error: 'Demasiados códigos equivocados desde esta conexión. Espera unos minutos.' });
    if (!open && req.method !== 'POST') return send(res, 405, { error: 'Método no permitido.' });
    const b = open && !action ? {} : await readBody(req);
    const r0 = store.get(m[1]);
    // Acciones con secreto: «la sala no existe» y «el secreto no vale» son la MISMA respuesta (no revelan qué códigos existen).
    const secretOk = !!r0 && (open || (action === 'report' || action === 'act' ? r0.players.some((p) => sameSecret(b.token, p.token)) : sameSecret(b.key, r0.key)));
    const r = secretOk ? r0 : null;
    if (!r) {
      // Un mismo código equivocado cuenta una vez por conexión (una pestaña que consulta una sala caducada no bloquea a nadie).
      const k = `${ip}|${m[1].toUpperCase()}`, t = now();
      if (!((misses.get(k) ?? 0) > t - 600_000)) { misses.set(k, t); opts.guard?.roomMiss(ip); if (misses.size > 5000) misses.clear(); }
      return send(res, 404, { error: open ? 'No hay ninguna sala con ese código.' : 'No hay ninguna sala con ese código o tu acceso a ella ya no vale.', gone: true });
    }
    if (!action) {
      if (req.method !== 'GET') return send(res, 405, { error: 'Método no permitido.' });
      return send(res, 200, { room: store.view(r) });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Método no permitido.' });
    if (action === 'join') {
      if (!joinLimit.take(ip)) return send(res, 429, { error: 'Demasiadas entradas desde esta conexión. Espera un poco.' });
      const p = store.join(r, b.name);
      return send(res, 200, { me: { id: p.id, name: p.name, token: p.token }, room: store.view(r) });
    }
    if (action === 'report') { const p = store.report(r, b.token, b); return send(res, 200, { me: { id: p.id, name: p.name }, inbox: store.takeInbox(p), room: store.view(r) }); }
    if (action === 'act') { store.act(r, b.token, b.kind, b.target); return send(res, 200, { ok: true, room: store.view(r) }); }
    if (action === 'start') return send(res, 200, { room: store.view(store.start(r, b.key, b.topics, b.minutes)) });
    if (action === 'end') return send(res, 200, { room: store.view(store.end(r, b.key)) });
    return send(res, 200, { room: store.view(store.extend(r, b.key, b.minutes)) });
  }
  const handler = (req: IncomingMessage, res: ServerResponse): boolean => {
    const path = (req.url ?? '/').split('?')[0];
    if (!path.startsWith('/api/deck/')) return false;
    route(req, res, path).catch((e: unknown) => {
      if (res.headersSent) return void res.end();
      if (e instanceof DeckError) return send(res, e.status, { error: e.message });
      console.error('[deck]', e); send(res, 500, { error: 'Error en la sala de Deutsch Deck.' });
    });
    return true;
  };
  return Object.assign(handler, { store });
}
