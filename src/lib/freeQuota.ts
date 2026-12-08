// Bepul tarif kvotasi ilova tomonida. Hisobli o'quvchi — server hisoblaydi (POST /api/free/unlock); mehmon — shu qurilmada,
// bir xil qoidalar bilan (src/lib/freeRules.ts). Obunachiga cheklov yo'q. Limit — foydalanuvchi birinchi darsni ochgan paytdan
// boshlanadigan oyna (standart 5 soat); limit tugasa taymer ko'rinadi.
import { getAccount, logout } from './account';
import { hasTrack } from './entitlement';
import { getProfile } from './store';
import { courseTracks, DEFAULT_LIMITS, applyUnlock, decide, emptyState, windowOf, type Course, type FreeLimits, type FreeState, type Win } from './freeRules';

const KEY = 'bandly.free.v1';
let limits: FreeLimits = DEFAULT_LIMITS;
/** Faol do'stlar krediti (faqat hisobli o'quvchi; server aytadi). */
let friends = { available: 0, cost: 1 };

const load = (): FreeState => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as FreeState | null; return s && typeof s.unlocked === 'object' ? { ...s, resets: s.resets ?? {} } : emptyState(); } catch { return emptyState(); } };
const save = (s: FreeState) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* */ } };

export const isSubscribed = (course: Course): boolean => courseTracks(course).some((t) => hasTrack(getProfile(), t));

/** Serverdagi holatni olish (hisob bo'lsa): chegaralar va ochilgan darslar boshqa qurilmalar bilan mos bo'ladi. */
export async function syncFree(): Promise<void> {
  const acc = getAccount(); if (!acc) return;
  try {
    const r = await fetch('/api/free', { headers: { 'x-token': acc.token } });
    if (!r.ok) return;
    const j = await r.json() as { limits: FreeLimits; state: FreeState; friends?: { available: number; cost: number } };
    limits = { ...DEFAULT_LIMITS, ...j.limits };
    if (j.friends) friends = j.friends;
    const local = load();
    const resets: FreeState['resets'] = { ...local.resets };
    for (const [c, a] of Object.entries(j.state.resets ?? {})) resets[c as Course] = [...new Set([...(resets[c as Course] ?? []), ...(a ?? [])])];
    save({ unlocked: { ...local.unlocked, ...j.state.unlocked }, resets, firstDay: j.state.firstDay ?? local.firstDay });
  } catch { /* oflayn */ }
}

/** Darsni ochish ruxsati. Avval ochilgan dars yoki obuna — darhol ruxsat. Aks holda oynadagi limitdan bittasi sarflanadi.
 *  Ruxsat yo'q bo'lsa resetAt — limit qachon yangilanadi. */
export async function requestUnlock(course: Course, lessonId: string, now = Date.now()): Promise<{ ok: boolean; resetAt: number }> {
  if (isSubscribed(course)) return { ok: true, resetAt: now };
  const s = load();
  if (s.unlocked[lessonId]) return { ok: true, resetAt: now };
  const acc = getAccount();
  const W = Math.max(1, limits.windowHours) * 3600_000;
  if (acc) {
    try {
      const r = await fetch('/api/free/unlock', { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': acc.token }, body: JSON.stringify({ course, lessonId }) });
      if (r.status === 401) { logout(); return { ok: false, resetAt: now + W }; } // soxta yoki eskirgan token — qayta kirish kerak
      if (r.ok) {
        const j = await r.json() as { ok: boolean; resetAt: number | null };
        if (j.ok) save(applyUnlock(s, course, lessonId, now));
        return { ok: j.ok, resetAt: j.resetAt ?? windowOf(s, course, now, limits).resetAt ?? now + W };
      }
    } catch { /* tarmoq yo'q — qurilmadagi hisob bilan davom etadi */ }
  }
  const d = decide(s, course, lessonId, now, limits);
  if (d.ok) save(applyUnlock(s, course, lessonId, now));
  return { ok: d.ok, resetAt: d.resetAt ?? now + W };
}

/** Kursning joriy bepul oynasi (obunachi uchun null — cheklovsiz). */
export function freeWindow(course: Course, now = Date.now()): Win | null {
  if (isSubscribed(course)) return null;
  return windowOf(load(), course, now, limits);
}
/** Hozir shu kursda yana nechta yangi bepul dars ochish mumkin (obunachi uchun null — cheklovsiz). */
export const freeLeft = (course: Course, now = Date.now()): number | null => freeWindow(course, now)?.left ?? null;
/** Keyingi oynalarda nechta yangi bepul dars ochiladi (server sozlamasi; obunachi uchun null — cheklovsiz). */
export function freePerDay(course: Course): number | null {
  return isSubscribed(course) ? null : limits.perDay;
}
export const isUnlockedFree = (lessonId: string): boolean => !!load().unlocked[lessonId];
export const friendCredit = (): { available: number; cost: number } => friends;

/** Do'st krediti bilan limitni erta ochish (faqat hisobli o'quvchi). */
export async function resetWithFriends(course: Course): Promise<{ ok: boolean; message?: string }> {
  const acc = getAccount(); if (!acc) return { ok: false };
  try {
    const r = await fetch('/api/free/reset', { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': acc.token }, body: JSON.stringify({ course }) });
    if (!r.ok) return { ok: false, message: ((await r.json().catch(() => ({}))) as { error?: string }).error };
    await syncFree();
    return { ok: true };
  } catch { return { ok: false }; }
}
