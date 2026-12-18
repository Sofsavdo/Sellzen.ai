// Sellzen bilan ovozli suhbat daqiqalari (tariflarda: "60 daqiqa / oy"). Hisobga o'quvchining gapi (nutqni tanish soniyalari)
// va ustozning neyron ovozi (taxminan 15 belgi = 1 soniya) kiradi. Obunachi uchun oylik daqiqa tugaguncha ustoz ovozi
// kunlik 5 ta javob chegarasiga bog'lanmaydi; tugagach (yoki obuna bo'lmasa) — umumiy kunlik chegara amal qiladi.
import type { DatabaseSync } from 'node:sqlite';
import { tzDay } from './day';
import { SALE_PLANS } from '../src/config';
import { settingValue } from './settings';
import { packLeft, takePack } from './packs';
import { planOf } from './entitle';
import { ensurePassTable, isPassOnly, passVoice, spendPass } from './passes';

/** Tariflardagi eng kichik oylik daqiqa (General; tariflar bo'yicha: planMonthSeconds). Sotilgan va berilgan bitta manbadan. */
export const PLAN_VOICE_MINUTES = Math.min(...SALE_PLANS.filter((p) => !p.voiceDaily).map((p) => p.voiceMin));
/** COACH_CALL_MONTH_MINUTES — faqat vaqtinchalik qo'lda o'zgartirish uchun (masalan xarajat nazorati); standart — tarifdagi qiymat. */
/** General English oylik ovozli suhbat soniyalari (COACH_CALL_MONTH_MINUTES). Boshqa tariflar uchun — planMonthSeconds. */
export const callMonthSeconds = (): number => settingValue('COACH_CALL_MONTH_MINUTES') * 60;
/** Tarif bo'yicha oylik ovozli suhbat soniyalari (egasi, 2026-11-27): General 30, Exam 60, All Access 80 daqiqa (tariflar v2, 2026-12-01) — admin panelda o'zgaradi. */
export const planMonthSeconds = (plan: string | null): number => (plan === 'exam' ? settingValue('PLAN_EXAM_VOICE_MINUTES') : plan === 'all' ? settingValue('PLAN_ALL_VOICE_MINUTES') : settingValue('COACH_CALL_MONTH_MINUTES')) * 60;
export const CHARS_PER_SECOND = 15;
export const ttsSeconds = (chars: number): number => Math.max(1, chars / CHARS_PER_SECOND);
const month = (now: number): string => tzDay(now).slice(0, 7);

export function ensureCallTable(db: DatabaseSync): void {
  ensurePassTable(db);
  db.exec('CREATE TABLE IF NOT EXISTS call_usage (month TEXT NOT NULL, player_id INTEGER NOT NULL, seconds REAL NOT NULL DEFAULT 0, PRIMARY KEY (month, player_id))');
}
export function callUsed(db: DatabaseSync, playerId: number, now = Date.now()): number {
  return (db.prepare('SELECT seconds FROM call_usage WHERE month = ? AND player_id = ?').get(month(now), playerId) as { seconds: number } | undefined)?.seconds ?? 0;
}
export function addCall(db: DatabaseSync, playerId: number, seconds: number, now = Date.now()): void {
  if (!(seconds > 0)) return;
  const before = callUsed(db, playerId, now);
  db.prepare('INSERT INTO call_usage (month, player_id, seconds) VALUES (?, ?, ?) ON CONFLICT(month, player_id) DO UPDATE SET seconds = seconds + excluded.seconds').run(month(now), playerId, seconds);
  // Oylik daqiqa tugagach ortiqcha soniyalar sotib olingan «Ovoz» paketidan ayriladi (VIP — kunlik hisob, paket yo'q; pass — alohida)
  try {
    const plan = planOf(db, playerId, now);
    if (!plan) takePack(db, playerId, 'voice', seconds); // bepul o'quvchi: faqat sotib olingan paketdan (2026-12-15)
    else if (plan !== 'premium' && !isPassOnly(db, playerId, now)) {
      const total = planMonthSeconds(plan);
      const over = Math.max(0, before + seconds - total) - Math.max(0, before - total);
      if (over > 0) takePack(db, playerId, 'voice', over);
    }
  } catch { /* paket hisobi asosiy hisobni buzmasin */ }
  if (isPassOnly(db, playerId, now)) { // pass daqiqasi alohida hisoblanadi; pass daqiqasi tugagach — sotib olingan ovoz paketidan
    const passLeft = passVoice(db, playerId, now).left;
    spendPass(db, playerId, seconds, now);
    const over = Math.max(0, seconds - passLeft);
    if (over > 0) try { takePack(db, playerId, 'voice', over); } catch { /* paket hisobi asosiy hisobni buzmasin */ }
  }
}
/** Obunachining shu oyda qolgan soniyalari (obuna bo'lmasa 0). */
export function callLeft(db: DatabaseSync, playerId: number, subscribed: boolean, now = Date.now(), total = callMonthSeconds()): number {
  return subscribed ? Math.max(0, total - callUsed(db, playerId, now)) : 0;
}

/** Premium: kunlik ovozli suhbat soniyalari (admin: PREMIUM_DAILY_MINUTES). */
export const premiumDailySeconds = (): number => settingValue('PREMIUM_DAILY_MINUTES') * 60;
/** Bugun ishlatilgan ovozli suhbat soniyalari (live_usage — jonli qo'ng'iroqlar). */
export function voiceUsedToday(db: DatabaseSync, playerId: number, now = Date.now()): number {
  try {
    const all = (db.prepare('SELECT seconds FROM live_usage WHERE day = ? AND player_id = ?').get(tzDay(now), playerId) as { seconds: number } | undefined)?.seconds ?? 0;
    let free = 0; try { free = (db.prepare('SELECT seconds FROM live_free_usage WHERE day = ? AND player_id = ?').get(tzDay(now), playerId) as { seconds: number } | undefined)?.seconds ?? 0; } catch { /* jadval yo'q */ }
    return Math.max(0, all - free); // obunasiz paytdagi bepul qo'ng'iroqlar Premium kunlik daqiqasini yemaydi
  } catch { return 0; }
}
/** Ovozli suhbatning qolgan soniyalari tarif bo'yicha: Premium — bugungi kunlik qoldiq; boshqa tariflar — oylik qoldiq + paket; obunasiz — paket qoldig'i. */
export function voiceLeft(db: DatabaseSync, playerId: number, plan: string | null, now = Date.now()): number {
  if (!plan) return packLeft(db, playerId, 'voice'); // bepul o'quvchi — faqat sotib olingan paket (2026-12-15)
  if (plan === 'premium') return Math.max(0, premiumDailySeconds() - voiceUsedToday(db, playerId, now));
  if (plan === 'general' && isPassOnly(db, playerId, now)) return passVoice(db, playerId, now).left + packLeft(db, playerId, 'voice'); // Kun/Hafta pass: cheklangan daqiqa + paket
  return callLeft(db, playerId, true, now, planMonthSeconds(plan)) + packLeft(db, playerId, 'voice'); // + sotib olingan paket
}
