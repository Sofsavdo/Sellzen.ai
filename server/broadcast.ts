import type { DatabaseSync } from 'node:sqlite';
import { ApiError } from './db';
import { tzHour } from './reminders';

// Admin e'loni (Telegram bot): faqat "rozi" (eslatma yoqilgan, /stop demagan) va Telegram'ga ulangan o'quvchilarga.
// Telegram spamga qattiq qaraydi, shuning uchun: tezlik ≤ 20 xabar/soniya, 12 soatda bitta e'lon, faqat 9:00–22:00 (Toshkent),
// avval qabul qiluvchilar soni ko'rsatiladi va tasdiqlash so'raladi.
// Egasi, 2026-12-15: e'lon tugmasiz ham yuborilishi mumkin; matn oxiriga «/stop» qatori qo'shilmaydi
// (/stop buyrug'i ishlashda davom etadi va bot yordamida /help ro'yxatida turadi).
export const AUDIENCES = ['all', 'free', 'inactive'] as const;
export type Audience = (typeof AUDIENCES)[number];
export const ROUTES = ['pricing', 'learn', 'coach', 'placement', 'ilova', 'none'] as const;
export const MIN_GAP_MS = 12 * 3_600_000;
export const FROM_HOUR = 9;
export const UNTIL_HOUR = 22;
export const MAX_TEXT = 600;

export interface Recipient { id: number; tgId: number; lang: string | null }
export function audienceOf(db: DatabaseSync, audience: Audience, now: number): Recipient[] {
  const base = 'SELECT p.id, p.tg_id AS tgId, p.lang FROM players p WHERE p.tg_id IS NOT NULL AND p.remind = 1';
  const extra = audience === 'free'
    ? ' AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.player_id = p.id AND s.until > ?)'
    : audience === 'inactive'
      ? ' AND NOT EXISTS (SELECT 1 FROM xp_events e WHERE e.player_id = p.id AND e.ts >= ? AND e.accepted > 0)'
      : '';
  const arg = audience === 'free' ? [now] : audience === 'inactive' ? [now - 7 * 86_400_000] : [];
  return db.prepare(`${base}${extra} ORDER BY p.id`).all(...arg) as unknown as Recipient[];
}

export interface BroadcastInput { text: string; route: (typeof ROUTES)[number]; audience: Audience }
export function parseInput(b: Record<string, unknown>): BroadcastInput {
  const text = String(b.text ?? '').trim();
  if (text.length < 5 || text.length > MAX_TEXT) throw new ApiError(400, 'Matn 5–600 belgi bo‘lsin');
  const route = ROUTES.find((r) => r === b.route);
  const audience = AUDIENCES.find((a) => a === b.audience);
  if (!route || !audience) throw new ApiError(400, 'Noto‘g‘ri tanlov');
  return { text, route, audience };
}

/** Yuborishdan oldingi tekshiruvlar (vaqt oralig'i, 12 soatlik chegara). */
export function assertCanSend(db: DatabaseSync, now: number): void {
  const h = tzHour(now);
  if (h < FROM_HOUR || h >= UNTIL_HOUR) throw new ApiError(409, 'E‘lon faqat 9:00–22:00 (Toshkent vaqti) oralig‘ida yuboriladi');
  const last = (db.prepare("SELECT MAX(at) AS at FROM broadcasts WHERE status <> 'failed'").get() as { at: number | null }).at;
  if (last && now - last < MIN_GAP_MS) throw new ApiError(429, 'Oxirgi e‘londan 12 soat o‘tmagan');
}

export function recent(db: DatabaseSync, limit = 10): { id: number; at: number; text: string; audience: string; total: number; sent: number; failed: number; status: string }[] {
  return db.prepare('SELECT id, at, text, audience, total, sent, failed, status FROM broadcasts ORDER BY id DESC LIMIT ?').all(limit) as never;
}

/** Yuboradi (≤20/soniya). Bloklagan foydalanuvchi uchun eslatmalar o'chiriladi. Natija jadvalga yoziladi. */
export async function runBroadcast(db: DatabaseSync, input: BroadcastInput, adminId: number | null, send: (body: Record<string, unknown>) => Promise<void>, appUrlOf: (route: string) => string, tr: (lang: string | null, s: string) => string, now = Date.now(), pauseMs = 50): Promise<{ id: number; total: number; sent: number; failed: number }> {
  assertCanSend(db, now);
  const to = audienceOf(db, input.audience, now);
  const id = Number(db.prepare("INSERT INTO broadcasts (at, admin_id, text, route, audience, total, status) VALUES (?, ?, ?, ?, ?, ?, 'running')").run(now, adminId, input.text, input.route, input.audience, to.length).lastInsertRowid);
  let sent = 0, failed = 0;
  for (const r of to) {
    try {
      const button = input.route === 'none' ? null : input.route === 'ilova'
        // O'rnatish sahifasi Mini App ichida emas, tashqi brauzerda ochiladi (Telegram ichida «bosh ekranga qo'shish» ishlamaydi)
        ? { text: `📲 ${tr(r.lang, 'Ilovani o‘rnatish')}`, url: `${new URL(appUrlOf('/')).origin}/ilova?src=xabar` }
        : { text: `▶️ ${tr(r.lang, input.route === 'pricing' ? 'Obuna turlari' : input.route === 'learn' ? 'Darsni boshlash' : input.route === 'coach' ? 'Gaplashish' : 'Daraja testi')}`, web_app: { url: appUrlOf(`/${input.route}`) } };
      await send({ chat_id: r.tgId, text: input.text, ...(button ? { reply_markup: { inline_keyboard: [[button]] } } : {}), disable_web_page_preview: true });
      sent++;
    } catch (e) { failed++; if (/403|blocked|deactivated|chat not found/i.test((e as Error).message)) db.prepare('UPDATE players SET remind = 0 WHERE id = ?').run(r.id); }
    db.prepare('UPDATE players SET last_bot_msg = ? WHERE id = ?').run(now, r.id);
    if (pauseMs) await new Promise((res) => setTimeout(res, pauseMs));
  }
  db.prepare("UPDATE broadcasts SET sent = ?, failed = ?, status = 'done' WHERE id = ?").run(sent, failed, id);
  return { id, total: to.length, sent, failed };
}
