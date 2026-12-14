import { useSyncExternalStore } from 'react';
import { hasAnyTrack } from './entitlement';
import { applyXp, dayKey } from './game';
import { newCard, review } from './srs';
import { effectiveLevel } from './roast';
import { defaultProfile, type Profile, type TrackId } from './types';
import { FREE_GAMES_PER_DAY } from '../config';
import type { Cefr } from './levels';
import { LEVEL_BAND } from './progress';
import { confetti, sfx } from './fx';
import { L } from '../i18n';

const KEY = 'bandly.profile.v1';

function load(): Profile {
  const base = defaultProfile(dayKey());
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const m = { ...base, ...(JSON.parse(raw) as Partial<Profile>) }; return { ...m, hardMode: !m.kidsMode && !m.tutorExtra && effectiveLevel(m.roastLevel, m.adult) >= 2 }; }
  } catch {
    /* buzilgan yoki mavjud bo'lmagan saqlash: boshlang'ich holat */
  }
  return base;
}

let state: Profile = load();
const listeners = new Set<() => void>();

function commit(next: Profile): void {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* saqlash mumkin bo'lmasa, sessiya davomida xotirada qoladi */
  }
  listeners.forEach((l) => l());
}

export const useProfile = (): Profile =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );

export const getProfile = (): Profile => state;

// ---- Toast xabarlari (saqlanmaydi) ----
export interface Toast { id: number; text: string; kind: 'xp' | 'level' | 'ach' }
let toasts: Toast[] = [];
const tListeners = new Set<() => void>();
let tid = 0;
export function pushToast(text: string, kind: Toast['kind'] = 'xp'): void {
  const t: Toast = { id: ++tid, text, kind };
  // Bir xil turdagi xabar yangisi bilan almashadi, ekranda ko'pi bilan ikkitasi: xabarlar ustma-ust yig'ilib, ekranni to'smaydi
  toasts = [...toasts.filter((x) => x.kind !== kind), t].slice(-2);
  tListeners.forEach((l) => l());
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    tListeners.forEach((l) => l());
  }, 3500);
}
export const useToasts = (): Toast[] =>
  useSyncExternalStore(
    (cb) => {
      tListeners.add(cb);
      return () => tListeners.delete(cb);
    },
    () => toasts,
  );

// ---- Amallar ----
/** XP hodisasining manbasi: server har manba uchun kunlik chegara qo'yadi (server/xp.ts). */
const sourceFromHash = (): string => {
  const h = typeof location === 'undefined' ? '' : location.hash;
  const m: [RegExp, string][] = [[/^#\/learn/, 'lesson'], [/^#\/boss/, 'boss'], [/^#\/(games|duel|challenge)/, 'game'], [/^#\/(mocks|exam|shadow)/, 'exam'], [/^#\/grammar/, 'grammar'], [/^#\/(practice|homework)/, 'practice'], [/^#\/mistakes/, 'mistakes'], [/^#\/placement/, 'placement'], [/^#\/?$/, 'quest']];
  return m.find(([r]) => r.test(h))?.[1] ?? 'other';
};
const XPQ = 'bandly.xpq.v1';
export function takeXpQueue(): { id: string; source: string; amount: number }[] { try { return JSON.parse(localStorage.getItem(XPQ) ?? '[]'); } catch { return []; } }
export function dropXpQueue(ids: string[]): void { try { localStorage.setItem(XPQ, JSON.stringify(takeXpQueue().filter((e) => !ids.includes(e.id)))); } catch { /* */ } }
function queueXp(amount: number, source: string, ref?: string): void {
  try {
    const q = takeXpQueue();
    // ref — aniq obyekt (masalan dars id + kun): server shu bo'yicha bir marta beradi (server/xp.ts eventKey)
    const id = ref ? `${source}:${ref}` : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    if (q.some((e) => e.id === id)) return;
    localStorage.setItem(XPQ, JSON.stringify([...q, { id, source, amount: Math.round(amount) }].slice(-300)));
  } catch { /* */ }
}

/** source: 'server' — XP'ni server o'zi bergan (masalan Mock Arena), navbatga qo'yilmaydi. */
export function addXp(amount: number, source?: string, ref?: string): void {
  if (amount <= 0) return;
  if (source !== 'server') queueXp(amount, source ?? sourceFromHash(), ref);
  const r = applyXp(state, amount, dayKey());
  const day = dayKey();
  const act = { ...r.profile.activity, [day]: (r.profile.activity[day] ?? 0) + Math.round(amount) };
  const keep = Object.keys(act).sort().slice(-90);
  commit({ ...r.profile, activity: Object.fromEntries(keep.map((k) => [k, act[k]])) });
  pushToast(`+${Math.round(amount)} XP`, 'xp');
  if (r.levelUp) { pushToast(L('Yangi daraja: {0}!', [r.levelUp]), 'level'); sfx('level'); confetti(90); }
  r.unlocked.forEach((a) => { pushToast(L('Yutuq: {0}', [a.title]), 'ach'); if (!r.levelUp) { sfx('ach'); confetti(50); } });
}

/** XP ballining yagona balansi serverdan keladi; server limit qo‘llaganidan keyin lokal ko‘rinishni tekislaydi. */
export function syncServerXp(xp: number): void {
  if (!Number.isFinite(xp) || xp < 0 || Math.floor(xp) === state.xp) return;
  commit({ ...state, xp: Math.floor(xp) });
}

/** Boss g'alabasi: hisoblagich (yutuqlar uchun) va XP bitta amalda — yutuq tekshiruvi yangi qiymatni ko'radi. */
export function addBossWin(xp: number, ref?: string): void {
  commit({ ...state, bossWins: (state.bossWins ?? 0) + 1 });
  addXp(xp, 'boss', ref);
}

/** Put words into the spaced-repetition deck (due now) without recording an answer; words already in the deck are left unchanged. Returns how many were added. */
export function addToReview(wordIds: string[], now = Date.now()): number {
  const fresh = wordIds.filter((id) => !state.srs[id]);
  if (!fresh.length) return 0;
  const srs = { ...state.srs };
  for (const id of fresh) srs[id] = newCard(now);
  commit({ ...state, srs });
  return fresh.length;
}

export function recordReview(wordId: string, correct: boolean): void {
  sfx(correct ? 'ok' : 'bad');
  const task = /^g\d+$/.test(wordId) ? 'grammar' : /^p[tfugb]\d+$/.test(wordId) ? 'practice' : 'words';
  commit({ ...state, srs: { ...state.srs, [wordId]: review(state.srs[wordId], correct, Date.now()) } });
  markDone(task);
}

export function hasAnyPlan(p: Profile = state): boolean {
  return hasAnyTrack(p);
}

/** So'z o'yinlari hamma uchun bepul va cheksiz (2026-11-21 egasi qarori): o'yinlar pullik API ishlatmaydi — xarajati yo'q. */
export function freeGamesLeft(p: Profile = state): number {
  if (hasAnyPlan(p) || !Number.isFinite(FREE_GAMES_PER_DAY)) return Infinity;
  const today = dayKey();
  return p.freeGames.day === today ? Math.max(0, FREE_GAMES_PER_DAY - p.freeGames.n) : FREE_GAMES_PER_DAY;
}

/** O'yin boshlashda chaqiriladi. Bepul limit tugagan bo'lsa false qaytaradi. */
export function consumeGame(): boolean {
  if (freeGamesLeft() <= 0) return false;
  const today = dayKey();
  const n = state.freeGames.day === today ? state.freeGames.n + 1 : 1;
  commit({ ...state, gamesPlayed: state.gamesPlayed + 1, freeGames: { day: today, n } });
  return true;
}

/** Hisobdan chiqilganda: serverdan kelgan obunalar bu qurilmada qolmaydi. */
export function clearServerPlans(): void {
  if (!Object.values(state.planUntil).some(Boolean)) return;
  commit({ ...state, plan: { exam: false, grammar: false, mocks: false, voice: false, lang: false }, planUntil: { exam: null, grammar: null, mocks: null, voice: null, lang: null } });
}

/** To'lov ulangan rejimda obuna holati faqat serverdan keladi. */
export function applyServerPlans(subs: Record<TrackId, number | null>): void {
  const now = Date.now();
  const on = (t: TrackId) => !!subs[t] && subs[t]! > now;
  const plan = { exam: on('exam'), grammar: on('grammar'), mocks: on('mocks'), voice: on('voice'), lang: on('lang') };
  commit({ ...state, plan, planUntil: { exam: subs.exam, grammar: subs.grammar, mocks: subs.mocks, voice: subs.voice ?? null, lang: subs.lang ?? null } });
}
export function setPlan(track: TrackId, on: boolean): void {
  commit({ ...state, plan: { ...state.plan, [track]: on } });
}
/** Ustoz xarakteri. 18+ tasdiqlanmasa 2–3 daraja tanlab bo'lmaydi. */
export function setPersona(level: number, adult: boolean): void {
  if (state.kidsMode) return; // bolalar rejimida xarakter o'zgarmaydi
  const lv = effectiveLevel(level, adult);
  commit({ ...state, roastLevel: lv, adult, tutorExtra: null, hardMode: lv >= 2 });
}
/** Hazil iboralari va mashqlar uchun daraja (0–3). Bolalar rejimi va qo'shimcha xarakterlarda — har doim muloyim (0). */
export const personaLevel = (p: Profile = state) => (p.kidsMode || p.tutorExtra ? 0 : effectiveLevel(p.roastLevel, p.adult));
/** 18+ tasdig'i amalda: bolalar rejimida — yo'q (ota-onaning tasdig'i bolaga o'tmaydi). */
export const adultOn = (p: Profile = state): boolean => p.adult && !p.kidsMode;
/** Ovozli suhbat uslubi (server LiveStyle): 0 Yumshoq, 1 Hazil, 2 Qattiq, 3 Jallod, 4 Romantik (18+), 5 Bolalar uchun. */
export function liveStyle(p: Profile = state): 0 | 1 | 2 | 3 | 4 | 5 {
  if (p.kidsMode || p.tutorExtra === 'kids') return 5;
  if (p.tutorExtra === 'romantic') return adultOn(p) ? 4 : 0;
  return effectiveLevel(p.roastLevel, adultOn(p));
}
/** Xarakter tanlovi: 0–3 (oddiy darajalar), 'romantic' yoki 'kids'. Bolalar rejimida o'zgartirib bo'lmaydi. */
export function setTutorChoice(choice: number | 'romantic' | 'kids', adult = state.adult): void {
  if (state.kidsMode) return;
  if (choice === 'romantic' || choice === 'kids') { if (choice === 'romantic' && !adult) return; commit({ ...state, adult, tutorExtra: choice, roastLevel: 0, hardMode: false }); return; }
  const lv = effectiveLevel(choice, adult);
  commit({ ...state, adult, tutorExtra: null, roastLevel: lv, hardMode: lv >= 2 });
}
export function setTutorVoice(v: 'male' | 'female'): void { commit({ ...state, tutorVoice: v }); }
/** PIN xeshi (qurilmada; kriptografik himoya emas — bola tasodifan o'chirib qo'ymasligi uchun). */
export const pinHash = (pin: string): string => { let h = 5381; for (const ch of `sellzen-kids:${pin}`) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return h.toString(36); };
/** Bolalar rejimini yoqish (ota-ona 4 xonali PIN o'rnatadi) yoki o'chirish (to'g'ri PIN bilan). Natija: muvaffaqiyatli bo'ldimi. */
export function setKidsMode(on: boolean, pin: string): boolean {
  if (!/^\d{4}$/.test(pin)) return false;
  if (on) { commit({ ...state, kidsMode: true, kidsPin: pinHash(pin), hardMode: false }); return true; }
  if (!state.kidsMode || state.kidsPin !== pinHash(pin)) return false;
  commit({ ...state, kidsMode: false, kidsPin: null });
  return true;
}
export function setLevel(level: Cefr, target: number, examDate: string | null): void {
  const band = LEVEL_BAND[level];
  const at = new Date().toISOString();
  commit({ ...state, level, target, examDate, placementAt: at, dailyGoal: level === 'A1' || level === 'A2' ? 40 : 60, baselineBand: state.baselineBand ?? band, checkpoints: [...state.checkpoints, { at, level, band }].slice(-20) });
}
/** To'liq imtihon (4 bo'lim) natijasidan daraja: o'quvchi daraja testini qayta topshirmasa ham darslar haqiqiy natijaga moslashadi.
 *  Maqsad va imtihon sanasi o'zgarmaydi. Bir imtihon bir marta hisoblanadi (at — imtihon boshlangan vaqt). */
export function setLevelFromExam(overall: number, startedAt: number): void {
  const at = new Date(startedAt).toISOString();
  if (state.checkpoints.some((c) => c.at === at)) return;
  const level: Cefr = overall < 3.5 ? 'A1' : overall < 4.5 ? 'A2' : overall < 5.5 ? 'B1' : overall < 6.5 ? 'B2' : 'C1';
  commit({ ...state, level, placementAt: state.placementAt ?? at, baselineBand: state.baselineBand ?? overall, checkpoints: [...state.checkpoints, { at, level, band: overall }].slice(-20) });
}
/** Bugungi rejadagi vazifa bajarildi (bir martalik belgi). */
export function markDone(task: string): void {
  const key = TASK_BY_KIND[task] ?? task;
  const today = dayKey();
  const done = state.today.day === today ? state.today.done : [];
  if (done.includes(key)) { if (state.today.day !== today) commit({ ...state, today: { day: today, done } }); return; }
  commit({ ...state, today: { day: today, done: [...done, key] } });
}
const TASK_BY_KIND: Record<string, string> = { reading: 'reading', listening: 'listening', speaking: 'speaking', grammar: 'grammar', practice: 'practice', writing: 'writing' };
export function setTarget(target: number, examDate: string | null): void {
  commit({ ...state, target, examDate });
}
export function setDailyGoal(goal: number): void {
  commit({ ...state, dailyGoal: goal });
}
export function resetAll(): void {
  commit(defaultProfile(dayKey()));
}
