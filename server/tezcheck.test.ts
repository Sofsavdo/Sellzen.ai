import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createDb, join } from './db';
import { HamyonError, type Created, type HamyonApi, type HamyonStatus } from './hamyon';
import { applyResult, cancelPayment, createPayment, entitlements, settleFromProvider, statusFor, type PaymentRow } from './payments';
import { TZ_PREFIX, billOutcome, ensureTezTables, firstDelivery, isTez, requestSignature, tezConfigFromEnv, tezcheckApi, verifyWebhook, checkWebhook, webhookAction, withTezcheck } from './tezcheck';

const T0 = Date.UTC(2026, 11, 18, 10);
const ENV = { PLAN_PRICE_GENERAL: '79000' };

// ---- Sozlama ----
assert.equal(tezConfigFromEnv({}), null, 'kalit yo‘q — o‘chiq');
{
  const c = tezConfigFromEnv({ TEZCHECK_API_KEY: ' k ', TEZCHECK_PROVIDERS: 'click, payme,,', TEZCHECK_WINDOW_MIN: '5' })!;
  assert.equal(c.apiKey, 'k');
  assert.deepEqual(c.providers, ['click', 'payme']);
  assert.equal(c.windowMs, 60 * 60_000, 'noto‘g‘ri oyna (10 daqiqadan kam) — standart 60');
  assert.equal(c.baseUrl, 'https://api.tezcheck.uz/api/merchant/v1');
  assert.equal(c.allowTest, false);
  assert.equal(tezConfigFromEnv({ TEZCHECK_API_KEY: 'k', PUBLIC_URL: 'https://sellzen.uz/' })!.returnUrl, 'https://sellzen.uz/', 'to‘lovdan keyin saytga qaytadi');
  assert.equal(tezConfigFromEnv({ TEZCHECK_API_KEY: 'k', PUBLIC_URL: 'http://x.uz' })!.returnUrl, '', 'faqat https');
  assert.equal(tezConfigFromEnv({ TEZCHECK_API_KEY: 'k', PUBLIC_URL: 'https://sellzen.uz', TEZCHECK_RETURN_URL: 'https://a.uz/r' })!.returnUrl, 'https://a.uz/r');
  assert.equal(c.webhookSecret, '');
}

// ---- Webhook imzosi ----
{
  const secret = 'whsec_test';
  const raw = Buffer.from('{"id":"evt_1","type":"payment.succeeded"}');
  const ts = String(Math.floor(T0 / 1000));
  const sig = createHmac('sha256', secret).update(`${ts}.dlv_1.${raw.toString()}`).digest('hex');
  assert.equal(verifyWebhook(secret, { timestamp: ts, delivery: 'dlv_1', signature: `v1=${sig}` }, raw, T0), true);
  assert.equal(verifyWebhook(secret, { timestamp: ts, delivery: 'dlv_1', signature: `v1=deadbeef, v1=${sig}` }, raw, T0), true, 'kalit almashayotganda ikkinchi qiymat mos kelsa yetarli');
  assert.equal(verifyWebhook(secret, { timestamp: ts, delivery: 'dlv_2', signature: `v1=${sig}` }, raw, T0), false, 'boshqa delivery');
  assert.equal(verifyWebhook(secret, { timestamp: ts, delivery: 'dlv_1', signature: `v1=${sig}` }, Buffer.from(raw.toString().replace('succeeded', 'failed')), T0), false, 'tana o‘zgartirilgan');
  assert.equal(verifyWebhook(secret, { timestamp: ts, delivery: 'dlv_1', signature: `v1=${sig}` }, raw, T0 + 301_000), false, '300 soniyadan eski');
  assert.equal(verifyWebhook('', { timestamp: ts, delivery: 'dlv_1', signature: `v1=${sig}` }, raw, T0), false, 'kalit yo‘q — rad');
  assert.equal(verifyWebhook(secret, { timestamp: ts, delivery: 'dlv_1', signature: sig }, raw, T0), false, 'v1= belgisiz');
  assert.equal(checkWebhook(secret, { timestamp: ts, delivery: 'dlv_1', signature: `v1=${sig}` }, raw, T0 + 301_000), 'stale', 'eski — 400');
  assert.equal(checkWebhook(secret, { timestamp: '1e9', delivery: 'dlv_1', signature: `v1=${sig}` }, raw, T0), 'stale', 'faqat raqam');
  assert.equal(checkWebhook(secret, { timestamp: ts, delivery: 'dlv_1', signature: 'v1=00' }, raw, T0), 'signature', 'imzo xato — 401');
  assert.equal(checkWebhook(secret, { timestamp: ts, delivery: 'dlv_1', signature: `v1=${sig.toUpperCase()}` }, raw, T0), 'ok');
  assert.equal(webhookAction({ type: 'webhook.test' }, false), 'ignore', '«Tekshirish» tugmasi');
  assert.equal(webhookAction({ type: 'payment.succeeded', data: { environment: 'test' } }, false), 'test', 'sinov to‘lovi tarif yoqmaydi');
  assert.equal(webhookAction({ type: 'payment.succeeded', data: { environment: 'test' } }, true), 'settle');
  assert.equal(webhookAction({ type: 'payment.succeeded', data: { environment: 'live' } }, false), 'settle');
  assert.equal(webhookAction({ type: 'payment.expired', data: {} }, false), 'settle');
}

// ---- Hisob holati → bizning holat ----
assert.deepEqual(billOutcome({ paid: true, livemode: true, amount_minor: 7_900_000 }, false), { status: 'paid', amount: 79_000 });
assert.equal(billOutcome({ paid: true, livemode: false, amount_minor: 7_900_000 }, false).status, 'test', 'sinov to‘lovi obunani yoqmaydi');
assert.equal(billOutcome({ paid: true, livemode: false, amount_minor: 7_900_000 }, true).status, 'paid', 'TEZCHECK_ALLOW_TEST=1 bilan yoqadi');
assert.equal(billOutcome({ paid: false, state: 'expired' }, false).status, 'cancel');
assert.equal(billOutcome({ paid: false, state: 'revoked' }, false).status, 'cancel');
assert.equal(billOutcome({ paid: false, state: 'active' }, false).status, 'pending');
assert.equal(billOutcome({ state: 'active', paid: 'true' }, false).status, 'pending', 'faqat haqiqiy true');

// ---- TezCheck mijozi (soxta fetch) ----
{
  const seen: { url: string; init: RequestInit }[] = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    if (url.endsWith('/bills')) return new Response(JSON.stringify({ data: { bill: { id: 'bil_9', amount_minor: 7_900_000, state: 'active', available_until: new Date(T0 + 7 * 86_400_000).toISOString() }, payment_url: 'https://pay.tezcheck.uz/b/xyz' } }), { status: 201 });
    if (url.endsWith('/bills/bil_9')) return new Response(JSON.stringify({ data: { bill: { id: 'bil_9', amount_minor: 7_900_000, paid: true, livemode: true } } }));
    if (url.endsWith('/bills/bil_9/cancel')) return new Response(JSON.stringify({ error: { code: 'resource.state_invalid' } }), { status: 409 });
    return new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;
  const c = { ...tezConfigFromEnv({ TEZCHECK_API_KEY: 'key1', TEZCHECK_CASH_DESK: 'cdk_1', TEZCHECK_RETURN_URL: 'https://sellzen.uz/', TEZCHECK_PROVIDERS: 'click' })!, fetchImpl: fakeFetch };
  const api = tezcheckApi(c);
  const r = await api.create('abcdef0123456789abcdef01', 79_000);
  assert.equal(r.payment_id, 'tz_bil_9');
  assert.equal(r.pay_url, 'https://pay.tezcheck.uz/b/xyz');
  assert.equal(r.card, '');
  assert.ok(r.expire_at <= Math.floor((Date.now() + 60 * 60_000) / 1000) + 1, 'oyna 60 daqiqadan oshmaydi');
  const h = seen[0]!.init.headers as Record<string, string>;
  assert.equal(h.authorization, 'Bearer key1');
  assert.equal(h['x-cash-desk-code'], 'cdk_1');
  assert.equal(h['idempotency-key'], 'sellzen-abcdef0123456789abcdef01', 'qayta urinish ikkinchi hisob ochmaydi');
  const body = JSON.parse(String(seen[0]!.init.body)) as Record<string, unknown>;
  assert.equal(body.amount_minor, 7_900_000, 'summa tiyinda');
  assert.equal(body.external_reference, 'abcdef0123456789abcdef01');
  assert.equal(body.return_url, 'https://sellzen.uz/');
  assert.deepEqual(body.allowed_provider_codes, ['click']);
  assert.equal('currency' in body, false);
  assert.deepEqual(await api.status('tz_bil_9'), { status: 'paid', amount: 79_000 });
  await assert.rejects(api.cancel('tz_bil_9'), (e: Error) => e instanceof HamyonError && /409/.test(e.message));
  await assert.rejects(api.status('own_1'), HamyonError, 'boshqa provayder id’si TezCheck’ka yuborilmaydi');
  // Javobdagi summa boshqacha bo'lsa — to'lov ochilmaydi
  const bad = tezcheckApi({ ...c, fetchImpl: (async () => new Response(JSON.stringify({ data: { bill: { id: 'b2', amount_minor: 100_000 }, payment_url: 'https://pay.tezcheck.uz/b/2' } }))) as unknown as typeof fetch });
  await assert.rejects(bad.create('ffffffffffffffffffffffff', 79_000), /amount differs/);
  // Imzolangan so'rov
  const signed = tezcheckApi({ ...c, sign: true });
  seen.length = 0;
  await signed.status('tz_bil_9');
  const sh = seen[0]!.init.headers as Record<string, string>;
  const ts = Number(sh['x-tezcheck-timestamp']);
  assert.equal(sh['x-tezcheck-signature'], `v1=${requestSignature('key1', ts, 'POST', '/api/merchant/v1/bills/bil_9', '')}`);
}

// ---- To'lov oqimi: karta va TezCheck yonma-yon ----
function fakeCard(): HamyonApi {
  let n = 0;
  return {
    async create(_o, amount, busy) { let a = amount; while (busy?.has(a)) a++; return { payment_id: `H${++n}`, card: '8600111122223333', amount: a, expire_at: Math.floor(T0 / 1000) + 1800 } satisfies Created; },
    async status() { return { status: 'pending', amount: 0 }; },
    async cancel() { /* */ },
  };
}
function fakeTez(state: { st: HamyonStatus; cancelErr?: boolean }) {
  let n = 0; const calls = { create: 0, cancel: 0 };
  const api: HamyonApi = {
    async create(_o, amount) { calls.create++; return { payment_id: `${TZ_PREFIX}b${++n}`, card: '', amount, expire_at: Math.floor(T0 / 1000) + 3600, pay_url: `https://pay.tezcheck.uz/b/${n}` } satisfies Created; },
    async status() { return state.st; },
    async cancel() { calls.cancel++; if (state.cancelErr) throw new HamyonError('tezcheck 409 resource.state_invalid'); },
  };
  return { api, calls };
}
const db = createDb(':memory:');
ensureTezTables(db);
ensureTezTables(db); // ikkinchi chaqiruv xavfsiz
const a = join(db, 'Ali', T0), b = join(db, 'Vali', T0);
const card = fakeCard();
const tzState: { st: HamyonStatus; cancelErr?: boolean } = { st: { status: 'pending', amount: 0 } };
const tz = fakeTez(tzState);
const all = withTezcheck(card, tz.api);
const rowOf = (id: string): PaymentRow => db.prepare('SELECT * FROM payments WHERE id = ?').get(id) as unknown as PaymentRow;

const t1 = await createPayment(db, tz.api, a.token, 'general', 30, T0, ENV, 'tez');
assert.equal(t1.method, 'tez');
assert.equal(t1.card, null, 'TezCheck to‘lovida karta raqami ko‘rsatilmaydi');
assert.equal(t1.pay_url, 'https://pay.tezcheck.uz/b/1');
assert.equal(t1.pay_amount, 79_000);
// Qayta bosish — o'sha hisob qaytadi, yangisi ochilmaydi
const t1b = await createPayment(db, tz.api, a.token, 'general', 30, T0 + 5000, ENV, 'tez');
assert.equal(t1b.id, t1.id); assert.equal(tz.calls.create, 1);
// Karta usuliga o'tilsa — TezCheck hisobi qaytarilmaydi, yangi karta to'lovi ochiladi
const c1 = await createPayment(db, card, a.token, 'general', 30, T0 + 6000, ENV, 'card');
assert.notEqual(c1.id, t1.id); assert.equal(c1.method, 'card'); assert.equal(c1.card, '8600111122223333'); assert.equal(c1.pay_url, null);
assert.equal(c1.pay_amount, 79_000, 'TezCheck to‘lovi karta summasini band qilmaydi (1 so‘m qo‘shilmaydi)');
// Boshqa o'quvchining karta to'lovi: shu summa band (ochiq karta to'lovi bor) — 1 so'm qo'shiladi
const c2 = await createPayment(db, card, b.token, 'general', 30, T0 + 7000, ENV, 'card');
assert.equal(c2.pay_amount, 79_001);
// Holat so'rovi TezCheck'ka yo'naladi; to'lanmagan — ochiq
assert.equal((await statusFor(db, all, '', a.token, t1.id, T0 + 20_000)).status, 'pending');
// Sinov to'lovi obunani yoqmaydi
tzState.st = { status: 'test', amount: 79_000 };
assert.equal((await statusFor(db, all, '', a.token, t1.id, T0 + 40_000)).status, 'pending');
assert.equal(entitlements(db, a.token, T0 + 40_000).subs.grammar, null);
// Odam oynani yopib bekor qildi, lekin TezCheck sahifasida to'lab bo'lgan (bekor qilish 409) — webhook kelgach obuna yoqiladi
tzState.cancelErr = true;
assert.equal((await cancelPayment(db, all, a.token, t1.id, T0 + 60_000, 'later')).status, 'cancelled');
assert.equal(tz.calls.cancel, 1);
tzState.st = { status: 'paid', amount: 79_000 };
const row = rowOf(t1.id);
assert.equal(isTez(row.hamyon_payment_id), true);
assert.equal(await settleFromProvider(db, tz.api, row, T0 + 90_000), 'paid');
assert.equal((db.prepare('SELECT status FROM payments WHERE id = ?').get(t1.id) as { status: string }).status, 'success');
assert.ok(entitlements(db, a.token, T0 + 90_000).subs.grammar, 'obuna yoqildi');
// Takror webhook — obuna ikki marta uzaytirilmaydi
const until = entitlements(db, a.token, T0 + 90_000).subs.grammar;
assert.equal(await settleFromProvider(db, tz.api, rowOf(t1.id), T0 + 95_000), null, 'yakunlangan to‘lov qayta so‘ralmaydi');
assert.equal(applyResult(db, t1.id, 'paid', { paidAmount: 79_000 }, T0 + 96_000), 'already');
assert.equal(entitlements(db, a.token, T0 + 96_000).subs.grammar, until);
// Summa boshqacha bo'lsa yetkazilmaydi
const t2 = await createPayment(db, tz.api, b.token, 'all', 30, T0 + 100_000, ENV, 'tez');
tzState.st = { status: 'paid', amount: 1000 };
await settleFromProvider(db, tz.api, rowOf(t2.id), T0 + 110_000);
assert.notEqual((db.prepare('SELECT status FROM payments WHERE id = ?').get(t2.id) as { status: string }).status, 'success', 'summa mos kelmasa obuna yoqilmaydi');

// ---- Webhook takrori ----
assert.equal(firstDelivery(db, 'evt_1', T0), true);
assert.equal(firstDelivery(db, 'evt_1', T0 + 1000), false);
assert.equal(firstDelivery(db, 'evt_2', T0 + 1000), true);

console.log('tezcheck: OK');
