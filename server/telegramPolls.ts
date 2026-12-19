// Telegram guruhidagi so'rovnomalar: admin panelda yaratiladi/tahrirlanadi (qoralama), guruhga yuboriladi,
// natijalar Telegram `poll` / `poll_answer` yangilanishlaridan yig'iladi, admin yopadi yoki belgilangan vaqtda o'zi yopiladi.
// Har so'rovnoma guruhga yoki bog'langan kanalga (target='channel') yuboriladi; kanalda Telegram faqat anonim so'rovnomaga ruxsat beradi.
import type { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { ApiError } from './db';
import audiencePollsJson from './audiencePolls.json';

type TgApi = (method: string, body: Record<string, unknown>) => Promise<any>;
const HOUR = 3_600_000;
export const POLL_MAX_OPTIONS = 10;
export type PollTarget = 'group' | 'channel';

export interface GroupPoll {
  id: string; chatRef: string; target: PollTarget; question: string; options: string[]; anonymous: boolean; multiple: boolean;
  status: 'draft' | 'open' | 'closed'; closeHours: number | null; closeAt: number | null; scheduledAt: number | null;
  votes: number[]; totalVoters: number; messageId: number | null;
  createdAt: number; updatedAt: number; postedAt: number | null; closedAt: number | null;
}

export function ensureTelegramPollTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_group_polls (
    id TEXT PRIMARY KEY, chat_ref TEXT NOT NULL, question TEXT NOT NULL, options TEXT NOT NULL,
    anonymous INTEGER NOT NULL DEFAULT 1, multiple INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft',
    close_hours INTEGER, close_at INTEGER, tg_poll_id TEXT UNIQUE, message_id INTEGER, chat_id TEXT,
    votes TEXT NOT NULL DEFAULT '[]', total_voters INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, posted_at INTEGER, closed_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS telegram_group_poll_answers (
    poll_id TEXT NOT NULL, user_tg_id INTEGER NOT NULL, option_ids TEXT NOT NULL, at INTEGER NOT NULL,
    PRIMARY KEY (poll_id, user_tg_id)
  );
  CREATE TABLE IF NOT EXISTS telegram_poll_seeds (key TEXT PRIMARY KEY, at INTEGER NOT NULL);`);
  const cols = (db.prepare('PRAGMA table_info(telegram_group_polls)').all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes('target')) db.exec("ALTER TABLE telegram_group_polls ADD COLUMN target TEXT NOT NULL DEFAULT 'group'");
  if (!cols.includes('scheduled_at')) db.exec('ALTER TABLE telegram_group_polls ADD COLUMN scheduled_at INTEGER'); // qoralama shu vaqtda o'zi yuboriladi
}

const view = (r: any): GroupPoll => {
  let options: string[] = [], votes: number[] = [];
  try { options = JSON.parse(r.options); } catch { /* buzilgan qiymat */ }
  try { votes = JSON.parse(r.votes); } catch { /* buzilgan qiymat */ }
  return {
    id: r.id, chatRef: r.chat_ref, target: r.target === 'channel' ? 'channel' : 'group', question: r.question, options, anonymous: !!r.anonymous, multiple: !!r.multiple,
    status: r.status, closeHours: r.close_hours === null ? null : Number(r.close_hours), closeAt: r.close_at === null ? null : Number(r.close_at), scheduledAt: r.scheduled_at == null ? null : Number(r.scheduled_at),
    votes: options.map((_, i) => Number(votes[i] ?? 0)), totalVoters: Number(r.total_voters ?? 0), messageId: r.message_id === null ? null : Number(r.message_id),
    createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), postedAt: r.posted_at === null ? null : Number(r.posted_at), closedAt: r.closed_at === null ? null : Number(r.closed_at),
  };
};

function clean(b: Record<string, unknown>): { question: string; options: string[]; anonymous: boolean; multiple: boolean; closeHours: number | null; target: PollTarget } {
  const question = String(b.question ?? '').replace(/\s+/g, ' ').trim();
  if (question.length < 3 || question.length > 300) throw new ApiError(400, 'Savol 3–300 belgi bo‘lsin');
  const options = Array.isArray(b.options) ? b.options.map((o) => String(o ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean) : [];
  if (options.length < 2 || options.length > POLL_MAX_OPTIONS) throw new ApiError(400, `Javob variantlari 2–${POLL_MAX_OPTIONS} ta bo‘lsin`);
  if (options.some((o) => o.length > 100)) throw new ApiError(400, 'Har variant 100 belgidan oshmasin');
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) throw new ApiError(400, 'Variantlar takrorlanmasin');
  const closeHours = b.closeHours === undefined || b.closeHours === null || b.closeHours === '' || Number(b.closeHours) === 0 ? null : Number(b.closeHours);
  if (closeHours !== null && (!Number.isInteger(closeHours) || closeHours < 1 || closeHours > 24 * 30)) throw new ApiError(400, 'Avtomatik yopish 1–720 soat bo‘lsin (yoki bo‘sh)');
  const target: PollTarget = b.target === 'channel' ? 'channel' : 'group';
  // Kanalda ovoz beruvchilar ko'rinmaydi: Telegram ochiq (anonim bo'lmagan) so'rovnomani kanalga qabul qilmaydi
  return { question, options, anonymous: target === 'channel' ? true : b.anonymous !== false, multiple: b.multiple === true, closeHours, target };
}

const get = (db: DatabaseSync, id: string): GroupPoll => {
  const r = db.prepare('SELECT * FROM telegram_group_polls WHERE id=?').get(String(id));
  if (!r) throw new ApiError(404, 'So‘rovnoma topilmadi');
  return view(r);
};

export function listPolls(db: DatabaseSync, chatRef: string): GroupPoll[] {
  return (db.prepare(`SELECT * FROM telegram_group_polls WHERE chat_ref=? ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, updated_at DESC LIMIT 200`).all(chatRef) as any[]).map(view);
}

export function createPoll(db: DatabaseSync, chatRef: string, b: Record<string, unknown>, now = Date.now()): GroupPoll {
  const c = clean(b), id = randomBytes(8).toString('hex');
  db.prepare('INSERT INTO telegram_group_polls(id,chat_ref,target,question,options,anonymous,multiple,close_hours,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(id, chatRef, c.target, c.question, JSON.stringify(c.options), Number(c.anonymous), Number(c.multiple), c.closeHours, now, now);
  return get(db, id);
}

/** Qoralamani to'liq tahrirlash mumkin. Yuborilgan so'rovnomada Telegram savol/variantni o'zgartirishga ruxsat bermaydi — faqat yopish vaqti. */
export function updatePoll(db: DatabaseSync, id: string, b: Record<string, unknown>, now = Date.now()): GroupPoll {
  const p = get(db, id);
  if (p.status === 'closed') throw new ApiError(409, 'Yopilgan so‘rovnomani tahrirlab bo‘lmaydi. Nusxa olib, yangisini yuboring.');
  if (p.status === 'open') {
    const changed = (b.question !== undefined && String(b.question).replace(/\s+/g, ' ').trim() !== p.question) || (Array.isArray(b.options) && JSON.stringify(b.options.map((o) => String(o).replace(/\s+/g, ' ').trim()).filter(Boolean)) !== JSON.stringify(p.options))
      || (b.anonymous !== undefined && (b.anonymous !== false) !== p.anonymous) || (b.multiple !== undefined && (b.multiple === true) !== p.multiple)
      || (b.target !== undefined && (b.target === 'channel' ? 'channel' : 'group') !== p.target);
    if (changed) throw new ApiError(409, 'Telegram yuborilgan so‘rovnomaning savoli va variantlarini o‘zgartirishga ruxsat bermaydi. Nusxa olib, yangisini yuboring.');
    const closeHours = clean({ ...p, closeHours: b.closeHours }).closeHours;
    db.prepare('UPDATE telegram_group_polls SET close_hours=?, close_at=?, updated_at=? WHERE id=?').run(closeHours, closeHours && p.postedAt ? p.postedAt + closeHours * HOUR : null, now, p.id);
    return get(db, p.id);
  }
  const c = clean({ ...p, ...b });
  db.prepare('UPDATE telegram_group_polls SET target=?, question=?, options=?, anonymous=?, multiple=?, close_hours=?, updated_at=? WHERE id=?')
    .run(c.target, c.question, JSON.stringify(c.options), Number(c.anonymous), Number(c.multiple), c.closeHours, now, p.id);
  return get(db, p.id);
}

export function duplicatePoll(db: DatabaseSync, id: string, now = Date.now()): GroupPoll {
  const p = get(db, id);
  return createPoll(db, p.chatRef, { target: p.target, question: p.question, options: p.options, anonymous: p.anonymous, multiple: p.multiple, closeHours: p.closeHours }, now);
}

/** Panel ro'yxatidan olib tashlaydi (ochiq so'rovnomani avval yopish kerak). Guruhdagi xabarga tegmaydi. */
export function deletePoll(db: DatabaseSync, id: string): void {
  const p = get(db, id);
  if (p.status === 'open') throw new ApiError(409, 'Avval so‘rovnomani yoping.');
  db.prepare('DELETE FROM telegram_group_poll_answers WHERE poll_id=?').run(p.id);
  db.prepare('DELETE FROM telegram_group_polls WHERE id=?').run(p.id);
}

/** channelRef — guruhga bog'langan kanal (target='channel' so'rovnomalar shu yerga yuboriladi). */
export async function postPoll(db: DatabaseSync, api: TgApi, id: string, now = Date.now(), channelRef?: string | null): Promise<GroupPoll> {
  const p = get(db, id);
  if (p.status !== 'draft') throw new ApiError(409, 'Bu so‘rovnoma allaqachon yuborilgan. Qayta yuborish uchun nusxa oling.');
  if (p.target === 'channel' && !channelRef) throw new ApiError(400, 'Kanal sozlanmagan');
  const chatId = p.target === 'channel' ? channelRef! : p.chatRef;
  // Bir vaqtda ikki marta bosilsa ikki xabar ketmasin: avval band qilamiz
  if (Number(db.prepare("UPDATE telegram_group_polls SET status='open', updated_at=? WHERE id=? AND status='draft'").run(now, p.id).changes) !== 1) throw new ApiError(409, 'So‘rovnoma yuborilmoqda');
  try {
    const msg = await api('sendPoll', { chat_id: chatId, question: p.question, options: p.options.map((text) => ({ text })), is_anonymous: p.target === 'channel' ? true : p.anonymous, allows_multiple_answers: p.multiple }) as { message_id?: number; chat?: { id?: number }; poll?: { id?: string } };
    if (!msg?.poll?.id) throw new Error('Telegram so‘rovnoma identifikatorini qaytarmadi');
    db.prepare('UPDATE telegram_group_polls SET tg_poll_id=?, message_id=?, chat_id=?, posted_at=?, close_at=?, votes=?, total_voters=0, updated_at=? WHERE id=?')
      .run(msg.poll.id, msg.message_id ?? null, msg.chat?.id !== undefined ? String(msg.chat.id) : null, now, p.closeHours ? now + p.closeHours * HOUR : null, JSON.stringify(p.options.map(() => 0)), now, p.id);
  } catch (e) {
    db.prepare("UPDATE telegram_group_polls SET status='draft', updated_at=? WHERE id=?").run(now, p.id);
    const why = String((e as Error).message).slice(0, 160);
    throw new ApiError(502, p.target === 'channel' ? `Kanalga yuborilmadi: ${why}` : `Guruhga yuborilmadi: ${why}`);
  }
  await replaceOldPolls(db, api, p.id, now).catch((e) => console.warn('[telegram-poll] eski so‘rovnomalar:', (e as Error).message));
  return get(db, p.id);
}

/**
 * Shu chatda bitta so'rovnoma turadi (egasi, 2026-12-19: «o'yinlar va so'rovnomalar keyingisi kelsa oldingisi o'chiriladi»):
 * yangisi chiqqach eskisi avval yopiladi (natijasi saqlanib, logga yoziladi), keyin xabari o'chiriladi.
 */
async function replaceOldPolls(db: DatabaseSync, api: TgApi, keepId: string, now: number): Promise<number> {
  const cur = db.prepare('SELECT chat_id FROM telegram_group_polls WHERE id=?').get(keepId) as { chat_id: string | null } | undefined;
  if (!cur?.chat_id) return 0;
  let removed = 0;
  for (const o of db.prepare('SELECT id, status, chat_id, message_id FROM telegram_group_polls WHERE chat_id=? AND id<>? AND message_id IS NOT NULL').all(cur.chat_id, keepId) as { id: string; status: string; chat_id: string; message_id: number }[]) {
    if (o.status === 'open') await closePoll(db, api, o.id, now).catch((e) => console.warn('[telegram-poll] eski so‘rovnoma yopilmadi:', (e as Error).message));
    try { await api('deleteMessage', { chat_id: o.chat_id, message_id: o.message_id }); removed++; }
    catch (e) { if (!/not found|MESSAGE_ID_INVALID|message to delete|can't be deleted/i.test((e as Error).message)) { console.warn('[telegram-poll] eski so‘rovnoma o‘chmadi, keyingisida qayta uriniladi:', (e as Error).message); continue; } }
    db.prepare('UPDATE telegram_group_polls SET message_id=NULL, updated_at=? WHERE id=?').run(now, o.id);
  }
  return removed;
}

function applyResults(db: DatabaseSync, id: string, poll: { options?: { voter_count?: number }[]; total_voter_count?: number }, now: number): void {
  const votes = (poll.options ?? []).map((o) => Number(o?.voter_count ?? 0));
  db.prepare('UPDATE telegram_group_polls SET votes=?, total_voters=?, updated_at=? WHERE id=?').run(JSON.stringify(votes), Number(poll.total_voter_count ?? 0), now, id);
}

export async function closePoll(db: DatabaseSync, api: TgApi, id: string, now = Date.now()): Promise<GroupPoll> {
  const p = get(db, id);
  if (p.status !== 'open') throw new ApiError(409, 'Faqat ochiq so‘rovnomani yopish mumkin');
  const r = db.prepare('SELECT chat_id, message_id FROM telegram_group_polls WHERE id=?').get(p.id) as { chat_id: string | null; message_id: number | null };
  if (r.message_id) {
    try { applyResults(db, p.id, await api('stopPoll', { chat_id: r.chat_id ?? p.chatRef, message_id: r.message_id }), now); }
    catch (e) { if (!/poll has already been closed|message to stop not found|message can't be stopped/i.test((e as Error).message)) throw new ApiError(502, `Telegram so‘rovnomani yopmadi: ${String((e as Error).message).slice(0, 160)}`); }
  }
  db.prepare("UPDATE telegram_group_polls SET status='closed', closed_at=?, updated_at=? WHERE id=?").run(now, now, p.id);
  const done = get(db, p.id);
  logResults(done);
  return done;
}

/** Yopilgan so'rovnoma natijasi Railway logiga yoziladi (keyin tahlil uchun logdan olinadi). Faqat sonlar — kim ovoz bergani yozilmaydi. */
function logResults(p: GroupPoll): void {
  const total = p.votes.reduce((a, b) => a + b, 0);
  const parts = p.options.map((o, i) => `${o} = ${p.votes[i] ?? 0}${total ? ` (${Math.round((p.votes[i] ?? 0) / total * 100)}%)` : ''}`);
  console.log('[telegram-poll] natija %s %s | %s | ovoz berganlar: %d | %s', p.target, p.id, p.question, p.totalVoters, parts.join('; '));
}

/** Rejalashtirilgan vaqti kelgan qoralamalarni yuboradi (har chaqiruvda ko'pi bilan bittasi, eng eskisidan). Xato bo'lsa qoralama qoladi va keyingi chaqiruvda qayta uriniladi. */
export async function postScheduledPolls(db: DatabaseSync, api: TgApi, channelRef: string | null | undefined, now = Date.now()): Promise<number> {
  const r = db.prepare("SELECT id FROM telegram_group_polls WHERE status='draft' AND scheduled_at IS NOT NULL AND scheduled_at<=? ORDER BY scheduled_at LIMIT 1").get(now) as { id: string } | undefined;
  if (!r) return 0;
  try { const p = await postPoll(db, api, r.id, now, channelRef); console.log('[telegram-poll] rejadagi so‘rovnoma yuborildi: %s %s | %s', p.target, p.id, p.question); return 1; }
  catch (e) { console.warn('[telegram-poll] rejadagi so‘rovnoma yuborilmadi: %s', (e as Error).message); return 0; }
}

/** Belgilangan vaqti o'tgan ochiq so'rovnomalarni yopadi. */
export async function closeDuePolls(db: DatabaseSync, api: TgApi, now = Date.now()): Promise<number> {
  let n = 0;
  for (const r of db.prepare("SELECT id FROM telegram_group_polls WHERE status='open' AND close_at IS NOT NULL AND close_at<=?").all(now) as { id: string }[]) {
    try { await closePoll(db, api, r.id, now); n++; } catch (e) { console.warn('[telegram-poll] yopilmadi:', (e as Error).message); }
  }
  return n;
}

/** Telegram `poll` (natija holati) va `poll_answer` (ochiq so'rovnomada kim nima tanladi) yangilanishlari. */
export function handlePollUpdate(db: DatabaseSync, update: any, now = Date.now()): boolean {
  if (update?.poll?.id) {
    const row = db.prepare('SELECT id, status FROM telegram_group_polls WHERE tg_poll_id=?').get(String(update.poll.id)) as { id: string; status: string } | undefined;
    if (!row) return false;
    applyResults(db, row.id, update.poll, now);
    if (update.poll.is_closed && row.status === 'open') db.prepare("UPDATE telegram_group_polls SET status='closed', closed_at=? WHERE id=?").run(now, row.id);
    return true;
  }
  const a = update?.poll_answer;
  if (a?.poll_id && a.user?.id) {
    const row = db.prepare('SELECT id FROM telegram_group_polls WHERE tg_poll_id=?').get(String(a.poll_id)) as { id: string } | undefined;
    if (!row) return false;
    const ids = Array.isArray(a.option_ids) ? a.option_ids.map(Number).filter(Number.isInteger) : [];
    if (ids.length) db.prepare('INSERT INTO telegram_group_poll_answers(poll_id,user_tg_id,option_ids,at) VALUES(?,?,?,?) ON CONFLICT(poll_id,user_tg_id) DO UPDATE SET option_ids=excluded.option_ids, at=excluded.at').run(row.id, Number(a.user.id), JSON.stringify(ids), now);
    else db.prepare('DELETE FROM telegram_group_poll_answers WHERE poll_id=? AND user_tg_id=?').run(row.id, Number(a.user.id)); // ovozini qaytarib oldi
    return true;
  }
  return false;
}

/** Ochiq (anonim bo'lmagan) so'rovnomada kim qaysi variantni tanlagani — faqat admin ko'radi. */
export function pollVoters(db: DatabaseSync, id: string): { name: string; options: number[] }[] {
  const p = get(db, id);
  if (p.anonymous) return [];
  return (db.prepare(`SELECT a.user_tg_id AS tg, a.option_ids AS ids, COALESCE(pl.nickname, '') AS name FROM telegram_group_poll_answers a
    LEFT JOIN players pl ON pl.tg_id=a.user_tg_id WHERE a.poll_id=? ORDER BY a.at LIMIT 500`).all(p.id) as { tg: number; ids: string; name: string }[])
    .map((r) => { let options: number[] = []; try { options = JSON.parse(r.ids); } catch { /* buzilgan */ } return { name: r.name || `TG ${r.tg}`, options }; });
}

/** Auditoriya so'rovnomasi (2026-12-18): kanal uchun 6 ta qoralama, bot ularni navbat bilan o'zi yuboradi (AUDIENCE_GAP), har biri 12 soatda o'zi yopiladi.
 *  Bir marta qo'shiladi: admin o'chirsa, qayta paydo bo'lmaydi. */
// Matnlar JSON'da: bu Telegram'dagi kontent, interfeys tarjima katalogiga kirmaydi
export const AUDIENCE_POLLS_2026_12: { question: string; options: string[] }[] = audiencePollsJson;

/** Auditoriya so'rovnomalari orasidagi vaqt: birinchisi ishga tushgandan 5 daqiqa keyin, keyin har 3 soatda bittadan; har biri 12 soatda o'zi yopiladi. */
export const AUDIENCE_FIRST_DELAY = 5 * 60_000, AUDIENCE_GAP = 3 * HOUR;

/** Toshkent vaqti (UTC+5) bo'yicha 23:00–08:00 tun: shu oraliqqa tushgan so'rovnoma ertalab 08:00 ga suriladi (foydalanuvchi tanlovi, 2026-12-18). */
const TASHKENT_OFFSET = 5 * HOUR, NIGHT_FROM = 23, NIGHT_TO = 8;
export function audienceSchedule(now: number, count: number): number[] {
  const out: number[] = []; let t = now + AUDIENCE_FIRST_DELAY;
  for (let i = 0; i < count; i++) {
    const local = t + TASHKENT_OFFSET, h = new Date(local).getUTCHours();
    if (h >= NIGHT_FROM || h < NIGHT_TO) {
      const day = Math.floor(local / (24 * HOUR)) * 24 * HOUR + (h >= NIGHT_FROM ? 24 * HOUR : 0);
      t = day + NIGHT_TO * HOUR - TASHKENT_OFFSET;
    }
    out.push(t); t += AUDIENCE_GAP;
  }
  return out;
}

export function seedAudiencePolls(db: DatabaseSync, chatRef: string, now = Date.now()): number {
  const key = 'audience-2026-12';
  if (db.prepare('SELECT 1 FROM telegram_poll_seeds WHERE key=?').get(key)) return 0;
  const times = audienceSchedule(now, AUDIENCE_POLLS_2026_12.length);
  // Ro'yxatda yuqoridan pastga savol tartibida ko'rinsin (ro'yxat updated_at bo'yicha kamayib boradi)
  AUDIENCE_POLLS_2026_12.forEach((q, i) => {
    const p = createPoll(db, chatRef, { ...q, target: 'channel', anonymous: true, multiple: false, closeHours: 12 }, now + (AUDIENCE_POLLS_2026_12.length - i));
    db.prepare('UPDATE telegram_group_polls SET scheduled_at=? WHERE id=?').run(times[i], p.id);
  });
  db.prepare('INSERT INTO telegram_poll_seeds(key, at) VALUES(?, ?)').run(key, now);
  return AUDIENCE_POLLS_2026_12.length;
}
