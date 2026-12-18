// Instagram: kunlik postlar va profil tahlili (egasi, 2026-12-17: «instagramimni ham ulab unga ham post chiqaradigan qila olasanmi?»,
// «to'liq analizlari, hooklar … aniq kuzatishing kerak … admin panelda ijtimoiy tarmoqlar bo'yicha tahlil»).
// Telegram kunlik xabari bilan bir xil navbat (kindForDay), lekin Instagram uchun: har postda rasm (public/ig/ dagi tayyor karta),
// havolalar bosilmaydi (bot havolasi profilda), tugmalar yo'q — savolga javob izohda, to'g'ri javob keyingi postda.
// Ulanish: Railway'da INSTAGRAM_ACCESS_TOKEN (Instagram Login tokeni «IG…» yoki Facebook Page tokeni «EAA…»), ixtiyoriy INSTAGRAM_USER_ID.
// Standart holatda o'chiq: admin paneldan yoqilmaguncha hech narsa chiqmaydi. Tahlil (qamrov, saqlash, ulashish, hooklar) yoqilmasa ham yig'iladi.
import type { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { TZ_OFFSET_MS, tzDay } from './day';
import { cleanHours, kindForDay, type DailyKind } from './dailyPost';

const DAY = 86_400_000;
const HOUR = 3_600_000;

interface CtaCopy { kind: DailyKind; file: string; hook: string; body: string }
interface QCopy { id: string; kind: 'q_blank' | 'q_tr'; prompt: string; ask: string; options: string[]; correct: number; reveal: string; key: string }
interface Copy {
  hashtags: string; cta: CtaCopy[]; questions: QCopy[];
  text: { questionHook: Record<'q_blank' | 'q_tr', string>; answerHint: string; prevAnswer: string; cta: string; ctaGame: string };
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

export interface IgSettings { enabled: boolean; hours: number[] }
export const IG_DEFAULT_HOURS = [20];
export function igSettings(db: DatabaseSync): IgSettings {
  const r = db.prepare('SELECT enabled, hours FROM ig_settings WHERE id=1').get() as { enabled: number; hours: string } | undefined;
  if (!r) return { enabled: false, hours: [...IG_DEFAULT_HOURS] };
  let hours = [...IG_DEFAULT_HOURS];
  try { hours = cleanHours(JSON.parse(r.hours)); } catch { /* buzilgan qiymat: standart */ }
  return { enabled: !!r.enabled, hours };
}
export function updateIgSettings(db: DatabaseSync, patch: Record<string, unknown>, now = Date.now()): IgSettings {
  const old = igSettings(db);
  const s: IgSettings = { enabled: patch.enabled === undefined ? old.enabled : patch.enabled === true, hours: patch.hours === undefined ? old.hours : cleanHours(patch.hours) };
  db.prepare(`INSERT INTO ig_settings(id,enabled,hours,updated_at) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled, hours=excluded.hours, updated_at=excluded.updated_at`)
    .run(Number(s.enabled), JSON.stringify(s.hours), now);
  return s;
}

// ---------- Post ----------

export interface IgQuestion { id: string; correct: number; letter: string; answer: string; reveal: string }
export interface IgPost { kind: DailyKind; hookId: string; hook: string; image: string; caption: string; q?: IgQuestion }
const LETTERS = 'ABCD';
const daySeed = (now: number, salt: number) => (Math.floor((now + TZ_OFFSET_MS) / DAY) * 7919 + salt) >>> 0;

/** Navbatdagi savol: oxirgi ishlatilganlardan (yangisi birinchi) qolmaganini, bo'lmasa eng uzoq ishlatilmaganini oladi. */
export function pickQuestion(kind: 'q_blank' | 'q_tr', recent: readonly string[]): QCopy {
  const pool = COPY.questions.filter((q) => q.kind === kind);
  const fresh = pool.find((q) => !recent.includes(q.id));
  if (fresh) return fresh;
  return [...pool].sort((a, b) => recent.indexOf(b.id) - recent.indexOf(a.id))[0]!;
}

export interface BuildCtx { now: number; slot: number; recentQuestions: readonly string[]; prevAnswer?: string }
export function buildIgPost(kind: DailyKind, ctx: BuildCtx): IgPost {
  const t = COPY.text;
  const tail = (lines: (string | undefined)[]) => lines.filter(Boolean).join('\n\n');
  const prev = ctx.prevAnswer ? t.prevAnswer.replace('{0}', ctx.prevAnswer) : undefined;
  if (kind === 'q_blank' || kind === 'q_tr') {
    const q = pickQuestion(kind, ctx.recentQuestions);
    const hook = t.questionHook[kind];
    const opts = q.options.map((o, i) => `${LETTERS[i]}) ${o}`).join('\n');
    const caption = tail([hook, `${q.prompt}\n${q.ask}`, opts, t.answerHint, prev, t.cta, COPY.hashtags]);
    const letter = LETTERS[q.correct]!;
    return { kind, hookId: `${kind}:card`, hook, image: `q/${q.id}.jpg`, caption, q: { id: q.id, correct: q.correct, letter, answer: q.options[q.correct]!, reveal: q.reveal } };
  }
  const variants = COPY.cta.filter((c) => c.kind === kind);
  const c = variants[daySeed(ctx.now, ctx.slot) % variants.length]!;
  const caption = tail([c.hook, c.body, prev, kind === 'game' ? t.ctaGame : t.cta, COPY.hashtags]);
  return { kind, hookId: `${kind}:${c.file.replace(/\.jpg$/, '')}`, hook: c.hook, image: c.file, caption };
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

/** Rasm konteyneri → tayyor bo'lishini kutish → nashr. */
export async function publishImage(api: IgApi, igId: string, imageUrl: string, caption: string, sleep = realSleep): Promise<{ containerId: string; mediaId: string }> {
  const c = await api('POST', `/${igId}/media`, { image_url: imageUrl, caption });
  const containerId = String(c?.id ?? '');
  if (!containerId) throw new IgError('media container was not created');
  for (let i = 0; ; i++) {
    const s = await api('GET', `/${containerId}`, { fields: 'status_code' });
    const code = String(s?.status_code ?? '');
    if (code === 'FINISHED') break;
    if (code === 'ERROR' || code === 'EXPIRED') throw new IgError(`image was not accepted (${code})`);
    if (i >= 20) throw new IgError('image container not ready (timeout)');
    await sleep(3000);
  }
  const m = await api('POST', `/${igId}/media_publish`, { creation_id: containerId });
  const mediaId = String(m?.id ?? '');
  if (!mediaId) throw new IgError('publish response had no id');
  return { containerId, mediaId };
}

const MAX_ATTEMPTS = 3;
/**
 * Bitta postni chiqaradi. `slotKey` takrorlanmaydi (kun#slot yoki qo'lda «now-…»). Nashr so'rovi yuborilib javob kelmasa
 * (tarmoq) — «unknown»: qayta urinilmaydi, chunki post chiqqan bo'lishi mumkin (ikki marta chiqmasin).
 */
export async function postToInstagram(db: DatabaseSync, d: IgDeps, slotKey: string, kind: DailyKind, slot: number, now = Date.now()): Promise<{ posted: boolean; id?: string; mediaId?: string; error?: string }> {
  const old = db.prepare('SELECT id, status, attempts FROM ig_posts WHERE slot_key=?').get(slotKey) as { id: string; status: string; attempts: number } | undefined;
  if (old && (old.status !== 'failed' || old.attempts >= MAX_ATTEMPTS)) return { posted: false };
  const prev = unrevealed(db);
  const post = buildIgPost(kind, { now, slot, recentQuestions: recentQuestionIds(db), prevAnswer: prev?.text });
  const id = old?.id ?? randomBytes(6).toString('hex');
  if (old) {
    const r = db.prepare("UPDATE ig_posts SET status='pending', attempts=attempts+1, kind=?, hook_id=?, hook=?, image=?, caption=?, q=?, error=NULL, at=? WHERE id=? AND status='failed'")
      .run(post.kind, post.hookId, post.hook, post.image, post.caption, post.q ? JSON.stringify(post.q) : null, now, id);
    if (!r.changes) return { posted: false };
  } else {
    const r = db.prepare("INSERT OR IGNORE INTO ig_posts(id,slot_key,kind,hook_id,hook,image,caption,q,status,at) VALUES(?,?,?,?,?,?,?,?,'pending',?)")
      .run(id, slotKey, post.kind, post.hookId, post.hook, post.image, post.caption, post.q ? JSON.stringify(post.q) : null, now);
    if (!r.changes) return { posted: false };
  }
  const token = currentToken(db, d.cfg.token, now).token;
  const api = makeApi(token, d.cfg.version, d.fetch);
  let stage = 'prepare' as 'prepare' | 'publish';
  try {
    const acc = await resolveAccount(db, api, d.cfg, token, now);
    const imageUrl = `${d.cfg.publicUrl}/ig/${post.image}`;
    const guarded: IgApi = (m, p, params) => { if (p.endsWith('/media_publish')) stage = 'publish'; return api(m, p, params); };
    const { containerId, mediaId } = await publishImage(guarded, acc.id, imageUrl, post.caption, d.sleep);
    const link = await api('GET', `/${mediaId}`, { fields: 'permalink' }).then((x) => String(x?.permalink ?? '') || null).catch(() => null);
    db.prepare("UPDATE ig_posts SET status='published', container_id=?, media_id=?, permalink=? WHERE id=?").run(containerId, mediaId, link, id);
    if (prev) db.prepare('UPDATE ig_posts SET revealed=1 WHERE id=?').run(prev.id);
    db.prepare(`INSERT INTO ig_media(media_id,ours,kind,hook_id,hook,caption,media_type,product_type,permalink,posted_at,updated_at) VALUES(?,1,?,?,?,?,'IMAGE','FEED',?,?,?)
      ON CONFLICT(media_id) DO UPDATE SET ours=1, kind=excluded.kind, hook_id=excluded.hook_id, hook=excluded.hook`).run(mediaId, post.kind, post.hookId, post.hook, post.caption, link, now, now);
    clearState(db, 'last_error');
    return { posted: true, id, mediaId };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    db.prepare('UPDATE ig_posts SET status=?, error=? WHERE id=?').run(stage === 'publish' ? 'unknown' : 'failed', msg, id);
    setState(db, 'last_error', { where: 'post', message: msg }, now);
    return { posted: false, id, error: msg };
  }
}

// ---------- Tahlil ----------

/** Post turi bo'yicha so'raladigan ko'rsatkichlar (Instagram har turga har xil ruxsat beradi). */
const FEED_METRICS = ['reach', 'views', 'likes', 'comments', 'saved', 'shares', 'total_interactions', 'profile_visits', 'follows'];
const REEL_METRICS = ['reach', 'views', 'likes', 'comments', 'saved', 'shares', 'total_interactions', 'ig_reels_avg_watch_time', 'ig_reels_video_view_total_time'];
const BASIC_METRICS = ['reach', 'likes', 'comments', 'saved', 'shares'];
export type Metrics = Record<string, number>;

const parseInsights = (body: any): Metrics => {
  const out: Metrics = {};
  for (const m of body?.data ?? []) {
    const v = m?.total_value?.value ?? m?.values?.[0]?.value;
    if (typeof v === 'number') out[String(m.name)] = v;
  }
  return out;
};
async function mediaInsights(api: IgApi, mediaId: string, reel: boolean): Promise<Metrics> {
  try { return parseInsights(await api('GET', `/${mediaId}/insights`, { metric: (reel ? REEL_METRICS : FEED_METRICS).join(',') })); }
  catch { return parseInsights(await api('GET', `/${mediaId}/insights`, { metric: BASIC_METRICS.join(',') })); }
}
/** Postning «hook»i — matnning birinchi qatori (Instagram lentada faqat shu ko'rinadi). */
export const hookOf = (caption: string | null | undefined): string => (String(caption ?? '').split('\n').map((s) => s.trim()).find(Boolean) ?? '').slice(0, 140);

const SYNC_EVERY = 6 * HOUR;
/** Profildagi oxirgi postlar (bizniki ham, qo'lda qo'yilganlar ham) va akkauntning kunlik ko'rsatkichlari. */
export async function syncInsights(db: DatabaseSync, d: IgDeps, now = Date.now()): Promise<{ media: number }> {
  const token = currentToken(db, d.cfg.token, now).token;
  const api = makeApi(token, d.cfg.version, d.fetch);
  const acc = await resolveAccount(db, api, d.cfg, token, now, true);
  const list = await api('GET', `/${acc.id}/media`, { fields: 'id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count', limit: 30 });
  let n = 0;
  for (const m of list?.data ?? []) {
    const at = Date.parse(String(m.timestamp ?? '')) || now;
    if (m.media_product_type === 'STORY' || now - at > 90 * DAY) continue;
    const reel = m.media_product_type === 'REELS' || m.media_type === 'VIDEO';
    let metrics: Metrics = {};
    try { metrics = await mediaInsights(api, String(m.id), reel); }
    catch { metrics = {}; }
    if (metrics.likes === undefined && typeof m.like_count === 'number') metrics.likes = m.like_count;
    if (metrics.comments === undefined && typeof m.comments_count === 'number') metrics.comments = m.comments_count;
    db.prepare(`INSERT INTO ig_media(media_id,ours,hook,caption,media_type,product_type,permalink,posted_at,metrics,updated_at) VALUES(?,0,?,?,?,?,?,?,?,?)
      ON CONFLICT(media_id) DO UPDATE SET caption=excluded.caption, hook=CASE WHEN ig_media.ours=1 THEN ig_media.hook ELSE excluded.hook END, media_type=excluded.media_type,
        product_type=excluded.product_type, permalink=COALESCE(excluded.permalink, ig_media.permalink), posted_at=excluded.posted_at, metrics=excluded.metrics, updated_at=excluded.updated_at`)
      .run(String(m.id), hookOf(m.caption), m.caption ?? null, m.media_type ?? null, m.media_product_type ?? null, m.permalink ?? null, at, JSON.stringify(metrics), now);
    n++;
  }
  let daily: Metrics = {};
  try { daily = parseInsights(await api('GET', `/${acc.id}/insights`, { metric: ACCOUNT_METRICS.join(','), period: 'day', metric_type: 'total_value' })); }
  catch {
    try { daily = parseInsights(await api('GET', `/${acc.id}/insights`, { metric: 'reach,accounts_engaged', period: 'day', metric_type: 'total_value' })); } catch { daily = {}; }
  }
  db.prepare(`INSERT INTO ig_account_daily(day,followers,media_count,metrics,at) VALUES(?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET followers=excluded.followers,
    media_count=excluded.media_count, metrics=excluded.metrics, at=excluded.at`).run(tzDay(now), acc.followers ?? null, acc.mediaCount ?? null, JSON.stringify(daily), now);
  setState(db, 'last_sync', { media: n }, now);
  return { media: n };
}

/** Har 5 daqiqada: token yangilash, belgilangan soatda post, har 6 soatda tahlil. */
export async function igTick(db: DatabaseSync, d: IgDeps, now = Date.now()): Promise<{ posted: boolean; synced: boolean }> {
  const fetchImpl = d.fetch ?? (fetch as unknown as Fetch);
  await refreshTokenIfDue(db, d.cfg.token, fetchImpl, now).catch((e) => { setState(db, 'last_error', { where: 'token', message: (e as Error).message.slice(0, 300) }, now); });
  let posted = false;
  const s = igSettings(db);
  const hour = new Date(now + TZ_OFFSET_MS).getUTCHours();
  const slot = s.hours.indexOf(hour);
  if (s.enabled && slot >= 0) {
    const r = await postToInstagram(db, d, `${tzDay(now)}#${slot}`, kindForDay(now, slot, s.hours.length), slot, now);
    posted = r.posted;
    if (r.error) console.warn('[instagram] post failed: %s', r.error);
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
  return { posted, synced };
}

// ---------- Admin ----------

export interface MediaRow { mediaId: string; ours: boolean; kind: string | null; hookId: string | null; hook: string; type: string; permalink: string | null; postedAt: number; metrics: Metrics; saveRate: number | null; engagementRate: number | null }
export interface HookRow { hook: string; hookId: string | null; posts: number; reach: number; saved: number; shares: number; avgReach: number; saveRate: number | null; engagementRate: number | null }
export interface IgAnalytics {
  account: IgAccount | null;
  followers: { now: number | null; d7: number | null; d30: number | null };
  days: { day: string; followers: number | null; reach: number | null; views: number | null; profileViews: number | null }[];
  media: MediaRow[]; hooks: HookRow[]; kinds: { kind: string; posts: number; avgReach: number; saveRate: number | null }[];
}
const rate = (a: number, b: number): number | null => b > 0 ? Math.round((a / b) * 10_000) / 100 : null;
const engaged = (m: Metrics) => (m.likes ?? 0) + (m.comments ?? 0) + (m.saved ?? 0) + (m.shares ?? 0);

export function igAnalytics(db: DatabaseSync, now = Date.now()): IgAnalytics {
  const account = getState<IgAccount>(db, 'account')?.value ?? null;
  const days = (db.prepare('SELECT day, followers, metrics FROM ig_account_daily WHERE day>=? ORDER BY day').all(tzDay(now - 30 * DAY)) as { day: string; followers: number | null; metrics: string }[])
    .map((r) => { let m: Metrics = {}; try { m = JSON.parse(r.metrics); } catch { /* bo'sh */ } return { day: r.day, followers: r.followers ?? null, reach: m.reach ?? null, views: m.views ?? null, profileViews: m.profile_views ?? null }; });
  const followersAt = (ago: number) => { const day = tzDay(now - ago * DAY); return [...days].reverse().find((x) => x.day <= day && x.followers != null)?.followers ?? null; };
  const media = (db.prepare('SELECT * FROM ig_media WHERE posted_at>=? ORDER BY posted_at DESC LIMIT 60').all(now - 90 * DAY) as any[]).map((r): MediaRow => {
    let m: Metrics = {}; try { m = JSON.parse(r.metrics); } catch { /* bo'sh */ }
    return { mediaId: String(r.media_id), ours: !!r.ours, kind: r.kind ?? null, hookId: r.hook_id ?? null, hook: String(r.hook ?? ''), type: String(r.product_type === 'REELS' ? 'REELS' : r.media_type ?? 'IMAGE'),
      permalink: r.permalink ?? null, postedAt: Number(r.posted_at), metrics: m, saveRate: rate(m.saved ?? 0, m.reach ?? 0), engagementRate: rate(engaged(m), m.reach ?? 0) };
  });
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
  return { account, followers: { now: account?.followers ?? followersAt(0), d7: followersAt(7), d30: followersAt(30) }, days, media: media.slice(0, 30), hooks, kinds };
}

export interface IgAdminView {
  configured: boolean; tokenKind: TokenKind | null; settings: IgSettings;
  preview: { kind: DailyKind; hour: number; day: string; hook: string; caption: string; image: string };
  posts: { id: string; at: number; kind: string; hook: string; status: string; error: string | null; permalink: string | null }[];
  lastError: { where: string; message: string; at: number } | null; lastSyncAt: number | null; analytics: IgAnalytics;
}
/** Admin paneli: ulanish holati, navbatdagi post namunasi, oxirgi postlar holati va tahlil (hech narsa yuborilmaydi). */
export function igAdminView(db: DatabaseSync, cfg: IgConfig | null, now = Date.now()): IgAdminView {
  const settings = igSettings(db);
  const hourNow = new Date(now + TZ_OFFSET_MS).getUTCHours();
  let at = now, slot = settings.hours.findIndex((h) => h > hourNow);
  if (slot < 0) { at = now + DAY; slot = 0; }
  const kind = kindForDay(at, slot, settings.hours.length);
  const prev = unrevealed(db);
  const p = buildIgPost(kind, { now: at, slot, recentQuestions: recentQuestionIds(db), prevAnswer: prev?.text });
  const err = getState<{ where: string; message: string }>(db, 'last_error');
  const sync = getState<{ media?: number; error?: boolean }>(db, 'last_sync');
  const posts = (db.prepare('SELECT id, at, kind, hook, status, error, permalink FROM ig_posts ORDER BY at DESC LIMIT 12').all() as any[])
    .map((r) => ({ id: String(r.id), at: Number(r.at), kind: String(r.kind), hook: String(r.hook), status: String(r.status), error: r.error ?? null, permalink: r.permalink ?? null }));
  return {
    configured: !!cfg, tokenKind: cfg ? tokenKind(cfg.token) : null, settings,
    preview: { kind, hour: settings.hours[slot]!, day: tzDay(at), hook: p.hook, caption: p.caption, image: `/ig/${p.image}` },
    posts, lastError: err ? { ...err.value, at: err.at } : null, lastSyncAt: sync && !sync.value.error ? sync.at : null, analytics: igAnalytics(db, now),
  };
}

/** Qo'lda: hozir bitta post (navbatdagi namuna turi bilan). */
export async function igPostNow(db: DatabaseSync, d: IgDeps, now = Date.now()) {
  const v = igAdminView(db, d.cfg, now);
  return postToInstagram(db, d, `now-${now}`, v.preview.kind, 0, now);
}
