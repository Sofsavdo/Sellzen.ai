// Kanaldagi rasm konkursi (egasi, 2026-12-18): «Konkursda qatnashish» tugmasi botga olib keladi →
// bot rasm, ism-familiya va viloyatni so'raydi → admin tasdiqlagach (yoki avtomatik) rasm kanalga chiqadi,
// tagida «❤️ Layk» va «📨 Do'stlarga yuborish» tugmalari yonma-yon. Konkurs takrorlanadi: admin nom, mavzu, yakun vaqti,
// g'oliblar soni, e'lon matni va posterini o'zgartiradi, «Yangi konkurs» bilan keyingi bosqichni boshlaydi. Layk faqat kanal obunachisiga, har bir rasmga bittadan
// (qayta bosilsa qaytarib olinadi). G'oliblar: yakuniy vaqtda eng ko'p haqiqiy layk to'plagan 10 kishi.
//
// Halollik qoidalari (oldindan e'lon qilinadi va admin panelda ko'rinadi):
//  1. Layk bosishda kanal a'zoligi Telegram'dan jonli tekshiriladi; obuna bo'lmagan layk bosa olmaydi.
//  2. Kanaldan chiqib ketgan odamning layki hisobdan chiqadi (kanal chat_member yangilanishi + yakuniy qayta tekshiruv).
//  3. Bir kishi bitta rasm bilan qatnashadi. Har kim har bir rasmga faqat bitta layk.
//  4. Shubhali belgilar admin uchun: 10 daqiqadagi eng ko'p layk (to'lqin), kanalga layk bosishdan ≤1 soat oldin qo'shilganlar,
//     username'siz akkauntlar. Admin ishtirokchini chetlatishi yoki qayta tiklashi mumkin.
//  5. Yakuniy vaqtdan keyin layk va yangi rasm qabul qilinmaydi. Teng ball: shu songa birinchi yetgan yuqorida.
import type { DatabaseSync } from 'node:sqlite';
import { ApiError, roleOf } from './db';

type TgApi = (method: string, body: Record<string, unknown>) => Promise<any>;
const MIN = 60_000, HOUR = 60 * MIN;

export const CONTEST_PAYLOAD = 'konkurs';
export const LIKE_PREFIX = 'kl:';
const REGION_PREFIX = 'kr:';
const SEND_DATA = 'ksend';
const CANCEL_DATA = 'kcancel';
const CHECK_DATA = 'kchk';
const APPROVE_PREFIX = 'ka:';
const REJECT_PREFIX = 'kx:';
/** Toshkent vaqti bilan 2026-12-31 20:00 (UTC 15:00): layk va qabul yopiladi. Admin paneldan o'zgaradi. */
export const DEFAULT_ENDS_AT = Date.UTC(2026, 11, 31, 15, 0);
export const WINNERS = 10;
export const DEFAULT_TITLE = 'Sellzen Yangi yil konkursi';
export const DEFAULT_TOPIC = 'Sellzen haqida kreativ rasm';
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
/** Toshkent vaqti bilan «31-dekabr soat 20:00». */
export function formatWhen(ms: number): string {
  const d = new Date(ms + 5 * HOUR);
  return `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]} soat ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
const DRAFT_TTL = 24 * HOUR;
export const FRESH_JOIN_MS = HOUR;
export const BURST_WINDOW_MS = 10 * MIN;

export const REGIONS = ['Toshkent shahri', 'Toshkent viloyati', 'Andijon', 'Farg‘ona', 'Namangan', 'Samarqand', 'Buxoro', 'Navoiy', 'Qashqadaryo', 'Surxondaryo', 'Jizzax', 'Sirdaryo', 'Xorazm', 'Qoraqalpog‘iston', 'Chet el'];

export const DEFAULT_ANNOUNCE = [
  '🎄 Sellzen Yangi yil konkursi!',
  '',
  'Sellzen haqida kreativ rasm yarating, eng ko‘p layk yig‘ing va g‘olib bo‘ling.',
  '',
  '🏆 Sovrinlar:',
  '🥇 1-o‘rin: 1 yillik Premium + 1 500 000 so‘m',
  '🥈 2-o‘rin: 6 oylik Premium + 500 000 so‘m',
  '🥉 3-o‘rin: 3 oylik Premium + 300 000 so‘m',
  '⭐ 4–10-o‘rinlar: 1 oylik Premium + 100 000 so‘m',
  '',
  '📌 Qanday qatnashiladi:',
  '1. «Konkursda qatnashish» tugmasini bosing.',
  '2. Botga rasmingiz, ism-familiyangiz va viloyatingizni yuboring.',
  '3. Admin tekshirgach, rasmingiz kanalga chiqadi.',
  '4. Do‘stlaringizni kanalga taklif qiling va layk yig‘ing.',
  '',
  '📏 Qoidalar:',
  '• Layk faqat kanal obunachilariga, har bir rasmga bittadan.',
  '• Kanaldan chiqib ketganlarning layki hisobdan chiqadi.',
  '• Bir kishi 1 ta rasm bilan qatnashadi, rasm Sellzen haqida va o‘zingizniki bo‘lsin.',
  '• Soxta akkaunt yoki sotib olingan layk aniqlansa, ishtirokchi chetlatiladi.',
  '• Layklar 31-dekabr soat 20:00 da yopiladi. Eng ko‘p layk to‘plagan 10 kishi g‘olib.',
].join('\n');

export interface ContestConfig { active: boolean; autoApprove: boolean; endsAt: number; announceText: string; announceMessageId: number | null; posterFileId: string | null; title: string; topic: string; winners: number; round: number; customAnnounce: boolean }

/** Yangi konkurs uchun e'lon shabloni: nom, mavzu, g'oliblar soni va yakun vaqtidan. Sovrinlarni admin o'zi yozadi. */
export function announceTemplate(c: { title: string; topic: string; winners: number; endsAt: number }): string {
  return [
    `🎨 ${c.title}!`,
    '',
    `Mavzu: ${c.topic}. Rasm yarating, eng ko‘p layk yig‘ing va g‘olib bo‘ling.`,
    '',
    '🏆 Sovrinlar:',
    '🥇 1-o‘rin: …',
    '🥈 2-o‘rin: …',
    '🥉 3-o‘rin: …',
    '',
    '📌 Qanday qatnashiladi:',
    '1. «Konkursda qatnashish» tugmasini bosing.',
    '2. Botga rasmingiz, ism-familiyangiz va viloyatingizni yuboring.',
    '3. Admin tekshirgach, rasmingiz kanalga chiqadi.',
    '4. Do‘stlaringizni kanalga taklif qiling va layk yig‘ing.',
    '',
    '📏 Qoidalar:',
    '• Layk faqat kanal obunachilariga, har bir rasmga bittadan.',
    '• Kanaldan chiqib ketganlarning layki hisobdan chiqadi.',
    '• Bir kishi 1 ta rasm bilan qatnashadi, rasm mavzuga mos va o‘zingizniki bo‘lsin.',
    '• Soxta akkaunt yoki sotib olingan layk aniqlansa, ishtirokchi chetlatiladi.',
    `• Layklar ${formatWhen(c.endsAt)} da yopiladi. Eng ko‘p layk to‘plagan ${c.winners} kishi g‘olib.`,
  ].join('\n');
}

export function ensureContestTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS contest_config (
    id INTEGER PRIMARY KEY CHECK (id = 1), active INTEGER NOT NULL DEFAULT 0, auto_approve INTEGER NOT NULL DEFAULT 0,
    ends_at INTEGER NOT NULL, announce_text TEXT, announce_message_id INTEGER, poster_file_id TEXT, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS contest_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tg_id INTEGER NOT NULL, username TEXT, full_name TEXT NOT NULL, region TEXT NOT NULL,
    file_id TEXT NOT NULL, file_kind TEXT NOT NULL DEFAULT 'photo', status TEXT NOT NULL DEFAULT 'pending', number INTEGER,
    chat_id TEXT, message_id INTEGER, reason TEXT, created_at INTEGER NOT NULL, decided_at INTEGER, posted_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS contest_entries_tg ON contest_entries(tg_id, status);
  CREATE TABLE IF NOT EXISTS contest_likes (
    entry_id INTEGER NOT NULL, tg_id INTEGER NOT NULL, has_username INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL,
    PRIMARY KEY (entry_id, tg_id)
  );
  CREATE TABLE IF NOT EXISTS contest_drafts (
    tg_id INTEGER PRIMARY KEY, step TEXT NOT NULL, file_id TEXT, file_kind TEXT, full_name TEXT, region TEXT, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS contest_channel_members (
    tg_id INTEGER PRIMARY KEY, joined_at INTEGER, left_at INTEGER
  );`);
  // Takroriy konkurslar (egasi, 2026-12-18): nom, mavzu, g'oliblar soni va bosqich raqami. Eski bosqich ishtirokchilari tarixda qoladi.
  const addCol = (table: string, col: string, def: string) => {
    if (!(db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  };
  addCol('contest_config', 'title', 'TEXT');
  addCol('contest_config', 'topic', 'TEXT');
  addCol('contest_config', 'winners', 'INTEGER');
  addCol('contest_config', 'round', 'INTEGER NOT NULL DEFAULT 1');
  addCol('contest_entries', 'round', 'INTEGER NOT NULL DEFAULT 1');
  db.exec('CREATE INDEX IF NOT EXISTS contest_entries_round ON contest_entries(round, status)');
  if (!db.prepare('SELECT 1 FROM contest_config WHERE id=1').get()) db.prepare('INSERT INTO contest_config(id, ends_at, updated_at) VALUES(1, ?, ?)').run(DEFAULT_ENDS_AT, Date.now());
}

export function contestConfig(db: DatabaseSync): ContestConfig {
  const r = db.prepare('SELECT * FROM contest_config WHERE id=1').get() as any;
  const round = Number(r.round ?? 1) || 1;
  const base = { title: r.title || DEFAULT_TITLE, topic: r.topic || DEFAULT_TOPIC, winners: Number(r.winners ?? 0) || WINNERS, endsAt: Number(r.ends_at) };
  const fallback = round === 1 && base.title === DEFAULT_TITLE && base.topic === DEFAULT_TOPIC && base.winners === WINNERS ? DEFAULT_ANNOUNCE : announceTemplate(base);
  return { active: !!r.active, autoApprove: !!r.auto_approve, ...base, announceText: r.announce_text || fallback, customAnnounce: !!r.announce_text, announceMessageId: r.announce_message_id == null ? null : Number(r.announce_message_id), posterFileId: r.poster_file_id ?? null, round };
}
const currentRound = (db: DatabaseSync) => contestConfig(db).round;

const MIN_END = Date.UTC(2026, 0, 1), MAX_END = Date.UTC(2036, 0, 1);
function readMeta(b: Record<string, unknown>, c: { title: string; topic: string; winners: number; endsAt: number }) {
  const title = b.title === undefined ? c.title : clean(b.title, 60);
  const topic = b.topic === undefined ? c.topic : clean(b.topic, 120);
  const winners = b.winners === undefined ? c.winners : Number(b.winners);
  const endsAt = b.endsAt === undefined ? c.endsAt : Number(b.endsAt);
  if (title.length < 3) throw new ApiError(400, 'Konkurs nomi kamida 3 harf bo‘lsin');
  if (topic.length < 3) throw new ApiError(400, 'Konkurs mavzusi kamida 3 harf bo‘lsin');
  if (!Number.isInteger(winners) || winners < 1 || winners > 50) throw new ApiError(400, 'G‘oliblar soni 1 dan 50 gacha bo‘lsin');
  if (!Number.isFinite(endsAt) || endsAt < MIN_END || endsAt > MAX_END) throw new ApiError(400, 'Yakun vaqti noto‘g‘ri');
  return { title, topic, winners, endsAt };
}

export function updateContestConfig(db: DatabaseSync, b: Record<string, unknown>, now = Date.now()): ContestConfig {
  const c = contestConfig(db);
  const active = b.active === undefined ? c.active : b.active === true;
  const autoApprove = b.autoApprove === undefined ? c.autoApprove : b.autoApprove === true;
  const meta = readMeta(b, c);
  // Matn o'zgartirilmagan bo'lsa (shablon), u nom/mavzu/vaqt bilan birga yangilanadi; admin yozgan matn saqlanadi.
  let text: string | null = b.announceText === undefined ? (c.customAnnounce ? c.announceText : null) : String(b.announceText ?? '').replace(/\r/g, '').trim() || null;
  if (text && text.length > 1000) throw new ApiError(400, 'E’lon matni 1000 belgidan oshmasin (Telegram rasm tagiga 1024 belgigacha ruxsat beradi)');
  if (text && !c.customAnnounce && text === c.announceText) text = null;
  db.prepare('UPDATE contest_config SET active=?, auto_approve=?, ends_at=?, announce_text=?, title=?, topic=?, winners=?, updated_at=? WHERE id=1')
    .run(Number(active), Number(autoApprove), meta.endsAt, text, meta.title, meta.topic, meta.winners, now);
  return contestConfig(db);
}

/** Yangi konkurs bosqichi: oldingi ishtirokchilar, layklar va g'oliblar tarixda qoladi, ro'yxat va raqamlash noldan.
 *  Konkurs o'chiq holatda boshlanadi: admin e'lon va posterni tayyorlab, keyin yoqadi. */
export function startNewRound(db: DatabaseSync, b: Record<string, unknown>, now = Date.now()): ContestConfig {
  const c = contestConfig(db);
  const meta = readMeta(b, c);
  if (meta.endsAt <= now) throw new ApiError(400, 'Yangi konkursning yakun vaqti kelajakda bo‘lsin');
  db.prepare('UPDATE contest_config SET round=?, active=0, ends_at=?, title=?, topic=?, winners=?, announce_text=NULL, announce_message_id=NULL, poster_file_id=NULL, updated_at=? WHERE id=1')
    .run(c.round + 1, meta.endsAt, meta.title, meta.topic, meta.winners, now);
  db.prepare('DELETE FROM contest_drafts').run();
  return contestConfig(db);
}

const isOpen = (c: ContestConfig, now: number) => c.active && now < c.endsAt;
const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const channelSlug = (channelRef: string): string | null => /^@[A-Za-z0-9_]{4,}$/.test(channelRef) ? channelRef.slice(1) : null;
export const postLink = (channelRef: string, messageId: number): string | null => { const s = channelSlug(channelRef); return s ? `https://t.me/${s}/${messageId}` : null; };
export const joinUrl = (botUsername: string) => `https://t.me/${botUsername}?start=${CONTEST_PAYLOAD}`;

// ---------------- Layklar va hisob ----------------
/** «Hozir kanalda emas» — oxirgi ma'lum holati chiqib ketgan. */
const LEFT_SQL = `EXISTS (SELECT 1 FROM contest_channel_members m WHERE m.tg_id=l.tg_id AND m.left_at IS NOT NULL AND (m.joined_at IS NULL OR m.left_at >= m.joined_at))`;
export function validLikes(db: DatabaseSync, entryId: number): number {
  return Number((db.prepare(`SELECT COUNT(*) AS n FROM contest_likes l WHERE l.entry_id=? AND NOT ${LEFT_SQL}`).get(entryId) as { n: number }).n);
}

export interface EntryStats { total: number; valid: number; left: number; fresh: number; noUsername: number; peak10: number; lastValidAt: number | null; suspicious: boolean }
export function entryStats(db: DatabaseSync, entryId: number): EntryStats {
  const likes = db.prepare(`SELECT l.at, l.has_username AS hu, m.joined_at AS j, (${LEFT_SQL}) AS gone FROM contest_likes l LEFT JOIN contest_channel_members m ON m.tg_id=l.tg_id WHERE l.entry_id=? ORDER BY l.at`).all(entryId) as { at: number; hu: number; j: number | null; gone: number }[];
  let peak = 0, lo = 0, lastValid: number | null = null, left = 0, fresh = 0, noUser = 0;
  for (let i = 0; i < likes.length; i++) {
    const x = likes[i]!;
    while (Number(likes[lo]!.at) < Number(x.at) - BURST_WINDOW_MS) lo++;
    peak = Math.max(peak, i - lo + 1);
    if (x.gone) left++; else lastValid = Number(x.at);
    if (x.j != null && Number(x.at) - Number(x.j) <= FRESH_JOIN_MS && Number(x.at) >= Number(x.j)) fresh++;
    if (!x.hu) noUser++;
  }
  const valid = likes.length - left;
  const suspicious = peak >= 30 || (valid >= 20 && fresh / Math.max(valid, 1) > 0.6);
  return { total: likes.length, valid, left, fresh, noUsername: noUser, peak10: peak, lastValidAt: lastValid, suspicious };
}

export function likeMarkup(db: DatabaseSync, entryId: number, channelRef: string, messageId: number | null) {
  const n = validLikes(db, entryId);
  const like = { text: `❤️ ${n}`, callback_data: `${LIKE_PREFIX}${entryId}` };
  const link = messageId ? postLink(channelRef, messageId) : null;
  const share = link ? { text: '📨 Do‘stlarga yuborish', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Konkursda shu rasmga ❤️ bosib yordam bering!')}` } : null;
  return { inline_keyboard: [share ? [like, share] : [like]] };
}

const refreshTimers = new Map<number, ReturnType<typeof setTimeout>>();
/** Tugmadagi son: tez-tez bosilganda Telegram cheklovidan chiqmaslik uchun 2 soniyada bir marta yangilanadi. */
function scheduleRefresh(db: DatabaseSync, api: TgApi, entryId: number, channelRef: string, delay = 2000): void {
  if (refreshTimers.has(entryId)) return;
  const t = setTimeout(() => { refreshTimers.delete(entryId); void refreshEntryButtons(db, api, entryId, channelRef).catch(() => undefined); }, delay);
  (t as { unref?: () => void }).unref?.();
  refreshTimers.set(entryId, t);
}
export async function refreshEntryButtons(db: DatabaseSync, api: TgApi, entryId: number, channelRef: string): Promise<void> {
  const e = db.prepare('SELECT status, chat_id, message_id FROM contest_entries WHERE id=?').get(entryId) as { status: string; chat_id: string | null; message_id: number | null } | undefined;
  if (!e?.message_id || !e.chat_id) return;
  const markup = e.status === 'approved' ? likeMarkup(db, entryId, channelRef, Number(e.message_id)) : { inline_keyboard: [] };
  await api('editMessageReplyMarkup', { chat_id: e.chat_id, message_id: e.message_id, reply_markup: markup }).catch((err) => { if (!/not modified/i.test(String((err as Error).message))) throw err; });
}

const memberStatus = (m: any): boolean => ['creator', 'administrator', 'member'].includes(String(m?.status)) || (m?.status === 'restricted' && m?.is_member !== false);
async function isMember(api: TgApi, channelRef: string, tgId: number): Promise<boolean | null> {
  try { return memberStatus(await api('getChatMember', { chat_id: channelRef, user_id: tgId })); } catch { return null; }
}
function markMember(db: DatabaseSync, tgId: number, member: boolean, now: number): boolean {
  const r = db.prepare('SELECT joined_at, left_at FROM contest_channel_members WHERE tg_id=?').get(tgId) as { joined_at: number | null; left_at: number | null } | undefined;
  const isLeft = !!r && r.left_at != null && (r.joined_at == null || r.left_at >= r.joined_at);
  if (member) {
    if (!r) { db.prepare('INSERT INTO contest_channel_members(tg_id, joined_at, left_at) VALUES(?, NULL, NULL)').run(tgId); return false; } // qachon qo'shilgani noma'lum (konkursdan oldin)
    if (isLeft) { db.prepare('UPDATE contest_channel_members SET joined_at=? WHERE tg_id=?').run(now, tgId); return true; }
    return false;
  }
  if (isLeft) return false;
  db.prepare('INSERT INTO contest_channel_members(tg_id, joined_at, left_at) VALUES(?, NULL, ?) ON CONFLICT(tg_id) DO UPDATE SET left_at=excluded.left_at').run(tgId, now);
  return true;
}
/** Kanal a'zoligi o'zgarganda (chat_member): qo'shilgan vaqt saqlanadi, chiqib ketganning layklari hisobdan chiqadi. */
function onChannelMember(db: DatabaseSync, api: TgApi, channelRef: string, upd: any, now: number): void {
  const user = upd.new_chat_member?.user, id = Number(user?.id);
  if (!id || user?.is_bot) return;
  const now_ = memberStatus(upd.new_chat_member), was = memberStatus(upd.old_chat_member);
  if (now_ && !was) db.prepare('INSERT INTO contest_channel_members(tg_id, joined_at, left_at) VALUES(?, ?, NULL) ON CONFLICT(tg_id) DO UPDATE SET joined_at=excluded.joined_at').run(id, now);
  else if (!now_ && was) markMember(db, id, false, now);
  else return;
  for (const r of db.prepare("SELECT l.entry_id AS e FROM contest_likes l JOIN contest_entries c ON c.id=l.entry_id WHERE l.tg_id=? AND c.status='approved'").all(id) as { e: number }[]) scheduleRefresh(db, api, Number(r.e), channelRef);
}

async function toggleLike(db: DatabaseSync, api: TgApi, q: any, channelRef: string, now: number): Promise<{ text: string; alert?: boolean }> {
  const id = Number(String(q.data).slice(LIKE_PREFIX.length));
  const e = db.prepare('SELECT * FROM contest_entries WHERE id=?').get(id) as any;
  if (!e || e.status !== 'approved') return { text: 'Bu rasm konkursda qatnashmayapti.', alert: true };
  const cfg = contestConfig(db);
  if (Number(e.round ?? 1) !== cfg.round || now >= cfg.endsAt) return { text: 'Konkurs yakunlandi, layklar yopilgan.', alert: true };
  const tgId = Number(q.from?.id);
  if (!tgId || q.from?.is_bot) return { text: 'Layk qabul qilinmadi.' };
  const member = await isMember(api, channelRef, tgId);
  if (member === null) return { text: 'Hozir tekshirib bo‘lmadi. Birozdan keyin qayta bosing.', alert: true };
  if (!member) return { text: `Layk bosish uchun avval ${channelRef} kanaliga obuna bo‘ling.`, alert: true };
  markMember(db, tgId, true, now);
  const had = db.prepare('DELETE FROM contest_likes WHERE entry_id=? AND tg_id=?').run(id, tgId);
  let text: string;
  if (Number(had.changes)) text = 'Layk qaytarib olindi.';
  else { db.prepare('INSERT INTO contest_likes(entry_id, tg_id, has_username, at) VALUES(?,?,?,?)').run(id, tgId, q.from?.username ? 1 : 0, now); text = '❤️ Layk qo‘shildi!'; }
  scheduleRefresh(db, api, id, channelRef);
  return { text };
}

// ---------------- Ro'yxat va g'oliblar ----------------
export interface EntryView { id: number; number: number | null; tgId: number; username: string | null; fullName: string; region: string; status: string; reason: string | null; createdAt: number; postedAt: number | null; link: string | null; stats: EntryStats }
export function listEntries(db: DatabaseSync, channelRef: string): EntryView[] {
  return (db.prepare(`SELECT * FROM contest_entries WHERE round=? ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 WHEN 'disqualified' THEN 2 ELSE 3 END, created_at DESC LIMIT 1000`).all(currentRound(db)) as any[]).map((e) => ({
    id: Number(e.id), number: e.number == null ? null : Number(e.number), tgId: Number(e.tg_id), username: e.username ?? null, fullName: e.full_name, region: e.region, status: e.status, reason: e.reason ?? null,
    createdAt: Number(e.created_at), postedAt: e.posted_at == null ? null : Number(e.posted_at), link: e.message_id ? postLink(channelRef, Number(e.message_id)) : null, stats: entryStats(db, Number(e.id)),
  }));
}
/** Haqiqiy layk bo'yicha tartib; teng bo'lsa shu songa oldinroq yetgan (oxirgi haqiqiy layki erta bo'lgan) yuqorida. */
export function ranking(db: DatabaseSync, channelRef: string, limit = contestConfig(db).winners): EntryView[] {
  return listEntries(db, channelRef).filter((e) => e.status === 'approved' && e.stats.valid > 0)
    .sort((a, b) => b.stats.valid - a.stats.valid || (a.stats.lastValidAt ?? 0) - (b.stats.lastValidAt ?? 0) || a.id - b.id).slice(0, limit);
}
export function winnersText(db: DatabaseSync, channelRef: string): string {
  const top = ranking(db, channelRef);
  const medal = (i: number) => ['🥇', '🥈', '🥉'][i] ?? '⭐';
  const lines = [`🏆 ${contestConfig(db).title} g‘oliblari!`, ''];
  if (!top.length) lines.push('Hozircha layk to‘plagan ishtirokchi yo‘q.');
  top.forEach((e, i) => lines.push(`${medal(i)} ${i + 1}. ${e.fullName} (${e.region}) — ${e.stats.valid} ❤️`));
  lines.push('', 'Hammaga qatnashganingiz uchun rahmat! G‘oliblar bilan admin bog‘lanadi.');
  return lines.join('\n');
}

// ---------------- Kanalga chiqarish ----------------
export function entryCaption(e: { number: number | null; full_name: string; region: string }, endsAt: number, title?: string): string {
  return [`🎨 ${title ? `${title}: ishtirokchi` : 'Konkurs ishtirokchisi'}${e.number ? ` №${e.number}` : ''}`, `👤 ${e.full_name}`, `📍 ${e.region}`, '', `❤️ Rasmga layk bosing va do‘stlaringizga yuboring! Layklar ${formatWhen(endsAt)} gacha sanaladi.`, '', '#SellzenKonkurs'].join('\n');
}

export interface ContestDeps { api: TgApi; channelRef: () => string | null; botUsername: () => string | null; isAdmin: (tgId: number) => boolean; adminTgIds: () => number[] }

export async function approveEntry(db: DatabaseSync, d: ContestDeps, id: number, now = Date.now()): Promise<void> {
  const channelRef = d.channelRef();
  if (!channelRef) throw new ApiError(400, 'Kanal sozlanmagan');
  const e = db.prepare('SELECT * FROM contest_entries WHERE id=?').get(id) as any;
  if (!e) throw new ApiError(404, 'Ishtirokchi topilmadi');
  if (e.status === 'approved' && e.message_id) return;
  if (Number(e.round ?? 1) !== contestConfig(db).round) throw new ApiError(409, 'Bu rasm oldingi konkursga tegishli');
  if (e.status !== 'pending' && e.status !== 'rejected') throw new ApiError(409, 'Bu ishtirokchi allaqachon ko‘rib chiqilgan');
  // Ikki admin bir vaqtda bossa ikki post chiqmasin
  if (Number(db.prepare("UPDATE contest_entries SET status='posting' WHERE id=? AND status IN ('pending','rejected')").run(id).changes) !== 1) throw new ApiError(409, 'Kanalga chiqarilmoqda');
  const cfgNow = contestConfig(db);
  const number = e.number ?? Number((db.prepare('SELECT COALESCE(MAX(number),0)+1 AS n FROM contest_entries WHERE round=?').get(Number(e.round ?? 1)) as { n: number }).n);
  const caption = entryCaption({ number, full_name: e.full_name, region: e.region }, cfgNow.endsAt, cfgNow.title);
  try {
    const method = e.file_kind === 'document' ? 'sendDocument' : 'sendPhoto';
    const sent = await d.api(method, { chat_id: channelRef, [e.file_kind === 'document' ? 'document' : 'photo']: e.file_id, caption, reply_markup: likeMarkup(db, id, channelRef, null) }) as { message_id?: number; chat?: { id?: number } };
    if (!sent?.message_id) throw new Error('Telegram xabar raqamini qaytarmadi');
    db.prepare("UPDATE contest_entries SET status='approved', number=?, chat_id=?, message_id=?, decided_at=?, posted_at=?, reason=NULL WHERE id=?").run(number, String(sent.chat?.id ?? channelRef), sent.message_id, now, now, id);
    await refreshEntryButtons(db, d.api, id, channelRef).catch(() => undefined); // ulashish tugmasi post havolasi bilan
  } catch (err) {
    db.prepare('UPDATE contest_entries SET status=? WHERE id=?').run(e.status, id);
    throw new ApiError(502, `Kanalga chiqmadi: ${String((err as Error).message).slice(0, 160)}`);
  }
  const link = postLink(channelRef, Number((db.prepare('SELECT message_id FROM contest_entries WHERE id=?').get(id) as { message_id: number }).message_id));
  await d.api('sendMessage', { chat_id: e.tg_id, text: `🎉 Rasmingiz kanalga chiqdi!${link ? `\n${link}` : ''}\n\nDo‘stlaringizni kanalga taklif qiling va layk yig‘ing. Layk faqat kanal obunachilaridan sanaladi.`,
    ...(link ? { reply_markup: { inline_keyboard: [[{ text: '📨 Do‘stlarga yuborish', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Konkursda rasmimga ❤️ bosib yordam bering!')}` }]] } } : {}) }).catch(() => undefined);
}

export async function rejectEntry(db: DatabaseSync, d: ContestDeps, id: number, reason: string, now = Date.now()): Promise<void> {
  const e = db.prepare('SELECT * FROM contest_entries WHERE id=?').get(id) as any;
  if (!e) throw new ApiError(404, 'Ishtirokchi topilmadi');
  if (e.status !== 'pending') throw new ApiError(409, 'Faqat kutilayotgan rasmni rad etish mumkin');
  const why = clean(reason, 200) || 'rasm konkurs shartlariga mos kelmadi';
  db.prepare("UPDATE contest_entries SET status='rejected', reason=?, decided_at=? WHERE id=?").run(why, now, id);
  await d.api('sendMessage', { chat_id: e.tg_id, text: `Rasmingiz qabul qilinmadi: ${why}.\n\nBoshqa rasm bilan qayta qatnashishingiz mumkin.`, reply_markup: { inline_keyboard: [[{ text: '🎨 Qayta yuborish', callback_data: CHECK_DATA }]] } }).catch(() => undefined);
}

/** Chetlatish: post kanalda qoladi, layk tugmasi olinadi va g'oliblar ro'yxatiga kirmaydi. Qayta tiklash mumkin. */
export async function setDisqualified(db: DatabaseSync, d: ContestDeps, id: number, on: boolean, reason = '', now = Date.now()): Promise<void> {
  const e = db.prepare('SELECT status FROM contest_entries WHERE id=?').get(id) as { status: string } | undefined;
  if (!e) throw new ApiError(404, 'Ishtirokchi topilmadi');
  if (on && e.status !== 'approved') throw new ApiError(409, 'Faqat kanalga chiqqan rasmni chetlatish mumkin');
  if (!on && e.status !== 'disqualified') throw new ApiError(409, 'Bu ishtirokchi chetlatilmagan');
  db.prepare('UPDATE contest_entries SET status=?, reason=?, decided_at=? WHERE id=?').run(on ? 'disqualified' : 'approved', on ? clean(reason, 200) || 'halollik qoidasi buzilgan' : null, now, id);
  const ch = d.channelRef(); if (ch) await refreshEntryButtons(db, d.api, id, ch).catch(() => undefined);
}

/** Yakuniy tekshiruv: eng yuqoridagi ishtirokchilarga layk bosganlarning kanal a'zoligi Telegram'dan qayta so'raladi. */
export async function recheckTopLikers(db: DatabaseSync, api: TgApi, channelRef: string, top = 20, pauseMs = 40, now = () => Date.now()): Promise<{ checked: number; left: number }> {
  const ids = ranking(db, channelRef, top).map((e) => e.id);
  if (!ids.length) return { checked: 0, left: 0 };
  const likers = db.prepare(`SELECT DISTINCT tg_id FROM contest_likes WHERE entry_id IN (${ids.map(() => '?').join(',')})`).all(...ids) as { tg_id: number }[];
  let checked = 0, left = 0;
  for (const r of likers) {
    const m = await isMember(api, channelRef, Number(r.tg_id));
    if (m !== null) { checked++; if (markMember(db, Number(r.tg_id), m, now()) && !m) left++; }
    if (pauseMs) await new Promise((res) => setTimeout(res, pauseMs));
  }
  for (const id of ids) await refreshEntryButtons(db, api, id, channelRef).catch(() => undefined);
  return { checked, left };
}

// ---------------- Bot suhbati ----------------
const cancelKb = { inline_keyboard: [[{ text: '❌ Bekor qilish', callback_data: CANCEL_DATA }]] };
function regionKb() {
  const rows: { text: string; callback_data: string }[][] = [];
  for (let i = 0; i < REGIONS.length; i += 2) rows.push(REGIONS.slice(i, i + 2).map((r, j) => ({ text: r, callback_data: `${REGION_PREFIX}${i + j}` })));
  rows.push([{ text: '❌ Bekor qilish', callback_data: CANCEL_DATA }]);
  return { inline_keyboard: rows };
}
const draftOf = (db: DatabaseSync, tgId: number, now: number) => {
  const r = db.prepare('SELECT * FROM contest_drafts WHERE tg_id=?').get(tgId) as any;
  if (r && now - Number(r.updated_at) > DRAFT_TTL) { db.prepare('DELETE FROM contest_drafts WHERE tg_id=?').run(tgId); return undefined; }
  return r as { tg_id: number; step: string; file_id: string | null; file_kind: string | null; full_name: string | null; region: string | null } | undefined;
};
const openEntry = (db: DatabaseSync, tgId: number) => db.prepare("SELECT * FROM contest_entries WHERE tg_id=? AND round=? AND status IN ('pending','posting','approved','disqualified') ORDER BY id DESC LIMIT 1").get(tgId, currentRound(db)) as any;

async function begin(db: DatabaseSync, d: ContestDeps, chatId: number, tgId: number, now: number): Promise<void> {
  const cfg = contestConfig(db), channelRef = d.channelRef();
  if (!isOpen(cfg, now) || !channelRef) { await d.api('sendMessage', { chat_id: chatId, text: cfg.active && now >= cfg.endsAt ? 'Konkurs yakunlandi, yangi rasm qabul qilinmaydi. G‘oliblar kanalda e’lon qilinadi.' : 'Konkurs hozir ochiq emas. Yangiliklarni kanalda kuzatib boring.' }); return; }
  const open = openEntry(db, tgId);
  if (open) {
    const link = open.message_id ? postLink(channelRef, Number(open.message_id)) : null;
    const text = open.status === 'approved' ? `Siz allaqachon qatnashyapsiz. Rasmingiz kanalda${link ? `:\n${link}` : '.'}\n\nHozir ${validLikes(db, Number(open.id))} ta layk. Do‘stlaringizga yuboring!`
      : open.status === 'disqualified' ? 'Rasmingiz halollik qoidasi buzilgani uchun konkursdan chetlatilgan. Savol bo‘lsa, adminga yozing.'
      : 'Rasmingiz admin tekshiruvida. Tasdiqlangach, kanalga chiqadi va sizga xabar beraman.';
    await d.api('sendMessage', { chat_id: chatId, text }); return;
  }
  const member = await isMember(d.api, channelRef, tgId);
  if (member === false) {
    const slug = channelSlug(channelRef);
    await d.api('sendMessage', { chat_id: chatId, text: `Konkursda qatnashish uchun avval ${channelRef} kanaliga obuna bo‘ling, keyin «Tekshirish» tugmasini bosing.`,
      reply_markup: { inline_keyboard: [...(slug ? [[{ text: '📢 Kanalga obuna bo‘lish', url: `https://t.me/${slug}` }]] : []), [{ text: '✅ Tekshirish', callback_data: CHECK_DATA }]] } });
    return;
  }
  db.prepare("INSERT INTO contest_drafts(tg_id, step, updated_at) VALUES(?, 'photo', ?) ON CONFLICT(tg_id) DO UPDATE SET step='photo', file_id=NULL, file_kind=NULL, full_name=NULL, region=NULL, updated_at=excluded.updated_at").run(tgId, now);
  await d.api('sendMessage', { chat_id: chatId, text: `🎨 ${cfg.title}\n\nMavzu: ${cfg.topic}\n\n1/3. Mavzuga mos rasmingizni yuboring (bitta rasm).`, reply_markup: cancelKb });
}

async function notifyAdmins(db: DatabaseSync, d: ContestDeps, entryId: number): Promise<void> {
  const e = db.prepare('SELECT * FROM contest_entries WHERE id=?').get(entryId) as any;
  const caption = `🆕 Konkursga yangi rasm\n👤 ${e.full_name}${e.username ? ` (@${e.username})` : ''}\n📍 ${e.region}\n\nKanalga chiqaraymi?`;
  for (const admin of d.adminTgIds().slice(0, 5)) {
    await d.api(e.file_kind === 'document' ? 'sendDocument' : 'sendPhoto', { chat_id: admin, [e.file_kind === 'document' ? 'document' : 'photo']: e.file_id, caption,
      reply_markup: { inline_keyboard: [[{ text: '✅ Kanalga chiqarish', callback_data: `${APPROVE_PREFIX}${entryId}` }, { text: '❌ Rad etish', callback_data: `${REJECT_PREFIX}${entryId}` }]] } }).catch(() => undefined);
  }
}

async function submit(db: DatabaseSync, d: ContestDeps, chatId: number, from: any, now: number): Promise<void> {
  const dr = draftOf(db, Number(from.id), now);
  if (!dr || dr.step !== 'confirm' || !dr.file_id || !dr.full_name || !dr.region) { await d.api('sendMessage', { chat_id: chatId, text: 'Ma’lumot topilmadi. Qaytadan boshlang: /konkurs' }); return; }
  const cfg = contestConfig(db);
  if (!isOpen(cfg, now)) { db.prepare('DELETE FROM contest_drafts WHERE tg_id=?').run(from.id); await d.api('sendMessage', { chat_id: chatId, text: 'Konkurs yopilgan, rasm qabul qilinmadi.' }); return; }
  if (openEntry(db, Number(from.id))) { db.prepare('DELETE FROM contest_drafts WHERE tg_id=?').run(from.id); await d.api('sendMessage', { chat_id: chatId, text: 'Siz allaqachon rasm yuborgansiz. Bir kishi bitta rasm bilan qatnashadi.' }); return; }
  const r = db.prepare("INSERT INTO contest_entries(tg_id, username, full_name, region, file_id, file_kind, status, created_at, round) VALUES(?,?,?,?,?,?,'pending',?,?)")
    .run(from.id, from.username ? clean(from.username, 40) : null, dr.full_name, dr.region, dr.file_id, dr.file_kind ?? 'photo', now, cfg.round);
  db.prepare('DELETE FROM contest_drafts WHERE tg_id=?').run(from.id);
  const id = Number(r.lastInsertRowid);
  if (cfg.autoApprove) {
    try { await approveEntry(db, d, id, now); return; }
    catch (e) { console.warn('[contest] avtomatik chiqarilmadi:', (e as Error).message); }
  }
  await d.api('sendMessage', { chat_id: chatId, text: '✅ Rasmingiz qabul qilindi va admin tekshiruviga yuborildi. Tasdiqlangach kanalga chiqadi va sizga xabar beraman.' });
  await notifyAdmins(db, d, id);
}

async function askConfirm(db: DatabaseSync, d: ContestDeps, chatId: number, tgId: number): Promise<void> {
  const dr = db.prepare('SELECT * FROM contest_drafts WHERE tg_id=?').get(tgId) as any;
  const cfg = contestConfig(db);
  const caption = `${entryCaption({ number: null, full_name: dr.full_name, region: dr.region }, cfg.endsAt, cfg.title)}\n\n— Kanalda shunday ko‘rinadi. Yuboraymi?`;
  await d.api(dr.file_kind === 'document' ? 'sendDocument' : 'sendPhoto', { chat_id: chatId, [dr.file_kind === 'document' ? 'document' : 'photo']: dr.file_id, caption,
    reply_markup: { inline_keyboard: [[{ text: '✅ Yuborish', callback_data: SEND_DATA }, { text: '❌ Bekor qilish', callback_data: CANCEL_DATA }]] } });
}

/** Rasm, ism-familiya, viloyat bosqichlari. true — xabar konkursga tegishli edi. */
async function onPrivateMessage(db: DatabaseSync, d: ContestDeps, m: any, now: number): Promise<boolean> {
  const tgId = Number(m.from.id), chatId = Number(m.chat.id), text = String(m.text ?? '').trim();
  const cmd = text.match(/^\/([a-z_]+)(?:@\w+)?(?:\s+(\S+))?/i);
  if (cmd && ((cmd[1]!.toLowerCase() === 'start' && cmd[2] === CONTEST_PAYLOAD) || cmd[1]!.toLowerCase() === 'konkurs')) { await begin(db, d, chatId, tgId, now); return true; }
  const dr = draftOf(db, tgId, now);
  if (!dr) return false;
  if (cmd) { db.prepare('DELETE FROM contest_drafts WHERE tg_id=?').run(tgId); return false; } // boshqa buyruq: konkurs bosqichi bekor, odatdagi bot javob beradi
  const touch = (set: string, ...args: unknown[]) => db.prepare(`UPDATE contest_drafts SET ${set}, updated_at=? WHERE tg_id=?`).run(...(args as never[]), now, tgId);
  if (dr.step === 'photo') {
    const photo = Array.isArray(m.photo) && m.photo.length ? m.photo[m.photo.length - 1] : null;
    const doc = m.document && /^image\/(jpeg|png|webp)$/i.test(String(m.document.mime_type ?? '')) ? m.document : null;
    if (!photo && !doc) { await d.api('sendMessage', { chat_id: chatId, text: 'Iltimos, rasm yuboring (rasm sifatida yoki JPG/PNG fayl).', reply_markup: cancelKb }); return true; }
    touch("step='name', file_id=?, file_kind=?", String((photo ?? doc).file_id), photo ? 'photo' : 'document');
    await d.api('sendMessage', { chat_id: chatId, text: '2/3. Ism va familiyangizni yozing.\nMasalan: Aziza Karimova', reply_markup: cancelKb });
    return true;
  }
  if (dr.step === 'name') {
    const name = clean(text, 60);
    if (!/^[\p{L}][\p{L}'‘’`ʻʼ.\- ]{2,59}$/u.test(name) || name.split(' ').filter(Boolean).length < 2) { await d.api('sendMessage', { chat_id: chatId, text: 'Ism va familiyani harflar bilan, ikki so‘z qilib yozing. Masalan: Aziza Karimova', reply_markup: cancelKb }); return true; }
    touch("step='region', full_name=?", name);
    await d.api('sendMessage', { chat_id: chatId, text: '3/3. Qayerdansiz? Viloyatingizni tanlang yoki yozing.', reply_markup: regionKb() });
    return true;
  }
  if (dr.step === 'region') {
    const region = clean(text, 40);
    if (region.length < 3 || !/\p{L}/u.test(region)) { await d.api('sendMessage', { chat_id: chatId, text: 'Viloyatni tugmadan tanlang yoki yozing.', reply_markup: regionKb() }); return true; }
    touch("step='confirm', region=?", region);
    await askConfirm(db, d, chatId, tgId);
    return true;
  }
  if (dr.step === 'confirm') { await d.api('sendMessage', { chat_id: chatId, text: 'Yuqoridagi «✅ Yuborish» tugmasini bosing yoki bekor qiling.' }); return true; }
  return false;
}

/** Konkursga oid yangilanishlar. true — qayta ishlandi (boshqa ishlovchilarga berilmaydi). */
export async function handleContestUpdate(db: DatabaseSync, d: ContestDeps, update: any, now = Date.now()): Promise<boolean> {
  const channelRef = d.channelRef();
  const cm = update?.chat_member;
  if (cm && channelRef && cm.chat?.type === 'channel') {
    const slug = channelSlug(channelRef)?.toLowerCase();
    if ((slug && String(cm.chat.username ?? '').toLowerCase() === slug) || String(cm.chat.id) === channelRef) onChannelMember(db, d.api, channelRef, cm, now);
    return false; // guruh moduli ham kanal keshini yangilaydi
  }
  const q = update?.callback_query;
  if (q?.data && q.from?.id) {
    const data = String(q.data);
    const ack = (text?: string, alert = false) => d.api('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text, show_alert: alert } : {}) }).catch(() => undefined);
    if (data.startsWith(LIKE_PREFIX)) {
      if (!channelRef) { await ack('Konkurs sozlanmagan.'); return true; }
      const r = await toggleLike(db, d.api, q, channelRef, now); await ack(r.text, !!r.alert); return true;
    }
    const chatId = Number(q.message?.chat?.id ?? q.from.id);
    if (data === CHECK_DATA) { await ack(); await begin(db, d, chatId, Number(q.from.id), now); return true; }
    if (data === CANCEL_DATA) { db.prepare('DELETE FROM contest_drafts WHERE tg_id=?').run(q.from.id); await ack('Bekor qilindi.'); await d.api('sendMessage', { chat_id: chatId, text: 'Bekor qilindi. Qayta qatnashish uchun: /konkurs' }); return true; }
    if (data === SEND_DATA) { await ack(); await submit(db, d, chatId, q.from, now); return true; }
    if (data.startsWith(REGION_PREFIX)) {
      const region = REGIONS[Number(data.slice(REGION_PREFIX.length))];
      const dr = draftOf(db, Number(q.from.id), now);
      if (!region || !dr || dr.step !== 'region') { await ack('Bu bosqich tugagan. /konkurs'); return true; }
      db.prepare("UPDATE contest_drafts SET step='confirm', region=?, updated_at=? WHERE tg_id=?").run(region, now, q.from.id);
      await ack(region); await askConfirm(db, d, chatId, Number(q.from.id)); return true;
    }
    if (data.startsWith(APPROVE_PREFIX) || data.startsWith(REJECT_PREFIX)) {
      if (!d.isAdmin(Number(q.from.id))) { await ack('Faqat admin uchun.', true); return true; }
      const id = Number(data.slice(3));
      try {
        if (data.startsWith(APPROVE_PREFIX)) await approveEntry(db, d, id, now); else await rejectEntry(db, d, id, '', now);
        const done = data.startsWith(APPROVE_PREFIX) ? '✅ Kanalga chiqarildi' : '❌ Rad etildi';
        await ack(done);
        if (q.message?.message_id) await d.api('editMessageCaption', { chat_id: chatId, message_id: q.message.message_id, caption: `${String(q.message.caption ?? '').replace(/\n\nKanalga chiqaraymi\?$/, '')}\n\n${done}`, reply_markup: { inline_keyboard: [] } }).catch(() => undefined);
      } catch (e) { await ack(String((e as Error).message).slice(0, 190), true); }
      return true;
    }
    return false;
  }
  const m = update?.message;
  if (m?.chat?.type === 'private' && m.from?.id && !m.from.is_bot) return onPrivateMessage(db, d, m, now);
  return false;
}

/** Bot sozlamasi: konkursga admin tasdig'i uchun Telegram'dagi adminlar (rol 'admin' yoki ADMIN_NICKNAMES). */
export function adminTgIds(db: DatabaseSync, env: NodeJS.ProcessEnv = process.env): number[] {
  const nicks = (env.ADMIN_NICKNAMES ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const rows = db.prepare(`SELECT id, tg_id FROM players WHERE tg_id IS NOT NULL AND (role='admin'${nicks.length ? ` OR lower(nickname) IN (${nicks.map(() => '?').join(',')})` : ''})`).all(...nicks) as { id: number; tg_id: number }[];
  return [...new Set(rows.filter((r) => roleOf(db, Number(r.id), env) === 'admin').map((r) => Number(r.tg_id)))].filter((n) => Number.isSafeInteger(n) && n > 0);
}

/** E'lon tugmasi: bot ichida konkursni boshlaydi. */
export const announceMarkup = (botUsername: string) => ({ inline_keyboard: [[{ text: '🎨 Konkursda qatnashish', url: joinUrl(botUsername) }]] });

type Upload = (method: string, fields: Record<string, unknown>, file: { field: string; bytes: Uint8Array; name: string; type: string }) => Promise<any>;
/** Konkurs e'loni: poster (bir marta yuklanadi, keyin file_id qayta ishlatiladi) + matn + «Konkursda qatnashish» tugmasi.
 *  target — admin o'zi oldindan ko'rishi uchun o'z Telegram'i yoki kanal. Kanalga chiqqanda xabar raqami saqlanadi. */
export async function postAnnouncement(db: DatabaseSync, d: ContestDeps, upload: Upload, opts: { image?: { bytes: Uint8Array; type: string } | null; toTgId?: number | null }, now = Date.now()): Promise<{ messageId: number; link: string | null; target: 'me' | 'channel' }> {
  const cfg = contestConfig(db), channelRef = d.channelRef(), bot = d.botUsername();
  if (!bot) throw new ApiError(503, 'Bot nomi hali aniqlanmadi');
  if (!opts.toTgId && !channelRef) throw new ApiError(400, 'Kanal sozlanmagan');
  if (!opts.toTgId && !cfg.active) throw new ApiError(409, 'Avval konkursni yoqing, aks holda tugma bosilganda bot «konkurs ochiq emas» deydi');
  const target = opts.toTgId ?? channelRef!;
  const fields = { chat_id: target, caption: cfg.announceText, reply_markup: JSON.stringify(announceMarkup(bot)) };
  let sent: any;
  if (opts.image) sent = await upload('sendPhoto', fields, { field: 'photo', bytes: opts.image.bytes, name: 'konkurs.jpg', type: opts.image.type });
  else if (cfg.posterFileId) sent = await d.api('sendPhoto', { ...fields, photo: cfg.posterFileId, reply_markup: announceMarkup(bot) });
  else sent = await d.api('sendMessage', { chat_id: target, text: cfg.announceText, reply_markup: announceMarkup(bot) });
  const fileId = Array.isArray(sent?.photo) && sent.photo.length ? String(sent.photo[sent.photo.length - 1].file_id) : null;
  if (fileId) db.prepare('UPDATE contest_config SET poster_file_id=?, updated_at=? WHERE id=1').run(fileId, now);
  const messageId = Number(sent?.message_id ?? 0);
  if (!opts.toTgId && messageId) db.prepare('UPDATE contest_config SET announce_message_id=?, updated_at=? WHERE id=1').run(messageId, now);
  return { messageId, link: !opts.toTgId && channelRef ? postLink(channelRef, messageId) : null, target: opts.toTgId ? 'me' : 'channel' };
}

/** G'oliblar ro'yxatini kanalga yozish (admin tugmasi bilan, yakuniy tekshiruvdan keyin). */
export async function postWinners(db: DatabaseSync, d: ContestDeps): Promise<{ messageId: number; text: string }> {
  const channelRef = d.channelRef();
  if (!channelRef) throw new ApiError(400, 'Kanal sozlanmagan');
  const text = winnersText(db, channelRef);
  const sent = await d.api('sendMessage', { chat_id: channelRef, text });
  return { messageId: Number(sent?.message_id ?? 0), text };
}
