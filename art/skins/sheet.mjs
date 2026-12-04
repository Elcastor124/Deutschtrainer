// Hoja de contacto de una o varias skins en varios instantes, para revisar la animación sin abrir la web.
//   node art/skins/sheet.mjs salida.png samurai:0.2,0.5,0.8,2,4 engel:0,0.5,1
import { writeFileSync } from 'node:fs';
import { launch } from '../../scripts/cdp.mjs';
const [out, ...specs] = process.argv.slice(2);
const cells = specs.flatMap((s) => { const [skin, ts, state] = s.split(':'); return (ts || '0.6').split(',').map((t) => ({ skin, t: Number(t), state: state || 'idle' })); });
const L = await launch({ shots: 'shots/skins-export', base: process.env.BASE ?? 'http://localhost:5183' });
try {
  const B = await L.newPage('sheet', 1000, 900);
  await B.go('/preview/klaus?r=' + Date.now());
  await B.until('!!window.KlausWeb', 'motor de Klaus', 20000);
  const url = await B.eval(`(() => { const cells = ${JSON.stringify(cells)}; const S = 360, cols = Math.min(cells.length, 4), rows = Math.ceil(cells.length / cols);
    const sheet = document.createElement('canvas'); sheet.width = cols * S; sheet.height = rows * S; const g = sheet.getContext('2d'); g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, sheet.width, sheet.height);
    cells.forEach((c, i) => { const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;left:0;top:0;width:' + S + 'px;height:' + S + 'px;opacity:0'; document.body.appendChild(cv);
      window.KlausWeb.render(cv, { skin: c.skin, state: c.state, time: c.t, animate: true }); g.drawImage(cv, (i % cols) * S, Math.floor(i / cols) * S, S, S); cv.remove();
      g.fillStyle = '#888'; g.font = '13px monospace'; g.fillText(c.skin + ' t=' + c.t, (i % cols) * S + 8, Math.floor(i / cols) * S + 16); });
    return sheet.toDataURL('image/png'); })()`);
  writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
} finally { await L.close(); }
