/**
 * Davra IQ test: the figures and items the server deals and the web draws (TZ 4.4-style game,
 * see docs/iq-test.md). Items carry no answer; the key stays in the server's private session state.
 */

/** Item families, each a classic fluid-reasoning / spatial task type. */
export const IQ_KINDS = [
  'matrix',
  'number',
  'letter',
  'analogy',
  'rotation',
  'odd',
  'figseries',
  'numgrid',
  'scales',
] as const;
export type IqKind = (typeof IQ_KINDS)[number];

export const IQ_LEVELS = [1, 2, 3, 4, 5] as const;
export type IqLevel = (typeof IQ_LEVELS)[number];

/** Skill groups shown on the result screen (Cattell-Horn-Carroll broad abilities). */
export const IQ_SKILLS = ['reasoning', 'quantitative', 'spatial'] as const;
export type IqSkill = (typeof IQ_SKILLS)[number];

export const IQ_SKILL_OF: Record<IqKind, IqSkill> = {
  matrix: 'reasoning',
  odd: 'reasoning',
  analogy: 'reasoning',
  figseries: 'reasoning',
  number: 'quantitative',
  letter: 'quantitative',
  numgrid: 'quantitative',
  scales: 'quantitative',
  rotation: 'spatial',
};

/**
 * One drawn shape. `s` shape index (see `IQ_SHAPES`), `n` count 1-3, `z` size 0-2, `f` fill
 * 0 outline / 1 hatched / 2 solid, `a` rotation in 45-degree steps (0-7), `m` mirrored.
 */
export interface IqGlyph {
  s: number;
  n: number;
  z: number;
  f: number;
  a: number;
  m: number;
}

export const IQ_SHAPES = [
  'circle',
  'square',
  'triangle',
  'diamond',
  'pentagon',
  'cross',
  'arrow',
  'semicircle',
  'hook',
] as const;

/** A drawing the web renders as SVG or text. */
export type IqFig =
  | { t: 'glyph'; g: IqGlyph }
  | { t: 'grid'; cells: (IqGlyph | null)[] }
  | { t: 'analogy'; a: IqGlyph; b: IqGlyph; c: IqGlyph }
  | { t: 'poly'; cells: [number, number][]; size: number }
  /** A row of figures followed by the missing one. */
  | { t: 'seq'; items: IqGlyph[] }
  /** Rows of numbers, `null` is the missing one. */
  | { t: 'ngrid'; rows: (number | null)[][] }
  /** Symbol equations: each symbol is a glyph, `ask` is what to work out. */
  | { t: 'eqs'; eqs: { terms: number[]; total: number }[]; ask: number[] }
  | { t: 'text'; text: string };

/** An item as the client sees it: a stem and the options to pick from. */
export interface IqItem {
  id: string;
  kind: IqKind;
  level: IqLevel;
  stem: IqFig | null;
  options: IqFig[];
}
