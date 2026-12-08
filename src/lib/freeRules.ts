// Bepul tarif qoidalari (egasi tanlagan B varianti, 2026-11-18). Server ham, ilova ham shu sof funksiyalardan foydalanadi.
//  - Har bir kursda (General English, IELTS kursi, CEFR, SAT) har WINDOW (standart 5 soat) ichida LIMITS.perDay ta YANGI dars;
//    kursdagi birinchi oynada LIMITS.firstDay ta. Oyna foydalanuvchi shu oynadagi BIRINCHI yangi darsni ochgan paytdan boshlanadi
//    (13:00 da kirdi — 18:00 gacha). Kirilmasa limit to'planmaydi. Limit tugasa — oyna tugaguncha taymer; yoki do'st krediti / tarif.
//  - Bir marta ochilgan dars abadiy ochiq (takrorlash bepul). Mock testlar, o'yinlar, xatolar ustida ishlash — cheklanmaydi.
//  - AI baholash va Sellzen ustoz bepulga YOPIQ (egasi, 2026-12-08): faqat tarif bilan.
//  - weekKey/tashkentDay — boshqa hisoblar uchun (kunlik/haftalik kalitlar).
export type Course = 'ge' | 'ielts' | 'cefr' | 'sat' | 'shadow' | 'grammar';
export const COURSES: Course[] = ['ge', 'ielts', 'cefr', 'sat', 'shadow', 'grammar'];
/** Qaysi obuna kursni to'liq ochadi: General English → grammar (General / All Access), qolganlari → exam (Exam / All Access). */
export const COURSE_TRACK: Record<Course, 'grammar' | 'exam'> = { ge: 'grammar', ielts: 'exam', cefr: 'exam', sat: 'exam', shadow: 'grammar', grammar: 'grammar' };
/** Shadowing: Starter (grammar) ham, Exam ham to'liq ochadi — boshqa kurslarda faqat o'z tarifi. */
export const courseTracks = (c: Course): ('grammar' | 'exam')[] => (c === 'shadow' ? ['grammar', 'exam'] : [COURSE_TRACK[c]]);

export interface FreeLimits { perDay: number; firstDay: number; writingPerWeek: number; speakingPerWeek: number; /** Bepul limit oynasi, soat (standart 5) */ windowHours: number }
export const DEFAULT_LIMITS: FreeLimits = { perDay: 2, firstDay: 3, writingPerWeek: 0, speakingPerWeek: 0, windowHours: 5 }; // «perDay» — har OYNADAGI yangi darslar (nomi eski, sozlama kaliti o'zgarmagan)

export interface FreeState {
  /** ochilgan darslar: id → kurs, ochilgan vaqt (ms; eski yozuvlarda faqat kun) */
  unlocked: Record<string, { course: Course; day: string; at?: number }>;
  /** do'st krediti bilan oyna erta tugatilgan paytlar (ms) */
  resets?: Partial<Record<Course, number[]>>;
  /** birinchi bepul dars ochilgan kun (eski maydon; moslik uchun) */
  firstDay: string | null;
}
export const emptyState = (): FreeState => ({ unlocked: {}, resets: {}, firstDay: null });

const TZ_MS = 5 * 3600_000; // Toshkent, UTC+5 (yozgi vaqt yo'q)
export const tashkentDay = (now: number): string => new Date(now + TZ_MS).toISOString().slice(0, 10);
/** Keyingi Toshkent yarim tuni (ms). */
export const nextReset = (now: number): number => { const d = new Date(now + TZ_MS); d.setUTCHours(24, 0, 0, 0); return d.getTime() - TZ_MS; };
/** Hafta kaliti: Toshkent bo'yicha dushanbadan boshlanadigan hafta. */
export function weekKey(now: number): string {
  const d = new Date(now + TZ_MS); const dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export const isCourse = (c: unknown): c is Course => COURSES.includes(c as Course);
export const validLessonId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{2,48}$/.test(id);

const atOf = (u: { day: string; at?: number }): number => u.at ?? Date.parse(`${u.day}T00:00:00Z`) - TZ_MS;

export interface Win { /** joriy oyna boshi (yo'q bo'lsa null) */ start: number | null; /** oyna tugashi — faqat limit tugagan bo'lsa */ resetAt: number | null; used: number; limit: number; left: number }
/** Kursning joriy bepul oynasi. Oyna — shu kursda oynadagi birinchi yangi dars ochilganda boshlanadi va windowHours davom etadi. */
export function windowOf(state: FreeState, course: Course, now: number, limits: FreeLimits): Win {
  const W = Math.max(1, limits.windowHours) * 3600_000;
  const resets = [...(state.resets?.[course] ?? [])].sort((a, b) => a - b);
  const ev = Object.values(state.unlocked).filter((u) => u.course === course).map(atOf).sort((a, b) => a - b);
  let start: number | null = null; let idx = -1; let used = 0;
  const broken = (st: number, t: number) => resets.some((r) => r > st && r <= t);
  for (const t of ev) {
    if (start === null || t >= start + W || broken(start, t)) { start = t; idx++; used = 0; }
    used++;
  }
  const active = start !== null && now < start + W && !broken(start, now);
  if (!active) return { start: null, resetAt: null, used: 0, limit: idx < 0 ? limits.firstDay : limits.perDay, left: idx < 0 ? limits.firstDay : limits.perDay };
  const limit = idx === 0 ? limits.firstDay : limits.perDay;
  const left = Math.max(0, limit - used);
  return { start, resetAt: left === 0 ? start! + W : null, used, limit, left };
}
/** Hozir shu kursda yana nechta yangi dars ochish mumkin. */
export const leftNow = (state: FreeState, course: Course, now: number, limits: FreeLimits): number => windowOf(state, course, now, limits).left;

export interface Decision { ok: boolean; already: boolean; left: number; resetAt: number | null }
/** Darsni ochish mumkinmi (obunasiz o'quvchi uchun). Avval ochilgan dars — doim mumkin va kvota sarflanmaydi. */
export function decide(state: FreeState, course: Course, lessonId: string, now: number, limits: FreeLimits): Decision {
  const w = windowOf(state, course, now, limits);
  if (state.unlocked[lessonId]) return { ok: true, already: true, left: w.left, resetAt: w.resetAt };
  if (w.left <= 0) return { ok: false, already: false, left: 0, resetAt: w.resetAt };
  const end = (w.start ?? now) + Math.max(1, limits.windowHours) * 3600_000; // bu dars oynani boshlaydi (yoki davom ettiradi)
  return { ok: true, already: false, left: w.left - 1, resetAt: w.left - 1 === 0 ? end : null };
}
export function applyUnlock(state: FreeState, course: Course, lessonId: string, now: number): FreeState {
  if (state.unlocked[lessonId]) return state;
  return { ...state, unlocked: { ...state.unlocked, [lessonId]: { course, day: tashkentDay(now), at: now } }, firstDay: state.firstDay ?? tashkentDay(now) };
}
/** Do'st krediti bilan joriy oynani erta tugatish (keyingi dars yangi oyna ochadi). */
export const applyReset = (state: FreeState, course: Course, now: number): FreeState => ({ ...state, resets: { ...state.resets, [course]: [...(state.resets?.[course] ?? []), now] } });

/** Oddiy foydalanish oynasi (qurilmadagi limitlar: mashq va h.k.): `uses` — foydalanish paytlari. Oyna birinchi foydalanishdan boshlanadi va hours soat davom etadi;
 *  oyna tugagach eski foydalanishlar hisobga olinmaydi (limit to'planmaydi). */
export function usesWindow(uses: number[], now: number, limit: number, hours: number): { used: number; left: number; resetAt: number | null; fresh: number[] } {
  const W = Math.max(1, hours) * 3600_000;
  const sorted = [...uses].sort((a, b) => a - b);
  const start = sorted[0];
  if (start === undefined || now >= start + W) return { used: 0, left: limit, resetAt: null, fresh: [] };
  const left = Math.max(0, limit - sorted.length);
  return { used: sorted.length, left, resetAt: left === 0 ? start + W : null, fresh: sorted };
}
