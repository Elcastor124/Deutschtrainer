// Copia en Supabase: restaura antes de arrancar, sube solo lo que cambia y no hace nada sin configuración.
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { restoreFromCloud, startCloudSync } from '../server/cloud-sync.ts';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'dt-cloud-')); dirs.push(d); return d; };
const env = { SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' } as NodeJS.ProcessEnv;

/** Supabase falso: una tabla en memoria con la misma API REST que usamos. */
function fakeSupabase() {
  const table = new Map<string, string>(); const calls: { method: string; url: string; headers: Record<string, string> }[] = []; const bodies: number[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>; calls.push({ method: init.method ?? 'GET', url, headers });
    if (headers.apikey !== 'sb_secret_test') return new Response('unauthorized', { status: 401 });
    if ((init.method ?? 'GET') === 'GET') {
      const q = new URL(url).searchParams, all = [...table].sort(([a], [b]) => (a < b ? -1 : 1)).map(([path, content]) => ({ path, content }));
      const off = Number(q.get('offset') ?? 0), lim = Number(q.get('limit') ?? all.length);
      return Response.json(all.slice(off, off + lim));
    }
    const rows = JSON.parse(String(init.body)) as { path: string; content: string }[]; bodies.push(rows.reduce((n, r) => n + r.content.length, 0));
    for (const row of rows) table.set(row.path, row.content);
    return new Response(null, { status: 201 });
  }) as typeof fetch;
  return { table, calls, f, bodies };
}

describe('cloud-sync (Supabase)', () => {
  it('sin variables de entorno no hace nada', async () => {
    const d = tmp();
    expect(await restoreFromCloud(d, {} as NodeJS.ProcessEnv)).toBe(0);
    expect(startCloudSync(d, { env: {} as NodeJS.ProcessEnv }).enabled).toBe(false);
  });
  it('restaura los .json guardados y descarta rutas raras', async () => {
    const s = fakeSupabase(); s.table.set('accounts.json', '{"version":1,"accounts":[]}'); s.table.set('../evil.json', 'x'); s.table.set('.server.lock', 'x');
    const d = tmp();
    expect(await restoreFromCloud(d, env, s.f)).toBe(1);
    expect(readFileSync(join(d, 'accounts.json'), 'utf8')).toBe('{"version":1,"accounts":[]}');
    expect(s.calls[0].url).toBe('https://x.supabase.co/rest/v1/dt_files?select=path,content&order=path&limit=200&offset=0');
    expect(s.calls[0].headers.Authorization).toBeUndefined(); // clave nueva: solo apikey
  });
  it('sube solo los ficheros cambiados, nunca temporales ni el candado', async () => {
    const s = fakeSupabase(); const d = tmp();
    writeFileSync(join(d, 'accounts.json'), 'A1'); writeFileSync(join(d, 'x.json.123.tmp'), 'T'); writeFileSync(join(d, '.server.lock'), 'L');
    const sync = startCloudSync(d, { env, f: s.f, everyMs: 60_000, log: { log() {}, error() {} } });
    await sync.flush();
    expect([...s.table.keys()]).toEqual([]); // ya existía al arrancar (= restaurado): no se resube
    writeFileSync(join(d, 'accounts.json'), 'A2'); writeFileSync(join(d, 'teacher-data.json'), 'T1');
    await sync.flush();
    expect(Object.fromEntries(s.table)).toEqual({ 'accounts.json': 'A2', 'teacher-data.json': 'T1' });
    const posts = s.calls.filter((c) => c.method === 'POST').length;
    await sync.flush(); expect(s.calls.filter((c) => c.method === 'POST').length).toBe(posts); // sin cambios, sin subida
    sync.stop();
  });
  it('si Supabase falla, reintenta en la siguiente vuelta sin perder el cambio', async () => {
    const s = fakeSupabase(); const d = tmp(); let down = true;
    const f = (async (u: string, i?: RequestInit) => (down ? new Response('boom', { status: 503 }) : s.f(u, i))) as typeof fetch;
    const errors: string[] = [];
    const sync = startCloudSync(d, { env, f, everyMs: 60_000, log: { log() {}, error: (m: string) => errors.push(m) } });
    writeFileSync(join(d, 'accounts.json'), 'A1');
    await sync.flush(); expect(errors.length).toBe(1); expect(s.table.size).toBe(0);
    down = false; await sync.flush(); expect(s.table.get('accounts.json')).toBe('A1');
    sync.stop();
  });
  it('restaura por páginas (con las libretas puede haber miles de ficheros)', async () => {
    const s = fakeSupabase(); for (let i = 0; i < 450; i++) s.table.set(`nb-acc_${String(i).padStart(4, '0')}-0.json`, `{"v":1,"n":${i}}`);
    const d = tmp();
    expect(await restoreFromCloud(d, env, s.f)).toBe(450);
    expect(s.calls.map((c) => new URL(c.url).searchParams.get('offset'))).toEqual(['0', '200', '400']);
    expect(readFileSync(join(d, 'nb-acc_0449-0.json'), 'utf8')).toBe('{"v":1,"n":449}');
  });
  it('sube en tandas de unos 4 MB (libretas grandes) y no relee lo que no ha cambiado', async () => {
    const s = fakeSupabase(); const d = tmp();
    const sync = startCloudSync(d, { env, f: s.f, everyMs: 60_000, log: { log() {}, error() {} } });
    for (let i = 0; i < 5; i++) writeFileSync(join(d, `nb-acc_x-${i}.json`), 'x'.repeat(1_500_000 + i));
    await sync.flush();
    expect(s.table.size).toBe(5);
    expect(s.bodies.length).toBeGreaterThan(1);
    for (const b of s.bodies) expect(b).toBeLessThanOrEqual(4 * 1024 * 1024);
    // Mismo tamaño y misma fecha que antes: en una vuelta normal ni se lee (ni se sube).
    // (Fecha fija de segundos enteros: utimes redondea los milisegundos.)
    const f0 = join(d, 'nb-acc_x-0.json'), when = new Date('2026-12-01T10:00:00Z');
    utimesSync(f0, when, when); await sync.flush();
    writeFileSync(f0, 'y'.repeat(1_500_000)); utimesSync(f0, when, when);
    const posts = s.bodies.length;
    await sync.flush(); expect(s.bodies.length).toBe(posts);
    // Al apagar (flush completo) se relee todo: ese cambio «invisible» también se sube.
    await sync.flush(true); expect(s.table.get('nb-acc_x-0.json')!.startsWith('y')).toBe(true);
    // Un cambio de verdad (otro tamaño o fecha) sí se sube.
    writeFileSync(f0, 'z'.repeat(1_400_000));
    await sync.flush(); expect(s.table.get('nb-acc_x-0.json')!.startsWith('z')).toBe(true);
    sync.stop();
  });
});
