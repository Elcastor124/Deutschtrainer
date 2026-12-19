// Lootbox de Klaus: solo el 1.º de una semana cerrada la recibe (una vez); la skin es de cada cuenta.
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AccountStore } from '../server/accounts.ts';
import { createPlayApi } from '../server/play-api.ts';
import { ProgressLog } from '../server/progress.ts';
import { createGuard } from '../server/security.ts';
import { loadBank } from '../server/bank/index.ts';
import { GOLD_RARITY_WEIGHT, KLAUS_SKINS, RARITY_WEIGHT, goldBoxes, rarityOdds, rollSkin, type KlausRarity } from '../shared/klaus-skins.ts';

const dirs: string[] = [], servers: Server[] = [];
afterEach(async () => { for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise<void>((r) => s.close(() => r())); } for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const PW = 'correct-horse-battery';

describe('skins de Klaus', () => {
  it('el catálogo tiene ids únicos y la tirada nunca repite una skin que ya tienes', () => {
    expect(new Set(KLAUS_SKINS.map((s) => s.id)).size).toBe(KLAUS_SKINS.length);
    expect(KLAUS_SKINS.length).toBeGreaterThan(40);
    const owned: string[] = [];
    // Las exclusivas de evento (Adventskalender) nunca salen en las cajas, y las míticas solo en la Caja aleatoria de la tienda.
    const rollable = KLAUS_SKINS.filter((x) => !x.exclusive && x.rarity !== 'mythic').length;
    for (let i = 0; i < rollable - 1; i++) { const s = rollSkin(owned, (i * 0.37) % 1)!; expect(owned).not.toContain(s.id); expect(s.exclusive).toBeUndefined(); owned.push(s.id); }
    expect(rollSkin(owned, 0.5)).toBeNull();
    expect(rollSkin(owned, 0.5, GOLD_RARITY_WEIGHT)).toBeNull();
  });
  it('caja dorada: más probabilidad de épicas y legendarias, tengas los Klaus que tengas (y ninguna da míticas)', () => {
    for (const [r, w] of Object.entries(GOLD_RARITY_WEIGHT)) expect(w > 0).toBe(r !== 'mythic');
    for (let i = 0; i < 2000; i++) { expect(rollSkin([], i / 2000)!.rarity).not.toBe('mythic'); expect(rollSkin([], i / 2000, GOLD_RARITY_WEIGHT)!.rarity).not.toBe('mythic'); }
    const of = (r: KlausRarity) => KLAUS_SKINS.filter((s) => s.rarity === r && !s.exclusive && s.id !== 'default').map((s) => s.id);
    const sets: string[][] = [[], of('common'), [...of('common'), ...of('rare')], of('common').slice(0, 5), of('epic'), [...of('common'), ...of('epic')], of('legendary')];
    for (const owned of sets) {
      const n = rarityOdds(owned), g = rarityOdds(owned, GOLD_RARITY_WEIGHT);
      expect(Object.values(n).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      expect(Object.values(g).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      // Estrictamente más siempre que en el bote queden Klaus de las dos partes (si no, es el 100 % en ambas).
      const hi = (o: typeof n) => o.epic + o.legendary + o.mythic, top = (o: typeof n) => o.legendary + o.mythic;
      if (hi(n) > 1e-9 && hi(n) < 1 - 1e-9) expect(hi(g)).toBeGreaterThan(hi(n)); else expect(hi(g)).toBeCloseTo(hi(n), 9);
      if (top(n) > 1e-9 && top(n) < 1 - 1e-9) expect(top(g)).toBeGreaterThan(top(n)); else expect(top(g)).toBeCloseTo(top(n), 9);
    }
    // Con la colección vacía: de ~3,5 % a más del 25 % de legendaria (las míticas, solo en la Caja aleatoria de la tienda).
    const n = rarityOdds([]), g = rarityOdds([], GOLD_RARITY_WEIGHT);
    expect(n.legendary + n.mythic).toBeLessThan(0.05);
    expect(g.legendary + g.mythic).toBeGreaterThan(0.25);
    // La tirada respeta esas probabilidades (barrido uniforme de rnd).
    const N = 20_000; let best = 0;
    for (let i = 0; i < N; i++) { const s = rollSkin([], (i + 0.5) / N, GOLD_RARITY_WEIGHT)!; if (s.rarity === 'legendary' || s.rarity === 'mythic') best++; }
    expect(best / N).toBeCloseTo(g.legendary + g.mythic, 2);
    expect(RARITY_WEIGHT).toEqual({ common: 50, rare: 28, epic: 15, legendary: 6, mythic: 0 });
    // Si solo te faltan míticas, la caja de premio no da nada (y el servidor no la gasta).
    const allButMythic = KLAUS_SKINS.filter((x) => !x.exclusive && x.rarity !== 'mythic').map((x) => x.id);
    expect(rollSkin(allButMythic, 0.5)).toBeNull(); expect(rarityOdds(allButMythic).mythic).toBe(0);
  });
  it('las doradas nunca cuentan más que las cajas que quedan', () => {
    expect(goldBoxes(undefined)).toBe(0);
    expect(goldBoxes({ boxes: 3 })).toBe(0);
    expect(goldBoxes({ boxes: 3, gold: 2 })).toBe(2);
    expect(goldBoxes({ boxes: 1, gold: 4 })).toBe(1);
    expect(goldBoxes({ boxes: 0, gold: -2 })).toBe(0);
  });
  it('ganador semanal: 1 lootbox una vez; abrir, equipar solo lo propio; el resto no se ve afectado', async () => {
    let t = Date.parse('2026-10-30T12:00:00Z');
    const dir = mkdtempSync(join(tmpdir(), 'bc-klaus-')); dirs.push(dir);
    const guard = createGuard({ dataDir: dir, env: {} as NodeJS.ProcessEnv });
    const accounts = new AccountStore(dir); const log = new ProgressLog({ now: () => t });
    const handler = createPlayApi({ accounts, guard, log: () => log, bank: loadBank() });
    const server = createServer((req, res) => { if (!handler(req, res)) { res.writeHead(404); res.end(); } }); servers.push(server);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as any).port}`;
    const call = async (path: string, token: string, body?: unknown) => {
      const r = await fetch(`${base}${path}`, { method: body ? 'POST' : 'GET', headers: { 'X-Student-Session': token, ...(body ? { 'Content-Type': 'application/json', Origin: base } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, body: await r.json() as any };
    };
    const ana = await accounts.register('Ana_Lee', PW, true), ben = await accounts.register('Ben_Box', PW, true);
    if (!ana.ok || !ben.ok) throw new Error();
    t -= 7 * 86_400_000;
    log.record({ profile: ana.account.id, kind: 'game', source: 'practice', points: 50 });
    log.record({ profile: ben.account.id, kind: 'game', source: 'practice', points: 10 });
    t += 7 * 86_400_000;
    expect((await call('/api/account/klaus', ana.token)).body).toEqual({ owned: ['default'], equipped: 'default', boxes: 1, gold: 0 });
    expect((await call('/api/account/klaus', ana.token)).body.boxes).toBe(1); // no se vuelve a dar
    expect((await call('/api/account/klaus', ben.token)).body.boxes).toBe(0);
    expect((await call('/api/account/klaus/open', ben.token, {})).status).toBe(400);
    const opened = await call('/api/account/klaus/open', ana.token, {});
    expect(opened.status).toBe(200);
    expect(opened.body.boxes).toBe(0);
    expect(opened.body.owned).toContain(opened.body.skin);
    expect(opened.body.fromGold).toBe(false);
    expect((await call('/api/account/klaus/equip', ben.token, { skin: opened.body.skin })).status).toBe(400);
    expect((await call('/api/account/klaus/equip', ana.token, { skin: opened.body.skin })).body.equipped).toBe(opened.body.skin);
    expect((await call('/api/account/klaus', ben.token)).body.equipped).toBe('default');
    // Cajas doradas del Adventskalender: se abren primero y se descuentan de las dos cuentas.
    ben.account.klaus = { ...ben.account.klaus!, boxes: 2, gold: 1 };
    expect((await call('/api/account/klaus', ben.token)).body).toMatchObject({ boxes: 2, gold: 1 });
    const g1 = await call('/api/account/klaus/open', ben.token, {});
    expect(g1.body).toMatchObject({ boxes: 1, gold: 0, fromGold: true });
    const g2 = await call('/api/account/klaus/open', ben.token, {});
    expect(g2.body).toMatchObject({ boxes: 0, gold: 0, fromGold: false });
    expect(new Set([g1.body.skin, g2.body.skin]).size).toBe(2);
    expect((await call('/api/account/klaus/open', ben.token, {})).status).toBe(400);
  });
});
