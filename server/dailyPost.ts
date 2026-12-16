// Kanal va guruhga kunlik chorlov xabari (egasi, 2026-12-15: «bir kunda 3 ta habar yani 10:00, 15:00, 20:00 da… ketma ket ko'p habar yozmasin»).
// Har vaqtda (slot) bitta xabar, har safar boshqa tur: navbat bilan do'st taklifi, mock test, dars, guruhdagi o'yin, IQ test, Blits yoki bitta mini savol
// (Bo'sh joyni to'ldir / Tez tarjima). Savolga tugma bilan javob beriladi, to'g'ri-noto'g'ri faqat bosgan odamga (alert) ko'rinadi.
// Oldingi xabar yangisi chiqqach o'chiriladi (guruh va kanal to'lib ketmasin). Admin paneldan yoqiladi/o'chiriladi.
import type { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { ApiError } from './db';
import { TZ_OFFSET_MS, tzDay } from './day';
import { buildChoice, norm } from './games/pools';
import { KIND_INFO, buildKind, type RaceKind, type RaceQ } from './groupKinds';
import { startData } from './groupRace';

type TgApi = (method: string, body: Record<string, unknown>) => Promise<any>;
const DAY = 86_400_000;
export const DAILY_PREFIX = 'dq:';
/** Javob qabul qilinadigan muddat (xabar o'chirilgach ham eski tugma bosilsa — «yopilgan»). */
const ANSWER_DAYS = 3;
/** Shu sondagi oxirgi savollar qaytmaydi. */
const FRESH_QUESTIONS = 30;

export type DailyKind = 'invite' | 'mock' | 'lesson' | 'game' | 'iq' | 'blitz' | 'q_blank' | 'q_tr';
export const DAILY_KINDS: readonly DailyKind[] = ['invite', 'mock', 'lesson', 'game', 'iq', 'blitz', 'q_blank', 'q_tr'];
/** Kunlar navbati: 10 kunda 4 ta mini savol, qolgani chorlovlar. Ketma-ket ikki kun bir xil tur bo'lmaydi. */
export const ROTATION: readonly DailyKind[] = ['q_blank', 'invite', 'game', 'q_tr', 'mock', 'iq', 'q_blank', 'lesson', 'q_tr', 'blitz'];
export type DailyTarget = 'group' | 'channel';

export interface DailySettings { enabled: boolean; hours: number[]; group: boolean; channel: boolean }
export const DEFAULT_HOURS = [10, 15, 20];
const DEFAULTS: DailySettings = { enabled: true, hours: DEFAULT_HOURS, group: true, channel: true };
const MAX_SLOTS = 3;

export function ensureDailyTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_daily_settings (chat_ref TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1, hour INTEGER NOT NULL DEFAULT 20,
    to_group INTEGER NOT NULL DEFAULT 1, to_channel INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS telegram_daily_posts (id TEXT PRIMARY KEY, chat_ref TEXT NOT NULL, target TEXT NOT NULL, target_chat TEXT NOT NULL,
    day TEXT NOT NULL, kind TEXT NOT NULL, message_id INTEGER, q TEXT, at INTEGER NOT NULL, UNIQUE(chat_ref, target, day));
  CREATE TABLE IF NOT EXISTS telegram_daily_answers (post_id TEXT NOT NULL, user_tg_id INTEGER NOT NULL, choice INTEGER NOT NULL, correct INTEGER NOT NULL,
    at INTEGER NOT NULL, PRIMARY KEY(post_id, user_tg_id));
  CREATE TABLE IF NOT EXISTS telegram_daily_clicks (post_id TEXT NOT NULL, user_tg_id INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(post_id, user_tg_id));`);
  // Kuniga bir necha vaqt (JSON ro'yxat, masalan [10,15,20]); eski `hour` ustuni ishlatilmaydi
  const cols = db.prepare('PRAGMA table_info(telegram_daily_settings)').all() as { name: string }[];
  if (!cols.some((c) => c.name === 'hours')) db.exec('ALTER TABLE telegram_daily_settings ADD COLUMN hours TEXT');
}

/** 1–3 ta har xil soat (0–23), o'sish tartibida; aks holda 400. */
export function cleanHours(v: unknown): number[] {
  const list = Array.isArray(v) ? v.map(Number) : [];
  const hours = [...new Set(list)].sort((a, b) => a - b);
  if (!hours.length || hours.length > MAX_SLOTS || hours.some((h) => !Number.isInteger(h) || h < 0 || h > 23)) throw new ApiError(400, 'Soat 0–23 oralig‘ida bo‘lsin');
  return hours;
}

export function dailySettings(db: DatabaseSync, chatRef: string): DailySettings {
  const r = db.prepare('SELECT * FROM telegram_daily_settings WHERE chat_ref=?').get(chatRef) as any;
  if (!r) return { ...DEFAULTS, hours: [...DEFAULT_HOURS] };
  let hours = [...DEFAULT_HOURS];
  try { if (r.hours) hours = cleanHours(JSON.parse(r.hours)); } catch { /* buzilgan qiymat: standart vaqtlar */ }
  return { enabled: !!r.enabled, hours, group: !!r.to_group, channel: !!r.to_channel };
}

export function updateDailySettings(db: DatabaseSync, chatRef: string, patch: Record<string, unknown>, now = Date.now()): DailySettings {
  const old = dailySettings(db, chatRef);
  const bool = (k: keyof DailySettings) => patch[k] === undefined ? old[k] as boolean : patch[k] === true;
  const hours = patch.hours === undefined ? old.hours : cleanHours(patch.hours);
  const s: DailySettings = { enabled: bool('enabled'), hours, group: bool('group'), channel: bool('channel') };
  db.prepare(`INSERT INTO telegram_daily_settings(chat_ref,enabled,hour,hours,to_group,to_channel,updated_at) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(chat_ref) DO UPDATE SET enabled=excluded.enabled,hour=excluded.hour,hours=excluded.hours,to_group=excluded.to_group,to_channel=excluded.to_channel,updated_at=excluded.updated_at`)
    .run(chatRef, Number(s.enabled), s.hours[s.hours.length - 1]!, JSON.stringify(s.hours), Number(s.group), Number(s.channel), now);
  return s;
}

/** Navbatdagi tur: Toshkent kuni va kun ichidagi vaqt (slot) bo'yicha ROTATION da uzluksiz yuradi — ketma-ket ikki xabar bir xil tur emas. */
export function kindForDay(now: number, slot = 0, slots = 1): DailyKind {
  const n = Math.floor((now + TZ_OFFSET_MS) / DAY) * slots + slot;
  return ROTATION[((n % ROTATION.length) + ROTATION.length) % ROTATION.length]!;
}
const daySeed = (now: number, salt = 0): number => (Math.floor((now + TZ_OFFSET_MS) / DAY) * 7919 + salt) >>> 0;
const pickBy = <T>(items: readonly T[], seed: number): T => items[seed % items.length]!;

export interface PostContext { target: DailyTarget; bot: string | null; groupRef: string; now: number; slot?: number; skip?: ReadonlySet<string>; rewardLine?: string }
export interface Built { text: string; reply_markup: { inline_keyboard: any[][] }; q?: { options: string[]; correct: number; reveal: string; key: string } }

/** Botning shaxsiy chatidagi sahifa (kanal va guruhda Mini App tugmasi ishlamaydi — /start orqali ochiladi). */
const botLink = (bot: string | null, payload: string): string | null => bot ? `https://t.me/${bot.replace(/^@/, '')}?start=${payload}` : null;
/** Bot havolasi oxiriga post id qo'yiladigan joy (yuborishdan oldin almashtiriladi): kim qaysi xabardan kelganini sanash uchun. */
const POST_MARK = '-dPOSTID';
const trackedLink = (bot: string | null, payload: string): string | null => botLink(bot, payload + POST_MARK);
const groupLink = (ref: string): string | null => /^@[A-Za-z][A-Za-z0-9_]{3,31}$/.test(ref) ? `https://t.me/${ref.slice(1)}` : null;
type Btn = Record<string, unknown>;
/** Rangli tugma (Bot API 9.4: style = success yashil, primary ko'k, danger qizil; eski ilovalarda oddiy ko'rinadi). */
const urlBtn = (text: string, url: string | null, style?: 'success' | 'primary' | 'danger'): Btn | null => url ? { text, url, ...(style ? { style } : {}) } : null;
const rows = (...r: (Btn | null)[][]): any[][] => r.map((row) => row.filter(Boolean)).filter((row) => row.length);

const CTA: Record<Exclude<DailyKind, 'q_blank' | 'q_tr' | 'game'>, { texts: string[]; button: string; payload: string }> = {
  invite: {
    texts: [
      '🎁 Do‘stlaringizni taklif qiling — Sellzen’ni bepul ishlating!\n\nShaxsiy havolangizni oling va do‘stlaringizga yuboring.',
      '👥 Ingliz tilini do‘st bilan o‘rganish ikki barobar qiziq!\n\nDo‘stlaringizni chaqiring — qancha ko‘p do‘st, shuncha katta sovg‘a.',
      '🤝 Bir do‘stingizni olib keling — birga o‘rganish osonroq.\n\nTaklif havolangizni oling, do‘stlar qo‘shilgani sari sovg‘a ko‘payadi.',
    ],
    button: '🎁 Do‘stni taklif qilish', payload: 'taklif',
  },
  mock: {
    texts: [
      '📝 Bugun darajangizni sinab ko‘ring!\n\nIELTS uslubidagi mock testni topshiring — natijangiz darhol chiqadi.',
      '⏱ Ingliz tilingiz qaysi darajada? Taxmin qilmang — aniq biling.\n\nMock test bepul. Bugun sinab ko‘rasizmi?',
      '🎯 Imtihonga tayyorlanyapsizmi?\n\nHaqiqiy formatdagi mock test topshiring va qaysi bo‘limni kuchaytirish kerakligini ko‘ring.',
    ],
    button: '📝 Mock test topshirish', payload: 'go_mock',
  },
  lesson: {
    texts: [
      '📚 Kuniga 10 daqiqa — bir oyda katta farq.\n\nBugungi darsingizni boshlang, ketma-ketlikni uzmang!',
      '🔥 Bugun hali dars qilmadingizmi?\n\nBitta qisqa dars — yangi so‘zlar, grammatika va mashq. Hoziroq boshlang.',
      '✨ Har kuni bitta dars — eng yaxshi odat.\n\nSellzen’da darsingiz sizni kutyapti.',
    ],
    button: '📚 Darsni boshlash', payload: 'go_learn',
  },
  iq: {
    texts: [
      '🧠 IQ darajangiz qancha?\n\n25 ta savol, 5 xil mantiq. Bepul, ro‘yxatdan o‘tmasdan. Natijani do‘stlaringiz bilan solishtiring!',
      '🧩 Miyangizni charxlang: IQ test.\n\nNatijangizni ulashing va do‘stlaringizni «mendan o‘ta olasanmi?» deb chaqiring.',
    ],
    button: '🧠 IQ test topshirish', payload: 'go_iq',
  },
  blitz: {
    texts: [
      '⚡️ 60 soniya — nechta so‘zni topasiz?\n\nBlits o‘yini: tez tarjima, ball va reyting. Rekordingizni yangilang!',
      '🏁 Bugungi blits rekordini kim yangilaydi?\n\nBir daqiqalik so‘z o‘yini, bepul. Sinab ko‘ring!',
    ],
    button: '⚡️ Blits o‘ynash', payload: 'go_blitz',
  },
};
const GAME_TEXTS = [
  '🎮 Guruhda o‘yin vaqti!\n\nTez tarjima, Aralash harflar, Emoji topishmoq… Birinchi 3 ta to‘g‘ri javob ball oladi, hafta g‘oliblari reytingda.',
  '🏆 Haftalik reytingda kim birinchi?\n\nGuruhdagi so‘z o‘yinlarida ball to‘plang — tugmani bosing va boshlang!',
  '⚔️ Do‘stlaringiz bilan bellashing!\n\nGuruhda tezlik o‘yinlari: kim tezroq topsa, o‘sha yutadi.',
];
const GAME_PAIRS: [RaceKind, RaceKind][] = [['tr', 'emoji'], ['scr', 'blank'], ['tr', 'chain'], ['emoji', 'scr']];

function question(kind: 'q_blank' | 'q_tr', seed: number, skip: ReadonlySet<string>): RaceQ | null {
  if (kind === 'q_blank') return buildKind('blank', seed, 1, skip)[0] ?? null;
  const rnd = buildChoice(seed, 'en', ['A1', 'A2'], 1, skip.size ? skip : undefined);
  const q = rnd.questions[0], k = rnd.key[0];
  if (!q || !k) return null;
  const rv = rnd.review[q.id]!;
  const line = q.ask === 'meaning' ? `«${q.text}» so‘zining tarjimasi qaysi?` : `«${q.text}» inglizcha qanday bo‘ladi?`;
  return { line, options: q.options, correct: k.correct, reveal: `${rv.tx} — ${rv.uz}`, key: norm(rv.tx) };
}

/** Bitta kunlik xabar (matn + tugmalar). Savolli turda tugma ma'lumoti keyin (post id ma'lum bo'lgach) qo'yiladi. */
export function buildDailyPost(kind: DailyKind, ctx: PostContext): Built {
  const seed = daySeed(ctx.now, (ctx.target === 'channel' ? 1 : 0) + 2 * (ctx.slot ?? 0));
  const appBtn = urlBtn('🚀 Sellzen’ni ochish', trackedLink(ctx.bot, 'go_app'), 'primary');
  if (kind === 'q_blank' || kind === 'q_tr') {
    const q = question(kind, seed, ctx.skip ?? new Set());
    if (q) {
      const title = kind === 'q_blank' ? '✏️ Kun savoli: Bo‘sh joyni to‘ldir' : '🎯 Kun savoli: Tez tarjima';
      const text = `${title}\n\n${q.line}\n\nJavobni tanlang — to‘g‘ri yoki xato ekanini faqat o‘zingiz ko‘rasiz 👇`;
      const opts = q.options.map((o, i) => [{ text: o, callback_data: `${DAILY_PREFIX}?:${i}` }]);
      return { text, reply_markup: { inline_keyboard: [...opts, ...rows([urlBtn('📚 Yana mashq qilish', trackedLink(ctx.bot, 'go_games'), 'success')])] }, q: { options: q.options, correct: q.correct, reveal: q.reveal, key: q.key } };
    }
    kind = 'lesson'; // bank tugab qolsa (amalda bo'lmaydi) — chorlov
  }
  if (kind === 'game') {
    const text = pickBy(GAME_TEXTS, seed);
    if (ctx.target === 'group') {
      const [a, b] = pickBy(GAME_PAIRS, seed);
      return { text, reply_markup: { inline_keyboard: [[{ text: KIND_INFO[a].button, callback_data: startData(a), style: 'success' }, { text: KIND_INFO[b].button, callback_data: startData(b), style: 'primary' }]] } };
    }
    const g = groupLink(ctx.groupRef);
    return { text, reply_markup: { inline_keyboard: rows([g ? urlBtn('🎮 Guruhda o‘ynash', g, 'success') : urlBtn('🎮 O‘yinlar', trackedLink(ctx.bot, 'go_games'), 'success')]) } };
  }
  const c = CTA[kind];
  // Sovg'a pog'onalari o'chirilgan bo'lsa, «sovg'a» va'da qilinmaydi — faqat birinchi matn
  let text = kind === 'invite' && !ctx.rewardLine ? c.texts[0]! : pickBy(c.texts, seed);
  if (kind === 'invite' && ctx.rewardLine) text += `\n\n${ctx.rewardLine}`;
  return { text, reply_markup: { inline_keyboard: rows([urlBtn(c.button, trackedLink(ctx.bot, c.payload), 'success')], kind === 'invite' ? [] : [appBtn]) } };
}

const withPostId = (markup: Built['reply_markup'], id: string) => ({ inline_keyboard: markup.inline_keyboard.map((row) => row.map((b: any) =>
  typeof b.callback_data === 'string' && b.callback_data.startsWith(`${DAILY_PREFIX}?:`) ? { ...b, callback_data: b.callback_data.replace('?', id) }
    : typeof b.url === 'string' && b.url.endsWith(POST_MARK) ? { ...b, url: b.url.slice(0, -POST_MARK.length) + `-d${id}` } : b)) });

/** Oxirgi savollar kalitlari (bir xil savol tez qaytmasin). */
function recentKeys(db: DatabaseSync, chatRef: string): Set<string> {
  const rs = db.prepare("SELECT q FROM telegram_daily_posts WHERE chat_ref=? AND q IS NOT NULL ORDER BY at DESC LIMIT ?").all(chatRef, FRESH_QUESTIONS) as { q: string }[];
  const out = new Set<string>();
  for (const r of rs) { try { const k = JSON.parse(r.q)?.key; if (typeof k === 'string') out.add(k); } catch { /* buzilgan yozuv */ } }
  return out;
}

export interface DailyDeps { api: TgApi; bot: string | null; rewardLine?: (chatRef: string) => string | undefined }

/** Bitta manzilga shu vaqtning (slot) xabarini yuboradi (yuborilgan bo'lsa — hech narsa). Oldingi xabar o'chiriladi. */
export async function sendDaily(db: DatabaseSync, d: DailyDeps, chatRef: string, target: DailyTarget, targetChat: string, now = Date.now(), slot = 0, slots = 1): Promise<{ posted: boolean; kind: DailyKind; messageId?: number }> {
  // Kun kaliti slot bilan: kuniga ko'pi bilan `slots` ta xabar (bir vaqtda faqat bittasi)
  const day = slot ? `${tzDay(now)}#${slot}` : tzDay(now), kind = kindForDay(now, slot, slots);
  const id = randomBytes(6).toString('hex');
  const claim = db.prepare('INSERT OR IGNORE INTO telegram_daily_posts(id,chat_ref,target,target_chat,day,kind,at) VALUES(?,?,?,?,?,?,?)').run(id, chatRef, target, targetChat, day, kind, now);
  if (!claim.changes) return { posted: false, kind };
  try {
    const built = buildDailyPost(kind, { target, bot: d.bot, groupRef: chatRef, now, slot, skip: recentKeys(db, chatRef), rewardLine: d.rewardLine?.(chatRef) });
    const sent = await d.api('sendMessage', { chat_id: targetChat, text: built.text, link_preview_options: { is_disabled: true }, reply_markup: withPostId(built.reply_markup, id) }) as { message_id?: number };
    const messageId = Number(sent?.message_id ?? 0) || null;
    db.prepare('UPDATE telegram_daily_posts SET message_id=?, q=? WHERE id=?').run(messageId, built.q ? JSON.stringify(built.q) : null, id);
    await cleanupOldPosts(db, d.api, chatRef, target, id, now);
    return { posted: true, kind, messageId: messageId ?? undefined };
  } catch (e) {
    // Yuborilmadi (masalan, botda kanalga yozish huquqi yo'q): keyingi tekshiruvda qayta uriniladi
    db.prepare('DELETE FROM telegram_daily_posts WHERE id=?').run(id);
    throw e;
  }
}

/** Telegram 48 soatdan eski xabarni o'chirmaydi: shundan keyin urinish to'xtatiladi. */
const DELETE_WINDOW_MS = 47 * 3_600_000;
/**
 * Eng yangisidan boshqa barcha xabarlar o'chiriladi. O'chirilmasa (tarmoq, Telegram cheklovi) message_id saqlanadi va
 * keyingi tekshiruvda (5 daqiqadan keyin) qayta uriniladi; sababi logga yoziladi.
 */
export async function cleanupOldPosts(db: DatabaseSync, api: TgApi, chatRef: string, target: DailyTarget, keepId: string, now = Date.now()): Promise<number> {
  let removed = 0;
  for (const old of db.prepare('SELECT id, message_id, at, target_chat FROM telegram_daily_posts WHERE chat_ref=? AND target=? AND id<>? AND message_id IS NOT NULL').all(chatRef, target, keepId) as { id: string; message_id: number; at: number; target_chat: string }[]) {
    if (now - old.at > DELETE_WINDOW_MS) { db.prepare('UPDATE telegram_daily_posts SET message_id=NULL WHERE id=?').run(old.id); continue; }
    try {
      await api('deleteMessage', { chat_id: old.target_chat, message_id: old.message_id });
      db.prepare('UPDATE telegram_daily_posts SET message_id=NULL WHERE id=?').run(old.id); removed++;
    } catch (e) {
      const msg = (e as Error).message;
      // Xabar allaqachon yo'q (qo'lda o'chirilgan) — qayta urinilmaydi
      if (/not found|MESSAGE_ID_INVALID|message to delete/i.test(msg)) db.prepare('UPDATE telegram_daily_posts SET message_id=NULL WHERE id=?').run(old.id);
      else console.warn('[daily-post] %s (%s) dagi eski xabar o‘chmadi, keyinroq qayta uriniladi: %s', old.target_chat, target, msg.slice(0, 200));
    }
  }
  return removed;
}

/** Har 5 daqiqada: belgilangan soatlardan biri (Toshkent vaqti) kelganda guruh va/yoki kanalga shu vaqtning xabari. */
export async function dailyTick(db: DatabaseSync, d: DailyDeps, groups: { chatRef: string; channelRef: string; enabled: boolean }[], now = Date.now()): Promise<number> {
  const hour = new Date(now + TZ_OFFSET_MS).getUTCHours();
  let posted = 0;
  for (const g of groups) {
    if (!g.enabled) continue;
    const s = dailySettings(db, g.chatRef);
    // O'chmay qolgan eski xabarlar har tekshiruvda qayta o'chiriladi (yangi xabar kutilmaydi)
    for (const t of ['group', 'channel'] as DailyTarget[]) {
      const latest = db.prepare('SELECT id FROM telegram_daily_posts WHERE chat_ref=? AND target=? ORDER BY at DESC LIMIT 1').get(g.chatRef, t) as { id: string } | undefined;
      if (latest) await cleanupOldPosts(db, d.api, g.chatRef, t, latest.id, now).catch(() => 0);
    }
    const slot = s.hours.indexOf(hour);
    if (!s.enabled || slot < 0) continue;
    const targets: [DailyTarget, string][] = [];
    if (s.group) targets.push(['group', g.chatRef]);
    if (s.channel && g.channelRef) targets.push(['channel', g.channelRef]);
    for (const [t, chat] of targets) {
      try { if ((await sendDaily(db, d, g.chatRef, t, chat, now, slot, s.hours.length)).posted) posted++; }
      catch (e) { console.warn('[daily-post] %s (%s) ga yuborilmadi: %s', chat, t, (e as Error).message.slice(0, 200)); }
    }
  }
  return posted;
}

/** Savol tugmasi bosildi: javob bir marta qabul qilinadi, natija faqat bosgan odamga (alert). */
export async function handleDailyCallback(db: DatabaseSync, api: TgApi, update: any, now = Date.now()): Promise<boolean> {
  const q = update?.callback_query;
  const data = String(q?.data ?? '');
  if (!data.startsWith(DAILY_PREFIX)) return false;
  const answer = (text: string) => api('answerCallbackQuery', { callback_query_id: q.id, text: text.slice(0, 199), show_alert: true }).catch(() => undefined);
  const m = data.slice(DAILY_PREFIX.length).match(/^([a-f0-9]{12}):(\d)$/);
  const userId = Number(q?.from?.id);
  const post = m ? db.prepare('SELECT * FROM telegram_daily_posts WHERE id=?').get(m[1]) as { id: string; q: string | null; at: number } | undefined : undefined;
  let qd: { options: string[]; correct: number; reveal: string } | null = null;
  try { qd = post?.q ? JSON.parse(post.q) : null; } catch { qd = null; }
  if (!m || !post || !qd || !userId || now - post.at > ANSWER_DAYS * DAY) { await answer('Bu savol yopilgan. Yangi savollar har kuni chiqadi!'); return true; }
  const choice = Number(m[2]);
  if (choice < 0 || choice >= qd.options.length) { await answer('Javob topilmadi.'); return true; }
  const prev = db.prepare('SELECT choice, correct FROM telegram_daily_answers WHERE post_id=? AND user_tg_id=?').get(post.id, userId) as { choice: number; correct: number } | undefined;
  const right = qd.options[qd.correct] ?? '';
  if (prev) {
    await answer(prev.correct ? `Siz allaqachon to‘g‘ri javob bergansiz ✅\n${qd.reveal}` : `Siz allaqachon javob bergansiz. To‘g‘ri javob: ${right}\n${qd.reveal}`);
    return true;
  }
  const ok = choice === qd.correct;
  db.prepare('INSERT OR IGNORE INTO telegram_daily_answers(post_id,user_tg_id,choice,correct,at) VALUES(?,?,?,?,?)').run(post.id, userId, choice, Number(ok), now);
  const stats = db.prepare('SELECT COUNT(*) AS n, SUM(correct) AS ok FROM telegram_daily_answers WHERE post_id=?').get(post.id) as { n: number; ok: number | null };
  const tail = `\n\nJavob berganlar: ${stats.n}, to‘g‘ri topganlar: ${Number(stats.ok ?? 0)}.`;
  await answer(ok ? `✅ To‘g‘ri! Barakalla!\n${qd.reveal}${tail}` : `❌ Noto‘g‘ri.\nTo‘g‘ri javob: ${right}\n${qd.reveal}${tail}`);
  return true;
}

/** Admin paneli uchun: navbatdagi xabar namunasi va keyingi xabarlar ro'yxati (hech narsa yuborilmaydi). */
export function dailyPreview(db: DatabaseSync, chatRef: string, bot: string | null, now = Date.now(), rewardLine?: string): { kind: DailyKind; text: string; buttons: string[]; next: { day: string; hour: number; kind: DailyKind }[] } {
  const hours = dailySettings(db, chatRef).hours;
  const hourNow = new Date(now + TZ_OFFSET_MS).getUTCHours();
  const next: { day: string; hour: number; kind: DailyKind; at: number; slot: number }[] = [];
  for (let d = 0; d < 3; d++) hours.forEach((h, slot) => { if (d > 0 || h >= hourNow) next.push({ day: tzDay(now + d * DAY), hour: h, kind: kindForDay(now + d * DAY, slot, hours.length), at: now + d * DAY, slot }); });
  const first = next[0]!;
  const b = buildDailyPost(first.kind, { target: 'channel', bot, groupRef: chatRef, now: first.at, slot: first.slot, skip: recentKeys(db, chatRef), rewardLine });
  return { kind: first.kind, text: b.text, buttons: b.reply_markup.inline_keyboard.flat().map((x: any) => String(x.text)), next: next.slice(0, 6).map(({ day, hour, kind }) => ({ day, hour, kind })) };
}

/** Kunlik xabar tugmasi orqali botga kelgan odam (bir xabarga bir kishi bir marta sanaladi). Noma'lum post — e'tiborsiz. */
export function recordDailyClick(db: DatabaseSync, postId: string, tgId: number, now = Date.now()): boolean {
  if (!/^[a-f0-9]{12}$/.test(postId) || !Number.isSafeInteger(tgId) || tgId <= 0) return false;
  const r = db.prepare('INSERT OR IGNORE INTO telegram_daily_clicks(post_id,user_tg_id,at) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM telegram_daily_posts WHERE id=?)').run(postId, tgId, now, postId);
  return r.changes > 0;
}

export interface DailyStatPost { id: string; day: string; target: DailyTarget; kind: DailyKind; at: number; answers: number; correct: number; clicks: number }
export interface DailyStatKind { kind: DailyKind; posts: number; answers: number; clicks: number }
export interface DailyStats { days: number; posts: DailyStatPost[]; kinds: DailyStatKind[]; totals: { posts: number; answers: number; correct: number; clicks: number } }

/** Admin uchun: oxirgi xabarlar (javoblar, to'g'ri javoblar, tugma orqali kelganlar) va oxirgi `days` kun bo'yicha turlar kesimi. */
export function dailyStats(db: DatabaseSync, chatRef: string, now = Date.now(), days = 14, limit = 18): DailyStats {
  const since = now - days * DAY;
  const posts = (db.prepare(`SELECT p.id, p.day, p.target, p.kind, p.at,
      (SELECT COUNT(*) FROM telegram_daily_answers a WHERE a.post_id=p.id) AS answers,
      (SELECT COALESCE(SUM(correct),0) FROM telegram_daily_answers a WHERE a.post_id=p.id) AS correct,
      (SELECT COUNT(*) FROM telegram_daily_clicks c WHERE c.post_id=p.id) AS clicks
    FROM telegram_daily_posts p WHERE p.chat_ref=? AND p.at>=? ORDER BY p.at DESC, p.target`).all(chatRef, since) as any[])
    .map((r) => ({ id: String(r.id), day: String(r.day).split('#')[0]!, target: r.target as DailyTarget, kind: r.kind as DailyKind, at: Number(r.at), answers: Number(r.answers), correct: Number(r.correct), clicks: Number(r.clicks) }));
  const byKind = new Map<DailyKind, DailyStatKind>();
  const totals = { posts: 0, answers: 0, correct: 0, clicks: 0 };
  for (const p of posts) {
    const k = byKind.get(p.kind) ?? { kind: p.kind, posts: 0, answers: 0, clicks: 0 };
    k.posts++; k.answers += p.answers; k.clicks += p.clicks; byKind.set(p.kind, k);
    totals.posts++; totals.answers += p.answers; totals.correct += p.correct; totals.clicks += p.clicks;
  }
  const kinds = [...byKind.values()].sort((a, b) => (b.answers + b.clicks) / b.posts - (a.answers + a.clicks) / a.posts);
  return { days, posts: posts.slice(0, limit), kinds, totals };
}
