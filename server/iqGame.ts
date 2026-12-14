// IQ test (Davra'dan ko'chirildi: Sofsavdo/Davra apps/api/src/modules/iq, docs/iq-test.md).
// 25 ta topshiriq urug'dan (seed) yasaladi; javob kaliti va urug' faqat serverda, mijozga faqat shakllar boradi.
// Ball serverda: IRT (2PL) baho → IQ = 100 + 15·θ (55–145). Chaqiruv havolasi: do'st xuddi shu urug' bilan yechadi.
import type { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt } from 'node:crypto';
import { ApiError, byToken, playerIdOf } from './db';
import { buildIqTest, type IqKeyEntry } from './iq/iq-bank';
import { estimateIq, type IqEstimate } from './iq/iq-scoring';
import type { IqItem } from '../src/lib/iqTypes';

/** Topshiriqni o'qib bo'lmaydigan tezlik: ko'p javob shundan tez bo'lsa — natija reytingga kirmaydi. */
export const RUSHED_MS = 2_500;
/** 25 ta topshiriqni 90 soniyadan tez yechib bo'lmaydi. */
export const MIN_DURATION_MS = 90_000;
/** Ochilgan, lekin yakunlanmagan testlar shu muddatdan keyin yaroqsiz. */
export const PLAY_TTL_MS = 6 * 3_600_000;
const STARTS_PER_HOUR = 12;
/** Mehmon (ro'yxatdan o'tmagan) o'yinchi uchun chegara IP bo'yicha, faqat xotirada (bazaga IP yozilmaydi). */
const guestStarts = new Map<string, number[]>();
const guestLimited = (ip: string, now: number): boolean => {
  const list = (guestStarts.get(ip) ?? []).filter((t) => t > now - 3_600_000);
  if (guestStarts.size > 50_000) guestStarts.clear();
  if (list.length >= STARTS_PER_HOUR) { guestStarts.set(ip, list); return true; }
  list.push(now); guestStarts.set(ip, list); return false;
};
/** Sertifikat va chaqiruv uchun mehmon ismi: boshqaruv belgilarisiz, 24 belgigacha. */
export const cleanGuestName = (v: unknown): string | null => {
  const n = String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return n || null;
};
const tryPlayer = (db: DatabaseSync, token: string): { id: number } | null => {
  if (!token) return null;
  try { return byToken(db, token); } catch { return null; }
};
const TOP = 20;

export function ensureIqTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS iq_plays (
    id TEXT PRIMARY KEY,
    player_id INTEGER REFERENCES players(id),
    guest_name TEXT,
    seed INTEGER NOT NULL,
    challenge_of TEXT,
    started_at INTEGER NOT NULL,
    finished_at INTEGER,
    iq INTEGER,
    counted INTEGER NOT NULL DEFAULT 0,
    result TEXT
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS iq_plays_player ON iq_plays (player_id, started_at)');
  db.exec('CREATE INDEX IF NOT EXISTS iq_plays_rating ON iq_plays (counted, iq)');
}

/** Ko'p javob o'qib bo'lmaydigan darajada tez berilganmi (mijoz har topshiriq ekranda turgan vaqtni yuboradi). */
export function isRushed(times: unknown, answered: number): boolean {
  if (!Array.isArray(times) || answered === 0) return false;
  const fast = times.filter((t) => typeof t === 'number' && t >= 0 && t < RUSHED_MS).length;
  return fast >= Math.ceil(answered / 2);
}

export interface IqChallenger { nickname: string; iq: number }
export interface IqStart { id: string; items: IqItem[]; challenger: IqChallenger | null }

/** Chaqiruvchining (havola egasi) natijasi — mehmon ham ko'ra oladi (faqat taxallus va IQ). */
export function iqChallengeInfo(db: DatabaseSync, id: string): IqChallenger & { title: number } {
  const row = db.prepare(`SELECT COALESCE(p.nickname, q.guest_name, '') AS nickname, q.iq FROM iq_plays q LEFT JOIN players p ON p.id = q.player_id
    WHERE q.id = ? AND q.counted = 1`).get(String(id ?? '')) as { nickname: string; iq: number } | undefined;
  if (!row) throw new ApiError(404, 'Chaqiruv topilmadi');
  return { nickname: row.nickname, iq: row.iq, title: bandOf(row.iq) };
}

export const bandOf = (iq: number): 0 | 1 | 2 | 3 | 4 => (iq < 70 ? 0 : iq < 85 ? 1 : iq < 115 ? 2 : iq < 130 ? 3 : 4);

/** Test boshlash. O'yinlar bepul va ro'yxatdan o'tishsiz (egasi, 2026-12-14): token bo'lmasa — mehmon o'yini (reytingga kirmaydi). */
export function startIq(db: DatabaseSync, token: string, challenge?: string | null, guestName?: unknown, ip = 'x', now = Date.now()): IqStart {
  const p = tryPlayer(db, token);
  const recent = p ? (db.prepare('SELECT COUNT(*) AS n FROM iq_plays WHERE player_id = ? AND started_at > ?').get(p.id, now - 3_600_000) as { n: number }).n : 0;
  if (p ? recent >= STARTS_PER_HOUR : guestLimited(ip, now)) throw new ApiError(429, `Soatiga ${STARTS_PER_HOUR} tadan ko‘p test boshlab bo‘lmaydi`);
  let seed = randomInt(1, 2 ** 31);
  let challenger: IqChallenger | null = null;
  let challengeOf: string | null = null;
  if (challenge) {
    const c = db.prepare(`SELECT q.id, q.seed, q.player_id, q.iq, COALESCE(p.nickname, q.guest_name, '') AS nickname FROM iq_plays q LEFT JOIN players p ON p.id = q.player_id
      WHERE q.id = ? AND q.counted = 1`).get(String(challenge)) as { id: string; seed: number; player_id: number | null; iq: number; nickname: string } | undefined;
    // O'z chaqiruvini o'zi qayta yechsa — oddiy yangi test (bir xil savollarni yodlab, natijani ko'tarib bo'lmasin)
    if (c && (!p || c.player_id !== p.id)) { seed = c.seed; challengeOf = c.id; challenger = { nickname: c.nickname, iq: c.iq }; }
  }
  const id = randomBytes(9).toString('base64url');
  db.prepare('INSERT INTO iq_plays (id, player_id, guest_name, seed, challenge_of, started_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, p?.id ?? null, p ? null : cleanGuestName(guestName), seed, challengeOf, now);
  return { id, items: buildIqTest(seed).items, challenger };
}

export interface IqDone extends IqEstimate {
  id: string;
  counted: boolean;
  flags: string[];
  band: 0 | 1 | 2 | 3 | 4;
  xp: number;
  /** Chaqiruv bo'yicha o'ynalgan bo'lsa: kim bilan solishtirildi. */
  versus: (IqChallenger & { won: boolean | null }) | null;
  rating: IqRating;
}

/** Yakunlangan test uchun XP: hisoblangan natijada 20 + har to'g'ri javobga 2 (ko'pi 70). */
export const iqXp = (correct: number, counted: boolean): number => (counted ? Math.min(70, 20 + correct * 2) : 0);

export function submitIq(db: DatabaseSync, token: string, id: string, answers: unknown, times: unknown, now = Date.now()): IqDone {
  const row = db.prepare('SELECT id, player_id, seed, challenge_of, started_at, finished_at FROM iq_plays WHERE id = ?').get(String(id ?? '')) as
    { id: string; player_id: number | null; seed: number; challenge_of: string | null; started_at: number; finished_at: number | null } | undefined;
  // Hisobli o'yinni faqat egasi yakunlaydi; mehmon o'yini tasodifiy id (72 bit) bilan topiladi
  const p = row?.player_id != null ? byToken(db, token) : null;
  if (!row || (row.player_id != null && row.player_id !== p?.id)) throw new ApiError(404, 'Test topilmadi');
  if (row.finished_at !== null) throw new ApiError(409, 'Bu test allaqachon yakunlangan');
  if (now - row.started_at > PLAY_TTL_MS) throw new ApiError(410, 'Test muddati tugagan. Yangisini boshlang.');
  const key: IqKeyEntry[] = buildIqTest(row.seed).key;
  const est = estimateIq(key, answers);
  const flags: string[] = [];
  // Topshiriqlarning uchdan biridan kamiga javob — o'lchov emas: reyting va XP yo'q
  if (est.answered < Math.ceil(key.length / 3)) flags.push('too_few_answers');
  if (isRushed(times, est.answered)) flags.push('rushed');
  if (now - row.started_at < MIN_DURATION_MS) flags.push('too_fast');
  const counted = flags.length === 0;
  db.prepare('UPDATE iq_plays SET finished_at = ?, iq = ?, counted = ?, result = ? WHERE id = ?').run(now, est.iq, counted ? 1 : 0, JSON.stringify({ ...est, flags }), row.id);
  let versus: IqDone['versus'] = null;
  if (row.challenge_of) {
    const c = db.prepare(`SELECT COALESCE(p.nickname, q.guest_name, '') AS nickname, q.iq FROM iq_plays q LEFT JOIN players p ON p.id = q.player_id WHERE q.id = ?`).get(row.challenge_of) as { nickname: string; iq: number } | undefined;
    if (c) versus = { ...c, won: est.iq === c.iq ? null : est.iq > c.iq };
  }
  return { ...est, id: row.id, counted, flags, band: bandOf(est.iq), xp: iqXp(est.correct, counted), versus, rating: iqRating(db, token, now) };
}

export interface IqRating {
  top: { rank: number; nickname: string; iq: number; me: boolean }[];
  me: { rank: number; iq: number } | null;
  players: number;
}

/** Reyting: har kishining eng yaxshi hisoblangan natijasi (shoshilgan yoki kam javobli testlar kirmaydi). */
export function iqRating(db: DatabaseSync, token: string | undefined, now = Date.now()): IqRating {
  const meId = playerIdOf(db, token, now);
  const rows = db.prepare(`SELECT q.player_id AS pid, p.nickname, MAX(q.iq) AS best, MIN(q.finished_at) AS first
    FROM iq_plays q JOIN players p ON p.id = q.player_id
    WHERE q.counted = 1 AND q.iq IS NOT NULL GROUP BY q.player_id ORDER BY best DESC, first ASC`).all() as { pid: number; nickname: string; best: number }[];
  const mine = rows.find((r) => r.pid === meId);
  return {
    top: rows.slice(0, TOP).map((r) => ({ rank: 1 + rows.filter((x) => x.best > r.best).length, nickname: r.nickname, iq: r.best, me: r.pid === meId })),
    me: mine ? { rank: 1 + rows.filter((x) => x.best > mine.best).length, iq: mine.best } : null,
    players: rows.length,
  };
}
