// Obuna huquqi — bitta qoida (barcha sahifalar shuni ishlatadi). Server obunasi (planUntil) bo'lsa, muddat tugashi bilan yopiladi,
// keyingi server yangilanishini kutmasdan. planUntil yo'q bo'lsa — bu faqat demo rejimdagi qurilma belgisi.
import type { TrackId } from './types';

export interface PlanState { plan: Partial<Record<TrackId, boolean>>; planUntil: Partial<Record<TrackId, number | null>> }

export function hasTrack(p: PlanState, t: TrackId, now = Date.now()): boolean {
  const until = p.planUntil?.[t];
  return typeof until === 'number' ? until > now : !!p.plan[t];
}
export const hasAnyTrack = (p: PlanState, now = Date.now()): boolean => (['exam', 'grammar', 'mocks'] as const).some((t) => hasTrack(p, t, now));
/** Barcha chet tillari shartsiz: Starter va undan yuqori (grammar bo'limi) yoki eski «Tillar» obunasi. Server ham shu qoidani qo'llaydi (server/entitle.ts hasLangAccess). */
export const hasLangAccess = (p: PlanState, now = Date.now()): boolean => hasTrack(p, 'lang', now) || hasTrack(p, 'grammar', now);

/** Xarajatli AI (Sellzen ustoz va b.) ochiladigan tarif bormi — serverdagi planOf bilan bir xil (voice/exam/grammar). */
export const hasPaidAi = (p: PlanState, now = Date.now()): boolean => (['voice', 'exam', 'grammar'] as const).some((t) => hasTrack(p, t, now));
