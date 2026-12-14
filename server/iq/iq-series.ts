import { type BuiltItem } from './iq-matrix';
import { type Rng } from './iq-rng';

const SHOWN = 6;

/** The shown terms plus the hidden next one, for a rule at a level. */
function numberTerms(rng: Rng, level: number): number[] {
  const len = SHOWN + 1;
  const make = (fn: (i: number) => number) => Array.from({ length: len }, (_, i) => fn(i));
  switch (level) {
    case 1: {
      const start = rng.int(2, 20);
      const d = rng.int(2, 9);
      return make((i) => start + d * i);
    }
    case 2: {
      const kind = rng.int(0, 2);
      if (kind === 0) {
        const start = rng.int(1, 5);
        return make((i) => start * 2 ** i);
      }
      if (kind === 1) {
        const start = rng.int(1, 3);
        return make((i) => start * 3 ** i);
      }
      const start = rng.int(1, 15);
      const a = rng.int(2, 6);
      const b = a + rng.int(1, 4);
      return make((i) => start + Math.ceil(i / 2) * b + Math.floor(i / 2) * a);
    }
    case 3: {
      if (rng.int(0, 1) === 0) {
        const start = rng.int(1, 10);
        const d = rng.int(1, 3);
        const k = rng.int(1, 3);
        let v = start;
        return make((i) => {
          if (i > 0) v += d + k * (i - 1);
          return v;
        });
      }
      const c = rng.int(-3, 6);
      const off = rng.int(1, 4);
      return make((i) => (i + off) ** 2 + c);
    }
    case 4: {
      const kind = rng.int(0, 2);
      if (kind === 0) {
        const s1 = rng.int(1, 12);
        const s2 = rng.int(20, 40);
        const d1 = rng.int(2, 5);
        const d2 = -rng.int(2, 5);
        return make((i) => (i % 2 === 0 ? s1 + d1 * (i / 2) : s2 + d2 * ((i - 1) / 2)));
      }
      if (kind === 1) {
        const a = rng.int(1, 4);
        const b = rng.int(2, 6);
        const out = [a, b];
        while (out.length < len) out.push(out[out.length - 1]! + out[out.length - 2]!);
        return out;
      }
      const mul = rng.pick([2, 3]);
      const add = rng.pick([-1, 1, 2]);
      const out = [rng.int(1, 4)];
      while (out.length < len) out.push(out[out.length - 1]! * mul + add);
      return out;
    }
    default: {
      const kind = rng.int(0, 2);
      if (kind === 0) {
        const add = rng.int(2, 7);
        const out = [rng.int(1, 6)];
        for (let i = 1; i < len; i++) out.push(i % 2 === 1 ? out[i - 1]! + add : out[i - 1]! * 2);
        return out;
      }
      if (kind === 1) {
        const start = rng.int(1, 9);
        let v = start;
        return make((i) => {
          if (i > 0) v += 2 ** (i - 1);
          return v;
        });
      }
      const c = rng.int(-4, 6);
      return make((i) => (i + 1) ** 3 + c);
    }
  }
}

function numberOptions(rng: Rng, terms: number[]): { options: number[]; correct: number } {
  const answer = terms[terms.length - 1]!;
  const prev = terms[terms.length - 2]!;
  const prev2 = terms[terms.length - 3]!;
  const lastDiff = answer - prev;
  const naive = prev + (prev - prev2); // "keep adding the last step"
  const pool = [
    answer + 1,
    answer - 1,
    answer + 2,
    answer - 2,
    naive,
    prev + Math.abs(lastDiff) + 1,
    answer + Math.abs(lastDiff),
    answer - Math.abs(lastDiff),
    answer + 10,
    answer - 10,
    Math.round(answer * 1.1) + 1,
  ];
  const seen = new Set<number>([answer]);
  const wrong: number[] = [];
  for (const v of rng.shuffle(pool)) {
    if (v > 0 && !seen.has(v) && wrong.length < 4) {
      seen.add(v);
      wrong.push(v);
    }
  }
  for (let n = 3; wrong.length < 4; n++) {
    const v = answer + rng.pick([1, -1]) * n;
    if (v > 0 && !seen.has(v)) {
      seen.add(v);
      wrong.push(v);
    }
  }
  const options = rng.shuffle([answer, ...wrong]);
  return { options, correct: options.indexOf(answer) };
}

/** "2, 4, 8, 16, 32, 64, ?" with five numeric options. */
export function buildNumber(rng: Rng, level: number): BuiltItem {
  let terms = numberTerms(rng, level);
  for (let i = 0; i < 20 && terms.some((v) => v < 0 || v > 99_999); i++) {
    terms = numberTerms(rng, level);
  }
  const { options, correct } = numberOptions(rng, terms);
  return {
    stem: { t: 'text', text: `${terms.slice(0, SHOWN).join(', ')}, ?` },
    options: options.map((v) => ({ t: 'text', text: String(v) })),
    correct,
  };
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function letterPositions(rng: Rng, level: number): number[] {
  const len = SHOWN + 1;
  for (let attempt = 0; attempt < 200; attempt++) {
    let out: number[] = [];
    switch (level) {
      case 1: {
        const d = rng.int(1, 3);
        const s = rng.int(0, 25 - d * len);
        out = Array.from({ length: len }, (_, i) => s + d * i);
        break;
      }
      case 2: {
        const a = rng.int(1, 2);
        const b = rng.int(2, 3);
        const s = rng.int(0, 6);
        out = [s];
        for (let i = 1; i < len; i++) out.push(out[i - 1]! + (i % 2 === 1 ? a : b));
        break;
      }
      case 3: {
        const s = rng.int(0, 3);
        out = [s];
        for (let i = 1; i < len; i++) out.push(out[i - 1]! + i);
        break;
      }
      case 4: {
        const s1 = rng.int(0, 8);
        const s2 = rng.int(17, 25);
        out = Array.from({ length: len }, (_, i) => (i % 2 === 0 ? s1 + i / 2 : s2 - (i - 1) / 2));
        break;
      }
      default: {
        const s1 = rng.int(0, 5);
        const s2 = rng.int(18, 25);
        out = Array.from({ length: len }, (_, i) =>
          i % 2 === 0 ? s1 + (i / 2) * 2 : s2 - ((i - 1) / 2) * 3,
        );
      }
    }
    if (out.every((v) => v >= 0 && v <= 25)) return out;
  }
  return Array.from({ length: len }, (_, i) => i * 2);
}

/** "B, D, F, H, J, L, ?" with five letter options. */
export function buildLetter(rng: Rng, level: number): BuiltItem {
  const pos = letterPositions(rng, level);
  const answer = pos[pos.length - 1]!;
  const seen = new Set([answer]);
  const wrong: number[] = [];
  const near = [1, -1, 2, -2, 3, -3, 4];
  for (const d of rng.shuffle(near)) {
    const v = answer + d;
    if (v >= 0 && v <= 25 && !seen.has(v) && wrong.length < 4) {
      seen.add(v);
      wrong.push(v);
    }
  }
  for (let v = 0; wrong.length < 4 && v < 26; v++) {
    if (!seen.has(v)) {
      seen.add(v);
      wrong.push(v);
    }
  }
  const options = rng.shuffle([answer, ...wrong]);
  return {
    stem: {
      t: 'text',
      text: `${pos
        .slice(0, SHOWN)
        .map((p) => ALPHABET[p])
        .join(', ')}, ?`,
    },
    options: options.map((p) => ({ t: 'text', text: ALPHABET[p]! })),
    correct: options.indexOf(answer),
  };
}
