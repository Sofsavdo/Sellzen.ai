// Server tomonidagi huquqlar va AI baholash kvotasi (MONETIZATION_SPEC §7, AI_COST_CONTROL_SPEC).
// Obuna holati faqat serverdagi subscriptions jadvalidan olinadi — mijozdagi "plan" belgilariga ishonilmaydi.
import type { DatabaseSync } from 'node:sqlite';
import type { PlanId } from '../src/config';
import { ApiError, byToken } from './db';
import { freeAssessKey } from './freeQuota';
import { refundTaste, takeTaste } from './taste';
import { addPack, packLeft, takePack } from './packs';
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
  if (packLeft(db, playerId, 'voice') >= 5) return; // bepul o'quvchi ovoz paketi sotib olgan (2026-12-15): ustoz shu daqiqalar bilan ochiq
  throw new ApiError(402, 'Sellzen ustoz va AI imkoniyatlari tarif bilan ochiladi.');
}

export type AssessKind = 'writing' | 'speaking';
/** Oylik kvota: tarifdagi son (standart EXAM 10, ALL 20; GENERAL va bepul — 0). Admin panelda o'zgartiriladi (PLAN_<TARIF>_<TUR>). */
export const assessLimit = (plan: PlanId | null, kind: AssessKind): number => (plan ? settingValue(`PLAN_${plan.toUpperCase()}_${kind.toUpperCase()}`) : 0);
const monthKey = (kind: string, now: number) => `assess-${kind}:${new Date(now).toISOString().slice(0, 7)}`;

/** Baholashdan OLDIN chaqiriladi: tarif va oylik kvota tekshiriladi va 1 ta band qilinadi. Xato bo'lsa refundAssessment. */
export function useAssessment(db: DatabaseSync, token: string, kind: AssessKind, now = Date.now()): { playerId: number; used: number; limit: number; pack?: boolean } {
  const p = byToken(db, token);
  const name = kind === 'writing' ? 'Writing' : 'Speaking';
  const plan = planOf(db, p.id, now);
  const limit = assessLimit(plan, kind); // egasi qarori (2026-12-08): bepul tarifda yopiq — faqat tarif bilan
  const key = monthKey(kind, now);
  const used = limit > 0 ? ((db.prepare('SELECT calls FROM ai_usage WHERE player_id = ? AND day = ?').get(p.id, key) as { calls: number } | undefined)?.calls ?? 0) : 0;
  if (limit > 0 && used < limit) {
    db.prepare('INSERT INTO ai_usage (player_id, day, calls) VALUES (?, ?, 1) ON CONFLICT(player_id, day) DO UPDATE SET calls = calls + 1').run(p.id, key);
    return { playerId: p.id, used: used + 1, limit };
  }
  // Oylik limit tugadi (yoki tarifda yo'q): sotib olingan qo'shimcha paket
  if (plan && takePack(db, p.id, kind, 1) > 0) return { playerId: p.id, used, limit, pack: true };
  if (limit <= 0) {
    if (takeTaste(db, p.id, kind, now)) return { playerId: p.id, used: 1, limit: 1 }; // bir martalik tatib ko'rish (tasdiqlangan hisob)
    throw new ApiError(402, `AI ${name} baholash tarif bilan ochiladi (Premium va VIP).`);
  }
  throw new ApiError(429, `Bu oylik AI ${name} baholash limiti tugadi (${limit} ta).`);
}
export function refundAssessment(db: DatabaseSync, playerId: number, kind: AssessKind, now = Date.now(), packed = false): void {
  if (packed) { addPack(db, playerId, kind, 1); return; } // paketdan ayirilgan baholash qaytariladi
  if (assessLimit(planOf(db, playerId, now), kind) <= 0) { refundTaste(db, playerId, kind); return; } // tatib ko'rish qaytariladi
  const key = assessLimit(planOf(db, playerId, now), kind) > 0 ? monthKey(kind, now) : freeAssessKey(kind, now);
  db.prepare('UPDATE ai_usage SET calls = MAX(0, calls - 1) WHERE player_id = ? AND day = ?').run(playerId, key);
}
export function assessmentUsage(db: DatabaseSync, playerId: number, now = Date.now()): Record<AssessKind, { used: number; limit: number; period: 'month' | 'week'; pack: number }> {
  const plan = planOf(db, playerId, now);
  const one = (k: AssessKind) => {
    const paid = assessLimit(plan, k) > 0;
    const key = paid ? monthKey(k, now) : freeAssessKey(k, now);
    const used = (db.prepare('SELECT calls FROM ai_usage WHERE player_id = ? AND day = ?').get(playerId, key) as { calls: number } | undefined)?.calls ?? 0;
    return { used, limit: paid ? assessLimit(plan, k) : 0, period: paid ? 'month' as const : 'week' as const };
  };
  return { writing: { ...one('writing'), pack: packLeft(db, playerId, 'writing') }, speaking: { ...one('speaking'), pack: packLeft(db, playerId, 'speaking') } };
}
