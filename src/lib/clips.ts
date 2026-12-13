import { clipKey, lineKey } from './clipHash';
import { L } from '../i18n';

// Oldindan yaratilgan neyron ovoz fayllari (public/audio). Fayl bo'lmasa chaqiruvchi matn ko'rinishidagi yoki boshqa server audiosiga o'tadi.
interface Manifest { clips: Set<string>; listening: Record<string, { file: string; seconds: number }>; /** false — manifest yuklanmadi (tarmoq xatosi): mavjudligi noma'lum */ ok: boolean }
let manifest: Promise<Manifest> | null = null;
let loaded: Manifest | null = null; // yuklangach SINXRON o'qiladi: bosish paytida kutmaymiz (iOS/Telegram bosishdan keyingi kechikkan play()'ni rad etadi)
const EMPTY: Manifest = { clips: new Set<string>(), listening: {}, ok: false };

/** Manifest bir marta yuklanadi. Xato bo'lsa (sekin/uzilgan tarmoq) ABADIY eslab qolinmaydi — keyingi chaqiruv qayta uriniladi. */
export function loadManifest(): Promise<Manifest> {
  return (manifest ??= fetch('/audio/manifest.json', { signal: AbortSignal.timeout(20_000) })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(L('manifest yo‘q')))))
    .then((j: { clips: string[]; listening: Manifest['listening'] }) => { loaded = { clips: new Set(j.clips), listening: j.listening, ok: true }; return loaded; })
    .catch(() => { manifest = null; return EMPTY; }));
}
// Birinchi bosishdan OLDIN yuklab qo'yamiz (avval manifest faqat birinchi bosishda yuklanardi — sekin tarmoqda birinchi tegish jim o'tardi)
if (typeof window !== 'undefined') setTimeout(() => { void loadManifest(); }, 800);

const has = (m: Manifest, text: string): boolean => {
  if (m.clips.has(clipKey(text))) return true;
  const parts = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z"“‘'])/).filter(Boolean);
  return parts.length > 1 && parts.every((p) => m.clips.has(clipKey(p)));
};
/** Manifest allaqachon yuklangan bo'lsa — javob darhol (true/false), aks holda null (tugma ko'rsatishda kutib turmaslik uchun). */
export const clipKnown = (text: string): boolean | null => (loaded ? has(loaded, text) : null);

/** Matn uchun ElevenLabs audiosi bormi (butun matn yoki uning har bir gapi). Manifest yuklanmagan bo'lsa — bor deb hisoblanadi (tugma yo'qolib qolmasin). */
export async function hasClip(text: string): Promise<boolean> {
  const m = await loadManifest();
  return !m.ok || has(m, text);
}

let current: HTMLAudioElement | null = null;
export const stopClip = (): void => { if (current) { current.pause(); current = null; } };

/** Matn uchun tayyor audio bor bo'lsa chaladi (tugaguncha kutadi) va true qaytaradi; yo'q bo'lsa false.
 *  MUHIM: `play()` bosish (user gesture) chaqiruvi ichida SINXRON boshlanadi — manifestni kutmaymiz. Manifest hali yuklanmagan bo'lsa fayl to'g'ridan-to'g'ri
 *  so'raladi (404 bo'lsa `error` → false, chaqiruvchi gaplarga bo'lib qayta urinadi). */
export function playClip(text: string, signal: { cancelled: boolean }, rate = 1, opts?: { sp?: 'A' | 'B'; onProgress?: (f: number) => void }): Promise<boolean> {
  const key = opts?.sp ? lineKey(text, opts.sp) : clipKey(text);
  if (signal.cancelled || (loaded && !loaded.clips.has(key))) return Promise.resolve(false);
  void loadManifest();
  (window as unknown as { __clipLog?: string[] }).__clipLog?.push(text);
  return new Promise<boolean>((resolve) => {
    const a = new Audio(`/audio/clips/${key}.mp3`);
    if (rate !== 1) { a.playbackRate = rate; (a as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true; }
    current = a;
    let done = false;
    // Ovoz bilan sinxron: audio qancha o'qilgani (0..1) — ekrandagi so'zlar shunga qarab ochiladi
    let raf = 0;
    const tick = () => { if (a.duration > 0) opts?.onProgress?.(Math.min(1, a.currentTime / a.duration)); raf = requestAnimationFrame(tick); };
    if (opts?.onProgress) raf = requestAnimationFrame(tick);
    const finish = (ok: boolean) => { if (done) return; done = true; cancelAnimationFrame(raf); if (ok) opts?.onProgress?.(1); clearInterval(poll); if (current === a) current = null; resolve(ok); };
    const poll = setInterval(() => { if (signal.cancelled) { a.pause(); finish(true); } }, 120);
    a.onended = () => finish(true);
    a.onerror = () => finish(false);
    a.play().catch(() => finish(false));
  });
}

export const listeningTrack = async (id: string): Promise<{ file: string; seconds: number } | null> => (await loadManifest()).listening[id] ?? null;
