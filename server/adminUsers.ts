// Admin kabineti: foydalanuvchini laqab bo'yicha topish (qo'llab-quvvatlash uchun) — obunalari, to'lovlari, roli va faolligi.
// Faqat o'qish uchun ko'rinish; obuna berish payments.grant orqali (audit bilan). Telegram ID, telefon kabi shaxsiy ma'lumot qaytarilmaydi.
import type { DatabaseSync } from 'node:sqlite';
import { ApiError } from './db';
import { addPack, packLeft } from './packs';

export interface AdminUser {
  id: number; nickname: string; xp: number; streak: number; role: string | null; createdAt: number; updatedAt: number;
  subs: { track: string; until: number }[]; paidCount: number; paidSum: number; lastPaidAt: number | null;
  /** Qo'shimcha ovozli daqiqalar qoldig'i (paket, sovg'a yoki admin bergan), daqiqada. */
  voiceMinLeft: number;
}

export type UserFilter = 'all' | 'subscribed' | 'paying' | 'free' | 'staff' | 'new7';
export type UserSort = 'new' | 'active' | 'xp' | 'paid';
/** Laqabning bir qismi bo'yicha qidiruv (katta-kichik harf farqsiz) + filtr (obunali, to'lagan, bepul, xodim, yangi) va saralash. Bo'sh so'rov — eng yangi ro'yxatdan o'tganlar. */
export function findUsers(db: DatabaseSync, q: string, limit = 20, opts: { filter?: string; sort?: string } = {}, now = Date.now()): AdminUser[] {
  return searchUsers(db, q, limit, opts, now).users;
}
export function searchUsers(db: DatabaseSync, q: string, limit = 20, opts: { filter?: string; sort?: string } = {}, now = Date.now()): { users: AdminUser[]; total: number } {
  const term = String(q ?? '').trim().slice(0, 40);
  const where: string[] = []; const args: (string | number)[] = [];
  if (term) { where.push("lower(p.nickname) LIKE lower(?) ESCAPE '\\'"); args.push(`%${term.replace(/[\\%_]/g, (c) => '\\' + c)}%`); }
  const subNow = 'EXISTS (SELECT 1 FROM subscriptions s WHERE s.player_id = p.id AND s.until > ?)';
  const paid = "EXISTS (SELECT 1 FROM payments y WHERE y.player_id = p.id AND y.status = 'success')";
  switch (opts.filter) {
    case 'subscribed': where.push(subNow); args.push(now); break;
    case 'paying': where.push(paid); break;
    case 'free': where.push(`NOT ${subNow}`); args.push(now); break;
    case 'staff': where.push('p.role IS NOT NULL'); break;
    case 'new7': where.push('p.created_at >= ?'); args.push(now - 7 * 86_400_000); break;
    default: break;
  }
  const w = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const order = opts.sort === 'active' ? 'p.updated_at DESC' : opts.sort === 'xp' ? 'p.xp DESC' : opts.sort === 'paid' ? "(SELECT COALESCE(SUM(COALESCE(y.hamyon_amount, y.amount)), 0) FROM payments y WHERE y.player_id = p.id AND y.status = 'success') DESC, p.created_at DESC" : term ? '(lower(p.nickname) = lower(?)) DESC, p.updated_at DESC' : 'p.created_at DESC';
  // ORDER BY ichida «?» bo'lsa (aniq moslik birinchi), uning qiymati ham berilishi shart. Ilgari faqat sort bo'sh bo'lganda berilardi:
  // admin paneli doim sort=new yuboradi → LIMIT qiymatsiz qolib «datatype mismatch» (500, «Server xatosi»), ism bilan qidiruv ishlamasdi.
  const orderArgs = order.includes('?') ? [term] : [];
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM players p${w}`).get(...args) as { n: number }).n;
  const rows = db.prepare(`SELECT p.id, p.nickname, p.xp, p.streak, p.role, p.created_at, p.updated_at FROM players p${w} ORDER BY ${order} LIMIT ?`).all(...args, ...orderArgs, Math.max(1, Math.min(500, limit))) as { id: number; nickname: string; xp: number; streak: number; role: string | null; created_at: number; updated_at: number }[];
  const subQ = db.prepare('SELECT track, until FROM subscriptions WHERE player_id = ? ORDER BY until DESC');
  const payQ = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(hamyon_amount, amount)), 0) AS s, MAX(paid_at) AS last FROM payments WHERE player_id = ? AND status = 'success'");
  const users = rows.map((r) => {
    const pay = payQ.get(r.id) as { n: number; s: number; last: number | null };
    return { id: r.id, nickname: r.nickname, xp: r.xp, streak: r.streak, role: r.role, createdAt: r.created_at, updatedAt: r.updated_at, subs: subQ.all(r.id) as { track: string; until: number }[], paidCount: pay.n, paidSum: pay.s, lastPaidAt: pay.last, voiceMinLeft: Math.round(packLeft(db, r.id, 'voice') / 60) };
  });
  return { users, total };
}

export interface TimelineEvent { ts: number; kind: 'joined' | 'login' | 'payment' | 'paid' | 'grant' | 'minutes' | 'role' | 'seen'; text: string }
/** Bitta foydalanuvchi tarixi (admin): ro'yxatdan o'tgan vaqt, kirishlar, to'lovga urinishlar (holat va xato bilan), to'langan vaqt, qo'lda obuna berish, oxirgi faollik. Eng yangisi birinchi. */
export function userTimeline(db: DatabaseSync, playerId: number, limit = 120): { player: { id: number; nickname: string } | null; events: TimelineEvent[] } {
  const p = db.prepare('SELECT id, nickname, created_at, updated_at FROM players WHERE id = ?').get(playerId) as { id: number; nickname: string; created_at: number; updated_at: number } | undefined;
  if (!p) return { player: null, events: [] };
  const ev: TimelineEvent[] = [{ ts: p.created_at, kind: 'joined', text: 'joined' }];
  if (p.updated_at && p.updated_at !== p.created_at) ev.push({ ts: p.updated_at, kind: 'seen', text: 'lastActive' });
  try { for (const s of db.prepare('SELECT created_at, last_seen FROM sessions WHERE player_id = ? ORDER BY created_at DESC LIMIT 30').all(playerId) as { created_at: number; last_seen: number }[]) { ev.push({ ts: s.created_at, kind: 'login', text: 'login' }); if (s.last_seen > s.created_at + 3_600_000) ev.push({ ts: s.last_seen, kind: 'seen', text: 'sessionSeen' }); } } catch { /* jadval yo'q */ }
  for (const r of db.prepare('SELECT id, track, days, amount, hamyon_amount, status, error, created_at, paid_at FROM payments WHERE player_id = ? ORDER BY created_at DESC LIMIT 60').all(playerId) as { id: string; track: string; days: number; amount: number; hamyon_amount: number | null; status: string; error: string | null; created_at: number; paid_at: number | null }[]) {
    const sum = r.hamyon_amount ?? r.amount;
    ev.push({ ts: r.created_at, kind: 'payment', text: `${r.track}|${r.days}|${sum}|${r.status}${r.error ? `|${String(r.error).slice(0, 80)}` : ''}` });
    if (r.paid_at) ev.push({ ts: r.paid_at, kind: 'paid', text: `${r.track}|${r.days}|${sum}` });
  }
  try { for (const a of db.prepare("SELECT ts, action, detail FROM admin_audit WHERE target = ? AND (action LIKE 'subscription.%' OR action LIKE 'role.%' OR action LIKE 'voice.%') ORDER BY ts DESC LIMIT 30").all(p.nickname) as { ts: number; action: string; detail: string | null }[]) ev.push({ ts: a.ts, kind: a.action.startsWith('role') ? 'role' : a.action.startsWith('voice') ? 'minutes' : 'grant', text: `${a.action}|${String(a.detail ?? '').slice(0, 120)}` }); } catch { /* audit jadvali yo'q */ }
  ev.sort((a, b) => b.ts - a.ts);
  return { player: { id: p.id, nickname: p.nickname }, events: ev.slice(0, limit) };
}

/** Admin: o'quvchiga qo'shimcha AI ustoz (ovozli suhbat) daqiqasi qo'shadi — paket qoldig'iga, muddatsiz (oylik limit tugagach sarflanadi).
 *  1–600 daqiqa. Yangi qoldiqni (daqiqada) qaytaradi. Foydalanuvchi laqab (harf farqsiz) yoki id bo'yicha topiladi. */
export function grantVoiceMinutes(db: DatabaseSync, who: { nickname?: string; playerId?: number }, minutes: number): { playerId: number; nickname: string; leftMin: number } {
  const m = Math.floor(Number(minutes));
  if (!Number.isFinite(m) || m < 1 || m > 600) throw new ApiError(400, 'Daqiqa 1–600 oralig‘ida bo‘lsin');
  const p = (who.playerId ? db.prepare('SELECT id, nickname FROM players WHERE id = ?').get(who.playerId) : db.prepare('SELECT id, nickname FROM players WHERE lower(nickname) = lower(?)').get(String(who.nickname ?? ''))) as { id: number; nickname: string } | undefined;
  if (!p) throw new ApiError(404, 'Foydalanuvchi topilmadi');
  addPack(db, p.id, 'voice', m * 60);
  return { playerId: p.id, nickname: p.nickname, leftMin: Math.round(packLeft(db, p.id, 'voice') / 60) };
}
