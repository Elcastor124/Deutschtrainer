// La libreta durante un examen («cualquier examen», también el simulacro que el alumno empieza solo).
// Mientras `running`: avisa al servidor (que abre las libretas de examen de esta cuenta y cierra las de estudio) y muestra el
// librito en la esquina. Al terminar o salir de la página, primero envía lo pendiente de la libreta y luego avisa del fin con la
// ficha (token) de su inicio: un aviso rezagado de otra pestaña o de un efecto anterior no termina una sesión más nueva.
// Si la pestaña se cierra a mitad (pagehide), avisa en el acto con keepalive; si el alumno se va sin más, la sesión caduca sola.
// La libreta (three.js incluido) se descarga aparte, solo cuando hace falta.
import { Suspense, lazy, useEffect, useState } from 'react';
import { studentSession } from '../util.ts';
import { finishExam, startExam } from './api.ts';
import { flushExamNotes } from './exam-bus.ts';

const NotebookDock = lazy(() => import('./NotebookDock.tsx').then((m) => ({ default: m.NotebookDock })));
/** Lo escucha la libreta abierta: el examen empezó o terminó y cambian las libretas que se pueden usar. */
export const EXAM_EVENT = 'dt:exam';

export function useExamNotebook(examId: string, running: boolean): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!running || !studentSession()) return;
    let live = true;
    // Ficha del inicio en curso: `token` cuando ya se conoce; `started` la da siempre (null = no hubo sesión).
    let token: string | null = null;
    let ended: string | null = null; // ficha cuyo fin ya se avisó (pagehide + limpieza no avisan dos veces)
    const begin = () => {
      token = null;
      // Sin conexión o sin sesión: el examen sigue igual, solo sin libreta (y sin aviso de fin que mandar).
      return startExam(examId).then((r) => { token = r.exam.token; return token; }, () => null);
    };
    let started = begin();
    void started.then((t) => { if (!live || !t) return; setReady(true); dispatchEvent(new CustomEvent(EXAM_EVENT, { detail: { active: true, examId } })); });
    const end = (t: string | null) => { if (!t || t === ended) return; ended = t; finishExam(t); };
    // Cerrar la pestaña o irse a otra web a mitad del examen: aviso en el acto, sin esperar a la cola (la libreta envía lo
    // suyo al ocultarse la página y el servidor da un minuto de prórroga a las escrituras en las libretas de examen).
    const onHide = () => { if (token) end(token); else void started.then(end); };
    // Volver con «atrás» a la página guardada en caché (bfcache): el examen sigue, así que se vuelve a empezar (ficha nueva).
    const onShow = (e: PageTransitionEvent) => { if (e.persisted && live) started = begin(); };
    addEventListener('pagehide', onHide); addEventListener('pageshow', onShow);
    return () => {
      live = false; setReady(false);
      removeEventListener('pagehide', onHide); removeEventListener('pageshow', onShow);
      // Primero lo pendiente de la libreta abierta; después el aviso de fin, con la ficha de este inicio (aunque aún no hubiera llegado).
      const flushed = flushExamNotes();
      dispatchEvent(new CustomEvent(EXAM_EVENT, { detail: { active: false, examId } }));
      const last = started;
      void flushed.then(() => last).then(end);
    };
  }, [examId, running]);
  return ready;
}

/** El librito de examen en la esquina mientras dura el examen (solo con cuenta de alumno). */
export function ExamNotebook({ examId, running, back }: { examId: string; running: boolean; back: string }) {
  const ready = useExamNotebook(examId, running);
  if (!ready) return null;
  return <Suspense fallback={null}><NotebookDock loginHref={`/entrar?volver=${encodeURIComponent(back)}`} /></Suspense>;
}
