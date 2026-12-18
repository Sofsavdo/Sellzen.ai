// Sellzen uchun ovozli navbat: mikrofonni yozib oladi, gap tugaganini o'zi sezadi (sukut), ovozni serverga yuboradi,
// server uni ElevenLabs Scribe bilan matnga aylantiradi (inglizcha xatolar bilan so'zma-so'z, o'zbekcha ham aniq).
// Ovoz qurilmada ham, serverda ham saqlanmaydi. Mikrofon sessiyada BIR MARTA ochiladi: suhbatlar orasida faqat o'chirib qo'yiladi
// (Telegram va telefon brauzerlari har getUserMedia'da ruxsat so'raydi). Ilova yopilganda yoki 2 daqiqa fonda tursa — to'liq yopiladi.
import { getAccount } from './account';
import { L } from '../i18n';
import { SpeechError, type TurnOptions, type TurnResult } from './speech';
import { coachStatusOrNull } from './coach';

/** Mikrofon ochilishini ko'pi bilan shuncha kutamiz (ruxsat oynasi chiqsa ham yetadi). */
export const MIC_OPEN_MS = 15_000;

type Mic = { stream: MediaStream; ctx: AudioContext; an: AnalyserNode; buf: Float32Array; floor: number };
let mic: Mic | null = null;

export const recorderSupported = (): boolean =>
  typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined' && typeof AudioContext !== 'undefined';

/** Brauzer yoza oladigan format: Chrome/Firefox — webm/opus, Safari — mp4/aac. */
export function pickMime(): string {
  const c = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return c.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? '';
}

/** AudioContext ishlab turganiga ishonch hosil qiladi. Ba'zi Android brauzerlarida (ilova ichidagi WebView) suspend() dan keyin resume() qaytmaydi —
 *  ovoz darajasi doim 0 chiqib, mikrofon ishlayotgan bo'lsa ham «ovoz kelmadi» deyilardi. Bunda o'sha oqimdan yangi kontekst quriladi. */
async function runCtx(m: Mic): Promise<void> {
  const wait = () => new Promise<void>((r) => setTimeout(r, 800));
  if (m.ctx.state !== 'running') await Promise.race([m.ctx.resume().catch(() => undefined), wait()]);
  if (m.ctx.state === 'running') return;
  try {
    const ctx = new AudioContext(); void ctx.resume().catch(() => undefined);
    const an = ctx.createAnalyser(); an.fftSize = 1024;
    ctx.createMediaStreamSource(m.stream).connect(an);
    await Promise.race([ctx.resume().catch(() => undefined), wait()]);
    void m.ctx.close().catch(() => undefined);
    m.ctx = ctx; m.an = an; m.buf = new Float32Array(an.fftSize);
  } catch { /* eski kontekst qoladi: recordTurn «ko'r» rejimga o'tadi */ }
}

async function openMic(): Promise<Mic> {
  if (mic && mic.stream.getAudioTracks().some((t) => t.readyState === 'live')) {
    mic.stream.getAudioTracks().forEach((t) => { t.enabled = true; });
    await runCtx(mic);
    return mic;
  }
  // AudioContext bosish (user gesture) ichida yaratiladi: iOS/Telegram'da getUserMedia'dan keyin yaratilsa "suspended" qolib, ovoz darajasi doim 0 chiqadi
  let ctx: AudioContext | null = null;
  try { ctx = new AudioContext(); void ctx.resume().catch(() => undefined); } catch { ctx = null; }
  let stream: MediaStream;
  try {
    // Ba'zi Telegram (Android WebView) va ilova ichidagi brauzerlarda getUserMedia hech qachon javob bermaydi —
    // «Tinglayapman…» qotib, dars 3-bosqichida javob berib bo'lmasdi (o'quvchi, 2026-12-18). 15 soniyadan keyin to'xtatamiz.
    const ask = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    let late = false;
    void ask.then((st) => { if (late) st.getTracks().forEach((t) => t.stop()); }, () => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { stream = await Promise.race([ask, new Promise<never>((_, rej) => { timer = setTimeout(() => { late = true; rej(new DOMException('mic timeout', 'TimeoutError')); }, MIC_OPEN_MS); })]); }
    finally { clearTimeout(timer); }
  } catch (e) {
    void ctx?.close().catch(() => undefined);
    const n = (e as DOMException).name;
    if (n === 'NotAllowedError' || n === 'SecurityError') throw new SpeechError('denied', L('Mikrofonga ruxsat berilmagan.'));
    if (n === 'NotFoundError' || n === 'OverconstrainedError') throw new SpeechError('nomic', L('Mikrofon topilmadi.'));
    throw new SpeechError('unstable', L('Mikrofonni ochib bo‘lmadi.'));
  }
  ctx ??= new AudioContext();
  const an = ctx.createAnalyser();
  an.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(an);
  // resume() ba'zi qurilmalarda hech qachon tugamaydi: ko'pi bilan 0,8 s kutamiz (aks holda "Tinglayapman…" qotib qoladi)
  mic = { stream, ctx, an, buf: new Float32Array(an.fftSize), floor: 0.004 };
  await runCtx(mic);
  return mic;
}

/** Suhbat tugaganda: mikrofon o'chiriladi (ovoz olinmaydi), lekin ruxsat qayta so'ralmasligi uchun oqim saqlanadi. */
export function parkMic(): void {
  if (!mic) return;
  mic.stream.getAudioTracks().forEach((t) => { t.enabled = false; });
  void mic.ctx.suspend().catch(() => undefined);
}

/** Mikrofonni to'liq yopadi (ilova yopilganda yoki uzoq fonda turganda). */
export function releaseMic(): void {
  if (!mic) return;
  mic.stream.getTracks().forEach((t) => t.stop());
  void mic.ctx.close().catch(() => undefined);
  mic = null;
}

/** Hozirgi ovoz balandligi (RMS, 0..1). */
function level(m: Mic): number {
  m.an.getFloatTimeDomainData(m.buf);
  let s = 0;
  for (let i = 0; i < m.buf.length; i++) s += m.buf[i]! * m.buf[i]!;
  return Math.sqrt(s / m.buf.length);
}

/** Nutq chegarasi: shovqin darajasidan yuqori (xonadagi shovqinga moslashadi). Past chegara 0,014: ba'zi telefonlarda (avtomatik kuchaytirish o'chiq)
 *  odatiy ovoz 0,02 atrofida — avvalgi 0,024 chegara bunday ovozni "jim" deb hisoblardi. */
export const speechThreshold = (floor: number, strict = false): number => Math.max(strict ? 0.045 : 0.014, floor * (strict ? 6 : 3.2));
/** Bu darajadan past ovoz — mikrofon umuman ovoz olmayapti (o'chiq, yopiq yoki boshqa ilova band qilgan). */
export const HEARD_RMS = 0.006;
/** Avtomatik gap aniqlash ishlamagan bo'lsa ham, shu darajadan baland ovoz kelgan yozuv serverga yuboriladi (past ovozli mikrofonlar). */
export const QUIET_SPEECH_RMS = 0.008;
/** Shovqin darajasini sekin kuzatadi: faqat jim paytlarda yangilanadi. */
export const nextFloor = (floor: number, v: number): number => (v < floor * 2.5 ? floor * 0.95 + v * 0.05 : floor);

export interface RecordOptions {
  silenceMs: number;   // gapdan keyingi shuncha sukut — navbat tugadi
  maxMs: number;       // eng uzun navbat
  noSpeechMs: number;  // umuman gapirilmasa — bo'sh qaytadi
  onLevel?: (v: number) => void;      // to'lqin animatsiyasi uchun (0..1)
  onSpeech?: () => void;              // o'quvchi gapira boshladi
  endRef: { current: (() => void) | null }; // "Tugatdim" tugmasi
  signal: { cancelled: boolean };
}
/** Vaqt tugadi, gap aniqlanmadi: yozuv gapga o'xshash ovoz olgan bo'lsa (past ovoz) baribir yuboriladi. */
export const quietSpeechOk = (d: { cancelled: boolean; recMs: number; peak: number }): boolean => !d.cancelled && d.recMs >= 1500 && d.peak >= QUIET_SPEECH_RMS;
/** Yozuv serverga yuboriladimi: gap aniqlangan (0,4 s dan uzun — qisqasi yo'tal/shovqin) yoki o'quvchi o'zi "Tugatdim" bosgan va mikrofon ovoz olgan. */
export function shouldSend(d: { cancelled: boolean; speechAt: number; speechMs: number; manual: boolean; recMs: number; peak: number; blind?: boolean }): boolean {
  if (d.cancelled) return false;
  // «Ko'r» rejim: ovoz o'lchagich ishlamadi (daraja doim 0), lekin yozuv ketyapti — qaror serverdagi tanishga qoldiriladi
  if (d.blind) return d.recMs >= 1200;
  if (d.speechAt > 0) return d.speechMs >= 400;
  return d.manual && d.recMs >= 800 && d.peak >= 0.0015; // o'quvchi o'zi bosib turgan: past ovozli desktop mikrofonlari ham yuboriladi (faqat butunlay jim oqim — yo'q)
}

export interface Recording { blob: Blob | null; mime: string; speechMs: number; /** eng baland ovoz (RMS) */ peak: number; /** mikrofon biror ovoz oldimi */ heard: boolean }

/** Bitta navbatni yozadi: gap boshlanishini va tugashini o'zi sezadi. Gapirilmasa blob = null. */
export async function recordTurn(o: RecordOptions): Promise<Recording> {
  const m = await openMic();
  const mime = pickMime();
  const rec = new MediaRecorder(m.stream, mime ? { mimeType: mime, audioBitsPerSecond: 32_000 } : undefined);
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const start = performance.now();
  let speechAt = 0, lastVoice = 0, loud = 0, peak = 0, blind = false;
  return new Promise<Recording>((resolve, reject) => {
    let done = false;
    const finish = (manual = false, timedOut = false) => {
      if (done) return;
      done = true;
      clearInterval(t);
      o.endRef.current = null;
      const recMs = performance.now() - start;
      const speechMs = speechAt ? lastVoice - speechAt : 0;
      // Avtomatik aniqlash gapni sezmagan, lekin o'quvchi o'zi "Tugatdim" bosgan va mikrofon ovoz olgan: baribir yuboramiz
      // (past ovozli telefonlarda shu yo'l "gapirsam eshitmayapti" muammosini yo'qotadi). Mikrofon butunlay jim bo'lsa — yuborilmaydi.
      const base = { cancelled: o.signal.cancelled, speechAt, speechMs, manual, recMs, peak, blind };
      // Gap avtomatik aniqlanmadi (past ovoz, shovqinli xona), lekin mikrofon gapga o'xshash ovoz oldi: yozuvni tashlab yubormaymiz, tanishni serverga qoldiramiz
      // (ilgari darslarda "Mikrofondan ovoz kelmadi" shundan chiqardi, Sellzen ustozda esa qo'lda «Tugatdim» bosilgani uchun ishlardi)
      const quietSpeech = !speechAt && timedOut && quietSpeechOk({ cancelled: o.signal.cancelled, recMs, peak });
      const trusted = !speechAt && (shouldSend(base) || quietSpeech);
      const send = shouldSend(base) || quietSpeech;
      const mt = rec.mimeType || mime || 'audio/webm';
      rec.onstop = () => resolve({ blob: send ? new Blob(parts, { type: mt }) : null, mime: mt, speechMs: speechAt ? speechMs : trusted ? recMs : 0, peak, heard: blind || peak >= HEARD_RMS });
      try { rec.state !== 'inactive' ? rec.stop() : rec.onstop(new Event('stop')); } catch { resolve({ blob: null, mime, speechMs: 0, peak, heard: blind || peak >= HEARD_RMS }); }
    };
    o.endRef.current = () => finish(true);
    rec.onerror = () => { if (!done) { done = true; clearInterval(t); o.endRef.current = null; reject(new SpeechError('unstable', L('Ovozni yozib bo‘lmadi.'))); } };
    try { rec.start(250); } catch { reject(new SpeechError('unstable', L('Ovozni yozib bo‘lmadi.'))); return; }
    const t = setInterval(() => {
      if (o.signal.cancelled) { finish(); return; }
      const now = performance.now(), v = level(m);
      if (v > peak) peak = v;
      // Ovoz o'lchagich 1,5 s davomida 0 ko'rsatdi va audio kontekst ishlamayapti: gapni o'zimiz sezolmaymiz — «Tugatdim» yoki maxMs gacha yozamiz
      if (!blind && peak === 0 && m.ctx.state !== 'running' && now - start > 1500) blind = true;
      o.onLevel?.(Math.min(1, v * 12));
      const th = speechThreshold(m.floor);
      if (v > th) {
        loud += 60;
        if (loud >= 240) { if (!speechAt) { speechAt = now - loud; o.onSpeech?.(); } lastVoice = now; } // ~0.25 s davomli ovoz — gap (qisqa shovqin emas)
      } else { loud = 0; m.floor = nextFloor(m.floor, v); }
      if (speechAt && now - lastVoice > o.silenceMs) finish();
      else if (!speechAt && !blind && now - start > o.noSpeechMs) finish(false, true);
      else if (now - start > o.maxMs) finish(false, !speechAt);
    }, 60);
  });
}

/** Ustoz gapirayotganda: o'quvchi gapira boshlasa (gapni bo'lsa) onSpeech chaqiriladi. Qaytgan funksiya kuzatuvni to'xtatadi.
 *  Karnaydan chiqqan ustoz ovozini o'quvchi deb o'ylamaslik uchun chegara baland va gap ~0.4 s davom etishi kerak. */
export async function watchBargeIn(onSpeech: () => void): Promise<() => void> {
  let m: Mic;
  try { m = await openMic(); } catch { return () => undefined; }
  let loud = 0, stopped = false;
  const t = setInterval(() => {
    if (stopped) return;
    const v = level(m);
    if (v > speechThreshold(m.floor, true)) { loud += 60; if (loud >= 420) { stopped = true; clearInterval(t); onSpeech(); } } else loud = Math.max(0, loud - 60);
  }, 60);
  return () => { stopped = true; clearInterval(t); };
}

export class SttError extends Error { constructor(public status: number, message: string) { super(message); } }

/** Yozilgan ovozni serverga yuboradi va tanilgan matnni qaytaradi. */
export async function transcribeTurn(r: Recording, expect: 'en' | 'ko' | 'de' | 'ru' | 'tr' | 'any' = 'any'): Promise<{ text: string; lang: string | null; score: number | null; weak: string[] }> {
  const a = getAccount();
  if (!a || !r.blob) return { text: '', lang: null, score: null, weak: [] };
  const res = await fetch('/api/ai/stt', { method: 'POST', headers: { 'content-type': r.mime.split(';')[0]!, 'x-token': a.token, 'x-expect': expect }, body: r.blob, signal: AbortSignal.timeout(35_000) })
    .catch(() => { throw new SttError(0, L('Internet aloqasi uzildi.')); });
  const j = (await res.json().catch(() => ({}))) as { text?: string; lang?: string | null; score?: number | null; weak?: string[]; error?: string };
  if (!res.ok) throw new SttError(res.status, j.error ?? L('Nutqni tanib bo‘lmadi.'));
  return { text: (j.text ?? '').trim(), lang: j.lang ?? null, score: typeof j.score === 'number' ? j.score : null, weak: Array.isArray(j.weak) ? j.weak.filter((w) => typeof w === 'string').slice(0, 6) : [] };
}

// Ilova yopilsa yoki 2 daqiqa fonda tursa — mikrofon to'liq yopiladi (keyingi safar bir marta so'raladi)
if (typeof window !== 'undefined') {
  let hiddenAt = 0;
  window.addEventListener('pagehide', releaseMic);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); setTimeout(() => { if (document.hidden && Date.now() - hiddenAt >= 119_000) releaseMic(); }, 120_000); }
  });
}

// ---------------- Barcha ovozli mashqlar uchun server tanishi ----------------
// serverOk: true — server tanishi bor; false — server aniq «yo'q» dedi (kalit sozlanmagan); null — noma'lum (tarmoq xatosi yoki hali kelmadi: qayta uriniladi).
let serverOk: boolean | null = null;
/** Limit/band xatosidan keyin tanish vaqtincha o'chadi, lekin butun sessiyaga EMAS: shu vaqtdan keyin qayta uriniladi. */
let blockedUntil = 0;
export const STT_BLOCK_MS = { busy: 2 * 60_000, daily: 30 * 60_000 };
/** Server tanishi vaqtincha to'xtatilishi kerakmi: 429 (kunlik limit) — uzoqroq, 503 (band) — qisqa. Boshqa xato — to'xtatilmaydi. Qaytadi: to'xtatish muddati (ms) yoki 0. */
export const sttBlockFor = (status: number): number => (status === 429 ? STT_BLOCK_MS.daily : status === 503 ? STT_BLOCK_MS.busy : 0);
/** Xato vaqtincha (qayta urinsa bo'ladi) yoki doimiymi: tarmoq, band, qisqa ovoz, server xatosi — vaqtincha. */
export const sttRetryable = (status: number): boolean => status === 0 || status === 400 || status === 502 || status === 503 || status === 504;
let statusP: Promise<void> = Promise.resolve();
let probedAt = 0;
/** «Tanish yo'q» javobi bir daqiqadan keyin qayta tekshiriladi (server vaqtincha uzilgan bo'lishi mumkin — masalan, provayder balansi to'ldirilgach). */
const PROBE_AGAIN_MS = 60_000;
const probe = (): Promise<void> => (statusP = typeof window !== 'undefined' ? coachStatusOrNull(true).then((st) => { serverOk = st ? st.stt : null; probedAt = Date.now(); }).catch(() => { serverOk = null; }) : Promise.resolve());
const stale = (): boolean => serverOk === false && Date.now() - probedAt > PROBE_AGAIN_MS;
if (typeof window !== 'undefined') void probe();
const blocked = (): boolean => Date.now() < blockedUntil;
/** Server tanishi holati hali noma'lum: mikrofon bosilsa shu javobni kutamiz (ko'pi 3 s), aks holda
 *  Telegram ichida yo'q brauzer tanishiga tushib qolardi. Tarmoq xatosidan keyin ham qayta so'raladi. */
export const sttStatusPending = (): boolean => (serverOk === null || stale()) && !blocked() && recorderSupported() && !!getAccount();
export const waitSttStatus = (): Promise<void> => { if (serverOk === null || stale()) void probe(); return Promise.race([statusP, new Promise<void>((r) => setTimeout(r, 3000))]); };
/** Server tanishi ishlatiladimi (kalit bor, brauzer yozib oladi, o'quvchi kirgan, limit/band bo'lmasa). */
export const serverSttReady = (): boolean => serverOk === true && !blocked() && recorderSupported() && !!getAccount();

/** Bitta mikrofon yozuvi va server tanishi. Limit tugasa, chaqiruvchi yozma javob rejimiga o'tadi. */
export async function serverTurn(o: TurnOptions): Promise<TurnResult> {
  const start = performance.now();
  o.onStatus?.('starting');
  const r = await recordTurn({ silenceMs: o.silenceMs, maxMs: o.maxMs, noSpeechMs: o.noSpeechMs ?? 12_000, endRef: o.endRef, signal: o.signal, onSpeech: () => o.onStatus?.('speech'), ...(o.onLevel ? { onLevel: o.onLevel } : {}) });
  o.onStatus?.('mic');
  if (!r.blob) return { text: '', seconds: 0, latencyMs: performance.now() - start, heard: r.heard };
  o.onInterim('…');
  try {
    // Mashqlar inglizcha: aksentli inglizchani server o'zbekcha deb aniqlab, ma'nosiz matn qaytarardi — endi faqat ingliz tilida taniladi
    const t = await transcribeTurn(r, o.mixed ? 'any' : 'en');
    return { text: t.text, seconds: r.speechMs / 1000, latencyMs: performance.now() - start, heard: true, score: t.score, weak: t.weak, blob: r.blob, mime: r.mime };
  } catch (e) {
    if (e instanceof SttError) { const ms = sttBlockFor(e.status); if (ms) blockedUntil = Date.now() + ms; }
    throw e instanceof SttError ? new SpeechError(e.status === 0 ? 'network' : e.status === 503 ? 'service' : 'unstable', e.message, sttRetryable(e.status) && e.status !== 503) : e;
  }
}

/** Uzoq gapirish (Challenge o'yini): mikrofon uzluksiz yoziladi, har `chunkMs` da bo'lak serverga yuboriladi va matn qismlab to'planadi
 *  (jonlilik ~bo'lak uzunligicha kechikadi). Brauzer tanishi ishlatilmaydi. "Tugatdim"/vaqt tugasa — kutilayotgan bo'laklar tanilgach natija qaytadi. */
export async function chunkedListen(o: { chunkMs: number; maxMs: number; signal: { cancelled: boolean }; endRef: { current: (() => void) | null }; onText: (t: string) => void; onLevel?: (v: number) => void; onSpeech?: () => void }): Promise<{ text: string; seconds: number }> {
  const t0 = performance.now();
  const parts: string[] = []; const pending: Promise<void>[] = [];
  let stopped = false, seconds = 0, lastErr: SttError | null = null, sent = 0;
  const inner = { current: null as (() => void) | null };
  o.endRef.current = () => { stopped = true; inner.current?.(); };
  try {
    while (!stopped && !o.signal.cancelled && performance.now() - t0 < o.maxMs) {
      const r = await recordTurn({ silenceMs: 1e9, noSpeechMs: 1e9, maxMs: Math.min(o.chunkMs, o.maxMs - (performance.now() - t0)), endRef: inner, signal: o.signal, ...(o.onLevel ? { onLevel: o.onLevel } : {}), ...(o.onSpeech ? { onSpeech: o.onSpeech } : {}) });
      if (!r.blob) continue;
      seconds += r.speechMs / 1000; sent++;
      const idx = parts.length; parts.push('');
      pending.push(transcribeTurn(r, 'en').then((t) => { parts[idx] = t.text; o.onText(parts.join(' ').replace(/\s+/g, ' ').trim()); }).catch((e: unknown) => { if (e instanceof SttError) lastErr = e; }));
    }
  } finally { o.endRef.current = null; }
  await Promise.race([Promise.all(pending), new Promise<void>((r) => setTimeout(r, 12_000))]);
  const text = parts.join(' ').replace(/\s+/g, ' ').trim();
  if (!text && sent && lastErr) throw new SpeechError((lastErr as SttError).status === 0 ? 'network' : (lastErr as SttError).status === 503 ? 'service' : 'unstable', (lastErr as SttError).message);
  return { text, seconds };
}

/** Ochiq mikrofon (ruxsat bir marta so'raladi) — Gemini Live qo'ng'irog'i ham shu oqimni ishlatadi. */
/** Qo'ng'iroq avtomatik boshlanganda (foydalanuvchi bosmasdan) iOS/Telegram ovozni "suspended" holatda ushlab turishi mumkin:
 *  birinchi tegishda (bosib-gapirish) shu yerdan uyg'otiladi — kutib turgan salom ovozi shunda eshitiladi. */
export function resumeAudio(): void { if (mic?.ctx.state === 'suspended') void mic.ctx.resume().catch(() => undefined); }

export async function micContext(): Promise<{ stream: MediaStream; ctx: AudioContext }> {
  const m = await openMic();
  return { stream: m.stream, ctx: m.ctx };
}
