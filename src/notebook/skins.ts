// Tapas (skins) del librito: UN solo modelo 3D y un shader (estilo anime); cada skin son solo parámetros (dibujo + colores + cinturón).
// Añadir una skin = una línea aquí + tres tokens en tokens.css (--dt-nb-skin-<id>, -dark, -accent). Todas funcionan igual.
export type SkinId = 'cuero' | 'bits' | 'morado' | 'azul' | 'naranja' | 'sakura' | 'galaxia' | 'navidad' | 'real' | 'neon' | 'oceano'
  | 'fuego' | 'krampus' | 'kernel' | 'datastream' | 'crt' | 'glitch' | 'void' | 'circuito' | 'oktoberfest' | 'vinilo' | 'jazz' | 'alpen' | 'eclipse' | 'graffiti' | 'redline' | 'autobahn' | 'aurora' | 'holo' | 'noir' | 'fussball' | 'disco' | 'techno' | 'samurai' | 'cyber' | 'winter' | 'engel' | 'cuero-negro' | 'esmeralda' | 'chicle';
/** Dibujo del shader: 0 cuero · 1 bits · 2 sakura · 3 galaxia · 4 navidad · 5 real · 6 neón · 7 océano · 8 fuego ·
 *  9 código que cae · 10 CRT · 11 glitch · 12 vórtice · 13 circuito · 14 rombos bávaros · 15 vinilo · 16 Alpen · 17 eclipse ·
 *  18 graffiti · 19 carreras · 20 aurora · 21 holograma · 22 noir · 23 fútbol · 24 disco · 25 samurái. */
export type SkinPattern = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25;
/** Emblema de la tapa: 0 estrella · 1 luna · 2 corazón · 3 sol · 4 chip · 5 corona · 6 flor · 7 copo · 8 planeta · 9 rayo ·
 *  10 llama · 11 nota · 12 montaña · 13 ojo · 14 diamante · 15 balón. (Algunos dibujos llevan su propio motivo y no lo usan.) */
export type Emblem = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15;
export interface Skin { id: SkinId; name: string; pattern: SkinPattern; strap: boolean; animated: boolean; emblem: Emblem }
export const SKINS: Skin[] = [
  { id: 'cuero', name: 'Cuero', pattern: 0, strap: false, animated: false, emblem: 0 },
  { id: 'bits', name: 'Bits', pattern: 1, strap: false, animated: true, emblem: 4 },
  { id: 'morado', name: 'Morado con cinturón', pattern: 0, strap: true, animated: false, emblem: 1 },
  { id: 'azul', name: 'Azul', pattern: 0, strap: true, animated: false, emblem: 2 },
  { id: 'naranja', name: 'Naranja', pattern: 0, strap: true, animated: false, emblem: 3 },
  { id: 'sakura', name: 'Sakura', pattern: 2, strap: false, animated: true, emblem: 6 },
  { id: 'galaxia', name: 'Galaxia', pattern: 3, strap: false, animated: true, emblem: 8 },
  { id: 'navidad', name: 'Navidad', pattern: 4, strap: false, animated: true, emblem: 7 },
  { id: 'real', name: 'Real', pattern: 5, strap: true, animated: false, emblem: 5 },
  { id: 'neon', name: 'Neón', pattern: 6, strap: false, animated: true, emblem: 2 },
  { id: 'oceano', name: 'Océano', pattern: 7, strap: false, animated: true, emblem: 1 },
  // Tanda del 19-12-2026, inspirada en las skins de Klaus (todas con movimiento salvo las de cuero y la de Engel).
  { id: 'fuego', name: 'Fuego', pattern: 8, strap: false, animated: true, emblem: 10 },
  { id: 'krampus', name: 'Krampus', pattern: 8, strap: false, animated: true, emblem: 9 },
  { id: 'kernel', name: 'Kernel', pattern: 9, strap: false, animated: true, emblem: 4 },
  { id: 'datastream', name: 'Datastream', pattern: 9, strap: false, animated: true, emblem: 9 },
  { id: 'crt', name: 'Retro CRT', pattern: 10, strap: false, animated: true, emblem: 2 },
  { id: 'glitch', name: 'Glitch', pattern: 11, strap: false, animated: true, emblem: 9 },
  { id: 'void', name: 'Void', pattern: 12, strap: false, animated: true, emblem: 13 },
  { id: 'circuito', name: 'Circuito', pattern: 13, strap: false, animated: true, emblem: 4 },
  { id: 'oktoberfest', name: 'Oktoberfest', pattern: 14, strap: false, animated: true, emblem: 2 },
  { id: 'vinilo', name: 'Vinilo', pattern: 15, strap: false, animated: true, emblem: 11 },
  { id: 'jazz', name: 'Jazz', pattern: 15, strap: false, animated: true, emblem: 11 },
  { id: 'alpen', name: 'Alpen', pattern: 16, strap: false, animated: true, emblem: 12 },
  { id: 'eclipse', name: 'Eclipse', pattern: 17, strap: false, animated: true, emblem: 1 },
  { id: 'graffiti', name: 'Graffiti', pattern: 18, strap: false, animated: true, emblem: 5 },
  { id: 'redline', name: 'Redline', pattern: 19, strap: false, animated: true, emblem: 0 },
  { id: 'autobahn', name: 'Autobahn', pattern: 19, strap: false, animated: true, emblem: 9 },
  { id: 'aurora', name: 'Aurora', pattern: 20, strap: false, animated: true, emblem: 7 },
  { id: 'holo', name: 'Holo', pattern: 21, strap: false, animated: true, emblem: 14 },
  { id: 'noir', name: 'Noir', pattern: 22, strap: false, animated: true, emblem: 13 },
  { id: 'fussball', name: 'Fußball', pattern: 23, strap: false, animated: true, emblem: 15 },
  { id: 'disco', name: 'Disco', pattern: 24, strap: false, animated: true, emblem: 0 },
  { id: 'techno', name: 'Techno', pattern: 24, strap: false, animated: true, emblem: 9 },
  { id: 'samurai', name: 'Samurái', pattern: 25, strap: false, animated: true, emblem: 3 },
  { id: 'cyber', name: 'Cyber', pattern: 6, strap: false, animated: true, emblem: 4 },
  { id: 'winter', name: 'Winter', pattern: 4, strap: false, animated: true, emblem: 7 },
  { id: 'engel', name: 'Engel', pattern: 5, strap: true, animated: false, emblem: 0 },
  { id: 'cuero-negro', name: 'Cuero negro', pattern: 0, strap: true, animated: false, emblem: 0 },
  { id: 'esmeralda', name: 'Esmeralda', pattern: 0, strap: true, animated: false, emblem: 14 },
  { id: 'chicle', name: 'Chicle', pattern: 0, strap: true, animated: false, emblem: 2 },
];
export const skinById = (id: string | null | undefined): Skin => SKINS.find((s) => s.id === id) ?? SKINS[0];

export interface SkinColors {
  base: string; dark: string; accent: string; strap: string; buckle: string; gold: string; outline: string; shine: string; sparkle: string;
  paper: string; rule: string; margin: string; edge: string; edgeDark: string; ink: string; red: string;
}
/** Lee los colores de los tokens (en el navegador). */
export function skinColors(s: Skin, root: Element = document.documentElement): SkinColors {
  const cs = getComputedStyle(root);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    base: v(`--dt-nb-skin-${s.id}`), dark: v(`--dt-nb-skin-${s.id}-dark`), accent: v(`--dt-nb-skin-${s.id}-accent`),
    strap: v('--dt-nb-strap'), buckle: v('--dt-nb-buckle'), gold: v('--dt-gold'), outline: v('--dt-nb-outline'), shine: v('--dt-nb-shine'), sparkle: v('--dt-nb-sparkle'),
    paper: v('--dt-nb-paper'), rule: v('--dt-nb-paper-rule'), margin: v('--dt-nb-paper-margin'), edge: v('--dt-nb-page-edge'), edgeDark: v('--dt-nb-page-edge-dark'),
    ink: v('--dt-nb-ink-0'), red: v('--dt-nb-ink-2'),
  };
}
