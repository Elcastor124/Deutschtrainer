// ═════════ Motor de sensaciones: física de cartas, sacudidas, partículas, sonido, fondo y pantalla CRT ═════════
const $ = (id) => document.getElementById(id);
const game = $('game'), cardsEl = $('cards');
const rmq = matchMedia('(prefers-reduced-motion: reduce)');
let effects = !rmq.matches, soundOn = true, crtOn = true;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const svgUse = (s, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#s-${s}"/></svg>`;
const gr = () => game.getBoundingClientRect();
function box(el) { const r = el.getBoundingClientRect(), g = gr(); return { x: r.left - g.left, y: r.top - g.top, w: r.width, h: r.height, cx: r.left - g.left + r.width / 2, cy: r.top - g.top + r.height / 2 }; }
const vib = (p) => { if (effects && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(p); };

// Muelles escritos como linear(): el golpe entra seco y rebota un par de veces
const SPRING = 'linear(0, .33 6%, .8 13%, 1.13 20%, 1.22 26%, 1.17 33%, 1.02 43%, .95 52%, .95 59%, .99 70%, 1.02 80%, 1)';
const anim = (el, frames, o) => { try { return el.animate(frames, o); } catch { return el.animate(frames, { ...o, easing: 'ease-out' }); } };
/** Espera a que acabe una animación, pero nunca más de lo que dura: con la pestaña oculta `finished` no se resuelve. */
const ended = (an, ms) => Promise.race([an.finished.catch(() => {}), sleep(ms + 60)]);
/** Golpe a un elemento: crece de golpe y vuelve rebotando. */
const punch = (el, s = 1.35, r = 0, ms = 520) => effects && el && anim(el, [{ scale: s, rotate: `${r}deg` }, { scale: 1, rotate: '0deg' }], { duration: ms, easing: SPRING });

// ───────── Sonido sintetizado (sin archivos). Misma familia que src/fx/sound.ts de Deutschtrainer ─────────
const snd = (() => {
  let ac = null, out = null, buf = null, siz = null;
  const boot = () => {
    if (!soundOn && !music.on) return; if (ac) { if (ac.state === 'suspended') ac.resume(); music.start(ac); return; }
    try { ac = new AudioContext(); } catch { return; }
    music.start(ac);
    const c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5; out = ac.createGain(); out.gain.value = 1.2; out.connect(c).connect(ac.destination);
    buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  };
  addEventListener('pointerdown', boot, { capture: true }); addEventListener('keydown', boot, { capture: true });
  const ok = () => ac && soundOn && ac.state !== 'closed';
  const env = (t, v, d, a) => { const g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d); return g; };
  const tone = (f, d, v = .06, { type = 'triangle', to, at = 0, a = .004 } = {}) => { if (!ok()) return; const t = ac.currentTime + at, o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d); o.connect(env(t, v, d, a)).connect(out); o.start(t); o.stop(t + d + .03); };
  const noise = (d, v = .06, { f = 1800, to, q = 1, type = 'bandpass', at = 0, a = .003 } = {}) => { if (!ok()) return; const t = ac.currentTime + at, s = ac.createBufferSource(), b = ac.createBiquadFilter(); s.buffer = buf; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + d); s.connect(b).connect(env(t, v, d, a)).connect(out); s.start(t, Math.random() * .8); s.stop(t + d + .03); };
  const thump = (v = .25, f = 140, to = 42, d = .24, at = 0) => tone(f, d, v, { type: 'sine', to, at, a: .002 });
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28], hz = (n, base = 392) => base * 2 ** (n / 12);
  return {
    wake: boot, tone, noise, thump,
    flick: (i = 0) => { noise(.05, .09, { f: 2400 + i * 120, to: 900, q: .8 }); tone(300 + i * 16, .03, .02, { type: 'square' }); },
    land: () => { thump(.13, 150, 60, .1); noise(.04, .05, { f: 900, q: .7 }); },
    up: (n = 0) => { tone(hz(PENTA[n] ?? 12), .09, .05); noise(.02, .04, { f: 3600, q: 2 }); },
    down: () => { tone(330, .07, .04, { to: 240 }); noise(.02, .03, { f: 2200, q: 2 }); },
    hover: () => noise(.018, .022, { f: 4200, q: 3 }),
    key: () => { noise(.025, .07, { f: 3000, q: 2 }); thump(.07, 180, 90, .06); },
    chip: (i = 0) => { const p = rnd(.94, 1.06); tone(2900 * p, .05, .028, { type: 'square' }); tone(4350 * p, .08, .03, { at: .012 }); noise(.03, .05, { f: 5200, q: 2 }); void i; },
    /** Cada golpe de la cuenta sube una nota: la mano suena a escalera. */
    hit: (n) => { const f = hz(PENTA[Math.min(n, 12)]); tone(f, .2, .11); tone(f * 2, .12, .04, { type: 'sine' }); tone(f * 3.01, .05, .025, { type: 'sine' }); thump(.12, 170, 70, .09); },
    count: (p) => tone(700 + p * 900, .03, .025, { type: 'square' }),
    clash: () => { thump(.5, 170, 30, .55); noise(.34, .2, { f: 2600, to: 200, type: 'lowpass', q: .5 }); tone(98, .5, .09, { type: 'sawtooth', to: 48 }); },
    slam: (v = .3) => { thump(v, 130, 40, .26); noise(.12, v * .3, { f: 1400, to: 300, type: 'lowpass' }); },
    whoosh: (d = .35, v = .08) => noise(d, v, { f: 300, to: 3000, q: 1.1, a: d * .4 }),
    good: () => [0, 4, 7, 12].forEach((n, i) => { tone(hz(n, 523), .24, .07, { at: i * .06 }); tone(hz(n, 1046), .16, .02, { at: i * .06, type: 'square' }); }),
    bad: () => { tone(196, .38, .08, { type: 'sawtooth', to: 92 }); tone(208, .38, .06, { type: 'sawtooth', to: 98 }); noise(.2, .1, { f: 500, type: 'lowpass' }); },
    glitch: () => { for (let i = 0; i < 8; i++) tone(rnd(180, 2100), .03, .04, { type: 'square', at: i * .03 }); noise(.24, .07, { f: 3200, q: .5 }); },
    match: () => { noise(.3, .13, { f: 1600, to: 5200, q: .6, a: .05 }); noise(.5, .05, { f: 900, at: .12, q: .6 }); },
    heart: () => { thump(.3, 88, 40, .17); thump(.2, 78, 36, .15, .17); },
    burn: () => noise(.5, .12, { f: 2400, to: 400, q: .5 }),
    win: () => { [0, 0, 0, 4, 7, 4, 7, 12].forEach((n, i, a) => { tone(hz(n, 523), i === a.length - 1 ? .7 : .15, .08, { at: i * .115 }); tone(hz(n, 261), i === a.length - 1 ? .7 : .12, .05, { at: i * .115, type: 'square' }); }); thump(.3, 120, 40, .3, .8); },
    lose: () => [7, 5, 3, 0].forEach((n, i) => tone(hz(n, 261), .34, .08, { at: i * .19, to: hz(n - 1, 261) })),
    crtOn: () => { thump(.2, 60, 120, .2); tone(15000, .5, .006, { type: 'sine' }); noise(.4, .05, { f: 6000, to: 1200, q: .4 }); },
    crtOff: () => { tone(1400, .3, .05, { type: 'sine', to: 60 }); noise(.14, .06, { f: 4000, to: 500 }); },
    /** El siseo de la mecha, mientras dura. */
    sizzle: (v) => {
      if (!ok()) return; if (!siz) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; s.loop = true; b.type = 'highpass'; b.frequency.value = 3800; g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(); siz = g; }
      siz.gain.setTargetAtTime(v * (.7 + Math.random() * .6), ac.currentTime, .04);
    },
    mute: () => { siz?.gain.setTargetAtTime(0, ac.currentTime, .02); },
  };
})();

// ───────── Música: «Mitternachtsvokabeln», de la casa. Suena bajita y un poco apagada, como al otro lado de una pared ─────────
const music = (() => {
  const VOL = 0.4;                                  // un poquito bajita frente a los efectos del juego
  let ac = null, gain = null, src = null, loading = false, on = true;
  try { on = localStorage.getItem('dd:music') !== '0'; } catch { /* sin almacenamiento: encendida */ }
  const level = () => (on && !document.hidden ? VOL : 0);
  const paint = () => document.querySelectorAll('[data-music]').forEach((b) => { b.textContent = `Música: ${on ? 'sí' : 'no'}`; b.setAttribute('aria-pressed', on); });
  const fade = () => gain?.gain.setTargetAtTime(level(), ac.currentTime, 0.25);
  async function start(ctx) {
    if (!MUSIC || !on || src || loading) return; ac = ctx; loading = true;
    try {
      const data = await (await fetch(MUSIC.src)).arrayBuffer();
      const audio = await new Promise((ok, ko) => ac.decodeAudioData(data, ok, ko));
      // La «pared»: todo lo que no son graves baja unos 3 dB y los agudos un poco más. Muy poquito: se nota, no tapa.
      const wall = ac.createBiquadFilter(); wall.type = 'highshelf'; wall.frequency.value = 300; wall.gain.value = -3.5;
      const air = ac.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 3000; air.gain.value = -2.5;
      gain = ac.createGain(); gain.gain.value = 0;
      // El MP3 trae medio segundo del final por delante y medio del principio por detrás: el bucle va de `pre` a `pre + loop`
      src = ac.createBufferSource(); src.buffer = audio; src.loop = true; src.loopStart = MUSIC.pre; src.loopEnd = MUSIC.pre + MUSIC.loop;
      src.connect(wall).connect(air).connect(gain).connect(ac.destination);
      src.start(0, MUSIC.pre); gain.gain.setTargetAtTime(level(), ac.currentTime, 0.9);          // entra poco a poco
    } catch { /* sin música (sin red o formato no admitido): el juego sigue igual */ } finally { loading = false; }
  }
  document.addEventListener('visibilitychange', fade);                                            // con la pestaña oculta, calla
  return {
    get on() { return on; }, get playing() { return !!src; }, start, paint,
    set(v) { on = v; try { localStorage.setItem('dd:music', v ? '1' : '0'); } catch { /* no se recuerda */ } paint(); if (on) snd.wake(); fade(); },
  };
})();

// ───────── Bucle maestro: un solo requestAnimationFrame para todo ─────────
const loops = new Set(); let lastT = 0, freezeUntil = 0;
/** Parada en seco de unas milésimas: lo que hace que un golpe pese. */
const hitstop = (ms) => { if (effects) freezeUntil = performance.now() + ms; };
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame); const real = Math.min(50, Math.max(0, now - lastT)); lastT = now; if (document.hidden) return;
  const dt = now < freezeUntil ? 0 : real / 1000; for (const f of loops) f(dt, now);
});

// ───────── Sacudida de cámara por «trauma» (crece al cuadrado, se apaga sola) ─────────
let trauma = 0, kickX = 0, kickY = 0;
const shake = (a) => { if (effects) trauma = Math.min(1, trauma + a); };
/** Empujón de cámara en una dirección. */
const shove = (x, y) => { if (effects) { kickX += x; kickY += y; } };
loops.add((dt, now) => {
  if (trauma <= 0 && Math.abs(kickX) + Math.abs(kickY) < .05) { if (game.style.translate) { game.style.translate = ''; game.style.rotate = ''; } return; }
  const p = trauma * trauma, t = now / 1000, n = (k) => Math.sin(t * 47 * k + k * 9) * .6 + Math.sin(t * 83 * k + k * 4) * .4;
  trauma = Math.max(0, trauma - dt * 1.9); kickX *= Math.exp(-dt * 13); kickY *= Math.exp(-dt * 13);
  game.style.translate = `${(p * 15 * n(1) + kickX).toFixed(2)}px ${(p * 13 * n(1.31) + kickY).toFixed(2)}px`; game.style.rotate = `${(p * .9 * n(.83)).toFixed(3)}deg`;
});

// ───────── Física de cartas: muelles con inercia, se inclinan según su velocidad ─────────
const bodies = new Set(); const phys = { float: 0, floatTo: 0 }; const view = { W: game.clientWidth, H: game.clientHeight };
addEventListener('resize', () => { view.W = game.clientWidth; view.H = game.clientHeight; for (const b of bodies) b.w = b.el.offsetWidth; });
function body(el) {
  const b = { el, w: el.offsetWidth, in: el.querySelector('.card-in'), sh: el.querySelector('.card-sh'), x: 0, y: 0, r: 0, s: 1, f: 0, h: 0, rx: 0, ry: 0, vx: 0, vy: 0, vr: 0, vs: 0, vf: 0, vh: 0, t: { x: 0, y: 0, r: 0, s: 1, f: 0, h: 0 }, tx: 0, ty: 0, k: 1, i: bodies.size, idle: 0, hov: 0, free: 0, seed: Math.random() * 9 };
  bodies.add(b); return b;
}
const aim = (b, t) => Object.assign(b.t, t);
const jump = (b, t) => { aim(b, t); for (const k in t) b[k] = t[k]; b.vx = b.vy = b.vr = b.vs = b.vf = b.vh = 0; };
/** Golpe a una carta: salta, gira un poco y vuelve a su sitio. */
const kick = (b, p = 1) => { if (!effects) return; b.vs += 5.5 * p; b.vy -= 420 * p; b.vr += pick([-1, 1]) * rnd(120, 210) * p; b.vh += 5 * p; };
/** Lanzamiento libre con gravedad: la carta ya no vuelve. */
const toss = (b, vx, vy, vr) => { b.free = 1; b.vx = vx; b.vy = vy; b.vr = vr; };
const spring = (b, v, x, k, d, dt) => { b[v] += ((b.t[x] - b[x]) * k - b[v] * d) * dt; b[x] += b[v] * dt; };
loops.add((dt, now) => {
  const t = now / 1000, { W, H } = view, n = dt > .012 ? 3 : 2, h = dt / n;
  phys.float += (phys.floatTo - phys.float) * Math.min(1, dt * 5);
  for (const b of bodies) {
    if (!effects && !b.free) { for (const k in b.t) b[k] = b.t[k]; } else for (let i = 0; i < n; i++) {
      if (b.free) { b.vy += 2600 * h; b.x += b.vx * h; b.y += b.vy * h; b.r += b.vr * h; continue; }
      const k = 235 * b.k, d = 20.5 * Math.sqrt(b.k);
      spring(b, 'vx', 'x', k, d, h); spring(b, 'vy', 'y', k, d, h); spring(b, 'vr', 'r', 190, 13, h); spring(b, 'vs', 's', 420, 19, h); spring(b, 'vf', 'f', 120, 17, h); spring(b, 'vh', 'h', 260, 22, h);
    }
    if (b.free && (b.y > H + 320 || b.x < -400 || b.x > W + 400)) { b.el.remove(); bodies.delete(b); continue; }
    const e = Math.min(1, dt * 16); b.rx += (b.tx - b.rx) * e; b.ry += (b.ty - b.ry) * e;
    const on = effects ? b.idle : 0, fl = phys.float * (b.free ? 0 : 1), lean = b.free ? 0 : clamp(b.vx * .016, -26, 26);
    const by = on * Math.sin(t * 1.7 + b.seed) * 2.2 - fl * (46 + 26 * Math.sin(b.seed * 3)) + fl * Math.sin(t * 2.2 + b.seed) * 12, br = on * Math.sin(t * 1.15 + b.seed * 2) * .7 + fl * Math.sin(t * 1.4 + b.seed * 2) * 13;
    b.el.style.transform = `translate3d(${b.x.toFixed(2)}px,${(b.y + by).toFixed(2)}px,0) rotate(${(b.r + lean + br).toFixed(2)}deg) scale(${Math.max(.02, b.s).toFixed(3)})`;
    b.in.style.transform = `rotateX(${b.rx.toFixed(1)}deg) rotateY(${(b.ry + b.f).toFixed(1)}deg)`;
    // La sombra se separa de la carta según la altura y su sitio en la mesa
    const lift = Math.max(0, b.h) + fl * .9, w = b.w || 90;
    b.sh.style.transform = `translate(${(((b.x + w / 2) / W - .5) * -26 * (lift + .12)).toFixed(1)}px,${(5 + lift * 30).toFixed(1)}px) scale(${(1 - lift * .05).toFixed(3)})`; b.sh.style.opacity = (.62 - Math.min(.34, lift * .26)).toFixed(2);
  }
});

// ───────── Partículas (un solo lienzo) ─────────
const fx = (() => {
  const c = $('fx'), g = c.getContext('2d'); let ps = [], em = [], R = 1, dirty = false;
  const size = () => { R = Math.min(devicePixelRatio || 1, 2); c.width = c.clientWidth * R; c.height = c.clientHeight * R; }; addEventListener('resize', size); size();
  const D = { herz: 'M50 92C21 67 7 49 7 31 7 17 17 8 29 8c9 0 17 5 21 14C54 13 62 8 71 8c12 0 22 9 22 23 0 18-14 36-43 61Z', laub: 'M50 4c9 17 39 29 38 54-1 17-20 24-38 15-18 9-37 2-38-15C11 33 41 21 50 4Z', eichel: 'M14 45c0-17 15-28 36-28s36 11 36 28c0 4-3 6-7 6H21c-4 0-7-2-7-6ZM22 56h56c0 19-12 33-28 42-16-9-28-23-28-42Z', schellen: 'M50 17a39 39 0 1 0 .1 0Z', stern: 'M50 4 61 39 96 50 61 61 50 96 39 61 4 50 39 39Z', scherbe: 'M20 10 88 30 60 92 8 66Z' };
  const P = Object.fromEntries(Object.entries(D).map(([k, d]) => [k, new Path2D(d)])), COL = { herz: '#FF3832', laub: '#3E9A63', schellen: '#E9B949', eichel: '#F2F1EE' }, SU = ['herz', 'laub', 'schellen', 'eichel'];
  const add = (p) => { if (!effects || ps.length > 620) return; ps.push({ x: 0, y: 0, vx: 0, vy: 0, g: 0, l: 1, k: 1.2, r: 2, c: '#fff', dr: .985, ...p }); };
  // Mancha difusa de un color, dibujada una vez: con ella el fuego y el humo no parecen bolitas
  const sprites = {}, spr = (col) => sprites[col] ??= (() => { const s = document.createElement('canvas'); s.width = s.height = 64; const q = s.getContext('2d'), gr_ = q.createRadialGradient(32, 32, 0, 32, 32, 32); gr_.addColorStop(0, '#000'); gr_.addColorStop(.35, 'rgba(0,0,0,.62)'); gr_.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = gr_; q.fillRect(0, 0, 64, 64); q.globalCompositeOperation = 'source-in'; q.fillStyle = col; q.fillRect(0, 0, 64, 64); return s; })();
  const FIRE = ['#FFE3A0', '#FFB347', '#FF7A2A', '#FF3832'];
  loops.add((dt, now) => {
    em = em.filter((e) => { if (now > e.end || (e.while && !e.while())) return false; e.fn(now); return true; });
    if (!ps.length) { if (dirty) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); dirty = false; } return; } dirty = true;
    g.setTransform(R, 0, 0, R, 0, 0); g.clearRect(0, 0, c.width, c.height); const f = dt * 60; ps = ps.filter((p) => (p.l -= p.k * dt) > 0);
    for (const p of ps) {
      if (p.wait > 0) { p.wait -= dt; p.l += p.k * dt; continue; }
      const m = Math.pow(p.dr, f); p.vx *= m; p.vy = p.vy * m + p.g * f; p.x += p.vx * f; p.y += p.vy * f; g.globalAlpha = clamp(p.l * 1.7, 0, 1) * (p.al ?? 1); g.globalCompositeOperation = p.solid ? 'source-over' : 'lighter';
      if (p.to) { const q = (1 - p.l) * .24 * f; p.x += (p.to.x - p.x) * q; p.y += (p.to.y - p.y) * q; }
      if (p.ring) { g.strokeStyle = p.c; g.lineWidth = p.w * p.l; g.beginPath(); g.arc(p.x, p.y, p.ring * (1 - p.l ** 3), 0, 7); g.stroke(); }
      else if (p.line) { g.strokeStyle = p.c; g.lineWidth = p.r; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * p.line, p.y - p.vy * p.line); g.stroke(); }
      else if (p.s) { p.a += p.va * f; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(p.r / 50 * (p.flat ? 1 : Math.cos(p.a * 1.7)), p.r / 50); g.translate(-50, -50); g.fillStyle = p.c2 ?? COL[p.s] ?? p.c; g.fill(P[p.s]); g.restore(); }
      else if (p.soft) { const q = p.grow ? p.r * (1 + (1 - p.l) * p.grow) : p.r * (.25 + p.l * .75); g.drawImage(spr(p.c), p.x - q, p.y - q * 1.25, q * 2, q * 2.5); }
      else { const q = p.grow ? p.r * (1 + (1 - p.l) * p.grow) : p.r * (.35 + p.l * .65); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, q, 0, 7); g.fill(); }
    }
    g.globalAlpha = 1;
  });
  const self = {
    add, clear: () => { ps = []; em = []; },
    emit: (fn, ms = 600, cond) => effects && em.push({ fn, end: performance.now() + ms, while: cond }),
    spark: (x, y, n = 1) => { for (let i = 0; i < n; i++) add({ x, y, vx: rnd(-.6, 2.4), vy: rnd(-3.2, -.2), g: .07, k: rnd(1.1, 2.6), r: rnd(1, 2.4), line: 1.6, c: pick(FIRE) }); },
    flame: (x, y, w, n = 2, p = 1) => { for (let i = 0; i < n; i++) add({ x: x + rnd(-w / 2, w / 2), y: y + rnd(-3, 3), vx: rnd(-.3, .3), vy: rnd(-2.9, -1) * p, g: -.02, k: rnd(1.5, 2.8), r: rnd(9, 19) * p, soft: true, al: .5, c: pick(FIRE) }); },
    embers: (x, y, n) => { for (let i = 0; i < n; i++) add({ x: x + rnd(-24, 24), y: y + rnd(-20, 20), vx: rnd(-1.6, 1.6), vy: rnd(-4, -.4), g: .02, k: rnd(.7, 1.7), r: rnd(1.2, 3.6), c: pick(FIRE) }); },
    smoke: (x, y, n, c = 'rgba(160,150,140,.5)') => { for (let i = 0; i < n; i++) add({ x: x + rnd(-14, 14), y, vx: rnd(-.5, .5), vy: rnd(-1.5, -.5), k: rnd(.9, 1.5), r: rnd(12, 22), grow: 1.6, solid: true, soft: true, al: .4, c }); },
    burst: (x, y, col, n, p = 1) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), v = rnd(2, 8) * p; add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: .07, dr: .94, k: rnd(1.4, 2.8), r: rnd(1.4, 2.8), line: rnd(0, 2) > 1 ? 2 : 0, c: Array.isArray(col) ? pick(col) : col }); } },
    ring: (x, y, col, r = 90, w = 7, k = 2.4) => add({ x, y, ring: r, w, k, c: col }),
    stream: (a, b, n, cols = ['#E9B949', '#FF3832', '#FFD27A']) => { for (let i = 0; i < n; i++) add({ x: a.cx + rnd(-a.w / 2, a.w / 2), y: a.cy, vx: rnd(-5, 5), vy: rnd(-4, 2), k: 1.25, r: rnd(1.6, 3.8), c: pick(cols), wait: i * .006, to: { x: b.cx, y: b.cy } }); },
    suits: (x, y, n) => { for (let i = 0; i < n; i++) add({ x: x + rnd(-90, 90), y: y + rnd(-60, 0), vx: rnd(-2, 2), vy: rnd(1, 4), g: .05, k: .3, r: rnd(8, 17), s: pick(SU), solid: true, a: rnd(0, 6), va: rnd(-.07, .07) }); },
    shape: (s, o) => add({ s, solid: true, a: rnd(0, 6), va: rnd(-.1, .1), flat: true, ...o }),
  };
  return self;
})();

// ───────── Fondo: laca líquida que se tiñe con la dificultad y se calienta con el tiempo ─────────
const bg = { rest: [.62, .1, .08], want: [.62, .1, .08], now: [.62, .1, .08], heat: 0, h: 0, pulse: 0, t: 40, warp: 0, warpTo: 0 };
(() => {
  const c = $('bg'), gl = c.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }); if (!gl) return;
  const fs = `precision highp float;uniform vec2 r;uniform float t,heat,pulse,warp;uniform vec3 tint;
  float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
  void main(){vec2 p=(gl_FragCoord.xy-.5*r)/min(r.x,r.y);p*=1.+.1*dot(p,p);float d=length(p*vec2(.8,1.));
    float a=1.5*exp(-d*1.15)+t*.012+warp*5.*exp(-d*1.8);mat2 m=mat2(cos(a),-sin(a),sin(a),cos(a));vec2 q=m*p*(1.25-.1*pulse)+9.;
    vec2 w=vec2(fbm(q+vec2(0.,t*.035)),fbm(q+vec2(5.2,1.3-t*.03)));float f=fbm(q+2.1*w+vec2(t*.02,0.));
    float k=f*(6.+heat*3.),b=abs(fract(k)-.5)*2.,vein=smoothstep(.9,1.,b),body=smoothstep(.26,.74,f+.25*(w.x-.5));
    vec3 ink=vec3(.03,.028,.027);vec3 col=mix(ink,tint*(.36+.16*heat),body);col+=tint*vein*(.16+.2*heat+.2*pulse)*(.35+body);
    col+=tint*.16*pulse*exp(-d*2.2);col*=1.-warp*.8*exp(-d*5.);col*=1.-.55*smoothstep(.45,1.15,d);col+=(h(gl_FragCoord.xy+t)-.5)*.012;gl_FragColor=vec4(col,1.);}`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return; gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const loc = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['r', 't', 'heat', 'pulse', 'warp', 'tint'].map((k) => [k, gl.getUniformLocation(p, k)]));
  const size = () => { const s = .5; c.width = Math.max(2, c.clientWidth * s); c.height = Math.max(2, c.clientHeight * s); gl.viewport(0, 0, c.width, c.height); }; addEventListener('resize', size); size();
  let acc = 1;
  loops.add((dt) => {
    acc += dt; if (acc < .03) return; const d = Math.min(acc, .1); acc = 0; const e = Math.min(1, d * 3.2);
    if (!Number.isFinite(bg.heat)) bg.heat = 0;
    bg.now = bg.now.map((v, i) => v + (bg.want[i] - v) * e); bg.h += (bg.heat - bg.h) * e; bg.warp += (bg.warpTo - bg.warp) * Math.min(1, d * 4); bg.pulse *= Math.exp(-d * 2.4); if (effects) bg.t += d * (1 + bg.h * 2.2 + bg.pulse * 2);
    gl.uniform2f(u.r, c.width, c.height); gl.uniform1f(u.t, bg.t); gl.uniform1f(u.heat, bg.h); gl.uniform1f(u.pulse, effects ? Math.min(2, bg.pulse) : 0); gl.uniform1f(u.warp, bg.warp); gl.uniform3fv(u.tint, bg.now); gl.drawArrays(gl.TRIANGLES, 0, 3);
  });
})();

// ───────── Pantalla CRT: encendido, apagado, interferencias ─────────
const crt = (() => {
  const el = $('crt'), no = $('crtNoise'), g = no.getContext('2d'), top = $('crtTop'), bot = $('crtBot'), line = $('crtLine'); let until = 0, level = 0;
  no.width = 192; no.height = 108; const im = g.createImageData(192, 108);
  // El grosor de la línea se ajusta a píxeles reales: así no aparecen aguas con pantallas al 125 % o 150 %
  const px = () => { const d = devicePixelRatio || 1; document.documentElement.style.setProperty('--px', `${Math.max(1, Math.round(d)) / d}px`); }; px(); addEventListener('resize', px);
  loops.add((dt, now) => {
    if (now > until) { if (level) { level = 0; no.style.opacity = 0; } return; }
    for (let y = 0, i = 0; y < 108; y++) { const band = Math.random() < .12 ? 90 : 0; for (let x = 0; x < 192; x++, i += 4) { const v = Math.random() * 190 + band; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } } g.putImageData(im, 0, 0);
    no.style.opacity = level * Math.min(1, (until - now) / 120);
  });
  const self = {
    noise: (ms, a = .22) => { if (!effects || !crtOn) return; until = Math.max(until, performance.now() + ms); level = Math.max(level, a); },
    /** Interferencia: la imagen se parte en rojo y azul y se desplaza a tirones. */
    tear: (ms = 260, a = .16) => { if (!effects) return; self.noise(ms, a); game.classList.remove('tear'); void game.offsetWidth; game.classList.add('tear'); clearTimeout(self.tt); self.tt = setTimeout(() => game.classList.remove('tear'), ms); },
    off: async () => {
      if (!effects || !crtOn) return; snd.crtOff(); el.classList.add('powering');
      const o = { duration: 210, easing: 'cubic-bezier(.7,0,.9,.4)', fill: 'forwards' }; top.animate([{ transform: 'translateY(-100%)' }, { transform: 'none' }], o); bot.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], o);
      await sleep(190); await ended(line.animate([{ opacity: 1, transform: 'scaleX(1)' }, { opacity: 1, transform: 'scaleX(.012)', offset: .75 }, { opacity: 0, transform: 'scaleX(0)' }], { duration: 230, easing: 'ease-in', fill: 'forwards' }), 230);
    },
    on: async () => {
      if (!effects || !crtOn) { el.classList.remove('powering'); return; } el.classList.add('powering'); snd.crtOn();
      await ended(line.animate([{ opacity: 0, transform: 'scaleX(0)' }, { opacity: 1, transform: 'scaleX(1)' }], { duration: 200, easing: 'ease-out', fill: 'forwards' }), 200);
      const o = { duration: 300, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' }; top.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], o); bot.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], o); line.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' });
      self.noise(420, .3); await sleep(300); el.classList.remove('powering');
    },
    set: (v) => { crtOn = v; document.documentElement.classList.toggle('no-crt', !v); },
  };
  return self;
})();

/** Objeto que viaja en arco de un sitio a otro (balón, corona, bola de fuego…). */
async function proj(html, a, b, { ms = 420, arc = 90, spin = 360, s0 = .6, s1 = 1, size = 44, trail, keep, ease = 'cubic-bezier(.45,.05,.6,1)' } = {}) {
  if (!effects) return null;
  const e = document.createElement('div'); e.className = 'proj'; e.style.width = e.style.height = `${size}px`; e.innerHTML = html; game.append(e);
  const h = size / 2, at = (p) => { const x = a.cx + (b.cx - a.cx) * p, y = a.cy + (b.cy - a.cy) * p - Math.sin(p * Math.PI) * arc; return { x, y }; };
  const fr = Array.from({ length: 13 }, (_, i) => { const p = i / 12, q = at(p); return { transform: `translate(${q.x - h}px,${q.y - h}px) rotate(${spin * p}deg) scale(${s0 + (s1 - s0) * p})` }; });
  const an = e.animate(fr, { duration: ms, easing: ease, fill: 'forwards' });
  if (trail) fx.emit(() => { const r = box(e); trail(r.cx, r.cy); }, ms);
  await ended(an, ms); if (!keep) e.remove(); return e;
}
/** Destello de toda la pantalla (golpes grandes). */
function flash(col = '#fff', a = .5, ms = 380) {
  if (!effects) return; const e = document.createElement('div'); e.className = 'flash'; e.style.background = col; game.append(e);
  ended(anim(e, [{ opacity: a }, { opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' }), ms).then(() => e.remove());
}
/** Rótulo que entra de golpe, aguanta y se va (jugada, «Stark!», «Ziel!»…). */
function callout(html, { at, cls = '', ms = 1100, size = 1 } = {}) {
  if (!effects) return; const e = document.createElement('div'); e.className = `callout ${cls}`; e.setAttribute('aria-hidden', 'true'); e.innerHTML = html; e.style.setProperty('--z', size);
  const g = gr(); game.append(e); const hw = Math.min(e.offsetWidth, g.width - 16) / 2, hh = e.offsetHeight / 2; // que no se salga por ningún borde
  e.style.left = `${clamp(at?.x ?? g.width / 2, hw + 8, g.width - hw - 8)}px`; e.style.top = `${clamp(at?.y ?? g.height / 2, hh + 8, g.height - hh - 8)}px`;
  ended(anim(e, [{ opacity: 0, scale: 2.6, rotate: '-8deg' }, { opacity: 1, scale: .94, rotate: '-3deg', offset: .14 }, { opacity: 1, scale: 1, rotate: '-3deg', offset: .24 }, { opacity: 1, scale: 1.04, rotate: '-3deg', offset: .78 }, { opacity: 0, scale: 1.3, rotate: '-3deg' }], { duration: ms, easing: 'ease-out', fill: 'forwards' }), ms).then(() => e.remove());
  return e;
}
/** Cuenta un número hacia arriba con su tic de máquina tragaperras. */
function countUp(el, to, ms = 520, from = 0) {
  if (!effects || !el) { if (el) el.textContent = num(to); return Promise.resolve(); }
  const t0 = performance.now(); let tk = 0;
  return new Promise((done) => { const f = (dt, now) => { if (!el.isConnected) { loops.delete(f); return done(); } const p = clamp((now - t0) / ms, 0, 1), v = from + (to - from) * (1 - (1 - p) ** 3); el.textContent = num(Math.round(v)); if (now - tk > 50 && p < 1) { tk = now; snd.count(p); } if (p >= 1) { loops.delete(f); done(); } }; loops.add(f); });
}
/** Letras que caen una a una como sellos. */
function slam(el, text, { gap = 60, hit = .16 } = {}) {
  el.setAttribute('aria-label', text); if (!effects) { el.textContent = text; return; }
  el.innerHTML = [...text].map((c) => `<span aria-hidden="true">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
  [...el.children].forEach((s, i) => { s.animate([{ opacity: 0, scale: 3.4, rotate: `${rnd(-24, 24)}deg` }, { opacity: 1, scale: 1, rotate: '0deg' }], { duration: 170, delay: i * gap, easing: 'cubic-bezier(.6,0,.9,.5)', fill: 'backwards' }); setTimeout(() => { if (!s.isConnected) return; shake(hit); snd.thump(.16, 150 + i * 12, 60, .12); punch(s, 1.18, 0, 360); }, i * gap + 170); });
}
