// Qo'shimcha paketlar (egasi ruxsati, 2026-12-09): oylik tarifi bor o'quvchi limit tugaganda alohida paket sotib oladi.
//  pack_voice5 / pack_voice — ovozli suhbat daqiqalari (5 va 15 daqiqa; Starter/Exam/Premium va bepul o'quvchi — 2026-12-15;
//  VIP kunlik limitli, unga sotilmaydi), pack_writing — AI Writing baholash, pack_speaking — AI Speaking baholash (faqat tarif bilan).
// Paket muddatsiz: oylik limit tugagandan keyin sarflanadi (limit tugamaguncha tegilmaydi). Narx va miqdor admin panelda; narx 0 — o'chiq.
import type { DatabaseSync } from 'node:sqlite';
import { settingValue } from './settings';

export type PackKind = 'voice' | 'writing' | 'speaking';
const DEF: Record<string, { kind: PackKind; price: string; qty: string }> = {
  pack_voice5: { kind: 'voice', price: 'PACK_VOICE5_PRICE', qty: 'PACK_VOICE5_MIN' },
  pack_voice: { kind: 'voice', price: 'PACK_VOICE_PRICE', qty: 'PACK_VOICE_MIN' },
  pack_writing: { kind: 'writing', price: 'PACK_WRITING_PRICE', qty: 'PACK_WRITING_COUNT' },
  pack_speaking: { kind: 'speaking', price: 'PACK_SPEAKING_PRICE', qty: 'PACK_SPEAKING_COUNT' },
};
export const PACK_TRACKS = Object.keys(DEF);
export const packKindOf = (track: string): PackKind | null => DEF[track]?.kind ?? null;
export const isPackTrack = (track: string): boolean => track in DEF;
export const packPrice = (track: string, env: NodeJS.ProcessEnv = process.env): number => (DEF[track] ? settingValue(DEF[track]!.price, env) : 0);
/** Paketdagi miqdor: voice — daqiqa, boshqalar — soni. */
export const packQty = (track: string, env: NodeJS.ProcessEnv = process.env): number => (DEF[track] ? settingValue(DEF[track]!.qty, env) : 0);
/** Mijozga: paket nomlari, narxi va miqdori (narx 0 — ko'rsatilmaydi). */
export const publicPacks = (env: NodeJS.ProcessEnv = process.env): { track: string; kind: PackKind; price: number; qty: number }[] =>
  PACK_TRACKS.map((t) => ({ track: t, kind: DEF[t]!.kind, price: packPrice(t, env), qty: packQty(t, env) })).filter((p) => p.price > 0 && p.qty > 0);

export function ensurePackTable(db: DatabaseSync): void {
  db.exec('CREATE TABLE IF NOT EXISTS pack_balance (player_id INTEGER NOT NULL, kind TEXT NOT NULL, left REAL NOT NULL DEFAULT 0, PRIMARY KEY (player_id, kind))');
}
/** Qoldiq: voice — soniya, boshqalar — dona. */
export function packLeft(db: DatabaseSync, playerId: number, kind: PackKind): number {
  try { return (db.prepare('SELECT left FROM pack_balance WHERE player_id = ? AND kind = ?').get(playerId, kind) as { left: number } | undefined)?.left ?? 0; } catch { return 0; }
}
export function addPack(db: DatabaseSync, playerId: number, kind: PackKind, amount: number): void {
  ensurePackTable(db);
  db.prepare('INSERT INTO pack_balance (player_id, kind, left) VALUES (?, ?, ?) ON CONFLICT(player_id, kind) DO UPDATE SET left = left + excluded.left').run(playerId, kind, amount);
}
/** Qoldiqdan ayiradi (mavjudidan ortiq emas); haqiqatan ayirilgan miqdorni qaytaradi. */
export function takePack(db: DatabaseSync, playerId: number, kind: PackKind, amount: number): number {
  const have = packLeft(db, playerId, kind), take = Math.min(have, Math.max(0, amount));
  if (take > 0) db.prepare('UPDATE pack_balance SET left = left - ? WHERE player_id = ? AND kind = ?').run(take, playerId, kind);
  return take;
}
/** To'lov yetkazilganda: paket qoldig'iga qo'shadi (voice — daqiqa → soniya). true — paket to'lovi edi. */
export function grantPackPayment(db: DatabaseSync, playerId: number, track: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const kind = packKindOf(track); if (!kind) return false;
  const q = packQty(track, env);
  addPack(db, playerId, kind, kind === 'voice' ? q * 60 : q);
  return true;
}
