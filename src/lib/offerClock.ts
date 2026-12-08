// Kun/Hafta ruxsat taklifi taymeri (egasi, 2026-12-08): 12 soatlik orqaga sanash.
//  • Foydalanuvchi qurilmasida SAQLANADI: boshqa bo'limga o'tib qaytsa yoki sahifani yangilasa ham taymer qaytadan boshlanmaydi;
//  • yangi 12 soatlik taymer FAQAT yangi kunda (Toshkent vaqti) boshlanadi — bir kunda ikki marta «yangilangan» taymer ko'rinmaydi;
//  • muddat o'tgach kun oxirigacha taymer ko'rsatilmaydi (taklif o'zi turaveradi), ertasi kuni yangi taymer boshlanadi.
const HOUR = 3_600_000, DAY = 24 * HOUR, TZ = 5 * HOUR; // Toshkent UTC+5
const KEY = 'sellzen.offer.v1';
export const OFFER_HOURS = 12;

export interface OfferState { day: number; deadline: number }
export const dayIndex = (now: number): number => Math.floor((now + TZ) / DAY);

/** Joriy holat: qolgan millisekund (taymer yo'q bo'lsa null) va saqlanadigan yangi yozuv. */
export function offerTick(now: number, saved: OfferState | null): { left: number | null; state: OfferState } {
  const today = dayIndex(now);
  if (!saved || !Number.isFinite(saved.day) || !Number.isFinite(saved.deadline) || (saved.day !== today && saved.deadline <= now)) {
    const state = { day: today, deadline: now + OFFER_HOURS * HOUR };
    return { left: state.deadline - now, state };
  }
  return { left: saved.deadline > now ? saved.deadline - now : null, state: saved };
}

function read(): OfferState | null {
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null') as OfferState | null; return j && Number.isFinite(j.day) && Number.isFinite(j.deadline) ? j : null; } catch { return null; }
}
/** Taymerni oladi (kerak bo'lsa yangi kunda yangisini boshlaydi va saqlaydi). */
export function offerLeft(now = Date.now()): number | null {
  const r = offerTick(now, read());
  try { localStorage.setItem(KEY, JSON.stringify(r.state)); } catch { /* saqlab bo'lmadi — xotirada davom etadi */ }
  return r.left;
}
