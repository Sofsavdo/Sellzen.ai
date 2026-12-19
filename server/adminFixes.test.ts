// Admin panel tuzatishlari (2026-12-19): bot id tokendan, to'lov usuli ustuni, video seriya holati.
import assert from 'node:assert/strict';
import { createDb, join } from './db';
import { botIdFromToken } from './telegram';
import { getPayment, listPayments, methodOf } from './payments';
import { ensureInstagramTables, videoSeriesView, VIDEO_SERIES } from './instagram';
import { ensureChannelVideoTables } from './channelVideo';

assert.equal(botIdFromToken('123456789:AAE-abc'), 123456789);
assert.equal(botIdFromToken('abc:def'), null);
assert.equal(botIdFromToken(''), null);

const T0 = Date.UTC(2026, 11, 19);
const db = createDb(':memory:');
const u = join(db, 'tester', T0);
const pid = (db.prepare('SELECT id FROM players WHERE nickname = ?').get('tester') as { id: number }).id;
const ins = db.prepare("INSERT INTO payments (id, player_id, track, days, amount, status, hamyon_payment_id, created_at) VALUES (?, ?, 'general', 30, 69000, 'pending', ?, ?)");
ins.run('aaaaaaaa01', pid, 'tz_bill1', T0);
ins.run('aaaaaaaa02', pid, 'own_x', T0 + 1);
const rows = listPayments(db, { days: 0 }, T0 + 10).payments as { id: string; method: string }[];
assert.equal(rows.find((r) => r.id === 'aaaaaaaa01')?.method, 'tez');
assert.equal(rows.find((r) => r.id === 'aaaaaaaa02')?.method, 'card');
assert.equal(methodOf(getPayment(db, 'aaaaaaaa01')!), 'tez');
void u;

ensureInstagramTables(db); ensureChannelVideoTables(db);
const empty = videoSeriesView(db);
assert.equal(empty.total, VIDEO_SERIES.length);
assert.equal(empty.ig.published, 0);
assert.equal(empty.ig.next?.n, VIDEO_SERIES[0]!.n);
db.prepare("INSERT INTO ig_posts (id, slot_key, kind, hook_id, hook, image, caption, status, at) VALUES ('p1', 'v:2026-12-19', 'reel', 'reel-01', 'h', ?, 'c', 'published', ?)").run(`reels/${VIDEO_SERIES[0]!.n}.mp4`, T0);
db.prepare("INSERT INTO telegram_video_posts (id, chat, day, video, status, error, at) VALUES ('t1', '@ch', '2026-12-19', ?, 'failed', 'boom', ?)").run(VIDEO_SERIES[0]!.n, T0);
const after = videoSeriesView(db);
assert.equal(after.ig.published, 1);
assert.equal(after.ig.next?.n, VIDEO_SERIES[1]?.n);
assert.equal(after.ig.last?.n, VIDEO_SERIES[0]!.n);
assert.equal(after.tg.sent, 0);
assert.equal(after.tg.failed, 1);
assert.equal(after.tg.last?.error, 'boom');
console.log('adminFixes.test: OK');
