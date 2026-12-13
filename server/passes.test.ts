import assert from 'node:assert/strict';
import { ApiError, byToken, createDb, join } from './db';
import type { Created, HamyonApi } from './hamyon';
import { applyResult, createPayment, entitlements } from './payments';
import { addCall, voiceLeft } from './callMinutes';
import { activePasses, getPromo, isPassOnly, passVoice, promoOpen, publicPromo, setPromo } from './passes';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);
let n = 0;
const api: HamyonApi = {
  async create(_o: string, amount: number, busy?: Set<number>) { let a = amount; while (busy?.has(a)) a++; return { payment_id: `H${++n}`, card: '8600111122223333', amount: a, expire_at: Math.floor(T0 / 1000) + 300 } satisfies Created; },
  async status() { return { status: 'pending', amount: 0, shop_id: '1' }; },
  async cancel() { /* */ },
} as unknown as HamyonApi;

// ---- Sozlama: standart narxlar va daqiqalar ----
const ON = { PASS_SALES_ENABLED: '1' } as NodeJS.ProcessEnv;
assert.deepEqual(activePasses({}).map((p) => p.kind), [], 'passlar standart holatda o‘chiq');
assert.deepEqual(activePasses(ON).map((p) => [p.kind, p.price, p.voiceMin, p.days]), [['day', 9900, 6, 1], ['week', 29900, 20, 7]]);
assert.deepEqual(activePasses({ ...ON, PASS_DAY_PRICE: '0' }).map((p) => p.kind), ['week'], 'narx 0 — o‘chiq');

const db = createDb(':memory:');
const u0 = join(db, 'Ali', T0);
const u = { ...u0, id: byToken(db, u0.token).id };

// ---- Kun pass: summa serverdan, bo'limlar ochiladi, ovoz daqiqasi cheklangan ----
const pay = await createPayment(db, api, u.token, 'pass_day', 999, T0, ON);
assert.equal(pay.amount, 9900, 'mijoz yuborgan kun soni va summa e’tiborsiz');
assert.equal(pay.days, 1);
assert.equal(applyResult(db, pay.id, 'paid', { paidAmount: pay.pay_amount ?? pay.amount }, T0 + 1000), 'delivered');
assert.equal(applyResult(db, pay.id, 'paid', { paidAmount: pay.pay_amount ?? pay.amount }, T0 + 2000), 'already', 'ikki marta berilmaydi');
const ent = entitlements(db, u.token, T0 + 5000);
assert.equal(ent.plan, 'general');
assert.ok(ent.subs.grammar! > T0 + 5000 && ent.subs.grammar! <= T0 + DAY + 1000, 'bir kunlik');
assert.equal(isPassOnly(db, u.id, T0 + 5000), true);
assert.equal(voiceLeft(db, u.id, 'general', T0 + 5000), 360, '6 daqiqa');
addCall(db, u.id, 240, T0 + 6000);
assert.equal(voiceLeft(db, u.id, 'general', T0 + 7000), 120, 'sarflangani ayriladi');
assert.deepEqual(passVoice(db, u.id, T0 + 7000), { total: 360, left: 120 });
addCall(db, u.id, 9999, T0 + 8000);
assert.equal(voiceLeft(db, u.id, 'general', T0 + 9000), 0, 'daqiqa tugadi, manfiy emas');
assert.equal(voiceLeft(db, u.id, 'general', T0 + DAY + 10), 0, 'pass tugagach — passda daqiqa yo‘q');

// ---- Faol pass/obuna bor bo'lsa, yana sotilmaydi ----
await assert.rejects(createPayment(db, api, u.token, 'pass_week', 7, T0 + 100, ON), (e: ApiError) => e.status === 409);

// ---- Pass tugagach: hafta pass, 7 kun, 20 daqiqa ----
const T1 = T0 + 3 * DAY;
const w = await createPayment(db, api, u.token, 'pass_week', 7, T1, ON);
assert.equal(w.amount, 29900);
applyResult(db, w.id, 'paid', { paidAmount: w.pay_amount ?? w.amount }, T1 + 10);
assert.equal(voiceLeft(db, u.id, 'general', T1 + 20), 1200);
assert.equal(entitlements(db, u.token, T1 + 6 * DAY).plan, 'general');
assert.equal(entitlements(db, u.token, T1 + 8 * DAY).plan, null, '7 kundan keyin yopiladi');

// ---- O'chirilgan pass sotilmaydi; oylik obunada ovoz oylik hisobdan ----
await assert.rejects(createPayment(db, api, join(db, 'Vali', T0).token, 'pass_day', 1, T0, { ...ON, PASS_DAY_PRICE: '0' }), (e: ApiError) => e.status === 400);
await assert.rejects(createPayment(db, api, join(db, 'Zebo', T0).token, 'pass_week', 7, T0, {}), (e: ApiError) => e.status === 400, 'admin sotuvni o‘chirgan bo‘lsa eski narx bilan ham to‘lov ochilmaydi');
const m0 = join(db, 'Lola', T0);
const m = { ...m0, id: byToken(db, m0.token).id };
const mp = await createPayment(db, api, m.token, 'general', 30, T0, {});
applyResult(db, mp.id, 'paid', { paidAmount: mp.pay_amount ?? mp.amount }, T0 + 10);
assert.equal(isPassOnly(db, m.id, T0 + 20), false);
assert.equal(voiceLeft(db, m.id, 'general', T0 + 20), 1800, 'General oylik: 30 daqiqa');
// ---- Aksiya oynasi: boshlanish/tugash; oyna tashqarisida sotilmaydi ----
const dbp = createDb(':memory:'); const pu = join(dbp, 'Promo User', T0);
assert.deepEqual(getPromo(dbp), { startsAt: null, endsAt: null });
assert.equal(promoOpen(dbp, T0), false, 'pass sotuvlari standart holatda o‘chiq');
setPromo(dbp, T0 + DAY, T0 + 3 * DAY);
// Standart (PASS_ALWAYS_ON=1): oyna e'tiborga olinmaydi — kun/hafta ruxsat doim sotuvda; mijozga sana ham yuborilmaydi
assert.equal(promoOpen(dbp, T0 + 9 * DAY, ON), true, 'doim yoqiq');
assert.deepEqual(publicPromo(dbp, ON), { startsAt: null, endsAt: null });
// PASS_ALWAYS_ON=0: faqat aksiya oynasida
const win = { PASS_SALES_ENABLED: '1', PASS_ALWAYS_ON: '0' } as NodeJS.ProcessEnv;
assert.equal(promoOpen(dbp, T0, win), false, 'hali boshlanmagan');
assert.equal(promoOpen(dbp, T0 + 2 * DAY, win), true);
assert.equal(promoOpen(dbp, T0 + 3 * DAY, win), false, 'tugagan');
assert.deepEqual(publicPromo(dbp, win), getPromo(dbp));
assert.equal(promoOpen(createDb(':memory:'), T0, win), false, 'doimiy rejim o‘chiq va sana belgilanmagan bo‘lsa aksiya o‘chiq');
await assert.rejects(createPayment(dbp, api, pu.token, 'pass_day', 1, T0, win), (e: ApiError) => e.status === 400, 'oynadan oldin sotilmaydi');
const okp = await createPayment(dbp, api, pu.token, 'pass_day', 1, T0 + 2 * DAY, win);
assert.equal(okp.amount, 9900, 'oyna ichida sotiladi');
assert.throws(() => setPromo(dbp, T0 + 5 * DAY, T0 + DAY), (e: ApiError) => e.status === 400, 'tugash boshlanishdan keyin');
assert.throws(() => setPromo(dbp, 'abc', null), (e: ApiError) => e.status === 400);
assert.deepEqual(setPromo(dbp, null, null), { startsAt: null, endsAt: null }, 'tozalash');
console.log('passes.test: OK');
