// 2026-12-14 hujumidan keyin bir martalik tozalash (87.192.233.125 va 87.192.233.106).
// Bazada IP saqlanmaydi, shuning uchun hujumchi yozuvlari Railway HTTP loglaridagi muvaffaqiyatli so'rovlar vaqti (±3 s)
// va to'lov identifikatorlari bo'yicha topiladi. Faqat shu kuni 12:00 UTC dan keyin yaratilgan, Telegram/Google ulanmagan,
// muvaffaqiyatli to'lovi yo'q va xodim roli (admin, metodist, o'qituvchi, sotuv) bo'lmagan hisoblar o'chiriladi.
// Ishga tushirish: Railway'da INCIDENT_CLEANUP=plan (faqat ro'yxatni logga yozadi) yoki =apply (bir marta bajaradi).
import type { DatabaseSync } from 'node:sqlite';
import { roleOf, tx } from './db';
import { erasePlayer } from './erase';

export const INCIDENT = 'incident-2026-12-14';
const DAY = '2026-12-14T';
const at = (hms: string): number => Date.parse(`${DAY}${hms}Z`);
const SLACK_MS = 3000;
const SINCE = at('12:00:00.000');
const UNTIL = at('17:30:00.000');

/** /api/auth/phone/register — 2xx (44 ta). */
export const REGISTER_AT = ['12:43:03.021', '13:27:49.545', '14:04:11.943',
  '14:05:08.262', '14:05:08.906', '14:05:09.557', '14:05:10.327', '14:05:10.985', '14:05:11.662', '14:05:12.279', '14:05:12.914', '14:05:13.543', '14:05:14.210',
  '14:08:02.113', '14:08:02.458', '14:08:03.102', '14:08:03.486', '14:08:03.817', '14:08:04.152', '14:08:04.493', '14:08:04.856', '14:08:05.225',
  '14:10:31.530', '14:12:11.106', '14:12:12.128', '14:12:12.467', '14:17:24.440', '14:17:50.817', '14:18:46.494', '14:20:36.758', '14:49:22.192', '14:54:05.010',
  '15:04:44.891', '15:31:44.457', '15:37:13.241', '15:37:17.333', '15:37:21.420', '15:37:25.636', '15:37:30.889', '15:38:19.654', '15:40:29.117', '15:40:30.659',
  '16:28:57.788', '16:28:58.924'].map(at);

/** /api/support/send — 2xx. */
export const SUPPORT_AT = ['14:22:13.688', '14:24:12.526', '14:27:18.415', '14:32:55.855', '14:52:52.308', '14:54:13.905', '14:54:15.142', '14:54:16.349', '15:14:17.303',
  '15:17:46.296', '15:17:47.089', '15:17:48.163', '15:17:48.923', '15:17:49.754', '15:17:53.531', '15:17:54.327', '15:17:55.086', '15:17:55.894', '15:17:56.698',
  '15:18:00.508', '15:18:01.262', '15:18:02.211', '15:18:10.951', '15:18:11.743', '15:18:12.907', '15:18:13.714', '15:18:14.439',
  '15:52:25.418', '15:52:26.817', '15:52:27.914', '15:52:29.043', '15:52:30.174', '15:52:31.454', '15:52:32.697', '15:52:33.823', '15:52:34.948', '15:52:36.063', '15:52:37.259',
  '16:14:19.350', '16:17:46.585', '16:17:57.751', '16:18:08.924', '16:18:19.894', '16:18:30.885', '16:18:42.402', '16:18:54.119',
  '16:19:05.222', '16:19:16.257', '16:19:27.437', '16:19:38.570', '16:19:49.600', '16:20:00.887', '16:20:11.822', '16:20:22.649', '16:20:33.616', '16:20:44.274', '16:28:28.342'].map(at);

/** /api/partners/apply — 2xx (16 ta, mehmon ham bo'lishi mumkin). */
export const APPLY_AT = ['13:14:45.969', '13:14:46.274', '13:14:46.714', '13:14:48.201', '13:15:11.462', '13:15:11.828', '13:15:12.488', '13:15:13.088', '13:15:13.401', '13:15:13.779',
  '13:15:44.985', '13:15:45.341', '13:15:46.332', '13:15:46.667', '13:15:47.004', '15:41:05.506'].map(at);

/** Hujumchi ochgan/«to'ladim» bosgan yoki bekor qilgan to'lovlar. */
export const PAYMENT_IDS = ['e416ed07ecab92b6e5334966', '7445bc1ac18a01cf49626f0b', '6b439b5f2ae7bf77276397ba', 'bb26c1a605b7c96a55d0e512',
  'c7a80b7bd6a008bec71b350b', '888e88dc89b3f0843f6816c0', '96746a691b79780d1a52cea5'];

export interface IncidentRun { name: string; since: number; until: number; register: number[]; support: number[]; apply: number[]; paymentIds: string[] }
export const RUN1: IncidentRun = { name: INCIDENT, since: SINCE, until: UNTIL, register: REGISTER_AT, support: SUPPORT_AT, apply: APPLY_AT, paymentIds: PAYMENT_IDS };

/** 2-bosqich: 17:45 UTC dan IP'lar butunlay bloklangungacha (2026-12-15 02:45 UTC) hujumchi ochgan hisoblar va yozgan xabarlar. */
const at2 = (d: string, hms: string): number => Date.parse(`2026-12-${d}T${hms}Z`);
export const RUN2: IncidentRun = {
  name: `${INCIDENT}b`, since: at2('14', '17:45:00.000'), until: at2('15', '02:46:00.000'),
  register: [['14', '17:51:57.095'], ['14', '18:04:01.491'], ['14', '18:32:30.401'], ['14', '18:32:51.390'],
    ['14', '20:01:19.793'], ['14', '20:01:20.389'], ['14', '20:01:20.949'], ['14', '20:01:21.598'], ['14', '20:01:22.125'],
    ['14', '21:02:04.402'], ['14', '21:02:28.383'], ['14', '21:02:30.932'], ['14', '22:07:30.571'], ['14', '23:13:11.815'], ['14', '23:55:16.667'],
    ['15', '00:01:07.807'], ['15', '00:01:43.713'], ['15', '00:02:13.730'], ['15', '00:02:37.504'], ['15', '00:17:45.387'], ['15', '02:04:32.440'], ['15', '02:05:22.151']].map(([d, t]) => at2(d, t)),
  support: [['14', '20:25:35.034'], ['14', '20:25:37.567'], ['14', '20:25:39.993'], ['14', '20:25:42.078'], ['14', '20:30:28.498'], ['14', '20:33:56.605'], ['14', '20:34:28.347'],
    ['14', '20:36:04.297'], ['14', '20:36:05.177'], ['14', '20:36:05.906'], ['14', '20:36:07.747'], ['14', '20:36:11.758'], ['14', '20:39:14.041'], ['14', '20:39:14.836'],
    ['14', '23:22:23.156'], ['14', '23:22:57.630'], ['14', '23:23:45.855'], ['14', '23:23:49.149'], ['14', '23:23:53.180'], ['14', '23:24:57.653'], ['14', '23:25:00.345'],
    ['14', '23:25:02.678'], ['14', '23:25:05.619'], ['14', '23:25:08.244'], ['14', '23:25:10.574'], ['14', '23:25:39.940'], ['14', '23:25:41.894'],
    ['15', '00:54:30.770'], ['15', '00:55:05.326'], ['15', '01:55:09.435'], ['15', '01:55:30.722']].map(([d, t]) => at2(d, t)),
  apply: [], paymentIds: [],
};

const near = (t: number, list: number[]): boolean => list.some((x) => Math.abs(t - x) <= SLACK_MS);
const cols = (db: DatabaseSync, t: string): string[] => (db.prepare(`PRAGMA table_info("${t}")`).all() as { name: string }[]).map((c) => c.name);
const hasTable = (db: DatabaseSync, t: string): boolean => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
const mask = (p: string | null): string => (p ? `${p.slice(0, 4)}…${p.slice(-2)}` : '-');

export interface IncidentPlan {
  players: { id: number; nickname: string; phone: string; createdAt: string; role: string | null; why: string[] }[];
  skipped: { id: number; nickname: string; reason: string }[];
  applications: { id: number; name: string; playerId: number | null; createdAt: string }[];
  payments: { id: string; playerId: number; status: string; claimed: boolean }[];
}

export function incidentPlan(db: DatabaseSync, env: NodeJS.ProcessEnv = process.env, run: IncidentRun = RUN1): IncidentPlan {
  const { since: SINCE, until: UNTIL, register: REGISTER_AT, support: SUPPORT_AT, apply: APPLY_AT, paymentIds: PAYMENT_IDS } = run;
  const pc = cols(db, 'players');
  const why = new Map<number, Set<string>>();
  const add = (id: number, w: string) => { if (!why.has(id)) why.set(id, new Set()); why.get(id)!.add(w); };
  if (pc.includes('phone')) {
    for (const r of db.prepare('SELECT id, created_at FROM players WHERE phone IS NOT NULL AND created_at BETWEEN ? AND ?').all(SINCE, UNTIL) as { id: number; created_at: number }[]) if (near(r.created_at, REGISTER_AT)) add(r.id, 'register');
  }
  if (hasTable(db, 'support_msgs')) {
    for (const r of db.prepare("SELECT player_id, created_at FROM support_msgs WHERE dir = 'in' AND created_at BETWEEN ? AND ?").all(SINCE, UNTIL) as { player_id: number; created_at: number }[]) if (near(r.created_at, SUPPORT_AT)) add(r.player_id, 'support');
  }
  const ph = PAYMENT_IDS.length ? PAYMENT_IDS.map(() => '?').join(',') : 'NULL';
  const payRows = db.prepare(`SELECT id, player_id FROM payments WHERE id IN (${ph})`).all(...PAYMENT_IDS) as { id: string; player_id: number }[];
  for (const r of payRows) add(r.player_id, 'payment');
  const apps = hasTable(db, 'partner_applications')
    ? (db.prepare('SELECT id, name, player_id, created_at FROM partner_applications WHERE created_at BETWEEN ? AND ?').all(SINCE, UNTIL) as { id: number; name: string; player_id: number | null; created_at: number }[]).filter((a) => near(a.created_at, APPLY_AT))
    : [];
  for (const a of apps) if (a.player_id !== null) add(a.player_id, 'apply');

  const plan: IncidentPlan = { players: [], skipped: [], applications: apps.map((a) => ({ id: a.id, name: a.name, playerId: a.player_id, createdAt: new Date(a.created_at).toISOString() })), payments: [] };
  const sel = `SELECT id, nickname, created_at${pc.includes('phone') ? ', phone' : ''}${pc.includes('tg_id') ? ', tg_id' : ''}${pc.includes('google_sub') ? ', google_sub' : ''} FROM players WHERE id = ?`;
  for (const [id, w] of [...why].sort((a, b) => a[0] - b[0])) {
    const p = db.prepare(sel).get(id) as { id: number; nickname: string; created_at: number; phone?: string | null; tg_id?: number | null; google_sub?: string | null } | undefined;
    if (!p) continue;
    const role = roleOf(db, id, env);
    const paid = db.prepare("SELECT 1 FROM payments WHERE player_id = ? AND status = 'success'").get(id);
    const reason = p.created_at < SINCE ? 'created before the attack'
      : p.tg_id ? 'has Telegram' : p.google_sub ? 'has Google'
      : paid ? 'has a successful payment'
      : role && role !== 'creator' ? `staff role ${role}` : '';
    if (reason) { plan.skipped.push({ id, nickname: p.nickname, reason }); continue; }
    plan.players.push({ id, nickname: p.nickname, phone: mask(p.phone ?? null), createdAt: new Date(p.created_at).toISOString(), role, why: [...w] });
  }
  const ids = plan.players.map((p) => p.id);
  const pays = db.prepare(`SELECT id, player_id, status${cols(db, 'payments').includes('claimed_at') ? ', claimed_at' : ''} FROM payments WHERE id IN (${ph})${ids.length ? ` OR player_id IN (${ids.map(() => '?').join(',')})` : ''}`).all(...PAYMENT_IDS, ...ids) as { id: string; player_id: number; status: string; claimed_at?: number | null }[];
  plan.payments = pays.filter((r) => r.status !== 'success').map((r) => ({ id: r.id, playerId: r.player_id, status: r.status, claimed: !!r.claimed_at }));
  return plan;
}

const ensureRuns = (db: DatabaseSync) => db.exec('CREATE TABLE IF NOT EXISTS incident_runs (name TEXT PRIMARY KEY, at INTEGER NOT NULL, result TEXT NOT NULL)');

/** Bir marta: to'lovlar bekor, arizalar o'chiriladi, hisoblar erasePlayer bilan anonimlashtiriladi. Qayta chaqirilsa hech narsa qilmaydi. */
export function incidentApply(db: DatabaseSync, now = Date.now(), env: NodeJS.ProcessEnv = process.env, run: IncidentRun = RUN1): { done: boolean; players: number; applications: number; payments: number } | { done: false; already: true } {
  ensureRuns(db);
  if (db.prepare('SELECT 1 FROM incident_runs WHERE name = ?').get(run.name)) return { done: false, already: true };
  const plan = incidentPlan(db, env, run);
  const res = { done: true, players: 0, applications: 0, payments: 0 };
  tx(db, () => {
    for (const p of plan.payments) res.payments += Number(db.prepare("UPDATE payments SET status = 'cancelled', note = ? WHERE id = ? AND status <> 'success'").run(run.name, p.id).changes);
    for (const a of plan.applications) res.applications += Number(db.prepare('DELETE FROM partner_applications WHERE id = ?').run(a.id).changes);
  });
  for (const p of plan.players) {
    db.prepare("UPDATE players SET role = NULL WHERE id = ? AND role = 'creator'").run(p.id);
    erasePlayer(db, p.id);
    res.players++;
  }
  db.prepare('INSERT INTO incident_runs (name, at, result) VALUES (?, ?, ?)').run(run.name, now, JSON.stringify(res));
  return res;
}

/** Ishga tushganda: INCIDENT_CLEANUP=plan|apply — 1-bosqich, plan2|apply2 — 2-bosqich (ro'yxat logga / bir marta bajarish). */
export function runIncidentCleanup(db: DatabaseSync, env: NodeJS.ProcessEnv = process.env, log: (s: string) => void = console.log): void {
  const mode = (env.INCIDENT_CLEANUP ?? '').trim();
  const run = mode === 'plan' || mode === 'apply' ? RUN1 : mode === 'plan2' || mode === 'apply2' ? RUN2 : null;
  if (!run) return;
  try {
    const plan = incidentPlan(db, env, run);
    log(`[incident] ${run.name} plan: players=${plan.players.length} skipped=${plan.skipped.length} applications=${plan.applications.length} payments=${plan.payments.length}`);
    for (const p of plan.players) log(`[incident] player id=${p.id} nick=${JSON.stringify(p.nickname.slice(0, 30))} phone=${p.phone} created=${p.createdAt} role=${p.role ?? '-'} why=${p.why.join('+')}`);
    for (const s of plan.skipped) log(`[incident] skip id=${s.id} nick=${JSON.stringify(s.nickname.slice(0, 30))} reason=${s.reason}`);
    for (const a of plan.applications) log(`[incident] application id=${a.id} player=${a.playerId ?? 'guest'} created=${a.createdAt}`);
    for (const p of plan.payments) log(`[incident] payment id=${p.id} player=${p.playerId} status=${p.status} claimed=${p.claimed}`);
    if (mode.startsWith('apply')) log(`[incident] apply: ${JSON.stringify(incidentApply(db, Date.now(), env, run))}`);
  } catch (e) { log(`[incident] failed: ${(e as Error).message}`); }
}
