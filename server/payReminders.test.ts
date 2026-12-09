import assert from 'node:assert/strict';
import { createDb } from './db';
import { dueSubs, duePayments, ensureReminderTables, runPayReminders } from './payReminders';

const db = createDb(); ensureReminderTables(db);
const H = 3_600_000, D = 24 * H;
const noon = Date.parse('2026-12-10T07:00:00Z'); // Toshkent 12:00
const night = Date.parse('2026-12-10T22:00:00Z'); // Toshkent 03:00
const add = (n: string, tg: number | null, remind = 1) => Number(db.prepare('INSERT INTO players (token, nickname, created_at, updated_at, tg_id, remind) VALUES (?, ?, 1, 1, ?, ?)').run(n, n, tg, remind).lastInsertRowid);
const pay = (id: string, pid: number, created: number, extra: { claimed?: number; status?: string; exp?: number } = {}) =>
  db.prepare('INSERT INTO payments (id, player_id, track, days, amount, hamyon_amount, card, status, expire_at, created_at, claimed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, pid, 'general', 30, 69000, 69001, '8600123412341234', extra.status ?? 'pending', extra.exp ?? Math.floor((noon + H) / 1000), created, extra.claimed ?? null);
const a = add('a', 1), b = add('b', 2), c = add('c', null), d = add('d', 4, 0), e = add('e', 5);
pay('p000000a', a, noon - 40 * 60_000);                        // 40 daqiqa — eslatiladi
pay('p000000b', b, noon - 10 * 60_000);                        // hali erta
pay('p000000c', c, noon - 40 * 60_000);                        // Telegram yo'q
pay('p000000d', d, noon - 40 * 60_000);                        // /stop
pay('p000000e', e, noon - 40 * 60_000, { claimed: noon - 5 * 60_000 }); // «o'tkazdim» bosgan
assert.deepEqual(duePayments(db, noon).map((x) => x.id), ['p000000a']);
assert.deepEqual(duePayments(db, night), [], 'tunda yozilmaydi');
const sent: Record<string, unknown>[] = [];
assert.equal(await runPayReminders(db, async (m) => { sent.push(m); }, 'https://x/pricing', noon), 1);
assert.ok(String(sent[0]!.text).includes('69 001') && String(sent[0]!.text).includes('8600123412341234'), String(sent[0]!.text));
assert.equal(await runPayReminders(db, async (m) => { sent.push(m); }, 'https://x/pricing', noon), 0, 'bir marta');

// obuna eslatmalari
const s1 = add('s1', 11), s2 = add('s2', 12), s3 = add('s3', 13), s4 = add('s4', 14);
const sub = (pid: number, until: number) => db.prepare("INSERT INTO subscriptions (player_id, track, until) VALUES (?, 'grammar', ?)").run(pid, until);
sub(s1, noon + 2.5 * D); sub(s2, noon + 12 * H); sub(s3, noon - 1.5 * D); sub(s4, noon + 20 * D);
const kinds = Object.fromEntries(dueSubs(db, noon).map((x) => [x.pid, x.kind]));
assert.deepEqual(kinds, { [s1]: 'd3', [s2]: 'd1', [s3]: 'back' });
sent.length = 0; assert.equal(await runPayReminders(db, async (m) => { sent.push(m); }, 'https://x/pricing', noon), 3);
assert.equal(await runPayReminders(db, async (m) => { sent.push(m); }, 'https://x/pricing', noon), 0);
assert.ok(sent.some((m) => String(m.text).includes('3 kunda') || String(m.text).includes('3 ')), JSON.stringify(sent.map((m) => m.text)));
console.log('payReminders.test: ok');
