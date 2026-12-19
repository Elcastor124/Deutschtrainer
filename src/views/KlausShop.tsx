// Tienda de Klaus (/klaus): cajas que se compran con los puntos del ranking. Gastar no cambia el ranking.
// Básica (común o rara), media (épica), top (legendaria) y la Caja aleatoria, que se abre como un «star drop»: la rareza
// sube peldaño a peldaño a cada toque hasta la que ha salido, y solo entonces revienta. Es la única con Klaus míticos.
// Todo lo decide el servidor al comprar; aquí solo se anima lo que ya ha salido.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { RARITY_LABEL, klausSkin, type KlausRarity, type KlausSkinDef } from '../../shared/klaus-skins.ts';
import { RARITY_ORDER, SHOP_BOXES, revealSteps, type ShopBox, type ShopBoxId, type ShopView } from '../../shared/klaus-shop.ts';
import { KlausFigure } from '../klaus/KlausFigure.tsx';
import { Crate } from '../klaus/Crate.tsx';
import { buyShopBox, equipSkin, loadCollection, loadShop, type KlausCollection } from '../klaus/skin-client.ts';
import { CountUp } from '../components/CountUp.tsx';
import { sfx } from '../fx/sound.ts';
import { prefersReducedMotion } from '../util.ts';

/** Color del cofre de cada caja (la rareza que garantiza; la aleatoria cambia de color sin parar). */
const BOX_TIER: Record<ShopBoxId, KlausRarity> = { basic: 'rare', mid: 'epic', top: 'legendary', random: 'mythic' };
const pct = (p: number) => (p >= 0.995 ? '100 %' : p < 0.01 ? `${(p * 100).toFixed(1).replace('.', ',')} %` : `${Math.round(p * 100)} %`);
const pts = (n: number) => n.toLocaleString('es-ES');
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const SPARKS = Array.from({ length: 30 }, (_, i) => ({ a: (i * 360) / 30 + ((i * 47) % 11) - 5, d: 34 + ((i * 53) % 30), t: (i * 37) % 260, s: 5 + ((i * 29) % 7) }));
const motionOff = () => prefersReducedMotion() || document.documentElement.dataset.dtEffects === 'off';
/** Lo que se grita en cada peldaño de la Caja aleatoria. */
const SHOUT: Record<KlausRarity, string> = { common: 'Común', rare: '¡Rara!', epic: '¡Épica!', legendary: '¡LEGENDARIA!', mythic: '¡¡MÍTICA!!' };

type Phase = 'charge' | 'climb' | 'burst' | 'reveal';
/** `skin: null` + `refund`: la Caja aleatoria sacó una rareza que ya tenías completa. */
interface Run { box: ShopBox; phase: Phase; steps: KlausRarity[]; step: number; skin: KlausSkinDef | null; rarity?: KlausRarity; refund?: number }

/** `version` cambia cuando la colección cambia fuera de la tienda (p. ej. al abrir una lootbox de premio): se recarga. */
export function KlausShop({ version, onCollection, onWon }: { version: number; onCollection: (c: KlausCollection) => void; onWon: (id: string) => void }) {
  const [shop, setShop] = useState<ShopView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [arm, setArm] = useState<ShopBoxId | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const primary = useRef<HTMLButtonElement>(null);
  /** Botón que abrió el diálogo: al cerrarlo, el foco vuelve ahí (teclado y lectores de pantalla). */
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (run) { wasOpen.current = true; return; }
    if (wasOpen.current) { wasOpen.current = false; const el = opener.current; requestAnimationFrame(() => el?.focus()); }
  }, [run]);
  const armedAt = useRef(0);
  const first = useRef(true);
  // Si la colección cambia fuera de la tienda, las probabilidades y lo que queda por salir cambian: se recarga.
  useEffect(() => { if (first.current) { first.current = false; return; } if (!run) void loadShop().then(setShop).catch(() => {}); }, [version]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void loadShop().then((v) => {
      setShop(v);
      // Enlace directo a la tienda (/klaus#tienda, p. ej. desde «Mi espacio»).
      if (location.hash === '#tienda') requestAnimationFrame(() => document.getElementById('tienda')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }).catch((e: Error) => setErr(e.message));
  }, []);
  // El botón «¿Seguro?» se desarma solo a los 4 s.
  useEffect(() => { if (!arm) return; const t = setTimeout(() => setArm(null), 4000); return () => clearTimeout(t); }, [arm]);
  useEffect(() => { if (run?.phase === 'climb' || run?.phase === 'reveal') primary.current?.focus(); }, [run?.phase, run?.step]);
  useEffect(() => {
    if (!run) return;
    document.documentElement.classList.add('ks-loot-open');
    // Mientras dura, el resto de la web queda inerte: el foco y los lectores de pantalla no salen del diálogo.
    const app = document.getElementById('root'); app?.setAttribute('inert', '');
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && run.phase === 'reveal') setRun(null); };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); app?.removeAttribute('inert'); document.documentElement.classList.remove('ks-loot-open'); };
  }, [run]);

  async function buy(box: ShopBox) {
    if (run || document.documentElement.classList.contains('ks-loot-open')) return; // ya hay otra caja abriéndose
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setArm(null); setErr(null);
    const quick = motionOff();
    setRun({ box, phase: 'charge', steps: [], step: 0, skin: null });
    if (!quick) [0, 380, 700, 950].forEach((ms, i) => setTimeout(() => sfx.chestTap(Math.min(i, 3)), ms));
    try {
      const [r] = await Promise.all([buyShopBox(box.id), wait(quick ? 0 : 1100)]);
      setShop(r.shop); onCollection(r);
      const skin = r.skin ? klausSkin(r.skin) : null;
      if (box.reveal && !quick) {
        setRun({ box, phase: 'climb', steps: revealSteps(box, r.rarity), step: 0, skin, rarity: r.rarity, refund: r.refund });
        sfx.chestTap(0);
      } else await burst({ box, phase: 'burst', steps: [], step: 0, skin, rarity: r.rarity, refund: r.refund }, quick);
    } catch (e) {
      setRun(null); setErr((e as Error).message);
      // Por si se llegó a cobrar y la respuesta se perdió: tienda y colección, tal como están en el servidor.
      void loadShop().then(setShop).catch(() => {});
      void loadCollection().then((c) => { if (c) onCollection(c); });
    }
  }
  async function burst(r: Run, quick = motionOff()) {
    setRun({ ...r, phase: 'burst' });
    const rar = r.skin?.rarity ?? r.rarity;
    sfx.whoosh(); sfx.chestOpen(rar === 'mythic' ? 'black' : rar === 'legendary' ? 'gold' : rar === 'epic' ? 'silver' : 'bronze');
    await wait(quick ? 0 : 620);
    setRun({ ...r, phase: 'reveal' });
    if (r.skin && (r.skin.rarity === 'legendary' || r.skin.rarity === 'mythic')) sfx.fanfare(); else sfx.item();
  }
  /** Caja aleatoria: cada toque sube un peldaño; en el último, se abre. */
  function climb() {
    if (!run || run.phase !== 'climb') return;
    if (run.step < run.steps.length - 1) { setRun({ ...run, step: run.step + 1 }); sfx.chestTap(Math.min(run.step + 1, 3)); }
    else void burst(run);
  }
  const equip = async (id: string) => { try { onCollection(await equipSkin(id)); sfx.item(); } catch (e) { setErr((e as Error).message); } };

  if (!shop) return <section className="ks-shop" aria-label="Tienda" aria-busy="true"><p className="ks-sub">{err ?? 'Abriendo la tienda…'}</p></section>;
  const shown = run?.phase === 'climb' ? run.steps[run.step] : run?.skin?.rarity ?? run?.rarity ?? BOX_TIER[run?.box.id ?? 'basic'];
  return (
    <section className="ks-shop" id="tienda" aria-labelledby="ks-shop-t" data-klaus-shop="">
      <header className="ks-shop-head">
        <div>
          <p className="m-label"><i>Laden</i>Tienda</p>
          <h2 id="ks-shop-t">Cajas con tus puntos</h2>
          <p className="ks-sub">Gastar puntos <b>no cambia tu ranking</b>: tus puntos de la semana siguen contando. Cada caja trae un Klaus que aún no tienes.</p>
        </div>
        <div className="ks-wallet" aria-live="polite" data-shop-balance={shop.balance}>
          <small>Tus puntos</small>
          <b><CountUp value={shop.balance} /></b>
          <span>{pts(shop.earned)} ganados · {pts(shop.spent)} gastados</span>
        </div>
      </header>
      {err && <p className="err-msg" role="alert">{err}</p>}
      <ul className="ks-shop-grid">
        {SHOP_BOXES.map((b) => {
          const v = shop.boxes.find((x) => x.id === b.id) ?? { id: b.id, price: b.price, available: false, odds: { common: 0, rare: 0, epic: 0, legendary: 0, mythic: 0 }, complete: [] };
          const short = Math.max(0, b.price - shop.balance);
          const armed = arm === b.id;
          return (
            <li key={b.id} className={`ks-offer r-${BOX_TIER[b.id]}${b.reveal ? ' is-random' : ''}${!v.available ? ' is-out' : ''}`} data-shop-box={b.id}>
              <span className="ks-offer-crate" aria-hidden="true"><Crate tint /></span>
              <div className="ks-offer-text">
                <b>{b.name}</b><small lang="de">{b.de}</small>
                <p>{b.blurb}</p>
                {b.refund ? <p className="ks-shop-note">Si sale una rareza que ya tienes completa{v.complete?.length ? ` (${v.complete.map((r) => RARITY_LABEL[r].toLowerCase()).join(', ')})` : ''}, te devolvemos {pts(b.refund)} pts.</p> : null}
              </div>
              <ul className="ks-odds" aria-label="Probabilidades">
                {RARITY_ORDER.filter((r) => v.odds[r] > 0).map((r) => <li key={r} className={`r-${r}`}><span>{RARITY_LABEL[r]}</span><b>{pct(v.odds[r])}</b></li>)}
              </ul>
              <button type="button" className={`btn ${armed ? 'primary' : ''} ks-buy`} disabled={!v.available || short > 0 || !!run}
                aria-label={!v.available ? `${b.name}: ya tienes todos sus Klaus` : short > 0 ? `${b.name}: te faltan ${short} puntos` : armed ? `Confirmar: gastar ${b.price} puntos en la ${b.name.toLowerCase()}` : `Comprar la ${b.name.toLowerCase()} por ${b.price} puntos`}
                onClick={(e) => {
                  // Doble clic: el segundo no confirma (hay que pulsar «¿Seguro?» a propósito, pasado un momento).
                  if (e.detail > 1) return;
                  if (armed && performance.now() - armedAt.current > 400) void buy(b);
                  else if (!armed) { setArm(b.id); armedAt.current = performance.now(); sfx.click(); }
                }}>
                {!v.available ? 'Ya los tienes todos' : short > 0 ? <>Te faltan <b>{pts(short)}</b> pts</> : armed ? <>¿Seguro? Pagar <b>{pts(b.price)}</b></> : <><b>{pts(b.price)}</b> pts</>}
              </button>
            </li>
          );
        })}
      </ul>
      {shop.history.length > 0 && (
        <details className="ks-history">
          <summary>Tus últimas compras</summary>
          <ul>{shop.history.map((h) => { const s = h.skin ? klausSkin(h.skin) : null; return <li key={`${h.at}-${h.skin}`} className={`r-${s?.rarity ?? h.rarity ?? 'common'}`}><span>{SHOP_BOXES.find((b) => b.id === h.box)?.name}</span><b>{s ? s.label : `${RARITY_LABEL[h.rarity ?? 'common']} repetida (devuelto)`}</b><small>−{pts(h.cost)} · {new Date(h.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</small></li>; })}</ul>
        </details>
      )}

      {/* Fuera del árbol de la página (portal): las transiciones de página dejan un transform que descentraría el diálogo. */}
      {run && createPortal(
        <div className={`ks-loot ks-loot-${run.phase} r-${shown}${run.box.reveal ? ' is-drop' : ''}`} role="dialog" aria-modal="true" aria-label={`Abrir la ${run.box.name.toLowerCase()}`} data-ks-loot={run.phase}
          onClick={run.phase === 'climb' ? climb : undefined}>
          <span className="ks-loot-rays" aria-hidden="true" />
          <span className="ks-loot-ring" aria-hidden="true" key={`ring-${run.step}`} />
          <span className="ks-loot-flash" aria-hidden="true" />
          <span className="ks-loot-sparks" aria-hidden="true">{SPARKS.map((s, i) => <i key={i} style={{ '--a': `${s.a}deg`, '--d': `${s.d}vmin`, '--t': `${s.t}ms`, '--s': `${s.s}px` } as CSSProperties} />)}</span>
          {run.phase !== 'reveal' && <div className={`ks-loot-crate${run.phase === 'climb' ? ` ks-climb-${Math.min(run.step, 4)}` : ''}`} key={`crate-${run.step}`}><Crate tint /></div>}
          {run.phase === 'charge' && <p className="ks-loot-hint" role="status">Abriendo la {run.box.name.toLowerCase()}…</p>}
          {run.phase === 'climb' && (
            <div className="ks-climb" aria-live="assertive">
              <b className="ks-climb-tier" key={run.step}>{SHOUT[run.steps[run.step]]}</b>
              <ol className="ks-climb-steps" aria-hidden="true">{revealSteps(run.box, 'mythic').map((r, i) => <li key={r} className={`r-${r}${i <= run.step ? ' on' : ''}`} />)}</ol>
              <button ref={primary} type="button" className="btn primary" onClick={(e) => { e.stopPropagation(); climb(); }}>Toca</button>
            </div>
          )}
          {run.phase === 'reveal' && !run.skin && run.rarity && (
            <div className="ks-loot-prize ks-refund">
              <span className="ks-loot-tier">{RARITY_LABEL[run.rarity]} · {run.box.name}</span>
              <b className="ks-loot-name">¡Ya los tienes todos!</b>
              <p>Te ha salido {RARITY_LABEL[run.rarity].toLowerCase()} y ya tienes todos los Klaus de esa rareza. Te devolvemos</p>
              <b className="pts">+{pts(run.refund ?? 0)} pts</b>
              <div className="row ks-loot-actions"><button ref={primary} className="btn primary" onClick={() => setRun(null)}>Vale</button></div>
            </div>
          )}
          {run.phase === 'reveal' && run.skin && (
            <div className="ks-loot-prize">
              <span className="ks-loot-tier">{RARITY_LABEL[run.skin.rarity]} · {run.box.name}</span>
              <div className="ks-loot-fig"><KlausFigure reaction="correct" look={run.skin} /></div>
              <b className="ks-loot-name">{run.skin.label}</b>
              <div className="row ks-loot-actions">
                <button ref={primary} className="btn primary" onClick={() => { void equip(run.skin!.id); onWon(run.skin!.id); setRun(null); }}>Equipar</button>
                <button className="btn ghost" onClick={() => { onWon(run.skin!.id); setRun(null); }}>Guardar</button>
              </div>
            </div>
          )}
        </div>, document.body,
      )}
    </section>
  );
}
