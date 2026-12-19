// Tapas (skins) del librito: UN solo modelo 3D y un shader (estilo anime); cada skin son solo parámetros (dibujo + colores + cinturón).
// Añadir una skin = una línea aquí + tres tokens en tokens.css (--dt-nb-skin-<id>, -dark, -accent). Todas funcionan igual.
export type SkinId = 'cuero' | 'bits' | 'morado' | 'azul' | 'naranja' | 'sakura' | 'galaxia' | 'navidad' | 'real' | 'neon' | 'oceano';
/** Dibujo del shader: 0 cuero · 1 bits · 2 sakura · 3 galaxia · 4 navidad · 5 real · 6 neón · 7 océano. */
export type SkinPattern = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** Emblema de la tapa: 0 estrella · 1 luna · 2 corazón · 3 sol · 4 chip · 5 corona · 6 flor · 7 copo · 8 planeta. */
export type Emblem = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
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
