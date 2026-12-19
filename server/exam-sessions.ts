// Sesiones de examen por cuenta: deciden cuándo se abren las libretas de examen (y se bloquean las de estudio).
// «Cualquier examen» cuenta, también el simulacro que el alumno empieza solo: el cliente avisa al empezar y al terminar,
// y la sesión caduca sola (duración del examen + cortesía) si el alumno se va sin terminar. Vive en memoria: tras un
// reinicio del servidor el examen sigue, pero las libretas de examen vuelven a pedir que se reabra el examen.
//
// FICHA (token): cada `start` devuelve una ficha aleatoria nueva y solo un `finish` con la ficha vigente termina la sesión.
// Así un aviso de fin rezagado (otra pestaña, el doble efecto de React StrictMode, un keepalive que llega tarde) no
// termina una sesión más nueva. Reanudar el mismo examen conserva la hora de inicio pero cambia la ficha: la vale la del
// último cliente que lo empezó.
//
// PRÓRROGA DE GUARDADO: al terminar con la ficha buena, durante FINISH_GRACE_MS las libretas de examen de esa cuenta
// siguen admitiendo ESCRITURAS (no lecturas), para que el último guardado de la cola (con su espera de 1,5 s, o el que sale
// al cerrar la página) no se pierda con un 403. Un `start` nuevo borra la prórroga y empieza una sesión normal.
import { randomBytes } from 'node:crypto';
import { EXAM_RULES, isExamId } from '../shared/notebooks.ts';
import type { ExamGate } from './notebooks.ts';

const GRACE_MS = 15 * 60_000;
/** Tras terminar, cuánto tiempo siguen aceptándose escrituras en las libretas de examen. */
export const FINISH_GRACE_MS = 60_000;

export interface ExamState { examId: string; allowPaste: boolean; startedAt: number; until: number; token: string }

export class ExamSessions implements ExamGate {
  #now: () => number;
  #live = new Map<string, ExamState>();
  /** Cuenta → hasta cuándo dura la prórroga de guardado tras terminar. */
  #grace = new Map<string, number>();
  constructor({ now = Date.now }: { now?: () => number } = {}) { this.#now = now; }

  active(accountId: string): { examId: string; allowPaste: boolean } | null {
    const s = this.state(accountId);
    return s ? { examId: s.examId, allowPaste: s.allowPaste } : null;
  }
  state(accountId: string): ExamState | null {
    const s = this.#live.get(accountId);
    if (!s) return null;
    if (this.#now() > s.until) { this.#live.delete(accountId); return null; }
    return s;
  }
  /** ¿Sigue la prórroga de guardado tras terminar? (solo escrituras en las libretas de examen) */
  lingering(accountId: string): boolean {
    const until = this.#grace.get(accountId);
    if (until === undefined) return false;
    if (this.#now() > until) { this.#grace.delete(accountId); return false; }
    return true;
  }
  /** Empieza (o reanuda) un examen. Reanudar el mismo examen conserva la hora de inicio: recargar no alarga el plazo.
   *  La ficha cambia siempre: la del último cliente es la única que lo termina. */
  start(accountId: string, examId: string): ExamState {
    if (!isExamId(examId)) throw new Error('examen desconocido');
    const cur = this.state(accountId), t = this.#now(), rule = EXAM_RULES[examId];
    const startedAt = cur && cur.examId === examId ? cur.startedAt : t;
    const s: ExamState = {
      examId, allowPaste: rule.allowPaste, startedAt, until: startedAt + rule.minutes * 60_000 + GRACE_MS, token: randomBytes(16).toString('hex'),
    };
    this.#live.set(accountId, s);
    this.#grace.delete(accountId);
    return s;
  }
  /** Termina la sesión SOLO si la ficha es la vigente (si no, no hace nada y devuelve false). Abre la prórroga de guardado. */
  finish(accountId: string, token: string): boolean {
    const s = this.state(accountId);
    if (!s || typeof token !== 'string' || s.token !== token) return false;
    this.#live.delete(accountId);
    this.#grace.set(accountId, this.#now() + FINISH_GRACE_MS);
    return true;
  }
  forget(accountId: string) { this.#live.delete(accountId); this.#grace.delete(accountId); }
  sweep() {
    const t = this.#now();
    for (const [id, s] of this.#live) if (t > s.until) this.#live.delete(id);
    for (const [id, until] of this.#grace) if (t > until) this.#grace.delete(id);
  }
}
