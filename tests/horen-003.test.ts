// Hörverstehen 003 (Prüfung A2 «Reisen, Wohnen und Gesundheit» · Teil 1): integridad frente al documento, audio real que cabe en 60 min,
// claves solo en el servidor y salas totalmente separadas de Hörverstehen 001.
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOREN_EXAM, HOREN_SECRET, HOREN_SPEC_SHA256 } from '../server/horen/content-003.ts';
import { HOREN_EXAM as HOREN_001 } from '../server/horen/content-001.ts';
import { HOREN_EXAM as HOREN_002 } from '../server/horen/content-002.ts';
import { buildTimeline, scoreOf } from '../shared/horen.ts';
import { HOREN_CONTENTS, createHorenHandler } from '../server/horen.ts';

const spec = readFileSync(join(import.meta.dirname, '../server/horen/spec-003.md'));
const specText = spec.toString('utf8').replace(/\r\n/g, '\n');
const questions = HOREN_EXAM.parts.flatMap((p) => p.questions);
const flat = (id: string) => HOREN_SECRET.scripts[id].flatMap((s) => s.turns.map((t) => t.text)).join(' ');
const AUDIO = join(import.meta.dirname, '../server/horen/audio-003');

describe('Hörverstehen 003 · contenido', () => {
  it('está generado del documento sin cambios (hash sobre LF: igual en Windows y Linux)', () => {
    expect(createHash('sha256').update(specText).digest('hex')).toBe(HOREN_SPEC_SHA256);
    expect(HOREN_EXAM.id).toBe('horen-003');
  });
  it('30 preguntas numeradas 1–30 en 5 partes; 12+10+10+12+13 + 3 de repaso = 60 minutos', () => {
    expect(questions.map((q) => q.number)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(HOREN_EXAM.parts.map((p) => p.minutes)).toEqual([12, 10, 10, 12, 13]);
    expect(HOREN_EXAM.parts.reduce((s, p) => s + p.minutes, 0) + HOREN_EXAM.reviewMinutes).toBe(60);
  });
  it('la clave coincide exactamente con el Lösungsschlüssel del documento', () => {
    const table = Object.fromEntries([...specText.matchAll(/^\| (\d+) \| (\w+) \|$/gm)].map((m) => [`q${m[1]}`, m[2]]));
    expect(Object.keys(table)).toHaveLength(30);
    expect(HOREN_SECRET.answers).toEqual(table);
    for (const q of questions) expect(q.options.map((o) => o.id)).toContain(HOREN_SECRET.answers[q.id]);
  });
  it('cada pregunta y opción aparece literal en el documento', () => {
    for (const q of questions) {
      expect(specText).toContain(q.prompt);
      if (q.type === 'choice') for (const o of q.options) expect(specText).toContain(`${o.id}) ${o.text}`);
    }
  });
  it('cada solución está respaldada por una frase literal de SU audio', () => {
    for (const p of HOREN_EXAM.parts) for (const q of p.questions) {
      const ev = HOREN_SECRET.evidence[q.id]; expect(ev.length, q.id).toBeGreaterThan(0);
      for (const e of ev) expect(flat(p.audioId), q.id).toContain(e);
    }
  });
  it('las transcripciones son las del documento, sin etiquetas ni soluciones en lo hablado; voces alternas', () => {
    for (const p of HOREN_EXAM.parts) for (const seg of HOREN_SECRET.scripts[p.audioId]) for (const t of seg.turns) {
      expect(specText).toContain(t.text);
      expect(t.text).not.toMatch(/\*\*|^#|Aufgabe|Lösung|Gespräch \d|Person \d/);
      expect(t.text.startsWith(`${t.speaker}:`)).toBe(false);
    }
    for (const segs of Object.values(HOREN_SECRET.scripts)) for (const s of segs) for (let i = 1; i < s.turns.length; i++) {
      if (s.turns[i].speaker !== s.turns[i - 1].speaker) expect(s.turns[i].voice).not.toBe(s.turns[i - 1].voice);
    }
  });
  it('Teil 4: seis claves distintas y dos actividades sobrantes (B, G), las dos mencionadas como trampa', () => {
    const keys = HOREN_EXAM.parts[3].questions.map((q) => HOREN_SECRET.answers[q.id]);
    expect(new Set(keys).size).toBe(6);
    expect(HOREN_EXAM.parts[3].bank!.filter((b) => !keys.includes(b.id)).map((b) => b.id)).toEqual(['B', 'G']);
    const t4 = HOREN_SECRET.scripts.a4.flatMap((s) => s.turns.map((t) => t.text)).join(' ');
    for (const trap of ['Schwimmverein', 'joggen']) expect(t4).toContain(trap);
  });
  it('es un examen nuevo: ninguna pregunta repetida del 001 ni del 002', () => {
    const old = new Set([HOREN_001, HOREN_002].flatMap((e) => e.parts.flatMap((p) => p.questions.filter((q) => q.type !== 'matching').map((q) => q.prompt))));
    for (const q of questions.filter((q) => q.type !== 'matching')) expect(old.has(q.prompt), q.prompt).toBe(false);
    expect(new Set(HOREN_EXAM.parts.map((p) => p.title)).size).toBe(5);
    for (const p of HOREN_EXAM.parts) for (const e of [HOREN_001, HOREN_002]) expect(e.parts.map((x) => x.title)).not.toContain(p.title);
  });
  it('Richtig/Falsch equilibrado en Teil 2 (3 y 3)', () => {
    const rf = HOREN_EXAM.parts[1].questions.map((q) => HOREN_SECRET.answers[q.id]);
    expect(rf.filter((x) => x === 'Richtig')).toHaveLength(3);
  });
  it('la clave no es un patrón obvio: ninguna letra domina las preguntas de opción', () => {
    const choice = questions.filter((q) => q.type === 'choice' && q.options.length === 3).map((q) => HOREN_SECRET.answers[q.id]);
    for (const l of ['A', 'B', 'C']) expect(choice.filter((x) => x === l).length / choice.length).toBeLessThan(0.5);
  });
  it('puntuación sobre 20', () => {
    expect(scoreOf(HOREN_EXAM, HOREN_SECRET.answers, HOREN_SECRET.answers)).toMatchObject({ points: 30, grade20: 20 });
    expect(scoreOf(HOREN_EXAM, {}, HOREN_SECRET.answers)).toMatchObject({ points: 0, grade20: 0 });
  });
});

describe('Hörverstehen 003 · audio real', () => {
  const manifest = JSON.parse(readFileSync(join(AUDIO, 'manifest.json'), 'utf8')) as { examId: string; specSha256: string; assets: { id: string; file: string; duration: number }[] };
  it('el manifiesto es de este examen y de esta versión del documento; los 10 ficheros existen', () => {
    expect(manifest.examId).toBe('horen-003');
    expect(manifest.specSha256).toBe(HOREN_SPEC_SHA256);
    expect(manifest.assets.map((a) => a.id).sort()).toEqual(['a1', 'a2', 'a3', 'a4', 'a5', 'i1', 'i2', 'i3', 'i4', 'i5']);
    for (const a of manifest.assets) { expect(existsSync(join(AUDIO, a.file)), a.file).toBe(true); expect(a.duration).toBeGreaterThan(5); }
  });
  it('con las duraciones reales el cronograma cabe en 60 minutos sin avisos', () => {
    const d = Object.fromEntries(manifest.assets.map((a) => [a.id, a.duration]));
    const { steps, warnings } = buildTimeline(HOREN_EXAM, d);
    expect(warnings).toEqual([]);
    expect(steps.reduce((a, s) => a + s.ms, 0)).toBeCloseTo(60 * 60_000, -2);
    for (const [i, p] of HOREN_EXAM.parts.entries()) {
      const own = steps.filter((s) => s.part === i && !['review', 'done'].includes(s.kind));
      expect(own.filter((s) => s.kind === 'listen1' || s.kind === 'listen2').every((s) => s.ms === Math.ceil(d[p.audioId] * 1000))).toBe(true);
    }
  });
});

// ── HTTP: 003 vive en su propio prefijo, fichero y carpeta de audio ──
const servers: Server[] = []; const dirs: string[] = [];
afterEach(async () => { for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise<void>((r) => s.close(() => r())); } for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
async function boot(clock = { t: 1_000_000 }) {
  const dataDir = mkdtempSync(join(tmpdir(), 'horen3-')); dirs.push(dataDir);
  const h1 = createHorenHandler({ dataDir, now: () => clock.t });
  const h2 = createHorenHandler({ dataDir, now: () => clock.t, content: HOREN_CONTENTS['003'] });
  const server = createServer((req, res) => { if (!h1(req, res) && !h2(req, res)) { res.writeHead(404); res.end(); } }); servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const root = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const at = (prefix: string) => async (path: string, body?: unknown, token?: string) => {
    const r = await fetch(root + prefix + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const type = r.headers.get('content-type') ?? '';
    return { status: r.status, body: type.includes('json') ? await r.json() : await r.arrayBuffer(), type };
  };
  return { call: at('/api/horen-003/'), call1: at('/api/horen/'), dataDir };
}

describe('Hörverstehen 003 · servidor', () => {
  it('el examen público es el 003 y no contiene claves, transcripciones ni evidencias', async () => {
    const { call } = await boot();
    const r = await call('exam'); expect(r.status).toBe(200);
    const raw = JSON.stringify(r.body);
    for (const s of [HOREN_SECRET.evidence.q1[0], HOREN_SECRET.scripts.a2[0].turns[0].text, '"answers"']) expect(raw).not.toContain(s);
    expect(r.body.exam.id).toBe('horen-003');
    expect(r.body.exam.parts.map((p: { title: string }) => p.title)).toEqual(HOREN_EXAM.parts.map((p) => p.title));
  });
  it('práctica: todo bien = 30/30 con la clave del 003 (no la del 001)', async () => {
    const { call } = await boot();
    const r = await call('practice/check', { answers: HOREN_SECRET.answers, finish: true });
    expect(r.status).toBe(200); expect(r.body.score.points).toBe(30);
    expect(r.body.review.find((x: { id: string }) => x.id === 'q30')).toMatchObject({ ok: true, key: 'C', evidence: HOREN_SECRET.evidence.q30 });
  });
  it('audio: sirve los mp3 del 003; nunca rutas', async () => {
    const { call, call1 } = await boot();
    expect((await call('audio?id=../horen/content-003')).status).toBe(404);
    const a = await call('audio?id=a4'); expect(a.status).toBe(200); expect(a.type).toBe('audio/mpeg');
    expect((a.body as ArrayBuffer).byteLength).toBe(readFileSync(join(AUDIO, 'a4.mp3')).byteLength);
    const one = await call1('audio?id=a4');
    if (one.status === 200) expect((one.body as ArrayBuffer).byteLength).not.toBe((a.body as ArrayBuffer).byteLength);
  });
  it('sala del 003: no se puede usar desde el 001 y se guarda en su propio fichero', async () => {
    const { call, call1, dataDir } = await boot();
    const t = (await call('create', {})).body; expect(t.role).toBe('teacher');
    const a = (await call('join', { code: t.code, name: 'Ana' })).body;
    expect((await call1('join', { code: t.code, name: 'Ben' })).status).not.toBe(200);
    expect((await call1(`state?code=${t.code}`, undefined, t.token)).status).not.toBe(200);
    await call('action', { code: t.code, action: { type: 'start' } }, t.token);
    expect((await call('action', { code: t.code, action: { type: 'answer', questionId: 'q1', value: 'B' } }, a.token)).status).toBe(200);
    await call('action', { code: t.code, action: { type: 'finish' } }, t.token);
    const fa = (await call(`state?code=${t.code}`, undefined, a.token)).body;
    expect(fa.ownScore).toMatchObject({ points: 1, outOf: 30 });
    expect(Object.keys(JSON.parse(readFileSync(join(dataDir, 'horen-003.json'), 'utf8')).rooms ?? {})).toContain(t.code);
    expect(existsSync(join(dataDir, 'horen.json')) ? readFileSync(join(dataDir, 'horen.json'), 'utf8') : '').not.toContain(t.code);
  });
});

describe('Hörverstehen 003 · nada secreto en el cliente', () => {
  it('ningún fichero de src/ importa contenido del servidor', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
    for (const f of walk(join(import.meta.dirname, '../src')).filter((f) => /\.(ts|tsx)$/.test(f))) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/server\/horen|content-003/);
    }
  });
});
