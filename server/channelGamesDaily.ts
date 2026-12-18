// Kanalga har kuni o'yinlar posti (egasi, 2026-12-18: «ertaga soat 10:00 dan aniq chiqadigan qil o'yinlarni»).
// Har 5 daqiqada tekshiriladi: belgilangan soat (Toshkent vaqti) kelgach, shu kun hali yuborilmagan bo'lsa — bir marta yuboriladi.
// Server qayta ishga tushsa ham kun bazada yoziladi, shuning uchun ikki marta chiqmaydi. Soatdan keyin 3 soat ichida (server o'chiq bo'lsa ham) yuboriladi,
// undan keyin shu kun o'tkazib yuboriladi: kechqurun yoqilsa, birinchi post ertasi kuni belgilangan soatda chiqadi.
import type { DatabaseSync } from 'node:sqlite';
import { ApiError } from './db';
import { TZ_OFFSET_MS, tzDay } from './day';

export interface ChannelGamesSettings { enabled: boolean; hour: number }
export const CHANNEL_GAMES_DEFAULT: ChannelGamesSettings = { enabled: true, hour: 10 };
const CATCH_UP_HOURS = 3;

export function ensureChannelGamesTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS channel_games_settings (id INTEGER PRIMARY KEY CHECK (id = 1), enabled INTEGER NOT NULL, hour INTEGER NOT NULL, updated_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS channel_games_posts (day TEXT PRIMARY KEY, message_id INTEGER, channel_ref TEXT, at INTEGER NOT NULL);`);
}

export function channelGamesSettings(db: DatabaseSync): ChannelGamesSettings {
  const r = db.prepare('SELECT enabled, hour FROM channel_games_settings WHERE id=1').get() as { enabled: number; hour: number } | undefined;
  return r ? { enabled: !!r.enabled, hour: Number(r.hour) } : { ...CHANNEL_GAMES_DEFAULT };
}

export function updateChannelGamesSettings(db: DatabaseSync, body: Record<string, unknown>, now = Date.now()): ChannelGamesSettings {
  const cur = channelGamesSettings(db);
  const enabled = body.enabled === undefined ? cur.enabled : body.enabled === true;
  const hour = body.hour === undefined ? cur.hour : Number(body.hour);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new ApiError(400, 'Soat 0–23 oralig‘ida bo‘lsin');
  db.prepare('INSERT INTO channel_games_settings(id,enabled,hour,updated_at) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled, hour=excluded.hour, updated_at=excluded.updated_at')
    .run(enabled ? 1 : 0, hour, now);
  return { enabled, hour };
}

/** Oxirgi avtomatik post (admin panelda ko'rsatish uchun). */
export function lastChannelGamesPost(db: DatabaseSync): { day: string; messageId: number | null; at: number } | null {
  const r = db.prepare('SELECT day, message_id, at FROM channel_games_posts WHERE message_id IS NOT NULL ORDER BY at DESC LIMIT 1').get() as { day: string; message_id: number | null; at: number } | undefined;
  return r ? { day: r.day, messageId: r.message_id, at: r.at } : null;
}

type Post = () => Promise<{ channelRef: string; messageId: number }>;

/** Vaqti kelgan bo'lsa bugungi o'yinlar postini yuboradi. true — yuborildi. */
export async function channelGamesTick(db: DatabaseSync, post: Post, now = Date.now()): Promise<boolean> {
  const s = channelGamesSettings(db);
  if (!s.enabled) return false;
  const hour = new Date(now + TZ_OFFSET_MS).getUTCHours();
  if (hour < s.hour || hour >= s.hour + CATCH_UP_HOURS) return false;
  const day = tzDay(now);
  // Avval kun band qilinadi (bir vaqtda ikki tekshiruv bo'lsa ham bitta post)
  const claim = db.prepare('INSERT OR IGNORE INTO channel_games_posts(day, at) VALUES(?, ?)').run(day, now);
  if (!claim.changes) return false;
  try {
    const r = await post();
    db.prepare('UPDATE channel_games_posts SET message_id=?, channel_ref=? WHERE day=?').run(r.messageId || null, r.channelRef, day);
    return true;
  } catch (e) {
    // Yuborilmadi (tarmoq, huquq): band qilish olib tashlanadi, 5 daqiqadan keyin qayta uriniladi
    db.prepare('DELETE FROM channel_games_posts WHERE day=?').run(day);
    throw e;
  }
}
