// «Adminga yozish»: o'quvchi saytdagi chatdan yozadi (matn, rasm, fayl) → xabar adminlarning Telegramiga boradi (bot orqali);
// admin Telegramda o'sha xabarga «reply» qilib javob beradi → javob o'quvchining sayt chatida ko'rinadi (va Telegram bog'langan bo'lsa, bot xabar beradi).
// Fayllar bazada saqlanmaydi: Telegram file_id saqlanadi, o'quvchiga server orqali (faqat o'ziniki) uzatiladi.
import type { DatabaseSync } from 'node:sqlite';
import { ApiError, roleOf } from './db';
import { complete, nativeOf, type AiConfig } from './ai';

export const TEXT_MAX = 2000;
export const FILE_MAX = 3 * 1024 * 1024; // 3 MB (base64 bilan ~4 MB so'rov)
export const HOURLY_MAX = 30;
const IMG = /^image\/(png|jpe?g|webp|gif)$/i;
const DOC = /^(application\/(pdf|msword|vnd\.openxmlformats-officedocument\.[\w.]+|vnd\.ms-[\w.]+|zip)|text\/plain)$/i;

export type MsgKind = 'text' | 'photo' | 'file';
export interface SupportMsg { id: number; dir: 'in' | 'out'; kind: MsgKind; text: string; fileName: string | null; hasFile: boolean; at: number }

export function ensureSupportTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS support_msgs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, player_id INTEGER NOT NULL REFERENCES players(id),
    dir TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', file_id TEXT, file_name TEXT,
    admin_chat INTEGER, admin_msg INTEGER, seen INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`);
  // Har bir o'quvchi — alohida suhbat (thread): Telegram forum mavzusi (topic) va «javob kutilmoqda» holati
  db.exec(`CREATE TABLE IF NOT EXISTS support_threads (
    player_id INTEGER PRIMARY KEY REFERENCES players(id), topic_id INTEGER, done INTEGER NOT NULL DEFAULT 0,
    last_in INTEGER NOT NULL DEFAULT 0, last_out INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`);
  db.exec('CREATE TABLE IF NOT EXISTS support_cfg (k TEXT PRIMARY KEY, v TEXT NOT NULL)'); // admin guruhi: botda /support buyrug'i bilan saqlanadi (env kerak emas)
  db.exec('CREATE INDEX IF NOT EXISTS support_topic ON support_threads (topic_id)');
  db.exec('CREATE INDEX IF NOT EXISTS support_player ON support_msgs (player_id, id)');
  db.exec('CREATE INDEX IF NOT EXISTS support_admin ON support_msgs (admin_chat, admin_msg)');
}

/** Xabar yuboriladigan Telegram chatlar: admin roli bor va Telegram bog'langan hisoblar (+ ixtiyoriy SUPPORT_TG_CHAT_ID). */
export function adminChats(db: DatabaseSync, env: NodeJS.ProcessEnv = process.env): number[] {
  const out = new Set<number>();
  const saved = savedGroup(db);
  if (saved) return [saved]; // botda /support bilan ulangan forum guruhi
  const extra = Number((env.SUPPORT_TG_CHAT_ID ?? '').trim());
  if (Number.isFinite(extra) && extra !== 0) { out.add(extra); if (supportGroup(env)) return [extra]; } // guruh rejimi: faqat guruh
  try {
    const rows = db.prepare('SELECT id, tg_id FROM players WHERE tg_id IS NOT NULL').all() as { id: number; tg_id: number }[];
    for (const r of rows) if (roleOf(db, r.id, env) === 'admin') out.add(r.tg_id);
  } catch { /* */ }
  return [...out];
}

/** Admin guruhi (forum/topics yoqilgan supergroup): har bir o'quvchi alohida mavzu (topic) oladi. SUPPORT_TG_TOPICS=0 — o'chirish. */
export function savedGroup(db: DatabaseSync): number | null {
  try { const r = db.prepare("SELECT v FROM support_cfg WHERE k = 'group'").get() as { v: string } | undefined; const g = Number(r?.v); return Number.isFinite(g) && g < 0 ? g : null; } catch { return null; }
}
export const supportGroup = (env: NodeJS.ProcessEnv = process.env, db?: DatabaseSync): number | null => {
  const sg = db ? savedGroup(db) : null; if (sg) return sg;
  const g = Number((env.SUPPORT_TG_CHAT_ID ?? '').trim());
  return Number.isFinite(g) && g < 0 && (env.SUPPORT_TG_TOPICS ?? '').trim() !== '0' ? g : null;
};

export const supportUsername = (env: NodeJS.ProcessEnv = process.env): string | null => {
  // Egasi, 2026-12-15: sozlanmagan bo'lsa — @Medik005 (to'lov va yordam bo'yicha admin)
  const u = (env.SUPPORT_TG_USERNAME ?? '').trim().replace(/^@/, '') || 'Medik005';
  return /^[A-Za-z0-9_]{4,32}$/.test(u) ? u : null;
};

const row2msg = (r: { id: number; dir: string; kind: string; text: string; file_id: string | null; file_name: string | null; created_at: number }): SupportMsg =>
  ({ id: r.id, dir: r.dir === 'out' ? 'out' : 'in', kind: r.kind as MsgKind, text: r.text, fileName: r.file_name, hasFile: !!r.file_id, at: r.created_at });

/** Chat tarixi (afterId dan keyingilari). Adminning javoblari «o'qildi» deb belgilanadi. */
export function listMessages(db: DatabaseSync, playerId: number, afterId = 0): SupportMsg[] {
  const rows = db.prepare('SELECT id, dir, kind, text, file_id, file_name, created_at FROM support_msgs WHERE player_id = ? AND id > ? AND dir IN (\'in\', \'out\') ORDER BY id LIMIT 200').all(playerId, afterId) as Parameters<typeof row2msg>[0][];
  db.prepare("UPDATE support_msgs SET seen = 1 WHERE player_id = ? AND dir = 'out' AND seen = 0").run(playerId);
  return rows.map(row2msg);
}
export const unreadCount = (db: DatabaseSync, playerId: number): number =>
  Number((db.prepare("SELECT COUNT(*) AS n FROM support_msgs WHERE player_id = ? AND dir = 'out' AND seen = 0").get(playerId) as { n: number }).n);

export const fileOf = (db: DatabaseSync, playerId: number, id: number): { fileId: string; name: string | null; kind: MsgKind } | null => {
  const r = db.prepare('SELECT file_id, file_name, kind FROM support_msgs WHERE id = ? AND player_id = ? AND file_id IS NOT NULL').get(id, playerId) as { file_id: string; file_name: string | null; kind: MsgKind } | undefined;
  return r ? { fileId: r.file_id, name: r.file_name, kind: r.kind } : null;
};

export interface SupportDeps {
  /** Telegram Bot API chaqiruvi (sendMessage va h.k.) */
  api: (method: string, body: Record<string, unknown>) => Promise<unknown>;
  /** Guruh ishlamasa zaxira: adminlarning shaxsiy chatlari */
  dms?: () => number[];
  /** Fayl bilan yuborish (sendPhoto / sendDocument) */
  upload: (method: string, fields: Record<string, unknown>, file: { field: string; bytes: Uint8Array; name: string; type: string }) => Promise<unknown>;
  chats: () => number[];
  /** Forum guruhi (topics) — berilsa, har o'quvchi alohida mavzuda */
  group?: () => number | null;
  publicUrl?: string | null;
}

export interface Incoming { text?: string; file?: { name: string; type: string; bytes: Uint8Array } }

const header = (p: { id: number; nickname: string; tg_id: number | null }): string => `👤 ${p.nickname} · #u${p.id}${p.tg_id ? ' · TG' : ''}`;

/** O'quvchidan admin(lar)ga: Telegramga yuboradi, tarixga yozadi. Telegram xabar id'lari saqlanadi (javob «reply» uchun). */
export async function sendToAdmins(db: DatabaseSync, d: SupportDeps, playerId: number, inc: Incoming, now = Date.now()): Promise<SupportMsg> {
  const text = (inc.text ?? '').trim().slice(0, TEXT_MAX);
  if (!text && !inc.file) throw new ApiError(400, 'Xabar bo‘sh');
  if (inc.file) {
    if (inc.file.bytes.length > FILE_MAX) throw new ApiError(413, 'Fayl juda katta (3 MB gacha)');
    if (!IMG.test(inc.file.type) && !DOC.test(inc.file.type)) throw new ApiError(400, 'Bu turdagi fayl qabul qilinmaydi (rasm, PDF yoki hujjat yuboring)');
  }
  const since = now - 3_600_000;
  const n = Number((db.prepare("SELECT COUNT(*) AS n FROM support_msgs WHERE player_id = ? AND dir = 'in' AND created_at > ?").get(playerId, since) as { n: number }).n);
  if (n >= HOURLY_MAX) throw new ApiError(429, 'Juda ko‘p xabar. Birozdan keyin yozing');
  const p = db.prepare('SELECT id, nickname, tg_id FROM players WHERE id = ?').get(playerId) as { id: number; nickname: string; tg_id: number | null } | undefined;
  if (!p) throw new ApiError(404, 'Topilmadi');
  const kind: MsgKind = inc.file ? (IMG.test(inc.file.type) ? 'photo' : 'file') : 'text';
  const group = d.group?.() ?? null;
  // Suhbat (thread): har o'quvchi alohida; yangi xabar uni «javob kutilmoqda» holatiga qaytaradi
  db.prepare('INSERT INTO support_threads (player_id, done, last_in, created_at) VALUES (?, 0, ?, ?) ON CONFLICT(player_id) DO UPDATE SET done = 0, last_in = excluded.last_in').run(playerId, now, now);
  let topic = (db.prepare('SELECT topic_id FROM support_threads WHERE player_id = ?').get(playerId) as { topic_id: number | null }).topic_id;
  const cap = `${group && topic ? '' : header(p) + '\n'}${text}`.trim().slice(0, 1000);
  let fileId: string | null = null; let first: { chat: number; msg: number } | null = null; let delivered = 0;
  const maps: { chat: number; msg: number }[] = [];
  const targets: number[] = group ? [group] : d.chats(); // guruh (mavzular) bo'lsa — faqat u; bo'lmasa har bir adminga shaxsiy xabar
  for (const chat of targets) {
    try {
      let thread: number | undefined;
      if (group) {
        if (!topic) {
          try {
            const t = await d.api('createForumTopic', { chat_id: group, name: `${p.nickname} · #u${p.id}`.slice(0, 120) }) as { message_thread_id?: number };
            if (t?.message_thread_id) { topic = t.message_thread_id; db.prepare('UPDATE support_threads SET topic_id = ? WHERE player_id = ?').run(topic, playerId); }
          } catch (e) { console.error('[support] topic not created (forum topics enabled? bot admin with Manage topics?):', (e as Error).message); }
        }
        thread = topic ?? undefined;
      }
      const extra = thread ? { message_thread_id: thread } : {};
      let sent: { message_id?: number; photo?: { file_id: string }[]; document?: { file_id: string } };
      if (inc.file) sent = await d.upload(kind === 'photo' ? 'sendPhoto' : 'sendDocument', { chat_id: chat, caption: cap, ...extra }, { field: kind === 'photo' ? 'photo' : 'document', bytes: inc.file.bytes, name: inc.file.name, type: inc.file.type }) as typeof sent;
      else sent = await d.api('sendMessage', { chat_id: chat, text: cap || '…', ...extra }) as typeof sent;
      delivered++;
      if (sent?.message_id) { maps.push({ chat, msg: sent.message_id }); first ??= { chat, msg: sent.message_id }; }
      fileId ??= sent?.photo?.[sent.photo.length - 1]?.file_id ?? sent?.document?.file_id ?? null;
    } catch (e) { console.error(`[support] send to chat ${chat} failed:`, (e as Error).message); }
  }
  if (!delivered && group && d.dms) { // guruh ishlamadi (bot guruhda yo'q / noto'g'ri id) — xabar yo'qolmasin: adminlarning shaxsiy chatiga
    const plain = `${header(p)}\n${text}`.trim().slice(0, 1000);
    for (const chat of d.dms()) {
      try {
        let sent: { message_id?: number; photo?: { file_id: string }[]; document?: { file_id: string } };
        if (inc.file) sent = await d.upload(kind === 'photo' ? 'sendPhoto' : 'sendDocument', { chat_id: chat, caption: plain }, { field: kind === 'photo' ? 'photo' : 'document', bytes: inc.file.bytes, name: inc.file.name, type: inc.file.type }) as typeof sent;
        else sent = await d.api('sendMessage', { chat_id: chat, text: plain || '…' }) as typeof sent;
        delivered++;
        if (sent?.message_id) { maps.push({ chat, msg: sent.message_id }); first ??= { chat, msg: sent.message_id }; }
        fileId ??= sent?.photo?.[sent.photo.length - 1]?.file_id ?? sent?.document?.file_id ?? null;
      } catch (e) { console.error(`[support] DM ${chat} failed:`, (e as Error).message); }
    }
  }
  const id = Number(db.prepare('INSERT INTO support_msgs (player_id, dir, kind, text, file_id, file_name, admin_chat, admin_msg, seen, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)')
    .run(playerId, 'in', kind, text, fileId, inc.file?.name ?? null, first?.chat ?? null, first?.msg ?? null, now).lastInsertRowid);
  // Har bir adminning xabar id'si alohida saqlanadi: istalgan admin reply qilsa, o'quvchi aniqlanadi
  for (const m of maps.slice(first ? 1 : 0)) db.prepare('INSERT INTO support_msgs (player_id, dir, kind, text, admin_chat, admin_msg, seen, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)').run(playerId, 'map', 'text', '', m.chat, m.msg, now);
  if (!delivered && targets.length) console.error('[support] no admin chat reached: link the admin Telegram account and check the bot');
  return { id, dir: 'in', kind, text, fileName: inc.file?.name ?? null, hasFile: !!fileId, at: now };
}

/** Telegramga yetib bormagan (admin_chat bo'sh) matn xabarlarni guruhga/adminlarga qayta yuboradi. Sayt qutisida ular doim ko'rinadi; bu faqat Telegramga yetkazish. Fayllar qayta yuborilmaydi (ular saytda). */
export async function resendUndelivered(db: DatabaseSync, d: SupportDeps, playerId: number): Promise<{ sent: number; failed: number }> {
  const th = db.prepare('SELECT topic_id, last_out FROM support_threads WHERE player_id = ?').get(playerId) as { topic_id: number | null; last_out: number } | undefined;
  if (!th) throw new ApiError(404, 'Topilmadi');
  const p = db.prepare('SELECT id, nickname, tg_id FROM players WHERE id = ?').get(playerId) as { id: number; nickname: string; tg_id: number | null } | undefined;
  if (!p) throw new ApiError(404, 'Topilmadi');
  const rows = db.prepare("SELECT id, text FROM support_msgs WHERE player_id = ? AND dir = 'in' AND kind = 'text' AND admin_chat IS NULL AND created_at > ? ORDER BY id").all(playerId, th.last_out) as { id: number; text: string }[];
  const group = d.group?.() ?? null; let topic = th.topic_id; let sent = 0, failed = 0;
  const targets: number[] = group ? [group] : d.chats();
  for (const r of rows) {
    let ok = false;
    for (const chat of targets) {
      try {
        if (group && !topic) { const t = await d.api('createForumTopic', { chat_id: group, name: `${p.nickname} · #u${p.id}`.slice(0, 120) }) as { message_thread_id?: number }; if (t?.message_thread_id) { topic = t.message_thread_id; db.prepare('UPDATE support_threads SET topic_id = ? WHERE player_id = ?').run(topic, playerId); } }
        const extra = group && topic ? { message_thread_id: topic } : {};
        const s = await d.api('sendMessage', { chat_id: chat, text: `${group && topic ? '' : header(p) + '\n'}${r.text}`.trim().slice(0, 1000) || '…', ...extra }) as { message_id?: number };
        if (s?.message_id) { db.prepare('UPDATE support_msgs SET admin_chat = ?, admin_msg = ? WHERE id = ?').run(chat, s.message_id, r.id); ok = true; break; }
      } catch (e) { console.error(`[support] resend to ${chat} failed:`, (e as Error).message); }
    }
    if (ok) sent++; else failed++;
  }
  return { sent, failed };
}

/** Telegram bog'langan o'quvchiga bot orqali bildirishnoma (bog'lanmagan bo'lsa — saytga kirganda chatda ko'radi). */
async function notifyUser(db: DatabaseSync, d: SupportDeps, playerId: number, text: string, kind: MsgKind): Promise<void> {
  const pl = db.prepare('SELECT tg_id FROM players WHERE id = ?').get(playerId) as { tg_id: number | null } | undefined;
  if (!pl?.tg_id || !d.publicUrl) return;
  const prev = text ? text.slice(0, 200) : kind === 'photo' ? '📷' : '📎';
  await d.api('sendMessage', { chat_id: pl.tg_id, text: `💬 Sellzen admini:\n${prev}`, reply_markup: { inline_keyboard: [[{ text: '💬 Chatni ochish', web_app: { url: `${d.publicUrl}/?tg=1&r=${encodeURIComponent('/support')}` } }]] } }).catch(() => undefined);
}

function storeReply(db: DatabaseSync, playerId: number, kind: MsgKind, text: string, fileId: string | null, fileName: string | null, now: number): void {
  db.prepare("INSERT INTO support_msgs (player_id, dir, kind, text, file_id, file_name, seen, created_at) VALUES (?, 'out', ?, ?, ?, ?, 0, ?)").run(playerId, kind, text, fileId, fileName, now);
  db.prepare('INSERT INTO support_threads (player_id, done, last_out, created_at) VALUES (?, 0, ?, ?) ON CONFLICT(player_id) DO UPDATE SET last_out = excluded.last_out').run(playerId, now, now);
}

interface TgFile { file_id: string; file_name?: string }
export interface AdminTgMsg {
  message_id: number; chat: { id: number }; from?: { id: number; first_name?: string }; text?: string; caption?: string;
  reply_to_message?: { message_id: number; chat?: { id: number } }; photo?: TgFile[]; document?: TgFile;
}

/** Admin Telegramda «reply» qilganda: javob o'quvchi chatiga tushadi. true — xabar qayta ishlandi. */
export async function handleAdminReply(db: DatabaseSync, d: SupportDeps, m: AdminTgMsg, now = Date.now()): Promise<boolean> {
  const replyTo = m.reply_to_message?.message_id;
  if (!replyTo) return false;
  const link = db.prepare('SELECT player_id FROM support_msgs WHERE admin_chat = ? AND admin_msg = ? LIMIT 1').get(m.chat.id, replyTo) as { player_id: number } | undefined;
  if (!link) return false;
  const text = (m.text ?? m.caption ?? '').trim().slice(0, TEXT_MAX);
  const photo = m.photo?.[m.photo.length - 1]; const doc = m.document;
  if (!text && !photo && !doc) return false;
  const kind: MsgKind = photo ? 'photo' : doc ? 'file' : 'text';
  storeReply(db, link.player_id, kind, text, photo?.file_id ?? doc?.file_id ?? null, doc?.file_name ?? null, now);
  await d.api('sendMessage', { chat_id: m.chat.id, text: '✅ Javob yuborildi', reply_to_message_id: m.message_id }).catch(() => undefined);
  await notifyUser(db, d, link.player_id, text, kind);
  return true;
}

export interface TopicMsg extends AdminTgMsg { message_thread_id?: number; from?: { id: number; first_name?: string; is_bot?: boolean } }

/** Forum guruhidagi mavzuga yozilgan xabar (reply shart emas): shu mavzuning o'quvchisiga javob. true — qayta ishlandi. */
export async function handleTopicMessage(db: DatabaseSync, d: SupportDeps, m: TopicMsg, now = Date.now()): Promise<boolean> {
  const group = d.group?.() ?? null;
  if (!group || m.chat.id !== group || !m.message_thread_id || m.from?.is_bot) return false;
  const t = db.prepare('SELECT player_id FROM support_threads WHERE topic_id = ?').get(m.message_thread_id) as { player_id: number } | undefined;
  if (!t) return false;
  const text = (m.text ?? m.caption ?? '').trim().slice(0, TEXT_MAX);
  if (text.startsWith('/')) { // /done — suhbatni yopish; /open — qayta ochish
    const cmd = text.split(/[@\s]/)[0];
    if (cmd === '/done' || cmd === '/open') { setDone(db, t.player_id, cmd === '/done'); await d.api('sendMessage', { chat_id: group, message_thread_id: m.message_thread_id, text: cmd === '/done' ? '✔️ Chat closed' : '🔓 Chat reopened' }).catch(() => undefined); return true; }
    return false;
  }
  const photo = m.photo?.[m.photo.length - 1]; const doc = m.document;
  if (!text && !photo && !doc) return false;
  const kind: MsgKind = photo ? 'photo' : doc ? 'file' : 'text';
  storeReply(db, t.player_id, kind, text, photo?.file_id ?? doc?.file_id ?? null, doc?.file_name ?? null, now);
  await notifyUser(db, d, t.player_id, text, kind);
  return true;
}

// ---------- Admin: saytdagi pochta qutisi (har o'quvchi — alohida suhbat) ----------
export interface ThreadRow { playerId: number; nickname: string; tg: boolean; last: { text: string; kind: MsgKind; dir: 'in' | 'out'; at: number }; waiting: number; done: boolean; lastAt: number; tgFail: number }

export function setDone(db: DatabaseSync, playerId: number, done: boolean): void {
  db.prepare('UPDATE support_threads SET done = ? WHERE player_id = ?').run(done ? 1 : 0, playerId);
}

/** Suhbatlar ro'yxati: avval javob kutayotganlar (eng eskisi birinchi), keyin qolganlari (yangisi birinchi). */
export function listThreads(db: DatabaseSync, filter: 'waiting' | 'all' | 'done' = 'waiting', limit = 100): ThreadRow[] {
  const rows = db.prepare(`SELECT t.player_id, t.done, t.last_in, t.last_out, p.nickname, p.tg_id,
      (SELECT COUNT(*) FROM support_msgs m WHERE m.player_id = t.player_id AND m.dir = 'in' AND m.created_at > t.last_out) AS waiting,
      (SELECT COUNT(*) FROM support_msgs m WHERE m.player_id = t.player_id AND m.dir = 'in' AND m.admin_chat IS NULL AND m.created_at > t.last_out) AS tg_fail
    FROM support_threads t JOIN players p ON p.id = t.player_id ORDER BY MAX(t.last_in, t.last_out) DESC LIMIT 500`).all() as { player_id: number; done: number; last_in: number; last_out: number; nickname: string; tg_id: number | null; waiting: number; tg_fail: number }[];
  const out: ThreadRow[] = [];
  for (const r of rows) {
    const needs = !r.done && r.last_in > r.last_out;
    if (filter === 'waiting' && !needs) continue;
    if (filter === 'done' && !r.done) continue;
    const lm = db.prepare("SELECT text, kind, dir, created_at FROM support_msgs WHERE player_id = ? AND dir IN ('in', 'out') ORDER BY id DESC LIMIT 1").get(r.player_id) as { text: string; kind: MsgKind; dir: string; created_at: number } | undefined;
    if (!lm) continue;
    out.push({ playerId: r.player_id, nickname: r.nickname, tg: !!r.tg_id, last: { text: lm.text.slice(0, 160), kind: lm.kind, dir: lm.dir === 'out' ? 'out' : 'in', at: lm.created_at }, waiting: needs ? r.waiting : 0, done: !!r.done, lastAt: Math.max(r.last_in, r.last_out), tgFail: needs ? r.tg_fail : 0 });
  }
  out.sort((a, b) => (a.waiting > 0) === (b.waiting > 0) ? (a.waiting > 0 ? a.lastAt - b.lastAt : b.lastAt - a.lastAt) : (a.waiting > 0 ? -1 : 1));
  return out.slice(0, limit);
}
export const waitingCount = (db: DatabaseSync): number => Number((db.prepare('SELECT COUNT(*) AS n FROM support_threads WHERE done = 0 AND last_in > last_out').get() as { n: number }).n);

/** Admin uchun to'liq suhbat (o'quvchi ko'rmaydigan xarita satrlarisiz). */
export function adminThread(db: DatabaseSync, playerId: number): { player: { id: number; nickname: string; tg: boolean } | null; done: boolean; messages: (SupportMsg & { id: number })[] } {
  const pl = db.prepare('SELECT id, nickname, tg_id FROM players WHERE id = ?').get(playerId) as { id: number; nickname: string; tg_id: number | null } | undefined;
  const th = db.prepare('SELECT done FROM support_threads WHERE player_id = ?').get(playerId) as { done: number } | undefined;
  const rows = db.prepare("SELECT id, dir, kind, text, file_id, file_name, created_at FROM support_msgs WHERE player_id = ? AND dir IN ('in', 'out') ORDER BY id LIMIT 300").all(playerId) as Parameters<typeof row2msg>[0][];
  return { player: pl ? { id: pl.id, nickname: pl.nickname, tg: !!pl.tg_id } : null, done: !!th?.done, messages: rows.map(row2msg) };
}
export const adminFileOf = (db: DatabaseSync, playerId: number, id: number): { fileId: string; name: string | null; kind: MsgKind } | null => fileOf(db, playerId, id);

/** Admin saytdan javob yozadi (matn): o'quvchi chatida ko'rinadi, Telegram bog'langan bo'lsa bot xabar beradi, mavzu bo'lsa — mavzuga ham tushadi. */
export async function adminReply(db: DatabaseSync, d: SupportDeps, playerId: number, text: string, now = Date.now()): Promise<SupportMsg> {
  const t = text.trim().slice(0, TEXT_MAX);
  if (!t) throw new ApiError(400, 'Xabar bo‘sh');
  const th = db.prepare('SELECT topic_id FROM support_threads WHERE player_id = ?').get(playerId) as { topic_id: number | null } | undefined;
  if (!th) throw new ApiError(404, 'Topilmadi');
  storeReply(db, playerId, 'text', t, null, null, now);
  const id = Number((db.prepare("SELECT MAX(id) AS id FROM support_msgs WHERE player_id = ? AND dir = 'out'").get(playerId) as { id: number }).id);
  const group = d.group?.() ?? null;
  if (group && th.topic_id) await d.api('sendMessage', { chat_id: group, message_thread_id: th.topic_id, text: `↩️ ${t}`.slice(0, 1000) }).catch(() => undefined);
  await notifyUser(db, d, playerId, t, 'text');
  return { id, dir: 'out', kind: 'text', text: t, fileName: null, hasFile: false, at: now };
}

// ---------- AI yordamchi (umumiy savollar) ----------
const HELP_SYSTEM = 'You are the friendly in-app assistant of Sellzen, an online platform for learning languages. Answer from the FACTS below; be concrete and short (max 6 sentences), use the right page names. '
  + 'Only set needAdmin=true for things you truly cannot do: checking a specific payment or subscription, refunds, account/login problems, bugs, complaints. For everything about how Sellzen works, what is included, how to start, how to study — ANSWER yourself, do not send to the admin. '
  + 'Never invent facts, prices or features that are not in FACTS. If a detail is missing, say so briefly and offer the admin. Reply with plain text only (no JSON, no markdown headings, no code blocks). If — and only if — a human admin is needed, end the reply with the exact marker [[ADMIN]]. Write the reply in the language the user writes in; if unclear, in {LANG}.\n\n'
  + `FACTS
- Languages taught: English (General English A1–C2, grammar, IELTS, CEFR, Digital SAT), plus Korean, German, Turkish and Russian (levels A1–B2, with audio; explanations appear in the site's interface language). Interface languages: Uzbek, Russian, English, Kazakh, Kyrgyz, Tajik.
- Study: Menu "Ingliz tili" (English): General English map, IELTS, CEFR, SAT, Grammar, Games. Foreign languages: pages "Tillar" (home page language cards). Each lesson has explanations, exercises, listening and speaking; passing lessons gives XP, daily streak, leagues, duels, boss fights, certificates.
- Sellzen AI tutor (page "Sellzen" / coach): voice conversation practice and AI feedback on Writing and Speaking; limited minutes per plan.
- Exam section: mock IELTS (full exam with 4 sections), mock CEFR, mock SAT, results history; AI grades Writing/Speaking (monthly quota by plan).
- Placement/level test: "Daraja testi" finds the user's level; a personal study plan is made after sign-up.
- Plans (prices are set by the owner; use the live prices given below only): Free — 1 lesson per day, mock tests, weekly 1+1 AI feedback, 5 min/week voice tutor. Starter — unlimited General English + all foreign languages, tutor 30 min/month. Premium — Starter + IELTS, CEFR, SAT unlimited, AI feedback 20+20/month, tutor 80 min/month. VIP is no longer sold. Existing VIP access continues until its paid expiry. Day pass / Week pass — short access to Starter sections (promo, may be off). Page: "Tariflar" (Pricing).
- Unlocking languages without a plan: by inviting friends or paying for a single language (see Pricing page). Invite friends: Profile → Invite; partners program page "Hamkorlik".
- Payment: card-to-card transfer (Hamyon) — user pays, marks "I paid" and sends the receipt, the admin confirms; promo codes can be entered on the Pricing page. Confirmation by the admin may take some time — then suggest the Admin tab.
- Install as an app: page "Ilova" (PWA, add to home screen). Progress syncs to the account (login with Telegram or phone/email).
- Telegram bot: @Sellzenbot (reminders, Mini App). Channel @Sellzen_AI.
- Admin tab in this chat sends a message to a human admin (text, photo, file); answers appear there.`

export async function askAssistant(cfg: AiConfig, question: string, history: { role: 'user' | 'ai'; text: string }[], lang: string, live = ''): Promise<{ reply: string; needAdmin: boolean }> {
  const q = question.trim().slice(0, 500);
  if (!q) throw new ApiError(400, 'Savol bo‘sh');
  const hist = history.slice(-6).map((h) => `${h.role === 'ai' ? 'Assistant' : 'User'}: ${h.text.slice(0, 400)}`).join('\n');
  const raw = await complete(cfg, HELP_SYSTEM.replace('{LANG}', nativeOf(lang)) + (live ? `\nLIVE PRICES (so'm): ${live}` : ''), `${hist ? hist + '\n' : ''}User: ${q}`, { maxTokens: 450, timeoutMs: 20_000 });
  return parseAnswer(raw);
}

/** Guruhda admin «/support» yozadi → shu guruh yordam xabarlari uchun ulanadi (env o'zgartirish shart emas). */
export async function handleGroupSetup(db: DatabaseSync, d: SupportDeps, m: AdminTgMsg & { from?: { id: number }; chat: { id: number; type?: string }; text?: string }, isAdmin: boolean): Promise<boolean> {
  const cmd = (m.text ?? '').trim().split(/[@\s]/)[0];
  if (cmd !== '/support' || !m.chat.type || m.chat.type === 'private') return false;
  if (!isAdmin) { console.warn(`[support] /support in ${m.chat.id} from a non-admin Telegram account`); await d.api('sendMessage', { chat_id: m.chat.id, text: '⚠️ Only the Sellzen admin can run /support. Link your Telegram to the admin account on the site first (Profile → Telegram).', reply_to_message_id: m.message_id }).catch(() => undefined); return true; }
  const say = (text: string) => d.api('sendMessage', { chat_id: m.chat.id, text, reply_to_message_id: m.message_id }).catch(() => undefined);
  if (m.chat.type !== 'supergroup') { await say('⚠️ This must be a supergroup with Topics enabled (Group settings → Topics).'); return true; }
  let ok = false;
  try { const c = await d.api('getChat', { chat_id: m.chat.id }) as { is_forum?: boolean }; ok = c?.is_forum === true; } catch { ok = false; }
  if (!ok) { await say('⚠️ Turn on Topics in the group settings first, then send /support again.'); return true; }
  db.prepare("INSERT INTO support_cfg (k, v) VALUES ('group', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(String(m.chat.id));
  await say('✅ Connected. Every student who writes to the admin now gets their own topic here. Reply inside a topic; send /done to close a chat.');
  return true;
}

/** Model javobini tozalaydi: [[ADMIN]] belgisi, kod bloklari va tasodifan kelgan JSON o'ramini olib tashlaydi. */
export function parseAnswer(raw: string): { reply: string; needAdmin: boolean } {
  let t = raw.trim().replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '').trim();
  let need = /\[\[ADMIN\]\]/i.test(t);
  if (/^\{[\s\S]*\}$/.test(t)) {
    try { const j = JSON.parse(t) as { reply?: unknown; needAdmin?: unknown }; if (typeof j.reply === 'string') { t = j.reply; need ||= j.needAdmin === true; } }
    catch { const m = t.match(/"reply"\s*:\s*"([\s\S]*?)"\s*,\s*"needAdmin"\s*:\s*(true|false)/); if (m) { t = m[1]!.replace(/\\n/g, '\n').replace(/\\"/g, '"'); need ||= m[2] === 'true'; } }
  }
  t = t.replace(/\[\[ADMIN\]\]/gi, '').trim().slice(0, 1200);
  return { reply: t || '…', needAdmin: need };
}
