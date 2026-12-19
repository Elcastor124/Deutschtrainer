// Tienda de Klaus en el servidor: monedero de puntos por cuenta y compra de cajas. Lo decide TODO el servidor: el precio,
// el saldo, la rareza y el Klaus (con crypto.randomInt). El cliente solo anima lo que ya ha salido.
// Monedero: por cada semana ISO se guarda el máximo de puntos visto (los eventos de más de 180 días caducan en el registro de
// progreso, pero lo ya anotado aquí se conserva). Saldo = suma de semanas − gastado. Gastar no toca el ranking.
import { randomInt } from 'node:crypto';
import { KLAUS_SKINS } from '../shared/klaus-skins.ts';
import { SHOP_BOXES, rollShopBox, shopAvailable, shopComplete, shopOdds, walletBalance, walletEarned, type ShopBox, type ShopView, type ShopWallet } from '../shared/klaus-shop.ts';
import type { KlausRarity } from '../shared/klaus-skins.ts';
import { isoWeek } from './progress.ts';

export interface ShopState extends ShopWallet {
  /** Últimas compras (las más recientes al final; máx. 30). */
  history?: { at: number; box: ShopBox['id']; cost: number; skin: string; rarity?: KlausRarity }[];
  /** Ids de compra ya atendidos (reintentos del cliente: misma respuesta, sin cobrar dos veces). Máx. 20. */
  nonces?: { id: string; skin: string; box: ShopBox['id']; rarity?: KlausRarity; refund?: number }[];
}
const HISTORY = 30, NONCES = 20;
export const NONCE_RE = /^[A-Za-z0-9_-]{8,40}$/;

/** Anota en el monedero los puntos de cada semana que aún están en el registro (solo sube, nunca baja). true si cambió algo. */
export function creditWallet(shop: ShopState, events: readonly { profile: string; at: number; points: number }[], profile: string): boolean {
  const weeks = new Map<string, number>();
  for (const e of events) if (e.profile === profile && e.points > 0) { const w = isoWeek(e.at); weeks.set(w, (weeks.get(w) ?? 0) + e.points); }
  let changed = false;
  for (const [w, pts] of weeks) if (pts > (shop.credited[w] ?? 0)) { shop.credited[w] = pts; changed = true; }
  return changed;
}

/** Antes de que el registro de progreso descarte eventos viejos: anota en el monedero de cada cuenta el total COMPLETO de las
 *  semanas que se van a perder (con todos sus eventos aún presentes). Como `credited` guarda el máximo, después ya no baja.
 *  Barato: los eventos van en orden de llegada y solo se recorre el principio del registro (las semanas más viejas). */
export function creditBeforePrune(accounts: { byId(id: string): { shop?: ShopState } | undefined; persist(): void },
  all: readonly { profile: string; at: number; points: number }[], dropped: readonly { at: number; points: number }[]) {
  const weeks = new Set<string>(); let last = 0;
  for (const e of dropped) if (e.points > 0) { weeks.add(isoWeek(e.at)); last = Math.max(last, e.at); }
  if (!weeks.size) return;
  const bound = last + 8 * 86_400_000;
  const sums = new Map<string, Map<string, number>>();
  for (const e of all) {
    if (e.at > bound) break;
    if (e.points <= 0) continue;
    const w = isoWeek(e.at); if (!weeks.has(w)) continue;
    const m = sums.get(e.profile) ?? new Map<string, number>(); m.set(w, (m.get(w) ?? 0) + e.points); sums.set(e.profile, m);
  }
  let changed = false;
  for (const [profile, m] of sums) {
    const a = accounts.byId(profile); if (!a) continue;
    const shop = (a.shop ??= { credited: {}, spent: 0 });
    for (const [w, p] of m) if (p > (shop.credited[w] ?? 0)) { shop.credited[w] = p; changed = true; }
  }
  if (changed) accounts.persist();
}

export function shopView(shop: ShopState, owned: readonly string[]): ShopView {
  return {
    balance: walletBalance(shop), earned: walletEarned(shop), spent: shop.spent,
    boxes: SHOP_BOXES.map((b) => ({ id: b.id, price: b.price, available: shopAvailable(b, owned), odds: shopOdds(b, owned), complete: shopComplete(b, owned) })),
    history: (shop.history ?? []).slice(-10).reverse(),
  };
}

export type BuyOutcome =
  | { ok: true; skin: string | null; rarity: KlausRarity; refund: number; replay: boolean }
  | { ok: false; status: number; error: string; code: 'box' | 'soldout' | 'funds' };

/** Compra SÍNCRONA (sin await entre comprobar y cobrar: dos clics a la vez no pueden gastar el mismo saldo).
 *  Caja aleatoria con una rareza que ya tienes completa: no hay Klaus y se devuelve `box.refund` (se cobra el resto). */
export function buyBox(shop: ShopState, owned: string[], box: ShopBox | null, nonce: string | null, now: number, rnd: (n: number) => number = randomInt): BuyOutcome {
  if (!box) return { ok: false, status: 400, error: 'Esa caja no existe.', code: 'box' };
  if (nonce) {
    const seen = shop.nonces?.find((x) => x.id === nonce);
    if (seen && seen.box === box.id) {
      const rarity = seen.rarity ?? KLAUS_SKINS.find((s) => s.id === seen.skin)?.rarity ?? 'common';
      return { ok: true, skin: seen.skin || null, rarity, refund: seen.refund ?? 0, replay: true };
    }
  }
  if (!shopAvailable(box, owned)) return { ok: false, status: 409, error: 'Ya tienes todos los Klaus que puede dar esta caja.', code: 'soldout' };
  const balance = walletBalance(shop);
  if (balance < box.price) return { ok: false, status: 402, error: `Te faltan ${box.price - balance} puntos para esta caja.`, code: 'funds' };
  const roll = rollShopBox(box, owned, rnd(1_000_000) / 1_000_000, rnd(1_000_000) / 1_000_000);
  if (!roll || (!roll.skin && !box.reveal)) return { ok: false, status: 409, error: 'Ya tienes todos los Klaus que puede dar esta caja.', code: 'soldout' };
  const skin = roll.skin && KLAUS_SKINS.some((s) => s.id === roll.skin!.id) ? roll.skin.id : null;
  const refund = skin ? 0 : Math.max(0, Math.min(box.price, box.refund ?? 0));
  const cost = box.price - refund;
  shop.spent += cost;
  if (skin) owned.push(skin);
  shop.history = [...(shop.history ?? []), { at: now, box: box.id, cost, skin: skin ?? '', rarity: roll.rarity }].slice(-HISTORY);
  if (nonce) shop.nonces = [...(shop.nonces ?? []), { id: nonce, skin: skin ?? '', box: box.id, rarity: roll.rarity, refund }].slice(-NONCES);
  return { ok: true, skin, rarity: roll.rarity, refund, replay: false };
}
