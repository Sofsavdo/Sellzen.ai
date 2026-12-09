// To'liq Digital SAT simulyatsiyasi: 4 modul (Reading & Writing 2 × 27 savol / 32 daq, Math 2 × 22 savol / 35 daq) + 10 daqiqa tanaffus.
// Savollar Sellzen'ning original mashq bankidan (satPractice), har imtihonda boshqacha aralashtiriladi va takrorlanmaydi. Modullar moslashmaydi va SAT bali taxmin qilinmaydi.
import { SAT_MATH, SAT_RW, type SatItem } from '../content/satPractice';
import type { ItemAnswer } from './lessons';

export interface SatModule { id: 'rw1' | 'rw2' | 'm1' | 'm2'; name: string; section: 'rw' | 'math'; questions: number; minutes: number }
export const SAT_MODULES: SatModule[] = [
  { id: 'rw1', name: 'Reading and Writing · 1', section: 'rw', questions: 27, minutes: 32 },
  { id: 'rw2', name: 'Reading and Writing · 2', section: 'rw', questions: 27, minutes: 32 },
  { id: 'm1', name: 'Math · 1', section: 'math', questions: 22, minutes: 35 },
  { id: 'm2', name: 'Math · 2', section: 'math', questions: 22, minutes: 35 },
];
export const BREAK_MIN = 10;

export interface FullSatState {
  startedAt: number;
  picks: Record<string, number[]>;            // modul → bank indekslari
  step: number;                               // 0..3 — modul; 4 — tugadi
  moduleEndsAt: number | null;                // joriy modul tugash vaqti
  breakEndsAt?: number | null;                // tanaffus (rw2 dan keyin)
  answers: Record<string, ItemAnswer[]>;      // modul → javoblar
}
const KEY = 'sellzen.fullsat.v1';
export function loadFullSat(): FullSatState | null {
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null') as FullSatState | null; return j && j.picks && typeof j.step === 'number' ? j : null; } catch { return null; }
}
export function saveFullSat(s: FullSatState | null): void {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* saqlab bo'lmadi */ }
}

/** Mavzular navbat bilan (barqaror aralashma): har modulda mavzular teng taqsimlanadi, savollar takrorlanmaydi. */
export function pickModules(rand: () => number): Record<string, number[]> {
  const shuffle = <T,>(a: T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };
  const split = (bank: SatItem[], sizes: number[]): number[][] => {
    const domains = [...new Set(bank.map((x) => x.domain))];
    const lanes = domains.map((d) => shuffle(bank.map((x, i) => (x.domain === d ? i : -1)).filter((i) => i >= 0)));
    const order: number[] = [];
    for (let k = 0; order.length < bank.length; k++) for (const l of lanes) if (l[k] !== undefined) order.push(l[k]!);
    const out: number[][] = []; let at = 0;
    for (const n of sizes) { out.push(order.slice(at, at + n)); at += n; }
    return out;
  };
  const [rw1, rw2] = split(SAT_RW, [27, 27]); const [m1, m2] = split(SAT_MATH, [22, 22]);
  return { rw1: rw1!, rw2: rw2!, m1: m1!, m2: m2! };
}
export const bankOf = (m: SatModule): SatItem[] => (m.section === 'rw' ? SAT_RW : SAT_MATH);
