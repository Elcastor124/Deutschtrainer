// Deutsch Deck · prueba de una sala de clase de principio a fin en navegadores reales (headless):
// el profe crea la sala y da la salida, dos alumnos (uno en móvil) entran con el código, juegan con la misma baraja
// y las mismas preguntas, el ranking del proyector se actualiza y al terminar todos ven el podio.
//   node scripts/navidad-dev.mjs   (u otro servidor)   →   BASE=http://localhost:5183 node scripts/deck-room-check.mjs
import { launch, sleep } from './cdp.mjs';

const L = await launch({ shots: 'shots/deck-room', base: process.env.BASE ?? 'http://localhost:5183' });
let checks = 0;
// Chrome sin pantalla congela las animaciones de las pestañas que no están delante: se trae al frente la que se usa.
const front = (P) => L.send('Page.bringToFront', {}, P.sid);
const check = (ok, msg) => { if (!ok) throw new Error(`FALLA: ${msg}`); checks++; console.log('  PASS', msg); };
try {
  const T = await L.newPage('profe', 1440, 900);
  // El inicio está en el HTML desde el principio: hay que esperar a que el juego haya arrancado antes de pulsar
  // y la primera visita abre «Cómo se juega» a los 600 ms: se marca como vista y se recarga, como hace el bot
  await T.go('/deck'); await T.until(`!!window.__deck`, 'carga', 90000);
  await T.eval(`localStorage.setItem('dd:rules','1'); true`); await T.reload();
  await T.until(`!!window.__deck && !!document.querySelector('#home:not([hidden])')`, 'inicio', 90000); await front(T);
  await T.click('[data-h=create]'); await T.until(`!document.querySelector('#topicsF').hidden`, 'temas');
  await T.click('#topicsGo'); await T.until(`!document.querySelector('#screen').hidden && document.querySelector('#screenCode').textContent.length === 4`, 'pantalla del profe');
  const code = await T.eval(`document.querySelector('#screenCode').textContent`);
  check(/^[A-Z2-9]{4}$/.test(code), `sala creada: ${code}`);
  await T.shot('1-profe-espera');

  const join = async (P, name) => {
    await front(P); await P.go(`/deck?sala=${code}`); await P.until(`!document.querySelector('#joinF').hidden`, 'formulario de entrada', 15000);
    check(await P.eval(`document.querySelector('#joinCode').value === ${JSON.stringify(code)}`), `${name}: el código viene relleno desde el enlace`);
    await P.type('#joinName', name); await P.click('#joinF [type=submit]');
    await P.until(`!document.querySelector('#lobby').hidden`, 'sala de espera');
  };
  const A = await L.newPage('ana', 390, 844, true), B = await L.newPage('ben', 1280, 800);

  await join(A, 'Ana'); await join(B, 'Ben');
  await sleep(2300);
  check(await A.eval(`document.querySelectorAll('#lobbyPeople li').length === 2`), 'la sala de espera muestra a los dos');
  await front(A); await A.shot('2-ana-espera');
  await T.until(`document.querySelectorAll('#ranking li').length === 2`, 'ranking del profe con 2');

  await front(T); await T.click('#screenMinutes [data-m="5"]'); await T.click('#screenStart');
  await T.until(`document.querySelector('#screenState').textContent === 'Quedan'`, 'sala en marcha');
  for (const P of [A, B]) await P.until(`window.__deck?.S.phase === 'apuesta' && !window.__deck.S.busy`, `${P.label} jugando`, 15000);
  const same = await Promise.all([A, B].map((P) => P.eval(`JSON.stringify({ seed: __deck.S.seed, hand: __deck.S.hand.map(c => c.v + c.s).sort(), q: ['leicht','mittel','schwer'].map(l => __deck.S.qq[l][0].p) })`)));
  check(same[0] === same[1], 'los dos alumnos reciben las mismas cartas y las mismas preguntas');
  check(await A.eval(`!document.querySelector('#roomPill').hidden && /\\d:\\d\\d/.test(document.querySelector('#roomClock').textContent)`), 'el alumno ve el reloj de la sala');
  await front(A); await sleep(600); await A.shot('3-ana-mesa');

  // Ana acierta una pregunta difícil y juega 5 cartas.
  await front(A); await A.click('.ticket[data-l=schwer]'); await A.until(`__deck.S.phase === 'pregunta' && document.querySelectorAll('#opts .opt').length > 1`, 'pregunta');
  await sleep(900); await A.shot('4-ana-pregunta');
  const right = await A.eval(`[...document.querySelectorAll('#opts .opt')].findIndex(b => b.ok)`);
  await A.click('#opts .opt', right); await A.until(`__deck.S.phase === 'mano' && !__deck.S.busy`, 'mano tras acertar', 10000);
  check(await A.eval(`__deck.S.max >= 3 && __deck.S.correct === 1 && __deck.S.answered === 1`), 'acertar deja jugar 3+ cartas y cuenta el acierto');
  await A.eval(`[...document.querySelectorAll('#cards .card')].slice(0, 5).forEach(c => c.click()); true`); await sleep(200);
  await A.eval(`document.getElementById('bPlay').click(); true`);
  // Con un buen reparto la mano puede ganar la ronda de golpe: entonces Ana pasa al premio en vez de volver a apostar.
  await A.until(`__deck.S.total > 0 && (__deck.S.phase === 'apuesta' || __deck.S.phase === 'gana')`, 'mano puntuada', 15000);
  const total = await A.eval(`__deck.S.total`);
  check(total > 0, `la mano suma a la partida (${total})`);
  // Ben falla una pregunta.
  await front(B); await sleep(1200); await B.click('.ticket[data-l=leicht]'); await B.until(`__deck.S.phase === 'pregunta' && document.querySelectorAll('#opts .opt').length > 1`, 'pregunta Ben'); await sleep(900);
  const wrong = await B.eval(`[...document.querySelectorAll('#opts .opt')].findIndex(b => !b.ok)`);
  // Ben (escritorio, pestaña de fondo) pulsa con element.click(): Chrome sin pantalla pierde a veces el ratón en pestañas
  // que no están delante. Los clics reales ya los prueba Ana (toques) y se han comprobado a mano con ratón.
  await B.eval(`document.querySelectorAll('#opts .opt')[${wrong}].click(); true`);
  try { await B.until(`__deck.S.phase === 'mano'`, 'mano tras fallar', 10000); }
  catch (e) { await B.shot('atasco-ben'); console.log(await B.eval(`({ phase: __deck.S.phase, busy: __deck.S.busy, wrong: ${wrong}, opts: [...document.querySelectorAll('#opts .opt')].map(b => (b.dataset.state ?? '-') + (b.disabled ? 'D' : '') + (b.ok ? '*' : '')).join(' '), secs: document.getElementById('secs')?.textContent, vis: document.visibilityState })`), B.errors()); throw e; }
  const bs = await B.eval(`({ max: __deck.S.max, correct: __deck.S.correct, answered: __deck.S.answered, ok: __deck.S.ok, late: __deck.S.late, wrong: ${wrong}, opts: [...document.querySelectorAll('#opts .opt')].map(b => (b.dataset.state ?? '-') + (b.ok ? '*' : '')).join(' ') })`);
  check(bs.max === 1 && bs.correct === 0 && bs.answered === 1, `fallar deja jugar solo 1 carta ${JSON.stringify(bs)}`);

  // Interacción: Ana manda una Zeitbombe a Ben; Ben se protege con un Schutzschild y para el Taschendieb siguiente.
  const benId = await A.eval(`__deck.ROOM.view.players.find(p => p.name === 'Ben').id`);
  await A.eval(`__deck.roomAct('bomb', ${JSON.stringify(benId)}).then(() => true)`);
  await B.until(`__deck.S.hex?.bomb === 1 && document.querySelectorAll('#toasts .toast.bad').length > 0`, 'Ben recibe la Zeitbombe', 12000);
  check(true, 'Ben recibe la Zeitbombe de Ana (aviso y mecha rápida pendiente)');
  await B.eval(`__deck.S.shield = 1; true`); const bankB = await B.eval(`__deck.S.bank`);
  check(await A.eval(`__deck.roomAct('thief', ${JSON.stringify(benId)}).then(() => 'ok', e => e.message)`) !== 'ok', 'no se puede mandar otra carta enseguida (8 s entre cartas)');
  await sleep(8200); await A.eval(`__deck.roomAct('thief', ${JSON.stringify(benId)}).then(() => true)`);
  await B.until(`__deck.S.shield === 0`, 'el escudo de Ben para el robo', 12000);
  check(await B.eval(`__deck.S.bank`) === bankB, 'el Schutzschild de Ben para el Taschendieb: no pierde fichas');
  // Objetivo común: Ana suma muchos puntos y los dos cobran el premio de la clase.
  const bankA = await A.eval(`__deck.S.bank`);
  await A.eval(`__deck.S.total = 5000; __deck.roomReport().then(() => true)`);
  await B.until(`document.querySelectorAll('#toasts .toast.good').length > 0 || __deck.S.goalSeen >= 2`, 'premio común en Ben', 12000);
  check(await A.eval(`__deck.S.bank`) >= bankA + 30, 'objetivo de la clase: todos cobran fichas al llenarlo');
  await A.eval(`__deck.S.total = 90; true`);
  await front(T); await T.until(`document.querySelectorAll('#feed li').length >= 2 && !document.querySelector('#screenGoal').hidden`, 'historial y objetivo en el proyector', 9000);
  check(true, 'el proyector enseña el historial de cartas y el objetivo común');
  await T.shot('5b-profe-interaccion');
  await front(T); await T.until(`document.querySelector('#ranking li .nm')?.textContent === 'Ana'`, 'Ana primera en el proyector', 9000);
  check(true, 'el proyector pone a Ana primera');
  await T.shot('5-profe-ranking');
  await A.until(`/1\\.º de 2/.test(document.querySelector('#roomRank').textContent)`, 'puesto de Ana', 9000);
  check(true, 'Ana ve su puesto: 1.º de 2');

  // El profe termina: todos ven el final.
  await T.eval(`window.confirm = () => true; document.querySelector('#screenEnd').click(); true`);
  await T.until(`document.querySelector('#screenState').textContent === 'Terminado' && !document.querySelector('#podium').hidden`, 'podio en el proyector');
  check(await T.eval(`!document.querySelector('#tstats').hidden && document.querySelectorAll('#tstats .ts').length >= 1`), 'el proyector resume los aciertos por tema');
  for (const P of [A, B]) await P.until(`!document.querySelector('#final').hidden`, `${P.label} ve el final`, 10000);
  check(await A.eval(`/1\\.º/.test(document.querySelector('#finalP').textContent)`), 'Ana ve que ha quedado 1.ª');
  await front(T); await sleep(1200); await T.shot('6-profe-podio'); await front(A); await sleep(600); await A.shot('7-ana-final');
  // «Otra partida» en el proyector: los alumnos que miran el final vuelven a jugar solos, con el marcador a cero.
  await front(T); await T.click('#screenStart'); await T.until(`document.querySelector('#screenState').textContent === 'Quedan'`, 'segunda partida en marcha');
  await front(A); await A.until(`window.__deck.S.phase === 'apuesta' && document.querySelector('#final').hidden`, 'Ana vuelve a jugar sola', 12000);
  check(await A.eval(`__deck.S.best === 0 && __deck.S.total === 0`), '«Otra partida»: los alumnos vuelven a la mesa con el marcador a cero');
  await T.eval(`document.querySelector('#screenEnd').click(); true`); await T.until(`document.querySelector('#screenState').textContent === 'Terminado'`, 'segunda partida terminada');
  await A.until(`!document.querySelector('#final').hidden`, 'Ana ve el final otra vez', 30000);
  // Recargar la página del alumno lo devuelve a su sala (no a pedir el nombre otra vez).
  await front(B); await B.reload(); await B.until(`!document.querySelector('#final').hidden`, 'Ben vuelve al final tras recargar', 15000);
  check(true, 'al recargar, el alumno vuelve a su sala');
  for (const P of [T, A, B]) { const e = P.errors(); check(e.length === 0, `${P.label}: sin errores en consola${e.length ? ' → ' + e.slice(0, 2) : ''}`); }
  console.log(`OK · ${checks} comprobaciones`);
} finally { await L.close(); }
