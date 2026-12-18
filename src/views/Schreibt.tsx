// /escribir — Schreibt mit Klaus. Escribes tu texto, Klaus lo revisa y las correcciones aparecen en un panel lateral (nunca tapan el texto).
// El servidor decide cuota, valida la salida del modelo y calcula las posiciones; aquí solo se muestra y se edita.
// /escribir?tarea=<id> abre directamente esa tarea guiada (los exámenes de /examenes enlazan así su parte de Schreiben).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORY_LABEL, KIND_LABEL, type AiLevel, type WritingCorrection } from '../../shared/klaus-ai.ts';
import type { WritingExam, WritingTask } from '../../shared/klaus-content.ts';
import { deleteDraft, klausStatus, newRequestId, quotaLeft, resolveCorrection, reviewWriting, saveDraft, writingDrafts, writingTasks, type DraftView, type DraftReviewView, type KlausStatus } from '../klaus-ai-client.ts';
import { studentSession } from '../util.ts';
import { KlausFigure } from '../klaus/KlausFigure.tsx';
import { KlausGate, PLUS_GATE } from '../klaus/KlausGate.tsx';
import { useKlausSkin } from '../klaus/skin-client.ts';
import '../klaus-writing.css';

const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const when = (ms: number) => new Date(ms).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Texto del alumno con los fragmentos señalados. Los rangos vienen del servidor y se comprueban contra el texto de la revisión. */
function Marked({ text, items, resolved, active, onPick }: { text: string; items: WritingCorrection[]; resolved: Set<string>; active: string | null; onPick: (id: string) => void }) {
  const parts: React.ReactNode[] = []; let at = 0;
  for (const c of items) {
    if (c.start < at || text.slice(c.start, c.end) !== c.original) continue; // defensa: rango incoherente → no se marca
    if (c.start > at) parts.push(text.slice(at, c.start));
    parts.push(<mark key={c.id} className={`kw-mark k-${c.kind}${resolved.has(c.id) ? ' done' : ''}${active === c.id ? ' on' : ''}`} onClick={() => onPick(c.id)} data-correction={c.id}>{c.original}</mark>);
    at = c.end;
  }
  parts.push(text.slice(at));
  return <p className="kw-marked" lang="de">{parts}</p>;
}

/** Arranques para la escritura libre: solo ponen la primera frase; el resto es del alumno. */
const FREE_IDEAS = [
  { title: 'Mein Wochenende', de: 'Am Wochenende habe ich' }, { title: 'Mein Traumurlaub', de: 'Mein Traumurlaub ist in' },
  { title: 'Ein Brief an einen Freund', de: 'Lieber Max, wie geht es dir?' }, { title: 'Mein Lieblingsessen', de: 'Mein Lieblingsessen ist' },
];

/** Comprobaciones automáticas de las tareas de examen: saludo al principio y despedida al final. */
const OPENS = /^\s*(hallo|hi|hey|liebe|lieber|liebes|sehr geehrte[rs]?|guten (tag|morgen|abend))\b/i;
const CLOSES = /(grüße|gruß|bis bald|bis dann|bis morgen|bis samstag|tschüss|ciao|dein|deine)[\s,.!]*(\p{L}[\p{L}-]*)?[\s.!]*$/iu; // + el nombre, si lo hay
const entryTask = () => { const v = new URLSearchParams(location.search).get('tarea'); return v && /^[\w-]{1,40}$/.test(v) ? v : null; };

/** Tarea de examen: situación, los tres puntos, la estructura con frases para empezar y lo que hace falta para que el texto sea bueno. */
function ExamTask({ task, exam, siblings, text, wc, klausDone, onPick }: { task: WritingTask; exam: WritingExam; siblings: WritingTask[]; text: string; wc: number; klausDone: boolean; onPick: (id: string) => void }) {
  const auto = (a: WritingExam['criteria'][number]['auto']) => a === 'words' ? wc >= task.minWords && wc <= task.maxWords
    : a === 'open-close' ? OPENS.test(text) && CLOSES.test(text) : a === 'klaus' ? klausDone : null;
  return (
    <aside className="kw-task kw-exam" aria-label="Tarea del examen" data-exam-task={task.id}>
      <div className="kw-exam-top">
        <span>{exam.label}</span>
        {siblings.length > 1 && <nav className="kw-exam-nav" aria-label="Aufgaben">{siblings.map((t) => (
          <button key={t.id} type="button" className={t.id === task.id ? 'is-on' : ''} aria-current={t.id === task.id ? 'step' : undefined} onClick={() => { if (t.id !== task.id) onPick(t.id); }}>
            Aufgabe {t.exam!.step} <small>≈ {t.exam!.minutes} min</small></button>))}</nav>}
      </div>
      <p className="kw-exam-sit" lang="de">{exam.situation}</p>
      <p className="kw-dim">{task.prompt} <b>{task.minWords}–{task.maxWords} palabras.</b></p>
      <div className="kw-exam-grid">
        <section><h3>Schreib zu diesen drei Punkten</h3><ol className="kw-exam-points" lang="de">{task.points.map((p) => <li key={p}>{p}</li>)}</ol></section>
        <section><h3>Aufbau · así se construye</h3><ol className="kw-exam-struct">{exam.structure.map((s) => <li key={s.part + s.de}><b>{s.part}</b><span lang="de">{s.de}</span></li>)}</ol></section>
      </div>
      <section><h3>Un texto bueno…</h3><ul className="kw-exam-check">{exam.criteria.map((c) => { const ok = auto(c.auto); return (
        <li key={c.es} className={ok === null ? '' : ok ? 'ok' : 'todo'} data-check={c.auto ?? 'tú'}><span aria-hidden="true">{ok === null ? '·' : ok ? '✓' : '○'}</span>{c.es}{ok !== null && <small>{ok ? ' cumplido' : ' se comprueba solo'}</small>}</li>); })}</ul></section>
    </aside>
  );
}

export function Schreibt() {
  const loggedIn = !!studentSession();
  const look = useKlausSkin();
  const [status, setStatus] = useState<KlausStatus | null>(null);
  const [tasks, setTasks] = useState<WritingTask[]>([]);
  const [drafts, setDrafts] = useState<DraftView[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [level, setLevel] = useState<AiLevel>('A1');
  const [taskId, setTaskId] = useState<string | null>(null);
  const [review, setReview] = useState<DraftReviewView | null>(null);
  const [localReview, setLocalReview] = useState<DraftReviewView['review'] | null>(null);
  const [resolved, setResolved] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<string | null>(null);
  const [guided, setGuided] = useState(false);
  const [mode, setMode] = useState<'libre' | 'tarea'>('libre');
  const [shown, setShown] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'review' | 'save' | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [entry] = useState(entryTask); // ?tarea=… con la que se abrió la página (se aplica cuando llegan las tareas)
  const applied = useRef(false);

  const refresh = useCallback(async () => {
    const s = await klausStatus(); setStatus(s);
    if (s.plan !== 'plus') return; // sin Plus el servidor no abre Schreibt: se enseña la pantalla de Plus
    const [t, d] = await Promise.all([writingTasks(), writingDrafts()]);
    setTasks(t.tasks); setDrafts(d.drafts);
  }, []);
  useEffect(() => { if (loggedIn) refresh().catch((e: Error) => setMsg({ kind: 'err', text: e.message })); }, [loggedIn, refresh]);
  useEffect(() => () => abort.current?.abort(), []);
  // Aviso al salir con cambios sin guardar.
  useEffect(() => {
    if (!dirty) return;
    const on = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    addEventListener('beforeunload', on); return () => removeEventListener('beforeunload', on);
  }, [dirty]);

  const task = tasks.find((t) => t.id === taskId) ?? null;
  const wc = words(text);
  const left = quotaLeft(status, 'text');
  const shownReview = localReview;
  const corrections = shownReview?.corrections ?? [];
  const open = corrections.filter((c) => !resolved.has(c.id));
  const stale = !!review && review.textSnapshot !== text;
  const taskTasks = useMemo(() => tasks.filter((t) => t.level === level), [tasks, level]);
  // «Tarea guiada» elegida antes de que lleguen las tareas: en cuanto cargan, se elige la primera del nivel.
  useEffect(() => { if (mode === 'tarea' && !taskId && taskTasks[0]) setTaskId(taskTasks[0].id); }, [mode, taskId, taskTasks]);

  const load = (d: DraftView) => {
    setDraftId(d.id); setTitle(d.title); setText(d.text); setLevel(d.level); setTaskId(d.taskId); setMode(d.taskId ? 'tarea' : 'libre'); setDirty(false); setMsg(null);
    const last = d.reviews[d.reviews.length - 1] ?? null;
    setReview(last); setLocalReview(last?.review ?? null); setResolved(new Set(last?.resolved ?? [])); setActive(null); setShown(new Set());
  };
  const fresh = () => { setDraftId(null); setTitle(''); setText(''); setTaskId(null); setMode('libre'); setReview(null); setLocalReview(null); setResolved(new Set()); setActive(null); setDirty(false); setMsg(null); };
  /** Abre una tarea guiada: su último borrador si ya hay uno, si no una hoja en blanco con la tarea elegida. */
  const openTask = (id: string, list: DraftView[] = drafts) => {
    const t = tasks.find((x) => x.id === id); if (!t) return;
    const d = list.find((x) => x.taskId === id);
    if (d) load(d); else { fresh(); setMode('tarea'); setLevel(t.level); setTaskId(t.id); }
    history.replaceState(null, '', `/escribir?tarea=${id}`);
  };
  // Enlace desde /examenes: en cuanto cargan tareas y borradores, se abre la tarea pedida.
  useEffect(() => { if (applied.current || !entry || !tasks.length) return; applied.current = true; openTask(entry, drafts); });
  /** Cambiar de Aufgabe dentro del examen: guarda antes el texto si hay cambios. */
  const switchTask = async (id: string) => { if (dirty && text.trim() && !(await save())) return; openTask(id); };

  const save = async (): Promise<string | null> => {
    setBusy('save');
    try {
      const { draft } = await saveDraft({ id: draftId ?? undefined, title: title.trim() || task?.title || 'Sin título', text, level, taskId });
      setDraftId(draft.id); setTitle(draft.title); setDirty(false); setMsg({ kind: 'ok', text: 'Borrador guardado.' });
      setDrafts((cur) => [draft, ...cur.filter((x) => x.id !== draft.id)]);
      return draft.id;
    } catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); return null; } finally { setBusy(null); }
  };

  const requestReview = async () => {
    if (!text.trim() || busy) return;
    setMsg(null);
    // El mismo texto+nivel reutiliza el requestId: si la red falla y reintentas, no se cobra dos veces.
    const key = `${level}\n${text}`;
    if (attempt.current?.key !== key) attempt.current = { key, id: newRequestId() };
    const id = await save(); if (!id) return;
    setBusy('review'); abort.current?.abort(); abort.current = new AbortController();
    try {
      const r = await reviewWriting({ text, level, draftId: id, requestId: attempt.current.id }, abort.current.signal);
      attempt.current = null;
      setLocalReview(r.review); setResolved(new Set()); setActive(null); setShown(new Set());
      setReview({ id: r.reviewId ?? 'local', at: Date.now(), review: r.review, resolved: [], textSnapshot: text });
      setStatus(await klausStatus());
      setDrafts((await writingDrafts()).drafts);
    } catch (e) { if ((e as Error).name !== 'AbortError') setMsg({ kind: 'err', text: (e as Error).message }); } finally { setBusy(null); }
  };

  const done = async (c: WritingCorrection) => {
    setResolved((s) => new Set(s).add(c.id));
    if (draftId && review && review.id !== 'local') resolveCorrection(draftId, review.id, c.id).catch(() => {});
  };
  const apply = (c: WritingCorrection) => {
    // Solo si el fragmento sigue en el texto actual (el alumno pudo editar tras la revisión).
    const i = text.indexOf(c.original);
    if (i < 0) { setMsg({ kind: 'err', text: 'Ese fragmento ya no está en tu texto; puede que ya lo hayas cambiado.' }); return; }
    setText(text.slice(0, i) + c.suggestion + text.slice(i + c.original.length)); setDirty(true); void done(c);
  };
  const remove = async () => {
    if (!draftId || !confirm('¿Borrar este borrador y sus revisiones?')) return;
    try { await deleteDraft(draftId); setDrafts((d) => d.filter((x) => x.id !== draftId)); fresh(); } catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); }
  };

  if (!loggedIn) return (
    <main className="dt-page kw-page">
      <header className="kw-head"><p className="dt-eyebrow">Schreibt mit Klaus</p><h1>Escribir<b className="dt-punkt">.</b></h1></header>
      <KlausGate kind="escribir" className="kw-gate" back={entry ? `/escribir?tarea=${entry}` : '/escribir'} look={look}
        title="Entra para que Klaus revise tus textos."
        lead="Correos, presentaciones y textos de examen. Klaus señala los errores en tu texto, te da una pista y, si la pides, la solución. Tu texto nunca se cambia solo."
        perks={[['5 tareas guiadas', 'Presentarte, tu familia, un correo, las vacaciones…'], ['Pista antes que solución', 'Modo guiado para pensar primero.'], ['Borradores guardados', 'Retoma donde lo dejaste, en cualquier dispositivo.']]} />
    </main>
  );

  if (!status) return (
    <main className="dt-page kw-page" aria-busy="true">
      <header className="kw-head"><p className="dt-eyebrow">Schreibt mit Klaus</p><h1>Escribir<b className="dt-punkt">.</b></h1></header>
      {msg ? <p className="kw-msg err" role="alert">{msg.text}</p> : <p className="kw-loading">Cargando…</p>}
    </main>
  );
  if (status.plan !== 'plus') return (
    <main className="dt-page kw-page">
      <header className="kw-head"><p className="dt-eyebrow">Schreibt mit Klaus</p><h1>Escribir<b className="dt-punkt">.</b></h1></header>
      <KlausGate kind="escribir" className="kw-gate" back={entry ? `/escribir?tarea=${entry}` : '/escribir'} look={look} plus {...PLUS_GATE}
        perks={[['Escritura libre y tareas guiadas', 'Correos, presentaciones, textos de examen.'], ['Pista antes que solución', 'Modo guiado para pensar primero.'], ['Borradores guardados', 'Retoma donde lo dejaste.']]} />
    </main>
  );

  return (
    <main className="dt-page kw-page" aria-busy={busy === 'review'}>
      <header className="kw-head">
        <p className="dt-eyebrow">Schreibt mit Klaus · escritura guiada</p>
        <h1>Escribir<b className="dt-punkt">.</b></h1>
        <p className="kw-lead">Escribe en alemán. Klaus te señala lo que puede mejorar, te explica por qué y tú decides qué cambiar.</p>
        {status && <p className="kw-plan" role="status">
          <span className={`kw-chip ${status.plan}`}>{status.plan === 'plus' ? 'Plus' : 'Free'}</span>
          {status.providers.llm.real ? <span>{left} revisión(es) con IA hoy de {status.quota.text.limit}</span> : <span>Revisiones sin límite</span>}
          {!status.providers.llm.real && <span className="kw-chip mock" title={status.providers.llm.note ?? ''}>Modo básico sin IA</span>}
        </p>}
      </header>

      <div className="kw-grid">
        <section className="kw-card kw-edit" aria-label="Tu texto">
          <div className="kw-row kw-controls">
            <div className="kw-mode" role="radiogroup" aria-label="Modo de escritura" data-writing-mode={mode}>
              {([['libre', 'Escritura libre', 'Tu tema, sin límite'], ['tarea', 'Tarea guiada', 'Con puntos y palabras']] as const).map(([id, label, sub]) => (
                <button key={id} type="button" role="radio" aria-checked={mode === id} className={mode === id ? 'is-on' : ''}
                  onClick={() => { setMode(id); setTaskId(id === 'tarea' ? taskId ?? taskTasks[0]?.id ?? null : null); setDirty(true); }}><b>{label}</b><small>{sub}</small></button>
              ))}
            </div>
            <label>Nivel <select value={level} onChange={(e) => { const lv = e.target.value as AiLevel; setLevel(lv); setTaskId(mode === 'tarea' ? tasks.find((t) => t.level === lv)?.id ?? null : null); setDirty(true); }}><option>A1</option><option>A2</option></select></label>
            {mode === 'tarea' && <label>Tarea <select value={taskId ?? ''} onChange={(e) => { setTaskId(e.target.value || null); setDirty(true); }}>
              {taskTasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>}
            <label className="kw-grow">Título <input value={title} maxLength={80} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} placeholder={task?.title ?? 'Sin título'} /></label>
          </div>
          {mode === 'libre' && !text.trim() && <div className="kw-ideas" aria-label="Ideas para empezar">
            <span className="kw-dim">¿Sin idea? Empieza por:</span>
            {FREE_IDEAS.map((i) => <button key={i.de} type="button" className="kw-idea" lang="de" onClick={() => { setText(`${i.de} `); if (!title.trim()) setTitle(i.title); setDirty(true); area.current?.focus(); }}>{i.de}…</button>)}
          </div>}
          {task && task.exam && <ExamTask task={task} exam={task.exam} text={text} wc={wc} onPick={(id) => { void switchTask(id); }}
            siblings={tasks.filter((t) => t.exam?.exam === task.exam!.exam).sort((a, b) => a.exam!.step - b.exam!.step)}
            klausDone={!!shownReview && !stale && !corrections.some((c) => c.kind === 'error' && !resolved.has(c.id))} />}
          {task && !task.exam && <aside className="kw-task"><b>{task.title}.</b> {task.prompt} <span className="kw-dim">({task.minWords}–{task.maxWords} palabras)</span>
            <ul>{task.points.map((p) => <li key={p}>{p}</li>)}</ul></aside>}
          <label className="sr" htmlFor="kw-text">Tu texto en alemán</label>
          <textarea id="kw-text" ref={area} lang="de" value={text} maxLength={4000} rows={12} spellCheck={false} placeholder="Schreib hier deinen Text…" onChange={(e) => { setText(e.target.value); setDirty(true); }} />
          <div className="kw-row kw-foot">
            <span className={`kw-count${task && (wc < task.minWords || wc > task.maxWords) ? ' off' : ''}`}>{wc} palabra(s){task ? ` · objetivo ${task.minWords}–${task.maxWords}` : ''}</span>
            <span className="kw-grow" />
            <button type="button" className="btn" onClick={() => void save()} disabled={!!busy || (!text.trim() && !title.trim())}>{busy === 'save' ? 'Guardando…' : dirty ? 'Guardar borrador' : 'Guardado'}</button>
            <button type="button" className="btn primary" onClick={() => void requestReview()} disabled={!!busy || !text.trim()}>{busy === 'review' ? 'Klaus está leyendo…' : left === 0 ? 'Revisar (modo práctica)' : 'Revisar con Klaus'}</button>
          </div>
          {left === 0 && <p className="kw-note" role="status">Has usado las revisiones con IA de hoy. Puedes seguir revisando en modo práctica (corrección básica por reglas); mañana vuelve la IA.</p>}
          {msg && <p className={`kw-msg ${msg.kind}`} role={msg.kind === 'err' ? 'alert' : 'status'}>{msg.text}</p>}
        </section>

        <aside className="kw-card kw-side" aria-label="Correcciones de Klaus" aria-live="polite">
          <div className="kw-side-head"><div className="kw-mini"><KlausFigure reaction={busy === 'review' ? 'thinking' : shownReview && !shownReview.corrections.length ? 'correct' : 'idle'} look={look} still={!busy} /></div>
            <div><h2>Correcciones</h2>
              {shownReview ? <p className="kw-dim">{open.length ? `${open.length} por revisar` : 'Todo revisado'}{shownReview.dropped ? ` · ${shownReview.dropped} sugerencia(s) descartada(s) por no ser fiables` : ''}</p> : <p className="kw-dim">Aún no has pedido ninguna revisión.</p>}</div></div>
          {shownReview && <>
            {stale && <p className="kw-note">Has editado el texto después de esta revisión; pide otra para actualizarla.</p>}
            <p className="kw-summary">{shownReview.summary}</p>
            {shownReview.source === 'mock' && <p className="kw-note">Revisión básica con reglas fijas, no con IA: solo detecta errores muy típicos.</p>}
            <label className="kw-switch"><input type="checkbox" checked={guided} onChange={(e) => setGuided(e.target.checked)} /> Modo guiado: pistas antes que soluciones</label>
            {review && <Marked text={review.textSnapshot} items={corrections} resolved={resolved} active={active} onPick={(id) => setActive(id)} />}
            <ol className="kw-list">
              {corrections.map((c) => (
                <li key={c.id} className={`k-${c.kind}${resolved.has(c.id) ? ' done' : ''}${active === c.id ? ' on' : ''}`} onClick={() => setActive(c.id)}>
                  <div className="kw-tags"><span className={`kw-chip k-${c.kind}`}>{KIND_LABEL[c.kind]}</span><span className="kw-chip">{CATEGORY_LABEL[c.category]}</span></div>
                  <p className="kw-orig" lang="de"><del>{c.original}</del>{(!guided || shown.has(c.id)) && <> → <ins>{c.suggestion}</ins></>}</p>
                  {guided && !shown.has(c.id) ? <p>{c.hint}</p> : <p>{c.explanation}</p>}
                  {c.rule && (!guided || shown.has(c.id)) && <p className="kw-rule">📘 {c.rule}</p>}
                  <div className="kw-row">
                    {guided && !shown.has(c.id) && <button type="button" className="btn sm" onClick={() => setShown((s) => new Set(s).add(c.id))}>Ver la solución</button>}
                    {(!guided || shown.has(c.id)) && !resolved.has(c.id) && <button type="button" className="btn sm primary" onClick={() => apply(c)}>Aplicar</button>}
                    {!resolved.has(c.id) ? <button type="button" className="btn sm" onClick={() => void done(c)}>{c.kind === 'style' ? 'Descartar' : 'Mantener mi versión'}</button> : <span className="kw-dim">✓ revisada</span>}
                  </div>
                </li>
              ))}
            </ol>
          </>}
        </aside>
      </div>

      <section className="kw-card kw-drafts" aria-label="Tus borradores">
        <div className="kw-row"><h2>Tus borradores</h2><span className="kw-grow" />
          <button type="button" className="btn sm" onClick={fresh}>Nuevo texto</button>{draftId && <button type="button" className="btn sm" onClick={() => void remove()}>Borrar este</button>}</div>
        {drafts.length === 0 ? <p className="kw-dim">Cuando guardes un texto aparecerá aquí.</p> :
          <ul className="kw-draft-list">{drafts.map((d) => <li key={d.id}><button type="button" className={d.id === draftId ? 'on' : ''} onClick={() => load(d)}>
            <b>{d.title}</b><span className="kw-dim">{d.level} · {words(d.text)} palabras · {d.reviews.length} revisión(es) · {when(d.updatedAt)}</span></button></li>)}</ul>}
      </section>
    </main>
  );
}
