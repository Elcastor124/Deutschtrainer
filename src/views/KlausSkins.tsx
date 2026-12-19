// /klaus — Colección de skins de Klaus: apertura de lootbox a pantalla completa, escaparate y colección por rareza.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { GOLD_RARITY_WEIGHT, KLAUS_SKINS, RARITY_LABEL, klausSkin, rarityOdds, type KlausRarity, type KlausSkinDef } from '../../shared/klaus-skins.ts';
import { KlausFigure } from '../klaus/KlausFigure.tsx';
import { Crate } from '../klaus/Crate.tsx';
import { KlausShop } from './KlausShop.tsx';
import type { KlausReaction } from '../klaus/events.ts';
import { equipSkin, loadCollection, openLootbox, type KlausCollection } from '../klaus/skin-client.ts';
import { sfx } from '../fx/sound.ts';
import { navigate, prefersReducedMotion, studentSession } from '../util.ts';
import '../klaus-skins.css';

const ORDER = { mythic: 0, legendary: 1, epic: 2, rare: 3, common: 4 } as const;
/** Probabilidad legible: «14 %», «0,1 %», «<0,1 %». */
const odd = (p: number) => (p <= 0 ? '0 %' : p < 0.001 ? '<0,1 %' : p < 0.01 ? `${(p * 100).toFixed(1).replace('.', ',')} %` : `${Math.round(p * 100)} %`);
/** Apertura: la caja se carga (tiembla cada vez más), revienta con un destello del color de la rareza y sale el Klaus. */
type Phase = 'idle' | 'charge' | 'burst' | 'reveal';
type Filter = 'all' | 'mine' | 'todo';
const FILTERS: [Filter, string][] = [['all', 'Todas'], ['mine', 'Mías'], ['todo', 'Por conseguir']];
const POSES: [KlausReaction, string][] = [['idle', 'Tranquilo'], ['waving', 'Saluda'], ['thinking', 'Piensa'], ['correct', 'Celebra'], ['streak5', 'En racha']];
const SPARKS = Array.from({ length: 30 }, (_, i) => ({ a: (i * 360) / 30 + ((i * 47) % 11) - 5, d: 34 + ((i * 53) % 30), t: (i * 37) % 260, s: 5 + ((i * 29) % 7) }));
const motionOff = () => prefersReducedMotion() || document.documentElement.dataset.dtEffects === 'off';
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const chestTier = (r: KlausRarity) => (r === 'mythic' ? 'black' : r === 'legendary' ? 'gold' : r === 'epic' ? 'silver' : 'bronze');

export function KlausSkins() {
  const [c, setC] = useState<KlausCollection | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [won, setWon] = useState<KlausSkinDef | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [pose, setPose] = useState<KlausReaction>('idle');
  const [hot, setHot] = useState<string | null>(null);
  /** La caja que se está abriendo es dorada (se sabe antes de pedirla: las doradas van primero). */
  const [goldRun, setGoldRun] = useState(false);
  const run = useRef(0);
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => { void loadCollection().then(setC); }, []);
  useEffect(() => { if (phase === 'reveal') primary.current?.focus(); }, [phase]);
  useEffect(() => {
    if (phase === 'idle') return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && phase === 'reveal') setPhase('idle'); };
    addEventListener('keydown', key); document.documentElement.classList.add('ks-loot-open');
    return () => { removeEventListener('keydown', key); document.documentElement.classList.remove('ks-loot-open'); };
  }, [phase]);

  if (!studentSession()) {
    return <div className="ks-page"><h1>Tus Klaus</h1>
      <p className="ks-sub">Entra con tu cuenta para ver tu colección de Klaus.</p>
      <div className="row"><a className="btn primary" href="/entrar?volver=/klaus" onClick={(e) => { e.preventDefault(); navigate('/entrar?volver=/klaus'); }}>Iniciar sesión</a></div></div>;
  }
  if (!c) return <div className="ks-page"><p role="status">Cargando tu colección…</p></div>;

  const open = async () => {
    if (document.documentElement.classList.contains('ks-loot-open')) return; // ya hay otra caja abriéndose (la tienda)
    const id = ++run.current; const quick = motionOff();
    setErr(null); setWon(null); setGoldRun((c.gold ?? 0) > 0); setPhase('charge');
    if (!quick) [0, 430, 790, 1080, 1300, 1470].forEach((ms, i) => setTimeout(() => { if (run.current === id) sfx.chestTap(Math.min(i, 3)); }, ms));
    try {
      const [r] = await Promise.all([openLootbox(), wait(quick ? 0 : 1650)]);
      if (run.current !== id) return;
      const skin = r.skin ? klausSkin(r.skin) : null;
      setC(r); setWon(skin); setGoldRun(!!r.fromGold); setPhase('burst');
      sfx.whoosh(); sfx.chestOpen(chestTier(skin?.rarity ?? 'common'));
      await wait(quick ? 0 : 620);
      if (run.current !== id) return;
      setPhase('reveal');
      if (skin && (skin.rarity === 'legendary' || skin.rarity === 'mythic')) sfx.fanfare(); else sfx.item();
    } catch (e) { if (run.current === id) { setErr((e as Error).message); setPhase('idle'); } }
  };
  const equip = async (id: string) => { try { setC(await equipSkin(id)); setFocusId(id); sfx.item(); } catch (e) { setErr((e as Error).message); } };
  const owned = new Set(c.owned);
  const eq = klausSkin(c.equipped);
  const sel = focusId && owned.has(focusId) ? klausSkin(focusId) : eq;
  const show = (s: KlausSkinDef) => filter === 'all' || (filter === 'mine') === owned.has(s.id);
  const tiers = (Object.keys(ORDER) as (keyof typeof ORDER)[]).map((r) => ({ r, all: KLAUS_SKINS.filter((s) => s.rarity === r) })).map((t) => ({ ...t, skins: t.all.filter(show) }));
  const pct = Math.round((c.owned.length / KLAUS_SKINS.length) * 100);
  const pick = (id: string) => { setFocusId(id); setPose('idle'); sfx.click(); };
  const gold = c.gold ?? 0;
  // Probabilidad real de cada rareza en tu próxima caja (cambia según los Klaus que ya tienes).
  const odds = rarityOdds(c.owned), goldOdds = rarityOdds(c.owned, GOLD_RARITY_WEIGHT);

  return (
    <div className="ks-page">
      <header className="ks-top" data-m="rise">
        <div className="ks-intro">
          <p className="m-label"><i>Sammlung</i>Tus Klaus</p>
          <h1>Colección<b className="dt-punkt">.</b></h1>
          <p className="ks-sub">Cada caja trae un Klaus que aún no tienes. Cómpralas en la <a href="#tienda" onClick={(e) => { e.preventDefault(); document.getElementById('tienda')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>tienda</a> con tus puntos, o gana una quedando <b>1.º en el ranking semanal</b> y en los eventos. Los míticos solo salen en la Caja aleatoria. El que equipes te acompaña en toda la web.</p>
          <div className="ks-meter" role="img" aria-label={`Tienes ${c.owned.length} de ${KLAUS_SKINS.length}`}>
            <span className="ks-meter-n"><b>{c.owned.length}</b>/{KLAUS_SKINS.length}</span>
            <span className="ks-meter-bar"><i style={{ width: `${Math.max(pct, 2)}%` }} /></span>
          </div>
        </div>
        {/* Escaparate: la skin elegida, grande y animada, con sus gestos para probarla. */}
        <section className={`ks-stage r-${sel.rarity}`} aria-label={`Klaus ${sel.label}`}>
          <span className="ks-stage-rays" aria-hidden="true" />
          <div className="ks-stage-fig"><KlausFigure key={sel.id} reaction={pose} look={sel} /></div>
          <div className="ks-poses" role="group" aria-label="Probar un gesto">
            {POSES.map(([p, label]) => <button key={p} type="button" className="ks-chip" aria-pressed={pose === p} onClick={() => { setPose(p); sfx.click(); }}>{label}</button>)}
          </div>
          <div className="ks-stage-cap">
            <span className="ks-tier">{RARITY_LABEL[sel.rarity]}</span>
            <b>{sel.label}</b>
            {sel.id === c.equipped
              ? <span className="ks-on-tag">Equipado</span>
              : <button className="btn primary sm" onClick={() => void equip(sel.id)}>Equipar</button>}
          </div>
        </section>
        <div className={`ks-box${c.boxes > 0 ? ' has' : ''}${gold > 0 ? ' gold' : ''}`} data-ks-gold={gold}>
          <span className="ks-box-crate"><Crate gold={gold > 0} />{c.boxes > 0 && <span className="ks-box-n" aria-hidden="true">{c.boxes}</span>}</span>
          <b>{c.boxes} lootbox{c.boxes === 1 ? '' : 'es'}{gold > 0 && <span className="ks-box-gold">{gold === c.boxes ? (gold === 1 ? 'dorada' : 'todas doradas') : `${gold} dorada${gold === 1 ? '' : 's'}`}</span>}</b>
          <button className="btn primary" disabled={c.boxes < 1 || phase !== 'idle'} onClick={() => void open()}>{gold > 0 ? 'Abrir caja dorada' : 'Abrir lootbox'}</button>
          {c.boxes < 1 && <small>Gana el ranking semanal o un evento para conseguir una.</small>}
          {gold > 0 && <small>Las doradas del Adventskalender se abren primero y traen muchos más Klaus épicos y legendarios (los míticos, solo en la Caja aleatoria).</small>}
        </div>
      </header>
      {err && <p className="err-msg" role="alert">{err}</p>}
      {(c.converted ?? 0) > 0 && <p className="ks-note" role="status" data-ks-converted="">Ya tenías todos los Klaus que podían salir de {c.converted === 1 ? 'tu lootbox' : `tus ${c.converted} lootboxes`} (solo te faltan los míticos): {c.converted === 1 ? 'se ha cambiado' : 'se han cambiado'} por <b>{c.convertedPoints} puntos</b> de la tienda.</p>}

      <KlausShop version={c.owned.length + c.boxes} onCollection={(r) => setC({ owned: r.owned, equipped: r.equipped, boxes: r.boxes, gold: r.gold })} onWon={(id) => setFocusId(id)} />

      <div className="ks-filters" role="group" aria-label="Filtrar la colección">
        {FILTERS.map(([f, label]) => <button key={f} type="button" className="ks-chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>{label}<small>{f === 'all' ? KLAUS_SKINS.length : f === 'mine' ? c.owned.length : KLAUS_SKINS.length - c.owned.length}</small></button>)}
      </div>
      {tiers.map(({ r, all, skins }) => {
        if (!skins.length) return null;
        const have = all.filter((s) => owned.has(s.id)).length;
        return (
          <section key={r} className={`ks-tier-sec r-${r}`} aria-labelledby={`ks-t-${r}`}>
            <h2 id={`ks-t-${r}`} className="ks-tier-h"><span>{RARITY_LABEL[r]}</span><em>{r === 'mythic' ? 'solo en la Caja aleatoria de la tienda' : `${odd(odds[r])} por lootbox de premio`}{gold > 0 && r !== 'mythic' && <b className="ks-gold-odds"> · {odd(goldOdds[r])} en dorada</b>}</em><small>{have}/{all.length}</small></h2>
            <ul className="ks-grid">
              {skins.map((s, i) => {
                const has = owned.has(s.id); const on = c.equipped === s.id; const isSel = sel.id === s.id;
                return <li key={s.id} className={`ks-card r-${s.rarity}${has ? '' : ' locked'}${on ? ' on' : ''}${isSel ? ' sel' : ''}`} style={{ '--i': Math.min(i, 14) } as CSSProperties}>
                  {has
                    ? <button type="button" className="ks-pick" aria-pressed={isSel} aria-label={`Ver ${s.label}${on ? ' (equipado)' : ''}`} onClick={() => pick(s.id)}
                      onPointerEnter={() => setHot(s.id)} onPointerLeave={() => setHot((h) => (h === s.id ? null : h))} onFocus={() => setHot(s.id)} onBlur={() => setHot((h) => (h === s.id ? null : h))}>
                      {/* Lienzo fijo; solo cobra vida la ficha bajo el cursor o el foco. */}
                      <span className="ks-fig"><KlausFigure look={s} still={hot !== s.id} /></span>
                      <b>{s.label}</b>{on && <span className="ks-dot" aria-hidden="true" />}
                    </button>
                    : <div className="ks-pick" aria-label={s.exclusive ? 'Skin exclusiva del Adventskalender, sin desbloquear' : `${RARITY_LABEL[s.rarity]} sin desbloquear`} data-ks-exclusive={s.exclusive ? '' : undefined}>
                      <span className="ks-fig"><span className="ks-lock" aria-hidden="true" style={{ '--a': s.accent } as CSSProperties} /></span>
                      <b>{s.exclusive ? 'Adviento' : '???'}</b>
                    </div>}
                </li>;
              })}
            </ul>
          </section>
        );
      })}

      {phase !== 'idle' && createPortal(
        <div className={`ks-loot ks-loot-${phase} r-${won?.rarity ?? 'none'}${goldRun ? ' is-gold' : ''}`} role="dialog" aria-modal="true" aria-label={goldRun ? 'Abrir caja dorada' : 'Abrir lootbox'} data-ks-loot={phase}>
          <span className="ks-loot-rays" aria-hidden="true" />
          <span className="ks-loot-ring" aria-hidden="true" />
          <span className="ks-loot-flash" aria-hidden="true" />
          <span className="ks-loot-sparks" aria-hidden="true">{SPARKS.map((s, i) => <i key={i} style={{ '--a': `${s.a}deg`, '--d': `${s.d}vmin`, '--t': `${s.t}ms`, '--s': `${s.s}px` } as CSSProperties} />)}</span>
          {phase !== 'reveal' && <div className="ks-loot-crate"><Crate gold={goldRun} /></div>}
          {phase === 'charge' && <p className="ks-loot-hint" role="status">{goldRun ? 'Abriendo la caja dorada…' : 'Abriendo…'}</p>}
          {phase === 'reveal' && (won ? (
            <div className="ks-loot-prize">
              <span className="ks-loot-tier">{RARITY_LABEL[won.rarity]}{goldRun ? ' · caja dorada' : ''}</span>
              <div className="ks-loot-fig"><KlausFigure reaction="correct" look={won} /></div>
              <b className="ks-loot-name">{won.label}</b>
              <div className="row ks-loot-actions">
                <button ref={primary} className="btn primary" onClick={() => { void equip(won.id); setPhase('idle'); }}>Equipar</button>
                {c.boxes > 0 && <button className="btn" onClick={() => void open()}>{gold > 0 ? `Abrir otra dorada (${gold})` : `Abrir otra (${c.boxes})`}</button>}
                <button className="btn ghost" onClick={() => { setFocusId(won.id); setPhase('idle'); }}>Guardar</button>
              </div>
            </div>
          ) : (
            <div className="ks-loot-prize">
              <b className="ks-loot-name">Ya las tienes todas</b>
              <p className="ks-sub">No queda ningún Klaus por salir de las cajas.</p>
              <div className="row ks-loot-actions"><button ref={primary} className="btn primary" onClick={() => setPhase('idle')}>Cerrar</button></div>
            </div>
          ))}
        </div>, document.body,
      )}
    </div>
  );
}
