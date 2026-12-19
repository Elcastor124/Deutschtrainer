// Peticiones de lectura y de estructura de las libretas (los guardados de páginas van por la cola: sync.ts).
import type { NotebookKind } from '../../shared/notebooks.ts';
import type { ServerPage } from './sync.ts';

export interface PageMeta { id: string; rev: number; bytes: number; at: number }
export interface OpenNotebook { slot: number; kind: NotebookKind; locked: false; title: string; rev: number; pages: PageMeta[]; bytes: number; at: number }
export interface LockedNotebook { slot: number; kind: NotebookKind; locked: true; reason: 'exam-only' | 'exam-running' }
export type NotebookInfo = OpenNotebook | LockedNotebook;
export interface NotebookList {
  owner: string; maxPages: number; page: { w: number; h: number };
  limits: { page: number; notebook: number; account: number }; usage: number;
  exam: { active: boolean; allowPaste: boolean };
  notebooks: NotebookInfo[];
}

export class ApiError extends Error {
  status: number; code?: string;
  constructor(status: number, message: string, code?: string) { super(message); this.status = status; this.code = code; }
}
function session(): Record<string, string> {
  try { const s = localStorage.getItem('dt:student-session'); return s ? { 'X-Student-Session': s } : {}; } catch { return {}; }
}
async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST', cache: 'no-store', credentials: 'same-origin',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...session() },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch { throw new ApiError(0, 'Sin conexión. Lo que escribas se guardará en cuanto vuelva.'); }
  const data = await res.json().catch(() => ({})) as { error?: string; code?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'No se pudo completar la acción.', data.code);
  return data as T;
}

export const listNotebooks = () => call<NotebookList>('/api/notebooks');
export const getPage = (slot: number, id: string) => call<ServerPage>(`/api/notebooks/${slot}/page/${id}`);
export const deletePage = (slot: number, id: string) => call<{ notebook: OpenNotebook }>(`/api/notebooks/${slot}/page/${id}/delete`, {});
export const setTitle = (slot: number, title: string) => call<{ notebook: OpenNotebook }>(`/api/notebooks/${slot}/title`, { title });
export const clearNotebook = (slot: number) => call<{ notebook: OpenNotebook }>(`/api/notebooks/${slot}/clear`, {});
export const deleteNotebook = (slot: number) => call<{ notebook: OpenNotebook }>(`/api/notebooks/${slot}/delete`, {});

/** Id de página nuevo: «p» + 9 minúsculas/cifras (lo genera el cliente para poder crear páginas sin conexión). */
export function newPageId(): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789', r = new Uint8Array(9);
  crypto.getRandomValues(r);
  return `p${[...r].map((b) => abc[b % 36]).join('')}`;
}

/** Examen: empezar o reanudar (abre las libretas de examen de esta cuenta mientras dure). Devuelve la ficha (`token`) con la
 *  que hay que avisar del fin: cada inicio da una nueva y solo la última termina la sesión. */
export const startExam = (examId: string) => call<{ exam: { active: true; examId: string; allowPaste: boolean; until: number; token: string } }>('/api/notebooks/exam/start', { examId });
/** Terminar el examen con la ficha de `startExam` (una ficha vieja no termina nada). `keepalive`: sale aunque la página
 *  se esté cerrando o cambiando. */
export function finishExam(token: string) {
  try {
    void fetch('/api/notebooks/exam/finish', { method: 'POST', keepalive: true, cache: 'no-store', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...session() }, body: JSON.stringify({ token }) }).catch(() => {});
  } catch { /* sin conexión: la sesión caduca sola en el servidor */ }
}
