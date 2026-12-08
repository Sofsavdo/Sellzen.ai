/** Matn bo'yicha qisqa barqaror kalit (FNV-1a, 2 ta o'tish). Generator va brauzer bir xil ishlatadi. */
export function clipKey(text: string): string {
  const t = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export type Voice = 'a' | 'b';
/** Ovoz bo'yicha kalit: 'a' (asosiy) ovoz — matn kaliti; 'b' (suhbatdagi ikkinchi rol) — alohida fayl, shuning uchun bir xil matn ikki rolda ham o'z ovozida eshitiladi. */
export const voiceKey = (text: string, voice: Voice = 'a'): string => (voice === 'b' ? clipKey(`${text}\u2063b`) : clipKey(text));

/** Sahna gapining kaliti: gap + so'zlovchi (A/B). Har bir so'zlovchi o'z ovozida, shuning uchun matn kaliti bilan (yagona diktor) aralashmaydi. */
export const lineKey = (text: string, sp: 'A' | 'B'): string => clipKey(`${text}\u2063${sp}`);
