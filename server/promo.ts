import type { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { ApiError, tx } from './db';
import { grantFree } from './passes';
import { SALE_PLANS, type PlanId } from '../src/config';
import { discountedPrice } from '../src/lib/discount';

// Promo kodlar: admin yaratadi (kun, limit, muddat), foydalanuvchi kiritadi → bepul General English (Sellzen ovozisiz, agar admin daqiqa bermasa).
// Instagram/Telegram shartini bajarganlarga egasi kodni qo'lda beradi; har kod bir hisobga bir marta, umumiy limit bilan.
// Ikki xil kod: (1) bepul kunlar (percent = 0), (2) chegirma (percent 1–99): kodni kiritgan o'quvchi claimHours soat ichida ISTALGAN tarifni
// arzonroq to'laydi (bitta to'lovga, server hisoblaydi). Kodning o'zi expiresAt gacha kiritilishi mumkin.
export interface PromoCode { code: string; days: number; voiceMin: number; maxUses: number | null; used: number; expiresAt: number | null; active: boolean; note: string; createdAt: number; percent: number; claimHours: number; plan: PlanId | null; source: string | null; batchId: string | null }
export interface Discount { code: string; percent: number; until: number; plan?: string | null }
const HOUR = 3_600_000;
const DAY = 86_400_000;

const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[A-Z0-9]{4,20}$/;
const norm = (c: unknown): string => String(c ?? '').toUpperCase().replace(/[\s-]/g, '');

const view = (r: Record<string, unknown>): PromoCode => ({ code: String(r.code), days: Number(r.days), voiceMin: Number(r.voice_min), maxUses: r.max_uses === null ? null : Number(r.max_uses), used: Number(r.used), expiresAt: r.expires_at === null ? null : Number(r.expires_at), active: Number(r.active) === 1, note: String(r.note ?? ''), createdAt: Number(r.created_at), percent: Number(r.percent ?? 0), claimHours: Number(r.claim_hours ?? 24), plan: (r.plan as PlanId | null) ?? null, source: (r.source as string | null) ?? null, batchId: (r.batch_id as string | null) ?? null });

export function listCodes(db: DatabaseSync): PromoCode[] {
  return (db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC LIMIT 200').all() as Record<string, unknown>[]).map(view);
}

export function createCode(db: DatabaseSync, b: Record<string, unknown>, now = Date.now()): PromoCode {
  const percent = b.percent === undefined || b.percent === null || b.percent === '' ? 0 : Number(b.percent);
  if (!Number.isInteger(percent) || percent < 0 || percent > 99) throw new ApiError(400, 'Chegirma 1–99 foiz bo‘lsin');
  const claimHours = b.claimHours === undefined || b.claimHours === null || b.claimHours === '' ? 24 : Number(b.claimHours);
  if (!Number.isInteger(claimHours) || claimHours < 1 || claimHours > 720) throw new ApiError(400, 'To‘lash muddati 1–720 soat');
  const days = percent > 0 ? 0 : Number(b.days), voiceMin = percent > 0 || b.voiceMin === undefined || b.voiceMin === '' ? 0 : Number(b.voiceMin);
  if (percent === 0 && (!Number.isInteger(days) || days < 1 || days > 365)) throw new ApiError(400, 'Kunlar 1–365 oralig‘ida bo‘lsin');
  if (!Number.isInteger(voiceMin) || voiceMin < 0 || voiceMin > 600) throw new ApiError(400, 'Ovozli suhbat 0–600 daqiqa');
  const maxUses = b.maxUses === undefined || b.maxUses === null || b.maxUses === '' ? null : Number(b.maxUses);
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 10_000_000)) throw new ApiError(400, 'Limit noto‘g‘ri');
  const hoursLeft = b.expiresInHours === undefined || b.expiresInHours === null || b.expiresInHours === '' ? null : Number(b.expiresInHours);
  if (hoursLeft !== null && (!Number.isFinite(hoursLeft) || hoursLeft <= 0 || hoursLeft > 24 * 365)) throw new ApiError(400, 'Kod muddati 1 soatdan 1 yilgacha');
  const expiresAt = hoursLeft !== null ? now + Math.round(hoursLeft * HOUR) : b.expiresAt === undefined || b.expiresAt === null || b.expiresAt === '' ? null : Number(b.expiresAt);
  if (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= now)) throw new ApiError(400, 'Muddat kelajakda bo‘lsin');
  // Tarif kodi (Davra hamkorligi): kod ishlatilganda shu tarif (Starter=general, Premium=all, VIP=premium) `days` kunga to'liq ochiladi.
  const plan = b.plan === undefined || b.plan === null || b.plan === '' ? null : String(b.plan);
  if (plan !== null && !SALE_PLANS.some((x) => x.id === plan && !x.legacy)) throw new ApiError(400, 'Noma’lum tarif');
  if (plan !== null && percent > 0) throw new ApiError(400, 'Tarif kodi chegirma bo‘la olmaydi');
  const source = b.source === undefined || b.source === null || b.source === '' ? null : String(b.source).slice(0, 20);
  const batchId = b.batchId === undefined || b.batchId === null || b.batchId === '' ? null : String(b.batchId).slice(0, 64);
  let code = norm(b.code);
  if (code) { if (!CODE_RE.test(code)) throw new ApiError(400, 'Kod 4–20 ta lotin harf yoki raqam'); }
  else code = [...randomBytes(8)].map((x) => ALPH[x % ALPH.length]).join('');
  if (db.prepare('SELECT 1 FROM promo_codes WHERE code = ?').get(code)) throw new ApiError(409, 'Bu kod allaqachon bor');
  db.prepare('INSERT INTO promo_codes (code, days, voice_min, max_uses, expires_at, note, created_at, percent, claim_hours, plan, source, batch_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(code, days, voiceMin, maxUses, expiresAt, String(b.note ?? '').slice(0, 120), now, percent, claimHours, plan, source, batchId);
  return view(db.prepare('SELECT * FROM promo_codes WHERE code = ?').get(code) as Record<string, unknown>);
}

export function setCodeActive(db: DatabaseSync, code: string, active: boolean): void {
  if (Number(db.prepare('UPDATE promo_codes SET active = ? WHERE code = ?').run(active ? 1 : 0, norm(code)).changes) === 0) throw new ApiError(404, 'Kod topilmadi');
}

/** Foydalanuvchi kodni kiritadi. Noto'g'ri/o'chirilgan/muddati o'tgan — bir xil xabar (kodlarni topib bo'lmasin). */
export function redeemCode(db: DatabaseSync, playerId: number, raw: unknown, now = Date.now()): { kind: 'days' | 'discount'; days: number; voiceMin: number; until: number; percent: number; plan?: PlanId } {
  const code = norm(raw);
  if (!CODE_RE.test(code)) throw new ApiError(404, 'Promo kod topilmadi yoki muddati tugagan.');
  return tx(db, () => {
    const r = db.prepare('SELECT * FROM promo_codes WHERE code = ?').get(code) as Record<string, unknown> | undefined;
    const c = r ? view(r) : null;
    if (!c || !c.active || (c.expiresAt !== null && now >= c.expiresAt)) throw new ApiError(404, 'Promo kod topilmadi yoki muddati tugagan.');
    if (db.prepare('SELECT 1 FROM promo_redeems WHERE code = ? AND player_id = ?').get(code, playerId)) throw new ApiError(409, 'Bu promo kod allaqachon ishlatilgan.');
    if (c.maxUses !== null && c.used >= c.maxUses) throw new ApiError(409, 'Promo kod limiti tugadi.');
    db.prepare('INSERT INTO promo_redeems (code, player_id, at) VALUES (?, ?, ?)').run(code, playerId, now);
    db.prepare('UPDATE promo_codes SET used = used + 1 WHERE code = ?').run(code);
    if (c.percent > 0) { // chegirma kodi: bepul kun bermaydi — to'lovda narx kamayadi
      const until = now + c.claimHours * HOUR;
      db.prepare('INSERT INTO promo_claims (code, player_id, percent, until, created_at) VALUES (?, ?, ?, ?, ?)').run(code, playerId, c.percent, until, now);
      return { kind: 'discount' as const, days: 0, voiceMin: 0, until, percent: c.percent };
    }
    if (c.plan) { // tarif kodi: to'lagandagi kabi shu tarifning hamma bo'limlari; ovoz/AI chegaralari tarifniki (planMonthSeconds va h.k.)
      const tracks = SALE_PLANS.find((x) => x.id === c.plan)!.tracks;
      const until = Math.max(...tracks.map((t) => extend(db, playerId, t, c.days, now)));
      db.prepare('INSERT INTO promo_plan_grants (code, player_id, plan, days, at) VALUES (?, ?, ?, ?, ?)').run(code, playerId, c.plan, c.days, now);
      for (const h of redeemHooks) h({ code, playerId, source: c.source, batchId: c.batchId, plan: c.plan, now });
      return { kind: 'days' as const, days: c.days, voiceMin: 0, until, percent: 0, plan: c.plan };
    }
    return { kind: 'days' as const, days: c.days, voiceMin: c.voiceMin, until: grantFree(db, playerId, c.days, c.voiceMin, 'promo', now), percent: 0 };
  });
}


/** Obunani `days` kunga uzaytiradi (payments.extend bilan bir xil; import tsikli bo'lmasligi uchun shu yerda). */
function extend(db: DatabaseSync, playerId: number, track: string, days: number, now: number): number {
  const cur = db.prepare('SELECT until FROM subscriptions WHERE player_id = ? AND track = ?').get(playerId, track) as { until: number } | undefined;
  const until = Math.max(now, cur?.until ?? 0) + days * DAY;
  db.prepare('INSERT INTO subscriptions (player_id, track, until) VALUES (?, ?, ?) ON CONFLICT(player_id, track) DO UPDATE SET until = excluded.until').run(playerId, track, until);
  return until;
}

/** Kod ishlatilgandan keyin chaqiriladi (tranzaksiya ichida): hamkor webhooki navbatga qo'yish uchun. */
export interface RedeemEvent { code: string; playerId: number; source: string | null; batchId: string | null; plan: PlanId; now: number }
const redeemHooks: ((e: RedeemEvent) => void)[] = [];
export const onPlanCodeRedeemed = (h: (e: RedeemEvent) => void): void => { redeemHooks.push(h); };

/** O'quvchining amaldagi chegirmasi (eng kattasi): ishlatilmagan, muddati o'tmagan, ochiq to'lovga band qilinmagan. */
export function activeDiscount(db: DatabaseSync, playerId: number, now = Date.now(), plan?: string): Discount | null {
  // plan berilsa — faqat shu tarifga yaraydigan chegirma (plan IS NULL — istalgan tarif); berilmasa — eng kattasi (narx sahifasi uchun)
  const r = db.prepare(`SELECT code, percent, until, plan FROM promo_claims WHERE player_id = ? AND used_at IS NULL AND until > ?
    AND (payment_id IS NULL OR payment_id IN (SELECT id FROM payments WHERE status IN ('failed', 'cancelled', 'expired')))
    AND (? IS NULL OR plan IS NULL OR plan = ?)
    ORDER BY percent DESC, until DESC LIMIT 1`).get(playerId, now, plan ?? null, plan ?? null) as { code: string; percent: number; until: number; plan: string | null } | undefined;
  return r ? { code: r.code, percent: r.percent, until: r.until, plan: r.plan ?? null } : null;
}

/** Mukofot sifatida bir martalik shaxsiy chegirma (kod kiritmasdan): faqat `plan` tarifiga, `hours` soat ichida. Chaqiruvchi tranzaksiyani boshqaradi. */
export function grantPlanDiscount(db: DatabaseSync, playerId: number, o: { percent: number; hours: number; plan: string; note: string; source: string }, now = Date.now()): Discount {
  const c = createCode(db, { percent: o.percent, claimHours: o.hours, maxUses: 1, note: o.note, source: o.source }, now);
  const until = now + o.hours * HOUR;
  db.prepare('INSERT INTO promo_redeems (code, player_id, at) VALUES (?, ?, ?)').run(c.code, playerId, now);
  db.prepare('UPDATE promo_codes SET used = used + 1 WHERE code = ?').run(c.code);
  db.prepare('INSERT INTO promo_claims (code, player_id, percent, until, created_at, plan) VALUES (?, ?, ?, ?, ?, ?)').run(c.code, playerId, o.percent, until, now, o.plan);
  return { code: c.code, percent: o.percent, until, plan: o.plan };
}

/** Chegirmani ochiq to'lovga band qiladi (boshqa to'lov bir xil chegirmani ishlata olmasin). */
export function reserveDiscount(db: DatabaseSync, d: Discount, playerId: number, paymentId: string): void {
  db.prepare('UPDATE promo_claims SET payment_id = ? WHERE code = ? AND player_id = ? AND used_at IS NULL').run(paymentId, d.code, playerId);
}

/** To'lov yetkazilganda: chegirma ishlatilgan deb belgilanadi (qayta ishlatib bo'lmaydi). */
export function consumeDiscount(db: DatabaseSync, playerId: number, promoCode: string | null, now = Date.now()): void {
  if (promoCode) db.prepare('UPDATE promo_claims SET used_at = ? WHERE code = ? AND player_id = ? AND used_at IS NULL').run(now, promoCode, playerId);
}

export { discountedPrice };
