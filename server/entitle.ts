// Server tomonidagi huquqlar va AI baholash kvotasi (MONETIZATION_SPEC §7, AI_COST_CONTROL_SPEC).
// Obuna holati faqat serverdagi subscriptions jadvalidan olinadi — mijozdagi "plan" belgilariga ishonilmaydi.
import type { DatabaseSync } from 'node:sqlite';
import type { PlanId } from '../src/config';
import { ApiError, byToken } from './db';
import { freeAssessKey } from './freeQuota';
import { refundTaste, takeTaste } from './taste';
import { settingValue } from './settings';

/** Faol tarif: voice + exam + grammar → premium, exam + grammar → all, faqat exam → exam, faqat grammar → general. */
export function planOf(db: DatabaseSync, playerId: number, now = Date.now()): PlanId | null {
  const rows = db.prepare('SELECT track FROM subscriptions WHERE player_id = ? AND until > ?').all(playerId, now) as { track: string }[];
  const has = (t: string) => rows.some((r) => r.track === t);
  return has('voice') && has('exam') && has('grammar') ? 'premium' : has('exam') && has('grammar') ? 'all' : has('exam') ? 'exam' : has('grammar') ? 'general' : null;
}

/** Barcha chet tillari (shartsiz) huquqi: Starter va undan yuqori (grammar bo'limi: Starter, Premium, VIP, Kun/Hafta pass) yoki eski «Tillar» obunasi. Mijoz qoidasi bilan bir xil (src/lib/entitlement.ts hasLangAccess). */
export function hasLangAccess(db: DatabaseSync, playerId: number, now = Date.now()): boolean {
  const rows = db.prepare('SELECT track FROM subscriptions WHERE player_id = ? AND until > ?').all(playerId, now) as { track: string }[];
  const has = (t: string) => rows.some((r) => r.track === t);
  return has('lang') || has('grammar');
}

/** Egasi qarori (2026-12-08): xarajatli AI (Sellzen ustoz suhbati, savol-javob, dars fikri) faqat tarifdagilar va xodimlar uchun. */
export function requirePaidAi(db: DatabaseSync, playerId: number, staff: boolean, now = Date.now()): void {
  if (staff || planOf(db, playerId, now) !== null) return;
  throw new ApiError(402, 'Sellzen ustoz va AI imkoniyatlari tarif bilan ochiladi.');
}

export type AssessKind = 'writing' | 'speaking';
/** Oylik kvota: tarifdagi son (standart EXAM 10, ALL 20; GENERAL va bepul — 0). Admin panelda o'zgartiriladi (PLAN_<TARIF>_<TUR>). */
export const assessLimit = (plan: PlanId | null, kind: AssessKind): number => (plan ? settingValue(`PLAN_${plan.toUpperCase()}_${kind.toUpperCase()}`) : 0);
const monthKey = (kind: string, now: number) => `assess-${kind}:${new Date(now).toISOString().slice(0, 7)}`;

/** Baholashdan OLDIN chaqiriladi: tarif va oylik kvota tekshiriladi va 1 ta band qilinadi. Xato bo'lsa refundAssessment. */
export function useAssessment(db: DatabaseSync, token: string, kind: AssessKind, now = Date.now()): { playerId: number; used: number; limit: number } {
  const p = byToken(db, token);
  const name = kind === 'writing' ? 'Writing' : 'Speaking';
  const paidLimit = assessLimit(planOf(db, p.id, now), kind);
  // Egasi qarori (2026-12-08): AI baholash bepul tarifda yopiq — faqat tarif bilan (sozlamadan qat'i nazar).
  const limit = paidLimit;
  if (limit <= 0) {
    if (takeTaste(db, p.id, kind, now)) return { playerId: p.id, used: 1, limit: 1 }; // bir martalik tatib ko'rish (tasdiqlangan hisob)
    throw new ApiError(402, `AI ${name} baholash tarif bilan ochiladi (Premium va VIP).`);
  }
  const key = monthKey(kind, now);
  const row = db.prepare('SELECT calls FROM ai_usage WHERE player_id = ? AND day = ?').get(p.id, key) as { calls: number } | undefined;
  const used = row?.calls ?? 0;
  if (used >= limit) throw new ApiError(429, `Bu oylik AI ${name} baholash limiti tugadi (${limit} ta).`);
  db.prepare('INSERT INTO ai_usage (player_id, day, calls) VALUES (?, ?, 1) ON CONFLICT(player_id, day) DO UPDATE SET calls = calls + 1').run(p.id, key);
  return { playerId: p.id, used: used + 1, limit };
}
export function refundAssessment(db: DatabaseSync, playerId: number, kind: AssessKind, now = Date.now()): void {
  if (assessLimit(planOf(db, playerId, now), kind) <= 0) { refundTaste(db, playerId, kind); return; } // tatib ko'rish qaytariladi
  const key = assessLimit(planOf(db, playerId, now), kind) > 0 ? monthKey(kind, now) : freeAssessKey(kind, now);
  db.prepare('UPDATE ai_usage SET calls = MAX(0, calls - 1) WHERE player_id = ? AND day = ?').run(playerId, key);
}
export function assessmentUsage(db: DatabaseSync, playerId: number, now = Date.now()): Record<AssessKind, { used: number; limit: number; period: 'month' | 'week' }> {
  const plan = planOf(db, playerId, now);
  const one = (k: AssessKind) => {
    const paid = assessLimit(plan, k) > 0;
    const key = paid ? monthKey(k, now) : freeAssessKey(k, now);
    const used = (db.prepare('SELECT calls FROM ai_usage WHERE player_id = ? AND day = ?').get(playerId, key) as { calls: number } | undefined)?.calls ?? 0;
    return { used, limit: paid ? assessLimit(plan, k) : 0, period: paid ? 'month' as const : 'week' as const };
  };
  return { writing: one('writing'), speaking: one('speaking') };
}
