// Exporta las skins del Adventskalender (motor Canvas) a PNG transparente para usarlas como textura en el render de Blender.
//   node scripts/navidad-dev.mjs   (en otra terminal)   →   node art/skins/export-skins.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from '../../scripts/cdp.mjs';
const L = await launch({ shots: 'shots/skins-export', base: process.env.BASE ?? 'http://localhost:5183' });
try {
  const B = await L.newPage('export', 1000, 900);
  await B.go('/preview/klaus');
  await B.until('!!window.KlausWeb', 'motor de Klaus', 20000);
  mkdirSync('art/adviento/tex', { recursive: true });
  for (const skin of ['krampus', 'winterschal', 'engel', 'bescherung']) {
    const url = await B.eval(`(() => { const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;left:0;top:0;width:720px;height:720px;opacity:0'; document.body.appendChild(c);
      window.KlausWeb.render(c, { skin: '${skin}', state: 'idle', time: 0.6, animate: true }); const u = c.toDataURL('image/png'); c.remove(); return u; })()`);
    writeFileSync(`art/adviento/tex/${skin}.png`, Buffer.from(url.split(',')[1], 'base64'));
    console.log('PNG', skin);
  }
} finally { await L.close(); }
