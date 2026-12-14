import { type IqFig, type IqGlyph } from '../../src/lib/iqTypes';
import { ARROW, HOOK, SEMICIRCLE, TRIANGLE, flipH, glyph, glyphKey } from './iq-glyph';
import { type BuiltItem } from './iq-matrix';
import { type Rng } from './iq-rng';

type Step =
  { k: 'rot'; by: number } | { k: 'flip' } | { k: 'fill' } | { k: 'size' } | { k: 'count' };

function apply(g: IqGlyph, step: Step): IqGlyph {
  switch (step.k) {
    case 'rot':
      return { ...g, a: (g.a + step.by) % 8 };
    case 'flip':
      return flipH(g);
    case 'fill':
      return { ...g, f: (g.f + 1) % 3 };
    case 'size':
      return { ...g, z: g.z === 2 ? 0 : g.z + 1 };
    case 'count':
      return { ...g, n: g.n === 3 ? 1 : g.n + 1 };
  }
}

const applyAll = (g: IqGlyph, steps: Step[]) => steps.reduce(apply, g);

/** A pool of oriented shapes whose rotation and mirror image are visible. */
const ORIENTED = [ARROW, TRIANGLE, SEMICIRCLE, HOOK];

/**
 * Figural analogy "A is to B as C is to ?": the same change turns A into B and must turn C into
 * the answer. Higher levels combine more changes (turn, mirror, fill, size, count).
 */
export function buildAnalogy(rng: Rng, level: number): BuiltItem {
  for (let attempt = 0; attempt < 100; attempt++) {
    const steps: Step[] = [];
    const rotStep = (): Step => ({ k: 'rot', by: rng.pick([2, 4, 6]) });
    if (level === 1) steps.push(rng.pick<Step>([rotStep(), { k: 'fill' }]));
    else if (level === 2)
      steps.push(rng.pick<Step>([rotStep(), { k: 'flip' }, { k: 'size' }, { k: 'count' }]));
    else if (level === 3)
      steps.push(rotStep(), rng.pick<Step>([{ k: 'fill' }, { k: 'size' }, { k: 'count' }]));
    else if (level === 4)
      steps.push(rng.pick<Step>([rotStep(), { k: 'flip' }]), { k: 'fill' }, { k: 'size' });
    else
      steps.push(
        rotStep(),
        { k: 'fill' },
        { k: 'count' },
        rng.pick<Step>([{ k: 'size' }, { k: 'flip' }]),
      );

    const shapeA = rng.pick(ORIENTED);
    const shapeC = level >= 4 ? rng.pick(ORIENTED.filter((s) => s !== shapeA)) : shapeA;
    const startAngle = rng.pick([1, 2, 3, 5]);
    const a = glyph(shapeA, rng.int(1, 2), rng.int(0, 1), rng.int(0, 2), startAngle, rng.int(0, 1));
    const c = glyph(
      level >= 4 ? shapeC : rng.pick(ORIENTED.filter((s) => s !== shapeA)),
      rng.int(1, 2),
      rng.int(0, 1),
      rng.int(0, 2),
      rng.pick([1, 3, 6, 7]),
      rng.int(0, 1),
    );
    const b = applyAll(a, steps);
    const answer = applyAll(c, steps);
    // Every step must visibly change both pairs, otherwise the rule is not recoverable.
    if (glyphKey(a) === glyphKey(b) || glyphKey(c) === glyphKey(answer)) continue;
    if (steps.some((s) => glyphKey(applyAll(a, [s])) === glyphKey(a))) continue;
    if (steps.some((s) => glyphKey(applyAll(c, [s])) === glyphKey(c))) continue;

    // Distractors: apply only some of the steps, a different turn, or the right steps to A's shape.
    const wrongSets: Step[][] = [];
    steps.forEach((_, i) => wrongSets.push(steps.filter((__, j) => j !== i)));
    const turned = steps.map((s): Step =>
      s.k === 'rot' ? { k: 'rot', by: s.by === 2 ? 6 : 2 } : s,
    );
    wrongSets.push(turned);
    wrongSets.push([...steps, rng.pick<Step>([{ k: 'fill' }, { k: 'size' }])]);
    const seen = new Set([glyphKey(answer)]);
    const wrong: IqGlyph[] = [];
    for (const set of rng.shuffle(wrongSets)) {
      const g = applyAll(c, set);
      const key = glyphKey(g);
      if (!seen.has(key) && wrong.length < 4) {
        seen.add(key);
        wrong.push(g);
      }
    }
    for (let i = 0; wrong.length < 4 && i < 60; i++) {
      const g = applyAll(answer, [
        rng.pick<Step>([{ k: 'fill' }, { k: 'size' }, { k: 'count' }, rotStep(), { k: 'flip' }]),
      ]);
      const key = glyphKey(g);
      if (!seen.has(key)) {
        seen.add(key);
        wrong.push(g);
      }
    }
    if (wrong.length < 4) continue;
    const options = rng.shuffle([answer, ...wrong]);
    return {
      stem: { t: 'analogy', a, b, c },
      options: options.map((g): IqFig => ({ t: 'glyph', g })),
      correct: options.findIndex((g) => glyphKey(g) === glyphKey(answer)),
    };
  }
  throw new Error('analogy generation failed');
}

type Attr = 's' | 'n' | 'z' | 'f';
const VALUES: Record<Attr, number[]> = {
  s: [0, 1, 2, 3, 4, 5],
  n: [1, 2, 3],
  z: [0, 1, 2],
  f: [0, 1, 2],
};

/**
 * "Which one does not belong?" Four figures share a property, one breaks it. The other properties
 * vary at random (more of them at higher levels) and never form a competing 4-and-1 split.
 */
export function buildOdd(rng: Rng, level: number): BuiltItem {
  for (let attempt = 0; attempt < 300; attempt++) {
    const attrs = rng.shuffle(['s', 'n', 'z', 'f'] as Attr[]);
    const rule = attrs[0]!;
    const noise = level === 1 ? 0 : Math.min(3, level - 1);
    const noisy = attrs.slice(1, 1 + noise);
    const odd = rng.int(0, 4);
    const common = rng.pick(VALUES[rule]);
    const differ = rng.pick(VALUES[rule].filter((v) => v !== common));
    const base = glyph(
      rng.pick(VALUES.s),
      rng.pick(VALUES.n),
      rng.pick(VALUES.z),
      rng.pick(VALUES.f),
    );

    const items: IqGlyph[] = [];
    for (let i = 0; i < 5; i++) {
      const g: IqGlyph = { ...base };
      g[rule] = i === odd ? differ : common;
      for (const attr of noisy) g[attr] = rng.pick(VALUES[attr]);
      items.push(g);
    }
    let ok = true;
    // No noise property may split the five into 4 + 1 (that would be a second answer).
    for (const attr of noisy) {
      const counts = new Map<number, number>();
      for (const g of items) counts.set(g[attr], (counts.get(g[attr]) ?? 0) + 1);
      if ([...counts.values()].includes(4)) ok = false;
    }
    // With no noise the four matching figures are identical on purpose; otherwise all must differ.
    if (noise > 0 && new Set(items.map(glyphKey)).size < 5) ok = false;
    if (!ok) continue;
    return {
      stem: null,
      options: items.map((g): IqFig => ({ t: 'glyph', g })),
      correct: odd,
    };
  }
  throw new Error('odd-one-out generation failed');
}
