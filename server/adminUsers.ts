// Admin kabineti: foydalanuvchini laqab bo'yicha topish (qo'llab-quvvatlash uchun) — obunalari, to'lovlari, roli va faolligi.
// Faqat o'qish uchun ko'rinish; obuna berish payments.grant orqali (audit bilan). Telegram ID, telefon kabi shaxsiy ma'lumot qaytarilmaydi.
import type { DatabaseSync } from 'node:sqlite';

export interface AdminUser {
  id: number; nickname: string; xp: number; streak: number; role: string | null; createdAt: number; updatedAt: number;
  subs: { track: string; until: number }[]; paidCount: number; paidSum: number; lastPaidAt: number | null;
}

/** Laqabning bir qismi bo'yicha qidiruv (katta-kichik harf farqsiz), eng faol 20 ta. Bo'sh so'rov — eng yangi ro'yxatdan o'tganlar. */
export function findUsers(db: DatabaseSync, q: string, limit = 20): AdminUser[] {
  const term = String(q ?? '').trim().slice(0, 40);
  const like = `%${term.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
  const rows = (term
    ? db.prepare("SELECT id, nickname, xp, streak, role, created_at, updated_at FROM players WHERE lower(nickname) LIKE lower(?) ESCAPE '\\' ORDER BY (lower(nickname) = lower(?)) DESC, updated_at DESC LIMIT ?").all(like, term, limit)
    : db.prepare('SELECT id, nickname, xp, streak, role, created_at, updated_at FROM players ORDER BY created_at DESC LIMIT ?').all(limit)) as { id: number; nickname: string; xp: number; streak: number; role: string | null; created_at: number; updated_at: number }[];
  const subQ = db.prepare('SELECT track, until FROM subscriptions WHERE player_id = ? ORDER BY until DESC');
  const payQ = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(hamyon_amount, amount)), 0) AS s, MAX(paid_at) AS last FROM payments WHERE player_id = ? AND status = 'success'");
  return rows.map((r) => {
    const pay = payQ.get(r.id) as { n: number; s: number; last: number | null };
    return { id: r.id, nickname: r.nickname, xp: r.xp, streak: r.streak, role: r.role, createdAt: r.created_at, updatedAt: r.updated_at, subs: subQ.all(r.id) as { track: string; until: number }[], paidCount: pay.n, paidSum: pay.s, lastPaidAt: pay.last };
  });
}

export interface TimelineEvent { ts: number; kind: 'joined' | 'login' | 'payment' | 'paid' | 'grant' | 'role' | 'seen'; text: string }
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
  try { for (const a of db.prepare("SELECT ts, action, detail FROM admin_audit WHERE target = ? AND (action LIKE 'subscription.%' OR action LIKE 'role.%') ORDER BY ts DESC LIMIT 30").all(p.nickname) as { ts: number; action: string; detail: string | null }[]) ev.push({ ts: a.ts, kind: a.action.startsWith('role') ? 'role' : 'grant', text: `${a.action}|${String(a.detail ?? '').slice(0, 120)}` }); } catch { /* audit jadvali yo'q */ }
  ev.sort((a, b) => b.ts - a.ts);
  return { player: { id: p.id, nickname: p.nickname }, events: ev.slice(0, limit) };
}
