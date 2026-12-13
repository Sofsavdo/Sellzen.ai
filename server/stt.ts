// Nutqni matnga aylantirish (Sellzen uchun): ElevenLabs Scribe. Brauzerdagi bepul tanish o'zbekcha va o'zbekcha
// talaffuzli inglizchani yomon tushunadi; Scribe esa aralash gapni (inglizcha + ona tili) xatolari bilan — so'zma-so'z yozadi,
// shu bilan ustoz grammatik xatoni ko'ra oladi. Ovoz serverda saqlanmaydi: faqat tanilgan matn qaytadi.
import type { DatabaseSync } from 'node:sqlite';
import { ApiError } from './db';
import { tzDay } from './day';

export interface SttConfig { key: string; model: string; dailySecondsPerUser: number; globalDailySeconds: number; pricePerHour: number; fetchImpl?: typeof fetch; /** faqat sinov uchun (STT_BASE_URL): soxta Scribe serveri; standart — ElevenLabs */ baseUrl?: string; /** bitta so'rov muddati (ms), standart 30 000; jonli suhbatda qisqaroq — navbat uzoq qotmasin */ timeoutMs?: number }
export const MAX_AUDIO = 3 * 1024 * 1024; // ~90 soniya opus
const MIMES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac', 'video/webm'];

/** Kalit yoki limit bo'lmasa STT o'chiq; mijoz yozma javob rejimiga o'tadi. */
export function sttConfigFromEnv(env: NodeJS.ProcessEnv = process.env): SttConfig | null {
  const key = (env.ELEVENLABS_API_KEY ?? '').trim();
  const global = Number(env.STT_GLOBAL_DAILY_MINUTES ?? 600);
  if (!key || !(global > 0) || env.STT_PROVIDER === 'none') return null;
  // Narx: ElevenLabs Scribe — $0.20 / soat audio (2026-11, rasmiy narx sahifasi; avval $0.40 edi)
  return { key, model: env.STT_MODEL ?? 'scribe_v2', dailySecondsPerUser: Number(env.STT_DAILY_MINUTES ?? 40) * 60, globalDailySeconds: global * 60, pricePerHour: Number(env.PRICE_STT_PER_HOUR ?? 0.2), ...(env.STT_BASE_URL ? { baseUrl: env.STT_BASE_URL.trim().replace(/\/+$/, '') } : {}) };
}

export function ensureSttTable(db: DatabaseSync): void {
  db.exec('CREATE TABLE IF NOT EXISTS stt_usage (day TEXT NOT NULL, player_id INTEGER NOT NULL, seconds REAL NOT NULL DEFAULT 0, PRIMARY KEY (day, player_id))');
}

/** Kunlik limit: o'quvchi va platforma bo'yicha (soniyalarda). */
export function sttAllowed(db: DatabaseSync, cfg: SttConfig, playerId: number, now = Date.now()): void {
  const day = tzDay(now);
  const mine = (db.prepare('SELECT seconds FROM stt_usage WHERE day = ? AND player_id = ?').get(day, playerId) as { seconds: number } | undefined)?.seconds ?? 0;
  if (mine >= cfg.dailySecondsPerUser) throw new ApiError(429, 'Bugungi ovozli suhbat limiti tugadi. Ertaga davom etamiz yoki yozib yuboring.');
  const all = (db.prepare('SELECT COALESCE(SUM(seconds),0) AS s FROM stt_usage WHERE day = ?').get(day) as { s: number }).s;
  if (all >= cfg.globalDailySeconds) throw new ApiError(503, 'Ovozli tanish bugun vaqtincha band. Yozib yuboring.');
}
export function recordStt(db: DatabaseSync, playerId: number, seconds: number, now = Date.now()): void {
  db.prepare('INSERT INTO stt_usage (day, player_id, seconds) VALUES (?, ?, ?) ON CONFLICT(day, player_id) DO UPDATE SET seconds = seconds + excluded.seconds').run(tzDay(now), playerId, Math.max(1, seconds));
}

/** score — so'zlarning o'rtacha logprob'i (≤ 0; 0 ga yaqin — ishonchli). Scribe so'z ro'yxatida bermasa — null. */
export interface SttResult { text: string; lang: string | null; seconds: number; score?: number | null; /** Scribe ishonchi past so'zlar (talaffuz/tushunarlilik mashqi uchun, ≤ 6 ta) */ weak?: string[] }

/** Scribe so'z ishonchi (logprob) shu chegaradan past bo'lsa — so'z noaniq aytilgan (tushunarlilik signali, IELTS talaffuz bahosi emas). */
export const WEAK_LOGPROB = -1.2;
export function weakWords(words: { text?: string; type?: string; logprob?: number }[], max = 6): string[] {
  const out: string[] = [];
  for (const w of words) {
    if (w.type !== 'word' || typeof w.logprob !== 'number' || w.logprob >= WEAK_LOGPROB) continue;
    const t = String(w.text ?? '').toLowerCase().replace(/[^a-z']/g, '');
    if (t.length >= 3 && !out.includes(t)) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** Ovozni ElevenLabs'ga yuboradi. Til avtomatik aniqlanadi (o'quvchi inglizcha va ona tilini aralashtiradi). */
/** Interfeys tili → Scribe til kodi (ISO 639-3). */
export const NATIVE_STT_CODE: Record<string, string> = { uz: 'uzb', ru: 'rus', kk: 'kaz', ky: 'kir', tg: 'tgk', en: 'uzb' };

/** Tanish: avval tilni o'zi aniqlaydi; qisqa gapda boshqa til (masalan, marathi yoki shved) chiqsa — ingliz tili deb qayta tanadi.
 *  O'quvchi faqat ingliz tilida yoki o'z ona tilida gapiradi. */
/** Ishonch chegarasi: undan past bo'lsa ona tili natijasi shubhali — inglizcha ham sinab ko'riladi (haqiqiy sinovda toza gap −0.01…−0.1, shovqinli/tushunarsiz −0.2…−0.5). */
export const LOW_CONFIDENCE = -0.2;
/** O'quvchi gapini tanish. Til avtomatik ANIQLANMAYDI: ElevenLabs avto-aniqlashi qisqa o'zbekchani ingliz (p≈0.5), turk, serb, belarus deb adashtiradi va
 *  kirill yozuvda yozib yuboradi (2026-11-24 haqiqiy sinov, "Darsga o'tamiz" → «Дарске ўтамиz»). Ona tili ko'rsatmasi (masalan uzb) bilan esa o'zbekcha ham,
 *  aksentli inglizcha va aralash gap ham to'g'ri lotin yozuvida chiqadi. Shuning uchun odatda BITTA so'rov; faqat natija bo'sh yoki ishonchsiz bo'lsa ingliz
 *  ko'rsatmasi bilan ikkinchi marta sinab, ishonchlisi olinadi. Mashqlar (expect='en') — faqat inglizcha. */
/** expect: 'en' — faqat inglizcha; 'any' — avval ona tili, ishonch past bo'lsa inglizcha; 'en-first' — o'quvchi oxirgi navbatlarda inglizcha gapirgan:
 *  avval inglizcha (ko'p hollarda bitta so'rov yetadi — jurnal 2026-11-25: ko'p navbatda ikki marta tanilardi), ishonch past bo'lsa ona tili. */
/** Ikkinchi til so'rovini kutmasdan boshlash muddati (ms): birinchi so'rov shundan uzoq cho'zilsa, ikkinchisi parallel ketadi. */
export const HEDGE_MS = 1200;
/** Til kursi mashqlari: til aniq ma'lum (koreys, nemis, rus, turk) — ElevenLabs til kodi. */
export const COURSE_STT: Record<string, string> = { ko: 'kor', de: 'deu', ru: 'rus', tr: 'tur' };
export type SttExpect = 'en' | 'ko' | 'de' | 'ru' | 'tr' | 'any' | 'en-first';
/** `x-expect` sarlavhasi → tanish tili: en (ingliz mashqlari), ko/de/ru/tr (til kurslari), qolgani — any (ustoz bilan suhbat). */
export const expectOf = (h: unknown): 'en' | 'ko' | 'de' | 'ru' | 'tr' | 'any' => (h === 'en' || h === 'ko' || h === 'de' || h === 'ru' || h === 'tr' ? h : 'any');
export async function transcribeLearner(cfg: SttConfig, audio: Buffer, mime: string, native = 'uzb', expect: SttExpect = 'any', hedgeMs = HEDGE_MS): Promise<SttResult & { forced: boolean; billedSeconds: number }> {
  // Til kursi mashqlari: til aniq ma'lum — bitta so'rov, majburan shu tilda tanish
  const course = COURSE_STT[expect];
  if (course) { const r = await transcribe(cfg, audio, mime, course); return { ...r, forced: false, billedSeconds: r.seconds }; }
  if (expect === 'en' || native === 'eng') { const r = await transcribe(cfg, audio, mime, 'eng'); return { ...r, forced: false, billedSeconds: r.seconds }; }
  const firstEn = expect === 'en-first';
  const sure = (r: SttResult) => !!r.text && (r.score === null || r.score === undefined || r.score >= LOW_CONFIDENCE) && !(firstEn && /[\u0400-\u04FF]/.test(r.text));
  // Odatda BITTA so'rov. Ikkinchi til so'rovi: birinchisi ishonchsiz/bo'sh chiqsa YOKI hedgeMs dan uzoq cho'zilsa — parallel boshlanadi
  // (jurnal 2026-11-26: navbatlarning ~28 % ida ikkinchi tanish ketma-ket kutilardi — "qotib qolish"). Birinchisi ishonchli chiqsa ikkinchisi bekor qilinadi.
  const stop = new AbortController(), stopA = new AbortController();
  let secondP: Promise<SttResult | null> | null = null;
  let onSecond: () => void = () => undefined;
  const secondStarted = new Promise<void>((r) => { onSecond = r; });
  const startSecond = (): Promise<SttResult | null> => { if (!secondP) { secondP = transcribe(cfg, audio, mime, firstEn ? native : 'eng', stop.signal).catch(() => null); onSecond(); } return secondP; };
  const hedge = setTimeout(() => { void startSecond(); }, hedgeMs); hedge.unref?.();
  // Ikkinchi so'rov boshlangach — qaysi biri avval ISHONCHLI natija bersa, o'sha olinadi. Avval birinchisi har doim oxirigacha kutilardi:
  // u osilib qolsa (30 s gacha), ikkinchisi tayyor bo'lsa ham navbat qotib turardi (audit 2026-12-13, "osilib qolish").
  const sureB = (r: SttResult | null): r is SttResult => !!r?.text && (r.score === null || r.score === undefined || r.score >= LOW_CONFIDENCE) && (firstEn || !/[\u0400-\u04FF]/.test(r.text));
  const bWins = secondStarted.then(() => secondP!).then((r) => (sureB(r) ? r : new Promise<never>(() => undefined)));
  const aRun = transcribe(cfg, audio, mime, firstEn ? 'eng' : native, stopA.signal).then((r) => ({ ok: true as const, r }), (err: unknown) => ({ ok: false as const, err }));
  const first = await Promise.race([aRun.then((x) => ({ k: 'a' as const, x })), bWins.then((r) => ({ k: 'b' as const, r }))]);
  if (first.k === 'b') { clearTimeout(hedge); stopA.abort(); return { ...first.r, forced: !firstEn, billedSeconds: first.r.seconds }; }
  let a: SttResult | null;
  if (first.x.ok) a = first.x.r;
  else { clearTimeout(hedge); const b = await startSecond(); if (!b?.text) throw first.x.err; a = null; }
  clearTimeout(hedge);
  if (a && sure(a)) { if (secondP) stop.abort(); return { ...a, forced: firstEn, billedSeconds: a.seconds }; }
  const e = await startSecond();
  if (!a) return { ...e!, forced: !firstEn, billedSeconds: e!.seconds }; // birinchisi xato, ikkinchisi tanidi
  const billed = a.seconds + (e?.seconds ?? 0); // ikkala so'rov ham to'lanadi
  const aIsEn = firstEn;
  if (!e || !e.text) return { ...a, forced: aIsEn, billedSeconds: billed };
  // inglizcha so'rovdagi kirill matn — noto'g'ri tanilgan (o'quvchi ona tilida gapirgan)
  const aScore = firstEn && /[\u0400-\u04FF]/.test(a.text) ? Number.NEGATIVE_INFINITY : (a.score ?? Number.NEGATIVE_INFINITY);
  if (!a.text || (e.score ?? Number.NEGATIVE_INFINITY) > aScore || aScore === Number.NEGATIVE_INFINITY) return { ...e, forced: !aIsEn, billedSeconds: billed };
  return { ...a, forced: aIsEn, billedSeconds: billed };
}

/** Provayder (ElevenLabs) xatosi — kalit yaroqsiz (401), balans/kredit tugagan (402), limit (429): shundan keyin qisqa muddat tanish «yo'q» deb e'lon qilinadi,
 *  mijoz ovozni yozib, keyin xato olib o'tirmasdan darhol yozma rejimga o'tadi. Muddat o'tgach keyingi so'rov qayta sinaydi. */
export const STT_FAULT_MS = 5 * 60_000;
/** 429 — vaqtincha limit (bir vaqtdagi so'rovlar): hammani uzoq to'xtatmaymiz, qisqa pauza yetadi. 401/402 — kalit yoki kredit: uzoqroq. */
export const STT_RATE_FAULT_MS = 15_000;
const fault = { until: 0, status: 0 };
export const sttHealthy = (now = Date.now()): boolean => now >= fault.until;
export const sttFaultInfo = (): { until: number; status: number } => ({ ...fault });
export const resetSttHealth = (): void => { fault.until = 0; fault.status = 0; };
export function markSttUpstream(status: number, now = Date.now()): void {
  if (status === 401 || status === 402) { fault.until = now + STT_FAULT_MS; fault.status = status; }
  else if (status === 429) { fault.until = Math.max(fault.until, now + STT_RATE_FAULT_MS); fault.status = status; }
  else if (status >= 200 && status < 300) resetSttHealth();
}

export async function transcribe(cfg: SttConfig, audio: Buffer, mime: string, language?: string, signal?: AbortSignal): Promise<SttResult> {
  const type = mime.split(';')[0]!.trim().toLowerCase();
  if (!MIMES.includes(type)) throw new ApiError(415, 'Audio formati qo‘llab-quvvatlanmaydi');
  if (audio.length < 800) throw new ApiError(400, 'Ovoz juda qisqa');
  if (audio.length > MAX_AUDIO) throw new ApiError(413, 'Ovoz juda uzun (90 soniyagacha)');
  const form = new FormData();
  form.append('model_id', cfg.model);
  form.append('tag_audio_events', 'false');
  if (language) form.append('language_code', language);
  form.append('file', new Blob([new Uint8Array(audio)], { type }), `turn.${type.split('/')[1]}`);
  const r = await (cfg.fetchImpl ?? fetch)(`${cfg.baseUrl ?? 'https://api.elevenlabs.io'}/v1/speech-to-text`, { method: 'POST', headers: { 'xi-api-key': cfg.key }, body: form, signal: signal ? AbortSignal.any([AbortSignal.timeout(cfg.timeoutMs ?? 30_000), signal]) : AbortSignal.timeout(cfg.timeoutMs ?? 30_000) });
  markSttUpstream(r.status);
  if (!r.ok) { const body = await r.text().catch(() => ''); console.error(`[stt] ElevenLabs HTTP ${r.status}${[401, 402, 429].includes(r.status) ? ' (key, credit or rate limit — owner action needed)' : ''}: ${body.replace(/\s+/g, ' ').slice(0, 200)}`); }
  if (!r.ok) throw new ApiError([401, 402, 429].includes(r.status) ? 503 : 502, [401, 402, 429].includes(r.status) ? 'Ovozli tanish bugun vaqtincha band. Yozib yuboring.' : `Nutqni tanib bo‘lmadi (${r.status})`);
  const j = await r.json() as { text?: string; language_code?: string; words?: { text?: string; end?: number; type?: string; logprob?: number }[] };
  const words = (j.words ?? []).filter((w) => w.type !== 'spacing');
  const seconds = words.length ? Math.max(...words.map((w) => w.end ?? 0)) : 0;
  const lps = words.filter((w) => w.type === 'word' && typeof w.logprob === 'number').map((w) => w.logprob!);
  return { text: (j.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000), lang: j.language_code ?? null, seconds, score: lps.length ? lps.reduce((x, y) => x + y, 0) / lps.length : null, weak: weakWords(words) };
}
