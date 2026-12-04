// Capa de ambiente del modo Navidad: nevada, guirnalda de luces y el trineo de Klaus.
// Es decoración: pointer-events: none, aria-hidden, y se apaga con «Efectos: no» o movimiento reducido del sistema.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useEffectsEnabled } from '../brand/effects.ts';
import { SEASON_EVENT, SLEIGH_BANNERS, SLEIGH_EVENT, seasonMode, useSeasonOn, type SeasonMode } from './season.ts';
import { Sleigh } from './Sleigh.tsx';
import { Advent } from './Advent.tsx';
import './season.css';

interface Flake { x: number; y: number; r: number; vy: number; sway: number; phase: number; a: number; star: boolean }
interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string }

/** Superficies donde se posa la nieve: las tarjetas de la portada; cualquier otra se apunta con data-xm-cap. */
const CAPPED = '.dt-card, [data-xm-cap]';

const css = (name: string, fallback: string) => {
  try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback; } catch { return fallback; }
};

/** Nieve + estela del trineo en un solo lienzo; el trineo es un SVG que este bucle mueve por el cielo. */
function Sky({ mode }: { mode: SeasonMode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sleighRef = useRef<HTMLDivElement>(null);
  const [banner, setBanner] = useState<string>(SLEIGH_BANNERS[0]);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    const canvas = canvasRef.current, sleigh = sleighRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !sleigh) return;
    const snow = css('--dt-snow', '#F6F3EC'), gold = css('--dt-gold', '#E9B949'), red = css('--dt-red', '#FF3832');
    let w = 0, h = 0, dpr = 1, raf = 0, last = performance.now(), wind = 0, dead = false;
    let flakes: Flake[] = [];
    let capped: HTMLElement[] = [], capTick = 0, navH = 0;
    const sparks: Spark[] = [];
    const flight = { on: false, start: 0, dur: 10500, top: 0, arc: 0, scale: 1, width: 0, flights: 0, freeze: null as number | null };
    let nextFlight = performance.now() + 7000;

    const spawn = (anywhere: boolean): Flake => {
      const depth = Math.random();
      return {
        x: Math.random() * w, y: anywhere ? Math.random() * h : -8, r: 0.7 + depth * depth * 2.6, vy: 16 + depth * 46,
        sway: 6 + Math.random() * 18, phase: Math.random() * 6.28, a: 0.22 + depth * 0.6, star: depth > 0.93,
      };
    };
    const target = () => Math.round(Math.min(150, Math.max(26, (w * h) / 13000)) * (modeRef.current === 'quiet' ? 0.3 : 1));
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      const n = target();
      flakes = Array.from({ length: n }, (_, i) => flakes[i] ?? spawn(true));
    };
    resize();

    const launch = () => {
      if (flight.on || modeRef.current !== 'full' || document.hidden) return;
      flight.on = true; flight.start = performance.now(); flight.flights++;
      flight.width = Math.min(640, Math.max(300, w * 0.5));
      flight.scale = flight.width / 620;
      flight.top = h * (0.13 + Math.random() * 0.2);
      flight.arc = h * (0.05 + Math.random() * 0.07);
      flight.dur = Math.max(7500, Math.min(12500, 6500 + w * 3.2));
      setBanner(SLEIGH_BANNERS[(flight.flights - 1) % SLEIGH_BANNERS.length]);
      sleigh.style.width = `${flight.width}px`;
      sleigh.dataset.xmFlying = 'true';
    };

    const frame = (now: number) => {
      if (dead) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;
      const t = now / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      wind *= 1 - dt * 0.6;

      // Trineo: arco suave de izquierda a derecha, morro arriba al subir y abajo al bajar.
      if (flight.on && modeRef.current !== 'full') { flight.on = false; sleigh.dataset.xmFlying = 'false'; sparks.length = 0; } // al entrar en una pantalla tranquila, fuera
      if (flight.on) {
        const p = flight.freeze ?? (now - flight.start) / flight.dur;
        if (p >= 1) { flight.on = false; sleigh.dataset.xmFlying = 'false'; nextFlight = now + 70000 + Math.random() * 50000; }
        else {
          const fw = flight.width, fh = fw * (180 / 620);
          const x = -fw * 1.05 + p * (w + fw * 1.15);
          const y = flight.top - Math.sin(p * Math.PI) * flight.arc + Math.sin(t * 2.3) * 5;
          const rot = -Math.cos(p * Math.PI) * 7 - 4;
          sleigh.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`;
          wind = Math.max(wind, 60);
          // Estela: chispas desde los patines y, más finas, desde la banderola.
          const rx = x + fw * 0.3, ry = y + fh * 0.88;
          for (let i = 0; i < 2; i++) {
            if (sparks.length > 220) break;
            const c = Math.random();
            sparks.push({
              x: rx + (Math.random() - 0.5) * fw * 0.22, y: ry + (Math.random() - 0.5) * 10, vx: -50 - Math.random() * 70, vy: -10 + Math.random() * 46,
              life: 0, max: 0.9 + Math.random() * 1.1, size: (1.6 + Math.random() * 3.2) * Math.max(0.7, flight.scale), color: c < 0.62 ? gold : c < 0.9 ? snow : red,
            });
          }
        }
      } else if (now > nextFlight) launch();

      // Nieve
      ctx.fillStyle = snow; ctx.strokeStyle = snow; ctx.lineCap = 'round';
      const want = target();
      if (flakes.length > want) flakes.length = want;
      while (flakes.length < want) flakes.push(spawn(false));
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.x += (Math.sin(t * 0.7 + f.phase) * f.sway + wind * (0.35 + f.r * 0.25)) * dt;
        if (f.y > h + 8) { Object.assign(f, spawn(false)); }
        if (f.x > w + 8) f.x = -8; else if (f.x < -8) f.x = w + 8;
        ctx.globalAlpha = f.a;
        if (f.star) {
          const s = f.r * 1.9, rot = t * 0.5 + f.phase;
          ctx.lineWidth = 0.9; ctx.beginPath();
          for (let k = 0; k < 3; k++) { const a = rot + (k * Math.PI) / 3; ctx.moveTo(f.x - Math.cos(a) * s, f.y - Math.sin(a) * s); ctx.lineTo(f.x + Math.cos(a) * s, f.y + Math.sin(a) * s); }
          ctx.stroke();
        } else { ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.2832); ctx.fill(); }
      }

      // Nieve posada: montoncitos sobre el borde superior de las tarjetas visibles (se recalcula cada fotograma: sigue al scroll).
      if (modeRef.current === 'full') {
        ctx.globalAlpha = 0.96; ctx.fillStyle = snow;
        if (++capTick % 45 === 1) { navH = parseFloat(css('--dt-nav-height', '0')) || 0; capped = [...document.querySelectorAll<HTMLElement>(CAPPED)]; }
        capped.forEach((el, n) => {
          const r = el.getBoundingClientRect();
          if (r.bottom < 0 || r.top > h || r.top < navH + 6 || r.width < 140) return;
          const x0 = r.left + 16, x1 = r.right - 16, y = r.top + 1.5, span = x1 - x0, bumps = Math.max(3, Math.round(span / 46));
          ctx.beginPath(); ctx.moveTo(x0, y);
          for (let b = 0; b < bumps; b++) {
            const bx0 = x0 + (span * b) / bumps, bx1 = x0 + (span * (b + 1)) / bumps;
            const lift = 5 + ((Math.sin((b + 1) * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1 * 6; // altura fija por bulto
            ctx.quadraticCurveTo((bx0 + bx1) / 2, y - lift * 2, bx1, y - (b === bumps - 1 ? 0 : 1.5));
          }
          ctx.lineTo(x1 + 2, y + 2.5); ctx.quadraticCurveTo(x1, y + 5, x1 - 6, y + 3.5); ctx.lineTo(x0 + 6, y + 3.5); ctx.quadraticCurveTo(x0, y + 5, x0 - 2, y + 2.5);
          ctx.closePath(); ctx.fill();
        });
      }

      // Chispas (estrellas de cuatro puntas que caen y se apagan)
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt;
        if (s.life >= s.max) { sparks.splice(i, 1); continue; }
        s.vy += 46 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 1 - dt * 0.8;
        const k = 1 - s.life / s.max, size = s.size * (0.4 + k * 0.6) * (0.75 + 0.25 * Math.sin(t * 18 + i));
        ctx.globalAlpha = k * 0.95; ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - size); ctx.quadraticCurveTo(s.x, s.y, s.x + size, s.y); ctx.quadraticCurveTo(s.x, s.y, s.x, s.y + size);
        ctx.quadraticCurveTo(s.x, s.y, s.x - size, s.y); ctx.quadraticCurveTo(s.x, s.y, s.x, s.y - size);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(frame);

    // Pruebas: new CustomEvent('dt:sleigh', { detail: { freeze: 0.5 } }) deja el trineo quieto en ese punto del vuelo.
    const onSleigh = (e: Event) => {
      const freeze = (e as CustomEvent<{ freeze?: number } | null>).detail?.freeze;
      flight.freeze = typeof freeze === 'number' ? freeze : null;
      if (flight.freeze !== null) flight.on = false;
      launch();
    };
    if (new URLSearchParams(location.search).has('trineo')) nextFlight = performance.now() + 900;
    addEventListener('resize', resize);
    addEventListener(SLEIGH_EVENT, onSleigh);
    return () => {
      dead = true; cancelAnimationFrame(raf);
      removeEventListener('resize', resize); removeEventListener(SLEIGH_EVENT, onSleigh);
    };
  }, []);

  return <>
    <canvas ref={canvasRef} className="xm-snow" data-xm-snow="" />
    <Sleigh ref={sleighRef} banner={banner} />
  </>;
}

const BULBS = ['red', 'gold', 'pine', 'snow'] as const;
/** Guirnalda de luces colgada bajo la barra de navegación: catenarias con bombillas que parpadean por turnos. */
function Garland() {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth));
  useEffect(() => {
    const on = () => setWidth(document.documentElement.clientWidth);
    on();
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);
  const { wire, bulbs, knots } = useMemo(() => {
    const swags = Math.max(3, Math.round(width / 176)), sw = width / swags;
    let wire = `M0 3`;
    const bulbs: { x: number; y: number; rot: number; tone: (typeof BULBS)[number]; i: number }[] = [];
    const knots: number[] = [];
    let n = 0;
    for (let s = 0; s < swags; s++) {
      const x0 = s * sw, x1 = x0 + sw, sag = s % 2 ? 13 : 18, cx = x0 + sw / 2, cy = 3 + sag * 2;
      wire += ` Q${cx.toFixed(1)} ${cy} ${x1.toFixed(1)} 3`;
      if (s) knots.push(x0);
      for (const t of [0.16, 0.33, 0.5, 0.67, 0.84]) {
        const u = 1 - t, x = u * u * x0 + 2 * u * t * cx + t * t * x1, y = u * u * 3 + 2 * u * t * cy + t * t * 3;
        const slope = (2 * u * (cy - 3) + 2 * t * (3 - cy)) / sw; // dy/dx aproximado
        bulbs.push({ x, y, rot: Math.atan(slope) * 57.3, tone: BULBS[n % BULBS.length], i: n++ });
      }
    }
    return { wire, bulbs, knots };
  }, [width]);
  return (
    <svg className="xm-garland" data-xm-garland="" width={width} height="64" viewBox={`0 0 ${width} 64`} focusable="false">
      <path d={wire} fill="none" stroke="var(--dt-pine-deep)" strokeWidth="3.4" strokeLinecap="round" />
      <path d={wire} fill="none" stroke="var(--dt-pine)" strokeWidth="1.1" strokeLinecap="round" strokeDasharray="5 6" />
      {knots.map((x) => (
        <g key={x} transform={`translate(${x.toFixed(1)} 4)`}>
          <path d="M0 0C-9 -6 -13 4 -2 4M0 0C9 -6 13 4 2 4M-1 3L-5 13M1 3L5 13" fill="none" stroke="var(--dt-xmas-red)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <circle r="2.4" fill="var(--dt-gold)" />
        </g>
      ))}
      {bulbs.map((b) => (
        <g key={b.i} className="xm-bulb" data-tone={b.tone} transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.rot.toFixed(1)})`} style={{ '--xm-i': b.i % 8 } as CSSProperties}>
          <circle className="xm-bulb-glow" cy="9" r="12" />
          <rect x="-2" y="0" width="4" height="3.4" rx="1" fill="var(--dt-steel-xm, var(--steel))" />
          <path className="xm-bulb-glass" d="M0 3C3.6 3 4.6 7 4 10.4C3.5 13.4 1.6 15.4 0 15.4C-1.6 15.4 -3.5 13.4 -4 10.4C-4.6 7 -3.6 3 0 3Z" />
          <path d="M-1.6 6.2C-2.4 7.6 -2.5 9.4 -2.1 10.8" fill="none" stroke="var(--dt-snow)" strokeWidth=".8" strokeLinecap="round" opacity=".7" />
        </g>
      ))}
    </svg>
  );
}

export function SeasonLayer({ path, search }: { path: string; search: string }) {
  const on = useSeasonOn();
  const effects = useEffectsEnabled();
  const mode = seasonMode(path, search);
  // Al encender el modo a mano, el trineo sale a saludar.
  useEffect(() => {
    let was = on;
    const change = () => { const now = document.documentElement.dataset.dtSeason === 'xmas'; if (now && !was) setTimeout(() => dispatchEvent(new Event(SLEIGH_EVENT)), 500); was = now; };
    addEventListener(SEASON_EVENT, change);
    return () => removeEventListener(SEASON_EVENT, change);
  }, [on]);
  if (!on || mode === 'none') return null;
  return <>
    {/* La guirnalda vive en el documento (no fija): se va con el scroll y nunca queda encima del contenido. */}
    {mode === 'full' && <div className="xm-garland-wrap" data-xm-effects={effects ? 'on' : 'off'} aria-hidden="true"><Garland /></div>}
    <div className="xm-layer" data-xm-layer="" data-xm-mode={mode} data-xm-effects={effects ? 'on' : 'off'} aria-hidden="true">
      {effects && <Sky mode={mode} />}
    </div>
    {mode === 'full' && <Advent path={path} />}
  </>;
}
