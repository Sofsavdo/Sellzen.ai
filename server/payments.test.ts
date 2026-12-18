import assert from 'node:assert/strict';
import { ApiError, createDb, join } from './db';
import { HamyonError, hamyonApi, hamyonConfigFromEnv, hamyonSign, verifySign, type Created, type HamyonApi, type HamyonStatus } from './hamyon';
import { MAX_OPEN_PER_PLAYER, REUSE_MIN_LEFT_S, approveManually, applyResult, cancelPayment, createPayment, entitlements, extend, findByCallback, grant, markPrepared, reconcile, statusFor, markClaimed, claimedUnpaid } from './payments';
import { monthlyPrice, priceFor, tracksOf } from './pricing';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);
const cfg = { shopId: '77', shopKey: 'secret', baseUrl: 'https://h.test' };

// ---- Narx ----
// Owner tariflari (MONETIZATION_SPEC §7): 1 oy / 3 oy (−10%, mingga pastga) / 12 oy (10 × oylik)
assert.deepEqual([30, 90, 365].map((d) => priceFor('general', d, {})), [69_000, 186_000, 690_000]);
assert.deepEqual([30, 90, 365].map((d) => priceFor('exam', d, {})), [99_000, 267_000, 990_000]);
assert.deepEqual([30, 90, 365].map((d) => priceFor('all', d, {})), [129_000, 348_000, 1_290_000]);
assert.equal(priceFor('general', 30, { PLAN_PRICE_GENERAL: '59000' }), 59_000, 'narx Railway’dan almashtiriladi');
assert.equal(monthlyPrice('exam', { PLAN_PRICE_EXAM: 'abc' }), 99_000, 'noto‘g‘ri env e’tiborsiz');
assert.equal(monthlyPrice('exam', { PRICE_EXAM: '149000' }), 99_000, 'eski PRICE_* o‘zgaruvchilari yangi tariflarga ta’sir qilmaydi');
assert.throws(() => priceFor('exam', 7, {}));
assert.deepEqual(tracksOf('all'), ['exam', 'grammar', 'mocks', 'lang'], 'Premium (all): imtihon + Starter + tillar');
assert.deepEqual(tracksOf('general'), ['grammar', 'mocks', 'lang'], 'Starter: General English + tillar');
assert.deepEqual(tracksOf('grammar'), ['grammar'], 'eski to‘lov yozuvi');
assert.deepEqual(tracksOf('hack'), []);
// «Tillar» tarifi: alohida 'lang' yo‘li, oylik 79 000, admin narxi almashtiradi, grant ham ishlaydi
assert.deepEqual(tracksOf('lang'), ['lang']);
assert.deepEqual([30, 90, 365].map((d) => priceFor('lang', d, {})), [79_000, 213_000, 790_000]);
assert.equal(priceFor('lang', 30, { PLAN_PRICE_LANG: '49000' }), 49_000);

// ---- Imzo ----
assert.equal(hamyonSign(cfg, 'p1', '79000'), hamyonSign(cfg, 'p1', 79000));
const form = { shop_id: '77', payment_id: 'p1', amount: '79000', sign: hamyonSign(cfg, 'p1', '79000') };
assert.equal(verifySign({ ...cfg }, form), true);
assert.equal(verifySign({ ...cfg }, { ...form, amount: '1000' }), false, 'summa o‘zgartirilsa imzo yaroqsiz');
assert.equal(verifySign({ ...cfg }, { ...form, shop_id: '78' }), false);
assert.equal(verifySign({ ...cfg }, { ...form, sign: '' }), false);
assert.equal(hamyonConfigFromEnv({}), null);
assert.equal(hamyonConfigFromEnv({ HAMYON_SHOP_ID: '1', HAMYON_SHOP_KEY: 'k' })?.baseUrl, 'https://hamyon-api.uz');

// ---- Hamyon mijozi (soxta fetch): band summa 1 so'mdan oshiriladi ----
{
  const sent: string[] = [];
  const fakeFetch = (async (url: string, init?: { body?: URLSearchParams }) => {
    if (String(url).endsWith('/payment/create')) {
      const amt = Number(init!.body!.get('amount')); sent.push(String(amt));
      if (amt < 79_002) return new Response(JSON.stringify({ error: 'Bu summa uchun ochiq to‘lov mavjud' }), { status: 400 });
      return new Response(JSON.stringify({ payment_id: 'H1', card: '8600123412341234', amount: amt, expires_in: 300 }), { status: 200 });
    }
    if (String(url).includes('/payment/status')) return new Response(JSON.stringify({ status: 'paid', amount: 79002, shop_id: '77' }), { status: 200 });
    return new Response('{}', { status: 200 });
  }) as unknown as typeof fetch;
  const api = hamyonApi({ ...cfg, fetchImpl: fakeFetch });
  const c = await api.create('o1', 79_000);
  assert.deepEqual(sent, ['79000', '79001', '79002']); assert.equal(c.amount, 79_002); assert.equal(c.card, '8600123412341234');
  const c2 = await api.create('o2', 79_000, new Set([79_000, 79_001])); assert.equal(c2.amount, 79_002, 'ma’lum band summalar so‘ralmaydi');
  assert.equal((await api.status('H1')).status, 'paid');
  const bad = hamyonApi({ ...cfg, fetchImpl: (async () => new Response(JSON.stringify({ error: 'xato' }), { status: 400 })) as unknown as typeof fetch });
  await assert.rejects(bad.create('o', 1000), (e) => e instanceof HamyonError && e.message === 'xato');
  const down = hamyonApi({ ...cfg, fetchImpl: (async () => { throw new Error('net'); }) as unknown as typeof fetch });
  await assert.rejects(down.create('o', 1000), HamyonError);
}

// ---- To'lov oqimi (soxta Hamyon) ----
function fake(over: Partial<{ failCreate: boolean; status: HamyonStatus }> = {}) {
  const calls = { create: 0, cancel: 0 }; let n = 0;
  const api: HamyonApi = {
    async create(_o, amount, busy) { calls.create++; if (over.failCreate) throw new HamyonError('down'); let a = amount; while (busy?.has(a)) a++; return { payment_id: `H${++n}`, card: '8600111122223333', amount: a, expire_at: Math.floor(T0 / 1000) + 300 } satisfies Created; },
    async status() { return over.status ?? { status: 'pending', amount: 0, shop_id: '77' }; },
    async cancel() { calls.cancel++; },
  };
  return { api, calls };
}
const db = createDb(':memory:');
const a = join(db, 'Ali', T0), b = join(db, 'Vali', T0);
const f = fake();

const pay1 = await createPayment(db, f.api, a.token, 'general', 30, T0, { PLAN_PRICE_GENERAL: '79000' });
assert.equal(pay1.status, 'pending'); assert.equal(pay1.pay_amount, 79_000); assert.equal(pay1.card, '8600111122223333'); assert.equal(pay1.expires_in, 300);
assert.equal(entitlements(db, a.token, T0).subs.grammar, null, 'to‘lovdan oldin obuna yo‘q');
// Boshqa foydalanuvchi bir xil summa so'rasa, 1 so'm qo'shiladi
const pay2 = await createPayment(db, f.api, b.token, 'general', 30, T0, { PLAN_PRICE_GENERAL: '79000' });
assert.equal(pay2.pay_amount, 79_001);
// Boshqa odamning to'lovini ko'ra olmaydi
await assert.rejects(statusFor(db, f.api, '77', b.token, pay1.id, T0), (e: ApiError) => e.status === 404);
await assert.rejects(cancelPayment(db, f.api, b.token, pay1.id, T0), (e: ApiError) => e.status === 404);

// prepare -> complete(paid), noto'g'ri summa bilan yetkazilmaydi
markPrepared(db, pay1.id, 'H1');
assert.equal((await statusFor(db, null, '77', a.token, pay1.id, T0)).status, 'prepared');
assert.equal(applyResult(db, pay1.id, 'paid', { paidAmount: 1000 }, T0 + 1000), 'mismatch');
assert.equal(entitlements(db, a.token, T0).subs.grammar, null);
assert.equal(applyResult(db, pay1.id, 'paid', { paidAmount: 79_000 }, T0 + 2000), 'delivered');
assert.equal(entitlements(db, a.token, T0 + 3000).subs.grammar, T0 + 2000 + 30 * DAY);
// Hamyon callbackni takrorlasa, obuna ikki marta berilmaydi
assert.equal(applyResult(db, pay1.id, 'paid', { paidAmount: 79_000 }, T0 + 5000), 'already');
assert.equal(entitlements(db, a.token, T0 + 3000).subs.grammar, T0 + 2000 + 30 * DAY);
assert.equal(applyResult(db, 'nope', 'paid', {}), 'missing');
// Obuna tugamay turib yana sotib olinsa, muddat ustiga qo'shiladi
const pay3 = await createPayment(db, f.api, a.token, 'general', 90, T0 + 10_000, { PLAN_PRICE_GENERAL: '79000' });
applyResult(db, pay3.id, 'paid', { paidAmount: pay3.pay_amount! }, T0 + 20_000);
assert.equal(entitlements(db, a.token, T0 + 30_000).subs.grammar, T0 + 2000 + 30 * DAY + 90 * DAY);
// Tugagan obuna ko'rinmaydi
assert.equal(entitlements(db, a.token, T0 + 200 * DAY).subs.grammar, null);
// Boshqa yo'nalishlar mustaqil
assert.equal(entitlements(db, a.token, T0 + 30_000).subs.exam, null);

// Bekor qilish: Hamyon ham yopiladi, keyin kech kelgan to'lov baribir yetkaziladi (pul kelgan)
// Exam Preparation va «Tillar» endi sotilmaydi (Premium va Starter ichida)
await assert.rejects(createPayment(db, f.api, b.token, 'exam', 30, T0, {}), /Noma’lum tarif/);
await assert.rejects(createPayment(db, f.api, b.token, 'lang', 30, T0, {}), /Noma’lum tarif/);
const pay4 = await createPayment(db, f.api, b.token, 'all', 30, T0, {});
const c4 = await cancelPayment(db, f.api, b.token, pay4.id, T0 + 1000);
assert.equal(c4.status, 'cancelled'); assert.equal(f.calls.cancel, 1);
assert.equal(applyResult(db, pay4.id, 'paid', { paidAmount: pay4.pay_amount! }, T0 + 2000), 'delivered', 'kech kelgan to‘lov yo‘qolmaydi');
assert.ok(entitlements(db, b.token, T0 + 3000).subs.exam! > T0);
// Bekor qilish sababi (ixtiyoriy): analitikada «nega to'lamayapti» ni ko'rsatadi; noma'lum sabab e'tiborsiz
{
  const w = await createPayment(db, f.api, b.token, 'general', 30, T0 + 10_000, {});
  await cancelPayment(db, f.api, b.token, w.id, T0 + 11_000, 'trust');
  assert.equal((db.prepare('SELECT note FROM payments WHERE id = ?').get(w.id) as { note: string }).note, 'user:trust');
  const w2 = await createPayment(db, f.api, b.token, 'general', 30, T0 + 20_000, {});
  await cancelPayment(db, f.api, b.token, w2.id, T0 + 21_000, '<script>');
  assert.equal((db.prepare('SELECT note FROM payments WHERE id = ?').get(w2.id) as { note: string }).note, 'user');
}
// Cancel callback allaqachon to'langan to'lovni bekor qilmaydi
assert.equal(applyResult(db, pay4.id, 'cancel', {}), 'already');

// Shu tarifni qayta bosish (ikki marta bosish, oynani yopib qayta ochish) yangi to'lov ochmaydi: o'sha karta va summa qaytadi
const c = join(db, 'Gulnora', T0);
const cCalls = f.calls.create;
const c1 = await createPayment(db, f.api, c.token, 'general', 30, T0, {});
const c1again = await createPayment(db, f.api, c.token, 'general', 30, T0 + 400, {});
assert.equal(c1again.id, c1.id, 'o‘sha ochiq to‘lov qaytadi');
assert.equal(c1again.pay_amount, c1.pay_amount); assert.equal(c1again.card, c1.card);
assert.equal(f.calls.create, cCalls + 1, 'to‘lov xizmatiga ikkinchi marta murojaat qilinmaydi');
assert.notEqual((await createPayment(db, f.api, c.token, 'general', 90, T0 + 500, {})).id, c1.id, 'boshqa muddat — alohida to‘lov');
// Vaqti deyarli tugagan to'lov qayta ishlatilmaydi (odam pulni o'tkazishga ulgurmaydi)
const cLate = await createPayment(db, f.api, c.token, 'general', 30, T0 + (300 - REUSE_MIN_LEFT_S + 1) * 1000, {});
assert.notEqual(cLate.id, c1.id);
// Bekor qilingan to'lov ham qayta ishlatilmaydi
{
  const g = join(db, 'Gavhar', T0);
  const g1 = await createPayment(db, f.api, g.token, 'all', 30, T0, {});
  await cancelPayment(db, f.api, g.token, g1.id, T0 + 1000, 'later');
  assert.notEqual((await createPayment(db, f.api, g.token, 'all', 30, T0 + 2000, {})).id, g1.id);
}
// Cheklov: bir vaqtda ko'p ochiq to'lov (har xil tariflar) ochib bo'lmaydi
assert.equal(MAX_OPEN_PER_PLAYER, 3);
await assert.rejects(createPayment(db, f.api, c.token, 'all', 30, T0 + 600, {}), (e: ApiError) => e.status === 429);
// Noto'g'ri kirishlar
await assert.rejects(createPayment(db, f.api, c.token, 'hack', 30, T0, {}), (e: ApiError) => e.status === 400);
await assert.rejects(createPayment(db, f.api, c.token, 'general', 1, T0, {}), (e: ApiError) => e.status === 400);
await assert.rejects(createPayment(db, f.api, 'yolgon', 'general', 30, T0, {}), (e: ApiError) => e.status === 401);

// Hamyon create yiqilsa: to'lov 'failed', foydalanuvchiga tushunarli xato
const d = join(db, 'Dilnoza', T0);
await assert.rejects(createPayment(db, fake({ failCreate: true }).api, d.token, 'all', 30, T0, {}), (e: ApiError) => e.status === 502);
assert.equal((db.prepare("SELECT status FROM payments WHERE player_id = (SELECT id FROM players WHERE nickname='Dilnoza')").get() as { status: string }).status, 'failed');

// Status so'rovida Hamyondan o'qib yetkazish (callback yo'qolgan holat) va reconcile
const e1 = join(db, 'Eldor', T0);
const pe = await createPayment(db, f.api, e1.token, 'all', 30, T0, {});
const paidApi = fake({ status: { status: 'paid', amount: pe.pay_amount!, shop_id: '77' } }).api;
const sv = await statusFor(db, paidApi, '77', e1.token, pe.id, T0 + 60_000);
assert.equal(sv.status, 'success', 'callback yo‘qolsa ham status tekshiruvi yetkazadi');
assert.ok(entitlements(db, e1.token, T0 + 61_000).subs.exam);
// reconcile: har bir holat alohida bazada (bir nechta ochiq to'lov bir-biriga aralashmasin)
async function one(status: HamyonStatus, nick: string) {
  const d2 = createDb(':memory:'); const u = join(d2, nick, T0);
  const pp = await createPayment(d2, f.api, u.token, 'all', 30, T0, {});
  const settled = await reconcile(d2, fake({ status }).api, '77', T0 + 10 * 60_000);
  return { settled, sub: entitlements(d2, u.token, T0 + 11 * 60_000).subs.exam, id: pp.id, d2 };
}
const paid = await one({ status: 'paid', amount: 129_000, shop_id: '77' }, 'Farid');
assert.equal(paid.settled, 1); assert.ok(paid.sub, 'yo‘qolgan callback reconcile orqali yetkazildi');
const otherShop = await one({ status: 'paid', amount: 129_000, shop_id: '999' }, 'Hasan');
assert.equal(otherShop.settled, 0); assert.equal(otherShop.sub, null, 'boshqa do‘kon javobi e‘tiborsiz');
const wrongAmt = await one({ status: 'paid', amount: 1000, shop_id: '77' }, 'Jamol');
assert.equal(wrongAmt.sub, null, 'summa mos kelmasa yetkazilmaydi');
const expired = await one({ status: 'cancel', amount: 0, shop_id: '77' }, 'Karim');
assert.equal(expired.settled, 1); assert.equal(expired.sub, null);
assert.equal((expired.d2.prepare('SELECT status FROM payments WHERE id = ?').get(expired.id) as { status: string }).status, 'cancelled');
// Juda yangi to'lov (2 daqiqadan kam) reconcile da tekshirilmaydi
{ const d3 = createDb(':memory:'); const u = join(d3, 'Lola', T0); await createPayment(d3, f.api, u.token, 'all', 30, T0, {}); assert.equal(await reconcile(d3, fake({ status: { status: 'paid', amount: 129_000, shop_id: '77' } }).api, '77', T0 + 30_000), 0); }
const h1 = join(db, 'Hasan', T0);
const ph = await createPayment(db, f.api, h1.token, 'all', 30, T0, {});

// Callbackni topish
const ph2 = findByCallback(db, { order_id: ph.id, payment_id: 'boshqa' });
assert.ok(ph2 === undefined || ph2.id === ph.id);
assert.equal(findByCallback(db, { order_id: 'yoq' }), undefined);

// Qo'lda berish (qo'llab-quvvatlash)
const until = grant(db, 'hasan', 'mocks', 30, T0);
assert.equal(until, T0 + 30 * DAY);
assert.throws(() => grant(db, 'yoq', 'mocks', 30), (e: ApiError) => e.status === 404);
assert.throws(() => grant(db, 'hasan', 'mocks', 9999), (e: ApiError) => e.status === 400);
assert.equal(extend(db, 1, 'exam', 1, T0) > T0, true);
// ALL ACCESS bitta to'lov bilan uchala bo'limni ochadi; entitlements tarifni ko'rsatadi
{
  const d4 = createDb(':memory:'); const u = join(d4, 'Nodira', T0);
  const pa = await createPayment(d4, fake({}).api, u.token, 'all', 90, T0, {});
  assert.equal(pa.amount, 348_000); assert.equal(pa.track, 'all');
  assert.equal(applyResult(d4, pa.id, 'paid', { paidAmount: pa.pay_amount! }, T0 + 1000), 'delivered');
  const e = entitlements(d4, u.token, T0 + 2000);
  assert.deepEqual([e.subs.exam, e.subs.grammar, e.subs.mocks].map((x) => x === T0 + 1000 + 90 * DAY), [true, true, true]);
  assert.equal(e.plan, 'all');
  const v = join(d4, 'Bek', T0); grant(d4, 'Bek', 'exam', 30, T0);
  assert.equal(entitlements(d4, v.token, T0).plan, 'exam');
  grant(d4, 'Bek', 'general', 30, T0);
  assert.equal(entitlements(d4, v.token, T0).plan, 'all', 'exam + general = hammasi');
  await assert.rejects(createPayment(d4, fake({}).api, u.token, 'grammar', 30, T0, {}), (er: ApiError) => er.status === 400, 'eski bo‘limni alohida sotib bo‘lmaydi');
}
// Demo rejim: to'lov ulangan bo'lsa — hech qachon; production'da faqat PAY_DEMO=1 bilan
{
  const { demoMode } = await import('./pricing');
  assert.equal(demoMode({ NODE_ENV: 'production' }, false), false, 'kalitlar yo‘q bo‘lsa ham production’da demo yo‘q');
  assert.equal(demoMode({ NODE_ENV: 'production', PAY_DEMO: '1' }, false), true);
  assert.equal(demoMode({ PAY_DEMO: '1' }, true), false, 'to‘lov ulangan — demo yo‘q');
  assert.equal(demoMode({}, false), true, 'lokal ishlab chiqish');
  assert.equal(demoMode({ PAY_DEMO: '0' }, false), false);
}
// Atomarlik: obuna yozilmay qolsa (disk/baza xatosi), to'lov ham 'success' bo'lmaydi — qayta urinishda to'liq yetkaziladi
{
  const { applyResult: apply, callbackOutcome } = await import('./payments');
  const d = createDb(':memory:');
  const u = join(d, 'Atom', T0);
  const p = await createPayment(d, fake({}).api, u.token, 'all', 30, T0, {});
  d.exec("CREATE TRIGGER fail_sub BEFORE INSERT ON subscriptions BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  assert.throws(() => apply(d, p.id, 'paid', { paidAmount: p.pay_amount! }, T0), /disk full/);
  const st = (d.prepare('SELECT status FROM payments WHERE id = ?').get(p.id) as { status: string }).status;
  assert.equal(st, 'pending', 'obuna yozilmasa to‘lov holati o‘zgarmaydi');
  assert.equal((d.prepare('SELECT COUNT(*) AS n FROM subscriptions').get() as { n: number }).n, 0, 'yarim obuna qolmaydi');
  d.exec('DROP TRIGGER fail_sub');
  assert.equal(apply(d, p.id, 'paid', { paidAmount: p.pay_amount! }, T0), 'delivered', 'qayta urinish yetkazadi');
  assert.equal(entitlements(d, u.token, T0).plan, 'all');
  // Callback statusi: faqat aniq qiymatlar
  assert.equal(callbackOutcome('paid'), 'paid'); assert.equal(callbackOutcome(' PAID '), 'paid');
  for (const c of ['cancel', 'canceled', 'cancelled']) assert.equal(callbackOutcome(c), 'cancel');
  for (const x of ['', undefined, 'pending', 'processing', 'success?', 'error']) assert.equal(callbackOutcome(x), null, String(x));
}
// Admin qo'lda tasdiqlash: bekor qilingan to'lov ham yetkaziladi; takrorlanmaydi; noma'lum id
{
  const d9 = createDb(':memory:'); const u9j = join(d9, 'Qolda', T0);
  const w = await createPayment(d9, f.api, u9j.token, 'general', 30, T0, {});
  await cancelPayment(d9, f.api, u9j.token, w.id, T0 + 1000);
  assert.equal(approveManually(d9, w.id, T0 + 2000), 'delivered');
  assert.ok(entitlements(d9, u9j.token, T0 + 3000).subs.grammar! > T0);
  assert.equal(approveManually(d9, w.id, T0 + 4000), 'already', 'ikkinchi marta berilmaydi');
  assert.equal(approveManually(d9, 'ffffffffffffffff'), 'missing');
}
// «Men o'tkazdim» belgisi: faqat o'z to'lovi, bir marta (birinchi vaqt saqlanadi); tushmagan to'lovlar ro'yxatida ko'rinadi; diagnostikada alohida sabab
{
  const dc = createDb(':memory:'); const uc = join(dc, 'Claimer', T0); const ux = join(dc, 'Begona', T0);
  const w = await createPayment(dc, f.api, uc.token, 'general', 30, T0, {});
  assert.equal(markClaimed(dc, uc.token, w.id, T0 + 100), true);
  markClaimed(dc, uc.token, w.id, T0 + 999);
  assert.equal((dc.prepare('SELECT claimed_at FROM payments WHERE id = ?').get(w.id) as { claimed_at: number }).claimed_at, T0 + 100, 'birinchi bosish vaqti');
  assert.throws(() => markClaimed(dc, ux.token, w.id), ApiError, 'begona to‘lovni belgilab bo‘lmaydi');
  applyResult(dc, w.id, 'cancel', { reason: 'timeout' }, T0 + 400_000);
  assert.equal((claimedUnpaid(dc, T0 + 500_000) as { id: string }[]).map((x) => x.id).join(), w.id, 'to‘ladim degan, lekin tushmagan');
  const r = (dc.prepare("SELECT CASE WHEN claimed_at IS NOT NULL AND status <> 'success' THEN 'claimed:' || note ELSE note END AS reason FROM payments WHERE id = ?").get(w.id) as { reason: string }).reason;
  assert.equal(r, 'claimed:timeout');
  applyResult(dc, w.id, 'paid', {}, T0 + 700_000); // kech kelgan to'lov ham yetkaziladi
  assert.equal((claimedUnpaid(dc, T0 + 800_000) as unknown[]).length, 0, 'yetkazilgach ro‘yxatdan chiqadi');
  assert.equal(markClaimed(dc, uc.token, w.id, T0 + 900_000), false, 'yetkazilgan to‘lovga belgi qo‘yilmaydi');
  assert.equal(applyResult(dc, w.id, 'paid', {}, T0 + 950_000), 'already', 'callback takrori — ikki marta berilmaydi');
  // Belgi holatni o'zgartirmaydi va obuna bermaydi: faqat da'vo
  const w2 = await createPayment(dc, f.api, uc.token, 'general', 30, T0 + 1e6, {});
  markClaimed(dc, uc.token, w2.id, T0 + 1e6 + 10);
  const st2 = (dc.prepare('SELECT status, paid_at FROM payments WHERE id = ?').get(w2.id) as { status: string; paid_at: number | null });
  assert.ok(st2.status !== 'success' && st2.paid_at === null, 'belgi to‘lov holatini o‘zgartirmaydi');
  // Bekor qilingan + «to'ladim» → admin qo'lda tasdiqlaydi (audit izi note'da), ro'yxatdan chiqadi, takror tasdiq — 'already'
  await cancelPayment(dc, f.api, uc.token, w2.id, T0 + 1e6 + 20);
  assert.ok((claimedUnpaid(dc, T0 + 1e6 + 30) as { id: string }[]).some((x) => x.id === w2.id), 'bekor + to‘ladim — ro‘yxatda');
  assert.equal(approveManually(dc, w2.id, T0 + 1e6 + 40), 'delivered');
  assert.match(String((dc.prepare('SELECT note FROM payments WHERE id = ?').get(w2.id) as { note: string }).note), /qo‘lda tasdiqlandi/, 'qo‘lda tasdiq izi');
  assert.equal(approveManually(dc, w2.id, T0 + 1e6 + 50), 'already');
  assert.ok(!(claimedUnpaid(dc, T0 + 1e6 + 60) as { id: string }[]).some((x) => x.id === w2.id));
  // Callback kechikishi: belgi qo'yilgan, oyna tugagan (expired) — kech kelgan to'lov baribir yetkaziladi
  const w3 = await createPayment(dc, f.api, uc.token, 'general', 30, T0 + 2e6, {});
  markClaimed(dc, uc.token, w3.id, T0 + 2e6 + 10);
  dc.prepare("UPDATE payments SET status = 'expired' WHERE id = ?").run(w3.id);
  assert.equal(applyResult(dc, w3.id, 'paid', {}, T0 + 2e6 + 3_600_000), 'delivered', 'kech callback');
  // 15 kundan eski da'vo ro'yxatda ko'rinmaydi (shovqin emas)
  const w4 = await createPayment(dc, f.api, uc.token, 'general', 30, T0 + 3e6, {});
  markClaimed(dc, uc.token, w4.id, T0 + 3e6 + 10);
  assert.ok(!(claimedUnpaid(dc, T0 + 3e6 + 15 * 86_400_000) as { id: string }[]).some((x) => x.id === w4.id), '14 kundan eski');
}
console.log('payments.test: OK');
