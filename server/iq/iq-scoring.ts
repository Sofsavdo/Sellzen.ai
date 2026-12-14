import { IQ_SKILL_OF, type IqLevel, type IqSkill } from '../../src/lib/iqTypes';
import { type IqKeyEntry } from './iq-bank';

/**
 * Item difficulty (b, on the standard-normal ability scale) by level. These are PROVISIONAL a-priori
 * values from the construction of the items; they are re-fitted from real play data (docs/iq-test.md).
 */
export const LEVEL_DIFFICULTY: Record<IqLevel, number> = {
  1: -2.2,
  2: -1.1,
  3: 0,
  4: 1.1,
  5: 2.2,
};
/** Discrimination shared by all items (2-parameter logistic model with a guessing floor). */
const DISCRIMINATION = 1.2;
const IQ_MEAN = 100;
const IQ_SD = 15;
export const IQ_MIN = 55;
export const IQ_MAX = 145;

const prob = (theta: number, b: number, options: number): number => {
  const c = 1 / Math.max(2, options);
  return c + (1 - c) / (1 + Math.exp(-1.7 * DISCRIMINATION * (theta - b)));
};

const cdf = (z: number): number => {
  // Abramowitz-Stegun normal CDF
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p =
    d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
};

export interface IqEstimate {
  iq: number;
  low: number;
  high: number;
  /** Share of the population (0-100) the score is above, under the normal model. */
  percentile: number;
  correct: number;
  answered: number;
  total: number;
  bySkill: Record<IqSkill, { correct: number; total: number }>;
  byLevel: Record<number, { correct: number; total: number }>;
}

/**
 * Expected-a-posteriori ability estimate from which items were solved, on a grid, with a standard
 * normal prior; mapped to the deviation-IQ scale (mean 100, SD 15) and clipped to 55-145.
 * Unanswered items count as wrong (the usual rule for a power test).
 */
export function estimateIq(key: IqKeyEntry[], answers: unknown): IqEstimate {
  const given = Array.isArray(answers) ? answers : [];
  const solved = key.map((k, i) => {
    const a = given[i];
    return typeof a === 'number' && Number.isInteger(a) && a === k.correct;
  });
  const answered = key.filter((_, i) => {
    const a = given[i];
    return typeof a === 'number' && Number.isInteger(a) && a >= 0 && a < key[i]!.options;
  }).length;

  let sum = 0;
  let sum1 = 0;
  let sum2 = 0;
  for (let step = -400; step <= 400; step++) {
    const theta = step / 100;
    let logL = (-theta * theta) / 2;
    key.forEach((k, i) => {
      const p = prob(theta, LEVEL_DIFFICULTY[k.level], k.options);
      logL += Math.log(solved[i] ? p : 1 - p);
    });
    const w = Math.exp(logL);
    sum += w;
    sum1 += w * theta;
    sum2 += w * theta * theta;
  }
  const mean = sum1 / sum;
  const sd = Math.sqrt(Math.max(0, sum2 / sum - mean * mean));
  const clip = (v: number) => Math.min(IQ_MAX, Math.max(IQ_MIN, Math.round(v)));
  const iq = clip(IQ_MEAN + IQ_SD * mean);

  const bySkill = {
    reasoning: { correct: 0, total: 0 },
    quantitative: { correct: 0, total: 0 },
    spatial: { correct: 0, total: 0 },
  };
  const byLevel: Record<number, { correct: number; total: number }> = {};
  key.forEach((k, i) => {
    const skill = bySkill[IQ_SKILL_OF[k.kind]];
    skill.total += 1;
    const lvl = (byLevel[k.level] ??= { correct: 0, total: 0 });
    lvl.total += 1;
    if (solved[i]) {
      skill.correct += 1;
      lvl.correct += 1;
    }
  });
  return {
    iq,
    low: clip(IQ_MEAN + IQ_SD * (mean - 1.96 * sd)),
    high: clip(IQ_MEAN + IQ_SD * (mean + 1.96 * sd)),
    percentile: Math.round(cdf((iq - IQ_MEAN) / IQ_SD) * 1000) / 10,
    correct: solved.filter(Boolean).length,
    answered,
    total: key.length,
    bySkill,
    byLevel,
  };
}
