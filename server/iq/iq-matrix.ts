import { type IqFig, type IqGlyph } from '../../src/lib/iqTypes';
import { glyph, glyphKey } from './iq-glyph';
import { type Rng } from './iq-rng';

/** What an item returns before ids and shuffling of the final test are applied. */
export interface BuiltItem {
  stem: IqFig | null;
  options: IqFig[];
  correct: number;
}

type RuleKind = 'rowProg' | 'colProg' | 'latin' | 'rowConst' | 'const';
interface Rule {
  kind: RuleKind;
  /** direction for progressions, shift for latin, constant for const */
  p: number;
  /** row permutation for rowConst */
  perm?: number[];
}
type Attr = 'shape' | 'count' | 'size' | 'fill';
const ATTRS: Attr[] = ['shape', 'count', 'size', 'fill'];

/** Value 0-2 of a rule at row r, column c. */
function valueAt(rule: Rule, r: number, c: number): number {
  switch (rule.kind) {
    case 'rowProg':
      return rule.p > 0 ? c : 2 - c;
    case 'colProg':
      return rule.p > 0 ? r : 2 - r;
    case 'latin':
      return (c + rule.p * r) % 3;
    case 'rowConst':
      return rule.perm![r]!;
    case 'const':
      return rule.p;
  }
}

function makeRule(rng: Rng, kind: RuleKind): Rule {
  if (kind === 'rowProg' || kind === 'colProg') return { kind, p: rng.pick([1, -1]) };
  if (kind === 'latin') return { kind, p: rng.pick([1, 2]) };
  if (kind === 'rowConst') return { kind, p: 0, perm: rng.shuffle([0, 1, 2]) };
  return { kind: 'const', p: rng.int(0, 2) };
}

/** Which rule kinds each level draws its varying attributes from, and how many attributes vary. */
const LEVELS: Record<number, { varying: number; kinds: RuleKind[][] }> = {
  1: { varying: 1, kinds: [['rowProg', 'colProg', 'latin']] },
  2: {
    varying: 2,
    kinds: [
      ['rowProg', 'colProg'],
      ['rowConst', 'latin'],
    ],
  },
  3: { varying: 2, kinds: [['latin'], ['rowProg', 'colProg', 'latin']] },
  4: { varying: 3, kinds: [['latin'], ['rowProg', 'colProg'], ['latin', 'rowProg', 'colProg']] },
  5: { varying: 4, kinds: [['latin'], ['latin'], ['rowProg', 'colProg'], ['colProg', 'rowProg']] },
};

function toGlyph(rules: Record<Attr, Rule>, shapes: number[], r: number, c: number): IqGlyph {
  return glyph(
    shapes[valueAt(rules.shape, r, c)]!,
    valueAt(rules.count, r, c) + 1,
    valueAt(rules.size, r, c),
    valueAt(rules.fill, r, c),
  );
}

/**
 * Raven-style 3x3 matrix: each attribute (shape, count, size, fill) follows its own row or column
 * rule; the figure at the bottom right is missing. Higher levels vary more attributes at once.
 */
export function buildMatrix(rng: Rng, level: number): BuiltItem {
  const spec = LEVELS[level]!;
  const order = rng.shuffle(ATTRS);
  const varying = order.slice(0, spec.varying);
  const rules = {} as Record<Attr, Rule>;
  varying.forEach((attr, i) => {
    rules[attr] = makeRule(rng, rng.pick(spec.kinds[i % spec.kinds.length]!));
  });
  for (const attr of ATTRS) if (!rules[attr]) rules[attr] = makeRule(rng, 'const');
  // Fixed constants look better when not all at the "first" value.
  const shapes = rng.shuffle([0, 1, 2, 3, 4, 5]).slice(0, 3);

  const cells: (IqGlyph | null)[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++)
      cells.push(r === 2 && c === 2 ? null : toGlyph(rules, shapes, r, c));
  }
  const correct = toGlyph(rules, shapes, 2, 2);

  // Distractors change one attribute of the answer (more rarely two), favouring the varying ones.
  const seen = new Set([glyphKey(correct)]);
  const candidates: IqGlyph[] = [];
  const mutate = (g: IqGlyph, attr: Attr): IqGlyph[] => {
    const out: IqGlyph[] = [];
    for (let v = 0; v < 3; v++) {
      if (attr === 'shape' && shapes[v] !== g.s) out.push({ ...g, s: shapes[v]! });
      if (attr === 'count' && v + 1 !== g.n) out.push({ ...g, n: v + 1 });
      if (attr === 'size' && v !== g.z) out.push({ ...g, z: v });
      if (attr === 'fill' && v !== g.f) out.push({ ...g, f: v });
    }
    return out;
  };
  const attrOrder = [
    ...rng.shuffle(varying),
    ...rng.shuffle(ATTRS.filter((a) => !varying.includes(a))),
  ];
  for (const attr of attrOrder) candidates.push(...rng.shuffle(mutate(correct, attr)));
  const wrong: IqGlyph[] = [];
  const take = (g: IqGlyph) => {
    const key = glyphKey(g);
    if (!seen.has(key) && wrong.length < 5) {
      seen.add(key);
      wrong.push(g);
    }
  };
  candidates.forEach(take);
  // Two-attribute distractors if single changes ran out (rare at level 1).
  for (let i = 0; wrong.length < 5 && i < 40; i++) {
    const a = rng.pick(attrOrder);
    const b = rng.pick(attrOrder);
    const first = rng.pick(mutate(correct, a));
    const second = mutate(first, b);
    if (second.length > 0) take(rng.pick(second));
  }
  const options = rng.shuffle([correct, ...wrong]);
  return {
    stem: { t: 'grid', cells },
    options: options.map((g): IqFig => ({ t: 'glyph', g })),
    correct: options.findIndex((g) => glyphKey(g) === glyphKey(correct)),
  };
}
