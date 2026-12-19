// Medidas del texto de las libretas en la rejilla lógica de la página (240×320): cada carácter avanza 6 unidades y cada línea
// ocupa 12 (×2 en el tamaño grande). El dibujo es suave (render.ts, fuente mono); estas medidas solo deciden cortes y cajas,
// y por eso son las mismas en todos los dispositivos.

export const ADVANCE = 6;
export const LINE_H = 12;

/** Reparte el texto en líneas que caben en `maxWidth` píxeles (partiendo por palabras; \n fuerza salto). */
export function layoutText(s: string, maxWidth: number, z: 1 | 2): { lines: string[]; w: number; h: number } {
  const per = Math.max(1, Math.floor(maxWidth / (ADVANCE * z)));
  const lines: string[] = [];
  for (const para of s.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      let w = word;
      const candidate = line ? `${line} ${w}` : w;
      if ([...candidate].length <= per) { line = candidate; continue; }
      if (line) { lines.push(line); line = ''; }
      while ([...w].length > per) { lines.push([...w].slice(0, per).join('')); w = [...w].slice(per).join(''); }
      line = w;
    }
    lines.push(line);
  }
  const longest = lines.reduce((m, l) => Math.max(m, [...l].length), 0);
  return { lines, w: Math.max(0, longest * ADVANCE * z - z), h: lines.length * LINE_H * z };
}
