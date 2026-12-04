// Botón flotante del Adventskalender (abajo a la izquierda): lleva a /adviento, la página del calendario.
// El punto rojo avisa de que la puerta de hoy sigue cerrada.
import { useEffect, useState, type MouseEvent } from 'react';
import { adventSeason } from '../../shared/advent.ts';
import { adventState, guestOpened } from '../adviento/advent-client.ts';
import { cachedAlias } from '../play-client.ts';
import { navigate } from '../util.ts';

const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function Advent({ path }: { path: string }) {
  const [info, setInfo] = useState(() => { const s = adventSeason(localDay()); return { today: s.open ? s.today : 0, pending: s.open && !guestOpened().includes(s.today) }; });
  useEffect(() => {
    if (!cachedAlias()) return;
    let alive = true;
    adventState().then((s) => { if (alive) setInfo({ today: s.open ? s.today : 0, pending: s.open && !s.opened.includes(s.today) }); }).catch(() => {});
    return () => { alive = false; };
  }, [path]);
  if (!info.today || /^\/(adviento|regalo)(\/|$)/.test(path)) return null;
  const go = (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); navigate('/adviento'); };
  return (
    <aside className="xm-advent" data-xm-advent="">
      <a className="xm-advent-btn" href="/adviento" onClick={go} data-xm-advent-btn="" aria-label={`Adventskalender: ${info.pending ? `abre la puerta ${info.today}` : 'ver el calendario'}`}>
        <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="13" width="22" height="14" rx="2" /><path d="M3.5 9h25v4h-25zM16 9v18M16 9c-6-7-10 0 0 0zM16 9c6-7 10 0 0 0z" />
        </svg>
        <span><b lang="de">Türchen {info.today}</b><small>{info.pending ? 'Abre la puerta de hoy' : 'Adventskalender'}</small></span>
        {info.pending && <i className="xm-advent-dot" aria-hidden="true" />}
      </a>
    </aside>
  );
}
