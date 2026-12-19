// Libretas · sistema de diseño: la paleta vive en tokens.css (fuente única), cada tinta se distingue sobre el papel (≥ 3:1, WCAG 1.4.11)
// y el CSS de la libreta no inventa colores ni fuentes.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INK_COUNT, NOTE_COLORS } from '../shared/notebooks.ts';

const root = resolve(import.meta.dirname, '..');
const tokens = readFileSync(resolve(root, 'src/design/tokens.css'), 'utf8');
const token = (name: string) => { const m = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(tokens); if (!m) throw new Error(`falta ${name}`); return m[1]; };
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('libretas · tokens', () => {
  it('cada tinta tiene su token y se distingue sobre el papel (≥ 3:1)', () => {
    const paper = token('--dt-nb-paper');
    for (let c = 0; c < INK_COUNT; c++) expect(contrast(token(`--dt-nb-ink-${c}`), paper), `tinta ${c}`).toBeGreaterThanOrEqual(3);
    for (let c = 0; c < NOTE_COLORS; c++) expect(contrast(token('--dt-nb-ink-0'), token(`--dt-nb-note-${c}`)), `nota ${c}`).toBeGreaterThanOrEqual(4.5);
  });
  it('el CSS y los componentes de la libreta no escriben colores ni fuentes fuera de los tokens', () => {
    const dir = resolve(root, 'src/notebook');
    for (const f of readdirSync(dir).filter((x) => /\.(css|tsx)$/.test(x))) {
      const src = readFileSync(resolve(dir, f), 'utf8');
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/);
      expect(src, f).not.toMatch(/rgba?\(|hsla?\(/);
      expect(src, f).not.toMatch(/font-family:(?!\s*(?:var\(|inherit))/);
    }
  });
});
