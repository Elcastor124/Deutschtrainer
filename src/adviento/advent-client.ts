// Cliente del Adventskalender: estado, abrir puertas y el regalo de Nikolaus (/regalo/CODIGO). Lo decide el servidor.
import type { AdventReward } from '../../shared/advent.ts';
import { playRequest } from '../play-client.ts';
import { store } from '../util.ts';

export interface AdventState {
  season: number; open: boolean; today: number; logged: boolean; opened: number[];
  gift: { code: string; status: 'open' | 'pending' | 'activated'; friend: string | null } | null;
  received: { from: string | null; status: 'open' | 'pending' | 'activated'; days: number } | null;
  /** `gold`: cuántas de las `boxes` son doradas (se abren primero en /klaus). */
  boxes: number; gold: number; plusUntil: number | null;
}
export interface AdventOpened extends AdventState { day: number; reward: AdventReward; granted: boolean; word: string }

export const adventState = () => playRequest<AdventState>('/api/advent/state');
export const adventOpen = (day: number) => playRequest<AdventOpened>('/api/advent/open', { day });

/** Puertas que un invitado (sin cuenta) ha mirado en este navegador: solo la palabra, sin premios. */
const GUEST = 'dt:advent-opened';
export const guestOpened = (): number[] => { try { const v = JSON.parse(store.get(GUEST) ?? '[]'); return Array.isArray(v) ? v.filter((n) => Number.isInteger(n) && n >= 1 && n <= 24) : []; } catch { return []; } };
export const guestOpen = (day: number): number[] => { const next = [...new Set([...guestOpened(), day])]; store.set(GUEST, JSON.stringify(next)); return next; };

const PENDING = 'dt:gift-code';
export const pendingGift = () => store.get(PENDING);
export const setPendingGift = (code: string) => store.set(PENDING, code.toUpperCase());
/** Tras crear la cuenta: usa el regalo guardado al abrir /regalo/CODIGO. Nunca rompe el registro si falla. */
export async function claimPendingGift(): Promise<{ claimed: boolean; error: string | null }> {
  const code = pendingGift(); if (!code) return { claimed: false, error: null };
  store.del(PENDING);
  try { await playRequest('/api/advent/gift/claim', { code }); return { claimed: true, error: null }; }
  catch (e) { return { claimed: false, error: (e as Error).message }; }
}
