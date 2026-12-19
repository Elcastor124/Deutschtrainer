// ═════════ Kopf an Kopf: duelo de una «mano espejo» contra otro jugador de la sala ═════════
// Retas a un rival y os jugáis puntos del ranking. Si acepta, al acabar la mano en curso cada uno juega, en su móvil,
// una mano especial: las mismas 8 cartas y la misma pregunta (Mittel) para los dos, cada uno con sus Klaus y sus
// niveles de jugada. Gana quien más puntos saca con esa mano. La partida de cada uno queda guardada y sigue después.
//
// La sala (servidor) es la que reparte el reto, decide quién gana y mueve los puntos: aquí solo se pinta y se juega.
// `duelNet` es el puente: en una sala de verdad habla con /api/deck; con `?demo=duelo` un rival de mentira contesta.
// `live`: la sala real aún no reparte duelos (falta el servidor). Mientras sea false, los rivales no se pueden retar y
// el duelo solo se ve en la demo; así este código puede llegar a producción sin que un reto acabe en el rival de mentira.
const DUEL = { stakes: [50, 100, 250], inviteMs: 20_000, level: 'mittel', live: false };
/** Duelo de este jugador: { id, seed, stake, me, rival: { id, name, skin }, mine, role ('from' | 'to'), status, theirs, expiresAt }. */
let duel = null, duelSnap = null, duelKs = [];

const rngOf = (tag) => { let a = hashS(tag) || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** La baraja del duelo: la misma para los dos, salga de la semilla del duelo. */
function duelDeck(seed) {
  const d = []; for (const s of Object.keys(SUITS)) for (let v = 2; v <= 14; v++) d.push({ id: ++uid, v, s, el: null, b: null });
  const r = rngOf(`duel|deck|${seed}`); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d;
}
/** La pregunta del duelo: la misma para los dos, de los temas de la sala. */
function duelQuestion(seed) {
  const all = POOL[DUEL.level], mine = all.filter((q) => S.topics.includes(q.t)), list = mine.length ? mine : all;
  return list[Math.floor(rngOf(`duel|q|${seed}`)() * list.length)];
}

// ───────── El reto: elegir rival y apuesta, recibirlo, esperar ─────────
const swords = '<svg viewBox="0 0 48 48" aria-hidden="true"><g filter="url(#neon)" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 8 30 30M8 8h7M8 8v7" stroke="#F2F1EE"/><path d="M40 8 18 30M40 8h-7M40 8v7" stroke="#F2F1EE"/><path d="M26 34l8-8M22 34l-8-8" stroke="#E9B949"/><path d="M33 33l7 7M15 33l-7 7" stroke="#FF3832"/></g></svg>';
ICON.duel = swords;   // también sirve en los avisos y en el proyector
/** Cuánto se puede apostar contra alguien: nadie se juega más de lo que tiene el que menos tiene (mínimo, la apuesta pequeña). */
function duelCap(rival) {
  const me = ROOM.view?.players.find((p) => p.id === ROOM.me?.id);
  return Math.max(DUEL.stakes[0], Math.min(Math.max(me?.best ?? 0, Math.round(S.total)) + (me?.duel ?? 0), (rival?.best ?? 0) + (rival?.duel ?? 0)));
}
function duelPick(rival, anchor) {
  if (duel || S.mode !== 'room') return; const P = $('duelPick'), cap = duelCap(rival);
  P.innerHTML = `<p class="dp-h" id="duelPickT"><i class="ico">${swords}</i><span>Retar a <b>${esc(rival.name)}</b></span></p><p class="dp-s">Una mano espejo: las mismas cartas y la misma pregunta. Quien saque más se lleva los puntos.</p>
    <div class="dp-row">${DUEL.stakes.map((v) => `<button class="key${v === 100 ? ' key-red' : ''}" type="button" data-stake="${v}"${v > cap ? ' disabled title="Uno de los dos no tiene tantos puntos"' : ''}>${v} <span>puntos</span></button>`).join('')}</div>
    <button class="link" type="button" data-x>Ahora no</button>`;
  P.hidden = false; const a = box(anchor ?? $('rivals')), g = gr(), w = P.offsetWidth;
  P.style.left = `${clamp(a.cx - w / 2, 8, g.width - w - 8)}px`; P.style.top = `${clamp(a.y + a.h + 10, 8, g.height - P.offsetHeight - 8)}px`;
  anim(P, [{ opacity: 0, translate: '0 -10px', scale: .94 }, { opacity: 1, translate: '0 0', scale: 1 }], { duration: 240, easing: SPRING }); snd.up(4);
  P.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; P.hidden = true; if (b.hasAttribute('data-x')) return snd.down();
    duelNet.challenge(rival, Number(b.dataset.stake)).catch((err) => toast('duel', esc(err.message), 'bad'));
  };
  P.querySelector('[data-stake]:not(:disabled)')?.focus({ preventScroll: true });
}
/** Tarjeta flotante del reto: no tapa la partida y se contesta con un toque. */
function duelCard(html, ms, cls = '') {
  const C = $('duelCard'); C.className = `duel-card ${cls}`; C.innerHTML = `<i class="ico">${swords}</i><div class="dc-t">${html}</div>${ms ? `<i class="dc-bar" style="animation-duration:${ms}ms"></i>` : ''}`; C.hidden = false;
  anim(C, [{ opacity: 0, translate: '0 -40px', scale: .9 }, { opacity: 1, translate: '0 0', scale: 1 }], { duration: 380, easing: SPRING }); return C;
}
const duelCardOff = () => { $('duelCard').hidden = true; };
/** Te retan: Aceptar o Rechazar antes de que se acabe la barra. */
function duelInvited(d) {
  duel = { ...d, role: 'to' }; flash('#FF3832', .2, 420); shake(.25); snd.slam(.22); [0, 3, 7].forEach((n, i) => snd.tone(220 * 2 ** (n / 12), .2, .06, { at: i * .08, type: 'square' }));
  const C = duelCard(`<b id="duelCardT"><span>${esc(d.rival.name)}</span> te reta</b><small>${num(d.stake)} puntos del ranking · una mano espejo</small><span class="dc-row"><button class="key key-ghost" type="button" data-no>Rechazar</button><button class="key key-red" type="button" data-yes>Aceptar</button></span>`, Math.max(0, d.expiresAt - Date.now()), 'incoming');
  C.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const yes = b.hasAttribute('data-yes'); snd.key(); duelNet.answer(duel.id, yes); if (!yes) { duel = null; duelCardOff(); } else duelReady(); };
  C.querySelector('[data-yes]').focus({ preventScroll: true });
}
/** Has retado tú: esperas la respuesta (y puedes retirarlo). */
function duelSent(d) {
  duel = { ...d, role: 'from' }; snd.whoosh(.35, .08);
  const C = duelCard(`<b id="duelCardT">Retas a <span>${esc(d.rival.name)}</span></b><small>${num(d.stake)} puntos · esperando su respuesta…</small><span class="dc-row"><button class="link" type="button" data-cancel>Retirar el reto</button></span>`, Math.max(0, d.expiresAt - Date.now()));
  C.onclick = (e) => { if (!e.target.closest('[data-cancel]')) return; duelNet.answer(duel.id, false); duel = null; duelCardOff(); snd.down(); };
}
/** Aceptado: empieza al acabar la mano que tengas a medias. */
function duelReady() {
  if (!duel) return; duel.status = 'live'; snd.good();
  duelCard(`<b id="duelCardT">Duelo contra <span>${esc(duel.rival.name)}</span></b><small>${num(duel.stake)} puntos · empieza al acabar esta mano</small>`, 0, 'ready'); duelTryStart();
}
/** Rechazado o caducado. */
function duelGone(text) { if (!duel || duel.played) return; duel = null; toast('duel', text, ''); duelCardOff(); }
/** El duelo empieza en cuanto estás libre: en la apuesta, sin nada a medias. */
function duelTryStart() { if (duel?.status === 'live' && !duel.played && S.phase === 'apuesta' && !S.busy && !S.going && $('end').hidden && !S.over) void duelPlay(); }

// ───────── La mano espejo, en tu mesa ─────────
async function duelPlay() {
  const d = duel, run = S.run; d.played = 'playing'; S.busy = true; duelCardOff();
  // Tu partida se guarda tal cual: las cartas bajan de la mesa y vuelven al terminar
  duelSnap = { hand: S.hand, deck: S.deck, hands: S.hands, discards: S.discards, streak: S.streak, engelUsed: S.engelUsed };
  S.hand.forEach((c, i) => { c.el.disabled = true; c.b.idle = 0; aim(c.b, { y: c.b.t.y + gr().height * .7, r: rnd(-25, 25) }); c.el.style.zIndex = 2 + i; });
  S.sel.clear(); S.hand = []; S.deck = duelDeck(d.seed); S.bet = 0; spot(); S.hands = 1; S.discards = 0;
  S.duel = { ...d, q: duelQuestion(d.seed) }; game.dataset.duel = 'on'; bg.want = [.75, .12, .1]; hud();
  await duelIntro(d); if (run !== S.run) return;
  phase('duelo'); await draw(8); if (run !== S.run) return; S.busy = false; void ask(DUEL.level);
}
/** Presentación: los dos nombres chocan y se explica en una línea qué pasa. */
async function duelIntro(d) {
  duelBoard(d); const D = $('duel'); D.dataset.mode = 'intro'; D.hidden = false;
  $('duelK').textContent = `Kopf an Kopf · ${num(d.stake)} puntos`; slam($('duelT'), 'Duell!', { gap: 60, hit: .18 });
  $('duelP').innerHTML = 'Las mismas 8 cartas y la misma pregunta para los dos. Cada uno con sus Klaus. <b>Quien saque más con esta mano se lleva los puntos.</b>';
  $('duelBtns').innerHTML = ''; snd.clash(); flash('#FF3832', .25, 500); shake(.4);
  if (effects) { anim($('vsMe'), [{ translate: '-60vw 0', rotate: '-12deg' }, { translate: '0 0', rotate: '0deg' }], { duration: 620, easing: SPRING }); anim($('vsYou'), [{ translate: '60vw 0', rotate: '12deg' }, { translate: '0 0', rotate: '0deg' }], { duration: 620, easing: SPRING }); anim(D.querySelector('.vs-x'), [{ scale: 4, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: 300, delay: 420, easing: 'cubic-bezier(.6,0,.9,.5)', fill: 'backwards' }); setTimeout(() => { const b = box(D.querySelector('.vs-x')); fx.ring(b.cx, b.cy, '#FF3832', 160, 9); fx.burst(b.cx, b.cy, ['#FF3832', '#E9B949', '#fff'], 36, 1.3); snd.slam(.3); }, 700); }
  await sleep(effects ? 2600 : 900); D.hidden = true;
}
/** Las dos caras del duelo: tu Klaus y el del rival, nombres y (al final) puntos. */
function duelBoard(d) {
  duelKs.forEach((k) => k.destroy()); duelKs = [];
  for (const [id, name, skin, score] of [['vsMe', 'Tú', S.jokers[0] ?? 'default', d.mine], ['vsYou', d.rival.name, d.rival.skin ?? 'default', d.theirs]]) {
    const el = $(id); el.className = 'vs-p'; el.querySelector('b').textContent = name; el.querySelector('output').textContent = score == null ? '–' : num(score); el.querySelector('em').textContent = '';
    try { duelKs.push(KlausWeb.create(el.querySelector('canvas'), { skin, state: 'idle', fps: 24, animations: effects })); } catch { /* sin Klaus */ }
  }
}
/** play() llama aquí en vez de sumar a la ronda: la mano del duelo no cuenta para tu partida. */
async function duelScored(gain, cs) {
  const d = duel, run = S.run; if (!d) return; d.mine = gain; d.played = 'done'; S.busy = true; void duelNet.score(d.id, gain);
  await sleep(effects ? 520 : 20); if (run !== S.run) return; throwAway([...cs.filter((c) => c.el.isConnected), ...S.hand]); readout(null);
  await sleep(effects ? 380 : 10); if (run !== S.run) return; duelResult();
}
/** Resultado: tus puntos ya están; los del rival entran cuando termina. Luego el sello y los puntos que cambian de dueño. */
function duelResult() {
  const d = duel; if (!d) return; duelBoard(d); const D = $('duel'); D.dataset.mode = 'result'; D.hidden = false;
  $('duelK').textContent = `Kopf an Kopf · ${num(d.stake)} puntos`; $('duelT').textContent = 'Duell'; $('duelBtns').innerHTML = '';
  $('vsMe').querySelector('output').textContent = '0'; void countUp($('vsMe').querySelector('output'), d.mine, 700);
  const waiting = () => { $('duelP').innerHTML = `<span class="wait-dots" aria-hidden="true"><i></i><i></i><i></i></span> ${esc(d.rival.name)} aún está jugando su mano…`; $('vsYou').querySelector('output').textContent = '…'; };
  if (d.theirs == null) waiting(); else duelReveal();
}
/** Llega la puntuación del rival (o se acaba su tiempo): quién gana y qué pasa con los puntos. */
async function duelReveal() {
  const d = duel; if (!d || d.revealed || d.mine == null || d.theirs == null || $('duel').hidden) return; d.revealed = true;
  const me = $('vsMe'), you = $('vsYou'); await countUp(you.querySelector('output'), d.theirs, 900); if (!duel) return;
  const win = d.mine > d.theirs, tie = d.mine === d.theirs, [W, L] = win ? [me, you] : [you, me];
  if (!tie) { W.classList.add('win'); L.classList.add('lose'); W.querySelector('em').textContent = win ? `+${num(d.stake)}` : `+${num(d.stake)}`; L.querySelector('em').textContent = `−${num(d.stake)}`; }
  slam($('duelT'), tie ? 'Unentschieden' : win ? 'Gewonnen!' : 'Verloren', { gap: 55, hit: win ? .3 : .12 });
  $('duelP').innerHTML = tie ? 'Empate: nadie gana ni pierde puntos.' : win ? `Te llevas <b>${num(d.stake)} puntos</b> de ${esc(d.rival.name)}. Suben en el ranking.` : `${esc(d.rival.name)} se lleva <b>${num(d.stake)} puntos</b> tuyos. ¡Revancha cuando quieras!`;
  if (win) { snd.win(); flash('#E9B949', .3, 600); const b = box(me); fx.burst(b.cx, b.cy, ['#E9B949', '#FFE3A0', '#fff'], 60, 1.4); fx.ring(b.cx, b.cy, '#E9B949', 220, 10); duelKs[0]?.playState('celebrating', 2400); duelKs[1]?.playState('confused', 2400); const t = box($('total')); chipsFor(d.stake).slice(0, 8).forEach((v, i) => setTimeout(() => fly(v, box(you), t, 520), 300 + i * 70)); }
  else if (!tie) { snd.lose(); crt.tear(260, .14); duelKs[0]?.playState('confused', 2400); duelKs[1]?.playState('celebrating', 2400); }
  $('duelBtns').innerHTML = '<button class="key key-red" type="button" data-back>Seguir mi partida</button>'; $('duelBtns').querySelector('[data-back]').onclick = duelEnd; $('duelBtns').querySelector('[data-back]').focus({ preventScroll: true });
}
/** Vuelves a tu partida justo donde la dejaste. */
function duelEnd() {
  const s = duelSnap; $('duel').hidden = true; duelKs.forEach((k) => k.destroy()); duelKs = []; duel = null; S.duel = null; game.dataset.duel = ''; if (!s) return;
  Object.assign(S, { deck: s.deck, hands: s.hands, discards: s.discards, streak: s.streak, engelUsed: s.engelUsed }); S.hand = s.hand.filter((c) => c.el?.isConnected);
  S.hand.forEach((c) => { c.el.disabled = false; c.b.idle = 1; }); duelSnap = null; void toBet(false); layoutHand(); hud();
}

// ───────── Puente con la sala ─────────
// Demo: http://localhost:5183/deck?demo=duelo · un rival de mentira (Ben) te reta y juega su mano en unos segundos.
const duelDemo = {
  async challenge(rival, stake) { duelSent({ id: 'demo', seed: `demo${Date.now()}`, stake, rival: { ...rival, skin: 'samurai' }, expiresAt: Date.now() + DUEL.inviteMs }); setTimeout(() => { if (duel?.id === 'demo') duelReady(); }, 2200); },
  answer() { /* en la demo el rival siempre está listo */ },
  async score(id) { setTimeout(() => { if (duel?.id !== id) return; duel.theirs = Math.round(60 + Math.random() * 380); void duelReveal(); }, 1800 + Math.random() * 2600); },
};
let duelNet = duelDemo;
function duelDemoStart() {
  startGame({ base: `demo${Math.random().toString(36).slice(2, 7)}`, topics: [], mode: 'solo' });
  const wait = setInterval(() => { if (S.phase !== 'apuesta' || S.busy) return; clearInterval(wait); duelInvited({ id: 'demo', seed: `demo${Date.now()}`, stake: 100, rival: { id: 'ben', name: 'Ben', skin: 'samurai' }, expiresAt: Date.now() + DUEL.inviteMs }); }, 400);
}
