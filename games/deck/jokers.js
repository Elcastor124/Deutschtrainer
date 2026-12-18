// ═════════ Reglas de los 56 Klaus (todas las skins de Deutschtrainer) ═════════
// Solo cálculo, sin DOM: lo usa el juego (klaus.js anima el resultado) y el simulador de equilibrio (scripts/deck-sim.mjs).
// calc(k) devuelve operaciones en orden: { pts } suma puntos · { mult } suma mult · { times } multiplica el mult
// · { chips } da o quita fichas · card: la carta que lo provoca (para el rótulo). Los momentos especiales (pregunta, fallo,
// fin de ronda) van marcados con `on` y los aplica el propio juego.
// k: { hid, used, rest, cards, ok, level, streak, bet, bank, intact, saved, hands, handsMax, discards, discMax, runOk, row, boss }
const cardVal = (c) => (c.v === 14 ? 11 : Math.min(c.v, 10));
const each = (cs, pred, op) => cs.filter(pred).map((c) => ({ ...op, card: c }));
const suitIs = (s) => (c) => c.s === s;
const JOKERS = {
  // ── Los 12 de siempre (el juego usa sus animaciones propias; esto es su cuenta para el simulador) ──
  fire: { calc: (k) => (k.ok && k.intact ? [{ mult: 2 }] : []) },
  glitch: { calc: (k) => (k.used[0] ? [{ pts: cardVal(k.used[0]), card: k.used[0] }] : []) },
  samurai: { calc: (k) => (k.rest.length ? [{ mult: k.rest.length }] : []) },
  astronaut: { calc: (k) => each(k.cards, suitIs('schellen'), { pts: 5 }) },
  royal: { calc: (k) => (k.cards.some((c) => c.v === 13) ? [{ times: 1.5 }] : []) },
  professor: { calc: (k) => (k.ok && k.level === 'schwer' ? [{ pts: 30 }] : []) },
  winter: { on: 'question', freeze: 3000, calc: () => [] },
  void: { calc: (k) => (k.rest.length ? [{ pts: k.rest.reduce((m, c) => m + cardVal(c), 0) }] : []) },
  techno: { calc: (k) => (k.streak ? [{ mult: Math.min(k.streak, 5) }] : []) },
  fussball: { calc: (k) => (k.bet >= 25 ? [{ pts: 10 * Math.floor(k.bet / 25) }] : []) },
  detective: { on: 'question', calc: () => [] },
  berliner: { on: 'fail', calc: () => [] },
  // ── Comunes ──
  default: { tip: 'El Klaus de siempre: +4 de mult en cada mano.', calc: () => [{ mult: 4 }] },
  graffiti: { tip: '+2 de mult por cada palo distinto entre las cartas que puntúan.', calc: (k) => { const n = new Set(k.used.map((c) => c.s)).size; return n ? [{ mult: 2 * n }] : []; } },
  courier: { tip: 'Si juegas 5 cartas: +25 puntos.', calc: (k) => (k.cards.length === 5 ? [{ pts: 25 }] : []) },
  night_rider: { tip: 'Con Höchste Karte o Paar: +4 de mult.', calc: (k) => (k.hid === 'high' || k.hid === 'pair' ? [{ mult: 4 }] : []) },
  datastream: { tip: '+1 de mult por cada 3 preguntas acertadas en esta partida (hasta +8).', calc: (k) => { const n = Math.min(8, Math.floor(k.runOk / 3)); return n ? [{ mult: n }] : []; } },
  redline: { tip: 'En tu última mano de la ronda: +10 de mult.', calc: (k) => (k.hands === 0 ? [{ mult: 10 }] : []) },
  circuit: { tip: 'Con Straße o Straight Flush: ×2 de mult.', calc: (k) => (k.hid === 'straight' || k.hid === 'sf' ? [{ times: 2 }] : []) },
  bavarian: { tip: 'Cada Eichel que puntúa: +3 de mult.', calc: (k) => each(k.used, suitIs('eichel'), { mult: 3 }) },
  bahn: { tip: 'Cada Laub que puntúa: +3 de mult.', calc: (k) => each(k.used, suitIs('laub'), { mult: 3 }) },
  autobahn: { tip: '+6 puntos por cada carta que juegas.', calc: (k) => [{ pts: 6 * k.cards.length }] },
  doctor: { tip: 'Si has fallado la pregunta: +6 de mult. Te cura.', calc: (k) => (!k.ok ? [{ mult: 6 }] : []) },
  engineer: { tip: 'Cada 2, 4, 6, 8 o 10 que puntúa: +6 puntos.', calc: (k) => each(k.used, (c) => c.v <= 10 && c.v % 2 === 0, { pts: 6 }) },
  chef: { tip: 'Cada Herz que puntúa: +3 de mult.', calc: (k) => each(k.used, suitIs('herz'), { mult: 3 }) },
  jazz: { tip: 'Cada Schellen que puntúa: +3 de mult.', calc: (k) => each(k.used, suitIs('schellen'), { mult: 3 }) },
  agent: { tip: 'Cada 7 que puntúa: +7 puntos y +4 de mult.', calc: (k) => k.used.filter((c) => c.v === 7).flatMap((c) => [{ pts: 7, card: c }, { mult: 4 }]) },
  // ── Raras ──
  analog: { tip: 'Si aciertas: +6 puntos por cada carta que salvas de la mecha.', calc: (k) => (k.ok && k.saved ? [{ pts: 6 * k.saved }] : []) },
  metro: { tip: 'En la primera mano de cada ronda: ×2 de mult.', calc: (k) => (k.hands === k.handsMax - 1 ? [{ times: 2 }] : []) },
  crt: { tip: 'Cada Ass que puntúa: +20 puntos.', calc: (k) => each(k.used, (c) => c.v === 14, { pts: 20 }) },
  glyph: { tip: 'Cada Bube que puntúa: +6 de mult.', calc: (k) => each(k.used, (c) => c.v === 11, { mult: 6 }) },
  pilot: { tip: 'Si juegas 5 cartas: +3 de mult, y +5 más si puntúan todas.', calc: (k) => (k.cards.length === 5 ? [{ mult: k.used.length === 5 ? 8 : 3 }] : []) },
  skater: { tip: 'Con Paar: +6 de mult.', calc: (k) => (k.hid === 'pair' ? [{ mult: 6 }] : []) },
  vinyl: { tip: 'Con Zwei Paare: ×2 de mult (cara A y cara B).', calc: (k) => (k.hid === 'two' ? [{ times: 2 }] : []) },
  alpen: { tip: 'Con Drilling: ×3 de mult (tres cumbres).', calc: (k) => (k.hid === 'three' ? [{ times: 3 }] : []) },
  // ── Épicas ──
  neon: { tip: 'Con Flush: ×2 de mult.', calc: (k) => (k.hid === 'flush' || k.hid === 'sf' ? [{ times: 2 }] : []) },
  nightlife: { tip: '+1 de mult por cada 25 fichas que tengas (hasta +6).', calc: (k) => { const n = Math.min(6, Math.floor(k.bank / 25)); return n ? [{ mult: n }] : []; } },
  cyber: { tip: 'Si aciertas una pregunta Mittel o Schwer: +6 de mult.', calc: (k) => (k.ok && k.level !== 'leicht' ? [{ mult: 6 }] : []) },
  kernel: { tip: 'Cada 2, 3, 4 o 5 que puntúa: +12 puntos.', calc: (k) => each(k.used, (c) => c.v <= 5, { pts: 12 }) },
  ghost: { tip: '+3 de mult por cada carta que juegas y no puntúa.', calc: (k) => (k.rest.length ? [{ mult: 3 * k.rest.length }] : []) },
  maestro: { tip: 'Cada Dame que puntúa: ×1,5 de mult.', calc: (k) => each(k.used, (c) => c.v === 12, { times: 1.5 }) },
  mechanic: { tip: 'Si ya has descartado en esta ronda: +7 de mult.', calc: (k) => (k.discards < k.discMax ? [{ mult: 7 }] : []) },
  noir: { tip: 'Si no te quedan descartes: ×2,5 de mult.', calc: (k) => (k.discards === 0 ? [{ times: 2.5 }] : []) },
  null: { on: 'answer', tip: 'Si fallas la pregunta, juegas 2 cartas en vez de 1.', calc: () => [] },
  rockstar: { tip: '×1,25 de mult por cada acierto seguido (hasta ×2).', calc: (k) => (k.streak ? [{ times: 1 + 0.25 * Math.min(4, k.streak) }] : []) },
  ubahn_ghost: { tip: 'Cada carta de 6 o menos que puntúa: +3 de mult.', calc: (k) => each(k.used, (c) => c.v <= 6, { mult: 3 }) },
  engel: { on: 'answer', tip: 'Una vez por ronda, un fallo cuenta como acierto (y ves la respuesta buena).', calc: () => [] },
  krampus: { tip: '+8 de mult, pero te cobra 6 fichas en cada mano.', calc: () => [{ mult: 8 }, { chips: -6 }] },
  winterschal: { on: 'question', freeze: 5000, tip: 'Congela la mecha 5 segundos y, si aciertas, +2 de mult.', calc: (k) => (k.ok ? [{ mult: 2 }] : []) },
  // ── Legendarias ──
  chrome: { tip: 'Si aciertas sin que arda ninguna carta: ×2 de mult.', calc: (k) => (k.ok && k.intact ? [{ times: 2 }] : []) },
  eclipse: { tip: 'Con Höchste Karte: ×5 de mult.', calc: (k) => (k.hid === 'high' ? [{ times: 5 }] : []) },
  emperor: { tip: 'Cada figura (Bube, Dame, König) que puntúa: ×1,5 de mult.', calc: (k) => each(k.used, (c) => c.v >= 11 && c.v <= 13, { times: 1.5 }) },
  prototype: { tip: '+2 de mult; en las Prüfungen, ×3 de mult.', calc: (k) => (k.boss ? [{ mult: 2 }, { times: 3 }] : [{ mult: 2 }]) },
  fernsehturm: { tip: '×0,2 de mult más por cada Klaus de tu fila.', calc: (k) => [{ times: 1 + 0.2 * k.row }] },
  bescherung: { on: 'win', tip: '+3 de mult y 15 fichas extra cada vez que superas una ronda.', calc: () => [{ mult: 3 }] },
  // ── Míticas ──
  monolith: { tip: '×2,5 de mult. Así de simple.', calc: () => [{ times: 2.5 }] },
};
/** Precio en la tienda según la rareza de la skin. */
const PRICE = { common: 20, rare: 35, epic: 50, legendary: 70, mythic: 95 };
/** Peso de cada rareza al llenar la tienda (como las cajas: lo común sale más). */
const RAR_WEIGHT = { common: 6, rare: 4, epic: 2.4, legendary: 1, mythic: 0.35 };
