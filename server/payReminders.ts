// To'lov va obuna eslatmalari (Telegram, egasi ruxsati 2026-12-09). Qo'lda karta-o'tkazma modelida eng arzon daromad:
//  1) «To'lov yarim qoldi»: to'lovni boshlagan, 30 daqiqa o'tdi, «Men o'tkazdim» bosmagan va muddati tugamagan → karta va muddat bilan eslatma (bir marta);
//  2) obuna tugashiga 3 kun va 1 kun qolganda; tugagandan keyin (1–3 kun ichida) bir marta «qaytish» xabari.
// Qoidalar: faqat Telegram ulangan va eslatma o'chirilmagan (/stop) o'quvchiga; tunda emas (8:00–22:00 Toshkent); har hodisa bir marta.
import type { DatabaseSync } from 'node:sqlite';
import { tzHour } from './reminders';
import { trackLabel } from './payNotify';

const HOUR = 3_600_000, DAY = 86_400_000;
export const PAY_WAIT_MS = 30 * 60_000;
export const FROM_H = 8, UNTIL_H = 22;
type Send = (body: Record<string, unknown>) => Promise<void>;
type Tr = (lang: string | null, s: string) => string;
const fmt = (n: number): string => n.toLocaleString('ru-RU').replace(/ | /g, ' ');

export function ensureReminderTables(db: DatabaseSync): void {
  db.exec('CREATE TABLE IF NOT EXISTS pay_remind (payment_id TEXT PRIMARY KEY, at INTEGER NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS sub_remind (player_id INTEGER NOT NULL, until INTEGER NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, until, kind))');
}

export interface DuePay { id: string; tgId: number; pid: number; lang: string | null; track: string; days: number; amount: number; card: string | null; expireAt: number }
export function duePayments(db: DatabaseSync, now: number, limit = 50): DuePay[] {
  const h = tzHour(now); if (h < FROM_H || h >= UNTIL_H) return [];
  return db.prepare(`SELECT p.id, pl.tg_id AS tgId, pl.id AS pid, pl.lang, p.track, p.days, COALESCE(p.hamyon_amount, p.amount) AS amount, p.card, p.expire_at AS expireAt
      FROM payments p JOIN players pl ON pl.id = p.player_id
      WHERE p.status IN ('pending', 'prepared') AND p.claimed_at IS NULL AND pl.tg_id IS NOT NULL AND pl.remind = 1
        AND p.created_at <= ? AND p.created_at > ? AND (p.expire_at IS NULL OR p.expire_at * 1000 > ?)
        AND NOT EXISTS (SELECT 1 FROM pay_remind r WHERE r.payment_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.player_id = pl.id AND s.until > ?)
      ORDER BY p.created_at LIMIT ?`).all(now - PAY_WAIT_MS, now - 6 * HOUR, now, now, limit) as unknown as DuePay[];
}

export type SubKind = 'd3' | 'd1' | 'back';
export interface DueSub { pid: number; tgId: number; lang: string | null; until: number; kind: SubKind }
/** Har o'quvchining eng kech tugaydigan obunasi bo'yicha. d3: 2–3 kun qoldi, d1: ≤1 kun, back: 1–3 kun oldin tugagan (hozir faol obuna yo'q). */
export function dueSubs(db: DatabaseSync, now: number, limit = 100): DueSub[] {
  const h = tzHour(now); if (h < FROM_H || h >= UNTIL_H) return [];
  const rows = db.prepare(`SELECT pl.id AS pid, pl.tg_id AS tgId, pl.lang, MAX(s.until) AS until FROM subscriptions s JOIN players pl ON pl.id = s.player_id
      WHERE pl.tg_id IS NOT NULL AND pl.remind = 1 GROUP BY pl.id HAVING until > ? AND until <= ? OR (until <= ? AND until > ?)`).all(now, now + 3 * DAY, now - 1 * DAY, now - 3 * DAY) as unknown as { pid: number; tgId: number; lang: string | null; until: number }[];
  const out: DueSub[] = [];
  for (const r of rows) {
    const left = r.until - now;
    const kind: SubKind = left <= 0 ? 'back' : left <= DAY ? 'd1' : 'd3';
    if (left > 3 * DAY || left <= -3 * DAY) continue;
    if (db.prepare('SELECT 1 FROM sub_remind WHERE player_id = ? AND until = ? AND kind = ?').get(r.pid, r.until, kind)) continue;
    if (kind === 'd3' && left > 3 * DAY) continue;
    out.push({ ...r, kind });
    if (out.length >= limit) break;
  }
  return out;
}

export const payMessage = (d: DuePay, appUrl: string, tr: (s: string) => string, now: number): Record<string, unknown> => {
  const until = new Date((d.expireAt || Math.floor(now / 1000) + 3600) * 1000 + 5 * HOUR); const hh = `${String(until.getUTCHours()).padStart(2, '0')}:${String(until.getUTCMinutes()).padStart(2, '0')}`;
  return {
    chat_id: d.tgId, parse_mode: 'HTML',
    text: `💳 <b>${tr('To‘lovingiz yarim qoldi')}</b>\n${trackLabel(d.track, d.days)} — <b>${fmt(d.amount)} ${tr('so‘m')}</b>\n${d.card ? `${tr('Karta')}: <code>${d.card}</code>\n` : ''}${tr('Muddat')}: ${hh} ${tr('gacha')}\n\n${tr('O‘tkazgach ilovada «Men o‘tkazdim» tugmasini bosing — tez tasdiqlaymiz.')}`,
    reply_markup: { inline_keyboard: [[{ text: `▶️ ${tr('To‘lovni yakunlash')}`, web_app: { url: appUrl } }]] },
  };
};
export const subMessage = (d: DueSub, appUrl: string, tr: (s: string) => string, now: number): Record<string, unknown> => {
  const days = Math.max(1, Math.ceil((d.until - now) / DAY));
  const text = d.kind === 'back' ? `${tr('Obunangiz tugadi. O‘qishni to‘xtatmang: qaytib, davom eting.')}\n${tr('3 oyga to‘lasangiz — 10% arzon va har oy qayta to‘lash shart emas.')}`
    : `⏳ ${d.kind === 'd1' ? tr('Obunangiz ertaga tugaydi.') : tr('Obunangiz {0} kunda tugaydi.').replace('{0}', String(days))}\n${tr('3 oyga to‘lasangiz — 10% arzon va har oy qayta to‘lash shart emas.')}`;
  return { chat_id: d.tgId, text, reply_markup: { inline_keyboard: [[{ text: `▶️ ${d.kind === 'back' ? tr('Qaytish') : tr('Obunani uzaytirish')}`, web_app: { url: appUrl } }]] } };
};

async function deliver(db: DatabaseSync, pid: number, body: Record<string, unknown>, send: Send, now: number): Promise<boolean> {
  db.prepare('UPDATE players SET last_bot_msg = ? WHERE id = ?').run(now, pid);
  try { await send(body); return true; }
  catch (e) { if (/403|blocked|deactivated|chat not found/i.test((e as Error).message)) db.prepare('UPDATE players SET remind = 0 WHERE id = ?').run(pid); return false; }
}
export async function runPayReminders(db: DatabaseSync, send: Send, appUrl: string, now = Date.now(), tr: Tr = (_l, s) => s): Promise<number> {
  ensureReminderTables(db);
  let n = 0;
  for (const d of duePayments(db, now)) {
    db.prepare('INSERT OR IGNORE INTO pay_remind (payment_id, at) VALUES (?, ?)').run(d.id, now); // avval belgilaymiz: xato bo'lsa ham qayta yozilmaydi
    if (await deliver(db, d.pid, payMessage(d, appUrl, (t) => tr(d.lang, t), now), send, now)) n++;
    await new Promise((r) => setTimeout(r, 40));
  }
  for (const d of dueSubs(db, now)) {
    db.prepare('INSERT OR IGNORE INTO sub_remind (player_id, until, kind, at) VALUES (?, ?, ?, ?)').run(d.pid, d.until, d.kind, now);
    if (await deliver(db, d.pid, subMessage(d, appUrl, (t) => tr(d.lang, t), now), send, now)) n++;
    await new Promise((r) => setTimeout(r, 40));
  }
  return n;
}
