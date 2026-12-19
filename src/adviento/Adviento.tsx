// /adviento — Adventskalender de Klaus. La casita es un render de Blender (art/adviento/build_calendar.py):
// un fotograma con todo cerrado y cinco más con todas las puertas a distintos ángulos. Aquí se recorta de cada
// fotograma solo la puerta que toca (calendar-map.ts) y se pinta en un <canvas> encima: así cada puerta se abre sola.
// Qué se puede abrir y qué premio lleva lo decide el servidor (server/advent.ts). Sin cuenta se ven las palabras.
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ADVENT, ADVENT_GIFT_DAYS, ADVENT_RECLOSED, adventSeason, rewardLabel, type AdventReward } from '../../shared/advent.ts';
import { klausSkin } from '../../shared/klaus-skins.ts';
import { KlausFigure } from '../klaus/KlausFigure.tsx';
import { equipSkin } from '../klaus/skin-client.ts';
import { navigate, prefersReducedMotion } from '../util.ts';
import { adventOpen, adventState, guestOpen, guestOpened, type AdventOpened, type AdventState } from './advent-client.ts';
import { CALENDAR_DOORS, CALENDAR_FRAMES, CALENDAR_HITS, CALENDAR_SIZE } from './calendar-map.ts';
import './adviento.css';

const LAST = CALENDAR_FRAMES - 1;
const DAYS = ADVENT.map((_, i) => i + 1);
const frameUrl = (k: number) => `/adviento/frame-${k}.webp`;
const go = (path: string) => (e: MouseEvent) => { e.preventDefault(); navigate(path); };
const dmy = (t: number) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const KIND_TAG: Record<AdventReward['kind'], string> = { word: 'Wort des Tages', box: 'Skin-Box', plus: 'Plus', gift: 'Nikolaus', skin: 'Exklusiv' };
const kindTag = (r: AdventReward) => (r.kind === 'box' && r.gold ? 'Goldene Box' : KIND_TAG[r.kind]);
const isGold = (day: number) => { const r = ADVENT[day - 1].reward; return r.kind === 'box' && !!r.gold; };
const BOXES = DAYS.filter((d) => ADVENT[d - 1].reward.kind === 'box' && !isGold(d)).length;
const GOLD_DAYS = DAYS.filter(isGold);
/** «2, 5, 7 y 9» */
const andList = (ns: readonly number[]) => (ns.length < 2 ? ns.join('') : `${ns.slice(0, -1).join(', ')} y ${ns[ns.length - 1]}`);

function giftLink(code: string) { return `${location.origin}/regalo/${code}`; }

/** Enlace-regalo de Nikolaus: compartir y ver en qué estado está. */
function GiftShare({ gift }: { gift: NonNullable<AdventState['gift']> }) {
  const [copied, setCopied] = useState(false);
  const link = giftLink(gift.code);
  const text = `Por Nikolaus te regalo una semana de Deutschtrainer Plus para aprender alemán. Crea tu cuenta gratis con este enlace y haz tu primera práctica: ${link}`;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); } };
  if (gift.status === 'activated') return <p className="adv-note" data-adv-gift-status="activated"><b>{gift.friend}</b> ya disfruta de su semana de Plus. Gracias por regalar: te has llevado una caja de skin.</p>;
  if (gift.status === 'pending') return <p className="adv-note" data-adv-gift-status="pending"><b>{gift.friend}</b> ha creado su cuenta con tu regalo. En cuanto haga su primera práctica se activa su semana y tú ganas una caja de skin.</p>;
  return (
    <div className="adv-share" data-adv-gift={gift.code} data-adv-gift-status="open">
      <span className="adv-url">{link.replace(/^https?:\/\//, '')}</span>
      <div className="adv-row">
        <a className="btn primary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" data-adv-whatsapp>Enviar por WhatsApp</a>
        <button type="button" className="btn" onClick={() => void copy()} data-adv-copy>{copied ? 'Copiado' : 'Copiar enlace'}</button>
      </div>
      <p className="adv-note">Vale para <b>una</b> persona que cree su cuenta. Cuando haga su primera práctica recibe {ADVENT_GIFT_DAYS} días de Plus y tú una caja de skin.</p>
    </div>
  );
}

function Reward({ day, st, fresh, onState }: { day: number; st: AdventState; fresh: AdventOpened | null; onState: (s: AdventState) => void }) {
  const r = ADVENT[day - 1].reward;
  const [worn, setWorn] = useState(false);
  const [busy, setBusy] = useState(false);
  if (r.kind === 'word') return null;
  if (!st.logged) return (
    <div className="adv-prize guest" data-adv-prize={r.kind}>
      <p className="adv-prize-k">Premio de esta puerta</p>
      <p className="adv-prize-t">{rewardLabel(r)}</p>
      <p className="adv-note">Los premios se guardan en tu cuenta. Créala gratis (sin correo) y vuelve a abrir esta puerta para llevártelo.</p>
      <div className="adv-row"><a className="btn primary" href="/registro?volver=/adviento" onClick={go('/registro?volver=/adviento')} data-adv-register>Crear cuenta gratis</a><a className="btn ghost" href="/entrar?volver=/adviento" onClick={go('/entrar?volver=/adviento')}>Ya tengo cuenta</a></div>
    </div>
  );
  if (r.kind === 'box' && r.gold) return (
    <div className="adv-prize gold" data-adv-prize="goldbox">
      <p className="adv-prize-k">{fresh ? 'Te llevas' : 'Premio'}</p>
      <p className="adv-prize-t">Una caja dorada de Klaus</p>
      <p className="adv-note">Trae muchas más opciones de Klaus épicos y legendarios (los míticos, solo en la Caja aleatoria de la tienda). {st.gold > 0 ? `Tienes ${st.gold} ${st.gold === 1 ? 'caja dorada' : 'cajas doradas'} sin abrir: se abren antes que las normales.` : 'Ya la has abierto.'}</p>
      {st.gold > 0 && <div className="adv-row"><a className="btn primary" href="/klaus" onClick={go('/klaus')} data-adv-boxes>Abrir mi caja dorada</a></div>}
    </div>
  );
  if (r.kind === 'box') return (
    <div className="adv-prize" data-adv-prize="box">
      <p className="adv-prize-k">{fresh ? 'Te llevas' : 'Premio'}</p>
      <p className="adv-prize-t">Una caja de skin de Klaus</p>
      <p className="adv-note">{st.boxes > 0 ? `Tienes ${st.boxes} ${st.boxes === 1 ? 'caja' : 'cajas'} sin abrir.` : 'Ya la has abierto.'}</p>
      {st.boxes > 0 && <div className="adv-row"><a className="btn primary" href="/klaus" onClick={go('/klaus')} data-adv-boxes>Abrir mi caja</a></div>}
    </div>
  );
  if (r.kind === 'plus') return (
    <div className="adv-prize gold" data-adv-prize="plus">
      <p className="adv-prize-k">{fresh ? 'Te llevas' : 'Premio'}</p>
      <p className="adv-prize-t">{rewardLabel(r)}</p>
      <p className="adv-note">{fresh && !fresh.granted ? 'Tu Plus no tiene fecha de fin, así que no hace falta sumarle días.' : st.plusUntil ? `Tienes Plus hasta el ${dmy(st.plusUntil)}.` : 'Sumado a tu cuenta.'}</p>
    </div>
  );
  if (r.kind === 'skin') {
    const def = klausSkin(r.skin);
    const wear = async () => { setBusy(true); try { await equipSkin(r.skin); setWorn(true); } catch { /* se queda sin poner */ } finally { setBusy(false); } };
    return (
      <div className="adv-prize skin" data-adv-prize="skin" data-adv-skin={r.skin}>
        <div className="adv-prize-klaus" aria-hidden="true"><KlausFigure reaction="correct" look={def} /></div>
        <div>
          <p className="adv-prize-k">Skin exclusiva · solo en este calendario</p>
          <p className="adv-prize-t" lang="de">{def.label}</p>
          <div className="adv-row"><button type="button" className="btn primary" disabled={busy || worn} onClick={() => void wear()} data-adv-wear>{worn ? 'Puesta' : 'Ponérsela a Klaus'}</button><a className="btn ghost" href="/klaus" onClick={go('/klaus')}>Mi colección</a></div>
        </div>
      </div>
    );
  }
  return (
    <div className="adv-prize gold" data-adv-prize="gift">
      <p className="adv-prize-k">Nikolaus · hoy regalas tú</p>
      <p className="adv-prize-t">Una semana de Plus para un amigo</p>
      {st.gift ? <GiftShare gift={st.gift} /> : <button type="button" className="btn" onClick={() => void adventState().then(onState)}>Ver mi enlace</button>}
    </div>
  );
}

export function Adviento() {
  const [st, setSt] = useState<AdventState | null>(null);
  const [guest, setGuest] = useState<number[]>(guestOpened);
  const [sel, setSel] = useState<{ day: number; fresh: AdventOpened | null } | null>(null);
  const [msg, setMsg] = useState<string | null>(() => new URLSearchParams(location.search).get('aviso'));
  const [nope, setNope] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [burst, setBurst] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const images = useRef<(HTMLImageElement | null)[]>([]);
  const frameOf = useRef<Record<number, number>>({});
  const moving = useRef(new Set<number>());

  useEffect(() => {
    adventState().then(setSt).catch(() => {
      // Sin servidor: el calendario se puede mirar igualmente con la fecha del navegador.
      const s = adventSeason(localDay());
      setSt({ season: s.season, open: s.open, today: s.today, logged: false, opened: [], gift: null, received: null, boxes: 0, gold: 0, plusUntil: null });
    });
  }, []);

  const opened = useMemo(() => (st?.logged ? st.opened : guest), [st, guest]);
  const today = st?.open ? st.today : 0;

  const draw = useCallback(() => {
    const cv = canvas.current, ctx = cv?.getContext('2d'); if (!cv || !ctx) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const day of DAYS) {
      const k = frameOf.current[day] ?? 0, img = images.current[k];
      if (!k || !img) continue;
      const [x0, y0, x1, y1] = CALENDAR_DOORS[day];
      const x = Math.floor(x0 * CALENDAR_SIZE), y = Math.floor(y0 * CALENDAR_SIZE), w = Math.ceil((x1 - x0) * CALENDAR_SIZE), h = Math.ceil((y1 - y0) * CALENDAR_SIZE);
      ctx.drawImage(img, x, y, w, h, x, y, w, h);
    }
  }, []);
  const load = useCallback((k: number) => new Promise<void>((done) => {
    if (images.current[k]) return done();
    const img = new Image();
    img.onload = () => { void (img.decode?.() ?? Promise.resolve()).catch(() => {}).then(() => { images.current[k] = img; done(); }); };
    img.onerror = () => done();
    img.src = frameUrl(k);
  }), []);

  // Las puertas ya abiertas aparecen abiertas (solo hace falta el último fotograma).
  useEffect(() => {
    if (!opened.length) return;
    let alive = true;
    void load(LAST).then(() => { if (!alive) return; for (const d of opened) if (!moving.current.has(d)) frameOf.current[d] = LAST; draw(); });
    return () => { alive = false; };
  }, [opened, load, draw]);
  // El resto de fotogramas se traen con calma tras pintar el calendario.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => { for (let k = 1; k < CALENDAR_FRAMES; k++) void load(k); }, 600);
    return () => clearTimeout(t);
  }, [ready, load]);

  const swing = useCallback(async (day: number, to: 'open' | 'shut') => {
    moving.current.add(day);
    await Promise.all(Array.from({ length: LAST }, (_, i) => load(i + 1)));
    const steps = to === 'open' ? Array.from({ length: LAST }, (_, i) => i + 1) : Array.from({ length: LAST }, (_, i) => LAST - 1 - i);
    if (prefersReducedMotion()) { frameOf.current[day] = to === 'open' ? LAST : 0; draw(); }
    else for (const k of steps) { frameOf.current[day] = k; draw(); await new Promise((r) => setTimeout(r, 78)); }
    moving.current.delete(day);
  }, [load, draw]);

  useEffect(() => {
    const d = dialog.current; if (!d) return;
    if (sel && !d.open) d.showModal(); else if (!sel && d.open) d.close();
  }, [sel]);

  const pick = async (day: number) => {
    if (!st || busy) return;
    setMsg(null);
    if (!st.open) { setMsg('El calendario se abre el 1 de diciembre.'); return; }
    if (day > today) {
      setNope(day); setTimeout(() => setNope((n) => (n === day ? null : n)), 520);
      setMsg(`La puerta ${day} se abre el ${day} de diciembre. Geduld!`); return;
    }
    if (opened.includes(day)) { setSel({ day, fresh: null }); return; }
    setBusy(day);
    try {
      if (st.logged) {
        const [res] = await Promise.all([adventOpen(day), swing(day, 'open')]);
        setSt(res); setBurst(day); setSel({ day, fresh: res });
      } else {
        await swing(day, 'open'); setGuest(guestOpen(day)); setBurst(day); setSel({ day, fresh: null });
      }
      setTimeout(() => setBurst((b) => (b === day ? null : b)), 900);
    } catch (e) {
      setMsg((e as Error).message);
      // Si el servidor dice que no, la puerta vuelve a cerrarse (salvo que en realidad ya estuviera abierta).
      const fresh = await adventState().catch(() => null);
      if (fresh) setSt(fresh);
      if (!fresh?.opened.includes(day)) await swing(day, 'shut');
    } finally { setBusy(null); }
  };

  const left = DAYS.filter((d) => d <= today && !opened.includes(d));
  const word = sel ? ADVENT[sel.day - 1] : null;
  const todayDone = today > 0 && opened.includes(today);
  // Puertas que se volvieron a cerrar esta temporada con una caja dorada dentro (y cuáles faltan por cobrar).
  const reclosed = st ? (ADVENT_RECLOSED[st.season] ?? []) : [];
  const goldLeft = reclosed.filter((d) => d <= today && !opened.includes(d));
  const goldAll = reclosed.every((d) => opened.includes(d));
  return (
    <main className="dt-page adv-page" data-adviento="" data-adv-today={today} data-adv-logged={st?.logged ? 'yes' : 'no'}>
      <section className="adv-stage-wrap" aria-label="Calendario de Adviento: 24 puertas">
        <div className={`adv-stage${ready ? ' is-ready' : ''}`}>
          <img className="adv-base" src={frameUrl(0)} width={CALENDAR_SIZE} height={CALENDAR_SIZE} alt="Casita de madera nevada con 24 puertas numeradas, luces de colores y Klaus en la ventana del tejado." onLoad={() => setReady(true)} />
          <canvas ref={canvas} className="adv-doors" width={CALENDAR_SIZE} height={CALENDAR_SIZE} aria-hidden="true" />
          {st && DAYS.map((day) => {
            const [x0, y0, x1, y1] = CALENDAR_HITS[day];
            const state = day > today ? 'locked' : opened.includes(day) ? 'open' : 'ready';
            const gold = state === 'ready' && reclosed.includes(day);
            const label = state === 'locked' ? `Puerta ${day}: se abre el ${day} de diciembre` : state === 'open' ? `Puerta ${day}, abierta: ${ADVENT[day - 1].de}` : gold ? `Abrir la puerta ${day}: caja dorada` : `Abrir la puerta ${day}`;
            return (
              <button key={day} type="button" className={`adv-door${nope === day ? ' is-nope' : ''}${burst === day ? ' is-burst' : ''}`} data-adv-door={day} data-state={state} data-today={day === today && state === 'ready' ? '' : undefined} data-gold={gold ? '' : undefined}
                aria-label={label} aria-disabled={state === 'locked'} disabled={busy !== null && busy !== day} onClick={() => void pick(day)}
                style={{ left: pct(x0), top: pct(y0), width: pct(x1 - x0), height: pct(y1 - y0) }}>
                {day === today && state === 'ready' ? <span className="adv-door-tag" lang="de">Heute</span>
                  : gold && <span className="adv-door-tag is-gold" lang="de">Gold</span>}
              </button>
            );
          })}
        </div>
        <p className="adv-status" role="status" data-adv-status="">{msg ?? (st && !st.open ? 'El calendario se abre el 1 de diciembre.' : ' ')}</p>
      </section>

      <section className="adv-side">
        <p className="dt-eyebrow" lang="de">Adventskalender {st?.season ?? ''}</p>
        <h1>24 Türchen hasta Navidad<b className="dt-punkt">.</b></h1>
        <p className="adv-lead">Cada día de diciembre se abre una puerta: una palabra alemana de Navidad y, muchos días, un premio para tu cuenta. Las que se te pasen se pueden abrir hasta el 6 de enero.</p>
        {st && st.open && <>
          <div className="adv-progress" role="img" aria-label={`${opened.length} de 24 puertas abiertas`}>
            <span className="adv-progress-n"><b data-adv-count="">{opened.length}</b>/24</span>
            <span className="adv-progress-bar"><i style={{ width: `${(opened.length / 24) * 100}%` }} /></span>
          </div>
          {todayDone
            ? <p className="adv-note" data-adv-done="">{today < 24 ? <>Puerta de hoy abierta. Mañana te espera el <b lang="de">Türchen {today + 1}</b>.</> : <>Has llegado a Heiligabend. <b lang="de">Frohe Weihnachten!</b></>}</p>
            : <button type="button" className="btn primary lg adv-cta" disabled={busy !== null} onClick={() => void pick(today)} data-adv-open-today="">Abrir la puerta de hoy · <span lang="de">Türchen {today}</span></button>}
          {left.length > (todayDone ? 0 : 1) && <p className="adv-note" data-adv-left="">Te {left.length - (todayDone ? 0 : 1) === 1 ? 'queda 1 puerta atrasada' : `quedan ${left.length - (todayDone ? 0 : 1)} puertas atrasadas`} por abrir{left.length <= 7 ? `: ${left.filter((d) => d !== today || todayDone).join(', ')}` : ''}.</p>}
        </>}
        {st && st.open && reclosed.length > 0 && (
          <div className="adv-card gold" data-adv-reclosed={goldLeft.length}>
            <h2>Cajas doradas en las puertas {andList(reclosed)}</h2>
            {st.logged && goldAll
              ? <p className="adv-note">Ya te has llevado {reclosed.length === 1 ? 'la caja dorada' : `las ${reclosed.length} cajas doradas`}.{st.gold > 0 ? <> Te {st.gold === 1 ? 'queda 1 por abrir' : `quedan ${st.gold} por abrir`}.</> : null}</p>
              : <p className="adv-note">Hemos vuelto a cerrar {goldLeft.length === 1 ? <>la puerta <b>{goldLeft[0]}</b></> : <>las puertas <b>{andList(goldLeft.length ? goldLeft : reclosed)}</b></>}: ahora {goldLeft.length === 1 ? 'esconde' : 'esconden'} una caja dorada, con muchas más opciones de sacar un Klaus épico o legendario. Aunque ya las abrieras, ábrelas otra vez.</p>}
            {st.logged && st.gold > 0 && <div className="adv-row"><a className="btn primary" href="/klaus" onClick={go('/klaus')} data-adv-gold-open="">Abrir mis cajas doradas</a></div>}
          </div>
        )}
        {st && !st.logged && (
          <div className="adv-card" data-adv-guest="">
            <h2>Llévate los premios</h2>
            <p className="adv-note">Sin cuenta puedes ver la palabra de cada día. Con tu cuenta gratis (solo un alias, sin correo) se guardan las cajas, los días de Plus y las skins.</p>
            <div className="adv-row"><a className="btn primary" href="/registro?volver=/adviento" onClick={go('/registro?volver=/adviento')}>Crear cuenta gratis</a><a className="btn ghost" href="/entrar?volver=/adviento" onClick={go('/entrar?volver=/adviento')}>Ya tengo cuenta</a></div>
          </div>
        )}
        {st?.received && (
          <div className="adv-card gold" data-adv-received={st.received.status}>
            <h2>Tu regalo de Nikolaus</h2>
            <p className="adv-note">{st.received.status === 'activated'
              ? <><b>{st.received.from}</b> te regaló {st.received.days} días de Plus y ya están activos{st.plusUntil ? <> hasta el {dmy(st.plusUntil)}</> : null}.</>
              : <><b>{st.received.from}</b> te ha regalado {st.received.days} días de Plus. Se activan solos en cuanto hagas tu primera práctica.</>}</p>
            {st.received.status !== 'activated' && <div className="adv-row"><a className="btn primary" href="/practica" onClick={go('/practica')} data-adv-practice>Hacer mi primera práctica</a></div>}
          </div>
        )}
        {st && st.open && (
          <div className="adv-card gold" data-adv-nikolaus="">
            <h2>Regala una semana de Plus</h2>
            {st.gift ? <GiftShare gift={st.gift} />
              : today >= 6
                ? <><p className="adv-note">Detrás de la <b>puerta 6</b> (Nikolaus) hay un enlace para regalar {ADVENT_GIFT_DAYS} días de Plus a un amigo que aún no tenga cuenta.</p>
                  <div className="adv-row"><button type="button" className="btn" disabled={busy !== null} onClick={() => void pick(6)} data-adv-open-gift="">Abrir la puerta 6</button></div></>
                : <p className="adv-note">El <b>6 de diciembre</b>, día de Nikolaus, la puerta trae un enlace para regalar {ADVENT_GIFT_DAYS} días de Plus a un amigo. Cuando lo estrene, tú ganas una caja de skin.</p>}
          </div>
        )}
        <div className="adv-card">
          <h2>Qué esconden las puertas</h2>
          <ul className="adv-loot">
            <li><b>24</b><span>palabras alemanas de Navidad</span></li>
            <li><b>{BOXES}</b><span>cajas de skin de Klaus</span></li>
            <li><b>{GOLD_DAYS.length}</b><span>cajas doradas, con mejores Klaus</span></li>
            <li><b>3</b><span>días sueltos de Plus</span></li>
            <li><b>1</b><span>semana de Plus para regalar</span></li>
          </ul>
          <ul className="adv-skins" aria-label="Cuatro skins exclusivas">
            {([[10, 'krampus'], [14, 'winterschal'], [17, 'engel'], [24, 'bescherung']] as const).map(([d, id]) => (
              <li key={id}><div className="adv-skin-fig" aria-hidden="true"><KlausFigure reaction="idle" look={klausSkin(id)} /></div><b lang="de">{klausSkin(id).label}</b><small>Puerta {d}</small></li>
            ))}
          </ul>
          <p className="adv-note">Las cuatro skins solo se consiguen aquí: no salen en las cajas.</p>
        </div>
      </section>

      <dialog ref={dialog} className="adv-dialog" onClose={() => setSel(null)} onClick={(e) => { if (e.target === e.currentTarget) setSel(null); }} aria-labelledby="adv-dialog-word" data-adv-dialog="">
        {sel && word && st && (
          <div className="adv-reveal">
            <div className="adv-niche"><img key={sel.day} src={`/adviento/niche-${sel.day}.webp`} width="720" height="720" alt={`Interior de la puerta ${sel.day}`} /><span className="adv-niche-n">{sel.day}</span></div>
            <div className="adv-reveal-body">
              <p className="adv-reveal-k" lang="de">Türchen {sel.day} · {kindTag(word.reward)}</p>
              <p className="adv-reveal-word" id="adv-dialog-word" lang="de" data-adv-word="">{word.de}</p>
              <p className="adv-reveal-es">{word.es}</p>
              <p className="adv-note">{word.note}</p>
              <Reward key={sel.day} day={sel.day} st={st} fresh={sel.fresh} onState={setSt} />
              <div className="adv-row end"><button type="button" className="btn ghost" onClick={() => setSel(null)} data-adv-close="">Cerrar · <span lang="de">Schließen</span></button></div>
            </div>
          </div>
        )}
      </dialog>
    </main>
  );
}
