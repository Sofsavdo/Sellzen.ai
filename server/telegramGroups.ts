import type { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { ApiError } from './db';
import { extend } from './payments';
import { tracksOf } from './pricing';
import { TZ_OFFSET_MS, tzDay } from './day';
import { addPack } from './packs';
import { grantPlanDiscount } from './promo';
import { ensureChannelGamesTables, replaceGamesPost } from './channelGamesDaily';
import { CHANNEL_GAMES_TEXT, CHANNEL_RACE_PREFIX, GROUP_INVITE_DATA, RACE_MENU, RACE_PREFIX, RACE_START, allGamesKeyboard, answerRace, ensureRaceTables, gameButtons, kindOfStart, showGameList, startRace } from './groupRace';

const DAY = 86_400_000;
function normalizeChat(v: unknown): string {
  const raw = String(v ?? '').trim().replace(/^https?:\/\/(?:t\.me|telegram\.me)\//i, '');
  return raw.startsWith('-') ? raw : `@${raw.replace(/^@/, '').toLowerCase()}`;
}
const DEFAULT_GROUP = normalizeChat(process.env.TG_GROUP_CHAT_ID ?? '@SellzenAi');
const DEFAULT_CHANNEL = normalizeChat(process.env.TG_REQUIRED_CHANNEL ?? '@Sellzen_AI');
/** Taklif mukofoti pog'onasi: days — jami Starter kunlari (yuqori pog'ona farqni qo'shadi), voiceMin — AI ustoz daqiqalari, discountPct — Premium chegirmasi. */
export interface RewardTier { members: number; days: number; voiceMin: number; discountPct: number }
const DEFAULT_TIERS: RewardTier[] = [{ members: 10, days: 30, voiceMin: 0, discountPct: 0 }, { members: 25, days: 90, voiceMin: 0, discountPct: 0 }, { members: 50, days: 180, voiceMin: 0, discountPct: 0 }, { members: 100, days: 365, voiceMin: 0, discountPct: 0 }];
const int0 = (v: unknown): number => v === undefined || v === null || v === '' ? 0 : Number(v);
function tierOf(x: any): RewardTier | null {
  const t = { members: Number(x?.members), days: int0(x?.days), voiceMin: int0(x?.voiceMin), discountPct: int0(x?.discountPct) };
  if (!Number.isInteger(t.members) || t.members < 1 || t.members > 100_000) return null;
  if (!Number.isInteger(t.days) || t.days < 0 || t.days > 365) return null;
  if (!Number.isInteger(t.voiceMin) || t.voiceMin < 0 || t.voiceMin > 600) return null;
  if (!Number.isInteger(t.discountPct) || t.discountPct < 0 || t.discountPct > 90) return null;
  return t.days || t.voiceMin || t.discountPct ? t : null;
}
/** «30 kun Starter + 20 daqiqa AI ustoz + Premium’ga 20% chegirma» */
export function tierRewardText(t: RewardTier): string {
  return [t.days ? `${t.days} kun Starter` : '', t.voiceMin ? `${t.voiceMin} daqiqa AI ustoz` : '', t.discountPct ? `Premium’ga ${t.discountPct}% chegirma` : ''].filter(Boolean).join(' + ');
}
const DEFAULT_QUIZ = [
  { prompt: 'Choose the correct sentence:', options: ['She go to school every day.', 'She goes to school every day.', 'She going to school every day.', 'She gone to school every day.'], answerIndex: 1, explanation: 'With she/he/it in the Present Simple, add -s to the verb.' },
  { prompt: 'I have lived here ___ 2020.', options: ['since', 'for', 'during', 'from'], answerIndex: 0, explanation: 'Use “since” with a starting point in time.' },
  { prompt: 'What is the past participle of “write”?', options: ['wrote', 'written', 'writes', 'writing'], answerIndex: 1, explanation: 'Write – wrote – written.' },
  { prompt: 'They ___ dinner when I called.', options: ['were having', 'had', 'are having', 'have'], answerIndex: 0, explanation: 'Past Continuous describes the action in progress when another event happened.' },
  { prompt: 'Choose a synonym for “rapid”.', options: ['quick', 'quiet', 'weak', 'late'], answerIndex: 0, explanation: 'Rapid means quick or fast.' },
];
const statusIsMember = (m: any): boolean => ['creator', 'administrator', 'member'].includes(String(m?.status)) || (m?.status === 'restricted' && m?.is_member !== false);

export interface TelegramGroupConfig {
  chatRef: string; channelRef: string; enabled: boolean; deleteService: boolean; requireSubscription: boolean;
  blockLinks: boolean; blockedWords: string[]; rewardEnabled: boolean; holdDays: number; discountDays: number;
  winnersEnabled: boolean; winnersWeekday: number; winnersHour: number;
  tiers: RewardTier[]; quizQuestions: { prompt: string; options: string[]; answerIndex: number; explanation: string }[];
  botGroupAdmin?: boolean; canDeleteMessages?: boolean; canRestrictMembers?: boolean; canInviteUsers?: boolean; botChannelAdmin?: boolean;
}

export function ensureTelegramGroupTables(db: DatabaseSync): void {
  ensureRaceTables(db);
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_groups (
    chat_ref TEXT PRIMARY KEY, channel_ref TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,
    delete_service INTEGER NOT NULL DEFAULT 1, require_subscription INTEGER NOT NULL DEFAULT 1,
    block_links INTEGER NOT NULL DEFAULT 0, blocked_words TEXT NOT NULL DEFAULT '[]',
    reward_enabled INTEGER NOT NULL DEFAULT 1, hold_days INTEGER NOT NULL DEFAULT 1,
    tiers TEXT NOT NULL DEFAULT '[{"members":10,"days":30},{"members":25,"days":90},{"members":50,"days":180},{"members":100,"days":365}]',
    quiz_questions TEXT NOT NULL DEFAULT '[]', updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS telegram_group_invite_links (
    chat_ref TEXT NOT NULL, inviter_tg_id INTEGER NOT NULL, invite_link TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL,
    PRIMARY KEY (chat_ref, inviter_tg_id)
  );
  CREATE TABLE IF NOT EXISTS telegram_group_aliases (chat_ref TEXT NOT NULL, chat_id TEXT NOT NULL, PRIMARY KEY(chat_ref,chat_id));
  CREATE TABLE IF NOT EXISTS telegram_group_members (
    chat_ref TEXT NOT NULL, user_tg_id INTEGER NOT NULL, joined_at INTEGER NOT NULL, left_at INTEGER,
    inviter_tg_id INTEGER, invite_link TEXT, qualified_at INTEGER, PRIMARY KEY (chat_ref, user_tg_id)
  );
  CREATE INDEX IF NOT EXISTS tg_group_referrals ON telegram_group_members(chat_ref, inviter_tg_id, qualified_at);
  CREATE TABLE IF NOT EXISTS telegram_group_rewards (
    chat_ref TEXT NOT NULL, inviter_tg_id INTEGER NOT NULL, members INTEGER NOT NULL, days_total INTEGER NOT NULL,
    at INTEGER NOT NULL, PRIMARY KEY(chat_ref, inviter_tg_id, members)
  );`);
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_group_games (
    id TEXT PRIMARY KEY, chat_ref TEXT NOT NULL, week_key TEXT NOT NULL, message_id INTEGER, prompt TEXT NOT NULL,
    options TEXT NOT NULL, answer_index INTEGER NOT NULL, explanation TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL,
    UNIQUE(chat_ref,week_key)
  );
  CREATE TABLE IF NOT EXISTS telegram_group_game_answers (
    game_id TEXT NOT NULL, user_tg_id INTEGER NOT NULL, display_name TEXT NOT NULL, choice INTEGER NOT NULL, correct INTEGER NOT NULL, answered_at INTEGER NOT NULL,
    PRIMARY KEY(game_id,user_tg_id)
  );`);
  const gcols = (db.prepare('PRAGMA table_info(telegram_groups)').all() as { name: string }[]).map((c) => c.name);
  if (!gcols.includes('discount_days')) db.exec('ALTER TABLE telegram_groups ADD COLUMN discount_days INTEGER NOT NULL DEFAULT 7');
  if (!gcols.includes('winners_enabled')) db.exec('ALTER TABLE telegram_groups ADD COLUMN winners_enabled INTEGER NOT NULL DEFAULT 0');
  if (!gcols.includes('winners_weekday')) db.exec('ALTER TABLE telegram_groups ADD COLUMN winners_weekday INTEGER NOT NULL DEFAULT 0');
  if (!gcols.includes('winners_hour')) db.exec('ALTER TABLE telegram_groups ADD COLUMN winners_hour INTEGER NOT NULL DEFAULT 19');
  if (!gcols.includes('menu_message_id')) db.exec('ALTER TABLE telegram_groups ADD COLUMN menu_message_id INTEGER');
  // 2026-12-16: do'st 24 soatda sanaladi (egasining so'rovi). Eski standart 7 kun bir marta 1 kunga tushiriladi.
  if (!gcols.includes('hold_v2')) { db.exec('ALTER TABLE telegram_groups ADD COLUMN hold_v2 INTEGER NOT NULL DEFAULT 1'); db.exec('UPDATE telegram_groups SET hold_days=1 WHERE hold_days=7'); }
  const mcols = (db.prepare('PRAGMA table_info(telegram_group_members)').all() as { name: string }[]).map((c) => c.name);
  if (!mcols.includes('rejoin')) db.exec('ALTER TABLE telegram_group_members ADD COLUMN rejoin INTEGER NOT NULL DEFAULT 0');
  if (!mcols.includes('user_name')) db.exec('ALTER TABLE telegram_group_members ADD COLUMN user_name TEXT');
  if (!mcols.includes('has_username')) db.exec('ALTER TABLE telegram_group_members ADD COLUMN has_username INTEGER NOT NULL DEFAULT 0');
  if (!mcols.includes('rejected')) db.exec('ALTER TABLE telegram_group_members ADD COLUMN rejected TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_group_seen (chat_ref TEXT NOT NULL, tg_id INTEGER NOT NULL, name TEXT NOT NULL DEFAULT '', last_seen INTEGER NOT NULL, PRIMARY KEY(chat_ref, tg_id));
  CREATE TABLE IF NOT EXISTS telegram_group_bonus (chat_ref TEXT NOT NULL, inviter_tg_id INTEGER NOT NULL, milestone INTEGER NOT NULL, voice_min INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(chat_ref, inviter_tg_id, milestone));`);
  db.exec('CREATE TABLE IF NOT EXISTS telegram_group_announcements (chat_ref TEXT NOT NULL, period_key TEXT NOT NULL, message_id INTEGER, winners INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY(chat_ref, period_key))');
  const rcols = (db.prepare('PRAGMA table_info(telegram_group_rewards)').all() as { name: string }[]).map((c) => c.name);
  if (!rcols.includes('voice_min')) db.exec('ALTER TABLE telegram_group_rewards ADD COLUMN voice_min INTEGER NOT NULL DEFAULT 0');
  if (!rcols.includes('discount_pct')) db.exec('ALTER TABLE telegram_group_rewards ADD COLUMN discount_pct INTEGER NOT NULL DEFAULT 0');
  const quiz = db.prepare('SELECT quiz_questions FROM telegram_groups WHERE chat_ref=?').get(DEFAULT_GROUP) as { quiz_questions?: string } | undefined;
  if (quiz && (!quiz.quiz_questions || quiz.quiz_questions === '[]')) db.prepare('UPDATE telegram_groups SET quiz_questions=? WHERE chat_ref=?').run(JSON.stringify(DEFAULT_QUIZ), DEFAULT_GROUP);
  db.prepare(`INSERT OR IGNORE INTO telegram_groups(chat_ref, channel_ref, updated_at) VALUES (?, ?, ?)`).run(DEFAULT_GROUP, DEFAULT_CHANNEL, Date.now());
}

function rowConfig(r: any): TelegramGroupConfig {
  let words: unknown = [], tiers: unknown = DEFAULT_TIERS, quizQuestions: unknown = DEFAULT_QUIZ;
  try { words = JSON.parse(r.blocked_words); } catch { /* eski/qo'lda buzilgan qiymat */ }
  try { tiers = JSON.parse(r.tiers); } catch { /* eski/qo'lda buzilgan qiymat */ }
  try { quizQuestions = JSON.parse(r.quiz_questions || '[]'); } catch { /* eski/qo'lda buzilgan qiymat */ }
  const cleanTiers = Array.isArray(tiers) ? tiers.map(tierOf).filter((x): x is RewardTier => !!x).sort((a, b) => a.members - b.members) : DEFAULT_TIERS;
  return { chatRef: r.chat_ref, channelRef: r.channel_ref, enabled: !!r.enabled, deleteService: !!r.delete_service, requireSubscription: !!r.require_subscription,
    blockLinks: !!r.block_links, blockedWords: Array.isArray(words) ? words.filter((x): x is string => typeof x === 'string') : [],
    rewardEnabled: !!r.reward_enabled, holdDays: Number(r.hold_days) || 1, discountDays: Number(r.discount_days) || 7, tiers: cleanTiers,
    winnersEnabled: !!r.winners_enabled, winnersWeekday: Number(r.winners_weekday ?? 0), winnersHour: Number(r.winners_hour ?? 19),
    quizQuestions: Array.isArray(quizQuestions) && quizQuestions.length ? quizQuestions.filter((q) => typeof q?.prompt === 'string' && Array.isArray(q?.options) && Number.isInteger(q?.answerIndex)) : DEFAULT_QUIZ };
}

export function listTelegramGroups(db: DatabaseSync) {
  return (db.prepare(`SELECT g.*, (SELECT COUNT(*) FROM telegram_group_members m WHERE m.chat_ref=g.chat_ref AND m.left_at IS NULL) AS members,
    (SELECT COUNT(*) FROM telegram_group_members m WHERE m.chat_ref=g.chat_ref AND m.qualified_at IS NOT NULL) AS qualified
    FROM telegram_groups g ORDER BY g.chat_ref`).all() as any[]).map((r) => ({ ...rowConfig(r), members: r.members, qualified: r.qualified, topInviters: topInviters(db, r.chat_ref) }));
}

export function telegramReferralCampaign(db: DatabaseSync, playerId: number): { qualified: number; holdDays: number; tiers: RewardTier[]; chatRef: string; channelRef: string } | null {
  const player = db.prepare('SELECT tg_id FROM players WHERE id=?').get(playerId) as { tg_id: number | null } | undefined;
  if (!player?.tg_id) return null;
  const raw = db.prepare('SELECT * FROM telegram_groups WHERE enabled=1 AND reward_enabled=1 ORDER BY chat_ref LIMIT 1').get() as any;
  if (!raw) return null;
  const cfg = rowConfig(raw);
  const qualified = Number((db.prepare('SELECT COUNT(*) AS n FROM telegram_group_members WHERE chat_ref=? AND inviter_tg_id=? AND qualified_at IS NOT NULL').get(cfg.chatRef, player.tg_id) as { n: number }).n);
  return { qualified, holdDays: cfg.holdDays, tiers: cfg.tiers, chatRef: cfg.chatRef, channelRef: cfg.channelRef };
}

export function activeTelegramReferralTerms(db: DatabaseSync): { holdDays: number; channelRef: string; tiers: RewardTier[] } | null {
  const raw = db.prepare('SELECT * FROM telegram_groups WHERE enabled=1 AND reward_enabled=1 ORDER BY chat_ref LIMIT 1').get() as any;
  if (!raw) return null;
  const cfg = rowConfig(raw);
  return { holdDays: cfg.holdDays, channelRef: cfg.channelRef, tiers: cfg.tiers };
}

export function updateTelegramGroup(db: DatabaseSync, patch: Record<string, unknown>, now = Date.now()): TelegramGroupConfig {
  const ref = normalizeChat(patch.chatRef ?? DEFAULT_GROUP);
  if (!/^@[A-Za-z][A-Za-z0-9_]{3,31}$/.test(ref) && !/^-100\d{5,20}$/.test(ref)) throw new ApiError(400, 'Guruh username yoki Telegram chat ID noto‘g‘ri');
  const channel = normalizeChat(patch.channelRef ?? DEFAULT_CHANNEL);
  if (!/^@[A-Za-z][A-Za-z0-9_]{3,31}$/.test(channel) && !/^-100\d{5,20}$/.test(channel)) throw new ApiError(400, 'Kanal username yoki Telegram chat ID noto‘g‘ri');
  const old = db.prepare('SELECT * FROM telegram_groups WHERE chat_ref=?').get(ref) as any;
  const asBool = (k: string, fallback: boolean) => patch[k] === undefined ? fallback : patch[k] === true;
  const words = patch.blockedWords === undefined ? rowConfig(old ?? { chat_ref: ref, channel_ref: channel, blocked_words: '[]', tiers: JSON.stringify(DEFAULT_TIERS), quiz_questions: JSON.stringify(DEFAULT_QUIZ) }).blockedWords :
    Array.isArray(patch.blockedWords) ? [...new Set(patch.blockedWords.filter((x): x is string => typeof x === 'string').map((x) => x.normalize('NFKC').trim().slice(0, 60)).filter(Boolean))].slice(0, 300) : null;
  if (!words) throw new ApiError(400, 'Bloklanadigan so‘zlar ro‘yxati noto‘g‘ri');
  const tiers = patch.tiers === undefined ? (old ? rowConfig(old).tiers : DEFAULT_TIERS) : patch.tiers;
  const parsedTiers = Array.isArray(tiers) ? tiers.map(tierOf) : [];
  if (parsedTiers.length < 1 || parsedTiers.length > 12 || parsedTiers.some((x) => !x)) throw new ApiError(400, 'Mukofot pog‘onalari noto‘g‘ri: har pog‘onada do‘stlar soni va kamida bitta sovg‘a bo‘lsin (Starter 0–365 kun, AI ustoz 0–600 daqiqa, Premium chegirma 0–90%)');
  const normalizedTiers = (parsedTiers as RewardTier[]).sort((a, b) => a.members - b.members);
  if (normalizedTiers.some((x, i) => i > 0 && (x.members <= normalizedTiers[i - 1].members || x.days < normalizedTiers[i - 1].days))) throw new ApiError(400, 'Do‘stlar soni har pog‘onada oshsin, Starter kunlari esa kamaymasin');
  const discountDays = patch.discountDays === undefined ? (old?.discount_days ?? 7) : Number(patch.discountDays);
  if (!Number.isInteger(discountDays) || discountDays < 1 || discountDays > 30) throw new ApiError(400, 'Chegirmaning amal qilish muddati 1–30 kun bo‘lsin');
  const winnersWeekday = patch.winnersWeekday === undefined ? (old?.winners_weekday ?? 0) : Number(patch.winnersWeekday);
  const winnersHour = patch.winnersHour === undefined ? (old?.winners_hour ?? 19) : Number(patch.winnersHour);
  if (!Number.isInteger(winnersWeekday) || winnersWeekday < 0 || winnersWeekday > 6 || !Number.isInteger(winnersHour) || winnersHour < 0 || winnersHour > 23) throw new ApiError(400, 'G‘oliblar e’loni kuni yoki soati noto‘g‘ri');
  const questions = patch.quizQuestions === undefined ? (old ? rowConfig(old).quizQuestions : DEFAULT_QUIZ) : patch.quizQuestions;
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > 200 || questions.some((q: any) => typeof q?.prompt !== 'string' || q.prompt.trim().length < 5 || q.prompt.length > 300 || !Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4 || q.options.some((o: unknown) => typeof o !== 'string' || o.length < 1 || o.length > 100) || !Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex >= q.options.length || typeof q.explanation !== 'string' || q.explanation.length > 500)) throw new ApiError(400, 'Quiz savollari noto‘g‘ri');
  db.prepare(`INSERT INTO telegram_groups(chat_ref,channel_ref,enabled,delete_service,require_subscription,block_links,blocked_words,reward_enabled,hold_days,tiers,quiz_questions,discount_days,winners_enabled,winners_weekday,winners_hour,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(chat_ref) DO UPDATE SET channel_ref=excluded.channel_ref,enabled=excluded.enabled,delete_service=excluded.delete_service,
    require_subscription=excluded.require_subscription,block_links=excluded.block_links,blocked_words=excluded.blocked_words,reward_enabled=excluded.reward_enabled,
    hold_days=excluded.hold_days,tiers=excluded.tiers,quiz_questions=excluded.quiz_questions,discount_days=excluded.discount_days,
    winners_enabled=excluded.winners_enabled,winners_weekday=excluded.winners_weekday,winners_hour=excluded.winners_hour,updated_at=excluded.updated_at`).run(ref, channel,
      Number(asBool('enabled', old ? !!old.enabled : true)), Number(asBool('deleteService', old ? !!old.delete_service : true)), Number(asBool('requireSubscription', old ? !!old.require_subscription : true)),
      Number(asBool('blockLinks', old ? !!old.block_links : false)), JSON.stringify(words), Number(asBool('rewardEnabled', old ? !!old.reward_enabled : true)),
      Number.isInteger(patch.holdDays) ? Math.min(30, Math.max(1, patch.holdDays as number)) : (old?.hold_days ?? 7), JSON.stringify(normalizedTiers), JSON.stringify(questions), discountDays,
      Number(asBool('winnersEnabled', old ? !!old.winners_enabled : false)), winnersWeekday, winnersHour, now);
  return rowConfig(db.prepare('SELECT * FROM telegram_groups WHERE chat_ref=?').get(ref));
}

function configForChat(db: DatabaseSync, chat: any): TelegramGroupConfig | null {
  const id = String(chat?.id ?? ''); const username = chat?.username ? normalizeChat(chat.username) : '';
  const r = db.prepare(`SELECT g.* FROM telegram_groups g LEFT JOIN telegram_group_aliases a ON a.chat_ref=g.chat_ref
    WHERE g.chat_ref=? OR g.chat_ref=? OR a.chat_id=? LIMIT 1`).get(id, username, id) as any;
  if (r && id) db.prepare('INSERT OR IGNORE INTO telegram_group_aliases(chat_ref,chat_id) VALUES(?,?)').run(r.chat_ref, id);
  return r ? rowConfig(r) : null;
}

/** Kanal posti: kanal qaysi yoqilgan guruhning majburiy obuna kanali bo'lsa, o'sha sozlama (o'yinlar kanalda ham ishlaydi). */
function configForChannel(db: DatabaseSync, chat: any): TelegramGroupConfig | null {
  const id = String(chat?.id ?? ''); const username = chat?.username ? normalizeChat(chat.username) : '';
  return listTelegramGroups(db).find((g) => g.enabled && (g.channelRef === username || g.channelRef === id)) ?? null;
}
/** Kanalga o'yinlar posti (barcha o'yin tugmalari bilan). Bot kanalda xabar yozish va tahrirlash huquqiga ega bo'lishi kerak. */
export async function postChannelGames(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>): Promise<{ channelRef: string; messageId: number }> {
  const cfg = listTelegramGroups(db).find((g) => g.enabled);
  if (!cfg) throw new ApiError(404, 'Yoqilgan guruh sozlamasi yo‘q');
  const sent = await api('sendMessage', { chat_id: cfg.channelRef, text: CHANNEL_GAMES_TEXT, reply_markup: allGamesKeyboard() }) as { message_id?: number };
  const messageId = Number(sent?.message_id ?? 0);
  ensureChannelGamesTables(db);
  await replaceGamesPost(db, api, cfg.channelRef, messageId).catch((e) => console.warn('[channel-games] eski postlar:', (e as Error).message));
  return { channelRef: cfg.channelRef, messageId };
}

const memberCache = new Map<string, { ok: boolean; at: number }>();
async function isChannelMember(api: (method: string, body: Record<string, unknown>) => Promise<any>, channel: string, tgId: number, now: number, fresh = false): Promise<boolean> {
  const key = `${channel}:${tgId}`, hit = memberCache.get(key);
  if (!fresh && hit && now - hit.at < 45_000) return hit.ok;
  try { const ok = statusIsMember(await api('getChatMember', { chat_id: channel, user_id: tgId })); memberCache.set(key, { ok, at: now }); return ok; }
  catch { return false; } // Majburiy obuna shartida Telegram tekshiruvi ishlamasa, ruxsat bermaymiz.
}

function aliveStatus(m: any): boolean { return statusIsMember(m); }
/** Faqat bitta a'zoga ko'rinadigan xabar (Bot API 10.3+). Natija: yetdi, oluvchi guruhda emas, boshqa xato. */
async function ephemeralResult(api: (method: string, body: Record<string, unknown>) => Promise<any>, chatId: number | string, userId: number, text: string, keyboard?: unknown, role = 'member'): Promise<'ok' | 'not_member' | 'error'> {
  try { await api('sendMessage', { chat_id: chatId, text, ephemeral_message_parameters: { receiver_user_id: userId }, ...(keyboard ? { reply_markup: keyboard } : {}) }); return 'ok'; }
  catch (e) {
    const msg = (e as Error).message;
    const notMember = /USER_NOT_PARTICIPANT|RECEIVER_ID_INVALID|user not found|not a member/i.test(msg);
    console.warn('[telegram-group] private-in-group message failed (%s%s):', role, notMember ? ', not in group' : '', msg);
    return notMember ? 'not_member' : 'error';
  }
}
async function ephemeral(api: (method: string, body: Record<string, unknown>) => Promise<any>, chatId: number | string, userId: number, text: string, keyboard?: unknown, role?: string): Promise<boolean> {
  return (await ephemeralResult(api, chatId, userId, text, keyboard, role)) === 'ok';
}

/** Yetkazilmagan eslatma necha kun saqlanadi va bir odamga nechtasi to'planadi. */
export const PENDING_NOTE_DAYS = 14;
const PENDING_NOTE_MAX = 5;
function ensurePendingTable(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_group_pending_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_ref TEXT NOT NULL, tg_id INTEGER NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS tg_pending_notes_user ON telegram_group_pending_notes(chat_ref, tg_id)`);
}
/**
 * Taklif qilgan odamga guruh ichidagi eslatma. U guruhda bo'lmasa (masalan havolani botdan yoki saytdan olgan),
 * Telegram xabarni yetkazmaydi — shuning uchun eslatma saqlanadi va u guruhga kirganda, yozganda yoki tugma bosganda chiqadi.
 * Bot shaxsiyga yozmaydi (egasining qoidasi, 2026-12-16).
 */
async function noteInviter(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, chatRef: string, chatId: number | string, tgId: number, text: string, now = Date.now()): Promise<'ok' | 'held'> {
  const r = await ephemeralResult(api, chatId, tgId, text, undefined, 'inviter');
  if (r === 'ok') return 'ok';
  ensurePendingTable(db);
  db.prepare('INSERT INTO telegram_group_pending_notes(chat_ref,tg_id,text,created_at) VALUES(?,?,?,?)').run(chatRef, tgId, text, now);
  db.prepare(`DELETE FROM telegram_group_pending_notes WHERE chat_ref=? AND tg_id=? AND id NOT IN (
    SELECT id FROM telegram_group_pending_notes WHERE chat_ref=? AND tg_id=? ORDER BY id DESC LIMIT ?)`).run(chatRef, tgId, chatRef, tgId, PENDING_NOTE_MAX);
  console.log('[telegram-group] inviter note held until they show up in the group (%s)', r === 'not_member' ? 'not in group' : 'error');
  return 'held';
}
const pendingCheckedAt = new Map<string, number>();
/** Saqlangan eslatmalarni (bo'lsa) shu odamga guruh ichida, faqat o'ziga ko'rinadigan qilib chiqaradi. */
export async function deliverPendingNotes(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, chatRef: string, chatId: number | string, tgId: number, now = Date.now(), force = false): Promise<number> {
  const key = `${chatRef}:${tgId}`;
  if (!force && now - (pendingCheckedAt.get(key) ?? 0) < 60_000) return 0;
  pendingCheckedAt.set(key, now);
  if (pendingCheckedAt.size > 20000) pendingCheckedAt.clear();
  ensurePendingTable(db);
  db.prepare('DELETE FROM telegram_group_pending_notes WHERE created_at<?').run(now - PENDING_NOTE_DAYS * DAY);
  const rows = db.prepare('SELECT id, text FROM telegram_group_pending_notes WHERE chat_ref=? AND tg_id=? ORDER BY id').all(chatRef, tgId) as { id: number; text: string }[];
  if (!rows.length) return 0;
  let text = ['📬 Siz guruhda bo‘lmaganingizda:', ...rows.map((r) => r.text)].join('\n\n');
  if (text.length > 3900) text = `${text.slice(0, 3899)}…`;
  if ((await ephemeralResult(api, chatId, tgId, text, undefined, 'held notes')) !== 'ok') return 0;
  db.prepare(`DELETE FROM telegram_group_pending_notes WHERE id IN (${rows.map(() => '?').join(',')})`).run(...rows.map((r) => r.id));
  console.log('[telegram-group] held inviter notes delivered in group (%d)', rows.length);
  return rows.length;
}

const escHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const TEMP_MESSAGE_MS = 20_000;
const PROMPT_GAP_MS = 60_000;
const lastPrompt = new Map<string, number>();
function ensureTempTable(db: DatabaseSync): void {
  db.exec('CREATE TABLE IF NOT EXISTS telegram_group_temp_messages (chat_id TEXT NOT NULL, message_id INTEGER NOT NULL, delete_at INTEGER NOT NULL, PRIMARY KEY(chat_id, message_id))');
}
/** Vaqtinchalik (o'zi o'chadigan) guruh xabarlarini o'chiradi: server qayta ishga tushsa ham qolib ketmasin. */
export async function sweepTempMessages(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, now = Date.now()): Promise<number> {
  ensureTempTable(db);
  const due = db.prepare('SELECT chat_id, message_id FROM telegram_group_temp_messages WHERE delete_at<=? ORDER BY delete_at LIMIT 30').all(now) as { chat_id: string; message_id: number }[];
  for (const r of due) {
    db.prepare('DELETE FROM telegram_group_temp_messages WHERE chat_id=? AND message_id=?').run(r.chat_id, r.message_id);
    await api('deleteMessage', { chat_id: r.chat_id, message_id: r.message_id }).catch(() => undefined);
  }
  return due.length;
}
/**
 * A'zoga eslatma: avval faqat unga ko'rinadigan xabar; Telegram uni yetkazmasa — guruhda ismi bilan qisqa xabar,
 * u 20 soniyadan keyin o'chadi. Bir odamga daqiqasiga bittadan ko'p eslatma yuborilmaydi (guruh to'lib ketmasin).
 */
async function notifyMember(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, chatId: number | string, user: { id: number; first_name?: string; username?: string }, text: string, keyboard?: unknown, now = Date.now(), opts: { kind?: string; fallbackText?: string; fallbackKeyboard?: unknown } = {}): Promise<'ephemeral' | 'temp' | 'skipped' | 'failed'> {
  const key = `${chatId}:${user.id}:${opts.kind ?? 'prompt'}`;
  if (now - (lastPrompt.get(key) ?? 0) < PROMPT_GAP_MS) return 'skipped';
  lastPrompt.set(key, now);
  if (lastPrompt.size > 5000) for (const [k, at] of lastPrompt) if (now - at > PROMPT_GAP_MS) lastPrompt.delete(k);
  if (await ephemeral(api, Number(chatId), user.id, text, keyboard, `notice:${opts.kind ?? 'prompt'}`)) return 'ephemeral';
  // Shaxsiy ma'lumot (natija, havola) guruhga chiqmasin: zaxira matn berilgan bo'lsa, guruhda o'sha yoziladi
  if (opts.fallbackText !== undefined) { text = opts.fallbackText; keyboard = opts.fallbackKeyboard; }
  const name = escHtml(String(user.first_name || (user.username ? `@${user.username}` : 'Do‘stim')).slice(0, 40));
  const body = (mention: boolean) => ({ chat_id: chatId, parse_mode: 'HTML', disable_notification: true, link_preview_options: { is_disabled: true },
    text: `${mention ? `<a href="tg://user?id=${user.id}">${name}</a>` : name}, ${escHtml(text)}`, ...(keyboard ? { reply_markup: keyboard } : {}) });
  let sent: { message_id?: number } | null = null;
  try { sent = await api('sendMessage', body(true)); }
  catch { sent = await api('sendMessage', body(false)).catch((e) => { console.warn('[telegram-group] temp message failed:', (e as Error).message); return null; }); }
  if (!sent?.message_id) return 'failed';
  ensureTempTable(db);
  db.prepare('INSERT OR IGNORE INTO telegram_group_temp_messages(chat_id,message_id,delete_at) VALUES(?,?,?)').run(String(chatId), sent.message_id, now + TEMP_MESSAGE_MS);
  const t = setTimeout(() => { void sweepTempMessages(db, api).catch(() => undefined); }, TEMP_MESSAGE_MS + 500); t.unref?.();
  return 'temp';
}

/** Guruhning standart ruxsatlari (a'zodan cheklovni olganda guruh sozlamasidan ortiq huquq bermaslik uchun). */
const defaultPermsCache = new Map<string, { perms: Record<string, boolean>; at: number }>();
async function groupDefaultPermissions(api: (method: string, body: Record<string, unknown>) => Promise<any>, chatId: number | string, now = Date.now()): Promise<Record<string, boolean>> {
  const hit = defaultPermsCache.get(String(chatId));
  if (hit && now - hit.at < 10 * 60_000) return hit.perms;
  try {
    const chat = await api('getChat', { chat_id: chatId }) as { permissions?: Record<string, boolean> };
    const perms = chat?.permissions && typeof chat.permissions === 'object' ? chat.permissions : MEMBER_PERMISSIONS;
    defaultPermsCache.set(String(chatId), { perms, at: now }); return perms;
  } catch { return MEMBER_PERMISSIONS; }
}
/** A'zo bot tomonidan yozishdan cheklangan bo'lsa — cheklovni olib, guruhning oddiy ruxsatlarini qaytaradi. */
async function liftMute(api: (method: string, body: Record<string, unknown>) => Promise<any>, chatId: number | string, userId: number): Promise<boolean> {
  const m = await api('getChatMember', { chat_id: chatId, user_id: userId }).catch(() => null) as any;
  if (m?.status !== 'restricted' || m?.can_send_messages !== false || Number(m?.until_date ?? 0) > 0) return false;
  await api('restrictChatMember', { chat_id: chatId, user_id: userId, permissions: await groupDefaultPermissions(api, chatId) }).catch((e) => console.warn('[telegram-group] unmute failed:', (e as Error).message));
  return true;
}
function groupChatId(db: DatabaseSync, chatRef: string): string {
  const alias = db.prepare('SELECT chat_id FROM telegram_group_aliases WHERE chat_ref=? LIMIT 1').get(chatRef) as { chat_id: string } | undefined;
  return alias?.chat_id ?? chatRef;
}
/**
 * Bir martalik: avvalgi versiya kanalga obuna bo'lmagan yangi a'zolarni kirishi bilan yozishdan cheklab qo'yardi.
 * Endi cheklanmaydi (obunasiz yozsa — xabari o'chiriladi va eslatiladi), shuning uchun o'sha cheklovlar olib tashlanadi.
 */
export async function liftLegacyMutes(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, now = Date.now(), pauseMs = 60): Promise<number> {
  db.exec('CREATE TABLE IF NOT EXISTS telegram_group_flags (k TEXT PRIMARY KEY, at INTEGER NOT NULL)');
  if (db.prepare("SELECT 1 FROM telegram_group_flags WHERE k='legacy_mutes_lifted'").get()) return 0;
  let lifted = 0;
  for (const g of db.prepare('SELECT chat_ref, channel_ref FROM telegram_groups WHERE enabled=1').all() as { chat_ref: string; channel_ref: string }[]) {
    const chatId = groupChatId(db, g.chat_ref);
    const members = db.prepare('SELECT user_tg_id FROM telegram_group_members WHERE chat_ref=? AND left_at IS NULL AND joined_at>=? ORDER BY joined_at DESC LIMIT 2000').all(g.chat_ref, now - 120 * DAY) as { user_tg_id: number }[];
    for (const m of members) {
      // Kanalga obuna bo'lganlarni bot o'zi ochib qo'yardi; obunali, lekin cheklangan a'zo — admin qo'lda cheklagan bo'lishi mumkin, tegmaymiz.
      // Obunasizlar ochilsa ham, yozganda xabari o'chadi va obuna eslatmasi chiqadi.
      if (await isChannelMember(api, g.channel_ref, m.user_tg_id, now, true)) continue;
      if (await liftMute(api, chatId, m.user_tg_id)) lifted++;
      if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
    }
  }
  db.prepare("INSERT OR IGNORE INTO telegram_group_flags(k,at) VALUES('legacy_mutes_lifted',?)").run(now);
  return lifted;
}

function normText(s: string): string { return s.normalize('NFKC').toLocaleLowerCase('uz').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/ё/g, 'е').replace(/\s+/g, ' '); }
function containsBlocked(text: string, words: string[]): boolean {
  const normalized = ` ${normText(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  return words.some((w) => { const term = normText(w).replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); return !!term && normalized.includes(` ${term} `); });
}
function hasLink(text: string, message?: any): boolean {
  if (/(?:https?:\/\/|t\.me\/|telegram\.me\/|www\.)/i.test(text)) return true;
  const entities = [...(Array.isArray(message?.entities) ? message.entities : []), ...(Array.isArray(message?.caption_entities) ? message.caption_entities : [])];
  return entities.some((entity: any) => entity?.type === 'url' || entity?.type === 'text_link' || !!entity?.url);
}

const CHECK_PREFIX = 'gsub:';
/** Guruh tugmalari: buyruq yozish shart emas — bosgan odamga natija/havola faqat o'ziga ko'rinadi. */
const INVITE_PREFIX = GROUP_INVITE_DATA;
const STATS_PREFIX = 'gst:';
export function groupMenuKeyboard() {
  return { inline_keyboard: [[{ text: '🎁 Do‘stni taklif qilish', callback_data: INVITE_PREFIX }], [{ text: '📊 Mening natijam', callback_data: STATS_PREFIX }], ...gameButtons()] };
}
const QUIZ_PREFIX = 'qz:';
const MEMBER_PERMISSIONS = { can_send_messages: true, can_send_audios: true, can_send_documents: true, can_send_photos: true, can_send_videos: true, can_send_video_notes: true, can_send_voice_notes: true, can_send_polls: true, can_send_other_messages: true, can_add_web_page_previews: true };

export async function verifyGroupSubscription(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, tgId: number): Promise<boolean> {
  const rows = db.prepare(`SELECT g.* FROM telegram_groups g JOIN telegram_group_members m ON m.chat_ref=g.chat_ref
    WHERE g.enabled=1 AND g.require_subscription=1 AND m.user_tg_id=? AND m.left_at IS NULL`).all(tgId) as any[];
  let verified = false;
  for (const raw of rows) {
    const cfg = rowConfig(raw); if (!(await isChannelMember(api, cfg.channelRef, tgId, Date.now(), true))) continue;
    await liftMute(api, groupChatId(db, cfg.chatRef), tgId);
    verified = true;
  }
  return verified;
}

/** Guruh o'yinlari (Tez tarjima, quiz va boshqalar) majburiy obunadan keyin o'ynaladi (egasi, 2026-12-15). */
export const GAME_SUB_TEXT = 'O‘ynash uchun avval kanalga obuna bo‘ling. Obuna tugmasini sizga yubordim.';
async function gameAllowed(db: DatabaseSync, api: TgApi, cfg: TelegramGroupConfig, chatId: number, user: { id: number; first_name?: string; username?: string }): Promise<boolean> {
  if (!cfg.requireSubscription || !cfg.channelRef) return true;
  if (await isChannelMember(api, cfg.channelRef, Number(user.id), Date.now())) return true;
  await notifyMember(db, api, chatId, user, `o‘yin o‘ynash uchun ${cfg.channelRef} kanaliga obuna bo‘ling, keyin «Tekshirish» tugmasini bosing.`, subscribeKeyboard(cfg, chatId), Date.now(), { kind: 'game' }).catch(() => undefined);
  return false;
}

const QUIZ_OPEN_MS = 7 * DAY;      // yangisi boshlanguncha yoki 7 kun ochiq turadi
const QUIZ_GAP_MS = 2 * 60_000;    // ketma-ket bosib yuborilsa guruh to'lib ketmasin
const QUIZ_NEXT = 'qzn:';
const QUIZ_TITLE = '🏆 Sellzen til bellashuvi';

function quizMarkup(id: string, options: string[]) {
  return { inline_keyboard: [...options.map((o, i) => [{ text: `${String.fromCharCode(65 + i)}. ${o}`, callback_data: `${QUIZ_PREFIX}${id}:${i}` }]), [{ text: '⏭ Keyingi savol (admin)', callback_data: QUIZ_NEXT }]] };
}

/** Guruhda quiz boshlaydi (admin paneldagi tugma, guruhdagi «Keyingi savol» tugmasi yoki /quiz). Savollar bankidan navbat bilan olinadi. */
export async function startGroupQuiz(db: DatabaseSync, api: TgApi, chatRef?: string, now = Date.now()): Promise<{ id: string; prompt: string; number: number; total: number }> {
  const raw = (chatRef ? db.prepare('SELECT * FROM telegram_groups WHERE chat_ref=?').get(chatRef) : db.prepare('SELECT * FROM telegram_groups WHERE enabled=1 ORDER BY chat_ref LIMIT 1').get()) as any;
  if (!raw) throw new ApiError(404, 'Guruh sozlanmagan');
  const cfg = rowConfig(raw);
  const last = db.prepare('SELECT created_at FROM telegram_group_games WHERE chat_ref=? ORDER BY created_at DESC LIMIT 1').get(cfg.chatRef) as { created_at: number } | undefined;
  if (last && now - Number(last.created_at) < QUIZ_GAP_MS) throw new ApiError(429, 'Oldingi savol hozirgina yuborildi. 2 daqiqadan keyin keyingisini boshlang.');
  const quiz = cfg.quizQuestions;
  if (!quiz.length) throw new ApiError(400, 'Savollar banki bo‘sh');
  const asked = Number((db.prepare('SELECT COUNT(*) AS n FROM telegram_group_games WHERE chat_ref=?').get(cfg.chatRef) as { n: number }).n);
  const question = quiz[asked % quiz.length]!;
  const id = randomBytes(4).toString('hex');
  db.prepare('UPDATE telegram_group_games SET active=0 WHERE chat_ref=?').run(cfg.chatRef);
  db.prepare('INSERT INTO telegram_group_games(id,chat_ref,week_key,prompt,options,answer_index,explanation,active,created_at) VALUES(?,?,?,?,?,?,?,1,?)')
    .run(id, cfg.chatRef, `q:${id}`, question.prompt, JSON.stringify(question.options), question.answerIndex, question.explanation, now);
  try {
    const sent = await api('sendMessage', { chat_id: cfg.chatRef, text: `${QUIZ_TITLE}\n\n${question.prompt}\n\nJavobni tanlang — natija va reyting shu xabarda yangilanadi. Har bir ishtirokchi bir marta javob bera oladi.`, reply_markup: quizMarkup(id, question.options) }) as { message_id: number };
    db.prepare('UPDATE telegram_group_games SET message_id=? WHERE id=?').run(sent.message_id, id);
  } catch (e) { db.prepare('DELETE FROM telegram_group_games WHERE id=?').run(id); throw e; }
  // Oldingi quiz xabarlari o'chiriladi: guruhda faqat hozirgi savol qoladi
  for (const g of db.prepare('SELECT id, message_id, created_at FROM telegram_group_games WHERE chat_ref=? AND id<>? AND message_id IS NOT NULL ORDER BY created_at DESC LIMIT 20').all(cfg.chatRef, id) as { id: string; message_id: number; created_at: number }[]) {
    db.prepare('UPDATE telegram_group_games SET message_id=NULL WHERE id=?').run(g.id);
    if (now - Number(g.created_at) < 47 * 3_600_000) await api('deleteMessage', { chat_id: cfg.chatRef, message_id: g.message_id }).catch(() => undefined);
  }
  return { id, prompt: question.prompt, number: (asked % quiz.length) + 1, total: quiz.length };
}

async function startQuizFromGroup(db: DatabaseSync, api: TgApi, cfg: TelegramGroupConfig, chatId: number, userId: number): Promise<string> {
  if (!(await isGroupAdmin(api, chatId, userId))) return 'Keyingi savolni guruh admini boshlaydi.';
  try { await startGroupQuiz(db, api, cfg.chatRef); return 'Yangi savol yuborildi.'; }
  catch (e) { return (e as Error).message.slice(0, 180); }
}

async function answerQuiz(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, q: any): Promise<boolean> {
  const m = q.message, chatId = m?.chat?.id, match = String(q.data ?? '').match(/^qz:([a-f0-9]{8}):(\d)$/);
  if (!match || !chatId || !q.from?.id) { await api('answerCallbackQuery', { callback_query_id: q.id, text: 'Quiz topilmadi.' }); return true; }
  const row = db.prepare('SELECT * FROM telegram_group_games WHERE id=? AND active=1').get(match[1]) as any;
  if (!row || Date.now() - Number(row.created_at) > QUIZ_OPEN_MS || String(row.message_id) !== String(m.message_id)) { await api('answerCallbackQuery', { callback_query_id: q.id, text: 'Bu quiz yopilgan.' }); return true; }
  const choice = Number(match[2]), options = JSON.parse(row.options) as string[];
  if (!Number.isInteger(choice) || choice < 0 || choice >= options.length) { await api('answerCallbackQuery', { callback_query_id: q.id, text: 'Javob noto‘g‘ri.' }); return true; }
  const name = String(q.from.username ? `@${q.from.username}` : q.from.first_name || 'O‘quvchi').replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 32);
  const correct = choice === Number(row.answer_index) ? 1 : 0;
  const result = db.prepare('INSERT OR IGNORE INTO telegram_group_game_answers(game_id,user_tg_id,display_name,choice,correct,answered_at) VALUES(?,?,?,?,?,?)').run(row.id, q.from.id, name, choice, correct, Date.now());
  if (!Number(result.changes)) { await api('answerCallbackQuery', { callback_query_id: q.id, text: 'Javobingiz avval saqlangan.' }); return true; }
  await api('answerCallbackQuery', { callback_query_id: q.id, text: correct ? 'To‘g‘ri! Ballingiz yozildi.' : 'Javob yozildi. Keyingi savolda omad!' });
  await ephemeral(api, chatId, Number(q.from.id), correct ? `To‘g‘ri javob! ${row.explanation}` : `To‘g‘ri javob: ${options[row.answer_index]}. ${row.explanation}`);
  const stats = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(correct),0) AS correct FROM telegram_group_game_answers WHERE game_id=?').get(row.id) as { n: number; correct: number };
  const top = db.prepare('SELECT display_name FROM telegram_group_game_answers WHERE game_id=? AND correct=1 ORDER BY answered_at LIMIT 5').all(row.id) as { display_name: string }[];
  const board = top.length ? top.map((x, i) => `${i + 1}. ${x.display_name}`).join('\n') : 'Hozircha to‘g‘ri javob yo‘q.';
  const text = `${QUIZ_TITLE}\n\n${row.prompt}\n\n✅ To‘g‘ri javoblar: ${stats.correct} · Ishtirokchilar: ${stats.n}\n\nReyting:\n${board}`;
  await api('editMessageText', { chat_id: chatId, message_id: m.message_id, text, reply_markup: quizMarkup(row.id, options) }).catch(() => undefined);
  return true;
}
export async function handleTelegramGroupUpdate(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, update: any, botUsername?: string | null): Promise<boolean> {
  void sweepTempMessages(db, api).catch(() => undefined);
  markSeen(db, update);
  await deliverPendingForActor(db, api, update).catch(() => undefined);
  if (update?.callback_query?.data === QUIZ_NEXT) {
    const q = update.callback_query, cfg = configForChat(db, q.message?.chat);
    const text = cfg && q.message?.chat?.id ? await startQuizFromGroup(db, api, cfg, Number(q.message.chat.id), Number(q.from.id)) : 'Guruh aniqlanmadi.';
    await api('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: text !== 'Yangi savol yuborildi.' }).catch(() => undefined);
    return true;
  }
  if (update?.callback_query?.data?.startsWith(QUIZ_PREFIX)) {
    const q = update.callback_query, cfg = configForChat(db, q.message?.chat);
    if (cfg?.enabled && q.message?.chat?.id && q.from?.id && !(await gameAllowed(db, api, cfg, Number(q.message.chat.id), q.from))) {
      await api('answerCallbackQuery', { callback_query_id: q.id, text: GAME_SUB_TEXT, show_alert: true }).catch(() => undefined);
      return true;
    }
    return answerQuiz(db, api, q);
  }
  if (update?.callback_query?.data === RACE_MENU) {
    const q = update.callback_query;
    if (q.message?.chat?.id && q.message?.message_id) await showGameList(api, q.message.chat.id, q.message.message_id);
    await api('answerCallbackQuery', { callback_query_id: q.id, text: 'O‘yinni tanlang.' }).catch(() => undefined);
    return true;
  }
  if ((update?.callback_query?.data?.startsWith(RACE_START) || update?.callback_query?.data?.startsWith(RACE_PREFIX)) && update.callback_query.message?.chat?.type === 'channel') {
    // Kanal posti tagidagi o'yin: faqat kanal obunachilari o'ynaydi, o'yin shu postning o'zida boradi
    const q = update.callback_query, cfg = configForChannel(db, q.message.chat);
    const ack = (text: string, alert = false) => api('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: alert }).catch(() => undefined);
    if (!cfg || !q.from?.id || !q.message?.message_id) { await ack('Bu kanalda o‘yin yoqilmagan.'); return true; }
    const chatId = Number(q.message.chat.id), userId = Number(q.from.id), chatRef = `${CHANNEL_RACE_PREFIX}${cfg.channelRef}`;
    const admin = await isGroupAdmin(api, chatId, userId);
    if (!admin && !(await isChannelMember(api, cfg.channelRef, userId, Date.now()))) { await ack(`O‘ynash uchun avval ${cfg.channelRef} kanaliga obuna bo‘ling.`, true); return true; }
    if (String(q.data).startsWith(RACE_START)) {
      const kind = kindOfStart(String(q.data));
      if (!kind) { await ack('Bu o‘yin topilmadi.'); return true; }
      try { await startRace(db, api, chatRef, chatId, admin, Date.now(), kind, { editMessageId: Number(q.message.message_id) }); await ack('O‘yin boshlandi! Tezroq javob bering.'); }
      catch (e) { await ack((e as Error).message.slice(0, 190), true); }
      return true;
    }
    const r = await answerRace(db, api, q, async () => true);
    await ack(r.text, !!r.alert);
    return true;
  }
  if (update?.callback_query?.data?.startsWith(RACE_START) || update?.callback_query?.data?.startsWith(RACE_PREFIX)) {
    const q = update.callback_query, cfg = configForChat(db, q.message?.chat);
    if (!cfg || !cfg.enabled || !q.message?.chat?.id || !q.from?.id) { await api('answerCallbackQuery', { callback_query_id: q.id, text: 'O‘yin faqat guruhda o‘ynaladi.' }).catch(() => undefined); return true; }
    const chatId = Number(q.message.chat.id), userId = Number(q.from.id);
    const kind = kindOfStart(String(q.data));
    if (String(q.data).startsWith(RACE_START)) {
      if (!kind) { await api('answerCallbackQuery', { callback_query_id: q.id, text: 'Bu o‘yin topilmadi.' }).catch(() => undefined); return true; }
      let answer: { text: string; show_alert?: boolean } = { text: 'O‘yin boshlandi! Tezroq javob bering.' };
      const admin = await isGroupAdmin(api, chatId, userId);
      if (!admin && !(await gameAllowed(db, api, cfg, chatId, q.from))) { await api('answerCallbackQuery', { callback_query_id: q.id, text: GAME_SUB_TEXT, show_alert: true }).catch(() => undefined); return true; }
      try { await startRace(db, api, cfg.chatRef, chatId, admin, Date.now(), kind); }
      catch (e) { answer = { text: (e as Error).message.slice(0, 190), show_alert: true }; }
      await api('answerCallbackQuery', { callback_query_id: q.id, ...answer }).catch(() => undefined);
      return true;
    }
    const r = await answerRace(db, api, q, () => gameAllowed(db, api, cfg, chatId, q.from));
    await api('answerCallbackQuery', { callback_query_id: q.id, text: r.text, show_alert: !!r.alert }).catch(() => undefined);
    return true;
  }
  if (update?.callback_query?.data?.startsWith(CHECK_PREFIX)) {
    const q = update.callback_query, chatId = q.message?.chat?.id;
    const cfg = configForChat(db, q.message?.chat);
    if (!cfg || String(chatId) !== q.data.slice(CHECK_PREFIX.length)) { await api('answerCallbackQuery', { callback_query_id: q.id, text: 'Guruh aniqlanmadi.' }); return true; }
    const ok = await isChannelMember(api, cfg.channelRef, q.from.id, Date.now(), true);
    if (!ok) { await api('answerCallbackQuery', { callback_query_id: q.id, text: `Avval ${cfg.channelRef} kanaliga obuna bo‘ling, keyin «Tekshirish»ni bosing.`, show_alert: true }); return true; }
    await liftMute(api, chatId, q.from.id);
    await api('answerCallbackQuery', { callback_query_id: q.id, text: 'Obuna tasdiqlandi. Endi guruhda yozishingiz va o‘yin o‘ynashingiz mumkin.' });
    if (cfg.rewardEnabled) await ephemeral(api, Number(chatId), Number(q.from.id), 'Obuna tasdiqlandi, endi guruhda yozishingiz mumkin. Do‘stlaringizni taklif qilib sovg‘a oling — pastdagi tugmani bosing.', groupMenuKeyboard());
    // Guruhdagi vaqtinchalik eslatma bo'lsa — darhol o'chiramiz (shaxsiy xabarlar Telegram'da o'zi yo'qoladi).
    if (q.message?.message_id && q.message?.from?.is_bot && !q.message?.receiver_user) {
      db.prepare('DELETE FROM telegram_group_temp_messages WHERE chat_id=? AND message_id=?').run(String(chatId), q.message.message_id);
      await api('deleteMessage', { chat_id: chatId, message_id: q.message.message_id }).catch(() => undefined);
    }
    return true;
  }
  const cbData = String(update?.callback_query?.data ?? '');
  if (cbData.startsWith(INVITE_PREFIX) || cbData.startsWith(STATS_PREFIX)) return answerMenuButton(db, api, update.callback_query, botUsername);
  const u = update as { message?: any; edited_message?: any; chat_member?: any; my_chat_member?: any };
  const memberUpdate = u.chat_member;
  if (memberUpdate) {
    const cfg = configForChat(db, memberUpdate.chat);
    if (cfg) {
      if (!cfg.enabled) return false;
      const user = memberUpdate.new_chat_member?.user, userId = Number(user?.id);
      if (userId && user?.is_bot !== true) {
        const now = Date.now(), was = aliveStatus(memberUpdate.old_chat_member), active = aliveStatus(memberUpdate.new_chat_member);
        if (!was && active) {
          const invite = String(memberUpdate.invite_link?.invite_link ?? '');
          const owner = invite ? db.prepare('SELECT inviter_tg_id FROM telegram_group_invite_links WHERE chat_ref=? AND invite_link=?').get(cfg.chatRef, invite) as { inviter_tg_id: number } | undefined : undefined;
          const siteReferrer = db.prepare(`SELECT host.tg_id AS inviter_tg_id FROM players invited JOIN players host ON host.id=invited.referred_by
            WHERE invited.tg_id=? AND host.tg_id IS NOT NULL`).get(userId) as { inviter_tg_id: number } | undefined;
          // Guruhga to'g'ridan-to'g'ri qo'shgan odam ham sanaladi (kirgan o'zi bo'lmasa va bot bo'lmasa)
          const adder = memberUpdate.from && !memberUpdate.from.is_bot && Number(memberUpdate.from.id) !== userId ? Number(memberUpdate.from.id) : null;
          const inviterTgId = owner?.inviter_tg_id ?? adder ?? siteReferrer?.inviter_tg_id ?? null;
          // Avval ham guruhda bo'lgan (chiqib qayta kirgan) a'zo taklif sifatida sanalmaydi
          const userName = [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim().slice(0, 60);
          const known = !!db.prepare('SELECT 1 FROM telegram_group_members WHERE chat_ref=? AND user_tg_id=?').get(cfg.chatRef, userId);
          db.prepare(`INSERT INTO telegram_group_members(chat_ref,user_tg_id,joined_at,left_at,inviter_tg_id,invite_link,qualified_at,rejoin,user_name,has_username)
            VALUES(?,?,?,NULL,?,?,NULL,0,?,?) ON CONFLICT(chat_ref,user_tg_id) DO UPDATE SET joined_at=excluded.joined_at,left_at=NULL,rejoin=1,
            inviter_tg_id=COALESCE(telegram_group_members.inviter_tg_id,excluded.inviter_tg_id),
            invite_link=COALESCE(telegram_group_members.invite_link,excluded.invite_link),
            user_name=excluded.user_name,has_username=excluded.has_username`)
            .run(cfg.chatRef, userId, now, inviterTgId === userId ? null : inviterTgId, invite || null, userName, user?.username ? 1 : 0);
          // Taklif qilganga darhol, guruh ichida faqat o'ziga ko'rinadigan eslatma (bot shaxsiyga yozmaydi)
          let note = 'none';
          if (cfg.rewardEnabled && inviterTgId && inviterTgId !== userId) {
            note = await noteInviter(db, api, cfg.chatRef, memberUpdate.chat.id, inviterTgId, joinNoteText(db, cfg, inviterTgId, userName || 'Do‘stingiz', known), now);
          }
          // Taklif qilgan qanday aniqlandi va eslatma nima bo'ldi (ID'larsiz): sinovda qayerda uzilganini ko'rish uchun
          const via = owner ? 'personal-link' : adder ? 'added-by' : siteReferrer ? 'site-referrer' : invite ? 'other-link' : 'none';
          console.log('[telegram-group] join: inviter via=%s rejoin=%s reward=%s inviter-note=%s', via, known ? 'yes' : 'no', cfg.rewardEnabled ? 'on' : 'off', note);
          // Kirgan odamning o'zi ham kimnidir avval taklif qilgan bo'lishi mumkin: saqlangan eslatmalari endi chiqadi
          await deliverPendingNotes(db, api, cfg.chatRef, memberUpdate.chat.id, userId, now, true);
          // Kirganda yozishdan cheklamaymiz: obunasiz yozsa — xabari o'chadi va eslatma chiqadi. Bu yerda faqat shaxsiy xabar
          // (yetib bormasa guruhga hech narsa yozilmaydi — har bir kirishda guruh to'lib ketmasin).
          if (cfg.requireSubscription) {
            const joined = await isChannelMember(api, cfg.channelRef, userId, now);
            if (!joined) await ephemeral(api, memberUpdate.chat.id, userId, `Xush kelibsiz! Guruhda yozish uchun ${cfg.channelRef} kanaliga obuna bo‘ling, keyin «Tekshirish» tugmasini bosing.`, subscribeKeyboard(cfg, memberUpdate.chat.id), 'welcome');
            else await ephemeral(api, memberUpdate.chat.id, userId, welcomeText(cfg), welcomeKeyboard(cfg, botUsername), 'welcome');
          } else {
            await ephemeral(api, memberUpdate.chat.id, userId, welcomeText(cfg), welcomeKeyboard(cfg, botUsername), 'welcome');
          }
        } else if (was && !active) {
          db.prepare('UPDATE telegram_group_members SET left_at=? WHERE chat_ref=? AND user_tg_id=?').run(now, cfg.chatRef, userId);
        }
      }
      return true;
    }
    // Kanal a'zoligi o'zgardi: keshni yangilaymiz. Obunani bekor qilgan a'zo keyingi yozganida eslatma oladi.
    const channelRef = memberUpdate.chat?.username ? normalizeChat(memberUpdate.chat.username) : '';
    const channelId = String(memberUpdate.chat?.id ?? '');
    const channelCfg = db.prepare('SELECT channel_ref FROM telegram_groups WHERE (channel_ref=? OR channel_ref=?) AND enabled=1').all(channelRef, channelId) as { channel_ref: string }[];
    const changedUser = Number(memberUpdate.new_chat_member?.user?.id);
    if (channelCfg.length && changedUser) {
      const ok = aliveStatus(memberUpdate.new_chat_member);
      for (const c of channelCfg) memberCache.set(`${c.channel_ref}:${changedUser}`, { ok, at: Date.now() });
      return true;
    }
    return false;
  }
  const m = u.message ?? u.edited_message; if (!m?.chat || m.chat.type === 'private') return false;
  const cfg = configForChat(db, m.chat); if (!cfg || !cfg.enabled) return false;
  if (/^\/(?:quiz|musobaqa)(?:@\w+)?$/i.test(String(m.text ?? '').trim()) && m.from?.id) {
    const text = await startQuizFromGroup(db, api, cfg, Number(m.chat.id), Number(m.from.id));
    if (text !== 'Yangi savol yuborildi.') await ephemeral(api, Number(m.chat.id), Number(m.from.id), text);
    await api('deleteMessage', { chat_id: m.chat.id, message_id: m.message_id }).catch(() => undefined);
    return true;
  }
  const service = !!(m.new_chat_members || m.left_chat_member || m.new_chat_title || m.new_chat_photo || m.delete_chat_photo || m.pinned_message || m.forum_topic_created || m.forum_topic_edited || m.forum_topic_closed || m.forum_topic_reopened);
  if (service && cfg.deleteService) { await api('deleteMessage', { chat_id: m.chat.id, message_id: m.message_id }).catch(() => undefined); return true; }
  if (!m.from?.id || m.from.is_bot) return false;
  if (u.message && INVITE_CMD.test(String(m.text ?? '').trim())) {
    await api('deleteMessage', { chat_id: m.chat.id, message_id: m.message_id }).catch(() => undefined);
    await sendInviteCard(db, api, cfg, m.chat.id, m.from, botUsername);
    return true;
  }
  // Adminlar, guruh nomidan (anonim admin) va bog'langan kanaldan avtomatik kelgan xabarlarga tegmaymiz
  if (m.is_automatic_forward || (m.sender_chat && String(m.sender_chat.id) === String(m.chat.id)) || await isGroupAdmin(api, m.chat.id, Number(m.from.id))) return false;
  const text = String(m.text ?? m.caption ?? '');
  if (cfg.requireSubscription && !(await isChannelMember(api, cfg.channelRef, Number(m.from.id), Date.now()))) {
    await api('deleteMessage', { chat_id: m.chat.id, message_id: m.message_id }).catch(() => undefined);
    await notifyMember(db, api, m.chat.id, m.from, `guruhda yozish uchun ${cfg.channelRef} kanaliga obuna bo‘ling, keyin «Tekshirish» tugmasini bosing.`, subscribeKeyboard(cfg, m.chat.id));
    return true;
  }
  const reason = containsBlocked(text, cfg.blockedWords) ? 'bu xabarda guruh qoidalariga zid so‘z bor, shuning uchun o‘chirildi.' : cfg.blockLinks && hasLink(text, m) ? 'bu guruhda havola yuborish mumkin emas, xabar o‘chirildi.' : '';
  if (reason) {
    await api('deleteMessage', { chat_id: m.chat.id, message_id: m.message_id }).catch(() => undefined);
    await notifyMember(db, api, m.chat.id, m.from, reason);
    return true;
  }
  return false;
}

const INVITE_CMD = /^\/(?:taklif|mening|referal|dostlar)(?:@\w+)?(?:\s|$)/i;
/** /taklif guruhda: shaxsiy havola, o'z natijasi va keyingi sovg'a — faqat o'ziga ko'rinadi. */
async function sendInviteCard(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, cfg: TelegramGroupConfig, chatId: number | string, from: { id: number; first_name?: string; username?: string }, botUsername?: string | null): Promise<'ephemeral' | 'temp' | 'skipped' | 'failed'> {
  const tgId = Number(from.id);
  const botBtn = botUsername ? { inline_keyboard: [[{ text: 'Botda ochish', url: `https://t.me/${botUsername}?start=taklif` }]] } : undefined;
  let link = '';
  try { link = await createGroupInvite(db, api, tgId); } catch (e) { console.warn('[telegram-group] taklif havolasi yaratilmadi:', (e as Error).message); }
  if (!link) { await notifyMember(db, api, chatId, from, 'taklif havolasini hozir yaratib bo‘lmadi. Birozdan keyin qayta urinib ko‘ring.', undefined, Date.now(), { kind: 'invite' }); return 'failed'; }
  const s = inviterStats(db, cfg.chatRef, tgId);
  const isPlayer = !!db.prepare('SELECT 1 FROM players WHERE tg_id=?').get(tgId);
  const next = cfg.rewardEnabled ? cfg.tiers.find((t) => t.members > s.qualified) : undefined;
  const lines = [`shaxsiy taklif havolangiz:\n${link}`, `Qo‘shilgan do‘stlar: ${s.joined} ta, shartni bajarganlar: ${s.qualified} ta.`];
  if (next) lines.push(`Keyingi sovg‘a ${next.members} ta do‘stda: ${tierRewardText(next)}.`);
  if (cfg.rewardEnabled) lines.push(`${countRuleText(cfg)} Guruhga o‘zingiz qo‘shgan do‘stlar ham sanaladi. Har ${BONUS_EVERY} ta do‘st uchun yana +${BONUS_VOICE_MIN} daqiqa AI ustoz.`);
  if (!isPlayer && cfg.rewardEnabled) lines.push('Sovg‘ani olish uchun Sellzen botida ro‘yxatdan o‘ting.');
  const shareText = 'Sellzen guruhiga qo‘shil — ingliz tilini birga o‘rganamiz!';
  const keyboard = { inline_keyboard: [[{ text: '📨 Do‘stlarga yuborish', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}` }]] };
  return notifyMember(db, api, chatId, from, lines.join('\n'), keyboard, Date.now(), { kind: 'invite', fallbackText: botUsername ? 'taklif havolangiz va natijangizni botda ko‘ring.' : 'taklif havolangizni Sellzen botidan oling.', fallbackKeyboard: botBtn });
}

function subscribeKeyboard(cfg: TelegramGroupConfig, chatId: number | string) {
  const channelUrl = /^@/.test(cfg.channelRef) ? `https://t.me/${cfg.channelRef.slice(1)}` : null;
  return { inline_keyboard: [...(channelUrl ? [[{ text: 'Kanalga obuna bo‘lish', url: channelUrl }]] : []), [{ text: '✅ Tekshirish', callback_data: `${CHECK_PREFIX}${chatId}` }]] };
}

function welcomeText(cfg: TelegramGroupConfig): string {
  return cfg.rewardEnabled ? 'Xush kelibsiz! Do‘stlaringizni taklif qilib sovg‘a oling: pastdagi tugmani bosing, havolangiz va natijangiz faqat sizga ko‘rinadi.' : 'Xush kelibsiz! Sellzen’da ingliz tilini birga o‘rganamiz.';
}
function welcomeKeyboard(cfg: TelegramGroupConfig, botUsername?: string | null) {
  const rows: unknown[][] = cfg.rewardEnabled ? groupMenuKeyboard().inline_keyboard : [];
  if (botUsername) rows.push([{ text: '📚 Darslarni boshlash', url: `https://t.me/${botUsername}?start=groupverify` }]);
  return rows.length ? { inline_keyboard: rows } : undefined;
}
function firstGroup(db: DatabaseSync): TelegramGroupConfig | null {
  const r = db.prepare('SELECT * FROM telegram_groups WHERE enabled=1 ORDER BY chat_ref LIMIT 1').get() as any;
  return r ? rowConfig(r) : null;
}
/** «📊 Mening natijam» qisqa oyna (faqat bosgan odamga): Telegram 200 belgidan uzun oynani ko'rsatmaydi. */
function statsAlert(cfg: TelegramGroupConfig, tgId: number, db: DatabaseSync): string {
  const s = inviterStats(db, cfg.chatRef, tgId);
  const next = cfg.rewardEnabled ? cfg.tiers.find((t) => t.members > s.qualified) : undefined;
  const lines = [`Siz qo‘shgan do‘stlar: ${s.joined} ta`, `Shartni bajarganlar: ${s.qualified} ta`];
  if (next) lines.push(`Keyingi sovg‘agacha yana ${next.members - s.qualified} ta (${next.members} ta do‘stda: ${tierRewardText(next)})`);
  else if (cfg.rewardEnabled && cfg.tiers.length) lines.push('Barcha sovg‘alarni oldingiz!');
  const text = lines.join('\n');
  return text.length > 200 ? `${text.slice(0, 197)}…` : text;
}
async function answerMenuButton(db: DatabaseSync, api: TgApi, q: any, botUsername?: string | null): Promise<boolean> {
  const cfg = configForChat(db, q.message?.chat) ?? firstGroup(db);
  if (!cfg || !cfg.enabled || !q.from?.id) { await api('answerCallbackQuery', { callback_query_id: q.id, text: 'Guruh sozlanmagan.' }).catch(() => undefined); return true; }
  if (String(q.data).startsWith(STATS_PREFIX)) {
    await api('answerCallbackQuery', { callback_query_id: q.id, text: statsAlert(cfg, Number(q.from.id), db), show_alert: true }).catch(() => undefined);
    return true;
  }
  const chatId = q.message?.chat?.id ?? cfg.chatRef;
  const r = await sendInviteCard(db, api, cfg, chatId, q.from, botUsername);
  const answer = r === 'ephemeral' ? { text: 'Havolangiz faqat sizga ko‘rinadigan xabarda.' }
    : r === 'skipped' ? { text: 'Havolangiz yuqorida, faqat sizga ko‘rinadigan xabarda.', show_alert: true }
    : r === 'temp' ? { text: 'Havola va natijangizni botda ko‘ring.' }
    : botUsername ? { url: `https://t.me/${botUsername}?start=taklif` } : { text: 'Hozir havola yaratib bo‘lmadi. Birozdan keyin qayta urinib ko‘ring.', show_alert: true };
  await api('answerCallbackQuery', { callback_query_id: q.id, ...answer }).catch(() => undefined);
  return true;
}

/** Guruhga «Do'stni taklif qilish» tugmali e'lon (admin paneldan). Eskisi o'chiriladi, xohlansa tepaga qadaladi. */
export function groupMenuText(cfg: TelegramGroupConfig): string {
  const lines = ['🎁 Do‘stlaringizni guruhga taklif qiling va sovg‘a oling!'];
  if (cfg.rewardEnabled && cfg.tiers.length) {
    lines.push('', ...cfg.tiers.map((t) => `• ${t.members} ta do‘st — ${tierRewardText(t)}`), '', `${countRuleText(cfg)} Har ${BONUS_EVERY} ta do‘st uchun yana +${BONUS_VOICE_MIN} daqiqa AI ustoz.`);
  }
  lines.push('', 'Pastdagi tugmani bosing: shaxsiy havolangiz va natijangiz faqat sizga ko‘rinadi. Guruhga o‘zingiz qo‘shgan do‘stlar ham sanaladi.');
  lines.push('', '🎮 O‘yin tugmalari — guruhda tezlik bellashuvi: Tez tarjima, Aralash harflar, So‘z zanjiri, Bo‘sh joyni to‘ldir, Emoji topishmoq.');
  return lines.join('\n');
}
export async function postGroupMenu(db: DatabaseSync, api: TgApi, chatRef: string, pin: boolean): Promise<{ messageId: number; pinned: boolean }> {
  const raw = db.prepare('SELECT * FROM telegram_groups WHERE chat_ref=?').get(chatRef) as any;
  if (!raw) throw new ApiError(404, 'Guruh sozlanmagan');
  const cfg = rowConfig(raw);
  const sent = await api('sendMessage', { chat_id: cfg.chatRef, text: groupMenuText(cfg), disable_notification: true, link_preview_options: { is_disabled: true }, reply_markup: groupMenuKeyboard() }) as { message_id?: number };
  const messageId = Number(sent?.message_id ?? 0);
  if (!messageId) throw new ApiError(502, 'Telegram xabarni qabul qilmadi');
  const old = Number(raw.menu_message_id ?? 0);
  if (old && old !== messageId) await api('deleteMessage', { chat_id: cfg.chatRef, message_id: old }).catch(() => undefined);
  db.prepare('UPDATE telegram_groups SET menu_message_id=? WHERE chat_ref=?').run(messageId, cfg.chatRef);
  let pinned = false;
  if (pin) pinned = await api('pinChatMessage', { chat_id: cfg.chatRef, message_id: messageId, disable_notification: true }).then(() => true).catch((e) => { console.warn('[telegram-group] e’lon qadalmadi:', (e as Error).message); return false; });
  return { messageId, pinned };
}

const adminCache = new Map<string, { ids: Set<number>; at: number }>();
async function isGroupAdmin(api: (method: string, body: Record<string, unknown>) => Promise<any>, chatId: number | string, userId: number, now = Date.now()): Promise<boolean> {
  let hit = adminCache.get(String(chatId));
  if (!hit || now - hit.at > 5 * 60_000) {
    try {
      const list = await api('getChatAdministrators', { chat_id: chatId }) as { user?: { id?: number } }[];
      hit = { ids: new Set((Array.isArray(list) ? list : []).map((a) => Number(a?.user?.id)).filter(Boolean)), at: now };
      adminCache.set(String(chatId), hit);
    } catch { return false; }
  }
  return hit.ids.has(userId);
}

/** Bu odam Sellzen guruhida bormi (taklif eslatmalari faqat guruh ichida chiqadi). Aniqlab bo'lmasa — null. */
export async function groupMembership(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, tgId: number): Promise<{ member: boolean | null; url: string | null }> {
  const group = db.prepare('SELECT chat_ref FROM telegram_groups WHERE enabled=1 ORDER BY chat_ref LIMIT 1').get() as { chat_ref: string } | undefined;
  if (!group) return { member: null, url: null };
  const url = group.chat_ref.startsWith('@') ? `https://t.me/${group.chat_ref.slice(1)}` : null;
  try { return { member: statusIsMember(await api('getChatMember', { chat_id: group.chat_ref, user_id: tgId })), url }; }
  catch (e) { return { member: /USER_NOT_PARTICIPANT|user not found|PARTICIPANT_ID_INVALID/i.test((e as Error).message) ? false : null, url }; }
}
export async function createGroupInvite(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, tgId: number): Promise<string> {
  const group = db.prepare('SELECT * FROM telegram_groups WHERE enabled=1 ORDER BY chat_ref LIMIT 1').get() as any;
  if (!group) throw new Error('Sellzen guruhi sozlanmagan');
  const existing = db.prepare('SELECT invite_link FROM telegram_group_invite_links WHERE chat_ref=? AND inviter_tg_id=?').get(group.chat_ref, tgId) as { invite_link: string } | undefined;
  if (existing) return existing.invite_link;
  const result = await api('createChatInviteLink', { chat_id: group.chat_ref, name: `sellzen-${randomBytes(4).toString('hex')}` }) as { invite_link: string };
  db.prepare('INSERT OR IGNORE INTO telegram_group_invite_links(chat_ref,inviter_tg_id,invite_link,created_at) VALUES(?,?,?,?)').run(group.chat_ref, tgId, result.invite_link, Date.now());
  return (db.prepare('SELECT invite_link FROM telegram_group_invite_links WHERE chat_ref=? AND inviter_tg_id=?').get(group.chat_ref, tgId) as { invite_link: string }).invite_link;
}

/** Taklif qilinganlar darsni bajargach va guruh/kanalda 7 kun qolganidan keyin Starter beriladi. */
/** Har N ta sanalgan do'st uchun obunadan tashqari qo'shimcha AI ustoz daqiqasi (egasining so'rovi, 2026-12-16). */
export const BONUS_EVERY = 5;
export const BONUS_VOICE_MIN = 1;
/** «Do'st guruhga qo'shilib, 24 soat qolsa — sanaladi.» */
export function countRuleText(cfg: TelegramGroupConfig): string {
  const h = Math.max(1, cfg.holdDays) * 24;
  return `Do‘stingiz guruhga qo‘shilib, ${h === 24 ? '24 soat' : `${cfg.holdDays} kun`} qolsa — sanaladi.`;
}
/** Do'st qo'shilganda taklif qilganga ko'rinadigan eslatma: kim qo'shildi, qachon sanaladi, hozirgi hisob va keyingi sovg'a. */
export function joinNoteText(db: DatabaseSync, cfg: TelegramGroupConfig, inviterTgId: number, name: string, rejoin: boolean, now = Date.now()): string {
  const hold = Math.max(1, cfg.holdDays) * DAY;
  const counted = Number((db.prepare('SELECT COUNT(*) AS n FROM telegram_group_members WHERE chat_ref=? AND inviter_tg_id=? AND qualified_at IS NOT NULL').get(cfg.chatRef, inviterTgId) as { n: number }).n);
  const waiting = Number((db.prepare(`SELECT COUNT(*) AS n FROM telegram_group_members WHERE chat_ref=? AND inviter_tg_id=? AND qualified_at IS NULL
    AND rejected IS NULL AND COALESCE(rejoin,0)=0 AND left_at IS NULL AND joined_at>=?`).get(cfg.chatRef, inviterTgId, now - hold - 3 * DAY) as { n: number }).n);
  const wait = cfg.holdDays <= 1 ? '24 soat' : `${cfg.holdDays} kun`;
  const lines = rejoin
    ? [`ℹ️ ${name} avval ham guruhda bo‘lgan, shuning uchun sanalmaydi. Hali guruhda bo‘lmagan do‘stlarni qo‘shing.`]
    : [`✅ ${name} guruhga qo‘shildi. U ${wait} guruhda qolsa, sizga sanaladi.`];
  lines.push(`Hozir: ${counted} ta do‘st sanalgan, ${waiting} tasi kutilmoqda.`);
  const next = cfg.tiers.find((t) => t.members > counted);
  if (next) lines.push(`Yana ${next.members - counted} ta do‘st qo‘shsangiz — ${tierRewardText(next)}.`);
  lines.push(`Har ${BONUS_EVERY} ta do‘st uchun yana +${BONUS_VOICE_MIN} daqiqa AI ustoz.`);
  return lines.join('\n');
}
/** Guruhda yozgan yoki tugma bosgan odamga saqlangan taklif eslatmalari bo'lsa — chiqaramiz. */
async function deliverPendingForActor(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, update: any): Promise<void> {
  const m = update?.message, q = update?.callback_query;
  const chat = m?.chat ?? q?.message?.chat, from = m?.from ?? q?.from;
  if (!chat || chat.type === 'private' || chat.type === 'channel' || !from?.id || from.is_bot) return;
  const cfg = configForChat(db, chat); if (!cfg || !cfg.enabled) return;
  await deliverPendingNotes(db, api, cfg.chatRef, chat.id, Number(from.id));
}
const seenAt = new Map<string, number>();
/** Guruhda yozgan yoki tugma bosgan odamni eslab qolamiz: «tirik» a'zo belgisi va haftalik e'londagi ism uchun. */
function markSeen(db: DatabaseSync, update: any): void {
  try {
    const m = update?.message ?? update?.edited_message, q = update?.callback_query;
    const chat = m?.chat ?? q?.message?.chat, from = m?.from ?? q?.from;
    if (!chat || chat.type === 'private' || !from?.id || from.is_bot) return;
    const cfg = configForChat(db, chat); if (!cfg) return;
    const now = Date.now(), key = `${cfg.chatRef}:${from.id}`;
    if (now - (seenAt.get(key) ?? 0) < 10 * 60_000) return;
    seenAt.set(key, now);
    if (seenAt.size > 20000) seenAt.clear();
    const name = [from.first_name, from.last_name].filter(Boolean).join(' ').trim().slice(0, 60);
    db.prepare(`INSERT INTO telegram_group_seen(chat_ref,tg_id,name,last_seen) VALUES(?,?,?,?)
      ON CONFLICT(chat_ref,tg_id) DO UPDATE SET name=CASE WHEN excluded.name<>'' THEN excluded.name ELSE telegram_group_seen.name END,last_seen=excluded.last_seen`).run(cfg.chatRef, Number(from.id), name, now);
  } catch { /* sanash uchun qo'shimcha belgi — xato asosiy ishga ta'sir qilmasin */ }
}

type MemberRow = { user_tg_id: number; inviter_tg_id: number; joined_at: number; rejoin: number; user_name: string | null; has_username: number };
/** Doimiy sabab: bunday a'zo hech qachon sanalmaydi (qayta kirgan, o'chirilgan akkaunt, uzoq vaqt nofaol eski foydalanuvchi). */
function permanentReject(db: DatabaseSync, e: MemberRow): string | null {
  if (e.rejoin) return 'qayta kirgan';
  const name = String(e.user_name ?? '').trim();
  if (/^deleted account$/i.test(name)) return 'o‘chirilgan akkaunt';
  const p = db.prepare('SELECT id, created_at FROM players WHERE tg_id=?').get(e.user_tg_id) as { id: number; created_at: number } | undefined;
  if (p && p.created_at < e.joined_at - 7 * DAY) {
    const s = db.prepare('SELECT MAX(last_seen) AS t FROM sessions WHERE player_id=?').get(p.id) as { t: number | null } | undefined;
    if (!s?.t || s.t < e.joined_at - 14 * DAY) return 'eski nofaol foydalanuvchi';
  }
  return null;
}
/** «Tirik» odam belgisi: Sellzen'da bor, username yoki profil rasmi bor, yoki guruhda biror narsa qilgan. Yo'q bo'lsa hozircha sanalmaydi. */
async function looksReal(db: DatabaseSync, api: TgApi, chatRef: string, e: MemberRow): Promise<boolean> {
  if (e.has_username) return true;
  if (db.prepare('SELECT 1 FROM players WHERE tg_id=?').get(e.user_tg_id)) return true;
  if (db.prepare('SELECT 1 FROM telegram_group_seen WHERE chat_ref=? AND tg_id=? AND last_seen>=?').get(chatRef, e.user_tg_id, e.joined_at)) return true;
  const photos = await api('getUserProfilePhotos', { user_id: e.user_tg_id, limit: 1 }).catch(() => null) as { total_count?: number } | null;
  return Number(photos?.total_count ?? 0) > 0;
}

export async function reconcileTelegramGroupRewards(db: DatabaseSync, api: (method: string, body: Record<string, unknown>) => Promise<any>, now = Date.now()): Promise<number> {
  const groups = db.prepare('SELECT * FROM telegram_groups WHERE enabled=1 AND reward_enabled=1').all() as any[];
  let issued = 0;
  for (const raw of groups) {
    const cfg = rowConfig(raw);
    const hold = Math.max(1, cfg.holdDays) * DAY;
    db.prepare(`UPDATE telegram_group_members AS m SET inviter_tg_id=(
      SELECT host.tg_id FROM players invited JOIN players host ON host.id=invited.referred_by
      WHERE invited.tg_id=m.user_tg_id AND host.tg_id IS NOT NULL LIMIT 1)
      WHERE m.chat_ref=? AND m.inviter_tg_id IS NULL AND EXISTS(
        SELECT 1 FROM players invited JOIN players host ON host.id=invited.referred_by
        WHERE invited.tg_id=m.user_tg_id AND host.tg_id IS NOT NULL)`).run(cfg.chatRef);
    // Sanash: guruhga qo'shilib, belgilangan muddat (standart 24 soat) guruhda qolgan yangi a'zo. Dars yoki kanal sharti yo'q.
    // Juda eski qo'shilganlar (muddatdan 3 kun ortiq o'tgan) bu qoidaga kirmaydi.
    const eligible = db.prepare(`SELECT user_tg_id, inviter_tg_id, joined_at, rejoin, user_name, has_username FROM telegram_group_members
      WHERE chat_ref=? AND left_at IS NULL AND qualified_at IS NULL AND rejected IS NULL AND inviter_tg_id IS NOT NULL
        AND inviter_tg_id<>user_tg_id AND joined_at<=? AND joined_at>=? ORDER BY joined_at LIMIT 300`).all(cfg.chatRef, now - hold, now - hold - 3 * DAY) as MemberRow[];
    const fresh = new Map<number, number>();
    for (const e of eligible) {
      const reason = permanentReject(db, e);
      if (reason) { db.prepare('UPDATE telegram_group_members SET rejected=? WHERE chat_ref=? AND user_tg_id=?').run(reason, cfg.chatRef, e.user_tg_id); continue; }
      if (!(await looksReal(db, api, cfg.chatRef, e))) continue;
      const inGroup = await api('getChatMember', { chat_id: cfg.chatRef, user_id: e.user_tg_id }).then(statusIsMember).catch(() => false);
      if (!inGroup) continue;
      db.prepare('UPDATE telegram_group_members SET qualified_at=? WHERE chat_ref=? AND user_tg_id=? AND qualified_at IS NULL').run(now, cfg.chatRef, e.user_tg_id);
      fresh.set(e.inviter_tg_id, (fresh.get(e.inviter_tg_id) ?? 0) + 1);
    }
    const inviters = db.prepare('SELECT DISTINCT inviter_tg_id FROM telegram_group_members WHERE chat_ref=? AND qualified_at IS NOT NULL').all(cfg.chatRef) as { inviter_tg_id: number }[];
    const notes = new Map<number, string[]>();
    for (const item of inviters) {
      const inviter = db.prepare('SELECT id FROM players WHERE tg_id=?').get(item.inviter_tg_id) as { id: number } | undefined;
      const count = Number((db.prepare('SELECT COUNT(*) AS n FROM telegram_group_members WHERE chat_ref=? AND inviter_tg_id=? AND qualified_at IS NOT NULL').get(cfg.chatRef, item.inviter_tg_id) as { n: number }).n);
      const gifts: string[] = [];
      if (inviter) {
        const reached = cfg.tiers.filter((t) => count >= t.members);
        if (reached.length) {
          const top = reached[reached.length - 1];
          db.exec('BEGIN IMMEDIATE');
          try {
            const prev = db.prepare('SELECT COALESCE(MAX(members),0) AS m, COALESCE(MAX(days_total),0) AS d FROM telegram_group_rewards WHERE chat_ref=? AND inviter_tg_id=?').get(cfg.chatRef, item.inviter_tg_id) as { m: number; d: number };
            // Faqat yangi yetilgan pog'onalarning daqiqa/chegirmasi beriladi (oldin o'tgan pog'onaga keyin qo'shilgan sovg'a orqaga berilmaydi).
            const newTiers = reached.filter((t) => t.members > Number(prev.m));
            const delta = Math.max(0, top.days - Number(prev.d));
            if (newTiers.length || delta > 0) {
              const voice = newTiers.reduce((sum, t) => sum + t.voiceMin, 0), pct = Math.max(0, ...newTiers.map((t) => t.discountPct));
              for (const t of newTiers) {
                db.prepare(`INSERT INTO telegram_group_rewards(chat_ref,inviter_tg_id,members,days_total,at,voice_min,discount_pct) VALUES(?,?,?,?,?,?,?)
                  ON CONFLICT(chat_ref,inviter_tg_id,members) DO NOTHING`).run(cfg.chatRef, item.inviter_tg_id, t.members, t.days, now, t.voiceMin, t.discountPct);
              }
              db.prepare(`INSERT INTO telegram_group_rewards(chat_ref,inviter_tg_id,members,days_total,at) VALUES(?,?,?,?,?)
                ON CONFLICT(chat_ref,inviter_tg_id,members) DO UPDATE SET days_total=MAX(days_total,excluded.days_total),at=excluded.at`)
                .run(cfg.chatRef, item.inviter_tg_id, top.members, top.days, now);
              if (delta > 0) for (const track of tracksOf('general')) extend(db, inviter.id, track, delta, now);
              if (voice > 0) addPack(db, inviter.id, 'voice', voice * 60);
              if (pct > 0) grantPlanDiscount(db, inviter.id, { percent: pct, hours: cfg.discountDays * 24, plan: 'all', note: `Telegram taklif: ${count} ta do‘st`, source: 'tg-ref' }, now);
              issued += delta;
              gifts.push(...[delta > 0 ? `+${delta} kun Starter` : '', voice > 0 ? `+${voice} daqiqa AI ustoz` : '', pct > 0 ? `Premium tarifiga ${pct}% chegirma (${cfg.discountDays} kun ichida ishlating)` : ''].filter(Boolean));
            }
            db.exec('COMMIT');
          } catch (e) { db.exec('ROLLBACK'); throw e; }
        }
        // Qo'shimcha sovg'a: har BONUS_EVERY ta do'st uchun +BONUS_VOICE_MIN daqiqa AI ustoz (pog'onalardan tashqari)
        const milestones = Math.floor(count / BONUS_EVERY);
        const done = Number((db.prepare('SELECT COALESCE(MAX(milestone),0) AS m FROM telegram_group_bonus WHERE chat_ref=? AND inviter_tg_id=?').get(cfg.chatRef, item.inviter_tg_id) as { m: number }).m);
        if (milestones > done) {
          const add = (milestones - done) * BONUS_VOICE_MIN;
          db.exec('BEGIN IMMEDIATE');
          try {
            for (let k = done + 1; k <= milestones; k++) db.prepare('INSERT OR IGNORE INTO telegram_group_bonus(chat_ref,inviter_tg_id,milestone,voice_min,at) VALUES(?,?,?,?,?)').run(cfg.chatRef, item.inviter_tg_id, k, BONUS_VOICE_MIN, now);
            addPack(db, inviter.id, 'voice', add * 60);
            db.exec('COMMIT');
          } catch (e) { db.exec('ROLLBACK'); throw e; }
          gifts.push(`+${add} daqiqa AI ustoz (har ${BONUS_EVERY} ta do‘st uchun qo‘shimcha sovg‘a)`);
        }
      }
      const added = fresh.get(item.inviter_tg_id) ?? 0;
      if (!added && !gifts.length) continue;
      const lines = [added ? `🎉 Siz qo‘shgan ${added} ta do‘st sanaldi. Jami: ${count} ta do‘st.` : `🎉 Jami: ${count} ta do‘st.`];
      if (gifts.length) lines.push(`Sovg‘angiz: ${gifts.join(', ')}.`);
      if (!inviter) lines.push('Sovg‘ani olish uchun Sellzen botida ro‘yxatdan o‘ting.');
      for (const t of cfg.tiers.filter((x) => x.members > count).slice(0, 2)) lines.push(`Yana ${t.members - count} ta do‘st qo‘shsangiz — ${tierRewardText(t)}.`);
      lines.push(`Har ${BONUS_EVERY} ta do‘st uchun yana +${BONUS_VOICE_MIN} daqiqa AI ustoz.`);
      notes.set(item.inviter_tg_id, lines);
    }
    // Eslatma faqat guruh ichida, faqat o'ziga ko'rinadi. Shaxsiy xabar (bot orqali) yuborilmaydi.
    const chatId = groupChatId(db, cfg.chatRef);
    for (const [tgId, lines] of notes) await noteInviter(db, api, cfg.chatRef, /^-?\d+$/.test(chatId) ? Number(chatId) : chatId, tgId, lines.join('\n'), now);
  }
  return issued;
}

/** Bir kishining guruh takliflari: qo'shilganlar (hali guruhda), shartni bajarganlar. */
export function inviterStats(db: DatabaseSync, chatRef: string, tgId: number): { joined: number; qualified: number } {
  const r = db.prepare(`SELECT COUNT(*) AS joined, COUNT(qualified_at) AS qualified FROM telegram_group_members
    WHERE chat_ref=? AND inviter_tg_id=? AND (left_at IS NULL OR qualified_at IS NOT NULL)`).get(chatRef, tgId) as { joined: number; qualified: number };
  return { joined: Number(r.joined), qualified: Number(r.qualified) };
}

type TgApi = (method: string, body: Record<string, unknown>) => Promise<any>;

/** Haftalik e'lon: shu hafta eng ko'p do'st chaqirganlar (sanalganlar soni) va oxirgi e'londan beri yangi pog'onaga yetganlar. */
export function buildWinnersPost(db: DatabaseSync, chatRef: string, now = Date.now()): { text: string; winners: number; since: number } {
  const raw = db.prepare('SELECT * FROM telegram_groups WHERE chat_ref=?').get(chatRef) as any;
  if (!raw) throw new ApiError(404, 'Guruh topilmadi');
  const cfg = rowConfig(raw);
  const last = db.prepare('SELECT MAX(at) AS at FROM telegram_group_announcements WHERE chat_ref=? AND winners>0').get(cfg.chatRef) as { at: number | null };
  const since = Math.max(Number(last.at ?? 0), now - 7 * DAY);
  const nameOf = (tg: number, nick: string | null) => String(nick || (db.prepare('SELECT name FROM telegram_group_seen WHERE chat_ref=? AND tg_id=?').get(cfg.chatRef, tg) as { name?: string } | undefined)?.name || 'Sellzen a’zosi').replace(/\s+/g, ' ').trim().slice(0, 40);
  const week = db.prepare(`SELECT m.inviter_tg_id AS tg, COUNT(*) AS n, MAX(p.nickname) AS nick FROM telegram_group_members m LEFT JOIN players p ON p.tg_id=m.inviter_tg_id
    WHERE m.chat_ref=? AND m.qualified_at>? AND m.qualified_at<=? GROUP BY m.inviter_tg_id ORDER BY n DESC, MIN(m.qualified_at) LIMIT 5`).all(cfg.chatRef, since, now) as { tg: number; n: number; nick: string | null }[];
  const rows = db.prepare(`SELECT r.inviter_tg_id AS tg, MAX(r.members) AS members, MAX(p.nickname) AS nick
    FROM telegram_group_rewards r LEFT JOIN players p ON p.tg_id=r.inviter_tg_id
    WHERE r.chat_ref=? AND r.at>? AND r.at<=? GROUP BY r.inviter_tg_id ORDER BY members DESC, MIN(r.at) LIMIT 30`).all(cfg.chatRef, since, now) as { tg: number; members: number; nick: string | null }[];
  if (!rows.length && !week.length) return { text: '', winners: 0, since };
  const parts = ['🏆 Haftalik taklif natijalari'];
  if (week.length) parts.push('', '👥 Eng ko‘p do‘st chaqirganlar:', ...week.map((r, i) => `${i + 1}. ${nameOf(r.tg, r.nick)} — ${r.n} ta do‘st`));
  if (rows.length) parts.push('', '🎁 Sovg‘a olganlar:', ...rows.map((r, i) => {
    const tier = cfg.tiers.find((t) => t.members === Number(r.members));
    return `${i + 1}. ${nameOf(r.tg, r.nick)} — ${r.members} ta do‘st${tier ? `: ${tierRewardText(tier)}` : ''}`;
  }));
  parts.push('', `Tabriklaymiz! Siz ham do‘stlaringizni taklif qilib sovg‘a oling. Har ${BONUS_EVERY} ta do‘st uchun yana +${BONUS_VOICE_MIN} daqiqa AI ustoz. Pastdagi tugmani bosing.`);
  return { text: parts.join('\n'), winners: rows.length + week.length, since };
}

/** E'lonni guruhga yuboradi (ovozsiz). G'olib bo'lmasa hech narsa yozilmaydi. */
export async function publishWinners(db: DatabaseSync, api: TgApi, chatRef: string, periodKey: string, now = Date.now()): Promise<{ posted: boolean; winners: number }> {
  if (db.prepare('SELECT 1 FROM telegram_group_announcements WHERE chat_ref=? AND period_key=?').get(chatRef, periodKey)) return { posted: false, winners: 0 };
  const post = buildWinnersPost(db, chatRef, now);
  let messageId: number | null = null;
  if (post.winners) messageId = Number((await api('sendMessage', { chat_id: chatRef, text: post.text, disable_notification: true, link_preview_options: { is_disabled: true }, reply_markup: groupMenuKeyboard() }) as { message_id?: number })?.message_id ?? 0) || null;
  if (messageId) {
    // O'tgan haftaning e'loni o'chiriladi (48 soatdan eskisini Telegram o'chirmaydi — xato e'tiborsiz)
    for (const a of db.prepare('SELECT period_key, message_id FROM telegram_group_announcements WHERE chat_ref=? AND message_id IS NOT NULL').all(chatRef) as { period_key: string; message_id: number }[]) {
      db.prepare('UPDATE telegram_group_announcements SET message_id=NULL WHERE chat_ref=? AND period_key=?').run(chatRef, a.period_key);
      await api('deleteMessage', { chat_id: chatRef, message_id: a.message_id }).catch(() => undefined);
    }
  }
  db.prepare('INSERT OR IGNORE INTO telegram_group_announcements(chat_ref,period_key,message_id,winners,at) VALUES(?,?,?,?,?)').run(chatRef, periodKey, messageId, post.winners, now);
  return { posted: post.winners > 0, winners: post.winners };
}

/** Jadval bo'yicha (Toshkent vaqti: hafta kuni va soat) haftalik e'lon. Har 15 daqiqada chaqiriladi. */
export async function announceWinnersTick(db: DatabaseSync, api: TgApi, now = Date.now()): Promise<number> {
  const local = new Date(now + TZ_OFFSET_MS);
  let posted = 0;
  for (const raw of db.prepare('SELECT * FROM telegram_groups WHERE enabled=1 AND winners_enabled=1').all() as any[]) {
    const cfg = rowConfig(raw);
    if (local.getUTCDay() !== cfg.winnersWeekday || local.getUTCHours() !== cfg.winnersHour) continue;
    try { if ((await publishWinners(db, api, cfg.chatRef, `week:${tzDay(now)}`, now)).posted) posted++; }
    catch (e) { console.warn('[telegram-group] g‘oliblar e’loni yuborilmadi:', (e as Error).message); }
  }
  return posted;
}

/** Faol guruh bo'yicha shaxsiy natija (bot /taklif uchun). */
export function activeInviterStats(db: DatabaseSync, tgId: number): { joined: number; qualified: number } | null {
  const g = db.prepare('SELECT chat_ref FROM telegram_groups WHERE enabled=1 ORDER BY chat_ref LIMIT 1').get() as { chat_ref: string } | undefined;
  return g ? inviterStats(db, g.chat_ref, tgId) : null;
}

/** Admin uchun: eng ko'p taklif qilganlar (nomi, qo'shilgan, tasdiqlangan, olgan pog'onasi). */
export function topInviters(db: DatabaseSync, chatRef: string, limit = 50): { tgId: number; name: string; joined: number; qualified: number; rewardedAt: number | null }[] {
  return (db.prepare(`SELECT m.inviter_tg_id AS tgId, COALESCE(p.nickname, '') AS name,
      SUM(CASE WHEN m.left_at IS NULL OR m.qualified_at IS NOT NULL THEN 1 ELSE 0 END) AS joined, COUNT(m.qualified_at) AS qualified,
      (SELECT MAX(r.members) FROM telegram_group_rewards r WHERE r.chat_ref=m.chat_ref AND r.inviter_tg_id=m.inviter_tg_id) AS rewardedAt
    FROM telegram_group_members m LEFT JOIN players p ON p.tg_id=m.inviter_tg_id
    WHERE m.chat_ref=? AND m.inviter_tg_id IS NOT NULL GROUP BY m.inviter_tg_id
    ORDER BY qualified DESC, joined DESC LIMIT ?`).all(chatRef, limit) as any[]).map((r) => ({ tgId: Number(r.tgId), name: String(r.name), joined: Number(r.joined), qualified: Number(r.qualified), rewardedAt: r.rewardedAt === null ? null : Number(r.rewardedAt) }));
}

/** Admin paneldan «Tez tarjima» o'yinini boshlash (adminga vaqt cheklovi yo'q, lekin bir vaqtda bitta o'yin). */
export async function startGroupRace(db: DatabaseSync, api: TgApi, now = Date.now()): Promise<{ id: string; words: number }> {
  const cfg = firstGroup(db);
  if (!cfg || !cfg.enabled) throw new ApiError(404, 'Guruh sozlanmagan');
  return startRace(db, api, cfg.chatRef, groupChatId(db, cfg.chatRef), true, now);
}
