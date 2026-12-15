// Admin paneldan boshqariladigan limitlar va narxlar. Ustunlik: admin saqlagan qiymat > Railway o'zgaruvchisi > koddagi standart.
// Saqlangan qiymat process.env ga yoziladi: limitni o'qiydigan kod (freeQuota, entitle, live, referral, pricing...) har chaqiruvda
// env'dan o'qiydi, shuning uchun o'zgarish serverni qayta ishga tushirmasdan darhol kuchga kiradi.
import type { DatabaseSync } from 'node:sqlite';
import { ApiError } from './db';

export type SettingGroup = 'free' | 'plans' | 'coach' | 'referral' | 'prices' | 'safety' | 'bot' | 'creator';
export interface SettingDef { key: string; group: SettingGroup; label: string; hint?: string; def: number; min: number; max: number; unit?: string; /** eski tarif (sotilmaydi): qiymati eski obunachilar uchun ishlaydi, admin panelda ko'rsatilmaydi */ legacy?: boolean }

/** Ro'yxat tartibi admin panelda ko'rinish tartibi. Yorliqlar o'zbekcha (admin panel ilova tilida tarjima qiladi). */
export const SETTINGS: SettingDef[] = [
  // Bepul tarif
  { key: 'FREE_LESSONS_PER_DAY', group: 'free', label: 'Har bepul oynada yangi darslar (har bir kurs)', hint: 'Oyna: quyidagi soat (standart 5). Foydalanuvchi oynadagi birinchi darsni ochganda boshlanadi', def: 2, min: 0, max: 50 },
  { key: 'FREE_FIRST_DAY_LESSONS', group: 'free', label: 'Kursdagi birinchi oynada bepul darslar (har bir kurs)', def: 3, min: 0, max: 50 },
  { key: 'FREE_WINDOW_HOURS', group: 'free', label: 'Bepul limit oynasi', hint: 'Limit har shuncha soatda yangilanadi (kirilmasa to‘planmaydi)', def: 5, min: 1, max: 48, unit: 'soat' },
  { key: 'FREE_RESET_FRIENDS', group: 'free', label: 'Limitni erta ochish uchun faol do‘stlar', hint: '0 — do‘st bilan ochish o‘chiq', def: 1, min: 0, max: 20 },
  { key: 'FREE_WRITING_PER_WEEK', group: 'free', label: 'Haftasiga bepul AI Writing baholash', hint: 'Yopiq: AI baholash faqat tarif bilan (bu sozlama ishlamaydi)', def: 0, min: 0, max: 50, legacy: true },
  { key: 'FREE_SPEAKING_PER_WEEK', group: 'free', label: 'Haftasiga bepul AI Speaking baholash', hint: 'Yopiq: AI baholash faqat tarif bilan (bu sozlama ishlamaydi)', def: 0, min: 0, max: 50, legacy: true },
  { key: 'LIVE_FREE_WEEKLY_MINUTES', group: 'free', label: 'Bepul ovozli suhbat (Sellzen), haftasiga', hint: 'Yopiq: jonli ustoz faqat tarif bilan (bu sozlama ishlamaydi)', def: 0, min: 0, max: 600, unit: 'min', legacy: true },
  { key: 'COACH_FREE_DAILY_ANSWERS', group: 'free', label: 'Kuniga bepul ovozli javoblar (matnli suhbatda)', hint: 'Obunachining oylik ovoz daqiqalari tugagach, Sellzen suhbatidagi ovozli javoblar kuniga shuncha', def: 0, min: 0, max: 500 },
  // Tatib ko'rish (bir martalik AI sinovi, tasdiqlangan hisoblar uchun)
  { key: 'TASTE_WRITING', group: 'free', label: 'Tatib ko‘rish: bepul AI Writing baholash (umrbod)', hint: 'Tasdiqlangan hisobga bir marta. 0 — o‘chiq. Xarajat ≈ $0,05', def: 1, min: 0, max: 5 },
  { key: 'TASTE_SPEAKING', group: 'free', label: 'Tatib ko‘rish: bepul AI Speaking baholash (umrbod)', hint: '0 — o‘chiq. Xarajat ≈ $0,15', def: 1, min: 0, max: 5 },
  { key: 'TASTE_VOICE_SEC', group: 'free', label: 'Tatib ko‘rish: jonli ovozli suhbat (umrbod)', hint: '0 — o‘chiq. 180 s ≈ $0,17', def: 180, min: 0, max: 1800, unit: 'sek' },
  { key: 'TASTE_GLOBAL_DAILY', group: 'free', label: 'Tatib ko‘rish: kunlik umumiy chegara (sinovlar soni)', hint: '0 — hamma sinov o‘chiq. Kuniga ≈ chegara × $0,12', def: 60, min: 0, max: 5000 },
  // Qo'shimcha paketlar (narx 0 — o'chiq). Ovoz paketlari bepul o'quvchiga ham sotiladi (egasi, 2026-12-15); Writing/Speaking — faqat tarif bilan
  { key: 'PACK_VOICE5_PRICE', group: 'prices', label: 'Paket «Ovoz» (kichik): narxi', hint: '0 — o‘chiq. Bepul o‘quvchiga ham sotiladi. Xarajat ≈ $0,058 / daqiqa', def: 9_900, min: 0, max: 5_000_000, unit: 'uzs' },
  { key: 'PACK_VOICE5_MIN', group: 'prices', label: 'Paket «Ovoz» (kichik): daqiqa', def: 5, min: 1, max: 600, unit: 'min' },
  { key: 'PACK_VOICE_PRICE', group: 'prices', label: 'Paket «Ovoz»: narxi', hint: '0 — o‘chiq. Bepul o‘quvchiga ham sotiladi. Xarajat ≈ $0,058 / daqiqa', def: 18_000, min: 0, max: 5_000_000, unit: 'uzs' },
  { key: 'PACK_VOICE_MIN', group: 'prices', label: 'Paket «Ovoz»: daqiqa', def: 15, min: 1, max: 600, unit: 'min' },
  { key: 'PACK_WRITING_PRICE', group: 'prices', label: 'Paket «Writing»: narxi', hint: '0 — o‘chiq', def: 25_000, min: 0, max: 5_000_000, unit: 'uzs' },
  { key: 'PACK_WRITING_COUNT', group: 'prices', label: 'Paket «Writing»: baholashlar soni', def: 10, min: 1, max: 500 },
  { key: 'PACK_SPEAKING_PRICE', group: 'prices', label: 'Paket «Speaking»: narxi', hint: '0 — o‘chiq', def: 38_000, min: 0, max: 5_000_000, unit: 'uzs' },
  { key: 'PACK_SPEAKING_COUNT', group: 'prices', label: 'Paket «Speaking»: baholashlar soni', def: 5, min: 1, max: 500 },
  // Obuna tariflari
  { key: 'COACH_CALL_MONTH_MINUTES', group: 'plans', label: 'Starter: ovozli suhbat, oyiga', def: 30, min: 0, max: 3000, unit: 'min' },
  { key: 'PLAN_EXAM_VOICE_MINUTES', group: 'plans', label: 'Exam Preparation (eski, sotilmaydi): ovozli suhbat, oyiga', def: 60, min: 0, max: 3000, unit: 'min', legacy: true },
  { key: 'PLAN_ALL_VOICE_MINUTES', group: 'plans', label: 'Premium: ovozli suhbat, oyiga', def: 80, min: 0, max: 3000, unit: 'min' },
  { key: 'PLAN_GENERAL_WRITING', group: 'plans', label: 'Starter: AI Writing baholash, oyiga', def: 0, min: 0, max: 500 },
  { key: 'PLAN_GENERAL_SPEAKING', group: 'plans', label: 'Starter: AI Speaking baholash, oyiga', def: 0, min: 0, max: 500 },
  { key: 'PLAN_EXAM_WRITING', group: 'plans', label: 'Exam Preparation (eski): AI Writing baholash, oyiga', def: 10, min: 0, max: 500, legacy: true },
  { key: 'PLAN_EXAM_SPEAKING', group: 'plans', label: 'Exam Preparation (eski): AI Speaking baholash, oyiga', def: 10, min: 0, max: 500, legacy: true },
  { key: 'PLAN_ALL_WRITING', group: 'plans', label: 'Premium: AI Writing baholash, oyiga', def: 20, min: 0, max: 500 },
  { key: 'PLAN_ALL_SPEAKING', group: 'plans', label: 'Premium: AI Speaking baholash, oyiga', def: 20, min: 0, max: 500 },
  { key: 'PREMIUM_DAILY_MINUTES', group: 'plans', label: 'VIP: ovozli suhbat, kuniga', hint: 'Har kuni yangilanadi (oylik daqiqadan alohida)', def: 15, min: 0, max: 600, unit: 'min', legacy: true },
  { key: 'PLAN_PREMIUM_WRITING', group: 'plans', label: 'VIP: AI Writing baholash, oyiga', def: 60, min: 0, max: 1000, legacy: true },
  { key: 'PLAN_PREMIUM_SPEAKING', group: 'plans', label: 'VIP: AI Speaking baholash, oyiga', def: 60, min: 0, max: 1000, legacy: true },
  // Sellzen (hamma uchun)
  { key: 'AI_COACH_DAILY_LIMIT', group: 'coach', label: 'Kuniga Sellzen matnli xabarlari (bitta o‘quvchi)', def: 30, min: 0, max: 2000 },
  { key: 'LIVE_MAX_SESSION_MINUTES', group: 'coach', label: 'Bitta ovozli qo‘ng‘iroqning eng uzun davomi', def: 10, min: 1, max: 60, unit: 'min' },
  { key: 'LESSON_FEEDBACK_DAILY', group: 'coach', label: 'Dars ichidagi yozma topshiriqqa Sellzen fikri: kuniga bitta o‘quvchiga', hint: '0 — o‘chiq. Har fikr bitta qisqa AI so‘rovi', def: 5, min: 0, max: 100 },
  // Taklif (referal)
  { key: 'BOT_REQUIRE_SUBSCRIBE', group: 'bot', label: 'Botda kanalga majburiy obuna', def: 0, min: 0, max: 1 },
  { key: 'BOT_REQUIRE_PHONE', group: 'bot', label: 'Botda telefon raqamini so‘rash', def: 0, min: 0, max: 1 },
  { key: 'REF_XP', group: 'referral', label: 'Taklif bonusi: ikkala tomonga XP', def: 100, min: 0, max: 150 },
  { key: 'REF_PLAN_DAYS', group: 'referral', label: 'Taklif bonusi: ikkala tomonga Premium kunlari (eski)', hint: 'Telegram guruh aksiyasi bilan almashtirilgan', def: 0, min: 0, max: 30, unit: 'day', legacy: true },
  { key: 'REF_PLAN_MONTHLY_CAP', group: 'referral', label: 'Taklif qilgan bir kishiga 30 kunda ko‘pi bilan bonus (eski)', def: 3, min: 0, max: 100, legacy: true },
  { key: 'INVITE_TARGET', group: 'referral', label: 'Taklif aksiyasi: nechta faol do‘st kerak (eski)', def: 3, min: 1, max: 50, legacy: true },
  { key: 'INVITE_DAYS', group: 'referral', label: 'Taklif aksiyasi: bepul Starter kunlari (eski)', hint: 'Starter mukofotlari Telegram guruh bo‘limida boshqariladi', def: 0, min: 0, max: 365, unit: 'day', legacy: true },
  // Creator (hamkor) dasturi: mukofot qoidalari (summa, foiz, byudjet) "Hamkorlar → Mukofot" bo'limida; bu yerda — umumiy qoida
  { key: 'CREATOR_CREDIT_FIRST', group: 'creator', label: 'Creator krediti: qaysi havola hisobga olinadi', hint: 'Faqat yangi hisob-kitoblarga ta’sir qiladi', def: 0, min: 0, max: 1 },
  // Narxlar (so'm / oy; 3 va 12 oylik narx shundan hisoblanadi)
  { key: 'PLAN_PRICE_GENERAL', group: 'prices', label: 'Starter narxi, oyiga', hint: 'General English + barcha chet tillari', def: 69_000, min: 1000, max: 10_000_000, unit: 'uzs' },
  { key: 'PLAN_PRICE_EXAM', group: 'prices', label: 'Exam Preparation narxi (eski, sotilmaydi)', def: 99_000, min: 1000, max: 10_000_000, unit: 'uzs', legacy: true },
  { key: 'PLAN_PRICE_ALL', group: 'prices', label: 'Premium narxi, oyiga', hint: 'Starter + IELTS, CEFR, SAT va AI baholash', def: 129_000, min: 1000, max: 10_000_000, unit: 'uzs' },
  { key: 'PLAN_PRICE_PREMIUM', group: 'prices', label: 'VIP narxi, oyiga', def: 499_000, min: 1000, max: 10_000_000, unit: 'uzs', legacy: true },
  { key: 'PLAN_PRICE_LANG', group: 'prices', label: 'Tillar narxi (eski, sotilmaydi)', hint: 'Endi Starter va undan yuqori tariflar ichida', def: 79_000, min: 1000, max: 10_000_000, unit: 'uzs', legacy: true },
  { key: 'LANG_PAYWALL', group: 'prices', label: 'Tillar: qulf yoqilganmi', hint: '0 — hammasi bepul; 1 — oldindan e’lon (hali bepul); 2 — qulf: boshlanish bepul, A1 qolgani — do‘st yoki bir martalik to‘lov, A2+ — do‘st yoki oylik to‘lov (har til alohida). Starter, Premium, VIP — hammasi ochiq. O‘tilgan darslar ochiq qoladi', def: 0, min: 0, max: 2 },
  { key: 'LANG_FREE_MODULES', group: 'prices', label: 'Tillar: shartsiz bepul boshlanish (modul soni)', hint: 'Har kursning birinchi modullari: alifbo/tovushlar va 1-unit = 2', def: 2, min: 0, max: 10 },
  { key: 'LANG_A1_FRIENDS', group: 'prices', label: 'Tillar: A1 ni ochish uchun faol do‘stlar', hint: 'Har til alohida; faol do‘st — birinchi darsni o‘tgan, Telegram yoki telefon bilan bog‘langan', def: 2, min: 1, max: 50 },
  { key: 'LANG_A1_PRICE', group: 'prices', label: 'Tillar: A1 ni ochish narxi (bir martalik, bitta til)', hint: '0 — to‘lov bilan ochish o‘chiq', def: 15_000, min: 0, max: 10_000_000, unit: 'uzs' },
  { key: 'LANG_A2_FRIENDS', group: 'prices', label: 'Tillar: A2+ ni ochish uchun faol do‘stlar', hint: 'Har til alohida; do‘st bilan ochilgani doimiy', def: 5, min: 1, max: 100 },
  { key: 'LANG_A2_PRICE', group: 'prices', label: 'Tillar: A2+ narxi (oyiga, bitta til)', hint: '0 — to‘lov bilan ochish o‘chiq', def: 49_000, min: 0, max: 10_000_000, unit: 'uzs' },
  // Aksiya: Kun pass / Hafta pass (narx 0 — o'chiq). Ovoz daqiqasi cheklangan, shu bilan xarajat nazorat qilinadi.
  { key: 'PASS_SALES_ENABLED', group: 'prices', label: 'Kun/Hafta ruxsatlarini sotish', hint: 'O‘chiq bo‘lsa taklif, Telegram xabari va to‘lov yo‘li yashiriladi', def: 0, min: 0, max: 1 },
  { key: 'PASS_ALWAYS_ON', group: 'prices', label: 'Kun/Hafta ruxsat: doim sotuvda', hint: 'Faqat “Kun/Hafta ruxsatlarini sotish” yoqilganida ishlaydi. 0 bo‘lsa, sana kiritilmagan aksiya o‘chiq turadi.', def: 1, min: 0, max: 1 },
  { key: 'PASS_DAY_PRICE', group: 'prices', label: '1 kunlik ruxsat narxi', hint: '0 — o‘chiq', def: 9_900, min: 0, max: 1_000_000, unit: 'uzs' },
  { key: 'PASS_DAY_VOICE_MIN', group: 'prices', label: '1 kunlik ruxsat: ovozli suhbat', def: 6, min: 0, max: 600, unit: 'min' },
  { key: 'PASS_WEEK_PRICE', group: 'prices', label: '7 kunlik ruxsat narxi', hint: '0 — o‘chiq', def: 29_900, min: 0, max: 5_000_000, unit: 'uzs' },
  { key: 'PASS_WEEK_VOICE_MIN', group: 'prices', label: '7 kunlik ruxsat: ovozli suhbat', def: 20, min: 0, max: 3000, unit: 'min' },
  // Xarajat himoyasi
  { key: 'AI_GLOBAL_DAILY_CALLS', group: 'safety', label: 'Platforma bo‘yicha kuniga AI so‘rovlari', hint: '0 — AI o‘chiq', def: 0, min: 0, max: 1_000_000 },
  { key: 'AI_DAILY_LIMIT', group: 'safety', label: 'Bitta o‘quvchiga kuniga AI so‘rovlari (jami)', def: 120, min: 0, max: 10_000 },
  { key: 'API_RATE_PER_MIN', group: 'safety', label: 'Bitta IP’dan daqiqasiga so‘rovlar soni', hint: 'Botlardan himoya. Maktab yoki ofis Wi-Fi’sida (bitta IP’dan ko‘p kishi) oshiring', def: 120, min: 30, max: 5000 },
  { key: 'LIVE_FREE_GLOBAL_DAILY_MINUTES', group: 'safety', label: 'Platforma bo‘yicha kuniga bepul ovozli suhbat', hint: '0 — cheklovsiz', def: 0, min: 0, max: 100_000, unit: 'min' },
];
const BY_KEY = new Map(SETTINGS.map((s) => [s.key, s]));

/** Server ishga tushgandagi Railway qiymatlari (admin qiymatini o'chirsa, shu qaytadi). */
const ENV0: Record<string, string | undefined> = {};
let snap = false;
const snapshot = (env: NodeJS.ProcessEnv) => { if (snap) return; snap = true; for (const s of SETTINGS) ENV0[s.key] = env[s.key]; };

export function ensureSettings(db: DatabaseSync, env: NodeJS.ProcessEnv = process.env): void {
  db.exec('CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value REAL NOT NULL, updated_at INTEGER NOT NULL, updated_by INTEGER)');
  // Migratsiya (2026-11-27): LIVE_FREE_DAILY_MINUTES → LIVE_FREE_WEEKLY_MINUTES. Eski qiymat 0 (bepul ovoz o'chirilgan) bo'lsa — o'chiqligicha qoladi;
  // boshqa qiymatlar ko'chirilmaydi (egasi tasdiqlagan yangi standart: haftasiga 5 daqiqa).
  if (env.LIVE_FREE_WEEKLY_MINUTES === undefined && env.LIVE_FREE_DAILY_MINUTES !== undefined && Number(env.LIVE_FREE_DAILY_MINUTES) === 0) env.LIVE_FREE_WEEKLY_MINUTES = '0';
  const oldDaily = db.prepare("SELECT value, updated_at, updated_by FROM app_settings WHERE key = 'LIVE_FREE_DAILY_MINUTES'").get() as { value: number; updated_at: number; updated_by: number | null } | undefined;
  if (oldDaily) {
    if (oldDaily.value === 0) db.prepare("INSERT OR IGNORE INTO app_settings (key, value, updated_at, updated_by) VALUES ('LIVE_FREE_WEEKLY_MINUTES', 0, ?, ?)").run(oldDaily.updated_at, oldDaily.updated_by);
    db.prepare("DELETE FROM app_settings WHERE key = 'LIVE_FREE_DAILY_MINUTES'").run(); // bir marta: keyin admin haftalik qiymatni bemalol o'zgartiradi
  }
  snapshot(env);
  for (const r of db.prepare('SELECT key, value FROM app_settings').all() as { key: string; value: number }[]) if (BY_KEY.has(r.key)) env[r.key] = String(r.value);
  applyPricingV2(db, env);
  applyVoicePacksV2(db, env);
}

/** Tariflar v2 (2026-12-01, jonli xarajat o'lchovi: ≈ $0,058 / daqiqa): ovoz daqiqalari va pass narxlari. Standartlar yuqorida yangilangan;
 *  bu yerda faqat adminda ALLAQACHON saqlangan (eski) qiymatlar yangisiga o'tkaziladi — shunda tariflar sahifasi, admin va server bir xil raqam beradi.
 *  Bir marta ishlaydi (belgi `_pricing_v2`); keyin admin xohlagancha o'zgartira oladi. */
export const PRICING_V2: Record<string, number> = {
  COACH_CALL_MONTH_MINUTES: 30, PLAN_EXAM_VOICE_MINUTES: 60, PLAN_ALL_VOICE_MINUTES: 80, PREMIUM_DAILY_MINUTES: 15,
  PASS_DAY_PRICE: 9_900, PASS_DAY_VOICE_MIN: 6, PASS_WEEK_PRICE: 29_900, PASS_WEEK_VOICE_MIN: 20,
};
export function applyPricingV2(db: DatabaseSync, env: NodeJS.ProcessEnv = process.env, now = Date.now()): string[] {
  if (db.prepare("SELECT 1 FROM app_settings WHERE key = '_pricing_v2'").get()) return [];
  const saved = new Map((db.prepare('SELECT key, value FROM app_settings').all() as { key: string; value: number }[]).map((r) => [r.key, r.value]));
  // Nolinchi pass narxi — admin ataylab o‘chirgan degani; bir martalik tarif migratsiyasi uni qayta yoqmasin.
  const patch = Object.fromEntries(Object.entries(PRICING_V2).filter(([k]) => saved.has(k) && !(k.startsWith('PASS_') && k.endsWith('_PRICE') && saved.get(k) === 0)));
  if (Object.keys(patch).length) updateSettings(db, patch, null, now, env);
  db.prepare("INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('_pricing_v2', 1, ?, NULL)").run(now);
  return Object.keys(patch);
}

/** Ovoz paketlari v2 (egasi, 2026-12-15): 15 daqiqa 35 000 → 18 000 so'm. Adminda eski 35 000 saqlangan bo'lsa — yangisiga o'tkaziladi.
 *  Bir marta ishlaydi (belgi `_voice_packs_v2`); admin boshqa narx qo'ygan bo'lsa tegilmaydi. */
export function applyVoicePacksV2(db: DatabaseSync, env: NodeJS.ProcessEnv = process.env, now = Date.now()): boolean {
  if (db.prepare("SELECT 1 FROM app_settings WHERE key = '_voice_packs_v2'").get()) return false;
  const old = db.prepare("SELECT value FROM app_settings WHERE key = 'PACK_VOICE_PRICE'").get() as { value: number } | undefined;
  const moved = old?.value === 35_000;
  if (moved) updateSettings(db, { PACK_VOICE_PRICE: 18_000 }, null, now, env);
  db.prepare("INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ('_voice_packs_v2', 1, ?, NULL)").run(now);
  return moved;
}

const valid = (d: SettingDef, v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= d.min && v <= d.max;
/** Hozir amaldagi qiymat (admin > env > standart). */
export function settingValue(key: string, env: NodeJS.ProcessEnv = process.env): number {
  const d = BY_KEY.get(key);
  if (!d) throw new Error(`setting ${key}`);
  const n = Number(env[key]);
  return env[key] !== undefined && env[key] !== '' && Number.isFinite(n) ? Math.min(d.max, Math.max(d.min, Math.floor(n))) : d.def;
}

export interface SettingView extends SettingDef { value: number; source: 'admin' | 'env' | 'default'; updatedAt: number | null }
export function listSettings(db: DatabaseSync, env: NodeJS.ProcessEnv = process.env): SettingView[] {
  const saved = new Map((db.prepare('SELECT key, updated_at FROM app_settings').all() as { key: string; updated_at: number }[]).map((r) => [r.key, r.updated_at]));
  return SETTINGS.map((d) => ({ ...d, value: settingValue(d.key, env), source: saved.has(d.key) ? 'admin' : ENV0[d.key] !== undefined && ENV0[d.key] !== '' ? 'env' : 'default', updatedAt: saved.get(d.key) ?? null }));
}

/** Bir nechta qiymatni saqlash. null — admin qiymatini o'chirish (Railway yoki standart qiymat qaytadi). Hammasi tekshiriladi, keyin yoziladi. */
export function updateSettings(db: DatabaseSync, patch: Record<string, unknown>, actorId: number | null, now = Date.now(), env: NodeJS.ProcessEnv = process.env): SettingView[] {
  const entries = Object.entries(patch ?? {});
  if (!entries.length || entries.length > SETTINGS.length) throw new ApiError(400, 'Noto‘g‘ri so‘rov');
  for (const [k, v] of entries) {
    const d = BY_KEY.get(k);
    if (!d) throw new ApiError(400, `Noma’lum sozlama: ${k}`);
    if (v !== null && !valid(d, v)) throw new ApiError(400, `${d.label}: ${d.min}–${d.max} oralig‘idagi butun son kerak`);
  }
  const before: Record<string, number> = {};
  for (const [k] of entries) before[k] = settingValue(k, env);
  for (const [k, v] of entries) {
    if (v === null) { db.prepare('DELETE FROM app_settings WHERE key = ?').run(k); if (ENV0[k] === undefined) delete env[k]; else env[k] = ENV0[k]; }
    else { db.prepare('INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by').run(k, v as number, now, actorId ?? null); env[k] = String(v); }
  }
  try {
    db.exec('CREATE TABLE IF NOT EXISTS admin_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, actor_id INTEGER, action TEXT NOT NULL, target TEXT, detail TEXT)');
    const detail = Object.fromEntries(entries.map(([k, v]) => [k, { from: before[k], to: v === null ? settingValue(k, env) : v }]));
    db.prepare('INSERT INTO admin_audit (ts, actor_id, action, target, detail) VALUES (?, ?, ?, ?, ?)').run(now, actorId ?? null, 'settings.update', entries.map(([k]) => k).join(','), JSON.stringify(detail));
  } catch { /* audit — ixtiyoriy */ }
  return listSettings(db, env);
}

/** Mijozga (tariflar sahifasi, ogohlantirishlar): faqat foydalanuvchiga e'lon qilinadigan raqamlar. */
export function publicLimits(env: NodeJS.ProcessEnv = process.env) {
  const v = (k: string) => settingValue(k, env);
  return {
    free: { lessonsPerDay: v('FREE_LESSONS_PER_DAY'), firstDayLessons: v('FREE_FIRST_DAY_LESSONS'), writingPerWeek: v('FREE_WRITING_PER_WEEK'), speakingPerWeek: v('FREE_SPEAKING_PER_WEEK'), liveMinutesPerWeek: v('LIVE_FREE_WEEKLY_MINUTES'), windowHours: v('FREE_WINDOW_HOURS'), resetFriends: v('FREE_RESET_FRIENDS') },
    plans: {
      general: { voiceMin: v('COACH_CALL_MONTH_MINUTES'), writing: v('PLAN_GENERAL_WRITING'), speaking: v('PLAN_GENERAL_SPEAKING') },
      exam: { voiceMin: v('PLAN_EXAM_VOICE_MINUTES'), writing: v('PLAN_EXAM_WRITING'), speaking: v('PLAN_EXAM_SPEAKING') },
      all: { voiceMin: v('PLAN_ALL_VOICE_MINUTES'), writing: v('PLAN_ALL_WRITING'), speaking: v('PLAN_ALL_SPEAKING') },
      premium: { voiceMin: v('PREMIUM_DAILY_MINUTES') * 30, voiceDaily: v('PREMIUM_DAILY_MINUTES'), writing: v('PLAN_PREMIUM_WRITING'), speaking: v('PLAN_PREMIUM_SPEAKING') },
    },
    passes: { enabled: v('PASS_SALES_ENABLED') === 1, day: { price: v('PASS_DAY_PRICE'), voiceMin: v('PASS_DAY_VOICE_MIN') }, week: { price: v('PASS_WEEK_PRICE'), voiceMin: v('PASS_WEEK_VOICE_MIN') } },
    referral: { xp: v('REF_XP') },
    coach: { textPerDay: v('AI_COACH_DAILY_LIMIT') },
    lang: { paywall: v('LANG_PAYWALL'), freeModules: v('LANG_FREE_MODULES'), a1Friends: v('LANG_A1_FRIENDS'), a1Price: v('LANG_A1_PRICE'), a2Friends: v('LANG_A2_FRIENDS'), a2Price: v('LANG_A2_PRICE') },
  };
}
export type PublicLimits = ReturnType<typeof publicLimits>;
