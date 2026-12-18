// Deutsch Deck · simulador de equilibrio. Juega miles de partidas con tres perfiles de alumno y las MISMAS reglas de los
// Klaus (games/deck/jokers.js), las mismas jugadas, objetivos, recompensas y tienda (simplificada). Sirve para ajustar
// la curva de objetivos y los precios, y para ver si algún Klaus está roto.
//   node scripts/deck-sim.mjs [partidas=2000]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { KLAUS_SKINS } from '../shared/klaus-skins.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const src = (f) => readFileSync(`${ROOT}games/deck/${f}`, 'utf8');
// jokers.js es código del juego (sin DOM): se evalúa tal cual.
const { JOKERS, PRICE, RAR_WEIGHT } = new Function(`${src('jokers.js')}; return { JOKERS, PRICE, RAR_WEIGHT };`)();
const goalSrc = /const goalFor = (.+);/.exec(src('flow.js'))[1];
const goalFor = new Function(`return ${goalSrc}`)();
const RAR = Object.fromEntries(KLAUS_SKINS.map((k) => [k.id, k.rarity]));
const HANDS = { high: [5, 1], pair: [10, 2], two: [20, 2], three: [30, 3], straight: [30, 4], flush: [35, 4], full: [40, 4], four: [60, 7], sf: [100, 8] };
const UPG = { high: [5, 1], pair: [10, 1], two: [15, 1], three: [20, 2], straight: [25, 2], flush: [25, 2], full: [30, 2], four: [35, 3], sf: [40, 4] };
const LEVELS = { leicht: { max: 3, min: 2, pay: 1.5 }, mittel: { max: 4, min: 2, pay: 2 }, schwer: { max: 5, min: 3, pay: 3 } };
const PROFILES = {
  flojo: { acc: { leicht: .72, mittel: .5, schwer: .32 }, pick: { leicht: .6, mittel: .35, schwer: .05 }, fast: .3 },
  medio: { acc: { leicht: .86, mittel: .7, schwer: .52 }, pick: { leicht: .25, mittel: .5, schwer: .25 }, fast: .45 },
  bueno: { acc: { leicht: .95, mittel: .86, schwer: .74 }, pick: { leicht: .05, mittel: .35, schwer: .6 }, fast: .6 },
};
const BOSS = (stage) => (stage % 3 === 0 ? ['schwer', 'mecha', 'descarte'][(stage / 3 - 1) % 3] : null);
const SECS_PER_HAND = 24, SECS_PER_SHOP = 25;

const cardVal = (c) => (c.v === 14 ? 11 : Math.min(c.v, 10));
function evaluate(cs) {
  const by = {}; cs.forEach((c) => (by[c.v] ??= []).push(c));
  const g = Object.values(by).sort((a, b) => b.length - a.length || b[0].v - a[0].v), n = cs.length;
  const vs = [...new Set(cs.map((c) => c.v))].sort((a, b) => a - b);
  const flush = n === 5 && cs.every((c) => c.s === cs[0].s);
  const straight = n === 5 && vs.length === 5 && (vs[4] - vs[0] === 4 || vs.join() === '2,3,4,5,14');
  const [id, used] = flush && straight ? ['sf', cs] : g[0].length === 4 ? ['four', g[0]] : g[0].length === 3 && g[1]?.length === 2 ? ['full', cs] : flush ? ['flush', cs] : straight ? ['straight', cs]
    : g[0].length === 3 ? ['three', g[0]] : g[0].length === 2 && g[1]?.length === 2 ? ['two', [...g[0], ...g[1]]] : g[0].length === 2 ? ['pair', g[0]] : ['high', [g[0][0]]];
  return { id, used };
}
function combos(arr, k, start = 0, cur = [], out = []) { if (cur.length === k) { out.push(cur.slice()); return out; } for (let i = start; i < arr.length; i++) { cur.push(arr[i]); combos(arr, k, i + 1, cur, out); cur.pop(); } return out; }
const deck = () => { const d = []; for (const s of ['eichel', 'laub', 'herz', 'schellen']) for (let v = 2; v <= 14; v++) d.push({ v, s }); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; };
const pickW = (obj) => { let x = Math.random() * Object.values(obj).reduce((a, b) => a + b, 0); for (const [k, w] of Object.entries(obj)) { x -= w; if (x < 0) return k; } return Object.keys(obj).at(-1); };

/** Puntuación de una jugada con los Klaus (misma cuenta que el juego). */
function score(st, cs, k) {
  const h = evaluate(cs), lv = st.lv[h.id] ?? 0;
  let pts = HANDS[h.id][0] + lv * UPG[h.id][0], mult = HANDS[h.id][1] + lv * UPG[h.id][1];
  const used = cs.filter((c) => h.used.includes(c)), rest = cs.filter((c) => !h.used.includes(c));
  pts += used.reduce((m, c) => m + cardVal(c), 0);
  const ctx = { ...k, hid: h.id, used, rest, cards: cs, row: st.jokers.length };
  for (const id of st.jokers) for (const o of JOKERS[id].calc(ctx)) { if (o.pts) pts += o.pts; if (o.mult) mult += o.mult; if (o.times) mult *= o.times; if (o.chips) st.bank = Math.max(0, st.bank + o.chips); }
  return { gain: Math.round(pts * mult), hid: h.id };
}
/** El alumno elige la mejor jugada (con sus Klaus) entre sus 8 cartas, con el máximo de cartas que le deja la pregunta. */
function bestPlay(st, hand, max, k) {
  let best = null;
  for (let n = 1; n <= max; n++) for (const cs of combos(hand, n)) { const r = score({ ...st, bank: st.bank }, cs, k); if (!best || r.gain > best.gain) best = { ...r, cs }; }
  return best;
}
const START = /START_KLAUS = '(\w+)'/.exec(src('flow.js'))[1];
function run(profile, start = [START]) {
  const P = PROFILES[profile];
  const st = { stage: 1, bank: 120, jokers: start.slice(), lv: {}, total: 0, secs: 0, runOk: 0, streak: 0 };
  let plusH = 0, plusD = 0;
  for (;;) {
    const goal = goalFor(st.stage), boss = BOSS(st.stage);
    let scoreR = 0, d = deck(), hand = d.splice(0, 8);
    const handsMax = 4 + plusH, discMax = boss === 'descarte' ? 0 : 3 + plusD; let hands = handsMax, discards = discMax, engel = false; plusH = 0; if (boss !== 'descarte') plusD = 0;
    while (hands > 0 && scoreR < goal) {
      // Descarte: si la mano es floja y quedan descartes, cambia las que no sirven.
      if (discards > 0) { const b = evaluate(hand); if (b.id === 'high' || (b.id === 'pair' && Math.random() < .5)) { const keep = hand.filter((c) => b.used.includes(c) || c.v >= 13); hand = keep.concat(d.splice(0, 8 - keep.length)); discards--; st.secs += 6; } }
      let lvl = boss === 'schwer' ? 'schwer' : pickW(P.pick); if (st.bank < 5) lvl = lvl === 'schwer' ? 'mittel' : lvl;
      const bet = Math.min(st.bank, st.bank >= 100 ? 25 : 10);
      let acc = P.acc[lvl] * (boss === 'mecha' ? .85 : 1);
      if (st.jokers.includes('detective')) acc = Math.min(1, acc + .08); if (st.jokers.includes('winter') || st.jokers.includes('winterschal')) acc = Math.min(1, acc + .04);
      const real = Math.random() < acc, angel = !real && st.jokers.includes('engel') && !engel, ok = real || angel; if (angel) engel = true;
      const L = LEVELS[lvl], fast = ok && Math.random() < P.fast, max = ok ? (fast ? L.max : L.min + Math.floor(Math.random() * (L.max - L.min))) : (st.jokers.includes('null') ? 2 : 1);
      if (ok) st.bank += Math.round(bet * (L.pay - 1)); else { st.bank -= bet; if (st.jokers.includes('berliner')) st.bank += Math.floor(bet / 2); }
      if (real) { st.runOk++; st.streak++; } else st.streak = 0;
      hands--;
      const k = { ok, level: lvl, streak: st.streak, bet, bank: st.bank, intact: real && fast, saved: max, hands, handsMax, discards, discMax, runOk: st.runOk, boss: !!boss };
      const b = bestPlay(st, hand, max, k); const r = score(st, b.cs, k); scoreR += r.gain;
      hand = hand.filter((c) => !b.cs.includes(c)).concat(d.splice(0, b.cs.length)); st.secs += SECS_PER_HAND;
    }
    st.total += scoreR;
    if (scoreR < goal) return { stage: st.stage, total: st.total, secs: st.secs, jokers: st.jokers };
    // Recompensa y tienda (compra lo mejor que pueda pagar).
    st.bank += 20 + 10 * hands + Math.min(5, Math.floor(st.bank / 25)) + (boss ? 15 : 0) + (st.jokers.includes('bescherung') ? 15 : 0);
    const pool = Object.keys(JOKERS).filter((id) => !st.jokers.includes(id)); const offers = [];
    for (let i = 0; i < 2; i++) { const w = Object.fromEntries(pool.filter((x) => !offers.includes(x)).map((x) => [x, RAR_WEIGHT[RAR[x]] ?? 1])); offers.push(pickW(w)); }
    offers.sort((a, b) => PRICE[RAR[b]] - PRICE[RAR[a]]);
    for (const id of offers) if (st.bank >= PRICE[RAR[id]] && st.jokers.length < 5) { st.bank -= PRICE[RAR[id]]; st.jokers.push(id); }
    const fav = ['pair', 'two', 'three'][Math.floor(Math.random() * 3)], lvPrice = 10 + 8 * (st.lv[fav] ?? 0); if (st.bank >= lvPrice + 10) { st.bank -= lvPrice; st.lv[fav] = (st.lv[fav] ?? 0) + 1; }
    if (st.bank >= 45 && Math.random() < .3) { st.bank -= 25; plusH++; }
    st.secs += SECS_PER_SHOP; st.stage++;
    if (st.stage > 30) return { stage: st.stage, total: st.total, secs: st.secs, jokers: st.jokers };
  }
}
const N = Number(process.argv[2] ?? 2000);
const pct = (xs, p) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length * p)];
console.log('Objetivos:', Array.from({ length: 10 }, (_, i) => goalFor(i + 1)).join(' · '));
for (const prof of Object.keys(PROFILES)) {
  const rs = Array.from({ length: N }, () => run(prof)), st = rs.map((r) => r.stage), mins = rs.map((r) => r.secs / 60);
  console.log(`${prof.padEnd(6)} ronda alcanzada: mediana ${pct(st, .5)} · p10 ${pct(st, .1)} · p90 ${pct(st, .9)} · máx ${Math.max(...st)} | minutos por partida: mediana ${pct(mins, .5).toFixed(1)} · p90 ${pct(mins, .9).toFixed(1)} | puntos mediana ${pct(rs.map((r) => r.total), .5)}`);
}
// ¿Algún Klaus rompe el juego? Ronda media con ese Klaus desde el principio (perfil medio), frente a sin él.
const M = Math.max(80, Math.round(N / 10)), base = Array.from({ length: M }, () => run('medio').stage).reduce((a, b) => a + b, 0) / M;
const solo = Object.keys(JOKERS).map((id) => [id, Array.from({ length: M }, () => run('medio', [START, id]).stage).reduce((a, b) => a + b, 0) / M - base]).sort((a, b) => b[1] - a[1]);
console.log(`Efecto de cada Klaus (rondas de más que consigue un alumno medio que lo tiene desde el principio; base ${base.toFixed(2)}):`);
console.log('  más fuertes:', solo.slice(0, 8).map(([id, d]) => `${id} ${d >= 0 ? '+' : ''}${d.toFixed(2)}`).join(' · '));
console.log('  más flojos: ', solo.slice(-8).map(([id, d]) => `${id} ${d >= 0 ? '+' : ''}${d.toFixed(2)}`).join(' · '));
