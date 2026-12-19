// ═════════ Deutsch Deck: el flujo de una partida ═════════
// Rondas con objetivo creciente; cada mano: apuesta → pregunta → póker. Las fichas se gastan en la tienda entre rondas.
// Partida = suma de los puntos de todas las rondas; en una sala de clase cuenta la mejor partida de cada alumno.
const ROW = 5, MAX_SEL = 5, START_BANK = 120, BASE_HANDS = 4, BASE_DISC = 3, START_KLAUS = 'default';
const goalFor = (n) => Math.round((200 * 1.65 ** (n - 1)) / 50) * 50;
const S = { stage: 1, goal: goalFor(1), score: 0, total: 0, best: 0, bank: START_BANK, bet: 10, lastBet: 0, streak: 0, hands: BASE_HANDS, discards: BASE_DISC, handsMax: BASE_HANDS, discMax: BASE_DISC, phase: 'inicio', deck: [], hand: [], sel: new Set(), sort: 'valor', level: null, q: null, max: 0, ok: false, late: false, intact: false, busy: false, run: 0, jokers: [], saved: null,
  base: '', seed: '', runs: 0, topics: Object.keys(GROUPS), lv: {}, plusH: 0, plusD: 0, correct: 0, answered: 0, qq: {}, qn: { leicht: 0, mittel: 0, schwer: 0 }, mode: 'solo', over: false, rerolls: 0, tq: {}, runOk: 0, engelUsed: false, angel: false };

// ───────── Azar con semilla: en una sala, todos reciben las mismas cartas y las mismas preguntas ─────────
const hashS = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
function seeded(tag) { let a = hashS(`${S.seed}|${tag}`) || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const shuffle = (xs, r = Math.random) => { const a = xs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Cola de cada nivel: solo los temas elegidos, alternando temas y sin repetir hasta agotarla. */
function buildQueues() {
  for (const lvl of Object.keys(LEVELS)) {
    // Siempre de los temas elegidos: si de un nivel hay pocas, se completa con el nivel vecino de esos mismos temas
    // (Satzbau, p. ej., solo tiene Schwer). Solo si no hay ninguna de esos temas se usa todo el nivel.
    const r = seeded(`q:${lvl}`), mine = (l) => POOL[l].filter((q) => S.topics.includes(q.t));
    const near = { leicht: ['mittel', 'schwer'], mittel: ['leicht', 'schwer'], schwer: ['mittel', 'leicht'] }[lvl];
    let list = mine(lvl);
    for (const other of near) if (list.length < (lvl === 'schwer' ? 24 : 8)) list = list.concat(mine(other).filter((q) => lvl !== 'schwer' || (q.o.length >= 3 && !q.f)));
    if (!list.length) list = POOL[lvl];
    const by = {}; for (const q of shuffle(list, r)) (by[q.t] ??= []).push(q);
    const order = shuffle(Object.keys(by), r), out = [];
    while (out.length < list.length) for (const t of order) { const q = by[t].pop(); if (q) out.push(q); }
    S.qq[lvl] = out; S.qn[lvl] = 0;
  }
}
// ───────── Rondas jefe: cada tercera ronda es una «Prüfung» con una regla especial (y paga 15 fichas más) ─────────
const BOSSES = [
  { id: 'schwer', rule: 'Solo valen las preguntas Schwer' },
  { id: 'mecha', rule: 'La mecha arde casi el doble de rápido' },
  { id: 'descarte', rule: 'Sin descartes en esta ronda' },
];
const boss = () => (S.stage % 3 === 0 ? BOSSES[(S.stage / 3 - 1) % BOSSES.length] : null);
function announceBoss(b) {
  const e = document.createElement('div'); e.className = 'boss-banner'; e.setAttribute('role', 'status');
  e.innerHTML = `<b></b><span>${b.rule}</span>`; game.append(e); slam(e.firstChild, 'PRÜFUNG', { gap: 70, hit: .22 }); snd.slam(.3); crt.tear(260, .14); bg.pulse = 1.2;
  flash('#FF3832', .3, 700); setTimeout(() => { if (!e.isConnected) return; const g = gr(); fx.ring(g.width / 2, g.height / 2, '#FF3832', 320, 12, 1.6); fx.embers(g.width / 2, g.height / 2, 40); snd.heart(); }, 560);
  setTimeout(() => { e.classList.add('out'); setTimeout(() => e.remove(), 500); }, effects ? 2600 : 2000);
}
const peekQ = (lvl) => S.qq[lvl][S.qn[lvl] % S.qq[lvl].length];
const takeQ = (lvl) => S.qq[lvl][S.qn[lvl]++ % S.qq[lvl].length];
const rightOf = (q) => [q.f ? q.o[q.a] : q.o[0], ...(q.k ?? []).map((i) => q.o[i])].join(' / ');
const topicName = (q) => GROUPS[q.t]?.de ?? q.t;

// ───────── Cartas ─────────
let uid = 0;
function freshDeck(first = []) {
  const d = []; for (const s of Object.keys(SUITS)) for (let v = 2; v <= 14; v++) d.push({ id: ++uid, v, s, el: null, b: null });
  const r = seeded(`deck:${S.stage}`); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  for (const [v, s] of first) { const i = d.findIndex((c) => c.v === v && c.s === s); d.push(...d.splice(i, 1)); } return d;
}
const rankName = (v) => FACE[v]?.[1] ?? String(v);
function mount(c) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'card'; b.dataset.s = c.s; b.dataset.v = c.v; b.style.setProperty('--sd', (c.id * 1.37) % 5.5); b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', `${rankName(c.v)} de ${SUITS[c.s]}`);
  const ix = `<b>${FACE[c.v]?.[0] ?? c.v}</b>${svgUse(c.s)}`;
  b.innerHTML = `<span class="card-sh"></span><span class="card-in"><span class="face"><span class="ix">${ix}</span>${c.v < 11 ? svgUse(c.s, 'solo') : ''}${middle(c)}<span class="ix ix-b">${ix}</span><span class="glare"></span></span><span class="back"></span></span><span class="pop"></span>`;
  c.el = b; cardsEl.append(b); c.b = body(b);
  b.addEventListener('click', () => { if (performance.now() - (c.dragged ?? 0) > 80) toggle(c); });
  b.addEventListener('pointerdown', (e) => { if (e.button || !S.hand.includes(c)) return; const g = gr(); drag = { c, id: e.pointerId, x: e.clientX, y: e.clientY, ox: e.clientX - g.left - c.b.x, oy: e.clientY - g.top - c.b.y, on: false }; });
  b.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || !effects) return; const r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; c.b.ty = (x - .5) * 30; c.b.tx = (.5 - y) * 24; b.style.setProperty('--gx', `${x * 100}%`); b.style.setProperty('--gy', `${y * 100}%`); });
  b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse' || !S.hand.includes(c) || drag?.on) return; c.b.hov = 1; snd.hover(); layoutHand(); });
  b.addEventListener('pointerleave', () => { c.b.tx = c.b.ty = 0; if (c.b.hov) { c.b.hov = 0; layoutHand(); } });
  b.addEventListener('keydown', (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, i = S.hand.indexOf(c), j = i + d; if (!d || i < 0 || !S.hand[j]) return; e.preventDefault(); if (e.shiftKey) { S.hand.splice(i, 1); S.hand.splice(j, 0, c); snd.flick(); layoutHand(); } else S.hand[j].el.focus(); });
  return b;
}
// Arrastrar para ordenar la mano: la carta persigue al dedo con retraso y se inclina
let drag = null;
addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return; const { c } = drag, b = c.b, g = gr();
  if (!drag.on) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7 || !S.hand.includes(c)) return; drag.on = true; try { c.el.setPointerCapture(drag.id); } catch { /* el dedo ya se levantó */ } c.el.classList.add('drag'); b.k = 1.5; b.hov = 0; snd.flick(2); }
  aim(b, { x: e.clientX - g.left - drag.ox, y: e.clientY - g.top - drag.oy, r: 0, s: 1.1, h: 1 }); c.el.style.zIndex = 95;
  const w = c.el.offsetWidth, cx = b.t.x + w / 2, rest = S.hand.filter((o) => o !== c), at = rest.filter((o) => o.b.t.x + w / 2 < cx).length; if (at !== S.hand.indexOf(c)) { rest.splice(at, 0, c); S.hand = rest; snd.hover(); layoutHand(); }
});
const endDrag = () => { if (!drag) return; const { c, on } = drag; drag = null; if (!on) return; c.dragged = performance.now(); c.b.k = 1; c.el.classList.remove('drag'); snd.land(); layoutHand(); };
addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);

const deckPos = () => { const p = $('pile'); if (p.offsetParent === null) { const g = gr(); return { x: g.width + 30, y: g.height * .55 }; } const b = box(p); return { x: b.x, y: b.y }; };
function sortHand() { const so = Object.keys(SUITS); S.hand.sort((a, b) => (S.sort === 'valor' ? b.v - a.v || so.indexOf(a.s) - so.indexOf(b.s) : so.indexOf(a.s) - so.indexOf(b.s) || b.v - a.v)); }
function spotOf(i, n, cw, h) { const gap = n > 1 ? Math.min(cw * .9, (h.w - cw) / (n - 1)) : 0, x0 = h.cx - (gap * (n - 1) + cw) / 2, k = i - (n - 1) / 2; return { x: x0 + gap * i, y: h.y + cw * (S.phase === 'pregunta' ? .62 : .16) + k * k * cw * .011, r: k * 1.7 }; }
function layoutHand() {
  const n = S.hand.length; if (!n) return; const h = box($('hand')), cw = S.hand[0].el.offsetWidth, hi = S.hand.findIndex((c) => c.b.hov);
  S.hand.forEach((c, i) => {
    const on = S.sel.has(c.id), b = c.b; c.el.setAttribute('aria-pressed', on); if (drag?.on && drag.c === c) return; const p = spotOf(i, n, cw, h), side = hi >= 0 && i !== hi ? Math.sign(i - hi) * cw * .05 : 0;
    aim(b, { x: p.x + side, y: p.y - (on ? cw * .27 : 0) - (b.hov ? cw * .07 : 0), r: b.hov ? p.r * .3 : p.r, s: b.hov ? 1.07 : 1, h: (on ? .5 : 0) + (b.hov ? .35 : 0), f: 0 }); c.el.style.zIndex = 10 + i;
    if (!drag && cardsEl.children[i] !== c.el && document.activeElement !== c.el) cardsEl.insertBefore(c.el, cardsEl.children[i] ?? null);
  });
}
async function draw(upTo = 8) {
  const run = S.run, news = []; while (S.hand.length < upTo && S.deck.length) { const c = S.deck.pop(); S.hand.push(c); news.push(c); }
  const p = deckPos(), n = S.hand.length; news.forEach((c) => { mount(c); jump(c.b, { ...p, r: rnd(-6, 6), s: 1, f: 180, h: .2 }); c.el.style.zIndex = 5; }); sortHand(); layoutOld(news); hud();
  const pile = $('pile'); let k = 0;
  for (const c of S.hand.filter((x) => news.includes(x))) {
    if (run !== S.run) return; const i = S.hand.indexOf(c), cw = c.el.offsetWidth; aim(c.b, { ...spotOf(i, n, cw, box($('hand'))), f: 0, h: 0 }); c.b.vy = -500; c.b.vh = 7; c.el.style.zIndex = 10 + i; snd.flick(k++);
    if (effects) { anim(pile, [{ transform: 'translate(-5px,3px) rotate(-2deg)' }, { transform: 'none' }], { duration: 160, easing: 'ease-out' }); await sleep(62); }
  }
  await sleep(effects ? 330 : 30); if (run !== S.run) return; news.forEach((c) => { c.b.idle = 1; }); layoutHand();
}
const layoutOld = (news) => { const n = S.hand.length; S.hand.forEach((c, i) => { if (!news.includes(c)) { aim(c.b, spotOf(i, n, c.el.offsetWidth, box($('hand')))); c.el.style.zIndex = 10 + i; } }); };
/** Las cartas salen despedidas y caen por su propio peso. */
function throwAway(cards, dir = 0) {
  cards.forEach((c, i) => { c.el.disabled = true; c.el.style.zIndex = 60 + i; c.b.idle = 0; setTimeout(() => { if (!bodies.has(c.b)) return; snd.flick(i); toss(c.b, dir * rnd(300, 900) + rnd(-320, 320), rnd(-1150, -760), rnd(-420, 420)); if (!effects) { c.el.remove(); bodies.delete(c.b); } }, effects ? i * 45 : 0); });
  S.hand = S.hand.filter((c) => !cards.includes(c)); cards.forEach((c) => S.sel.delete(c.id));
}
const nudge = (el) => { snd.down(); effects && el.animate?.([{ translate: '0' }, { translate: '-6px' }, { translate: '6px' }, { translate: '0' }], { duration: 170 }); };
function toggle(c) {
  if (S.busy || (S.phase !== 'mano' && S.phase !== 'apuesta')) return;
  if (S.sel.has(c.id)) { S.sel.delete(c.id); snd.down(); } else if (S.sel.size < MAX_SEL) { S.sel.add(c.id); snd.up(S.sel.size - 1); kick(c.b, .35); vib(6); } else return nudge(c.el);
  layoutHand(); readout(); buttons();
}

// ───────── Jugada, marcador, fichas, rayas ─────────
const ORDER = Object.keys(HANDS); let lastHand = -1;
function readout(h = evaluate(chosen())) {
  $('read').classList.toggle('empty', !h); if (!h) { lastHand = -1; return; } const r = ORDER.indexOf(h.id);
  $('readName').innerHTML = `<b lang="de">${h.de}</b> <span>${h.es}</span>${h.lv ? ` <em class="lvl">nv. ${h.lv + 1}</em>` : ''}`; $('pts').textContent = num(h.pts); $('mult').textContent = num(h.mult);
  if (r > lastHand && r > 0 && S.phase !== 'puntuar') { punch($('readName'), 1.16 + r * .02, -2); punch($('pts'), 1.2); punch($('mult'), 1.25); [0, 4, 7].forEach((n, i) => snd.tone(392 * 2 ** ((n + r * 2) / 12), .16, .04, { at: i * .035 })); } lastHand = r;
}
const setScore = (v) => { S.score = v; $('score').textContent = num(Math.round(v)); $('fill').style.setProperty('--p', `${Math.min(100, (v / S.goal) * 100)}%`); $('bar').setAttribute('aria-valuenow', Math.round(v)); const hot = v >= S.goal, b = document.querySelector('.board'); if (hot && !b.classList.contains('hot')) ignite(); b.classList.toggle('hot', hot); };
/** Al pasar el objetivo, el marcador empieza a arder. */
function ignite() {
  snd.match(); shake(.3); const run = S.run, bb = box(document.querySelector('.board')); flash('#E9B949', .22, 520); fx.ring(bb.cx, bb.cy, '#E9B949', 260, 10, 1.8); fx.burst(bb.cx, bb.y + bb.h, ['#FFE3A0', '#E9B949', '#FF7A2A'], 40, 1.3);
  callout('<b lang="de">Ziel!</b><small>objetivo superado</small>', { at: { x: bb.cx, y: bb.y + bb.h + 44 }, cls: 'goal-call', ms: 1300 }); [0, 7, 12, 19].forEach((n, i) => snd.tone(392 * 2 ** (n / 12), .26, .06, { at: .05 + i * .07 })); fx.emit(() => { const r = box(document.querySelector('.board')); fx.flame(r.cx, r.y + r.h - 2, r.w * .94, 4, 1.35); if (Math.random() < .3) fx.spark(r.x + rnd(0, r.w), r.y + r.h, 1); }, 60000, () => run === S.run && S.score >= S.goal); }
let bankShown = 110, bankTo = 110;
loops.add((dt) => { if (bankShown === bankTo) return; const d = bankTo - bankShown; bankShown = Math.abs(d) < 1 || !effects ? bankTo : bankShown + d * Math.min(1, dt * 11); $('bankv').textContent = num(Math.round(bankShown)); });
function hud() {
  setScore(S.score); $('goal').textContent = num(S.goal); $('stage').textContent = S.duel ? `Duell · ${S.duel.rival.name}` : `Ronda ${S.stage}${boss() ? ' · Prüfung' : ''}`; document.querySelector('.board').classList.toggle('boss', !!boss() && !S.duel); document.querySelector('.board').classList.toggle('duel-on', !!S.duel); $('duelStake').textContent = S.duel ? `${num(S.duel.stake)} puntos en juego` : ''; $('total').textContent = num(Math.round(S.total)); $('bar').setAttribute('aria-valuemax', S.goal);
  bankTo = S.bank - S.bet; $('betv').textContent = num(S.bet); $('deckv').textContent = S.deck.length;
  const left = S.bank - S.bet; document.querySelectorAll('#chips .chip').forEach((b) => { b.disabled = S.phase !== 'apuesta' || S.busy || left < (Number(b.dataset.v) || 1); });
  document.querySelectorAll('.ticket').forEach((b) => { b.disabled = S.busy || S.bet < Math.min(5, S.bank) || (boss()?.id === 'schwer' && b.dataset.l !== 'schwer'); });
  $('hBet').textContent = boss() && S.hands === S.handsMax ? `Prüfung · ${boss().rule}` : S.bank < 5 ? 'Sin fichas: esta pregunta va gratis' : S.bet < 5 ? 'Pon fichas para elegir pregunta' : 'Apuesta y elige tu pregunta'; $('betClear').disabled = S.bet === 0; tally(); buttons(); hexBadges();
}
const stroke = (i) => ['M4 3C6 14 3 25 6 37', 'M15 4c-1 11 2 21 0 33', 'M26 2c2 12-1 24 1 35', 'M37 4c-2 12 1 22 0 33', 'M1 30C14 22 27 15 40 8'][i % 5];
function tally() {
  const t = $('tally'), k_ = `${S.handsMax}/${S.discMax}`; if (t.dataset.k !== k_) { t.dataset.k = k_; t.innerHTML = [['Manos', S.handsMax], ['Descartes', S.discMax]].map(([n, of]) => `<div><span>${n}</span><svg viewBox="0 0 41 40" aria-hidden="true">${Array.from({ length: of }, (_, i) => `<path d="${stroke(i)}"/>`).join('')}</svg></div>`).join(''); }
  [['Manos', S.hands, S.handsMax], ['Descartes', S.discards, S.discMax]].forEach(([name, n, of], k) => { const d = t.children[k]; d.setAttribute('aria-label', `${name}: ${n} de ${of}`); d.querySelectorAll('path').forEach((p, i) => { const used = i >= n; if (used && !p.classList.contains('used')) { snd.noise(.09, .05, { f: 2600, q: 2 }); punch(t, 1.07, 3, 420); } p.classList.toggle('used', used); }); });
}
function buttons() {
  const n = S.sel.size, p = $('bPlay'), d = $('bDisc'), hand = S.phase === 'mano' && !S.busy;
  p.textContent = S.phase === 'mano' && n > S.max ? `Máximo ${S.max} ${S.max === 1 ? 'carta' : 'cartas'}` : 'Jugar mano'; p.disabled = !hand || !n || n > S.max; p.classList.toggle('ready', !p.disabled);
  d.disabled = S.busy || !n || S.discards < 1 || !(S.phase === 'mano' || S.phase === 'apuesta'); $('bSort').disabled = S.busy; $('bSort').textContent = S.sort === 'valor' ? 'Por palo' : 'Por valor';
}
function chipsFor(n) { const out = []; for (const v of [50, 25, 10, 5]) while (n >= v && out.length < 14) { out.push(v); n -= v; } return out; }
function spot(bounce) {
  const el = $('spot'), w = el.offsetWidth, s = Math.max(26, w * .5), list = chipsFor(S.bet);
  el.innerHTML = list.map((v, i) => { const col = Math.floor(i / 5), row = i % 5, cols = Math.ceil(list.length / 5), x = (col - (cols - 1) / 2) * s * .78 - s / 2 + ((i * 7) % 3 - 1), y = -row * s * .12 - s / 2 + s * .12 + (col % 2) * s * .1; return `<span class="chip" data-v="${v}" style="--s:${s}px;transform:translate(${x}px,${y}px);z-index:${col * 10 + row}">${v}</span>`; }).join('');
  if (bounce && effects) [...el.children].forEach((c, i) => anim(c, [{ translate: `0 ${-6 - i * 3}px` }, { translate: '0 0' }], { duration: 260 + i * 25, easing: SPRING }));
}
function fly(v, from, to, ms = 420) {
  if (!effects) return Promise.resolve(); const s = 46, e = document.createElement('span'); e.className = 'chip chip-fly'; e.dataset.v = v; e.textContent = v; e.style.setProperty('--s', `${s}px`); game.append(e); const top = Math.min(from.cy, to.cy) - rnd(60, 130), j = rnd(-12, 12);
  const fr = Array.from({ length: 11 }, (_, i) => { const p = i / 10, y = (1 - p) ** 2 * from.cy + 2 * (1 - p) * p * top + p * p * to.cy; return { transform: `translate(${from.cx + (to.cx + j - from.cx) * p - s / 2}px,${y - s / 2}px) rotateX(${p * 540}deg) rotate(${p * 200}deg) scale(${1 + Math.sin(p * 3.14) * .25})` }; });
  return ended(e.animate(fr, { duration: ms, easing: 'cubic-bezier(.35,.1,.6,1)' }), ms).then(() => { e.remove(); snd.chip(); });
}

// ───────── La fila de Klaus ─────────
let ROWK = [];
function renderKlaus(fresh) {
  ROWK.forEach((k) => k.ctl?.destroy()); const box_ = $('klauses'); box_.innerHTML = '';
  ROWK = S.jokers.map((id) => {
    const el = klausCard(id); box_.append(el); const ctl = KlausWeb.create(el.querySelector('canvas'), { skin: id, state: 'idle', fps: 24, animations: effects });
    // Tocar un Klaus enseña lo que hace (en el móvil no hay ratón encima); con la fila llena en la tienda, lo cambia
    el.onclick = () => { if (swapAt) return swapAt(id); document.querySelectorAll('.joker.peek').forEach((x) => x !== el && x.classList.remove('peek')); el.classList.toggle('peek'); clearTimeout(el.peekT); el.peekT = setTimeout(() => el.classList.remove('peek'), 3200); ctl.playState('happy', 900); snd.flick(2); };
    return { id, el, ctl, ...KLAUS[id] };
  });
  for (let i = S.jokers.length; i < ROW; i++) { const e = document.createElement('span'); e.className = 'joker-empty'; e.setAttribute('aria-label', 'Hueco libre para otro Klaus'); box_.append(e); }
  if (fresh && effects) ROWK.forEach((k, i) => (fresh === true || fresh === k.id) && anim(k.el, [{ translate: '0 -160px', rotate: '-16deg' }, { translate: '0 0', rotate: '0deg' }], { duration: 560, delay: fresh === true ? i * 70 : 0, easing: SPRING, fill: 'backwards' }));
}
const pop = (el, text, cls = '') => { const p = el.querySelector(':scope > .pop'); if (!p) return; p.textContent = text; p.className = `pop ${cls}`; anim(p, [{ opacity: 1, scale: 0, rotate: '-20deg', translate: '-50% 8px' }, { opacity: 1, scale: 1.1, rotate: `${rnd(-8, 8)}deg`, translate: '-50% 0', offset: .22 }, { opacity: 1, scale: 1, rotate: '0deg', translate: '-50% -2px', offset: .72 }, { opacity: 0, scale: .9, translate: '-50% -22px' }], { duration: 820, easing: 'ease-out' }); };
const jolt = (j) => { j.ctl?.playState('celebrating', 1300); if (!effects) return; anim(j.el, [{ translate: '0 0', rotate: '0deg', scale: 1 }, { translate: '0 12px', rotate: '-9deg', scale: 1.22, offset: .16 }, { translate: '0 0', rotate: '5deg', scale: .95, offset: .5 }, { translate: '0 0', rotate: '0deg', scale: 1 }], { duration: 520, easing: 'ease-out' }); const b = box(j.el); fx.ring(b.cx, b.cy, j.acc, 62, 5); };

// ───────── Escenas ─────────
function phase(p) { S.phase = p; game.dataset.phase = p; $('sceneBet').hidden = p !== 'apuesta'; $('sceneQ').hidden = p !== 'pregunta'; $('sceneHand').hidden = !(p === 'mano' || p === 'puntuar'); }
function tickets() {
  $('tickets').className = 'tickets';
  $('tickets').innerHTML = Object.entries(LEVELS).map(([id, l]) => { const q = peekQ(id), n = l.max; return `<button class="ticket" type="button" data-l="${id}" aria-label="Pregunta ${l.es} de ${topicName(q)}: hasta ${l.max} cartas, la apuesta paga por ${num(l.pay)}"><strong lang="de">${l.de}</strong><small lang="de">${topicName(q)}</small>
      <span class="fan" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i >= l.min ? 'burn' : ''}" style="--k:${i - (n - 1) / 2}"></i>`).join('')}</span><em>hasta <b>${l.max}</b> cartas</em><em>paga <b>×${num(l.pay)}</b></em></button>`; }).join('');
  document.querySelectorAll('.ticket').forEach((b, i) => {
    const l = LEVELS[b.dataset.l]; b.onclick = () => !S.busy && ask(b.dataset.l);
    b.onpointerenter = () => { if (b.disabled) return; bg.want = l.tint; snd.tone(196 + i * 60, .1, .025); }; b.onpointerleave = () => { if (S.phase === 'apuesta' && !S.leaving) bg.want = bg.rest; b.style.transform = ''; };
    b.onpointermove = (e) => { if (e.pointerType !== 'mouse' || !effects || b.disabled) return; const r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; b.style.transform = `rotateY(${(x - .5) * 22}deg) rotateX(${(.5 - y) * 16}deg)`; b.style.setProperty('--gx', `${x * 100}%`); b.style.setProperty('--gy', `${y * 100}%`); };
    if (effects) anim(b, [{ translate: '0 -70vh', rotate: `${(i - 1) * 14}deg` }, { translate: '0 0', rotate: '0deg' }], { duration: 720, delay: i * 85, easing: SPRING, fill: 'backwards' });
  });
}
async function toBet(deal = true) {
  restore(); S.busy = true; S.leaving = false; S.level = null; S.max = 0; S.bet = Math.min(S.bank, 10); phase('apuesta'); bg.want = bg.rest; bg.heat = 0; tickets(); spot(true); readout(); hud();
  const run = S.run; if (deal) await draw(); if (run !== S.run) return; S.busy = false; hud(); readout(); duelTryStart();
}
/** La pregunta elegida se gira y se abre; las otras dos se caen de la mesa. */
async function openTicket(id) {
  S.leaving = true; $('tickets').className = 'tickets leaving'; const all = [...document.querySelectorAll('.ticket')], me = all.find((b) => b.dataset.l === id), a = box(me), c = box($('stageBox')); snd.slam(.22); snd.whoosh(.3, .07); fx.ring(a.cx, a.cy, `rgb(${LEVELS[id].tint.map((x) => x * 255).join(' ')})`, 170, 10); bg.pulse = 1; shake(.16); me.style.zIndex = 5;
  all.filter((b) => b !== me).forEach((b, i) => b.animate([{ translate: '0 0', rotate: '0deg' }, { translate: `${(b.offsetLeft < me.offsetLeft ? -1 : 1) * 70}px 90vh`, rotate: `${(b.offsetLeft < me.offsetLeft ? -1 : 1) * 40}deg` }], { duration: 420, delay: i * 40, easing: 'cubic-bezier(.5,-.35,.9,.6)', fill: 'forwards' }));
  me.style.transform = ''; await ended(me.animate([{ translate: '0 0', scale: 1, transform: 'rotateY(0deg)' }, { translate: `${(c.cx - a.cx) * .8}px ${(c.cy - a.cy) * .6}px`, scale: 1.14, transform: 'rotateY(0deg)', offset: .55 }, { translate: `${c.cx - a.cx}px ${c.cy - a.cy}px`, scale: 1.2, transform: 'rotateY(90deg)' }], { duration: 390, easing: 'ease-in', fill: 'forwards' }), 390); S.leaving = false;
}

// La mecha: cada carta jugable arde de derecha a izquierda
let fuse = null;
const jag = () => Array.from({ length: 11 }, () => rnd(-6, 6));
const poly = (b, j, off) => `polygon(0 0,${j.map((v, i) => `${(107 - b * 122 + v + off).toFixed(1)}% ${i * 10}%`).join(',')},0 100%)`;
async function ask(id, frozen) {
  const l = LEVELS[id], run = S.run, so = Object.keys(SUITS); S.busy = true; hud(); if (!frozen && effects && S.phase === 'apuesta') { await openTicket(id); if (run !== S.run) return; }
  const q = S.duel?.q ?? takeQ(id); S.level = id; S.q = q; S.lastBet = S.bet; S.sel.clear(); endDrag(); S.hand.forEach((c) => { c.b.hov = c.b.tx = c.b.ty = 0; }); phase('pregunta'); layoutHand(); readout(); S.busy = false; hud(); bg.want = l.tint; game.style.setProperty('--tint', `rgb(${l.tint.map((x) => Math.round(x * 255)).join(' ')})`);
  const F = $('fuse'); F.className = 'fuse'; F.innerHTML = Array.from({ length: l.max }, (_, i) => `<div class="fc${i < l.min ? ' safe' : ''}"><span class="ember"></span><span class="char"></span><span class="paper" style="color:${INK[so[i % 4]]}">${svgUse(so[i % 4])}</span></div>`).join('') + `<span class="secs" id="secs">${Math.round(l.secs * (boss()?.id === 'mecha' ? .55 : 1) * (S.hex?.bomb > 0 ? .55 : 1))}</span>`;
  const cs = [...F.querySelectorAll('.fc')]; cs.forEach((c) => { c.j = jag(); });
  $('qTopic').innerHTML = `<span lang="de">${l.de} · ${topicName(q)}</span> <span class="q-stake">${S.bet ? `con ${num(S.bet)} fichas en juego` : 'sin apuesta'}</span>`; $('qText').innerHTML = esc(q.p).replace(/_{2,}/, '<u>&nbsp;</u>'); $('qText').lang = q.es ? 'es' : 'de'; $('qText').classList.toggle('long', q.p.length > 60);
  // Hay preguntas con dos respuestas buenas («Sie ___» → kauft y kaufen): las dos cuentan como acierto
  const opts = q.f ? q.o.map((t, i) => ({ t, ok: i === q.a || !!q.k?.includes(i) })) : shuffle(q.o.map((t, i) => ({ t, ok: i === 0 || !!q.k?.includes(i) }))), O = $('opts'); O.style.setProperty('--cols', q.cols ?? opts.length); O.style.setProperty('--mcols', q.cols ?? (opts.length === 3 ? 3 : 2));
  O.innerHTML = opts.map((o, i) => `<button class="opt" type="button" lang="de"><kbd aria-hidden="true">${i + 1}</kbd>${esc(o.t)}</button>`).join(''); const ob = [...O.children]; ob.forEach((b, i) => { b.ok = opts[i].ok; b.onclick = () => answer(b); });
  if (effects && !frozen) { $('sceneQ').animate([{ transform: 'perspective(900px) rotateY(-88deg) scale(1.1)' }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.9,.3,1.2)' }); cs.forEach((c, i) => { anim(c, [{ scale: 0, rotate: '-40deg' }, { scale: 1, rotate: '0deg' }], { duration: 460, delay: 130 + i * 58, easing: SPRING, fill: 'backwards' }); setTimeout(() => run === S.run && snd.up(i), 150 + i * 58); }); ob.forEach((b, i) => anim(b, [{ translate: '0 40px', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 420, delay: 190 + i * 50, easing: SPRING, fill: 'backwards' })); }
  const bomb = !S.duel && S.hex?.bomb > 0; if (bomb) S.hex.bomb--; const fog = !S.duel && S.hex?.fog > 0; if (fog) S.hex.fog--;
  O.classList.toggle('fog', fog); if (fog) setTimeout(() => { if (run === S.run) { O.classList.remove('fog'); snd.whoosh(.3, .06); } }, 3000);
  if (bomb || fog) $('qTopic').insertAdjacentHTML('beforeend', ` <span class="q-hex">${bomb ? '<span lang="de">Zeitbombe</span>: mecha rápida' : ''}${bomb && fog ? ' · ' : ''}${fog ? '<span lang="de">Nebel</span>: respuestas tapadas 3 s' : ''}</span>`);
  const secs = Math.round(l.secs * (boss()?.id === 'mecha' && !S.duel ? .55 : 1) * (bomb ? .55 : 1)), T = secs * 1000, nb = l.max - l.min, a = T * .22, seg = (T * .86 - a) / nb, me = fuse = { left: l.max, done: false, t0: Infinity, extra: 0, lit: false };
  const alive = () => run === S.run && fuse === me && !me.done && S.phase === 'pregunta';
  (async () => { // los Klaus que actúan al salir la pregunta; la mecha prende después
    if (!frozen) { await sleep(effects ? 560 : 60); for (const j of ROWK) if (j.question && alive()) await j.question({ fuse: F, opts: ob, alive, at: () => box(j.el), jolt: () => jolt(j), freeze: (ms) => { me.extra += ms; me.thaw = () => j.thaw({ fuse: F }); }, ms: j.freezeMs }); }
    if (alive()) me.t0 = performance.now() + (frozen ? 0 : me.extra);
  })();
  const tick = (dt, now) => {
    if (!alive()) { loops.delete(tick); snd.mute(); return; }
    const t = frozen ? T * frozen : Math.max(0, now - me.t0); let left = l.max, hot = null;
    if (!me.lit && (frozen || now >= me.t0)) { me.lit = true; if (!frozen) { me.thaw?.(); snd.match(); const r = box($('secs')); fx.burst(r.x - 6, r.cy, ['#FFD27A', '#FF7A2A'], 16, .8); } }
    for (let k = 0; k < nb; k++) { const c = cs[l.max - 1 - k], b = clamp((t - a - k * seg) / seg, 0, 1); if (b >= 1) left--; if (b > 0 && c.b !== 1) { c.b = b; const [e, ch, p] = c.children; e.style.clipPath = poly(b, c.j, 5); ch.style.clipPath = poly(b, c.j, 2.5); p.style.clipPath = poly(b, c.j, 0); if (b >= 1) c.classList.add('out'); else hot = { c, b }; } }
    const heat = Math.min(1, t / T) ** 1.6, fr = box(F), end = box($('secs')); bg.heat = heat;
    if (hot) { const r = box(hot.c), x = r.x + r.w * (1.07 - hot.b * 1.22); if (Math.random() < .8) fx.spark(x, r.y + rnd(0, r.h), 1 + (heat > .5)); if (Math.random() < .4) fx.flame(x, r.y + rnd(0, r.h), 3, 1, .6); snd.sizzle(.05 + heat * .08); } else if (me.lit && t < a) { fx.spark(fr.x + fr.w - (t / a) * 26 - (fr.x + fr.w - end.x), fr.cy, 1); snd.sizzle(.035); } else snd.mute();
    if (left !== me.left) { const r = box(cs[left]); me.left = left; snd.burn(); shake(.26); vib(25); fx.smoke(r.cx, r.cy, 7); fx.embers(r.cx, r.cy, 10); punch(F, 1.05, 1.2, 360); }
    const s = Math.max(0, Math.ceil((T - t) / 1000)), se = $('secs'); if (se.textContent !== String(s)) { se.textContent = s; const low = s <= 5; se.classList.toggle('low', low); if (low && !frozen) { snd.heart(); vib(18); punch(se, 1.45); shove(0, 3); effects && $('danger').animate([{ opacity: .85 }, { opacity: .25 }], { duration: 900, easing: 'ease-out', fill: 'forwards' }); } }
    const r1 = hot ? box(hot.c) : null; F.style.setProperty('--cord', t < a ? (t / a) * 26 : r1 ? fr.x + fr.w - r1.x - r1.w * (1 - hot.b) : 0);
    if (t >= T) { loops.delete(tick); answer(null); }
  };
  loops.add(tick);
}
const calm = () => { snd.mute(); $('danger').getAnimations().forEach((x) => x.cancel()); };
async function answer(btn) {
  if (!fuse || fuse.done || btn?.disabled) return; fuse.done = true; calm();
  // Engel: una vez por ronda un fallo cuenta como acierto · Null: si fallas, juegas 2 cartas. Las estadísticas usan la respuesta real.
  const run = S.run, l = LEVELS[S.level], real = !!btn?.ok, angel = !real && S.jokers.includes('engel') && !S.engelUsed, ok = real || angel, F = $('fuse'), fcs = [...F.querySelectorAll('.fc')];
  if (angel) S.engelUsed = true; S.angel = angel; S.ok = ok; S.answered++; S.runAns = (S.runAns ?? 0) + 1; if (real) { S.correct++; S.runOk++; } { const tq = (S.tq[S.q.t] ??= [0, 0]); tq[1]++; if (real) tq[0]++; }
  S.late = !btn; S.intact = real && fuse.left === l.max; S.max = ok ? Math.max(angel ? 2 : 1, fuse.left) : (S.jokers.includes('null') ? 2 : 1); S.busy = true; S.streak = real ? S.streak + 1 : 0; hud();
  [...$('opts').children].forEach((b) => { b.disabled = true; if (b.dataset.state !== 'out') b.dataset.state = b.ok ? 'correct' : b === btn ? 'wrong' : 'off'; });
  ROWK.forEach((k) => k.ctl.playState(ok ? 'happy' : 'confused', 1400));
  if (ok) {
    const r = box(btn ?? $('opts')); if (angel) { const j = ROWK.find((x) => x.id === 'engel'); if (j) { jolt(j); pop(j.el, '¡salvado!'); } } hitstop(70); shake(.34); vib(20); snd.good(); snd.slam(.16); bg.pulse = 1.3; fx.ring(r.cx, r.cy, '#5fd38d', 190, 10); fx.burst(r.cx, r.cy, ['#5fd38d', '#fff'], 26, 1.2); punch(btn, 1.16, -1.5, 620);
    // «Richtig!» encima de la respuesta; con racha, la racha se canta
    callout(`<b lang="de">${angel ? 'Engel!' : S.intact ? 'Blitzschnell!' : 'Richtig!'}</b>${S.streak >= 3 ? `<small>${S.streak} seguidas</small>` : ''}`, { at: { x: r.cx, y: r.y - 12 }, cls: 'ok-call', ms: 900, size: .8 });
    if (S.streak >= 3 && S.streak % 2 === 1) { const t = box($('stageBox')); fx.emit(() => fx.flame(r.cx, r.y, r.w * .6, 1, 1.1), 700); fx.burst(t.cx, r.y, ['#FF7A2A', '#E9B949'], 20, 1); }
    if (effects) [...$('opts').children].filter((b) => b !== btn).forEach((b, i) => b.animate([{ translate: '0 0', rotate: '0deg', opacity: .5 }, { translate: `${rnd(-30, 30)}px 60vh`, rotate: `${rnd(-30, 30)}deg`, opacity: 0 }], { duration: 560, delay: 60 + i * 50, easing: 'cubic-bezier(.5,-.3,.9,.6)', fill: 'forwards' }));
    await sleep(effects ? 260 : 60); for (let i = 0; i < S.max; i++) { if (run !== S.run) return; const r2 = box(fcs[i]); punch(fcs[i], 1.3, -5); snd.hit(i); fx.burst(r2.cx, r2.cy, '#E9B949', 6, .7); await sleep(effects ? 78 : 5); } await sleep(effects ? 280 : 200);
  } else {
    snd.bad(); crt.tear(340, .17); shake(.75); vib([40, 30, 60]); bg.heat = 1; bg.pulse = .6; if (btn) anim(btn, [{ translate: '-12px 0' }, { translate: '11px 0' }, { translate: '-8px 0' }, { translate: '5px 0' }, { translate: '0 0' }], { duration: 330 });
    { const r = box(btn ?? $('opts')); flash('#FF3832', .2, 360); callout(`<b lang="de">${S.late ? 'Zeit um!' : 'Falsch!'}</b>`, { at: { x: r.cx, y: r.y - 12 }, cls: 'ko-call', ms: 1000, size: .8 }); }
    fcs.slice(1).forEach((c, i) => { const r = box(c); setTimeout(() => { if (run !== S.run) return; if (!c.classList.contains('out')) { fx.embers(r.cx, r.cy, 12); fx.smoke(r.cx, r.cy, 3); } c.animate?.([{ opacity: 1, translate: '0 0', rotate: '0deg' }, { opacity: 0, translate: `${rnd(-20, 20)}px 80px`, rotate: `${rnd(-60, 60)}deg` }], { duration: 460, easing: 'ease-in', fill: 'forwards' }); }, i * 55); }); await sleep(1150);
  }
  if (run !== S.run) return; const from = fcs.slice(0, S.max).map(box), bet = S.bet, a = box($('spot')), to = box($('bankv')), vis = $('bet').offsetParent !== null; // la apuesta vuelve multiplicada o se quema
  if (ok) S.bank += Math.round(bet * (l.pay - 1)); else { S.bank -= bet; if (vis) { fx.embers(a.cx, a.cy, 34); fx.smoke(a.cx, a.cy, 8); snd.burn(); } } S.bet = ok ? bet : 0; const keep = bankShown; hand(ok, bet, l, from); bankTo = keep; if (!ok) spot();
  if (ok) { S.bet = 0; spot(); $('betv').textContent = '0'; const list = chipsFor(Math.round(bet * l.pay)).slice(0, 12); await Promise.all(list.map((v, i) => sleep(i * 48).then(() => fly(v, vis ? a : box($('verdict')), $('bank').offsetParent ? to : box($('score')), 400)).then(() => { if (run !== S.run) return; bankTo = S.bank - Math.round((1 - (i + 1) / list.length) * bet * l.pay); punch($('bankv'), 1.2, 0, 260); }))); }
  else { const used = []; for (const j of ROWK) if (j.fail && run === S.run) { const k = makeCtx(j, run, [], null); used.push({ k }); await j.fail(k); } await sleep(effects ? 620 : 10); setTimeout(() => clean(used), effects ? 500 : 0); }
  if (run === S.run) hud();
}
function hand(ok, bet, l, from = []) {
  phase('mano'); bg.want = ok ? bg.rest : [.45, .08, .06]; bg.heat = 0; const v = $('verdict'), cards = S.max === 1 ? '1 carta' : `hasta ${S.max} cartas`, right = rightOf(S.q); v.className = `verdict ${ok ? 'ok' : 'ko'}`;
  v.innerHTML = S.angel ? `<strong>Engel te salva: juegas ${cards}</strong><p>Era «<b lang="de">${esc(right)}</b>». ${esc(S.q.x)}</p>` : ok ? `<strong>Richtig! Juegas ${cards}${bet ? ` y ganas ${num(Math.round(bet * (l.pay - 1)))} fichas` : ''}</strong><p>${esc(S.q.x)}</p>` : `<strong>${S.late ? 'Zeit um!' : 'Falsch.'} Solo juegas 1 carta${bet ? ` y pierdes ${num(bet)} fichas` : ''}</strong><p>Era «<b lang="de">${esc(right)}</b>». ${esc(S.q.x)}</p>`; punch(v.firstChild, 1.14, ok ? -1 : 1, 560);
  $('slots').innerHTML = Array.from({ length: l.max }, (_, i) => `<div class="slot${i < S.max ? '' : ' gone'}"></div>`).join('');
  // Las cartas que se salvaron de la mecha se convierten en tus huecos de juego
  if (effects) [...$('slots').children].slice(0, S.max).forEach((s, i) => { const b = box(s), f = from[i]; if (!f) return; anim(s, [{ translate: `${f.cx - b.cx}px ${f.cy - b.cy}px`, scale: f.w / b.w, backgroundColor: '#F2F1EE' }, { translate: '0 0', scale: 1, backgroundColor: 'rgba(233,185,73,.07)' }], { duration: 620, delay: i * 45, easing: SPRING, fill: 'backwards' }); });
  S.busy = false; readout(); hud(); layoutHand();
}

// ───────── Puntuar ─────────
const bump = (el, v) => { el.textContent = num(v); punch(el, 1.42, rnd(-7, 7), 420); };
function makeCtx(j, run, cards, h) {
  const k = { ok: S.ok, intact: S.intact, level: S.level, bet: S.lastBet, streak: S.streak, cards, rest: h ? cards.filter((c) => !h.used.includes(c)) : [], used: h ? cards.filter((c) => h.used.includes(c)) : [], hid: h?.id, saved: S.max, hands: S.hands, handsMax: S.handsMax, discards: S.discards, discMax: S.discMax, runOk: S.runOk, bank: S.bank, row: S.jokers.length, boss: !!boss(),
    chips: (n) => { S.bank = Math.max(0, S.bank + n); bankTo = S.bank - S.bet; pop(j.el, `${n > 0 ? '+' : ''}${n} fichas`, n < 0 ? 'is-neg' : 'is-pts'); n < 0 ? snd.down() : snd.chip(); }, pts: $('pts'), mult: $('mult'), trash: [], value, alive: () => run === S.run, at: () => box(j.el), jolt: () => jolt(j), pop: (t, c) => pop(j.el, t, c), lab: (c, t) => c.el.isConnected && pop(c.el, t),
    refund: (n, at) => { S.bank += n; pop(j.el, `+${n}`, 'is-pts'); const to = box($('bankv')); chipsFor(n).slice(0, 8).forEach((v, i) => setTimeout(() => run === S.run && fly(v, at, $('bank').offsetParent ? to : box(j.el), 420), 120 + i * 55)); setTimeout(() => { if (run === S.run) bankTo = S.bank - S.bet; }, 560); },
    cut: (c, i) => { if (!effects) { c.el.remove(); bodies.delete(c.b); return; } ['polygon(-5% -5%,105% -5%,105% 36%,-5% 62%)', 'polygon(-5% 62%,105% 36%,105% 105%,-5% 105%)'].forEach((cp, q) => { const e = c.el.cloneNode(true); e.className = 'card half'; e.setAttribute('aria-hidden', 'true'); e.tabIndex = -1; e.querySelector('.card-in').style.clipPath = cp; e.style.zIndex = 62; cardsEl.append(e); const b = body(e); jump(b, { x: c.b.x, y: c.b.y, r: c.b.r, s: c.b.s, f: 0, h: .3 }); toss(b, q ? rnd(120, 320) : rnd(-320, -120), q ? rnd(-200, 0) : rnd(-620, -420), q ? rnd(90, 220) : rnd(-260, -120)); }); c.el.remove(); bodies.delete(c.b); void i; } };
  return k;
}
async function play() {
  const cs = S.hand.filter((c) => S.sel.has(c.id)); if (S.busy || !cs.length || cs.length > S.max) return; endDrag();
  const run = S.run, h = evaluate(cs), alive = () => run === S.run; S.busy = true; S.hands--; phase('puntuar'); S.hand = S.hand.filter((c) => !cs.includes(c)); S.sel.clear(); hud(); readout(h); layoutHand(); snd.whoosh(.28, .08);
  { // La jugada se canta en grande mientras las cartas caen; cuanto mejor es, más fuerte
    const r = ORDER.indexOf(h.id), sb = box($('slots')); if (r > 0) callout(`<b lang="de">${h.de}</b><small>${h.es}${h.lv ? ` · nivel ${h.lv + 1}` : ''}</small>`, { at: { x: sb.cx, y: sb.y - 6 }, cls: `hand-call r${r}`, ms: 1000 + r * 60, size: 1 + r * .07 });
    if (r >= 3) { shake(.12 + r * .03); bg.pulse = .5 + r * .12; fx.burst(sb.cx, sb.y, ['#E9B949', '#FF3832', '#fff'], 10 + r * 4, .9 + r * .08); } if (r >= 5) flash('#E9B949', .18 + r * .02); }
  const lst = [...$('slots').children].slice(0, S.max), off = Math.max(0, Math.floor((lst.length - cs.length) / 2));
  for (const [i, c] of cs.entries()) { // cada carta cae en su hueco con peso
    c.el.disabled = true; c.b.hov = c.b.tx = c.b.ty = c.b.idle = 0; c.el.setAttribute('aria-pressed', 'false'); const b = box(lst[i + off]); aim(c.b, { x: b.cx - c.el.offsetWidth / 2, y: b.cy - c.el.offsetHeight / 2, r: 0, s: b.w / c.el.offsetWidth, h: 0, f: 0 }); c.b.vh = 11; c.el.style.zIndex = 40 + i;
    setTimeout(() => { if (!alive()) return; snd.land(); shake(.1); shove(0, 3); fx.smoke(b.cx, b.y + b.h, 3, 'rgba(233,185,73,.5)'); }, effects ? 190 : 0); if (effects) await sleep(72);
  }
  await sleep(effects ? 330 : 60); if (!alive()) return;
  const M = { pts: h.pts, mult: h.mult, n: 0 }, rest = cs.filter((c) => !h.used.includes(c)), beat = (ms) => sleep(effects ? ms : 12); rest.forEach((c) => { c.el.classList.add('dim'); aim(c.b, { s: c.b.t.s * .95, h: 0 }); }); if (rest.length) { snd.down(); await beat(130); }
  const trig = async (c) => { const v = value(c), b = box(c.el); M.pts += v; M.n++; kick(c.b); pop(c.el, `+${v}`); bump($('pts'), M.pts); snd.hit(M.n - 1); shake(.1 + M.n * .022); vib(8); bg.pulse = Math.max(bg.pulse, .3 + M.n * .06); fx.ring(b.cx, b.cy, '#E9B949', 74, 5, 3); fx.burst(b.cx, b.cy, ['#E9B949', '#FFE3A0'], 9 + M.n, .9); await beat(Math.max(95, 235 - M.n * 19)); };
  const ctxs = ROWK.map((j) => { const k = makeCtx(j, run, cs, h); k.trig = trig; k.addPts = (n) => { M.pts += n; pop(j.el, `+${n}`, 'is-pts'); bump($('pts'), M.pts); snd.hit(Math.min(12, ++M.n)); }; k.addMult = (n) => { M.mult += n; pop(j.el, `+${n}`); bump($('mult'), M.mult); snd.tone(330 * 2 ** (Math.min(12, ++M.n) / 12), .22, .07, { type: 'square' }); }; k.times = (n) => { M.mult *= n; pop(j.el, `×${num(n)}`); bump($('mult'), M.mult); M.n++; }; return { j, k }; });
  for (const [i, c] of cs.filter((x) => h.used.includes(x)).entries()) { await trig(c); if (!alive()) return; if (!i) for (const { j, k } of ctxs) if (j.again) { await j.again(k, c); if (!alive()) return; } }
  for (const step of ['rest', 'score']) for (const { j, k } of ctxs) if (j[step]) { const did = await j[step](k); if (!alive()) return clean(ctxs); if (did) await beat(330); }
  if (!alive()) return clean(ctxs); await beat(160);
  const gain = Math.round(M.pts * M.mult), from = S.score, won = from + gain >= S.goal; await clash(gain, run); clean(ctxs); if (!alive()) return;
  if (S.duel) return duelScored(gain, cs);
  S.total += gain; $('total').textContent = num(Math.round(S.total)); punch($('total'), 1.3, -3, 520); void roomReport();
  { // Según lo que pesa la mano frente al objetivo de la ronda: Gut! · Stark! · Wahnsinn!
    const q = gain / S.goal, tier = q >= 1 ? ['Wahnsinn!', 't3'] : q >= .6 ? ['Stark!', 't2'] : q >= .3 ? ['Gut!', 't1'] : null;
    if (tier) { const rb = box($('read')); callout(`<b lang="de">${tier[0]}</b>`, { at: { x: rb.cx, y: rb.cy - 8 }, cls: `tier ${tier[1]}`, ms: 1300 }); if (tier[1] === 't3') { flash('#fff', .35, 420); crt.noise(200, .14); [0, 4, 7, 12, 16].forEach((n, i) => snd.tone(523 * 2 ** (n / 12), .3, .05, { at: i * .05 })); } else snd.up(tier[1] === 't2' ? 9 : 6); }
  }
  // El total vuela al marcador y el marcador sube a golpes
  const D = effects ? clamp(380 + gain * .7, 420, 1150) : 40, t0 = performance.now(); let tk = 0;
  await new Promise((done) => { const f = (dt, now) => { if (!alive()) { loops.delete(f); return done(); } const p = clamp((now - t0) / D, 0, 1), e = 1 - (1 - p) ** 2.4; setScore(from + gain * e); if (now - tk > 42 && p < 1) { tk = now; snd.count(Math.min(1, S.score / S.goal)); shove(0, 1.2); } if (p >= 1) { loops.delete(f); done(); } }; loops.add(f); });
  if (!alive()) return; punch($('score'), 1.34, -2, 620); snd.slam(.26); shake(won ? .55 : .24); const sb = box($('score')); fx.ring(sb.cx, sb.cy, won ? '#E9B949' : '#F2F1EE', won ? 200 : 110, 8); hud();
  await beat(won ? 760 : 420); if (!alive()) return; throwAway(cs.filter((c) => c.el.isConnected)); readout(null); await beat(won ? 520 : 260); if (!alive()) return;
  if (S.saved) return toBet(); if (won) return end(true); if (S.hands < 1) return end(false); toBet();
}
const clean = (ctxs) => ctxs.forEach(({ k }) => k.trash.forEach((e) => { const x = e.animate?.([{ opacity: 1 }, { opacity: 0, scale: .6 }], { duration: 180, fill: 'forwards' }); x ? x.finished.catch(() => {}).then(() => e.remove()) : e.remove(); }));
/** Puntos y mult chocan de frente: ahí nace el total. */
async function clash(total, run) {
  const p = $('pts'), m = $('mult'), T = $('boom'), R = $('read'); T.textContent = num(total); if (!effects) return;
  const a = box(p), b = box(m), cx = (a.x + b.x + b.w) / 2, cy = a.cy, o = { duration: 330, easing: 'cubic-bezier(.55,-.75,.85,.4)', fill: 'forwards' }, big = clamp(Math.log10(Math.max(10, total)) / 3.4, .3, 1); snd.whoosh(.3, .1);
  const an = [p.animate([{ translate: '0 0', rotate: '0deg' }, { translate: `${cx - a.cx - a.w * .3}px 0`, rotate: '10deg' }], o), m.animate([{ translate: '0 0', rotate: '0deg' }, { translate: `${cx - b.cx + b.w * .3}px 0`, rotate: '-10deg' }], o)]; await sleep(318); if (run !== S.run) return an.forEach((x) => x.cancel());
  snd.clash(); hitstop(95); shake(.3 + big * .5); vib(45); bg.pulse = .8 + big * 1.1; crt.noise(130, .1 + big * .08); fx.ring(cx, cy, '#fff', 120 + big * 160, 16, 2.6); fx.ring(cx, cy, '#E9B949', 80 + big * 110, 9, 1.9); fx.burst(cx, cy, ['#E9B949', '#FF3832', '#fff'], 30 + Math.round(big * 50), 1.1 + big); [...bodies].forEach((c) => !c.free && kick(c, .25 + big * .35));
  R.classList.add('boom'); an.forEach((x) => x.cancel()); T.style.left = `${cx}px`; T.style.top = `${cy}px`; T.hidden = false; T.getAnimations().forEach((x) => x.cancel()); anim(T, [{ translate: '-50% -50%', scale: 2.7, rotate: '-9deg' }, { translate: '-50% -50%', scale: 1, rotate: '0deg' }], { duration: 560, easing: SPRING, fill: 'forwards' }); await sleep(560 + big * 160);
  if (run === S.run) { const s = box($('score')); fx.stream({ cx, cy, w: 90 }, s, 26 + Math.round(big * 50)); snd.whoosh(.26, .1); await ended(T.animate([{ translate: '-50% -50%', scale: 1 }, { translate: `calc(-50% + ${(cx - s.cx) * .12}px) calc(-50% + 22px)`, scale: 1.12, offset: .28 }, { translate: `calc(-50% + ${s.cx - cx}px) calc(-50% + ${s.cy - cy}px)`, scale: .45 }], { duration: 360, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }), 360); }
  T.hidden = true; R.classList.remove('boom');
}
async function discard() {
  const cs = S.hand.filter((c) => S.sel.has(c.id)); if (S.busy || !cs.length || S.discards < 1) return; const run = S.run; S.busy = true; S.discards--; snd.whoosh(.3, .09); shove(10, 0); throwAway(cs, 1); readout(null); hud(); layoutHand(); await sleep(effects ? 240 : 20); if (run !== S.run) return; await draw(); if (run !== S.run) return; S.busy = false; hud(); readout();
}

// ───────── Final de ronda: recompensa y tienda · Fin de la partida ─────────
let endK = null, swapAt = null, picks = [];
function end(won) {
  const run = S.run; calm(); picks.forEach((p) => p.destroy()); picks = []; $('barman').hidden = true; $('endPick').innerHTML = ''; $('endPick').hidden = true; $('end').hidden = false; $('end').dataset.won = won; $('end').dataset.shop = 'false';
  phase(won ? 'gana' : 'pierde'); bg.want = won ? [.91, .66, .22] : [.4, .06, .05]; bg.pulse = 1.4;
  endK ??= KlausWeb.create($('endKlaus'), { skin: 'royal', state: 'celebrating', fps: 30, animations: effects }); endK.setSkin(won ? 'royal' : 'default'); endK.setState(won ? 'celebrating' : 'motivating'); punch($('endKlaus'), .2, won ? -30 : 0, 760);
  if (won) {
    const left = S.hands, perHand = 10 * left, interest = Math.min(5, Math.floor(S.bank / 25)), exam = boss() ? 15 : 0, gift = S.jokers.includes('bescherung') ? 15 : 0, gain = 20 + perHand + interest + exam + gift; S.bank += gain; S.rerolls = 0;
    // Cuenta del bar: cada línea entra con su tintineo y al final las fichas vuelan a tu montón
    const lines = [['Ronda superada', 20], left && [`${left} ${left === 1 ? 'mano' : 'manos'} sin usar`, perHand], interest && ['Interés por ahorrar', interest], exam && ['Prüfung aprobada', exam], gift && ['Bescherung', gift]].filter(Boolean);
    $('endP').innerHTML = `<span class="sum-head">Ronda ${S.stage} · <b>${num(Math.round(S.score))}</b> de ${num(S.goal)} puntos</span><span class="receipt" role="list">${lines.map(([t, v]) => `<span class="rc" role="listitem"><span>${t}</span><i></i><b>+${v}</b></span>`).join('')}<span class="rc rc-total" role="listitem"><span>Cobras</span><i></i><b>+${gain}</b></span></span>`;
    $('endB').textContent = 'Ir a la tienda'; $('endB').className = 'key key-red'; $('endB').onclick = () => shop(run);
    slam($('endT'), 'Geschafft!'); snd.win(); void roomReport();
    if (effects) {
      bankTo = S.bank - gain; const rows = [...$('endP').querySelectorAll('.rc')];
      rows.forEach((r, i) => { r.style.opacity = 0; setTimeout(() => { if (run !== S.run || !r.isConnected) return; r.style.opacity = ''; anim(r, [{ translate: '-40px 0', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 360, easing: SPRING }); const b = r.querySelector('b'), v = Number(b.textContent.slice(1)); const last = i === rows.length - 1;
        if (last) { snd.slam(.22); shake(.22); punch(b, 1.5, -4, 560); const p = box(b), to = box($('bank').offsetParent ? $('bankv') : $('total')); /* en el móvil el montón no se ve: las fichas van al marcador de la partida */ fx.ring(p.cx, p.cy, '#E9B949', 90, 6); chipsFor(gain).slice(0, 10).forEach((c, k) => setTimeout(() => run === S.run && fly(c, p, to, 460).then(() => { if (run === S.run) { bankTo = S.bank - Math.round(gain * (1 - (k + 1) / Math.min(10, chipsFor(gain).length))); } }), 260 + k * 60)); setTimeout(() => { if (run === S.run) bankTo = S.bank; }, 1200); }
        else { snd.chip(); snd.up(i); countUp(b, v, 300).then(() => { if (b.isConnected) b.textContent = `+${v}`; }); } }, 700 + i * 260); });
    } else bankTo = S.bank;
    if (effects) { const g = gr(); for (let i = 0; i < 6; i++) setTimeout(() => run === S.run && !$('end').hidden && $('end').dataset.shop !== 'true' && fx.suits(g.width * rnd(.1, .9), -20, 16), i * 260); }
    setTimeout(() => run === S.run && $('endB').focus({ preventScroll: true }), 400);
  } else {
    const record = S.total > S.best; S.over = true; S.best = Math.max(S.best, S.total); void roomReport();
    // Resumen de la partida: tres cifras que cuentan hacia arriba
    $('endP').innerHTML = `<span class="sum-head">Te faltaron <b>${num(Math.max(1, Math.round(S.goal - S.score)))}</b> puntos en la ronda ${S.stage}</span><span class="stats"><span><b data-n="${S.stage - 1}">${S.stage - 1}</b>${S.stage - 1 === 1 ? 'ronda superada' : 'rondas superadas'}</span><span><b data-n="${Math.round(S.total)}">${num(Math.round(S.total))}</b>puntos${record && S.runs > 1 ? ' · ¡récord!' : ''}</span><span><b data-n="${S.runOk}">${S.runOk}</b>${S.runOk === 1 ? 'acierto' : 'aciertos'}${S.runAns ? ` de ${S.runAns}` : ''}</span></span><span class="sum-foot">${S.best > S.total ? `Tu mejor partida: <b>${num(Math.round(S.best))}</b>. ` : ''}${S.mode === 'room' ? 'En el ranking cuenta tu mejor partida: ¡a por otra!' : '¡A por otra!'}</span>`;
    $('endB').textContent = 'Otra partida'; $('endB').className = 'key key-red'; $('endB').onclick = () => next(false);
    slam($('endT'), 'Fast!'); snd.lose(); crt.tear(360, .2); $('endB').focus({ preventScroll: true });
    if (effects) { throwAway(S.hand.filter((c) => c.el?.isConnected), 0); $('endP').querySelectorAll('.stats b').forEach((b, i) => setTimeout(() => run === S.run && countUp(b, Number(b.dataset.n), 700).then(() => b.isConnected && punch(b, 1.3, -3, 420)), 500 + i * 220)); }
  }
}
// La tienda (Klaus-Laden y su barman) vive en shop.js.
async function next(won) {
  const run = S.run; if (S.going) return; S.going = true; swapAt = null; $('klauses').classList.remove('swap'); await crt.off(); S.going = false; if (run !== S.run) return;
  picks.forEach((p) => p.destroy()); picks = [];
  if (won) { S.stage++; S.goal = goalFor(S.stage); reset(); } else newRun();
  crt.on();
}
function clear(first) { S.run++; if (fuse) fuse.done = true; calm(); endDrag(); bodies.clear(); cardsEl.innerHTML = ''; S.hand = []; S.sel.clear(); $('end').hidden = true; $('gal').hidden = true; swapAt = null; $('klauses').classList.remove('swap'); $('boom').hidden = true; $('read').classList.remove('boom'); document.querySelectorAll('.proj,.slash,.chalk,.eq,.chip-fly').forEach((e) => e.remove()); phys.floatTo = 0; bg.warpTo = 0; fx.clear(); S.deck = freshDeck(first); }
function reset() {
  clear(); S.score = 0; S.engelUsed = false; const b = boss(); S.handsMax = BASE_HANDS + S.plusH; S.discMax = b?.id === 'descarte' ? 0 : BASE_DISC + S.plusD; S.hands = S.handsMax; S.discards = S.discMax;
  S.plusH = 0; if (b?.id !== 'descarte') S.plusD = 0; // el descarte comprado no se pierde en la Prüfung sin descartes
  toBet(); const run = S.run; if (b) setTimeout(() => run === S.run && announceBoss(b), effects ? 900 : 100); else if (effects) setTimeout(() => run === S.run && announceRound(), 650);
}
/** Cada ronda se presenta: «Runde 2» y el objetivo que cae como un sello. */
function announceRound() {
  const e = document.createElement('div'); e.className = 'boss-banner round-banner'; e.setAttribute('aria-hidden', 'true');
  e.innerHTML = `<b></b><span>Objetivo <strong>${num(S.goal)}</strong> puntos</span>`; game.append(e); slam(e.firstChild, `Runde ${S.stage}`, { gap: 45, hit: .1 });
  const s = e.querySelector('span'); anim(s, [{ opacity: 0, scale: .6 }, { opacity: 1, scale: 1 }], { duration: 420, delay: 420, easing: SPRING, fill: 'backwards' }); setTimeout(() => { snd.slam(.16); bg.pulse = .7; }, 440);
  setTimeout(() => { e.classList.add('out'); setTimeout(() => e.remove(), 500); }, 1500);
}
/** Partida nueva: ronda 1, fichas y Klaus de salida. En una sala, la semilla de cada partida es la misma para toda la clase. */
function newRun() {
  S.runs++; S.seed = `${S.base}:${S.runs}`; S.stage = 1; S.goal = goalFor(1); S.total = 0; S.bank = START_BANK; bankShown = bankTo = START_BANK; S.streak = 0; S.lv = {}; S.plusH = S.plusD = 0; S.over = false; S.runOk = 0; S.runAns = 0; S.shield = 0; S.hex = {};
  S.jokers = [START_KLAUS]; buildQueues(); renderKlaus(true); reset();
}
function startGame({ base, topics, mode, best = 0, runs = 0, correct = 0, answered = 0, tq = {} }) {
  for (const p of document.querySelectorAll('.panel:not(.rules)')) p.hidden = true; game.dataset.panel = ''; game.dataset.mode = mode;
  homeK?.setAnimationsEnabled(false); lobbyK?.setAnimationsEnabled(false); // los Klaus de los paneles escondidos dejan de dibujar
  Object.assign(S, { base, topics: topics.length ? topics : Object.keys(GROUPS), mode, best, runs, correct, answered, tq: structuredClone(tq) }); $('mHome').textContent = mode === 'room' ? 'Salir de la sala' : 'Salir al inicio';
  newRun(); void crt.on();
}

// ───────── Guía de los Klaus (solo consulta: se compran en la tienda) ─────────
let gal = [];
function gallery() {
  gal.forEach((c) => c.destroy()); gal = []; const G = $('galGrid'); G.innerHTML = ''; $('gal').hidden = false;
  $('galN').textContent = 'Se compran en la tienda, entre ronda y ronda. Caben 5 en tu fila; pasa el ratón o toca para ver qué hace cada uno.';
  Object.keys(KLAUS).sort((x, y) => PRICE[KLAUS[x].rar] - PRICE[KLAUS[y].rar]).forEach((id, i) => {
    const w = document.createElement('div'); w.className = 'gal-it'; const b = klausCard(id, true), t = document.createElement('span'); t.className = 'price'; t.textContent = `${PRICE[KLAUS[id].rar]} fichas`; w.append(b, t); G.append(w);
    const ctl = KlausWeb.create(b.querySelector('canvas'), { skin: id, state: 'idle', fps: 24, animations: false }); gal.push(ctl);
    b.addEventListener('pointerenter', () => ctl.setAnimationsEnabled(effects)); b.addEventListener('pointerleave', () => ctl.setAnimationsEnabled(false));
    if (effects) anim(w, [{ opacity: 0, translate: '0 50px' }, { opacity: 1, translate: '0 0' }], { duration: 500, delay: i * 30, easing: SPRING, fill: 'backwards' });
  });
  $('galB').textContent = 'Volver'; $('galB').onclick = () => { gal.forEach((c) => c.destroy()); gal = []; $('gal').hidden = true; };
}
function restore() { if (!S.saved) return; Object.assign(S, S.saved); S.saved = null; renderKlaus(); }

// ───────── Arranque ─────────
$('chips').innerHTML = [5, 10, 25, 50].map((v) => `<button class="chip" type="button" data-v="${v}" aria-label="Apostar ${v} más">${v}</button>`).join('') + '<button class="chip chip-all" type="button" data-v="all" aria-label="Apostarlo todo">Todo</button>';
$('chips').addEventListener('click', async (e) => {
  const b = e.target.closest('.chip'); if (!b || b.disabled || S.phase !== 'apuesta') return; const left = S.bank - S.bet, all = b.dataset.v === 'all', v = all ? left : Number(b.dataset.v); if (v > left || v < 1) return;
  const run = S.run, f = box(b); S.bet += v; hud(); snd.chip(); await Promise.all(chipsFor(v).slice(0, 8).map((x, i) => sleep(i * 45).then(() => fly(x, f, box($('spot')), 330)))); if (run !== S.run || S.phase !== 'apuesta') return; spot(true); punch($('betv'), 1.3); shake(all ? .4 : .05); if (all) { snd.slam(.35); const s = box($('spot')); fx.ring(s.cx, s.cy, '#E9B949', 130, 9); bg.pulse = 1; }
});
$('betClear').onclick = () => { S.bet = 0; snd.chip(); spot(); hud(); };
$('bPlay').onclick = play; $('bDisc').onclick = discard; $('bSort').onclick = () => { S.sort = S.sort === 'valor' ? 'palo' : 'valor'; sortHand(); layoutHand(); buttons(); S.hand.forEach((c, i) => setTimeout(() => { snd.flick(i); kick(c.b, .16); }, i * 24)); };
document.addEventListener('pointerdown', (e) => { if (e.target.closest?.('.key,.opt,.menu button,.txt')) snd.key(); });
addEventListener('keydown', (e) => { if (S.phase === 'pregunta' && /^[1-4]$/.test(e.key)) $('opts').children[e.key - 1]?.click(); });
addEventListener('resize', () => { layoutHand(); spot(); });
const setFx = (v) => { effects = v; game.classList.toggle('calm', !v); document.documentElement.classList.toggle('still', !v); $('fxToggle').textContent = `Efectos: ${v ? 'sí' : 'no'}`; $('fxToggle').setAttribute('aria-pressed', v); ROWK.forEach((k) => k.ctl.setAnimationsEnabled(v)); endK?.setAnimationsEnabled(v); };
$('menu').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; if (b.id === 'fxToggle') return setFx(!effects); if (b.hasAttribute('data-music')) return;
  if (b.id === 'crtToggle') { crt.set(!crtOn); b.textContent = `Pantalla CRT: ${crtOn ? 'sí' : 'no'}`; b.setAttribute('aria-pressed', crtOn); return; }
  if (b.id === 'sndToggle') { soundOn = !soundOn; snd.mute(); b.textContent = `Sonido: ${soundOn ? 'sí' : 'no'}`; b.setAttribute('aria-pressed', soundOn); return; }
  $('menu').open = false; if (b.dataset.go === 'klaus') return gallery(); if (b.dataset.go === 'rules') return rules(true); if (b.dataset.go === 'hands') return handsPanel(true);
  if (b.dataset.go === 'home') { if (S.mode === 'room' && !confirm('¿Salir de la sala? Tu mejor partida se queda en el ranking.')) return; goHome(); }
});
document.addEventListener('pointerdown', (e) => { if ($('menu').open && !e.target.closest?.('#menu')) $('menu').open = false; });
if (!effects) setFx(false);
window.__deck = { S, ask, answer, play, end, next, shop, startGame, goHome, renderKlaus, roomAct, roomReport, handsPanel, ROOM, POOL, KLAUS, music, duel: { invited: duelInvited, pick: duelPick, demo: duelDemoStart, get state() { return duel; } } };
document.fonts.ready.then(async () => { await boot(); await crt.on(); });
