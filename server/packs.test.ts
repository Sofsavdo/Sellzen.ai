import assert from 'node:assert/strict';
import { ApiError, byToken, createDb, join } from './db';
import type { HamyonApi } from './hamyon';
import { applyResult, createPayment, grant } from './payments';
import { addCall, voiceLeft, planMonthSeconds } from './callMinutes';
import { assessLimit, planOf, refundAssessment, requirePaidAi, useAssessment } from './entitle';
import { grantFree } from './passes';
import { packLeft, publicPacks } from './packs';
import { applyVoicePacksV2, ensureSettings, updateSettings } from './settings';

const T0 = Date.UTC(2026, 0, 1); let n = 0;
const api = {
  async create(_o: string, amount: number, busy?: Set<number>) { let a = amount; while (busy?.has(a)) a++; return { payment_id: `H${++n}`, card: '8600111122223333', amount: a, expire_at: Math.floor(T0 / 1000) + 300 }; },
  async status() { return { status: 'pending', amount: 0, shop_id: '1' }; }, async cancel() { /* */ },
} as unknown as HamyonApi;
const db = createDb(':memory:');
const mk = (name: string) => { const u = join(db, name, T0); return { token: u.token, id: byToken(db, u.token).id }; };
const buy = async (u: { token: string; id: number }, track: string, at: number) => { const p = await createPayment(db, api, u.token, track, 0, at, {}); assert.equal(applyResult(db, p.id, 'paid', { paidAmount: p.pay_amount ?? p.amount }, at + 1), 'delivered'); return p; };

assert.deepEqual(publicPacks({}).map((p) => [p.track, p.price, p.qty]), [['pack_voice5', 9900, 5], ['pack_voice', 18000, 15], ['pack_writing', 25000, 10], ['pack_speaking', 38000, 5]]);

// obunasiz o'quvchiga paket sotilmaydi
const free = mk('Bepul');
await assert.rejects(() => createPayment(db, api, free.token, 'pack_writing', 0, T0, {}), (e) => e instanceof ApiError && e.status === 409);

// Ovoz paketlari bepul o'quvchiga ham sotiladi (2026-12-15): ustoz ochiladi, daqiqa faqat paketdan
assert.throws(() => requirePaidAi(db, free.id, false, T0), (e) => e instanceof ApiError && e.status === 402, 'paketsiz bepul — yopiq');
assert.equal(voiceLeft(db, free.id, null, T0), 0);
const p5 = await buy(free, 'pack_voice5', T0 + 1);
assert.equal(p5.amount, 9900, '5 daqiqa — 9 900'); assert.equal(packLeft(db, free.id, 'voice'), 300);
assert.doesNotThrow(() => requirePaidAi(db, free.id, false, T0 + 2));
assert.equal(voiceLeft(db, free.id, null, T0 + 2), 300);
const p15 = await buy(free, 'pack_voice', T0 + 3);
assert.equal(p15.amount, 18000, '15 daqiqa — 18 000'); assert.equal(packLeft(db, free.id, 'voice'), 1200);
addCall(db, free.id, 200, T0 + 4); assert.equal(packLeft(db, free.id, 'voice'), 1000, 'bepul o‘quvchi suhbati paketdan');
addCall(db, free.id, 5000, T0 + 5); assert.equal(packLeft(db, free.id, 'voice'), 0, 'mavjudidan ortiq ayirilmaydi');
assert.throws(() => requirePaidAi(db, free.id, false, T0 + 6), (e) => e instanceof ApiError && e.status === 402, 'paket tugagach yana yopiq');

// Premium (all): Writing 20 / oy; limit tugagach paket ishlaydi
const ali = mk('Ali');
grant(db, 'Ali', 'all', 30, T0);
const lim = assessLimit('all', 'writing'); assert.ok(lim > 0);
for (let i = 0; i < lim; i++) assert.equal(useAssessment(db, ali.token, 'writing', T0 + 10).pack, undefined);
assert.throws(() => useAssessment(db, ali.token, 'writing', T0 + 11), (e) => e instanceof ApiError && e.status === 429, 'paketsiz — limit');
const pw = await buy(ali, 'pack_writing', T0 + 20);
assert.equal(pw.amount, 25000, 'narx serverdan'); assert.equal(packLeft(db, ali.id, 'writing'), 10);
const q = useAssessment(db, ali.token, 'writing', T0 + 30); assert.equal(q.pack, true); assert.equal(packLeft(db, ali.id, 'writing'), 9);
refundAssessment(db, ali.id, 'writing', T0 + 31, q.pack); assert.equal(packLeft(db, ali.id, 'writing'), 10, 'xato bo‘lsa paket qaytariladi');

// Ovoz paketi: oylik daqiqa tugagach sarflanadi
const total = planMonthSeconds('all');
assert.equal(voiceLeft(db, ali.id, 'all', T0 + 40), total);
await buy(ali, 'pack_voice', T0 + 50); assert.equal(packLeft(db, ali.id, 'voice'), 900);
assert.equal(voiceLeft(db, ali.id, 'all', T0 + 60), total + 900);
addCall(db, ali.id, total - 100, T0 + 70); assert.equal(packLeft(db, ali.id, 'voice'), 900, 'oylik tugamaguncha paket tegilmaydi');
addCall(db, ali.id, 400, T0 + 80); assert.equal(packLeft(db, ali.id, 'voice'), 600, 'ortiqcha 300 s paketdan');
assert.equal(voiceLeft(db, ali.id, 'all', T0 + 90), 600);

// VIP'ga «Ovoz» paketi sotilmaydi, Speaking paketi — mumkin
const vip = mk('Vip');
grant(db, 'Vip', 'premium', 30, T0);
await assert.rejects(() => createPayment(db, api, vip.token, 'pack_voice', 0, T0 + 5, {}), (e) => e instanceof ApiError && e.status === 409);
await buy(vip, 'pack_speaking', T0 + 6); assert.equal(packLeft(db, vip.id, 'speaking'), 5);

// Promo/taklif kunlari yoki Kun/Hafta pass bor (oylik to'lov yo'q): ovoz paketi sotiladi (2026-12-18), Writing/Speaking — yo'q
const pas = mk('Pass');
grantFree(db, pas.id, 3, 10, 'promo', T0);
assert.equal(planOf(db, pas.id, T0 + 1), 'general');
await assert.rejects(() => createPayment(db, api, pas.token, 'pack_writing', 0, T0 + 1, {}), (e) => e instanceof ApiError && e.status === 409);
await buy(pas, 'pack_voice5', T0 + 2); assert.equal(packLeft(db, pas.id, 'voice'), 300);
assert.equal(voiceLeft(db, pas.id, 'general', T0 + 3), 600 + 300, 'pass daqiqasi + paket');
addCall(db, pas.id, 500, T0 + 4); assert.equal(packLeft(db, pas.id, 'voice'), 300, 'pass daqiqasi tugamaguncha paket tegilmaydi');
addCall(db, pas.id, 250, T0 + 5); assert.equal(packLeft(db, pas.id, 'voice'), 150, 'pass tugagach ortiqcha 150 s paketdan');
assert.equal(voiceLeft(db, pas.id, 'general', T0 + 6), 150);

// Adminda eski 35 000 saqlangan bo'lsa — ishga tushganda bir marta 18 000 ga o'tadi; boshqa narx qo'yilgan bo'lsa tegilmaydi
const seeded = (price: number) => { const d = createDb(':memory:'); d.exec('CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value REAL NOT NULL, updated_at INTEGER NOT NULL, updated_by INTEGER)'); d.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES ('PACK_VOICE_PRICE', ?, 1)").run(price); return d; };
const env2: NodeJS.ProcessEnv = {}; const db2 = seeded(35000);
ensureSettings(db2, env2); assert.equal(env2.PACK_VOICE_PRICE, '18000');
updateSettings(db2, { PACK_VOICE_PRICE: 35000 }, null, T0, env2);
assert.equal(applyVoicePacksV2(db2, env2, T0), false, 'bir marta'); assert.equal(env2.PACK_VOICE_PRICE, '35000');
const env3: NodeJS.ProcessEnv = {}; const db3 = seeded(22000);
ensureSettings(db3, env3); assert.equal(env3.PACK_VOICE_PRICE, '22000');
console.log('packs.test: ok');
