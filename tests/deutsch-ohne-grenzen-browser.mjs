// Prueba de navegador de «Deutsch ohne Grenzen · Einfach sprechen!» (Sprechtraining 01), con clics y teclado reales (Edge headless).
//  1) 20 diapositivas, teclado (→ ← Espacio R W H M N), sin errores de JS, marca (design-tokens + Space Grotesk).
//  2) Interacciones: preguntas, seguimiento, selector rápido sin repetir + reloj ajustable/desactivable que NO avanza,
//     escalera, escenas, historia, misiones + imprevistos, panel de horarios, 4–3–2, temas, rúbrica privada, Fehlerwerkstatt,
//     Werkzeugkiste y ayuda de Klaus.
//  3) Móvil 390 px sin desborde horizontal; capturas de escritorio y móvil.
//  4) Se abre desde /curso (Lektion 8 · Ver) y desde /biblioteca; todas las presentaciones del catálogo responden 200.
// Uso: npm run build && node tests/deutsch-ohne-grenzen-browser.mjs
import { mkdirSync } from 'node:fs';
import { launch, sleep } from '../scripts/cdp.mjs';

const OUT = 'shots/deutsch-ohne-grenzen'; mkdirSync(OUT, { recursive: true });
const L = await launch({ shots: OUT });
const fails = [];
const check = (c, m) => { console.log(`${c ? '  ✔' : '  ✘'} ${m}`); if (!c) fails.push(m); };
const waitFor = async (P, expr, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await P.eval(expr).catch(() => false)) return true; await sleep(120); } return false; };
const DECK = '/presentaciones/deutsch-ohne-grenzen.html';
const num = (P) => P.eval(`document.querySelector('#num').textContent.trim()`);
const go = async (P, n) => { await P.eval(`go(${n - 1}); true`); await sleep(350); };
const txt = (P, sel) => P.eval(`document.querySelector(${JSON.stringify(sel)}).textContent.trim()`);

try {
  const A = await L.newPage('profe', 1440, 900);
  // Las presentaciones piden cuenta (como en tests/mein-alltag-browser.mjs): cuenta de prueba en datos aislados.
  const stamp = Date.now().toString(36).slice(-5);
  await A.go('/registro?intro=0'); await waitFor(A, `document.readyState==='complete'`);
  const st = await A.eval(`fetch('/api/account/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({alias:'Og${stamp}',password:'zorro-azul-mesa-72-lluvia'})}).then(r=>r.status)`);
  check(st === 200, 'cuenta de prueba creada');
  await A.eval(`localStorage.setItem('dt:student-session','cookie'); localStorage.setItem('dt:student-alias','Og${stamp}'); true`);
  await A.go(DECK + '#start');
  await waitFor(A, `typeof go==='function' && document.querySelector('#num')`);
  await A.eval(`localStorage.removeItem('dog:feedback');localStorage.removeItem('dog:fehler');window.__err=[];addEventListener('error',e=>__err.push(e.message));true`);
  check(await A.eval(`document.querySelectorAll('#deck > section.slide').length`) === 20, 'hay 20 diapositivas');
  check(await num(A) === '1 / 20', 'abre en 1 / 20');
  check((await A.eval(`document.title`)).startsWith('Deutsch ohne Grenzen'), 'título «Deutsch ohne Grenzen …»');
  check(await A.eval(`!!document.querySelector('link[href="/design-tokens.css"]') && getComputedStyle(document.body).fontFamily.includes('Space Grotesk')`), 'marca Deutschtrainer (design-tokens, Space Grotesk)');
  await sleep(1200); await A.shot('01-portada');
  check(await A.eval(`(()=>{const c=document.getElementById('px');const d=c.getContext('2d').getImageData(c.width*0.7|0,c.height/2|0,40,40).data;let s=0;for(let k=0;k<d.length;k+=4)s+=d[k];return s>0})()`), 'portada: fondo de píxeles dibujado en el canvas');
  await A.key('ArrowRight'); await sleep(250); check(await num(A) === '2 / 20', '→ avanza');
  await A.key('ArrowLeft'); await sleep(250); check(await num(A) === '1 / 20', '← retrocede');

  // 02 Wie geht's
  await go(A, 2);
  const q1 = await txt(A, '#wieQ'); await A.key('r'); await sleep(250);
  check(q1 !== await txt(A, '#wieQ') && await txt(A, '#wieN') === '2 / 8', '02: R cambia de pregunta (2 / 8)');
  await A.click('.slide.on .b.o'); await sleep(700);
  check(await A.eval(`document.getElementById('follow').classList.contains('on') && getComputedStyle(document.querySelector('.fchip')).opacity==='1'`), '02: «Nachfragen» revela las preguntas de seguimiento');
  await A.shot('02-wie-gehts');

  // 03 Werkzeugkiste
  await go(A, 3);
  await A.key(' '); await sleep(200);
  check(await A.eval(`document.querySelectorAll('.slide.on .tool.open').length`) === 1, '03: Espacio abre la primera columna');
  await A.key('w'); await sleep(600);
  check(await A.eval(`document.getElementById('tools').classList.contains('on') && document.querySelectorAll('#tools .grp span').length===20`), 'W abre el panel lateral con las 20 expresiones');
  await A.shot('03-werkzeugkiste-panel');
  await A.key('Escape'); await sleep(300);
  check(await A.eval(`!document.getElementById('tools').classList.contains('on')`), 'Esc cierra el panel');

  // 04 Schnelle Fragen
  await go(A, 4);
  const seen = new Set();
  for (let k = 0; k < 20; k++) { await A.key('r'); await sleep(40); seen.add(await txt(A, '#sfQ')); }
  check(seen.size === 20, `04: 20 preguntas al azar sin repetir (${seen.size} distintas)`);
  check((await txt(A, '#sfN')).includes('alle gestellt'), '04: avisa cuando se agota el banco');
  await A.key('r'); await sleep(50);
  check(await txt(A, '#sfN') === '1 / 20', '04: después vuelve a barajar');
  await A.eval(`sfAdd(5);true`); await sleep(1300);
  const sec = Number(await txt(A, '#sfSec'));
  check(sec >= 7 && sec <= 9, `04: +5 s amplía el reloj (${sec})`);
  await A.eval(`sfReset();sfSecs=3;sfNext();true`); await sleep(3600);
  check(await num(A) === '4 / 20' && await txt(A, '#sfSec') === '0', '04: el reloj llega a 0 y NO pasa de diapositiva');
  await A.click('#sfToggle'); await sleep(200);
  check(await A.eval(`document.getElementById('sfRing').classList.contains('off')`) && await txt(A, '#sfSec') === '–', '04: el reloj se puede desactivar');
  await A.click('#sfToggle'); await A.eval(`sfSecs=5;sfNext();true`); await sleep(1600); await A.shot('04-schnelle-fragen');

  // 05 Satz länger
  await go(A, 5);
  for (let k = 0; k < 3; k++) { await A.key(' '); await sleep(150); }
  check(await A.eval(`document.querySelectorAll('#ladder .rung.show').length`) === 4, '05: Espacio construye los 4 niveles');
  check(await A.eval(`document.querySelectorAll('#ladder .rung')[3].querySelectorAll('mark').length`) > 0, '05: lo añadido en cada nivel se resalta');
  await A.key(' '); await sleep(200);
  check(await A.eval(`document.querySelectorAll('#ladTabs .b')[1].classList.contains('on')`), '05: después pasa a la escalera de Perfekt');
  await A.eval(`ladGo(3);ladStep=4;ladRender();true`);
  await A.key('r'); await sleep(200);
  check(await txt(A, '#chN') === 'Reto 1 / 6', '05: R da el primer reto de 6');
  await sleep(500); await A.shot('05-satz-laenger');

  // 06–08 escenas
  for (const [n, k] of [[6, 'markt'], [7, 'cafe'], [8, 'bahnhof']]) {
    await go(A, n);
    const a = await txt(A, `#q-${k}`); await A.key('r'); await sleep(200);
    check(a !== await txt(A, `#q-${k}`), `${String(n).padStart(2, '0')}: R recorre las preguntas de ${k}`);
    await A.click('.slide.on .sq .b.o'); await sleep(250);
    check(await A.eval(`document.getElementById('sv-${k}').classList.contains('on')`), `${String(n).padStart(2, '0')}: «Wörter» muestra el vocabulario`);
    await A.click('.slide.on .sq .b.o'); await sleep(1300); await A.shot(`${String(n).padStart(2, '0')}-${k}`);
  }
  await A.eval(`document.querySelector('.slide.on .sq .b.o:last-child').click();true`); await sleep(500);
  check(await A.eval(`document.querySelector('.slide.on').classList.contains('clean') && !!document.querySelector('.slide.on .clean-back')`), '08: «Nur Bild» deja solo la escena (con botón para volver)');
  await A.eval(`document.querySelector('.slide.on .clean-back').click();true`);

  // 09 Geschichte
  await go(A, 9);
  check(await A.eval(`[...document.querySelectorAll('.slide.on .vocab')].every(v=>!v.classList.contains('on'))`), '09: el vocabulario empieza oculto (no hay texto modelo)');
  await A.click('.sp', 1); await sleep(400);
  check(await A.eval(`document.querySelectorAll('.sp')[1].classList.contains('on') && !!document.querySelector('.slide.on .story-bg svg')`), '09: el profesor recupera una imagen anterior (Café)');
  await A.click('.slide.on .row .b.o'); await sleep(300);
  check(await A.eval(`document.querySelectorAll('.slide.on .vocab.on').length`) === 3, '09: «Hilfswörter» muestra vocabulario de los tres tiempos');
  await A.shot('09-geschichte');

  // 10–15 misiones
  await go(A, 10); await sleep(900); await A.shot('10-missionen');
  check(await A.eval(`document.querySelectorAll('.mcard').length`) === 5, '10: cinco misiones');
  await A.click('.mcard[data-m="hotel"]'); await sleep(500);
  check(await num(A) === '11 / 20', '10: clic en «Im Hotel» abre la misión');
  await A.click('.slide.on .xbtns .b', 2); await sleep(600);
  check((await txt(A, '#x-hotel')).includes('Das Zimmer ist erst ab 15 Uhr frei.'), '11: imprevisto C del hotel');
  await A.click('.slide.on .todo .ck', 0); await sleep(150);
  check(await A.eval(`document.querySelector('.slide.on .todo .ck').classList.contains('on')`), '11: las tareas se marcan');
  await A.shot('11-hotel');
  await A.key('m'); await sleep(400);
  check(await num(A) === '10 / 20' && await A.eval(`document.querySelector('.mcard[data-m="hotel"]').classList.contains('done')`), 'M vuelve al selector y marca la misión como jugada');
  await A.click('.mcard[data-m="restaurant"]'); await sleep(400);
  await A.click('.slide.on .xbtns .b', 0); await sleep(500);
  check(await A.eval(`document.querySelector('.menu-r').classList.contains('out')`), '12: imprevisto A tacha un plato de la carta');
  await A.shot('12-restaurant');
  await go(A, 13);
  for (const [j, cls] of [[0, 'late'], [1, 'cancel'], [2, 'moved']]) { await A.eval(`twist('bahnhof',${j});true`); await sleep(150); check(await A.eval(`document.querySelector('.board-r').classList.contains('${cls}')`), `13: imprevisto ${'ABC'[j]} cambia el panel (${cls})`); }
  check(await txt(A, '.board-r .gl') === '9', '13: cambio de vía → Gleis 9');
  await A.eval(`twist('bahnhof',3);true`); await sleep(700);
  check(await A.eval(`[...document.querySelectorAll('.board-r em')].every(e=>e.textContent==='nur mit Umstieg')`), '13: imprevisto D → sin trenes directos');
  await A.shot('13-bahnhof');
  await go(A, 14); await A.eval(`twistRand('geschaeft');true`); await sleep(500);
  check(await A.eval(`document.getElementById('x-geschaeft').classList.contains('on')`), '14: «Zufall» lanza un imprevisto');
  await A.shot('14-geschaeft');
  await go(A, 15);
  check(await A.eval(`document.querySelectorAll('.slide.on .xbtns').length`) === 0, '15: Mit Freunden no tiene imprevistos (negocian ellos)');
  await A.click('.friend', 3); await A.click('.plan', 2); await sleep(500);
  check(await A.eval(`document.querySelectorAll('.friend')[3].classList.contains('open') && document.querySelectorAll('.plan')[2].classList.contains('on')`), '15: se revelan limitaciones y se marcan planes');
  await A.shot('15-freunde');

  // 16 4–3–2
  await go(A, 16);
  check(await txt(A, '#frT') === '01:00', '16: preparación 01:00');
  await A.eval(`frRound(1);true`); check(await txt(A, '#frT') === '03:00', '16: Runde 1 = 03:00');
  await A.eval(`frRound(1);true`); check(await txt(A, '#frT') === '02:00', '16: Runde 2 = 02:00');
  await A.eval(`frRound(1);true`); check(await txt(A, '#frT') === '01:00', '16: Runde 3 = 01:00');
  await A.eval(`frAdj(30);true`); check(await txt(A, '#frT') === '01:30', '16: ajuste +30 s');
  await A.eval(`frLeft=2;frStart();true`); await sleep(3400);
  check((await txt(A, '#frT')).startsWith('+') && await num(A) === '16 / 20', '16: al llegar a 0 sigue contando (+) y no corta ni avanza');
  await A.eval(`frPause();true`); const p1 = await txt(A, '#frT'); await sleep(1200);
  check(p1 === await txt(A, '#frT'), '16: pausa');
  await A.eval(`frReset();true`); check(await txt(A, '#frT') === '01:30', '16: reinicio');
  await A.shot('16-wochenende');

  // 17 Themen
  await go(A, 17); await A.key('r'); await sleep(250);
  check((await A.eval(`document.querySelectorAll('#thQ li').length`)) >= 4, '17: R elige un tema con sus preguntas');
  await A.click('.lv[data-l="stark"]'); await sleep(150);
  check((await txt(A, '#thC')).includes('Modalverb'), '17: el nivel «stark» añade el reto');
  await A.shot('17-themen');

  // 18 Feedback privado
  await go(A, 18);
  await A.type('#fbName', 'Lucía'); await A.click('.rrow .stars button', 2); await A.type('#fbGood', 'Viele Details mit weil.'); await sleep(200);
  const saved = await A.eval(`JSON.parse(localStorage.getItem('dog:feedback'))`);
  check(saved?.['Lucía']?.r?.[0] === 3 && saved['Lucía'].good === 'Viele Details mit weil.', '18: la rúbrica se guarda solo en localStorage del profesor');
  await A.click('#fbHideB'); await sleep(200);
  check(await A.eval(`document.querySelector('.fb').classList.contains('hidden')`), '18: «Verbergen» oculta los datos al proyectar');
  await A.click('#fbHideB'); await A.shot('18-feedback');

  // 19 Fehlerwerkstatt
  await go(A, 19);
  check(await txt(A, '#fwS') === 'Ich muss morgen einkaufe.', '19: empieza con un ejemplo de reserva');
  await A.click('.fw .row .b.g'); await sleep(300);
  check(await txt(A, '#fwSol') === '→ Ich muss morgen einkaufen.', '19: «Lösung» revela la corrección solo al pulsar');
  await A.type('#fwIn', 'Ich habe nach Berlin gefahren.'); await A.type('#fwFix', 'Ich bin nach Berlin gefahren.'); await A.click('.fw-in .b'); await sleep(300);
  check(await txt(A, '#fwS') === 'Ich habe nach Berlin gefahren.' && (await txt(A, '#fwN')).includes('aus der Klasse'), '19: el profesor añade frases propias');
  check(await A.eval(`!document.getElementById('fwSol').classList.contains('on')`), '19: la corrección nueva empieza oculta');
  await A.shot('19-fehlerwerkstatt');
  await A.eval(`fwDel();true`);

  // Ayuda (Klaus)
  await A.key('h'); await sleep(900);
  check(await A.eval(`document.getElementById('help').classList.contains('on') && document.getElementById('helpTx').textContent.length>10`), 'H abre la ayuda contextual');
  check(await A.eval(`!!window.KlausWeb && !!document.getElementById('klausCv')`), 'la ayuda reutiliza el renderer de Klaus');
  await A.shot('hilfe-klaus');
  await A.key('Escape');

  // 20 + teclado
  await A.key('End'); await sleep(1300);
  check(await num(A) === '20 / 20', 'Fin → última diapositiva'); await A.shot('20-ende');
  await A.key('n'); await sleep(150);
  check(await A.eval(`document.getElementById('notes').classList.contains('on') && document.getElementById('notes').textContent.includes('74–75')`), 'N muestra las notas del profesor con el minuto');
  check((await A.eval(`__err`)).length === 0, `sin errores de JS (${(await A.eval(`__err`)).join(' | ')})`);

  // ── 3) móvil
  await L.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, A.sid);
  await A.go(DECK + '#start'); await waitFor(A, `typeof go==='function'`);
  let mov = true;
  for (let n = 1; n <= 20; n++) { await A.eval(`go(${n - 1});true`); await sleep(150); if (!(await A.eval(`document.documentElement.scrollWidth<=innerWidth+1 && document.querySelector('.slide.on').scrollWidth<=innerWidth+1`))) { mov = false; console.log('   desborde en', n); } }
  check(mov, 'móvil (390 px): ninguna diapositiva desborda en horizontal');
  for (const n of [1, 4, 10, 11, 16]) { await A.eval(`go(${n - 1});true`); await sleep(1100); await A.shot(`mov-${String(n).padStart(2, '0')}`); }
  await L.send('Emulation.clearDeviceMetricsOverride', {}, A.sid);

  // ── 4) curso y biblioteca
  await A.go('/curso#mein-alltag');
  check(await waitFor(A, `!!document.querySelector('[data-step^="mein-alltag:"]')`), '/curso: Lektion 8');
  await A.eval(`(()=>{if(!document.querySelector('.cp-pop a[href="${DECK}"]'))document.querySelector('[data-step="mein-alltag:ver"] .cp-tile')?.click();return true})()`);
  check(await waitFor(A, `!!document.querySelector('.cp-pop a[href="${DECK}"]')`, 4000), '/curso: «Ver» de la Lektion 8 ofrece la sesión de Sprechtraining');
  check(await A.eval(`document.querySelectorAll('[data-step^="mein-alltag:"]').length`) === 3, '/curso: la Lektion 8 conserva sus 3 pasos');
  await A.shot('curso');
  await A.go('/biblioteca');
  check(await waitFor(A, `[...document.querySelectorAll('a')].some(a=>a.getAttribute('href')==='${DECK}')`), '/biblioteca: aparece y abre el mismo archivo');
  await A.hover(`a[href="${DECK}"]`); await sleep(500);
  check(await waitFor(A, `(document.querySelector('#bs-card')?.textContent||'').includes('Sprechen')`, 3000), '/biblioteca: ficha con categoría Sprechen');
  await A.shot('biblioteca');
  // Materiales · balda propia «Sprechen» (pestaña y enlace directo /biblioteca#sprechen)
  await A.eval(`[...document.querySelectorAll('.lib-tabs [role=tab]')].find(b=>b.textContent.includes('Sprechen'))?.click();true`); await sleep(600);
  check(await A.eval(`(()=>{const l=[...document.querySelectorAll('.bs-book a')].map(a=>a.getAttribute('href'));return l.length===1&&l[0]==='${DECK}'})()`), '/biblioteca · pestaña Sprechen: solo esta presentación');
  await A.shot('biblioteca-sprechen');
  await A.go('/biblioteca#sprechen');
  check(await waitFor(A, `document.querySelector('.lib-tabs [aria-selected=true]')?.textContent.includes('Sprechen') && document.querySelectorAll('.bs-book a').length===1`), '/biblioteca#sprechen abre directamente la balda Sprechen');
  await A.eval(`[...document.querySelectorAll('.lib-tabs [role=tab]')].find(b=>b.textContent.includes('Tema 1'))?.click();true`); await sleep(500);
  check(await A.eval(`document.querySelectorAll('.bs-book a').length`) === 12, '/biblioteca · Tema 1 sigue con sus 12 libros');
  const others = await A.eval(`fetch('/presentaciones/catalogo.json').then(r=>r.json()).then(c=>c.map(p=>p.file))`);
  let all = true;
  for (const f of others) { const s = await A.eval(`fetch(${JSON.stringify(f)}).then(r=>r.status)`); if (s !== 200) { all = false; console.log('   ', f, s); } }
  check(all && others.length === 12, `las ${others.length} presentaciones del catálogo responden 200`);
} catch (e) { fails.push(String(e?.stack || e)); console.log(e); }
await L.close();
console.log(fails.length ? `OHNE-GRENZEN BROWSER FAIL (${fails.length})\n - ${fails.join('\n - ')}` : 'OHNE-GRENZEN BROWSER PASS');
process.exit(fails.length ? 1 : 0);
