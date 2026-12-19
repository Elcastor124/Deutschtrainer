// Skin de Klaus de la cuenta conectada. Cada alumno ve solo la suya (se guarda en su cuenta, en el servidor).
import { useEffect, useState } from 'react';
import { KLAUS_DEFAULT, klausSkin, type KlausSkinDef } from '../../shared/klaus-skins.ts';
import { playRequest } from '../play-client.ts';
import type { ShopBoxId, ShopBuyResult, ShopView } from '../../shared/klaus-shop.ts';
import { store, studentSession } from '../util.ts';

/** `gold`: cuántas de las `boxes` son doradas (se abren primero). Al abrir: `skin` y si salió de una dorada (`fromGold`). */
export interface KlausCollection { owned: string[]; equipped: string; boxes: number; gold?: number; skin?: string | null; fromGold?: boolean;
  /** Lootboxes de premio que ya no podían dar nada y se cambiaron por puntos de la tienda en esta petición. */
  converted?: number; convertedPoints?: number }
const KEY = 'dt:klaus-skin';
const EVT = 'dt:klaus-skin';

function set(id: string) { store.set(KEY, id); dispatchEvent(new Event(EVT)); }
export const currentSkinId = () => (studentSession() ? store.get(KEY) ?? KLAUS_DEFAULT : KLAUS_DEFAULT);

export async function loadCollection(): Promise<KlausCollection | null> {
  if (!studentSession()) { set(KLAUS_DEFAULT); return null; }
  try { const c = await playRequest<KlausCollection>('/api/account/klaus'); set(c.equipped); return c; } catch { return null; }
}
export async function openLootbox(): Promise<KlausCollection> { return playRequest<KlausCollection>('/api/account/klaus/open', {}); }
export async function equipSkin(skin: string): Promise<KlausCollection> { const c = await playRequest<KlausCollection>('/api/account/klaus/equip', { skin }); set(c.equipped); return c; }

/** Skin equipada; se actualiza al entrar/salir de la cuenta o al cambiarla. */
export function useKlausSkin(): KlausSkinDef {
  const [id, setId] = useState(currentSkinId);
  useEffect(() => {
    const on = () => setId(currentSkinId());
    const acc = () => { void loadCollection().then(on); };
    addEventListener(EVT, on); addEventListener('dt:account', acc);
    acc();
    return () => { removeEventListener(EVT, on); removeEventListener('dt:account', acc); };
  }, []);
  return klausSkin(id);
}

// ── Tienda de Klaus (cajas con los puntos del ranking) ──
export const loadShop = () => playRequest<ShopView>('/api/account/klaus/shop');
/** Compra una caja. El `nonce` identifica ESTE clic: si la respuesta se pierde por la red, se reintenta una vez con el
 *  mismo id y el servidor devuelve lo mismo sin cobrar otra vez. */
export async function buyShopBox(box: ShopBoxId): Promise<KlausCollection & ShopBuyResult> {
  const nonce = (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  const go = () => playRequest<KlausCollection & ShopBuyResult>('/api/account/klaus/buy', { box, nonce });
  let r: KlausCollection & ShopBuyResult;
  // Reintento con el MISMO id si la respuesta se perdió (red caída o respuesta que no es JSON): si ya se cobró, el servidor
  // devuelve lo mismo sin cobrar otra vez.
  try { r = await go(); } catch (e) {
    if (!(e instanceof TypeError) && !/no ha respondido correctamente/.test((e as Error).message)) throw e;
    r = await go();
  }
  set(r.equipped);
  return r;
}
