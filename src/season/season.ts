// Modo Navidad (skin de temporada de toda la web). Un único atributo en <html>: data-dt-season="xmas".
// Se enciende solo del 1 de diciembre al 6 de enero; el alumno puede apagarlo (se recuerda en su navegador).
// QA: ?navidad=1 lo fuerza fuera de fechas (solo esa pestaña), ?navidad=0 lo apaga.
import { useSyncExternalStore } from 'react';
import { XMAS_ENABLED } from '../../shared/season-config.ts';

const OFF_KEY = 'dt:season-off';
const FORCE_KEY = 'dt:season-force';
export const SEASON_EVENT = 'dt:season-change';
/** Pide una pasada del trineo (botón de la barra, pruebas, ?trineo=1). */
export const SLEIGH_EVENT = 'dt:sleigh';

declare global { interface Window { __dtSeasonHat?: boolean } }

/** Ventana navideña: 1 dic – 6 ene (Reyes), en la hora local del alumno. */
export function inSeasonWindow(date = new Date()): boolean {
  const month = date.getMonth(), day = date.getDate();
  return month === 11 || (month === 0 && day <= 6);
}

const get = (s: Storage | undefined, k: string) => { try { return s?.getItem(k) ?? null; } catch { return null; } };
const put = (s: Storage | undefined, k: string, v: string | null) => { try { if (v === null) s?.removeItem(k); else s?.setItem(k, v); } catch { /* sin almacenamiento: vale para esta pestaña */ } };
let volatile: boolean | undefined;

export function readSeasonOn(): boolean {
  if (typeof window === 'undefined' || !XMAS_ENABLED) return false;
  if (volatile !== undefined) return volatile;
  if (get(window.sessionStorage, FORCE_KEY) === '1') return true;
  if (get(window.localStorage, OFF_KEY) === '1') return false;
  return inSeasonWindow();
}

function syncRoot() {
  if (typeof document === 'undefined') return;
  const on = readSeasonOn();
  if (on) document.documentElement.dataset.dtSeason = 'xmas'; else delete document.documentElement.dataset.dtSeason;
  window.__dtSeasonHat = on; // lo lee el motor Canvas de Klaus (public/klaus/klaus-renderer.js)
}

export function setSeasonOn(on: boolean): void {
  if (typeof window === 'undefined') return;
  put(window.localStorage, OFF_KEY, on ? null : '1');
  put(window.sessionStorage, FORCE_KEY, on && !inSeasonWindow() ? '1' : null);
  volatile = readStored() === on ? undefined : on;
  syncRoot();
  window.dispatchEvent(new Event(SEASON_EVENT));
}
function readStored(): boolean { const v = volatile; volatile = undefined; const r = readSeasonOn(); volatile = v; return r; }

/** Se llama una vez al arrancar (main.tsx): aplica ?navidad= y pinta el atributo. */
export function bootSeason(): void {
  if (typeof window === 'undefined') return;
  const q = new URLSearchParams(location.search).get('navidad');
  if (q === '1') { put(window.sessionStorage, FORCE_KEY, '1'); put(window.localStorage, OFF_KEY, null); }
  else if (q === '0') { put(window.sessionStorage, FORCE_KEY, null); put(window.localStorage, OFF_KEY, '1'); }
  syncRoot();
}

function subscribe(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => { if (e.key === OFF_KEY || e.key === null) { volatile = undefined; syncRoot(); listener(); } };
  window.addEventListener(SEASON_EVENT, listener);
  window.addEventListener('storage', onStorage);
  return () => { window.removeEventListener(SEASON_EVENT, listener); window.removeEventListener('storage', onStorage); };
}
const serverOff = () => false;
export function useSeasonOn(): boolean { return useSyncExternalStore(subscribe, readSeasonOn, serverOff); }

/**
 * Qué se permite en cada pantalla. Regla de Klaus: nunca tapar ni distraer de una respuesta.
 *  - full: nieve, guirnalda, trineo.
 *  - quiet: solo el gorro de Klaus y una nevada muy ligera (práctica, juegos en curso, exámenes, escribir/hablar, formularios).
 *  - none: nada de ambiente (Teacher OS y pantallas de proyección del profesor).
 */
export type SeasonMode = 'full' | 'quiet' | 'none';
export function seasonMode(path: string, search = ''): SeasonMode {
  if (/^\/(teacher|profesor)(\/|$)/.test(path) || /^\/t\//.test(path)) return 'none';
  if (/^\/(p|j)\//.test(path) || /^\/practi[cz]a/.test(path) || /^\/(boxeo|escribir|hablar|mision|unterricht)(\/|$)/.test(path)
    || /^\/examenes\/.+/.test(path) || /^\/road-to-b1\/.+/.test(path) || /^\/libre\/jugar/.test(path) || /^\/tema\/1\/taller/.test(path)
    || /^\/teoria\//.test(path) || /^\/(entrar|registro|cuenta|tablon|plus|invitar|regalo)(\/|$)/.test(path) || (path === '/' && new URLSearchParams(search).has('sala')) || /[?&]code=/.test(search)) return 'quiet';
  return 'full';
}

/** Rótulos que remolca el trineo (alemán real de estas fechas). */
export const SLEIGH_BANNERS = ['FROHE WEIHNACHTEN', 'FROHES FEST', 'HO HO HO · MIAU', 'GUTEN RUTSCH', 'SCHÖNE FEIERTAGE'] as const;
