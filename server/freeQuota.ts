// Bepul tarif kvotasi (serverda — hisobli o'quvchilar uchun; mehmonlar uchun ilova shu qoidalarni qurilmada qo'llaydi).
// Qoidalar src/lib/freeRules.ts da (server va ilova bir xil hisoblaydi). Chegaralar Railway o'zgaruvchilari bilan sozlanadi.
import type { DatabaseSync } from 'node:sqlite';
import { courseTracks, DEFAULT_LIMITS, decide, emptyState, isCourse, tashkentDay, validLessonId, weekKey, windowOf, type Course, type FreeLimits, type FreeState } from '../src/lib/freeRules';
import { ApiError, byToken, tx } from './db';
import { qualifiedFriends } from './referral';
import { spentFriends } from './langUnlock';

const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : d; };
export function freeLimitsFromEnv(env: NodeJS.ProcessEnv = process.env): FreeLimits {
  return {
    perDay: num(env.FREE_LESSONS_PER_DAY, DEFAULT_LIMITS.perDay),
    firstDay: num(env.FREE_FIRST_DAY_LESSONS, DEFAULT_LIMITS.firstDay),
    writingPerWeek: num(env.FREE_WRITING_PER_WEEK, DEFAULT_LIMITS.writingPerWeek),
    speakingPerWeek: num(env.FREE_SPEAKING_PER_WEEK, DEFAULT_LIMITS.speakingPerWeek),
    windowHours: Math.max(1, num(env.FREE_WINDOW_HOURS, DEFAULT_LIMITS.windowHours)),
  };
}
/** Limitni oynada erta ochish uchun kerak faol do'stlar soni (0 — do'st bilan ochish o'chiq). */
export function freeResetCost(env: NodeJS.ProcessEnv = process.env): number { return num(env.FREE_RESET_FRIENDS, 1); }

export function ensureFreeTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS free_unlocks (
    player_id INTEGER NOT NULL, lesson_id TEXT NOT NULL, course TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL,
    PRIMARY KEY (player_id, lesson_id)
  );
  CREATE TABLE IF NOT EXISTS free_resets (
    player_id INTEGER NOT NULL, course TEXT NOT NULL, at INTEGER NOT NULL, friends INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS free_walls (
    player_id INTEGER NOT NULL, day TEXT NOT NULL, course TEXT NOT NULL, at INTEGER NOT NULL,
    PRIMARY KEY (player_id, day, course)
  );`);
}

const hasTrack = (db: DatabaseSync, playerId: number, track: string, now: number): boolean =>
  !!db.prepare('SELECT 1 FROM subscriptions WHERE player_id = ? AND track = ? AND until > ? LIMIT 1').get(playerId, track, now);

function stateOf(db: DatabaseSync, playerId: number): FreeState {
  const rows = db.prepare('SELECT lesson_id, course, day, at FROM free_unlocks WHERE player_id = ? ORDER BY at').all(playerId) as { lesson_id: string; course: Course; day: string; at: number }[];
  const s = emptyState();
  for (const r of rows) { s.unlocked[r.lesson_id] = { course: r.course, day: r.day, at: r.at }; s.firstDay ??= r.day; }
  for (const r of db.prepare('SELECT course, at FROM free_resets WHERE player_id = ? ORDER BY at').all(playerId) as { course: Course; at: number }[]) (s.resets![r.course] ??= []).push(r.at);
  return s;
}

export interface FreeStatus { limits: FreeLimits; subscribed: { grammar: boolean; exam: boolean }; state: FreeState; friends: { available: number; cost: number } }
/** Do'st krediti: faol do'stlar minus sarflanganlar (til ochish + bepul limitni erta ochish; umumiy hamyon). */
export function friendCredit(db: DatabaseSync, playerId: number): number {
  return Math.max(0, qualifiedFriends(db, playerId) - spentFriends(db, playerId));
}
export function freeStatus(db: DatabaseSync, token: string, limits: FreeLimits, now = Date.now(), env: NodeJS.ProcessEnv = process.env): FreeStatus {
  const p = byToken(db, token);
  return { limits, subscribed: { grammar: hasTrack(db, p.id, 'grammar', now), exam: hasTrack(db, p.id, 'exam', now) }, state: stateOf(db, p.id), friends: { available: friendCredit(db, p.id), cost: freeResetCost(env) } };
}

/** Yangi darsni ochish. Obunachi — har doim mumkin (kvota sarflanmaydi). Rad etilsa — "devor" qayd etiladi (konversiya tahlili uchun). resetAt — limit qachon yangilanadi (limit tugagan bo'lsa). */
export function unlockLesson(db: DatabaseSync, token: string, course: unknown, lessonId: unknown, limits: FreeLimits, now = Date.now()): { ok: boolean; left: number; resetAt: number | null; subscribed: boolean } {
  if (!isCourse(course) || !validLessonId(lessonId)) throw new ApiError(400, 'Noto‘g‘ri so‘rov');
  const p = byToken(db, token);
  if (courseTracks(course).some((t) => hasTrack(db, p.id, t, now))) return { ok: true, left: Number.POSITIVE_INFINITY, resetAt: null, subscribed: true };
  const today = tashkentDay(now);
  const s = stateOf(db, p.id);
  const d = decide(s, course, lessonId, now, limits);
  if (!d.ok) {
    db.prepare('INSERT OR IGNORE INTO free_walls (player_id, day, course, at) VALUES (?, ?, ?, ?)').run(p.id, today, course, now);
    return { ok: false, left: 0, resetAt: d.resetAt, subscribed: false };
  }
  if (!d.already) db.prepare('INSERT OR IGNORE INTO free_unlocks (player_id, lesson_id, course, day, at) VALUES (?, ?, ?, ?, ?)').run(p.id, lessonId, course, today, now);
  return { ok: true, left: d.left, resetAt: d.resetAt, subscribed: false };
}

/** Limit tugaganda do'st krediti evaziga oynani erta tugatish. Limit hali tugamagan yoki kredit yetmasa — rad etiladi (kredit sarflanmaydi). */
export function resetWithFriends(db: DatabaseSync, token: string, course: unknown, limits: FreeLimits, now = Date.now(), env: NodeJS.ProcessEnv = process.env): { ok: boolean; friends: { available: number; cost: number } } {
  if (!isCourse(course)) throw new ApiError(400, 'Noto‘g‘ri so‘rov');
  const p = byToken(db, token);
  const cost = freeResetCost(env);
  if (cost <= 0) throw new ApiError(409, 'Do‘st bilan ochish hozir o‘chiq');
  tx(db, () => {
    const w = windowOf(stateOf(db, p.id), course, now, limits);
    if (w.left > 0) throw new ApiError(409, 'Limit hali tugamagan');
    if (friendCredit(db, p.id) < cost) throw new ApiError(409, `Yana ${cost - friendCredit(db, p.id)} ta faol do‘st kerak`);
    db.prepare('INSERT INTO free_resets (player_id, course, at, friends) VALUES (?, ?, ?, ?)').run(p.id, course, now, cost);
  });
  return { ok: true, friends: { available: friendCredit(db, p.id), cost } };
}

/** Obunasiz o'quvchining haftalik bepul AI baholashi: kalit va chegara. */
export const freeAssessKey = (kind: 'writing' | 'speaking', now: number): string => `assess-free-${kind}:${weekKey(now)}`;
export const freeAssessLimit = (kind: 'writing' | 'speaking', limits: FreeLimits): number => (kind === 'writing' ? limits.writingPerWeek : limits.speakingPerWeek);

/** Admin uchun: devorga urilganlar va ulardan 7 kun ichida obuna olganlar (haqiqiy ma'lumot). */
export function wallStats(db: DatabaseSync, now = Date.now(), days = 30): { walled: number; converted: number; rate: number | null; today: number } {
  const since = now - days * 86_400_000;
  const firsts = db.prepare('SELECT player_id, MIN(at) AS at FROM free_walls WHERE at > ? GROUP BY player_id').all(since) as { player_id: number; at: number }[];
  const paid = db.prepare("SELECT 1 FROM payments WHERE player_id = ? AND status = 'success' AND paid_at BETWEEN ? AND ? LIMIT 1");
  const converted = firsts.filter((f) => paid.get(f.player_id, f.at, f.at + 7 * 86_400_000)).length;
  const today = (db.prepare('SELECT COUNT(*) AS n FROM free_walls WHERE day = ?').get(tashkentDay(now)) as { n: number }).n;
  return { walled: firsts.length, converted, rate: firsts.length ? Math.round((converted / firsts.length) * 1000) / 10 : null, today };
}
