import assert from 'node:assert/strict';
import { ApiError, byToken, createDb, join, loginTelegram } from './db';
import { applyResult, createPayment, entitlements } from './payments';
import { HamyonError, type HamyonApi } from './hamyon';
import { activeDiscount, discountedPrice } from './promo';
import { addCall, voiceLeft } from './callMinutes';
import { createCode, listCodes, redeemCode, setCodeActive } from './promo';
import { attachReferral, maybeRewardReferral, qualifiedFriends, refCodeOf } from './referral';
import { awardXp } from './xp';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 30);
const db = createDb(':memory:');
const mk = (nick: string) => { const j = join(db, nick, T0); return { id: byToken(db, j.token).id, token: j.token }; };

// ---- Promo kod yaratish: tekshiruvlar ----
assert.throws(() => createCode(db, { days: 0 }, T0), (e: ApiError) => e.status === 400);
assert.throws(() => createCode(db, { days: 30, code: 'a b' }, T0), (e: ApiError) => e.status === 400);
assert.throws(() => createCode(db, { days: 30, expiresAt: T0 - 1 }, T0), (e: ApiError) => e.status === 400, 'muddat o‘tgan');
const auto = createCode(db, { days: 30 }, T0);
assert.match(auto.code, /^[A-Z2-9]{8}$/, 'avtomatik kod');
const c = createCode(db, { code: 'instagram-30', days: 30, maxUses: 2, expiresAt: T0 + 10 * DAY, note: 'IG aksiya' }, T0);
assert.equal(c.code, 'INSTAGRAM30', 'katta harf, defissiz');
assert.throws(() => createCode(db, { code: 'INSTAGRAM30', days: 5 }, T0), (e: ApiError) => e.status === 409, 'takror kod');

// ---- Kiritish: bepul General English, Sellzen ovozisiz ----
const A = mk('Ali Promo'), B = mk('Vali Promo'), D = mk('Lola Promo');
const a = A.id, b = B.id, d = D.id;
const r = redeemCode(db, a, ' instagram-30 ', T0 + 1000);
assert.equal(r.days, 30); assert.equal(r.voiceMin, 0);
const tokenA = A.token;
const ent = entitlements(db, tokenA, T0 + 2000);
assert.equal(ent.plan, 'general', 'bo‘limlar ochildi');
assert.ok(ent.subs.grammar! >= T0 + 29 * DAY, '30 kun');
assert.equal(voiceLeft(db, a, 'general', T0 + 2000), 0, 'ovozli daqiqa yo‘q (xarajatsiz)');
addCall(db, a, 60, T0 + 3000); assert.equal(voiceLeft(db, a, 'general', T0 + 4000), 0);
assert.equal(entitlements(db, tokenA, T0 + 31 * DAY).plan, null, '30 kundan keyin yopiladi');

// ---- Qoidalar: bir hisobga bir marta, limit, muddat, o'chirish ----
assert.throws(() => redeemCode(db, a, 'INSTAGRAM30', T0 + 5000), (e: ApiError) => e.status === 409, 'ikkinchi marta');
redeemCode(db, b, 'INSTAGRAM30', T0 + 6000);
assert.throws(() => redeemCode(db, d, 'INSTAGRAM30', T0 + 7000), (e: ApiError) => e.status === 409, 'limit tugadi (2 ta)');
assert.equal(listCodes(db).find((x) => x.code === 'INSTAGRAM30')!.used, 2);
assert.throws(() => redeemCode(db, d, 'YOQKOD123', T0), (e: ApiError) => e.status === 404, 'noma’lum kod');
const c3 = createCode(db, { code: 'SHORT7', days: 7, expiresAt: T0 + DAY }, T0);
assert.throws(() => redeemCode(db, d, c3.code, T0 + 2 * DAY), (e: ApiError) => e.status === 404, 'muddati o‘tgan');
setCodeActive(db, auto.code, false);
assert.throws(() => redeemCode(db, d, auto.code, T0), (e: ApiError) => e.status === 404, 'o‘chirilgan kod');
setCodeActive(db, auto.code, true);
assert.equal(redeemCode(db, d, auto.code, T0).days, 30);

// ---- Saytdagi taklif: faol do'stlar sanaladi, lekin obuna mukofoti bermaydi ----
const hj = join(db, 'Taklifchi', T0); const host = byToken(db, hj.token);
const code = refCodeOf(db, host.id);
const friend = (n: number, withTg: boolean) => {
  const p = withTg ? byToken(db, loginTelegram(db, 9000 + n, `Do'st ${n}`, undefined, T0).token) : byToken(db, join(db, `Mehmon ${n}`, T0).token);
  assert.equal(attachReferral(db, p.id, code), true);
  awardXp(db, p.id, `lesson-f${n}`, 'lesson', 30, T0);
  maybeRewardReferral(db, p.id, T0 + n * 1000);
  return p.id;
};
const hostToken = hj.token;
friend(1, true); friend(2, true);
assert.equal(qualifiedFriends(db, host.id), 2);
assert.equal(entitlements(db, hostToken, T0 + 10_000).plan, null, '2 ta — hali mukofot yo‘q');
friend(3, false); // Telegram/telefonsiz hisob hisobga olinmaydi
assert.equal(qualifiedFriends(db, host.id), 2, 'bog‘lanmagan hisob sanalmaydi');
assert.equal(entitlements(db, hostToken, T0 + 11_000).plan, null);
friend(4, true);
assert.equal(qualifiedFriends(db, host.id), 3);
// Eski «3 ta faol do'st → Starter» triggeri o'chirilgan (obuna mukofoti endi faqat Telegram guruh aksiyasida, telegramGroups.test)
assert.equal(entitlements(db, hostToken, T0 + 20_000).plan, null, 'saytdagi taklif obuna bermaydi');
assert.equal((db.prepare('SELECT COUNT(*) AS n FROM invite_rewards WHERE inviter_id = ?').get(host.id) as { n: number }).n, 0, 'eski partiya yozilmaydi');

// ======== Chegirma kodi: istalgan tarif uchun foiz chegirma, soat ichida ishlatiladi ========
{
  assert.equal(discountedPrice(129_000, 80), 25_800); assert.equal(discountedPrice(69_000, 80), 13_800); assert.equal(discountedPrice(499_000, 80), 99_800);
  assert.equal(discountedPrice(1_500, 80), 1_000, 'eng kami 1000 so‘m'); assert.equal(discountedPrice(69_000, 0), 69_000); assert.equal(discountedPrice(69_000, 100), 69_000, 'noto‘g‘ri foiz — asl narx');
  const fake = (over: { fail?: boolean } = {}) => { let n = 0; const api: HamyonApi = {
    async create(_o, amount, busy) { if (over.fail) throw new HamyonError('down'); let a = amount; while (busy?.has(a)) a++; return { payment_id: `H${++n}`, card: '8600111122223333', amount: a, expire_at: Math.floor(Date.now() / 1000) + 300 } as never; },
    async status() { return { status: 'pending', amount: 0, shop_id: '77' } as never; }, async cancel() { /* — */ } }; return api; };
  const t1 = Date.UTC(2026, 11, 5, 10);
  // yaratish tekshiruvlari
  assert.throws(() => createCode(db, { percent: 100 }, t1), (e: ApiError) => e.status === 400, '100% bo‘lmaydi');
  assert.throws(() => createCode(db, { percent: 80, claimHours: 0 }, t1), (e: ApiError) => e.status === 400);
  const dc = createCode(db, { code: 'chegirma80', percent: 80, expiresInHours: 24, maxUses: 2, claimHours: 24 }, t1);
  assert.equal(dc.percent, 80); assert.equal(dc.days, 0); assert.equal(dc.expiresAt, t1 + DAY, '24 soatlik kod'); assert.equal(dc.claimHours, 24);
  const X = mk('Chegirma Ali'), Y = mk('Chegirma Vali'), Z = mk('Chegirma Lola');
  assert.equal(activeDiscount(db, X.id, t1), null, 'kodsiz chegirma yo‘q');
  // foydalanuvchi kodni kiritadi: bepul kun yo'q, lekin chegirma faol
  const red = redeemCode(db, X.id, 'chegirma-80', t1 + 1000);
  assert.equal(red.kind, 'discount'); assert.equal(red.percent, 80); assert.equal(red.until, t1 + 1000 + DAY);
  assert.equal(entitlements(db, X.token, t1 + 2000).plan, null, 'chegirma kodi obuna bermaydi');
  assert.throws(() => redeemCode(db, X.id, 'CHEGIRMA80', t1 + 3000), (e: ApiError) => e.status === 409, 'bir hisob bir marta');
  assert.deepEqual(activeDiscount(db, X.id, t1 + 4000), { code: 'CHEGIRMA80', percent: 80, until: t1 + 1000 + DAY, plan: null });
  // istalgan tarif: 80% chegirma bilan to'lov summasi
  const env = { PLAN_PRICE_GENERAL: '69000', PLAN_PRICE_ALL: '129000', PLAN_PRICE_PREMIUM: '499000' };
  const pay = await createPayment(db, fake(), X.token, 'all', 30, t1 + 5000, env);
  assert.equal(pay.amount, 25_800, 'Premium 129 000 → 25 800'); assert.equal(pay.list_amount, 129_000); assert.equal(pay.promo_pct, 80); assert.equal(pay.pay_amount, 25_800);
  assert.equal((await createPayment(db, fake(), X.token, 'all', 30, t1 + 5500, env)).id, pay.id, 'ikki marta bosilsa — chegirmali o‘sha to‘lov qaytadi');
  // chegirma ochiq to'lovga band: ikkinchi to'lov asl narxda
  assert.equal(activeDiscount(db, X.id, t1 + 6000), null, 'band qilingan');
  const full = await createPayment(db, fake(), X.token, 'general', 30, t1 + 6000, env);
  assert.equal(full.amount, 69_000, 'ikkinchi to‘lov chegirmasiz'); assert.equal(full.promo_pct, null);
  // to'lov bekor bo'lsa chegirma qaytadi
  const { cancelPayment } = await import('./payments');
  await cancelPayment(db, fake(), X.token, pay.id, t1 + 7000);
  assert.ok(activeDiscount(db, X.id, t1 + 8000), 'bekor qilingach chegirma qaytdi');
  // to'lov Hamyon xatosi bilan yiqilsa ham chegirma yo'qolmaydi
  await assert.rejects(createPayment(db, fake({ fail: true }), X.token, 'general', 30, t1 + 9000, env));
  assert.ok(activeDiscount(db, X.id, t1 + 9500), 'to‘lov yaratilmadi — chegirma saqlanadi');
  // Starter uchun ham (istalgan tarif), keyin to'lov o'tadi va chegirma ishlatilgan bo'ladi
  const pay2 = await createPayment(db, fake(), X.token, 'general', 30, t1 + 10_000, env);
  assert.equal(pay2.amount, 13_800, 'Starter 69 000 → 13 800');
  assert.equal(applyResult(db, pay2.id, 'paid', { paidAmount: pay2.pay_amount! }, t1 + 11_000), 'delivered');
  assert.equal(entitlements(db, X.token, t1 + 12_000).plan, 'general', 'arzon to‘langan tarif yoqildi');
  assert.equal(activeDiscount(db, X.id, t1 + 13_000), null, 'ishlatildi — qayta yo‘q');
  const again = await createPayment(db, fake(), X.token, 'general', 30, t1 + 14_000, env);
  assert.equal(again.amount, 69_000, 'keyingi to‘lov asl narxda');
  // muddat: to'lash oynasi tugagach chegirma yo'q
  redeemCode(db, Y.id, 'CHEGIRMA80', t1 + 2000);
  assert.equal(activeDiscount(db, Y.id, t1 + 2000 + DAY + 1), null, '24 soatdan keyin chegirma tugaydi');
  const late = await createPayment(db, fake(), Y.token, 'general', 30, t1 + 2000 + DAY + 5, env);
  assert.equal(late.amount, 69_000, 'muddat o‘tgach to‘liq narx');
  // kodning o'zi muddati o'tgach kiritilmaydi; limit (2) to'lgan
  assert.throws(() => redeemCode(db, Z.id, 'CHEGIRMA80', t1 + 2 * DAY), (e: ApiError) => e.status === 404, 'kod muddati o‘tgan');
  assert.throws(() => redeemCode(db, Z.id, 'CHEGIRMA80', t1 + 3000), (e: ApiError) => e.status === 409, 'limit (2) tugadi');
  // Til ochish va pass chegirmaga kirmaydi
  const dc2 = createCode(db, { code: 'FOIZ50', percent: 50 }, t1); const W = mk('Chegirma Soli');
  redeemCode(db, W.id, dc2.code, t1);
  const un = await createPayment(db, fake(), W.token, 'lang_a1_ru', 30, t1, env);
  assert.equal(un.promo_pct, null, 'til ochish chegirmaga kirmaydi'); assert.equal(un.amount, un.list_amount);
  assert.ok(activeDiscount(db, W.id, t1 + 10), 'til ochish to‘lovi chegirmani sarflamaydi');
}
console.log('promo.test: OK');
