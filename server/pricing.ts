import { LANG_PLAN, PLANS_ON_SALE, SALE_PERIODS, SALE_PLANS, periodPrice, type PayPlanId } from '../src/config';
import type { TrackId } from '../src/lib/types';

// Narxlar serverda belgilanadi (mijozdan kelgan summaga ishonilmaydi).
// Tariflar: src/config.ts SALE_PLANS (owner qarori, MONETIZATION_SPEC §7). Railway'da oylik narxni
// PLAN_PRICE_GENERAL / PLAN_PRICE_EXAM / PLAN_PRICE_ALL (so'm) bilan almashtirish mumkin (30 kunlik narx testi uchun).
export interface Period { days: number; label: string; note?: string }
export const PERIODS: Period[] = SALE_PERIODS;
/** Sotuvdagi tariflar: Starter (general) va Premium (all). Eski plan yozuvlari tracksOf orqali ishlaydi. */
export const PLAN_IDS: PayPlanId[] = PLANS_ON_SALE.map((p) => p.id);
/** Eski alohida obunalar (faqat qo'lda berish va mavjud yozuvlar uchun; endi sotilmaydi). */
export const TRACKS: TrackId[] = ['exam', 'grammar', 'mocks', 'voice', 'lang'];

export function monthlyPrice(plan: PayPlanId, env: NodeJS.ProcessEnv = process.env): number {
  const o = Number(env[`PLAN_PRICE_${plan.toUpperCase()}`]);
  if (Number.isFinite(o) && o >= 1000) return Math.round(o);
  return plan === 'lang' ? LANG_PLAN.monthlyUzs : SALE_PLANS.find((p) => p.id === plan)!.monthlyUzs;
}

export function priceFor(plan: PayPlanId, days: number, env: NodeJS.ProcessEnv = process.env): number {
  if (!PERIODS.some((p) => p.days === days)) throw new Error('period');
  return periodPrice(monthlyPrice(plan, env), days);
}

/** To'lov yozuvidagi nom → ochiladigan bo'limlar. Yangi to'lovlarda tarif (general/exam/all), eskilarida bo'lim nomi. */
export function tracksOf(planOrTrack: string): TrackId[] {
  if (planOrTrack === 'pass_day' || planOrTrack === 'pass_week') return ['grammar', 'mocks']; // Kun/Hafta pass = General English bo'limlari
  if (planOrTrack === 'lang') return LANG_PLAN.tracks;
  const sp = SALE_PLANS.find((p) => p.id === planOrTrack);
  if (sp) return sp.tracks;
  return (TRACKS as string[]).includes(planOrTrack) ? [planOrTrack as TrackId] : [];
}
export const isPlan = (x: string): x is PayPlanId => (PLAN_IDS as string[]).includes(x);

/** To'lov demo rejimi (tugma faqat shu qurilmada bo'limni ochadi, pul yo'q). Ishlab chiqarishda (NODE_ENV=production) faqat
 *  PAY_DEMO=1 aniq yozilganda yoqiladi — to'lov kalitlari tasodifan o'chib qolsa ham pullik bo'limlar "Demo" tugmasi bilan ochilmaydi.
 *  To'lov ulangan bo'lsa demo hech qachon yoqilmaydi. */
export function demoMode(env: Record<string, string | undefined>, paymentConfigured: boolean): boolean {
  if (paymentConfigured) return false;
  if (env.PAY_DEMO !== undefined) return env.PAY_DEMO === '1';
  return env.NODE_ENV !== 'production';
}
