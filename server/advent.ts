// Adventskalender: qué puertas ha abierto cada cuenta y los enlaces-regalo del día de Nikolaus. Lo decide el servidor.
//  - Una puerta se abre una vez por cuenta y temporada; solo si su día ya ha llegado (las atrasadas valen hasta el 6 de enero).
//  - Enlace-regalo (/regalo/CODIGO): lo consigue quien abre la puerta del regalo. Vale para UNA cuenta nueva (≤ 48 h).
//    La semana de Plus NO se da al usar el código: se da cuando el amigo completa su primera actividad real
//    (igual que las invitaciones), para que no salga a cuenta crear cuentas vacías. Entonces quien regaló gana una caja de skin.
//  - Antiabuso: no vale tu propio enlace, un solo regalo por cuenta, máx. 3 altas con regalo por IP y día.
//  - Puertas vueltas a cerrar (ADVENT_RECLOSED, p. ej. 2026: 2, 5, 7 y 9 con caja dorada): NO se borra nada de `claims`.
//    `bonus` guarda en qué puertas ya se cobró la caja; hasta entonces la puerta sale cerrada y se puede abrir una vez más.
//    Es idempotente por construcción (sin migraciones ni banderas): quitar el día de la constante lo deja como estaba.
// Se guarda en DATA_DIR/advent.json (cloud-sync lo sube como el resto de *.json).
import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ADVENT, ADVENT_GIFT_IP_PER_DAY, ADVENT_GIFT_WINDOW_MS, ADVENT_RECLOSED, type AdventReward } from '../shared/advent.ts';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export type GiftStatus = 'open' | 'pending' | 'activated';
export interface Gift { code: string; owner: string; season: number; at: number; status: GiftStatus; invitee?: string; claimedAt?: number; activatedAt?: number }
type PerSeason = Record<string, Record<string, number[]>>;
interface Data { version: 1; claims: PerSeason; bonus: PerSeason; gifts: Record<string, Gift>; byInvitee: Record<string, string>; ipDay: Record<string, number> }

export type DoorError = 'closed' | 'day' | 'future' | 'already';
export type GiftError = 'code' | 'self' | 'used' | 'already' | 'old' | 'ip';
const DOOR_MSG: Record<DoorError, string> = {
  closed: 'El calendario de Adviento está cerrado hasta el 1 de diciembre.',
  day: 'Esa puerta no existe.',
  future: 'Esa puerta todavía no se puede abrir. Vuelve ese día.',
  already: 'Ya abriste esa puerta.',
};
const GIFT_MSG: Record<GiftError, string> = {
  code: 'Ese regalo no existe.',
  self: 'No puedes usar tu propio regalo: es para un amigo.',
  used: 'Este regalo ya lo ha usado otra persona.',
  already: 'Tu cuenta ya tiene una invitación o un regalo.',
  old: 'Los regalos solo valen para cuentas nuevas (las primeras 48 horas).',
  ip: 'Demasiadas cuentas nuevas con regalo desde esta conexión hoy. Prueba mañana.',
};

export class Advent {
  data: Data = { version: 1, claims: {}, bonus: {}, gifts: {}, byInvitee: {}, ipDay: {} };
  /** Puertas vueltas a cerrar en cada temporada (por defecto, las de shared/advent.ts; los tests pasan las suyas). */
  readonly reclosed: Readonly<Record<number, readonly number[]>>;
  readonly file: string | null;
  now: () => number;
  #timer: ReturnType<typeof setTimeout> | null = null;
  constructor(opts: { dataDir?: string; now?: () => number; reclosed?: Readonly<Record<number, readonly number[]>> } = {}) {
    this.now = opts.now ?? Date.now;
    this.reclosed = opts.reclosed ?? ADVENT_RECLOSED;
    this.file = opts.dataDir ? join(opts.dataDir, 'advent.json') : null;
    if (this.file && existsSync(this.file)) {
      try {
        const raw = JSON.parse(readFileSync(this.file, 'utf8'));
        if (raw?.version === 1) this.data = { version: 1, claims: raw.claims ?? {}, bonus: raw.bonus ?? {}, gifts: raw.gifts ?? {}, byInvitee: raw.byInvitee ?? {}, ipDay: raw.ipDay ?? {} };
      } catch (e) { console.error('[advent] no se pudo leer advent.json; se empieza vacío:', (e as Error).message); }
    }
  }

  /** ¿Esta puerta se volvió a cerrar y la cuenta aún no ha cobrado su caja? Entonces sale cerrada aunque ya la abriera. */
  #shut(accountId: string, season: number, day: number): boolean {
    return (this.reclosed[season] ?? []).includes(day) && !(this.data.bonus[accountId]?.[season] ?? []).includes(day);
  }
  /** Puertas abiertas por la cuenta en esa temporada (orden de apertura), sin las vueltas a cerrar que aún esperan. */
  opened(accountId: string, season: number): number[] {
    return (this.data.claims[accountId]?.[season] ?? []).filter((d) => !this.#shut(accountId, season, d));
  }

  /** Abre una puerta. `today` = última puerta disponible (0 = calendario cerrado). Devuelve el premio a entregar. */
  open(accountId: string, season: number, day: unknown, today: number): { ok: true; day: number; reward: AdventReward } | { ok: false; code: DoorError; error: string } {
    const no = (c: DoorError) => ({ ok: false as const, code: c, error: DOOR_MSG[c] });
    if (today < 1) return no('closed');
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > ADVENT.length) return no('day');
    if (day > today) return no('future');
    const mine = ((this.data.claims[accountId] ??= {})[season] ??= []);
    if (this.#shut(accountId, season, day)) {
      ((this.data.bonus[accountId] ??= {})[season] ??= []).push(day);
      if (!mine.includes(day)) mine.push(day);
      this.#save();
      return { ok: true, day, reward: ADVENT[day - 1].reward };
    }
    if (mine.includes(day)) return no('already');
    mine.push(day); this.#save();
    return { ok: true, day, reward: ADVENT[day - 1].reward };
  }

  /** Enlace-regalo de la cuenta en esa temporada (se crea al abrir la puerta del regalo). */
  giftOf(owner: string, season: number, create = false): Gift | null {
    const found = Object.values(this.data.gifts).find((g) => g.owner === owner && g.season === season);
    if (found || !create) return found ?? null;
    let code = '';
    do { code = Array.from({ length: 7 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''); } while (this.data.gifts[code]);
    const gift: Gift = { code, owner, season, at: this.now(), status: 'open' };
    this.data.gifts[code] = gift; this.#save();
    return gift;
  }
  static clean(code: unknown): string { return typeof code === 'string' ? code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : ''; }
  gift(code: unknown): Gift | null { return this.data.gifts[Advent.clean(code)] ?? null; }
  /** Regalo que esta cuenta ha recibido (pendiente o ya activado). */
  receivedBy(inviteeId: string): Gift | null { const c = this.data.byInvitee[inviteeId]; return c ? this.data.gifts[c] ?? null : null; }

  /** El amigo usa el regalo. `hasReferral`: su cuenta ya entró con un código de invitación (no se acumulan). */
  claimGift(invitee: { id: string; createdAt: number }, rawCode: unknown, ipKey: string, day: string, hasReferral: boolean): { ok: true; gift: Gift } | { ok: false; code: GiftError; error: string } {
    const no = (c: GiftError) => ({ ok: false as const, code: c, error: GIFT_MSG[c] });
    const gift = this.gift(rawCode);
    if (!gift) return no('code');
    if (gift.owner === invitee.id) return no('self');
    if (hasReferral || this.data.byInvitee[invitee.id]) return no('already');
    if (gift.status !== 'open') return no('used');
    if (this.now() - invitee.createdAt > ADVENT_GIFT_WINDOW_MS) return no('old');
    const k = `${day}|${ipKey}`;
    if ((this.data.ipDay[k] ?? 0) >= ADVENT_GIFT_IP_PER_DAY) return no('ip');
    this.data.ipDay[k] = (this.data.ipDay[k] ?? 0) + 1;
    for (const key of Object.keys(this.data.ipDay)) if (!key.startsWith(day)) delete this.data.ipDay[key];
    gift.status = 'pending'; gift.invitee = invitee.id; gift.claimedAt = this.now();
    this.data.byInvitee[invitee.id] = gift.code; this.#save();
    return { ok: true, gift };
  }

  /** Primera actividad real del amigo: el regalo se activa (una sola vez). */
  activate(inviteeId: string): Gift | null {
    const gift = this.receivedBy(inviteeId);
    if (!gift || gift.status !== 'pending') return null;
    gift.status = 'activated'; gift.activatedAt = this.now(); this.#save();
    return gift;
  }

  /** Al borrar una cuenta: fuera sus puertas; su regalo recibido vuelve a quedar libre; el que creó se borra si nadie lo usó. */
  forget(id: string) {
    delete this.data.claims[id]; delete this.data.bonus[id];
    const got = this.receivedBy(id);
    if (got && got.status === 'pending') { got.status = 'open'; delete got.invitee; delete got.claimedAt; }
    delete this.data.byInvitee[id];
    for (const [c, g] of Object.entries(this.data.gifts)) if (g.owner === id && g.status === 'open') delete this.data.gifts[c];
    this.#save();
  }

  #save() { if (!this.file || this.#timer) return; this.#timer = setTimeout(() => { this.#timer = null; this.flush(); }, 300); this.#timer.unref?.(); }
  flush() {
    if (!this.file) return; if (this.#timer) { clearTimeout(this.#timer); this.#timer = null; }
    mkdirSync(join(this.file, '..'), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`; writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 }); renameSync(tmp, this.file);
  }
}
