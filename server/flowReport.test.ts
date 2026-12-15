import assert from 'node:assert/strict';
import { byToken, createDb, join } from './db';
import { awardXp } from './xp';
import { ensureUserEventsTable, recordUserEvent } from './userEvents';
import { ensureFreeTables } from './freeQuota';
import { flowReport, flowSummary } from './flowReport';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 17, 10, 0);
const db = createDb(); ensureUserEventsTable(db); ensureFreeTables(db);
const T0 = NOW - 10 * DAY;
// a — dars, 2-kuni qaytdi, chegaraga yetdi, tariflarni ko'rdi, to'ladi; b — faqat 1 dars va ketdi; c — hech narsa; xodim — sanalmaydi
const a = byToken(db, join(db, 'Alpha', T0).token), b = byToken(db, join(db, 'Bravo', T0).token);
byToken(db, join(db, 'Charlie', T0).token);
const s = byToken(db, join(db, 'Staff', T0).token); db.prepare("UPDATE players SET role = 'admin' WHERE id = ?").run(s.id);
awardXp(db, a.id, 'ls-a-00001', 'lesson', 30, T0 + 3600_000);
awardXp(db, a.id, 'ls-a-00002', 'lesson', 30, T0 + DAY + 3600_000);
awardXp(db, b.id, 'ls-b-00001', 'lesson', 30, T0 + 3600_000);
awardXp(db, s.id, 'ls-s-00001', 'lesson', 30, T0 + 3600_000);
recordUserEvent(db, a.id, 'lesson_start', T0 + 1000); recordUserEvent(db, b.id, 'lesson_start', T0 + 1000);
db.prepare("INSERT INTO free_walls (player_id, day, course, at) VALUES (?, '2026-11-09', 'grammar', ?)").run(a.id, T0 + 2 * DAY);
recordUserEvent(db, a.id, 'pricing_view', T0 + 2 * DAY + 60_000);
db.prepare("INSERT INTO payments (id, player_id, track, days, amount, status, created_at, paid_at) VALUES ('p1', ?, 'pack_voice5', 0, 9900, 'success', ?, ?)").run(a.id, T0 + 2 * DAY + 120_000, T0 + 2 * DAY + 120_000);

const r = flowReport(db, { days: 30 }, NOW);
const by = Object.fromEntries(r.steps.map((x) => [x.key, x.users]));
assert.equal(r.signups, 3, 'xodim sanalmaydi');
assert.equal(by.active, 2); assert.equal(by.lesson_done, 2); assert.equal(by.day2, 1); assert.equal(by.wall, 1);
assert.equal(by.pricing_view, 1); assert.equal(by.paid, 1); assert.equal(by.subscribed, 0, 'paket obuna emas');
assert.equal(r.walls.users, 1); assert.equal(r.walls.thenPricing, 1); assert.equal(r.walls.thenPaid, 1);
// ketganlar: hammasi 7+ kun oldin ro'yxatdan o'tgan; a ham oxirgi 7 kunda faol emas
assert.equal(r.churn.eligible, 3); assert.equal(r.churn.gone, 3); assert.equal(r.churn.goneNoActivity, 1);
assert.deepEqual(Object.fromEntries(r.churn.byActiveDays.map((x) => [x.bucket, x.users])), { 0: 1, 1: 1, '2–3': 1, '4–7': 0, '8+': 0 });
assert.equal(r.lessons.started, 2); assert.equal(r.lessons.finished, 2);
assert.equal(r.biggestLeak, null, '5 kishidan kam qadamda xulosa chiqarilmaydi');
const sum = JSON.stringify(flowSummary(r));
assert.ok(!sum.includes('Alpha') && !sum.includes('Bravo'), 'logda shaxsiy ma’lumot yo‘q');
console.log('flowReport: OK');
