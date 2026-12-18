// Deutsch Deck · capturas de cada pantalla (y de momentos de animación) en escritorio y móvil, para revisar el aspecto.
//   BASE=http://localhost:5183 node scripts/deck-shots.mjs [--only d|m]
import { launch, sleep } from './cdp.mjs';

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
const L = await launch({ shots: 'shots/deck-look', base: process.env.BASE ?? 'http://localhost:5183' });
try {
  for (const [tag, w, h, mobile] of [['d', 1280, 800, false], ['m', 390, 844, true]]) {
    if (only && only !== tag) continue;
    const P = await L.newPage(`look-${tag}`, w, h, mobile);
    await L.send('Page.bringToFront', {}, P.sid);
    await L.send('Emulation.setFocusEmulationEnabled', { enabled: true }, P.sid);
    await P.go('/deck'); await P.until(`!!window.__deck`, 'carga', 15000);
    await P.eval(`localStorage.setItem('dd:rules', '1'); true`); await P.reload();
    await P.until(`!document.querySelector('#home').hidden && !!window.__deck`, 'inicio', 15000);
    await sleep(700); await P.shot(`${tag}-00-home-entra`); await sleep(1600); await P.shot(`${tag}-01-home`);
    await P.eval(`document.querySelector('#homeMain [data-h=rules]').click(); true`); await sleep(900); await P.shot(`${tag}-01b-reglas`);
    await P.eval(`document.querySelector('[data-h=close-rules]').click(); true`); await sleep(300);
    if (process.argv.includes('--home')) continue;
    const tap = (sel, i = 0) => P.eval(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!e) throw new Error('no encuentro ${sel}'); e.click(); return true })()`);
    await tap('[data-h=solo]'); await sleep(700); await P.shot(`${tag}-02-temas`);
    await P.eval(`(() => { __deck.startGame({ base: 'look1', topics: [], mode: 'solo' }); return true })()`);
    await sleep(500); await P.shot(`${tag}-03-reparto`);
    await P.until(`__deck.S.phase === 'apuesta' && !__deck.S.busy`, 'apuesta', 15000); await sleep(1200);
    await P.eval(`(() => { const d = __deck; d.S.jokers = ['default', 'fire', 'royal', 'samurai', 'eclipse']; d.renderKlaus(true); return true })()`);
    await sleep(900); await P.shot(`${tag}-04-apuesta`);
    await tap('.ticket[data-l=schwer]'); await sleep(250); await P.shot(`${tag}-05-billete`);
    await P.until(`__deck.S.phase === 'pregunta'`, 'pregunta', 8000); await sleep(1400); await P.shot(`${tag}-06-pregunta`);
    await sleep(7000); await P.shot(`${tag}-07-mecha`);
    const i = await P.eval(`[...document.querySelectorAll('#opts .opt')].findIndex(b => b.ok)`); await tap('#opts .opt', i);
    await sleep(160); await P.shot(`${tag}-08-acierto`);
    await P.until(`__deck.S.phase === 'mano' && !__deck.S.busy`, 'mano', 12000); await sleep(500);
    // Elige la mejor pareja posible para la captura
    await P.eval(`(() => { const S = __deck.S, by = {}; S.hand.forEach(c => (by[c.v] ??= []).push(c)); const g = Object.values(by).sort((a, b) => b.length - a.length)[0]; const pick = [...g, ...S.hand.filter(c => !g.includes(c))].slice(0, S.max); pick.forEach(c => c.el.click()); return true })()`);
    await sleep(600); await P.shot(`${tag}-09-mano`);
    await P.eval(`document.getElementById('bPlay').click(); true`);
    await sleep(900); await P.shot(`${tag}-10-puntua`);
    await sleep(900); await P.shot(`${tag}-11-puntua2`);
    await P.until(`!document.getElementById('boom').hidden`, 'choque', 15000).catch(() => {}); await sleep(120); await P.shot(`${tag}-12-choque`);
    await P.until(`__deck.S.phase !== 'puntuar'`, 'fin', 20000); await sleep(400);
    await P.eval(`(() => { __deck.S.score = 99999; __deck.end(true); return true })()`); await sleep(1500); await P.shot(`${tag}-13-gana`);
    await P.eval(`document.getElementById('endB').click(); true`); await sleep(1800); await P.shot(`${tag}-14-tienda`);
    await P.eval(`(() => { const b = document.querySelector('#endPick .key.buy:not(:disabled)'); b && b.click(); return true })()`); await sleep(300); await P.shot(`${tag}-15-compra`);
    await P.eval(`(() => { __deck.handsPanel(true); return true })()`); await sleep(500); await P.shot(`${tag}-16-jugadas`);
    await P.eval(`(() => { __deck.handsPanel(false); __deck.S.score = 10; __deck.end(false); return true })()`); await sleep(1400); await P.shot(`${tag}-17-pierde`);
    console.log(tag, 'errores:', P.errors());
  }
} finally { await L.close(); }
