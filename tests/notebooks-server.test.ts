// Libretas de estudio · servidor: almacén por (cuenta, libreta), API, límites, aislamiento entre cuentas, bloqueo de las de examen,
// conflictos de versión (rev), borrado real y que el contenido nunca llega a los logs.
import { createServer, type Server } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountStore } from '../server/accounts.ts';
import { FileNotebookStore, createNotebooksApi, type ExamGate, type NotebookLimits } from '../server/notebooks.ts';
import { EXAM_RULES, MAX_PAGES, encodePoints, type PageDoc } from '../shared/notebooks.ts';
import { ExamSessions, FINISH_GRACE_MS } from '../server/exam-sessions.ts';

const PW = 'zorro-azul-mesa-72-lluvia';
const dirs: string[] = [], servers: Server[] = [], cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise<void>((r) => s.close(() => r())); }
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const gz = (doc: unknown) => gzipSync(Buffer.from(JSON.stringify(doc))).toString('base64');
const page = (text = 'Hallo', extra: PageDoc['ops'] = []): PageDoc => ({ v: 1, paper: 'grid', ops: [{ t: 'x', i: 1, x: 4, y: 4, c: 0, z: 1, s: text }, ...extra] });
/** Texto aleatorio (casi incompresible) de unos `kb` KB comprimidos. */
const noisy = (kb: number): PageDoc => {
  const ops: PageDoc['ops'] = [];
  for (let n = 0, i = 1; n < kb * 1024 * 1.3; n += 600, i++) ops.push({ t: 'x', i, x: 0, y: 0, c: 0, z: 1, s: randomBytes(450).toString('base64') });
  return { v: 1, paper: 'plain', ops };
};
const pid = () => `p${randomBytes(8).toString('hex').slice(0, 9)}`;

async function setup({ dir = mkdtempSync(join(tmpdir(), 'nb-')), limits = {} as Partial<NotebookLimits>, exam = { active: () => null } as ExamGate | ExamSessions } = {}) {
  if (!dirs.includes(dir)) dirs.push(dir);
  const accounts = new AccountStore(dir);
  const store = new FileNotebookStore(dir);
  const api = createNotebooksApi({ accounts, guard: { ip: () => '10.0.0.1' }, store, exam, limits });
  cleanups.push(() => api.flush());
  const server = createServer((req, res) => { if (!api(req, res)) { res.writeHead(404); res.end(); } }); servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (path: string, token?: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { 'X-Student-Session': token } : {}), ...headers },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    });
    return { status: r.status, body: await r.json().catch(() => null) as any };
  };
  const user = async (alias: string) => { const r = await accounts.register(alias, PW); if (!r.ok) throw new Error(r.error); return { token: r.token, id: r.account.id }; };
  const save = (token: string, slot: number, id: string, doc: unknown, baseRev = 0, extra: Record<string, unknown> = {}) =>
    call(`/api/notebooks/${slot}/page/${id}`, token, { baseRev, data: typeof doc === 'string' ? doc : gz(doc), ...extra });
  return { call, user, save, api, store, dir, accounts };
}
const filesText = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');

describe('libretas · sesión y aislamiento', () => {
  it('sin sesión: 401 en todo', async () => {
    const s = await setup();
    expect((await s.call('/api/notebooks')).status).toBe(401);
    expect((await s.call(`/api/notebooks/0/page/${pid()}`)).status).toBe(401);
    expect((await s.save('', 0, pid(), page())).status).toBe(401);
    expect((await s.call('/api/notebooks', 'dts_inventado')).status).toBe(401);
  });

  it('la lista: 5 libretas, las de examen bloqueadas fuera de un examen', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee');
    const r = await s.call('/api/notebooks', ana.token);
    expect(r.status).toBe(200);
    expect(r.body.notebooks.map((n: any) => [n.slot, n.kind, n.locked])).toEqual([[0, 'study', false], [1, 'study', false], [2, 'study', false], [3, 'exam', true], [4, 'exam', true]]);
    expect(r.body.notebooks[3]).toEqual({ slot: 3, kind: 'exam', locked: true, reason: 'exam-only' });
    expect(r.body.exam).toEqual({ active: false, allowPaste: true });
    expect(r.body.maxPages).toBe(MAX_PAGES);
    expect(typeof r.body.owner).toBe('string');
    expect(r.body.owner).not.toContain(ana.id);
  });

  it('guardar y leer: rev sube, la página aparece en la lista con su tamaño', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee'); const id = pid();
    const w1 = await s.save(ana.token, 0, id, page('Erste Version'));
    expect(w1.status).toBe(200);
    expect(w1.body.page).toMatchObject({ id, rev: 1 });
    const w2 = await s.save(ana.token, 0, id, page('Zweite Version'), 1);
    expect(w2.body.page.rev).toBe(2);
    const r = await s.call(`/api/notebooks/0/page/${id}`, ana.token);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id, rev: 2, data: gz(page('Zweite Version')) });
    const list = (await s.call('/api/notebooks', ana.token)).body;
    expect(list.notebooks[0].pages).toEqual([{ id, rev: 2, bytes: r.body.bytes, at: expect.any(Number) }]);
    expect(list.usage).toBe(r.body.bytes);
  });

  it('un alumno no puede leer ni escribir las libretas de otro cambiando ids', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee'), ben = await s.user('Ben_Box'); const id = pid();
    await s.save(ana.token, 1, id, page('Ana privat'));
    expect((await s.call(`/api/notebooks/1/page/${id}`, ben.token)).status).toBe(404);
    // Ben escribe con el mismo id: crea SU página; la de Ana no cambia.
    expect((await s.save(ben.token, 1, id, page('Ben'))).status).toBe(200);
    expect((await s.call(`/api/notebooks/1/page/${id}/delete`, ben.token, {})).status).toBe(200);
    expect((await s.call(`/api/notebooks/1/page/${id}`, ana.token)).body.data).toBe(gz(page('Ana privat')));
    // No hay forma de nombrar la cuenta en la URL: rutas con el id de Ana no existen.
    expect((await s.call(`/api/notebooks/${ana.id}/1/page/${id}`, ben.token)).status).toBe(404);
    expect((await s.call(`/api/notebooks/1/page/${id}?account=${ana.id}`, ben.token)).status).toBe(404);
  });

  it('huecos e ids no válidos: 404', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee');
    for (const p of ['/api/notebooks/5/page/pabc123xyz', '/api/notebooks/-1/page/pabc123xyz', '/api/notebooks/a/page/pabc123xyz', '/api/notebooks/0/page/__proto__', '/api/notebooks/0/page/..%2F..%2Faccounts', '/api/notebooks/0/page/pABC123XYZ', '/api/notebooks/0/nada'])
      expect((await s.call(p, ana.token)).status, p).toBe(404);
  });
});

describe('libretas · examen', () => {
  it('las de examen dan 403 (leer y escribir) si no hay examen activo', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee');
    for (const slot of [3, 4]) {
      expect((await s.call(`/api/notebooks/${slot}/page/${pid()}`, ana.token)).status).toBe(403);
      const w = await s.save(ana.token, slot, pid(), page());
      expect(w.status).toBe(403); expect(w.body.code).toBe('locked');
      expect((await s.call(`/api/notebooks/${slot}/title`, ana.token, { title: 'x' })).status).toBe(403);
      expect((await s.call(`/api/notebooks/${slot}/clear`, ana.token, {})).status).toBe(403);
    }
  });

  it('con examen activo: las de examen se abren y las de estudio quedan ocultas y bloqueadas', async () => {
    const active = new Set<string>();
    const s = await setup({ exam: { active: (id) => (active.has(id) ? { examId: 'horen-001', allowPaste: false } : null) } });
    const ana = await s.user('Ana_Lee'), ben = await s.user('Ben_Box');
    const id = pid();
    await s.save(ana.token, 0, id, page('Notiz'));
    active.add(ana.id);
    const list = (await s.call('/api/notebooks', ana.token)).body;
    expect(list.exam).toEqual({ active: true, allowPaste: false });
    expect(list.notebooks.map((n: any) => [n.kind, n.locked])).toEqual([['study', true], ['study', true], ['study', true], ['exam', false], ['exam', false]]);
    expect(list.notebooks[0]).toEqual({ slot: 0, kind: 'study', locked: true, reason: 'exam-running' });
    expect((await s.call(`/api/notebooks/0/page/${id}`, ana.token)).status).toBe(403);
    expect((await s.save(ana.token, 0, id, page('x'), 1)).status).toBe(403);
    expect((await s.save(ana.token, 3, pid(), page('Prüfung'))).status).toBe(200);
    // El examen de Ana no abre nada a Ben.
    expect((await s.save(ben.token, 3, pid(), page())).status).toBe(403);
    // Al terminar, vuelve a quedar bloqueada (y lo escrito se conserva).
    active.delete(ana.id);
    expect((await s.call('/api/notebooks', ana.token)).body.notebooks[3].locked).toBe(true);
    expect((await s.call(`/api/notebooks/0/page/${id}`, ana.token)).status).toBe(200);
  });
});

describe('libretas · sesiones de examen («cualquier examen»)', () => {
  it('empezar abre las de examen solo a esa cuenta; terminar las cierra y conserva lo escrito', async () => {
    const exam = new ExamSessions();
    const s = await setup({ exam }); const ana = await s.user('Ana_Lee'); const ben = await s.user('Ben_Ox');
    expect((await s.call('/api/notebooks/exam/start', ana.token, { examId: 'nada' })).status).toBe(400);
    expect((await s.call('/api/notebooks/exam/start', undefined, { examId: 'horen-001' })).status).toBe(401);
    expect((await s.call('/api/notebooks/exam/start', ana.token)).status).toBe(405);
    const st = await s.call('/api/notebooks/exam/start', ana.token, { examId: 'lesen-002' });
    expect(st.status).toBe(200); expect(st.body.exam).toMatchObject({ active: true, examId: 'lesen-002', allowPaste: true });
    expect(st.body.exam.token).toMatch(/^[0-9a-f]{32}$/);
    const id = pid();
    expect((await s.save(ana.token, 3, id, page('Notiz'))).status).toBe(200);
    expect((await s.save(ana.token, 0, pid(), page())).status).toBe(403); // las de estudio, no
    expect((await s.save(ben.token, 3, pid(), page())).status).toBe(403); // a Ben no le abre nada
    // El fin con la ficha de Ana no vale para Ben (no tiene sesión) ni termina la de Ana.
    expect((await s.call('/api/notebooks/exam/finish', ben.token, { token: st.body.exam.token })).body.ended).toBe(false);
    const fin = await s.call('/api/notebooks/exam/finish', ana.token, { token: st.body.exam.token });
    expect(fin.body).toMatchObject({ ended: true, exam: { active: false } });
    expect((await s.call(`/api/notebooks/3/page/${id}`, ana.token)).status).toBe(403);
    // En el siguiente examen la libreta sigue ahí (se conserva).
    await s.call('/api/notebooks/exam/start', ana.token, { examId: 'road-a1-a2' });
    expect((await s.call(`/api/notebooks/3/page/${id}`, ana.token)).status).toBe(200);
  });
  it('caduca sola si el alumno se va sin terminar; reanudar el mismo examen no alarga el plazo', () => {
    let t = 1_000_000; const exam = new ExamSessions({ now: () => t });
    const a = exam.start('acc', 'horen-001');
    expect(a.until).toBe(1_000_000 + (EXAM_RULES['horen-001'].minutes + 15) * 60_000);
    t += 30 * 60_000; expect(exam.start('acc', 'horen-001').until).toBe(a.until);
    expect(exam.start('acc', 'lesen-001').until).toBe(t + (EXAM_RULES['lesen-001'].minutes + 15) * 60_000); // otro examen: plazo nuevo
    t += 200 * 60_000; expect(exam.active('acc')).toBeNull();
  });
  it('tras terminar, un minuto de prórroga: las de examen aceptan escrituras (no lecturas) y las de estudio ya se abren', async () => {
    let t = 5_000_000; const exam = new ExamSessions({ now: () => t });
    const s = await setup({ exam }); const ana = await s.user('Ana_Lee');
    const st = await s.call('/api/notebooks/exam/start', ana.token, { examId: 'horen-001' });
    const id = pid();
    expect((await s.save(ana.token, 3, id, page('Antwort'))).status).toBe(200);
    expect((await s.call('/api/notebooks/exam/finish', ana.token, { token: st.body.exam.token })).body.ended).toBe(true);
    // El último guardado de la cola llega después del fin: se acepta.
    expect((await s.save(ana.token, 3, id, page('Antwort 2'), 1)).status).toBe(200);
    expect((await s.save(ana.token, 4, pid(), page('neu'))).status).toBe(200);
    // Pero leer y la lista ya las dan por cerradas; las de estudio se abren en el acto.
    expect((await s.call(`/api/notebooks/3/page/${id}`, ana.token)).status).toBe(403);
    const list = (await s.call('/api/notebooks', ana.token)).body;
    expect(list.exam.active).toBe(false);
    expect(list.notebooks.map((n: any) => n.locked)).toEqual([false, false, false, true, true]);
    expect((await s.save(ana.token, 0, pid(), page())).status).toBe(200);
    // Pasada la prórroga, se cierran también para escribir.
    t += FINISH_GRACE_MS + 1000;
    expect((await s.save(ana.token, 3, id, page('zu spät'), 2)).status).toBe(403);
    // Y lo escrito en la prórroga se conserva para el próximo examen.
    await s.call('/api/notebooks/exam/start', ana.token, { examId: 'horen-001' });
    expect((await s.call(`/api/notebooks/3/page/${id}`, ana.token)).body.data).toBe(gz(page('Antwort 2')));
  });
  it('un examen nuevo durante la prórroga funciona como siempre', async () => {
    let t = 5_000_000; const exam = new ExamSessions({ now: () => t });
    const s = await setup({ exam }); const ana = await s.user('Ana_Lee');
    const a = await s.call('/api/notebooks/exam/start', ana.token, { examId: 'horen-001' });
    await s.call('/api/notebooks/exam/finish', ana.token, { token: a.body.exam.token });
    t += 10_000;
    const b = await s.call('/api/notebooks/exam/start', ana.token, { examId: 'lesen-001' });
    expect(b.body.exam.until).toBe(t + (EXAM_RULES['lesen-001'].minutes + 15) * 60_000);
    expect((await s.save(ana.token, 0, pid(), page())).status).toBe(403); // estudio, bloqueadas otra vez
    expect((await s.save(ana.token, 3, pid(), page())).status).toBe(200);
    expect(exam.lingering(ana.id)).toBe(false); // el inicio borró la prórroga
    // Pasado el minuto de la prórroga antigua, el examen nuevo sigue abierto.
    t += FINISH_GRACE_MS + 1000;
    expect((await s.call(`/api/notebooks/3/page/${pid()}`, ana.token)).status).toBe(404); // abierta (la página no existe)
    // La ficha del examen anterior no termina el nuevo.
    expect((await s.call('/api/notebooks/exam/finish', ana.token, { token: a.body.exam.token })).body.ended).toBe(false);
    expect(exam.active(ana.id)?.examId).toBe('lesen-001');
  });
  it('ficha: un fin sin ficha, con una equivocada o con la de un inicio anterior no termina la sesión; la última sí', async () => {
    const exam = new ExamSessions();
    const s = await setup({ exam }); const ana = await s.user('Ana_Lee');
    const one = await s.call('/api/notebooks/exam/start', ana.token, { examId: 'road-a1-a2' });
    // Reanudar el mismo examen (otra pestaña, StrictMode): mismo plazo, ficha nueva.
    const two = await s.call('/api/notebooks/exam/start', ana.token, { examId: 'road-a1-a2' });
    expect(two.body.exam.until).toBe(one.body.exam.until);
    expect(two.body.exam.token).not.toBe(one.body.exam.token);
    for (const body of [{}, { token: 'x' }, { token: 'f'.repeat(32) }, { token: one.body.exam.token }]) {
      const r = await s.call('/api/notebooks/exam/finish', ana.token, body);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ ended: false, exam: { active: true, examId: 'road-a1-a2' } });
    }
    expect((await s.save(ana.token, 3, pid(), page())).status).toBe(200);
    expect((await s.call('/api/notebooks/exam/finish', ana.token, { token: two.body.exam.token })).body.ended).toBe(true);
    expect(exam.active(ana.id)).toBeNull();
    // Repetir el fin no hace nada más.
    expect((await s.call('/api/notebooks/exam/finish', ana.token, { token: two.body.exam.token })).body.ended).toBe(false);
  });
  it('las rutas de examen tienen su propio límite: no gastan ni se bloquean por los guardados', async () => {
    const exam = new ExamSessions();
    const s = await setup({ exam, limits: { savesPerMin: 2, examPerMin: 6 } }); const ana = await s.user('Ana_Lee');
    let tok = '';
    for (let i = 0; i < 3; i++) {
      tok = (await s.call('/api/notebooks/exam/start', ana.token, { examId: 'horen-002' })).body.exam.token;
      if (i < 2) await s.call('/api/notebooks/exam/finish', ana.token, { token: tok });
    }
    // 5 avisos de examen y aún quedan los 2 guardados del minuto.
    expect((await s.save(ana.token, 3, pid(), page())).status).toBe(200);
    expect((await s.save(ana.token, 3, pid(), page())).status).toBe(200);
    expect((await s.save(ana.token, 3, pid(), page())).status).toBe(429);
    // Con los guardados agotados, el fin del examen sigue funcionando.
    expect((await s.call('/api/notebooks/exam/finish', ana.token, { token: tok })).body.ended).toBe(true);
    // Y el suyo propio también corta: 7.ª llamada del minuto.
    const r = await s.call('/api/notebooks/exam/start', ana.token, { examId: 'horen-002' });
    expect(r.status).toBe(429); expect(r.body.code).toBe('rate');
  });
  it('las rutas de examen piden JSON del mismo origen', async () => {
    const s = await setup({ exam: new ExamSessions() }); const ana = await s.user('Ana_Lee');
    expect((await s.call('/api/notebooks/exam/start', ana.token, { examId: 'horen-001' }, { Origin: 'http://evil.example' })).status).toBe(403);
    expect((await s.call('/api/notebooks/exam/start', ana.token, 'examId=horen-001', { 'Content-Type': 'application/x-www-form-urlencoded' })).status).toBe(403);
  });
  it('sin control de sesiones (puerta fija), las rutas de examen no existen', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee');
    expect((await s.call('/api/notebooks/exam/start', ana.token, { examId: 'horen-001' })).status).toBe(404);
  });
});

describe('libretas · conflictos de versión', () => {
  it('dos pestañas con la misma base: la segunda recibe 409 con la versión del servidor y puede imponer la suya', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee'); const id = pid();
    await s.save(ana.token, 0, id, page('Basis'));
    const a = await s.save(ana.token, 0, id, page('Tab A'), 1);
    expect(a.status).toBe(200);
    const b = await s.save(ana.token, 0, id, page('Tab B'), 1);
    expect(b.status).toBe(409);
    expect(b.body.code).toBe('conflict');
    expect(b.body.current).toMatchObject({ id, rev: 2, data: gz(page('Tab A')) });
    const keepMine = await s.save(ana.token, 0, id, page('Tab B'), b.body.current.rev);
    expect(keepMine.body.page.rev).toBe(3);
    expect((await s.call(`/api/notebooks/0/page/${id}`, ana.token)).body.data).toBe(gz(page('Tab B')));
  });
  it('si la página se borró en otro sitio, el conflicto lo dice (current: null)', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee'); const id = pid();
    await s.save(ana.token, 0, id, page('x'));
    await s.call(`/api/notebooks/0/page/${id}/delete`, ana.token, {});
    const r = await s.save(ana.token, 0, id, page('y'), 1);
    expect(r.status).toBe(409); expect(r.body.current).toBeNull();
  });
});

describe('libretas · límites y validación', () => {
  it('página demasiado grande: 413 con código y mensaje claro, y no se guarda nada', async () => {
    const s = await setup({ limits: { page: 1024 } }); const ana = await s.user('Ana_Lee'); const id = pid();
    const r = await s.save(ana.token, 0, id, noisy(2));
    expect(r.status).toBe(413); expect(r.body.code).toBe('page'); expect(r.body.error).toMatch(/página/i);
    expect((await s.call(`/api/notebooks/0/page/${id}`, ana.token)).status).toBe(404);
  });
  it('tope por libreta y por cuenta (bytes comprimidos)', async () => {
    const one = Buffer.from(gz(noisy(2)), 'base64').length; // ≈ 2,5 KB; cada página aleatoria varía muy poco
    const s = await setup({ limits: { page: 4096, notebook: Math.round(2.5 * one), account: Math.round(3.5 * one) } });
    const ana = await s.user('Ana_Lee');
    expect((await s.save(ana.token, 0, pid(), noisy(2))).status).toBe(200);
    expect((await s.save(ana.token, 0, pid(), noisy(2))).status).toBe(200);
    const nb = await s.save(ana.token, 0, pid(), noisy(2));
    expect(nb.status).toBe(413); expect(nb.body.code).toBe('notebook'); expect(nb.body.error).toMatch(/libreta/i);
    expect((await s.save(ana.token, 1, pid(), noisy(2))).status).toBe(200);
    const acc = await s.save(ana.token, 1, pid(), noisy(2));
    expect(acc.status).toBe(413); expect(acc.body.code).toBe('account');
    // Reescribir una página con algo más pequeño siempre se puede (no se queda atascado al límite).
    const list = (await s.call('/api/notebooks', ana.token)).body;
    const first = list.notebooks[0].pages[0];
    expect((await s.save(ana.token, 0, first.id, page('kurz'), first.rev)).status).toBe(200);
  });
  it('tope global de disco (todas las cuentas)', async () => {
    const b64 = gz(noisy(2)).length;
    const s = await setup({ limits: { total: Math.round(2.5 * b64) } });
    const ana = await s.user('Ana_Lee'), ben = await s.user('Ben_Box');
    expect((await s.save(ana.token, 0, pid(), noisy(2))).status).toBe(200);
    expect((await s.save(ben.token, 1, pid(), noisy(2))).status).toBe(200);
    const all = await s.save(ben.token, 2, pid(), noisy(2));
    expect(all.status).toBe(413); expect(all.body.code).toBe('total');
  });
  it(`como mucho ${MAX_PAGES} páginas por libreta`, async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee');
    for (let k = 0; k < MAX_PAGES; k++) expect((await s.save(ana.token, 2, pid(), page(`S${k}`))).status).toBe(200);
    const r = await s.save(ana.token, 2, pid(), page());
    expect(r.status).toBe(413); expect(r.body.code).toBe('pages');
  });
  it('rechaza base64 roto, gzip roto, JSON roto, esquema malo y bombas de descompresión', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee');
    expect((await s.save(ana.token, 0, pid(), '###no base64###')).status).toBe(400);
    expect((await s.save(ana.token, 0, pid(), Buffer.from('hola').toString('base64'))).status).toBe(400);
    expect((await s.save(ana.token, 0, pid(), gzipSync(Buffer.from('{no json')).toString('base64'))).status).toBe(400);
    const sch = await s.save(ana.token, 0, pid(), { v: 1, paper: 'grid', ops: [{ t: 's', i: 1, c: 0, w: 1, p: [500, 500] }] });
    expect(sch.status).toBe(400); expect(sch.body.error).toMatch(/página/);
    expect((await s.save(ana.token, 0, pid(), gzipSync(Buffer.from('{"v":1,"paper":"grid","ops":[],"__proto__":{"x":1}}')).toString('base64'))).status).toBe(400);
    const bomb = gzipSync(Buffer.alloc(8_000_000, 0x20)).toString('base64');
    const b = await s.save(ana.token, 0, pid(), bomb);
    expect(b.status).toBe(413); expect(b.body.code).toBe('page');
    expect((await s.call(`/api/notebooks/0/page/${pid()}`, ana.token, { baseRev: -1, data: gz(page()) })).status).toBe(400);
    expect((await s.call(`/api/notebooks/0/page/${pid()}`, ana.token, '{"baseRev":0,')).status).toBe(400);
    expect(({} as Record<string, unknown>).x).toBeUndefined(); // sin contaminación de prototipos
    expect((await s.call('/api/notebooks', ana.token)).body.usage).toBe(0);
  });
  it('mismo origen y JSON obligatorios en las escrituras (CSRF)', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee');
    const body = JSON.stringify({ baseRev: 0, data: gz(page()) });
    expect((await s.call(`/api/notebooks/0/page/${pid()}`, ana.token, body, { 'Content-Type': 'text/plain' })).status).toBe(403);
    expect((await s.call(`/api/notebooks/0/page/${pid()}`, ana.token, body, { Origin: 'http://evil.example' })).status).toBe(403);
  });
  it('límite de ritmo de guardados por cuenta', async () => {
    const s = await setup({ limits: { savesPerMin: 3 } }); const ana = await s.user('Ana_Lee'); const id = pid();
    for (let k = 0; k < 3; k++) expect((await s.save(ana.token, 0, id, page(`v${k}`), k)).status).toBe(200);
    const r = await s.save(ana.token, 0, id, page('v3'), 3);
    expect(r.status).toBe(429); expect(r.body.code).toBe('rate');
  });
  it('título: se guarda limpio y tiene un máximo', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee');
    const r = await s.call('/api/notebooks/1/title', ana.token, { title: '  Grammatik  ' });
    expect(r.status).toBe(200); expect(r.body.notebook.title).toBe('Grammatik');
    expect((await s.call('/api/notebooks', ana.token)).body.notebooks[1].title).toBe('Grammatik');
    expect((await s.call('/api/notebooks/1/title', ana.token, { title: 'x'.repeat(41) })).status).toBe(400);
    expect((await s.call('/api/notebooks/1/title', ana.token, { title: 7 })).status).toBe(400);
  });
});

describe('libretas · persistencia, borrado y privacidad', () => {
  it('los datos siguen ahí tras reiniciar el servidor (otro almacén sobre el mismo DATA_DIR)', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee'); const id = pid();
    await s.save(ana.token, 2, id, page('Bleibt'));
    await s.call('/api/notebooks/2/title', ana.token, { title: 'Vokabeln' });
    s.api.flush(); s.accounts.persist();
    const again = await setup({ dir: s.dir });
    const tok = (await again.accounts.login('Ana_Lee', PW));
    if (!tok.ok) throw new Error('login');
    const r = await again.call(`/api/notebooks/2/page/${id}`, tok.token);
    expect(r.status).toBe(200); expect(r.body.rev).toBe(1); expect(r.body.data).toBe(gz(page('Bleibt')));
    expect((await again.call('/api/notebooks', tok.token)).body.notebooks[2].title).toBe('Vokabeln');
  });

  it('un fichero de primer nivel por (cuenta, libreta), con nombre que sincroniza cloud-sync, y no se carga nada al arrancar', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee');
    await s.save(ana.token, 0, pid(), page()); await s.save(ana.token, 1, pid(), page());
    s.api.flush();
    const files = readdirSync(s.dir).filter((f) => f.startsWith('nb-'));
    expect(files.sort()).toEqual([`nb-${ana.id}-0.json`, `nb-${ana.id}-1.json`]);
    for (const f of files) expect(f).toMatch(/^[\w.-]+\.json$/);
    const fresh = new FileNotebookStore(s.dir);
    expect(fresh.loaded).toBe(0);
    expect(fresh.totalBytes()).toBeGreaterThan(0);
  });

  it('vaciar, eliminar y borrar la cuenta: el contenido desaparece de verdad del disco (sin copia)', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee');
    const mark = (t: string) => page(`GEHEIM-${t}-${randomBytes(6).toString('hex')}`);
    const a = mark('A'), b = mark('B'), c = mark('C');
    const text = (d: PageDoc) => (d.ops[0] as { s: string }).s;
    await s.save(ana.token, 0, pid(), a); await s.save(ana.token, 1, pid(), b); await s.save(ana.token, 2, pid(), c);
    await s.call('/api/notebooks/2/title', ana.token, { title: 'Mein Titel' });
    s.api.flush();
    const raw = (d: PageDoc) => gz(d);
    expect(filesText(s.dir)).toContain(raw(a));
    const cl = await s.call('/api/notebooks/0/clear', ana.token, {});
    expect(cl.status).toBe(200); expect(cl.body.notebook.pages).toEqual([]);
    const del = await s.call('/api/notebooks/1/delete', ana.token, {});
    expect(del.status).toBe(200); expect(del.body.notebook).toMatchObject({ slot: 1, title: '', pages: [] });
    s.api.flush();
    const after = filesText(s.dir);
    expect(after).not.toContain(raw(a)); expect(after).not.toContain(raw(b)); expect(after).toContain(raw(c));
    // Borrar la cuenta: se sobrescribe (no se desvincula) para que la copia en Supabase también quede vacía.
    s.api.forget(ana.id); s.api.flush();
    const gone = filesText(s.dir);
    expect(gone).not.toContain(raw(c)); expect(gone).not.toContain('Mein Titel'); expect(gone).not.toContain(text(c));
    expect(readdirSync(s.dir).filter((f) => f.startsWith('nb-')).every((f) => JSON.parse(readFileSync(join(s.dir, f), 'utf8')).deleted === true)).toBe(true);
  });

  it('nunca escribe el contenido de una página en los logs (ni al fallar)', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    const s = await setup({ limits: { page: 2048 } }); const ana = await s.user('Ana_Lee');
    const secret = `SECRETO-${randomBytes(6).toString('hex')}`;
    const ok = page(secret);
    await s.save(ana.token, 0, pid(), ok);
    await s.save(ana.token, 0, pid(), { v: 1, paper: 'grid', ops: [{ t: 'x', i: 1, x: 0, y: 0, c: 99, z: 1, s: secret }] });
    await s.save(ana.token, 0, pid(), { ...noisy(3), ops: [...noisy(3).ops, { t: 'x', i: 999, x: 0, y: 0, c: 0, z: 1, s: secret }] });
    await s.save(ana.token, 0, pid(), gzipSync(Buffer.from(`{${secret}`)).toString('base64'));
    s.api.flush();
    const logged = spies.flatMap((sp) => sp.mock.calls.flat()).map(String).join('\n');
    expect(logged).not.toContain(secret);
    expect(logged).not.toContain(gz(ok));
  });

  it('un trazo real (delta-codificado) se guarda y se lee igual', async () => {
    const s = await setup(); const ana = await s.user('Ana_Lee'); const id = pid();
    const doc: PageDoc = { v: 1, paper: 'lined', ops: [{ t: 's', i: 1, c: 1, w: 2, p: encodePoints([[10, 10], [11, 12], [15, 12], [20, 30]]) }] };
    expect((await s.save(ana.token, 0, id, doc)).status).toBe(200);
    expect((await s.call(`/api/notebooks/0/page/${id}`, ana.token)).body.data).toBe(gz(doc));
  });
});
