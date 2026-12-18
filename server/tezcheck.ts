import type { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { HamyonError, type Created, type HamyonApi, type HamyonStatus } from './hamyon';

// TezCheck (tezcheck.uz, Savdogar API): to'lov sahifasi orqali to'lov (Click, Payme va boshqalar). Ishlash tartibi:
// 1) server POST /bills bilan hisob ochadi (summa tiyinda), TezCheck payment_url beradi (faqat bir marta);
// 2) o'quvchi TezCheck sahifasida to'laydi: karta va SMS kod FAQAT o'sha sahifada kiritiladi, bizning saytda emas;
// 3) TezCheck webhook yuboradi (imzo: HMAC-SHA256), server esa POST /bills/{id} bilan holatni tekshirib, obunani yoqadi.
// Railway sozlamalari:
//   TEZCHECK_API_KEY         (maxfiy, majburiy)  — kassaning API kaliti
//   TEZCHECK_CASH_DESK       (ixtiyoriy)         — kassa kodi (cdk_...); kalit bitta kassaga bog'langan bo'lsa kerak emas
//   TEZCHECK_WEBHOOK_SECRET  (maxfiy, tavsiya)   — webhook imzo kaliti; bo'lmasa webhook o'chiq, holat so'rov orqali tekshiriladi
//   TEZCHECK_RETURN_URL      (ixtiyoriy)         — to'lovdan keyin qaytish manzili (kassaning ruxsat ro'yxatida bo'lishi shart)
//   TEZCHECK_PROVIDERS       (ixtiyoriy)         — ruxsat etilgan provayderlar, vergul bilan (masalan: click,payme)
//   TEZCHECK_WINDOW_MIN      (ixtiyoriy, 60)     — to'lov oynasi, daqiqa
//   TEZCHECK_ALLOW_TEST=1    (faqat sinov uchun) — "Test provider" to'lovlari ham obunani yoqadi
//   TEZCHECK_SIGN=1          (ixtiyoriy)         — so'rovlarni imzolash (kassada majburiy qilingan bo'lsa)
// TezCheck panelida webhook manzili: https://<domen>/api/pay/tezcheck/webhook

export const TZ_PREFIX = 'tz_';
export const isTez = (paymentId: string | null | undefined): boolean => !!paymentId && paymentId.startsWith(TZ_PREFIX);

export interface TezConfig {
  apiKey: string; cashDesk: string; webhookSecret: string; baseUrl: string; returnUrl: string;
  providers: string[]; windowMs: number; allowTest: boolean; sign: boolean; fetchImpl?: typeof fetch;
}

export function tezConfigFromEnv(env: NodeJS.ProcessEnv = process.env): TezConfig | null {
  const apiKey = (env.TEZCHECK_API_KEY ?? '').trim();
  if (!apiKey) return null;
  const win = Number(env.TEZCHECK_WINDOW_MIN);
  return {
    apiKey,
    cashDesk: (env.TEZCHECK_CASH_DESK ?? '').trim(),
    webhookSecret: (env.TEZCHECK_WEBHOOK_SECRET ?? '').trim(),
    baseUrl: (env.TEZCHECK_BASE_URL ?? 'https://api.tezcheck.uz/api/merchant/v1').trim().replace(/\/+$/, ''),
    // Egasi, 2026-12-18: to'lovdan keyin saytga qaytsin — TEZCHECK_RETURN_URL bo'lmasa PUBLIC_URL (faqat https)
    returnUrl: (env.TEZCHECK_RETURN_URL ?? '').trim() || (/^https:\/\/[^/\s]+/.test((env.PUBLIC_URL ?? '').trim()) ? `${(env.PUBLIC_URL ?? '').trim().replace(/\/+$/, '')}/` : ''),
    providers: (env.TEZCHECK_PROVIDERS ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10),
    windowMs: (Number.isFinite(win) && win >= 10 && win <= 24 * 60 ? win : 60) * 60_000,
    allowTest: env.TEZCHECK_ALLOW_TEST === '1',
    sign: env.TEZCHECK_SIGN === '1',
  };
}

/** payments.pay_url ustuni va webhook takrorlarini ushlash jadvali (faqat qo'shiladi, mavjudlari o'zgarmaydi). */
export function ensureTezTables(db: DatabaseSync): void {
  const cols = (db.prepare('PRAGMA table_info(payments)').all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes('pay_url')) db.exec('ALTER TABLE payments ADD COLUMN pay_url TEXT');
  db.exec('CREATE TABLE IF NOT EXISTS tezcheck_events (id TEXT PRIMARY KEY, received_at INTEGER NOT NULL)');
}

const sha256 = (s: string | Buffer): string => createHash('sha256').update(s).digest('hex');
const hmac = (key: string, data: string | Buffer): string => createHmac('sha256', key).update(data).digest('hex');

/** So'rov imzosi (ixtiyoriy): HMAC-SHA256(api_key, "{ts}.{METHOD}.{path+query}.{sha256(body)}"). */
export function requestSignature(apiKey: string, ts: number, method: string, pathAndQuery: string, body: string): string {
  return hmac(apiKey, `${ts}.${method.toUpperCase()}.${pathAndQuery}.${sha256(body)}`);
}

export interface WebhookHeaders { timestamp?: string; delivery?: string; signature?: string }

/** Webhook imzosi: HMAC-SHA256(secret, "{timestamp}.{delivery_id}.{raw_body}"), 300 soniyadan eski bo'lsa rad etiladi.
 *  Sarlavhada bir nechta "v1=" bo'lishi mumkin (kalit almashtirilayotganda) — bittasi mos kelsa yetarli. */
/** Webhook tekshiruvi: 'stale' — vaqt belgisi yo'q yoki 5 daqiqadan eski (400), 'signature' — imzo mos emas (401). */
export function checkWebhook(secret: string, h: WebhookHeaders, raw: Buffer, now = Date.now()): 'ok' | 'stale' | 'signature' {
  const tsRaw = String(h.timestamp ?? '');
  if (!/^\d{1,12}$/.test(tsRaw) || Math.abs(Math.floor(now / 1000) - Number(tsRaw)) > 300) return 'stale';
  const delivery = String(h.delivery ?? '');
  if (!secret || !delivery) return 'signature';
  const calc = Buffer.from(createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${tsRaw}.${delivery}.`), raw])).digest('hex'));
  for (const part of String(h.signature ?? '').split(',')) {
    const m = /^\s*v1=([0-9a-fA-F]+)\s*$/.exec(part);
    if (!m) continue;
    const got = Buffer.from(m[1]!.toLowerCase());
    if (got.length === calc.length && timingSafeEqual(got, calc)) return 'ok';
  }
  return 'signature';
}

export function verifyWebhook(secret: string, h: WebhookHeaders, raw: Buffer, now = Date.now()): boolean {
  return checkWebhook(secret, h, raw, now) === 'ok';
}

/** Webhook hodisasi bo'yicha qaror: sinov tugmasi va sinov to'lovlari tarifni yoqmaydi. */
export function webhookAction(ev: { type?: unknown; data?: { environment?: unknown } }, allowTest: boolean): 'ignore' | 'test' | 'settle' {
  const type = String(ev.type ?? '');
  if (type === 'webhook.test' || !type.startsWith('payment.')) return 'ignore';
  if (String(ev.data?.environment ?? '') === 'test' && !allowTest) return 'test';
  return 'settle';
}

/** Webhook takrorini ushlaydi (tana id'si bo'yicha): birinchi marta kelsa true. */
export function firstDelivery(db: DatabaseSync, eventId: string, now = Date.now()): boolean {
  if (!eventId) return true;
  const r = db.prepare('INSERT OR IGNORE INTO tezcheck_events (id, received_at) VALUES (?, ?)').run(eventId.slice(0, 128), now);
  db.prepare('DELETE FROM tezcheck_events WHERE received_at < ?').run(now - 30 * 86_400_000);
  return Number(r.changes) > 0;
}

interface Bill { id?: unknown; amount_minor?: unknown; state?: unknown; paid?: unknown; livemode?: unknown; available_until?: unknown }

/** TezCheck hisobining holati → bizning holat: faqat haqiqiy (live) va to'langan hisob "paid"; muddati o'tgan/yopilgan — "cancel". */
export function billOutcome(bill: Bill, allowTest: boolean): HamyonStatus {
  const amount = Math.round(Number(bill.amount_minor) / 100) || 0;
  if (bill.paid === true) return { status: bill.livemode === true || allowTest ? 'paid' : 'test', amount };
  const st = String(bill.state ?? '');
  if (st === 'expired' || st === 'revoked' || st === 'exhausted') return { status: 'cancel', amount };
  return { status: 'pending', amount };
}

export function tezcheckApi(c: TezConfig): HamyonApi {
  const f = c.fetchImpl ?? fetch;
  async function call(path: string, body: Record<string, unknown> | null, extra: Record<string, string> = {}): Promise<Record<string, unknown>> {
    const url = `${c.baseUrl}${path}`;
    const text = body ? JSON.stringify(body) : '';
    const headers: Record<string, string> = { authorization: `Bearer ${c.apiKey}`, accept: 'application/json', ...extra };
    if (body) headers['content-type'] = 'application/json';
    if (c.cashDesk) headers['x-cash-desk-code'] = c.cashDesk;
    if (c.sign) {
      const ts = Math.floor(Date.now() / 1000);
      const u = new URL(url);
      headers['x-tezcheck-timestamp'] = String(ts);
      headers['x-tezcheck-signature'] = `v1=${requestSignature(c.apiKey, ts, 'POST', u.pathname + u.search, text)}`;
    }
    let r: Response;
    try { r = await f(url, { method: 'POST', headers, body: body ? text : undefined, signal: AbortSignal.timeout(15_000) }); } catch { throw new HamyonError('connection'); }
    const out = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) {
      const e = (out.error ?? {}) as { code?: unknown; message?: unknown };
      throw new HamyonError(`tezcheck ${r.status} ${String(e.code ?? '')}`.trim());
    }
    return (out.data ?? {}) as Record<string, unknown>;
  }
  const billId = (paymentId: string): string => {
    if (!isTez(paymentId)) throw new HamyonError('not tezcheck');
    return encodeURIComponent(paymentId.slice(TZ_PREFIX.length));
  };
  return {
    async create(orderId, amount): Promise<Created> {
      const req: Record<string, unknown> = { amount_minor: Math.round(amount) * 100, title: 'Sellzen obuna', description: `Buyurtma ${orderId.slice(0, 8)}`, external_reference: orderId };
      if (c.returnUrl) req.return_url = c.returnUrl;
      if (c.providers.length) req.allowed_provider_codes = c.providers;
      const d = await call('/bills', req, { 'idempotency-key': `sellzen-${orderId}` });
      const bill = (d.bill ?? {}) as Bill;
      const payUrl = String(d.payment_url ?? '');
      if (!bill.id || !/^https:\/\//.test(payUrl)) throw new HamyonError('incomplete answer');
      if (Math.round(Number(bill.amount_minor)) !== Math.round(amount) * 100) throw new HamyonError('amount differs');
      const until = Date.parse(String(bill.available_until ?? ''));
      const ours = Date.now() + c.windowMs;
      return { payment_id: `${TZ_PREFIX}${String(bill.id)}`, card: '', amount: Math.round(amount), expire_at: Math.floor((Number.isFinite(until) ? Math.min(until, ours) : ours) / 1000), pay_url: payUrl };
    },
    async status(paymentId) {
      const d = await call(`/bills/${billId(paymentId)}`, null);
      return billOutcome((d.bill ?? {}) as Bill, c.allowTest);
    },
    async cancel(paymentId) { await call(`/bills/${billId(paymentId)}/cancel`, { reason: 'user' }); },
  };
}

/** Holat so'rash va bekor qilishni to'lov id'si bo'yicha yo'naltiradi: tz_ — TezCheck, qolgani — karta to'lovi. */
export function withTezcheck(base: HamyonApi, tez: HamyonApi | null): HamyonApi {
  if (!tez) return base;
  return {
    create: (orderId, amount, busy) => base.create(orderId, amount, busy),
    status: (id) => (isTez(id) ? tez.status(id) : base.status(id)),
    cancel: (id) => (isTez(id) ? tez.cancel(id) : base.cancel(id)),
  };
}
