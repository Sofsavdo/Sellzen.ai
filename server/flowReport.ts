import type { DatabaseSync } from 'node:sqlite';
import { TZ_OFFSET_MS, tzDay } from './day';
import { realPlayer, subPayment } from './realUsers';

/** Foydalanuvchi oqimi hisoboti: ro'yxatdan o'tgandan to'lovgacha qayerda to'xtab qolishadi, qayerdan chiqib ketishadi.
 *  Faqat yig'indi sonlar (shaxsiy ma'lumot yo'q) — admin panel «Oqim» bo'limi va server ishga tushgandagi [flow] log qatori uchun. */

const DAY = 86_400_000;
const pct = (a: number, b: number): number | null => (b > 0 ? Math.round((1000 * a) / b) / 10 : null);
const has = (db: DatabaseSync, table: string): boolean => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
const n = (db: DatabaseSync, sql: string, ...args: (string | number)[]): number => Number((db.prepare(sql).get(...args) as { n: number | null } | undefined)?.n ?? 0);

export interface FlowStep { key: string; label: string; users: number; pct: number | null; dropPct: number | null }
export interface FlowReport {
  days: number; from: number; to: number;
  signups: number;
  steps: FlowStep[];
  biggestLeak: { from: string; to: string; lost: number; dropPct: number } | null;
  /** 7+ kun oldin ro'yxatdan o'tgan va oxirgi 7 kunda faol bo'lmaganlar: ketishdan oldin necha kun faol bo'lgan */
  churn: { eligible: number; gone: number; goneNoActivity: number; byActiveDays: { bucket: string; users: number }[]; lastSource: { source: string; users: number }[] };
  lessons: { started: number; finished: number; completionPct: number | null };
  walls: { hits: number; users: number; byCourse: { course: string; users: number }[]; thenPricing: number; thenPaid: number };
  ai: { tutorUsers: number; evalUsers: number; byFeature: { feature: string; users: number }[] };
  games: { started: number; finished: number; registered: number; guests: number; byGame: { game: string; started: number; finished: number }[] };
  exits: { section: string; visits: number; shortVisits: number; avgSec: number }[];
  timeBySection: { section: string; minutes: number; users: number }[];
  payments: { status: string; attempts: number; users: number }[];
  guest: { key: string; unique: number }[];
}

const STEPS: [string, string][] = [
  ['signup', 'Ro‘yxatdan o‘tdi'],
  ['active', 'Biror mashq qildi (7 kun ichida)'],
  ['onboarding_done', 'Boshlang‘ich sozlamani tugatdi'],
  ['placement_done', 'Daraja testini topshirdi'],
  ['lesson_start', 'Dars boshladi'],
  ['lesson_done', 'Darsni tugatdi'],
  ['day2', 'Ikkinchi kuni qaytdi'],
  ['wall', 'Bepul chegaraga yetdi'],
  ['pricing_view', 'Tariflarni ko‘rdi'],
  ['checkout_start', 'To‘lovni boshladi'],
  ['paid', 'To‘ladi'],
  ['subscribed', 'Obuna sotib oldi'],
];

const GUEST_EVENTS = ['landing_view', 'signup_start', 'login_widget_missing', 'placement_start', 'placement_done', 'mock_guest_start', 'mock_guest_submit', 'mock_guest_signup_click', 'mock_guest_unlocked', 'pricing_view', 'checkout_start'];

export function flowReport(db: DatabaseSync, o: { days?: number } = {}, now = Date.now()): FlowReport {
  const days = Math.max(1, Math.min(180, Math.floor(o.days ?? 30) || 30));
  const to = now, from = now - days * DAY;
  const RP = realPlayer('p');
  const cohort = db.prepare(`SELECT p.id, p.created_at AS c FROM players p WHERE p.created_at >= ? AND p.created_at < ? AND ${RP}`).all(from, to) as { id: number; c: number }[];
  const created = new Map(cohort.map((u) => [u.id, u.c]));
  const signups = cohort.length;
  const users = (rows: { p: number; ts: number }[], within = Infinity): Set<number> => {
    const s = new Set<number>();
    for (const r of rows) { const c = created.get(r.p); if (c !== undefined && r.ts >= c && r.ts < c + within) s.add(r.p); }
    return s;
  };
  const cohortRows = (sql: string, ...args: (string | number)[]) => db.prepare(sql).all(from, to, ...args) as { p: number; ts: number }[];
  const xpRows = cohortRows(`SELECT x.player_id AS p, x.ts FROM xp_events x JOIN players p ON p.id = x.player_id WHERE p.created_at >= ? AND p.created_at < ? AND x.accepted > 0 AND x.source <> 'referral'`);
  const xpSrc = (src: string) => cohortRows(`SELECT x.player_id AS p, x.ts FROM xp_events x JOIN players p ON p.id = x.player_id WHERE p.created_at >= ? AND p.created_at < ? AND x.accepted > 0 AND x.source = ?`, src);
  const ueOk = has(db, 'user_events');
  const ue = (name: string) => (ueOk ? cohortRows('SELECT e.player_id AS p, e.first_ts AS ts FROM user_events e JOIN players p ON p.id = e.player_id WHERE p.created_at >= ? AND p.created_at < ? AND e.name = ?', name) : []);
  const wallRows = has(db, 'free_walls') ? cohortRows('SELECT w.player_id AS p, w.at AS ts FROM free_walls w JOIN players p ON p.id = w.player_id WHERE p.created_at >= ? AND p.created_at < ?') : [];
  const payRows = (extra: string) => cohortRows(`SELECT y.player_id AS p, COALESCE(y.paid_at, y.created_at) AS ts FROM payments y JOIN players p ON p.id = y.player_id WHERE p.created_at >= ? AND p.created_at < ?${extra}`);

  // ikkinchi kun: ro'yxatdan o'tgan kundan keyingi istalgan kunda faol bo'lgan
  const dayOf = (ts: number) => Math.floor((ts + TZ_OFFSET_MS) / DAY);
  const day2 = new Set<number>();
  for (const r of xpRows) { const c = created.get(r.p); if (c !== undefined && dayOf(r.ts) > dayOf(c)) day2.add(r.p); }

  const sets: Record<string, Set<number>> = {
    signup: new Set(cohort.map((u) => u.id)),
    active: users(xpRows, 7 * DAY),
    onboarding_done: users(ue('onboarding_done')),
    placement_done: users(xpSrc('placement')),
    lesson_start: users([...ue('lesson_start'), ...xpSrc('lesson')]),
    lesson_done: users(xpSrc('lesson')),
    day2,
    wall: users(wallRows),
    pricing_view: users(ue('pricing_view')),
    checkout_start: users([...ue('checkout_start'), ...payRows('')]),
    paid: users(payRows(" AND y.status = 'success'")),
    subscribed: users(payRows(` AND y.status = 'success' AND ${subPayment('y')}`)),
  };
  const steps: FlowStep[] = STEPS.map(([key, label], i) => {
    const u = sets[key]!.size, prev = i > 0 ? sets[STEPS[i - 1]![0]]!.size : u;
    return { key, label, users: u, pct: pct(u, signups), dropPct: i > 0 && prev > 0 ? Math.round((1000 * Math.max(0, prev - u)) / prev) / 10 : null };
  });
  // Eng katta yo'qotish: faqat ketma-ket (oldingisi kattaroq) qadamlar orasida, kamida 5 kishilik qadamdan
  let biggestLeak: FlowReport['biggestLeak'] = null;
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1]!, b = steps[i]!; const lost = a.users - b.users;
    if (a.users >= 5 && lost > 0 && (!biggestLeak || lost > biggestLeak.lost)) biggestLeak = { from: a.label, to: b.label, lost, dropPct: b.dropPct ?? 0 };
  }

  // Ketib qolganlar: kamida 7 kun oldin ro'yxatdan o'tgan, oxirgi 7 kunda faol emas
  const old = cohort.filter((u) => u.c < now - 7 * DAY);
  const activeDays = new Map<number, Set<number>>(), lastSrc = new Map<number, { ts: number; src: string }>();
  for (const r of db.prepare(`SELECT x.player_id AS p, x.ts, x.source AS s FROM xp_events x JOIN players p ON p.id = x.player_id WHERE p.created_at >= ? AND p.created_at < ? AND x.accepted > 0 AND x.source <> 'referral'`).all(from, to) as { p: number; ts: number; s: string }[]) {
    if (!activeDays.has(r.p)) activeDays.set(r.p, new Set()); activeDays.get(r.p)!.add(dayOf(r.ts));
    const l = lastSrc.get(r.p); if (!l || r.ts > l.ts) lastSrc.set(r.p, { ts: r.ts, src: r.s });
  }
  const gone = old.filter((u) => { const l = lastSrc.get(u.id); return !l || l.ts < now - 7 * DAY; });
  const bucketOf = (d: number) => (d === 0 ? '0' : d === 1 ? '1' : d <= 3 ? '2–3' : d <= 7 ? '4–7' : '8+');
  const buckets = new Map<string, number>(['0', '1', '2–3', '4–7', '8+'].map((b) => [b, 0]));
  const srcCount = new Map<string, number>();
  for (const u of gone) {
    buckets.set(bucketOf(activeDays.get(u.id)?.size ?? 0), (buckets.get(bucketOf(activeDays.get(u.id)?.size ?? 0)) ?? 0) + 1);
    const s = lastSrc.get(u.id)?.src ?? '(hech narsa)'; srcCount.set(s, (srcCount.get(s) ?? 0) + 1);
  }

  // Darslar: boshlangan va tugatilgan (barcha real o'quvchilar, davr ichida)
  const lStarted = ueOk ? n(db, `SELECT COUNT(DISTINCT e.player_id) AS n FROM user_events e JOIN players p ON p.id = e.player_id WHERE e.name = 'lesson_start' AND e.first_ts >= ? AND e.first_ts < ? AND ${RP}`, from, to) : 0;
  const lFinished = n(db, `SELECT COUNT(DISTINCT x.player_id) AS n FROM xp_events x JOIN players p ON p.id = x.player_id WHERE x.source = 'lesson' AND x.accepted > 0 AND x.ts >= ? AND x.ts < ? AND ${RP}`, from, to);

  // Bepul chegara: kim urildi, keyin tariflarni ko'rdi, keyin to'ladi (davr ichidagi barcha real o'quvchilar)
  const walls: FlowReport['walls'] = { hits: 0, users: 0, byCourse: [], thenPricing: 0, thenPaid: 0 };
  if (has(db, 'free_walls')) {
    walls.hits = n(db, `SELECT COUNT(*) AS n FROM free_walls w JOIN players p ON p.id = w.player_id WHERE w.at >= ? AND w.at < ? AND ${RP}`, from, to);
    walls.users = n(db, `SELECT COUNT(DISTINCT w.player_id) AS n FROM free_walls w JOIN players p ON p.id = w.player_id WHERE w.at >= ? AND w.at < ? AND ${RP}`, from, to);
    walls.byCourse = (db.prepare(`SELECT w.course, COUNT(DISTINCT w.player_id) AS users FROM free_walls w JOIN players p ON p.id = w.player_id WHERE w.at >= ? AND w.at < ? AND ${RP} GROUP BY w.course ORDER BY users DESC LIMIT 12`).all(from, to) as { course: string; users: number }[]).map((r) => ({ course: String(r.course), users: Number(r.users) }));
    const firstWall = `(SELECT w.player_id AS pid, MIN(w.at) AS at FROM free_walls w JOIN players p ON p.id = w.player_id WHERE w.at >= ? AND w.at < ? AND ${RP} GROUP BY w.player_id)`;
    if (ueOk) walls.thenPricing = n(db, `SELECT COUNT(*) AS n FROM ${firstWall} fw WHERE EXISTS (SELECT 1 FROM user_events e WHERE e.player_id = fw.pid AND e.name = 'pricing_view' AND e.first_ts >= fw.at - 86400000)`, from, to);
    walls.thenPaid = n(db, `SELECT COUNT(*) AS n FROM ${firstWall} fw WHERE EXISTS (SELECT 1 FROM payments y WHERE y.player_id = fw.pid AND y.status = 'success' AND COALESCE(y.paid_at, y.created_at) >= fw.at)`, from, to);
  }

  const aiBy = (db.prepare(`SELECT e.feature, COUNT(DISTINCT e.player_id) AS users FROM ai_cost_events e JOIN players p ON p.id = e.player_id WHERE e.ts >= ? AND e.ts < ? AND ${RP} GROUP BY e.feature ORDER BY users DESC`).all(from, to) as { feature: string; users: number }[]).map((r) => ({ feature: String(r.feature), users: Number(r.users) }));
  const ai = {
    tutorUsers: n(db, `SELECT COUNT(DISTINCT e.player_id) AS n FROM ai_cost_events e JOIN players p ON p.id = e.player_id WHERE e.feature IN ('coach', 'live') AND e.ts >= ? AND e.ts < ? AND ${RP}`, from, to),
    evalUsers: n(db, `SELECT COUNT(DISTINCT e.player_id) AS n FROM ai_cost_events e JOIN players p ON p.id = e.player_id WHERE e.feature IN ('writing_eval', 'speaking_eval') AND e.ts >= ? AND e.ts < ? AND ${RP}`, from, to),
    byFeature: aiBy,
  };

  const games: FlowReport['games'] = { started: 0, finished: 0, registered: 0, guests: 0, byGame: [] };
  if (has(db, 'game_plays')) {
    const g = db.prepare('SELECT COUNT(*) AS s, SUM(finished_at IS NOT NULL) AS f, COUNT(DISTINCT player_id) AS r, SUM(player_id IS NULL) AS gu FROM game_plays WHERE started_at >= ? AND started_at < ?').get(from, to) as { s: number; f: number | null; r: number; gu: number | null };
    Object.assign(games, { started: Number(g.s), finished: Number(g.f ?? 0), registered: Number(g.r), guests: Number(g.gu ?? 0) });
    games.byGame = (db.prepare('SELECT game, COUNT(*) AS s, SUM(finished_at IS NOT NULL) AS f FROM game_plays WHERE started_at >= ? AND started_at < ? GROUP BY game ORDER BY s DESC').all(from, to) as { game: string; s: number; f: number | null }[]).map((r) => ({ game: String(r.game), started: Number(r.s), finished: Number(r.f ?? 0) }));
  }

  let exits: FlowReport['exits'] = [], timeBySection: FlowReport['timeBySection'] = [];
  if (has(db, 'act_visit')) {
    // faqat ro'yxatdan o'tganlar (xodimlarsiz); 30 soniyadan qisqa tashrif — «kirib, darrov chiqdi»
    exits = (db.prepare(`SELECT COALESCE(v.exit_section, '(noma’lum)') AS section, COUNT(*) AS visits, SUM(v.secs < 30) AS short, AVG(v.secs) AS avg FROM act_visit v WHERE v.start >= ? AND v.start < ? AND v.pid IS NOT NULL AND v.pid NOT IN (SELECT id FROM players WHERE role IS NOT NULL) GROUP BY section ORDER BY visits DESC LIMIT 20`).all(from, to) as { section: string; visits: number; short: number | null; avg: number | null }[])
      .map((r) => ({ section: String(r.section), visits: Number(r.visits), shortVisits: Number(r.short ?? 0), avgSec: Math.round(Number(r.avg ?? 0)) }));
  }
  if (has(db, 'act_sec')) {
    timeBySection = (db.prepare("SELECT section, SUM(secs) AS s, COUNT(DISTINCT who) AS u FROM act_sec WHERE day >= ? AND who LIKE 'p%' AND who NOT IN (SELECT 'p' || id FROM players WHERE role IS NOT NULL) GROUP BY section ORDER BY s DESC LIMIT 20").all(tzDay(from)) as { section: string; s: number; u: number }[])
      .map((r) => ({ section: String(r.section), minutes: Math.round(Number(r.s) / 60), users: Number(r.u) }));
  }

  const payments = (db.prepare(`SELECT y.status, COUNT(*) AS a, COUNT(DISTINCT y.player_id) AS u FROM payments y JOIN players p ON p.id = y.player_id WHERE y.created_at >= ? AND y.created_at < ? AND ${RP} GROUP BY y.status ORDER BY a DESC`).all(from, to) as { status: string; a: number; u: number }[])
    .map((r) => ({ status: String(r.status), attempts: Number(r.a), users: Number(r.u) }));

  let guest: FlowReport['guest'] = [];
  if (has(db, 'events_unique')) {
    const got = new Map((db.prepare(`SELECT name, COUNT(DISTINCT vid) AS u FROM events_unique WHERE day >= ? AND name IN (${GUEST_EVENTS.map(() => '?').join(',')}) GROUP BY name`).all(tzDay(from), ...GUEST_EVENTS) as { name: string; u: number }[]).map((r) => [r.name, Number(r.u)]));
    guest = GUEST_EVENTS.map((k) => ({ key: k, unique: got.get(k) ?? 0 }));
  }

  return {
    days, from, to, signups, steps, biggestLeak,
    churn: { eligible: old.length, gone: gone.length, goneNoActivity: gone.filter((u) => !lastSrc.has(u.id)).length, byActiveDays: [...buckets].map(([bucket, users]) => ({ bucket, users })), lastSource: [...srcCount].map(([source, users]) => ({ source, users })).sort((a, b) => b.users - a.users).slice(0, 10) },
    lessons: { started: lStarted, finished: lFinished, completionPct: pct(lFinished, lStarted) },
    walls, ai, games, exits, timeBySection, payments, guest,
  };
}

/** Log uchun ixcham ko'rinish (faqat sonlar) */
export function flowSummary(r: FlowReport): Record<string, unknown> {
  return {
    days: r.days, signups: r.signups,
    steps: Object.fromEntries(r.steps.map((s) => [s.key, s.users])),
    leak: r.biggestLeak ? `${r.biggestLeak.from} -> ${r.biggestLeak.to}: -${r.biggestLeak.lost} (${r.biggestLeak.dropPct}%)` : null,
    churn: { eligible: r.churn.eligible, gone: r.churn.gone, noActivity: r.churn.goneNoActivity, byDays: Object.fromEntries(r.churn.byActiveDays.map((b) => [b.bucket, b.users])), lastSrc: Object.fromEntries(r.churn.lastSource.map((s) => [s.source, s.users])) },
    lessons: r.lessons, walls: { hits: r.walls.hits, users: r.walls.users, thenPricing: r.walls.thenPricing, thenPaid: r.walls.thenPaid, byCourse: Object.fromEntries(r.walls.byCourse.map((c) => [c.course, c.users])) },
    ai: { tutor: r.ai.tutorUsers, eval: r.ai.evalUsers, by: Object.fromEntries(r.ai.byFeature.map((f) => [f.feature, f.users])) },
    games: { started: r.games.started, finished: r.games.finished, guests: r.games.guests, by: Object.fromEntries(r.games.byGame.map((g) => [g.game, `${g.finished}/${g.started}`])) },
    exits: Object.fromEntries(r.exits.slice(0, 12).map((e) => [e.section, `${e.visits}/${e.shortVisits}/${e.avgSec}s`])),
    time: Object.fromEntries(r.timeBySection.slice(0, 12).map((t) => [t.section, `${t.minutes}m/${t.users}u`])),
    pay: Object.fromEntries(r.payments.map((p) => [p.status, `${p.attempts}/${p.users}u`])),
    guest: Object.fromEntries(r.guest.map((g) => [g.key, g.unique])),
  };
}
