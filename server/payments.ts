import type { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import type { TrackId } from '../src/lib/types';
import { ApiError, byToken, tx } from './db';
import { HamyonError, type HamyonApi } from './hamyon';
import { PERIODS, isPlan, priceFor, tracksOf } from './pricing';
import { grantPackPayment, isPackTrack, packKindOf, packPrice } from './packs';
import { planOf } from './entitle';
import { grantUnlockPayment, parseUnlockTrack, unlockDays, unlockPrice } from './langUnlock';
import { hasLangAccess } from './entitle';
import { activeDiscount, consumeDiscount, discountedPrice, reserveDiscount } from './promo';
import { PASS_DAYS, promoOpen, grantPass, hasActivePass, hasMonthlySub, isPassOnly, isPassTrack, passInfo, passKindOf } from './passes';

export const OPEN = ['pending', 'prepared'] as const;
const OPEN_SQL = OPEN.map((s) => `'${s}'`).join(',');
export const MAX_OPEN_PER_PLAYER = 3;
export const MAX_PER_HOUR = 10;
const DAY = 86_400_000;

export interface PaymentRow {
  id: string; player_id: number; track: string; days: number; amount: number;
  hamyon_payment_id: string | null; hamyon_amount: number | null; card: string | null; status: string;
  expire_at: number | null; error: string | null; note: string | null; created_at: number; paid_at: number | null; checked_at: number | null;
  list_amount?: number | null; promo_code?: string | null; promo_pct?: number | null; pay_url?: string | null;
}

export type PayMethod = 'card' | 'tez';
/** TezCheck to'lovlari (tz_) — to'lov sahifasi orqali; qolganlari kartaga o'tkazma. */
const TZ_LIKE = "hamyon_payment_id LIKE 'tz\\_%' ESCAPE '\\'";
export const methodOf = (p: Pick<PaymentRow, 'hamyon_payment_id'>): PayMethod => (p.hamyon_payment_id?.startsWith('tz_') ? 'tez' : 'card');

/** Mijozga ko'rsatiladigan ko'rinish (karta, aniq summa, qolgan vaqt). */
export function view(p: PaymentRow, now = Date.now()) {
  const exp = p.expire_at ?? 0;
  const method = methodOf(p);
  return { id: p.id, status: p.status, method, track: p.track, days: p.days, amount: p.amount, list_amount: p.list_amount ?? null, promo_pct: p.promo_pct ?? null, pay_amount: p.hamyon_amount, card: method === 'tez' ? null : p.card, pay_url: method === 'tez' ? p.pay_url ?? null : null, expire_at: exp, expires_in: exp ? Math.max(0, exp - Math.floor(now / 1000)) : 0 };
}

/** Bitta to'lov qatori (admin: qo'lda tasdiqlashdan oldin provayderdan tekshirish uchun). */
export const getPayment = (db: DatabaseSync, id: string): PaymentRow | undefined => get(db, id);
const get = (db: DatabaseSync, id: string): PaymentRow | undefined => db.prepare('SELECT * FROM payments WHERE id = ?').get(id) as PaymentRow | undefined;

/** Obunani `days` kunga uzaytiradi (amaldagi muddat tugagandan keyin boshlanadi). */
export function extend(db: DatabaseSync, playerId: number, track: TrackId, days: number, now = Date.now()): number {
  const cur = db.prepare('SELECT until FROM subscriptions WHERE player_id = ? AND track = ?').get(playerId, track) as { until: number } | undefined;
  const until = Math.max(now, cur?.until ?? 0) + days * DAY;
  db.prepare('INSERT INTO subscriptions (player_id, track, until) VALUES (?, ?, ?) ON CONFLICT(player_id, track) DO UPDATE SET until = excluded.until').run(playerId, track, until);
  return until;
}

export function entitlements(db: DatabaseSync, token: string, now = Date.now()): { subs: Record<TrackId, number | null>; plan: 'premium' | 'all' | 'exam' | 'general' | null; now: number; nickname: string } {
  const p = byToken(db, token);
  const rows = db.prepare('SELECT track, until FROM subscriptions WHERE player_id = ?').all(p.id) as { track: TrackId; until: number }[];
  const subs = { exam: null, grammar: null, mocks: null, voice: null, lang: null } as Record<TrackId, number | null>;
  for (const r of rows) if (r.until > now) subs[r.track] = r.until;
  const plan = subs.voice && subs.exam && subs.grammar ? 'premium' : subs.exam && subs.grammar ? 'all' : subs.exam ? 'exam' : subs.grammar ? 'general' : null;
  return { subs, plan, now, nickname: p.nickname };
}

/** Qayta ishlatiladigan ochiq to'lov kamida shuncha vaqt qolgan bo'lsin (aks holda odam pulni o'tkazishga ulgurmaydi). */
export const REUSE_MIN_LEFT_S = 120;

/** O'quvchining shu tarif/muddat/narx uchun hali vaqti tugamagan, kartasi berilgan ochiq to'lovi (eng yangisi). */
export function openPaymentFor(db: DatabaseSync, playerId: number, track: string, days: number, listAmount: number, now = Date.now(), method: PayMethod = 'card'): PaymentRow | undefined {
  // Usul bo'yicha: karta to'lovi uchun karta raqami, TezCheck uchun to'lov sahifasi bo'lishi shart (bir usuldan ikkinchisiga o'tilsa — yangi to'lov)
  const byMethod = method === 'tez' ? `${TZ_LIKE} AND pay_url IS NOT NULL` : `card IS NOT NULL AND (hamyon_payment_id IS NULL OR NOT (${TZ_LIKE}))`;
  return db.prepare(`SELECT * FROM payments WHERE player_id = ? AND track = ? AND days = ? AND COALESCE(list_amount, amount) = ? AND status IN (${OPEN_SQL})
    AND ${byMethod} AND hamyon_amount IS NOT NULL AND expire_at > ? ORDER BY created_at DESC LIMIT 1`).get(playerId, track, days, listAmount, Math.floor(now / 1000) + REUSE_MIN_LEFT_S) as PaymentRow | undefined;
}

export async function createPayment(db: DatabaseSync, api: HamyonApi, token: string, track: string, days: number, now = Date.now(), env: NodeJS.ProcessEnv = process.env, method: PayMethod = 'card') {
  const p = byToken(db, token);
  const passKind = passKindOf(track);
  const unlock = parseUnlockTrack(track);
  if (unlock) {
    // Til ochish (bitta til): A1 — bir martalik, A2+ — 30 kun. Narx 0 — bu yo'l o'chiq. «Tillar»/All Access bo'lsa — kerak emas.
    if (unlockPrice(unlock.level, env) <= 0) throw new ApiError(400, 'Noma’lum tarif');
    if (hasLangAccess(db, p.id, now)) throw new ApiError(409, 'Sizda barcha tillar allaqachon ochiq.');
    if (unlock.level === 'a1' && db.prepare('SELECT 1 FROM lang_unlocks WHERE player_id = ? AND lang = ? AND level = ? AND until IS NULL').get(p.id, unlock.lang, 'a1')) throw new ApiError(409, 'Bu til allaqachon ochiq.');
    days = unlockDays(unlock.level);
  } else if (isPackTrack(track)) {
    // Qo'shimcha paket: oylik tarifi bor o'quvchiga (Kun/Hafta pass emas); «Ovoz» paketlari bepul o'quvchiga ham (egasi, 2026-12-15),
    // lekin VIP'ga sotilmaydi (kunlik limit)
    if (packPrice(track, env) <= 0) throw new ApiError(400, 'Noma’lum tarif');
    const planNow = planOf(db, p.id, now), voicePack = packKindOf(track) === 'voice';
    // Ovoz paketi — hammaga (bepul, Kun/Hafta pass, promo/taklif kunlari ham), VIP'dan tashqari (egasi, 2026-12-18: «paketlar hamma uchun ochiq»)
    if (!voicePack && (planNow === null || isPassOnly(db, p.id, now))) throw new ApiError(409, 'Paketlar faqat oylik tarifi bor o‘quvchilar uchun.');
    if (voicePack && planNow === 'premium') throw new ApiError(409, 'VIP tarifida ovoz kunlik yangilanadi — paket kerak emas.');
    days = 0;
  } else if (passKind) {
    if (passInfo(passKind, env).price <= 0 || !promoOpen(db, now, env)) throw new ApiError(400, 'Noma’lum tarif');
    days = PASS_DAYS[passKind];
    if (hasMonthlySub(db, p.id, now) || hasActivePass(db, p.id, now) || (db.prepare('SELECT 1 FROM subscriptions WHERE player_id = ? AND until > ? LIMIT 1').get(p.id, now))) throw new ApiError(409, 'Sizda faol obuna yoki pass bor.');
  } else {
    if (!isPlan(track)) throw new ApiError(400, 'Noma’lum tarif');
    if (!PERIODS.some((x) => x.days === days)) throw new ApiError(400, 'Noma’lum muddat');
  }
  const listAmount = unlock ? unlockPrice(unlock.level, env) : isPackTrack(track) ? packPrice(track, env) : passKind ? passInfo(passKind, env).price : priceFor(track as Parameters<typeof priceFor>[0], days, env);
  // Promo-chegirma (admin bergan kod): faqat tarif obunalariga (Starter/Premium/VIP, istalgan muddat); narxni SERVER hisoblaydi
  const disc = !unlock && !passKind && !isPackTrack(track) ? activeDiscount(db, p.id, now, track) : null;
  const amount = disc ? discountedPrice(listAmount, disc.percent) : listAmount;
  // Shu tarif uchun ochiq to'lov bo'lsa (ikki marta bosish, oynani yopib qayta ochish) — yangisini ochmaymiz, o'sha karta va summani qaytaramiz.
  // Ilgari har bosish yangi to'lov ochardi va 3 tadan keyin odam «Ochiq to'lovlaringiz ko'p» xatosiga tushib qolardi (Railway loglari, 2026-12).
  // Summa bir xil bo'lsa yoki chegirma o'sha ochiq to'lovga band bo'lsa (shuning uchun hozir ko'rinmaydi) qaytariladi; yangi chegirma paydo bo'lgan bo'lsa — yangi to'lov.
  const reuse = openPaymentFor(db, p.id, track, days, listAmount, now, method);
  if (reuse && (reuse.amount === amount || (!disc && reuse.promo_code))) return view(reuse, now);
  const open = (db.prepare(`SELECT COUNT(*) AS n FROM payments WHERE player_id = ? AND status IN (${OPEN_SQL}) AND created_at > ?`).get(p.id, now - 7 * 60_000) as { n: number }).n;
  if (open >= MAX_OPEN_PER_PLAYER) throw new ApiError(429, 'Ochiq to‘lovlaringiz ko‘p. Avval bittasini yakunlang yoki bekor qiling.');
  const hour = (db.prepare('SELECT COUNT(*) AS n FROM payments WHERE player_id = ? AND created_at > ?').get(p.id, now - 3_600_000) as { n: number }).n;
  if (hour >= MAX_PER_HOUR) throw new ApiError(429, 'Juda ko‘p urinish. Bir ozdan keyin qayta urinib ko‘ring.');
  const id = randomBytes(12).toString('hex');
  // Avval yozib olamiz: Hamyonning prepare chaqiruvi create javobidan oldin kelib qolishi mumkin
  tx(db, () => {
    db.prepare('INSERT INTO payments (id, player_id, track, days, amount, status, created_at, list_amount, promo_code, promo_pct) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, p.id, track, days, amount, 'pending', now, listAmount, disc ? disc.code : null, disc ? disc.percent : null);
    if (disc) reserveDiscount(db, disc, p.id, id);
  });
  try {
    // TezCheck to'lovlari summa bo'yicha tanilmaydi — karta summalarini band qilmaydi
    const busy = new Set((db.prepare(`SELECT hamyon_amount FROM payments WHERE status IN (${OPEN_SQL}) AND created_at > ? AND hamyon_amount IS NOT NULL AND (hamyon_payment_id IS NULL OR NOT (${TZ_LIKE}))`).all(now - 7 * 60_000) as { hamyon_amount: number }[]).map((r) => r.hamyon_amount));
    const r = await api.create(id, amount, busy);
    // Band summalar ham Hamyonning o'zida hal qilinadi (create ichida 1 so'mdan oshiriladi)
    db.prepare('UPDATE payments SET hamyon_payment_id = ?, hamyon_amount = ?, card = ?, expire_at = ?, pay_url = ? WHERE id = ?').run(r.payment_id, r.amount, r.card, r.expire_at, r.pay_url ?? null, id);
  } catch (e) {
    const msg = String(e instanceof Error ? e.message : e).slice(0, 200);
    console.warn('Hamyon create xato: order=%s amount=%s: %s', id, amount, msg); // sababni Railway loglarida ko'rish uchun (kalitlar yozilmaydi)
    db.prepare("UPDATE payments SET status = 'failed', error = ? WHERE id = ?").run(msg, id);
    throw new ApiError(502, 'To‘lov xizmati hozir javob bermayapti. Birozdan keyin qayta urinib ko‘ring.');
  }
  return view(get(db, id)!, now);
}

/** To'lov natijasini bir joyda qayd qiladi (callback, status tekshiruv, bekor qilish). Qayta chaqirilsa xavfsiz: obuna bir marta beriladi. */
/** To'lov yetkazilgach (obuna ochilgach) chaqiriladi — masalan, admin Telegramiga xabar. Xato to'lovni buzmaydi. */
let paidHook: ((paymentId: string) => void) | null = null;
export const onPaymentPaid = (fn: ((paymentId: string) => void) | null): void => { paidHook = fn; };

export function applyResult(db: DatabaseSync, id: string, status: 'paid' | 'cancel', opts: { paidAmount?: number; reason?: string } = {}, now = Date.now()): 'delivered' | 'already' | 'mismatch' | 'cancelled' | 'missing' {
  const p = get(db, id);
  if (!p) return 'missing';
  if (status === 'paid') {
    const expected = p.hamyon_amount ?? p.amount;
    if (opts.paidAmount !== undefined && opts.paidAmount !== expected) {
      db.prepare("UPDATE payments SET note = ? WHERE id = ?").run(`amount_mismatch: ${opts.paidAmount} != ${expected}`, id);
      return 'mismatch';
    }
    // Faqat ochiq (yoki kech kelgan: bekor/muddati o'tgan) to'lov yetkaziladi. Holat va obuna BITTA tranzaksiyada:
    // obuna yozilmay qolsa, to'lov ham 'success' bo'lmaydi va Hamyonning qayta urinishi (yoki reconcile) uni yetkazadi.
    const outcome = tx(db, () => {
      const r = db.prepare(`UPDATE payments SET status = 'success', paid_at = ? WHERE id = ? AND status IN (${OPEN_SQL}, 'cancelled', 'expired')`).run(now, id);
      if (Number(r.changes) === 0) return 'already' as const;
      for (const t of tracksOf(p.track)) extend(db, p.player_id, t, p.days, now); // tarif bir nechta bo'limni ochadi
      consumeDiscount(db, p.player_id, p.promo_code ?? null, now); // promo-chegirma bir marta ishlatiladi
      grantPackPayment(db, p.player_id, p.track); // qo'shimcha paket (ovoz / Writing / Speaking)
      grantUnlockPayment(db, p.player_id, p.track, now); // til ochish (lang_a1_ru, lang_a2_ru …)
      const pk = isPassTrack(p.track) ? passKindOf(p.track) : null;
      if (pk) grantPass(db, p.player_id, pk, p.id, now); // pass: cheklangan ovoz daqiqasi
      return 'delivered' as const;
    });
    if (outcome === 'delivered') { try { paidHook?.(id); } catch (e) { console.error('[payments] paid hook:', (e as Error).message); } }
    return outcome;
  }
  const r = db.prepare(`UPDATE payments SET status = 'cancelled', note = ? WHERE id = ? AND status IN (${OPEN_SQL})`).run(opts.reason ?? '', id);
  return Number(r.changes) ? 'cancelled' : 'already';
}

/** Hamyondan holatni so'rab, tugagan bo'lsa shu yerda ham yakunlaydi. */
export async function syncOne(db: DatabaseSync, api: HamyonApi, shopId: string, p: PaymentRow, now = Date.now()): Promise<string | null> {
  if (!p.hamyon_payment_id || !(OPEN as readonly string[]).includes(p.status)) return null;
  db.prepare('UPDATE payments SET checked_at = ? WHERE id = ?').run(now, p.id);
  try {
    const st = await api.status(p.hamyon_payment_id);
    if (st.shop_id !== undefined && st.shop_id !== shopId) return null;
    if (st.status === 'paid') applyResult(db, p.id, 'paid', { paidAmount: st.amount }, now);
    else if (st.status === 'cancel') applyResult(db, p.id, 'cancel', { reason: 'timeout' }, now);
    return st.status;
  } catch (e) {
    if (!(e instanceof HamyonError)) throw e;
    return null;
  }
}

/** Webhook (TezCheck) kelganda: holatni provayderning o'zidan so'rab yakunlaydi. Oyna yopilib, to'lov bekor deb belgilangan
 *  bo'lsa ham (odam to'lov sahifasida to'lab bo'lgan bo'lishi mumkin) — to'langani tasdiqlansa obuna yoqiladi. */
export async function settleFromProvider(db: DatabaseSync, api: HamyonApi, p: PaymentRow, now = Date.now()): Promise<string | null> {
  if (!p.hamyon_payment_id || !([...OPEN, 'cancelled', 'expired'] as readonly string[]).includes(p.status)) return null;
  db.prepare('UPDATE payments SET checked_at = ? WHERE id = ?').run(now, p.id);
  try {
    const st = await api.status(p.hamyon_payment_id);
    if (st.status === 'paid') applyResult(db, p.id, 'paid', { paidAmount: st.amount }, now);
    else if (st.status === 'cancel') applyResult(db, p.id, 'cancel', { reason: 'timeout' }, now);
    return st.status;
  } catch (e) {
    if (!(e instanceof HamyonError)) throw e;
    return null;
  }
}

/** Foydalanuvchi to'lov holatini so'raydi (8 soniyadan tez-tez Hamyonga murojaat qilinmaydi). */
export async function statusFor(db: DatabaseSync, api: HamyonApi | null, shopId: string, token: string, id: string, now = Date.now()) {
  const pl = byToken(db, token);
  let p = get(db, id);
  if (!p || p.player_id !== pl.id) throw new ApiError(404, 'To‘lov topilmadi');
  if (api && p.hamyon_payment_id && (OPEN as readonly string[]).includes(p.status) && now - (p.checked_at ?? 0) > 8000) {
    await syncOne(db, api, shopId, p, now);
    p = get(db, id)!;
  }
  return view(p, now);
}

/** Foydalanuvchi to'lovni nega bekor qilgani (ixtiyoriy so'rov): analitikada «nega to'lamayapti» ni ko'rsatadi. */
export const CANCEL_WHY = ['trust', 'price', 'method', 'later', 'other'] as const;
export async function cancelPayment(db: DatabaseSync, api: HamyonApi | null, token: string, id: string, now = Date.now(), why?: unknown) {
  const pl = byToken(db, token);
  const p = get(db, id);
  if (!p || p.player_id !== pl.id) throw new ApiError(404, 'To‘lov topilmadi');
  if ((OPEN as readonly string[]).includes(p.status)) {
    if (api && p.hamyon_payment_id) { try { await api.cancel(p.hamyon_payment_id); } catch { /* Hamyon o'zi 5 daqiqada yopadi */ } }
    applyResult(db, id, 'cancel', { reason: (CANCEL_WHY as readonly string[]).includes(String(why)) ? `user:${String(why)}` : 'user' }, now);
  }
  return view(get(db, id)!, now);
}

/** Yo'qolgan callback uchun xavfsizlik to'ri: 2 daqiqadan 2 soatgacha ochiq to'lovlar tekshiriladi. */
export async function reconcile(db: DatabaseSync, api: HamyonApi, shopId: string, now = Date.now()): Promise<number> {
  const rows = db.prepare(`SELECT * FROM payments WHERE status IN (${OPEN_SQL}) AND hamyon_payment_id IS NOT NULL AND created_at <= ? AND created_at >= ?`).all(now - 120_000, now - 7_200_000) as unknown as PaymentRow[];
  let n = 0;
  for (const p of rows) { const s = await syncOne(db, api, shopId, p, now); if (s === 'paid' || s === 'cancel') n++; }
  return n;
}

/** Hamyon complete callbackidagi status: faqat aniq «paid» yetkaziladi, faqat aniq bekor qilish yopadi; boshqasi (pending,
 *  processing, bo'sh, noma'lum) e'tiborsiz qoldiriladi — to'lov ochiq turadi va status so'rovi/reconcile uni keyin hal qiladi. */
export function callbackOutcome(status: string | undefined): 'paid' | 'cancel' | null {
  const s = String(status ?? '').trim().toLowerCase();
  if (s === 'paid') return 'paid';
  if (s === 'cancel' || s === 'canceled' || s === 'cancelled') return 'cancel';
  return null;
}

/** Hamyon callback: to'lovni order_id (bizning id) yoki Hamyon payment_id bo'yicha topadi. */
export function findByCallback(db: DatabaseSync, form: Record<string, string>): PaymentRow | undefined {
  let p: PaymentRow | undefined;
  if (form.order_id) p = get(db, form.order_id);
  if (!p && form.payment_id) p = db.prepare('SELECT * FROM payments WHERE hamyon_payment_id = ?').get(form.payment_id) as PaymentRow | undefined;
  if (p?.hamyon_payment_id && form.payment_id && p.hamyon_payment_id !== form.payment_id) return undefined;
  return p;
}

export function markPrepared(db: DatabaseSync, id: string, hamyonId: string | undefined): void {
  db.prepare(`UPDATE payments SET hamyon_payment_id = COALESCE(?, hamyon_payment_id), status = CASE WHEN status = 'pending' THEN 'prepared' ELSE status END WHERE id = ?`).run(hamyonId ?? null, id);
}

/** Qo'llab-quvvatlash: qo'lda obuna berish (to'lov kelmay qolgan hollar uchun). */
export function grant(db: DatabaseSync, nickname: string, track: string, days: number, now = Date.now()): number {
  if (!tracksOf(track).length) throw new ApiError(400, 'Noma’lum tarif yoki yo‘nalish');
  if (!Number.isFinite(days) || days < 1 || days > 400) throw new ApiError(400, 'Muddat 1–400 kun');
  const pl = db.prepare('SELECT id FROM players WHERE lower(nickname) = lower(?)').get(nickname) as { id: number } | undefined;
  if (!pl) throw new ApiError(404, 'Foydalanuvchi topilmadi');
  return tx(db, () => { let until = 0; for (const t of tracksOf(track)) until = Math.max(until, extend(db, pl.id, t, Math.floor(days), now)); return until; });
}

/** Admin qo'lda tasdiqlaydi (pul haqiqatan tushganini ko'rgach): ochiq, bekor yoki muddati o'tgan to'lov yetkaziladi. */
export function approveManually(db: DatabaseSync, id: string, now = Date.now()): 'delivered' | 'already' | 'missing' | 'not-allowed' {
  const p = get(db, id);
  if (!p) return 'missing';
  if (!['pending', 'prepared', 'cancelled', 'expired'].includes(p.status) && p.status !== 'success') return 'not-allowed';
  const r = applyResult(db, id, 'paid', {}, now);
  if (r === 'delivered') db.prepare("UPDATE payments SET note = COALESCE(NULLIF(note, ''), '') || ' [qo‘lda tasdiqlandi]' WHERE id = ?").run(id);
  return r === 'delivered' ? 'delivered' : 'already';
}

/** Admin «To'lovlar»: filtrlar (holat guruhi, tarif, laqab, davr) va har holat guruhi soni (chiplar uchun) — tanlangan tarif/laqab/davr ichida. */
export type PayGroup = '' | 'paid' | 'pending' | 'claimed' | 'failed';
const GROUP_SQL: Record<Exclude<PayGroup, ''>, string> = {
  paid: "p.status = 'success'",
  pending: "p.status IN ('pending','prepared') AND p.claimed_at IS NULL",
  claimed: "p.claimed_at IS NOT NULL AND p.status <> 'success'",
  failed: "p.status IN ('cancel','cancelled','expired','error')",
};
export function listPayments(db: DatabaseSync, f: { group?: string; track?: string; q?: string; days?: number; limit?: number } = {}, now = Date.now()) {
  const where: string[] = []; const args: (string | number)[] = [];
  if (f.track) { where.push('p.track = ?'); args.push(f.track); }
  const q = String(f.q ?? '').trim().slice(0, 40);
  if (q) { where.push("lower(pl.nickname) LIKE lower(?) ESCAPE '\\'"); args.push(`%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`); }
  if (f.days && f.days > 0) { where.push('p.created_at >= ?'); args.push(now - f.days * 86_400_000); }
  const base = `FROM payments p JOIN players pl ON pl.id = p.player_id${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`;
  const cnt = (extra?: string): number => (db.prepare(`SELECT COUNT(*) AS n ${base}${extra ? `${where.length ? ' AND' : ' WHERE'} ${extra}` : ''}`).get(...args) as { n: number }).n;
  const paidSum = (db.prepare(`SELECT COALESCE(SUM(COALESCE(p.hamyon_amount, p.amount)), 0) AS s ${base}${where.length ? ' AND' : ' WHERE'} ${GROUP_SQL.paid}`).get(...args) as { s: number }).s;
  const counts = { all: cnt(), paid: cnt(GROUP_SQL.paid), pending: cnt(GROUP_SQL.pending), claimed: cnt(GROUP_SQL.claimed), failed: cnt(GROUP_SQL.failed), paidSum };
  const g = (f.group ?? '') as PayGroup;
  const cond = g && GROUP_SQL[g as Exclude<PayGroup, ''>];
  const limit = Math.max(1, Math.min(1000, Math.floor(f.limit ?? 300)));
  const rows = db.prepare(`SELECT p.id, p.player_id AS playerId, pl.nickname, p.track, p.days, p.amount, p.hamyon_amount, p.status, p.note, p.error, p.created_at, p.paid_at, p.claimed_at, p.promo_code, CASE WHEN substr(p.hamyon_payment_id, 1, 3) = 'tz_' THEN 'tez' ELSE 'card' END AS method ${base}${cond ? `${where.length ? ' AND' : ' WHERE'} ${cond}` : ''} ORDER BY p.created_at DESC LIMIT ?`).all(...args, limit);
  return { payments: rows, counts, total: cond ? counts[g as Exclude<PayGroup, ''>] : counts.all };
}
export const recent = (db: DatabaseSync, limit = 100) => db.prepare('SELECT p.id, pl.nickname, p.track, p.days, p.amount, p.hamyon_amount, p.status, p.note, p.error, p.created_at, p.paid_at, p.claimed_at FROM payments p JOIN players pl ON pl.id = p.player_id ORDER BY p.created_at DESC LIMIT ?').all(limit);

/** «Men o'tkazdim» bosilgan vaqt (bir marta; ustun — db.ts migratsiyasida): muddati o'tgan bo'lsa ham, mijoz «to'ladim» degan to'lovlar diagnostikada alohida ko'rinadi —
 *  admin pul haqiqatan tushganini tekshirib, «qo'lda tasdiqlash» bilan obunani ochadi (yo'qolgan callback yoki summa xatosi holati). */
/** «Men o'tkazdim» belgisi — faqat o'quvchining DA'VOSI (diagnostika uchun), to'lov holatini o'zgartirmaydi va obuna bermaydi.
 *  Faqat o'z, hali yetkazilmagan to'lovi; birinchi bosish vaqti saqlanadi (takror bosish — o'zgarishsiz). Yetkazilgan to'lov — false (belgi kerak emas). */
export function markClaimed(db: DatabaseSync, token: string, id: string, now = Date.now()): boolean {
  const pl = byToken(db, token);
  const p = db.prepare('SELECT status FROM payments WHERE id = ? AND player_id = ?').get(id, pl.id) as { status: string } | undefined;
  if (!p) throw new ApiError(404, 'To‘lov topilmadi');
  if (p.status === 'success') return false;
  db.prepare("UPDATE payments SET claimed_at = COALESCE(claimed_at, ?) WHERE id = ? AND player_id = ? AND status <> 'success'").run(now, id, pl.id);
  return true;
}
/** «To'ladim» deb aytilgan, lekin yetkazilmagan to'lovlar (oxirgi 14 kun): admin tekshiradi. */
export const claimedUnpaid = (db: DatabaseSync, now = Date.now()) => db.prepare(`SELECT p.id, pl.nickname, p.track, p.amount, p.hamyon_amount, p.status, p.note, p.created_at, p.claimed_at FROM payments p JOIN players pl ON pl.id = p.player_id
  WHERE p.claimed_at IS NOT NULL AND p.status <> 'success' AND p.created_at >= ? ORDER BY p.created_at DESC LIMIT 100`).all(now - 14 * 86_400_000);

