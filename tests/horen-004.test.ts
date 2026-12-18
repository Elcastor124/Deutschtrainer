// Hörverstehen 004 (Prüfung A2 «Freizeit, Essen und Feste» · Teil 1): quince textos cortos, cada uno de MENOS DE UN MINUTO,
// dos Aufgaben por texto y el mismo tiempo total (60 min). Integridad frente al documento, audio real, claves solo en el servidor
// y salas separadas de los otros Hörverstehen.
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOREN_EXAM, HOREN_SECRET, HOREN_SPEC_SHA256 } from '../server/horen/content-004.ts';
import { HOREN_EXAM as HOREN_001 } from '../server/horen/content-001.ts';
import { HOREN_EXAM as HOREN_002 } from '../server/horen/content-002.ts';
import { HOREN_EXAM as HOREN_003 } from '../server/horen/content-003.ts';
import { buildTimeline, scoreOf } from '../shared/horen.ts';
import { HOREN_CONTENTS, createHorenHandler } from '../server/horen.ts';

const spec = readFileSync(join(import.meta.dirname, '../server/horen/spec-004.md'));
const specText = spec.toString('utf8').replace(/\r\n/g, '\n');
const questions = HOREN_EXAM.parts.flatMap((p) => p.questions);
const flat = (id: string) => HOREN_SECRET.scripts[id].flatMap((s) => s.turns.map((t) => t.text)).join(' ');
const AUDIO = join(import.meta.dirname, '../server/horen/audio-004');
const OLD = [HOREN_001, HOREN_002, HOREN_003];

describe('Hörverstehen 004 · contenido', () => {
  it('está generado del documento sin cambios (hash sobre LF: igual en Windows y Linux)', () => {
    expect(createHash('sha256').update(specText).digest('hex')).toBe(HOREN_SPEC_SHA256);
    expect(HOREN_EXAM.id).toBe('horen-004');
  });
  it('30 preguntas numeradas 1–30 en 15 Teile de dos Aufgaben; 12 × 4 + 3 × 3 + 3 de repaso = 60 minutos', () => {
    expect(questions.map((q) => q.number)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(HOREN_EXAM.parts).toHaveLength(15);
    for (const p of HOREN_EXAM.parts) expect(p.questions, p.id).toHaveLength(2);
    expect(HOREN_EXAM.parts.map((p) => p.minutes)).toEqual([4, 4, 3, 4, 4, 4, 4, 4, 4, 3, 4, 4, 3, 4, 4]);
    expect(HOREN_EXAM.parts.reduce((s, p) => s + p.minutes, 0) + HOREN_EXAM.reviewMinutes).toBe(60);
    expect(HOREN_EXAM.parts.map((p) => p.audioId)).toEqual(Array.from({ length: 15 }, (_, i) => `a${i + 1}`));
  });
  it('solo elección (A/B/C) y verdadero/falso; nada de emparejar (un texto corto no da para seis personas)', () => {
    for (const q of questions) expect(['choice', 'truefalse']).toContain(q.type);
    for (const q of questions.filter((x) => x.type === 'choice')) expect(q.options.map((o) => o.id)).toEqual(['A', 'B', 'C']);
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
  it('cada solución está respaldada por una frase literal de SU audio (no del de otro Teil)', () => {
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
  it('las opciones falsas no son inventadas: casi todas aparecen en el audio como trampa', () => {
    // Al menos 12 de las 22 preguntas de elección nombran en su audio una opción que NO es la buena.
    const choice = HOREN_EXAM.parts.flatMap((p) => p.questions.filter((q) => q.type === 'choice').map((q) => ({ q, text: flat(p.audioId).toLowerCase() })));
    const trapped = choice.filter(({ q, text }) => q.options.some((o) => o.id !== HOREN_SECRET.answers[q.id]
      && o.text.toLowerCase().replace(/[.,€]/g, '').split(/\s+/).filter((w) => w.length > 4).some((w) => text.includes(w))));
    expect(trapped.length).toBeGreaterThanOrEqual(12);
  });
  it('es un examen nuevo: ninguna pregunta ni título repetidos del 001, 002 ni 003', () => {
    const old = new Set(OLD.flatMap((e) => e.parts.flatMap((p) => p.questions.filter((q) => q.type !== 'matching').map((q) => q.prompt))));
    for (const q of questions) expect(old.has(q.prompt), q.prompt).toBe(false);
    expect(new Set(HOREN_EXAM.parts.map((p) => p.title)).size).toBe(15);
    for (const p of HOREN_EXAM.parts) for (const e of OLD) expect(e.parts.map((x) => x.title)).not.toContain(p.title);
  });
  it('Richtig/Falsch equilibrado (4 y 4) y ninguna letra domina las preguntas de opción', () => {
    const rf = questions.filter((q) => q.type === 'truefalse').map((q) => HOREN_SECRET.answers[q.id]);
    expect(rf).toHaveLength(8);
    expect(rf.filter((x) => x === 'Richtig')).toHaveLength(4);
    const choice = questions.filter((q) => q.type === 'choice').map((q) => HOREN_SECRET.answers[q.id]);
    for (const l of ['A', 'B', 'C']) expect(choice.filter((x) => x === l).length / choice.length).toBeLessThan(0.5);
  });
  it('puntuación sobre 20', () => {
    expect(scoreOf(HOREN_EXAM, HOREN_SECRET.answers, HOREN_SECRET.answers)).toMatchObject({ points: 30, grade20: 20 });
    expect(scoreOf(HOREN_EXAM, {}, HOREN_SECRET.answers)).toMatchObject({ points: 0, grade20: 0 });
  });
});

describe('Hörverstehen 004 · audio real: textos cortos, el mismo tiempo', () => {
  const manifest = JSON.parse(readFileSync(join(AUDIO, 'manifest.json'), 'utf8')) as { examId: string; specSha256: string; assets: { id: string; file: string; duration: number }[] };
  const d = Object.fromEntries(manifest.assets.map((a) => [a.id, a.duration]));
  it('el manifiesto es de este examen y de esta versión del documento; los 30 ficheros existen', () => {
    expect(manifest.examId).toBe('horen-004');
    expect(manifest.specSha256).toBe(HOREN_SPEC_SHA256);
    const ids = Array.from({ length: 15 }, (_, i) => [`a${i + 1}`, `i${i + 1}`]).flat().sort();
    expect(manifest.assets.map((a) => a.id).sort()).toEqual(ids);
    for (const a of manifest.assets) { expect(existsSync(join(AUDIO, a.file)), a.file).toBe(true); expect(a.duration).toBeGreaterThan(3); }
  });
  it('cada texto dura MENOS DE UN MINUTO (y más de 20 s: tiene contenido de verdad)', () => {
    for (const p of HOREN_EXAM.parts) {
      expect(d[p.audioId], p.audioId).toBeLessThan(60);
      expect(d[p.audioId], p.audioId).toBeGreaterThan(20);
    }
  });
  it('con las duraciones reales el cronograma cabe en 60 minutos sin avisos y cada texto suena dos veces', () => {
    const { steps, warnings } = buildTimeline(HOREN_EXAM, d);
    expect(warnings).toEqual([]);
    expect(steps.reduce((a, s) => a + s.ms, 0)).toBeCloseTo(60 * 60_000, -2);
    for (const [i, p] of HOREN_EXAM.parts.entries()) {
      const own = steps.filter((s) => s.part === i && !['review', 'done'].includes(s.kind));
      const plays = own.filter((s) => s.kind === 'listen1' || s.kind === 'listen2');
      expect(plays).toHaveLength(2);
      expect(plays.every((s) => s.ms === Math.ceil(d[p.audioId] * 1000))).toBe(true);
    }
  });
  it('se escucha lo mismo que en un examen largo: al menos 10 minutos de texto distinto (20 con la repetición)', () => {
    const unique = HOREN_EXAM.parts.reduce((s, p) => s + d[p.audioId], 0);
    expect(unique).toBeGreaterThan(600);
  });
});

// ── HTTP: 004 vive en su propio prefijo, fichero y carpeta de audio ──
const servers: Server[] = []; const dirs: string[] = [];
afterEach(async () => { for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise<void>((r) => s.close(() => r())); } for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
async function boot(clock = { t: 1_000_000 }) {
  const dataDir = mkdtempSync(join(tmpdir(), 'horen4-')); dirs.push(dataDir);
  const h3 = createHorenHandler({ dataDir, now: () => clock.t, content: HOREN_CONTENTS['003'] });
  const h4 = createHorenHandler({ dataDir, now: () => clock.t, content: HOREN_CONTENTS['004'] });
  const server = createServer((req, res) => { if (!h3(req, res) && !h4(req, res)) { res.writeHead(404); res.end(); } }); servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const root = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const at = (prefix: string) => async (path: string, body?: unknown, token?: string) => {
    const r = await fetch(root + prefix + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const type = r.headers.get('content-type') ?? '';
    return { status: r.status, body: type.includes('json') ? await r.json() : await r.arrayBuffer(), type };
  };
  return { call: at('/api/horen-004/'), call3: at('/api/horen-003/'), dataDir, clock };
}

describe('Hörverstehen 004 · servidor', () => {
  it('el examen público es el 004 (15 Teile) y no contiene claves, transcripciones ni evidencias', async () => {
    const { call } = await boot();
    const r = await call('exam'); expect(r.status).toBe(200);
    const raw = JSON.stringify(r.body);
    for (const s of [HOREN_SECRET.evidence.q1[0], HOREN_SECRET.scripts.a9[0].turns[0].text, '"answers"']) expect(raw).not.toContain(s);
    expect(r.body.exam.id).toBe('horen-004');
    expect(r.body.exam.parts).toHaveLength(15);
    expect(r.body.warnings).toEqual([]);
  });
  it('práctica: todo bien = 30/30 con la clave del 004', async () => {
    const { call } = await boot();
    const r = await call('practice/check', { answers: HOREN_SECRET.answers, finish: true });
    expect(r.status).toBe(200); expect(r.body.score.points).toBe(30);
    expect(r.body.score.byPart).toHaveLength(15);
    expect(r.body.review.find((x: { id: string }) => x.id === 'q30')).toMatchObject({ ok: true, key: 'C', evidence: HOREN_SECRET.evidence.q30 });
  });
  it('audio: sirve los 30 mp3 del 004 (a1–a15, i1–i15); nunca rutas', async () => {
    const { call } = await boot();
    expect((await call('audio?id=../horen/content-004')).status).toBe(404);
    expect((await call('audio?id=a16')).status).toBe(404);
    const a = await call('audio?id=a15'); expect(a.status).toBe(200); expect(a.type).toBe('audio/mpeg');
    expect((a.body as ArrayBuffer).byteLength).toBe(readFileSync(join(AUDIO, 'a15.mp3')).byteLength);
    expect((await call('audio?id=i12')).status).toBe(200);
  });
  it('sala del 004: no se puede usar desde el 003, se guarda en su propio fichero y el reloj recorre los 15 Teile', async () => {
    const { call, call3, dataDir, clock } = await boot();
    const t = (await call('create', {})).body; expect(t.role).toBe('teacher');
    const a = (await call('join', { code: t.code, name: 'Ana' })).body;
    expect((await call3('join', { code: t.code, name: 'Ben' })).status).not.toBe(200);
    await call('action', { code: t.code, action: { type: 'start' } }, t.token);
    expect((await call('action', { code: t.code, action: { type: 'answer', questionId: 'q1', value: 'C' } }, a.token)).status).toBe(200);
    clock.t += 30 * 60_000; // a mitad del examen
    const mid = (await call(`state?code=${t.code}`, undefined, a.token)).body;
    expect(mid.status).toBe('running'); expect(mid.steps[mid.step].part).toBeGreaterThan(4); expect(mid.steps[mid.step].part).toBeLessThan(11);
    clock.t += 31 * 60_000; // pasado el final: termina solo
    const fa = (await call(`state?code=${t.code}`, undefined, a.token)).body;
    expect(fa.status).toBe('finished');
    expect(fa.ownScore).toMatchObject({ points: 1, outOf: 30 });
    expect(Object.keys(JSON.parse(readFileSync(join(dataDir, 'horen-004.json'), 'utf8')).rooms ?? {})).toContain(t.code);
    expect(existsSync(join(dataDir, 'horen-003.json')) ? readFileSync(join(dataDir, 'horen-003.json'), 'utf8') : '').not.toContain(t.code);
  });
});

describe('Hörverstehen 004 · nada secreto en el cliente', () => {
  it('ningún fichero de src/ importa contenido del servidor', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
    for (const f of walk(join(import.meta.dirname, '../src')).filter((f) => /\.(ts|tsx)$/.test(f))) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/server\/horen|content-004/);
    }
  });
});
