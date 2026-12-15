// Admin analitikasi (faqat o'qish): faollik, yangi o'quvchilar, saqlanib qolish (D1/D7/D30), voronka, to'lovlar, AI xarajati.
// "Faol" = o'sha kuni XP olgan (xp_events, accepted > 0; taklif bonusi hisoblanmaydi). Kunlar Toshkent vaqti bo'yicha.
// Xodimlar va o'chirilgan hisoblar sanalmaydi (realUsers.ts).
import type { DatabaseSync } from 'node:sqlite';
import { TZ_OFFSET_MS, tzDay, tzDayStart } from './day';
import { ensureEventsTable, eventStats, type EventName, type EventStat } from './events';
import { realPlayer, subPayment } from './realUsers';

const DAY = 86_400_000;
const dayIdx = (ts: number) => Math.floor((ts + TZ_OFFSET_MS) / DAY);

export interface Analytics {
  generatedAt: number;
  totals: { players: number; telegram: number; payingNow: number; subscribedNow: number; dau: number; wau: number; mau: number; spanActive: number };
  days: { day: string; signups: number; active: number; paid: number; revenue: number; aiUsd: number }[];
  retention: { cohort: number; d1: number | null; d7: number | null; d30: number | null };
  funnel: { step: string; n: number }[];
  bySource: { source: string; events: number; xp: number }[];
  aiByFeature: { feature: string; usd: number }[];
  revenue30: number; paid30: number;
  /** O'sish (tanlangan davr va undan oldingi teng davr). Ikki xil o'lchov aralashtirilmaydi:
   *  - visitors: anonim brauzerlar (mehmon bosqichlari; noyob = davr ichida bir brauzer bir marta);
   *  - cohort: shu davrda ro'yxatdan o'tgan o'quvchilar va ularning KEYINGI qadamlari (bir odam bir marta). Foizlar — kohortaga nisbatan. */
  growth: Growth;
}

const one = <T>(db: DatabaseSync, sql: string, ...a: (number | string)[]): T => db.prepare(sql).get(...a) as T;
const pct = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

export interface Cohort { signups: number; placement: number; lesson: number; mock: number; paid: number; renewed: number }
export interface Growth {
  from: number; to: number;
  events: Record<EventName, EventStat>;
  visitors: { landing: number; signupStart: number; pricing: number; checkout: number; landingToSignupStartPct: number | null };
  cohort: Cohort & { placementPct: number | null; lessonPct: number | null; mockPct: number | null; paidPct: number | null };
  previous: Cohort;
  referredSignups: number; referredActivated: number; referredSharePct: number | null;
}

/** [from, to) oralig'ida ro'yxatdan o'tganlar va ularning keyingi qadamlari (to'lov va faollik — istalgan vaqtda, lekin ro'yxatdan keyin). */
export function cohortFunnel(db: DatabaseSync, from: number, to: number, until = Number.MAX_SAFE_INTEGER): Cohort {
  // `until` — qadamlar shu vaqtgacha sanaladi (oldingi davr bilan solishtirganda ikkala kohortaga bir xil muddat berish uchun)
  const RP = realPlayer('p');
  const step = (src: string) => one<{ n: number }>(db, `SELECT COUNT(DISTINCT x.player_id) AS n FROM xp_events x JOIN players p ON p.id = x.player_id WHERE p.created_at >= ? AND p.created_at < ? AND ${RP} AND x.source = ? AND x.accepted > 0 AND x.ts < ? AND x.ts < p.created_at + ?`, from, to, src, until, until - from).n;
  const paidBy = (min: number, subsOnly: boolean) => one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM (SELECT y.player_id FROM payments y JOIN players p ON p.id = y.player_id WHERE p.created_at >= ? AND p.created_at < ? AND ${RP} AND y.status = 'success'${subsOnly ? ` AND ${subPayment('y')}` : ''} AND COALESCE(y.paid_at, y.created_at) < ? AND COALESCE(y.paid_at, y.created_at) < p.created_at + ? GROUP BY y.player_id HAVING COUNT(*) >= ${min})`, from, to, until, until - from).n;
  return {
    signups: one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM players p WHERE created_at >= ? AND created_at < ? AND ${RP}`, from, to).n,
    placement: step('placement'), lesson: step('lesson'), mock: step('mock'), paid: paidBy(1, false), renewed: paidBy(2, true),
  };
}

export function analytics(db: DatabaseSync, now = Date.now(), span = 30): Analytics {
  const today = dayIdx(now), from = tzDayStart(now) - (span - 1) * DAY;
  const RP = realPlayer('p');
  const distinctSince = (t: number) => one<{ n: number }>(db, `SELECT COUNT(DISTINCT x.player_id) AS n FROM xp_events x JOIN players p ON p.id = x.player_id WHERE x.accepted > 0 AND x.source <> 'referral' AND x.ts >= ? AND ${RP}`, t).n;

  const totals = {
    players: one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM players p WHERE ${RP}`).n,
    telegram: one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM players p WHERE tg_id IS NOT NULL AND ${RP}`).n,
    // To'lovchi = faol obunasi bor VA kamida bir marta haqiqiy to'lov qilgan (referal/admin sovg'a kunlari to'lov emas)
    // paket (pack_*) yoki til ochish sotib olgan, lekin obunasi sovg'a bo'lgan o'quvchi «to'lovchi obunachi» emas
    payingNow: one<{ n: number }>(db, `SELECT COUNT(DISTINCT s.player_id) AS n FROM subscriptions s JOIN players p ON p.id = s.player_id WHERE s.until > ? AND ${RP} AND EXISTS (SELECT 1 FROM payments y WHERE y.player_id = s.player_id AND y.status = 'success' AND ${subPayment('y')})`, now).n,
    subscribedNow: one<{ n: number }>(db, `SELECT COUNT(DISTINCT s.player_id) AS n FROM subscriptions s JOIN players p ON p.id = s.player_id WHERE s.until > ? AND ${RP}`, now).n,
    dau: distinctSince(tzDayStart(now)), wau: distinctSince(tzDayStart(now) - 6 * DAY), mau: distinctSince(tzDayStart(now) - 29 * DAY), spanActive: distinctSince(from),
  };

  // Kunlik qatorlar
  const days = Array.from({ length: span }, (_, i) => ({ day: tzDay(from + i * DAY + DAY / 2), signups: 0, active: 0, paid: 0, revenue: 0, aiUsd: 0 }));
  const at = (ts: number) => days[dayIdx(ts) - (today - span + 1)];
  for (const r of db.prepare(`SELECT created_at AS ts FROM players p WHERE created_at >= ? AND ${RP}`).all(from) as { ts: number }[]) { const d = at(r.ts); if (d) d.signups++; }
  const act = new Map<number, Set<number>>();
  for (const r of db.prepare(`SELECT x.player_id AS p, x.ts FROM xp_events x JOIN players p ON p.id = x.player_id WHERE x.accepted > 0 AND x.source <> 'referral' AND x.ts >= ? AND ${RP}`).all(from) as { p: number; ts: number }[]) { const k = dayIdx(r.ts); if (!act.has(k)) act.set(k, new Set()); act.get(k)!.add(r.p); }
  for (const [k, s] of act) { const d = days[k - (today - span + 1)]; if (d) d.active = s.size; }
  for (const r of db.prepare("SELECT paid_at AS ts, COALESCE(hamyon_amount, amount) AS a FROM payments WHERE status = 'success' AND paid_at >= ?").all(from) as { ts: number; a: number }[]) { const d = at(r.ts); if (d) { d.paid++; d.revenue += r.a; } }
  for (const r of db.prepare('SELECT ts, cost_usd AS c FROM ai_cost_events WHERE ts >= ?').all(from) as { ts: number; c: number }[]) { const d = at(r.ts); if (d) d.aiUsd += r.c; }
  for (const d of days) d.aiUsd = Math.round(d.aiUsd * 100) / 100;

  // Saqlanib qolish: oxirgi 60 kunda ro'yxatdan o'tganlar; N-kuni faol bo'lganlar ulushi. N-kun to'liq tugagan bo'lishi kerak
  // (bugungi tugamagan kun sanalsa, kechagi ro'yxatdagilarning D1 si sun'iy past chiqadi).
  const cohort = db.prepare(`SELECT id, created_at AS c FROM players p WHERE created_at >= ? AND ${RP}`).all(now - 60 * DAY) as { id: number; c: number }[];
  const activeDays = new Map<number, Set<number>>();
  for (const r of db.prepare("SELECT player_id AS p, ts FROM xp_events WHERE accepted > 0 AND source <> 'referral' AND ts >= ?").all(now - 91 * DAY) as { p: number; ts: number }[]) { if (!activeDays.has(r.p)) activeDays.set(r.p, new Set()); activeDays.get(r.p)!.add(dayIdx(r.ts)); }
  const rate = (n: number): number | null => {
    const eligible = cohort.filter((u) => dayIdx(u.c) + n < today);
    if (!eligible.length) return null;
    return Math.round((eligible.filter((u) => activeDays.get(u.id)?.has(dayIdx(u.c) + n)).length / eligible.length) * 1000) / 10;
  };
  const retention = { cohort: cohort.length, d1: rate(1), d7: rate(7), d30: rate(30) };

  // Voronka (barcha vaqt): ro'yxatdan o'tdi → birinchi XP → daraja testi → dars → mock → to'lov
  const withSource = (src: string) => one<{ n: number }>(db, `SELECT COUNT(DISTINCT x.player_id) AS n FROM xp_events x JOIN players p ON p.id = x.player_id WHERE x.source = ? AND x.accepted > 0 AND ${RP}`, src).n;
  const funnel = [
    { step: 'Ro‘yxatdan o‘tdi', n: totals.players },
    { step: 'Birinchi XP', n: one<{ n: number }>(db, `SELECT COUNT(DISTINCT x.player_id) AS n FROM xp_events x JOIN players p ON p.id = x.player_id WHERE x.accepted > 0 AND x.source <> 'referral' AND ${RP}`).n },
    { step: 'Daraja testi', n: withSource('placement') },
    { step: 'Dars', n: withSource('lesson') },
    { step: 'Mock test', n: withSource('mock') },
    { step: 'To‘lov', n: one<{ n: number }>(db, `SELECT COUNT(DISTINCT y.player_id) AS n FROM payments y JOIN players p ON p.id = y.player_id WHERE y.status = 'success' AND ${RP}`).n },
  ];

  const bySource = (db.prepare('SELECT source, COUNT(*) AS events, COALESCE(SUM(accepted), 0) AS xp FROM xp_events WHERE ts >= ? GROUP BY source ORDER BY xp DESC').all(from) as { source: string; events: number; xp: number }[]);
  const aiByFeature = (db.prepare('SELECT feature, ROUND(SUM(cost_usd), 2) AS usd FROM ai_cost_events WHERE ts >= ? GROUP BY feature ORDER BY usd DESC').all(from) as { feature: string; usd: number }[]);
  const revenue30 = days.reduce((s, d) => s + d.revenue, 0), paid30 = days.reduce((s, d) => s + d.paid, 0);
  ensureEventsTable(db);
  const events = eventStats(db, tzDay(from + DAY / 2), tzDay(now));
  // Oldingi davr kohortasiga ham xuddi shuncha vaqt beriladi (aks holda u ko'proq ulgurgan bo'lib, o'q o'tmish foydasiga og'adi)
  const c = cohortFunnel(db, from, now + 1), prev = cohortFunnel(db, from - span * DAY, from, now + 1 - span * DAY);
  const ref = one<{ n: number; a: number }>(db, `SELECT COUNT(*) AS n, COALESCE(SUM(ref_rewarded), 0) AS a FROM players p WHERE referred_by IS NOT NULL AND created_at >= ? AND created_at <= ? AND ${RP}`, from, now);
  const growth: Growth = {
    from, to: now, events,
    visitors: { landing: events.landing_view.unique, signupStart: events.signup_start.unique, pricing: events.pricing_view.unique, checkout: events.checkout_start.unique, landingToSignupStartPct: pct(events.signup_start.unique, events.landing_view.unique) },
    cohort: { ...c, placementPct: pct(c.placement, c.signups), lessonPct: pct(c.lesson, c.signups), mockPct: pct(c.mock, c.signups), paidPct: pct(c.paid, c.signups) },
    previous: prev,
    referredSignups: ref.n, referredActivated: ref.a, referredSharePct: pct(ref.n, c.signups),
  };
  return { generatedAt: now, totals, days, retention, funnel, bySource, aiByFeature, revenue30, paid30, growth };
}
