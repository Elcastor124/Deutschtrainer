// Menú de la cuenta en la barra: un clic en tu alias y tienes a mano tu espacio, progreso, logros, Klaus y ajustes.
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { signOut } from '../play-client.ts';
import { navigate } from '../util.ts';

const ITEMS: { hash: string; label: string; hint: string; icon: string }[] = [
  { hash: '', label: 'Mi espacio', hint: 'Lo que toca hoy', icon: 'M3 10.5 10 4l7 6.5V17h-4.5v-4h-5v4H3z' },
  { hash: '#progreso', label: 'Progreso', hint: 'Temas y errores', icon: 'M3 16h14M5 13l3.5-4 3 2.5L16 5' },
  { hash: '#logros', label: 'Logros', hint: 'Tus medallas', icon: 'M10 12.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM7 11.5 6 17l4-2 4 2-1-5.5' },
  { hash: '#klaus', label: 'Klaus y skins', hint: 'Colección, cajas y tienda', icon: 'M4 8h12v9H4zM3 5h14v3H3zM10 5v12' },
  { hash: '#ajustes', label: 'Ajustes', hint: 'Ranking y contraseña', icon: 'M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4' },
];

export function AccountMenu({ alias, current, onNavigate }: { alias: string; current: boolean; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus(); } };
    addEventListener('pointerdown', away); addEventListener('keydown', esc, true);
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', esc, true); };
  }, [open]);
  // Al abrir, el foco va a la primera opción (teclado) sin mover la página.
  useEffect(() => { if (open) box.current?.querySelector<HTMLElement>('.acc-menu-item')?.focus({ preventScroll: true }); }, [open]);
  const go = (to: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); setOpen(false); onNavigate(); navigate(to); window.scrollTo({ top: 0 });
  };
  return (
    <div ref={box} className={`acc-menu${open ? ' is-open' : ''}`} data-account-menu="">
      <button ref={btn} type="button" className="acc-chip" aria-expanded={open} aria-controls="acc-menu-panel" aria-current={current ? 'page' : undefined} onClick={() => setOpen((v) => !v)} data-account-chip="">
        <i aria-hidden="true">{alias.slice(0, 1).toUpperCase()}</i><span>{alias}</span>
        <svg className="acc-chip-caret" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M3 4.5 6 7.5l3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span className="sr">{open ? 'Cerrar el menú de tu cuenta' : 'Abrir el menú de tu cuenta'}</span>
      </button>
      {open && (
        <div className="acc-menu-panel" id="acc-menu-panel" role="group" aria-label={`Cuenta de ${alias}`}>
          <p className="acc-menu-who"><b>{alias}</b><small>Tu cuenta de alumno</small></p>
          <ul>
            {ITEMS.map((it) => (
              <li key={it.label}>
                <a className="acc-menu-item" href={`/mi${it.hash}`} onClick={go(`/mi${it.hash}`)} data-account-item={it.hash.slice(1) || 'hoy'}>
                  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d={it.icon} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  <span><b>{it.label}</b><small>{it.hint}</small></span>
                </a>
              </li>
            ))}
          </ul>
          <button type="button" className="acc-menu-out" onClick={async () => { setOpen(false); onNavigate(); await signOut(); navigate('/'); }}>Cerrar sesión</button>
        </div>
      )}
    </div>
  );
}
