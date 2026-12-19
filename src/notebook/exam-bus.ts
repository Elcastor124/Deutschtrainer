// Enlace mínimo entre el examen (ExamNotebook.tsx) y la libreta abierta (NotebookPanel.tsx), que se carga aparte.
// Antes de avisar del fin del examen hay que enviar lo pendiente de la cola de guardado: si el aviso llegara antes que el
// último guardado, el servidor ya habría cerrado las libretas de examen. La libreta registra aquí su «enviar ya» mientras
// está montada; al desmontarse deja apuntado su último envío para que el examen también lo espere.

type Flush = () => Promise<unknown> | undefined;
let hook: Flush | null = null;
const pending = new Set<Promise<unknown>>();

/** La libreta registra su «enviar ya». Devuelve la función para quitarlo (solo lo quita si sigue siendo el suyo). */
export function setExamFlush(fn: Flush): () => void {
  hook = fn;
  return () => { if (hook === fn) hook = null; };
}
/** Un envío en marcha que el fin del examen debe esperar (p. ej. el de la libreta al desmontarse). */
export function trackExamFlush(p: Promise<unknown>) {
  const q = p.catch(() => {}).finally(() => pending.delete(q));
  pending.add(q);
}
/** Envía lo pendiente de la libreta abierta y espera a lo que ya estaba en marcha. Nunca falla; como mucho espera `maxMs`. */
export function flushExamNotes(maxMs = 8000): Promise<void> {
  let now: Promise<unknown> | undefined;
  try { now = hook?.(); } catch { now = undefined; }
  const all = Promise.allSettled([now, ...pending]).then(() => {});
  return Promise.race([all, new Promise<void>((ok) => { setTimeout(ok, maxMs); })]);
}
