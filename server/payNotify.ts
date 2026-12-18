// To'lov xabarlari adminning Telegramiga (egasi, 2026-12-09): o'quvchi to'lovga kirganda, «To'ladim» bosganda va to'lov tushganda bot
// admin guruhidagi (forum) alohida «💳 To'lovlar» mavzusiga yozadi: kim (Telegram username bilan), qaysi tarif, qancha summa, karta.
// Guruh ulanmagan bo'lsa — adminlarning shaxsiy chatiga. «Telegramda yozish» tugmasi o'quvchining chatini ochadi. Xato to'lov oqimini buzmaydi.
import type { DatabaseSync } from 'node:sqlite';
import { LANG_PLAN, SALE_PLANS } from '../src/config';
import { adminChats, supportGroup } from './support';

export type PayEvent = 'started' | 'claimed' | 'paid';
type Api = (method: string, body: Record<string, unknown>) => Promise<unknown>;

const HEAD: Record<PayEvent, string> = {
  started: '🟡 To‘lovga kirdi',
  claimed: '🟠 «To‘ladim» dedi — tekshiring',
  paid: '🟢 To‘lov tushdi — obuna ochildi',
};
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sum = (n: number): string => `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so‘m`;
const PRIVACY_ERR = /BUTTON_USER_PRIVACY_RESTRICTED|USER_PRIVACY_RESTRICTED|BUTTON_USER_INVALID/i;
const TOPIC_ERR = /thread not found|TOPIC_(?:DELETED|CLOSED|ID_INVALID)|message thread/i;
const LANG_NAME: Record<string, string> = { de: 'Nemis tili', ko: 'Koreys tili', ru: 'Rus tili', tr: 'Turk tili' };

export function ensurePayNotifyTable(db: DatabaseSync): void {
  db.exec('CREATE TABLE IF NOT EXISTS pay_notify (payment_id TEXT NOT NULL, event TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (payment_id, event))');
}

/** Tarif nomi: Starter / Premium / VIP, Kun-Hafta ruxsat, til ochish. */
export function trackLabel(track: string, days: number): string {
  const plan = SALE_PLANS.find((p) => p.id === track);
  if (plan) return `${plan.title} · ${days} kun`;
  if (track === 'pack_voice5') return 'Paket: ovozli suhbat (kichik)';
  if (track === 'pack_voice') return 'Paket: ovozli suhbat';
  if (track === 'pack_writing') return 'Paket: AI Writing baholash';
  if (track === 'pack_speaking') return 'Paket: AI Speaking baholash';
  if (track === 'pass_day') return '1 kunlik ruxsat';
  if (track === 'pass_week') return '7 kunlik ruxsat';
  const u = track.match(/^lang_(a1|a2)_([a-z]{2})$/);
  if (u) return `Til ochish: ${LANG_NAME[u[2]!] ?? u[2]!.toUpperCase()} ${u[1]!.toUpperCase()}`;
  if (track === LANG_PLAN.id) return `${LANG_PLAN.title} · ${days} kun`;
  return `${track} · ${days} kun`;
}

interface Row { id: string; track: string; days: number; amount: number; list_amount: number | null; promo_code: string | null; promo_pct: number | null; hamyon_amount: number | null; card: string | null; expire_at: number | null; status: string; created_at: number;
  nickname: string; tg_id: number | null; tg_username: string | null; phone: string | null; pid: number }

const tashkent = (ms: number): string => new Date(ms + 5 * 3_600_000).toISOString().replace('T', ' ').slice(0, 16);

export function buildMessage(r: Row, event: PayEvent, tgPhone: string | null): { text: string; url: string | null } {
  const user = r.tg_username ? `@${r.tg_username}` : r.tg_id ? `Telegram ID ${r.tg_id}` : 'Telegram ulanmagan';
  const url = r.tg_username ? `https://t.me/${r.tg_username}` : r.tg_id ? `tg://user?id=${r.tg_id}` : null;
  const toPay = r.hamyon_amount ?? r.amount;
  const lines = [
    `<b>${HEAD[event]}</b>`,
    `👤 <b>${esc(r.nickname)}</b> · #u${r.pid}`,
    `✈️ ${esc(user)}`,
  ];
  const phone = r.phone || tgPhone;
  if (phone) lines.push(`📞 ${esc(phone)}`);
  lines.push(`🧾 ${esc(trackLabel(r.track, r.days))}`);
  lines.push(`💰 O‘tkazilishi kerak: <b>${sum(toPay)}</b>${r.promo_pct && r.list_amount ? ` (chegirma ${r.promo_pct}%: ${sum(r.list_amount)} → ${sum(r.amount)})` : ''}`);
  if (r.card && event !== 'paid') lines.push(`💳 Karta: <code>${esc(r.card)}</code>${r.expire_at ? ` · ${tashkent(r.expire_at * (r.expire_at < 1e12 ? 1000 : 1))} gacha` : ''}`);
  lines.push(`🕒 ${tashkent(r.created_at)} · ID <code>${r.id.slice(0, 8)}</code>`);
  if (event === 'claimed') lines.push('ℹ️ O‘quvchi pulni o‘tkazdim dedi, lekin tizimda hali tushmagan bo‘lishi mumkin — u bilan bog‘laning.');
  if (!url) lines.push('ℹ️ Telegram ulanmagan: o‘quvchiga saytdagi «Adminga yozish» chati orqali javob bering.');
  return { text: lines.join('\n'), url };
}

/** «💳 To'lovlar» mavzusi: forum guruhida bir marta yaratiladi va support_cfg'da saqlanadi. */
async function payTopic(db: DatabaseSync, api: Api, group: number, fresh = false): Promise<number | null> {
  const k = 'pay_topic';
  if (!fresh) { const r = db.prepare('SELECT v FROM support_cfg WHERE k = ?').get(k) as { v: string } | undefined; const n = Number(r?.v); if (Number.isFinite(n) && n > 0) return n; }
  try {
    const t = await api('createForumTopic', { chat_id: group, name: '💳 To‘lovlar' }) as { message_thread_id?: number };
    if (t?.message_thread_id) { db.prepare('INSERT INTO support_cfg (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, String(t.message_thread_id)); return t.message_thread_id; }
  } catch (e) { console.error('[payNotify] topic not created (forum topics enabled? bot admin with Manage topics?):', (e as Error).message); }
  return null;
}

/** To'lov hodisasini adminga yuboradi. Bir hodisa bir marta (qayta chaqirilsa e'tiborsiz). true — yuborildi. */
export async function notifyPayment(db: DatabaseSync, api: Api, event: PayEvent, paymentId: string, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Promise<boolean> {
  ensurePayNotifyTable(db);
  const r = db.prepare(`SELECT p.id, p.track, p.days, p.amount, p.list_amount, p.promo_code, p.promo_pct, p.hamyon_amount, p.card, p.expire_at, p.status, p.created_at,
      pl.id AS pid, pl.nickname, pl.tg_id, pl.tg_username, pl.phone FROM payments p JOIN players pl ON pl.id = p.player_id WHERE p.id = ?`).get(paymentId) as Row | undefined;
  if (!r || r.status === 'failed') return false;
  if (Number(db.prepare('INSERT OR IGNORE INTO pay_notify (payment_id, event, at) VALUES (?, ?, ?)').run(paymentId, event, now).changes) === 0) return false;
  let tgPhone: string | null = null;
  try { if (r.tg_id) tgPhone = (db.prepare('SELECT phone FROM tg_phones WHERE tg_id = ?').get(r.tg_id) as { phone: string } | undefined)?.phone ?? null; } catch { /* jadval yo'q */ }
  const m = buildMessage(r, event, tgPhone);
  const body = (chat: number, thread?: number, button = true): Record<string, unknown> => ({
    chat_id: chat, text: m.text, parse_mode: 'HTML', disable_web_page_preview: true,
    ...(thread ? { message_thread_id: thread } : {}),
    ...(m.url && button ? { reply_markup: { inline_keyboard: [[{ text: '✉️ Telegramda yozish', url: m.url }]] } } : {}),
  });
  // O'quvchining Telegram maxfiylik sozlamasi profil tugmasini taqiqlasa (BUTTON_USER_PRIVACY_RESTRICTED) — xabar tugmasiz ketadi.
  const sendOne = async (chat: number, thread?: number): Promise<void> => {
    try { await api('sendMessage', body(chat, thread)); }
    catch (e) {
      if (!m.url || !PRIVACY_ERR.test((e as Error).message)) throw e;
      await api('sendMessage', body(chat, thread, false));
    }
  };
  const group = supportGroup(env, db);
  let delivered = false;
  if (group) {
    let thread = await payTopic(db, api, group);
    for (let attempt = 0; attempt < 2 && !delivered; attempt++) {
      try { await sendOne(group, thread ?? undefined); delivered = true; }
      catch (e) {
        const msg = (e as Error).message;
        console.error('[payNotify] guruhga yuborilmadi:', msg);
        if (attempt > 0) break;
        if (thread && TOPIC_ERR.test(msg)) thread = await payTopic(db, api, group, true); // mavzu o'chirilgan — yangisini ochamiz (boshqa xatoda yangi mavzu ochmaymiz)
        else if (!thread) thread = null;
        else break;
      }
    }
  }
  if (!delivered) { // guruh yo'q yoki ishlamadi — adminlarning shaxsiy chatlari
    for (const chat of adminChats(db, env)) { try { await sendOne(chat); delivered = true; } catch (e) { console.error(`[payNotify] admin ${chat} ga yuborilmadi:`, (e as Error).message); } }
  }
  if (!delivered) db.prepare('DELETE FROM pay_notify WHERE payment_id = ? AND event = ?').run(paymentId, event); // keyingi urinishda qayta yuboriladi
  return delivered;
}

/** Oddiy ogohlantirish adminga (masalan, karta xabarlari to'xtagani): «💳 To'lovlar» mavzusiga, guruh bo'lmasa — adminlarning shaxsiy chatiga. */
export async function notifyAdminText(db: DatabaseSync, api: Api, text: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const body = (chat: number, thread?: number): Record<string, unknown> => ({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...(thread ? { message_thread_id: thread } : {}) });
  const group = supportGroup(env, db);
  if (group) {
    const thread = await payTopic(db, api, group);
    try { await api('sendMessage', body(group, thread ?? undefined)); return true; } catch (e) { console.error('[payNotify] ogohlantirish guruhga yuborilmadi:', (e as Error).message); }
  }
  let delivered = false;
  for (const chat of adminChats(db, env)) { try { await api('sendMessage', body(chat)); delivered = true; } catch (e) { console.error(`[payNotify] admin ${chat} ga yuborilmadi:`, (e as Error).message); } }
  return delivered;
}

/** Karta xabarlari to'xtagani haqidagi ogohlantirish matni. */
export function staleNoticeText(lastAt: number): string {
  return ['⚠️ <b>Karta xabarlari kelmayapti</b>',
    `Oxirgi xabar: ${tashkent(lastAt)} (Toshkent vaqti). 12 soatdan beri karta botidan birorta ham xabar kelmadi, shu sabab to‘lovlar avtomatik yoqilmayotgan bo‘lishi mumkin.`,
    'Telegramda CardXabar/HUMOcard bot xabar yuborayotganini va admin paneldagi «O‘z karta-to‘lov» bo‘limida Telegram ulanganini tekshiring. Shu orada kelgan cheklarni qo‘lda tasdiqlang.'].join('\n');
}

/** To'lov tushganda o'quvchining o'ziga bot orqali xabar (egasi, 2026-12-18: «to'lov amalga oshgani haqida xabar chiqmadi»).
 *  TezCheck sahifasi Telegram ichki brauzerida ochiladi va qaytish saytga tushadi — o'quvchi botdagi shu xabar va tugma orqali
 *  Mini App'ga qaytadi. Telegram ulanmagan hisobga yuborilmaydi. Bir to'lovga bir marta. true — yuborildi. */
export async function notifyBuyer(db: DatabaseSync, api: Api, paymentId: string, o: { tr: (tgId: number) => (s: string) => string; appUrl: (tgId: number) => string | null }, now = Date.now()): Promise<boolean> {
  ensurePayNotifyTable(db);
  const r = db.prepare('SELECT p.track, p.days, p.status, pl.tg_id FROM payments p JOIN players pl ON pl.id = p.player_id WHERE p.id = ?').get(paymentId) as { track: string; days: number; status: string; tg_id: number | null } | undefined;
  if (!r || r.status !== 'success' || !r.tg_id) return false;
  if (Number(db.prepare('INSERT OR IGNORE INTO pay_notify (payment_id, event, at) VALUES (?, ?, ?)').run(paymentId, 'buyer', now).changes) === 0) return false;
  const tr = o.tr(r.tg_id);
  const url = o.appUrl(r.tg_id);
  const text = [`✅ <b>${esc(tr('To‘lov qabul qilindi'))}</b>`, esc(trackLabel(r.track, r.days)), '', esc(tr('Hammasi ochildi. Davom etish uchun pastdagi tugmani bosing.'))].join('\n');
  try {
    await api('sendMessage', { chat_id: r.tg_id, text, parse_mode: 'HTML', disable_web_page_preview: true, ...(url ? { reply_markup: { inline_keyboard: [[{ text: `🚀 ${tr('Sellzen’ni ochish')}`, web_app: { url } }]] } } : {}) });
    return true;
  } catch (e) {
    // Bot bloklangan yoki o'quvchi botni hech ochmagan — to'lov oqimiga ta'sir qilmaydi, qayta urinilmaydi
    console.warn('[payNotify] buyer notice not sent:', (e as Error).message);
    return false;
  }
}
