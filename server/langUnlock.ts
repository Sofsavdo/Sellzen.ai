// Til kurslarini ochish (egasi qarori, 2026-12-02). Har til ALOHIDA:
//  - boshlanish (birinchi LANG_FREE_MODULES modul) — shartsiz bepul;
//  - A1 ning qolgani — LANG_A1_FRIENDS faol do'st YOKI bir martalik LANG_A1_PRICE to'lov (doimiy);
//  - A2 va undan yuqori, kasb modullari — LANG_A2_FRIENDS faol do'st (doimiy) YOKI oylik LANG_A2_PRICE to'lov (30 kun);
//  - «Tillar» tarifi, All Access, Premium — hamma tillar shartsiz ochiq (bu yerda yozuv kerak emas: entitle.hasLangAccess).
// Do'stlar — umumiy «kredit»: faol do'stlar soni (referral.qualifiedFriends) minus do'st bilan ochishga sarflanganlari.
// Bitta do'st bitta ochishga sarflanadi: masalan, rus A1 (2) + nemis A1 (2) = 4 ta faol do'st.
import type { DatabaseSync } from 'node:sqlite';
import { ApiError, tx } from './db';
import { qualifiedFriends } from './referral';
import { settingValue } from './settings';

export const UNLOCK_LANGS = ['ko', 'de', 'ru', 'tr'] as const;
export type UnlockLang = (typeof UNLOCK_LANGS)[number];
export type UnlockLevel = 'a1' | 'a2';
const DAY = 86_400_000;

export function ensureLangUnlockTable(db: DatabaseSync): void {
  db.exec('CREATE TABLE IF NOT EXISTS lang_unlocks (player_id INTEGER NOT NULL, lang TEXT NOT NULL, level TEXT NOT NULL, source TEXT NOT NULL, friends INTEGER NOT NULL DEFAULT 0, until INTEGER, at INTEGER NOT NULL, PRIMARY KEY (player_id, lang, level))');
}

const isLang = (x: unknown): x is UnlockLang => typeof x === 'string' && (UNLOCK_LANGS as readonly string[]).includes(x);
const isLevel = (x: unknown): x is UnlockLevel => x === 'a1' || x === 'a2';

/** To'lov turi nomi: lang_a1_ru (bir martalik), lang_a2_ru (30 kun). */
export const unlockTrack = (lang: UnlockLang, level: UnlockLevel): string => `lang_${level}_${lang}`;
export function parseUnlockTrack(track: string): { lang: UnlockLang; level: UnlockLevel } | null {
  const m = /^lang_(a1|a2)_([a-z]{2})$/.exec(track);
  return m && isLang(m[2]) ? { lang: m[2], level: m[1] as UnlockLevel } : null;
}

export const unlockCost = (level: UnlockLevel, env: NodeJS.ProcessEnv = process.env): number => settingValue(level === 'a1' ? 'LANG_A1_FRIENDS' : 'LANG_A2_FRIENDS', env);
export const unlockPrice = (level: UnlockLevel, env: NodeJS.ProcessEnv = process.env): number => settingValue(level === 'a1' ? 'LANG_A1_PRICE' : 'LANG_A2_PRICE', env);
/** To'lov necha kunga ochadi: A1 — doimiy (0), A2 — 30 kun. */
export const unlockDays = (level: UnlockLevel): number => (level === 'a1' ? 0 : 30);

interface Row { lang: string; level: string; source: string; friends: number; until: number | null }
const rowsOf = (db: DatabaseSync, playerId: number): Row[] => db.prepare('SELECT lang, level, source, friends, until FROM lang_unlocks WHERE player_id = ?').all(playerId) as unknown as Row[];

/** Faol (amaldagi) ochilishlar: until = null — doimiy. */
export function activeUnlocks(db: DatabaseSync, playerId: number, now = Date.now()): Record<UnlockLang, { a1: number | null | false; a2: number | null | false }> {
  const out = Object.fromEntries(UNLOCK_LANGS.map((l) => [l, { a1: false, a2: false }])) as Record<UnlockLang, { a1: number | null | false; a2: number | null | false }>;
  for (const r of rowsOf(db, playerId)) if (isLang(r.lang) && isLevel(r.level) && (r.until === null || r.until > now)) out[r.lang][r.level] = r.until;
  return out;
}

/** Do'st bilan ochishga sarflangan do'stlar. */
export const spentFriends = (db: DatabaseSync, playerId: number): number => {
  const lang = (db.prepare("SELECT COALESCE(SUM(friends), 0) AS n FROM lang_unlocks WHERE player_id = ? AND source = 'invite'").get(playerId) as { n: number }).n;
  let free = 0; // bepul dars limitini erta ochishga sarflangan do'stlar (umumiy hamyon)
  try { free = (db.prepare('SELECT COALESCE(SUM(friends), 0) AS n FROM free_resets WHERE player_id = ?').get(playerId) as { n: number }).n; } catch { /* jadval hali yo'q */ }
  return lang + free;
};

export interface UnlockStatus {
  friends: number; spent: number; available: number; invited: number; pending: number;
  costs: Record<UnlockLevel, number>; prices: Record<UnlockLevel, number>;
  unlocks: ReturnType<typeof activeUnlocks>;
}
export function unlockStatus(db: DatabaseSync, playerId: number, now = Date.now(), env: NodeJS.ProcessEnv = process.env): UnlockStatus {
  const friends = qualifiedFriends(db, playerId), spent = spentFriends(db, playerId);
  const invited = (db.prepare('SELECT COUNT(*) AS n FROM players WHERE referred_by = ?').get(playerId) as { n: number }).n;
  return {
    friends, spent, available: Math.max(0, friends - spent), invited, pending: Math.max(0, invited - friends),
    costs: { a1: unlockCost('a1', env), a2: unlockCost('a2', env) }, prices: { a1: unlockPrice('a1', env), a2: unlockPrice('a2', env) },
    unlocks: activeUnlocks(db, playerId, now),
  };
}

/** Do'stlar evaziga ochish (doimiy). Yetarli faol do'st bo'lmasa — 409. Allaqachon doimiy ochiq bo'lsa — hech narsa sarflanmaydi. */
export function unlockWithFriends(db: DatabaseSync, playerId: number, lang: unknown, level: unknown, now = Date.now(), env: NodeJS.ProcessEnv = process.env): UnlockStatus {
  if (!isLang(lang) || !isLevel(level)) throw new ApiError(400, 'Noma’lum til yoki daraja');
  tx(db, () => {
    const cur = db.prepare('SELECT until FROM lang_unlocks WHERE player_id = ? AND lang = ? AND level = ?').get(playerId, lang, level) as { until: number | null } | undefined;
    if (cur && cur.until === null) return; // doimiy ochiq
    const cost = unlockCost(level, env);
    const available = qualifiedFriends(db, playerId) - spentFriends(db, playerId);
    if (available < cost) throw new ApiError(409, `Yana ${cost - Math.max(0, available)} ta faol do‘st kerak`);
    db.prepare("INSERT INTO lang_unlocks (player_id, lang, level, source, friends, until, at) VALUES (?, ?, ?, 'invite', ?, NULL, ?) ON CONFLICT(player_id, lang, level) DO UPDATE SET source = 'invite', friends = excluded.friends, until = NULL, at = excluded.at")
      .run(playerId, lang, level, cost, now);
  });
  return unlockStatus(db, playerId, now, env);
}

/** To'lov yetkazilganda (payments.applyResult tranzaksiyasi ichida). A1 — doimiy; A2 — amaldagi muddatdan keyin 30 kun. Do'st bilan doimiy ochilgan bo'lsa — o'zgarmaydi. */
export function grantUnlockPayment(db: DatabaseSync, playerId: number, track: string, now = Date.now()): boolean {
  const t = parseUnlockTrack(track);
  if (!t) return false;
  const cur = db.prepare('SELECT until FROM lang_unlocks WHERE player_id = ? AND lang = ? AND level = ?').get(playerId, t.lang, t.level) as { until: number | null } | undefined;
  if (cur && cur.until === null) return true;
  const days = unlockDays(t.level);
  const until = days === 0 ? null : Math.max(now, cur?.until ?? 0) + days * DAY;
  db.prepare("INSERT INTO lang_unlocks (player_id, lang, level, source, friends, until, at) VALUES (?, ?, ?, 'pay', 0, ?, ?) ON CONFLICT(player_id, lang, level) DO UPDATE SET source = 'pay', until = excluded.until, at = excluded.at")
    .run(playerId, t.lang, t.level, until, now);
  return true;
}
