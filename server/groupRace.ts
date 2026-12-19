// Guruhdagi «Tez tarjima» o'yini (egasi, 2026-12-15: web app ochmasdan, guruhning o'zida tugmalar bilan).
// Bitta xabar: bot so'z beradi, 4 ta variant tugmada. Birinchi 3 ta to'g'ri javob 3·2·1 ball oladi.
// 3 kishi topsa yoki 20 soniya o'tsa — keyingi so'z (xabar o'sha joyida yangilanadi, guruh to'lib ketmaydi).
// Har kim natijasini faqat o'zi ko'radigan bildirishnomada oladi; yakunda o'yin va hafta reytingi shu xabarda.
import type { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt } from 'node:crypto';
import { ApiError } from './db';
import { buildChoice, norm } from './games/pools';
import { KIND_INFO, RACE_KINDS, buildKind, isRaceKind, type RaceKind, type RaceQ } from './groupKinds';

type TgApi = (method: string, body: Record<string, unknown>) => Promise<any>;

export const RACE_START = 'wrs:';
export const RACE_PREFIX = 'wr:';
export const RACE_WORDS = 8;
export const ROUND_MS = 20_000;
/** Oddiy a'zo yangi o'yinni oldingisi tugagach shuncha vaqtdan keyin boshlay oladi (adminlarga cheklov yo'q). */
export const RACE_GAP_MS = 10 * 60_000;
const POINTS = [3, 2, 1];
const LEVELS = ['A1', 'A2'];
const WEEK_MS = 7 * 86_400_000;
/** O'yin turini boshlash tugmasi: «wrs:» — Tez tarjima, «wrs:scr» — Aralash harflar va h.k. */
export const startData = (kind: RaceKind): string => kind === 'tr' ? RACE_START : `${RACE_START}${kind}`;
export const kindOfStart = (data: string): RaceKind | null => { const k = data.slice(RACE_START.length) || 'tr'; return data.startsWith(RACE_START) && isRaceKind(k) ? k : null; };

export function ensureRaceTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_group_races (
    id TEXT PRIMARY KEY, chat_ref TEXT NOT NULL, chat_id TEXT, message_id INTEGER, seed INTEGER NOT NULL,
    words INTEGER NOT NULL, idx INTEGER NOT NULL DEFAULT 0, round_started_at INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, finished_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS telegram_group_races_chat ON telegram_group_races(chat_ref, created_at);
  CREATE TABLE IF NOT EXISTS telegram_group_race_answers (
    race_id TEXT NOT NULL, idx INTEGER NOT NULL, user_tg_id INTEGER NOT NULL, display_name TEXT NOT NULL,
    correct INTEGER NOT NULL, points INTEGER NOT NULL, answered_at INTEGER NOT NULL,
    PRIMARY KEY(race_id, idx, user_tg_id)
  );`);
  const cols = (db.prepare('PRAGMA table_info(telegram_group_races)').all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes('skip')) db.exec('ALTER TABLE telegram_group_races ADD COLUMN skip TEXT');
  if (!cols.includes('kind')) db.exec("ALTER TABLE telegram_group_races ADD COLUMN kind TEXT NOT NULL DEFAULT 'tr'");
  if (!cols.includes('qs')) db.exec('ALTER TABLE telegram_group_races ADD COLUMN qs TEXT');
  // Yakuniy natija xabarga yozilmay qolsa (Telegram cheklovi, tarmoq) — keyingi tekshiruvlarda qayta yoziladi
  if (!cols.includes('final_pending')) db.exec('ALTER TABLE telegram_group_races ADD COLUMN final_pending INTEGER NOT NULL DEFAULT 0');
}

/** Guruhdagi oxirgi shuncha o'yin so'zlari yangi o'yinda qaytmaydi. */
export const RACE_FRESH = 10;

interface RaceRow { final_pending?: number; id: string; chat_ref: string; chat_id: string | null; message_id: number | null; seed: number; words: number; idx: number; round_started_at: number; active: number; created_at: number; finished_at: number | null; skip?: string | null; kind?: string | null; qs?: string | null }

const parseSkip = (v: unknown): string[] => { try { const a = JSON.parse(String(v ?? '[]')); return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } };
const kindOf = (r: RaceRow): RaceKind => isRaceKind(r.kind) ? r.kind : 'tr';
function questionLine(q: { text: string; ask: 'meaning' | 'word' }): string {
  return q.ask === 'meaning' ? `«${q.text}» so‘zining tarjimasi qaysi?` : `«${q.text}» inglizcha qanday bo‘ladi?`;
}
const qsCache = new Map<string, RaceQ[]>();
/** O'yin savollari: yangi turlarda jadvalda saqlangan, Tez tarjimada urug'dan yasaladi. */
function questions(r: RaceRow): RaceQ[] {
  const hit = qsCache.get(r.id);
  if (hit) return hit;
  let qs: RaceQ[];
  if (r.qs) qs = JSON.parse(r.qs) as RaceQ[];
  else {
    const skip = parseSkip(r.skip);
    const rnd = buildChoice(Number(r.seed), 'en', LEVELS, Number(r.words), skip.length ? new Set(skip) : undefined);
    qs = rnd.questions.map((q, i) => { const rv = rnd.review[q.id]!; return { line: questionLine(q), options: q.options, correct: rnd.key[i]!.correct, reveal: `${rv.tx} — ${rv.uz}`, key: norm(rv.tx) }; });
  }
  if (qsCache.size > 200) qsCache.clear();
  qsCache.set(r.id, qs);
  return qs;
}
/** Guruhning shu turdagi oxirgi RACE_FRESH o'yinida chiqqan savollar (kalitlari). */
function recentRaceWords(db: DatabaseSync, chatRef: string, kind: RaceKind = 'tr'): string[] {
  const rows = db.prepare('SELECT * FROM telegram_group_races WHERE chat_ref=? AND kind=? ORDER BY created_at DESC LIMIT ?').all(chatRef, kind, RACE_FRESH) as unknown as RaceRow[];
  return [...new Set(rows.flatMap((r) => questions(r).map((q) => q.key)))];
}
const cleanName = (from: any): string => String(from?.username ? `@${from.username}` : from?.first_name || 'O‘quvchi').replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 32);
const medal = (i: number) => ['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`;

function standings(db: DatabaseSync, raceId: string, limit = 5): { name: string; points: number }[] {
  return (db.prepare(`SELECT MAX(display_name) AS name, SUM(points) AS points FROM telegram_group_race_answers WHERE race_id=? AND points>0
    GROUP BY user_tg_id ORDER BY points DESC, MIN(answered_at) LIMIT ?`).all(raceId, limit) as { name: string; points: number }[])
    .map((x) => ({ name: x.name, points: Number(x.points) }));
}

/** Hafta reytingi: oxirgi 7 kundagi barcha o'yinlar bo'yicha ball. */
export function weeklyRaceTop(db: DatabaseSync, chatRef: string, now = Date.now(), limit = 5): { name: string; points: number }[] {
  return (db.prepare(`SELECT MAX(a.display_name) AS name, SUM(a.points) AS points FROM telegram_group_race_answers a JOIN telegram_group_races r ON r.id=a.race_id
    WHERE r.chat_ref=? AND a.answered_at>=? AND a.points>0 GROUP BY a.user_tg_id ORDER BY points DESC, MIN(a.answered_at) LIMIT ?`).all(chatRef, now - WEEK_MS, limit) as { name: string; points: number }[])
    .map((x) => ({ name: x.name, points: Number(x.points) }));
}

function raceText(db: DatabaseSync, r: RaceRow): string {
  const info = KIND_INFO[kindOf(r)], qs = questions(r);
  const q = qs[r.idx]!;
  const lines = [`${info.title} · ${r.idx + 1}/${r.words}-${info.unit}`, '', q.line, '', `⏱ ${ROUND_MS / 1000} soniya. Birinchi 3 ta to‘g‘ri javob ${POINTS.join('·')} ball oladi.`];
  if (r.idx > 0) {
    const prev = qs[r.idx - 1]!;
    const winners = db.prepare('SELECT display_name FROM telegram_group_race_answers WHERE race_id=? AND idx=? AND points>0 ORDER BY answered_at').all(r.id, r.idx - 1) as { display_name: string }[];
    lines.push('', `Oldingi javob: ${prev.reveal}${winners.length ? ` ✅ ${winners.map((w) => w.display_name).join(', ')}` : ''}`);
  }
  const top = standings(db, r.id);
  if (top.length) lines.push('', 'Reyting:', ...top.map((x, i) => `${medal(i)} ${x.name} — ${x.points}`));
  return lines.join('\n');
}

function raceMarkup(r: RaceRow) {
  const q = questions(r)[r.idx]!;
  return { inline_keyboard: q.options.map((o, i) => [{ text: o, callback_data: `${RACE_PREFIX}${r.id}:${r.idx}:${i}` }]) };
}

function finalText(db: DatabaseSync, r: RaceRow, now: number): string {
  const info = KIND_INFO[kindOf(r)];
  const last = questions(r)[r.idx];
  const top = standings(db, r.id);
  const week = weeklyRaceTop(db, r.chat_ref, now);
  const lines = [`🏁 ${info.title} tugadi!`];
  if (last) lines.push('', `Oxirgi javob: ${last.reveal}`);
  lines.push('', 'G‘oliblar:', ...(top.length ? top.map((x, i) => `${medal(i)} ${x.name} — ${x.points} ball`) : ['Bu safar hech kim ball olmadi.']));
  if (week.length) lines.push('', 'Hafta reytingi (barcha o‘yinlar):', ...week.map((x, i) => `${i + 1}. ${x.name} — ${x.points}`));
  lines.push('', 'Yana o‘ynang, boshqa o‘yinni tanlang yoki do‘stingizni chaqirib, keyingi o‘yinda birga bellashing.');
  return lines.join('\n');
}
/** Barcha o'yinlarni boshlash tugmalari (ikki ustunda). */
export function gameButtons(except?: RaceKind): { text: string; callback_data: string }[][] {
  const btns = RACE_KINDS.filter((k) => k !== except).map((k) => ({ text: KIND_INFO[k].button, callback_data: startData(k) }));
  const rows: { text: string; callback_data: string }[][] = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  return rows;
}
/** O'yin oxiridagi tugmalar: «Yana o'ynash» va «Boshqa o'yin» (bosilsa shu xabarning o'zida barcha o'yinlar ro'yxati chiqadi). */
export const RACE_MENU = 'wrm:';
/** «Do'stni chaqirish»: guruh menyusidagi taklif tugmasi bilan bir xil (shaxsiy havola faqat bosgan odamga ko'rinadi). */
export const GROUP_INVITE_DATA = 'ginv:';
export const raceAgainKeyboard = (kind: RaceKind = 'tr') => ({ inline_keyboard: [
  [{ text: '🔁 Yana o‘ynash', callback_data: startData(kind) }, { text: '🎮 Boshqa o‘yin', callback_data: RACE_MENU }],
  [{ text: '👥 Do‘stni chaqirish', callback_data: GROUP_INVITE_DATA }],
] });
/** Kanal o'yinlari (egasi, 2026-12-18: guruhdagi o'yinlar kanalda ham): o'yin kanal postining o'zida boradi, chat_ref «ch:@kanal». */
export const CHANNEL_RACE_PREFIX = 'ch:';
export const CHANNEL_RACE_GAP_MS = 3 * 60_000;
export const isChannelRace = (chatRef: string) => chatRef.startsWith(CHANNEL_RACE_PREFIX);
const channelPostLink = (chatRef: string, messageId: number | null): string | null => {
  const slug = chatRef.slice(CHANNEL_RACE_PREFIX.length).replace(/^@/, '');
  return messageId && /^[A-Za-z0-9_]{4,}$/.test(slug) ? `https://t.me/${slug}/${messageId}` : null;
};
/** Kanal posti tagidagi tugmalar: taklif havolasi o'rniga postni do'stlarga ulashish. */
export const channelAgainKeyboard = (kind: RaceKind, link: string | null) => ({ inline_keyboard: [
  [{ text: '🔁 Yana o‘ynash', callback_data: startData(kind) }, { text: '🎮 Boshqa o‘yin', callback_data: RACE_MENU }],
  ...(link ? [[{ text: '📨 Do‘stlarga yuborish', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Sellzen kanalida ingliz tili o‘yini: kim tezroq topadi?')}` }]] : []),
] });
/** Kanalga qo'yiladigan o'yinlar posti (admin paneldagi tugma bilan). */
export const CHANNEL_GAMES_TEXT = '🎮 Sellzen o‘yinlari endi kanalda ham!\n\nO‘yinni tanlang: savol shu postning o‘zida chiqadi, birinchi to‘g‘ri topgan 3 kishi 3·2·1 ball oladi. Har bir savolga 20 soniya.\n\nO‘ynash uchun kanalga obuna bo‘lgan bo‘lishingiz kerak.';
/** «Boshqa o'yin» bosilganda: yangi xabar yozilmaydi, shu xabarning tugmalari barcha o'yinlar ro'yxatiga almashadi. */
export const allGamesKeyboard = () => ({ inline_keyboard: gameButtons() });
export async function showGameList(api: TgApi, chatId: number | string, messageId: number): Promise<void> {
  await api('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: allGamesKeyboard() }).catch(() => undefined);
}
/** Eski o'yin xabarlari (tugagan o'yinlar natijasi) yangi o'yin boshlanganda o'chiriladi — guruhda bot xabarlari to'planib qolmasin. */
const CLEAN_WINDOW_MS = 47 * 3_600_000; // Telegram 48 soatdan eski xabarni o'chirmaydi
async function cleanOldRaces(db: DatabaseSync, api: TgApi, chatRef: string, keepId: string, now: number): Promise<void> {
  const old = db.prepare('SELECT id, chat_id, message_id, created_at FROM telegram_group_races WHERE chat_ref=? AND id<>? AND message_id IS NOT NULL ORDER BY created_at DESC LIMIT 20')
    .all(chatRef, keepId) as { id: string; chat_id: string | null; message_id: number; created_at: number }[];
  for (const r of old) {
    db.prepare('UPDATE telegram_group_races SET message_id=NULL WHERE id=?').run(r.id);
    if (r.chat_id && now - Number(r.created_at) < CLEAN_WINDOW_MS) await api('deleteMessage', { chat_id: r.chat_id, message_id: r.message_id }).catch((e) => { if (/rights|not enough|can't be deleted/i.test(String((e as Error)?.message))) console.warn('[telegram-group] eski o‘yin xabari o‘chirilmadi:', (e as Error).message); });
  }
}

function load(db: DatabaseSync, id: string): RaceRow | undefined {
  return db.prepare('SELECT * FROM telegram_group_races WHERE id=?').get(id) as RaceRow | undefined;
}

/** Keyingi so'zga o'tadi (bir vaqtda ikki marta o'tib ketmasligi uchun idx bo'yicha shartli). Oxirgisi bo'lsa — yakunlaydi. */
/**
 * O'yin xabarini yangilaydi. 2026-12-19: kanalda o'yin 8-savolda qotib, natija chiqmagan — Telegram tahrirni rad etgan (ko'p tahrir cheklovi),
 * xato esa jim yutilgan edi. Endi sabab logga yoziladi; «retry after N» bo'lsa shu xabarga N soniyagacha qayta tahrir yuborilmaydi.
 */
const editPause = new Map<string, number>();
const sleepMs = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function editRace(api: TgApi, body: { chat_id: string | number; message_id: number; text: string; reply_markup: unknown }, now = Date.now()): Promise<boolean> {
  const key = `${body.chat_id}:${body.message_id}`;
  if ((editPause.get(key) ?? 0) > now) return false;
  try { await api('editMessageText', body); editPause.delete(key); return true; }
  catch (e) {
    const msg = String((e as Error)?.message ?? e);
    // O'zgarmagan, o'chirilgan (admin qo'lda o'chirgan) yoki endi tahrirlab bo'lmaydigan xabar: qayta urinish kerak emas
    if (/not modified|message to edit not found|MESSAGE_ID_INVALID|can't be edited/i.test(msg)) return true;
    const wait = Number(msg.match(/retry after (\d+)/i)?.[1] ?? 0);
    if (wait) editPause.set(key, now + wait * 1000);
    console.warn('[telegram-race] o‘yin xabari yangilanmadi (%s): %s', key, msg.slice(0, 200));
    return false;
  }
}
async function writeFinal(db: DatabaseSync, api: TgApi, r: RaceRow, now: number): Promise<boolean> {
  if (!r.chat_id || !r.message_id) return true;
  const kb = isChannelRace(r.chat_ref) ? channelAgainKeyboard(kindOf(r), channelPostLink(r.chat_ref, r.message_id)) : raceAgainKeyboard(kindOf(r));
  let ok = await editRace(api, { chat_id: r.chat_id, message_id: r.message_id, text: finalText(db, r, now), reply_markup: kb }, now);
  // Natija eng muhim tahrir: qisqa cheklov bo'lsa bir marta kutib qayta urinamiz
  const pause = (editPause.get(`${r.chat_id}:${r.message_id}`) ?? 0) - now;
  if (!ok && pause > 0 && pause <= 15_000) { await sleepMs(pause + 300); ok = await editRace(api, { chat_id: r.chat_id, message_id: r.message_id, text: finalText(db, r, now), reply_markup: kb }); }
  db.prepare('UPDATE telegram_group_races SET final_pending=? WHERE id=?').run(ok ? 0 : 1, r.id);
  return ok;
}
async function finish(db: DatabaseSync, api: TgApi, r: RaceRow, now: number): Promise<boolean> {
  const done = db.prepare('UPDATE telegram_group_races SET active=0, finished_at=? WHERE id=? AND idx=? AND active=1').run(now, r.id, r.idx);
  if (!Number(done.changes)) return false;
  await writeFinal(db, api, r, now);
  return true;
}
async function advance(db: DatabaseSync, api: TgApi, r: RaceRow, now: number): Promise<boolean> {
  if (r.idx + 1 >= r.words) return finish(db, api, r, now);
  const moved = db.prepare('UPDATE telegram_group_races SET idx=idx+1, round_started_at=? WHERE id=? AND idx=? AND active=1').run(now, r.id, r.idx);
  if (!Number(moved.changes)) return false;
  const next = load(db, r.id)!;
  if (next.chat_id && next.message_id) await editRace(api, { chat_id: next.chat_id, message_id: next.message_id, text: raceText(db, next), reply_markup: raceMarkup(next) }, now);
  return true;
}

/** Vaqti o'tgan so'zlarni yopadi (har 5 soniyada chaqiriladi). Bir necha daqiqa qotib qolgan o'yin (masalan, qayta ishga tushish) ham davom etadi. */
export async function raceTick(db: DatabaseSync, api: TgApi, now = Date.now()): Promise<number> {
  const due = db.prepare('SELECT * FROM telegram_group_races WHERE active=1 AND round_started_at<=?').all(now - ROUND_MS) as unknown as RaceRow[];
  let n = 0;
  for (const r of due) if (await advance(db, api, r, now)) n++;
  // Natijasi yozilmay qolgan o'yinlar (oxirgi 47 soat): yakuniy xabar qayta yoziladi
  for (const r of db.prepare('SELECT * FROM telegram_group_races WHERE final_pending=1 AND active=0 AND finished_at>?').all(now - 47 * 3_600_000) as unknown as RaceRow[]) await writeFinal(db, api, r, now);
  return n;
}

export function activeRace(db: DatabaseSync, chatRef: string): RaceRow | undefined {
  return db.prepare('SELECT * FROM telegram_group_races WHERE chat_ref=? AND active=1 ORDER BY created_at DESC LIMIT 1').get(chatRef) as RaceRow | undefined;
}

/**
 * Yangi o'yin boshlaydi. target — xabar yuboriladigan chat (guruh id yoki @username).
 * admin=false bo'lsa oldingi o'yin tugaganidan RACE_GAP_MS o'tmaguncha boshlanmaydi (guruh to'lib ketmasin).
 */
export async function startRace(db: DatabaseSync, api: TgApi, chatRef: string, target: string | number, admin: boolean, now = Date.now(), kind: RaceKind = 'tr', opts: { editMessageId?: number } = {}): Promise<{ id: string; words: number }> {
  const channel = isChannelRace(chatRef);
  const running = activeRace(db, chatRef);
  if (running) {
    if (now - Number(running.round_started_at) < 3 * ROUND_MS) { const t = KIND_INFO[kindOf(running)].title.replace(/^\S+\s/, ''); throw new ApiError(409, channel ? `O‘yin hozir ketyapti — kanaldagi «${t}» xabariga javob bering.` : `O‘yin hozir ketyapti — guruhdagi «${t}» xabariga javob bering.`); }
    await finish(db, api, running, now); // qotib qolgani yopiladi
  }
  if (!admin) {
    const last = db.prepare('SELECT COALESCE(finished_at, created_at) AS at FROM telegram_group_races WHERE chat_ref=? ORDER BY created_at DESC LIMIT 1').get(chatRef) as { at: number } | undefined;
    const wait = last ? Number(last.at) + (channel ? CHANNEL_RACE_GAP_MS : RACE_GAP_MS) - now : 0;
    if (wait > 0) throw new ApiError(429, `Keyingi o‘yinni ${Math.ceil(wait / 60_000)} daqiqadan keyin boshlash mumkin.`);
  }
  const id = randomBytes(4).toString('hex');
  const seed = randomInt(1, 2 ** 31 - 1);
  const skip = recentRaceWords(db, chatRef, kind);
  const qs = kind === 'tr' ? null : buildKind(kind, seed, RACE_WORDS, new Set(skip));
  if (qs && qs.length < 3) throw new ApiError(500, 'O‘yin savollarini tayyorlab bo‘lmadi.');
  db.prepare('INSERT INTO telegram_group_races(id,chat_ref,seed,words,idx,round_started_at,active,created_at,skip,kind,qs) VALUES(?,?,?,?,0,?,1,?,?,?,?)')
    .run(id, chatRef, seed, qs ? qs.length : RACE_WORDS, now, now, !qs && skip.length ? JSON.stringify(skip) : null, kind, qs ? JSON.stringify(qs) : null);
  const row = load(db, id)!;
  try {
    if (opts.editMessageId) {
      // Kanal: yangi post yozilmaydi — tugma bosilgan postning o'zi o'yinga aylanadi (kanal tasmasi to'lib ketmasin)
      await api('editMessageText', { chat_id: target, message_id: opts.editMessageId, text: raceText(db, row), reply_markup: raceMarkup(row) });
      db.prepare('UPDATE telegram_group_races SET chat_id=?, message_id=? WHERE id=?').run(String(target), opts.editMessageId, id);
    } else {
      const sent = await api('sendMessage', { chat_id: target, text: raceText(db, row), reply_markup: raceMarkup(row), disable_notification: true }) as { message_id?: number; chat?: { id?: number } };
      if (!sent?.message_id) throw new ApiError(502, 'Telegram xabarni qabul qilmadi');
      db.prepare('UPDATE telegram_group_races SET chat_id=?, message_id=? WHERE id=?').run(String(sent.chat?.id ?? target), sent.message_id, id);
    }
  } catch (e) { db.prepare('DELETE FROM telegram_group_races WHERE id=?').run(id); throw e; }
  if (!opts.editMessageId) await cleanOldRaces(db, api, chatRef, id, now);
  return { id, words: Number(row.words) };
}

/**
 * Javob tugmasi. Qaytaradi: bosgan odamga ko'rinadigan qisqa matn (answerCallbackQuery).
 * canScore — o'ynash sharti (majburiy obuna yoqilgan bo'lsa kanal a'zoligi; a'zo bo'lmasa obuna tugmasi yuboriladi).
 */
export async function answerRace(db: DatabaseSync, api: TgApi, q: any, canScore: (tgId: number) => Promise<boolean>, now = Date.now()): Promise<{ text: string; alert?: boolean }> {
  const m = String(q?.data ?? '').match(/^wr:([a-f0-9]{8}):(\d{1,2}):(\d)$/);
  if (!m || !q?.from?.id) return { text: 'O‘yin topilmadi.' };
  let r = load(db, m[1]!);
  if (!r || !r.active || String(r.message_id) !== String(q.message?.message_id)) return { text: 'Bu o‘yin tugagan.' };
  const idx = Number(m[2]), choice = Number(m[3]);
  // Vaqti o'tgan so'z: avval yopamiz, keyin «kech qoldingiz»
  if (r.idx === idx && now - Number(r.round_started_at) >= ROUND_MS) { await advance(db, api, r, now); return { text: 'Vaqt tugadi — keyingi savolga javob bering.' }; }
  if (r.idx !== idx) return { text: 'Bu savol yopildi — yangisiga javob bering.' };
  const cur = questions(r)[idx]!;
  if (!Number.isInteger(choice) || choice < 0 || choice >= cur.options.length) return { text: 'Javob noto‘g‘ri.' };
  const already = db.prepare('SELECT 1 FROM telegram_group_race_answers WHERE race_id=? AND idx=? AND user_tg_id=?').get(r.id, idx, q.from.id);
  if (already) return { text: 'Bu savolga javob bergansiz. Keyingisini kuting.' };
  if (!(await canScore(Number(q.from.id)))) return { text: 'O‘ynash uchun avval kanalga obuna bo‘ling. Obuna tugmasini sizga yubordim.', alert: true };
  const correct = choice === cur.correct ? 1 : 0;
  const scored = Number((db.prepare('SELECT COUNT(*) AS n FROM telegram_group_race_answers WHERE race_id=? AND idx=? AND points>0').get(r.id, idx) as { n: number }).n);
  const points = correct && scored < POINTS.length ? POINTS[scored]! : 0;
  const ins = db.prepare('INSERT OR IGNORE INTO telegram_group_race_answers(race_id,idx,user_tg_id,display_name,correct,points,answered_at) VALUES(?,?,?,?,?,?,?)')
    .run(r.id, idx, q.from.id, cleanName(q.from), correct, points, now);
  if (!Number(ins.changes)) return { text: 'Bu savolga javob bergansiz. Keyingisini kuting.' };
  if (points) {
    r = load(db, r.id)!;
    if (scored + 1 >= POINTS.length) await advance(db, api, r, now);
    else if (r.chat_id && r.message_id) await editRace(api, { chat_id: r.chat_id, message_id: r.message_id, text: raceText(db, r), reply_markup: raceMarkup(r) }, now);
    return { text: `✅ To‘g‘ri! +${points} ball` };
  }
  return { text: correct ? 'To‘g‘ri, lekin 3 kishi sizdan oldin topdi. Keyingisida tezroq!' : '❌ Noto‘g‘ri. Keyingi savolda omad!' };
}
