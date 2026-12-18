// Deutsch Deck · barrido con un bot para cazar bloqueos: cada Klaus con una mano acertada y otra fallada, la mecha que se
// agota, las Prüfungen (mecha rápida y sin descartes) y comprar en la tienda con la fila de Klaus llena.
// Tras cada jugada el juego debe volver a «apuesta» sin errores en consola.
//   BASE=http://localhost:5183 node scripts/deck-bot.mjs
import { launch, sleep } from './cdp.mjs';

const L = await launch({ shots: 'shots/deck-bot', base: process.env.BASE ?? 'http://localhost:5183' });
let checks = 0;
const check = (ok, msg) => { if (!ok) throw new Error(`FALLA: ${msg}`); checks++; console.log('  PASS', msg); };
try {
  const P = await L.newPage('bot', 1280, 800);
  await L.send('Page.bringToFront', {}, P.sid);
  await P.go('/deck'); await P.until(`!!window.__deck`, 'carga', 15000);
  await P.eval(`localStorage.setItem('dd:rules', '1'); true`); await P.reload();
  await P.until(`!document.querySelector('#home').hidden && !!window.__deck`, 'inicio', 15000); await sleep(800);
  await L.send('Page.bringToFront', {}, P.sid);
  // El bot pulsa con element.click(): busca fallos de lógica (los clics de verdad ya los prueba deck-room-check.mjs).
  const tap = (sel, i = 0) => P.eval(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!e) throw new Error('no encuentro ${sel}'); e.click(); return true })()`);
  const idle = (what, ms = 20000) => P.until(`__deck.S.phase === 'apuesta' && !__deck.S.busy && !__deck.S.going`, what, ms);
  /** Una mano: elige nivel, responde (bien, mal o nada) y juega las cartas que deje. */
  async function hand(level, how) {
    await tap(`.ticket[data-l=${level}]`);
    try { await P.until(`__deck.S.phase === 'pregunta' && document.querySelectorAll('#opts .opt').length > 1`, `pregunta ${level}`); }
    catch (e) { await P.shot('atasco-billete'); console.log(await P.eval(`(() => { const b = document.querySelector('.ticket[data-l=${level}]'); const r = b?.getBoundingClientRect(); return { phase: __deck.S.phase, busy: __deck.S.busy, level: __deck.S.level, dis: b?.disabled, r: r && [r.x, r.y, r.width, r.height].map(Math.round), vis: document.visibilityState, hidden: document.getElementById('sceneBet').hidden, top: (() => { const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e ? e.tagName + '.' + e.className + ' < ' + e.parentElement?.className : null; })(), onclick: typeof b.onclick }; })()`), P.errors()); throw e; }
    await sleep(900);
    if (how !== 'timeout') {
      const i = await P.eval(`[...document.querySelectorAll('#opts .opt')].findIndex(b => ${how === 'ok' ? 'b.ok' : '!b.ok'} && !b.disabled)`);
      await tap('#opts .opt', i);
    }
    try { await P.until(`__deck.S.phase === 'mano' && !__deck.S.busy`, `mano tras ${how}`, how === 'timeout' ? 40000 : 12000); }
    catch (e) { await P.shot('atasco'); console.log(await P.eval(`({ phase: __deck.S.phase, busy: __deck.S.busy, jokers: __deck.S.jokers.join(), opts: [...document.querySelectorAll('#opts .opt')].map(b => (b.dataset.state ?? '-') + (b.disabled ? 'D' : '') + (b.ok ? '*' : '')).join(' '), q: __deck.S.q?.p })`), P.errors()); throw e; }
    await P.eval(`(() => { const n = __deck.S.max; [...document.querySelectorAll('#cards .card:not([disabled])')].slice(0, n).forEach(c => c.click()); return true })()`);
    await sleep(150); await P.eval(`document.getElementById('bPlay').click(); true`);
    await P.until(`__deck.S.phase !== 'puntuar' && !__deck.S.busy`, 'fin de la puntuación', 25000);
  }
  async function fresh(jokers, stage = 1) {
    await P.eval(`(() => { const d = __deck; d.startGame({ base: 'bot${Math.random().toString(36).slice(2, 6)}', topics: [], mode: 'solo' }); return true })()`);
    await idle('mesa nueva');
    await P.eval(`(() => { const d = __deck; d.S.jokers = ${JSON.stringify(jokers)}; d.S.stage = ${stage}; d.S.goal = 99999; d.S.bank = 300; d.S.hands = 9; d.S.handsMax = 9; d.renderKlaus(); return true })()`);
    await P.eval(`document.querySelector('#klauses') && true`);
  }
  const ids = await P.eval(`Object.keys(__deck.KLAUS ?? {})`);
  // Por defecto, una muestra variada (los de animación propia y los nuevos con efectos especiales); DECK_BOT_KLAUS=all para los 56.
  const sample = ['fire', 'glitch', 'samurai', 'void', 'detective', 'berliner', 'winter', 'default', 'agent', 'engel', 'null', 'krampus', 'winterschal', 'bescherung', 'maestro', 'fernsehturm', 'monolith', 'eclipse'];
  const klaus = process.env.DECK_BOT_KLAUS === 'all' ? ids : sample.filter((id) => ids.includes(id));
  check(ids.length === 56, `hay 56 Klaus en el juego (${ids.length})`);
  for (const id of klaus) {
    await fresh([id]); await P.eval(`(() => { __deck.renderKlaus?.(); return true })()`);
    await hand('schwer', 'ok'); await idle(`${id}: vuelve a apuesta tras acertar`);
    await hand('leicht', 'ko'); await idle(`${id}: vuelve a apuesta tras fallar`);
    check(P.errors().length === 0, `${id}: acierto y fallo sin bloqueos ni errores${P.errors().length ? ' → ' + P.errors().slice(0, 2) : ''}`);
  }
  // La mecha se agota sin responder.
  await fresh(['winter']); await hand('mittel', 'timeout'); await idle('vuelve tras agotar la mecha');
  check(await P.eval(`__deck.S.late === true`), 'si la mecha se agota cuenta como fallo y el juego sigue');
  // Prüfungen: ronda 6 (mecha rápida) y 9 (sin descartes), entrando por la tienda como de verdad.
  for (const [stage, rule] of [[5, 'mecha'], [8, 'descarte']]) {
    await fresh(['professor'], stage);
    await P.eval(`(() => { __deck.S.score = 99999; __deck.end(true); return true })()`); await sleep(900);
    await P.eval(`document.getElementById('endB').click(); true`); await sleep(1200);
    await P.eval(`document.getElementById('endB').click(); true`); await idle(`ronda ${stage + 1}`);
    const st = await P.eval(`({ stage: __deck.S.stage, disc: __deck.S.discards, txt: document.getElementById('stage').textContent })`);
    check(st.stage === stage + 1 && /Prüfung/.test(st.txt), `ronda ${stage + 1} es Prüfung (${rule})`);
    if (rule === 'descarte') check(st.disc === 0 && await P.eval(`document.getElementById('bDisc').disabled`), 'Prüfung sin descartes: el botón Descartar queda apagado');
    if (rule === 'mecha') { await tap('.ticket[data-l=leicht]'); await P.until(`__deck.S.phase === 'pregunta'`, 'pregunta rápida'); await sleep(700); check(Number(await P.eval(`document.getElementById('secs').textContent`)) <= 8, 'Prüfung de mecha rápida: menos segundos'); const i = await P.eval(`[...document.querySelectorAll('#opts .opt')].findIndex(b => b.ok)`); await tap('#opts .opt', i); await P.until(`__deck.S.phase === 'mano'`, 'mano'); }
  }
  // Tienda con la fila llena: se cambia un Klaus por otro y devuelven la mitad.
  await fresh(['professor', 'techno', 'fussball', 'detective', 'berliner']);
  await P.eval(`(() => { __deck.S.score = 99999; __deck.S.bank = 400; __deck.end(true); return true })()`); await sleep(900);
  await P.eval(`document.getElementById('endB').click(); true`); await sleep(1500);
  const offer = await P.eval(`[...document.querySelectorAll('.ware')].findIndex(w => w.querySelector('.joker'))`);
  await tap('.ware .buy', offer); await sleep(300);
  check(await P.eval(`document.getElementById('klauses').classList.contains('swap')`), 'fila llena: pide elegir qué Klaus cambiar');
  const hit = await P.hitTest('#klauses .joker', 1); console.log('  hit:', hit, await P.eval(`(() => { const r = document.querySelectorAll('#klauses .joker')[1].getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return [Math.round(r.x), Math.round(r.y), e?.tagName, e?.className, e?.id] })()`));
  check(hit === 'ok', 'la fila de Klaus se puede pulsar por encima de la tienda');
  const before = await P.eval(`({ bank: __deck.S.bank, row: __deck.S.jokers.join() })`);
  await tap('#klauses .joker', 1); await sleep(1200);
  const after = await P.eval(`({ bank: __deck.S.bank, row: __deck.S.jokers.join(), n: __deck.S.jokers.length })`);
  check(after.n === 5 && after.row !== before.row && after.bank < before.bank, `cambio hecho (${before.row} → ${after.row}; ${before.bank} → ${after.bank} fichas)`);
  check(P.errors().length === 0, `sin errores en consola${P.errors().length ? ' → ' + P.errors().slice(0, 3) : ''}`);
  console.log(`OK · ${checks} comprobaciones`);
} finally { await L.close(); }
