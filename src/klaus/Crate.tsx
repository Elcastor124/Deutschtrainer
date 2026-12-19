// Cofre de las cajas de Klaus (lootbox de premio, doradas del Adventskalender y cajas de la tienda). SVG propio.
/** Cofre de lootbox. `gold`: dorada del Adventskalender. `tint`: cofre de la tienda, del color de su rareza (clase r-* del padre). */
export function Crate({ gold = false, tint = false }: { gold?: boolean; tint?: boolean }) {
  return (
    <svg className={`ks-crate${gold ? ' gold' : ''}${tint ? ' tinted' : ''}`} viewBox="0 0 96 96" aria-hidden="true">
      <ellipse className="ks-crate-shadow" cx="48" cy="88" rx="30" ry="4" />
      <g className="ks-crate-body">
        <rect x="14" y="42" width="68" height="42" rx="5" />
        <path className="ks-crate-band" d="M42 42h12v42H42z" />
        <path className="ks-crate-face" d="M27 70l4-9 4 9M61 70l4-9 4 9" />
      </g>
      <rect className="ks-crate-seam" x="16" y="38" width="64" height="6" rx="3" />
      <g className="ks-crate-lid">
        <rect x="9" y="26" width="78" height="17" rx="4" />
        <path className="ks-crate-band" d="M42 26h12v17H42z" />
        <path className="ks-crate-bow" d="M48 26c-9-15-24-12-21-3 1.5 4.5 12 4.500 21 3zm0 0c9-15 24-12 21-3-1.5 4.5-12 4.500-21 3z" />
      </g>
    </svg>
  );
}
