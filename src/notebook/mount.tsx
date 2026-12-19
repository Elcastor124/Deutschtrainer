// Montar la libreta fuera de la app de React (p. ej. sobre una presentación HTML antigua, fase C): el librito de la esquina y, al
// abrirlo, la libreta encima. Crea su propia raíz.
import { createRoot } from 'react-dom/client';
import { NotebookDock, type NotebookDockProps } from './NotebookDock.tsx';

export function mountNotebook(el: HTMLElement, props: NotebookDockProps = {}) {
  const root = createRoot(el);
  root.render(<NotebookDock {...props} />);
  return { unmount: () => root.unmount() };
}
