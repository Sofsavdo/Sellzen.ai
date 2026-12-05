import assert from 'node:assert/strict';
import { beat, snapshot, sectionOf, cleanRoute, _reset, ONLINE_MS } from './presence';
import { createDb } from './db';
import { userTimeline } from './adminUsers';

_reset();
const t0 = 1_000_000;
beat({ pid: 1, nickname: 'Ali', vid: '', route: '#/learn/b1-u1-l1' }, t0);
beat({ pid: null, nickname: null, vid: 'abc123', route: '#/coach' }, t0 + 1000);
beat({ pid: 2, nickname: 'Vali', vid: '', route: '#/pricing' }, t0 + 2000);
let s = snapshot(t0 + 5000);
assert.equal(s.total, 3); assert.equal(s.users, 2); assert.equal(s.guests, 1);
assert.deepEqual(s.bySection, { learn: 1, coach: 1, pricing: 1 });
assert.equal(s.list[0]!.nickname, 'Vali', 'eng oxirgi ko‘ringan birinchi');
// bir bo'limda qolgan vaqt va yo'l o'zgarishi
beat({ pid: 1, nickname: 'Ali', vid: '', route: '#/learn/b1-u1-l1' }, t0 + 40_000);
beat({ pid: 1, nickname: 'Ali', vid: '', route: '#/exam/speaking' }, t0 + 80_000);
s = snapshot(t0 + 81_000);
const ali = s.list.find((x) => x.nickname === 'Ali')!;
assert.equal(ali.section, 'exam'); assert.equal(ali.inRouteFor, 1); assert.ok(ali.onlineFor >= 80, 'onlayn bo‘lgan vaqt saqlanadi');
// 90 soniyadan keyin onlayn emas
s = snapshot(t0 + 80_000 + ONLINE_MS + 1);
assert.equal(s.total, 0);
// xavfsiz yo'l
assert.equal(cleanRoute('javascript:alert(1)'), '#/'); assert.equal(cleanRoute('<script>'), '#/'); assert.equal(cleanRoute('/learn'), '#/learn');
assert.equal(sectionOf('#/til/ko'), 'lang'); assert.equal(sectionOf('#/xyz'), 'other'); assert.equal(sectionOf('#/'), 'home');
_reset(); beat({ pid: null, nickname: null, vid: '', route: '#/' }, t0); // kalit yo'q — e'tiborsiz
assert.equal(snapshot(t0).total, 0);

// Foydalanuvchi tarixi
const db = createDb();
const pid = Number(db.prepare('INSERT INTO players (token, nickname, created_at, updated_at) VALUES (?, ?, ?, ?)').run('t', 'Tarix', 1000, 9000).lastInsertRowid);
db.prepare("INSERT INTO payments (id, player_id, track, days, amount, status, error, created_at) VALUES ('p1', ?, 'all', 30, 99000, 'cancel', 'Muddati o‘tdi', 5000)").run(pid);
db.prepare("INSERT INTO payments (id, player_id, track, days, amount, status, created_at, paid_at) VALUES ('p2', ?, 'all', 30, 99000, 'success', 6000, 7000)").run(pid);
const tl = userTimeline(db, pid);
assert.equal(tl.player?.nickname, 'Tarix');
assert.deepEqual(tl.events.map((e) => e.kind), ['seen', 'paid', 'payment', 'payment', 'joined'], 'tartib: eng yangisi birinchi');
assert.equal(tl.events.find((e) => e.kind === 'payment' && e.ts === 5000)?.text, 'all|30|99000|cancel|Muddati o‘tdi', 'urinish vaqti, holati va xatosi');
assert.equal(userTimeline(db, 99999).player, null);
console.log('presence.test: OK');
