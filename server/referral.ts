// Referal dasturi: har o'quvchining taklif kodi; yangi hisob kod bilan ochilsa — taklif qilgan kishiga bog'lanadi.
// Faollashgan do'stlar ikki tomonga admin boshqaradigan REF_XP beradi. Starter obuna mukofoti alohida emas:
// yangi do'st guruhga qo'shilib, admin belgilagan muddat/obuna/dars shartlarini bajargandagina guruh pog'onalaridan beriladi.
import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { awardXp } from './xp';

/** Ikkala tomonga beriladigan XP (admin panel: REF_XP). Har chaqiruvda o'qiladi. */
export const refXp = (env: NodeJS.ProcessEnv = process.env): number => Math.max(0, Math.min(150, Math.floor(Number(env.REF_XP ?? 100) || 0)));
/** Eski sozlama parseri (mukofot berishda ishlatilmaydi). */
export const refPlanDays = (env: NodeJS.ProcessEnv = process.env): number => Math.max(0, Math.min(30, Math.floor(Number(env.REF_PLAN_DAYS ?? 0) || 0)));
/** Eski sozlama parseri (mukofot berishda ishlatilmaydi). */
export const refPlanCap = (env: NodeJS.ProcessEnv = process.env): number => Math.max(0, Math.floor(Number(env.REF_PLAN_MONTHLY_CAP ?? 3) || 0));

export function ensureReferralColumns(db: DatabaseSync): void {
  const cols = (db.prepare('PRAGMA table_info(players)').all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes('ref_code')) db.exec('ALTER TABLE players ADD COLUMN ref_code TEXT');
  if (!cols.includes('referred_by')) db.exec('ALTER TABLE players ADD COLUMN referred_by INTEGER');
  if (!cols.includes('ref_rewarded')) db.exec('ALTER TABLE players ADD COLUMN ref_rewarded INTEGER NOT NULL DEFAULT 0');
  if (!cols.includes('ref_rewarded_at')) db.exec('ALTER TABLE players ADD COLUMN ref_rewarded_at INTEGER');
  if (!cols.includes('ref_host_days')) db.exec('ALTER TABLE players ADD COLUMN ref_host_days INTEGER NOT NULL DEFAULT 0'); // shu taklif uchun taklif qilganga berilgan kunlar
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS players_ref_code ON players (ref_code) WHERE ref_code IS NOT NULL');
}

const ALPH = 'abcdefghjkmnpqrstuvwxyz23456789';
export const isRefCode = (s: unknown): s is string => typeof s === 'string' && /^[a-z2-9]{6,10}$/.test(s);

/** O'quvchining taklif kodi (birinchi so'ralganda yaratiladi). */
export function refCodeOf(db: DatabaseSync, playerId: number): string {
  const row = db.prepare('SELECT ref_code FROM players WHERE id = ?').get(playerId) as { ref_code: string | null } | undefined;
  if (row?.ref_code) return row.ref_code;
  for (;;) {
    const code = [...randomBytes(7)].map((b) => ALPH[b % ALPH.length]).join('');
    try { db.prepare('UPDATE players SET ref_code = ? WHERE id = ? AND ref_code IS NULL').run(code, playerId); break; } catch { /* takror — boshqasi */ }
  }
  return (db.prepare('SELECT ref_code FROM players WHERE id = ?').get(playerId) as { ref_code: string }).ref_code;
}

/** Yangi hisobni taklif qilgan kishiga bog'laydi (faqat yangi ochilgan, hali bog'lanmagan va o'zi emas). */
/** Creator tracking linkining kodi (creator_links): faol link va tasdiqlangan hamkor bo'lsagina taklif qilganga aylanadi. Eski ref_code'lar o'zgarishsiz ishlaydi. */
function linkOwner(db: DatabaseSync, code: string): { id: number } | undefined {
  try {
    return db.prepare(`SELECT l.creator_id AS id FROM creator_links l JOIN players p ON p.id = l.creator_id LEFT JOIN creator_profiles cp ON cp.player_id = l.creator_id
      WHERE l.code = ? AND l.active = 1 AND p.role = 'creator' AND COALESCE(cp.status, 'approved') = 'approved'`).get(code) as { id: number } | undefined;
  } catch { return undefined; } // jadval yo'q (eski baza/test)
}
export function attachReferral(db: DatabaseSync, newPlayerId: number, code: unknown): boolean {
  if (!isRefCode(code)) return false;
  const ref = (db.prepare('SELECT id FROM players WHERE ref_code = ?').get(code) as { id: number } | undefined) ?? linkOwner(db, code);
  if (!ref || ref.id === newPlayerId) return false;
  return Number(db.prepare('UPDATE players SET referred_by = ? WHERE id = ? AND referred_by IS NULL').run(ref.id, newPlayerId).changes) > 0;
}

/** Server baholagan Mock Arena testi ham haqiqiy mashg'ulot: savollarning kamida yarmiga javob berilgan va kamida bittasi to'g'ri
 *  (bo'sh topshirilgan yoki tasodifan bosilgan test mukofot bermaydi). Jadval hali yaratilmagan bo'lsa — false. */
function meaningfulMock(db: DatabaseSync, playerId: number): unknown {
  try {
    return db.prepare("SELECT 1 FROM exam_results WHERE player_id = ? AND module IN ('ielts-skill', 'cefr') AND total > 0 AND answered * 2 >= total AND correct > 0 LIMIT 1").get(playerId);
  } catch { return undefined; }
}

/** Taklif qilingan o'quvchi haqiqiy mashg'ulot (dars, daraja testi yoki mazmunli mock) bajargach — bir marta, ikkala tomonga XP. */
export function maybeRewardReferral(db: DatabaseSync, playerId: number, now = Date.now(), env: NodeJS.ProcessEnv = process.env): boolean {
  const p = db.prepare('SELECT referred_by, ref_rewarded FROM players WHERE id = ?').get(playerId) as { referred_by: number | null; ref_rewarded: number } | undefined;
  if (!p?.referred_by || p.ref_rewarded) return false;
  const did = db.prepare("SELECT 1 FROM xp_events WHERE player_id = ? AND source IN ('lesson', 'placement') AND accepted > 0 LIMIT 1").get(playerId) ?? meaningfulMock(db, playerId);
  if (!did) return false;
  if (Number(db.prepare('UPDATE players SET ref_rewarded = 1, ref_rewarded_at = ? WHERE id = ? AND ref_rewarded = 0').run(now, playerId).changes) === 0) return false;
  const xpBonus = refXp(env);
  if (xpBonus > 0) { awardXp(db, playerId, `ref:new:${playerId}`, 'referral', xpBonus, now); awardXp(db, p.referred_by, `ref:by:${playerId}`, 'referral', xpBonus, now); }
  // Obuna mukofotlari endi telegram_groups.tiers orqali boshqariladi: yangi a'zo guruhda qolishi,
  // kanalga obuna bo'lishi va Sellzen'da dars bajarishi kerak. Eski 3-do'st Starter triggeri o'chirilgan.
  return true;
}

/** Saytdagi faol do'stlar soni: til modulini do'stlar bilan ochish shartlari shu ko'rsatkichdan foydalanadi. */
export function qualifiedFriends(db: DatabaseSync, inviterId: number): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM players WHERE referred_by = ? AND ref_rewarded = 1 AND (tg_id IS NOT NULL OR phone IS NOT NULL)').get(inviterId) as { n: number }).n;
}
export function maybeInviteReward(db: DatabaseSync, inviterId: number, now = Date.now(), env: NodeJS.ProcessEnv = process.env): number {
  void db; void inviterId; void now; void env;
  return 0; // eski sozlamalar/API saqlanadi, lekin obuna mukofoti faqat Telegram guruh aksiyasi orqali beriladi.
}

export interface RefStats { code: string; invited: number; activated: number; xpEach: number; planDays: number; qualified: number; inviteTarget: number; inviteDays: number }
export function refStats(db: DatabaseSync, playerId: number): RefStats {
  const r = db.prepare('SELECT COUNT(*) AS invited, COALESCE(SUM(ref_rewarded), 0) AS activated FROM players WHERE referred_by = ?').get(playerId) as { invited: number; activated: number };
  return { code: refCodeOf(db, playerId), invited: r.invited, activated: r.activated, xpEach: refXp(), planDays: 0, qualified: qualifiedFriends(db, playerId), inviteTarget: 0, inviteDays: 0 };
}
