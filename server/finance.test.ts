import assert from 'node:assert/strict';
import { createDb, recordAiCost } from './db';
import { tzDay } from './day';
import { logBeat, activityReport, ensureActivityTables, _resetActivity } from './activity';
import { costReport, financeReport, forecast, weeklyGrowth } from './finance';

const db = createDb(); ensureActivityTables(db); _resetActivity();
const now = Date.UTC(2026, 11, 8, 10, 0, 0); // 8-dek, Toshkentda 15:00
const add = (nick: string) => Number(db.prepare('INSERT INTO players (token, nickname, created_at, updated_at) VALUES (?, ?, ?, ?)').run(`t_${nick}`, nick, now - 9e8, now).lastInsertRowid);
const abbos = add('abbos'), vali = add('vali');
// faollik: Abbos 3 ta urish, 2 daqiqa oralatib → bitta sessiya; Vali bitta urish
logBeat(db, { pid: abbos, vid: '', route: '#/learn/b1' }, now);
logBeat(db, { pid: abbos, vid: '', route: '#/learn/b1' }, now + 40_000);
logBeat(db, { pid: abbos, vid: '', route: '#/coach' }, now + 80_000);
logBeat(db, { pid: vali, vid: '', route: '#/pricing' }, now + 5_000);
const a = activityReport(db, 7, now + 120_000);
assert.equal(a.totals.users, 2); assert.equal(a.totals.sessions, 2);
assert.equal(a.byHour[15]!.users, 2, 'Toshkent vaqti: soat 15');
assert.equal(a.sections[0]!.section, 'learn', 'eng ko‘p vaqt — darslarda');
assert.equal(a.exits.find((e) => e.section === 'coach')?.sessions, 1, 'Abbos ustozda tugatdi');
assert.equal(a.dwell[0]!.sessions, 1, 'Vali 1 daqiqadan kam'); assert.equal(a.dwell[1]!.sessions, 1, 'Abbos ~95 soniya: 1–5 daqiqa');

// AI xarajat: Abbos to'lagan, Vali to'lamagan
db.prepare("INSERT INTO payments (id, player_id, track, days, amount, status, created_at, paid_at) VALUES ('p1', ?, 'all', 30, 100000, 'success', ?, ?)").run(abbos, now - 3600_000, now - 3500_000);
recordAiCost(db, { playerId: abbos, feature: 'live', provider: 'gemini', model: 'x', units: 1, unitKind: 'seconds', costUsd: 0.5 }, now);
recordAiCost(db, { playerId: abbos, feature: 'coach', provider: 'gemini', model: 'x', units: 1, unitKind: 'tokens', costUsd: 0.1 }, now - 3 * 86_400_000);
recordAiCost(db, { playerId: vali, feature: 'live', provider: 'gemini', model: 'x', units: 1, unitKind: 'seconds', costUsd: 2 }, now);
const c = costReport(db, { days: 30 }, now);
assert.equal(c.users[0]!.nickname, 'vali'); assert.equal(c.users[0]!.today, 2); assert.equal(c.users[0]!.paid, false);
const ab = c.users.find((u) => u.nickname === 'abbos')!;
assert.equal(ab.today, 0.5); assert.equal(ab.week, 0.6); assert.equal(ab.allTime, 0.6); assert.equal(ab.paid, true); assert.equal(ab.revenueUzs, 100000);
assert.equal(c.totals.freeCost, 2, 'to‘lamaganlar xarajati = zarar'); assert.equal(c.features[0]!.feature, 'live');
assert.equal(costReport(db, { days: 30, plan: 'free' }, now).users.length, 1, 'filtr: faqat bepul');
assert.equal(costReport(db, { days: 30, feature: 'coach' }, now).users[0]!.nickname, 'abbos', 'filtr: funksiya');
assert.equal(costReport(db, { days: 30, q: 'val' }, now).users.length, 1, 'filtr: laqab');

// Moliya: bugungi daromad 100 000, xarajat 2.5$ × 12 000 = 30 000 → foyda 70 000
const f = financeReport(db, { days: 30, usdRate: 12000, fixedMonthlyUzs: 0 }, now);
const today = f.series.at(-1)!;
assert.equal(today.day, tzDay(now)); assert.equal(today.revenueUzs, 100000); assert.equal(today.aiUzs, 30000); assert.equal(today.profitUzs, 70000); assert.equal(today.dau, 2);
assert.equal(f.totals.payers, 1);
// Jami summa jadvaldagi 200 qatordan emas, barcha foydalanuvchilardan hisoblanadi
for (let i = 0; i < 210; i++) recordAiCost(db, { playerId: add(`u${i}`), feature: 'coach', provider: 'gemini', model: 'x', units: 1, unitKind: 'tokens', costUsd: 0.01 }, now);
const big = costReport(db, { days: 30 }, now);
assert.equal(big.users.length, 200); assert.equal(big.totals.users, 212); assert.equal(big.totals.today, 4.6);

// Prognoz: o'sish va kamayish
assert.equal(weeklyGrowth([1, 2, 3]), 0, 'ma’lumot kam — o‘sish 0');
const up = forecast(Array(7).fill(100).concat(Array(7).fill(120)), Array(14).fill(50), 10);
assert.ok(up.basis.weeklyGrowthRev === 20 && up.horizons[0]!.optimistic.rev > up.horizons[0]!.base.rev && up.horizons[0]!.base.rev > up.horizons[0]!.conservative.rev, 'o‘sishda senariylar tartibi');
assert.equal(up.horizons[0]!.conservative.rev, Math.round(110 * 30), 'pasimistik — tekis (oxirgi 14 kun o‘rtachasi 110)');
assert.equal(up.horizons.map((h) => h.days).join(), '30,90,180');
assert.equal(forecast([10, 20], [5, 5], 0).basis.confidence, 'low');
console.log('finance.test: OK');
