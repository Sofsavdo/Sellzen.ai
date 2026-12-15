import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { request as httpsRequest, type RequestOptions } from 'node:https';
import type { DatabaseSync } from 'node:sqlite';
import { ApiError, tx } from './db';
import { createCode, onPlanCodeRedeemed } from './promo';

// Davra hamkorligi (Davra — o'yin platformasi, g'oliblarga Sellzen tarif kodlarini beradi).
// 1) Davra partner API kaliti bilan kodlar PARTIYASINI oladi (idempotent: bir xil batchId — bir xil kodlar).
// 2) G'olib kodni Sellzen'da kiritadi (oddiy promo oqimi) — tarif to'liq ochiladi.
// 3) Kod ishlatilgach Sellzen Davra'ga imzolangan webhook yuboradi ({code}, X-Davra-Signature = HMAC-SHA256(secret, code)).
// Xarajat nazorati: bir partiya ≤ BATCH_MAX, kunlik jami ≤ DAVRA_DAILY_CODE_CAP (standart 100), har kod max_uses=1.
export const PARTNER = 'davra';
export const BATCH_MAX = 500;
// VIP sotuvi yopilgan (egasi qarori, 2026-12-15): Davra faqat Starter va Premium kodlarini beradi.
const PRIZE_PLAN = { starter: 'general', premium: 'all' } as const;
export type DavraPrize = keyof typeof PRIZE_PLAN;
const DAY = 86_400_000;
const sha = (x: string): Buffer => createHash('sha256').update(x).digest();

export const isPublicWebhookAddress = (address: string): boolean => {
  const family = isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a! >= 224) return false;
    if (a === 100 && b! >= 64 && b! <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b! >= 16 && b! <= 31) return false;
    if (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) return false;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    return true;
  }
  if (family === 6) {
    const ip = address.toLowerCase();
    if (!/^[23][0-9a-f]{3}:/i.test(ip)) return false;
    if (/^(?:2001:db8:|2001:0:|2002:|3fff:)/i.test(ip)) return false;
    return true;
  }
  return false;
};

export function validatePartnerCallbackUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw); } catch { throw new ApiError(400, 'callbackUrl yaroqsiz'); }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || url.hash ||
      hostname.length > 253 || !hostname.includes('.') || /(?:^|\.)(?:localhost|local|internal|home\.arpa)$/.test(hostname) || isIP(hostname)) {
    throw new ApiError(400, 'callbackUrl xavfsiz HTTPS manzili bo‘lsin');
  }
  return url;
}

export async function postPartnerWebhook(rawUrl: string, init: { body: string; signature: string }): Promise<number> {
  const url = validatePartnerCallbackUrl(rawUrl);
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => !isPublicWebhookAddress(entry.address))) throw new Error('Webhook host public IP manziliga yechilmaydi');
  const selected = addresses[0]!;
  const pinnedLookup = ((_hostname: string, _options: unknown, callback: (error: NodeJS.ErrnoException | null, address: string, family: number) => void) =>
    callback(null, selected.address, selected.family)) as NonNullable<RequestOptions['lookup']>;
  return new Promise<number>((resolve, reject) => {
    const request = httpsRequest({
      protocol: 'https:', hostname: url.hostname, port: url.port ? Number(url.port) : 443,
      path: url.pathname + url.search, method: 'POST', lookup: pinnedLookup, timeout: 10_000,
      headers: { 'content-type': 'application/json', 'x-davra-signature': init.signature, 'content-length': Buffer.byteLength(init.body) },
    }, (response) => {
      response.resume();
      response.on('end', () => resolve(response.statusCode ?? 0));
    });
    request.on('timeout', () => request.destroy(new Error('Webhook timeout')));
    request.on('error', reject);
    request.end(init.body);
  });
}

export function ensurePartnerTables(db: DatabaseSync): void {
  db.exec('CREATE TABLE IF NOT EXISTS partner_batches (batch_id TEXT PRIMARY KEY, source TEXT NOT NULL, prize TEXT NOT NULL, plan TEXT NOT NULL, count INTEGER NOT NULL, days INTEGER NOT NULL, callback_url TEXT NOT NULL, secret TEXT NOT NULL, created_at INTEGER NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS partner_events (id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id TEXT NOT NULL, code TEXT NOT NULL UNIQUE, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, delivered_at INTEGER, last_error TEXT, created_at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS partner_events_due ON partner_events (delivered_at, next_at)');
}

/** `x-partner-key` sarlavhasi: env DAVRA_PARTNER_KEY (yoki bo'sh = o'chiq). Vaqt bo'yicha bir xil solishtirish. */
export function checkPartnerKey(header: unknown, env: NodeJS.ProcessEnv = process.env): void {
  const want = env.DAVRA_PARTNER_KEY ?? '';
  if (want.length < 24) throw new ApiError(503, 'Hamkor API yoqilmagan');
  const got = typeof header === 'string' ? header : '';
  if (!timingSafeEqual(sha(got), sha(want))) throw new ApiError(401, 'Kalit noto‘g‘ri');
}

export interface BatchRequest { batchId?: unknown; prize?: unknown; count?: unknown; days?: unknown; claimDays?: unknown; callbackUrl?: unknown; webhookSecret?: unknown }
export interface BatchResult { batchId: string; prize: DavraPrize; plan: string; days: number; expiresAt: number; codes: string[]; replay: boolean }

/** Partiya yaratadi yoki (xuddi shu batchId) avvalgisini qaytaradi. Kunlik qopqoq tekshiriladi. */
export function issueBatch(db: DatabaseSync, b: BatchRequest, now = Date.now(), env: NodeJS.ProcessEnv = process.env): BatchResult {
  const batchId = String(b.batchId ?? '');
  if (!/^[\w-]{8,64}$/.test(batchId)) throw new ApiError(400, 'batchId 8–64 belgi');
  const prize = String(b.prize ?? '') as DavraPrize;
  if (!(prize in PRIZE_PLAN)) throw new ApiError(400, 'prize: starter | premium');
  const count = Number(b.count);
  if (!Number.isInteger(count) || count < 1 || count > BATCH_MAX) throw new ApiError(400, `count 1–${BATCH_MAX}`);
  const days = Number(b.days);
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new ApiError(400, 'days 1–365');
  const claimDays = b.claimDays === undefined ? 30 : Number(b.claimDays);
  if (!Number.isInteger(claimDays) || claimDays < 1 || claimDays > 365) throw new ApiError(400, 'claimDays 1–365');
  const callbackUrl = String(b.callbackUrl ?? '');
  if (callbackUrl.length < 8 || callbackUrl.length > 300) throw new ApiError(400, 'callbackUrl 8–300 belgi');
  validatePartnerCallbackUrl(callbackUrl);
  const secret = String(b.webhookSecret ?? '');
  if (secret.length < 16 || secret.length > 128) throw new ApiError(400, 'webhookSecret 16–128 belgi');
  const plan = PRIZE_PLAN[prize];
  return tx(db, () => {
    const old = db.prepare('SELECT * FROM partner_batches WHERE batch_id = ?').get(batchId) as { prize: string; count: number; days: number; plan: string } | undefined;
    if (old) {
      if (old.prize !== prize || old.count !== count || old.days !== days) throw new ApiError(409, 'Bu batchId boshqa parametrlar bilan ishlatilgan');
      const rows = db.prepare('SELECT code, expires_at FROM promo_codes WHERE batch_id = ? ORDER BY rowid').all(batchId) as { code: string; expires_at: number }[];
      return { batchId, prize, plan, days, expiresAt: rows[0]?.expires_at ?? 0, codes: rows.map((r) => r.code), replay: true };
    }
    const cap = Math.max(1, Number(env.DAVRA_DAILY_CODE_CAP ?? 100));
    const since = now - DAY;
    const today = (db.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM partner_batches WHERE source = ? AND created_at > ?").get(PARTNER, since) as { n: number }).n;
    if (today + count > cap) throw new ApiError(429, `Kunlik kod limiti: ${cap} (bugun ${today} ta berilgan)`);
    const expiresAt = now + claimDays * DAY;
    db.prepare('INSERT INTO partner_batches (batch_id, source, prize, plan, count, days, callback_url, secret, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(batchId, PARTNER, prize, plan, count, days, callbackUrl, secret, now);
    const codes: string[] = [];
    for (let i = 0; i < count; i++) codes.push(createCode(db, { days, plan, maxUses: 1, expiresAt, source: PARTNER, batchId, note: `davra ${prize}` }, now).code);
    return { batchId, prize, plan, days, expiresAt, codes, replay: false };
  });
}

/** Kod ishlatilganda webhook navbatga yoziladi (tranzaksiya ichida: yo yo'q, yo ikkalasi ham bor). */
export function wirePartnerHooks(db: DatabaseSync): void {
  onPlanCodeRedeemed((e) => {
    if (e.source !== PARTNER || !e.batchId) return;
    db.prepare('INSERT OR IGNORE INTO partner_events (batch_id, code, next_at, created_at) VALUES (?, ?, ?, ?)').run(e.batchId, e.code, e.now, e.now);
  });
}

export const signCode = (secret: string, code: string): string => createHmac('sha256', secret).update(code).digest('hex');
const BACKOFF_MIN = [1, 5, 15, 60, 180, 720, 1440];

/** Muddati kelgan webhooklarni yuboradi (eksponensial kutish, 7 urinishdan keyin to'xtaydi). Yuborilganlar soni qaytadi. */
export async function deliverDue(db: DatabaseSync, post: (url: string, init: { body: string; signature: string }) => Promise<number>, now = Date.now()): Promise<number> {
  const rows = db.prepare('SELECT e.id, e.code, e.attempts, b.callback_url AS url, b.secret FROM partner_events e JOIN partner_batches b ON b.batch_id = e.batch_id WHERE e.delivered_at IS NULL AND e.attempts < ? AND e.next_at <= ? ORDER BY e.id LIMIT 50').all(BACKOFF_MIN.length, now) as { id: number; code: string; attempts: number; url: string; secret: string }[];
  let ok = 0;
  for (const r of rows) {
    try {
      const status = await post(r.url, { body: JSON.stringify({ code: r.code }), signature: signCode(r.secret, r.code) });
      // 200 = qabul qilindi. 404 (voucher topilmadi) qayta urinishga arzimaydi, lekin sinxronlik xatosi sifatida qoladi (last_error).
      if (status >= 200 && status < 300) { db.prepare('UPDATE partner_events SET delivered_at = ?, attempts = attempts + 1, last_error = NULL WHERE id = ?').run(now, r.id); ok++; continue; }
      throw new Error(`HTTP ${status}`);
    } catch (e) {
      const n = r.attempts + 1;
      db.prepare('UPDATE partner_events SET attempts = ?, next_at = ?, last_error = ? WHERE id = ?').run(n, now + (BACKOFF_MIN[Math.min(n - 1, BACKOFF_MIN.length - 1)]!) * 60_000, String((e as Error).message).slice(0, 120), r.id);
    }
  }
  return ok;
}

/** Admin ko'rinishi: partiyalar, ishlatilgan kodlar, yetkazilmagan webhooklar. */
export function partnerStats(db: DatabaseSync) {
  return {
    batches: db.prepare("SELECT b.batch_id AS batchId, b.prize, b.plan, b.count, b.days, b.created_at AS createdAt, (SELECT COUNT(*) FROM promo_codes c WHERE c.batch_id = b.batch_id AND c.used > 0) AS redeemed FROM partner_batches b ORDER BY b.created_at DESC LIMIT 50").all(),
    pendingWebhooks: (db.prepare('SELECT COUNT(*) AS n FROM partner_events WHERE delivered_at IS NULL').get() as { n: number }).n,
    failedWebhooks: db.prepare('SELECT code, attempts, last_error AS lastError FROM partner_events WHERE delivered_at IS NULL AND attempts >= ? LIMIT 50').all(BACKOFF_MIN.length),
  };
}
/** Davra tekshiruvi (API kalit): har partiya bo'yicha chiqarilgan, ishlatilgan va keyin pul to'lagan (konversiya) kodlar soni. */
export function partnerReconcile(db: DatabaseSync) {
  return {
    batches: db.prepare(
      `SELECT b.batch_id AS batchId,
              (SELECT COUNT(*) FROM promo_codes c WHERE c.batch_id = b.batch_id) AS issued,
              (SELECT COUNT(*) FROM promo_codes c WHERE c.batch_id = b.batch_id AND c.used > 0) AS redeemed,
              (SELECT COUNT(DISTINCT r.player_id) FROM promo_redeems r JOIN promo_codes c ON c.code = r.code
                 WHERE c.batch_id = b.batch_id
                   AND EXISTS (SELECT 1 FROM payments p WHERE p.player_id = r.player_id AND p.paid_at IS NOT NULL AND p.paid_at >= r.at)) AS converted
       FROM partner_batches b WHERE b.source = ? ORDER BY b.created_at DESC LIMIT 200`,
    ).all(PARTNER),
  };
}
export const newSecret = (): string => randomBytes(24).toString('hex');
