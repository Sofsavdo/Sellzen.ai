import { IQ_KINDS, type IqItem, type IqKind, type IqLevel } from '../../src/lib/iqTypes';
import { buildAnalogy, buildOdd } from './iq-figural';
import { buildFigSeries, buildNumGrid, buildScales } from './iq-extra';
import { type BuiltItem, buildMatrix } from './iq-matrix';
import { Rng } from './iq-rng';
import { buildLetter, buildNumber } from './iq-series';
import { buildRotation } from './iq-spatial';

const BUILDERS: Record<IqKind, (rng: Rng, level: number) => BuiltItem> = {
  matrix: buildMatrix,
  number: buildNumber,
  letter: buildLetter,
  analogy: buildAnalogy,
  rotation: buildRotation,
  odd: buildOdd,
  figseries: buildFigSeries,
  numgrid: buildNumGrid,
  scales: buildScales,
};

export interface IqKeyEntry {
  kind: IqKind;
  level: IqLevel;
  correct: number;
  /** Number of options, for the chance level in scoring. */
  options: number;
}

export interface IqTest {
  items: IqItem[];
  key: IqKeyEntry[];
}

/** Five levels of five items: 25 tasks, about a quarter of an hour. */
export const IQ_TEST_LENGTH = 25;

/**
 * Kinds are dealt from a shuffled bag so every kind appears two or three times, never twice in a
 * row and never twice in one level: the test stays varied instead of repeating one picture type.
 */
function kindOrder(rng: Rng): IqKind[] {
  const out: IqKind[] = [];
  let bag: IqKind[] = [];
  for (let level = 0; level < 5; level++) {
    const inLevel = new Set<IqKind>();
    for (let slot = 0; slot < 5; slot++) {
      if (bag.length === 0) bag = rng.shuffle(IQ_KINDS);
      let at = bag.findIndex((k) => k !== out[out.length - 1] && !inLevel.has(k));
      if (at < 0) {
        bag = [...bag, ...rng.shuffle(IQ_KINDS)];
        at = bag.findIndex((k) => k !== out[out.length - 1] && !inLevel.has(k));
      }
      const kind = bag.splice(at, 1)[0]!;
      inLevel.add(kind);
      out.push(kind);
    }
  }
  return out;
}

/** Builds the whole test from a seed: five levels of five varied tasks, easy to hard. */
export function buildIqTest(seed: number): IqTest {
  const rng = new Rng(seed);
  const items: IqItem[] = [];
  const key: IqKeyEntry[] = [];
  kindOrder(rng).forEach((kind, i) => {
    const level = (Math.floor(i / 5) + 1) as IqLevel;
    const built = BUILDERS[kind](rng, level);
    items.push({ id: `i${i + 1}`, kind, level, stem: built.stem, options: built.options });
    key.push({ kind, level, correct: built.correct, options: built.options.length });
  });
  return { items, key };
}
