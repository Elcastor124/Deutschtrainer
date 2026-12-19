// /examenes (y /road-to-b1) — Exámenes de práctica: un bloque por simulacro. Se hacen solos, sin sala;
// el modo de clase con profesor sigue disponible para cada uno. Un examen en dos partes (Hören + Lesen) lleva `steps`:
// cada parte tiene su propia práctica y su propia sala, en el orden en que se hacen. Un paso sin sala (Schreiben, que se hace en
// Schreibt mit Klaus y lo corrige Klaus) no lleva enlace «En clase con profesor»; `note` explica lo que hace falta para ese paso.
import { navigate } from '../util.ts';
import '../road-solo.css';

type ExamStep = { label: string; href: string; room?: string; note?: string };
type Exam = { n: number; level: string; title: string; href: string; room: string; parts: string[]; min: number; ready: boolean; meta: string; steps?: ExamStep[] };
export const EXAMS: Exam[] = [
  { n: 1, level: 'A1 / A2', title: 'Die erste Prüfung', href: '/examenes/a1-a2', room: '/road-to-b1/level-1', parts: ['Lesen 30', 'Hören 10', 'Diktat 10'], min: 105, ready: true, meta: '' },
  { n: 2, level: 'A1+ / A2', title: 'Hörverstehen 001', href: '/examenes/horen-001?modo=practica', room: '/examenes/horen-001', parts: ['Hören 30', '5 Teile', 'Jeder Text 2×'], min: 60, ready: true, meta: '60 min · 30 puntos · nota sobre 20 · estilo DSD I' },
  { n: 3, level: 'A1 / A2', title: 'Leseverstehen — Alltag und Kommunikation', href: '/examenes/lesen-001?modo=practica', room: '/examenes/lesen-001', parts: ['Lesen 25', '5 Teile', '25 Aufgaben'], min: 45, ready: true, meta: '45 min · 25 puntos · corrección al terminar' },
  { n: 4, level: 'A2', title: 'Prüfung A2 — Arbeit, Geld und Einkaufen', href: '/examenes/horen-002?modo=practica', room: '/examenes/horen-002', parts: ['Hören 30', 'Lesen 25', '10 Teile'], min: 105, ready: true, meta: '1 h 45 min · 55 puntos · primero Hören (60 min), después Lesen (45 min)',
    steps: [
      { label: 'Teil 1 · Hörverstehen · 60 min', href: '/examenes/horen-002?modo=practica', room: '/examenes/horen-002' },
      { label: 'Teil 2 · Leseverstehen · 45 min', href: '/examenes/lesen-002?modo=practica', room: '/examenes/lesen-002' },
    ] },
  { n: 5, level: 'A2', title: 'Prüfung A2 — Reisen, Wohnen und Gesundheit', href: '/examenes/horen-003?modo=practica', room: '/examenes/horen-003', parts: ['Hören 30', 'Lesen 25', '10 Teile'], min: 105, ready: true, meta: '1 h 45 min · 55 puntos · un paso más difícil que la 4 · primero Hören (60 min), después Lesen (45 min)',
    steps: [
      { label: 'Teil 1 · Hörverstehen · 60 min', href: '/examenes/horen-003?modo=practica', room: '/examenes/horen-003' },
      { label: 'Teil 2 · Leseverstehen · 45 min', href: '/examenes/lesen-003?modo=practica', room: '/examenes/lesen-003' },
    ] },
  { n: 6, level: 'A2', title: 'Prüfung A2 — Freizeit, Essen und Feste', href: '/examenes/horen-004?modo=practica', room: '/examenes/horen-004', parts: ['Hören 30', 'Schreiben 2', '15 Hörtexte < 1 min'], min: 105, ready: true, meta: '1 h 45 min · primero Hören (60 min: 15 audios cortos, ninguno llega al minuto), después Schreiben (45 min: un mensaje y un correo cortos que corrige Klaus)',
    steps: [
      { label: 'Teil 1 · Hörverstehen · 60 min · 15 kurze Texte', href: '/examenes/horen-004?modo=practica', room: '/examenes/horen-004' },
      { label: 'Teil 2 · Schreiben · 45 min · Nachricht + E-Mail', href: '/escribir?tarea=a2-p004-nachricht', note: 'En Schreibt mit Klaus: hace falta entrar con tu cuenta y tener Plus.' },
    ] },
  { n: 7, level: 'B1', title: 'Próximamente', href: '', room: '', parts: ['Lesen', 'Hören', 'Schreiben', 'Sprechen'], min: 0, ready: false, meta: '' },
];
const go = (path: string) => (e: { preventDefault: () => void }) => { e.preventDefault(); navigate(path); };

export function ExamHub() {
  return (
    <main className="dt-page rs-page">
      <header className="rs-head">
        <div>
          <p className="dt-eyebrow">Exámenes · Prüfungen</p>
          <h1>Exámenes de práctica<b className="dt-punkt">.</b></h1>
          <p className="rs-lead">Simulacros completos para hacer a tu ritmo, sin sala. Corrige lo que lleves cuando quieras y termina para ver tu nota.</p>
        </div>
      </header>
      <ol className="ex-grid">
        {EXAMS.map((x) => (
          <li key={x.n} className={`ex-block${x.ready ? '' : ' is-soon'}`}>
            <span className="ex-n dotnum" aria-hidden="true">{x.n}</span>
            <span className="ex-arrow" aria-hidden="true">→</span>
            <div className="ex-body">
              <p className="ex-level dotnum">{x.level}</p>
              <h2>{x.title}</h2>
              <ul className="ex-parts">{x.parts.map((p) => <li key={p}>{p}</li>)}</ul>
              {x.ready ? <>
                <p className="ex-meta">{x.meta || `${x.min} min orientativos · 50 puntos · nota sobre 10`}</p>
                {x.steps ? <ol className="ex-steps">{x.steps.map((s, i) => (
                  <li key={s.href} data-exam-step={i + 1}>
                    <p className="ex-step-label">{s.label}</p>
                    <div className="ex-actions">
                      <a className={`dt-btn ${i === 0 ? 'dt-btn-primary' : 'dt-btn-ghost'}`} href={s.href} onClick={go(s.href)}><span className="dt-btn-label">{i === 0 ? 'Empezar →' : 'Seguir →'}</span></a>
                      {s.room && <a className="dt-link" href={s.room} onClick={go(s.room)}>En clase con profesor</a>}
                    </div>
                    {s.note && <p className="ex-meta">{s.note}</p>}
                  </li>
                ))}</ol> : <div className="ex-actions">
                  <a className="dt-btn dt-btn-primary" href={x.href} onClick={go(x.href)}><span className="dt-btn-label">Empezar el simulacro →</span></a>
                  <a className="dt-link" href={x.room} onClick={go(x.room)}>En clase con profesor</a>
                </div>}
              </> : <p className="ex-meta">En preparación</p>}
            </div>
          </li>
        ))}
      </ol>
    </main>
  );
}
