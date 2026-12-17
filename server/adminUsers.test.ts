import assert from 'node:assert/strict';
import { createDb, join } from './db';
import { grant, listPayments } from './payments';
import { findUsers, grantVoiceMinutes, searchUsers } from './adminUsers';
import { packLeft } from './packs';

const db = createDb();
const T = Date.UTC(2026, 10, 1);
join(db, 'Ali_100', T); join(db, 'Aliya', T + 1000); join(db, 'Vali', T + 2000); join(db, 'x_y', T + 3000);
grant(db, 'Aliya', 'all', 30, T);
const aliyaId = (db.prepare("SELECT id FROM players WHERE nickname = 'Aliya'").get() as { id: number }).id;
db.prepare("INSERT INTO payments (id, player_id, track, days, amount, hamyon_amount, status, created_at, paid_at) VALUES ('p1', ?, 'all', 30, 129000, 129000, 'success', ?, ?)").run(aliyaId, T, T + 5);
db.prepare("INSERT INTO payments (id, player_id, track, days, amount, status, created_at) VALUES ('p2', ?, 'all', 30, 129000, 'cancel', ?)").run(aliyaId, T);

const r = findUsers(db, 'ali');
assert.deepEqual(r.map((u) => u.nickname).sort(), ['Ali_100', 'Aliya', 'Vali'].sort(), 'qism bo‘yicha, harf farqsiz');
const a = findUsers(db, 'aliya')[0]!;
assert.equal(a.nickname, 'Aliya', 'aniq moslik birinchi');
assert.equal(a.subs.length, 4, 'Premium (all) — 4 yo‘nalish: imtihon, grammar, mock, tillar'); assert.ok(a.subs.every((s) => s.until > T));
assert.equal(a.paidCount, 1); assert.equal(a.paidSum, 129000, 'faqat to‘langanlar'); assert.equal(a.lastPaidAt, T + 5);
assert.deepEqual(findUsers(db, '_').map((u) => u.nickname).sort(), ['Ali_100', 'x_y'].sort(), '"_" oddiy belgi (har qanday harf emas)');
assert.equal(findUsers(db, '').length, 4, 'bo‘sh so‘rov — eng yangilar');
assert.equal(findUsers(db, '')[0]!.nickname, 'x_y');
assert.ok(!('token' in a), 'token qaytarilmaydi');
// Filtr va saralash (admin «O'quvchilar»): obunali / to'lagan / bepul / xodim / yangi; jami soni
const N = T + 2 * 86_400_000;
assert.deepEqual(searchUsers(db, '', 50, { filter: 'subscribed' }, N).users.map((u) => u.nickname), ['Aliya']);
assert.deepEqual(searchUsers(db, '', 50, { filter: 'paying' }, N).users.map((u) => u.nickname), ['Aliya']);
assert.equal(searchUsers(db, '', 50, { filter: 'free' }, N).total, 3);
db.prepare("UPDATE players SET role = 'teacher' WHERE nickname = 'Vali'").run();
assert.deepEqual(searchUsers(db, '', 50, { filter: 'staff' }, N).users.map((u) => u.nickname), ['Vali']);
assert.equal(searchUsers(db, '', 50, { filter: 'new7' }, T + 30 * 86_400_000).total, 0, '7 kundan eski');
db.prepare("UPDATE players SET xp = 500 WHERE nickname = 'Ali_100'").run();
assert.equal(searchUsers(db, '', 50, { sort: 'xp' }, N).users[0]!.nickname, 'Ali_100');
assert.equal(searchUsers(db, '', 50, { sort: 'paid' }, N).users[0]!.nickname, 'Aliya');
assert.equal(searchUsers(db, 'ali', 1, {}, N).total, 3, 'jami — limitdan qat’i nazar');
// Admin panel har doim saralash (sort) yuboradi: ism bilan qidiruv + saralash birga ishlashi kerak (avval «datatype mismatch» → «Server xatosi»)
for (const sort of ['new', 'active', 'xp', 'paid'] as const) {
  const res = searchUsers(db, 'ali', 50, { sort }, N);
  assert.deepEqual(res.users.map((u) => u.nickname).sort(), ['Ali_100', 'Aliya', 'Vali'].sort(), `qidiruv + sort=${sort}`);
  assert.equal(res.total, 3);
  assert.equal(searchUsers(db, 'ali', 1, { sort }, N).users.length, 1, `limit ishlaydi (sort=${sort})`);
}
assert.equal(searchUsers(db, 'ali', 50, { sort: 'new', filter: 'subscribed' }, N).users[0]!.nickname, 'Aliya', 'qidiruv + filtr + sort');
// AI ustoz daqiqasini qo'lda qo'shish (bepul va tarifli o'quvchiga ham)
assert.equal(searchUsers(db, 'vali', 50, {}, N).users[0]!.voiceMinLeft, 0);
const g = grantVoiceMinutes(db, { nickname: 'VALI' }, 15);
assert.equal(g.nickname, 'Vali'); assert.equal(g.leftMin, 15);
assert.equal(packLeft(db, vId0(), 'voice'), 15 * 60, 'soniyada saqlanadi');
assert.equal(grantVoiceMinutes(db, { nickname: 'Vali' }, 5).leftMin, 20, 'qo‘shilib boradi');
assert.equal(searchUsers(db, 'vali', 50, {}, N).users[0]!.voiceMinLeft, 20, 'ro‘yxatda qoldiq ko‘rinadi');
assert.throws(() => grantVoiceMinutes(db, { nickname: 'Vali' }, 0), /1–600/);
assert.throws(() => grantVoiceMinutes(db, { nickname: 'Vali' }, 601), /1–600/);
assert.throws(() => grantVoiceMinutes(db, { nickname: 'Vali' }, Number.NaN), /1–600/);
assert.throws(() => grantVoiceMinutes(db, { nickname: 'yoq_odam' }, 5), /topilmadi/);
function vId0(): number { return (db.prepare("SELECT id FROM players WHERE nickname = 'Vali'").get() as { id: number }).id; }
// To'lovlar: holat guruhlari, tarif, laqab, davr
const vId = (db.prepare("SELECT id FROM players WHERE nickname = 'Vali'").get() as { id: number }).id;
db.prepare("INSERT INTO payments (id, player_id, track, days, amount, status, created_at, claimed_at) VALUES ('p3', ?, 'exam', 30, 99000, 'pending', ?, ?)").run(vId, T + 100, T + 200);
db.prepare("INSERT INTO payments (id, player_id, track, days, amount, status, created_at) VALUES ('p4', ?, 'exam', 30, 99000, 'prepared', ?)").run(vId, T + 300);
const all = listPayments(db, {}, N);
assert.deepEqual(all.counts, { all: 4, paid: 1, pending: 1, claimed: 1, failed: 1, paidSum: 129000 });
assert.deepEqual(listPayments(db, { group: 'claimed' }, N).payments.map((p) => (p as { id: string }).id), ['p3'], '«To‘ladim» dedi, lekin tushmagan');
assert.deepEqual(listPayments(db, { group: 'failed' }, N).payments.map((p) => (p as { id: string }).id), ['p2']);
assert.equal(listPayments(db, { track: 'exam' }, N).total, 2);
assert.equal(listPayments(db, { q: 'vali' }, N).counts.all, 2);
assert.equal(listPayments(db, { days: 1 }, T + 3 * 86_400_000).counts.all, 0, 'davr filtri');
assert.equal(listPayments(db, { q: '%' }, N).counts.all, 0, '% oddiy belgi');
console.log('adminUsers: OK');
