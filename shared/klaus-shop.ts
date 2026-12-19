// Tienda de Klaus: cajas que se compran con los puntos del ranking (lo que se gasta NO cambia el ranking: los puntos de la
// semana siguen contando; la tienda lleva su propio monedero). Cada caja trae un Klaus que aún no tienes.
//  - Básica: común o rara. · Media: épica segura. · Top: legendaria segura.
//  - Aleatoria (como un «star drop»): la rareza también se sortea, SIEMPRE con sus probabilidades fijas, y se va revelando al
//    abrirla. Es la ÚNICA que da míticas. Si sale una rareza que ya tienes completa, te devuelve la mitad del precio
//    (así nunca sale más a cuenta que la media o la top para quien ya tiene casi todo).
// La lootbox de premio (1.º del ranking semanal) y las doradas del Adventskalender siguen igual, pero ya sin míticas.
import { boxPool, type KlausRarity, type KlausSkinDef } from './klaus-skins.ts';

export type ShopBoxId = 'basic' | 'mid' | 'top' | 'random';
export interface ShopBox {
  id: ShopBoxId; name: string; de: string; price: number;
  /** Probabilidad de cada rareza (en %; suman 100). Si de una rareza ya no te falta ninguna, se reparte entre las demás. */
  tiers: Partial<Record<KlausRarity, number>>;
  /** La rareza se descubre poco a poco al abrir (Caja aleatoria): se sortea con `tiers` tal cual, tengas lo que tengas. */
  reveal: boolean;
  /** Puntos que se devuelven si sale una rareza que ya tienes completa (solo cajas `reveal`). */
  refund?: number;
  blurb: string;
}

export const RARITY_ORDER: readonly KlausRarity[] = ['common', 'rare', 'epic', 'legendary', 'mythic'];

export const SHOP_BOXES: readonly ShopBox[] = [
  { id: 'basic', name: 'Caja básica', de: 'Grundkiste', price: 300, tiers: { common: 70, rare: 30 }, reveal: false, blurb: 'Un Klaus común o raro que aún no tienes.' },
  { id: 'mid', name: 'Caja media', de: 'Mittelkiste', price: 900, tiers: { epic: 100 }, reveal: false, blurb: 'Un Klaus épico seguro.' },
  { id: 'top', name: 'Caja top', de: 'Topkiste', price: 2400, tiers: { legendary: 100 }, reveal: false, blurb: 'Un Klaus legendario seguro.' },
  { id: 'random', name: 'Caja aleatoria', de: 'Glückskiste', price: 600, tiers: { common: 45, rare: 28, epic: 17, legendary: 8, mythic: 2 }, reveal: true, refund: 300,
    blurb: 'La rareza también es sorpresa y se descubre al abrirla. La única caja con Klaus míticos.' },
];
/** Lo que vale una lootbox de premio que ya no te puede dar nada (solo te faltan míticas): lo que cuesta una Caja aleatoria. */
export const PRIZE_BOX_POINTS = 600;
export const shopBox = (id: unknown): ShopBox | null => SHOP_BOXES.find((b) => b.id === id) ?? null;

/** Skins de una rareza que aún pueden salirte (las exclusivas de evento nunca salen en la tienda). */
const missing = (owned: readonly string[], r: KlausRarity) => boxPool(owned).filter((s) => s.rarity === r);

/** Probabilidad real (0–1) de cada rareza en ESTA caja para quien ya tiene `owned`. Todo 0 = la caja ya no te da nada.
 *  Cajas de rareza garantizada: si de una rareza ya no te falta ninguna, su parte se reparte entre las demás de la caja.
 *  Caja aleatoria: siempre las probabilidades fijas (las rarezas completas salen igual, pero devuelven la mitad). */
export function shopOdds(box: ShopBox, owned: readonly string[]): Record<KlausRarity, number> {
  const out: Record<KlausRarity, number> = { common: 0, rare: 0, epic: 0, legendary: 0, mythic: 0 };
  if (!shopAvailable(box, owned)) return out;
  const live = RARITY_ORDER.filter((r) => (box.tiers[r] ?? 0) > 0 && (box.reveal || missing(owned, r).length > 0));
  const total = live.reduce((m, r) => m + box.tiers[r]!, 0);
  if (total > 0) for (const r of live) out[r] = box.tiers[r]! / total;
  return out;
}
/** Rarezas de la caja que ya tienes completas (en la Caja aleatoria, las que devolverían la mitad). */
export const shopComplete = (box: ShopBox, owned: readonly string[]): KlausRarity[] => RARITY_ORDER.filter((r) => (box.tiers[r] ?? 0) > 0 && missing(owned, r).length === 0);
/** ¿Esta caja aún te puede dar algún Klaus? (Si no, no se vende: nunca se cobra una caja vacía.) */
export const shopAvailable = (box: ShopBox, owned: readonly string[]) => RARITY_ORDER.some((r) => (box.tiers[r] ?? 0) > 0 && missing(owned, r).length > 0);

/** Tirada en dos pasos con dos números en [0,1): primero la rareza (según shopOdds) y luego un Klaus de esa rareza que no tengas.
 *  `skin: null` solo en la Caja aleatoria, cuando sale una rareza que ya tienes completa. null si la caja no te puede dar nada. */
export function rollShopBox(box: ShopBox, owned: readonly string[], rRarity: number, rSkin: number): { rarity: KlausRarity; skin: KlausSkinDef | null } | null {
  const odds = shopOdds(box, owned);
  let x = Math.min(Math.max(rRarity, 0), 1 - 1e-12), rarity: KlausRarity | null = null;
  for (const r of RARITY_ORDER) { if (odds[r] <= 0) continue; rarity = r; x -= odds[r]; if (x < 0) break; }
  if (!rarity) return null;
  const pool = missing(owned, rarity);
  return { rarity, skin: pool[Math.min(pool.length - 1, Math.floor(Math.min(Math.max(rSkin, 0), 1 - 1e-12) * pool.length))] ?? null };
}

/** Peldaños que va subiendo la Caja aleatoria al abrirse: desde la rareza más baja que podía salir hasta la que salió. */
export function revealSteps(box: ShopBox, rarity: KlausRarity): KlausRarity[] {
  const steps = RARITY_ORDER.filter((r) => (box.tiers[r] ?? 0) > 0);
  const end = steps.indexOf(rarity);
  return end < 0 ? [rarity] : steps.slice(0, end + 1);
}

/** Monedero: lo ganado (puntos de cada semana, guardados aunque los eventos viejos caduquen) menos lo gastado. */
export interface ShopWallet { credited: Record<string, number>; spent: number }
export const walletEarned = (w: ShopWallet | undefined) => (w ? Object.values(w.credited).reduce((m, n) => m + (Number.isFinite(n) && n > 0 ? n : 0), 0) : 0);
export const walletBalance = (w: ShopWallet | undefined) => Math.max(0, walletEarned(w) - (w?.spent ?? 0));

/** Lo que el cliente recibe de la tienda. */
export interface ShopView {
  balance: number; earned: number; spent: number;
  boxes: { id: ShopBoxId; price: number; available: boolean; odds: Record<KlausRarity, number>; complete: KlausRarity[] }[];
  /** `skin: ''` = Caja aleatoria con una rareza que ya tenías completa (`cost` ya descuenta lo devuelto). */
  history: { at: number; box: ShopBoxId; cost: number; skin: string; rarity?: KlausRarity }[];
}
/** Resultado de una compra: la skin (ya es tuya; null si salió una rareza completa) y la tienda actualizada. */
export interface ShopBuyResult { skin: string | null; rarity: KlausRarity; refund: number; box: ShopBoxId; shop: ShopView }

