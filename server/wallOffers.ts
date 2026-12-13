import type { DatabaseSync } from 'node:sqlite';
import { tzDay } from './day';
import { tzHour } from './reminders';
import { activePasses, promoOpen } from './passes';

// Bepul limitga (devorga) urilgan va Telegram'ga ulangan o'quvchiga bot orqali QISQA taklif: Kun/Hafta pass narxi + promo kod eslatmasi.
// Qoidalar: kuniga bittadan ko'p emas; faol obuna/pass bor bo'lsa yozilmaydi; eslatma o'chirilgan (/stop) bo'lsa yozilmaydi;
// tunda yozilmaydi (9:00–22:00 Toshkent); oxirgi bot xabaridan kamida 3 soat o'tgan bo'lsin. Narx 0 bo'lgan (o'chiq) pass ko'rsatilmaydi.
export const OFFER_FROM = 9;
export const OFFER_UNTIL = 22;
export const OFFER_GAP_MS = 3 * 3_600_000;
export const OFFER_BATCH = 100;

export interface DueOffer { id: number; tgId: number; lang: string | null }
export function dueOffers(db: DatabaseSync, now: number, limit = OFFER_BATCH): DueOffer[] {
  const h = tzHour(now);
  if (h < OFFER_FROM || h >= OFFER_UNTIL) return [];
  const day = tzDay(now);
  return db.prepare(`SELECT DISTINCT p.id, p.tg_id AS tgId, p.lang FROM free_walls w JOIN players p ON p.id = w.player_id
      WHERE w.day = ? AND p.tg_id IS NOT NULL AND p.remind = 1
        AND NOT EXISTS (SELECT 1 FROM wall_offers o WHERE o.player_id = p.id AND o.day = ?)
        AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.player_id = p.id AND s.until > ?)
        AND (p.last_bot_msg IS NULL OR p.last_bot_msg <= ?)
      ORDER BY w.at ASC LIMIT ?`).all(day, day, now, now - OFFER_GAP_MS, limit) as unknown as DueOffer[];
}

const fmt = (n: number): string => n.toLocaleString('ru-RU').replace(/ | /g, ' ');

export function offerMessage(d: DueOffer, appUrl: string, db: DatabaseSync, now: number, tr: (s: string) => string = (s) => s, env: NodeJS.ProcessEnv = process.env): Record<string, unknown> {
  const passes = promoOpen(db, now, env) ? activePasses(env) : [];
  const lines = passes.map((p) => `• ${p.kind === 'day' ? tr('1 kunga faollashtirish') : tr('7 kunga faollashtirish')} — ${fmt(p.price)} ${tr('so‘m')}`);
  return {
    chat_id: d.tgId,
    text: `🔒 ${tr('Bugungi bepul darslar tugadi. Obunasiz ham davom etish mumkin:')}\n${lines.join('\n')}${lines.length ? '\n' : ''}\n${tr('Promo kodingiz bormi? Tariflar sahifasida kiriting.')}\n\n${tr('Eslatmalarni o‘chirish: /stop')}`,
    reply_markup: { inline_keyboard: [[{ text: `▶️ ${tr('Obuna turlari')}`, web_app: { url: appUrl } }]] },
  };
}

export async function runWallOffers(db: DatabaseSync, send: (body: Record<string, unknown>) => Promise<void>, appUrl: string, now = Date.now(), tr: (lang: string | null, s: string) => string = (_l, s) => s, env: NodeJS.ProcessEnv = process.env): Promise<number> {
  if (!promoOpen(db, now, env) || activePasses(env).length === 0) return 0;
  let n = 0;
  for (const d of dueOffers(db, now)) {
    db.prepare('INSERT OR IGNORE INTO wall_offers (player_id, day, at) VALUES (?, ?, ?)').run(d.id, tzDay(now), now); // avval belgilaymiz: xato bo'lsa ham qayta yozilmaydi
    db.prepare('UPDATE players SET last_bot_msg = ? WHERE id = ?').run(now, d.id);
    try { await send(offerMessage(d, appUrl, db, now, (t) => tr(d.lang, t), env)); n++; }
    catch (e) { if (/403|blocked|deactivated|chat not found/i.test((e as Error).message)) db.prepare('UPDATE players SET remind = 0 WHERE id = ?').run(d.id); }
    await new Promise((r) => setTimeout(r, 40));
  }
  return n;
}
