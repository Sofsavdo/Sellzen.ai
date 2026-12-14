import { type IqGlyph } from '../../src/lib/iqTypes';

/** Shape indices (match `IQ_SHAPES`). */
export const CIRCLE = 0;
export const SQUARE = 1;
export const TRIANGLE = 2;
export const DIAMOND = 3;
export const PENTAGON = 4;
export const CROSS = 5;
export const ARROW = 6;
export const SEMICIRCLE = 7;
export const HOOK = 8;

/** Rotations (in 45-degree steps) after which a shape looks the same. */
const ROTATIONAL_PERIOD: Record<number, number> = {
  [CIRCLE]: 1,
  [SQUARE]: 2,
  [DIAMOND]: 4,
  [CROSS]: 2,
  [TRIANGLE]: 8,
  [PENTAGON]: 8,
  [ARROW]: 8,
  [SEMICIRCLE]: 8,
  [HOOK]: 8,
};

export const glyph = (s: number, n = 1, z = 1, f = 0, a = 0, m = 0): IqGlyph => ({
  s,
  n,
  z,
  f,
  a,
  m,
});

/** Two glyphs with the same key are drawn identically; options must have distinct keys. */
export function glyphKey(g: IqGlyph): string {
  const period = ROTATIONAL_PERIOD[g.s] ?? 8;
  const a = ((g.a % 8) + 8) % period;
  // Only a hook has no mirror symmetry of its own, so only there the mirror flag changes the picture.
  const m = g.s === HOOK ? g.m : 0;
  // A circle has no visible orientation at all.
  return `${g.s}.${g.n}.${g.z}.${g.f}.${g.s === CIRCLE ? 0 : a}.${m}`;
}

/** Flips a glyph left-to-right on screen. */
export function flipH(g: IqGlyph): IqGlyph {
  return { ...g, a: (8 - (g.a % 8)) % 8, m: 1 - g.m };
}
