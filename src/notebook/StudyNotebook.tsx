// La libreta de estudio en la web: el librito de la esquina en las páginas de estudio, para alumnos con cuenta.
// Fuera quedan los exámenes (llevan su libreta de examen), los juegos, el área del profesor y las vistas previas.
// Vive por encima de las rutas: al cambiar de página dentro de las de estudio, el libro sigue ahí (abierto o cerrado).
// La libreta (y three.js) se descarga aparte, solo cuando aparece.
import { Suspense, lazy, useEffect, useState } from 'react';
import { studentSession } from '../util.ts';

const NotebookDock = lazy(() => import('./NotebookDock.tsx').then((m) => ({ default: m.NotebookDock })));

/** Páginas de estudio donde se ve la libreta. */
export const STUDY_ROUTES: readonly RegExp[] = [
  /^\/$/, /^\/curso\/?$/, /^\/tema\//, /^\/biblioteca\/?$/, /^\/teoria\//, /^\/unterricht\/?$/,
  /^\/practi[cz]a\/?$/, /^\/mision\/?$/, /^\/hablar\/?$/, /^\/escribir\/?$/, /^\/mi\/?$/,
];
export const studyRoute = (path: string) => STUDY_ROUTES.some((r) => r.test(path));

export function StudyNotebook({ path }: { path: string }) {
  const [signed, setSigned] = useState(() => !!studentSession());
  useEffect(() => {
    const on = () => setSigned(!!studentSession());
    addEventListener('dt:account', on); addEventListener('storage', on);
    return () => { removeEventListener('dt:account', on); removeEventListener('storage', on); };
  }, []);
  if (!signed || !studyRoute(path)) return null;
  return <Suspense fallback={null}><NotebookDock loginHref={`/entrar?volver=${encodeURIComponent(path)}`} /></Suspense>;
}
