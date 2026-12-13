import type { TrackId } from './lib/types';
import { L } from './i18n';

export const FREE_GAMES_PER_DAY = Infinity; // o'yinlar bepul va cheksiz (pullik API ishlatmaydi)

// Eski alohida obunalar (exam/grammar/mocks) endi sotilmaydi: tariflar SALE_PLANS'da, ular shu bo'limlarni ochadi.
export const TRACK_NAME: Record<TrackId, string> = {
  exam: L('Imtihon tayyorgarligi'),
  grammar: 'Grammar',
  mocks: L('Mock testlar'),
  voice: L('Premium: ovozli ustoz'),
  lang: L('Tillar: A2 va kasb modullari'),
};

// ---------------- Tariflar (owner qarori 2026-11-15, MONETIZATION_SPEC §7; 2026-11-17 dan saytda) ----------------
// Narxlar ma'lumot sifatida: Railway'da PLAN_PRICE_GENERAL / PLAN_PRICE_EXAM / PLAN_PRICE_ALL (so'm/oy) bilan almashtiriladi.
// Har bir tarif ichki bo'limlarni (TrackId) ochadi; eski alohida obunalar (exam/grammar/mocks) ham amal qilishda davom etadi.
export type PlanId = 'general' | 'exam' | 'all' | 'premium';
export interface SalePlan {
  id: PlanId; title: string; short: string; monthlyUzs: number; usd: string; tracks: TrackId[]; recommended?: boolean;
  voiceMin: number; writing: number; speaking: number; features: string[];
  /** VIP: kunlik ovozli suhbat daqiqasi (voiceMin = oylik jami, kunlik × 30) */
  voiceDaily?: number;
  /** Sotuvda emas (eski obunachilar uchun amal qiladi): Exam Preparation */
  legacy?: boolean;
}
// ---------------- Tariflar (egasi qarori, 2026-12-02): Free · Starter · Premium · VIP ----------------
// Starter = eski General English + «Tillar» (barcha chet tillari). Premium = eski Exam Preparation + All Access. VIP = eski Premium.
// Ichki identifikatorlar (general / all / premium) va bazadagi obunalar (subscriptions.track) O'ZGARMAGAN — eski obunachilar avtomatik yangi tarifda.
// Exam Preparation (exam) va «Tillar» (lang) endi sotilmaydi, lekin ilgari olinganlari muddati tugaguncha ishlaydi.
// Limit raqamlari (ovozli daqiqa, AI baholash soni) va narx admin panelda o'zgaradi: ilova ochilganda serverdan olinadi
// (applyServerLimits) va "features" matni shu raqamlardan quriladi — e'lon qilingan va haqiqiy limit doim bir xil.
const voiceLine = (n: number) => (n > 0 ? L('Sellzen bilan ovozli suhbat: {0} daqiqa / oy (≈ kuniga {1})', [n, Math.max(1, Math.round(n / 30))]) : L('Sellzen bilan ovozli suhbat: {0} daqiqa / oy', [n]));
export const SALE_PLANS: SalePlan[] = [
  {
    id: 'general', title: 'Starter', short: L('Ingliz tili darslari va barcha chet tillari — kunlik cheklovsiz.'), monthlyUzs: 69_000, usd: '$5.99',
    tracks: ['grammar', 'mocks', 'lang'], voiceMin: 30, writing: 0, speaking: 0,
    get features() { return [L('General English A1–C2 — kunlik cheklovsiz'), L('Barcha chet tillari: nemis, koreys, rus, turk — hamma darajalar'), voiceLine(this.voiceMin), L('Grammar, xatolar ustida ishlash va kunlik reja')].concat(this.writing > 0 ? [L('AI Writing baholash: {0} ta / oy', [this.writing])] : [], this.speaking > 0 ? [L('AI Speaking baholash: {0} ta / oy', [this.speaking])] : []); },
  },
  {
    id: 'exam', title: 'Exam Preparation', short: L('IELTS, CEFR (Multilevel) va SAT: bo‘limlar bo‘yicha tayyorgarlik va AI baholash.'), monthlyUzs: 99_000, usd: '$7.99', legacy: true,
    tracks: ['exam', 'mocks'], voiceMin: 60, writing: 10, speaking: 10,
    get features() { return [L('IELTS kursi, CEFR va SAT — kunlik cheklovsiz'), ...(this.writing > 0 ? [L('AI Writing baholash: {0} ta / oy', [this.writing])] : []), ...(this.speaking > 0 ? [L('AI Speaking baholash (to‘liq mock): {0} ta / oy', [this.speaking])] : []), voiceLine(this.voiceMin)]; },
  },
  {
    id: 'all', title: 'Premium', short: L('Starter’dagi hamma narsa + IELTS, CEFR va SAT tayyorgarligi va AI baholash.'), monthlyUzs: 129_000, usd: '$9.99',
    tracks: ['exam', 'grammar', 'mocks', 'lang'], voiceMin: 80, writing: 20, speaking: 20, recommended: true,
    get features() { return [L('Starter’dagi hamma narsa'), L('IELTS, CEFR (Multilevel) va SAT — kunlik cheklovsiz'), ...(this.writing > 0 ? [L('AI Writing baholash: {0} ta / oy', [this.writing])] : []), ...(this.speaking > 0 ? [L('AI Speaking baholash: {0} ta / oy', [this.speaking])] : []), voiceLine(this.voiceMin), L('Barcha Sellzen xarakterlari')]; },
  },
  {
    // Egasi (2026-11-26): "AI ustozni cheksiz qilib yoqish uchun kattaroq tarif" → 499 000 so'm/oy; ovoz daqiqasi 2026-12-01 dan kuniga 15 (jonli xarajat ≈ $0,058/daq); eng yuqori AI baholash limitlari.
    // 2026-12-02 dan nomi — VIP. Daqiqa, narx va limitlar admin panelda (PREMIUM_DAILY_MINUTES, PLAN_PRICE_PREMIUM, PLAN_PREMIUM_*).
    id: 'premium', title: 'VIP', short: L('Premium’dagi hamma narsa + har kuni Sellzen ustoz bilan uzoq ovozli suhbat.'), monthlyUzs: 499_000, usd: '$38.99', legacy: true,
    tracks: ['exam', 'grammar', 'mocks', 'voice', 'lang'], voiceMin: 450, voiceDaily: 15, writing: 60, speaking: 60,
    get features() { return [L('Sellzen bilan ovozli suhbat: kuniga {0} daqiqa ({1} daqiqa / oy)', [this.voiceDaily ?? 15, this.voiceMin]), L('Premium’dagi hamma narsa'), L('Erkak yoki ayol ustoz, barcha xarakterlar'), ...(this.writing > 0 ? [L('AI Writing baholash: {0} ta / oy', [this.writing])] : []), ...(this.speaking > 0 ? [L('AI Speaking baholash: {0} ta / oy', [this.speaking])] : [])]; },
  },
];
/** Sotuvdagi tariflar: Starter (general) va Premium (all). Eski obunalar SALE_PLANS'da legacy sifatida qoladi. */
export const PLANS_ON_SALE: SalePlan[] = SALE_PLANS.filter((p) => !p.legacy);
// ---------------- «Tillar» (eski alohida tarif, 2026-12-02 dan Starter ichida; sotilmaydi, ilgari olinganlari ishlaydi) ----------------
// Tillar (nemis, koreys, rus) uchun ish vaqtidagi xarajat deyarli nol (tayyor kontent va audio), shuning uchun ovoz daqiqasi/AI kvotasi yo'q: sotiladigan narsa — kontent.
// All Access va Premium (exam + grammar obunasi) «Tillar»ni ham ochadi: alohida yozuv kerak emas (hasLangAccess). Narx — admin panelda (PLAN_PRICE_LANG),
// yoqish — LANG_PAYWALL: 0 = hammasi bepul, 1 = oldindan e'lon (hali bepul), 2 = A2+ pullik.
export type PayPlanId = PlanId | 'lang';
export interface LangPlan { id: 'lang'; title: string; short: string; monthlyUzs: number; usd: string; tracks: TrackId[]; features: string[] }
export const LANG_PLAN: LangPlan = {
  id: 'lang', title: 'Tillar', short: L('Nemis, koreys va rus tillari: barcha darajalar va kasb modullari — shartsiz.'), monthlyUzs: 79_000, usd: '$6.99', tracks: ['lang'],
  get features() { return [L('Barcha darslar: nemis, koreys, rus (A1, A2 va undan yuqori)'), L('Kasb modullari: qurilish, haydovchi va ombor, oshxona va mehmonxona, hamshiralik'), L('Gapirish mashqlari va nazorat testlari'), L('Tarifsiz ham: boshlanish bepul, qolgani — do‘st taklif qilib yoki bitta tilni to‘lab'), L('All Access va Premium ichida ham bor')]; },
};
/** Til ochish shartlari (server: admin panel, publicLimits.lang): paywall, bepul boshlanish (modul), A1 va A2+ uchun do'stlar va narx (bitta til). */
export const LANG_INFO = { paywall: 0 as 0 | 1 | 2, freeModules: 2, a1Friends: 2, a1Price: 15_000, a2Friends: 5, a2Price: 49_000 };
/** A2+ pullikmi (admin yoqqan). */
export const langPaywallOn = (): boolean => LANG_INFO.paywall === 2;

/** Bepul tarif raqamlari (landing va ogohlantirishlarda ko'rsatiladi). Server qiymati bilan yangilanadi. */
/** liveMinutesPerWeek — bepul ovozli suhbat haftasiga (egasi, 2026-11-27: kunlik bepul pullik tariflardan ko'p bo'lib qolardi) */
export const FREE_INFO = { lessonsPerDay: 1, firstDayLessons: 3, writingPerWeek: 0, speakingPerWeek: 0, liveMinutesPerWeek: 0, windowHours: 5, resetFriends: 1 };
export interface ServerLimits {
  free: typeof FREE_INFO;
  plans: Record<PlanId, { voiceMin: number; writing: number; speaking: number; voiceDaily?: number }>;
  /** Aksiya: Kun/Hafta pass (narx 0 — o'chiq) */
  passes?: { enabled: boolean; day: { price: number; voiceMin: number }; week: { price: number; voiceMin: number } };
  /** «Tillar»: paywall holati (0 — hammasi bepul, 1 — oldindan e'lon, 2 — A2+ pullik) */
  lang?: { paywall: number; freeModules?: number; a1Friends?: number; a1Price?: number; a2Friends?: number; a2Price?: number };
}
/** Serverdagi (admin paneldagi) limitlar va 30 kunlik narxlarni tariflarga yozadi. */
export function applyServerLimits(limits: ServerLimits | undefined, monthly?: Partial<Record<PayPlanId, number>>): void {
  for (const p of SALE_PLANS) {
    const l = limits?.plans?.[p.id];
    if (l) { p.voiceMin = l.voiceMin; p.writing = l.writing; p.speaking = l.speaking; if (l.voiceDaily !== undefined) p.voiceDaily = l.voiceDaily; }
    const m = monthly?.[p.id];
    if (typeof m === 'number' && m > 0) p.monthlyUzs = m;
  }
  if (limits?.free) Object.assign(FREE_INFO, limits.free);
  const lm = monthly?.lang; if (typeof lm === 'number' && lm > 0) LANG_PLAN.monthlyUzs = lm;
  if (limits?.lang) {
    const g = limits.lang;
    LANG_INFO.paywall = g.paywall === 2 ? 2 : g.paywall === 1 ? 1 : 0;
    for (const k of ['freeModules', 'a1Friends', 'a1Price', 'a2Friends', 'a2Price'] as const) { const v = g[k]; if (typeof v === 'number' && v >= 0) LANG_INFO[k] = v; }
  }
}
export interface PeriodDef { days: number; label: string; note?: string }
export const SALE_PERIODS: PeriodDef[] = [{ days: 30, label: L('1 oy') }, { days: 90, label: L('3 oy'), note: '−10%' }, { days: 365, label: L('12 oy'), note: L('2 oy bepul') }];
/** 3 oy = 3 × oylik × 0,9 (mingga pastga yaxlitlanadi); 12 oy = 10 × oylik. */
export function periodPrice(monthly: number, days: number): number {
  if (days === 30) return monthly;
  if (days === 90) return Math.floor((monthly * 3 * 0.9) / 1000) * 1000;
  if (days === 365) return monthly * 10;
  throw new Error('period');
}
/** Qulflangan bo'limni ochadigan eng arzon tarif. */
export const planForTrack = (t: TrackId): PlanId => (t === 'exam' ? 'all' : 'general');
