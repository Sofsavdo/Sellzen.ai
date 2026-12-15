import assert from 'node:assert/strict';
import { ApiError, byToken, createDb, join } from './db';
import { entitlements } from './payments';
import { redeemCode } from './promo';
import { checkPartnerKey, deliverDue, ensurePartnerTables, issueBatch, partnerReconcile, partnerStats, signCode, validatePartnerCallbackUrl, isPublicWebhookAddress, wirePartnerHooks } from './partnerDavra';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 8);
const db = createDb(':memory:');
ensurePartnerTables(db); wirePartnerHooks(db);
const mk = (nick: string) => { const j = join(db, nick, T0); return { id: byToken(db, j.token).id, token: j.token }; };
const env = { DAVRA_PARTNER_KEY: 'k'.repeat(32), DAVRA_DAILY_CODE_CAP: '10' } as NodeJS.ProcessEnv;
const req = (o: Record<string, unknown> = {}) => ({ batchId: 'batch-0001', prize: 'premium', count: 3, days: 7, callbackUrl: 'https://davra.example/api/v1/webhooks/prizes/p1/redeemed', webhookSecret: 's'.repeat(24), ...o });
const status = (f: () => unknown) => { try { f(); return 0; } catch (e) { return (e as ApiError).status; } };

// ---- Partner kaliti ----
assert.equal(status(() => checkPartnerKey('k'.repeat(32), {} as NodeJS.ProcessEnv)), 503, 'kalit sozlanmagan — o‘chiq');
assert.equal(status(() => checkPartnerKey('x', env)), 401);
assert.equal(status(() => checkPartnerKey(undefined, env)), 401);
assert.equal(status(() => checkPartnerKey('k'.repeat(32), env)), 0);

// ---- Partiya: tekshiruvlar ----
assert.equal(status(() => issueBatch(db, req({ prize: 'gold' }), T0, env)), 400);
assert.equal(status(() => issueBatch(db, req({ prize: 'vip' }), T0, env)), 400, 'VIP sovg‘asi olib tashlangan');
assert.equal(status(() => issueBatch(db, req({ count: 501 }), T0, env)), 400);
assert.equal(status(() => issueBatch(db, req({ callbackUrl: 'http://x.uz/a' }), T0, env)), 400, 'faqat https');
assert.equal(status(() => validatePartnerCallbackUrl('https://localhost/hook')), 400, 'localhost rad');
assert.equal(status(() => validatePartnerCallbackUrl('https://127.0.0.1/hook')), 400, 'loopback IP rad');
assert.equal(status(() => validatePartnerCallbackUrl('https://user:pass@davra.example/hook')), 400, 'credential URL rad');
assert.equal(status(() => validatePartnerCallbackUrl('https://davra.example/hook')), 0, 'public HTTPS domain qabul');
assert.equal(isPublicWebhookAddress('8.8.8.8'), true);
assert.equal(isPublicWebhookAddress('10.0.0.1'), false);
assert.equal(isPublicWebhookAddress('127.0.0.1'), false);
assert.equal(isPublicWebhookAddress('169.254.169.254'), false);
assert.equal(isPublicWebhookAddress('::1'), false);
assert.equal(isPublicWebhookAddress('fc00::1'), false);
assert.equal(isPublicWebhookAddress('2606:4700:4700::1111'), true);
assert.equal(status(() => issueBatch(db, req({ webhookSecret: 'short' }), T0, env)), 400);
assert.equal(status(() => issueBatch(db, req({ days: 0 }), T0, env)), 400);

// ---- Partiya: yaratish va idempotentlik ----
const b = issueBatch(db, req(), T0, env);
assert.equal(b.codes.length, 3); assert.equal(b.plan, 'all', 'Premium = ichki all'); assert.equal(b.replay, false);
const again = issueBatch(db, req(), T0 + 1000, env);
assert.deepEqual(again.codes, b.codes, 'bir xil batchId — bir xil kodlar'); assert.equal(again.replay, true);
assert.equal(status(() => issueBatch(db, req({ count: 4 }), T0, env)), 409, 'batchId boshqa parametrlar bilan');

// ---- Kunlik qopqoq (10): 3 berilgan, yana 8 — rad ----
assert.equal(status(() => issueBatch(db, req({ batchId: 'batch-0002', count: 8 }), T0 + 2000, env)), 429);
assert.equal(issueBatch(db, req({ batchId: 'batch-0003', prize: 'starter', count: 7, days: 30 }), T0 + 2000, env).codes.length, 7);
assert.equal(status(() => issueBatch(db, req({ batchId: 'batch-0004', count: 1 }), T0 + 3000, env)), 429, 'qopqoq to‘ldi');
assert.equal(issueBatch(db, req({ batchId: 'batch-0004', count: 1 }), T0 + DAY + 4000, env).codes.length, 1, 'ertasi kuni yana mumkin');

// ---- G'olib kodni kiritadi: Premium 7 kun ----
const A = mk('Ali Davra');
const r = redeemCode(db, A.id, b.codes[0]!.toLowerCase(), T0 + 5000);
assert.equal(r.plan, 'all'); assert.equal(r.days, 7);
const e = entitlements(db, A.token, T0 + 6000);
assert.equal(e.plan, 'all', 'Premium bo‘limlari ochildi'); assert.ok(e.subs.exam! >= T0 + 6 * DAY && e.subs.exam! <= T0 + 8 * DAY, '7 kun');
assert.equal(entitlements(db, A.token, T0 + 8 * DAY).plan, null, '7 kundan keyin yopiladi');
// Starter kodi (30 kun): faqat Starter bo'limlari
const S = mk('Vali Davra');
const starter = issueBatch(db, req({ batchId: 'batch-0003', prize: 'starter', count: 7, days: 30 }), T0 + 9000, env).codes[0]!;
redeemCode(db, S.id, starter, T0 + 10_000);
const es = entitlements(db, S.token, T0 + 11_000);
assert.equal(es.plan, 'general'); assert.equal(es.subs.exam, null, 'Starter imtihon bo‘limini ochmaydi'); assert.ok(es.subs.lang);
// Qoidalar: bir marta, boshqa hisob ishlata olmaydi (max_uses=1), noto'g'ri kod
assert.equal(status(() => redeemCode(db, A.id, b.codes[0]!, T0 + 12_000)), 409, 'bir hisob ikki marta');
assert.equal(status(() => redeemCode(db, S.id, b.codes[0]!, T0 + 12_000)), 409, 'kod limiti: 1 ta');
// Muddati o'tgan kod (claimDays=30)
assert.equal(status(() => redeemCode(db, mk('Sardor').id, b.codes[1]!, T0 + 31 * DAY)), 404, 'kodni kiritish muddati o‘tgan');

// ---- Webhook: faqat Davra kodlari uchun, imzo bilan, qayta urinish ----
const sent: { url: string; body: string; sig: string }[] = [];
let fail = true;
const post = async (url: string, i: { body: string; signature: string }) => { sent.push({ url, body: i.body, sig: i.signature }); return fail ? 503 : 200; };
assert.equal(await deliverDue(db, post, T0 + 20_000), 0, '503 — yetkazilmadi');
assert.equal(await deliverDue(db, post, T0 + 21_000), 0, 'kutish vaqti kelmagan — qayta urinmaydi');
assert.equal(sent.length, 2, 'ikki kod ishlatilgan (Premium va Starter), birinchi urinish');
fail = false;
assert.equal(await deliverDue(db, post, T0 + 20_000 + 61_000), 2, 'kutishdan keyin ikkalasi yetkazildi');
const first = sent.find((x) => x.body === JSON.stringify({ code: b.codes[0] }))!;
assert.equal(first.sig, signCode('s'.repeat(24), b.codes[0]!), 'imzo = HMAC-SHA256(secret, code)');
assert.equal(first.url, 'https://davra.example/api/v1/webhooks/prizes/p1/redeemed');
assert.equal(await deliverDue(db, post, T0 + 10 * DAY), 0, 'yetkazilganlar qayta yuborilmaydi');

// Davra bo'lmagan oddiy promo webhook yaratmaydi
const { createCode } = await import('./promo');
const plain = createCode(db, { days: 5, plan: 'general' }, T0);
redeemCode(db, mk('Oddiy').id, plain.code, T0 + 40_000);
assert.equal((db.prepare('SELECT COUNT(*) AS n FROM partner_events').get() as { n: number }).n, 2);

const st = partnerStats(db);
assert.equal(st.pendingWebhooks, 0);
assert.ok((st.batches as { redeemed: number }[]).some((x) => x.redeemed === 1));

// ---- Davra tekshiruvi: chiqarilgan / ishlatilgan / to'lagan ----
const before = (partnerReconcile(db).batches as { batchId: string; issued: number; redeemed: number; converted: number }[]).find((x) => x.batchId === 'batch-0001')!;
assert.deepEqual([before.issued, before.redeemed, before.converted], [3, 1, 0], 'to‘lovsiz — konversiya 0');
db.prepare("INSERT INTO payments (id, player_id, track, days, amount, status, created_at, paid_at) VALUES ('pay1', ?, 'voice', 30, 100000, 'paid', ?, ?)").run(A.id, T0 + 20_000, T0 + 20_000);
const after = (partnerReconcile(db).batches as { batchId: string; converted: number }[]).find((x) => x.batchId === 'batch-0001')!;
assert.equal(after.converted, 1, 'kod ishlatgandan keyin to‘lagan — konversiya');
console.log('partnerDavra.test.ts OK');
