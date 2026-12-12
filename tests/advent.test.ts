// Adventskalender (shared/advent.ts + server/advent.ts): calendario, puertas, premios y el regalo de Nikolaus.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Advent } from '../server/advent.ts';
import { ADVENT, ADVENT_GIFT_IP_PER_DAY, ADVENT_GIFT_WINDOW_MS, ADVENT_RECLOSED, adventSeason, rewardLabel } from '../shared/advent.ts';
import { GOLD_RARITY_WEIGHT, KLAUS_SKINS, rollSkin } from '../shared/klaus-skins.ts';
import { isKnownRoute, routeTitle, SITEMAP_PATHS } from '../shared/routes.ts';
import { CALENDAR_DOORS, CALENDAR_FRAMES, CALENDAR_HITS } from '../src/adviento/calendar-map.ts';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
function setup() {
  let t = 1_800_000_000_000;
  const a = new Advent({ now: () => t });
  return { a, now: () => t, tick: (ms: number) => { t += ms; } };
}
const acc = (id: string, createdAt: number) => ({ id, createdAt });

describe('catálogo del calendario', () => {
  it('24 puertas, con el reparto de premios acordado', () => {
    expect(ADVENT).toHaveLength(24);
    const days = (kind: string) => ADVENT.flatMap((d, i) => (d.reward.kind === kind ? [i + 1] : []));
    const gold = ADVENT.flatMap((d, i) => (d.reward.kind === 'box' && d.reward.gold ? [i + 1] : []));
    expect(days('box').filter((d) => !gold.includes(d))).toEqual([1, 4, 8, 13, 19, 22]);
    // Cajas doradas añadidas en 2026 a palabras que ya habían pasado; esas puertas se volvieron a cerrar.
    expect(gold).toEqual([2, 5, 7, 9]);
    expect(ADVENT_RECLOSED[2026]).toEqual(gold);
    expect(rewardLabel(ADVENT[1].reward)).toBe('Caja dorada de Klaus');
    expect(days('word')).toEqual([12, 15, 16, 18, 20, 23]);
    expect(days('plus')).toEqual([3, 11, 21]);
    expect(days('gift')).toEqual([6]);
    expect(days('skin')).toEqual([10, 14, 17, 24]);
    for (const d of ADVENT) { expect(d.de.length).toBeGreaterThan(2); expect(d.es.length).toBeGreaterThan(2); expect(rewardLabel(d.reward)).toBeTruthy(); }
    expect(new Set(ADVENT.map((d) => d.de)).size).toBe(24);
  });
  it('las skins del calendario existen, son exclusivas y nunca salen en una caja', () => {
    const ids = ADVENT.flatMap((d) => (d.reward.kind === 'skin' ? [d.reward.skin] : []));
    expect(ids).toEqual(['krampus', 'winterschal', 'engel', 'bescherung']);
    for (const id of ids) expect(KLAUS_SKINS.find((s) => s.id === id)?.exclusive).toBe(true);
    for (let i = 0; i < 400; i++) { expect(ids).not.toContain(rollSkin([], i / 400)?.id); expect(ids).not.toContain(rollSkin([], i / 400, GOLD_RARITY_WEIGHT)?.id); }
  });
  it('temporada: del 1 de diciembre al 6 de enero; las atrasadas siguen abiertas tras el 24', () => {
    expect(adventSeason('2026-11-30')).toEqual({ season: 2026, today: 0, open: false });
    expect(adventSeason('2026-12-01')).toEqual({ season: 2026, today: 1, open: true });
    expect(adventSeason('2026-12-24')).toEqual({ season: 2026, today: 24, open: true });
    expect(adventSeason('2026-12-31')).toEqual({ season: 2026, today: 24, open: true });
    expect(adventSeason('2027-01-06')).toEqual({ season: 2026, today: 24, open: true });
    expect(adventSeason('2027-01-07').open).toBe(false);
  });
  it('el render tiene un recorte y una zona pulsable por puerta, dentro de la imagen', () => {
    expect(CALENDAR_FRAMES).toBeGreaterThanOrEqual(4);
    for (let day = 1; day <= 24; day++) {
      const c = CALENDAR_DOORS[day], h = CALENDAR_HITS[day];
      for (const r of [c, h]) { expect(r).toHaveLength(4); expect(r[0]).toBeGreaterThan(0); expect(r[1]).toBeGreaterThan(0); expect(r[2]).toBeLessThan(1); expect(r[3]).toBeLessThan(1); expect(r[2]).toBeGreaterThan(r[0]); expect(r[3]).toBeGreaterThan(r[1]); }
      // La puerta abierta cabe en su recorte, y cada casilla tiene su render ampliado.
      expect(c[0]).toBeLessThanOrEqual(h[0]); expect(c[1]).toBeLessThanOrEqual(h[1]); expect(c[2]).toBeGreaterThanOrEqual(h[2]); expect(c[3]).toBeGreaterThanOrEqual(h[3]);
      expect(existsSync(join('public', 'adviento', `niche-${day}.webp`))).toBe(true);
    }
  });
  it('las páginas del calendario y del regalo son rutas conocidas', () => {
    expect(isKnownRoute('/adviento')).toBe(true);
    expect(isKnownRoute('/regalo/ABCD234')).toBe(true);
    expect(routeTitle('/adviento')).toContain('Adventskalender');
    expect(SITEMAP_PATHS).toContain('/adviento');
    expect(SITEMAP_PATHS.some((p) => p.startsWith('/regalo'))).toBe(false);
  });
});

describe('puertas', () => {
  it('se abren una vez, solo si su día ha llegado, y devuelven su premio', () => {
    const { a } = setup();
    expect(a.open('u1', 2026, 1, 0)).toMatchObject({ ok: false, code: 'closed' });
    expect(a.open('u1', 2026, 5, 4)).toMatchObject({ ok: false, code: 'future' });
    for (const bad of [0, 25, 1.5, '3', null]) expect(a.open('u1', 2026, bad, 24)).toMatchObject({ ok: false, code: 'day' });
    expect(a.open('u1', 2026, 3, 4)).toEqual({ ok: true, day: 3, reward: { kind: 'plus', days: 1 } });
    expect(a.open('u1', 2026, 3, 4)).toMatchObject({ ok: false, code: 'already' });
    expect(a.open('u1', 2026, 1, 4)).toMatchObject({ ok: true, reward: { kind: 'box' } });
    expect(a.opened('u1', 2026)).toEqual([3, 1]);
    // Otra cuenta y otra temporada no se mezclan.
    expect(a.opened('u2', 2026)).toEqual([]);
    expect(a.open('u1', 2027, 3, 24)).toMatchObject({ ok: true });
  });
  it('se guarda en disco y se recupera', () => {
    const dir = mkdtempSync(join(tmpdir(), 'advent-')); dirs.push(dir);
    const a = new Advent({ dataDir: dir });
    a.open('u1', 2026, 6, 24); const g = a.giftOf('u1', 2026, true)!; a.flush();
    const b = new Advent({ dataDir: dir });
    expect(b.opened('u1', 2026)).toEqual([6]);
    expect(b.gift(g.code)?.owner).toBe('u1');
  });
});

describe('puertas vueltas a cerrar (caja dorada)', () => {
  const RC = { 2026: [2, 5] };
  it('quien ya la abrió la ve cerrada y puede abrirla UNA vez más; no se borra nada', () => {
    const { a } = setup();
    const b = new Advent({ reclosed: RC });
    b.data.claims.u1 = { 2026: [1, 2, 3] };
    expect(b.opened('u1', 2026)).toEqual([1, 3]);
    expect(b.open('u1', 2026, 2, 11)).toEqual({ ok: true, day: 2, reward: { kind: 'box', gold: true } });
    expect(b.opened('u1', 2026)).toEqual([1, 2, 3]);
    expect(b.open('u1', 2026, 2, 11)).toMatchObject({ ok: false, code: 'already' });
    expect(b.data.claims.u1['2026']).toEqual([1, 2, 3]);
    // Quien no la había abierto: también una sola vez, sin duplicar la puerta.
    expect(b.open('u2', 2026, 5, 11)).toMatchObject({ ok: true, reward: { kind: 'box', gold: true } });
    expect(b.open('u2', 2026, 5, 11)).toMatchObject({ ok: false, code: 'already' });
    expect(b.opened('u2', 2026)).toEqual([5]);
    // Las demás puertas y otras temporadas siguen igual.
    expect(b.open('u1', 2026, 3, 11)).toMatchObject({ ok: false, code: 'already' });
    b.data.claims.u3 = { 2027: [2] };
    expect(b.opened('u3', 2027)).toEqual([2]);
    expect(b.open('u3', 2027, 2, 24)).toMatchObject({ ok: false, code: 'already' });
    // Una puerta vuelta a cerrar sigue sin abrirse antes de su día.
    expect(b.open('u4', 2026, 5, 4)).toMatchObject({ ok: false, code: 'future' });
    // Sin lista (u otra instancia por defecto) nada cambia para quien no tiene esos días.
    expect(a.opened('u1', 2026)).toEqual([]);
  });
  it('sobrevive a un reinicio (no da una segunda caja) y quitar el día lo deja como estaba', () => {
    const dir = mkdtempSync(join(tmpdir(), 'advent-')); dirs.push(dir);
    const a = new Advent({ dataDir: dir, reclosed: RC });
    a.data.claims.u1 = { 2026: [2, 5] };
    expect(a.opened('u1', 2026)).toEqual([]);
    expect(a.open('u1', 2026, 2, 11).ok).toBe(true); a.flush();
    const b = new Advent({ dataDir: dir, reclosed: RC });
    expect(b.opened('u1', 2026)).toEqual([2]);
    expect(b.open('u1', 2026, 2, 11)).toMatchObject({ ok: false, code: 'already' });
    expect(b.open('u1', 2026, 5, 11).ok).toBe(true);
    const c = new Advent({ dataDir: dir, reclosed: {} });
    expect(c.opened('u1', 2026)).toEqual([2, 5]);
    c.forget('u1');
    expect(c.data.bonus.u1).toBeUndefined();
  });
  it('por defecto usa las puertas de shared/advent.ts', () => {
    const a = new Advent();
    a.data.claims.u1 = { 2026: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
    expect(a.opened('u1', 2026)).toEqual([1, 3, 4, 6, 8, 10]);
  });
});

describe('regalo de Nikolaus', () => {
  it('un enlace por cuenta y temporada, legible; vale para una sola cuenta nueva', () => {
    const { a, now } = setup();
    expect(a.giftOf('owner', 2026)).toBeNull();
    const g = a.giftOf('owner', 2026, true)!;
    expect(g.code).toMatch(/^[A-HJ-NP-Z2-9]{7}$/);
    expect(a.giftOf('owner', 2026, true)!.code).toBe(g.code);
    expect(a.gift(` ${g.code.toLowerCase()} `)?.code).toBe(g.code);
    expect(a.claimGift(acc('owner', now()), g.code, 'ip', '2026-12-06', false)).toMatchObject({ ok: false, code: 'self' });
    expect(a.claimGift(acc('f1', now()), 'NOPE123', 'ip', '2026-12-06', false)).toMatchObject({ ok: false, code: 'code' });
    expect(a.claimGift(acc('f1', now()), g.code, 'ip', '2026-12-06', true)).toMatchObject({ ok: false, code: 'already' });
    expect(a.claimGift(acc('old', now() - ADVENT_GIFT_WINDOW_MS - 1), g.code, 'ip', '2026-12-06', false)).toMatchObject({ ok: false, code: 'old' });
    expect(a.claimGift(acc('f1', now()), g.code, 'ip', '2026-12-06', false)).toMatchObject({ ok: true });
    expect(a.receivedBy('f1')?.status).toBe('pending');
    expect(a.claimGift(acc('f2', now()), g.code, 'ip', '2026-12-06', false)).toMatchObject({ ok: false, code: 'used' });
  });
  it('se activa una sola vez, con la primera actividad del amigo', () => {
    const { a, now } = setup();
    const g = a.giftOf('owner', 2026, true)!;
    expect(a.activate('f1')).toBeNull();
    a.claimGift(acc('f1', now()), g.code, 'ip', '2026-12-06', false);
    expect(a.activate('f1')).toMatchObject({ code: g.code, owner: 'owner', status: 'activated' });
    expect(a.activate('f1')).toBeNull();
    expect(a.giftOf('owner', 2026)?.status).toBe('activated');
  });
  it('una cuenta no acumula dos regalos y hay tope de altas por conexión y día', () => {
    const { a, now } = setup();
    const gifts = Array.from({ length: ADVENT_GIFT_IP_PER_DAY + 2 }, (_, i) => a.giftOf(`o${i}`, 2026, true)!);
    expect(a.claimGift(acc('f0', now()), gifts[0].code, 'ip', '2026-12-06', false).ok).toBe(true);
    expect(a.claimGift(acc('f0', now()), gifts[1].code, 'ip', '2026-12-06', false)).toMatchObject({ ok: false, code: 'already' });
    for (let i = 1; i < ADVENT_GIFT_IP_PER_DAY; i++) expect(a.claimGift(acc(`f${i}`, now()), gifts[i].code, 'ip', '2026-12-06', false).ok).toBe(true);
    expect(a.claimGift(acc('fx', now()), gifts[ADVENT_GIFT_IP_PER_DAY].code, 'ip', '2026-12-06', false)).toMatchObject({ ok: false, code: 'ip' });
    expect(a.claimGift(acc('fx', now()), gifts[ADVENT_GIFT_IP_PER_DAY].code, 'otra', '2026-12-06', false).ok).toBe(true);
    expect(a.claimGift(acc('fy', now()), gifts[ADVENT_GIFT_IP_PER_DAY + 1].code, 'ip', '2026-12-07', false).ok).toBe(true);
  });
  it('al borrar una cuenta: sus puertas fuera, su regalo pendiente vuelve a estar libre', () => {
    const { a, now } = setup();
    const g = a.giftOf('owner', 2026, true)!;
    a.open('f1', 2026, 1, 4); a.claimGift(acc('f1', now()), g.code, 'ip', '2026-12-06', false);
    a.forget('f1');
    expect(a.opened('f1', 2026)).toEqual([]);
    expect(a.receivedBy('f1')).toBeNull();
    expect(a.gift(g.code)?.status).toBe('open');
    expect(a.claimGift(acc('f2', now()), g.code, 'ip2', '2026-12-06', false).ok).toBe(true);
    // El dueño borra su cuenta: el regalo ya usado se conserva (el amigo no lo pierde).
    a.forget('owner');
    expect(a.gift(g.code)?.status).toBe('pending');
    const h = a.giftOf('o2', 2026, true)!; a.forget('o2');
    expect(a.gift(h.code)).toBeNull();
  });
});
