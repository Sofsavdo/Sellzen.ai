import { type IqFig } from '../../src/lib/iqTypes';
import { type BuiltItem } from './iq-matrix';
import { type Rng } from './iq-rng';

type Cell = [number, number];

const norm = (cells: Cell[]): Cell[] => {
  const minR = Math.min(...cells.map((c) => c[0]));
  const minC = Math.min(...cells.map((c) => c[1]));
  return cells
    .map(([r, c]): Cell => [r - minR, c - minC])
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]);
};
const key = (cells: Cell[]) =>
  norm(cells)
    .map((c) => c.join(','))
    .join(';');
const rotate = (cells: Cell[]): Cell[] => norm(cells.map(([r, c]): Cell => [c, -r]));
const mirror = (cells: Cell[]): Cell[] => norm(cells.map(([r, c]): Cell => [r, -c]));
const orientations = (cells: Cell[]): Cell[][] => {
  const out = [norm(cells)];
  for (let i = 0; i < 3; i++) out.push(rotate(out[i]!));
  return out;
};

/** A random connected shape of `size` cells. */
function randomPolyomino(rng: Rng, size: number): Cell[] {
  const cells: Cell[] = [[0, 0]];
  const has = (r: number, c: number) => cells.some((x) => x[0] === r && x[1] === c);
  while (cells.length < size) {
    const [r, c] = rng.pick(cells);
    const [dr, dc] = rng.pick<Cell>([
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]);
    if (!has(r + dr, c + dc)) cells.push([r + dr, c + dc]);
  }
  return norm(cells);
}

const extent = (cells: Cell[]) =>
  Math.max(...cells.map((c) => c[0]), ...cells.map((c) => c[1])) + 1;

/** Moves one end cell elsewhere: looks alike but is a different shape. */
function altered(rng: Rng, cells: Cell[]): Cell[] | null {
  for (let i = 0; i < 40; i++) {
    const out = cells.map((c): Cell => [...c]);
    out.splice(rng.int(0, out.length - 1), 1);
    const [r, c] = rng.pick(out);
    const [dr, dc] = rng.pick<Cell>([
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]);
    if (out.some((x) => x[0] === r + dr && x[1] === c + dc)) continue;
    out.push([r + dr, c + dc]);
    const n = norm(out);
    // must stay connected
    const seen = new Set<string>([n[0]!.join(',')]);
    const stack = [n[0]!];
    while (stack.length > 0) {
      const [cr, cc] = stack.pop()!;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as Cell[]) {
        const nb = n.find((x) => x[0] === cr + a && x[1] === cc + b);
        if (nb && !seen.has(nb.join(','))) {
          seen.add(nb.join(','));
          stack.push(nb);
        }
      }
    }
    if (seen.size === n.length) return n;
  }
  return null;
}

const poly = (cells: Cell[], size: number): IqFig => ({ t: 'poly', cells, size });

/**
 * Mental rotation: which option is the target turned (not flipped)? The shape has no mirror
 * symmetry, so mirror images are always wrong. Higher levels use bigger shapes and look-alikes.
 */
export function buildRotation(rng: Rng, level: number): BuiltItem {
  const cellsFor = [0, 5, 5, 6, 7, 8][level]!;
  for (let attempt = 0; attempt < 300; attempt++) {
    const target = randomPolyomino(rng, cellsFor);
    const turns = orientations(target).map(key);
    // chiral: its mirror image is not one of its own turns
    if (turns.includes(key(mirror(target)))) continue;
    const size = Math.max(extent(target), 3) + 0;
    const grid = Math.max(size, 4);

    const answer = rng.pick(orientations(target).slice(1));
    const wrong: Cell[][] = [];
    const used = new Set([key(answer)]);
    const mirrorTurns = rng.shuffle(orientations(mirror(target)));
    const mirrorCount = level <= 2 ? 3 : level === 3 ? 2 : 2;
    for (const m of mirrorTurns) {
      if (wrong.length < mirrorCount && !used.has(key(m))) {
        used.add(key(m));
        wrong.push(m);
      }
    }
    const altCount = level <= 2 ? 0 : level === 3 ? 1 : 2;
    for (let i = 0; i < altCount * 10 && wrong.length < mirrorCount + altCount; i++) {
      const alt = altered(rng, rng.pick(orientations(target)));
      if (!alt) continue;
      const own = orientations(alt).map(key);
      if (own.some((k) => turns.includes(k)) || own.some((k) => used.has(k))) continue;
      used.add(key(alt));
      wrong.push(rng.pick(orientations(alt)));
    }
    if (wrong.length < mirrorCount + altCount) continue;
    const all = rng.shuffle([answer, ...wrong]);
    const g = Math.max(grid, ...all.map(extent));
    return {
      stem: poly(target, g),
      options: all.map((cells) => poly(cells, g)),
      correct: all.findIndex((c) => key(c) === key(answer)),
    };
  }
  throw new Error('rotation generation failed');
}
