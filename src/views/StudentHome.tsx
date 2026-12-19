// /mi — espacio personal del alumno tras iniciar sesión. Todo sale de datos reales del servidor (progreso, retos derivados
// de su actividad, repasos y clases que le asigna su profesor); los estados vacíos lo dicen sin inventar nada.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { CountUp } from '../components/CountUp.tsx';
import { GAMES, LEVEL_LABEL } from '../../shared/play.ts';
import { TOPICS } from '../../shared/rules.ts';
import { getDashboard, getAchievements, playRequest, refreshAccount, setHomeworkDone, type Dashboard } from '../play-client.ts';
import type { AchievementState } from '../../shared/play.ts';
import { KLAUS_SKINS, RARITY_LABEL } from '../../shared/klaus-skins.ts';
import { BadgeGrid } from '../components/Badges.tsx';
import { AccountSettings, ProgressDetails } from './Account.tsx';
import { equipSkin, loadCollection, loadShop, type KlausCollection } from '../klaus/skin-client.ts';
import { getMission, WeekDots, type MissionView } from './Mission.tsx';
import { KlausFigure } from '../klaus/KlausFigure.tsx';
import { useKlausSkin } from '../klaus/skin-client.ts';
import '../mission.css';

interface MissionHistory { completed: number; due: number; mastery: { topic: string; name: string; mastery: number; recurring: boolean; status: string }[]; missions: { day: string; independent: number; total: number; reinforced: string[]; recover: string[] }[] }
import { navigate, store } from '../util.ts';
import '../libre.css';
import '../account.css';
import '../student-home.css';

const go = (path: string) => (e: { preventDefault: () => void }) => { e.preventDefault(); navigate(path); };
const topicName = (t: string) => (TOPICS as Record<string, { de: string }>)[t]?.de ?? t;
const GAME_ICON: Record<string, string> = { blackcard: '♠', jenga: '▤', boxing: '◎', deck: '▧' };
const fmtDate = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

function Spark({ values }: { values: (number | null)[] }) {
  const pts = values.map((v, i) => [i, v] as const).filter(([, v]) => v !== null) as [number, number][];
  if (pts.length < 2) return <span className="sh-note">Aún pocas semanas para ver una tendencia.</span>;
  const w = 160, h = 40, max = Math.max(1, ...pts.map(([, v]) => v));
  const d = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${(i / (values.length - 1)) * w},${h - (v / max) * (h - 4) - 2}`).join(' ');
  return <svg className="sh-spark" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Puntos de las últimas semanas"><path d={d} /></svg>;
}

/** Pestañas de «Mi espacio»: un clic en tu cuenta y está todo aquí. La pestaña vive en el hash para poder enlazarla. */
export type HomeTab = 'hoy' | 'progreso' | 'logros' | 'klaus' | 'ajustes';
const TABS: { id: HomeTab; label: string; short?: string; de: string }[] = [
  { id: 'hoy', label: 'Hoy', de: 'Heute' },
  { id: 'progreso', label: 'Progreso', de: 'Fortschritt' },
  { id: 'logros', label: 'Logros', de: 'Erfolge' },
  { id: 'klaus', label: 'Klaus y skins', short: 'Klaus', de: 'Sammlung' },
  { id: 'ajustes', label: 'Ajustes', de: 'Konto' },
];
/** Hash → pestaña. Los anclajes viejos (#deberes, #notas, #misiones) caen en la pestaña que los contiene. */
export function tabOf(hash: string): HomeTab {
  const h = hash.replace(/^#/, '');
  if (h === 'misiones') return 'progreso';
  return (TABS.some((t) => t.id === h) ? h : 'hoy') as HomeTab;
}

export function StudentHome() {
  const [d, setD] = useState<Dashboard | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mission, setMission] = useState<MissionView | null>(null);
  const [hist, setHist] = useState<MissionHistory | null>(null);
  const [ach, setAch] = useState<AchievementState[] | null>(null);
  const [col, setCol] = useState<KlausCollection | null>(null);
  const [tab, setTab] = useState<HomeTab>(() => tabOf(location.hash));
  const tabsRef = useRef<HTMLDivElement>(null);
  const look = useKlausSkin();
  // navigate('/mi#logros') no cambia la ruta: se escucha el popstate para cambiar de pestaña (y llevar a #deberes / #notas).
  useEffect(() => {
    const on = () => { setTab(tabOf(location.hash)); };
    addEventListener('popstate', on); addEventListener('hashchange', on);
    return () => { removeEventListener('popstate', on); removeEventListener('hashchange', on); };
  }, []);
  const ready = !!d;
  useEffect(() => {
    if (!ready) return;
    const id = location.hash.slice(1);
    const el = id && !TABS.some((t) => t.id === id) ? document.getElementById(id) : null;
    if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [tab, ready]);
  const pick = (t: HomeTab, focus = false) => {
    if (t !== tab) history.pushState(null, '', t === 'hoy' ? '/mi' : `/mi#${t}`);
    setTab(t);
    if (focus) tabsRef.current?.querySelector<HTMLElement>(`[data-tab="${t}"]`)?.focus();
    const bar = tabsRef.current;
    if (bar && bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: 'start' });
  };
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null;
    if (n === null) return;
    e.preventDefault(); pick(TABS[(n + TABS.length) % TABS.length].id, true);
  };
  useEffect(() => {
    void refreshAccount().then((a) => {
      if (!a) { navigate('/entrar?volver=/mi'); return; }
      getDashboard().then(setD).catch((e: Error) => setError(e.message));
      getMission().then(setMission).catch(() => setMission(null));
      playRequest<MissionHistory>('/api/mission/history').then(setHist).catch(() => setHist(null));
      getAchievements().then((r) => { setAch(r.achievements); setDone(r.achievements.filter((x) => x.unlocked).length); }).catch(() => setDone(null));
      void loadCollection().then(setCol);
    });
  }, []);
  if (error) return <main className="sh"><p className="libre-err" role="alert">{error}</p></main>;
  if (!d) return <main className="sh"><div className="rk-skel" aria-busy="true" aria-label="Cargando tu espacio" /></main>;
  const s = d.summary;
  const resume = (() => { try { const v = JSON.parse(store.get('bc:practice') ?? 'null'); return v?.account ? v : null; } catch { return null; } })();
  const live = d.classes.filter((c) => c.status === 'live' && c.room);
  const weak = [...new Set([...d.reviews.flatMap((r) => r.topics), ...s.recommended])].slice(0, 6);
  // «¿Qué estudio ahora?»: una sola respuesta destacada. Práctica a medias > misión pendiente > repaso recomendado.
  const missionOpen = !!mission && !mission.completedAt;
  const lead: 'continue' | 'mission' = resume || !missionOpen ? 'continue' : 'mission';
  return (
    <main className="sh" data-student-home="">
      <header className="sh-hero" data-m="rise">
        <span className="acc-avatar" aria-hidden="true">{d.account.alias.slice(0, 1).toUpperCase()}</span>
        <div>
          <p className="m-label"><i>Mein Bereich</i>{new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>Hallo, {d.account.alias}<b className="dt-punkt">!</b></h1>
          <p className="sh-tags">
            {d.level ? <span className="sh-chip">Nivel {LEVEL_LABEL[d.level]}</span> : <a className="sh-chip dim" href="/curso" onClick={go('/curso')}>Empieza por la Lektion 1</a>}
            {d.groups.map((g) => <span key={g} className="sh-chip">{g}</span>)}
          </p>
        </div>
        {s.weekPoints === 0 && s.streak === 0 && !done ? (
          <p className="sh-stats sh-stats-empty" data-first-day>Tu primera práctica enciende la racha y suma tus primeros puntos.</p>
        ) : <dl className="sh-stats" aria-label="Tu semana">
          <div><dt>Puntos esta semana</dt><dd className="gold"><CountUp value={s.weekPoints} /></dd></div>
          <div><dt>Racha</dt><dd><CountUp value={s.streak} /><small>{s.streak === 1 ? 'día' : 'días'}</small></dd></div>
          <div><dt>Logros</dt><dd><button type="button" className="sh-stat-link" onClick={() => pick('logros')} aria-label={`Ver mis logros${done === null ? '' : ` (${done})`}`}>{done === null ? '—' : <CountUp value={done} />}</button></dd></div>
          <div><dt>Ranking</dt><dd><a className="sh-stat-link" href="/ranking" onClick={go('/ranking')} aria-label={s.rank ? `Puesto ${s.rank} en el ranking` : 'Ver el ranking'}>{s.rank ? <><small>#</small>{s.rank}</> : '—'}</a></dd></div>
        </dl>}
      </header>

      <div ref={tabsRef} className="sh-tabs" role="tablist" aria-label="Mi espacio" onKeyDown={onTabKey} data-home-tabs="">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" id={`sh-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`sh-panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1} data-tab={t.id} onClick={() => pick(t.id)}>
            {t.short ? <><span className="sh-tab-long">{t.label}</span><span className="sh-tab-short" aria-hidden="true">{t.short}</span></> : <span>{t.label}</span>}<small lang="de" aria-hidden="true">{t.de}</small>
            {t.id === 'klaus' && (col?.boxes ?? 0) > 0 && <b className="sh-tab-badge" aria-label={`${col!.boxes} ${col!.boxes === 1 ? 'caja' : 'cajas'} sin abrir`}>{col!.boxes}</b>}
          </button>
        ))}
      </div>

      {tab === 'hoy' && <div className="sh-panel" role="tabpanel" id="sh-panel-hoy" aria-labelledby="sh-tab-hoy">

      {live.length > 0 && (
        <section className="sh-live" aria-label="Clase en directo">
          <span className="sh-dot" aria-hidden="true" />
          <div><b>Tu clase «{live[0].title}» está en marcha</b><span>Código {live[0].room}</span></div>
          <a className="btn primary" href={`/p/${live[0].room}`} onClick={go(`/p/${live[0].room}`)}>Unirme ahora</a>
        </section>
      )}

      <section className={`sh-now lead-${lead}`} aria-labelledby="sh-now-t">
        <h2 id="sh-now-t" className="sr">Hoy</h2>
        <div className="sh-now-grid">
      {mission && (() => {
        const n = mission.items.filter((x) => x.final).length, all = mission.items.length;
        return (
          <section className="ms-home" aria-label="Misión de hoy" data-m="rise" style={{ '--m-i': lead === 'mission' ? 1 : 2 } as CSSProperties}>
            <div className="ms-home-fig" aria-hidden="true"><KlausFigure reaction={mission.completedAt ? 'correct' : 'idle'} look={look} /></div>
            <div><p className="dt-eyebrow">Tägliche Mission · 5 min</p><h2>{mission.completedAt ? 'Misión de hoy completada' : n ? `Misión a medias: ${n}/${all}` : 'Tu misión de hoy está lista'}</h2><p>{mission.completedAt ? 'Mañana tendrás una nueva, adaptada a lo que hayas fallado.' : `${all} ejercicios: ${mission.topics.join(' · ')}`}</p><WeekDots days={mission.weekDays} /></div>
            <a className="btn primary lg" href="/mision" onClick={go('/mision')}>{mission.completedAt ? 'Ver resumen' : n ? 'Continuar' : 'Empezar'} →</a>
          </section>
        );
      })()}

          <section className="sh-continue" aria-label="Continuar estudiando" data-m="rise" style={{ '--m-i': lead === 'continue' ? 1 : 2 } as CSSProperties}>
        <div>
          <p className="dt-eyebrow">Continuar estudiando</p>
          <h2>{resume ? 'Tienes una práctica a medias' : weak[0] ? `Hoy toca: ${topicName(weak[0])}` : 'Empieza tu primera práctica'}</h2>
          <p className="libre-note">{resume ? 'Retómala donde la dejaste.' : weak[0] ? 'Es el tema que más te conviene repasar ahora mismo.' : '10 preguntas con corrección y explicación. Tus resultados se guardan solos.'}</p>
        </div>
        <a className="btn primary lg" href="/practica" onClick={go(weak[0] && !resume ? `/practica?temas=${weak[0]}` : '/practica')}>{resume ? 'Continuar' : 'Practicar'} →</a>
      </section>

        </div>
      </section>

      {(d.homework?.length ?? 0) > 0 && (
        <section className="sh-hw" id="deberes" aria-labelledby="sh-hw-t">
          <div className="sh-hw-head"><h2 id="sh-hw-t">Deberes</h2><span className="sh-chip">{d.homework!.filter((h) => !h.done).length} pendientes</span></div>
          <ul className="sh-hw-list">{d.homework!.map((h) => (
            <li key={h.id} className={h.done ? 'is-done' : ''}>
              <label className="sh-hw-check"><input type="checkbox" checked={h.done} onChange={async (e) => { const on = e.target.checked; setD({ ...d, homework: d.homework!.map((x) => (x.id === h.id ? { ...x, done: on } : x)) }); try { const r = await setHomeworkDone(h.id, on); setD((cur) => (cur ? { ...cur, homework: r.homework } : cur)); } catch { setD((cur) => (cur ? { ...cur, homework: cur.homework!.map((x) => (x.id === h.id ? { ...x, done: !on } : x)) } : cur)); } }} /><span className="sr">Marcar «{h.title}» como hecho</span></label>
              <div><b>{h.title}</b>{h.text && <p>{h.text}</p>}<small>{h.due ? `Para el ${new Date(`${h.due}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}` : 'Sin fecha límite'}</small></div>
              {h.topics.length > 0 && <a className="btn sm" href={`/practica?temas=${h.topics.join(',')}`} onClick={go(`/practica?temas=${h.topics.join(',')}`)}>Practicar {h.topics.map(topicName).join(', ')} →</a>}
            </li>))}</ul>
        </section>
      )}

      {(d.grades?.length ?? 0) > 0 && (
        <section className="sh-grades" id="notas" aria-labelledby="sh-gr-t">
          <h2 id="sh-gr-t">Mis notas</h2>
          <ul>{d.grades!.map((g) => <li key={g.id}><span className={`sh-score ${g.score >= 5 ? 'ok' : 'ko'}`}>{String(g.score).replace('.', ',')}</span><div><b>{g.title}</b>{g.comment && <p>«{g.comment}»</p>}<small>{new Date(g.at).toLocaleDateString('es-ES')} · {g.by}</small></div></li>)}</ul>
        </section>
      )}

      <h2 className="m-label sh-sec"><i>01</i>Tu semana</h2>
      <div className="sh-grid">
        <section className="libre-card" aria-label="Temas para practicar">
          <h2>Temas que te conviene practicar</h2>
          {d.reviews.length > 0 && <p className="libre-note">Tu profesor te ha asignado repaso{d.reviews[0].note ? `: «${d.reviews[0].note}»` : '.'}</p>}
          {weak.length ? <ul className="sh-topics">{weak.map((t) => {
            const st = s.topics.find((x) => x.topic === t);
            const assigned = d.reviews.some((r) => r.topics.includes(t));
            return <li key={t}><a href={`/practica?temas=${t}`} onClick={go(`/practica?temas=${t}`)}><b>{topicName(t)}</b>{assigned && <small className="sh-chip gold">del profe</small>}<span>{st ? `${Math.round(st.accuracy * 100)} % · ${st.attempts} intentos` : 'Sin intentos aún'}</span><i aria-hidden="true">→</i></a></li>;
          })}</ul> : <p className="sh-empty">Cuando practiques, aquí aparecerán los temas en los que más fallas.</p>}
        </section>

        <section className="libre-card" aria-label="Retos semanales">
          <h2>Retos de la semana</h2>
          <ul className="sh-challenges">{d.challenges.map((c) => (
            <li key={c.id} className={c.done ? 'done' : ''}>
              <span>{c.done ? '✓ ' : ''}{c.title}</span>
              <span className="sh-bar" role="progressbar" aria-valuemin={0} aria-valuemax={c.goal} aria-valuenow={c.value}><i style={{ width: `${(c.value / c.goal) * 100}%` }} /></span>
              <small>{c.value}/{c.goal}</small>
            </li>))}</ul>
          <p className="libre-note">Se reinician el lunes. Cuentan respuestas y actividades, no el tiempo conectado.</p>
        </section>

        <section className="libre-card sh-invite" aria-label="Invita a un amigo" data-home-invite>
          <h2>Invita a un amigo</h2>
          <p className="sh-note">Cuando tu amigo cree su cuenta con tu enlace y haga su primera práctica, <b className="gold">los dos ganáis 7 días de Plus</b>.</p>
          <div className="libre-row"><a className="btn sm primary" href="/invitar" onClick={go('/invitar')}>Conseguir mi enlace</a></div>
        </section>

        <section className="libre-card" aria-label="Mis clases">
          <h2>Mis clases</h2>
          {d.classes.length ? <ul className="sh-classes">{d.classes.map((c) => (
            <li key={c.id}><b>{c.title}</b><span>{fmtDate(c.date)} · {c.topics.map(topicName).join(', ') || 'temas variados'}</span>{c.status === 'live' && c.room ? <a className="btn sm primary" href={`/p/${c.room}`} onClick={go(`/p/${c.room}`)}>Unirme</a> : <small className="sh-chip">Planificada</small>}</li>
          ))}</ul> : <p className="sh-empty">No tienes clases programadas. Si tu profesor te da un código, entra desde <a href="/jugar" onClick={go('/jugar')}>Unirse a una clase</a>.</p>}
        </section>

      </div>
      <section aria-label="Juegos" className="sh-block sh-play">
        <h2 className="m-label"><i>02</i>Jugar</h2>
        <div className="sh-games">
          {GAMES.map((g) => g.available
            ? <a key={g.id} className="sh-game" href={`/libre?juego=${g.id}`} onClick={go(`/libre?juego=${g.id}`)}><i aria-hidden="true">{GAME_ICON[g.id]}</i><b>{g.name}</b><span>{g.modes.includes('private') ? 'Solo o con amigos' : 'Solo'}</span></a>
            : <div key={g.id} className="sh-game off" aria-disabled="true"><i aria-hidden="true">{GAME_ICON[g.id]}</i><b>{g.name}</b><span>Próximamente</span></div>)}
        </div>
      </section>
      </div>}

      {tab === 'progreso' && <div className="sh-panel" role="tabpanel" id="sh-panel-progreso" aria-labelledby="sh-tab-progreso">
        <div className="sh-grid">
          <section className="libre-card" aria-label="Puntos por semana">
            <h2>Tu progreso</h2>
            <p className="sh-note">Puntos por semana</p>
            <Spark values={s.history.map((h) => h.points)} />
            {s.advice.length > 0 && <div className="acc-advice"><b>Para tu próximo repaso</b><ul className="libre-list">{s.advice.map((a) => <li key={a}>{a}</li>)}</ul></div>}
            <div className="libre-row"><a className="btn sm" href="/ranking" onClick={go('/ranking')}>Ver el ranking</a><a className="btn sm primary" href="/practica" onClick={go(weak[0] ? `/practica?temas=${weak[0]}` : '/practica')}>Practicar lo que fallo →</a></div>
          </section>
        <section className="libre-card" aria-label="Actividades recientes">
          <h2>Actividades recientes</h2>
          {s.activities.length ? <ul className="sh-acts">{s.activities.slice(0, 6).map((a) => (
            <li key={a.at}><i aria-hidden="true">{GAME_ICON[a.game] ?? '·'}</i><b>{(a.game as string) === 'lesen' ? 'Leseverstehen' : GAMES.find((g) => g.id === a.game)?.name ?? a.game}</b><span>{a.level ?? 'mixto'}</span><span className="sh-score">{a.correct}/{a.total}</span><small>{new Date(a.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</small></li>
          ))}</ul> : <p className="sh-empty">Todavía no has completado ninguna actividad. Una práctica de 8 preguntas o más cuenta como la primera.</p>}
        </section>
          <div className="sh-wide"><ProgressDetails p={{ ...s, advice: [] }} /></div>
      {hist && (hist.completed > 0 || hist.mastery.length > 0) && (
        <section className="sh-grades sh-wide" id="misiones" aria-labelledby="sh-ms-t">
          <h2 id="sh-ms-t">Mis misiones y lo que Klaus recuerda</h2>
          <p className="libre-note">{hist.completed} misión(es) completada(s) · {hist.due} pregunta(s) pendientes de repaso espaciado.</p>
          {hist.mastery.length > 0 && <ul className="ms-mastery">{hist.mastery.slice(0, 10).map((t) => <li key={t.topic}><span>{t.name}{t.recurring ? ' · error recurrente' : ''}</span><span className="ms-bar"><i style={{ width: `${Math.round(t.mastery * 100)}%` }} /></span><span className={`st ${t.status === 'fuerte' ? 'fuerte' : t.status === 'a reforzar' ? 'reforzar' : ''}`}>{t.status}</span></li>)}</ul>}
          {hist.missions.length > 0 && <ul>{hist.missions.slice(0, 5).map((x) => <li key={x.day}><span className="sh-score ok">{x.independent}/{x.total}</span><div><b>{new Date(`${x.day}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })}</b><p>{x.reinforced.length ? `Reforzado: ${x.reinforced.join(', ')}` : 'Sin aciertos independientes'}{x.recover.length ? ` · A recuperar: ${x.recover.join(', ')}` : ''}</p></div></li>)}</ul>}
        </section>
      )}

        </div>
      </div>}

      {tab === 'logros' && <div className="sh-panel" role="tabpanel" id="sh-panel-logros" aria-labelledby="sh-tab-logros">
        {ach ? <BadgeGrid list={ach} /> : <div className="rk-skel" aria-busy="true" aria-label="Cargando tus logros" />}
      </div>}

      {tab === 'klaus' && <div className="sh-panel" role="tabpanel" id="sh-panel-klaus" aria-labelledby="sh-tab-klaus">
        <KlausCard col={col} look={look} onCol={setCol} />
      </div>}

      {tab === 'ajustes' && <div className="sh-panel" role="tabpanel" id="sh-panel-ajustes" aria-labelledby="sh-tab-ajustes">
        <AccountSettings account={d.account} onChange={(a) => setD({ ...d, account: a })} />
      </div>}
    </main>
  );
}

/** Tu Klaus: la skin que lleva puesta, cuántas tienes y las cajas por abrir. La apertura sigue en /klaus. */
function KlausCard({ col, look, onCol }: { col: KlausCollection | null; look: ReturnType<typeof useKlausSkin>; onCol: (c: KlausCollection) => void }) {
  const boxes = col?.boxes ?? 0;
  const owned = col?.owned.length ?? 0;
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [points, setPoints] = useState<number | null>(null);
  useEffect(() => { void loadShop().then((v) => setPoints(v.balance)).catch(() => setPoints(null)); }, []);
  const mine = KLAUS_SKINS.filter((k) => col?.owned.includes(k.id));
  const wear = async (id: string) => {
    setBusy(id); setErr(null);
    try { onCol(await equipSkin(id)); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  return (
    <section className="sh-klaus" aria-label="Tu Klaus" data-home-klaus="">
      <div className="sh-klaus-fig" aria-hidden="true"><KlausFigure reaction={boxes ? 'waving' : 'idle'} look={look} /></div>
      <div className="sh-klaus-text">
        <p className="dt-eyebrow">Deine Sammlung</p>
        <h2>{look.emoji ? `${look.emoji} ` : ''}Klaus {look.label}</h2>
        <p className="sh-tags"><span className="sh-chip gold">{RARITY_LABEL[look.rarity]}</span><span className="sh-chip">{owned}/{KLAUS_SKINS.length} skins</span>{col?.gold ? <span className="sh-chip gold">{col.gold} {col.gold === 1 ? 'caja dorada' : 'cajas doradas'}</span> : null}</p>
        <p className="sh-note">{boxes ? `Tienes ${boxes} ${boxes === 1 ? 'caja' : 'cajas'} sin abrir. Cada una trae un Klaus que aún no tienes.` : 'Compra cajas en la tienda con tus puntos (gastarlos no cambia tu ranking) o gánalas quedando 1.º en el ranking semanal y en los eventos. El Klaus que equipes te acompaña en toda la web.'}</p>
        {mine.length > 1 && (
          <div className="sh-skins" role="group" aria-label="Ponerle a Klaus una de tus skins">
            {mine.map((k) => (
              <button key={k.id} type="button" className="sh-skin" aria-pressed={k.id === col?.equipped} disabled={busy !== null} onClick={() => void wear(k.id)} style={{ '--sk': k.accent } as CSSProperties}>
                <i aria-hidden="true">{k.emoji || '🐾'}</i><span>{k.label}</span>
              </button>
            ))}
          </div>
        )}
        {err && <p className="libre-err" role="alert">{err}</p>}
        <div className="libre-row">
          <a className="btn primary lg" href="/klaus" onClick={go('/klaus')}>{boxes ? 'Abrir mis cajas' : 'Ver mi colección'} →</a>
          <a className="btn ghost" href="/klaus#tienda" onClick={go('/klaus#tienda')} data-home-shop="">Tienda{points !== null ? ` · ${points.toLocaleString('es-ES')} pts` : ''}</a>
        </div>
      </div>
    </section>
  );
}
