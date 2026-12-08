// Faollik tahlili: qaysi soatlarda kirishadi, qancha vaqt qoladi (sessiya uzunligi), qaysi bo'limda vaqt o'tkazadi va qayerdan chiqib ketadi.
// «Yurak urishi» (presence) kelganda doimiy jadvallarga yig'ib boriladi: soat/bo'lim bo'yicha soniyalar va sessiyalar. Shaxsiy matn saqlanmaydi.
import type { DatabaseSync } from 'node:sqlite';
import { TZ_OFFSET_MS, tzDay, tzDayStart } from './day';
import { sectionOf } from './presence';

const GAP_MS = 5 * 60_000;       // shundan uzoq jimlik — yangi sessiya
const CREDIT_MAX_MS = 90_000;    // ikki urish orasidagi vaqtdan ko'pi bilan shuncha hisoblanadi
const FIRST_CREDIT_MS = 15_000;  // sessiyaning birinchi urishiga beriladigan vaqt
const KEEP_DAYS = 200;

export function ensureActivityTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS act_sec (day TEXT NOT NULL, hour INTEGER NOT NULL, section TEXT NOT NULL, who TEXT NOT NULL, secs INTEGER NOT NULL, PRIMARY KEY (day, hour, section, who));
    CREATE INDEX IF NOT EXISTS act_sec_who ON act_sec (who, day);
    CREATE TABLE IF NOT EXISTS act_visit (id INTEGER PRIMARY KEY AUTOINCREMENT, who TEXT NOT NULL, pid INTEGER, start INTEGER NOT NULL, last INTEGER NOT NULL, secs INTEGER NOT NULL, main_section TEXT, exit_section TEXT);
    CREATE INDEX IF NOT EXISTS act_visit_start ON act_visit (start);`);
}

interface Cur { visitId: number; at: number; route: string; per: Record<string, number> }
const cur = new Map<string, Cur>();
let lastPrune = 0;

/** Bitta yurak urishini yozadi (har ~40 soniyada, har onlayn odamdan). */
export function logBeat(db: DatabaseSync, o: { pid: number | null; vid: string; route: string }, now = Date.now()): void {
  const who = o.pid ? `p${o.pid}` : o.vid ? `g${o.vid}` : '';
  if (!who) return;
  const section = sectionOf(o.route);
  const prev = cur.get(who);
  if (!prev || now - prev.at > GAP_MS) {
    const id = Number(db.prepare('INSERT INTO act_visit (who, pid, start, last, secs, main_section, exit_section) VALUES (?, ?, ?, ?, ?, ?, ?)').run(who, o.pid, now, now, Math.round(FIRST_CREDIT_MS / 1000), section, section).lastInsertRowid);
    db.prepare('INSERT INTO act_sec (day, hour, section, who, secs) VALUES (?, ?, ?, ?, ?) ON CONFLICT(day, hour, section, who) DO UPDATE SET secs = secs + excluded.secs').run(tzDay(now), hourOf(now), section, who, Math.round(FIRST_CREDIT_MS / 1000));
    cur.set(who, { visitId: id, at: now, route: o.route, per: { [section]: Math.round(FIRST_CREDIT_MS / 1000) } });
  } else {
    const secs = Math.round(Math.min(now - prev.at, CREDIT_MAX_MS) / 1000);
    const prevSection = sectionOf(prev.route); // oraliq vaqt oldingi bo'limda o'tgan
    db.prepare('INSERT INTO act_sec (day, hour, section, who, secs) VALUES (?, ?, ?, ?, ?) ON CONFLICT(day, hour, section, who) DO UPDATE SET secs = secs + excluded.secs').run(tzDay(now), hourOf(now), prevSection, who, secs);
    prev.per[prevSection] = (prev.per[prevSection] ?? 0) + secs;
    const main = Object.entries(prev.per).sort((a, b) => b[1] - a[1])[0]?.[0] ?? section;
    db.prepare('UPDATE act_visit SET last = ?, secs = secs + ?, main_section = ?, exit_section = ? WHERE id = ?').run(now, secs, main, section, prev.visitId);
    prev.at = now; prev.route = o.route;
  }
  if (cur.size > 20000) cur.clear();
  if (now - lastPrune > 6 * 3_600_000) { lastPrune = now; try { const cut = tzDay(now - KEEP_DAYS * 86_400_000); db.prepare('DELETE FROM act_sec WHERE day < ?').run(cut); db.prepare('DELETE FROM act_visit WHERE start < ?').run(now - KEEP_DAYS * 86_400_000); } catch { /* keyingi safar */ } }
}
export const hourOf = (ms: number): number => new Date(ms + TZ_OFFSET_MS).getUTCHours();
export const _resetActivity = (): void => { cur.clear(); lastPrune = 0; };

export interface ActivityReport {
  days: number; from: string; to: string;
  totals: { users: number; guests: number; minutes: number; sessions: number; avgSessionSec: number };
  byHour: { hour: number; users: number; minutes: number }[];
  byWeekday: { weekday: number; users: number; minutes: number }[];
  byDay: { day: string; users: number; guests: number; minutes: number; sessions: number; avgSessionSec: number }[];
  sections: { section: string; minutes: number; users: number; sharePct: number; avgSecPerUser: number }[];
  dwell: { bucket: string; sessions: number; sharePct: number }[];
  exits: { section: string; sessions: number; shortSessions: number }[];
  lingerers: { section: string; sessions: number }[];
  weekly: { weekStart: string; users: number; minutes: number; minutesPerUser: number }[];
}
const BUCKETS: [string, number, number][] = [['<1', 0, 60], ['1-5', 60, 300], ['5-15', 300, 900], ['15-30', 900, 1800], ['30+', 1800, Infinity]];

/** Oxirgi `days` kun (Toshkent vaqti bo'yicha) uchun faollik hisoboti. */
export function activityReport(db: DatabaseSync, days: number, now = Date.now()): ActivityReport {
  days = Math.max(1, Math.min(180, Math.floor(days) || 30));
  const from = tzDay(tzDayStart(now) - (days - 1) * 86_400_000), to = tzDay(now);
  const sinceMs = tzDayStart(now) - (days - 1) * 86_400_000;
  const rows = db.prepare('SELECT day, hour, section, who, secs FROM act_sec WHERE day >= ?').all(from) as { day: string; hour: number; section: string; who: string; secs: number }[];
  const isUser = (w: string) => w.startsWith('p');
  const usersAll = new Set<string>(), guestsAll = new Set<string>();
  const hour: { u: Set<string>; s: number }[] = Array.from({ length: 24 }, () => ({ u: new Set(), s: 0 }));
  const wd: { u: Set<string>; s: number }[] = Array.from({ length: 7 }, () => ({ u: new Set(), s: 0 }));
  const dayM = new Map<string, { u: Set<string>; g: Set<string>; s: number }>();
  const secM = new Map<string, { u: Set<string>; s: number }>();
  const weekM = new Map<string, { u: Set<string>; s: number }>();
  let totalSec = 0;
  for (const r of rows) {
    (isUser(r.who) ? usersAll : guestsAll).add(r.who); totalSec += r.secs;
    hour[r.hour]!.u.add(r.who); hour[r.hour]!.s += r.secs;
    const dow = (new Date(`${r.day}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = dushanba
    wd[dow]!.u.add(r.who); wd[dow]!.s += r.secs;
    const d = dayM.get(r.day) ?? { u: new Set<string>(), g: new Set<string>(), s: 0 }; (isUser(r.who) ? d.u : d.g).add(r.who); d.s += r.secs; dayM.set(r.day, d);
    const sc = secM.get(r.section) ?? { u: new Set<string>(), s: 0 }; sc.u.add(r.who); sc.s += r.secs; secM.set(r.section, sc);
    const wk = new Date(`${r.day}T00:00:00Z`); wk.setUTCDate(wk.getUTCDate() - dow); const wkKey = wk.toISOString().slice(0, 10);
    const w = weekM.get(wkKey) ?? { u: new Set<string>(), s: 0 }; w.u.add(r.who); w.s += r.secs; weekM.set(wkKey, w);
  }
  const visits = db.prepare('SELECT who, start, secs, main_section, exit_section FROM act_visit WHERE start >= ?').all(sinceMs) as { who: string; start: number; secs: number; main_section: string | null; exit_section: string | null }[];
  const dwellCount = BUCKETS.map(() => 0);
  const exitM = new Map<string, { n: number; short: number }>();
  const lingerM = new Map<string, number>();
  const sessPerDay = new Map<string, { n: number; s: number }>();
  let sessSec = 0;
  for (const v of visits) {
    sessSec += v.secs;
    const i = BUCKETS.findIndex(([, lo, hi]) => v.secs >= lo && v.secs < hi); if (i >= 0) dwellCount[i]!++;
    const ex = v.exit_section ?? 'other'; const e = exitM.get(ex) ?? { n: 0, short: 0 }; e.n++; if (v.secs < 60) e.short++; exitM.set(ex, e);
    if (v.secs >= 300) lingerM.set(v.main_section ?? 'other', (lingerM.get(v.main_section ?? 'other') ?? 0) + 1);
    const dk = tzDay(v.start); const sd = sessPerDay.get(dk) ?? { n: 0, s: 0 }; sd.n++; sd.s += v.secs; sessPerDay.set(dk, sd);
  }
  const nV = visits.length || 1;
  const byDay: ActivityReport['byDay'] = [];
  for (let i = 0; i < days; i++) {
    const k = tzDay(sinceMs + i * 86_400_000), d = dayM.get(k), sd = sessPerDay.get(k);
    byDay.push({ day: k, users: d?.u.size ?? 0, guests: d?.g.size ?? 0, minutes: Math.round((d?.s ?? 0) / 60), sessions: sd?.n ?? 0, avgSessionSec: sd ? Math.round(sd.s / sd.n) : 0 });
  }
  return {
    days, from, to,
    totals: { users: usersAll.size, guests: guestsAll.size, minutes: Math.round(totalSec / 60), sessions: visits.length, avgSessionSec: Math.round(sessSec / nV) },
    byHour: hour.map((h, i) => ({ hour: i, users: h.u.size, minutes: Math.round(h.s / 60) })),
    byWeekday: wd.map((h, i) => ({ weekday: i, users: h.u.size, minutes: Math.round(h.s / 60) })),
    byDay,
    sections: [...secM.entries()].map(([section, v]) => ({ section, minutes: Math.round(v.s / 60), users: v.u.size, sharePct: totalSec ? Math.round((1000 * v.s) / totalSec) / 10 : 0, avgSecPerUser: v.u.size ? Math.round(v.s / v.u.size) : 0 })).sort((a, b) => b.minutes - a.minutes),
    dwell: BUCKETS.map(([b], i) => ({ bucket: b, sessions: dwellCount[i]!, sharePct: Math.round((1000 * dwellCount[i]!) / nV) / 10 })),
    exits: [...exitM.entries()].map(([section, v]) => ({ section, sessions: v.n, shortSessions: v.short })).sort((a, b) => b.sessions - a.sessions).slice(0, 12),
    lingerers: [...lingerM.entries()].map(([section, sessions]) => ({ section, sessions })).sort((a, b) => b.sessions - a.sessions),
    weekly: [...weekM.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([weekStart, v]) => ({ weekStart, users: v.u.size, minutes: Math.round(v.s / 60), minutesPerUser: v.u.size ? Math.round(v.s / 60 / v.u.size * 10) / 10 : 0 })),
  };
}
