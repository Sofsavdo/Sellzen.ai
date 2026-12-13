import { Award, Bot, BookOpenCheck, GraduationCap, BookOpen, Clapperboard, ClipboardList, CreditCard, LineChart as ChartIcon, ListChecks, PenLine, Gamepad2, House, Languages, Puzzle, Swords, Target, Timer, Trophy, User, type LucideIcon } from 'lucide-react';

import type { Key } from '../i18n';
import { currentCourse } from '../lib/courseFrom';

export interface NavItem { href: string; label: Key; icon: LucideIcon; short?: Key }

export const NAV: NavItem[] = [
  { href: '#/english', label: 'nav.learn', icon: BookOpenCheck },
  { href: '#/coach', label: 'nav.coach', icon: Bot },
  { href: '#/exam', label: 'nav.exam', icon: Target },
  { href: '#/grammar', label: 'nav.grammar', icon: Puzzle },
  { href: '#/mocks', label: 'nav.mocks', icon: Timer },
  { href: '#/games', label: 'nav.games', icon: Gamepad2 },
  { href: '#/league', label: 'nav.league', icon: Trophy },
  { href: '#/duel', label: 'nav.duel', icon: Swords },
];
export const MISTAKES: NavItem = { href: '#/mistakes', label: 'nav.mistakes', icon: ClipboardList };
export const HOME: NavItem = { href: '#/', label: 'nav.home', icon: House };
export const PROFILE: NavItem = { href: '#/profile', label: 'nav.profile', icon: User };
export const CERTIFICATES: NavItem = { href: '#/certificates', label: 'nav.certificates', icon: Award };
export const LANGS_TAB: NavItem = { href: '#/til', label: 'nav.langs', icon: Languages };
export const TABS: NavItem[] = [HOME, NAV[0]!, LANGS_TAB, NAV[1]!, NAV[2]!, PROFILE]; // Home, General English, Tillar (nemis/koreys/rus/turk), AI Coach, Exam, Profile
export const PRACTICE: NavItem = { href: '#/practice', label: 'nav.practice', icon: PenLine };
export const HOMEWORK: NavItem = { href: '#/homework', label: 'nav.homework', icon: ListChecks };
export const RESULTS: NavItem = { href: '#/results', label: 'nav.results', icon: ChartIcon };
export const SHADOW: NavItem = { href: '#/shadow', label: 'nav.shadow', icon: Clapperboard };
export const TOOLS: NavItem = { href: '#/tools', label: 'nav.tools', icon: BookOpen };
export const IELTS_COURSE: NavItem = { href: '#/ielts', label: 'nav.ieltsCourse', icon: GraduationCap };
export const SAT_COURSE: NavItem = { href: '#/sat', label: 'nav.satCourse', icon: GraduationCap };
export const CEFR_COURSE: NavItem = { href: '#/cefr', label: 'nav.cefrCourse', icon: GraduationCap };

export const isActive = (hash: string, base: string): boolean =>
  base === '#/' ? hash === '#/' || hash === '' : hash === base || hash.startsWith(base + '/');
export const PRICING: NavItem = { href: '#/pricing', label: 'nav.pricing', icon: CreditCard };
const by = (h: string): NavItem => NAV.find((n) => n.href === h)!;

/** 7 ta asosiy bo'lim. Har bo'limning ichki sahifalari bo'lim tepasidagi yorliqlarda (SubNav) — menyu qisqa, hech bir sahifa yo'qolmaydi. */
export interface Section { id: string; item: NavItem; children: NavItem[]; /** Ichki menyuda yorliq bo'lmaydi, lekin shu bo'limga tegishli (masalan mock sahifalari) — «Imtihon» yorlig'i faol bo'ladi */ also?: NavItem[] }
const LESSONS: NavItem = { href: '#/learn', label: 'nav.s.ge', icon: BookOpenCheck };
const EXAM_ENV: NavItem = { href: '#/exam', label: 'nav.s.examEnv', icon: Target };
export const MOCK_IELTS: NavItem = { href: '#/mocks', label: 'nav.s.mockIelts', icon: Timer };
export const MOCK_CEFR: NavItem = { href: '#/mocks/cefr', label: 'nav.s.mockCefr', icon: Timer };
export const MOCK_SAT: NavItem = { href: '#/mocks/sat', label: 'nav.s.mockSat', icon: Timer };
/** Ichki menyuda qisqa nom (telefonda bir qatorga sig'ishi uchun); to'liq nomi yon menyuda va title'da. */
const sh = (n: NavItem, short: Key): NavItem => ({ ...n, short });
export const SECTIONS: Section[] = [
  { id: 'home', item: HOME, children: [] },
  // Ingliz tili: BITTA ro'yxat sahifasi (#/english) — barcha darslar, kurslar va mashqlar shu yerdan tanlanadi; ichki sahifalarda yuqori menyu yo'q, tepada «orqaga» havolasi (egasi, 2026-12-08)
  { id: 'learn', item: by('#/english'), children: [], also: [LESSONS, IELTS_COURSE, CEFR_COURSE, SAT_COURSE, by('#/grammar'), by('#/games'), PRACTICE, MISTAKES, SHADOW, HOMEWORK] },
  // Mock (avval «Imtihon»): bitta sahifa (IELTS / CEFR / SAT yorliqlari ichida); natijalar tarixi va hisoblagich — sahifa pastidagi yopiq qatorlar
  { id: 'exam', item: by('#/exam'), children: [], also: [RESULTS, TOOLS, MOCK_IELTS, MOCK_CEFR, MOCK_SAT] },
  { id: 'coach', item: by('#/coach'), children: [] },
  { id: 'league', item: by('#/league'), children: [by('#/league'), by('#/duel')] },
  // Profil: bitta sahifa; sertifikat va obuna — undan ochiladigan sahifalar
  { id: 'profile', item: PROFILE, children: [], also: [CERTIFICATES, PRICING] },
];

/**
 * Kurslar (IELTS, SAT, CEFR) — o'z sahifalari bor, darslari `#/learn/<id>` manzilida ochiladi.
 * Ular «Ingliz tili» bo'limiga tegishli (yuqori menyu, pastki panel, sarlavha), lekin ichki menyuda o'z yorlig'i faol bo'ladi.
 * `lessonCourse` — CEFR kursidan ochilgan General English darsi uchun (sessiyada saqlangan kontekst).
 */
export function courseContext(hash: string, lessonCourse: string | null = currentCourse()): NavItem | null {
  if (hash === SAT_COURSE.href) return SAT_COURSE;
  if (hash === CEFR_COURSE.href) return CEFR_COURSE;
  const id = hash.match(/^#\/learn\/([\w-]+)$/)?.[1];
  if (!id) return null;
  if (id.startsWith('sat-')) return SAT_COURSE;
  if (id.startsWith('ie-')) return IELTS_COURSE;
  return lessonCourse === CEFR_COURSE.href ? CEFR_COURSE : null;
}
/** Pastki panel: kurs sahifalarida «Ingliz tili» yorlig'i faol. */
export const tabActive = (hash: string, base: string): boolean => {
  const c = courseContext(hash);
  if (c) return base === '#/english';
  // Bo'lim ichidagi sahifa (masalan Mock CEFR) — o'sha bo'lim yorlig'i faol
  const w = sectionOf(hash);
  if (w && w.section.item.href !== '#/' && SECTIONS_TABBED.has(w.section.item.href)) return w.section.item.href === base;
  return isActive(hash, base);
};
const SECTIONS_TABBED = new Set(['#/english', '#/exam', '#/coach', '#/profile']);

/** Joriy manzil qaysi bo'limga va qaysi ichki sahifaga tegishli (eng uzun mos keluvchi). */
/** `page` — faol yorliq (ichki menyu uchun); `exact` — aynan ochilgan sahifa (sarlavha uchun, masalan «Obuna», «Profil» emas). */
export function sectionOf(hash: string): { section: Section; page: NavItem; exact?: NavItem } | null {
  const course = courseContext(hash);
  if (course) return { section: SECTIONS.find((s) => s.id === 'learn')!, page: course };
  let best: { section: Section; page: NavItem; exact?: NavItem } | null = null;
  for (const s of SECTIONS) {
    for (const n of [s.item, ...s.children]) {
      if (isActive(hash, n.href) && (!best || n.href.length > best.page.href.length)) best = { section: s, page: n };
    }
    // Yorlig'i yo'q sahifalar (mock): bo'lim shu, faol yorliq — bo'limning bosh sahifasi
    for (const n of s.also ?? []) if (isActive(hash, n.href) && (!best || n.href.length > (best.exact ?? best.page).href.length)) best = { section: s, page: s.children[0] ?? s.item, exact: n };
  }
  return best;
}
