// ═════════ Los Klaus: cada skin tiene su regla y su propia animación ═════════
// Momentos en los que puede actuar un Klaus:
//   question(q)  al salir la pregunta      again(k)  tras puntuar la primera carta
//   rest(k)      con las cartas que no puntúan      score(k)  al final, de izquierda a derecha
//   fail(k)      si fallas la pregunta
const RARITY = { common: ['Común', '#C9C7C1'], rare: ['Rara', '#64d2ff'], epic: ['Épica', '#bf5af2'], legendary: ['Legendaria', '#E9B949'], mythic: ['Mítica', '#FF3832'] };
const ART = {
  crown: '<svg viewBox="0 0 100 100"><path d="M14 82 6 30l24 18L50 10l20 38 24-18-8 52Z" fill="#E9B949" stroke="#5b3d05" stroke-width="5" stroke-linejoin="round"/><path d="M16 70h68" stroke="#5b3d05" stroke-width="4"/><circle cx="50" cy="58" r="6" fill="#FF3832"/><circle cx="29" cy="61" r="4.500" fill="#3E9A63"/><circle cx="71" cy="61" r="4.500" fill="#3E9A63"/></svg>',
  ball: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#F2F1EE" stroke="#151514" stroke-width="5"/><path d="m50 31 18 13-7 21H39l-7-21Z" fill="#151514"/><path d="M50 31V8M68 44l22-8M61 65l14 19M39 65 25 84M32 44 10 36" stroke="#151514" stroke-width="5"/></svg>',
  lupe: '<svg viewBox="0 0 100 100"><path d="m64 64 28 28" stroke="#5b3d05" stroke-width="15" stroke-linecap="round"/><path d="m64 64 28 28" stroke="#FF9F0A" stroke-width="8" stroke-linecap="round"/><circle cx="41" cy="41" r="32" fill="rgba(255,240,200,.22)" stroke="#E9B949" stroke-width="8"/><path d="M22 38c2-9 8-15 17-17" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/></svg>',
  mug: '<svg viewBox="0 0 100 100"><path d="M70 42h14c6 0 8 3 8 8v20c0 6-3 9-9 9H70" fill="none" stroke="#C9C7C1" stroke-width="8"/><path d="M16 34h56v52c0 5-3 8-8 8H24c-5 0-8-3-8-8Z" fill="#E9A52C" stroke="#7a4d07" stroke-width="4"/><path d="M30 48v34M44 48v34M58 48v34" stroke="#ffd98a" stroke-width="5" stroke-linecap="round" opacity=".8"/><path d="M12 36c-6-12 8-20 14-14 3-12 20-12 24-3 8-8 24-1 20 9 8 2 6 14-2 14-6 0-8-3-13-3-6 0-7 6-13 6-7 0-7-6-13-6-5 0-12 4-17-3Z" fill="#F6F3EC"/></svg>',
};
const gold = (n) => ({ s: 'schellen', c2: pick(['#E9B949', '#FFD98A', '#C9922A']), r: rnd(4, 8), vx: rnd(-6, 6), vy: rnd(-9, -3), g: .32, k: .8, a: rnd(0, 6), va: rnd(-.2, .2), n });

const KLAUS = {
  fire: {
    name: 'Feuer', rar: 'epic', acc: '#FF643D', tip: 'Si respondes antes de que arda una carta, +2 de mult.',
    score: async (k) => {
      if (!k.ok || !k.intact) return false; const a = k.at(); snd.whoosh(.45, .14); snd.burn();
      fx.emit(() => { if (Math.random() < .7) fx.flame(a.cx, a.y + a.h, a.w * 1.1, 1, 1.35); }, 560); await sleep(170);
      await Promise.all([0, 1, 2].map((i) => sleep(i * 75).then(() => proj('', a, box(k.mult), { ms: 340, arc: 40 + i * 60, size: 10, trail: (x, y) => { fx.flame(x, y, 8, 2, 1.15); fx.spark(x, y, 1); } })).then(() => { snd.slam(.12); shake(.1); })));
      const b = box(k.mult); fx.embers(b.cx, b.cy, 26); fx.ring(b.cx, b.cy, '#FF7A2A', 80); k.addMult(2);
      fx.emit(() => { const r = box(k.mult); if (Math.random() < .75) fx.flame(r.cx, r.y + 6, r.w * .85, 1, 1); }, 3200, k.alive); return true;
    },
  },
  glitch: {
    name: 'Glitch', rar: 'epic', acc: '#FF3FA4', tip: 'La primera carta que puntúa cuenta dos veces.',
    again: async (k, c) => { k.jolt(); snd.glitch(); crt.tear(300, .14); c.el.classList.add('rgb'); await sleep(220); if (!k.alive()) return false; k.pop('otra vez'); await k.trig(c); setTimeout(() => c.el.classList.remove('rgb'), 260); return true; },
  },
  samurai: {
    name: 'Samurai', rar: 'legendary', acc: '#FF3B30', tip: 'Corta las cartas que juegas y no puntúan: +1 de mult por cada una.',
    score: async (k) => {
      const n = k.rest.length; if (!n) return false; k.jolt(); const s = box($('slots')); const e = document.createElement('div'); e.className = 'slash'; e.style.left = `${s.cx}px`; e.style.top = `${s.cy}px`; e.style.width = `${Math.max(320, s.w * 1.5)}px`; if (effects) game.append(e);
      snd.noise(.16, .16, { f: 7000, to: 1800, type: 'highpass', q: .4 }); snd.tone(3300, .5, .035, { type: 'sine', at: .05 }); snd.tone(4950, .4, .018, { type: 'sine', at: .05 });
      await sleep(150); hitstop(90); shove(16, -6); await sleep(90); if (!k.alive()) { e.remove(); return false; }
      k.rest.forEach((c, i) => { k.cut(c, i); }); snd.slam(.2); k.addMult(n); fx.burst(s.cx, s.cy, ['#fff', '#FF3B30'], 26, 1.3); setTimeout(() => e.remove(), 260); return true;
    },
  },
  astronaut: {
    name: 'Astronaut', rar: 'legendary', acc: '#6DA8FF', tip: 'Cada Schellen que juegas suma +5 puntos. Y quita la gravedad.',
    score: async (k) => {
      const cs = k.cards.filter((c) => c.s === 'schellen'); if (!cs.length) return false; k.jolt(); phys.floatTo = 1; const W = game.clientWidth, H = game.clientHeight;
      snd.tone(196, 1.1, .06, { type: 'sine', to: 392, a: .3 }); snd.tone(294, 1.1, .04, { type: 'sine', to: 588, a: .3 }); fx.emit(() => { if (Math.random() < .6) fx.shape('stern', { x: rnd(0, W), y: rnd(H * .15, H), vx: rnd(-.3, .3), vy: rnd(-1.6, -.5), k: .9, r: rnd(3, 8), c2: pick(['#6DA8FF', '#9D7CFF', '#F7FBFF']) }); }, 950);
      await sleep(420); for (const [i, c] of cs.entries()) { if (!k.alive()) break; const b = c.el.isConnected ? box(c.el) : k.at(); fx.ring(b.cx, b.cy, '#6DA8FF', 70, 5); k.lab(c, '+5'); k.addPts(5); snd.tone(780 + i * 120, .3, .06, { type: 'sine' }); await sleep(150); }
      await sleep(120); phys.floatTo = 0; await sleep(240); snd.slam(.26); shake(.34); return true;
    },
  },
  royal: {
    name: 'Royal', rar: 'legendary', acc: '#FFD54A', tip: 'Si juegas un König, el mult se multiplica por 1,5.',
    score: async (k) => {
      if (!k.cards.some((c) => c.v === 13)) return false; k.jolt(); const b = box(k.mult); snd.whoosh(.25, .07);
      const e = await proj(ART.crown, { cx: b.cx, cy: b.y - 240 }, { cx: b.cx, cy: b.y - 8 }, { ms: 300, arc: 0, spin: 0, s0: 1.7, s1: 1, size: 46, keep: true, ease: 'cubic-bezier(.6,0,1,.7)' });
      if (e) k.trash.push(e); shake(.4); hitstop(60); snd.slam(.3); [0, 4, 7, 12].forEach((n, i) => snd.tone(523 * 2 ** (n / 12), .4, .05, { at: .04 + i * .05 })); fx.ring(b.cx, b.cy, '#FFD54A', 120, 9); for (let i = 0; i < 18; i++) fx.add({ x: b.cx, y: b.y, solid: true, ...gold() }); k.times(1.5); return true;
    },
  },
  professor: {
    name: 'Professor', rar: 'rare', acc: '#B8B8B8', tip: 'Si aciertas una pregunta difícil (Schwer), +30 puntos.',
    score: async (k) => {
      if (!k.ok || k.level !== 'schwer') return false; k.jolt(); const b = box(k.pts), w = b.w + 46, h = b.h + 34; const e = document.createElement('div'); e.className = 'chalk'; e.style.cssText = `left:${b.cx - w / 2}px;top:${b.cy - h / 2}px;width:${w}px;height:${h}px`;
      e.innerHTML = '<svg viewBox="0 0 120 80" preserveAspectRatio="none"><path pathLength="1" d="M62 7C28 3 5 18 6 41c1 24 28 33 58 31 31-2 52-14 50-36C112 14 84 5 50 10"/><path pathLength="1" d="m96 70 8 8 14-20"/></svg>'; if (effects) { game.append(e); k.trash.push(e); }
      [...e.querySelectorAll('path')].forEach((p, i) => { p.style.strokeDasharray = 1; p.animate?.([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: i ? 160 : 330, delay: i * 340, easing: 'ease-in-out', fill: 'both' }); });
      for (let i = 0; i < 4; i++) snd.noise(.07, .07, { f: 3000 + i * 300, q: 2.5, at: i * .08 }); snd.noise(.1, .09, { f: 3600, q: 2.5, at: .36 });
      fx.emit(() => { const a = rnd(0, 6.28); fx.add({ x: b.cx + Math.cos(a) * w / 2, y: b.cy + Math.sin(a) * h / 2, vy: rnd(.2, 1), k: 1.5, r: rnd(.8, 1.8), solid: true, c: '#F2F1EE' }); }, 420); await sleep(effects ? 480 : 60); if (!k.alive()) return false; k.addPts(30); return true;
    },
  },
  winter: {
    name: 'Winter', rar: 'rare', acc: '#7FB8FF', tip: 'Congela la mecha: tarda 3 segundos más en prender.',
    question: async (q) => {
      q.jolt(); q.freeze(q.ms ?? 3000); q.fuse.classList.add('frost'); const b = box(q.fuse); [1568, 2093, 2637, 3136].forEach((f, i) => snd.tone(f, .5, .03, { type: 'sine', at: i * .07 })); fx.ring(b.cx, b.cy, '#BFE0FF', b.w * .6, 5);
      for (let i = 0; i < 26; i++) fx.shape('stern', { x: b.x + rnd(0, b.w), y: b.y + rnd(-10, b.h), vx: rnd(-1, 1), vy: rnd(-1.5, .5), g: .015, k: rnd(.6, 1.2), r: rnd(2, 6), c2: pick(['#fff', '#CFE6FF', '#7FB8FF']) });
      fx.emit(() => { if (Math.random() < .3) fx.add({ x: b.x + rnd(0, b.w), y: b.y - 6, vx: rnd(-.4, .4), vy: rnd(.4, 1.1), k: .8, r: rnd(1, 2.4), solid: true, c: '#EAF4FF' }); }, 3000, q.alive);
    },
    thaw: (q) => { q.fuse.classList.remove('frost'); const b = box(q.fuse); snd.noise(.18, .12, { f: 5200, to: 1800, type: 'highpass' }); snd.tone(2400, .2, .04, { type: 'sine', to: 900 }); shake(.16); for (let i = 0; i < 22; i++) fx.shape('scherbe', { x: b.x + rnd(0, b.w), y: b.y + rnd(0, b.h), vx: rnd(-4, 4), vy: rnd(-5, 1), g: .3, k: 1.1, r: rnd(4, 10), al: .75, c2: pick(['#CFE6FF', '#9CCBFF', '#fff']) }); },
  },
  void: {
    name: 'Void', rar: 'mythic', acc: '#B04BFF', tip: 'Las cartas que no puntúan también suman su valor.',
    rest: async (k) => {
      if (!k.rest.length) return false; k.jolt(); const s = box($('slots')), keep = k.rest.map((c) => ({ ...c.b.t })), w = k.rest[0].el.offsetWidth, h = k.rest[0].el.offsetHeight; bg.warpTo = 1; snd.tone(220, .8, .12, { type: 'sine', to: 34 }); snd.noise(.8, .07, { f: 2600, to: 120, q: .6, a: .2 });
      fx.emit(() => { for (let i = 0; i < 4; i++) { const a = rnd(0, 6.28), r = rnd(120, 260); fx.add({ x: s.cx + Math.cos(a) * r, y: s.cy + Math.sin(a) * r, vx: -Math.sin(a) * 5, vy: Math.cos(a) * 5, k: 1.7, r: rnd(1, 3), c: pick(['#B04BFF', '#7A2BD0', '#F5F0FA']), to: { x: s.cx, y: s.cy } }); } }, 620);
      for (const c of k.rest) { c.b.k = .34; aim(c.b, { x: s.cx - w / 2, y: s.cy - h / 2, s: effects ? .06 : 1, r: c.b.t.r + (effects ? 620 : 0) }); await sleep(70); } await sleep(effects ? 520 : 60); if (!k.alive()) { bg.warpTo = 0; return false; }
      hitstop(70); bg.warpTo = 0; bg.pulse = 1.4; snd.slam(.36); shake(.45); fx.ring(s.cx, s.cy, '#B04BFF', 210, 14, 2); fx.burst(s.cx, s.cy, ['#B04BFF', '#F5F0FA'], 34, 1.6); k.rest.forEach((c, i) => { c.b.k = 1; c.b.r %= 360; aim(c.b, keep[i]); c.el.classList.remove('dim'); k.lab(c, `+${k.value(c)}`); }); k.addPts(k.rest.reduce((m, c) => m + k.value(c), 0)); return true;
    },
  },
  techno: {
    name: 'Techno', rar: 'common', acc: '#BF5AF2', tip: 'Sube +1 de mult por cada acierto seguido que lleves.',
    score: async (k) => {
      const n = Math.min(k.streak, 5); if (n < 1) return false; k.jolt(); const back = bg.want, e = document.createElement('div'); e.className = 'eq'; e.innerHTML = '<i></i>'.repeat(26); if (effects) game.append(e); const cols = [[.55, .12, .62], [.1, .34, .75], [.7, .1, .34]];
      for (let i = 0; i < 3; i++) { if (!k.alive()) break; bg.want = cols[i]; bg.pulse = Math.max(bg.pulse, .7); snd.thump(.42, 150, 38, .18); snd.noise(.04, .07, { f: 8000, type: 'highpass', at: .1 }); snd.tone([220, 262, 330][i], .12, .04, { type: 'sawtooth', at: .02 }); [...bodies].forEach((b) => !b.free && kick(b, .34)); shove(0, 5); [...e.children].forEach((x, j) => x.animate([{ transform: `scaleY(${.2 + Math.abs(Math.sin(j * 1.7 + i * 2)) * .8})` }, { transform: 'scaleY(.04)' }], { duration: 200, easing: 'ease-out', fill: 'forwards' })); await sleep(effects ? 200 : 20); }
      e.remove(); bg.want = back; k.addMult(n); return true;
    },
  },
  fussball: {
    name: 'Fussball', rar: 'common', acc: '#34C759', tip: 'Gana +10 puntos por cada 25 fichas que hayas apostado.',
    score: async (k) => {
      const n = 10 * Math.floor(k.bet / 25); if (!n) return false; k.jolt(); const a = k.at(), c = k.cards.find((x) => x.el.isConnected), m = c ? box(c.el) : a, b = box(k.pts); snd.thump(.35, 220, 60, .12); snd.noise(.06, .12, { f: 1200 });
      await proj(ART.ball, a, { cx: m.cx, cy: m.y }, { ms: 300, arc: 50, spin: 400, s0: .5, s1: 1, size: 40 }); if (c) { kick(c.b, .8); snd.thump(.2, 190, 80, .1); } if (!k.alive()) return false;
      await proj(ART.ball, { cx: m.cx, cy: m.y }, b, { ms: 360, arc: 110, spin: 620, s0: 1, s1: .8, size: 40, trail: (x, y) => fx.add({ x, y, k: 3, r: 4, c: '#34C759', al: .5 }) }); shake(.3); snd.slam(.22); snd.noise(.7, .07, { f: 900, q: .5, a: .14 }); fx.burst(b.cx, b.cy, ['#34C759', '#fff'], 24, 1.2); k.addPts(n); return true;
    },
  },
  detective: {
    name: 'Detective', rar: 'common', acc: '#FF9F0A', tip: 'Descarta una respuesta falsa.',
    question: async (q) => {
      const bad = q.opts.filter((b) => !b.ok); if (bad.length < 2) return; const v = pick(bad); q.jolt(); const path = [...q.opts.filter((b) => b !== v).sort(() => Math.random() - .5).slice(0, 2), v]; let p = q.at(), e = null;
      for (const b of path) { if (!q.alive()) return e?.remove(); const r = box(b), to = { cx: r.cx + 10, cy: r.cy + 8 }; e?.remove(); snd.noise(.06, .04, { f: 1800 }); e = await proj(ART.lupe, p, to, { ms: 230, arc: 26, spin: 0, s0: 1, size: 62, keep: true }); p = to; snd.key(); await sleep(effects ? 110 : 10); }
      e?.remove(); if (!q.alive()) return; v.disabled = true; v.dataset.state = 'out'; snd.slam(.2); shake(.2); const r = box(v); fx.burst(r.cx, r.cy, '#FF9F0A', 14); punch(v, 1.12, -2);
    },
  },
  berliner: {
    name: 'Oktoberfest', rar: 'rare', acc: '#D7A93A', tip: 'Si fallas, recuperas la mitad de lo apostado.',
    fail: async (k) => {
      const n = Math.floor(k.bet / 2); if (!n) return false; k.jolt(); const vis = $('bet').offsetParent !== null, s = box(vis ? $('spot') : $('verdict')); snd.noise(.4, .07, { f: 700, q: .8, a: .1 });
      const e = await proj(ART.mug, { cx: -60, cy: s.cy }, { cx: s.cx, cy: s.cy }, { ms: 460, arc: 0, spin: 0, s0: 1, size: 86, keep: true, ease: 'cubic-bezier(.1,.8,.3,1)' }); if (e) { k.trash.push(e); anim(e.firstChild, [{ rotate: '14deg' }, { rotate: '0deg' }], { duration: 480, easing: SPRING }); }
      snd.tone(2300, .25, .05, { type: 'sine' }); snd.tone(3450, .2, .03, { type: 'sine' }); snd.thump(.2, 160, 70, .1); shake(.16); for (let i = 0; i < 16; i++) fx.add({ x: s.cx + rnd(-20, 20), y: s.cy - 34, vx: rnd(-2.5, 2.5), vy: rnd(-4, -1), g: .22, k: 1.2, r: rnd(2, 5), solid: true, c: '#F6F3EC' }); k.refund(n, s); return true;
    },
  },
};

// ───────── Las otras 44 skins: regla en jokers.js; nombre, rareza y color, del catálogo de skins de Deutschtrainer ─────────
const niceName = (label) => label.replace(/_/g, ' ').split(' ').map((w) => (w.length <= 3 && !/[aeiou]/i.test(w.slice(1)) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(' ');
/** Animación común: el Klaus salta y cada efecto cae en su carta o en puntos/mult, con una nota que sube. */
function runJoker(id) {
  return async (k) => {
    const ops = JOKERS[id].calc(k); if (!ops.length) return false; k.jolt(); snd.tone(330, .12, .05, { type: 'square' }); await sleep(effects ? 150 : 5);
    for (const [i, o] of ops.entries()) {
      if (!k.alive()) return false;
      if (o.card?.el?.isConnected) { kick(o.card.b, .45); k.lab(o.card, o.pts ? `+${o.pts}` : o.mult ? `+${o.mult} mult` : `×${num(o.times)}`); }
      if (o.pts) k.addPts(o.pts); if (o.mult) k.addMult(o.mult); if (o.times) k.times(o.times); if (o.chips) k.chips(o.chips);
      if (o.times) { shake(.22); hitstop(50); const b = box(k.mult); fx.ring(b.cx, b.cy, KLAUS[id].acc, 90, 7); }
      await sleep(effects ? Math.max(90, 170 - i * 15) : 5);
    }
    return true;
  };
}
for (const [id, j] of Object.entries(JOKERS)) {
  const sk = SKINDEF[id];
  if (!KLAUS[id]) { if (!sk) continue; KLAUS[id] = { name: niceName(sk.label), rar: sk.rarity, acc: sk.accent, tip: j.tip }; }
  const K = KLAUS[id];
  if (j.on === 'question' && !K.question) { K.question = KLAUS.winter.question; K.thaw = KLAUS.winter.thaw; K.freezeMs = j.freeze; }
  // Puntúan con la animación común todos menos los que solo actúan en la pregunta o en el fallo (y los 12 con animación propia).
  const only = j.on === 'answer' || j.on === 'fail' || (j.on === 'question' && !j.tip);
  if (!K.score && !K.rest && !K.again && !only) K.score = runJoker(id);
}

/** Carta de Klaus. Se usa igual en la fila, en los premios y en la colección. */
function klausCard(id, big = false) {
  const j = KLAUS[id], b = document.createElement('button'); b.type = 'button'; b.className = `joker${big ? ' big' : ''}`; b.dataset.k = id; b.dataset.r = j.rar; b.style.setProperty('--acc', j.acc); b.style.setProperty('--tier', RARITY[j.rar][1]); b.setAttribute('aria-label', `${j.name}, ${RARITY[j.rar][0].toLowerCase()}. ${j.tip}`);
  b.innerHTML = `<span class="joker-in"><canvas></canvas><b>${j.name}</b><i class="foil"></i></span>${big ? `<span class="info"><em>${RARITY[j.rar][0]}</em>${j.tip}</span>` : `<span class="tip" aria-hidden="true"><strong>${j.name}</strong>${j.tip}</span>`}<span class="pop"></span>`;
  const inn = b.firstChild;
  b.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || !effects) return; const r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = Math.min(1, (e.clientY - r.top) / inn.offsetHeight); inn.style.transform = `rotateY(${(x - .5) * 30}deg) rotateX(${(.5 - y) * 24}deg) scale(1.05)`; b.style.setProperty('--fx', `${x * 100}%`); b.style.setProperty('--fy', `${y * 100}%`); });
  b.addEventListener('pointerenter', () => snd.hover()); b.addEventListener('pointerleave', () => { inn.style.transform = ''; });
  return b;
}
