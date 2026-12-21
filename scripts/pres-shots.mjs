// Auditoría visual de las presentaciones de public/presentaciones: captura cada estado (avanza con ArrowRight hasta que no cambia)
// y mide el contraste de todo el texto visible contra su fondo real (AA: 4.5:1, o 3:1 en texto grande).
//   node scripts/pres-shots.mjs [id ...]        → shots/pres/<id>/NN.png + shots/pres/<id>/contraste.json  (1600×900)
//   W=390 H=844 node scripts/pres-shots.mjs id  → tamaño móvil (carpeta <id>-m)
//   NOSHOTS=1 …                                  → solo el informe de contraste
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, sep } from 'node:path';
import { launch, sleep } from './cdp.mjs';

const root = resolve(import.meta.dirname, '..');
const pub = resolve(root, 'public');
const catalog = JSON.parse(readFileSync(resolve(root, 'public/presentaciones/catalogo.json'), 'utf8'));
const want = process.argv.slice(2);
const list = catalog.filter((e) => !want.length || want.includes(e.id));
const W = Number(process.env.W ?? 1600), H = Number(process.env.H ?? 900), MAX = Number(process.env.MAX ?? 120);
const tag = process.env.TAG ?? (W < 700 ? 'm' : 'd');

// Servidor estático mínimo (en el servidor real las presentaciones piden sesión): public/ + /design-tokens.css.
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', mp3: 'audio/mpeg', glb: 'model/gltf-binary' };
const srv = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/api/health') { res.end('ok'); return; }
  // Solo sirve public/ (y los tokens): nada de «..» ni rutas fuera de esa carpeta.
  const f = p === '/design-tokens.css' ? resolve(root, 'src/design/tokens.css') : resolve(pub, '.' + p);
  if (p.includes('..') || (f !== resolve(root, 'src/design/tokens.css') && !f.startsWith(pub + sep)) || !existsSync(f) || !statSync(f).isFile()) { res.statusCode = 404; res.end(); return; }
  res.setHeader('content-type', TYPES[f.split('.').pop()] ?? 'application/octet-stream'); res.end(readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const L = await launch({ shots: 'shots/pres', base: process.env.BASE ?? `http://127.0.0.1:${srv.address().port}` });

// Visible = dentro de la ventana, sin display:none / visibility:hidden y con opacidad acumulada ≥ 0.15.
const VIS = `const vis=(el,min=40)=>{const r=el.getBoundingClientRect();if(r.width<min||r.height<min*0.25||r.right<=0||r.bottom<=0||r.left>=innerWidth||r.top>=innerHeight)return false;let e=el,o=1;while(e&&e.nodeType===1){const c=getComputedStyle(e);if(c.display==='none'||c.visibility==='hidden')return false;o*=+c.opacity;e=e.parentElement}return o>=0.15};`;
// Firma del estado (no de los píxeles: muchos fondos están animados).
const SIG = `(()=>{${VIS}
const els=[...document.querySelectorAll('.slide,section,[data-slide],.screen,.scene')].filter(e=>vis(e));
const txt=els.length?els.map(e=>e.className+':'+[...e.querySelectorAll('*')].filter(x=>!x.children.length&&vis(x,1)).length+':'+e.innerText.length).join('|'):document.body.innerText.length;
return location.hash+'#'+Math.round(scrollY)+'#'+txt})()`;
// Contraste: color del texto (con su alfa) sobre el fondo efectivo; los degradados se evalúan con su parada MENOS favorable.
const CONTRAST = `(()=>{${VIS}
const parse=(s)=>{const c=s.match(/color\\(srgb ([^)]+)\\)/);if(c){const p=c[1].split(/[ \\/]+/).filter(Boolean).map(Number);return [p[0]*255,p[1]*255,p[2]*255,p.length>3?p[3]:1]}const m=s.match(/rgba?\\(([^)]+)\\)/);if(!m)return null;const p=m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number);return [p[0],p[1],p[2],p.length>3?p[3]:1]};
const lum=([r,g,b])=>{const f=(v)=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)};
const over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])).concat(1);
const ratio=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)};
const stops=(img)=>(img.match(/rgba?\\([^)]+\\)|color\\(srgb [^)]+\\)/g)||[]).map(parse).filter(c=>c&&c[3]>0.35);
function bgs(el){ // lista de fondos candidatos (varias paradas si hay degradado)
  const chain=[];for(let e=el;e&&e.nodeType===1;e=e.parentElement)chain.push(e);
  let layers=[[15,15,14,1]];
  for(const e of chain.reverse()){const c=getComputedStyle(e);const col=parse(c.backgroundColor);const img=c.backgroundImage;
    let next=layers;
    if(col&&col[3]>0)next=next.map(b=>over(col,b));
    if(img&&img!=='none'&&!/url\\(/.test(img)){const s=stops(img);if(s.length)next=s.flatMap(st=>next.map(b=>over(st,b)))}
    layers=next.slice(0,24)}
  return layers}
const seen=new Set(),bad=[];
for(const el of document.body.querySelectorAll('*')){
  if(el.closest('svg,canvas,script,style,noscript,[aria-hidden="true"],.orbs'))continue;
  const own=[...el.childNodes].filter(n=>n.nodeType===3&&n.textContent.trim().length>0).map(n=>n.textContent.trim()).join(' ');
  if(!own||!vis(el,1))continue;
  const c=getComputedStyle(el);if(c.webkitTextFillColor&&/rgba\\([^)]*,\\s*0\\)/.test(c.webkitTextFillColor))continue;
  const fg0=parse(c.color);if(!fg0)continue;
  const size=parseFloat(c.fontSize),w=+c.fontWeight||400,large=size>=24||(size>=18.66&&w>=700),need=large?3:4.5;
  let worst=99,wbg=null;for(const b of bgs(el)){const r=ratio(over(fg0,b),b);if(r<worst){worst=r;wbg=b}}
  if(worst<need){const k=own.slice(0,40)+'|'+c.color;if(seen.has(k))continue;seen.add(k);
    bad.push({texto:own.slice(0,60),color:c.color,fondo:'rgb('+wbg.slice(0,3).map(Math.round).join(',')+')',ratio:+worst.toFixed(2),minimo:need,px:size,clase:(el.className&&el.className.baseVal===undefined?el.className:'')+''})}}
return bad})()`;

const out = [];
try {
  for (const e of list) {
    const dir = resolve(root, 'shots/pres', e.id + (tag === 'd' ? '' : '-' + tag));
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    const P = await L.newPage(e.id, W, H, W < 700);
    await L.send('Page.bringToFront', {}, P.sid); await L.send('Emulation.setFocusEmulationEnabled', { enabled: true }, P.sid);
    await P.go(e.file); await sleep(2200);
    let prev = '', same = 0, n = 0;
    const report = [];
    for (let i = 0; i < MAX; i++) {
      const h = await P.eval(SIG);
      if (h === prev) { if (++same >= 4) break; } else {
        same = 0; prev = h; n++;
        await sleep(350); // deja terminar la entrada escalonada antes de medir
        const name = String(n).padStart(2, '0');
        if (!process.env.NOSHOTS) {
          const r = await L.send('Page.captureScreenshot', { format: 'png' }, P.sid);
          writeFileSync(resolve(dir, name + '.png'), Buffer.from(r.data, 'base64'));
        }
        for (const b of await P.eval(CONTRAST)) if (!report.some((x) => x.texto === b.texto && x.color === b.color)) report.push({ captura: name, ...b });
        // REVEAL=1: abre también las tarjetas que se destapan con clic (estado «respuesta») y lo mide/captura como NNb.
        if (process.env.REVEAL) {
          const opened = await P.eval(`(()=>{${VIS}let k=0;const done=[];for(const el of document.querySelectorAll(${JSON.stringify(process.env.REVEAL === '1' ? '.rv,.flip,.card,.reveal,.blur,.blurred,.hidden-answer,.ans,.answer,.solution,[data-reveal]' : process.env.REVEAL)})){if(vis(el,20)&&!el.closest('a,nav')&&!done.some(d=>d.contains(el))){el.click();done.push(el);k++}}return k})()`);
          if (opened) {
            await sleep(700);
            if (!process.env.NOSHOTS) { const r = await L.send('Page.captureScreenshot', { format: 'png' }, P.sid); writeFileSync(resolve(dir, name + 'b.png'), Buffer.from(r.data, 'base64')); }
            for (const b of await P.eval(CONTRAST)) if (!report.some((x) => x.texto === b.texto && x.color === b.color)) report.push({ captura: name + 'b', ...b });
            prev = await P.eval(SIG);
          }
        }
      }
      await P.key('ArrowRight'); await sleep(Number(process.env.WAIT ?? 800));
    }
    writeFileSync(resolve(dir, 'contraste.json'), JSON.stringify(report, null, 1));
    out.push({ id: e.id, capturas: n, contrasteBajo: report.length, errores: P.errors().slice(0, 3) });
    console.log(e.id, 'capturas', n, 'contraste<AA', report.length, P.errors().slice(0, 2).join(' | '));
  }
} finally { await L.close(); srv.close(); }
console.log(JSON.stringify(out));
