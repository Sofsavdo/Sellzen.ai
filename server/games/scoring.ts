// Toza ball qoidalari (Davra'dan: apps/api/src/modules/blitz/blitz-scoring.ts va word-top-rules.ts), mijozga ishonilmaydi:
// mijoz faqat tanlov va har savol ekranda turgan vaqtni yuboradi, ballni server hisoblaydi.
import { buildable, letterCounts, norm } from './pools';

export const BASE_POINTS = 10;
export const MAX_SPEED_BONUS = 10;
/** Variant tanlashda tezlik bonusi 5 soniyada, harflardan so'z yig'ishda 10 soniyada nolga tushadi. */
export const SPEED_WINDOW_MS = 5_000;
export const TILES_WINDOW_MS = 10_000;
/** Savolni o'qib, 300 ms dan tez javob berib bo'lmaydi; so'zni harflardan 700 ms dan tez yig'ib bo'lmaydi. */
export const MIN_HUMAN_ANSWER_MS = 300;
export const MIN_HUMAN_TILES_MS = 700;
/** Server va mijoz soati raund davomida ozgina farq qilishi mumkin. */
export const TIME_TOLERANCE_MS = 3_000;

export interface RoundOpts { durationMs: number; elapsedMs: number }
export interface RoundOutcome { score: number; correct: number; answered: number; flags: string[]; wrong: string[] }

export function speedBonus(ms: number, window = SPEED_WINDOW_MS): number {
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.max(0, Math.round(MAX_SPEED_BONUS * (1 - ms / window)));
}

/** Javoblar tartib bilan olinadi, har savol bir marta; raund vaqtidan keyin boshlangan javoblar hisobga olinmaydi.
 *  Imkonsiz tezlik — natija belgilanadi (XP va reytingsiz). */
function scoreRound<A extends { q?: unknown; ms?: unknown }>(
  ids: readonly string[], submitted: unknown, opts: RoundOpts & { minMs: number; window: number },
  isRight: (id: string, a: A) => boolean,
): RoundOutcome {
  const flags: string[] = [];
  const answers = Array.isArray(submitted) ? (submitted.slice(0, 300) as A[]) : [];
  const known = new Set(ids);
  const seen = new Set<string>();
  const wrong: string[] = [];
  let score = 0, correct = 0, answered = 0, clock = 0;
  for (const a of answers) {
    if (!a || typeof a !== 'object' || typeof a.q !== 'string' || !known.has(a.q) || seen.has(a.q)) continue;
    const ms = typeof a.ms === 'number' && Number.isFinite(a.ms) ? Math.max(0, a.ms) : NaN;
    if (Number.isNaN(ms)) continue;
    clock += ms;
    if (clock > opts.durationMs + TIME_TOLERANCE_MS) break;
    seen.add(a.q);
    answered += 1;
    if (ms < opts.minMs && !flags.includes('too_fast')) flags.push('too_fast');
    if (isRight(a.q, a)) { correct += 1; score += BASE_POINTS + speedBonus(ms, opts.window); } else wrong.push(a.q);
  }
  // Mijoz serverda o'tgan vaqtdan ko'p javob bergan bo'lishi mumkin emas
  if (clock > opts.elapsedMs + TIME_TOLERANCE_MS) flags.push('time_mismatch');
  return { score, correct, answered, flags, wrong };
}

/** Blits va kunlik chaqiruv: 4 variantdan biri. */
export function scoreChoice(key: readonly { id: string; correct: number }[], submitted: unknown, opts: RoundOpts): RoundOutcome {
  const k = new Map(key.map((e) => [e.id, e.correct]));
  return scoreRound<{ q?: unknown; choice?: unknown; ms?: unknown }>(key.map((e) => e.id), submitted, { ...opts, minMs: MIN_HUMAN_ANSWER_MS, window: SPEED_WINDOW_MS },
    (id, a) => a.choice === k.get(id));
}

/** So'z top (tarjima): yig'ilgan so'z kalit bilan solishtiriladi. */
export function scoreTiles(key: readonly { id: string; answer: string }[], submitted: unknown, opts: RoundOpts): RoundOutcome {
  const k = new Map(key.map((e) => [e.id, e.answer]));
  return scoreRound<{ q?: unknown; text?: unknown; ms?: unknown }>(key.map((e) => e.id), submitted, { ...opts, minMs: MIN_HUMAN_TILES_MS, window: TILES_WINDOW_MS },
    (id, a) => typeof a.text === 'string' && norm(a.text.slice(0, 40)) === k.get(id));
}

/** So'z top (harflar): 3 harfli so'z 10, 4 harfli 20 ... ; urug' so'zning o'zi uchun qo'shimcha 50. */
export const SEED_BONUS = 50;
export const wordPoints = (word: string, min: number): number => Math.max(0, [...word].length - min + 1) * 10;

export interface LettersOutcome { score: number; accepted: string[]; rejected: number; usedSeed: boolean }
export function scoreLetters(valid: readonly string[], seed: string, submitted: unknown, min: number): LettersOutcome {
  const known = new Set(valid);
  const letters = letterCounts(seed);
  const raw = Array.isArray(submitted) ? submitted.slice(0, 300) : [];
  const accepted: string[] = [];
  const seen = new Set<string>();
  let rejected = 0;
  for (const item of raw) {
    const w = typeof item === 'string' ? norm(item.slice(0, 40)) : '';
    if ([...w].length < min || seen.has(w) || !known.has(w) || !buildable(w, letters)) { rejected += 1; continue; }
    seen.add(w);
    accepted.push(w);
  }
  const usedSeed = seen.has(seed);
  return { score: accepted.reduce((s, w) => s + wordPoints(w, min), 0) + (usedSeed ? SEED_BONUS : 0), accepted, rejected, usedSeed };
}
