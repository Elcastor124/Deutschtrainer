// ═════════ Inicio, salas de clase y pantalla del profesor ═════════
// La partida corre aquí; el servidor (/api/deck/…) solo reparte la semilla común, la hora de salida y el ranking.
const LS = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
};
const ROOM = { code: null, me: null, key: null, view: null, off: 0, loop: 0, beat: 0, busy: false };
async function api(path, body) {
  let r;
  try { r = await fetch(`/api/deck/${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' }); }
  catch { throw new Error('Sin conexión con el servidor. Revisa el wifi y vuelve a probar.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { gone: !!j.gone });
  if (j.room) { ROOM.view = j.room; ROOM.off = j.room.now - Date.now(); }
  return j;
}
const nowSrv = () => Date.now() + ROOM.off;
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ord = (n) => `${n}.º`;
const setUrl = (q) => { try { history.replaceState(null, '', `/deck${q ? `?${q}` : ''}`); } catch { /* file:// */ } };

// ───────── Paneles ─────────
function panel(id) {
  for (const p of document.querySelectorAll('.panel:not(.rules)')) p.hidden = p.id !== id; game.dataset.panel = id ?? '';
  if (id === 'home') homeDeco(); homeK?.setAnimationsEnabled(id === 'home' && effects); lobbyK?.setAnimationsEnabled(id === 'lobby' && effects);
}
// ───────── Inicio vivo: escalera real de Herz en abanico, Klaus repartiendo, fichas y palos que suben ─────────
let homeK = null, lobbyK = null, screenK = null;
function homeDeco() {
  const F = $('homeFan'), H = $('home');
  if (!F.dataset.on) {
    F.dataset.on = '1';
    F.innerHTML = [[10, 'herz'], [11, 'herz'], [12, 'herz'], [13, 'herz'], [14, 'herz']].map(([v, s], i) => `<span class="hslot" style="--i:${i - 2}">${staticCard(v, s)}</span>`).join('');
    const SU = Object.keys(SUITS), COL = ['#FF3832', '#3E9A63', '#E9B949', '#F2F1EE'];
    $('homeSuits').innerHTML = Array.from({ length: 18 }, (_, i) => `<i style="--x:${(i * 61 + 7) % 100}%;--d:-${((i * 1.7) % 11).toFixed(1)}s;--t:${10 + ((i * 7) % 9)}s;--s:${14 + ((i * 11) % 28)}px;color:${COL[i % 4]}">${svgUse(SU[i % 4])}</i>`).join('');
    $('homeChips').innerHTML = [50, 25, 10, 50, 25, 5, 10].map((v, i) => `<span class="chip" data-v="${v}" style="--s:52px;--i:${i}">${v}</span>`).join('');
    H.addEventListener('pointermove', (e) => { if (!effects || e.pointerType !== 'mouse') return; H.style.setProperty('--mx', (e.clientX / innerWidth - .5).toFixed(3)); H.style.setProperty('--my', (e.clientY / innerHeight - .5).toFixed(3)); });
  }
  try { homeK ??= KlausWeb.create($('homeK'), { skin: 'royal', state: 'waving', fps: 24, animations: effects }); homeK.setState('waving'); } catch { /* sin Klaus, el inicio sigue */ }
  if (!effects) return;
  [...F.children].forEach((c, i) => anim(c, [{ translate: '0 70vh', rotate: `${(i - 2) * 34}deg` }, { translate: '0 0', rotate: '0deg' }], { duration: 950, delay: 200 + i * 95, easing: SPRING, fill: 'backwards' }));
  [...$('homeChips').children].forEach((c, i) => anim(c, [{ translate: '0 -60vh' }, { translate: '0 0' }], { duration: 700, delay: 500 + i * 70, easing: SPRING, fill: 'backwards' }));
  const [a, b] = $('homeT').children; if (a && b) { slam(a, 'Deutsch', { gap: 42, hit: .05 }); setTimeout(() => !H.hidden && slam(b, 'Deck', { gap: 85, hit: .16 }), 360); }
}
function rules(on = true) { $('rules').hidden = !on; if (on) $('rules').querySelector('.key').focus({ preventScroll: true }); }
let homeMode = 'solo';
function homeView(which) {
  $('homeMain').hidden = which !== 'main'; $('joinF').hidden = which !== 'join'; $('topicsF').hidden = which !== 'topics'; $('home').dataset.view = which; $('home').scrollTop = 0;
  if (which === 'join') { const c = $('joinCode'); c.value ||= (new URLSearchParams(location.search).get('sala') ?? LS.get('dd:last')?.code ?? '').toUpperCase().slice(0, 4); $('joinName').value ||= LS.get('dd:name') ?? ''; (c.value ? $('joinName') : c).focus(); }
  if (which === 'main') $('homeMain').querySelector('.key').focus({ preventScroll: true });
}
function goHome() {
  stopRoom(); stopGame(); ROOM.code = ROOM.me = ROOM.key = null; setUrl(''); panel('home'); homeView('main'); $('roomPill').hidden = true;
  bg.want = bg.rest; game.dataset.mode = 'home';
}
function stopGame() { clear(); phase('inicio'); $('klauses').innerHTML = ''; }

// ───────── Temas y duración ─────────
// Temas guardados de antes que ya no existen (el Deck usaba grupos propios) se descartan; sin ninguno válido, todos
let pickTopics = (LS.get('dd:topics') ?? []).filter((t) => GROUPS[t]), pickMin = 15;
if (!pickTopics.length) pickTopics = Object.keys(GROUPS);
function topicChips() {
  // Los mismos temas y categorías que la práctica y los otros juegos (salen del banco común: un tema nuevo aparece
  // solo), con cuántas preguntas tiene cada uno aquí, separadas por dificultad: Leicht · Mittel · Schwer
  const n = {}, all = { leicht: 0, mittel: 0, schwer: 0 };
  for (const [lvl, l] of Object.entries(POOL)) for (const q of l) { (n[q.t] ??= { leicht: 0, mittel: 0, schwer: 0 })[lvl]++; all[lvl]++; }
  const lv = (c) => `<span class="tlv">${['leicht', 'mittel', 'schwer'].map((k) => `<i class="tlv-${k}" title="${LEVELS[k].de}: ${num(c?.[k] ?? 0)} preguntas"><b>${LEVELS[k].de[0]}</b>${num(c?.[k] ?? 0)}</i>`).join('')}</span>`;
  const T = $('topics');
  T.innerHTML = CATS.map((c) => `<div class="tcat"><p class="tcat-h"><b lang="de">${c.de}</b><span>${c.es}</span><button type="button" class="link tcat-all" data-c="${c.id}">Todos</button></p><div class="tcat-list">${c.topics.map((t) => `<button type="button" class="topic" data-t="${t}" aria-pressed="${pickTopics.includes(t)}"><b lang="de">${GROUPS[t].de}</b><span>${GROUPS[t].es}</span>${lv(n[t])}</button>`).join('')}</div></div>`).join('')
    + `<button type="button" class="topic topic-all" data-t="*"><b>Todos los temas</b><span>o ninguno</span>${lv(all)}</button>`;
  const paint = () => { T.querySelectorAll('.topic[data-t]').forEach((x) => x.dataset.t !== '*' && x.setAttribute('aria-pressed', pickTopics.includes(x.dataset.t))); $('topicsErr').textContent = ''; };
  T.onclick = (e) => {
    const c = e.target.closest('[data-c]'), b = e.target.closest('.topic'); if (!c && !b) return; snd.key();
    if (c) { const ts = CATS.find((x) => x.id === c.dataset.c).topics, all = ts.every((t) => pickTopics.includes(t)); pickTopics = all ? pickTopics.filter((t) => !ts.includes(t)) : [...new Set([...pickTopics, ...ts])]; }
    else if (b.dataset.t === '*') pickTopics = pickTopics.length === Object.keys(GROUPS).length ? [] : Object.keys(GROUPS);
    else pickTopics = pickTopics.includes(b.dataset.t) ? pickTopics.filter((t) => t !== b.dataset.t) : [...pickTopics, b.dataset.t];
    paint();
  };
}
function minuteChips(box, current, onPick) {
  box.innerHTML = [5, 10, 15, 20, 30].map((m) => `<button type="button" class="chipbtn" data-m="${m}" aria-pressed="${m === current}">${m} min</button>`).join('');
  box.onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; snd.key(); box.querySelectorAll('[data-m]').forEach((x) => x.setAttribute('aria-pressed', x === b)); onPick(Number(b.dataset.m)); };
}
function topicsView(mode) {
  homeMode = mode; topicChips(); homeView('topics');
  $('topicsH').textContent = mode === 'create' ? 'Sala de clase: ¿qué temas entran?' : '¿Qué temas entran?';
  $('minutesBox').hidden = mode !== 'create'; if (mode === 'create') minuteChips($('minutes'), pickMin, (m) => { pickMin = m; });
  $('topicsGo').textContent = mode === 'create' ? 'Crear la sala' : 'Empezar';
}
$('topicsGo').onclick = async () => {
  if (!pickTopics.length) { $('topicsErr').textContent = 'Elige al menos un tema.'; return; }
  LS.set('dd:topics', pickTopics);
  if (homeMode === 'solo') return startGame({ base: Math.random().toString(36).slice(2, 10), topics: pickTopics, mode: 'solo' });
  const b = $('topicsGo'); b.disabled = true;
  try { const j = await api('room', { topics: pickTopics, minutes: pickMin }); LS.set(`dd:key:${j.room.code}`, j.key); openScreen(j.room.code, j.key); }
  catch (e) { $('topicsErr').textContent = e.message; } finally { b.disabled = false; }
};

// ───────── Alumno: entrar, esperar, jugar ─────────
$('joinCode').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 4); });
$('joinF').addEventListener('submit', async (e) => {
  e.preventDefault(); const code = $('joinCode').value.trim().toUpperCase(), name = $('joinName').value.trim(); $('joinErr').textContent = '';
  if (code.length !== 4) { $('joinErr').textContent = 'El código tiene 4 letras o números.'; return; }
  if (!name) { $('joinErr').textContent = 'Escribe tu nombre.'; return; }
  const b = $('joinF').querySelector('[type=submit]'); b.disabled = true;
  try {
    const j = await api(`room/${code}/join`, { name }); LS.set('dd:name', name);
    LS.set('dd:last', { code, ...j.me }); enterRoom(code, j.me);
  } catch (err) { $('joinErr').textContent = err.message; snd.bad(); } finally { b.disabled = false; }
});
function enterRoom(code, me) {
  ROOM.code = code; ROOM.me = me; setUrl(`sala=${code}`); game.dataset.mode = 'room';
  const v = ROOM.view; if (!v) return;
  if (v.status === 'live') return playRoom();
  if (v.status === 'ended') return finalView();
  panel('lobby'); $('lobbyCode').textContent = code; $('lobbyName').textContent = me.name; lobbyDraw();
  try { lobbyK ??= KlausWeb.create($('lobbyK'), { skin: 'default', state: 'thinking', fps: 24, animations: effects }); lobbyK.setAnimationsEnabled(effects); } catch { /* sin Klaus */ }
  stopRoom(); ROOM.loop = setInterval(async () => { try { await api(`room/${code}`); } catch (e) { if (e.gone) roomGone(); return; } if (ROOM.code !== code) return; if (ROOM.view.status === 'live') playRoom(); else if (ROOM.view.status === 'ended') finalView(); else lobbyDraw(); }, 2000);
}
function lobbyDraw() {
  const ps = ROOM.view.players; $('lobbyP').textContent = `Esperando a que el profe dé la salida… ${ps.length} ${ps.length === 1 ? 'persona' : 'personas'} en la sala.`;
  liveList($('lobbyPeople'), ps.map((p) => `<li data-id="${esc(p.id)}" class="${p.id === ROOM.me.id ? 'me' : ''}">${esc(p.name)}</li>`).join(''));
}
function playRoom() {
  stopRoom(); const v = ROOM.view, mine = v.players.find((p) => p.id === ROOM.me.id);
  startGame({ base: v.seed, topics: v.topics, mode: 'room', best: mine?.best ?? 0, runs: mine?.runs ?? 0, correct: mine?.correct ?? 0, answered: mine?.answered ?? 0 });
  $('roomPill').hidden = false; $('roomCode').textContent = `Sala ${ROOM.code}`; roomHud();
  ROOM.loop = setInterval(roomHud, 500);
  S.goalSeen = v.goal?.reached ?? 0; classGoal();
  lastRank = null; ROOM.beat = setInterval(async () => { try { await (S.over ? api(`room/${ROOM.code}`) : roomReport()); } catch { /* sigue jugando sin red */ } roomHud(); }, 4000);
}
function rankOf(v = ROOM.view) { const i = v.players.findIndex((p) => p.id === ROOM.me?.id); return i < 0 ? null : i + 1; }
function roomHud() {
  const v = ROOM.view; if (!v || !ROOM.me) return; const left = (v.endsAt ?? 0) - nowSrv();
  $('roomClock').textContent = clock(left); $('roomClock').classList.toggle('low', left < 60_000);
  const r = rankOf(); $('roomRank').textContent = r ? `${ord(r)} de ${v.players.length}` : '';
  rivals(v, r);
  if (v.status === 'ended' || left <= 0) roomOver();
}
/** Quién va justo delante y justo detrás de ti, con la distancia. Si adelantas o te adelantan, se nota. */
let lastRank = null;
function rivals(v, r) {
  const el = $('rivals'), ps = v.players, i = ps.findIndex((p) => p.id === ROOM.me?.id);
  if (i < 0 || ps.length < 2 || S.over === 'room' || S.mode !== 'room') { el.hidden = true; lastRank = null; return; }
  const mine = Math.max(ps[i].best, Math.round(S.total)), up = ps[i - 1], dn = ps[i + 1];
  const gap = (n) => (n > 0 ? num(n) : '¡ya!');
  // Cada rival es un botón: tocarlo abre el reto a duelo (Kopf an Kopf)
  const tag = DUEL.live ? 'button' : 'span', btn = (p) => (DUEL.live ? ` type="button" data-rival="${esc(p.id)}"` : '');
  const html = (up ? `<${tag} class="rv rv-up"${btn(up)} ${DUEL.live ? `aria-label="${esc(up.name)} va justo delante. Retar a duelo"` : 'title="Va justo delante"'}><i>▲</i><b>${esc(up.name)}</b><em>${gap(up.best - mine)}</em>${DUEL.live ? '<span class="rv-sw" aria-hidden="true">⚔</span>' : ''}</${tag}>` : `<span class="rv rv-top"><i>★</i><b>Vas primero</b></span>`)
    + (dn ? `<${tag} class="rv rv-dn"${btn(dn)} ${DUEL.live ? `aria-label="${esc(dn.name)} va justo detrás. Retar a duelo"` : 'title="Va justo detrás"'}><i>▼</i><b>${esc(dn.name)}</b><em>${num(Math.max(0, mine - dn.best))}</em>${DUEL.live ? '<span class="rv-sw" aria-hidden="true">⚔</span>' : ''}</${tag}>` : '');
  if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; el.hidden = false; }
  if (lastRank !== null && r !== lastRank && S.phase !== 'inicio') {
    const b = box(el);
    if (r < lastRank && dn) { callout(`<b lang="de">Überholt!</b><small>pasas a ${esc(dn.name)} · ${ord(r)}</small>`, { at: { x: gr().width / 2, y: gr().height * .2 }, cls: 'ok-call', ms: 1500, size: .9 }); snd.good(); fx.burst(b.cx, b.cy, ['#5fd38d', '#E9B949', '#fff'], 30, 1.1); fx.ring(b.cx, b.cy, '#5fd38d', 90, 6); punch(el, 1.15, -2, 520); }
    else if (r > lastRank && up) { toast('target', `<b>${esc(up.name)}</b> te ha adelantado<small>Vas ${ord(r)} · ¡a por ${esc(up.name)}!</small>`, 'bad'); snd.down(); punch(el, 1.12, 2, 420); }
  }
  lastRank = r;
}
/** Lo que te ha llegado de la sala y aún no ha actuado: el escudo que llevas y las cartas que caerán en tu próxima pregunta. */
function hexBadges() {
  const el = $('hexBadges'); if (!el) return; if (S.mode !== 'room' || !ROOM.code) { el.hidden = true; return; }
  const items = [S.shield > 0 && ['shield', `Schutzschild${S.shield > 1 ? ` ×${S.shield}` : ''}`, 'good', 'Bloquea el próximo ataque'], S.hex?.bomb > 0 && ['bomb', 'Zeitbombe', 'bad', 'Tu próxima mecha arde casi el doble de rápido'], S.hex?.fog > 0 && ['fog', 'Nebel', 'bad', 'Tu próxima pregunta sale tapada 3 segundos']].filter(Boolean);
  const html = items.map(([k, t, c, tip]) => `<span class="hx ${c}" title="${tip}"><i class="ico">${ICON[k]}</i><span lang="de">${t}</span></span>`).join('');
  if (el.dataset.h === html) return; const had = el.dataset.h ?? ''; el.dataset.h = html; el.innerHTML = html; el.hidden = !html;
  if (html.length > had.length) [...el.children].forEach((c) => punch(c, 1.3, -4, 520));
}
/** Una carta de la sala cruza la pantalla y estalla con su efecto. */
async function hexFly(kind, blocked) {
  if (!effects) return; const g = gr(), at = { cx: g.width / 2, cy: g.height * .26 }, run = S.run, A = INTERACT[kind];
  await proj(`<i class="ico hex-ico">${ICON[kind] ?? ''}</i>`, { cx: g.width * rnd(.2, .8), cy: -80 }, at, { ms: 520, arc: -60, spin: 540, s0: .5, s1: 1.4, size: 96, trail: (x, y) => { fx.spark(x, y, 2); if (kind === 'bomb') fx.flame(x, y, 10, 1, .8); } });
  if (run !== S.run) return; shake(.35); hitstop(60); fx.ring(at.cx, at.cy, blocked ? '#64d2ff' : A?.friendly ? '#5fd38d' : '#FF3832', 180, 9);
  if (blocked) { callout(`<i class="ico">${ICON.shield}</i><b lang="de">Abgeprallt!</b><small>tu Schutzschild para la ${A?.de ?? ''}</small>`, { at: { x: at.cx, y: at.cy }, cls: 'hex-call good', ms: 1600 }); fx.burst(at.cx, at.cy, ['#64d2ff', '#fff'], 30, 1.2); snd.slam(.22); return; }
  callout(`<i class="ico">${ICON[kind] ?? ''}</i><b lang="de">${A?.de ?? kind}!</b>`, { at: { x: at.cx, y: at.cy }, cls: `hex-call ${A?.friendly ? 'good' : 'bad'}`, ms: 1500 });
  const bank = box($('bank').offsetParent ? $('bankv') : $('total')), sky = { cx: at.cx, cy: -60 };
  if (kind === 'bomb') { fx.embers(at.cx, at.cy, 40); fx.smoke(at.cx, at.cy, 8); snd.burn(); }
  else if (kind === 'fog') { for (let k = 0; k < 9; k++) fx.smoke(g.width * rnd(.1, .9), g.height * rnd(.2, .7), 4, 'rgba(200,205,215,.55)'); snd.whoosh(.6, .1); }
  else if (kind === 'thief') chipsFor(20).slice(0, 6).forEach((v, k) => setTimeout(() => run === S.run && fly(v, bank, sky, 480), k * 70));
  else if (kind === 'gift') chipsFor(25).slice(0, 6).forEach((v, k) => setTimeout(() => run === S.run && fly(v, sky, bank, 520), k * 70));
}
/** Informe de la partida al servidor (fire-and-forget; si no hay red, ya irá en el siguiente). */
async function roomReport() {
  if (S.mode !== 'room' || !ROOM.code || !ROOM.me || ROOM.busy) return;
  ROOM.busy = true;
  try { const j = await api(`room/${ROOM.code}/report`, { token: ROOM.me.token, score: Math.round(S.total), stage: S.stage, run: Math.max(1, S.runs), correct: S.correct, answered: S.answered, topics: S.tq }); for (const h of j.inbox ?? []) hexIn(h); classGoal(); }
  catch { /* sin red: se reintenta */ } finally { ROOM.busy = false; }
}
/** Mandar una carta de interacción a otro jugador de la sala. */
async function roomAct(kind, target) { await api(`room/${ROOM.code}/act`, { token: ROOM.me.token, kind, target }); }
/** Aviso flotante (ataques, regalos, objetivo de la clase). */
function toast(icon, html, tone = '') {
  const t = document.createElement('div'); t.className = `toast ${tone}`; t.innerHTML = `<i class="ico">${ICON[icon] ?? ''}</i><span>${html}</span>`; $('toasts').append(t); setTimeout(() => t.remove(), 3900);
}
/** Llega una carta de otro jugador. El Schutzschild para las malas. */
let hexNext = 0;
function hexIn(h) {
  if (S.mode !== 'room' || S.over === 'room') return; const who = esc(h.from), A = INTERACT[h.kind];
  // Si llegan varias a la vez, cada una cruza la pantalla a su turno
  const now = performance.now(), wait = Math.max(0, hexNext - now); hexNext = now + wait + 1100;
  const show = (blocked) => setTimeout(() => { if (S.over !== 'room') void hexFly(h.kind, blocked); }, wait);
  if (h.kind !== 'gift' && S.shield > 0) { S.shield--; toast('shield', `Tu Schutzschild para la <b lang="de">${A.de}</b> de ${who}<small>¡Rebotada!</small>`, 'good'); snd.slam(.2); show(true); hexBadges(); return; }
  flash(h.kind === 'gift' ? '#5fd38d' : '#FF3832', .28, 520); shake(.3); show(false);
  if (h.kind === 'gift') { S.bank += 25; bankTo = S.bank - S.bet; toast('gift', `${who} te regala <b>25 fichas</b><small lang="de">Geschenk!</small>`, 'good'); snd.good(); punch($('bankv'), 1.4, -4, 520); }
  else if (h.kind === 'thief') { const n = Math.min(20, S.bank); S.bank -= n; bankTo = S.bank - S.bet; toast('thief', `${who} te ha robado <b>${n} fichas</b><small lang="de">Taschendieb!</small>`, 'bad'); snd.bad(); shake(.3); }
  else { S.hex[h.kind] = (S.hex[h.kind] ?? 0) + 1; toast(h.kind, `${who} te manda <b lang="de">${A.de}</b><small>${A.es.replace('su próxima', 'tu próxima')}</small>`, 'bad'); snd.glitch(); crt.tear(220, .12); }
  hud();
}
/** Objetivo común: cada tramo conseguido da 15 fichas a todos. */
function classGoal() {
  const g = ROOM.view?.goal; if (!g || S.mode !== 'room') return; const el = $('classGoal'); el.hidden = false;
  $('classFill').style.width = `${Math.round(((g.total % g.step) / g.step) * 100)}%`; $('classTxt').textContent = `${num(g.total % g.step)} / ${num(g.step)} · ${g.reached} ${g.reached === 1 ? 'logro' : 'logros'}`;
  if (S.goalSeen == null) S.goalSeen = g.reached;
  if (g.reached > S.goalSeen && S.over !== 'room') { const n = g.reached - S.goalSeen; S.goalSeen = g.reached; S.bank += 15 * n; bankTo = S.bank - S.bet; toast('gift', `¡Objetivo de la clase conseguido! <b>+${15 * n} fichas</b> para todos<small>Gemeinsam sind wir stark.</small>`, 'good'); snd.win(); hud(); }
}
async function roomOver() {
  if (S.over === 'room') return; S.over = 'room'; stopRoom(); await roomReport().catch(() => {}); try { await api(`room/${ROOM.code}`); } catch { /* último ranking conocido */ }
  stopGame(); finalView();
}
let finalK = null;
function finalView() {
  stopRoom(); panel('final'); $('roomPill').hidden = true; const v = ROOM.view, r = rankOf(v), me = v.players.find((p) => p.id === ROOM.me?.id);
  slam($('finalT'), 'Zeit um!'); snd.win();
  $('finalP').innerHTML = me ? `Has quedado <b>${ord(r)}</b> de ${v.players.length} con <b>${num(me.best)}</b> puntos (ronda ${me.bestStage || 1}) · ${me.correct}/${me.answered} aciertos.` : 'La sala ha terminado.';
  liveList($('finalRank'), rankRows(v.players.slice(0, 8), ROOM.me?.id));
  finalK ??= KlausWeb.create($('finalKlaus'), { skin: 'royal', state: 'celebrating', fps: 30, animations: effects });
  finalK.setSkin(r && r <= 3 ? 'royal' : 'default'); finalK.setState(r && r <= 3 ? 'celebrating' : 'happy');
  // Los tres primeros se llevan su lluvia de palos y su destello
  if (effects && r && r <= 3) { flash('#E9B949', .25, 600); const g = gr(); for (let i = 0; i < 7; i++) setTimeout(() => !$('final').hidden && fx.suits(g.width * rnd(.1, .9), -20, 14), 300 + i * 240); }
  if (!ROOM.me) return;
  const code = ROOM.code; $('finalWait').hidden = false;
  ROOM.loop = setInterval(async () => {
    try { await api(`room/${code}`); } catch (e) { if (e.gone) { stopRoom(); $('finalWait').hidden = true; } return; }
    if (ROOM.code !== code) return;
    if (ROOM.view.status === 'live') { $('finalWait').hidden = true; playRoom(); }
    else liveList($('finalRank'), rankRows(ROOM.view.players.slice(0, 8), ROOM.me?.id));
  }, 3000);
}
/** La sala ya no existe (caducó): de vuelta al inicio, con el aviso en el formulario de entrada. */
function roomGone() { LS.set('dd:last', null); goHome(); homeView('join'); $('joinErr').textContent = 'Esa sala ya no existe. Pide el código nuevo al profe.'; }
function stopRoom() { clearInterval(ROOM.loop); clearInterval(ROOM.beat); ROOM.loop = ROOM.beat = 0; }
const rankRows = (ps, meId, dots) => { const top = Math.max(1, ...ps.map((p) => p.best)); return ps.map((p, i) => `<li data-id="${esc(p.id)}" class="${p.id === meId ? 'me' : ''}${i < 3 ? ` top top${i + 1}` : ''}"><span class="rk">${i + 1}</span><b class="nm">${esc(p.name)}</b><span class="st">Ronda ${p.bestStage || 1}</span><span class="ac">${p.answered ? Math.round((p.correct / p.answered) * 100) : 0}%</span><output>${num(p.best)}</output>${dots ? `<i class="dot${p.live ? ' on' : ''}" title="${p.live ? 'Jugando ahora' : 'Sin conexión'}"></i><i class="race" style="width:${((p.best / top) * 100).toFixed(1)}%"></i>` : ''}</li>`).join(''); };
/**
 * Redibuja una lista solo si ha cambiado. Las filas que ya estaban no vuelven a entrar: se deslizan de su sitio antiguo
 * al nuevo (FLIP) y, si su número sube, dan un golpe. Las nuevas entran con su animación.
 */
function liveList(el, html) {
  if (el.dataset.h === html) return; const old = new Map(), vals = new Map(), race = new Map();
  for (const li of el.children) if (li.dataset.id) { old.set(li.dataset.id, li.getBoundingClientRect().top); vals.set(li.dataset.id, li.querySelector('output')?.textContent); race.set(li.dataset.id, li.querySelector('.race')?.style.width); }
  el.dataset.h = html; el.innerHTML = html;
  for (const li of el.children) {
    const id = li.dataset.id; if (!old.has(id)) continue; const o = li.querySelector('output'), up = o && vals.get(id) !== o.textContent, bar = li.querySelector('.race');
    if (bar) { bar.style.animation = 'none'; if (effects && race.get(id) && race.get(id) !== bar.style.width) anim(bar, [{ width: race.get(id) }, { width: bar.style.width }], { duration: 900, easing: 'cubic-bezier(.22,1,.36,1)' }); }
    li.style.animation = up && effects ? 'flash 1s var(--out) both' : 'none'; if (up) punch(o, 1.35, -3, 520);
    const dy = old.get(id) - li.getBoundingClientRect().top;
    if (effects && Math.abs(dy) > 2) { anim(li, [{ transform: `translateY(${dy}px)`, zIndex: 2 }, { transform: 'none', zIndex: 2 }], { duration: 620, easing: SPRING }); if (dy > 0) { li.classList.add('climb'); setTimeout(() => li.classList.remove('climb'), 1400); } }
  }
}

// ───────── Profesor: pantalla para el proyector ─────────
function openScreen(code, key) {
  stopRoom(); ROOM.code = code; ROOM.key = key ?? LS.get(`dd:key:${code}`); ROOM.me = null; setUrl(`pantalla=${code}`); panel('screen'); game.dataset.mode = 'screen';
  $('screenUrl').textContent = `${location.host}/deck`; $('screenCode').textContent = code; $('screenTools').hidden = !ROOM.key;
  try { screenK ??= KlausWeb.create($('screenK'), { skin: 'royal', state: 'waving', fps: 24, animations: effects }); } catch { /* sin Klaus */ }
  let seen = 0, feedAt = null, goalSeen = null, leadId = null; const draw = () => {
    const v = ROOM.view; if (!v) return; const live = v.status === 'live', ended = v.status === 'ended', left = (v.endsAt ?? 0) - nowSrv();
    // Lo que pasa en la sala se ve en grande en el proyector: cada ataque o regalo y cada objetivo común conseguido
    const fd = v.feed ?? [], last = fd.reduce((m, f) => Math.max(m, f.at), 0);
    if (feedAt !== null && last > feedAt) fd.filter((f) => f.at > feedAt).slice(-3).forEach((f, i) => setTimeout(() => {
      const bad = !INTERACT[f.kind]?.friendly; callout(`<i class="ico">${ICON[f.kind] ?? ''}</i><b lang="de">${INTERACT[f.kind]?.de ?? f.kind}!</b><small>${esc(f.from)} → ${esc(f.to)}</small>`, { cls: `scr-call ${bad ? 'bad' : 'good'}`, ms: 1900, size: 1.3 });
      bad ? (snd.glitch(), crt.tear(200, .1)) : snd.good(); shake(.25); }, i * 1300));
    feedAt = last;
    const reached = v.goal?.reached ?? 0;
    if (goalSeen !== null && reached > goalSeen) { callout('<b>¡Objetivo de la clase!</b><small>+15 fichas para todos · Gemeinsam sind wir stark</small>', { cls: 'scr-call good', ms: 2600, size: 1.3 }); snd.win(); flash('#5fd38d', .25, 600); if (effects) { const g = gr(); for (let i = 0; i < 6; i++) setTimeout(() => fx.suits(g.width * rnd(.1, .9), -20, 16), i * 220); } }
    goalSeen = reached;
    // Cambio de líder: la clase lo ve en grande
    const lead = v.players[0];
    if (live && leadId && lead && lead.id !== leadId && lead.best > 0) { callout(`<b>¡Nuevo líder!</b><small>${esc(lead.name)} · ${num(lead.best)} puntos</small>`, { cls: 'scr-call good', ms: 2200, size: 1.2 }); snd.win(); if (effects) { const g = gr(); fx.ring(g.width / 2, g.height / 2, '#E9B949', 320, 12, 1.6); } }
    leadId = lead?.id ?? leadId;
    $('screenState').textContent = live ? 'Quedan' : ended ? 'Terminado' : 'Esperando'; $('screenClock').textContent = live ? clock(left) : ended ? '0:00' : `${v.minutes}:00`;
    $('screenClock').classList.toggle('low', live && left < 60_000);
    $('screenTopics').textContent = `Temas: ${v.topics.map((t) => GROUPS[t]?.de ?? t).join(' · ')}`;
    $('screenStart').hidden = live; $('screenStart').textContent = ended ? 'Otra partida' : 'Dar la salida'; $('screenMinutes').hidden = live;
    $('screenMore').hidden = !live; $('screenEnd').hidden = !live;
    $('screenEmpty').hidden = v.players.length > 0; liveList($('ranking'), rankRows(v.players, null, true));
    if (v.players.length > seen) { if (seen) snd.chip(); seen = v.players.length; }
    // Últimos 10 segundos: el reloj late en grande
    const fin = live && left > 0 && left <= 10_500, sec = Math.ceil(left / 1000); $('screenClock').classList.toggle('final', fin);
    if (fin && $('screenClock').dataset.s !== String(sec)) { $('screenClock').dataset.s = sec; snd.heart(); punch($('screenClock'), 1.3, 0, 600); }
    const g = v.goal; $('screenGoal').hidden = !g || !v.players.length;
    if (g) { $('screenGoalFill').style.width = `${Math.round(((g.total % g.step) / g.step) * 100)}%`; $('screenGoalTxt').textContent = `${num(g.total % g.step)} / ${num(g.step)} puntos para el próximo premio común · ${g.reached} conseguidos (+15 fichas a todos cada uno)`; }
    liveList($('feed'), (v.feed ?? []).slice().reverse().map((f) => `<li data-id="${f.at}${esc(f.from)}"><i class="ico">${ICON[f.kind] ?? ''}</i><b>${esc(f.from)}</b> → ${esc(f.to)}: <span lang="de">${INTERACT[f.kind]?.de ?? f.kind}</span></li>`).join(''));
    const TS = $('tstats'), st = Object.entries(v.stats ?? {}).filter(([, [, n]]) => n > 0).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]);
    TS.hidden = !ended || !st.length;
    if (!TS.hidden) TS.innerHTML = `<h3>Lo que más ha costado</h3>${st.map(([t, [ok, n]]) => { const p = Math.round((ok / n) * 100); return `<div class="ts${p < 60 ? ' bad' : p < 80 ? ' mid' : ''}"><b lang="de">${esc(GROUPS[t]?.de ?? t)}</b><i style="--p:${p}%"></i><span>${p}% · ${ok}/${n}</span></div>`; }).join('')}`;
    const P = $('podium'); P.hidden = !ended || !v.players.length;
    if (ended && P.dataset.done !== String(v.endsAt)) {
      P.dataset.done = String(v.endsAt); const top = v.players.slice(0, 3);
      P.innerHTML = [1, 0, 2].filter((i) => top[i]).map((i) => `<div class="pod pod${i + 1}">${i === 0 ? `<span class="pod-crown" aria-hidden="true">${ART.crown}</span>` : ''}<span class="pod-n">${esc(top[i].name)}</span><b>${num(top[i].best)}</b><i>${i + 1}</i></div>`).join('');
      if (effects) setTimeout(() => { flash('#E9B949', .3, 700); const c = P.querySelector('.pod1'); if (c) { const b = box(c); fx.ring(b.cx, b.y, '#E9B949', 260, 10, 1.6); fx.burst(b.cx, b.y, ['#E9B949', '#FFE3A0', '#fff'], 60, 1.4); snd.slam(.3); shake(.3); } }, 900);
      snd.win(); if (effects) { const g = gr(); for (let i = 0; i < 8; i++) setTimeout(() => fx.suits(g.width * rnd(.1, .9), -20, 18), i * 240); }
    }
    if (live && left <= 0) void api(`room/${code}`).then(draw, () => {});
  };
  minuteChips($('screenMinutes'), ROOM.view?.minutes ?? pickMin, (m) => { pickMin = m; });
  const act = async (path, body) => { try { await api(`room/${code}/${path}`, { key: ROOM.key, ...body }); snd.slam(.2); draw(); } catch (e) { alert(e.message); } };
  $('screenStart').onclick = () => act('start', { minutes: pickMin });
  $('screenMore').onclick = () => act('extend', { minutes: 3 });
  $('screenEnd').onclick = () => { if (confirm('¿Terminar la partida ahora?')) act('end'); };
  const tick = async () => { try { await api(`room/${code}`); } catch (e) { $('screenEmpty').hidden = false; $('screenEmpty').textContent = e.message; if (e.gone) stopRoom(); return; } draw(); };
  void tick(); ROOM.loop = setInterval(tick, 2000); ROOM.beat = setInterval(draw, 500);
}

// ───────── Arranque y botones del inicio ─────────
document.addEventListener('click', (e) => {
  if (e.target.closest?.('[data-music]')) { music.set(!music.on); snd.key(); return; }
  const rv = e.target.closest?.('[data-rival]'); if (rv) { const p = ROOM.view?.players.find((x) => x.id === rv.dataset.rival); if (p) duelPick(p, rv); return; }
  if (!$('duelPick').hidden && !e.target.closest?.('#duelPick')) $('duelPick').hidden = true;
  const b = e.target.closest?.('[data-h]'); if (!b) return; const h = b.dataset.h;
  if (h === 'solo') topicsView('solo'); else if (h === 'create') topicsView('create'); else if (h === 'join') homeView('join'); else if (h === 'back') homeView('main');
  else if (h === 'rules') rules(true); else if (h === 'close-rules') { rules(false); LS.set('dd:rules', 1); } else if (h === 'home') goHome(); else if (h === 'close-hands') handsPanel(false);
});
async function boot() {
  // Cada paso de «Cómo se juega» lleva su dibujo en neón
  document.querySelectorAll('#rules .steps li').forEach((li, i) => { const k = ['chip', 'bomb', 'pair', 'target', 'mug', 'gift'][i]; if (k && ICON[k] && !li.querySelector('.ico')) li.insertAdjacentHTML('afterbegin', `<i class="ico">${ICON[k]}</i>`); });
  const q = new URLSearchParams(location.search), screen = q.get('pantalla')?.toUpperCase(), sala = q.get('sala')?.toUpperCase(), last = LS.get('dd:last');
  game.dataset.mode = 'home'; phase('inicio'); music.paint();
  if (screen && /^[A-Z2-9]{4}$/.test(screen)) { try { await api(`room/${screen}`); return openScreen(screen); } catch { /* sala caducada: al inicio */ } }
  panel('home'); homeView(sala ? 'join' : 'main');
  if (sala && last?.code === sala && last.token) {
    try { await api(`room/${sala}`); if (ROOM.view.players.some((p) => p.id === last.id)) return enterRoom(sala, last); } catch { /* sala caducada */ }
  }
  if (q.get('demo') === 'duelo') { LS.set('dd:rules', 1); return duelDemoStart(); }
  if (!LS.get('dd:rules') && !sala) setTimeout(() => rules(true), 600);
}
