import { type IqFig, type IqGlyph } from '../lib/iqTypes';
import { useId } from 'react';

const INK = '#1d1740';
const PAPER = '#ffffff';

/** Outline of a shape around (0,0) with radius r; the hook is deliberately lopsided. */
function Shape({ s, r, fill }: { s: number; r: number; fill: string }) {
  const common = { fill, stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' as const };
  switch (s) {
    case 0:
      return <circle r={r} {...common} />;
    case 1:
      return <rect x={-r} y={-r} width={2 * r} height={2 * r} {...common} />;
    case 2:
      return (
        <polygon points={`0,${-r} ${r * 0.9},${r * 0.8} ${-r * 0.9},${r * 0.8}`} {...common} />
      );
    case 3:
      return <polygon points={`0,${-r} ${r},0 0,${r} ${-r},0`} {...common} />;
    case 4: {
      const pts = Array.from({ length: 5 }, (_, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
        return `${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`;
      });
      return <polygon points={pts.join(' ')} {...common} />;
    }
    case 5: {
      const w = r * 0.38;
      return (
        <polygon
          points={`${-w},${-r} ${w},${-r} ${w},${-w} ${r},${-w} ${r},${w} ${w},${w} ${w},${r} ${-w},${r} ${-w},${w} ${-r},${w} ${-r},${-w} ${-w},${-w}`}
          {...common}
        />
      );
    }
    case 6:
      return (
        <polygon
          points={`0,${-r} ${r * 0.85},${r * 0.05} ${r * 0.32},${r * 0.05} ${r * 0.32},${r} ${-r * 0.32},${r} ${-r * 0.32},${r * 0.05} ${-r * 0.85},${r * 0.05}`}
          {...common}
        />
      );
    case 7:
      return <path d={`M ${-r} ${r * 0.5} A ${r} ${r} 0 0 1 ${r} ${r * 0.5} Z`} {...common} />;
    default:
      return (
        <polygon
          points={`${-r},${-r} ${-r * 0.2},${-r} ${-r * 0.2},${r * 0.2} ${r},${r * 0.2} ${r},${r} ${-r},${r}`}
          {...common}
        />
      );
  }
}

const BASE_R = [14, 20, 27];
const SPREAD: Record<number, number> = { 1: 1, 2: 0.78, 3: 0.6 };
const SPOTS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-20, 0],
    [20, 0],
  ],
  3: [
    [0, -20],
    [-20, 18],
    [20, 18],
  ],
};

/** One glyph centred on (cx, cy) inside a 100x100 cell. `hatch` is the id of the shared hatch pattern. */
function GlyphAt({ g, cx, cy, hatch }: { g: IqGlyph; cx: number; cy: number; hatch: string }) {
  const r = (BASE_R[g.z] ?? 20) * (SPREAD[g.n] ?? 1);
  const fill = g.f === 0 ? PAPER : g.f === 1 ? `url(#${hatch})` : INK;
  return (
    <g transform={`translate(${cx} ${cy})`}>
      {(SPOTS[g.n] ?? SPOTS[1]!).map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${g.a * 45}) scale(${g.m ? -1 : 1} 1)`}>
          <Shape s={g.s} r={r} fill={fill} />
        </g>
      ))}
    </g>
  );
}

function Defs({ id }: { id: string }) {
  return (
    <defs>
      <pattern
        id={id}
        width="7"
        height="7"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width="7" height="7" fill={PAPER} />
        <line x1="0" y1="0" x2="0" y2="7" stroke={INK} strokeWidth="3" />
      </pattern>
    </defs>
  );
}

const Question = ({ x, y }: { x: number; y: number }) => (
  <text
    x={x}
    y={y + 14}
    textAnchor="middle"
    fontSize="44"
    fontWeight="800"
    fill="#8f7bff"
    fontFamily="system-ui, sans-serif"
  >
    ?
  </text>
);

const Arrow = ({ x, y }: { x: number; y: number }) => (
  <path
    d={`M ${x - 14} ${y} H ${x + 10} M ${x + 2} ${y - 8} L ${x + 12} ${y} L ${x + 2} ${y + 8}`}
    stroke={INK}
    strokeWidth="4"
    fill="none"
    strokeLinecap="round"
    strokeLinejoin="round"
  />
);

/** Draws one figure of an item (stem or option); text figures are plain text. */
export function IqFigure({ fig, label }: { fig: IqFig; label: string }) {
  const id = useId().replace(/:/g, '');
  const hatch = `h${id}`;
  if (fig.t === 'text') return <span className="iq-text">{fig.text}</span>;
  if (fig.t === 'glyph') {
    return (
      <svg viewBox="0 0 100 100" role="img" aria-label={label} className="iq-svg">
        <Defs id={hatch} />
        <GlyphAt g={fig.g} cx={50} cy={50} hatch={hatch} />
      </svg>
    );
  }
  if (fig.t === 'grid') {
    return (
      <svg viewBox="0 0 306 306" role="img" aria-label={label} className="iq-svg iq-svg-wide">
        <Defs id={hatch} />
        <rect
          x="1"
          y="1"
          width="304"
          height="304"
          rx="10"
          fill={PAPER}
          stroke={INK}
          strokeWidth="2"
        />
        {[1, 2].map((i) => (
          <g key={i} stroke="#cfcbe6" strokeWidth="1.5">
            <line x1={i * 102} y1="6" x2={i * 102} y2="300" />
            <line x1="6" y1={i * 102} x2="300" y2={i * 102} />
          </g>
        ))}
        {fig.cells.map((g, i) => {
          const cx = (i % 3) * 102 + 51;
          const cy = Math.floor(i / 3) * 102 + 51;
          return g ? (
            <GlyphAt key={i} g={g} cx={cx} cy={cy} hatch={hatch} />
          ) : (
            <Question key={i} x={cx} y={cy - 6} />
          );
        })}
      </svg>
    );
  }
  if (fig.t === 'analogy') {
    return (
      <svg viewBox="0 0 270 215" role="img" aria-label={label} className="iq-svg iq-svg-wide">
        <Defs id={hatch} />
        <GlyphAt g={fig.a} cx={50} cy={52} hatch={hatch} />
        <Arrow x={135} y={52} />
        <GlyphAt g={fig.b} cx={220} cy={52} hatch={hatch} />
        <GlyphAt g={fig.c} cx={50} cy={162} hatch={hatch} />
        <Arrow x={135} y={162} />
        <Question x={220} y={156} />
        <line x1="8" y1="107" x2="262" y2="107" stroke="#cfcbe6" strokeWidth="1.5" />
      </svg>
    );
  }
  if (fig.t === 'seq') {
    const n = fig.items.length;
    return (
      <svg
        viewBox={`0 0 ${(n + 1) * 100} 100`}
        role="img"
        aria-label={label}
        className="iq-svg iq-svg-wide"
      >
        <Defs id={hatch} />
        <rect
          x="1"
          y="1"
          width={(n + 1) * 100 - 2}
          height="98"
          rx="10"
          fill={PAPER}
          stroke={INK}
          strokeWidth="2"
        />
        {fig.items.map((g, i) => (
          <GlyphAt key={i} g={g} cx={50 + i * 100} cy={50} hatch={hatch} />
        ))}
        <Question x={50 + n * 100} y={44} />
      </svg>
    );
  }
  if (fig.t === 'ngrid') {
    return (
      <svg viewBox="0 0 300 204" role="img" aria-label={label} className="iq-svg iq-svg-wide">
        <rect
          x="1"
          y="1"
          width="298"
          height="202"
          rx="10"
          fill={PAPER}
          stroke={INK}
          strokeWidth="2"
        />
        {[1, 2].map((i) => (
          <g key={i} stroke="#cfcbe6" strokeWidth="1.5">
            <line x1={i * 100} y1="6" x2={i * 100} y2="198" />
            <line x1="6" y1={i * 68} x2="294" y2={i * 68} />
          </g>
        ))}
        {fig.rows.map((row, r) =>
          row.map((v, c) =>
            v === null ? (
              <Question key={`${r}${c}`} x={c * 100 + 50} y={r * 68 + 22} />
            ) : (
              <text
                key={`${r}${c}`}
                x={c * 100 + 50}
                y={r * 68 + 46}
                textAnchor="middle"
                fontSize="34"
                fontWeight="800"
                fill={INK}
                fontFamily="system-ui, sans-serif"
              >
                {v}
              </text>
            ),
          ),
        )}
      </svg>
    );
  }
  if (fig.t === 'eqs') {
    const rows = [
      ...fig.eqs.map((e) => ({ terms: e.terms, total: String(e.total) })),
      { terms: fig.ask, total: '?' },
    ];
    // each symbol is its own picture: circle, square, triangle
    const symbol = (s: number): IqGlyph => ({
      s: [0, 1, 2][s]!,
      n: 1,
      z: 0,
      f: [2, 1, 0][s]!,
      a: 0,
      m: 0,
    });
    return (
      <svg
        viewBox={`0 0 300 ${rows.length * 56 + 8}`}
        role="img"
        aria-label={label}
        className="iq-svg iq-svg-wide"
      >
        <Defs id={hatch} />
        <rect
          x="1"
          y="1"
          width="298"
          height={rows.length * 56 + 6}
          rx="10"
          fill={PAPER}
          stroke={INK}
          strokeWidth="2"
        />
        {rows.map((row, r) => {
          const cy = r * 56 + 32;
          const width = row.terms.length * 44 + (row.terms.length - 1) * 4 + 70;
          const x0 = 150 - width / 2;
          return (
            <g key={r}>
              {r === rows.length - 1 && (
                <line
                  x1="14"
                  y1={cy - 28}
                  x2="286"
                  y2={cy - 28}
                  stroke="#cfcbe6"
                  strokeWidth="1.5"
                />
              )}
              {row.terms.map((s, i) => (
                <g key={i}>
                  <GlyphAt g={symbol(s)} cx={x0 + 22 + i * 48} cy={cy} hatch={hatch} />
                  {i < row.terms.length - 1 && (
                    <text
                      x={x0 + 22 + i * 48 + 24}
                      y={cy + 8}
                      textAnchor="middle"
                      fontSize="22"
                      fontWeight="800"
                      fill={INK}
                    >
                      +
                    </text>
                  )}
                </g>
              ))}
              <text
                x={x0 + row.terms.length * 48 + 2}
                y={cy + 10}
                fontSize="28"
                fontWeight="800"
                fill={row.total === '?' ? '#8f7bff' : INK}
                fontFamily="system-ui, sans-serif"
              >
                = {row.total}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }
  const cell = 100 / fig.size;
  const rows = Math.max(...fig.cells.map((c) => c[0])) + 1;
  const cols = Math.max(...fig.cells.map((c) => c[1])) + 1;
  // centre the shape in the square so options of different sizes look alike
  const dx = ((fig.size - cols) * cell) / 2;
  const dy = ((fig.size - rows) * cell) / 2;
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={label} className="iq-svg">
      {fig.cells.map(([r, c]) => (
        <rect
          key={`${r}-${c}`}
          x={c * cell + 1.5 + dx}
          y={r * cell + 1.5 + dy}
          width={cell - 3}
          height={cell - 3}
          rx="3"
          fill={INK}
        />
      ))}
    </svg>
  );
}
