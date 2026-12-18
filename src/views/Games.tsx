// /juegos — página propia de los juegos de clase (Deutsch Deck, BlackCard, Wort-Jenga, Boxeo). Mismas tarjetas que antes en la portada.
// Deutsch Deck es una página aparte (public/deck/index.html): enlace normal, sin pasar por el enrutador de la app.
import type { CSSProperties } from 'react';
import { followLearningLink } from '../components/LearningNav.tsx';
import { GAMES, GameArt } from './Landing.tsx';

export function Games() {
  return (
    <main className="dt-page dt-games-page">
      <section className="dt-section dt-games" id="juegos" aria-labelledby="games-title" tabIndex={-1}>
        <header className="dt-section-head">
          <p className="dt-eyebrow">Spiele · juegos de clase</p>
          <h1 id="games-title">Juegos<b className="dt-punkt">.</b></h1>
          <p>Los juegos son multijugador: el profesor abre la sala y entras con tu nombre y el código.</p>
        </header>
        <a className="dt-game g-deck" href="/deck">
          <DeckArt />
          <span className="dt-game-tag">Solo o toda la clase · ranking en directo</span>
          <h3>Deutsch Deck</h3>
          <p className="dt-game-de">Póker mit Grammatik</p>
          <p>Apuesta, responde antes de que arda la mecha y juega tu mejor mano de póker. Casi 2.000 preguntas: elige los temas, crea la sala y la clase compite con las mismas cartas.</p>
          <span className="dt-game-cta">Jugar <span aria-hidden="true">→</span></span>
        </a>
        <div className="dt-games-grid">
          {GAMES.map((g, i) => (
            <a key={g.id} className={`dt-game g-${g.id}`} href={g.href} onClick={followLearningLink} style={{ '--d': `${i * 90}ms` } as CSSProperties}>
              <GameArt id={g.id} />
              <span className="dt-game-tag">{g.tag}</span>
              <h3>{g.label}</h3>
              <p className="dt-game-de">{g.de}</p>
              <p>{g.text}</p>
              <span className="dt-game-cta">Jugar <span aria-hidden="true">→</span></span>
            </a>
          ))}
        </div>
      </section>
    </main>
  );
}

/** Abanico de cartas de la baraja alemana con la mecha encendida. */
function DeckArt() {
  const cards = [[-16, '#3E9A63'], [-5, '#B97A08'], [6, '#D3261F'], [17, '#1A1916']] as const;
  return (
    <svg className="dt-game-art" viewBox="0 0 120 40" aria-hidden="true">
      {cards.map(([r, ink], i) => (
        <g key={i} transform={`rotate(${r} 60 46)`}>
          <rect x="48" y="4" width="24" height="33" rx="3" fill="#F2F1EE" stroke="#0A0A0A" strokeWidth="0.8" />
          <circle cx="53" cy="10" r="2.6" fill={ink} />
          {i === 3 && <text x="60" y="26" textAnchor="middle" className="t" style={{ fontSize: 9 }}>?</text>}
        </g>
      ))}
      <path d="M82 9 q8 -4 14 2" stroke="#E9B949" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <circle cx="97" cy="11" r="2.4" fill="#FF3832" />
    </svg>
  );
}
