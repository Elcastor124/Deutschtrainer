// Tienda de Klaus: probabilidades de cada caja, garantías de rareza, míticas solo en la Caja aleatoria, monedero que no toca el
// ranking, cobro único (nada de dos clics = dos cobros, reintentos con el mismo id) y que nunca se vende una caja vacía.
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AccountStore } from '../server/accounts.ts';
import { createGuard } from '../server/security.ts';
import { ProgressLog } from '../server/progress.ts';
import { createPlayApi } from '../server/play-api.ts';
import { loadBank } from '../server/bank/index.ts';
import { buyBox, creditBeforePrune, creditWallet, shopView, type ShopState } from '../server/klaus-shop.ts';
import { KLAUS_SKINS, type KlausRarity } from '../shared/klaus-skins.ts';
import { RARITY_ORDER, SHOP_BOXES, revealSteps, rollShopBox, shopAvailable, shopBox, shopComplete, shopOdds, walletBalance } from '../shared/klaus-shop.ts';

const dirs: string[] = [], servers: Server[] = [];
afterEach(async () => { for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise<void>((r) => s.close(() => r())); } for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const PW = 'correct-horse-battery';
const of = (r: KlausRarity) => KLAUS_SKINS.filter((s) => s.rarity === r && !s.exclusive && s.id !== 'default').map((s) => s.id);
const box = (id: string) => shopBox(id)!;
const sweep = (b: ReturnType<typeof box>, owned: string[], n = 4000) => {
  const got: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const r = rollShopBox(b, owned, (i + 0.5) / n, ((i * 7919) % n) / n)!;
    got[r.rarity] = (got[r.rarity] ?? 0) + 1;
    if (r.skin) { expect(r.skin.rarity).toBe(r.rarity); expect(owned).not.toContain(r.skin.id); expect(r.skin.exclusive).toBeUndefined(); } else got.repeat = (got.repeat ?? 0) + 1;
  }
  return got;
};

describe('tienda de Klaus · cajas', () => {
  it('cuatro cajas con su precio; las probabilidades de cada una suman 100 %', () => {
    expect(SHOP_BOXES.map((b) => [b.id, b.price])).toEqual([['basic', 300], ['mid', 900], ['top', 2400], ['random', 600]]);
    for (const b of SHOP_BOXES) {
      expect(Object.values(b.tiers).reduce((m, n) => m + (n ?? 0), 0)).toBe(100);
      expect(Object.values(shopOdds(b, [])).reduce((m, n) => m + n, 0)).toBeCloseTo(1, 9);
    }
  });
  it('básica: común o rara · media: épica segura · top: legendaria segura', () => {
    const basic = sweep(box('basic'), []);
    expect(Object.keys(basic).sort()).toEqual(['common', 'rare']);
    expect(basic.common / 4000).toBeCloseTo(0.7, 2);
    expect(Object.keys(sweep(box('mid'), []))).toEqual(['epic']);
    expect(Object.keys(sweep(box('top'), []))).toEqual(['legendary']);
  });
  it('las míticas solo salen en la Caja aleatoria, que respeta sus probabilidades', () => {
    for (const b of SHOP_BOXES) if (b.id !== 'random') expect(shopOdds(b, []).mythic).toBe(0);
    const got = sweep(box('random'), [], 10_000);
    expect(got.mythic / 10_000).toBeCloseTo(0.02, 2);
    expect(got.legendary / 10_000).toBeCloseTo(0.08, 2);
    expect(got.common / 10_000).toBeCloseTo(0.45, 2);
  });
  it('cajas garantizadas: si de una rareza ya lo tienes todo, su parte se reparte; sin nada que dar, la caja no se vende', () => {
    expect(shopOdds(box('basic'), of('common'))).toMatchObject({ common: 0, rare: 1 });
    expect(Object.keys(sweep(box('basic'), of('common')))).toEqual(['rare']);
    expect(shopAvailable(box('mid'), of('epic'))).toBe(false);
    expect(shopOdds(box('mid'), of('epic')).epic).toBe(0);
    const everything = KLAUS_SKINS.filter((s) => !s.exclusive && s.id !== 'default').map((s) => s.id);
    for (const b of SHOP_BOXES) { expect(shopAvailable(b, everything)).toBe(false); expect(rollShopBox(b, everything, 0.5, 0.5)).toBeNull(); }
    // Rarezas extremas de rnd: nunca se sale del bote.
    for (const b of SHOP_BOXES) for (const x of [0, 1, -1, 2, 0.999999999]) expect(rollShopBox(b, [], x, x)).not.toBeNull();
  });
  it('Caja aleatoria: SIEMPRE las probabilidades fijas; si sale una rareza completa, no hay Klaus (y se devuelve la mitad)', () => {
    const fixed = { common: 0.45, rare: 0.28, epic: 0.17, legendary: 0.08, mythic: 0.02 };
    const cr = [...of('common'), ...of('rare')];
    for (const owned of [[], of('common'), cr, [...cr, ...of('epic')]]) {
      const o = shopOdds(box('random'), owned);
      for (const r of RARITY_ORDER) expect(o[r]).toBeCloseTo(fixed[r], 9);
    }
    const got = sweep(box('random'), cr, 10_000);
    expect((got.repeat ?? 0) / 10_000).toBeCloseTo(0.73, 2); // común o rara: ya completas
    expect(shopBox('random')!.refund).toBe(300);
  });
  it('la Caja aleatoria nunca sale más a cuenta que la media o la top, tengas lo que tengas', () => {
    const rnd = box('random'), mid = box('mid'), top = box('top');
    const cr = [...of('common'), ...of('rare')];
    for (const owned of [[], of('common'), cr, [...cr, ...of('epic')], [...cr, ...of('epic'), ...of('legendary')]]) {
      const o = shopOdds(rnd, owned), done = new Set(shopComplete(rnd, owned));
      // Coste esperado por cada Klaus épico o mejor (lo que se paga de media hasta conseguirlo).
      const hitEpic = (['epic', 'legendary', 'mythic'] as KlausRarity[]).filter((r) => !done.has(r)).reduce((m, r) => m + o[r], 0);
      const hitLeg = (['legendary', 'mythic'] as KlausRarity[]).filter((r) => !done.has(r)).reduce((m, r) => m + o[r], 0);
      const missP = RARITY_ORDER.filter((r) => done.has(r)).reduce((m, r) => m + o[r], 0);
      const costPerTry = rnd.price - missP * rnd.refund!;
      if (hitEpic > 0 && shopAvailable(mid, owned) && owned.length >= cr.length) expect(costPerTry / hitEpic).toBeGreaterThanOrEqual(mid.price);
      if (hitLeg > 0 && shopAvailable(top, owned) && owned.length >= cr.length + of('epic').length) expect(costPerTry / hitLeg).toBeGreaterThanOrEqual(top.price);
    }
  });
  it('la Caja aleatoria se revela peldaño a peldaño hasta la rareza que salió', () => {
    expect(revealSteps(box('random'), 'common')).toEqual(['common']);
    expect(revealSteps(box('random'), 'legendary')).toEqual(['common', 'rare', 'epic', 'legendary']);
    expect(revealSteps(box('random'), 'mythic')).toEqual([...RARITY_ORDER]);
  });
});

describe('tienda de Klaus · monedero y compra', () => {
  const W = (pts: number, week = '2026-W50') => ({ profile: 'acc', at: Date.parse('2026-12-09T12:00:00Z'), points: pts, week });
  it('el monedero anota cada semana y solo sube: los eventos que caducan no restan', () => {
    const shop: ShopState = { credited: {}, spent: 0 };
    expect(creditWallet(shop, [W(100), W(50), { profile: 'otra', at: Date.parse('2026-12-09T12:00:00Z'), points: 999 }], 'acc')).toBe(true);
    expect(walletBalance(shop)).toBe(150);
    expect(creditWallet(shop, [W(100), W(50)], 'acc')).toBe(false);
    expect(creditWallet(shop, [], 'acc')).toBe(false); // caducaron: lo anotado se conserva
    expect(walletBalance(shop)).toBe(150);
  });
  it('compra: cobra una vez, da un Klaus nuevo; sin saldo o sin nada que dar, no cobra; el mismo id de compra no cobra dos veces', () => {
    const shop: ShopState = { credited: { '2026-W50': 1000 }, spent: 0 };
    const owned: string[] = [];
    const seq = [0, 0, 999_999, 999_999];
    const rnd = () => seq.shift() ?? 0;
    const a = buyBox(shop, owned, box('basic'), 'compra-0001', 1, rnd);
    expect(a.ok && !a.replay).toBe(true);
    expect(shop.spent).toBe(300); expect(owned).toHaveLength(1);
    const again = buyBox(shop, owned, box('basic'), 'compra-0001', 2, rnd);
    expect(again).toMatchObject({ ok: true, skin: (a as { skin: string }).skin, replay: true, refund: 0 });
    expect(shop.spent).toBe(300); expect(owned).toHaveLength(1);
    expect(buyBox(shop, owned, box('top'), 'compra-0002', 3)).toMatchObject({ ok: false, status: 402, code: 'funds' });
    expect(buyBox(shop, owned, null, null, 4)).toMatchObject({ ok: false, status: 400 });
    expect(shop.spent).toBe(300);
    const full = [...of('epic')];
    expect(buyBox({ credited: { w: 5000 }, spent: 0 }, full, box('mid'), null, 5)).toMatchObject({ ok: false, status: 409, code: 'soldout' });
    expect(shopView(shop, owned).history[0]).toMatchObject({ box: 'basic', cost: 300 });
  });
  it('Caja aleatoria con una rareza completa: sin Klaus, cobra solo la mitad y lo deja en el historial', () => {
    const owned = [...of('common')];
    const shop: ShopState = { credited: { w: 1000 }, spent: 0 };
    const r = buyBox(shop, owned, box('random'), 'rep-000001', 1, () => 0); // rnd 0 → común (completa)
    expect(r).toMatchObject({ ok: true, skin: null, rarity: 'common', refund: 300, replay: false });
    expect(shop.spent).toBe(300); expect(owned).toHaveLength(of('common').length);
    expect(shopView(shop, owned).history[0]).toMatchObject({ box: 'random', cost: 300, skin: '', rarity: 'common' });
    expect(buyBox(shop, owned, box('random'), 'rep-000001', 2, () => 0)).toMatchObject({ ok: true, skin: null, refund: 300, replay: true });
    expect(shop.spent).toBe(300);
    // El mismo id de compra para OTRA caja no reaprovecha la respuesta.
    expect(buyBox(shop, owned, box('basic'), 'rep-000001', 3, () => 999_999)).toMatchObject({ ok: true, replay: false });
  });
});

describe('tienda de Klaus · puntos que no se pierden', () => {
  it('antes de que el registro descarte eventos viejos, el monedero anota el total COMPLETO de esas semanas', () => {
    const t0 = Date.parse('2026-06-01T10:00:00Z'); // lunes
    const all = [
      { profile: 'acc_a', at: t0, points: 40 }, { profile: 'acc_a', at: t0 + 86_400_000, points: 60 }, { profile: 'acc_b', at: t0, points: 5 },
      { profile: 'acc_a', at: t0 + 30 * 86_400_000, points: 999 }, // semana muy posterior: no se toca
    ];
    const accs: Record<string, { shop?: ShopState }> = { acc_a: {}, acc_b: { shop: { credited: { '2026-W23': 50 }, spent: 0 } } };
    let saved = 0;
    creditBeforePrune({ byId: (id) => accs[id], persist: () => { saved++; } }, all, [all[0], all[2]]);
    expect(accs.acc_a.shop!.credited).toEqual({ '2026-W23': 100 });  // 40 + 60, aunque solo «caduque» el primero
    expect(accs.acc_b.shop!.credited['2026-W23']).toBe(50);          // ya tenía más anotado: no baja
    expect(saved).toBe(1);
    // Después, con los eventos ya descartados, la cuenta de siempre no resta nada.
    expect(creditWallet(accs.acc_a.shop!, [all[1]], 'acc_a')).toBe(false);
    expect(walletBalance(accs.acc_a.shop)).toBe(100);
  });
});

describe('registro de progreso · aviso antes de descartar', () => {
  it('al guardar, avisa con todos los eventos y los que se van a ir (180 días)', () => {
    let t = Date.parse('2026-01-05T10:00:00Z');
    const dir = mkdtempSync(join(tmpdir(), 'bc-prune-')); dirs.push(dir);
    const calls: { all: number; dropped: number }[] = [];
    const log = new ProgressLog({ dataDir: dir, now: () => t, beforePrune: (all, dropped) => calls.push({ all: all.length, dropped: dropped.length }) });
    log.record({ profile: 'acc_x1234567', kind: 'game', source: 'practice', points: 30 });
    log.flush(); expect(calls).toEqual([]);
    t += 181 * 86_400_000;
    log.record({ profile: 'acc_x1234567', kind: 'game', source: 'practice', points: 10 });
    log.flush();
    expect(calls).toEqual([{ all: 2, dropped: 1 }]);
    expect(log.events).toHaveLength(1);
  });
});

describe('tienda de Klaus · API', () => {
  it('saldo con los puntos ganados; comprar no cambia los puntos del ranking; cookie/CSRF y errores claros', async () => {
    let t = Date.parse('2026-12-16T12:00:00Z');
    const dir = mkdtempSync(join(tmpdir(), 'bc-shop-')); dirs.push(dir);
    const guard = createGuard({ dataDir: dir, env: {} as NodeJS.ProcessEnv });
    const accounts = new AccountStore(dir); const log = new ProgressLog({ now: () => t });
    const handler = createPlayApi({ accounts, guard, log: () => log, bank: loadBank() });
    const server = createServer((req, res) => { if (!handler(req, res)) { res.writeHead(404); res.end(); } }); servers.push(server);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as any).port}`;
    const call = async (path: string, token: string, body?: unknown, origin = base) => {
      const r = await fetch(`${base}${path}`, { method: body ? 'POST' : 'GET', headers: { 'X-Student-Session': token, ...(body ? { 'Content-Type': 'application/json', Origin: origin } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, body: await r.json() as any };
    };
    const ana = await accounts.register('Ana_Lee', PW, true); if (!ana.ok) throw new Error();
    expect((await call('/api/account/klaus/shop', '')).status).toBe(401);
    // Dos semanas de puntos (cada premio suma como mucho 50): 150 la pasada y 170 esta.
    const earn = (n: number) => { for (let i = 0; i < n; i++) log.record({ profile: ana.account.id, kind: 'game', source: 'practice', points: 50 }); };
    t -= 7 * 86_400_000; earn(3);
    t += 7 * 86_400_000; earn(3); log.record({ profile: ana.account.id, kind: 'game', source: 'practice', points: 20 });
    const before = log.weekPoints(ana.account.id);
    const s = await call('/api/account/klaus/shop', ana.token);
    expect(s.status).toBe(200);
    expect(s.body).toMatchObject({ balance: 320, earned: 320, spent: 0 });
    expect(s.body.boxes.map((b: any) => [b.id, b.available])).toEqual([['basic', true], ['mid', true], ['top', true], ['random', true]]);
    expect((await call('/api/account/klaus/buy', ana.token, { box: 'mid' })).body).toMatchObject({ code: 'funds' });
    expect((await call('/api/account/klaus/buy', ana.token, { box: 'nada' })).status).toBe(400);
    const buy = await call('/api/account/klaus/buy', ana.token, { box: 'basic', nonce: 'abcdef123456' });
    expect(buy.status).toBe(200);
    expect(['common', 'rare']).toContain(buy.body.rarity);
    expect(buy.body.owned).toContain(buy.body.skin);
    expect(buy.body.shop).toMatchObject({ balance: 20, spent: 300 });
    // Reintento del mismo clic: misma skin y sin cobrar otra vez.
    const retry = await call('/api/account/klaus/buy', ana.token, { box: 'basic', nonce: 'abcdef123456' });
    expect(retry.body.skin).toBe(buy.body.skin); expect(retry.body.shop.spent).toBe(300);
    // El ranking no se entera: los puntos de la semana siguen igual.
    expect(log.weekPoints(ana.account.id)).toBe(before);
    expect((await call('/api/account/dashboard', ana.token)).body.summary.weekPoints).toBe(before);
    // Otra web no puede comprar con la cookie del alumno (solo JSON del mismo origen o la cabecera de sesión).
    const csrf = await fetch(`${base}/api/account/klaus/buy`, { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: 'https://evil.example' }, body: JSON.stringify({ box: 'basic' }) });
    expect([401, 403]).toContain(csrf.status);
    // Persistido: al recargar las cuentas, el gasto y la skin siguen ahí.
    accounts.persist();
    const again = new AccountStore(dir).verify(ana.token)!;
    expect(again.shop?.spent).toBe(300); expect(again.klaus?.owned).toContain(buy.body.skin);
    // Lootboxes de premio que ya no pueden dar nada (solo faltan míticas): se cambian por 600 puntos cada una.
    ana.account.klaus!.owned = KLAUS_SKINS.filter((x) => !x.exclusive && x.id !== 'default' && x.rarity !== 'mythic').map((x) => x.id);
    ana.account.klaus!.boxes = 2; ana.account.klaus!.gold = 1;
    const conv = await call('/api/account/klaus', ana.token);
    expect(conv.body).toMatchObject({ boxes: 0, gold: 0, converted: 2, convertedPoints: 1200 });
    expect((await call('/api/account/klaus/shop', ana.token)).body.balance).toBe(20 + 1200);
    expect((await call('/api/account/klaus', ana.token)).body.converted).toBeUndefined(); // solo una vez
    // Y la Caja aleatoria sigue en venta (faltan las míticas); las demás, no.
    const after = (await call('/api/account/klaus/shop', ana.token)).body.boxes;
    expect(after.map((b: any) => [b.id, b.available])).toEqual([['basic', false], ['mid', false], ['top', false], ['random', true]]);
  });
});
