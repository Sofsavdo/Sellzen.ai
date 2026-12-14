import { type IqFig, type IqGlyph } from '../../src/lib/iqTypes';
import { ARROW, HOOK, SEMICIRCLE, TRIANGLE, glyph, glyphKey } from './iq-glyph';
import { type BuiltItem } from './iq-matrix';
import { type Rng } from './iq-rng';

type Step = { k: 'rot'; by: number } | { k: 'fill' } | { k: 'size' } | { k: 'count' };

function apply(g: IqGlyph, step: Step): IqGlyph {
  switch (step.k) {
    case 'rot':
      return { ...g, a: (g.a + step.by) % 8 };
    case 'fill':
      return { ...g, f: (g.f + 1) % 3 };
    case 'size':
      return { ...g, z: (g.z + 1) % 3 };
    case 'count':
      return { ...g, n: (g.n % 3) + 1 };
  }
}
const applyAll = (g: IqGlyph, steps: Step[]) => steps.reduce(apply, g);

/**
 * "What comes next?" A figure changes by the same steps every time (turn, fill, size, count);
 * higher levels stack more changes and show fewer examples.
 */
export function buildFigSeries(rng: Rng, level: number): BuiltItem {
  for (let attempt = 0; attempt < 200; attempt++) {
    const rot: Step = { k: 'rot', by: rng.pick([1, 2, 3]) };
    const steps: Step[] =
      level === 1
        ? [rng.pick<Step>([rot, { k: 'fill' }, { k: 'count' }])]
        : level === 2
          ? [rng.pick<Step>([rot, { k: 'size' }, { k: 'count' }])]
          : level === 3
            ? [rot, rng.pick<Step>([{ k: 'fill' }, { k: 'count' }])]
            : level === 4
              ? [rot, { k: 'fill' }, rng.pick<Step>([{ k: 'size' }, { k: 'count' }])]
              : [rot, { k: 'fill' }, { k: 'size' }, { k: 'count' }];
    const shown = level <= 2 ? 3 : 4;
    const start = glyph(
      rng.pick([ARROW, TRIANGLE, SEMICIRCLE, HOOK]),
      rng.int(1, 2),
      rng.int(0, 1),
      rng.int(0, 2),
      rng.int(0, 7),
      rng.int(0, 1),
    );
    const seq: IqGlyph[] = [start];
    for (let i = 0; i < shown; i++) seq.push(applyAll(seq[i]!, steps));
    const answer = seq[shown]!;
    const items = seq.slice(0, shown);
    // all figures must differ from one another, or the rule cannot be read
    if (new Set(seq.map(glyphKey)).size < seq.length) continue;
    const last = items[shown - 1]!;
    const seen = new Set([glyphKey(answer)]);
    const wrong: IqGlyph[] = [];
    const add = (g: IqGlyph) => {
      const key = glyphKey(g);
      if (!seen.has(key) && wrong.length < 4) {
        seen.add(key);
        wrong.push(g);
      }
    };
    steps.forEach((_, i) =>
      add(
        applyAll(
          last,
          steps.filter((__, j) => j !== i),
        ),
      ),
    );
    add(applyAll(applyAll(last, steps), steps)); // one step too far
    add(last); // repeat of the last figure
    add(applyAll(last, [{ k: 'rot', by: 4 }]));
    for (let i = 0; wrong.length < 4 && i < 60; i++) {
      add(apply(answer, rng.pick<Step>([{ k: 'fill' }, { k: 'size' }, { k: 'count' }, rot])));
    }
    if (wrong.length < 4) continue;
    const options = rng.shuffle([answer, ...wrong]);
    return {
      stem: { t: 'seq', items },
      options: options.map((g): IqFig => ({ t: 'glyph', g })),
      correct: options.findIndex((g) => glyphKey(g) === glyphKey(answer)),
    };
  }
  throw new Error('figure series generation failed');
}

/**
 * A 3x3 table of numbers where every row follows one rule on its first two numbers to give the third;
 * the last number is missing.
 */
export function buildNumGrid(rng: Rng, level: number): BuiltItem {
  type Rule = (a: number, b: number) => number;
  const rules: Record<number, Rule[]> = {
    1: [(a, b) => a + b, (a, b) => a + 2 * b, (a, b) => 2 * a + b],
    2: [(a, b) => a * b, (a, b) => a * b + a, (a, b) => 2 * a - b],
    3: [(a, b) => a * b + b, (a, b) => a * a - b, (a, b) => a * 2 + b * 3],
    4: [(a, b) => a * a + b, (a, b) => (a + b) * 2 - a, (a, b) => a * b - (a + b)],
    5: [(a, b) => a * a - b * b + a, (a, b) => (a + b) * (a - 1), (a, b) => a * b * 2 - b],
  };
  for (let attempt = 0; attempt < 200; attempt++) {
    const rule = rng.pick(rules[level]!);
    const hi = level <= 2 ? 9 : 7;
    const rows: [number, number, number][] = [];
    const used = new Set<string>();
    while (rows.length < 3) {
      const a = rng.int(2, hi);
      const b = rng.int(1, hi);
      const key = `${a},${b}`;
      if (used.has(key)) continue;
      used.add(key);
      rows.push([a, b, rule(a, b)]);
    }
    const answer = rows[2]![2];
    if (rows.some((r) => r[2] < 0 || r[2] > 999) || answer <= 0) continue;
    const [a, b] = rows[2]!;
    const pool = [
      answer + 1,
      answer - 1,
      answer + 2,
      answer - 2,
      a + b,
      a * b,
      answer + a,
      answer - b,
      answer + 10,
      answer * 2,
    ];
    const seen = new Set([answer]);
    const wrong: number[] = [];
    for (const v of rng.shuffle(pool)) {
      if (v > 0 && !seen.has(v) && wrong.length < 4) {
        seen.add(v);
        wrong.push(v);
      }
    }
    for (let n = 3; wrong.length < 4; n++) {
      const v = answer + n;
      if (!seen.has(v)) {
        seen.add(v);
        wrong.push(v);
      }
    }
    const options = rng.shuffle([answer, ...wrong]);
    return {
      stem: {
        t: 'ngrid',
        rows: rows.map((r, i) => (i === 2 ? [r[0], r[1], null] : [...r])),
      },
      options: options.map((v): IqFig => ({ t: 'text', text: String(v) })),
      correct: options.indexOf(answer),
    };
  }
  throw new Error('number grid generation failed');
}

/**
 * Symbol equations ("circle + circle = 10"): work out what a symbol (or a sum of symbols) is worth.
 * The system is triangular, so there is exactly one solution.
 */
export function buildScales(rng: Rng, level: number): BuiltItem {
  for (let attempt = 0; attempt < 200; attempt++) {
    const count = level <= 1 ? 1 : level <= 3 ? 2 : 3;
    const vals = rng.shuffle([2, 3, 4, 5, 6, 7, 8, 9]).slice(0, count);
    const eqs: { terms: number[]; total: number }[] = [];
    const sum = (terms: number[]) => terms.reduce((s, t) => s + vals[t]!, 0);
    // symbol 0 is the circle, 1 the square, 2 the triangle (drawn by the web)
    const first = Array(rng.int(2, 3)).fill(0) as number[];
    eqs.push({ terms: first, total: sum(first) });
    let ask: number[];
    if (count === 1) {
      ask = [0];
    } else if (count === 2) {
      const t = level === 2 ? [0, 1] : [0, 0, 1];
      eqs.push({ terms: t, total: sum(t) });
      ask = level === 2 ? [1] : [1, 1];
    } else {
      const t1 = level === 4 ? [0, 1] : [0, 1, 1];
      eqs.push({ terms: t1, total: sum(t1) });
      const t2 = level === 4 ? [1, 2] : [1, 2, 2];
      eqs.push({ terms: t2, total: sum(t2) });
      ask = level === 4 ? [0, 1, 2] : [0, 2, 2];
    }
    const answer = sum(ask);
    const seen = new Set([answer]);
    const wrong: number[] = [];
    const pool = [
      answer + 1,
      answer - 1,
      answer + 2,
      answer - 2,
      answer + 3,
      answer - 3,
      answer * 2,
    ];
    for (const v of rng.shuffle(pool)) {
      if (v > 0 && !seen.has(v) && wrong.length < 4) {
        seen.add(v);
        wrong.push(v);
      }
    }
    if (wrong.length < 4) continue;
    const options = rng.shuffle([answer, ...wrong]);
    return {
      stem: { t: 'eqs', eqs, ask },
      options: options.map((v): IqFig => ({ t: 'text', text: String(v) })),
      correct: options.indexOf(answer),
    };
  }
  throw new Error('scales generation failed');
}
