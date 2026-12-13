// Til kursi lug'ati (brauzer): interfeys tili o'zbekcha bo'lmasa, kurs sahifasi ochilganda serverdan olinadi va keshlanadi.
import { useSyncExternalStore } from 'react';
import { getLang, L } from '../i18n';
import { localizeCourse } from './l10n';
import { readFor } from './readScript';
import { promptHints } from './geHints';
import type { LangCourse } from './types';

type Dict = Record<string, string>;
const dicts = new Map<string, Dict>();
const loading = new Set<string>();
const localized = new Map<string, { ver: number; c: LangCourse }>();
let ver = 0;
const subs = new Set<() => void>();
const bump = () => { ver++; subs.forEach((f) => f()); };
const waiting = new Set<string>();
const FIRST_WAIT_MS = 4000;
const settle = (k: string) => { if (waiting.delete(k)) bump(); };
const KEY = (lang: string, id: string) => `bandly.i18n.course.${lang}.${id}`;

function readCache(lang: string, id: string): { v: string; dict: Dict } | null {
  try { const j = JSON.parse(localStorage.getItem(KEY(lang, id)) ?? 'null') as { v: string; dict: Dict } | null; return j?.dict ? j : null; } catch { return null; }
}

/** Kurs lug'atini yuklaydi (bir marta). Keshdagi nusxa darhol ishlatiladi, yangisi fonda olinadi. */
export function ensureCourseDict(id: string, fetchImpl: typeof fetch = fetch): void {
  const lang = getLang();
  if (lang === 'uz') return;
  const k = `${lang}:${id}`;
  if (loading.has(k)) return;
  loading.add(k);
  const cached = readCache(lang, id);
  if (cached) { dicts.set(k, cached.dict); bump(); }
  else { waiting.add(k); setTimeout(() => settle(k), FIRST_WAIT_MS); } // birinchi kirish: lug'at kelguncha (ko'pi bilan 4 s) o'zbekcha matn ko'rinmasin
  void fetchImpl(`/api/i18n/${lang}/course/${id}?v=${encodeURIComponent(cached?.v ?? '')}`, { signal: AbortSignal.timeout(15000) })
    .then(async (r) => {
      if (r.status === 304 || !r.ok) return;
      const j = (await r.json()) as { v: string; dict: Dict };
      dicts.set(k, j.dict ?? {}); waiting.delete(k); bump();
      try { localStorage.setItem(KEY(lang, id), JSON.stringify(j)); } catch { /* joy yo'q */ }
    })
    .catch(() => undefined)
    .finally(() => settle(k));
}

/** Keshsiz birinchi kirishda kurs lug'ati hali kelmagan (sahifa o'zbekcha matnni bir zum ko'rsatmasin — yuklanish ko'rinadi). */
export const courseDictPending = (id: string): boolean => waiting.has(`${getLang()}:${id}`);

/** Kursning interfeys tilidagi nusxasi (tarjima bo'lmagan matnlar — umumiy lug'atdan, u ham bo'lmasa o'zbekcha). */
export function localize(c: LangCourse): LangCourse {
  const lang = getLang();
  if (lang === 'uz') return c;
  const k = `${lang}:${c.id}`;
  const hit = localized.get(k);
  if (hit && hit.ver === ver) return hit.c;
  const d = dicts.get(k) ?? {};
  const out = localizeCourse(c, (s) => d[s] ?? L(s), (r) => readFor(r, lang, c.id));
  localized.set(k, { ver, c: out });
  return out;
}

/** Lug'at yuklanganda kurs sahifasi qayta chiziladi. */
export const useCourseDictVersion = (): number => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => ver, () => ver);

/** Ingliz tili kursi: dars matni (o'zbekcha manba) interfeys tiliga o'giriladi; tarjima bo'lmasa — o'zbekcha qoladi. */
const GE = 'ge';
export function useGeDict(): number {
  const v = useCourseDictVersion();
  if (getLang() !== 'uz') ensureCourseDict(GE);
  return v;
}
export function T(s: string): string;
export function T(s: string | undefined): string | undefined;
export function T(s: string | undefined): string | undefined {
  if (!s) return s;
  const lang = getLang();
  if (lang === 'uz') return s;
  const d = dicts.get(`${lang}:${GE}`);
  if (!d) return s;
  const n = s.replace(/\s+/g, ' ').trim();
  return d[n] ?? s;
}

const normAns = (s: string): string => s.toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').trim().replace(/^to /, '');
/** Savoldagi o'zbekcha ishoralarni `tr` bilan o'giradi; tarjimasi javobning o'zi bo'lib qolsa (inglizcha interfeysda «(qizil)» → red) — ishora olib tashlanadi. */
export function localizePrompt(prompt: string, answers: readonly string[], tr: (s: string) => string): string {
  const hints = promptHints(prompt);
  if (!hints.length) return prompt;
  const ans = new Set(answers.map(normAns));
  let out = prompt;
  for (const h of hints) { const x = tr(h); out = out.replace(`(${h})`, ans.has(normAns(x)) ? '' : `(${x})`); }
  return out.replace(/\s+([.?!:,])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}
/** Ingliz kursi savoli interfeys tilida (o'zbekchada o'zgarishsiz). */
export const localPrompt = (prompt: string, answers: readonly string[] = []): string => (getLang() === 'uz' ? prompt : localizePrompt(prompt, answers, T));
