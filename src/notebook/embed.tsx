// Libreta de estudio fuera de la app de React: la inyecta el servidor (y Vite en desarrollo) en las presentaciones HTML de
// /presentaciones/, que no se pueden editar (tienen huella y un test las vigila). Solo aparece con sesión de alumno; el profesor
// que proyecta una presentación no la ve. La parte pesada (editor y three.js) se descarga al abrir el libro.

function start() {
  try { if (!localStorage.getItem('dt:student-session')) return; } catch { return; }
  if (document.getElementById('dt-notebook')) return;
  const el = document.createElement('div');
  el.id = 'dt-notebook';
  document.body.appendChild(el);
  // Import dinámico a propósito: así Vite carga también el CSS de la libreta (en un punto de entrada solo JS, un import
  // estático no lo trae).
  void import('./mount.tsx').then(({ mountNotebook }) => mountNotebook(el, { loginHref: `/entrar?volver=${encodeURIComponent(location.pathname)}` }));
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, { once: true }); else start();
