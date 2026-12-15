import assert from 'node:assert/strict';
import { createDb } from './db';
import { ensureSupportTables } from './support';
import { ensurePartnersTable } from './partners';
import { incidentApply, incidentPlan, runIncidentCleanup, REGISTER_AT, SUPPORT_AT, APPLY_AT, PAYMENT_IDS, RUN2 } from './incident';

const db = createDb();
ensureSupportTables(db);
ensurePartnersTable(db);
const env = { ADMIN_NICKNAMES: 'BossAdmin' } as NodeJS.ProcessEnv;
let n = 0;
const player = (nick: string, at: number, extra: { phone?: string; tg?: number; role?: string } = {}): number =>
  Number(db.prepare('INSERT INTO players (token, nickname, phone, tg_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(`tok${++n}`.padEnd(48, 'x'), nick, extra.phone ?? null, extra.tg ?? null, extra.role ?? null, at, at).lastInsertRowid);
const pay = (id: string, pid: number, status: string, at: number) =>
  db.prepare("INSERT INTO payments (id, player_id, track, days, amount, status, created_at) VALUES (?, ?, 'all', 30, 129000, ?, ?)").run(id, pid, status, at);

const bot1 = player('{{7*7}}', REGISTER_AT[0] + 400, { phone: '+998900000001' });
const bot2 = player('bot2', REGISTER_AT[5], { phone: '+998900000002', role: 'creator' });
const realOld = player('Eski', Date.UTC(2026, 10, 1), { phone: '+998900000003' });
const realTg = player('TgUser', REGISTER_AT[6], { phone: '+998900000004', tg: 555 });
const realLater = player('Halol', REGISTER_AT[7] + 60_000, { phone: '+998900000005' });
const admin = player('BossAdmin', REGISTER_AT[8], { phone: '+998900000006' });
const paid = player('Paid', REGISTER_AT[9], { phone: '+998900000007' });
pay('real-success', paid, 'success', REGISTER_AT[9] + 1000);
pay(PAYMENT_IDS[0], bot1, 'prepared', REGISTER_AT[0] + 5000);
pay('bot1-other', bot1, 'pending', REGISTER_AT[0] + 6000);
pay('real-pending', realLater, 'pending', REGISTER_AT[7] + 70_000);
// support: bot1 matches, realLater writes at a different moment
const msg = (pid: number, at: number) => db.prepare("INSERT INTO support_msgs (player_id, dir, kind, text, created_at) VALUES (?, 'in', 'text', 'x', ?)").run(pid, at);
msg(bot1, SUPPORT_AT[0] + 100);
msg(realLater, SUPPORT_AT[0] + 60_000);
// support-only bot (registered elsewhere, e.g. before a register stamp list miss)
const bot3 = player('bot3', REGISTER_AT[12] + 20_000);
msg(bot3, SUPPORT_AT[3]);
const app = (pid: number | null, at: number) => Number(db.prepare("INSERT INTO partner_applications (kind, name, link, audience, contact, player_id, created_at, updated_at) VALUES ('blogger', 'n', 'l', 'a', 'c', ?, ?, ?)").run(pid, at, at).lastInsertRowid);
const guestApp = app(null, APPLY_AT[0] + 50);
const realApp = app(null, APPLY_AT[0] + 120_000);

const plan = incidentPlan(db, env);
const ids = plan.players.map((p) => p.id).sort((a, b) => a - b);
assert.deepEqual(ids, [bot1, bot2, bot3], 'only attacker accounts are planned');
const skipped = Object.fromEntries(plan.skipped.map((s) => [s.id, s.reason]));
assert.equal(skipped[realTg], 'has Telegram');
assert.equal(skipped[admin], 'staff role admin');
assert.equal(skipped[paid], 'has a successful payment');
assert.ok(!(realOld in skipped) && !(realLater in skipped), 'unrelated accounts are not even candidates');
assert.deepEqual(plan.applications.map((a) => a.id), [guestApp]);
assert.deepEqual(plan.payments.map((p) => p.id).sort(), [PAYMENT_IDS[0], 'bot1-other'].sort());
assert.ok(plan.players.every((p) => !p.phone.includes('0000000')), 'phones are masked');

const logs: string[] = [];
runIncidentCleanup(db, { ...env, INCIDENT_CLEANUP: 'plan' }, (s) => logs.push(s));
assert.ok(logs[0].startsWith('[incident] incident-2026-12-14 plan: players=3'), logs[0]);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM players WHERE nickname LIKE 'deleted-%'").get()!.n, 0, 'plan changes nothing');

const res = incidentApply(db, Date.UTC(2026, 11, 14, 18), env);
assert.deepEqual(res, { done: true, players: 3, applications: 1, payments: 2 });
for (const id of [bot1, bot2, bot3]) {
  const r = db.prepare('SELECT nickname, phone, role FROM players WHERE id = ?').get(id) as { nickname: string; phone: string | null; role: string | null };
  assert.deepEqual({ ...r }, { nickname: `deleted-${id}`, phone: null, role: null });
}
for (const id of [realOld, realTg, realLater, admin, paid]) assert.ok(!(db.prepare('SELECT nickname FROM players WHERE id = ?').get(id) as { nickname: string }).nickname.startsWith('deleted-'), `kept ${id}`);
assert.equal((db.prepare('SELECT status FROM payments WHERE id = ?').get(PAYMENT_IDS[0]) as { status: string }).status, 'cancelled');
assert.equal((db.prepare('SELECT status FROM payments WHERE id = ?').get('real-pending') as { status: string }).status, 'pending');
assert.equal((db.prepare('SELECT status FROM payments WHERE id = ?').get('real-success') as { status: string }).status, 'success');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM support_msgs WHERE player_id = ?').get(bot1)!.n, 0);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM support_msgs WHERE player_id = ?').get(realLater)!.n, 1);
assert.ok(!db.prepare('SELECT 1 FROM partner_applications WHERE id = ?').get(guestApp));
assert.ok(db.prepare('SELECT 1 FROM partner_applications WHERE id = ?').get(realApp));
assert.deepEqual(incidentApply(db, Date.now(), env), { done: false, already: true }, 'runs only once');

// ---- 2-bosqich: keyin ochilgan hisoblar; 1-bosqich belgisi unga ta'sir qilmaydi ----
const late1 = player('late1', RUN2.register[0] + 30, { phone: '+998900000011' });
const late2 = player('late2', RUN2.register[21] + 20, { phone: '+998900000012' });
const lateReal = player('realNight', RUN2.register[10] + 90_000, { phone: '+998900000013' });
msg(late1, RUN2.support[0] + 10);
pay('late1-pay', late1, 'pending', RUN2.register[0] + 60_000);
const logs2: string[] = [];
runIncidentCleanup(db, { ...env, INCIDENT_CLEANUP: 'plan2' }, (s) => logs2.push(s));
assert.ok(logs2[0].startsWith('[incident] incident-2026-12-14b plan: players=2 skipped=0 applications=0 payments=1'), logs2[0]);
runIncidentCleanup(db, { ...env, INCIDENT_CLEANUP: 'apply2' }, (s) => logs2.push(s));
assert.equal(logs2.at(-1), '[incident] apply: {"done":true,"players":2,"applications":0,"payments":1}');
for (const id of [late1, late2]) assert.ok((db.prepare('SELECT nickname FROM players WHERE id = ?').get(id) as { nickname: string }).nickname.startsWith('deleted-'));
assert.equal((db.prepare('SELECT nickname FROM players WHERE id = ?').get(lateReal) as { nickname: string }).nickname, 'realNight');
assert.deepEqual(incidentApply(db, Date.now(), env, RUN2), { done: false, already: true });
console.log('incident: OK');
