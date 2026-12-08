// To'liq CEFR (Milliy sertifikat) imtihoni simulyatsiyasi: 4 bo'lim ketma-ket. Holat qurilmada saqlanadi (server sessiyasi va sertifikat yo'q — bu mashq).
import { listeningTests, readingTests } from '../content/mockTests';
import type { ResultRecord } from './storage';

export interface FullCefrState { startedAt: number; setId: string; listeningId: string; readingId: string; writingDone?: boolean; speakingDone?: boolean; writingPassed?: number; speakingPct?: number }
const KEY = 'sellzen.fullcefr.v1';

export function loadFullCefr(): FullCefrState | null {
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null') as FullCefrState | null; return j && j.startedAt && j.listeningId && j.readingId ? j : null; } catch { return null; }
}
export function saveFullCefr(s: FullCefrState | null): void {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* saqlab bo'lmadi */ }
}
/** Imtihon davom etayotgan bo'lsa, yozma yoki og'zaki bo'lim natijasini yozadi. */
export function markFullCefr(patch: Partial<Pick<FullCefrState, 'writingDone' | 'speakingDone' | 'writingPassed' | 'speakingPct'>>): void {
  const s = loadFullCefr(); if (!s) return;
  saveFullCefr({ ...s, ...patch });
}

/** CEFR mock testlari ichidan o'quvchi hali topshirmaganini tanlaydi; hammasi topshirilgan bo'lsa — eng avval topshirilganini. */
export function pickCefrTests(results: Pick<ResultRecord, 'kind' | 'title' | 'date'>[]): { listeningId: string; readingId: string } {
  const pick = <T extends { id: string; title: string }>(list: T[], kind: 'reading' | 'listening'): T => {
    const done = results.filter((r) => r.kind === kind);
    return list.find((t) => !done.some((r) => r.title === t.title))
      ?? [...list].sort((a, b) => Date.parse(done.find((r) => r.title === a.title)?.date ?? '0') - Date.parse(done.find((r) => r.title === b.title)?.date ?? '0'))[0]!;
  };
  return {
    listeningId: pick(listeningTests.filter((t) => t.exam === 'cefr'), 'listening').id,
    readingId: pick(readingTests.filter((t) => t.exam === 'cefr'), 'reading').id,
  };
}
