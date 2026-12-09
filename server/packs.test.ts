import assert from 'node:assert/strict';
import { ApiError, byToken, createDb, join } from './db';
import type { HamyonApi } from './hamyon';
import { applyResult, createPayment, grant } from './payments';
import { addCall, voiceLeft, planMonthSeconds } from './callMinutes';
import { assessLimit, refundAssessment, useAssessment } from './entitle';
import { packLeft, publicPacks } from './packs';

const T0 = Date.UTC(2026, 0, 1); let n = 0;
const api = {
  async create(_o: string, amount: number, busy?: Set<number>) { let a = amount; while (busy?.has(a)) a++; return { payment_id: `H${++n}`, card: '8600111122223333', amount: a, expire_at: Math.floor(T0 / 1000) + 300 }; },
  async status() { return { status: 'pending', amount: 0, shop_id: '1' }; }, async cancel() { /* */ },
} as unknown as HamyonApi;
const db = createDb(':memory:');
const mk = (name: string) => { const u = join(db, name, T0); return { token: u.token, id: byToken(db, u.token).id }; };
const buy = async (u: { token: string; id: number }, track: string, at: number) => { const p = await createPayment(db, api, u.token, track, 0, at, {}); assert.equal(applyResult(db, p.id, 'paid', { paidAmount: p.pay_amount ?? p.amount }, at + 1), 'delivered'); return p; };

assert.deepEqual(publicPacks({}).map((p) => [p.track, p.price, p.qty]), [['pack_voice', 35000, 15], ['pack_writing', 25000, 10], ['pack_speaking', 38000, 5]]);

// obunasiz o'quvchiga paket sotilmaydi
const free = mk('Bepul');
await assert.rejects(() => createPayment(db, api, free.token, 'pack_writing', 0, T0, {}), (e) => e instanceof ApiError && e.status === 409);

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
console.log('packs.test: ok');
