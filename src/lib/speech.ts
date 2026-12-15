// Ovozli mashqlar uchun umumiy turlar, tayyor ovozni chalish va server orqali nutqni tanish.
// Brauzerning nutq tanishi (SpeechRecognition) ham, brauzer ovozi (speechSynthesis) ham ISHLATILMAYDI (egasi qarori 2026-12-01):
//  • ovoz chiqarish — oldindan yaratilgan ElevenLabs klipi (yoki serverdagi ElevenLabs sintezi), yo'q bo'lsa — jim, matn ekranda;
//  • nutqni tanish — mikrofon yozadi, server ElevenLabs Scribe bilan taniydi (yo'q bo'lsa yozma rejim).
import type { Reaction } from '../content/roasts';
import { playClip, stopClip } from './clips';
import { playUz, stopUz, uzTtsExpressive } from './tts';
import { serverSttReady, serverTurn, SttError, sttStatusPending, waitSttStatus } from './voiceTurn';
import { L } from '../i18n';

export interface Signal { cancelled: boolean }

/** Ovozli javob mumkinmi: server tanishi (ElevenLabs Scribe) tayyor yoki holati kutilmoqda. */
export const sttSupported = (): boolean => serverSttReady() || sttStatusPending();

export type MicStatus = 'starting' | 'mic' | 'speech';
export interface TurnOptions {
  silenceMs: number;       // nutqdan keyin shuncha sukut = javob tugadi
  maxMs: number;           // eng ko'p davomiylik
  noSpeechMs?: number;     // umuman gapirilmasa
  lang?: string;           // tanish tili: en-US, en-GB, en-IN
  /** Ona tilida ham gapirish mumkin (ovozli ustoz). Bo'lmasa — mashq inglizcha: server faqat ingliz tilida taniydi */
  mixed?: boolean;
  onInterim: (text: string) => void;
  onStatus?: (s: MicStatus) => void;
  /** Ovoz balandligi 0..1 (faqat server tanishida): ekranda "ovoz kelyapti" ko'rsatkichi uchun */
  onLevel?: (v: number) => void;
  signal: Signal;
  endRef: { current: (() => void) | null }; // "Tugatdim" tugmasi
}
/** heard: mikrofon biror ovoz oldimi (false — mikrofon jim; undefined — o'lchov mavjud emas) */
export interface TurnResult { text: string; seconds: number; latencyMs: number; heard?: boolean; /** Ovoz bo'lagi (faqat Speaking: hisobotda AI talaffuzni eshitib baholashi uchun, xotirada, saqlanmaydi) */ blob?: Blob; mime?: string; /** Server tanishi (Scribe): so'zlar ishonchining o'rtacha logprob'i (≤ 0) va noaniq so'zlar */ score?: number | null; weak?: string[] }

export class SpeechError extends Error {
  /** retryable — vaqtincha xato (tarmoq, server band, juda qisqa ovoz): bir marta qayta tinglash mumkin, yozma rejimga o'tish shart emas */
  constructor(public code: 'denied' | 'network' | 'nomic' | 'unstable' | 'unsupported' | 'service', message: string, public retryable = false) { super(message); }
}

/** Ovozli mashqdagi xato — o'quvchiga tushunarli matn. Asosiy farq: mikrofon muammosi (ruxsat, qurilma) va bizdagi xizmat
 *  nosozligi (ovozni matnga aylantirish ishlamayapti) aniq ajratiladi — ilgari ikkinchisi ham «mikrofon ishlamayapti» deb o'qilardi. */
export function speechErrorText(e: unknown): string {
  const code = e instanceof SpeechError ? e.code : e instanceof SttError ? (e.status === 0 ? 'network' : e.status >= 500 ? 'service' : 'unstable') : 'unstable';
  if (code === 'denied') return L('Mikrofonga ruxsat yo‘q. Telefon sozlamalarida Telegram (yoki brauzer) uchun mikrofonga ruxsat bering, so‘ng qayta bosing.');
  if (code === 'nomic') return L('Mikrofon topilmadi yoki boshqa ilova uni band qilgan. Boshqa ilovalarni yopib, qayta bosing.');
  if (code === 'network') return L('Internet aloqasi uzildi. Internetni tekshirib, qayta bosing.');
  if (code === 'service' || code === 'unsupported') return L('Ovozni tanish xizmatida vaqtincha nosozlik bor. Mikrofoningiz ishlayapti, muammo bizda. Hozircha yozib javob bering.');
  return L('Gapingiz tanilmadi. Sekinroq va aniqroq ayting, yana bosing.');
}


/** Bitta javobni tinglaydi (faqat server tanishi). Ovoz serverda saqlanmaydi, faqat tanilgan matn qaytadi. */
export function listenTurn(o: TurnOptions): Promise<TurnResult> {
  if (serverSttReady()) return serverTurn(o);
  const unavailable = () => Promise.reject<TurnResult>(new SpeechError('unsupported', L('Ovozli tanish hozir mavjud emas — yozib javob bering.')));
  // Sahifa endi ochilgan va server holati hali kelmagan: kutamiz (ko'pi bilan 3 s); tayyor bo'lmasa — yozma rejim
  if (sttStatusPending()) return waitSttStatus().then(() => (serverSttReady() ? serverTurn(o) : unavailable()));
  return unavailable();
}

/** Ustoz gapirishi: faqat oldindan yaratilgan ElevenLabs audiosi. Butun matn uchun fayl bo'lmasa, gaplarga bo'linadi va har bir gapning fayli
 *  navbat bilan chalinadi; fayli yo'q gap jim o'tkaziladi. true — hech bo'lmaganda bitta qism chalindi. */
export async function say(text: string, signal: Signal, lang = 'en-GB'): Promise<boolean> {
  if (!lang.toLowerCase().startsWith('en')) return false;
  if (await playClip(text, signal)) return true;
  let played = false;
  for (const s of splitSentences(text)) { if (signal.cancelled) return played; if (await playClip(s, signal)) played = true; }
  return played;
}

/** Matnni gaplarga bo'lish (generator ham xuddi shu funksiyadan foydalanadi — kalitlar mos keladi). */
export function splitSentences(text: string): string[] {
  return text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z"“‘'])/).map((x) => x.trim()).filter(Boolean);
}

export const stopSpeaking = (): void => { stopClip(); stopUz(); };

/** Reaksiyani aytadi: o'zbekcha ovoz bo'lsa o'zbekcha, bo'lmasa inglizcha variantning tayyor audiosi. Kulgi uchun avval "ha-ha". */
export async function sayReaction(r: Reaction, signal: Signal): Promise<'uz' | 'en'> {
  if (r.emotion === 'laugh' && !(await uzTtsExpressive())) await say('Ha, ha, ha, ha!', signal);
  if (await playUz(r.uz, r.emotion, signal)) return 'uz';
  await say(r.en, signal);
  return 'en';
}
