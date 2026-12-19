// Deutsch Deck · capturas del duelo «Kopf an Kopf» con el rival de mentira de ?demo=duelo (escritorio y móvil).
//   BASE=http://localhost:5183 node scripts/deck-duel-shots.mjs
import { launch, sleep } from './cdp.mjs';

const L = await launch({ shots: 'shots/deck-duel', base: process.env.BASE ?? 'http://localhost:5183' });
let bad = 0;
try {
  for (const [tag, w, h, mobile] of [['d', 1280, 800, false], ['m', 390, 844, true]]) {
    const P = await L.newPage(`duel-${tag}`, w, h, mobile);
    await L.send('Page.bringToFront', {}, P.sid); await L.send('Emulation.setFocusEmulationEnabled', { enabled: true }, P.sid);
    await P.go('/deck?demo=duelo'); await P.until(`!!window.__deck`, 'carga', 15000);
    await P.until(`!document.getElementById('duelCard').hidden`, 'reto', 20000); await sleep(900); await P.shot(`${tag}-1-reto`);
    await P.eval(`document.querySelector('#duelCard [data-yes]').click(); true`);
    await P.until(`!document.getElementById('duel').hidden`, 'presentación', 15000); await sleep(1300); await P.shot(`${tag}-2-vs`);
    await P.until(`__deck.S.phase === 'pregunta' && document.querySelectorAll('#opts .opt').length > 1`, 'pregunta del duelo', 15000); await sleep(1200); await P.shot(`${tag}-3-pregunta`);
    await P.eval(`[...document.querySelectorAll('#opts .opt')].find((b) => b.ok).click(); true`);
    await P.until(`__deck.S.phase === 'mano' && !__deck.S.busy`, 'mano del duelo', 15000); await sleep(500);
    await P.eval(`(() => { const S = __deck.S, by = {}; S.hand.forEach((c) => (by[c.v] ??= []).push(c)); const g = Object.values(by).sort((a, b) => b.length - a.length)[0]; [...g, ...S.hand.filter((c) => !g.includes(c))].slice(0, S.max).forEach((c) => c.el.click()); return true })()`);
    await sleep(500); await P.shot(`${tag}-4-mano`);
    await P.eval(`document.getElementById('bPlay').click(); true`);
    await P.until(`!document.getElementById('duel').hidden && document.getElementById('duel').dataset.mode === 'result'`, 'resultado', 25000); await sleep(300); await P.shot(`${tag}-5-esperando`);
    await P.until(`!!document.querySelector('#duelBtns [data-back]')`, 'sello', 20000); await sleep(1400); await P.shot(`${tag}-6-resultado`);
    const before = await P.eval(`__deck.S.score`);
    await P.eval(`document.querySelector('#duelBtns [data-back]').click(); true`);
    await P.until(`__deck.S.phase === 'apuesta' && !__deck.S.busy && document.getElementById('duel').hidden`, 'vuelta a la partida', 15000); await sleep(900); await P.shot(`${tag}-7-vuelta`);
    const st = await P.eval(`({ hand: __deck.S.hand.length, score: __deck.S.score, duel: __deck.S.duel, hands: __deck.S.hands })`);
    const ok = st.hand === 8 && st.score === before && !st.duel && st.hands === 4;
    if (!ok) bad++;
    console.log(tag, ok ? 'OK' : 'FALLA', JSON.stringify(st), 'errores:', P.errors());
    // El retador: elegir rival y apuesta
    await P.eval(`(() => { __deck.S.mode = 'room'; __deck.duel.pick({ id: 'ana', name: 'Ana', best: 900 }, document.querySelector('.board')); return true })()`); await sleep(600); await P.shot(`${tag}-8-retar`);
  }
} finally { await L.close(); }
process.exit(bad ? 1 : 0);
