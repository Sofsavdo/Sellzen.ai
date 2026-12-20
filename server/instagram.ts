// Instagram: kunlik postlar va profil tahlili (egasi, 2026-12-17: «instagramimni ham ulab unga ham post chiqaradigan qila olasanmi?»,
// «to'liq analizlari, hooklar … aniq kuzatishing kerak … admin panelda ijtimoiy tarmoqlar bo'yicha tahlil»).
// O'z navbati (igKindForDay: Telegram turlari + imkoniyatlar va foydali faktlar), lekin Instagram uchun: har postda rasm (public/ig/ dagi tayyor karta),
// havolalar bosilmaydi (bot havolasi profilda), tugmalar yo'q — savolga javob izohda, to'g'ri javob keyingi postda.
// Ulanish: Railway'da INSTAGRAM_ACCESS_TOKEN (Instagram Login tokeni «IG…» yoki Facebook Page tokeni «EAA…»), ixtiyoriy INSTAGRAM_USER_ID.
// Standart holatda o'chiq: admin paneldan yoqilmaguncha hech narsa chiqmaydi. Tahlil (qamrov, saqlash, ulashish, hooklar) yoqilmasa ham yig'iladi.
// 2026-12-19 (egasi): «post va storiesga chiqarishni birga qil … stories kuniga 5 ta, post 1 ta … faqat darslar emas, imkoniyatlar, qiziqarli savollar,
// kuzatib borishga undovchi ma'lumotlar … analitika juda sayoz … collab … nima qila olmayapman va nima qilsam yaxshilanadi».
import type { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { TZ_OFFSET_MS, tzDay } from './day';
import { cleanHours, type DailyKind } from './dailyPost';
import { ApiError } from './db';

const DAY = 86_400_000;
const HOUR = 3_600_000;

interface CtaCopy { kind: DailyKind; file: string; hook: string; body: string }
interface FeatureCopy { key: string; file: string; hook: string; body: string }
interface FactCopy { id: string; type: 'mistake' | 'idiom' | 'sound'; wrong?: string; right?: string; phrase?: string; meaning?: string; say?: string; note?: string; example: string }
interface StoryQCopy { id: string; prompt: string; options: string[]; correct: number; reveal: string }
interface FollowCopy { key: string; headline?: string[] }
interface QCopy { id: string; kind: 'q_blank' | 'q_tr'; prompt: string; ask: string; options: string[]; correct: number; reveal: string; key: string }
interface Copy {
  hashtags: string; cta: CtaCopy[]; questions: QCopy[]; features: FeatureCopy[]; facts: FactCopy[]; storyQuestions: StoryQCopy[]; follow: FollowCopy[];
  text: { questionHook: Record<'q_blank' | 'q_tr', string>; answerHint: string; prevAnswer: string; cta: string; ctaGame: string; follow: string; save: string;
    factHook: Record<'mistake' | 'idiom' | 'sound', string>; factRight: string; factMeaning: string; factSay: string; factExample: string; storyAnswer: string };
}
export const COPY: Copy = JSON.parse(readFileSync(new URL('./instagramCopy.json', import.meta.url), 'utf8'));
const ACCOUNT_METRICS = ['reach', 'views', 'profile_views', 'accounts_engaged', 'total_interactions', 'follows_and_unfollows'];

// ---------- Ulanish ----------

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;
export interface IgConfig { token: string; userId?: string; publicUrl: string; version: string }
export type TokenKind = 'instagram' | 'facebook';

export function igConfigFromEnv(env: Record<string, string | undefined> = process.env): IgConfig | null {
  const token = cleanToken(env.INSTAGRAM_ACCESS_TOKEN ?? '');
  if (!token) return null;
  return {
    token, userId: (env.INSTAGRAM_USER_ID ?? '').trim() || undefined,
    publicUrl: (env.PUBLIC_URL?.trim() || (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : 'https://sellzen.uz')).replace(/\/+$/, ''),
    version: (env.INSTAGRAM_API_VERSION ?? 'v23.0').trim(),
  };
}
/** Railway'ga nusxalashda qo'shilib qoladigan narsalar: qo'shtirnoq, «Bearer », «access_token=», bo'shliq va qator uzilishi. */
export const cleanToken = (raw: string): string => raw.trim().replace(/^["'`]+|["'`]+$/g, '').trim()
  .replace(/^bearer\s+/i, '').replace(/^access_token=/i, '').replace(/\s+/g, '');
/** «EAA…» — Facebook Login (Page) tokeni, graph.facebook.com; qolgani — Instagram Login tokeni, graph.instagram.com. */
export const tokenKind = (token: string): TokenKind => token.startsWith('EAA') ? 'facebook' : 'instagram';
/** Loglar uchun: token turi va uzunligi, qiymatining o'zi emas. */
export const tokenInfo = (token: string): string => `${tokenKind(token)} token, ${token.length} chars`;
const hostFor = (kind: TokenKind, version: string) => `https://graph.${kind === 'facebook' ? 'facebook' : 'instagram'}.com/${version}`;

export class IgError extends Error { constructor(message: string, readonly code?: number) { super(message); } }

export type IgApi = (method: 'GET' | 'POST', path: string, params?: Record<string, string | number>) => Promise<any>;
export function makeApi(token: string, version: string, fetchImpl: Fetch = fetch as unknown as Fetch): IgApi {
  const base = hostFor(tokenKind(token), version);
  return async (method, path, params = {}) => {
    const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), access_token: token });
    const url = method === 'GET' ? `${base}${path}?${q}` : `${base}${path}`;
    const res = await fetchImpl(url, method === 'GET' ? { signal: AbortSignal.timeout(20_000) }
      : { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: q.toString(), signal: AbortSignal.timeout(30_000) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body?.error) throw new IgError(String(body?.error?.message ?? `HTTP ${res.status}`).slice(0, 300), Number(body?.error?.code) || undefined);
    return body;
  };
}

export function ensureInstagramTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS ig_settings (id INTEGER PRIMARY KEY CHECK (id = 1), enabled INTEGER NOT NULL DEFAULT 0, hours TEXT NOT NULL, updated_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS ig_state (key TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS ig_posts (id TEXT PRIMARY KEY, slot_key TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, hook_id TEXT NOT NULL, hook TEXT NOT NULL,
    image TEXT NOT NULL, caption TEXT NOT NULL, q TEXT, revealed INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 1,
    container_id TEXT, media_id TEXT, permalink TEXT, error TEXT, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS ig_media (media_id TEXT PRIMARY KEY, ours INTEGER NOT NULL DEFAULT 0, kind TEXT, hook_id TEXT, hook TEXT NOT NULL, caption TEXT,
    media_type TEXT, product_type TEXT, permalink TEXT, posted_at INTEGER NOT NULL, metrics TEXT NOT NULL DEFAULT '{}', updated_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS ig_account_daily (day TEXT PRIMARY KEY, followers INTEGER, media_count INTEGER, metrics TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL);`);
  // 2026-12-19: stories (alohida soatlar), post/stories ajratish, collab belgisi
  const add = (table: string, col: string, def: string) => {
    const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  };
  add('ig_settings', 'stories', 'INTEGER NOT NULL DEFAULT 1');
  add('ig_settings', 'story_hours', 'TEXT');
  add('ig_posts', 'surface', "TEXT NOT NULL DEFAULT 'feed'");
  add('ig_media', 'collab', 'TEXT');
  add('ig_settings', 'videos', 'INTEGER NOT NULL DEFAULT 1'); // 2026-12-19: video seriya (Reels + story)
}

const getState = <T>(db: DatabaseSync, key: string): { value: T; at: number } | null => {
  const r = db.prepare('SELECT value, at FROM ig_state WHERE key=?').get(key) as { value: string; at: number } | undefined;
  if (!r) return null;
  try { return { value: JSON.parse(r.value) as T, at: Number(r.at) }; } catch { return null; }
};
const setState = (db: DatabaseSync, key: string, value: unknown, now: number) =>
  db.prepare('INSERT INTO ig_state(key,value,at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, at=excluded.at').run(key, JSON.stringify(value), now);
const clearState = (db: DatabaseSync, key: string) => db.prepare('DELETE FROM ig_state WHERE key=?').run(key);

/**
 * Amaldagi token. Instagram Login tokeni 60 kun yashaydi: server har 7 kunda yangilab, bazada saqlaydi. Railway'dagi token
 * almashtirilsa (boshqa xesh) — yana o'sha ishlatiladi.
 */
const seedHash = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 16);
export function currentToken(db: DatabaseSync, envToken: string, now = Date.now()): { token: string; refreshedAt: number } {
  const s = getState<{ token: string; seed: string }>(db, 'token');
  if (s && s.value.seed === seedHash(envToken) && s.value.token) return { token: s.value.token, refreshedAt: s.at };
  setState(db, 'token', { token: envToken, seed: seedHash(envToken) }, now);
  return { token: envToken, refreshedAt: now };
}
const REFRESH_EVERY = 7 * DAY;
export async function refreshTokenIfDue(db: DatabaseSync, envToken: string, fetchImpl: Fetch, now = Date.now()): Promise<boolean> {
  const cur = currentToken(db, envToken, now);
  if (tokenKind(cur.token) !== 'instagram' || now - cur.refreshedAt < REFRESH_EVERY) return false;
  const res = await fetchImpl(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(cur.token)}`, { signal: AbortSignal.timeout(20_000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.access_token) throw new IgError(`token refresh failed: ${String(body?.error?.message ?? res.status).slice(0, 200)}`);
  setState(db, 'token', { token: String(body.access_token), seed: seedHash(envToken) }, now);
  return true;
}

export interface IgAccount { id: string; username: string; followers?: number; mediaCount?: number }
/** Instagram professional akkaunti (id + username). Facebook tokenida — sahifaga ulangan Instagram akkaunti. Bir kun saqlanadi. */
export async function resolveAccount(db: DatabaseSync, api: IgApi, cfg: Pick<IgConfig, 'userId'>, token: string, now = Date.now(), force = false): Promise<IgAccount> {
  const cached = getState<IgAccount>(db, 'account');
  if (!force && cached && now - cached.at < DAY && cached.value.id) return cached.value;
  let id = cfg.userId;
  if (!id) {
    if (tokenKind(token) === 'instagram') {
      const me = await api('GET', '/me', { fields: 'user_id,username' });
      id = String(me?.user_id ?? me?.id ?? '');
      if (!id) throw new IgError('Instagram token: /me returned no account id. Set INSTAGRAM_USER_ID in Railway.');
    } else {
      // Foydalanuvchi tokeni: sahifalar ro'yxatidan ulangan Instagram. Sahifa tokeni: /me — sahifaning o'zi.
      let pages: any[] = [];
      try {
        const r = await api('GET', '/me/accounts', { fields: 'name,instagram_business_account{id,username},connected_instagram_account{id,username}', limit: 100 });
        pages = Array.isArray(r?.data) ? r.data : [];
      } catch { pages = []; }
      const linked = (p: any) => p?.instagram_business_account?.id ?? p?.connected_instagram_account?.id;
      id = String(linked(pages.find(linked)) ?? '');
      if (!id) {
        const me = await api('GET', '/me', { fields: 'instagram_business_account{id},connected_instagram_account{id}' }).catch(() => null);
        id = String(linked(me) ?? '');
      }
      if (!id) throw new IgError(`Facebook token (EAA…): ${pages.length} page(s) visible, none has a linked Instagram professional account. Use the Instagram Login token (starts with IG) or set INSTAGRAM_USER_ID in Railway.`);
    }
  }
  const info = await api('GET', `/${id}`, { fields: 'username,followers_count,media_count' });
  const acc: IgAccount = { id, username: String(info.username ?? ''), followers: num(info.followers_count), mediaCount: num(info.media_count) };
  setState(db, 'account', acc, now);
  return acc;
}
const num = (v: unknown): number | undefined => typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);

// ---------- Sozlama ----------

export interface IgSettings { enabled: boolean; hours: number[]; stories: boolean; storyHours: number[]; videos: boolean }
export const IG_DEFAULT_HOURS = [20];
/** Kuniga 5 ta stories (egasi): ertalabdan kechgacha teng oraliqda. */
export const IG_DEFAULT_STORY_HOURS = [9, 12, 15, 18, 21];
const MAX_STORY_SLOTS = 8;
export function cleanStoryHours(v: unknown): number[] {
  const list = Array.isArray(v) ? v.map(Number) : [];
  const hours = [...new Set(list)].sort((a, b) => a - b);
  if (!hours.length || hours.length > MAX_STORY_SLOTS || hours.some((h) => !Number.isInteger(h) || h < 0 || h > 23)) throw new ApiError(400, 'Stories soatlari 0–23 oralig‘ida, ko‘pi bilan 8 ta bo‘lsin');
  return hours;
}
export function igSettings(db: DatabaseSync): IgSettings {
  const r = db.prepare('SELECT enabled, hours, stories, story_hours, videos FROM ig_settings WHERE id=1').get() as { enabled: number; hours: string; stories: number | null; story_hours: string | null; videos: number | null } | undefined;
  if (!r) return { enabled: false, hours: [...IG_DEFAULT_HOURS], stories: true, storyHours: [...IG_DEFAULT_STORY_HOURS], videos: true };
  let hours = [...IG_DEFAULT_HOURS], storyHours = [...IG_DEFAULT_STORY_HOURS];
  try { hours = cleanHours(JSON.parse(r.hours)); } catch { /* buzilgan qiymat: standart */ }
  try { if (r.story_hours) storyHours = cleanStoryHours(JSON.parse(r.story_hours)); } catch { /* buzilgan qiymat: standart */ }
  return { enabled: !!r.enabled, hours, stories: r.stories == null ? true : !!r.stories, storyHours, videos: r.videos == null ? true : !!r.videos };
}
export function updateIgSettings(db: DatabaseSync, patch: Record<string, unknown>, now = Date.now()): IgSettings {
  const old = igSettings(db);
  const s: IgSettings = {
    enabled: patch.enabled === undefined ? old.enabled : patch.enabled === true,
    hours: patch.hours === undefined ? old.hours : cleanHours(patch.hours),
    stories: patch.stories === undefined ? old.stories : patch.stories === true,
    storyHours: patch.storyHours === undefined ? old.storyHours : cleanStoryHours(patch.storyHours),
    videos: patch.videos === undefined ? old.videos : patch.videos === true,
  };
  db.prepare(`INSERT INTO ig_settings(id,enabled,hours,stories,story_hours,videos,updated_at) VALUES(1,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled, hours=excluded.hours,
    stories=excluded.stories, story_hours=excluded.story_hours, videos=excluded.videos, updated_at=excluded.updated_at`)
    .run(Number(s.enabled), JSON.stringify(s.hours), Number(s.stories), JSON.stringify(s.storyHours), Number(s.videos), now);
  return s;
}

// ---------- Post ----------

/** Instagram post turi: Telegram turlari + imkoniyat (feature) va foydali fakt (fact). Stories: s_fact, s_q, s_feature, s_answer, s_follow. */
export type IgKind = DailyKind | 'feature' | 'fact';
export type StoryKind = 's_fact' | 's_q' | 's_feature' | 's_answer' | 's_follow';
export type Surface = 'feed' | 'story';
/** 14 kunlik navbat (egasi: «faqat darslar emas … imkoniyatlar, qiziqarli savollar»): 4 imkoniyat, 3 fakt, 2 savol, 5 chorlov. Ketma-ket ikki kun bir xil emas. */
export const IG_ROTATION: readonly IgKind[] = ['q_blank', 'feature', 'fact', 'invite', 'q_tr', 'feature', 'fact', 'game', 'mock', 'feature', 'fact', 'iq', 'lesson', 'feature'];
const dayIndex = (now: number) => Math.floor((now + TZ_OFFSET_MS) / DAY);
const mod = (n: number, m: number) => ((n % m) + m) % m;
export function igKindForDay(now: number, slot = 0, slots = 1): IgKind {
  return IG_ROTATION[mod(dayIndex(now) * slots + slot, IG_ROTATION.length)]!;
}
/** Kundagi stories tartibi: fakt → savol → imkoniyat → savol javobi → kuzatishga chorlov (5 tadan ko'p slotda takrorlanadi). */
export const STORY_ORDER: readonly StoryKind[] = ['s_fact', 's_q', 's_feature', 's_answer', 's_follow'];
export const storyKindFor = (slot: number): StoryKind => STORY_ORDER[mod(slot, STORY_ORDER.length)]!;
/** Bir kunda post va stories turli mavzuni ko'rsatsin: siljish bilan tanlanadi. */
export const picks = (now: number) => {
  const d = dayIndex(now);
  return {
    feedFact: COPY.facts[mod(d, COPY.facts.length)]!, storyFact: COPY.facts[mod(d + 10, COPY.facts.length)]!,
    feedFeature: COPY.features[mod(d, COPY.features.length)]!, storyFeature: COPY.features[mod(d + 6, COPY.features.length)]!,
    follow: COPY.follow[mod(d, COPY.follow.length)]!, question: COPY.storyQuestions[mod(d, COPY.storyQuestions.length)]!,
  };
};

export interface IgQuestion { id: string; correct: number; letter: string; answer: string; reveal: string }
export interface IgPost { kind: IgKind | StoryKind | 'reel'; hookId: string; hook: string; image: string; caption: string; q?: IgQuestion; video?: boolean }
const LETTERS = 'ABCD';
const daySeed = (now: number, salt: number) => (Math.floor((now + TZ_OFFSET_MS) / DAY) * 7919 + salt) >>> 0;
const fill = (tpl: string, v: string) => tpl.replace('{0}', v);

/** Navbatdagi savol: oxirgi ishlatilganlardan (yangisi birinchi) qolmaganini, bo'lmasa eng uzoq ishlatilmaganini oladi. */
export function pickQuestion(kind: 'q_blank' | 'q_tr', recent: readonly string[]): QCopy {
  const pool = COPY.questions.filter((q) => q.kind === kind);
  const fresh = pool.find((q) => !recent.includes(q.id));
  if (fresh) return fresh;
  return [...pool].sort((a, b) => recent.indexOf(b.id) - recent.indexOf(a.id))[0]!;
}

/** Fakt kartasining matni: birinchi qator (hook) va izoh. */
export function factText(f: FactCopy): { hook: string; body: string } {
  const t = COPY.text;
  if (f.type === 'mistake') return { hook: fill(t.factHook.mistake, f.wrong!), body: [fill(t.factRight, f.right!), f.note, fill(t.factExample, f.example)].filter(Boolean).join('\n') };
  if (f.type === 'idiom') return { hook: fill(t.factHook.idiom, f.phrase!), body: [fill(t.factMeaning, f.meaning!), fill(t.factExample, f.example)].join('\n') };
  return { hook: fill(t.factHook.sound, f.phrase!), body: [fill(t.factSay, f.say!), f.note, fill(t.factExample, f.example)].filter(Boolean).join('\n') };
}

export interface BuildCtx { now: number; slot: number; recentQuestions: readonly string[]; prevAnswer?: string }
export function buildIgPost(kind: IgKind, ctx: BuildCtx): IgPost {
  const t = COPY.text;
  const tail = (lines: (string | undefined)[]) => lines.filter(Boolean).join('\n\n');
  const prev = ctx.prevAnswer ? t.prevAnswer.replace('{0}', ctx.prevAnswer) : undefined;
  if (kind === 'q_blank' || kind === 'q_tr') {
    const q = pickQuestion(kind, ctx.recentQuestions);
    const hook = t.questionHook[kind];
    const opts = q.options.map((o, i) => `${LETTERS[i]}) ${o}`).join('\n');
    const caption = tail([hook, `${q.prompt}\n${q.ask}`, opts, t.answerHint, prev, t.follow, t.cta, COPY.hashtags]);
    const letter = LETTERS[q.correct]!;
    return { kind, hookId: `${kind}:card`, hook, image: `q/${q.id}.jpg`, caption, q: { id: q.id, correct: q.correct, letter, answer: q.options[q.correct]!, reveal: q.reveal } };
  }
  const pk = picks(ctx.now);
  if (kind === 'feature') {
    const f = pk.feedFeature;
    return { kind, hookId: `feature:${f.key}`, hook: f.hook, image: f.file, caption: tail([f.hook, f.body, prev, t.follow, t.cta, COPY.hashtags]) };
  }
  if (kind === 'fact') {
    const f = pk.feedFact, x = factText(f);
    return { kind, hookId: `fact:${f.id}`, hook: x.hook, image: `x/${f.id}.jpg`, caption: tail([x.hook, x.body, t.save, prev, t.follow, t.cta, COPY.hashtags]) };
  }
  const variants = COPY.cta.filter((c) => c.kind === kind);
  const c = variants[daySeed(ctx.now, ctx.slot) % variants.length]!;
  const caption = tail([c.hook, c.body, prev, t.follow, kind === 'game' ? t.ctaGame : t.cta, COPY.hashtags]);
  return { kind, hookId: `${kind}:${c.file.replace(/\.jpg$/, '')}`, hook: c.hook, image: c.file, caption };
}

/** Stories: rasm (1080×1920), matnsiz — hamma narsa kartada. hook — tahlilda ko'rinadigan nom. */
export function buildIgStory(slot: number, now: number): IgPost {
  const pk = picks(now), kind = storyKindFor(slot);
  if (kind === 's_fact') { const f = pk.storyFact; return { kind, hookId: `s_fact:${f.id}`, hook: factText(f).hook, image: `s/x-${f.id}.jpg`, caption: '' }; }
  if (kind === 's_q') { const q = pk.question; return { kind, hookId: `s_q:${q.id}`, hook: q.prompt, image: `s/q-${q.id}.jpg`, caption: '' }; }
  if (kind === 's_answer') { const q = pk.question; return { kind, hookId: `s_answer:${q.id}`, hook: fill(COPY.text.storyAnswer, q.prompt), image: `s/a-${q.id}.jpg`, caption: '' }; }
  if (kind === 's_feature') { const f = pk.storyFeature; return { kind, hookId: `s_feature:${f.key}`, hook: f.hook, image: `s/f-${f.key}.jpg`, caption: '' }; }
  const f = pk.follow;
  return { kind, hookId: `s_follow:${f.key}`, hook: (f.headline ?? [f.key]).join(' '), image: `s/follow-${f.key}.jpg`, caption: '' };
}

const recentQuestionIds = (db: DatabaseSync): string[] =>
  (db.prepare("SELECT q FROM ig_posts WHERE q IS NOT NULL AND status<>'failed' ORDER BY at DESC LIMIT 60").all() as { q: string }[])
    .map((r) => { try { return String(JSON.parse(r.q).id); } catch { return ''; } }).filter(Boolean);
/** Chiqqan, javobi hali aytilmagan oxirgi savol (keyingi postda javobi yoziladi). */
function unrevealed(db: DatabaseSync): { id: string; text: string } | null {
  const r = db.prepare("SELECT id, q FROM ig_posts WHERE q IS NOT NULL AND status='published' AND revealed=0 ORDER BY at DESC LIMIT 1").get() as { id: string; q: string } | undefined;
  if (!r) return null;
  try { const q = JSON.parse(r.q) as IgQuestion; return { id: r.id, text: `${q.letter}) ${q.answer} — ${q.reveal}` }; } catch { return null; }
}

export interface IgDeps { cfg: IgConfig; fetch?: Fetch; sleep?: (ms: number) => Promise<void> }
const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Konteyner (post yoki stories) → tayyor bo'lishini kutish → nashr. */
export async function publishMedia(api: IgApi, igId: string, params: Record<string, string>, sleep = realSleep, tries = 20, waitMs = 3000): Promise<{ containerId: string; mediaId: string }> {
  const c = await api('POST', `/${igId}/media`, params);
  const containerId = String(c?.id ?? '');
  if (!containerId) throw new IgError('media container was not created');
  for (let i = 0; ; i++) {
    const s = await api('GET', `/${containerId}`, { fields: 'status_code' });
    const code = String(s?.status_code ?? '');
    if (code === 'FINISHED') break;
    if (code === 'ERROR' || code === 'EXPIRED') throw new IgError(`media was not accepted (${code})`);
    if (i >= tries) throw new IgError('media container not ready (timeout)');
    await sleep(waitMs);
  }
  const m = await api('POST', `/${igId}/media_publish`, { creation_id: containerId });
  const mediaId = String(m?.id ?? '');
  if (!mediaId) throw new IgError('publish response had no id');
  return { containerId, mediaId };
}
export const publishImage = (api: IgApi, igId: string, imageUrl: string, caption: string, sleep = realSleep) => publishMedia(api, igId, { image_url: imageUrl, caption }, sleep);

const MAX_ATTEMPTS = 3;
interface PostResult { posted: boolean; id?: string; mediaId?: string; error?: string }
/**
 * Bitta post yoki stories. `slotKey` takrorlanmaydi (kun#slot, «s:kun#slot» yoki qo'lda «now-…»). Nashr so'rovi yuborilib javob kelmasa
 * (tarmoq) — «unknown»: qayta urinilmaydi, chunki chiqqan bo'lishi mumkin (ikki marta chiqmasin).
 */
async function publishSlot(db: DatabaseSync, d: IgDeps, slotKey: string, surface: Surface, make: () => IgPost, onDone: () => void, now: number): Promise<PostResult> {
  const old = db.prepare('SELECT id, status, attempts FROM ig_posts WHERE slot_key=?').get(slotKey) as { id: string; status: string; attempts: number } | undefined;
  if (old && (old.status !== 'failed' || old.attempts >= MAX_ATTEMPTS)) return { posted: false };
  const post = make();
  const id = old?.id ?? randomBytes(6).toString('hex');
  if (old) {
    const r = db.prepare("UPDATE ig_posts SET status='pending', attempts=attempts+1, kind=?, hook_id=?, hook=?, image=?, caption=?, q=?, error=NULL, at=? WHERE id=? AND status='failed'")
      .run(post.kind, post.hookId, post.hook, post.image, post.caption, post.q ? JSON.stringify(post.q) : null, now, id);
    if (!r.changes) return { posted: false };
  } else {
    const r = db.prepare("INSERT OR IGNORE INTO ig_posts(id,slot_key,kind,hook_id,hook,image,caption,q,status,at,surface) VALUES(?,?,?,?,?,?,?,?,'pending',?,?)")
      .run(id, slotKey, post.kind, post.hookId, post.hook, post.image, post.caption, post.q ? JSON.stringify(post.q) : null, now, surface);
    if (!r.changes) return { posted: false };
  }
  const token = currentToken(db, d.cfg.token, now).token;
  const api = makeApi(token, d.cfg.version, d.fetch);
  let stage = 'prepare' as 'prepare' | 'publish';
  try {
    const acc = await resolveAccount(db, api, d.cfg, token, now);
    const imageUrl = `${d.cfg.publicUrl}/ig/${post.image}`;
    const guarded: IgApi = (m, p, params) => { if (p.endsWith('/media_publish')) stage = 'publish'; return api(m, p, params); };
    const params: Record<string, string> = post.video
      ? (surface === 'story' ? { video_url: imageUrl, media_type: 'STORIES' } : { video_url: imageUrl, media_type: 'REELS', caption: post.caption, share_to_feed: 'true' })
      : (surface === 'story' ? { image_url: imageUrl, media_type: 'STORIES' } : { image_url: imageUrl, caption: post.caption });
    // Video Instagram serverida 1–3 daqiqa ishlanadi: 5 daqiqagacha kutamiz
    const { containerId, mediaId } = await publishMedia(guarded, acc.id, params, d.sleep, post.video ? 60 : 20, post.video ? 5000 : 3000);
    const link = await api('GET', `/${mediaId}`, { fields: 'permalink' }).then((x) => String(x?.permalink ?? '') || null).catch(() => null);
    db.prepare("UPDATE ig_posts SET status='published', container_id=?, media_id=?, permalink=? WHERE id=?").run(containerId, mediaId, link, id);
    onDone();
    db.prepare(`INSERT INTO ig_media(media_id,ours,kind,hook_id,hook,caption,media_type,product_type,permalink,posted_at,updated_at) VALUES(?,1,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(media_id) DO UPDATE SET ours=1, kind=excluded.kind, hook_id=excluded.hook_id, hook=excluded.hook`)
      .run(mediaId, post.kind, post.hookId, post.hook, post.caption || null, post.video ? 'VIDEO' : 'IMAGE', surface === 'story' ? 'STORY' : post.video ? 'REELS' : 'FEED', link, now, now);
    clearState(db, 'last_error');
    return { posted: true, id, mediaId };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    db.prepare('UPDATE ig_posts SET status=?, error=? WHERE id=?').run(stage === 'publish' ? 'unknown' : 'failed', msg, id);
    setState(db, 'last_error', { where: surface === 'story' ? 'story' : 'post', message: msg }, now);
    return { posted: false, id, error: msg };
  }
}
/** Lentaga post. Oldingi savolning javobi shu postda yoziladi. */
export async function postToInstagram(db: DatabaseSync, d: IgDeps, slotKey: string, kind: IgKind, slot: number, now = Date.now()): Promise<PostResult> {
  let prev: { id: string; text: string } | null = null;
  return publishSlot(db, d, slotKey, 'feed', () => { prev = unrevealed(db); return buildIgPost(kind, { now, slot, recentQuestions: recentQuestionIds(db), prevAnswer: prev?.text }); },
    () => { if (prev) db.prepare('UPDATE ig_posts SET revealed=1 WHERE id=?').run(prev.id); }, now);
}
/** Stories (1080×1920 karta, matnsiz). */
export async function postStory(db: DatabaseSync, d: IgDeps, slotKey: string, slot: number, now = Date.now()): Promise<PostResult> {
  return publishSlot(db, d, slotKey, 'story', () => buildIgStory(slot, now), () => {}, now);
}

// ---------- Video seriya (Reels + story) ----------

/** public/ig/reels/NN.mp4 — 1080×1920, H.264/AAC. Tartib: kuniga bittadan, ro'yxatdagi navbat bilan; tugagach to'xtaydi. */
export interface VideoItem { n: string; hook: string; caption: string }
const VIDEOS: { tail: string; tgTail: string; videos: VideoItem[] } = JSON.parse(readFileSync(new URL('./instagramVideos.json', import.meta.url), 'utf8'));
export const VIDEO_SERIES: readonly VideoItem[] = VIDEOS.videos;
export const VIDEO_TG_TAIL = VIDEOS.tgTail;
export const VIDEO_REEL_HOUR = 19;
export const VIDEO_STORY_AT = { hour: 19, minute: 30 };
/** Reels chiqmagan kuni shu soatgacha qayta uriniladi (Toshkent vaqti). */
export const VIDEO_REEL_LAST_HOUR = 23;
const VIDEO_RETRY_GAP_MS = 30 * 60_000;
const videoCaption = (v: VideoItem) => [v.hook, v.caption, VIDEOS.tail, COPY.hashtags].join('\n\n');

/** Hali chiqmagan (yoki holati noma'lum bo'lmagan) birinchi video; hammasi chiqqan bo'lsa null. */
export function nextVideo(db: DatabaseSync): VideoItem | null {
  const used = new Set((db.prepare("SELECT image FROM ig_posts WHERE kind='reel' AND status IN ('published','unknown','pending')").all() as { image: string }[]).map((r) => r.image));
  return VIDEO_SERIES.find((v) => !used.has(`reels/${v.n}.mp4`)) ?? null;
}
const videoPost = (v: VideoItem): IgPost => ({ kind: 'reel', hookId: `reel-${v.n}`, hook: v.hook, image: `reels/${v.n}.mp4`, caption: videoCaption(v), video: true });

// ---------- Video seriya 2 (2026-12-21, egasi: «Shu holatida post shaklida har kuni soat 15:00 ga joyla») ----------
// public/ig/reels2/NN.mp4 — har kuni 15:00 da bittadan Reels (lentaga ham), story'siz. Chiqmasa 19:00 gacha qayta uriniladi.
const VIDEOS2: { videos: VideoItem[] } = JSON.parse(readFileSync(new URL('./instagramVideos2.json', import.meta.url), 'utf8'));
export const VIDEO_SERIES2: readonly VideoItem[] = VIDEOS2.videos;
export const VIDEO2_HOUR = 15;
export const VIDEO2_LAST_HOUR = 19;
export function nextVideo2(db: DatabaseSync): VideoItem | null {
  const used = new Set((db.prepare("SELECT image FROM ig_posts WHERE kind='reel' AND status IN ('published','unknown','pending')").all() as { image: string }[]).map((r) => r.image));
  return VIDEO_SERIES2.find((v) => !used.has(`reels2/${v.n}.mp4`)) ?? null;
}
const videoPost2 = (v: VideoItem): IgPost => ({ kind: 'reel', hookId: `reel2-${v.n}`, hook: v.hook, image: `reels2/${v.n}.mp4`, caption: videoCaption(v), video: true });

/** Bugungi 2-seriya Reels (15:00). Story chiqarilmaydi. */
export async function videoTick2(db: DatabaseSync, d: IgDeps, now = Date.now()): Promise<{ reel: boolean }> {
  const hour = new Date(now + TZ_OFFSET_MS).getUTCHours(); const day = tzDay(now); const key = `v2:${day}`;
  if (hour < VIDEO2_HOUR || hour >= VIDEO2_LAST_HOUR) return { reel: false };
  const failed = db.prepare("SELECT id, attempts, at, image FROM ig_posts WHERE slot_key=? AND status='failed'").get(key) as { id: string; attempts: number; at: number; image: string } | undefined;
  if (failed && failed.attempts >= MAX_ATTEMPTS && now - failed.at >= VIDEO_RETRY_GAP_MS) db.prepare('UPDATE ig_posts SET attempts=? WHERE id=?').run(MAX_ATTEMPTS - 1, failed.id);
  if (hour !== VIDEO2_HOUR && !failed) return { reel: false };
  const v = db.prepare('SELECT 1 FROM ig_posts WHERE slot_key=?').get(key) ? null : nextVideo2(db);
  const item = v ?? (failed ? VIDEO_SERIES2.find((x) => `reels2/${x.n}.mp4` === failed.image) ?? null : null);
  if (!item) return { reel: false };
  const r = await publishSlot(db, d, key, 'feed', () => videoPost2(item), () => {}, now);
  if (r.error) console.warn('[instagram] reel2 failed: %s', r.error);
  return { reel: r.posted };
}

/** Bugungi Reels (19:00) va o'sha videoning story'si (19:30). Reels chiqmagan kuni story ham chiqmaydi. */
export async function videoTick(db: DatabaseSync, d: IgDeps, now = Date.now()): Promise<{ reel: boolean; story: boolean }> {
  const t = new Date(now + TZ_OFFSET_MS); const hour = t.getUTCHours(), minute = t.getUTCMinutes(); const day = tzDay(now);
  let reel = false, story = false;
  // 19:00 da chiqmasa (masalan Instagram API vaqtincha bloklangan bo'lsa), o'sha kuni 23:00 gacha qayta uriniladi:
  // 3 urinish tugagach ham, oxirgisidan 30 daqiqa o'tgan bo'lsa yana 1 urinish ochiladi.
  if (hour >= VIDEO_REEL_HOUR && hour < VIDEO_REEL_LAST_HOUR) {
    const failed = db.prepare("SELECT id, attempts, at FROM ig_posts WHERE slot_key=? AND status='failed'").get(`v:${day}`) as { id: string; attempts: number; at: number } | undefined;
    if (failed && failed.attempts >= MAX_ATTEMPTS && now - failed.at >= VIDEO_RETRY_GAP_MS) db.prepare('UPDATE ig_posts SET attempts=? WHERE id=?').run(MAX_ATTEMPTS - 1, failed.id);
  }
  if (hour === VIDEO_REEL_HOUR || (hour > VIDEO_REEL_HOUR && hour < VIDEO_REEL_LAST_HOUR && db.prepare("SELECT 1 FROM ig_posts WHERE slot_key=? AND status='failed'").get(`v:${day}`))) {
    const v = db.prepare('SELECT 1 FROM ig_posts WHERE slot_key=?').get(`v:${day}`) ? null : nextVideo(db);
    const retry = db.prepare("SELECT image FROM ig_posts WHERE slot_key=? AND status='failed'").get(`v:${day}`) as { image: string } | undefined;
    const item = v ?? (retry ? VIDEO_SERIES.find((x) => `reels/${x.n}.mp4` === retry.image) ?? null : null);
    if (item) {
      const r = await publishSlot(db, d, `v:${day}`, 'feed', () => videoPost(item), () => {}, now);
      reel = r.posted; if (r.error) console.warn('[instagram] reel failed: %s', r.error);
    }
  }
  if (hour > VIDEO_STORY_AT.hour || (hour === VIDEO_STORY_AT.hour && minute >= VIDEO_STORY_AT.minute)) {
    const today = db.prepare("SELECT image FROM ig_posts WHERE slot_key=? AND status='published'").get(`v:${day}`) as { image: string } | undefined;
    const item = today ? VIDEO_SERIES.find((x) => `reels/${x.n}.mp4` === today.image) : undefined;
    if (item && hour <= VIDEO_STORY_AT.hour + 2) {
      const r = await publishSlot(db, d, `vs:${day}`, 'story', () => ({ ...videoPost(item), caption: '' }), () => {}, now);
      story = r.posted; if (r.error) console.warn('[instagram] video story failed: %s', r.error);
    }
  }
  return { reel, story };
}

/** Admin uchun video seriya holati: Instagram Reels va Telegram kanal videolari — nechtasi chiqdi, keyingisi, oxirgi xato. */
export interface VideoSeriesView {
  total: number;
  ig: { published: number; failed: number; next: { n: string; hook: string } | null; last: { n: string; status: string; at: number; error: string | null; permalink: string | null } | null };
  tg: { sent: number; failed: number; last: { n: string; status: string; at: number; error: string | null; chat: string } | null };
}
export function videoSeriesView(db: DatabaseSync): VideoSeriesView {
  const num = (image: string) => image.replace(/^reels\//, '').replace(/\.mp4$/, '');
  const igRows = db.prepare("SELECT image, status, error, permalink, at FROM ig_posts WHERE kind='reel' AND slot_key LIKE 'v:%' ORDER BY at DESC").all() as { image: string; status: string; error: string | null; permalink: string | null; at: number }[];
  const nx = nextVideo(db);
  let tgRows: { video: string; status: string; error: string | null; chat: string; at: number }[] = [];
  try { tgRows = db.prepare('SELECT video, status, error, chat, at FROM telegram_video_posts ORDER BY at DESC').all() as typeof tgRows; } catch { /* jadval hali yo'q */ }
  const l = igRows[0], t = tgRows[0];
  return {
    total: VIDEO_SERIES.length,
    ig: { published: new Set(igRows.filter((r) => r.status === 'published').map((r) => r.image)).size, failed: igRows.filter((r) => r.status === 'failed').length,
      next: nx ? { n: nx.n, hook: nx.hook } : null, last: l ? { n: num(l.image), status: l.status, at: l.at, error: l.error, permalink: l.permalink } : null },
    tg: { sent: new Set(tgRows.filter((r) => r.status === 'sent').map((r) => r.video)).size, failed: tgRows.filter((r) => r.status === 'failed').length,
      last: t ? { n: t.video, status: t.status, at: t.at, error: t.error, chat: t.chat } : null },
  };
}

// ---------- Tahlil ----------

/** Post turi bo'yicha so'raladigan ko'rsatkichlar (Instagram har turga har xil ruxsat beradi). */
const FEED_METRICS = ['reach', 'views', 'likes', 'comments', 'saved', 'shares', 'total_interactions', 'profile_visits', 'follows'];
const REEL_METRICS = ['reach', 'views', 'likes', 'comments', 'saved', 'shares', 'total_interactions', 'ig_reels_avg_watch_time', 'ig_reels_video_view_total_time'];
const BASIC_METRICS = ['reach', 'likes', 'comments', 'saved', 'shares'];
const STORY_METRICS = ['reach', 'views', 'replies', 'shares', 'follows', 'profile_visits', 'total_interactions'];
export type Metrics = Record<string, number>;

const parseInsights = (body: any): Metrics => {
  const out: Metrics = {};
  for (const m of body?.data ?? []) {
    const v = m?.total_value?.value ?? m?.values?.[0]?.value;
    if (typeof v === 'number') out[String(m.name)] = v;
  }
  return out;
};
/** `breakdown=…` javobi: [{ key, value }]. */
export const parseBreakdown = (body: any): { key: string; value: number }[] =>
  ((body?.data?.[0]?.total_value?.breakdowns?.[0]?.results ?? []) as any[])
    .map((r) => ({ key: (Array.isArray(r?.dimension_values) ? r.dimension_values : []).map(String).join(' · '), value: Number(r?.value) }))
    .filter((r) => r.key && Number.isFinite(r.value));
async function mediaInsights(api: IgApi, mediaId: string, reel: boolean): Promise<Metrics> {
  const tiers = reel ? [REEL_METRICS, FEED_METRICS, BASIC_METRICS] : [FEED_METRICS, BASIC_METRICS];
  for (let i = 0; ; i++) {
    try { return parseInsights(await api('GET', `/${mediaId}/insights`, { metric: tiers[i]!.join(',') })); }
    catch (e) { if (i >= tiers.length - 1) throw e; }
  }
}
/** Postning «hook»i — matnning birinchi qatori (Instagram lentada faqat shu ko'rinadi). */
export const hookOf = (caption: string | null | undefined): string => (String(caption ?? '').split('\n').map((s) => s.trim()).find(Boolean) ?? '').slice(0, 140);

const MEDIA_FIELDS = 'id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count';
/** Profil postlari: 90 kun ichidagi, ko'pi bilan 100 ta (sahifalab). */
async function listMedia(api: IgApi, igId: string, now: number): Promise<any[]> {
  const out: any[] = [];
  let after: string | undefined;
  for (let page = 0; page < 4 && out.length < 100; page++) {
    const r = await api('GET', `/${igId}/media`, { fields: MEDIA_FIELDS, limit: 50, ...(after ? { after } : {}) });
    const data: any[] = Array.isArray(r?.data) ? r.data : [];
    out.push(...data);
    after = r?.paging?.next ? r?.paging?.cursors?.after : undefined;
    const last = data[data.length - 1];
    if (!after || !data.length || now - (Date.parse(String(last?.timestamp ?? '')) || now) > 90 * DAY) break;
  }
  return out.slice(0, 100);
}
/** Collab hammualliflari (username). API bermasa — null. */
async function collaborators(api: IgApi, mediaId: string): Promise<string[]> {
  const r = await api('GET', `/${mediaId}/collaborators`, { fields: 'id,username,invite_status' });
  return ((r?.data ?? []) as any[]).filter((c) => !c?.invite_status || String(c.invite_status).toUpperCase() === 'ACCEPTED').map((c) => String(c?.username ?? c?.id ?? '')).filter(Boolean);
}
const upsertMedia = (db: DatabaseSync, m: any, at: number, metrics: Metrics, collab: string[] | null, now: number) =>
  db.prepare(`INSERT INTO ig_media(media_id,ours,hook,caption,media_type,product_type,permalink,posted_at,metrics,collab,updated_at) VALUES(?,0,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(media_id) DO UPDATE SET caption=COALESCE(excluded.caption, ig_media.caption), hook=CASE WHEN ig_media.ours=1 THEN ig_media.hook ELSE excluded.hook END,
      media_type=excluded.media_type, product_type=excluded.product_type, permalink=COALESCE(excluded.permalink, ig_media.permalink), posted_at=excluded.posted_at,
      metrics=excluded.metrics, collab=COALESCE(excluded.collab, ig_media.collab), updated_at=excluded.updated_at`)
    .run(String(m.id), hookOf(m.caption), m.caption ?? null, m.media_type ?? null, m.media_product_type ?? null, m.permalink ?? null, at, JSON.stringify(metrics), collab ? JSON.stringify(collab) : null, now);

const SYNC_EVERY = 6 * HOUR;
const STORY_SYNC_EVERY = HOUR;
/** Profildagi postlar (bizniki ham, qo'lda qo'yilganlar ham, collab), akkauntning kunlik ko'rsatkichlari, qamrov manbai va auditoriya. */
export async function syncInsights(db: DatabaseSync, d: IgDeps, now = Date.now()): Promise<{ media: number }> {
  const token = currentToken(db, d.cfg.token, now).token;
  const api = makeApi(token, d.cfg.version, d.fetch);
  const acc = await resolveAccount(db, api, d.cfg, token, now, true);
  const list = await listMedia(api, acc.id, now);
  let n = 0, collabApi = getState<string>(db, 'collab_api')?.value ?? null;
  const known = new Map((db.prepare('SELECT media_id, collab FROM ig_media').all() as { media_id: string; collab: string | null }[]).map((r) => [String(r.media_id), r.collab]));
  for (const m of list) {
    const at = Date.parse(String(m.timestamp ?? '')) || now;
    if (m.media_product_type === 'STORY' || now - at > 90 * DAY) continue;
    const reel = m.media_product_type === 'REELS' || m.media_type === 'VIDEO';
    let metrics: Metrics = {};
    try { metrics = await mediaInsights(api, String(m.id), reel); }
    catch { metrics = {}; }
    if (metrics.likes === undefined && typeof m.like_count === 'number') metrics.likes = m.like_count;
    if (metrics.comments === undefined && typeof m.comments_count === 'number') metrics.comments = m.comments_count;
    let collab: string[] | null = null;
    if (collabApi !== 'unsupported' && (known.get(String(m.id)) ?? null) === null) {
      try { collab = await collaborators(api, String(m.id)); collabApi = 'ok'; }
      catch { collabApi = 'unsupported'; }
    }
    upsertMedia(db, m, at, metrics, collab, now);
    n++;
  }
  if (collabApi) setState(db, 'collab_api', collabApi, now);
  let daily: Metrics = {};
  try { daily = parseInsights(await api('GET', `/${acc.id}/insights`, { metric: ACCOUNT_METRICS.join(','), period: 'day', metric_type: 'total_value' })); }
  catch {
    try { daily = parseInsights(await api('GET', `/${acc.id}/insights`, { metric: 'reach,accounts_engaged', period: 'day', metric_type: 'total_value' })); } catch { daily = {}; }
  }
  db.prepare(`INSERT INTO ig_account_daily(day,followers,media_count,metrics,at) VALUES(?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET followers=excluded.followers,
    media_count=excluded.media_count, metrics=excluded.metrics, at=excluded.at`).run(tzDay(now), acc.followers ?? null, acc.mediaCount ?? null, JSON.stringify(daily), now);
  // Qamrov kimdan: obunachilar va yangi odamlar (oxirgi 7 kun)
  try {
    const r = parseBreakdown(await api('GET', `/${acc.id}/insights`, { metric: 'reach', period: 'day', metric_type: 'total_value', breakdown: 'follow_type',
      since: Math.floor((now - 7 * DAY) / 1000), until: Math.floor(now / 1000) }));
    const get = (k: string) => r.find((x) => x.key.toUpperCase() === k)?.value ?? 0;
    if (r.length) setState(db, 'reach_split', { followers: get('FOLLOWER'), nonFollowers: get('NON_FOLLOWER') }, now);
  } catch { /* bu ko'rsatkich hamma akkauntda yo'q */ }
  // Auditoriya: kuniga bir marta (Instagram 100+ obunachida beradi)
  const demo = getState(db, 'demographics');
  if (!demo || now - demo.at >= DAY) {
    const out: Record<string, { key: string; value: number }[]> = {};
    let error: string | null = null;
    for (const b of ['age', 'gender', 'city', 'country']) {
      try {
        out[b] = parseBreakdown(await api('GET', `/${acc.id}/insights`, { metric: 'follower_demographics', period: 'lifetime', metric_type: 'total_value', timeframe: 'this_month', breakdown: b }))
          .sort((x, y) => y.value - x.value).slice(0, 8);
      } catch (e) { error = (e as Error).message.slice(0, 160); }
    }
    setState(db, 'demographics', Object.keys(out).length ? out : { error }, now);
  }
  setState(db, 'last_sync', { media: n }, now);
  return { media: n };
}

/** Stories faqat 24 soat ko'rinadi: har soatda ko'rsatkichlari (qamrov, javob, o'tkazib yuborish, chiqib ketish) olinadi. */
export async function syncStories(db: DatabaseSync, d: IgDeps, now = Date.now()): Promise<{ stories: number }> {
  const token = currentToken(db, d.cfg.token, now).token;
  const api = makeApi(token, d.cfg.version, d.fetch);
  const acc = await resolveAccount(db, api, d.cfg, token, now);
  const r = await api('GET', `/${acc.id}/stories`, { fields: 'id,caption,media_type,media_product_type,timestamp,permalink' });
  let n = 0;
  for (const m of (r?.data ?? []) as any[]) {
    const at = Date.parse(String(m.timestamp ?? '')) || now;
    let metrics: Metrics = {};
    try { metrics = parseInsights(await api('GET', `/${m.id}/insights`, { metric: STORY_METRICS.join(',') })); }
    catch { try { metrics = parseInsights(await api('GET', `/${m.id}/insights`, { metric: 'reach,replies' })); } catch { metrics = {}; } }
    try {
      for (const x of parseBreakdown(await api('GET', `/${m.id}/insights`, { metric: 'navigation', breakdown: 'story_navigation_action_type' })))
        metrics[`nav_${x.key.toLowerCase()}`] = x.value;
    } catch { /* ixtiyoriy */ }
    upsertMedia(db, { ...m, media_product_type: 'STORY' }, at, metrics, null, now);
    n++;
  }
  setState(db, 'last_story_sync', { stories: n }, now);
  return { stories: n };
}

/** Har 5 daqiqada: token yangilash, belgilangan soatda post va stories, har 6 soatda tahlil, har soatda stories tahlili. */
export async function igTick(db: DatabaseSync, d: IgDeps, now = Date.now()): Promise<{ posted: boolean; story: boolean; synced: boolean }> {
  const fetchImpl = d.fetch ?? (fetch as unknown as Fetch);
  await refreshTokenIfDue(db, d.cfg.token, fetchImpl, now).catch((e) => { setState(db, 'last_error', { where: 'token', message: (e as Error).message.slice(0, 300) }, now); });
  let posted = false, story = false;
  const s = igSettings(db);
  const hour = new Date(now + TZ_OFFSET_MS).getUTCHours();
  const slot = s.hours.indexOf(hour);
  if (s.enabled && slot >= 0) {
    const r = await postToInstagram(db, d, `${tzDay(now)}#${slot}`, igKindForDay(now, slot, s.hours.length), slot, now);
    posted = r.posted;
    if (r.error) console.warn('[instagram] post failed: %s', r.error);
  }
  const sslot = s.storyHours.indexOf(hour);
  if (s.enabled && s.stories && sslot >= 0) {
    const r = await postStory(db, d, `s:${tzDay(now)}#${sslot}`, sslot, now);
    story = r.posted;
    if (r.error) console.warn('[instagram] story failed: %s', r.error);
  }
  if (s.videos) {
    const v = await videoTick(db, d, now).catch((e) => { console.warn('[instagram] video tick: %s', (e as Error).message.slice(0, 300)); return { reel: false, story: false }; });
    posted = posted || v.reel; story = story || v.story;
  }
  if (s.videos) {
    const v2 = await videoTick2(db, d, now).catch((e) => { console.warn('[instagram] video2 tick: %s', (e as Error).message.slice(0, 300)); return { reel: false }; });
    posted = posted || v2.reel;
  }
  let synced = false;
  const last = getState(db, 'last_sync');
  if (!last || now - last.at >= SYNC_EVERY) {
    try { await syncInsights(db, d, now); synced = true; }
    catch (e) {
      setState(db, 'last_sync', { error: true }, now); setState(db, 'last_error', { where: 'sync', message: (e as Error).message.slice(0, 300) }, now);
      console.warn('[instagram] sync failed (%s): %s', tokenInfo(d.cfg.token), (e as Error).message.slice(0, 300));
    }
  }
  const lastS = getState(db, 'last_story_sync');
  if (!synced && getState(db, 'account') && (!lastS || now - lastS.at >= STORY_SYNC_EVERY)) {
    try { await syncStories(db, d, now); }
    catch (e) { setState(db, 'last_story_sync', { error: true }, now); console.warn('[instagram] story sync failed: %s', (e as Error).message.slice(0, 300)); }
  }
  return { posted, story, synced };
}

// ---------- Hisobot ----------

export interface MediaRow {
  mediaId: string; ours: boolean; kind: string | null; hookId: string | null; hook: string; type: string; permalink: string | null; postedAt: number;
  metrics: Metrics; saveRate: number | null; engagementRate: number | null; collab: string[] | null;
}
export interface HookRow { hook: string; hookId: string | null; posts: number; reach: number; saved: number; shares: number; avgReach: number; saveRate: number | null; engagementRate: number | null }
export interface GroupRow { key: string; posts: number; avgReach: number; avgViews: number | null; saveRate: number | null; shareRate: number | null; engagementRate: number | null; avgWatchSec: number | null }
export interface StoryRow { mediaId: string; ours: boolean; hook: string; postedAt: number; reach: number | null; views: number | null; replies: number | null; shares: number | null;
  follows: number | null; tapForward: number | null; tapBack: number | null; exits: number | null; swipeForward: number | null; exitRate: number | null }
/** Maslahat: kod + qiymatlar (matnini admin panel o'z tilida chiqaradi). */
export interface IgTip { code: string; params: (string | number)[]; level: 'good' | 'warn' | 'info' }
export interface IgAnalytics {
  account: IgAccount | null;
  followers: { now: number | null; d7: number | null; d30: number | null };
  days: { day: string; followers: number | null; reach: number | null; views: number | null; profileViews: number | null }[];
  media: MediaRow[]; hooks: HookRow[]; kinds: { kind: string; posts: number; avgReach: number; saveRate: number | null }[];
  summary: { posts: number; measured: number; perWeek: number; avgReach: number; avgViews: number | null; saveRate: number | null; shareRate: number | null; engagementRate: number | null; follows: number; profileVisits: number };
  formats: GroupRow[]; sources: GroupRow[]; hours: { hour: number; posts: number; avgReach: number }[];
  stories: StoryRow[]; storySummary: { count: number; avgReach: number | null; exitRate: number | null; replies: number };
  reachSplit: { followers: number; nonFollowers: number; nonFollowerPct: number | null } | null;
  demographics: { age?: { key: string; value: number }[]; gender?: { key: string; value: number }[]; city?: { key: string; value: number }[]; country?: { key: string; value: number }[]; error?: string | null } | null;
  collabApi: string | null; tips: IgTip[];
}
const rate = (a: number, b: number): number | null => b > 0 ? Math.round((a / b) * 10_000) / 100 : null;
const engaged = (m: Metrics) => (m.likes ?? 0) + (m.comments ?? 0) + (m.saved ?? 0) + (m.shares ?? 0);
const avg = (xs: number[]): number | null => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const round1 = (x: number) => Math.round(x * 10) / 10;
const fmtType = (r: { product_type?: string | null; media_type?: string | null }) =>
  r.product_type === 'REELS' || r.media_type === 'VIDEO' ? 'REELS' : r.media_type === 'CAROUSEL_ALBUM' ? 'CAROUSEL_ALBUM' : 'IMAGE';
function group(key: string, rows: MediaRow[]): GroupRow {
  const m = rows.map((x) => x.metrics), reach = m.reduce((a, x) => a + (x.reach ?? 0), 0);
  const views = m.filter((x) => typeof x.views === 'number').map((x) => x.views!);
  const watch = m.filter((x) => typeof x.ig_reels_avg_watch_time === 'number').map((x) => x.ig_reels_avg_watch_time! / 1000);
  const a = avg(views), w = avg(watch);
  return { key, posts: rows.length, avgReach: rows.length ? Math.round(reach / rows.length) : 0, avgViews: a == null ? null : Math.round(a),
    saveRate: rate(m.reduce((s, x) => s + (x.saved ?? 0), 0), reach), shareRate: rate(m.reduce((s, x) => s + (x.shares ?? 0), 0), reach),
    engagementRate: rate(m.reduce((s, x) => s + engaged(x), 0), reach), avgWatchSec: w == null ? null : round1(w) };
}

export function igAnalytics(db: DatabaseSync, now = Date.now()): IgAnalytics {
  const account = getState<IgAccount>(db, 'account')?.value ?? null;
  const days = (db.prepare('SELECT day, followers, metrics FROM ig_account_daily WHERE day>=? ORDER BY day').all(tzDay(now - 30 * DAY)) as { day: string; followers: number | null; metrics: string }[])
    .map((r) => { let m: Metrics = {}; try { m = JSON.parse(r.metrics); } catch { /* bo'sh */ } return { day: r.day, followers: r.followers ?? null, reach: m.reach ?? null, views: m.views ?? null, profileViews: m.profile_views ?? null }; });
  const followersAt = (ago: number) => { const day = tzDay(now - ago * DAY); return [...days].reverse().find((x) => x.day <= day && x.followers != null)?.followers ?? null; };
  const rows = db.prepare('SELECT * FROM ig_media WHERE posted_at>=? ORDER BY posted_at DESC LIMIT 300').all(now - 90 * DAY) as any[];
  const toRow = (r: any): MediaRow => {
    let m: Metrics = {}; try { m = JSON.parse(r.metrics); } catch { /* bo'sh */ }
    let collab: string[] | null = null; try { collab = r.collab ? JSON.parse(r.collab) : null; } catch { collab = null; }
    return { mediaId: String(r.media_id), ours: !!r.ours, kind: r.kind ?? null, hookId: r.hook_id ?? null, hook: String(r.hook ?? ''), type: fmtType(r),
      permalink: r.permalink ?? null, postedAt: Number(r.posted_at), metrics: m, saveRate: rate(m.saved ?? 0, m.reach ?? 0), engagementRate: rate(engaged(m), m.reach ?? 0), collab };
  };
  const captions = new Map(rows.map((r) => [String(r.media_id), String(r.caption ?? '')]));
  const media = rows.filter((r) => r.product_type !== 'STORY').map(toRow);
  // Hooklar: bizning postlarda hook_id bo'yicha (bir xil karta), qo'lda qo'yilganlarda birinchi qator bo'yicha. Qamrovi hali yo'q (yangi) postlar hisobga olinmaydi.
  const hookMap = new Map<string, HookRow & { eng: number }>();
  const kindMap = new Map<string, { kind: string; posts: number; reach: number; saved: number }>();
  for (const x of media) {
    const reach = x.metrics.reach ?? 0;
    if (!reach || !x.hook) continue;
    const key = x.hookId ?? `t:${x.hook}`;
    const h = hookMap.get(key) ?? { hook: x.hook, hookId: x.hookId, posts: 0, reach: 0, saved: 0, shares: 0, avgReach: 0, saveRate: null, engagementRate: null, eng: 0 };
    h.posts++; h.reach += reach; h.saved += x.metrics.saved ?? 0; h.shares += x.metrics.shares ?? 0; h.eng += engaged(x.metrics);
    hookMap.set(key, h);
    if (x.kind) { const k = kindMap.get(x.kind) ?? { kind: x.kind, posts: 0, reach: 0, saved: 0 }; k.posts++; k.reach += reach; k.saved += x.metrics.saved ?? 0; kindMap.set(x.kind, k); }
  }
  const hooks = [...hookMap.values()].map(({ eng, ...h }) => ({ ...h, avgReach: Math.round(h.reach / h.posts), saveRate: rate(h.saved, h.reach), engagementRate: rate(eng, h.reach) }))
    .sort((a, b) => (b.engagementRate ?? 0) - (a.engagementRate ?? 0) || b.avgReach - a.avgReach).slice(0, 15);
  const kinds = [...kindMap.values()].map((k) => ({ kind: k.kind, posts: k.posts, avgReach: Math.round(k.reach / k.posts), saveRate: rate(k.saved, k.reach) })).sort((a, b) => b.avgReach - a.avgReach);

  // Oxirgi 30 kun: umumiy, format, manba (avto / o'zingiz / collab), soat
  const last30 = media.filter((x) => now - x.postedAt <= 30 * DAY);
  const measured = last30.filter((x) => (x.metrics.reach ?? 0) > 0);
  const all = group('all', measured);
  const summary = { posts: last30.length, measured: measured.length, perWeek: round1(last30.length / (30 / 7)), avgReach: all.avgReach, avgViews: all.avgViews,
    saveRate: all.saveRate, shareRate: all.shareRate, engagementRate: all.engagementRate,
    follows: measured.reduce((a, x) => a + (x.metrics.follows ?? 0), 0), profileVisits: measured.reduce((a, x) => a + (x.metrics.profile_visits ?? 0), 0) };
  const byKey = (f: (x: MediaRow) => string) => {
    const m = new Map<string, MediaRow[]>();
    for (const x of measured) { const k = f(x); m.set(k, [...(m.get(k) ?? []), x]); }
    return [...m.entries()].map(([k, xs]) => group(k, xs)).sort((a, b) => b.avgReach - a.avgReach);
  };
  const formats = byKey((x) => x.type);
  const sources = byKey((x) => x.collab?.length ? 'collab' : x.ours ? 'auto' : 'manual');
  const hm = new Map<number, number[]>();
  for (const x of measured) { const h = new Date(x.postedAt + TZ_OFFSET_MS).getUTCHours(); hm.set(h, [...(hm.get(h) ?? []), x.metrics.reach ?? 0]); }
  const hours = [...hm.entries()].map(([hour, rs]) => ({ hour, posts: rs.length, avgReach: Math.round(avg(rs)!) })).sort((a, b) => a.hour - b.hour);

  // Stories (oxirgi 14 kun)
  const stories: StoryRow[] = rows.filter((r) => r.product_type === 'STORY' && now - Number(r.posted_at) <= 14 * DAY).map((r) => {
    const x = toRow(r).metrics, v = (k: string) => typeof x[k] === 'number' ? x[k]! : null;
    const exits = v('nav_tap_exit'), base = v('views') ?? v('reach');
    return { mediaId: String(r.media_id), ours: !!r.ours, hook: String(r.hook ?? ''), postedAt: Number(r.posted_at), reach: v('reach'), views: v('views'), replies: v('replies'),
      shares: v('shares'), follows: v('follows'), tapForward: v('nav_tap_forward'), tapBack: v('nav_tap_back'), exits, swipeForward: v('nav_swipe_forward'),
      exitRate: exits != null && base ? rate(exits, base) : null };
  });
  const sReach = stories.filter((x) => x.reach != null).map((x) => x.reach!);
  const exitRates = stories.filter((x) => x.exitRate != null).map((x) => x.exitRate!);
  const storySummary = { count: stories.length, avgReach: sReach.length ? Math.round(avg(sReach)!) : null, exitRate: exitRates.length ? round1(avg(exitRates)!) : null,
    replies: stories.reduce((a, x) => a + (x.replies ?? 0), 0) };

  const split = getState<{ followers: number; nonFollowers: number }>(db, 'reach_split')?.value ?? null;
  const reachSplit = split ? { ...split, nonFollowerPct: rate(split.nonFollowers, split.followers + split.nonFollowers) } : null;
  const demographics = getState<IgAnalytics['demographics']>(db, 'demographics')?.value ?? null;
  const collabApi = getState<string>(db, 'collab_api')?.value ?? null;
  const followers = { now: account?.followers ?? followersAt(0), d7: followersAt(7), d30: followersAt(30) };

  // Maslahatlar (chegaralar taxminiy, umumiy tajribadan)
  const tips: IgTip[] = [];
  const lastPost = media[0]?.postedAt ?? null;
  const gapDays = lastPost == null ? null : Math.floor((now - lastPost) / DAY);
  if (gapDays == null || gapDays >= 3) tips.push({ code: 'gap', params: [gapDays ?? 0], level: 'warn' });
  if (measured.length < 3) tips.push({ code: 'no_data', params: [measured.length], level: 'info' });
  else {
    const reels = measured.filter((x) => x.type === 'REELS').length;
    if (reels / measured.length < 0.3) tips.push({ code: 'reels_few', params: [reels, measured.length], level: 'warn' });
    const fm = formats.filter((f) => f.posts >= 2);
    if (fm.length >= 2 && fm[1]!.avgReach > 0 && fm[0]!.avgReach >= 1.3 * fm[1]!.avgReach) tips.push({ code: 'format_best', params: [fm[0]!.key, round1(fm[0]!.avgReach / fm[1]!.avgReach)], level: 'good' });
    const rf = formats.find((f) => f.key === 'REELS');
    if (rf?.avgWatchSec != null && rf.avgWatchSec < 3) tips.push({ code: 'watch_low', params: [rf.avgWatchSec], level: 'warn' });
    if (summary.saveRate != null && summary.saveRate < 1) tips.push({ code: 'save_low', params: [summary.saveRate], level: 'warn' });
    if (summary.shareRate != null && summary.shareRate < 0.5) tips.push({ code: 'share_low', params: [summary.shareRate], level: 'warn' });
    const hs = hours.filter((h) => h.posts >= 2).sort((a, b) => b.avgReach - a.avgReach);
    if (hs.length >= 2) tips.push({ code: 'best_hour', params: [hs[0]!.hour], level: 'good' });
    if (summary.profileVisits >= 20 && summary.follows / summary.profileVisits < 0.05) tips.push({ code: 'profile_conv', params: [rate(summary.follows, summary.profileVisits) ?? 0], level: 'warn' });
    const manual = measured.filter((x) => !x.ours);
    const hookLen = avg(manual.map((x) => x.hook.length).filter((n) => n > 0));
    if (manual.length >= 2 && hookLen != null && hookLen > 90) tips.push({ code: 'caption_hook_long', params: [Math.round(hookLen)], level: 'warn' });
    const tags = avg(manual.map((x) => (captions.get(x.mediaId)?.match(/#[\p{L}\p{N}_]+/gu) ?? []).length));
    if (manual.length >= 2 && tags != null && tags > 10) tips.push({ code: 'hashtags_many', params: [Math.round(tags)], level: 'warn' });
  }
  const collabRow = sources.find((x) => x.key === 'collab'), own = sources.find((x) => x.key === 'manual') ?? sources.find((x) => x.key === 'auto');
  if (collabApi === 'ok' && !collabRow) tips.push({ code: 'collab_none', params: [], level: 'info' });
  if (collabRow && own && own.avgReach > 0 && collabRow.avgReach >= 1.2 * own.avgReach) tips.push({ code: 'collab_good', params: [round1(collabRow.avgReach / own.avgReach)], level: 'good' });
  if (reachSplit?.nonFollowerPct != null && reachSplit.nonFollowerPct < 30) tips.push({ code: 'non_followers_low', params: [reachSplit.nonFollowerPct], level: 'warn' });
  if (followers.now != null && followers.d30 != null && followers.now - followers.d30 <= 0) tips.push({ code: 'followers_flat', params: [followers.now - followers.d30], level: 'warn' });
  const recentStories = stories.filter((x) => now - x.postedAt <= 7 * DAY).length;
  if (!recentStories) tips.push({ code: 'story_none', params: [], level: 'info' });
  if (storySummary.count >= 5 && storySummary.exitRate != null && storySummary.exitRate > 25) tips.push({ code: 'story_exits', params: [storySummary.exitRate], level: 'warn' });
  if (storySummary.count >= 5 && storySummary.replies === 0) tips.push({ code: 'story_replies_low', params: [], level: 'info' });

  return { account, followers, days, media: media.slice(0, 30), hooks, kinds, summary, formats, sources, hours, stories: stories.slice(0, 30), storySummary,
    reachSplit, demographics, collabApi, tips };
}

// ---------- Admin ----------

export interface IgAdminView {
  configured: boolean; tokenKind: TokenKind | null; settings: IgSettings;
  preview: { kind: IgKind; hour: number; day: string; hook: string; caption: string; image: string };
  storyPreview: { slot: number; kind: StoryKind; hour: number; day: string; hook: string; image: string }[];
  posts: { id: string; at: number; kind: string; surface: Surface; hook: string; status: string; error: string | null; permalink: string | null }[];
  lastError: { where: string; message: string; at: number } | null; lastSyncAt: number | null; lastStorySyncAt: number | null; analytics: IgAnalytics;
}
/** Admin paneli: ulanish holati, navbatdagi post va stories namunasi, oxirgi chiqqanlar holati va tahlil (hech narsa yuborilmaydi). */
export function igAdminView(db: DatabaseSync, cfg: IgConfig | null, now = Date.now()): IgAdminView {
  const settings = igSettings(db);
  const hourNow = new Date(now + TZ_OFFSET_MS).getUTCHours();
  let at = now, slot = settings.hours.findIndex((h) => h > hourNow);
  if (slot < 0) { at = now + DAY; slot = 0; }
  const kind = igKindForDay(at, slot, settings.hours.length);
  const prev = unrevealed(db);
  const p = buildIgPost(kind, { now: at, slot, recentQuestions: recentQuestionIds(db), prevAnswer: prev?.text });
  const sAt = settings.storyHours.some((h) => h > hourNow) ? now : now + DAY;
  const storyPreview = settings.storyHours.map((hour, i) => {
    const st = buildIgStory(i, sAt);
    return { slot: i, kind: st.kind as StoryKind, hour, day: tzDay(sAt), hook: st.hook, image: `/ig/${st.image}` };
  });
  const err = getState<{ where: string; message: string }>(db, 'last_error');
  const sync = getState<{ media?: number; error?: boolean }>(db, 'last_sync');
  const ssync = getState<{ stories?: number; error?: boolean }>(db, 'last_story_sync');
  const posts = (db.prepare('SELECT id, at, kind, surface, hook, status, error, permalink FROM ig_posts ORDER BY at DESC LIMIT 20').all() as any[])
    .map((r) => ({ id: String(r.id), at: Number(r.at), kind: String(r.kind), surface: (r.surface === 'story' ? 'story' : 'feed') as Surface, hook: String(r.hook), status: String(r.status), error: r.error ?? null, permalink: r.permalink ?? null }));
  return {
    configured: !!cfg, tokenKind: cfg ? tokenKind(cfg.token) : null, settings,
    preview: { kind, hour: settings.hours[slot]!, day: tzDay(at), hook: p.hook, caption: p.caption, image: `/ig/${p.image}` }, storyPreview,
    posts, lastError: err ? { ...err.value, at: err.at } : null, lastSyncAt: sync && !sync.value.error ? sync.at : null,
    lastStorySyncAt: ssync && !ssync.value.error ? ssync.at : null, analytics: igAnalytics(db, now),
  };
}

/** Qo'lda: hozir bitta post (navbatdagi namuna turi bilan). */
export async function igPostNow(db: DatabaseSync, d: IgDeps, now = Date.now()) {
  const v = igAdminView(db, d.cfg, now);
  return postToInstagram(db, d, `now-${now}`, v.preview.kind, 0, now);
}
/** Qo'lda: hozir bitta stories (bugungi navbatdagisi). */
export async function igStoryNow(db: DatabaseSync, d: IgDeps, now = Date.now()) {
  const s = igSettings(db);
  const hourNow = new Date(now + TZ_OFFSET_MS).getUTCHours();
  const next = s.storyHours.findIndex((h) => h > hourNow);
  return postStory(db, d, `snow-${now}`, next < 0 ? 0 : next, now);
}
