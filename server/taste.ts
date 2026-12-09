// «Tatib ko'rish» (egasi ruxsati, 2026-12-09): AI bepulga yopiq (2026-12-08), lekin tasdiqlangan (Telegram / telefon / Google) hisob
// har bir AI turini UMRBOD BIR MARTA sinab ko'radi: 1 ta Writing baholash, 1 ta Speaking baholash, 3 daqiqa jonli ovozli suhbat.
// Xarajat ≈ $0,2 / odam. Suiiste'molga qarshi: tasdiqlangan hisob, umrbod bir marta, kunlik umumiy chegara (TASTE_GLOBAL_DAILY).
import type { DatabaseSync } from 'node:sqlite';
import { settingValue } from './settings';
import { tzDay } from './day';

export type TasteKind = 'writing' | 'speaking' | 'voice';

export function ensureTasteTable(db: DatabaseSync): void {
  db.exec('CREATE TABLE IF NOT EXISTS taste_log (player_id INTEGER NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, kind))');
}

/** Tasdiqlangan hisob: Telegram, telefon yoki Google bilan bog'langan (mehmon hisoblar sinay olmaydi). */
export function tasteEligible(db: DatabaseSync, playerId: number): boolean {
  return !!db.prepare('SELECT 1 FROM players WHERE id = ? AND (tg_id IS NOT NULL OR phone IS NOT NULL OR google_sub IS NOT NULL)').get(playerId);
}
const startOfDay = (now: number): number => { const d = tzDay(now); return Date.parse(`${d}T00:00:00Z`) - 5 * 3600_000; };
function globalOk(db: DatabaseSync, now: number): boolean {
  const cap = settingValue('TASTE_GLOBAL_DAILY');
  if (cap <= 0) return false;
  const n = (db.prepare('SELECT COUNT(*) AS n FROM taste_log WHERE at >= ?').get(startOfDay(now)) as { n: number }).n;
  return n < cap;
}
const limitOf = (kind: TasteKind): number => (kind === 'writing' ? settingValue('TASTE_WRITING') : kind === 'speaking' ? settingValue('TASTE_SPEAKING') : settingValue('TASTE_VOICE_SEC'));
const used = (db: DatabaseSync, playerId: number, kind: TasteKind): boolean => !!db.prepare('SELECT 1 FROM taste_log WHERE player_id = ? AND kind = ?').get(playerId, kind);

/** Baholash tatib ko'rishini band qiladi (true — berildi). Xato bo'lsa refundTaste. */
export function takeTaste(db: DatabaseSync, playerId: number, kind: 'writing' | 'speaking', now = Date.now()): boolean {
  ensureTasteTable(db);
  if (limitOf(kind) < 1 || !tasteEligible(db, playerId) || used(db, playerId, kind) || !globalOk(db, now)) return false;
  return Number(db.prepare('INSERT OR IGNORE INTO taste_log (player_id, kind, at) VALUES (?, ?, ?)').run(playerId, kind, now).changes) === 1;
}
export function refundTaste(db: DatabaseSync, playerId: number, kind: 'writing' | 'speaking'): void {
  db.prepare('DELETE FROM taste_log WHERE player_id = ? AND kind = ?').run(playerId, kind);
}
/** Jonli suhbatning tatib ko'rish soniyalari (umrbod): ishlatilgan umumiy ovoz soniyasi chegaradan oshmaguncha. 0 — yopiq. */
export function tasteVoiceLeft(db: DatabaseSync, playerId: number, now = Date.now()): number {
  ensureTasteTable(db);
  const total = limitOf('voice');
  if (total < 1 || !tasteEligible(db, playerId)) return 0;
  let usedSec = 0;
  try { usedSec = (db.prepare('SELECT COALESCE(SUM(seconds), 0) AS s FROM live_usage WHERE player_id = ?').get(playerId) as { s: number }).s; } catch { /* jadval yo'q */ }
  const left = Math.max(0, total - usedSec);
  if (left < 5) return 0;
  if (!used(db, playerId, 'voice')) { if (!globalOk(db, now)) return 0; db.prepare('INSERT OR IGNORE INTO taste_log (player_id, kind, at) VALUES (?, ?, ?)').run(playerId, 'voice', now); }
  return left;
}
/** Mijozga ko'rsatish uchun: nima qolgan (yozuvsiz, faqat o'qish). */
export function tasteView(db: DatabaseSync, playerId: number): { writing: boolean; speaking: boolean; voiceSec: number } {
  ensureTasteTable(db);
  if (!tasteEligible(db, playerId)) return { writing: false, speaking: false, voiceSec: 0 };
  let usedSec = 0;
  try { usedSec = (db.prepare('SELECT COALESCE(SUM(seconds), 0) AS s FROM live_usage WHERE player_id = ?').get(playerId) as { s: number }).s; } catch { /* yo'q */ }
  const v = Math.max(0, limitOf('voice') - usedSec);
  return { writing: limitOf('writing') >= 1 && !used(db, playerId, 'writing'), speaking: limitOf('speaking') >= 1 && !used(db, playerId, 'speaking'), voiceSec: v < 5 ? 0 : Math.round(v) };
}
