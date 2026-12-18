// ═════════ Klaus-Laden: la tienda del casino. La regenta el Barkeeper Klaus ═════════
// Cada visita: 2 Klaus (más comunes que raros), 2 cartas (Lernkarte para subir de nivel una jugada, o un bonus de mano o
// descarte) y, en una sala de clase, 1 carta de interacción con otro jugador. Una oferta sale en Happy Hour (−30 %).
// El barman pone las normas: una sola carta de interacción por visita y nada fiado.
const UPG = { high: [5, 1], pair: [10, 1], two: [15, 1], three: [20, 2], straight: [25, 2], flush: [25, 2], full: [30, 2], four: [35, 3], sf: [40, 4] };
const HAND_WEIGHT = { high: 1, pair: 3, two: 3, three: 3, straight: 2, flush: 2, full: 2, four: 1, sf: .5 };

// ───────── Iconos: uno distinto para cada objeto de la tienda ─────────
const ICON = (() => {
  const C = (x, y, r = 0, mark = '', col = '#D3261F') => `<g transform="rotate(${r} ${x + 8} ${y + 12})"><rect x="${x}" y="${y}" width="16" height="24" rx="2.6" fill="#F7F4EC" stroke="#151514" stroke-width="1.6"/>${mark ? `<text x="${x + 8}" y="${y + 16.5}" text-anchor="middle" font-size="11" font-weight="800" font-family="Barlow Condensed,sans-serif" fill="${col}">${mark}</text>` : ''}</g>`;
  const heart = (x, y, s = 1, f = '#D3261F') => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 3C-3 0-7 1-7 5c0 3 4 6 7 8 3-2 7-5 7-8 0-4-4-5-7-2Z" fill="${f}"/>`;
  const wrap = (body) => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
  return {
    high: wrap(C(16, 12, 0, 'A')),
    pair: wrap(C(9, 12, -10, '7', '#1A1916') + C(23, 12, 10, '7')),
    two: wrap(C(5, 14, -8, '5', '#1F7A46') + C(13, 12, 4, '5') + C(21, 14, -4, '9', '#1A1916') + C(28, 12, 8, '9')),
    three: wrap(C(6, 14, -18, 'K', '#1A1916') + C(16, 10, 0, 'K') + C(26, 14, 18, 'K', '#B97A08')),
    straight: wrap(C(2, 20, 0, '4') + C(10, 15, 0, '5', '#1A1916') + C(18, 10, 0, '6') + C(26, 5, 0, '7', '#1F7A46') + '<path d="M4 46h40" stroke="#E9B949" stroke-width="3" stroke-linecap="round"/>'),
    flush: wrap(C(6, 13, -16) + C(16, 10, 0) + C(26, 13, 16) + heart(14, 20, .8) + heart(24, 17, .8) + heart(34, 20, .8)),
    full: wrap('<path d="M7 24 24 9l17 15v17H7Z" fill="#E9B949" stroke="#151514" stroke-width="2.2" stroke-linejoin="round"/><rect x="19" y="29" width="10" height="12" fill="#151514"/><rect x="11" y="27" width="6" height="6" fill="#F7F4EC" stroke="#151514"/><rect x="31" y="27" width="6" height="6" fill="#F7F4EC" stroke="#151514"/>'),
    four: wrap(C(3, 14, -20, 'B', '#1A1916') + C(11, 11, -7, 'B') + C(20, 11, 7, 'B', '#1F7A46') + C(28, 14, 20, 'B', '#B97A08')),
    sf: wrap(C(4, 20, 0) + C(14, 13, 0) + C(24, 6, 0) + heart(12, 26, .7) + heart(22, 19, .7) + heart(32, 12, .7) + '<path d="M30 3l3 4 3-4 3 4 3-4-1 7h-10Z" fill="#E9B949" stroke="#151514" stroke-width="1.2"/>'),
    hand: wrap('<path d="M14 40c-4-5-7-12-7-16 0-2 3-3 5-1l4 5V11c0-2 4-2 4 0v11-15c0-2 4-2 4 0v15-13c0-2 4-2 4 0v13-9c0-2 4-2 4 0v17c0 6-3 10-6 13Z" fill="#F2C69A" stroke="#151514" stroke-width="2" stroke-linejoin="round"/><circle cx="38" cy="10" r="8" fill="#3E9A63" stroke="#151514" stroke-width="1.6"/><path d="M38 6v8M34 10h8" stroke="#fff" stroke-width="2.4"/>'),
    disc: wrap('<path d="M24 8a16 16 0 0 1 14 8" fill="none" stroke="#3E9A63" stroke-width="5" stroke-linecap="round"/><path d="m39 9 0 8-8-1" fill="none" stroke="#3E9A63" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 40a16 16 0 0 1-14-8" fill="none" stroke="#3E9A63" stroke-width="5" stroke-linecap="round"/><path d="m9 39 0-8 8 1" fill="none" stroke="#3E9A63" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' + C(16, 12, 12)),
    bomb: wrap('<circle cx="21" cy="29" r="14" fill="#1A1916" stroke="#000" stroke-width="2"/><path d="M15 23a8 8 0 0 1 6-4" stroke="#6b6963" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M30 18l5-6" stroke="#B97A08" stroke-width="4" stroke-linecap="round"/><path d="M38 9l-3 3M41 13h-4M37 5v4" stroke="#FF7A2A" stroke-width="2.6" stroke-linecap="round"/>'),
    thief: wrap('<path d="M14 18c-5 5-8 11-8 16 0 7 7 10 18 10s18-3 18-10c0-5-3-11-8-16Z" fill="#B97A08" stroke="#151514" stroke-width="2"/><path d="M15 18h18l-4-7h-10Z" fill="#8f5a06" stroke="#151514" stroke-width="2"/><circle cx="24" cy="32" r="6" fill="#E9B949" stroke="#151514" stroke-width="1.6"/><path d="M9 6l10 7M14 4l6 8" stroke="#1A1916" stroke-width="2.4" stroke-linecap="round"/>'),
    fog: wrap('<path d="M12 34c-6 0-8-8-2-10 0-7 9-10 13-5 3-6 14-5 14 3 6 0 8 9 1 12Z" fill="#C9C7C1" stroke="#6b6963" stroke-width="2"/><path d="M8 40h20M16 44h24" stroke="#9a9892" stroke-width="2.6" stroke-linecap="round"/>'),
    shield: wrap('<path d="M24 5 39 10v12c0 10-7 17-15 21C16 39 9 32 9 22V10Z" fill="#6DA8FF" stroke="#151514" stroke-width="2.2" stroke-linejoin="round"/><path d="m17 23 5 5 9-10" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>'),
    gift: wrap('<rect x="8" y="20" width="32" height="22" rx="2" fill="#D3261F" stroke="#151514" stroke-width="2"/><rect x="6" y="14" width="36" height="8" rx="2" fill="#FF3832" stroke="#151514" stroke-width="2"/><path d="M24 14v28" stroke="#E9B949" stroke-width="5"/><path d="M24 14c-6-9-14-6-11-1 2 2 7 2 11 1Zm0 0c6-9 14-6 11-1-2 2-7 2-11 1Z" fill="#E9B949" stroke="#151514" stroke-width="1.6"/>'),
    reroll: wrap('<rect x="9" y="9" width="30" height="30" rx="6" fill="#F7F4EC" stroke="#151514" stroke-width="2.2"/><circle cx="17" cy="17" r="3" fill="#151514"/><circle cx="31" cy="31" r="3" fill="#151514"/><circle cx="24" cy="24" r="3" fill="#D3261F"/>'),
  };
})();

// ───────── Cartas de interacción (solo en salas): van al jugador que tienes justo delante en el ranking ─────────
const INTERACT = {
  bomb: { de: 'Zeitbombe', es: 'su próxima mecha arde casi el doble de rápido', price: 18 },
  thief: { de: 'Taschendieb', es: 'le quitas hasta 20 fichas (tú te llevas 15)', price: 22 },
  fog: { de: 'Nebel', es: 'su próxima pregunta sale tapada 3 segundos', price: 14 },
  gift: { de: 'Geschenk', es: '+25 fichas al último del ranking', price: 10, friendly: true },
  shield: { de: 'Schutzschild', es: 'para ti: bloquea el próximo ataque', price: 12, self: true },
};

// ───────── El barman: frases en alemán con su traducción ─────────
const BAR = {
  hello: ['Willkommen an meiner Bar! · ¡Bienvenido a mi barra!', 'Was darf’s sein? · ¿Qué te pongo?', 'Setz dich, Spieler. · Siéntate, jugador.'],
  happy: ['Heute Happy Hour: ein Angebot billiger! · Happy hour: una oferta más barata.'],
  buy: ['Gute Wahl! · ¡Buena elección!', 'Prost! · ¡Salud!', 'Das passt zu dir. · Eso te va.', 'Sehr elegant. · Muy elegante.'],
  poor: ['Ohne Fichas keine Karten. · Sin fichas no hay cartas.', 'Hier wird nicht angeschrieben! · ¡Aquí no se fía!'],
  reroll: ['Neue Runde, neue Karten! · ¡Ronda nueva, cartas nuevas!', 'Ich mische noch mal. · Barajo otra vez.'],
  mean: ['Gemein… aber erlaubt. · Qué malo… pero vale.', 'Das gibt Ärger! · ¡Esto trae lío!'],
  nice: ['Wie nett von dir! · ¡Qué detalle!'],
  limit: ['Nur eine solche Karte pro Besuch! · ¡Solo una de esas por visita!'],
  bye: ['Viel Glück! · ¡Suerte!', 'Bis gleich! · ¡Hasta ahora!'],
};
let barK = null, barLast = '';
function say(kind) {
  const el = $('barSay'); if (!el) return; let line = pick(BAR[kind]); if (BAR[kind].length > 1) while (line === barLast) line = pick(BAR[kind]); barLast = line;
  const [de, es] = line.split(' · '); el.innerHTML = `<span lang="de">${de}</span><small>${es}</small>`; punch(el, 1.08, rnd(-2, 2), 420);
  barK?.playState(kind === 'poor' || kind === 'limit' ? 'angry' : kind === 'mean' ? 'thinking' : 'happy', 1200);
}
function shopLine() {
  const n = $('shopBank'); if (n) n.textContent = num(S.bank);
  $('endPick').querySelectorAll('[data-price]').forEach((b) => { if (!b.classList.contains('done') && !b.dataset.blocked) b.disabled = S.bank < Number(b.dataset.price); });
}
function shop(run) {
  if (run !== S.run) return; $('end').dataset.shop = 'true'; slam($('endT'), 'Klaus-Laden', { gap: 40 }); S.acted = false;
  $('barman').hidden = false; barK ??= KlausWeb.create($('barK'), { skin: 'maestro', state: 'waving', fps: 24, animations: effects }); barK.setState('waving');
  $('endP').innerHTML = `Tienes <b id="shopBank">${num(S.bank)}</b> fichas. Lo que compres te sirve para el resto de la partida.`;
  $('endB').textContent = `Ronda ${S.stage + 1}: ${num(goalFor(S.stage + 1))} puntos →`; $('endB').onclick = () => { say('bye'); next(true); };
  stock(run); setTimeout(() => run === S.run && say(S.happy >= 0 ? 'happy' : 'hello'), 500);
}
/** Elige con pesos (r = azar con semilla). */
const weighted = (ids, w, r) => { const tot = ids.reduce((m, id) => m + w(id), 0); let x = r() * tot; for (const id of ids) { x -= w(id); if (x < 0) return id; } return ids.at(-1); };
/** A quién va una carta de interacción: el jugador justo delante en el ranking (o el segundo, si vas primero). */
function rival(friendly) {
  const ps = (ROOM.view?.players ?? []).filter((p) => p.id !== ROOM.me?.id); if (!ps.length) return null;
  if (friendly) return ps.at(-1);
  const all = ROOM.view.players, i = all.findIndex((p) => p.id === ROOM.me?.id);
  return i > 0 ? all[i - 1] : ps[0];
}
function stock(run) {
  picks.forEach((p) => p.destroy()); picks = []; const P = $('endPick'); P.innerHTML = ''; P.hidden = false;
  const r = seeded(`shop:${S.stage}:${S.rerolls}`), items = [];
  let pool = Object.keys(KLAUS).filter((id) => !S.jokers.includes(id));
  for (let i = 0; i < 2 && pool.length; i++) { const id = weighted(pool, (x) => RAR_WEIGHT[KLAUS[x].rar] ?? 1, r); pool = pool.filter((x) => x !== id); items.push({ kind: 'klaus', id, price: PRICE[KLAUS[id].rar] }); }
  for (let i = 0; i < 2; i++) {
    if (r() < .72) { const h = weighted(Object.keys(HANDS).filter((x) => !items.some((it) => it.id === x)), (x) => HAND_WEIGHT[x], r); items.push({ kind: 'lv', id: h, price: 10 + 8 * (S.lv[h] ?? 0) }); }
    else { const k = items.some((it) => it.kind === 'hand') ? 'disc' : r() < .5 ? 'hand' : 'disc'; items.push({ kind: k, price: k === 'hand' ? 25 : 15 }); }
  }
  if (S.mode === 'room') { const ids = Object.keys(INTERACT), id = ids[Math.floor(r() * ids.length)]; items.push({ kind: 'act', id, price: INTERACT[id].price }); }
  S.happy = Math.floor(r() * items.length); items[S.happy].sale = true; items[S.happy].price = Math.max(5, Math.round(items[S.happy].price * .7));
  items.forEach((it, i) => {
    const w = document.createElement('div'); w.className = `ware${it.sale ? ' sale' : ''}`; let card;
    if (it.kind === 'klaus') { card = klausCard(it.id, true); card.tabIndex = -1; picks.push(KlausWeb.create(card.querySelector('canvas'), { skin: it.id, state: 'idle', fps: 24, animations: effects })); }
    else {
      card = document.createElement('div'); card.className = `lern lern-${it.kind}`;
      if (it.kind === 'lv') { const h = HANDS[it.id], lv = (S.lv[it.id] ?? 0) + 2; card.innerHTML = `<i class="ico">${ICON[it.id]}</i><em>Lernkarte</em><b lang="de">${h[0]}</b><span>${h[1]} · nivel ${lv}</span><p>+${UPG[it.id][0]} puntos y +${UPG[it.id][1]} mult cada vez que la juegues</p>`; }
      else if (it.kind === 'hand') card.innerHTML = `<i class="ico">${ICON.hand}</i><em>Bonus</em><b>+1 mano</b><span>solo la próxima ronda</span><p>Una jugada más para llegar al objetivo</p>`;
      else if (it.kind === 'disc') card.innerHTML = `<i class="ico">${ICON.disc}</i><em>Bonus</em><b>+1 descarte</b><span>solo la próxima ronda</span><p>Cambia cartas una vez más</p>`;
      else {
        const a = INTERACT[it.id], to = a.self ? null : rival(a.friendly); it.to = to;
        card.innerHTML = `<i class="ico">${ICON[it.id]}</i><em>${a.friendly || a.self ? 'Carta amiga' : 'Störkarte'}</em><b lang="de">${a.de}</b><span>${a.self ? 'para ti' : to ? `para ${esc(to.name)}` : 'no hay nadie más'}</span><p>${a.es}</p>`;
        if (!a.self && !to) it.blocked = true;
      }
    }
    if (it.sale) w.insertAdjacentHTML('afterbegin', '<span class="sale-tag">Happy Hour −30 %</span>');
    const buy = document.createElement('button'); buy.type = 'button'; buy.className = 'key buy'; buy.dataset.price = it.price; buy.innerHTML = `Comprar <b>${it.price}</b>`;
    if (it.blocked) { buy.disabled = true; buy.dataset.blocked = '1'; }
    buy.onclick = () => purchase(it, w, buy, run); w.append(card, buy); P.append(w);
    if (effects) anim(w, [{ translate: '0 50vh', rotate: `${(i - 2) * 12}deg` }, { translate: '0 0', rotate: '0deg' }], { duration: 640, delay: 100 + i * 80, easing: SPRING, fill: 'backwards' });
    setTimeout(() => run === S.run && snd.flick(i * 2), 160 + i * 80);
  });
  const tools = document.createElement('div'); tools.className = 'shop-tools';
  const cost = 5 + 3 * S.rerolls, rr = document.createElement('button'); rr.type = 'button'; rr.className = 'key key-ghost reroll'; rr.dataset.price = cost; rr.innerHTML = `<i class="ico sm">${ICON.reroll}</i>Otras ofertas <b>${cost}</b>`;
  rr.onclick = () => { if (run !== S.run) return; if (S.bank < cost) return say('poor'); S.bank -= cost; bankTo = S.bank; S.rerolls++; snd.chip(); snd.whoosh(.3, .08); stock(run); say('reroll'); };
  const hb = document.createElement('button'); hb.type = 'button'; hb.className = 'key key-ghost'; hb.textContent = 'Tus jugadas'; hb.onclick = () => handsPanel(true);
  tools.append(rr, hb); P.append(tools); shopLine();
}
async function purchase(it, w, btn, run) {
  if (run !== S.run || btn.disabled) return;
  if (S.bank < it.price) return say('poor');
  if (it.kind === 'act' && S.acted && !INTERACT[it.id].self) return say('limit');
  if (it.kind === 'klaus' && S.jokers.length >= ROW) {
    $('endP').innerHTML = `Tu fila de Klaus está llena. <b>Toca el Klaus de tu fila</b> que quieres cambiar por ${KLAUS[it.id].name} (te devuelven la mitad de lo que costó).`; $('klauses').classList.add('swap'); snd.up(3);
    $('endPick').querySelectorAll('.ware').forEach((x) => x.classList.toggle('chosen', x === w));
    swapAt = (old) => { const back = Math.floor(PRICE[KLAUS[old].rar] / 2); S.bank += back; buyNow(it, w, btn, run, S.jokers.indexOf(old)); };
    return;
  }
  if (it.kind === 'act' && !INTERACT[it.id].self) {
    btn.disabled = true; btn.textContent = 'Enviando…';
    try { await roomAct(it.id, it.to.id); } catch (e) { btn.disabled = false; btn.innerHTML = `Comprar <b>${it.price}</b>`; $('endP').textContent = e.message; return say('poor'); }
    S.acted = true;
  }
  buyNow(it, w, btn, run, S.jokers.length);
}
async function buyNow(it, w, btn, run, slot) {
  swapAt = null; $('klauses').classList.remove('swap'); S.bank -= it.price; bankTo = S.bank; btn.disabled = true; btn.classList.add('done'); btn.textContent = 'Comprado'; w.classList.add('sold'); snd.chip(); snd.slam(.18); shake(.15); vib(12);
  const a = box(w); fx.burst(a.cx, a.cy, ['#E9B949', '#fff'], 22, 1); const line = (t) => { $('endP').innerHTML = `Tienes <b id="shopBank">${num(S.bank)}</b> fichas. ${t}`; };
  if (it.kind === 'klaus') {
    say('buy'); const t = box($('klauses').children[slot] ?? $('klauses')), c = w.querySelector('.joker');
    if (effects && c) await ended(c.animate([{ translate: '0 0', scale: 1 }, { translate: '0 -24px', scale: 1.1, offset: .25 }, { translate: `${t.cx - a.cx}px ${t.cy - a.cy}px`, scale: t.w / a.w }], { duration: 460, easing: 'cubic-bezier(.5,0,.8,.7)', fill: 'forwards' }), 460);
    if (run !== S.run) return; S.jokers[slot] = it.id; renderKlaus(it.id); const j = ROWK[slot]; if (j) { jolt(j); fx.burst(t.cx, t.cy, [j.acc, '#fff'], 30, 1.2); } if (c) c.style.visibility = 'hidden';
    line(`${KLAUS[it.id].name} ya está en tu fila.`);
  } else if (it.kind === 'lv') { say('buy'); S.lv[it.id] = (S.lv[it.id] ?? 0) + 1; line(`<span lang="de">${HANDS[it.id][0]}</span> sube a nivel ${S.lv[it.id] + 1}.`); levelUp(it.id, w); }
  else if (it.kind === 'hand') { say('buy'); S.plusH++; line(`La próxima ronda tendrás ${BASE_HANDS + S.plusH} manos.`); }
  else if (it.kind === 'disc') { say('buy'); S.plusD++; line(`La próxima ronda tendrás ${BASE_DISC + S.plusD} descartes.`); }
  else if (it.id === 'shield') { say('buy'); S.shield = (S.shield ?? 0) + 1; line('Llevas un Schutzschild: el próximo ataque rebota.'); }
  else { const a = INTERACT[it.id]; say(a.friendly ? 'nice' : 'mean'); if (it.id === 'thief') { S.bank += 15; bankTo = S.bank; } line(`${a.de} enviada a ${esc(it.to.name)}.${it.id === 'thief' ? ' Te llevas 15 fichas.' : ''}`); }
  $('endPick').querySelectorAll('.ware').forEach((x) => x.classList.remove('chosen')); shopLine();
}
/** La carta de jugada sube de nivel: brillo, números que saltan y nota ascendente. */
function levelUp(id, w) { const b = box(w); fx.ring(b.cx, b.cy, '#E9B949', 120, 8); [0, 4, 7, 12, 16].forEach((n, i) => snd.tone(392 * 2 ** (n / 12), .18, .05, { at: i * .06 })); punch(w, 1.12, -3, 520); }

// ───────── Tus jugadas: niveles comprados, como la tabla de manos de los juegos de cartas ─────────
function handsPanel(on) {
  const P = $('hands'); P.hidden = !on; if (!on) return;
  $('handsList').innerHTML = Object.entries(HANDS).map(([id, [de, es, pts, mult]]) => {
    const lv = S.lv[id] ?? 0, u = UPG[id];
    return `<li class="${lv ? 'up' : ''}"><i class="ico">${ICON[id]}</i><b lang="de">${de}</b><span>${es}</span><em>nivel ${lv + 1}</em><output><b>${pts + lv * u[0]}</b> × <b>${mult + lv * u[1]}</b></output></li>`;
  }).join('');
  P.querySelector('.key').focus({ preventScroll: true });
}
