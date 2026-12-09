// To'liq CEFR / SAT mock: har turdagi BIRINCHI mock bepul (sinab ko'rish), keyingilari Premium (exam) tarifi bilan (egasi ruxsati, 2026-12-09).
// Bo'limma-bo'lim mashqlar, Reading/Listening testlari va o'yinlar bepul qoladi. Hisob shu qurilmada saqlanadi (yumshoq cheklov).
import { hasTrack, type PlanState } from './entitlement';

export type FullMockKind = 'cefr' | 'sat';
const key = (k: FullMockKind): string => `sellzen.freeFullMock.${k}`;
export const freeFullMocksUsed = (k: FullMockKind): number => { try { return Number(localStorage.getItem(key(k))) || 0; } catch { return 0; } };
export const FREE_FULL_MOCKS = 1;
/** Yangi to'liq mock boshlash mumkinmi: Premium (exam) obunasi yoki bepul birinchi mock hali ishlatilmagan. */
export const fullMockAllowed = (k: FullMockKind, p: PlanState, now = Date.now(), used = freeFullMocksUsed(k)): boolean => hasTrack(p, 'exam', now) || used < FREE_FULL_MOCKS;
export const noteFullMockStarted = (k: FullMockKind, p: PlanState, now = Date.now()): void => {
  if (hasTrack(p, 'exam', now)) return;
  try { localStorage.setItem(key(k), String(freeFullMocksUsed(k) + 1)); } catch { /* saqlab bo'lmadi */ }
};
