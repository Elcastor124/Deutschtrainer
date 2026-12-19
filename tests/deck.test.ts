// Deutsch Deck: salas de clase (server/deck.ts) y la bolsa de preguntas del juego (scripts/build-deck.mjs).
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync as readSrc } from 'node:fs';
import { DECK_GROUPS, DECK_LIMITS, DeckRooms, cleanName, createDeckHandler, goalStep } from '../server/deck.ts';
import { KLAUS_SKINS } from '../shared/klaus-skins.ts';
// @ts-expect-error módulo .mjs sin tipos (script de compilación del juego)
import { GROUPS, buildPool } from '../scripts/build-deck.mjs';

const dirs: string[] = [];
const servers: Server[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); for (const s of servers.splice(0)) s.close(); });

function clockStore() {
  let t = 1_800_000_000_000;
  return { store: new DeckRooms({ now: () => t }), tick: (ms: number) => { t += ms; }, now: () => t };
}

describe('salas de Deutsch Deck', () => {
  it('crear, entrar, dar la salida, informar y ranking por mejor partida', () => {
    const { store, tick } = clockStore();
    const r = store.create(['akkusativ', 'dativ', 'inventado'], 10);
    expect(r.code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
    expect(r.topics).toEqual(['akkusativ', 'dativ']);
    expect(r.minutes).toBe(10);
    const ana = store.join(r, '  Ana  '), ana2 = store.join(r, 'ana'), ben = store.join(r, 'Ben');
    expect([ana.name, ana2.name, ben.name]).toEqual(['Ana', 'ana 2', 'Ben']);
    // En la sala de espera los informes no cuentan.
    store.report(r, ana.token, { score: 999, stage: 3, run: 1, correct: 2, answered: 3 });
    expect(store.view(r).players.find((p) => p.id === ana.id)?.best).toBe(0);
    expect(() => store.start(r, 'clave-mala')).toThrow(/Solo quien creó/);
    store.start(r, r.key);
    expect(store.view(r).status).toBe('live');
    store.report(r, ana.token, { score: 400, stage: 2, run: 1, correct: 4, answered: 5 });
    store.report(r, ana.token, { score: 120, stage: 1, run: 2, correct: 6, answered: 8 }); // partida nueva peor: se queda la mejor
    store.report(r, ben.token, { score: 650, stage: 3, run: 1, correct: 7, answered: 7, topics: { dativ: [3, 4], akkusativ: [4, 3], inventado: [9, 9], perfekt: 'x' } });
    store.report(r, ana.token, { score: 120, stage: 1, run: 2, correct: 6, answered: 8, topics: { dativ: [1, 4] } });
    const v = store.view(r);
    expect(v.players.map((p) => [p.name, p.best])).toEqual([['Ben', 650], ['Ana', 400], ['ana 2', 0]]);
    expect(v.players[1]).toMatchObject({ score: 120, runs: 2, correct: 6, answered: 8, bestStage: 2 });
    // Resumen de la clase por tema: suma de todos, sin temas inventados y nunca más aciertos que preguntas.
    expect(v.stats).toEqual({ dativ: [4, 8], akkusativ: [3, 3] });
    expect(() => store.report(r, 'nadie', { score: 1, stage: 1, run: 1, correct: 0, answered: 0 })).toThrow(/No estás/);
    // Se acaba el tiempo: la sala se cierra sola y ya no entra nadie ni cuenta nada.
    tick(10 * 60_000);
    expect(store.view(r).status).toBe('ended');
    store.report(r, ben.token, { score: 5000, stage: 9, run: 1, correct: 9, answered: 9 });
    expect(store.view(r).players[0].best).toBe(650);
    expect(() => store.join(r, 'Tarde')).toThrow(/terminado/);
    // Otra partida en la misma sala: otra semilla y marcadores a cero.
    const seed = r.seed; store.start(r, r.key);
    expect(r.seed).not.toBe(seed);
    expect(store.view(r).players.every((p) => p.best === 0)).toBe(true);
  });
  it('valida nombres, valores y límites', () => {
    const { store } = clockStore();
    expect(cleanName('<b>Lu</b>\u0007 ')).toBe('bLu/b');
    expect(cleanName('x'.repeat(40))).toHaveLength(DECK_LIMITS.name);
    const r = store.create(undefined, 999);
    expect(r.topics).toEqual([...DECK_GROUPS]);
    expect(r.minutes).toBe(DECK_LIMITS.maxMinutes);
    expect(() => store.join(r, '   ')).toThrow(/nombre/);
    store.start(r, r.key);
    const p = store.join(r, 'Eva');
    expect(() => store.report(r, p.token, { score: 'mucho', stage: 1, run: 1 })).toThrow(/no válido/);
    store.report(r, p.token, { score: 1e15, stage: 500, run: 1, correct: 3, answered: 1 });
    expect(store.view(r).players[0]).toMatchObject({ best: 1e9, stage: 99, correct: 3, answered: 3 });
    for (let i = 1; i < DECK_LIMITS.players; i++) store.join(r, `P${i}`);
    expect(() => store.join(r, 'Uno más')).toThrow(/llena/);
    expect(() => store.extend(r, 'mala', 3)).toThrow(/Solo quien/);
    const before = r.endsAt!; store.extend(r, r.key, 3);
    expect(r.endsAt).toBe(before + 3 * 60_000);
  });
  it('crear sala pasa por el control de salas del servidor (clave de profe si hace falta) y libera huecos', async () => {
    const calls: unknown[] = []; let allow = false;
    const guard = { roomLookupBlocked: () => false, roomMiss: () => {}, teacherFromRequest: () => null,
      admitCreate: (...a: unknown[]) => { calls.push(a); return allow ? { ok: true as const, owner: 'prof-1' } : { ok: false as const, status: 401, error: 'Para crear salas hace falta la clave de profesor.' }; } };
    const handler = createDeckHandler({ guard, ip: () => '10.0.0.2' });
    const srv = createServer((req, res) => { if (!handler(req, res)) { res.statusCode = 404; res.end(); } }); servers.push(srv);
    await new Promise<void>((ok) => srv.listen(0, ok));
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/deck/room`;
    const no = await fetch(url, { method: 'POST', headers: { 'x-teacher-key': 'dtk_x' }, body: '{}' });
    expect(no.status).toBe(401);
    expect(calls[0]).toEqual(['deck', '10.0.0.2', 0, 'dtk_x', null]);
    allow = true;
    const ok = await (await fetch(url, { method: 'POST', body: '{}' })).json();
    expect(handler.store.get(ok.room.code)?.owner).toBe('prof-1');
    // Huecos: una sala sin nadie se va a la hora; una terminada, a las 2 h.
    let t = 1_800_000_000_000; const st = new DeckRooms({ now: () => t });
    const empty = st.create([], 10), used = st.create([], 10); st.join(used, 'Ivo'); st.start(used, used.key);
    t += DECK_LIMITS.emptyTtlMs + 1; st.sweep();
    expect([st.get(empty.code), st.get(used.code)?.code]).toEqual([null, used.code]);
    t += 10 * 60_000 + DECK_LIMITS.endedTtlMs; st.sweep();
    expect(st.get(used.code)).toBeNull();
  });
  it('se guarda en disco y caduca a las 12 horas', () => {
    const dir = mkdtempSync(join(tmpdir(), 'deck-')); dirs.push(dir);
    let t = 1_800_000_000_000;
    const a = new DeckRooms({ dataDir: dir, now: () => t });
    const r = a.create(['perfekt'], 15); a.join(r, 'Lea'); a.flush();
    const b = new DeckRooms({ dataDir: dir, now: () => t });
    expect(b.get(r.code)?.players[0].name).toBe('Lea');
    expect(b.get(r.code.toLowerCase())?.code).toBe(r.code);
    t += DECK_LIMITS.roomTtlMs + 1;
    const c = new DeckRooms({ dataDir: dir, now: () => t });
    expect(c.get(r.code)).toBeNull();
  });
  it('una sala caducada consultada sin parar no bloquea a la clase; adivinar códigos distintos sí se frena', async () => {
    const misses: string[] = []; let blocked = false;
    const guard = { roomLookupBlocked: () => blocked, roomMiss: (ip: string) => { misses.push(ip); } };
    const handler = createDeckHandler({ guard, ip: () => '10.0.0.1' });
    const srv = createServer((req, res) => { if (!handler(req, res)) { res.statusCode = 404; res.end(); } }); servers.push(srv);
    await new Promise<void>((ok) => srv.listen(0, ok));
    const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/deck/room`;
    for (let i = 0; i < 20; i++) expect((await fetch(`${base}/ZZZZ`)).status).toBe(404);
    expect(misses).toHaveLength(1);
    await fetch(`${base}/YYYY`); await fetch(`${base}/XXXX/report`, { method: 'POST', body: '{}' }); await fetch(`${base}/XXXX/report`, { method: 'POST', body: '{}' });
    expect(misses).toHaveLength(3); // cada código distinto cuenta una vez, también por las acciones con secreto
    // Con la IP frenada, los alumnos ya dentro siguen informando y el profe sigue mandando.
    const made = await (await fetch(base, { method: 'POST', body: JSON.stringify({ minutes: 5 }) })).json();
    const me = (await (await fetch(`${base}/${made.room.code}/join`, { method: 'POST', body: JSON.stringify({ name: 'Ola' }) })).json()).me;
    blocked = true;
    expect((await fetch(`${base}/${made.room.code}/start`, { method: 'POST', body: JSON.stringify({ key: made.key }) })).status).toBe(200);
    expect((await fetch(`${base}/${made.room.code}/report`, { method: 'POST', body: JSON.stringify({ token: me.token, score: 5, stage: 1, run: 1, correct: 1, answered: 1 }) })).status).toBe(200);
    expect((await fetch(`${base}/${made.room.code}/join`, { method: 'POST', body: JSON.stringify({ name: 'Otro' }) })).status).toBe(429);
  });
  it('API HTTP: crear, entrar, informar, terminar; sin la clave no se manda', async () => {
    const handler = createDeckHandler();
    const srv = createServer((req, res) => { if (!handler(req, res)) { res.statusCode = 404; res.end(); } }); servers.push(srv);
    await new Promise<void>((ok) => srv.listen(0, ok));
    const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/deck`;
    const post = async (p: string, body: unknown) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json() } };
    const made = await post('/room', { topics: ['adjektiv'], minutes: 5 });
    expect(made.status).toBe(200);
    const code = made.json.room.code, key = made.json.key;
    expect(made.json.room).not.toHaveProperty('key');
    const joined = await post(`/room/${code}/join`, { name: 'Mia' });
    expect(joined.json.me.name).toBe('Mia');
    expect(JSON.stringify(joined.json.room)).not.toContain(joined.json.me.token);
    // Con un secreto malo, la sala responde igual que si no existiera: no sirve para adivinar códigos.
    const bad = await post(`/room/${code}/start`, { key: 'x' }), none = await post('/room/ZZZZ/start', { key: 'x' });
    expect([bad.status, none.status]).toEqual([404, 404]);
    expect(bad.json.error).toBe(none.json.error);
    const badTok = await post(`/room/${code}/report`, { token: 'nadie', score: 1, stage: 1, run: 1 }), noneTok = await post('/room/ZZZZ/report', { token: 'nadie', score: 1, stage: 1, run: 1 });
    expect([badTok.status, badTok.json.error]).toEqual([noneTok.status, noneTok.json.error]);
    expect((await post(`/room/${code}/start`, { key })).json.room.status).toBe('live');
    const rep = await post(`/room/${code}/report`, { token: joined.json.me.token, score: 321, stage: 2, run: 1, correct: 3, answered: 4 });
    expect(rep.json.room.players[0]).toMatchObject({ name: 'Mia', best: 321 });
    expect((await fetch(`${base}/room/ZZZZ`)).status).toBe(404);
    expect((await post(`/room/${code}/report`, 'no es un objeto')).status).toBe(400);
    expect((await post(`/room/${code}/end`, { key })).json.room.status).toBe('ended');
    const big = await fetch(`${base}/room/${code}/join`, { method: 'POST', body: JSON.stringify({ name: 'x'.repeat(5000) }) });
    expect(big.status).toBe(413);
  });
});

describe('cartas entre jugadores y objetivo común', () => {
  it('una carta llega al buzón del otro, una vez; con pausa entre cartas y sin mandarse a uno mismo', () => {
    const { store, tick } = clockStore();
    const r = store.create([], 10), a = store.join(r, 'Ana'), b = store.join(r, 'Ben');
    expect(() => store.act(r, a.token, 'bomb', b.id)).toThrow(/no está en marcha/);
    store.start(r, r.key);
    expect(() => store.act(r, a.token, 'veneno', b.id)).toThrow(/no existe/);
    expect(() => store.act(r, a.token, 'bomb', a.id)).toThrow(/otro jugador/);
    store.act(r, a.token, 'bomb', b.id);
    expect(() => store.act(r, a.token, 'thief', b.id)).toThrow(/Espera/);
    tick(8000); store.act(r, a.token, 'gift', b.id);
    expect(store.takeInbox(b).map((h) => [h.kind, h.from])).toEqual([['bomb', 'Ana'], ['gift', 'Ana']]);
    expect(store.takeInbox(b)).toEqual([]);
    expect(store.view(r).feed.map((f) => `${f.from}>${f.to}:${f.kind}`)).toEqual(['Ana>Ben:bomb', 'Ana>Ben:gift']);
  });
  it('el objetivo común suma los puntos nuevos de todas las partidas y crece con la clase', () => {
    const { store } = clockStore();
    const r = store.create([], 10), a = store.join(r, 'Ana'), b = store.join(r, 'Ben'); store.start(r, r.key);
    store.report(r, a.token, { score: 1000, stage: 3, run: 1, correct: 1, answered: 1 });
    store.report(r, a.token, { score: 1500, stage: 4, run: 1, correct: 2, answered: 2 }); // +500
    store.report(r, a.token, { score: 200, stage: 1, run: 2, correct: 3, answered: 3 }); // partida nueva: +200
    store.report(r, b.token, { score: 900, stage: 2, run: 1, correct: 1, answered: 2 });
    const g = store.view(r).goal;
    expect(g).toEqual({ total: 2600, step: goalStep(2), reached: Math.floor(2600 / goalStep(2)) });
    expect(goalStep(30)).toBeGreaterThan(goalStep(2));
  });
});

describe('los Klaus del juego', () => {
  // jokers.js es código del juego sin DOM: se evalúa tal cual.
  const { JOKERS, PRICE } = new Function(`${readSrc('games/deck/jokers.js', 'utf8')}; return { JOKERS, PRICE };`)();
  it('todas las skins de Klaus son comodín, con su regla y su precio', () => {
    expect(Object.keys(JOKERS).sort()).toEqual(KLAUS_SKINS.map((k) => k.id).sort());
    for (const k of KLAUS_SKINS) expect(PRICE[k.rarity]).toBeGreaterThan(0);
  });
  it('cada regla devuelve operaciones válidas en cualquier mano', () => {
    const c = (v: number, s: string) => ({ v, s });
    const hands = [[c(14, 'herz')], [c(7, 'laub'), c(7, 'herz')], [c(2, 'eichel'), c(3, 'eichel'), c(4, 'eichel'), c(5, 'eichel'), c(6, 'eichel')]];
    for (const [id, j] of Object.entries(JOKERS) as [string, { calc: (k: unknown) => Record<string, number>[] }][]) for (const cards of hands) for (const ok of [true, false]) {
      const k = { hid: cards.length === 5 ? 'sf' : cards.length === 2 ? 'pair' : 'high', used: cards, rest: [], cards, ok, level: 'schwer', streak: 3, bet: 50, bank: 120, intact: ok, saved: 5, hands: 0, handsMax: 4, discards: 0, discMax: 3, runOk: 9, row: 5, boss: true };
      for (const o of j.calc(k)) {
        const vals = ['pts', 'mult', 'times', 'chips'].filter((x) => x in o).map((x) => o[x]);
        expect(vals.length, id).toBeGreaterThan(0);
        for (const v of vals) expect(Number.isFinite(v), id).toBe(true);
        if ('times' in o) expect(o.times, id).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe('bolsa de preguntas del juego', () => {
  const pool = buildPool();
  it('cientos de preguntas por nivel, bien formadas y de temas conocidos', () => {
    expect(pool.leicht.length).toBeGreaterThan(800);
    expect(pool.mittel.length).toBeGreaterThan(400);
    expect(pool.schwer.length).toBeGreaterThan(80);
    for (const q of [...pool.leicht, ...pool.mittel, ...pool.schwer]) {
      expect(Object.keys(GROUPS)).toContain(q.t);
      expect(q.p.length).toBeGreaterThan(2);
      expect(q.o.length).toBeGreaterThanOrEqual(2);
      expect(new Set(q.o).size).toBe(q.o.length); // sin opciones repetidas
      if (q.f) expect(q.o[q.a]).toBeTruthy();
    }
    expect(Object.keys(GROUPS).sort()).toEqual([...DECK_GROUPS].sort());
  });
  it('todos los temas tienen de sobra para una partida; Komparativ cubre la Lektion 9', () => {
    const all = [...pool.leicht, ...pool.mittel, ...pool.schwer] as { t: string }[];
    for (const t of Object.keys(GROUPS)) expect(all.filter((q) => q.t === t).length).toBeGreaterThan(40);
    expect(pool.mittel.some((q: { p: string }) => /am ___|als/.test(q.p))).toBe(true);
  });
  it('la página del juego está al día con el banco común (si falla: npm run deck)', () => {
    // Todo ejercicio o tema nuevo del banco tiene que salir en el Deck: la bolsa de la página es la que da el banco ahora
    const html = readFileSync(join('public', 'deck', 'index.html'), 'utf8');
    const embedded = JSON.parse(/const POOL = (\{.*?\});\n/s.exec(html)![1]);
    expect(embedded).toEqual(JSON.parse(JSON.stringify(buildPool())));
  });
  it('la página del juego existe y lleva la bolsa dentro', () => {
    const file = join('public', 'deck', 'index.html');
    expect(existsSync(file)).toBe(true);
    const html = readFileSync(file, 'utf8');
    expect(html).toContain('const POOL =');
    expect(html).toContain('/api/deck/');
  });
  it('la música del juego está publicada: el MP3, su ficha y los interruptores', () => {
    const dir = join('public', 'deck', 'music');
    const info = JSON.parse(readFileSync(join(dir, 'music.json'), 'utf8')) as { src: string; pre: number; loop: number };
    expect(info.src).toMatch(/^\/deck\/music\/[\w-]+\.mp3$/);
    expect(info.pre).toBeGreaterThan(0.2);                    // margen para el relleno inicial del MP3
    expect(info.loop).toBeGreaterThan(10);
    const mp3 = readFileSync(join('public', info.src));
    expect(mp3.length).toBeGreaterThan(200_000);
    expect(mp3.length).toBeLessThan(1_500_000);               // se descarga en el móvil de un alumno: que no pese
    const html = readFileSync(join('public', 'deck', 'index.html'), 'utf8');
    expect(html).toContain(`const MUSIC = {`);
    expect(html).toContain(info.src);
    expect(html.match(/data-music/g)?.length).toBeGreaterThanOrEqual(3);   // menú, inicio y proyector
  });
});
