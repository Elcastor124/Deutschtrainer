// Servidor de juego: HTTP (cliente compilado) + WebSocket (estado en tiempo real).
// Arranque: node server/index.ts   (Node ≥ 22.18 ejecuta TypeScript directamente)
import { createLearning, LearningStore } from './learning.ts';
import { cloudConfig, restoreFromCloud, startCloudSync } from './cloud-sync.ts';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import type { BlockId, ChestTier, ClientMsg, CtlAction, ItemId, ServerMsg } from '../shared/types.ts';
import { CHESTS, PLAN, ITEMS } from '../shared/rules.ts';
import { loadBank } from './bank/index.ts';
import { Room, newCode, type Deps, type Result, type RoomState } from './room.ts';
import { jengaPull, taskCtl, taskPick, taskText } from './tasks.ts';
import { openPractice } from './practice-session.ts';
import { Store, type Profile } from './store.ts';
import { createBoxingHandler } from './boxing.ts';
import { createDeckHandler } from './deck.ts';
import { createRoadHandler } from './road.ts';
import { createHorenHandler, HOREN_CONTENTS } from './horen.ts';
import { createLesenHandler, LESEN_CONTENTS } from './lesen.ts';
import { createNotebooksApi, FileNotebookStore } from './notebooks.ts';
import { ExamSessions } from './exam-sessions.ts';
import { ProgressLog, createProgressHandler, isAccountProfile, madridDay, recordEvent } from './progress.ts';
import { creditBeforePrune } from './klaus-shop.ts';
import { withNotebook } from '../shared/notebook-embed.ts';
import { AccountStore } from './accounts.ts';
import { STUDENT_COOKIE, readCookie } from './cookies.ts';
import { createPlayApi, identify } from './play-api.ts';
import { TeacherData } from './teacher-data.ts';
import { createTeacherOs, studentView } from './teacher-os.ts';
import { resolveStatic, SECURITY_HEADERS } from './static.ts';
import { createGuard } from './security.ts';
import { acquireInstanceLock } from './instance-lock.ts';
import { TokenBucket } from './limits.ts';
import { CLASS_ROOM_TTL_MS, staleRooms } from './room-ttl.ts';
import { cleanName } from './boxing-free.ts';
import { cleanTopics } from './practice-session.ts';
import { LEVEL_DIFFS, isLevel } from '../shared/play.ts';
import { createKlausAi } from './ai/klaus-api.ts';
import { createTablon, TablonStore } from './tablon.ts';
import { CourseProgressStore, createCourseProgress } from './course-progress.ts';
import { KlausStore } from './ai/klaus-store.ts';
import { AiUsage } from './ai/usage.ts';
import { FreeAccess, lektionOfPresentation } from './free-access.ts';
import { PlusBilling, PLUS_PRICE_EUR, TRIAL_DAYS } from './plus-billing.ts';
import { Referrals, REFERRAL_DAYS } from './referrals.ts';
import { Advent } from './advent.ts';
import { ADVENT, ADVENT_GIFT_DAYS, adventSeason } from '../shared/advent.ts';
import { KLAUS_DEFAULT, goldBoxes } from '../shared/klaus-skins.ts';
import { isKnownRoute, SITEMAP_PATHS } from '../shared/routes.ts';
import { MockLlm } from './ai/mock-llm.ts';
import { buildProviders, loadAiConfig, OpenRouterFreeLlm } from './ai/providers.ts';

const PORT = Number(process.env.PORT) || 4747;
const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const DATA_DIR = process.env.DATA_DIR || join(ROOT, 'data');
// Una sola instancia por directorio de datos (el estado vive en memoria): si hay otra viva, no arrancamos.
const instanceLock = await acquireInstanceLock(DATA_DIR, { waitMs: Number(process.env.INSTANCE_LOCK_WAIT_MS ?? 35_000) }).catch((e: Error) => { console.error(`[lock] ${e.message}`); process.exit(1); });
// Sin disco persistente (Render free): los datos se recuperan de Supabase ANTES de que los lean los almacenes.
if (cloudConfig()) {
  try { console.log(`[cloud] restaurados ${await restoreFromCloud(DATA_DIR)} ficheros desde Supabase`); }
  catch (e) { console.error(`[cloud] NO se pudieron restaurar los datos: ${(e as Error).message}`); process.exit(1); }
}
const guard = createGuard({ dataDir: DATA_DIR });
const store = new Store<RoomState>(DATA_DIR);
const accounts = new AccountStore(DATA_DIR);
const bank = loadBank();
const ROOM_TTL = CLASS_ROOM_TTL_MS;

// ───────────── perfiles (historial para el modo práctica) ─────────────
/** Códigos de alumno nuevos: 8 caracteres (≈2⁴⁰). Los de 6 (≈2³⁰) ya emitidos siguen valiendo. */
const PROFILE_CODE_LEN = 8;
/** Perfil de una sala reanudada con su token (de confianza): cuenta (persistente) o invitado (transitorio, vacío). */
function resumeProfile(id: string): Profile {
  if (id.startsWith('guest_')) return { id, code: '', name: 'Invitado', stats: {}, createdAt: Date.now() };
  return store.data.profiles[id] ?? ensureProfile(id, '');
}
/**
 * Práctica con cuenta: el historial de repaso de ESTE dispositivo (lo fallado en clase o en prácticas sin cuenta) se suma a la cuenta,
 * para que «repasar lo que he fallado» no se pierda al pasar a la cuenta. Solo estadísticas de repaso, NUNCA puntos ni ranking:
 * los puntos del perfil de dispositivo siguen en él. Por pregunta gana el dato más reciente. Idempotente.
 */
function mergeDeviceStats(prof: Profile, device: unknown) {
  if (typeof device !== 'string' || !/^[\w-]{8,64}$/.test(device) || RESERVED_ID.test(device)) return;
  const src = store.data.profiles[device]?.stats;
  if (!src) return;
  for (const [qid, st] of Object.entries(src)) if (!prof.stats[qid] || prof.stats[qid].at < st.at) prof.stats[qid] = { ...st };
  store.saveSoon();
}
/** Modo libre: sesión de alumno válida → su perfil de cuenta; sin sesión → invitado (nada se guarda, nada puntúa); sesión inválida → error. */
function freeProfile(m: { session?: unknown; profile?: unknown }, name: string): Profile | { error: string } {
  if (m.session !== undefined && m.session !== null && m.session !== '') {
    const acc = accounts.verify(m.session);
    if (!acc) return { error: 'Tu sesión ha caducado: vuelve a iniciar sesión o juega como invitado.' };
    const prof = (store.data.profiles[acc.id] ??= { id: acc.id, code: '', name: acc.alias, stats: {}, createdAt: Date.now() });
    mergeDeviceStats(prof, m.profile);
    return prof;
  }
  return { id: `guest_${randomUUID().replaceAll('-', '')}`, code: '', name: name || 'Invitado', stats: {}, createdAt: Date.now() };
}
/** Perfil (estadísticas de repaso) de una cuenta ya autenticada. */
function accountProfile(acc: { id: string; alias: string }): Profile {
  return (store.data.profiles[acc.id] ??= { id: acc.id, code: '', name: acc.alias, stats: {}, createdAt: Date.now() });
}
function profileCodeFor(id: string) { return store.data.profiles[id]?.code ?? ''; }
/** Ids reservados del modo libre: un cliente NO puede adoptar el perfil de una cuenta ni de un invitado diciendo su id. */
const RESERVED_ID = /^(acc|guest)_/;
function ensureProfile(id: string | undefined, name: string): Profile {
  const key = id && /^[\w-]{8,64}$/.test(id) && !RESERVED_ID.test(id) ? id : randomUUID();
  let p = store.data.profiles[key];
  if (!p) {
    let code = newCode(PROFILE_CODE_LEN);
    while (store.profileByCode(code)) code = newCode(PROFILE_CODE_LEN);
    p = store.data.profiles[key] = { id: key, code, name: name.slice(0, 16), stats: {}, createdAt: Date.now() };
  }
  if (name) p.name = name.slice(0, 16);
  return p;
}
function recordResult(profile: string, qid: string, ok: boolean, context?: {source: 'practice' | 'class' | 'jenga'; room: string}) {
  const p = store.data.profiles[profile];
  if (!p) return;
  const s = (p.stats[qid] ??= { n: 0, wrong: 0, last: 1, at: 0 });
  s.n++;
  if (!ok) s.wrong++;
  s.last = ok ? 1 : 0;
  s.at = Date.now();
  recordEvent({profile, kind:'answer', source:context?.source ?? 'practice', qid, topic:bank.get(qid)?.topic, ok, ...(context ? {room:context.room} : {})});
}

/** Preguntas que ya han visto estos perfiles (en clase o en práctica): id → última vez. */
function seenBy(profiles: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const id of profiles) {
    for (const [qid, st] of Object.entries(store.data.profiles[id]?.stats ?? {})) out.set(qid, Math.max(out.get(qid) ?? 0, st.at));
  }
  return out;
}

const deps: Deps = {
  bank, now: () => Date.now(), rand: Math.random, onResult: recordResult, profileCode: profileCodeFor, seen: seenBy,
  // Solo las cuentas puntúan; el servidor valida y limita (ProgressLog.activity). Invitados: nada.
  onActivity: (profile, a) => { if (isAccountProfile(profile)) progressHandler.log.activity(profile, a); },
};

// ───────────── salas ─────────────
const rooms = new Map<string, Room>();
for (const [code, s] of Object.entries(store.data.rooms)) {
  if (Date.now() - s.updatedAt > ROOM_TTL) continue;
  for (const p of s.players) p.connected = false;
  rooms.set(code, Room.restore(s, deps));
}
console.log(`[store] ${rooms.size} sala(s) restaurada(s) · banco: ${bank.size} preguntas`);

interface Client { ws: WebSocket; room: string; role: 'teacher' | 'player' | 'practice'; pid?: string; alive: boolean; ip: string; bucket: TokenBucket;
  /** Cookies HttpOnly leídas al abrir el WebSocket: sesión de alumno y de profesor (Teacher OS). */
  studentToken?: string; teacherId?: string | null }
/** Salas de profesor y prácticas por tipo; las privadas del modo libre se cuentan aparte (no gastan el cupo del profesor). */
const countRooms = (mode: 'class' | 'practice' | 'private') => { let n = 0; for (const r of rooms.values()) if (mode === 'private' ? !!r.s.private : r.s.mode === mode && !r.s.private) n++; return n; };
const PRIVATE_MAX = 6;
const clients = new Set<Client>();

function persist(room: Room) {
  store.data.rooms[room.s.code] = room.s;
  store.saveSoon();
}

function send(ws: WebSocket, m: ServerMsg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
}

function broadcast(room: Room) {
  for (const c of clients) {
    if (c.room !== room.s.code) continue;
    send(c.ws, { t: 'state', s: room.view(c.role === 'teacher' ? { teacher: true } : { pid: c.pid as string }) });
  }
  persist(room);
}

function uniqueCode(n: number) {
  let code = newCode(n);
  while (rooms.has(code)) code = newCode(n);
  return code;
}

function ctl(room: Room, a: CtlAction): Result {
  if (!a || typeof a !== 'object') return { ok: false, error: 'Acción desconocida.' };
  switch (a.k) {
    case 'block': return PLAN.some((b) => b.id === a.block) ? room.startBlock(a.block as BlockId) : { ok: false, error: 'Bloque desconocido.' };
    case 'next': return room.next();
    case 'pause': return room.pause();
    case 'resume': return room.resume();
    case 'addTime': return room.addTime(Number(a.s) || 0);
    case 'lock': return room.lock();
    case 'skip': return room.skip();
    case 'judge': return room.judge(String(a.pid), !!a.ok);
    case 'judgeAll': return room.judgeAll(!!a.ok);
    case 'points': return room.points(String(a.pid), Number(a.delta) || 0);
    case 'items': return room.setItems(!!a.on, a.item);
    case 'give': return room.give(String(a.pid), a.item);
    case 'chest': return a.tier in CHESTS ? room.giveChest(String(a.pid), a.tier as ChestTier) : { ok: false, error: 'Cofre desconocido.' };
    case 'task': return taskCtl(room, String(a.op), a.pid ? String(a.pid) : undefined, Number.isFinite(Number(a.n)) ? Number(a.n) : undefined, !!a.ok);
    case 'kick': return room.kick(String(a.pid));
    default: return { ok: false, error: 'Acción desconocida.' };
  }
}

class LimitError extends Error { code?: 'plus' | 'account'; constructor(msg: string, code?: 'plus' | 'account') { super(msg); this.code = code; } }

function hello(c: Client, m: Extract<ClientMsg, { t: 'hello' }>) {
  // «session: 'cookie'»: el navegador no conoce su token (cookie HttpOnly); se usa el de la cookie de esta conexión.
  if ('session' in m && m.session === 'cookie') (m as { session?: string }).session = c.studentToken ?? 'dts_sin_cookie';
  if (m.role === 'teacher') {
    let room = m.room ? rooms.get(String(m.room).toUpperCase()) : undefined;
    if (!m.create && guard.roomLookupBlocked(c.ip)) return send(c.ws, { t: 'err', msg: 'Demasiados intentos con códigos de sala. Espera unos minutos.', fatal: true });
    if (m.create) {
      const adm = guard.admitCreate('class', c.ip, countRooms('class'), m.teacherKey, c.teacherId);
      if (!adm.ok) return send(c.ws, { t: 'err', msg: adm.error, fatal: true });
      room = Room.create(deps, uniqueCode(4));
      if (adm.owner) room.s.owner = adm.owner;
      // Juego por temas (/jugar?temas=…) o Wort-Jenga directo (/jenga).
      room.configure({ topics: m.topics, start: m.start });
      rooms.set(room.s.code, room);
    } else if (!room || room.s.teacherToken !== m.token) {
      // Recuperación con credencial del servidor: solo el profesor que creó la sala (owner) la recupera sin su token.
      // Teacher OS: el profesor dueño recupera su sala con su sesión; si no, con su clave.
      const owned = room?.s.owner && c.teacherId ? { ok: true as const, id: c.teacherId } : room?.s.owner && m.teacherKey ? guard.teacherFor(m.teacherKey, c.ip) : null;
      if (!room || !owned?.ok || owned.id !== room.s.owner) {
        if (!room) guard.roomMiss(c.ip);
        return send(c.ws, { t: 'err', msg: owned && !owned.ok ? owned.error : 'Sala no encontrada o sin permiso de profesor.', fatal: true });
      }
    }
    Object.assign(c, { room: room.s.code, role: 'teacher' });
    send(c.ws, { t: 'welcome', role: 'teacher', room: room.s.code, token: room.s.teacherToken });
    return broadcast(room);
  }

  if (m.role === 'player') {
    if (guard.roomLookupBlocked(c.ip)) return send(c.ws, { t: 'err', msg: 'Demasiados intentos con códigos de sala. Espera unos minutos.', fatal: true });
    const room = rooms.get(String(m.room ?? '').toUpperCase());
    if (!room || room.s.mode !== 'class') { guard.roomMiss(c.ip); return send(c.ws, { t: 'err', msg: 'No existe ninguna sala con ese código.', fatal: true }); }
    let p = m.token ? room.byToken(String(m.token)) : undefined;
    if (!p && room.s.private) {
      // Sala privada del modo libre: solo antes de empezar, con cuenta (su alias) o como invitado (no se guarda nada).
      if (room.s.phase !== 'lobby') return send(c.ws, { t: 'err', msg: 'Esa partida privada ya ha empezado.', fatal: true });
      if (room.s.players.length >= PRIVATE_MAX) return send(c.ws, { t: 'err', msg: `La sala privada está llena (máx. ${PRIVATE_MAX}).`, fatal: true });
      if (!m.name && !m.session) return send(c.ws, { t: 'err', msg: 'Escribe tu nombre para entrar.', fatal: true });
      const fp = freeProfile(m, cleanName(m.name, 'Invitado'));
      if ('error' in fp) return send(c.ws, { t: 'err', msg: fp.error, fatal: true });
      if (isAccountProfile(fp.id) && room.s.players.some((x) => x.profile === fp.id)) return send(c.ws, { t: 'err', msg: 'Ya estás en esta sala con tu cuenta.', fatal: true });
      const r = room.join(isAccountProfile(fp.id) ? fp.name : cleanName(m.name, 'Invitado'), fp.id);
      if ('ok' in r) return send(c.ws, { t: 'err', msg: r.ok ? 'Error' : r.error, fatal: true });
      p = r;
    }
    if (!p) {
      if (!m.name) return send(c.ws, { t: 'err', msg: 'Tu sesión ya no existe: vuelve a entrar con tu nombre.', fatal: true });
      const prof = ensureProfile(m.profile, String(m.name));
      const r = room.join(String(m.name), prof.id);
      if ('ok' in r) return send(c.ws, { t: 'err', msg: r.ok ? 'Error' : r.error, fatal: true });
      p = r;
    }
    Object.assign(c, { room: room.s.code, role: 'player', pid: p.id });
    room.setConnected(p.id, true);
    send(c.ws, { t: 'welcome', role: 'player', room: room.s.code, token: p.token, pid: p.id, profile: p.profile, profileCode: profileCodeFor(p.profile) });
    return broadcast(room);
  }

  if (m.role === 'practice') {
    // Reanudar una práctica (recarga de página) o empezar una nueva; si la sala guardada ya no existe, otra nueva con aviso.
    let locked: string | null = null;
    let r: ReturnType<typeof openPractice>;
    try {
      r = openPractice({
        rooms, deps,
        // Solo se llama al CREAR una práctica (reanudar con token no pasa por aquí): ahí se aplican los límites.
        newRoomCode: () => {
          const adm = guard.admitCreate('practice', c.ip, countRooms('practice'));
          if (!adm.ok) throw new LimitError(adm.error);
          // /practica (sin `game`: los juegos en solitario de /libre no cuentan): plan Free = 2 prácticas nuevas al día.
          if (m.game === undefined) {
            const acc = c.studentToken ? accounts.verify(c.studentToken) : undefined;
            const v = freeAccess.startPractice(acc ? { accountId: acc.id, plan: planOfAccount(acc) } : null, !!c.teacherId);
            if (!v.ok) throw new LimitError(v.error, v.code);
          }
          return 'P' + uniqueCode(5);
        },
        // Recuperar historial por código de alumno: intentos fallidos limitados por IP y en global.
        profileByCode: (code) => {
          locked = guard.codeLocked(c.ip);
          if (locked) return undefined;
          const p = store.profileByCode(code);
          if (!p) guard.codeFailed(c.ip);
          return p;
        },
        ensureProfile, resumeProfile, freeProfile,
      }, m);
    } catch (e) {
      if (e instanceof LimitError) return send(c.ws, { t: 'err', msg: e.message, fatal: true, ...(e.code ? { code: e.code } : {}) });
      throw e;
    }
    if (!r.ok) return send(c.ws, { t: 'err', msg: locked ?? r.error, fatal: true });
    for (const code of Object.keys(store.data.rooms)) if (!rooms.has(code)) delete store.data.rooms[code];
    const { room, profile: prof } = r;
    const p = room.s.players[0];
    Object.assign(c, { room: room.s.code, role: 'practice', pid: p.id });
    room.setConnected(p.id, true);
    send(c.ws, { t: 'welcome', role: 'practice', room: room.s.code, token: p.token, pid: p.id, profile: prof.id, profileCode: prof.code, ...(r.notice ? { notice: r.notice } : {}) });
    return broadcast(room);
  }
}

/** Un mensaje erróneo (o un fallo inesperado) nunca debe tumbar el servidor: se registra y se avisa al cliente. */
function handle(c: Client, raw: string) {
  try {
    handleMsg(c, raw);
  } catch (e) {
    console.error('[ws] error procesando un mensaje:', e);
    const id = (() => { try { return Number(JSON.parse(raw)?.id) || 0; } catch { return 0; } })();
    send(c.ws, id ? { t: 'ack', id, ok: false, error: 'Error interno del servidor. Inténtalo de nuevo.' } : { t: 'err', msg: 'Error interno del servidor. Recarga la página.' });
  }
}

function handleMsg(c: Client, raw: string) {
  // Ritmo por conexión (ráfaga 40, 20 mensajes/s sostenidos): cada acción válida provoca un broadcast a toda la sala.
  if (!c.bucket.take()) {
    const id = (() => { try { return Number(JSON.parse(raw)?.id) || 0; } catch { return 0; } })();
    return send(c.ws, id ? { t: 'ack', id, ok: false, error: 'Demasiado rápido. Espera un momento.' } : { t: 'err', msg: 'Demasiado rápido. Espera un momento.' });
  }
  let m: ClientMsg;
  try { m = JSON.parse(raw); } catch { return; }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return;
  if (m.t === 'hello') return hello(c, m);
  const room = rooms.get(c.room);
  if (!room) return send(c.ws, { t: 'err', msg: 'Sala no disponible.' });
  const id = Number((m as { id?: number }).id) || 0;
  let r: Result;
  if (m.t === 'ctl') {
    if (c.role !== 'teacher') r = { ok: false, error: 'Solo el profesor.' };
    else r = ctl(room, m.a);
  } else if (!c.pid) {
    r = { ok: false, error: 'No estás en la sala.' };
  } else if (m.t === 'answer') r = room.answer(c.pid, String(m.qid), m.a);
  else if (m.t === 'item') r = (m.item in ITEMS) ? room.useItem(c.pid, m.item as ItemId, m.target ? String(m.target) : undefined) : { ok: false, error: 'Objeto desconocido.' };
  else if (m.t === 'wild') r = room.pickWild(c.pid, m.topic);
  else if (m.t === 'pickup') r = room.resolvePickup(c.pid, Number(m.discard));
  else if (m.t === 'open') r = room.openChest(c.pid, String(m.chest));
  else if (m.t === 'text') r = taskText(room, c.pid, typeof m.text === 'string' ? m.text : '', !!m.done);
  else if (m.t === 'pick') r = taskPick(room, c.pid, Number(m.n));
  else if (m.t === 'pull') r = jengaPull(room, c.pid, Number(m.level), Number(m.slot));
  else if (m.t === 'pnext') r = room.s.private ? room.privateVote(c.pid) : room.practiceNext();
  else if (m.t === 'pkick') r = room.privateKick(c.pid, String(m.pid));
  else r = { ok: false, error: 'Mensaje desconocido.' };
  send(c.ws, r.ok ? { t: 'ack', id, ok: true, ...(r.retry ? { retry: true } : {}) } : { t: 'ack', id, ok: false, error: r.error });
  if (r.ok) broadcast(room);
}

// ───────────── HTTP ─────────────
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf', '.mp3': 'audio/mpeg',
};

// El monedero de la tienda de Klaus anota los puntos de las semanas que el registro está a punto de descartar (180 días / tope).
const progressHandler = createProgressHandler({ dataDir: DATA_DIR, profiles: (id) => store.data.profiles[id],
  log: new ProgressLog({ dataDir: DATA_DIR, beforePrune: (all, dropped) => creditBeforePrune(accounts, all, dropped) }) });
const teacherData = new TeacherData(DATA_DIR);
const playApi = createPlayApi({ accounts, guard, log: () => progressHandler.log, bank, studentExtras: (a) => studentView(teacherData, a, madridDay(Date.now())),
  setHomeworkDone: (a, id, done) => teacherData.setHomeworkDone(a.id, id, done) });
const learningStore = new LearningStore(DATA_DIR);
const learning = createLearning({ accounts, log: () => progressHandler.log, bank, store: learningStore, levelOf: (id) => teacherData.peek(id)?.level ?? null });
// Klaus AI: sin claves ni KLAUS_ALLOW_PAID=1 todo corre en modo determinista (sin gasto). Ver server/ai/providers.ts.
const aiConfig = loadAiConfig();
const aiUsage = new AiUsage(aiConfig, { dataDir: DATA_DIR });
const aiProviders = buildProviders(aiConfig, new MockLlm());
// OpenRouter cambia los modelos gratis: al arrancar y cada 6 h se refresca la lista (solo :free; nunca cobra).
if (aiProviders.llm instanceof OpenRouterFreeLlm && process.env.KLAUS_REFRESH_MODELS !== '0') {
  const orLlm = aiProviders.llm;
  const refresh = () => void orLlm.refreshFreeModels().then((m) => console.log(`[klaus-ai] modelos gratis: ${m.length} (${m.slice(0, 3).join(', ')}…)`));
  refresh(); setInterval(refresh, 6 * 3_600_000).unref();
}
// Límites del plan Free (diapositivas del curso y /practica). DT_FREE_LIMITS=0 los apaga (solo para pruebas antiguas).
const freeAccess = new FreeAccess({ dataDir: DATA_DIR, day: madridDay, enabled: process.env.DT_FREE_LIMITS !== '0' });
// Plus mes a mes: el profesor confirma el pago («Pago recibido» = +1 mes) y la prueba de 3 días la activa el alumno.
// Con fecha manda la fecha (caduca sola → Free); sin fecha, el plan guardado (Plus activado a mano antes de esto).
const plusBilling = new PlusBilling({ dataDir: DATA_DIR });
aiUsage.resolvePlan = (id, stored) => { const u = plusBilling.untilOf(id); return u === null ? stored : u > Date.now() ? 'plus' : 'free'; };
const planOfAccount = (a: { id: string; alias: string }) => aiUsage.planOf(a.id, a.alias);
// Invita a un amigo: ambos ganan 7 días de Plus cuando el amigo hace su primera actividad real (ver server/referrals.ts).
const referrals = new Referrals({ dataDir: DATA_DIR });
const hasUndatedPlus = (id: string) => { const a = accounts.byId(id); return !!a && plusBilling.untilOf(id) === null && planOfAccount(a) === 'plus'; };
function activateReferral(inviteeId: string) {
  const r = referrals.activate(inviteeId); if (!r) return;
  plusBilling.grantDays(r.invitee, REFERRAL_DAYS, 'referral', `in:${r.invitee}`, hasUndatedPlus(r.invitee));
  if (r.inviter && accounts.byId(r.inviter)) plusBilling.grantDays(r.inviter, REFERRAL_DAYS, 'referral', `by:${r.invitee}`, hasUndatedPlus(r.inviter));
  console.log(`[referral] activada: +${REFERRAL_DAYS} días a ambos`);
}
// Adventskalender: puertas, premios y el enlace-regalo de una semana de Plus para un amigo nuevo (ver server/advent.ts).
const advent = new Advent({ dataDir: DATA_DIR });
/** Día local para el calendario. ADVENT_TODAY=YYYY-MM-DD lo fija en desarrollo (nunca se define en producción). */
const adventDay = () => (/^\d{4}-\d{2}-\d{2}$/.test(process.env.ADVENT_TODAY ?? '') ? process.env.ADVENT_TODAY! : madridDay(Date.now()));
function activateGift(inviteeId: string) {
  const g = advent.activate(inviteeId); if (!g) return;
  plusBilling.grantDays(inviteeId, ADVENT_GIFT_DAYS, 'advent', `gift:${g.code}`, hasUndatedPlus(inviteeId));
  // Quien regaló gana una caja de skin de Klaus.
  const owner = accounts.byId(g.owner);
  if (owner) { (owner.klaus ??= { owned: [], equipped: KLAUS_DEFAULT, boxes: 0, won: [] }).boxes++; accounts.persist(); }
  console.log(`[advent] regalo activado: +${ADVENT_GIFT_DAYS} días al amigo, +1 caja a quien regaló`);
}
progressHandler.log.onRecord = (ev) => {
  if (!isAccountProfile(ev.profile)) return;
  if (referrals.data.byInvitee[ev.profile]?.status === 'pending') activateReferral(ev.profile);
  if (advent.receivedBy(ev.profile)?.status === 'pending') activateGift(ev.profile);
};
let presCatalog: { id: string; unit?: number }[] = [];
try { presCatalog = JSON.parse(readFileSync(join(ROOT, 'public', 'presentaciones', 'catalogo.json'), 'utf8')); } catch { /* sin catálogo: nada que limitar */ }
const klausAi = createKlausAi({
  accounts, guard, providers: aiProviders, usage: aiUsage, store: new KlausStore(DATA_DIR),
  teacherOk: (req) => !!guard.teacherFromRequest(req),
});
console.log(`[klaus-ai] LLM=${aiConfig.llm.provider} STT=${aiConfig.stt.provider} TTS=${aiConfig.tts.provider}${aiConfig.llm.reason ? ` (${aiConfig.llm.reason})` : ''}`);
// Tablón: abrir peticiones exige al menos una actividad registrada por el servidor (progreso o Klaus).
const tablon = createTablon({
  accounts, store: new TablonStore(DATA_DIR), teacherOk: (req) => !!guard.teacherFromRequest(req),
  hasActivity: (id) => progressHandler.log.events.some((e) => e.profile === id) || klausAi.active(id),
});
const courseProgress = createCourseProgress({ accounts, store: new CourseProgressStore(DATA_DIR) });
// Libretas de estudio (docs/LIBRETAS.md). Fase A: aún no hay sesiones de examen en el servidor → las libretas `exam` quedan bloqueadas.
const examSessions = new ExamSessions();
const notebooks = createNotebooksApi({ accounts, guard, store: new FileNotebookStore(DATA_DIR), exam: examSessions });
setInterval(() => examSessions.sweep(), 10 * 60_000).unref?.();
const forgetAccount = (id: string) => { notebooks.forget(id); examSessions.forget(id); advent.forget(id); courseProgress.forget(id); lesenHandler.forget(id); lesen002Handler.forget(id); lesen003Handler.forget(id); delete store.data.profiles[id]; store.saveSoon(); teacherData.forget(id); learningStore.forget(id); klausAi.forget(id); tablon.forget(id); freeAccess.forget(id); plusBilling.forget(id); referrals.forget(id); };
playApi.setOnRemoved(forgetAccount);
const teacherOs = createTeacherOs({
  accounts, guard, log: () => progressHandler.log, bank, data: teacherData, publicDir: join(ROOT, 'public'), onRemoved: forgetAccount, learning: (id) => learning.history(id),
  // Activar/Quitar Plus a mano deja Plus SIN fecha (o lo quita ya); los pagos quedan en el historial.
  plans: { of: (id, alias) => aiUsage.planOf(id, alias), set: (id, plan) => { plusBilling.stop(id); aiUsage.setPlan(id, plan); } },
  billing: {
    info: (id) => plusBilling.info(id),
    pay: (id) => { const i = plusBilling.pay(id, 1); aiUsage.setPlan(id, 'plus'); return i; },
    undo: (id) => plusBilling.undoPayment(id),
    summary: (list) => plusBilling.summary(list, (at) => madridDay(at).slice(0, 7)),
    blockedToday: () => freeAccess.blockedToday(),
  },
  referrals: {
    list: () => referrals.all().map((r) => ({ ...r, inviterAlias: accounts.byId(r.inviter)?.alias ?? null, inviteeAlias: accounts.byId(r.invitee)?.alias ?? null })),
    cancel: (inviteeId) => {
      const was = referrals.cancel(inviteeId); if (!was) return false;
      if (was.status === 'rewarded') { plusBilling.revokeDays(was.invitee, `in:${was.invitee}`); plusBilling.revokeDays(was.inviter, `by:${was.invitee}`); }
      return true;
    },
  },
  liveRooms: () => [...rooms.values()].filter((r) => r.s.mode === 'class').map((r) => ({
    code: r.s.code, owner: r.s.owner, phase: r.s.phase, block: r.s.block, players: r.s.players.length, connected: r.s.players.filter((p) => p.connected).length,
    review: Object.values(r.s.answers).filter((x) => x.status === 'review').length, private: !!r.s.private,
  })),
});
const roadHandler = createRoadHandler({ dataDir: DATA_DIR, guard });
const horenHandler = createHorenHandler({ dataDir: DATA_DIR, guard });
// Hörverstehen 002 (Prüfung A2 · Hören + Lesen): mismo motor, su propio prefijo /api/horen-002/, fichero y carpeta de audio.
const horen002Handler = createHorenHandler({ dataDir: DATA_DIR, guard, content: HOREN_CONTENTS['002'] });
// Hörverstehen 003 (Prüfung A2 · Reisen, Wohnen und Gesundheit): igual que 002, con /api/horen-003/, horen-003.json y audio-003.
const horen003Handler = createHorenHandler({ dataDir: DATA_DIR, guard, content: HOREN_CONTENTS['003'] });
// Hörverstehen 004 (Prüfung A2 · Freizeit, Essen und Feste): 15 textos cortos (menos de un minuto cada uno), /api/horen-004/, horen-004.json y audio-004.
const horen004Handler = createHorenHandler({ dataDir: DATA_DIR, guard, content: HOREN_CONTENTS['004'] });
// Leseverstehen 001, 002 y 003: el resultado se guarda una vez por intento y entra en el progreso como actividad completada.
const lesenDeps = {
  dataDir: DATA_DIR, guard,
  accountOf: (req: IncomingMessage) => { const w = identify(accounts, req); return w.kind === 'account' ? w.account.id : null; },
  onResult: (id: string, r: { total: number; correct: number; room?: string }) => { if (isAccountProfile(id)) progressHandler.log.activity(id, { game: 'lesen', level: 'A2', total: r.total, correct: r.correct, ...(r.room ? { room: r.room } : {}) }); },
};
const lesenHandler = createLesenHandler(lesenDeps);
const lesen002Handler = createLesenHandler({ ...lesenDeps, content: LESEN_CONTENTS['002'] });
const lesen003Handler = createLesenHandler({ ...lesenDeps, content: LESEN_CONTENTS['003'] });
const boxingHandler = createBoxingHandler({
  dataDir: DATA_DIR, guard, identify: (req) => identify(accounts, req),
  progress: {
    answer: (x) => { if (isAccountProfile(x.profile)) recordEvent({ profile: x.profile, kind: 'answer', source: 'boxing', qid: x.qid, topic: x.topic, ok: x.ok, room: x.room }); },
    activity: (profile, a) => { if (isAccountProfile(profile)) progressHandler.log.activity(profile, a); },
  },
});
// Deutsch Deck: salas de clase (el juego vive en public/deck/index.html).
const deckHandler = createDeckHandler({ dataDir: DATA_DIR, ip: (req) => guard.ip(req), guard });
const server = createServer((req, res) => {
  // Un fallo en una petición HTTP nunca debe tumbar el proceso (y con él todas las salas en curso).
  try { serve(req, res); } catch (e) {
    console.error('[http] error procesando', req.url, e);
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Error interno del servidor.');
  }
});

function httpJson(res: ServerResponse, status: number, body: unknown, err?: unknown) {
  if (err) console.error('[play-room]', err);
  if (res.headersSent) return void res.end();
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/**
 * Adventskalender: GET /api/advent/state (público; con cuenta incluye lo abierto y su regalo) · POST /api/advent/open { day }
 * · GET /api/advent/gift/check?code= (público) · POST /api/advent/gift/claim { code }.
 */
async function adventApi(req: IncomingMessage, res: ServerResponse, url: URL) {
  res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store');
  const route = url.pathname.slice('/api/advent/'.length);
  const out = (status: number, body: unknown) => { res.statusCode = status; return res.end(JSON.stringify(body)); };
  const s = adventSeason(adventDay());
  const who = identify(accounts, req);
  const a = who.kind === 'account' ? who.account : null;
  const alias = (id?: string) => (id ? accounts.byId(id)?.alias ?? 'Cuenta borrada' : null);
  const state = () => {
    const gift = a ? advent.giftOf(a.id, s.season) : null, got = a ? advent.receivedBy(a.id) : null;
    return {
      season: s.season, open: s.open, today: s.today, logged: !!a, opened: a ? advent.opened(a.id, s.season) : [],
      gift: gift ? { code: gift.code, status: gift.status, friend: alias(gift.invitee) } : null,
      received: got ? { from: alias(got.owner), status: got.status, days: ADVENT_GIFT_DAYS } : null,
      boxes: a?.klaus?.boxes ?? 0, gold: goldBoxes(a?.klaus), plusUntil: a ? plusBilling.untilOf(a.id) : null,
    };
  };
  if (route === 'state' && req.method === 'GET') {
    // La primera actividad pudo ser con Klaus (no pasa por el registro de progreso): se comprueba aquí también.
    if (a && advent.receivedBy(a.id)?.status === 'pending' && klausAi.active(a.id)) activateGift(a.id);
    return out(200, state());
  }
  if (route === 'gift/check' && req.method === 'GET') {
    const g = advent.gift(url.searchParams.get('code'));
    const from = g ? accounts.byId(g.owner)?.alias ?? null : null;
    return out(200, g && from ? { ok: true, alias: from, days: ADVENT_GIFT_DAYS, used: g.status !== 'open' } : { ok: false });
  }
  if (req.method !== 'POST' || (route !== 'open' && route !== 'gift/claim')) return out(404, { error: 'No existe.' });
  if (!a) return out(401, { error: 'Inicia sesión para abrir puertas y guardar tus premios.' });
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 512) return out(413, { error: 'Petición demasiado grande.' }); }
  let input: Record<string, unknown> = {};
  try { input = JSON.parse(raw || '{}'); } catch { return out(400, { error: 'JSON no válido.' }); }
  if (route === 'open') {
    const r = advent.open(a.id, s.season, input.day, s.open ? s.today : 0);
    if (!r.ok) return out(r.code === 'day' ? 404 : 409, { error: r.error, code: r.code });
    const k = (a.klaus ??= { owned: [], equipped: KLAUS_DEFAULT, boxes: 0, won: [] });
    const reward = r.reward; let granted = true;
    if (reward.kind === 'box') { const g = goldBoxes(k); k.boxes++; if (reward.gold) k.gold = g + 1; accounts.persist(); }
    else if (reward.kind === 'skin') { if (!k.owned.includes(reward.skin)) k.owned.push(reward.skin); accounts.persist(); }
    else if (reward.kind === 'plus') granted = plusBilling.grantDays(a.id, reward.days, 'advent', `advent:${s.season}:${r.day}`, hasUndatedPlus(a.id)).granted;
    else if (reward.kind === 'gift') advent.giftOf(a.id, s.season, true);
    return out(200, { ...state(), day: r.day, reward, granted, word: ADVENT[r.day - 1].de });
  }
  const r = advent.claimGift(a, input.code, guard.ip(req), madridDay(Date.now()), !!referrals.data.byInvitee[a.id]);
  if (!r.ok) return out(r.code === 'code' ? 404 : 409, { error: r.error, code: r.code });
  // Si ya tenía actividad (raro en una cuenta nueva), se activa al momento.
  if (progressHandler.log.events.some((e) => e.profile === a.id) || klausAi.active(a.id)) activateGift(a.id);
  return out(200, state());
}

/** Invita a un amigo: GET /api/referral/me · GET /api/referral/check?code= (público) · POST /api/referral/claim { code }. */
async function referralApi(req: IncomingMessage, res: ServerResponse, url: URL) {
  res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store');
  const route = url.pathname.slice('/api/referral/'.length);
  if (route === 'check' && req.method === 'GET') {
    const owner = referrals.ownerOf(url.searchParams.get('code'));
    const alias = owner ? accounts.byId(owner)?.alias ?? null : null;
    return res.end(JSON.stringify(alias ? { ok: true, alias, days: REFERRAL_DAYS } : { ok: false }));
  }
  const who = identify(accounts, req);
  if (who.kind !== 'account') { res.statusCode = 401; return res.end(JSON.stringify({ error: 'Inicia sesión.' })); }
  const a = who.account;
  if (route === 'me' && req.method === 'GET') {
    // La primera actividad pudo ser con Klaus (no pasa por el registro de progreso): se comprueba aquí también.
    if (referrals.data.byInvitee[a.id]?.status === 'pending' && klausAi.active(a.id)) activateReferral(a.id);
    return res.end(JSON.stringify({ ...referrals.mine(a.id, (id) => accounts.byId(id)?.alias ?? null), plan: planOfAccount(a), plusUntil: plusBilling.untilOf(a.id) }));
  }
  if (route === 'claim' && req.method === 'POST') {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 512) { res.statusCode = 413; return res.end(JSON.stringify({ error: 'Petición demasiado grande.' })); } }
    let input: Record<string, unknown> = {};
    try { input = JSON.parse(raw || '{}'); } catch { res.statusCode = 400; return res.end(JSON.stringify({ error: 'JSON no válido.' })); }
    if (advent.receivedBy(a.id)) { res.statusCode = 409; return res.end(JSON.stringify({ error: 'Tu cuenta ya entró con un regalo de Adviento.', code: 'already' })); }
    const r = referrals.claim(a, input.code, guard.ip(req), madridDay(Date.now()));
    if (!r.ok) { res.statusCode = r.code === 'code' ? 404 : 409; return res.end(JSON.stringify({ error: r.error, code: r.code })); }
    // Si ya tenía actividad (raro en una cuenta nueva), se premia al momento.
    if (progressHandler.log.events.some((e) => e.profile === a.id) || klausAi.active(a.id)) activateReferral(a.id);
    return res.end(JSON.stringify(referrals.mine(a.id, (id) => accounts.byId(id)?.alias ?? null)));
  }
  res.statusCode = 404; return res.end(JSON.stringify({ error: 'No existe.' }));
}

/**
 * POST /api/play/room — un ALUMNO (o invitado) crea una sala privada de BlackCard o Wort-Jenga. Endpoint de jugador:
 * nunca devuelve el token de profesor de la sala (nadie lo tiene) ni pasa por TEACHER_AUTH; su cupo es el del modo libre.
 */
async function createPrivateRoom(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return httpJson(res, 405, { error: 'Método no permitido.' }); }
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 4096) return httpJson(res, 413, { error: 'La petición es demasiado grande.' }); }
  let input: Record<string, unknown>;
  try { const v = JSON.parse(raw); if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(); input = v; } catch { return httpJson(res, 400, { error: 'JSON no válido.' }); }
  const who = identify(accounts, req);
  if (who.kind === 'invalid') return httpJson(res, 401, { error: 'Tu sesión ha caducado: vuelve a iniciar sesión o juega como invitado.' });
  const game = input.game === 'jenga' ? 'jenga' : input.game === 'blackcard' ? 'blackcard' : null;
  if (!game) return httpJson(res, 400, { error: 'Juego desconocido.' });
  if (input.level !== undefined && !isLevel(input.level)) return httpJson(res, 400, { error: 'Nivel desconocido.' });
  const level = isLevel(input.level) ? input.level : undefined;
  const topics = cleanTopics(input.topics);
  const diffs = level ? LEVEL_DIFFS[level] : undefined;
  const pool = [...bank.values()].filter((q) => (!topics.length || topics.includes(q.topic)) && (!diffs || diffs.includes(q.diff)) && q.topic !== 'lesen').length;
  if (pool < 10) return httpJson(res, 400, { error: 'Hay muy pocas preguntas para esa combinación de nivel y temas. Elige más temas u otro nivel.' });
  const account = who.kind === 'account' ? who.account : undefined;
  const adm = guard.admitFree('private', guard.ip(req), countRooms('private'), account?.id);
  if (!adm.ok) return httpJson(res, adm.status, { error: adm.error });
  const room = Room.create(deps, uniqueCode(4));
  room.s.private = { host: '', game, ready: [] };
  room.s.topics = topics;
  if (level) { room.s.level = level; room.s.diffs = [...LEVEL_DIFFS[level]]; }
  if (game === 'jenga') room.s.start = 'jenga';
  const prof = account ? accountProfile(account) : freeProfile({}, cleanName(input.name, 'Invitado')) as Profile;
  const p = room.join(account ? account.alias : cleanName(input.name, 'Invitado'), prof.id);
  if ('ok' in p) return httpJson(res, 500, { error: 'No se pudo crear la sala.' });
  room.s.private.host = p.id;
  room.setConnected(p.id, false); // aún no se ha conectado: no debe contar como «presente» hasta que abra la sala
  rooms.set(room.s.code, room);
  persist(room);
  return httpJson(res, 200, { code: room.s.code, token: p.token, pid: p.id, game });
}

function serve(req: IncomingMessage, res: ServerResponse) {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if (req.url?.startsWith('/api/progress') && !guard.allow('progress', guard.ip(req))) {
    res.writeHead(429, { 'content-type': 'application/json; charset=utf-8', 'retry-after': '60' });
    return void res.end(JSON.stringify({ error: 'Demasiadas peticiones. Espera un minuto.' }));
  }
  if (req.url?.split('?')[0] === '/api/play/room') return void createPrivateRoom(req, res).catch((e: unknown) => httpJson(res, 500, { error: 'No se pudo crear la sala.' }, e));
  if (klausAi(req, res)) return;
  if (tablon(req, res)) return;
  if (courseProgress(req, res)) return;
  if (notebooks(req, res)) return;
  if (teacherOs(req, res)) return;
  if (playApi(req, res)) return;
  if (progressHandler(req, res)) return;
  if (roadHandler(req, res)) return;
  if (horenHandler(req, res)) return;
  if (horen002Handler(req, res)) return;
  if (horen003Handler(req, res)) return;
  if (horen004Handler(req, res)) return;
  if (lesenHandler(req, res)) return;
  if (lesen002Handler(req, res)) return;
  if (lesen003Handler(req, res)) return;
  if (learning(req, res)) return;
  if (boxingHandler(req, res)) return;
  if (deckHandler(req, res)) return;
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/api/info') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ips: lanIps(), port: PORT }));
  }
  if (url.pathname === '/api/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    // Diagnóstico de Klaus sin secretos: qué proveedor está activo y, si es el modo sin IA, por qué.
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size, bank: bank.size, teacherAuth: guard.stats(), klausAi: { llm: aiConfig.llm.provider, keys: aiConfig.llm.keys?.length ?? 0, reason: aiConfig.llm.reason ?? null } }));
  }
  // Mi Plus: plan efectivo, fecha de fin, prueba gratis (una vez por cuenta, la activa el alumno).
  if (url.pathname === '/api/plus/me' || url.pathname === '/api/plus/trial') {
    const who = identify(accounts, req);
    res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store');
    if (who.kind !== 'account') { res.statusCode = 401; return res.end(JSON.stringify({ error: 'Inicia sesión.' })); }
    const a = who.account;
    if (url.pathname === '/api/plus/trial') {
      if (req.method !== 'POST') { res.statusCode = 405; return res.end(JSON.stringify({ error: 'Método no permitido.' })); }
      const r = plusBilling.startTrial(a.id, planOfAccount(a) === 'plus');
      if (!r.ok) { res.statusCode = 409; return res.end(JSON.stringify({ error: r.error })); }
    }
    const i = plusBilling.info(a.id);
    return res.end(JSON.stringify({ plan: planOfAccount(a), until: i.until, trial: i.trial, trialUsed: i.trialUsed, trialDays: TRIAL_DAYS, price: PLUS_PRICE_EUR }));
  }
  if (url.pathname.startsWith('/api/advent/')) return void adventApi(req, res, url).catch((e: unknown) => httpJson(res, 500, { error: 'Error con el calendario de Adviento.' }, e));
  if (url.pathname.startsWith('/api/referral/')) return void referralApi(req, res, url).catch((e: unknown) => httpJson(res, 500, { error: 'Error con la invitación.' }, e));
  // Aviso diario al entrar (solo dentro de la web): racha, misión, repasos pendientes, cupo Free y Plus que caduca.
  if (url.pathname === '/api/daily') {
    const who = identify(accounts, req);
    res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store');
    if (who.kind !== 'account') { res.statusCode = 401; return res.end(JSON.stringify({ error: 'Inicia sesión.' })); }
    const a = who.account, t = Date.now(), day = madridDay(t), log = progressHandler.log;
    const activeToday = log.events.some((e) => e.profile === a.id && madridDay(e.at) === day);
    const missionDone = (learningStore.data.missions[a.id] ?? []).some((m) => m.day === day && !!m.completedAt);
    let due = 0; try { due = learning.history(a.id).due; } catch { /* sin historial */ }
    const plan = planOfAccount(a), fs = freeAccess.status(a.id, plan), pi = plusBilling.info(a.id);
    return res.end(JSON.stringify({
      day, alias: a.alias, streak: log.streak(a.id), activeToday, missionDone, due, plan,
      lektionenLeft: fs.lektionen.left, practiceLeft: fs.practice.left,
      plusUntil: pi.until, trial: pi.trial, trialUsed: pi.trialUsed,
    }));
  }
  if (url.pathname === '/api/free/status') {
    const who = identify(accounts, req);
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    if (who.kind !== 'account') return res.end(JSON.stringify({ plan: null, enabled: freeAccess.enabled, limits: freeAccess.status('', 'free').limits }));
    return res.end(JSON.stringify(freeAccess.status(who.account.id, planOfAccount(who.account))));
  }
  // Diapositivas del curso: plan Free = 2 Lektionen nuevas al día (las ya abiertas, siempre); sin cuenta, no.
  const lek = lektionOfPresentation(url.pathname, presCatalog);
  if (lek) {
    const who = identify(accounts, req);
    const acc = who.kind === 'account' ? who.account : null;
    const v = freeAccess.openLektion(acc ? { accountId: acc.id, plan: planOfAccount(acc) } : null, lek, !!guard.teacherFromRequest(req));
    if (!v.ok) {
      const to = v.code === 'account' ? `/registro?volver=${encodeURIComponent('/curso')}` : `/plus?motivo=diapos&lektion=${lek}`;
      res.writeHead(302, { location: to, 'cache-control': 'no-store' });
      return res.end();
    }
    res.setHeader('cache-control', 'no-store');
  }
  if (!existsSync(DIST)) {
    res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end('Falta compilar el cliente: ejecuta «npm run build».');
  }
  // Deutsch Deck es una página aparte (no la app de React): /deck y /deck/ sirven su index.html.
  let file = url.pathname === '/deck' || url.pathname === '/deck/' ? join(DIST, 'deck', 'index.html') : resolveStatic(DIST, url.pathname);
  if (!file) { res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Petición no válida.'); }
  // robots.txt y sitemap.xml se generan aquí (antes caían en la app y devolvían HTML).
  if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') {
    const origin = `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host ?? 'localhost'}`;
    const text = url.pathname === '/robots.txt'
      ? `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /teacher\nDisallow: /profesor\nDisallow: /t/\nDisallow: /p/\nDisallow: /j/\nSitemap: ${origin}/sitemap.xml\n`
      : `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${SITEMAP_PATHS.map((p) => `  <url><loc>${origin}${p}</loc></url>`).join('\n')}\n</urlset>\n`;
    res.writeHead(200, { 'content-type': url.pathname.endsWith('.txt') ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' });
    return res.end(text);
  }
  let status = 200;
  if (!existsSync(file) || statSync(file).isDirectory()) {
    // Un archivo que no existe (con extensión) es 404 de verdad; una ruta de la app desconocida, la app con código 404
    // (la propia app pinta «Página no encontrada»); las rutas conocidas, la app con 200.
    if (extname(url.pathname)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); return res.end('No encontrado.'); }
    if (!isKnownRoute(url.pathname)) status = 404;
    file = join(DIST, 'index.html');
  }
  const ext = extname(file);
  // Presentaciones: se sirven con la libreta de estudio añadida (el fichero en disco no cambia: conserva su huella).
  if (status === 200 && ext === '.html' && /^\/presentaciones\/[\w-]+\.html$/.test(url.pathname)) {
    let html: string;
    try { html = readFileSync(file, 'utf8'); } catch { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('No encontrado.'); }
    res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
    return res.end(withNotebook(html));
  }
  res.writeHead(status, {
    'content-type': MIME[ext] ?? 'application/octet-stream',
    'cache-control': file.includes(`${join(DIST, 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
wss.on('connection', (ws, req) => {
  const ip = guard.ip(req);
  if (!guard.wsOpen(ip)) { ws.close(1013, 'Demasiadas conexiones'); return; }
  const c: Client = { ws, room: '', role: 'player', alive: true, ip, bucket: new TokenBucket(40, 20), studentToken: readCookie(req, STUDENT_COOKIE), teacherId: guard.teacherFromRequest(req) };
  clients.add(c);
  ws.on('pong', () => { c.alive = true; });
  ws.on('message', (data) => handle(c, data.toString()));
  ws.on('close', () => {
    guard.wsClose(ip);
    clients.delete(c);
    const room = rooms.get(c.room);
    if (room && c.pid && ![...clients].some((x) => x.room === c.room && x.pid === c.pid)) {
      room.setConnected(c.pid, false);
      broadcast(room);
    }
  });
});

// Latido: detecta conexiones muertas (Chromebook que se duerme, wifi que cae…).
setInterval(() => {
  for (const c of clients) {
    if (!c.alive) { c.ws.terminate(); continue; }
    c.alive = false;
    c.ws.ping();
  }
}, 15_000);

// Temporizadores de las salas.
setInterval(() => {
  for (const room of rooms.values()) {
    try { if (room.tick()) broadcast(room); } catch (e) { console.error(`[tick] sala ${room.s.code}:`, e); }
  }
}, 250);

const cloud = startCloudSync(DATA_DIR);
if (cloud.enabled) console.log('[cloud] copia continua en Supabase activada');
let closing = false;
const shutdown = async () => {
  if (closing) return; closing = true;
  store.data.rooms = Object.fromEntries([...rooms].map(([k, r]) => [k, r.s]));
  store.flush(); progressHandler.log.flush(); klausAi.flush(); tablon.flush(); courseProgress.flush(); freeAccess.flush(); plusBilling.flush(); referrals.flush(); advent.flush(); notebooks.flush();
  // Última subida antes de apagar (un deploy en Render manda SIGTERM): como mucho 8 s.
  await Promise.race([cloud.flush(true), new Promise((r) => setTimeout(r, 8000))]);
  instanceLock.release(); process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
// Windows no entrega SIGTERM a procesos hijos: los tests paran el servidor por IPC con el mismo camino de apagado.
process.on('message', (m) => { if (m === 'shutdown') void shutdown(); });

// Limpieza periódica: salas abandonadas (sin nadie conectado) y contadores de los limitadores.
// Una sala con algún cliente conectado NUNCA se descarta; ver server/room-ttl.ts para los TTL.
function sweepRooms(at = Date.now()) {
  let removed = 0;
  for (const code of staleRooms([...rooms].map(([k, r]) => [k, r.s] as const), (code) => [...clients].some((c) => c.room === code), at)) {
    rooms.delete(code);
    delete store.data.rooms[code];
    removed++;
  }
  removed += roadHandler.sweep(at) + horenHandler.sweep(at) + horen002Handler.sweep(at) + horen003Handler.sweep(at) + horen004Handler.sweep(at) + lesenHandler.sweep(at) + lesen002Handler.sweep(at) + lesen003Handler.sweep(at) + boxingHandler.sweep(at);
  guard.sweep();
  if (removed) { store.saveSoon(); console.log(`[ttl] ${removed} sala(s) caducada(s) eliminada(s)`); }
}
setInterval(() => { try { klausAi.sweep(); } catch (e) { console.error('[klaus-ai] error en la limpieza:', (e as Error).name); } }, 6 * 3600_000).unref();
setInterval(() => { try { sweepRooms(); } catch (e) { console.error('[ttl] error en la limpieza:', e); } }, 10 * 60_000).unref();
sweepRooms();

/** IPs de la red local (wifi/ethernet), sin adaptadores virtuales; primero las típicas de casa/escuela. */
function lanIps(): string[] {
  const rank = (ip: string) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
  return Object.entries(networkInterfaces())
    .filter(([name]) => !/vEthernet|WSL|Docker|VirtualBox|VMware|Hyper-V|vboxnet|utun|tailscale|zerotier/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
    .map((i) => i.address)
    .sort((a, b) => rank(a) - rank(b));
}

server.listen(PORT, '0.0.0.0', () => {
  const ips = lanIps();
  console.log(`\n  DEUTSCH TRAINER // BLACKCARD`);
  console.log(`  → http://localhost:${PORT}`);
  for (const ip of ips) console.log(`  → http://${ip}:${PORT}   (alumnos en la misma wifi)`);
  console.log('');
});
