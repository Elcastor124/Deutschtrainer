// Deutsch Deck · congela cada rótulo grande («Richtig!», la jugada, «Ziel!», «Wahnsinn!») en cuanto aparece y lo fotografía.
// Sin pantalla las animaciones van con retraso: así se ve de verdad cómo queda cada uno.
//   BASE=http://localhost:5183 node scripts/deck-freeze.mjs
import { launch, sleep } from './cdp.mjs';

const L = await launch({ shots: 'shots/deck-look', base: process.env.BASE ?? 'http://localhost:5183' });
try {
  for (const [tag, w, h, mobile] of [['d', 1280, 800, false], ['m', 390, 844, true]]) {
    const P = await L.newPage(`fz-${tag}`, w, h, mobile);
    await L.send('Page.bringToFront', {}, P.sid); await L.send('Emulation.setFocusEmulationEnabled', { enabled: true }, P.sid);
    await P.go('/deck'); await P.until(`!!window.__deck`, 'carga', 15000);
    await P.eval(`localStorage.setItem('dd:rules', '1'); true`); await P.reload(); await P.until(`!!window.__deck && !document.querySelector('#home').hidden`, 'inicio', 15000);
    await P.eval(`(() => { __deck.startGame({ base: 'fz', topics: [], mode: 'solo' }); return true })()`);
    await P.until(`__deck.S.phase === 'apuesta' && !__deck.S.busy`, 'apuesta', 15000); await sleep(2200);
    // Cada rótulo buscado congela las animaciones a los 230 ms de aparecer y se fija en su momento visible (sin pantalla arrancan tarde)
    await P.eval(`(() => { __deck.S.goal = 30; window.__want = ['ok-call', 'hand-call', 'goal-call', 'tier']; window.__frozen = [];
      new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const k = n.classList?.contains('callout') && window.__want.find((c) => n.classList.contains(c)); if (k) { window.__want = window.__want.filter((c) => c !== k); setTimeout(() => { document.getAnimations().forEach((a) => a.pause()); n.getAnimations().forEach((a) => { a.currentTime = a.effect.getComputedTiming().duration * .4; }); window.__frozen.push(k); }, 230); } } }).observe(document.getElementById('game'), { childList: true });
      return true })()`);
    const shots = { 'ok-call': '1-richtig', 'hand-call': '2-jugada', 'goal-call': '3-ziel', tier: '4-tier' };
    const grab = async (ms = 15000) => { await P.until(`window.__frozen.length > 0`, 'rótulo', ms); const k = await P.eval(`window.__frozen.shift()`); await P.shot(`${tag}-fz-${shots[k]}`); console.log(tag, 'foto', k); await P.eval(`(() => { document.getAnimations().forEach((a) => a.play()); return true })()`); };
    await P.eval(`(() => { document.querySelector('.ticket[data-l=schwer]').click(); return true })()`);
    await P.until(`__deck.S.phase === 'pregunta'`, 'pregunta', 8000); await sleep(1200);
    await P.eval(`(() => { [...document.querySelectorAll('#opts .opt')].find((b) => b.ok).click(); return true })()`);
    await grab();
    await P.until(`__deck.S.phase === 'mano' && !__deck.S.busy`, 'mano', 12000); await sleep(400);
    await P.eval(`(() => { const S = __deck.S, by = {}; S.hand.forEach((c) => (by[c.v] ??= []).push(c)); const g = Object.values(by).sort((a, b) => b.length - a.length)[0]; [...g, ...S.hand.filter((c) => !g.includes(c))].slice(0, S.max).forEach((c) => c.el.click()); document.getElementById('bPlay').click(); return true })()`);
    for (let i = 0; i < 3; i++) await grab(20000).catch(() => console.log(tag, 'no salió otro rótulo'));
    await P.until(`__deck.S.phase === 'gana'`, 'gana', 20000); await sleep(2600); await P.shot(`${tag}-fz-5-cuenta`);
    console.log(tag, 'errores:', P.errors());
  }
} finally { await L.close(); }
