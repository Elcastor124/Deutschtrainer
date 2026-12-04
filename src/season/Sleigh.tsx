// Trineo de Klaus: dibujo vectorial propio (línea sobre negro, como el resto de la web). Tres renos al galope,
// Klaus con gorro a las riendas, saco de regalos y una banderola en alemán. El vuelo lo mueve SeasonLayer.
import { forwardRef, type CSSProperties } from 'react';

function Reindeer({ x, y, lead = false, delay }: { x: number; y: number; lead?: boolean; delay: number }) {
  const d = { '--xm-delay': `${delay}ms` } as CSSProperties;
  const leg = (px: number, kind: 'f' | 'b', lag: number, far = false) => (
    <g transform={`translate(${px} 47)`} opacity={far ? 0.55 : 1}>
      <g className={`xm-leg xm-leg-${kind}`} style={{ '--xm-delay': `${delay + lag}ms` } as CSSProperties}>
        <path d="M0 0L1 12L-1.5 23" /><path d="M-3.4 23.4H1.2" strokeWidth="3" />
      </g>
    </g>
  );
  return (
    <g transform={`translate(${x} ${y}) scale(.84)`}>
      <g className="xm-deer" style={d} fill="none" stroke="var(--dt-snow)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        {leg(60, 'f', 70, true)}{leg(28, 'b', 70, true)}
        <path d="M21 40C21 31 33 28.5 46 29.5C58 28.5 69 31 71 39.5C72 48 60 51.5 46 51.5C33 51.5 21 49 21 40Z" fill="var(--dt-ink-1)" />
        <path d="M22 37L15.5 32.5L18.5 39" fill="var(--dt-ink-1)" />
        <path d="M61 33C67 30 71 24 73 18C74.5 13.5 80 12.5 84 14.5L92.5 18.6C95 20 94.6 23.4 91.4 23.6L84.5 24C81 30 77.5 38 71 42.5Z" fill="var(--dt-ink-1)" />
        <path d="M76.5 14.5L71.5 9.5L78.5 11.5" fill="var(--dt-ink-1)" />
        <g strokeWidth="1.8"><path d="M79 12.5C77.5 6 80 1.5 84.5 -1.5M78.8 6.8L73.5 2.8M80.6 2.8L86.5 4.2" /><path d="M82.5 12.8C82.6 8 85.5 4.5 89.5 3" opacity=".6" /></g>
        <circle cx="84" cy="18" r="1" fill="var(--dt-snow)" stroke="none" />
        {lead
          ? <><circle className="xm-nose-glow" cx="93" cy="20.6" r="6" fill="var(--dt-xmas-glow-red)" stroke="none" /><circle cx="93" cy="20.6" r="2.5" fill="var(--dt-red)" stroke="none" /></>
          : <circle cx="93" cy="20.8" r="1.6" fill="var(--dt-snow)" stroke="none" />}
        <path d="M67.5 29.5L74 39" stroke="var(--dt-xmas-red)" strokeWidth="3.4" />
        <circle cx="72.4" cy="40.6" r="2.3" fill="var(--dt-gold)" stroke="none" />
        {leg(62, 'f', 0)}{leg(30, 'b', 0)}
      </g>
    </g>
  );
}

/** Klaus en miniatura (misma firma: orejas, ojos en ^, punto y W), con el gorro de temporada. */
function MiniKlaus() {
  return (
    <g transform="translate(222 34) scale(.6 .5)" fill="none" stroke="var(--dt-snow)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 35L31 8L42 35H58L69 8L80 35L85 41Q96 55 85 70L83 118H17L15 70Q4 55 15 41Z" fill="var(--dt-ink-1)" stroke="none" />
      <path d="M20 35L31 8L42 35M58 35L69 8L80 35M45.5 35H54.5M15 41Q4 55 15 70M85 41Q96 55 85 70" />
      <path d="M32.5 50.5L36.5 43L40.5 50.5M59.5 50.5L63.5 43L67.5 50.5" />
      <circle cx="50" cy="62.5" r="2" fill="var(--dt-snow)" stroke="none" />
      <path d="M20 84L31 91L20 98M80 84L69 91L80 98M44 85L47 100L50 90L53 100L56 85" />
      <g className="xm-hat-tip">
        <path d="M34.5 31C35.5 16 43 3.5 51.5 3.5C59 3.5 65 7 67.5 14.5C63.5 11.5 59.5 13 61 20C62 25 64.5 28 65.5 31Z" fill="var(--dt-xmas-red)" strokeWidth="1.4" />
        <circle cx="68" cy="16" r="4.2" fill="var(--dt-snow)" stroke="none" />
      </g>
      <path d="M34 31.5L66 31.5" strokeWidth="8" />
    </g>
  );
}

export const Sleigh = forwardRef<HTMLDivElement, { banner: string }>(function Sleigh({ banner }, ref) {
  return (
    <div ref={ref} className="xm-sleigh" data-xm-sleigh="" data-xm-flying="false">
      <svg viewBox="0 -14 620 180" focusable="false">
        {/* Banderola remolcada */}
        <g className="xm-banner">
          <path d="M196 106C186 100 176 96 164 97" fill="none" stroke="var(--dt-gold)" strokeWidth="1.2" />
          <path d="M8 84C34 76 60 92 88 84C114 77 138 90 164 84V112C138 118 114 105 88 112C60 120 34 104 8 112L16 98Z" fill="var(--dt-ink-1)" stroke="var(--dt-gold)" strokeWidth="1.6" strokeLinejoin="round" />
          <text x="89" y="103.5" textAnchor="middle" textLength={Math.min(128, banner.length * 8.2)} lengthAdjust="spacingAndGlyphs" data-xm-banner="">{banner}</text>
        </g>
        {/* Riendas */}
        <path className="xm-reins" d="M274 76C310 66 340 78 398 95C440 84 470 80 478 86C520 74 548 70 558 76" fill="none" stroke="var(--dt-gold)" strokeWidth="1.3" strokeLinecap="round" />
        {/* Saco de regalos */}
        <g strokeLinejoin="round" strokeWidth="1.8">
          <rect x="204" y="34" width="17" height="15" rx="1.5" fill="var(--dt-pine-deep)" stroke="var(--dt-pine)" transform="rotate(-12 212 41)" />
          <path d="M211 32.5L214.5 47.5M204 42L221 38.5" stroke="var(--dt-gold)" strokeWidth="1.3" />
          <path d="M190 78C182 58 190 42 204 44C210 36 226 40 226 54L228 78Z" fill="var(--dt-gold-deep)" stroke="var(--dt-gold)" />
          <path d="M202 45C206 50 214 50 219 46" fill="none" stroke="var(--dt-gold)" strokeWidth="1.3" />
        </g>
        <MiniKlaus />
        {/* Trineo */}
        <g strokeLinecap="round" strokeLinejoin="round">
          <path d="M184 134C174 106 174 80 190 66C194 80 200 88 214 88H262C276 88 282 76 298 70C292 92 296 114 286 134Z" fill="var(--dt-xmas-red-deep)" stroke="var(--dt-xmas-red)" strokeWidth="2.6" />
          <path d="M190 122H288M200 98H276" fill="none" stroke="var(--dt-gold)" strokeWidth="1.4" opacity=".9" />
          <path d="M238 104l2.1 4.6 5 .5-3.8 3.4 1.1 4.9-4.4-2.6-4.4 2.6 1.1-4.9-3.8-3.4 5-.5z" fill="var(--dt-gold)" />
          <path d="M202 134V147M270 134V147" fill="none" stroke="var(--dt-gold)" strokeWidth="2.2" />
          <path d="M178 147C168 147 166 136 175 134M176 147H296C312 147 320 135 314 124" fill="none" stroke="var(--dt-gold)" strokeWidth="3.2" />
        </g>
        <Reindeer x={318} y={66} delay={-120} />
        <Reindeer x={398} y={56} delay={-260} />
        <Reindeer x={478} y={46} delay={0} lead />
      </svg>
    </div>
  );
});
