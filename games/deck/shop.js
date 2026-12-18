// ═════════ Klaus-Laden: la tienda del casino. La regenta el Barkeeper Klaus ═════════
// Cada visita: 2 Klaus (más comunes que raros), 2 cartas (Lernkarte para subir de nivel una jugada, o un bonus de mano o
// descarte) y, en una sala de clase, 1 carta de interacción con otro jugador. Una oferta sale en Happy Hour (−30 %).
// El barman pone las normas: una sola carta de interacción por visita y nada fiado.
const UPG = { high: [5, 1], pair: [10, 1], two: [15, 1], three: [20, 2], straight: [25, 2], flush: [25, 2], full: [30, 2], four: [35, 3], sf: [40, 4] };
const HAND_WEIGHT = { high: 1, pair: 3, two: 3, three: 3, straight: 2, flush: 2, full: 2, four: 1, sf: .5 };

// ───────── Iconos: uno distinto para cada objeto de la tienda ─────────
// Dibujados en neón, como la firma de Klaus: solo trazo con halo, sin rellenos (el fondo oscuro de las cartas solo tapa la de detrás).
const ICON = (() => {
  const R = '#FF3832', G = '#E9B949', P = '#F2F1EE', V = '#5fd38d', B = '#64d2ff', O = '#FF7A2A';
  const C = (x, y, r = 0, mark = '', col = P) => `<g transform="rotate(${r} ${x + 8} ${y + 12})"><rect x="${x}" y="${y}" width="16" height="24" rx="2.6" fill="#121211" stroke="${col}" stroke-width="1.7"/>${mark ? `<text x="${x + 8}" y="${y + 16.5}" text-anchor="middle" font-size="11" font-weight="800" font-family="Barlow Condensed,sans-serif" fill="${col}" stroke="none">${mark}</text>` : ''}</g>`;
  const heart = (x, y, s = 1, c = R) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 3C-3 0-7 1-7 5c0 3 4 6 7 8 3-2 7-5 7-8 0-4-4-5-7-2Z" stroke="${c}" stroke-width="${(2 / s).toFixed(1)}"/>`;
  const wrap = (body) => `<svg viewBox="0 0 48 48" aria-hidden="true"><g filter="url(#neon)" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
  return {
    high: wrap(C(16, 12, 0, 'A', G) + `<path d="M12 9l2-4M36 9l-2-4M24 6V2" stroke="${G}"/>`),
    pair: wrap(C(9, 12, -10, '7', P) + C(23, 12, 10, '7', R)),
    two: wrap(C(5, 14, -8, '5', V) + C(13, 12, 4, '5', P) + C(21, 14, -4, '9', B) + C(28, 12, 8, '9', R)),
    three: wrap(C(6, 14, -18, 'K', P) + C(16, 10, 0, 'K', G) + C(26, 14, 18, 'K', R)),
    straight: wrap(C(2, 20, 0, '4', P) + C(10, 15, 0, '5', B) + C(18, 10, 0, '6', V) + C(26, 5, 0, '7', R) + `<path d="M4 46h40M38 42l6 4-6 4" stroke="${G}"/>`),
    flush: wrap(C(6, 13, -16, '', R) + C(16, 10, 0, '', R) + C(26, 13, 16, '', R) + heart(24, 17, .9)),
    full: wrap(`<path d="M7 24 24 9l17 15v17H7Z" stroke="${G}"/><path d="M20 41V31h8v10" stroke="${P}"/><path d="M11 27h6v6h-6ZM31 27h6v6h-6Z" stroke="${B}"/>`),
    four: wrap(C(3, 14, -20, 'B', P) + C(11, 11, -7, 'B', R) + C(20, 11, 7, 'B', V) + C(28, 14, 20, 'B', G)),
    sf: wrap(C(4, 20, 0, '', R) + C(14, 13, 0, '', R) + C(24, 6, 0, '', R) + heart(32, 14, .7) + `<path d="M30 3l3 4 3-4 3 4 3-4-1 7h-10Z" stroke="${G}" stroke-width="1.8"/>`),
    hand: wrap(`<path d="M14 40c-4-5-7-12-7-16 0-2 3-3 5-1l4 5V11c0-2 4-2 4 0v11-15c0-2 4-2 4 0v15-13c0-2 4-2 4 0v13-9c0-2 4-2 4 0v17c0 6-3 10-6 13Z" stroke="${P}"/><circle cx="38" cy="10" r="7" stroke="${V}"/><path d="M38 6.500v7M34.500 10h7" stroke="${V}"/>`),
    disc: wrap(C(16, 12, 12, '', P) + `<path d="M24 6a17 17 0 0 1 15 9M39 7v8h-8" stroke="${V}" stroke-width="3"/><path d="M24 42a17 17 0 0 1-15-9M9 41v-8h8" stroke="${V}" stroke-width="3"/>`),
    bomb: wrap(`<circle cx="21" cy="29" r="13" stroke="${P}"/><path d="M14 24a8 8 0 0 1 6-5" stroke="${P}" opacity=".6"/><path d="M30 19l5-6" stroke="${G}" stroke-width="3"/><path d="M39 8l-2 2M42 13h-3M37 4v3" stroke="${O}" stroke-width="2.6"/>`),
    thief: wrap(`<path d="M14 18c-5 5-8 11-8 16 0 7 7 10 18 10s18-3 18-10c0-5-3-11-8-16Z" stroke="${G}"/><path d="M15 18h18l-4-7h-10Z" stroke="${G}"/><circle cx="24" cy="32" r="5.500" stroke="${P}"/><path d="M24 29v6" stroke="${P}"/><path d="M8 6l10 7M14 3l6 8" stroke="${R}"/>`),
    fog: wrap(`<path d="M12 33c-6 0-8-8-2-10 0-7 9-10 13-5 3-6 14-5 14 3 6 0 8 9 1 12Z" stroke="${B}"/><path d="M8 40h20M16 45h24" stroke="${P}" opacity=".7"/>`),
    shield: wrap(`<path d="M24 5 39 10v12c0 10-7 17-15 21C16 39 9 32 9 22V10Z" stroke="${B}"/><path d="m17 23 5 5 9-10" stroke="${P}" stroke-width="3"/>`),
    gift: wrap(`<path d="M8 21h32v20H8Z" stroke="${R}"/><path d="M6 15h36v6H6Z" stroke="${R}"/><path d="M24 15v26" stroke="${G}" stroke-width="3"/><path d="M24 15c-6-9-14-6-11-1 2 2 7 2 11 1Zm0 0c6-9 14-6 11-1-2 2-7 2-11 1Z" stroke="${G}"/>`),
    chip: wrap(`<circle cx="24" cy="24" r="17" stroke="${G}"/><circle cx="24" cy="24" r="10" stroke="${P}"/><path d="M24 7v5M24 36v5M7 24h5M36 24h5M12 12l3.500 3.500M32.500 32.500 36 36M36 12l-3.500 3.500M15.500 32.500 12 36" stroke="${G}"/>`),
    target: wrap(`<circle cx="22" cy="26" r="16" stroke="${R}"/><circle cx="22" cy="26" r="9" stroke="${P}"/><circle cx="22" cy="26" r="2.500" stroke="${R}"/><path d="M22 26 40 8M34 8h6v6" stroke="${G}"/>`),
    mug: wrap(`<path d="M10 16h24v24a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4Z" stroke="${G}"/><path d="M34 21h5a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5" stroke="${G}"/><path d="M9 15c-2-6 5-9 8-6 2-5 10-5 12 0 4-2 9 1 7 6" stroke="${P}"/><path d="M17 23v14M24 23v14" stroke="${G}" opacity=".6"/>`),
    reroll: wrap(`<rect x="9" y="9" width="30" height="30" rx="6" stroke="${P}"/><circle cx="17" cy="17" r="2.400" stroke="${P}"/><circle cx="31" cy="31" r="2.400" stroke="${P}"/><circle cx="24" cy="24" r="2.400" stroke="${R}"/>`),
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
  if (run !== S.run) return; fx.clear(); $('end').dataset.shop = 'true'; slam($('endT'), 'Klaus-Laden', { gap: 40 }); S.acted = false; snd.whoosh(.4, .08);
  if (effects) { anim($('barman'), [{ translate: '-60vw 0', rotate: '-8deg' }, { translate: '0 0', rotate: '0deg' }], { duration: 760, easing: SPRING, fill: 'backwards' }); setTimeout(() => { if (run !== S.run) return; const b = box($('barman')); fx.ring(b.cx, b.cy, '#E9B949', 150, 6); snd.slam(.14); }, 420); }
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
      card = document.createElement('div'); card.className = `lern lern-${it.kind}${it.kind === 'act' && (INTERACT[it.id].friendly || INTERACT[it.id].self) ? ' friendly' : ''}`;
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
  const from = $('shopBank') ? box($('shopBank')) : null;
  swapAt = null; $('klauses').classList.remove('swap'); S.bank -= it.price; bankTo = S.bank; btn.disabled = true; btn.classList.add('done'); btn.textContent = 'Comprado'; w.classList.add('sold'); snd.chip(); vib(12);
  const a = box(w); const line = (t) => { $('endP').innerHTML = `Tienes <b id="shopBank">${num(S.bank)}</b> fichas. ${t}`; };
  // Las fichas cruzan la barra hasta la oferta y cae el sello de vendido
  if (effects && from) chipsFor(it.price).slice(0, 6).forEach((v, i) => setTimeout(() => run === S.run && fly(v, from, a, 380), i * 50));
  setTimeout(() => {
    if (run !== S.run || !w.isConnected) return; const st = document.createElement('span'); st.className = 'stamp'; st.textContent = it.kind === 'act' && !INTERACT[it.id].self ? 'Gesendet' : 'Verkauft'; w.append(st); snd.slam(.24); shake(.2); fx.burst(a.cx, a.cy, ['#E9B949', '#fff', '#FF3832'], 26, 1.1); fx.ring(a.cx, a.cy, '#FF3832', 110, 6);
    anim(st, [{ scale: 3, opacity: 0, rotate: '-30deg' }, { scale: 1, opacity: 1, rotate: '-14deg' }], { duration: 260, easing: 'cubic-bezier(.6,0,.9,.5)', fill: 'backwards' });
  }, effects && from ? 330 : 0);
  if (it.kind === 'klaus') {
    say('buy'); const t = box($('klauses').children[slot] ?? $('klauses')), c = w.querySelector('.joker');
    if (effects && c) await ended(c.animate([{ translate: '0 0', scale: 1 }, { translate: '0 -24px', scale: 1.1, offset: .25 }, { translate: `${t.cx - a.cx}px ${t.cy - a.cy}px`, scale: t.w / a.w }], { duration: 460, easing: 'cubic-bezier(.5,0,.8,.7)', fill: 'forwards' }), 460);
    if (run !== S.run) return; S.jokers[slot] = it.id; renderKlaus(it.id); const j = ROWK[slot]; if (j) { jolt(j); fx.burst(t.cx, t.cy, [j.acc, '#fff'], 30, 1.2); } if (c) c.style.visibility = 'hidden';
    line(`${KLAUS[it.id].name} ya está en tu fila.`);
  } else if (it.kind === 'lv') { say('buy'); S.lv[it.id] = (S.lv[it.id] ?? 0) + 1; line(`<span lang="de">${HANDS[it.id][0]}</span> sube a nivel ${S.lv[it.id] + 1}.`); levelUp(it.id, w); }
  else if (it.kind === 'hand') { say('buy'); S.plusH++; line(`La próxima ronda tendrás ${BASE_HANDS + S.plusH} manos.`); }
  else if (it.kind === 'disc') { say('buy'); S.plusD++; line(`La próxima ronda tendrás ${BASE_DISC + S.plusD} descartes.`); }
  else if (it.id === 'shield') { say('buy'); S.shield = (S.shield ?? 0) + 1; line('Llevas un Schutzschild: el próximo ataque rebota.'); hexBadges(); const k = w.querySelector('.lern'); if (effects && k) { const b = box(k); fx.ring(b.cx, b.cy, '#64d2ff', 140, 8); fx.burst(b.cx, b.cy, ['#64d2ff', '#fff'], 24, 1); } }
  else {
    const a = INTERACT[it.id]; say(a.friendly ? 'nice' : 'mean'); if (it.id === 'thief') { S.bank += 15; bankTo = S.bank; } line(`${a.de} enviada a ${esc(it.to.name)}.${it.id === 'thief' ? ' Te llevas 15 fichas.' : ''}`);
    // La carta sale volando por arriba hacia su destino, dejando estela
    const k = w.querySelector('.lern'); if (effects && k) {
      snd.whoosh(.45, .1); const an = anim(k, [{ translate: '0 0', rotate: '0deg', scale: 1 }, { translate: '0 -24px', rotate: '-6deg', scale: 1.08, offset: .2 }, { translate: `${rnd(-80, 80)}px -115vh`, rotate: `${rnd(-30, 30)}deg`, scale: .5 }], { duration: 760, easing: 'cubic-bezier(.5,0,.75,.4)', fill: 'forwards' });
      fx.emit(() => { if (!k.isConnected) return; const b = box(k); fx.spark(b.cx, b.y + b.h, 2); if (!a.friendly) fx.flame(b.cx, b.y + b.h, b.w * .4, 1, .7); }, 760);
      ended(an, 760).then(() => { if (run === S.run) callout(`<i class="ico">${ICON[it.id]}</i><b lang="de">${a.de}!</b><small>para ${esc(it.to.name)}</small>`, { at: { x: gr().width / 2, y: gr().height * .2 }, cls: `hex-call ${a.friendly ? 'good' : 'bad'}`, ms: 1400, size: .8 }); });
    }
  }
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
