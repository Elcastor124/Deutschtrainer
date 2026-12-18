// ───────── Baraja alemana, niveles de pregunta y jugadas ─────────
const SUITS = { eichel: 'Eichel', laub: 'Laub', herz: 'Herz', schellen: 'Schellen' };
const INK = { herz: '#D3261F', laub: '#1F7A46', schellen: '#B97A08', eichel: '#1A1916' };
const FACE = { 11: ['B', 'Bube'], 12: ['D', 'Dame'], 13: ['K', 'König'], 14: ['A', 'Ass'] };
const LEVELS = {
  leicht: { de: 'Leicht', es: 'fácil', max: 3, min: 2, secs: 14, pay: 1.5, tint: [0.24, 0.6, 0.39] },
  mittel: { de: 'Mittel', es: 'media', max: 4, min: 2, secs: 18, pay: 2, tint: [0.91, 0.66, 0.22] },
  schwer: { de: 'Schwer', es: 'difícil', max: 5, min: 3, secs: 24, pay: 3, tint: [1, 0.2, 0.17] },
};
const HANDS = {
  high: ['Höchste Karte', 'carta alta', 5, 1], pair: ['Paar', 'pareja', 10, 2], two: ['Zwei Paare', 'doble pareja', 20, 2], three: ['Drilling', 'trío', 30, 3],
  straight: ['Straße', 'escalera', 30, 4], flush: ['Flush', 'color', 35, 4], full: ['Full House', 'full', 40, 4], four: ['Vierling', 'póker', 60, 7], sf: ['Straight Flush', 'escalera de color', 100, 8],
};

// ───────── Klaus como figura de baraja: su cara en un solo color de tinta ─────────
const inkCache = {};
function klausInk(color) {
  if (inkCache[color]) return inkCache[color];
  const c = document.createElement('canvas'); c.setAttribute('width', 300); c.setAttribute('height', 250);
  try {
    KlausWeb.render(c, { skin: 'default', state: 'idle', animate: false, padding: 8 });
    const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d'), w = c.width / 300 * 2.8;
    for (let i = 0; i < 12; i++) g.drawImage(c, Math.cos(i / 12 * 6.283) * w, Math.sin(i / 12 * 6.283) * w);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, o.width, o.height);
    inkCache[color] = o.toDataURL();
  } catch { inkCache[color] = ''; }
  return inkCache[color];
}
const HATS = {
  13: (k) => `<path d="M33 24 30 7l10 8 10-13 10 13 10-8-3 17Z" fill="#E9B949" stroke="${k}" stroke-width="2.4" stroke-linejoin="round"/><path d="M34 19.500h32" stroke="${k}" stroke-width="2"/>`,
  12: (k) => `<path d="M34 23c4-9 28-9 32 0" fill="none" stroke="${k}" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="11" r="5" fill="#E9B949" stroke="${k}" stroke-width="2.200"/><circle cx="39" cy="14" r="3.200" fill="#E9B949" stroke="${k}" stroke-width="2"/><circle cx="61" cy="14" r="3.200" fill="#E9B949" stroke="${k}" stroke-width="2"/>`,
  11: (k) => `<path d="M31 22c2-13 34-16 38-2-11-3-25-2-38 2Z" fill="${k}"/><path d="M63 15C68 3 80 0 90 3 85 12 75 18 65 18Z" fill="#E9B949" stroke="${k}" stroke-width="2.200" stroke-linejoin="round"/>`,
};
const PIPS = {
  2: [[50, 12], [50, 128]], 3: [[50, 12], [50, 70], [50, 128]], 4: [[20, 12], [80, 12], [20, 128], [80, 128]], 5: [[20, 12], [80, 12], [50, 70], [20, 128], [80, 128]],
  6: [[20, 12], [80, 12], [20, 70], [80, 70], [20, 128], [80, 128]], 7: [[20, 12], [80, 12], [50, 41], [20, 70], [80, 70], [20, 128], [80, 128]],
  8: [[20, 12], [80, 12], [50, 41], [20, 70], [80, 70], [50, 99], [20, 128], [80, 128]], 9: [[20, 12], [80, 12], [20, 51], [80, 51], [50, 70], [20, 89], [80, 89], [20, 128], [80, 128]],
  10: [[20, 12], [80, 12], [50, 31], [20, 51], [80, 51], [20, 89], [80, 89], [50, 109], [20, 128], [80, 128]],
};
function middle(c) {
  const k = INK[c.s];
  if (c.v === 14) return `<svg class="mid" viewBox="0 0 100 140" aria-hidden="true" style="color:${k}"><use href="#s-${c.s}" x="2" y="22" width="96" height="96"/></svg>`;
  if (c.v > 10) {
    const half = `<g clip-path="url(#klausTop)"><g transform="translate(50 9) scale(1.18) translate(-50 0)">${HATS[c.v](k)}<image href="${klausInk(k)}" x="2" y="14" width="96" height="80"/></g></g>`;
    return `<svg class="mid mid-court" viewBox="0 0 100 196" aria-hidden="true" style="color:${k}">
      <rect x="-5" y="1" width="110" height="194" rx="8" fill="${k}" fill-opacity=".07" stroke="${k}" stroke-width="2.400"/><rect x="-1" y="5" width="102" height="186" rx="5" fill="none" stroke="#E9B949" stroke-width="1.100" stroke-dasharray="1 2.600"/><path d="M-5 14 8 1M92 1l13 13M-5 182l13 13M92 195l13-13" stroke="#E9B949" stroke-width="2"/><path d="M-5 98h110" stroke="${k}" stroke-width="1.600" stroke-dasharray="3 4" opacity=".6"/><g>${half}</g><g transform="rotate(180 50 98)">${half}</g></svg>`;
  }
  return `<svg class="mid mid-pips" viewBox="0 0 100 140" aria-hidden="true" style="color:${k}">${PIPS[c.v].map(([x, y]) => `<g transform="translate(${x} ${y})${y > 75 ? ' rotate(180)' : ''}"><use href="#s-${c.s}" x="-14" y="-14" width="28" height="28"/></g>`).join('')}</svg>`;
}


/** Carta quieta para decorados (inicio): la misma cara que en la mesa, sin física. */
function staticCard(v, s) {
  const ix = `<b>${FACE[v]?.[0] ?? v}</b>${svgUse(s)}`;
  return `<span class="card hcard" data-s="${s}" data-v="${v}" style="--sd:${(v * 1.1) % 5.5}"><span class="card-in"><span class="face"><span class="ix">${ix}</span>${v < 11 ? svgUse(s, 'solo') : ''}${middle({ v, s })}<span class="ix ix-b">${ix}</span><span class="glare"></span></span></span></span>`;
}

// ───────── Jugada de póker (con el nivel que hayas comprado en la tienda) ─────────
function evaluate(cs) {
  if (!cs.length) return null;
  const by = {}; cs.forEach((c) => (by[c.v] ??= []).push(c));
  const g = Object.values(by).sort((a, b) => b.length - a.length || b[0].v - a[0].v), n = cs.length;
  const vs = [...new Set(cs.map((c) => c.v))].sort((a, b) => a - b);
  const flush = n === 5 && cs.every((c) => c.s === cs[0].s);
  const straight = n === 5 && vs.length === 5 && (vs[4] - vs[0] === 4 || vs.join() === '2,3,4,5,14');
  const [id, used] = flush && straight ? ['sf', cs] : g[0].length === 4 ? ['four', g[0]] : g[0].length === 3 && g[1]?.length === 2 ? ['full', cs] : flush ? ['flush', cs] : straight ? ['straight', cs]
    : g[0].length === 3 ? ['three', g[0]] : g[0].length === 2 && g[1]?.length === 2 ? ['two', [...g[0], ...g[1]]] : g[0].length === 2 ? ['pair', g[0]] : ['high', [g[0][0]]];
  const [de, es, pts, mult] = HANDS[id], lv = S.lv[id] ?? 0, up = UPG[id] ?? [0, 0]; return { id, de, es, pts: pts + lv * up[0], mult: mult + lv * up[1], used, lv };
}
const value = (c) => (c.v === 14 ? 11 : Math.min(c.v, 10));
const chosen = () => S.hand.filter((c) => S.sel.has(c.id));
const num = (n) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: 1 });
