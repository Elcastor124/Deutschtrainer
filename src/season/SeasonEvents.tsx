// Portada, solo en temporada: los dos eventos de diciembre. El calendario de Adviento y el regalo de Nikolaus.
import type { CSSProperties, MouseEvent } from 'react';
import { ADVENT_GIFT_DAYS, adventSeason } from '../../shared/advent.ts';
import { navigate } from '../util.ts';
import { useSeasonOn } from './season.ts';

const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function SeasonEvents() {
  const on = useSeasonOn();
  const s = adventSeason(localDay());
  if (!on || !s.open) return null;
  const go = (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); navigate('/adviento'); };
  return (
    <section className="dt-section xm-events" aria-labelledby="xm-events-title" data-xm-events="">
      <header className="dt-section-head" data-reveal>
        <p className="dt-eyebrow" lang="de">Dezember bei Deutschtrainer</p>
        <h2 id="xm-events-title">Dos eventos de Navidad.</h2>
      </header>
      <div className="xm-events-grid">
        <a className="dt-card xm-event xm-event-cal" href="/adviento" onClick={go} data-reveal data-xm-event="calendario">
          <span className="xm-event-art"><img src="/adviento/thumb.webp" width="640" height="640" loading="lazy" alt="" /></span>
          <span className="xm-event-body">
            <span className="dt-card-k">Evento 01 · hasta el 6 de enero</span>
            <h3 lang="de">Adventskalender</h3>
            <p>24 puertas en 3D. Cada día una palabra alemana y premios: cajas de skin, días de Plus y cuatro skins de Klaus que solo salen aquí.</p>
            <span className="xm-event-cta">Abrir la puerta {s.today} <i aria-hidden="true">→</i></span>
          </span>
        </a>
        <a className="dt-card xm-event xm-event-gift" href="/adviento" onClick={go} data-reveal data-xm-event="regalo" style={{ '--d': '80ms' } as CSSProperties}>
          <span className="xm-event-art"><img src="/adviento/nikolaus.webp" width="360" height="360" loading="lazy" alt="" /></span>
          <span className="xm-event-body">
            <span className="dt-card-k">Evento 02 · Nikolaus, 6 de diciembre</span>
            <h3>Regala una semana de Plus</h3>
            <p>La puerta 6 trae un enlace para regalar {ADVENT_GIFT_DAYS} días de Plus a un amigo que aún no tenga cuenta. Cuando lo estrene, tú ganas una caja de skin.</p>
            <span className="xm-event-cta">{s.today >= 6 ? 'Conseguir mi enlace' : 'Disponible el 6 de diciembre'} <i aria-hidden="true">→</i></span>
          </span>
        </a>
      </div>
    </section>
  );
}
