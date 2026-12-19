// Copia de seguridad de DATA_DIR en Supabase (Postgres vía REST), para hostings sin disco persistente (p. ej. Render free).
// Al arrancar se recuperan los ficheros; mientras corre, los *.json que cambian se suben cada pocos segundos y al apagar.
// Sin SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY no hace nada (desarrollo local, tests, servidores con disco).
//
// Tabla (se crea una vez en el SQL Editor de Supabase; RLS activado y SIN políticas = solo la service role la ve):
//   create table if not exists dt_files (path text primary key, content text not null, updated_at timestamptz not null default now());
//   alter table dt_files enable row level security;
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TABLE = 'dt_files';
/** Filas por petición al restaurar (con las libretas puede haber miles de ficheros: nunca todo de una vez). */
const PAGE = 200;
/** Tope orientativo de una subida: las libretas pesan hasta unos MB y se agrupan sin pasar de aquí (salvo un fichero solo). */
const BATCH_BYTES = 4 * 1024 * 1024;
/** Cada cuántas vueltas se vuelven a leer todos los ficheros aunque su fecha y tamaño no hayan cambiado (red de seguridad). */
const FULL_EVERY = 60;
/** Solo ficheros de datos de primer nivel: ni temporales (*.tmp), ni ocultos (.server.lock), ni subcarpetas. */
const tracked = (name: string) => /^[\w.-]+\.json$/.test(name) && !name.startsWith('.');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** `flush(true)` relee todos los ficheros aunque su fecha y tamaño no cambien (al apagar: nada puede quedarse sin subir). */
export interface CloudSync { enabled: boolean; flush(full?: boolean): Promise<void>; stop(): void }
type Fetch = typeof fetch;

export function cloudConfig(env: NodeJS.ProcessEnv = process.env) {
  const url = (env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const key = (env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  return url && key ? { url, key } : null;
}

/** Descarga los ficheros guardados y los escribe en dataDir (antes de que los lean los almacenes). Devuelve cuántos. */
export async function restoreFromCloud(dataDir: string, env: NodeJS.ProcessEnv = process.env, f: Fetch = fetch): Promise<number> {
  const cfg = cloudConfig(env); if (!cfg) return 0;
  mkdirSync(dataDir, { recursive: true });
  let n = 0;
  // Por páginas y en orden estable: con cientos de libretas, una sola respuesta sería enorme.
  for (let offset = 0; ; offset += PAGE) {
    const r = await f(`${cfg.url}/rest/v1/${TABLE}?select=path,content&order=path&limit=${PAGE}&offset=${offset}`, { headers: headers(cfg.key) });
    if (!r.ok) throw new Error(`Supabase respondió ${r.status} al leer ${TABLE}: ${(await r.text()).slice(0, 200)}`);
    const rows = await r.json() as { path: string; content: string }[];
    for (const row of rows) {
      if (!tracked(row.path) || typeof row.content !== 'string') continue;
      const file = join(dataDir, row.path), tmp = `${file}.restore.tmp`;
      writeFileSync(tmp, row.content, { mode: 0o600 }); renameSync(tmp, file); n++;
    }
    if (rows.length < PAGE) break;
  }
  return n;
}

/** Sube los *.json que cambian (por contenido) cada `everyMs`. */
export function startCloudSync(dataDir: string, { env = process.env, f = fetch, everyMs = 5000, log = console }: { env?: NodeJS.ProcessEnv; f?: Fetch; everyMs?: number; log?: Pick<Console, 'log' | 'error'> } = {}): CloudSync {
  const cfg = cloudConfig(env);
  if (!cfg) return { enabled: false, flush: async () => {}, stop: () => {} };
  const sent = new Map<string, string>();
  /** Fecha y tamaño de cada fichero la última vez que se leyó: si no cambian, no se vuelve a leer ni a calcular su huella. */
  const seen = new Map<string, string>();
  const stamp = (name: string) => { try { const st = statSync(join(dataDir, name)); return `${Math.trunc(st.mtimeMs)}:${st.size}`; } catch { return null; } };
  // Lo restaurado ya está en la nube: no se vuelve a subir si no cambia.
  for (const name of list()) { sent.set(name, sha(readFileSync(join(dataDir, name), 'utf8'))); const s = stamp(name); if (s) seen.set(name, s); }
  let running: Promise<void> | null = null, failing = false, round = 0;

  function list() { return existsSync(dataDir) ? readdirSync(dataDir).filter(tracked) : []; }
  async function upload(rows: { path: string; content: string; updated_at: string }[]) {
    const r = await f(`${cfg!.url}/rest/v1/${TABLE}`, { method: 'POST', headers: { ...headers(cfg!.key), 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
    if (!r.ok) throw new Error(`Supabase respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
    for (const row of rows) sent.set(row.path, sha(row.content));
  }
  async function push(force = false) {
    const full = round++ % FULL_EVERY === 0 || force;
    const rows: { path: string; content: string; updated_at: string }[] = [];
    const stamps = new Map<string, [string, string]>(); // nombre → [fecha:tamaño, huella]
    for (const name of list()) {
      const st = stamp(name); if (!st) continue;
      if (!full && seen.get(name) === st && sent.has(name)) continue; // sin tocar desde la última vuelta
      let content: string; try { content = readFileSync(join(dataDir, name), 'utf8'); } catch { continue; }
      const h = sha(content); stamps.set(name, [st, h]);
      if (sent.get(name) !== h) rows.push({ path: name, content, updated_at: new Date().toISOString() });
    }
    // En tandas de como mucho ~4 MB (una libreta grande va sola).
    let batch: typeof rows = [], bytes = 0;
    for (const row of rows) {
      if (batch.length && bytes + row.content.length > BATCH_BYTES) { await upload(batch); batch = []; bytes = 0; }
      batch.push(row); bytes += row.content.length;
    }
    if (batch.length) await upload(batch);
    // Solo se recuerda la fecha de lo que ya está a salvo: si una subida falla, la próxima vuelta lo vuelve a leer.
    for (const [name, [st, h]] of stamps) if (sent.get(name) === h) seen.set(name, st);
    if (failing) { failing = false; log.log('[cloud] sincronización recuperada'); }
  }
  const run = (full: boolean) => push(full).catch((e: Error) => { if (!failing) log.error(`[cloud] no se pudo guardar en Supabase (se reintenta): ${e.message}`); failing = true; }).finally(() => { running = null; });
  // Una pasada completa pedida mientras corre otra normal espera a que esta acabe y luego relee todo.
  const flush = async (full = false): Promise<void> => {
    if (running) { await running; if (!full) return; }
    running = run(full); return running;
  };
  const timer = setInterval(() => { if (!running) void flush(); }, everyMs); timer.unref?.();
  return { enabled: true, flush, stop: () => clearInterval(timer) };
}

/** Claves antiguas (JWT «eyJ…»): apikey + Authorization. Claves nuevas (sb_secret_…): solo apikey. */
function headers(key: string): Record<string, string> { return key.startsWith('eyJ') ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key }; }
