// Telegram orqali kirish (AUTH_SECURITY_SPEC.md §4.2) va bot (Mini App ochish tugmalari).
// Ikki yo'l, ikkalasi ham serverda tekshiriladi:
//  - Login Widget (saytda): secret = SHA256(bot_token); hash = HMAC_SHA256(data_check_string, secret).
//  - Mini App initData (Telegram ichida): secret = HMAC_SHA256(key "WebAppData", bot_token); hash = HMAC_SHA256(data_check_string, secret).
// data_check_string = "hash" dan boshqa barcha maydonlar, kalit bo'yicha saralangan, "key=value", "\n" bilan.
// Bot tokeni faqat server muhit o'zgaruvchisida (TELEGRAM_BOT_TOKEN); kodga yoki logga yozilmaydi.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export interface TgUser { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string; photo_url?: string }
/** Profil rasmi: faqat Telegram'ning https manzillari (boshqa domen — tashqi kuzatuv/xavf, qabul qilinmaydi). */
export function safePhoto(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 500) return undefined;
  try { const u = new URL(v); return u.protocol === 'https:' && /(^|\.)(t\.me|telegram\.org|telesco\.pe)$/.test(u.hostname) ? u.href : undefined; } catch { return undefined; }
}
export type Tr = (s: string) => string;
export const WIDGET_MAX_AGE_S = 300; // spec: 5 daqiqa
export const WEBAPP_MAX_AGE_S = 3600; // Mini App ochilgandan keyin 1 soat (ilova fonda turib qayta yuklanishi mumkin)

const dataCheckString = (fields: Record<string, string>, exclude: string[]): string =>
  Object.keys(fields).filter((k) => !exclude.includes(k)).sort().map((k) => `${k}=${fields[k]}`).join('\n');
const sameHex = (a: string, b: string): boolean => {
  if (!/^[0-9a-f]{64}$/i.test(a) || !/^[0-9a-f]{64}$/i.test(b)) return false;
  return timingSafeEqual(Buffer.from(a.toLowerCase(), 'hex'), Buffer.from(b.toLowerCase(), 'hex'));
};

export class TgAuthError extends Error {}

function fresh(authDate: string | undefined, maxAge: number, nowS: number): void {
  const t = Number(authDate);
  if (!Number.isFinite(t) || t <= 0) throw new TgAuthError('auth_date yo‘q');
  if (nowS - t > maxAge) throw new TgAuthError('Kirish ma’lumoti eskirgan — qaytadan urinib ko‘ring');
  if (t - nowS > 60) throw new TgAuthError('auth_date kelajakda');
}
function parseUser(u: Partial<Record<keyof TgUser, unknown>>): TgUser {
  const id = Number(u.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new TgAuthError('Telegram foydalanuvchi id noto‘g‘ri');
  const s = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 64) : undefined);
  return { id, first_name: s(u.first_name), last_name: s(u.last_name), username: s(u.username), photo_url: safePhoto(u.photo_url) };
}

/** Login Widget ma'lumoti (id, first_name, …, auth_date, hash). */
export function verifyWidget(raw: Record<string, unknown>, botToken: string, nowS = Math.floor(Date.now() / 1000)): TgUser {
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) if (v !== undefined && v !== null && /^[a-z_]{1,32}$/.test(k)) fields[k] = String(v);
  const hash = fields.hash ?? '';
  const secret = createHash('sha256').update(botToken).digest();
  const calc = createHmac('sha256', secret).update(dataCheckString(fields, ['hash'])).digest('hex');
  if (!sameHex(calc, hash)) throw new TgAuthError('Telegram imzosi noto‘g‘ri');
  fresh(fields.auth_date, WIDGET_MAX_AGE_S, nowS);
  return parseUser(fields);
}

/** Mini App initData (URL-encoded satr). */
export function verifyInitData(initData: string, botToken: string, nowS = Math.floor(Date.now() / 1000)): TgUser {
  if (typeof initData !== 'string' || initData.length > 4096) throw new TgAuthError('initData noto‘g‘ri');
  const params = new URLSearchParams(initData);
  const fields: Record<string, string> = {};
  for (const [k, v] of params) fields[k] = v;
  const hash = fields.hash ?? '';
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  // Asosiy sxema: faqat "hash" chiqariladi. Ehtiyot uchun "signature"siz variant ham qabul qilinadi (ikkalasi ham bot tokeni bilan imzolangan).
  const ok = [['hash'], ['hash', 'signature']].some((ex) => sameHex(createHmac('sha256', secret).update(dataCheckString(fields, ex)).digest('hex'), hash));
  if (!ok) throw new TgAuthError('Telegram imzosi noto‘g‘ri');
  fresh(fields.auth_date, WEBAPP_MAX_AGE_S, nowS);
  let user: unknown;
  try { user = JSON.parse(fields.user ?? 'null'); } catch { throw new TgAuthError('user maydoni noto‘g‘ri'); }
  if (!user || typeof user !== 'object') throw new TgAuthError('user maydoni yo‘q');
  return parseUser(user as Record<string, unknown>);
}

/** Telegram ismidan reyting uchun laqab (2–20 belgi). */
export function nickFrom(u: TgUser): string {
  const base = (u.username || [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Talaba').replace(/[^\p{L}\p{N}_.\- ]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return base.length >= 2 ? base : `Talaba${String(u.id).slice(-4)}`;
}

// ---------------- Bot (webhook) ----------------
/** Webhook maxfiy sarlavhasi tokenning o'zidan hosil qilinadi — alohida o'zgaruvchi kerak emas. */
export const webhookSecret = (botToken: string): string => createHmac('sha256', 'bandly-webhook').update(botToken).digest('hex').slice(0, 48);

/** Rad etilgan webhook so'rovini tanish uchun qisqa tavsif (logga): update turi, chat turi va update ichidagi botlarning @username'lari.
 *  Odamlarning ismi, id raqami va matni yozilmaydi — faqat qaysi bot ekanini topish uchun yetarli belgi. */
export function describeDeniedUpdate(upd: unknown): string {
  if (!upd || typeof upd !== 'object') return 'type=? chat=? bots=-';
  const o = upd as Record<string, unknown>;
  const type = Object.keys(o).find((k) => k !== 'update_id') ?? '?';
  const inner = o[type] as Record<string, unknown> | undefined;
  const chat = (inner?.chat ?? (inner?.message as Record<string, unknown> | undefined)?.chat) as { type?: unknown } | undefined;
  const bots = new Set<string>();
  const walk = (v: unknown, depth: number): void => {
    if (!v || typeof v !== 'object' || depth > 6 || bots.size >= 5) return;
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
    const r = v as Record<string, unknown>;
    if (r.is_bot === true && typeof r.username === 'string' && /^[A-Za-z0-9_]{3,40}$/.test(r.username)) bots.add('@' + r.username);
    const cmd = typeof r.text === 'string' ? /^\/[A-Za-z0-9_]{1,32}@([A-Za-z0-9_]{3,40}bot)\b/i.exec(r.text) : null; // guruhdagi «/start@nom_bot» buyrug'i
    if (cmd) bots.add('@' + cmd[1]);
    for (const x of Object.values(r)) walk(x, depth + 1);
  };
  walk(inner, 0);
  const chatType = typeof chat?.type === 'string' && /^[a-z_]{1,20}$/.test(chat.type) ? chat.type : '?';
  return `type=${/^[a-z_]{1,30}$/.test(type) ? type : '?'} chat=${chatType} bots=${bots.size ? [...bots].join(',') : '-'}`;
}

export interface BotConfig { token: string; username: string | null; publicUrl: string | null }
export function botFromEnv(env: NodeJS.ProcessEnv = process.env): BotConfig | null {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !/^\d{5,}:[\w-]{20,}$/.test(token)) return null;
  const pub = env.PUBLIC_URL?.trim() || (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : '');
  return { token, username: env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') || null, publicUrl: pub ? pub.replace(/\/$/, '') : null };
}

type Fetch = typeof fetch;
/** JSON: yolg'iz surrogate (masalan, 32 belgiga qirqilgan emoji ism) Telegram'da «strings must be encoded in UTF-8» xatosini beradi — U+FFFD bilan almashtiriladi. */
/** Yolg'iz surrogatlarni U+FFFD bilan almashtiradi (String.prototype.toWellFormed tipi TS kutubxonasida yo'q). */
export const wellFormed = (s: string): string => s.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd');
export function safeJson(v: unknown): string {
  return JSON.stringify(v).replace(/\\ud[89ab][0-9a-f]{2}(?!\\ud[c-f][0-9a-f]{2})|(?<!\\ud[89ab][0-9a-f]{2})\\ud[c-f][0-9a-f]{2}/gi, '\\ufffd');
}
/** Tarmoq uzilishi (Railway → api.telegram.org vaqti-vaqti bilan «fetch failed»): so'rov ikki marta qayta uriniladi. Telegram javob bergan xato (4xx) qaytarilmaydi. */
async function netRetry<T>(run: () => Promise<T>, delays = [400, 1200]): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await run(); }
    catch (e) { if (i >= delays.length || !(e instanceof TypeError)) throw e; await new Promise((r) => setTimeout(r, delays[i])); }
  }
}
export async function tgApi<T = unknown>(token: string, method: string, body: unknown, f: Fetch = fetch): Promise<T> {
  const json = safeJson(body);
  const r = await netRetry(() => f(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: json }));
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description ?? r.status}`);
  return j.result as T;
}

/** Admin paneldagi holat tekshiruvlari uchun: Telegram javob bermasa ms dan keyin to'xtaydi (kutish cheksiz cho'zilmasin).
 *  Oddiy tgApi'da chegara yo'q, chunki sendVideo/sendPhoto URL orqali uzoq ishlashi mumkin. */
export function tgApiQuick<T = unknown>(token: string, method: string, body: unknown, ms = 5000): Promise<T> {
  return tgApi<T>(token, method, body, (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(ms) }));
}
/** Bot id tokenning birinchi qismida turadi (123456:ABC…), getMe so'rovi shart emas. */
export const botIdFromToken = (token: string): number | null => { const n = Number(token.split(':')[0]); return Number.isSafeInteger(n) && n > 0 ? n : null; };

/** Mini App havolasi: ?tg=1 Telegram rejimini yoqadi, r= — ochiladigan sahifa. */
export const appUrl = (publicUrl: string, route = '/', ref?: string, lang?: string): string => `${publicUrl}/?tg=1&r=${encodeURIComponent(route)}${ref ? `&ref=${encodeURIComponent(ref)}` : ''}${lang && /^(uz|en|ru|kk|ky|tg)$/.test(lang) ? `&lang=${lang}` : ''}`;

/** Ishga tushganda: bot username'ini oladi (saytda Telegram orqali kirish shunga bog'liq), keyin webhook, menyu va profilni
 *  o'rnatadi. Webhook/menyu xatosi username'ni yo'qotmaydi: 2026-11-21 da Telegram tomonida bir martalik DNS xatosi
 *  ("bad webhook: Failed to resolve host") butun setupBot'ni yiqitib, saytda kirishni o'chirib qo'ygan edi.
 *  onUsername — getMe muvaffaqiyatli bo'lishi bilan chaqiriladi; webhook xato bo'lsa retries marta (delayMs oralig'ida) qayta urinadi. */
export async function setupBot(cfg: BotConfig, f: Fetch = fetch, opts: { onUsername?: (u: string) => void; retries?: number; delayMs?: number } = {}): Promise<string | null> {
  const me = await tgApi<{ username: string }>(cfg.token, 'getMe', {}, f);
  opts.onUsername?.(me.username);
  if (cfg.publicUrl) {
    const retries = opts.retries ?? 5, delay = opts.delayMs ?? 60_000;
    for (let i = 0; ; i++) {
      try {
        await tgApi(cfg.token, 'setWebhook', { url: `${cfg.publicUrl}/api/telegram/webhook`, secret_token: webhookSecret(cfg.token), allowed_updates: ['message', 'edited_message', 'callback_query', 'chat_member', 'my_chat_member', 'poll', 'poll_answer'], drop_pending_updates: false }, f);
        break;
      } catch (e) {
        if (i >= retries) { console.error('Telegram webhook o‘rnatilmadi (oldingi webhook amal qilishda davom etishi mumkin):', (e as Error).message); break; }
        console.error(`Telegram webhook: ${(e as Error).message} — ${Math.round(delay / 1000)} s dan keyin qayta urinish (${i + 1}/${retries})`);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
    const commandSetup = [
      tgApi(cfg.token, 'setMyCommands', { commands: [], scope: { type: 'default' } }, f),
      tgApi(cfg.token, 'setMyCommands', { commands: BOT_COMMANDS, scope: { type: 'all_private_chats' } }, f),
      tgApi(cfg.token, 'setMyCommands', { commands: [], scope: { type: 'all_group_chats' } }, f),
      tgApi(cfg.token, 'setMyCommands', { commands: [], scope: { type: 'all_chat_administrators' } }, f),
    ];
    const menuSetup = tgApi(cfg.token, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Sellzen', web_app: { url: appUrl(cfg.publicUrl, '/') } } }, f);
    for (const r of await Promise.allSettled([...commandSetup, menuSetup])) if (r.status === 'rejected') console.error('Telegram menyu/buyruqlar:', (r.reason as Error).message);
  }
  await syncBotProfile(cfg.token, f);
  return me.username;
}

/** Bot (@Sellzenbot) nomi va tavsiflari. Faqat farq qilsa yoziladi — setMyName/setMyDescription Telegram'da qattiq cheklangan. */
export const BOT_PROFILE = {
  name: 'Sellzen — ingliz tili',
  short: 'Ingliz va koreys tili: IELTS, CEFR, SAT, EPS-TOPIK mashqi — o‘zbek tilida tushuntiradigan Sellzen.',
  description: 'Sellzen bilan ingliz tilini o‘rganing:\n\n📚 A1–C2 darslar va grammatika\n🎙 Sellzen bilan ovozli suhbat — xatolaringizni o‘zbekcha tushuntiradi\n⏱ Bepul IELTS mock testlar (Listening, Reading)\n✍️ Writing va Speaking AI bahosi\n🎮 So‘z o‘yinlari, duellar va reyting\n🇰🇷 Koreys tili: Hangul’dan A2 gacha va EPS-TOPIK mashqi (/korean)\n\nBoshlash uchun «Start» tugmasini bosing.',
} as const;
export const BOT_COMMANDS = [
  { command: 'start', description: 'Boshlash' },
  { command: 'app', description: 'Ilovani ochish' },
  { command: 'ilova', description: 'Ilovani telefonga o‘rnatish' },
  { command: 'level', description: 'Darajamni aniqlash' },
  { command: 'mock', description: 'Bepul mock test' },
  { command: 'coach', description: 'Sellzen bilan suhbat' },
  { command: 'korean', description: 'Koreys tili kursi' },
  { command: 'help', description: 'Yordam' },
  { command: 'til', description: 'Bot tilini tanlash' },
  { command: 'taklif', description: 'Guruhga do‘st taklif qilish' },
  { command: 'guruh', description: 'Guruh kanal obunasini tekshirish' },
  { command: 'remind', description: 'Kunlik eslatmani yoqish' },
  { command: 'stop', description: 'Eslatmani o‘chirish' },
  { command: 'parol', description: 'Telefon bilan parolni tiklash' },
];
/** Guruhda faqat guruh adminlari ishlata oladigan buyruq. Oddiy a’zolarga bo‘sh command menu qo‘yiladi. */
export const BOT_GROUP_ADMIN_COMMANDS = [
  { command: 'quiz', description: 'Guruhda quiz savolini boshlash' },
];

/** Guruh buyruqlari faqat faol, sozlangan guruhning adminlariga chiqadi. */
export async function syncTelegramGroupCommands(token: string, chatRef: string, enabled: boolean, f: Fetch = fetch): Promise<void> {
  await tgApi(token, 'setMyCommands', { commands: enabled ? BOT_GROUP_ADMIN_COMMANDS : [], scope: { type: 'chat_administrators', chat_id: chatRef } }, f);
}

/** Fayl bilan so'rov (multipart): masalan sendPhoto rasm faylini to'g'ridan-to'g'ri yuklaydi (URL orqali Telegram yuklab ololmasligi mumkin). */
export async function tgUpload<T = unknown>(token: string, method: string, fields: Record<string, unknown>, file: { field: string; bytes: Uint8Array; name: string; type: string }, f: Fetch = fetch, timeoutMs = 45_000): Promise<T> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) fd.append(k, typeof v === 'string' ? wellFormed(v) : safeJson(v));
  fd.append(file.field, new Blob([file.bytes], { type: file.type }), file.name);
  // Vaqt chegarasi: 2026-12-18 da kanal e'loni rasmi bilan 2 daqiqa javobsiz osilib qolgan (admin hech qanday xato ko'rmagan)
  const started = Date.now();
  let r: Response;
  try { r = await f(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body: fd, signal: AbortSignal.timeout(timeoutMs) }) as Response; }
  catch (e) {
    const timedOut = (e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError';
    console.warn('[tg-upload] %s %d KB: %s (%d ms)', method, Math.round(file.bytes.length / 1024), timedOut ? 'vaqt tugadi' : (e as Error).message, Date.now() - started);
    throw new Error(timedOut ? `Telegram ${method}: rasm ${Math.round(timeoutMs / 1000)} soniyada yuklanmadi` : `Telegram ${method}: ${(e as Error).message}`);
  }
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  console.log('[tg-upload] %s %d KB: %s (%d ms)', method, Math.round(file.bytes.length / 1024), j.ok ? 'ok' : (j.description ?? r.status), Date.now() - started);
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description ?? r.status}`);
  return j.result as T;
}

/** Bot rasmi (Bot API setMyProfilePhoto): fayl multipart bilan yuklanadi. Bir xil rasm qayta yuklanmasligi uchun chaqiruvchi tekshiradi. */
export async function setBotPhoto(token: string, file: { bytes: Uint8Array; name: string; type: string }, f: Fetch = fetch): Promise<void> {
  const fd = new FormData();
  fd.append('photo', JSON.stringify({ type: 'static', photo: 'attach://avatar' }));
  fd.append('avatar', new Blob([file.bytes], { type: file.type }), file.name);
  const r = await f(`https://api.telegram.org/bot${token}/setMyProfilePhoto`, { method: 'POST', body: fd });
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; description?: string };
  if (!j.ok) throw new Error(`setMyProfilePhoto: ${j.description ?? r.status}`);
}
export async function syncBotProfile(token: string, f: Fetch = fetch): Promise<string[]> {
  const done: string[] = [];
  const steps: [get: string, field: string, set: string, value: string, key: string][] = [
    ['getMyName', 'name', 'setMyName', BOT_PROFILE.name, 'name'],
    ['getMyShortDescription', 'short_description', 'setMyShortDescription', BOT_PROFILE.short, 'short_description'],
    ['getMyDescription', 'description', 'setMyDescription', BOT_PROFILE.description, 'description'],
  ];
  for (const [get, field, set, value, key] of steps) {
    try {
      const cur = await tgApi<Record<string, string>>(token, get, {}, f);
      if ((cur?.[field] ?? '') !== value) { await tgApi(token, set, { [key]: value }, f); done.push(set); }
    } catch (e) { console.error('Telegram bot profili:', (e as Error).message); } // sayt ishlashiga ta'sir qilmaydi
  }
  return done;
}

