// Xarajat va daromad tahlili (admin): kim qancha AI xarajat qilmoqda, qaysi funksiyalar pul yeydi, kunlik foyda/zarar va 1/3/6 oylik prognoz.
// Daromad — muvaffaqiyatli to'lovlar (so'm, to'langan kun bo'yicha, chegirmadan keyingi haqiqiy summa). AI xarajati — ai_cost_events (USD).
// USD→so'm kursi va boshqa oylik xarajat (hosting va h.k.) admin tomonidan kiritiladi: biz taxmin qilmaymiz.
import type { DatabaseSync } from 'node:sqlite';
import { tzDay, tzDayStart } from './day';

const DAY = 86_400_000;
export type PlanFilter = 'all' | 'free' | 'paid';
const PAID = "EXISTS (SELECT 1 FROM payments pp WHERE pp.player_id = e.player_id AND pp.status = 'success')";

export interface UserCost { playerId: number | null; nickname: string; paid: boolean; today: number; week: number; month: number; period: number; allTime: number; events: number; topFeature: string | null; joinedAt: number | null; revenueUzs: number }
export interface FeatureCost { feature: string; cost: number; events: number; users: number; costPerUser: number; freeCost: number; paidCost: number }
export interface CostReport { days: number; totals: { period: number; today: number; week: number; month: number; freeCost: number; paidCost: number; freeSharePct: number; users: number }; users: UserCost[]; features: FeatureCost[]; allFeatures: string[] }

const r6 = (n: number): number => Math.round(n * 1e6) / 1e6;
/** Foydalanuvchi bo'yicha AI xarajat: bugun / 7 kun / 30 kun / tanlangan davr / kirgandan beri (USD). Filtr: funksiya, bepul|to'lovchi, laqab. */
export function costReport(db: DatabaseSync, o: { days?: number; feature?: string; plan?: PlanFilter; q?: string }, now = Date.now()): CostReport {
  const days = Math.max(1, Math.min(180, Math.floor(o.days ?? 30) || 30));
  const today = tzDay(now), week = tzDay(now - 6 * DAY), month = tzDay(now - 29 * DAY), period = tzDay(now - (days - 1) * DAY);
  const feat = String(o.feature ?? '').slice(0, 40), plan: PlanFilter = o.plan === 'free' || o.plan === 'paid' ? o.plan : 'all', q = String(o.q ?? '').trim().slice(0, 40);
  const where: string[] = ['1=1']; const args: (string | number)[] = [];
  if (feat) { where.push('e.feature = ?'); args.push(feat); }
  if (plan === 'paid') where.push(PAID); else if (plan === 'free') where.push(`NOT ${PAID}`);
  if (q) { where.push("lower(p.nickname) LIKE lower(?) ESCAPE '\\'"); args.push(`%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`); }
  const W = where.join(' AND ');
  const rows = db.prepare(`SELECT e.player_id AS pid, p.nickname AS nick, p.created_at AS joined,
      SUM(CASE WHEN e.day = ? THEN e.cost_usd ELSE 0 END) AS today, SUM(CASE WHEN e.day >= ? THEN e.cost_usd ELSE 0 END) AS week,
      SUM(CASE WHEN e.day >= ? THEN e.cost_usd ELSE 0 END) AS month, SUM(CASE WHEN e.day >= ? THEN e.cost_usd ELSE 0 END) AS period,
      SUM(e.cost_usd) AS alltime, COUNT(*) AS events, ${PAID} AS paid,
      (SELECT COALESCE(SUM(COALESCE(hamyon_amount, amount)), 0) FROM payments pp WHERE pp.player_id = e.player_id AND pp.status = 'success') AS rev
    FROM ai_cost_events e LEFT JOIN players p ON p.id = e.player_id WHERE ${W}
    GROUP BY e.player_id HAVING period > 0 ORDER BY period DESC LIMIT 200`).all(today, week, month, period, ...args) as { pid: number | null; nick: string | null; joined: number | null; today: number; week: number; month: number; period: number; alltime: number; events: number; paid: number; rev: number }[];
  const topQ = db.prepare('SELECT feature, SUM(cost_usd) AS c FROM ai_cost_events WHERE player_id IS ? AND day >= ? GROUP BY feature ORDER BY c DESC LIMIT 1');
  const users: UserCost[] = rows.map((r) => ({ playerId: r.pid, nickname: r.nick ?? 'tizim', paid: !!r.paid, today: r6(r.today), week: r6(r.week), month: r6(r.month), period: r6(r.period), allTime: r6(r.alltime), events: r.events, topFeature: (topQ.get(r.pid, period) as { feature: string } | undefined)?.feature ?? null, joinedAt: r.joined, revenueUzs: r.rev }));
  const fr = db.prepare(`SELECT e.feature AS f, SUM(e.cost_usd) AS c, COUNT(*) AS n, COUNT(DISTINCT e.player_id) AS u,
      SUM(CASE WHEN ${PAID} THEN e.cost_usd ELSE 0 END) AS pc
    FROM ai_cost_events e LEFT JOIN players p ON p.id = e.player_id WHERE ${W} AND e.day >= ? GROUP BY e.feature ORDER BY c DESC`).all(...args, period) as { f: string; c: number; n: number; u: number; pc: number }[];
  const features: FeatureCost[] = fr.map((r) => ({ feature: r.f, cost: r6(r.c), events: r.n, users: r.u, costPerUser: r6(r.u ? r.c / r.u : 0), paidCost: r6(r.pc), freeCost: r6(r.c - r.pc) }));
  // Jami summalar jadvaldagi 200 qatordan emas, barcha xarajatlardan (aks holda ko'p foydalanuvchida jami past chiqadi)
  const tot = db.prepare(`SELECT SUM(CASE WHEN e.day = ? THEN e.cost_usd ELSE 0 END) AS today, SUM(CASE WHEN e.day >= ? THEN e.cost_usd ELSE 0 END) AS week,
      SUM(CASE WHEN e.day >= ? THEN e.cost_usd ELSE 0 END) AS month, SUM(CASE WHEN e.day >= ? THEN e.cost_usd ELSE 0 END) AS period,
      COUNT(DISTINCT CASE WHEN e.day >= ? THEN COALESCE(e.player_id, -1) END) AS users
    FROM ai_cost_events e LEFT JOIN players p ON p.id = e.player_id WHERE ${W}`).get(today, week, month, period, period, ...args) as { today: number | null; week: number | null; month: number | null; period: number | null; users: number };
  const sum = (k: 'today' | 'week' | 'month' | 'period') => r6(tot[k] ?? 0);
  const paidCost = r6(features.reduce((a, f) => a + f.paidCost, 0)), freeCost = r6(features.reduce((a, f) => a + f.freeCost, 0));
  const all = db.prepare('SELECT DISTINCT feature FROM ai_cost_events ORDER BY feature').all() as { feature: string }[];
  return { days, totals: { period: sum('period'), today: sum('today'), week: sum('week'), month: sum('month'), freeCost, paidCost, freeSharePct: freeCost + paidCost ? Math.round((1000 * freeCost) / (freeCost + paidCost)) / 10 : 0, users: tot.users }, users, features, allFeatures: all.map((x) => x.feature) };
}

export interface DayFin { day: string; revenueUzs: number; payments: number; aiUsd: number; aiUzs: number; fixedUzs: number; profitUzs: number; dau: number; costPerDauUzs: number; revenuePerDauUzs: number }
export interface Scenario { rev: number; cost: number; fixed: number; profit: number }
export interface Forecast { basis: { daysUsed: number; avgRevPerDay: number; avgCostPerDay: number; weeklyGrowthRev: number; weeklyGrowthCost: number; confidence: 'low' | 'medium' | 'good' }; horizons: { days: 30 | 90 | 180; conservative: Scenario; base: Scenario; optimistic: Scenario }[] }
export interface FinanceReport { days: number; usdRate: number; fixedMonthlyUzs: number; series: DayFin[]; totals: { revenueUzs: number; aiUzs: number; aiUsd: number; fixedUzs: number; profitUzs: number; payments: number; payers: number; lossDays: number; profitDays: number; avgDau: number; revenuePerDauUzs: number; costPerDauUzs: number }; forecast: Forecast; trackingSince: string | null }

const avg = (a: number[]): number => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const clip = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
/** Haftalik o'sish: oxirgi 7 kun o'rtachasi oldingi 7 kunga nisbatan; ma'lumot yetmasa yoki oldingi 0 bo'lsa — 0. Haftasiga ±30% bilan cheklanadi. */
export function weeklyGrowth(daily: number[]): number {
  if (daily.length < 14) return 0;
  const a = avg(daily.slice(-7)), b = avg(daily.slice(-14, -7));
  return b > 0 ? clip((a - b) / b, -0.3, 0.3) : 0;
}
function project(base: number, weekly: number, days: number): number {
  let s = 0; for (let d = 1; d <= days; d++) s += base * Math.pow(1 + weekly, d / 7); return s;
}
/** Prognoz: asos — oxirgi 14 kun o'rtachasi; uch senariy (pasayish davom etsa / o'sishning yarmi / o'sish to'liq). Daromad va xarajat alohida o'sadi. Kafolat emas. */
export function forecast(rev: number[], cost: number[], fixedPerDay: number): Forecast {
  const n = rev.length, last = (a: number[]) => a.slice(-Math.min(14, a.length));
  const baseRev = avg(last(rev)), baseCost = avg(last(cost));
  const gRev = weeklyGrowth(rev), gCost = weeklyGrowth(cost);
  const mk = (days: 30 | 90 | 180, kr: (g: number) => number, kc: (g: number) => number): Scenario => {
    const r = project(baseRev, kr(gRev), days), c = project(baseCost, kc(gCost), days), f = fixedPerDay * days;
    return { rev: Math.round(r), cost: Math.round(c), fixed: Math.round(f), profit: Math.round(r - c - f) };
  };
  const horizons = ([30, 90, 180] as const).map((days) => ({
    days,
    conservative: mk(days, (g) => Math.min(g, 0), (g) => Math.max(g, 0)),   // daromad tushsa tushadi, xarajat o'ssa o'sadi
    base: mk(days, (g) => g * 0.5, (g) => g * 0.5),
    optimistic: mk(days, (g) => Math.max(g, 0), (g) => Math.min(g, 0)),     // daromad o'sadi, xarajat o'smaydi
  }));
  return { basis: { daysUsed: n, avgRevPerDay: Math.round(baseRev), avgCostPerDay: Math.round(baseCost), weeklyGrowthRev: Math.round(gRev * 1000) / 10, weeklyGrowthCost: Math.round(gCost * 1000) / 10, confidence: n < 14 ? 'low' : n < 45 ? 'medium' : 'good' }, horizons };
}

/** Kunlik daromad, AI xarajat, foyda/zarar, faol foydalanuvchi (DAU) bo'yicha ko'rsatkichlar va prognoz. */
export function financeReport(db: DatabaseSync, o: { days?: number; usdRate: number; fixedMonthlyUzs?: number }, now = Date.now()): FinanceReport {
  const days = Math.max(7, Math.min(180, Math.floor(o.days ?? 30) || 30));
  const rate = Number.isFinite(o.usdRate) && o.usdRate > 0 ? o.usdRate : 0;
  const fixedMonthly = Math.max(0, Number(o.fixedMonthlyUzs) || 0), fixedDay = fixedMonthly / 30;
  const start = tzDayStart(now) - (days - 1) * DAY, from = tzDay(start);
  const revQ = db.prepare("SELECT paid_at AS t, COALESCE(hamyon_amount, amount) AS a, player_id AS p FROM payments WHERE status = 'success' AND paid_at >= ?").all(start) as { t: number; a: number; p: number }[];
  const aiQ = db.prepare('SELECT day, SUM(cost_usd) AS c FROM ai_cost_events WHERE day >= ? GROUP BY day').all(from) as { day: string; c: number }[];
  let dauQ: { day: string; n: number }[] = [], since: string | null = null;
  try { dauQ = db.prepare("SELECT day, COUNT(DISTINCT who) AS n FROM act_sec WHERE day >= ? AND who LIKE 'p%' AND who NOT IN (SELECT 'p' || id FROM players WHERE role IS NOT NULL) GROUP BY day").all(from) as { day: string; n: number }[]; since = (db.prepare('SELECT MIN(day) AS d FROM act_sec').get() as { d: string | null }).d; } catch { /* faollik jadvali hali yo'q */ }
  const revBy = new Map<string, { a: number; n: number }>(), payers = new Set<number>();
  for (const r of revQ) { const k = tzDay(r.t); const x = revBy.get(k) ?? { a: 0, n: 0 }; x.a += r.a; x.n++; revBy.set(k, x); payers.add(r.p); }
  const aiBy = new Map(aiQ.map((r) => [r.day, r.c])), dauBy = new Map(dauQ.map((r) => [r.day, r.n]));
  const series: DayFin[] = [];
  for (let i = 0; i < days; i++) {
    const k = tzDay(start + i * DAY), rv = revBy.get(k), aiUsd = aiBy.get(k) ?? 0, dau = dauBy.get(k) ?? 0;
    const aiUzs = aiUsd * rate, rev = rv?.a ?? 0;
    series.push({ day: k, revenueUzs: Math.round(rev), payments: rv?.n ?? 0, aiUsd: r6(aiUsd), aiUzs: Math.round(aiUzs), fixedUzs: Math.round(fixedDay), profitUzs: Math.round(rev - aiUzs - fixedDay), dau, costPerDauUzs: dau ? Math.round((aiUzs + fixedDay) / dau) : 0, revenuePerDauUzs: dau ? Math.round(rev / dau) : 0 });
  }
  const rev = series.reduce((a, d) => a + d.revenueUzs, 0), aiUzs = series.reduce((a, d) => a + d.aiUzs, 0), aiUsd = r6(series.reduce((a, d) => a + d.aiUsd, 0));
  const dauDays = series.filter((d) => d.dau > 0), dauSum = dauDays.reduce((a, d) => a + d.dau, 0);
  const firstActive = series.findIndex((d) => d.revenueUzs > 0 || d.aiUsd > 0 || d.dau > 0);
  // Bugungi kun hali tugamagan: prognozga kiritilsa, oxirgi kun past chiqib, o'sish sun'iy pasayadi
  const used = firstActive < 0 ? [] : series.slice(firstActive, -1);
  const fc = forecast(used.map((d) => d.revenueUzs), used.map((d) => d.aiUzs), fixedDay);
  return {
    days, usdRate: rate, fixedMonthlyUzs: fixedMonthly, series,
    totals: { revenueUzs: rev, aiUzs, aiUsd, fixedUzs: Math.round(fixedDay * days), profitUzs: Math.round(rev - aiUzs - fixedDay * days), payments: series.reduce((a, d) => a + d.payments, 0), payers: payers.size, lossDays: series.filter((d) => d.profitUzs < 0).length, profitDays: series.filter((d) => d.profitUzs > 0).length, avgDau: dauDays.length ? Math.round(dauSum / dauDays.length) : 0, revenuePerDauUzs: dauSum ? Math.round(rev / dauSum) : 0, costPerDauUzs: dauSum ? Math.round((aiUzs + fixedDay * days) / dauSum) : 0 },
    forecast: fc, trackingSince: since,
  };
}
