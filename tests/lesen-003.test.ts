// Leseverstehen 003 (Prüfung A2 · Teil 2): integridad frente al documento, clave solo en el servidor
// y resultados/salas separados de Leseverstehen 001.
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LESEN_EXAM, LESEN_SECRET, LESEN_SPEC_SHA256 } from '../server/lesen/content-003.ts';
import { LESEN_EXAM as LESEN_001 } from '../server/lesen/content-001.ts';
import { LESEN_EXAM as LESEN_002 } from '../server/lesen/content-002.ts';
import { scoreOf } from '../shared/lesen.ts';
import { LESEN_CONTENTS, cleanAnswers, createLesenHandler } from '../server/lesen.ts';

const C3 = LESEN_CONTENTS['003'];
const spec = readFileSync(join(import.meta.dirname, '../server/lesen/spec-003.md'));
const specText = spec.toString('utf8').replace(/\r\n/g, '\n');
const questions = LESEN_EXAM.parts.flatMap((p) => p.questions);
const KEY_FROM_DOC = (() => {
  const sect = specText.slice(specText.indexOf('# 3. LÖSUNGSSCHLÜSSEL'), specText.indexOf('# 4. RESULTADOS'));
  const map: Record<string, string> = {};
  for (const m of sect.matchAll(/^(\d+): (\S+)$/gm)) map[`q${m[1]}`] = m[2] === 'Richtig' ? 'R' : m[2] === 'Falsch' ? 'F' : m[2];
  return map;
})();
const textOf = (b: (typeof LESEN_EXAM.parts)[number]['text'][number]) => b.t === 'p' || b.t === 'h' ? [b.text] : b.t === 'ad' ? [b.title, ...b.lines] : b.t === 'meta' ? b.rows.map(([k, v]) => `${k}: ${v}`) : b.rows.map((r) => `| ${r.join(' | ')} |`);

describe('Leseverstehen 003 · contenido', () => {
  it('está copiado del documento sin cambios (hash sobre LF)', () => {
    expect(createHash('sha256').update(specText).digest('hex')).toBe(LESEN_SPEC_SHA256);
    expect(LESEN_EXAM.id).toBe('lesen-003'); expect(LESEN_EXAM.level).toBe('A2');
  });
  it('25 preguntas 1–25, 25 puntos, 5 Teile (8+8+10+10+9 = 45 min)', () => {
    expect(questions.map((q) => q.number)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(LESEN_EXAM.maxPoints).toBe(25);
    expect(LESEN_EXAM.parts.map((p) => [p.minutes, p.questions.length])).toEqual([[8, 5], [8, 5], [10, 6], [10, 5], [9, 4]]);
    expect(LESEN_EXAM.parts.reduce((s, p) => s + p.minutes, 0)).toBe(45);
    expect(LESEN_EXAM.minutes).toBe(45);
  });
  it('la clave coincide con el Lösungsschlüssel y con la «Respuesta correcta» de cada pregunta', () => {
    expect(Object.keys(KEY_FROM_DOC)).toHaveLength(25);
    expect(LESEN_SECRET.answers).toEqual(KEY_FROM_DOC);
    const body = [...specText.matchAll(/^(\d+)\. [\s\S]*?Respuesta correcta: ([^.\n]+)\./gm)].map((m) => [m[1], m[2].trim()] as const);
    expect(Object.fromEntries(body.map(([n, v]) => [`q${n}`, v === 'Richtig' ? 'R' : v === 'Falsch' ? 'F' : v]))).toEqual(LESEN_SECRET.answers);
    for (const q of questions) expect(q.options.map((o) => o.id)).toContain(LESEN_SECRET.answers[q.id]);
  });
  it('cada texto, pregunta y opción aparece literal en el documento', () => {
    for (const p of LESEN_EXAM.parts) {
      expect(specText).toContain(p.textTitle);
      for (const l of p.instruction) expect(specText).toContain(l);
      for (const b of p.text) for (const s of textOf(b)) expect(specText, s).toContain(s);
      for (const q of p.questions) {
        expect(specText).toContain(`${q.number}. ${q.prompt}`);
        if (q.type === 'choice') for (const o of q.options) expect(specText, `${q.number}${o.id}`).toContain(`${o.id}) ${o.text}`);
      }
    }
  });
  it('los cinco textos están completos: todas las líneas del documento están en la web', () => {
    const web = LESEN_EXAM.parts.map((p) => p.text.flatMap((b) => b.t === 'table' ? [b.head.join(' | '), ...b.rows.map((r) => r.join(' | '))] : textOf(b)).join('\n'));
    const docTexts = [...specText.matchAll(/## (?:Text: [^\n]+|Anzeigen)\n([\s\S]*?)\n## (?:Aufgaben|Situationen)/g)].map((m) => m[1]);
    expect(docTexts).toHaveLength(5);
    docTexts.forEach((t, i) => {
      for (const raw of t.split('\n')) {
        const line = raw.replace(/^#+ /, '').replace(/^Anzeige [A-H] — /, '').replace(/^\| |\ \|$/g, '').replace(/ \| /g, ' | ').trim();
        if (!line || /^\|?-+/.test(line) || line.startsWith('|---')) continue;
        expect(web[i], `Teil ${i + 1}: ${line}`).toContain(line);
      }
    });
  });
  it('sin ambigüedad: opciones distintas; Teil 3 usa cada anuncio una vez como mucho y hay exactamente un «0»', () => {
    for (const q of questions) expect(new Set(q.options.map((o) => o.id)).size).toBe(q.options.length);
    const t3 = LESEN_EXAM.parts[2].questions.map((q) => LESEN_SECRET.answers[q.id]);
    const ads = t3.filter((x) => x !== '0');
    expect(new Set(ads).size).toBe(ads.length);
    expect(t3.filter((x) => x === '0')).toHaveLength(1);
  });
  it('es un examen nuevo: ningún texto ni pregunta repetidos del 001 ni del 002', () => {
    const old = new Set([LESEN_001, LESEN_002].flatMap((e) => e.parts).flatMap((p) => [p.textTitle, ...p.questions.map((q) => q.prompt)]));
    for (const p of LESEN_EXAM.parts) {
      if (p.n !== 3) expect(old.has(p.textTitle), p.textTitle).toBe(false); // «Welche Anzeige passt?» es el nombre del formato
      for (const q of p.questions) expect(old.has(q.prompt), q.prompt).toBe(false);
    }
  });
  it('cada pregunta tiene explicación y categorías; la parte pública no las lleva', () => {
    for (const q of questions) { expect(LESEN_SECRET.explain[q.id]?.length).toBeGreaterThan(10); expect(LESEN_SECRET.tags[q.id]?.length).toBeGreaterThan(0); }
    const pub = JSON.stringify(LESEN_EXAM);
    expect(pub).not.toMatch(/Respuesta correcta|answers|explain|Lösung/);
    for (const e of Object.values(LESEN_SECRET.explain)) expect(pub).not.toContain(e);
  });
  it('nota: todo bien = 25; nada = 0; cleanAnswers usa las preguntas del 003', () => {
    expect(scoreOf(LESEN_EXAM, LESEN_SECRET.answers, LESEN_SECRET.answers)).toMatchObject({ points: 25, percent: 100 });
    expect(scoreOf(LESEN_EXAM, {}, LESEN_SECRET.answers).points).toBe(0);
    expect(cleanAnswers({ q11: 'A', q12: 'A', q16: '0', q1: 'X', q6: 'b' }, C3)).toEqual({ q11: 'A', q16: '0', q6: 'b' });
  });
});

// ───────── servidor ─────────
let servers: Server[] = []; const dirs: string[] = [];
afterEach(() => { for (const s of servers) s.close(); servers = []; for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
async function boot() {
  const dataDir = mkdtempSync(join(tmpdir(), 'lesen3-')); dirs.push(dataDir);
  const results: { id: string; correct: number; room?: string }[] = [];
  const deps = { dataDir, accountOf: (req: { headers: Record<string, unknown> }) => (req.headers['x-acc'] as string) || null, onResult: (id: string, r: { correct: number; room?: string }) => results.push({ id, correct: r.correct, room: r.room }) };
  const h1 = createLesenHandler(deps);
  const h2 = createLesenHandler({ ...deps, content: C3 });
  const server = createServer((req, res) => { if (!h1(req, res) && !h2(req, res)) { res.writeHead(404); res.end(); } });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); servers.push(server);
  const root = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const at = (prefix: string) => async (path: string, init: { body?: unknown; token?: string; acc?: string } = {}) => {
    const r = await fetch(root + prefix + path, { method: init.body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.acc ? { 'x-acc': init.acc } : {}) }, ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }) });
    return { status: r.status, data: await r.json() as any };
  };
  return { call: at('/api/lesen-003/'), call1: at('/api/lesen/'), results, dataDir, h2 };
}

describe('Leseverstehen 003 · API', () => {
  it('GET exam sirve el 003 sin ninguna solución', async () => {
    const { call } = await boot();
    const r = await call('exam');
    expect(r.status).toBe(200); expect(r.data.exam.id).toBe('lesen-003');
    const txt = JSON.stringify(r.data);
    expect(txt).not.toMatch(/"answers"|"explain"|"key"|"tags"/);
    for (const e of Object.values(LESEN_SECRET.explain)) expect(txt).not.toContain(e);
  });
  it('práctica con cuenta: 25/25 con la clave del 003, se guarda una vez y en lesen-003.json (no en lesen.json)', async () => {
    const { call, call1, results, dataDir } = await boot();
    const r = await call('practice/check', { acc: 'acc_a2', body: { attempt: 'attempt-a2-01', answers: LESEN_SECRET.answers, finish: true } });
    expect(r.status).toBe(200); expect(r.data).toMatchObject({ saved: true, score: { points: 25 } });
    expect(r.data.review[0]).toMatchObject({ number: 1, key: 'F', ok: true });
    await call('practice/check', { acc: 'acc_a2', body: { attempt: 'attempt-a2-01', answers: {}, finish: true } });
    expect(results).toEqual([{ id: 'acc_a2', correct: 25, room: undefined }]);
    expect(JSON.parse(readFileSync(join(dataDir, 'lesen-003.json'), 'utf8')).results.acc_a2).toHaveLength(1);
    expect(existsSync(join(dataDir, 'lesen.json')) ? readFileSync(join(dataDir, 'lesen.json'), 'utf8') : '').not.toContain('acc_a2');
    expect((await call1('mine', { acc: 'acc_a2' })).data.results).toEqual([]);
  });
  it('clase: sala del 003 aislada del 001; el alumno no ve claves hasta el final', async () => {
    const { call, call1 } = await boot();
    const t = (await call('create', { body: {} })).data;
    const p = (await call('join', { acc: 'acc_clase2', body: { code: t.code, name: 'Ana' } })).data;
    expect((await call1('join', { body: { code: t.code, name: 'Ben' } })).status).not.toBe(200);
    await call('action', { token: t.token, body: { code: t.code, action: { type: 'start' } } });
    await call('action', { token: p.token, body: { code: t.code, action: { type: 'answer', questionId: 'q1', value: 'F' } } });
    await call('action', { token: p.token, body: { code: t.code, action: { type: 'answer', questionId: 'q11', value: 'C' } } });
    expect((await call('action', { token: p.token, body: { code: t.code, action: { type: 'answer', questionId: 'q12', value: 'C' } } })).status).toBe(409);
    expect(JSON.stringify((await call(`state?code=${t.code}`, { token: p.token })).data)).not.toMatch(/"key"|"explain"|"result"|"score"/);
    await call('action', { token: t.token, body: { code: t.code, action: { type: 'finish' } } });
    expect((await call(`state?code=${t.code}`, { token: p.token })).data.result.score.points).toBe(2);
    expect((await call(`state?code=${t.code}`, { token: t.token })).data.key.q25).toBe('b');
  });
  it('olvidar una cuenta borra también sus resultados del 003', async () => {
    const { call, h2 } = await boot();
    await call('practice/check', { acc: 'acc_y', body: { attempt: 'attempt-y001', answers: {}, finish: true } });
    expect(h2.results('acc_y')).toHaveLength(1);
    h2.forget('acc_y'); expect(h2.results('acc_y')).toHaveLength(0);
  });
});

describe('Leseverstehen 003 · nada secreto en el cliente', () => {
  it('ningún fichero de src/ importa contenido del servidor', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
    for (const f of walk(join(import.meta.dirname, '../src')).filter((f) => /\.(ts|tsx)$/.test(f))) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/server\/lesen|lesen\/content-/);
    }
  });
});
