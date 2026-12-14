// Til o'yinlari uchun umumiy so'z qoidalari: server ham, mijoz ham bir xil normallashtiradi va xeshlaydi.
/** Taqqoslash shakli: kichik harf, urg'u belgisi (rus tilida «оте́ц») va o'zbekcha tutuq belgilarisiz. */
export function norm(raw: string): string {
  return raw.normalize('NFD').replace(/\u0301/g, '').normalize('NFC').toLowerCase().replace(/[‘’ʻʼ`´']/g, '').replace(/\s+/g, ' ').trim();
}
/** FNV-1a: satrdan barqaror son (kunlik urug' va so'z xeshi uchun). */
export function seedFrom(text: string): number {
  let h = 2166136261;
  for (const ch of text) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 16777619); }
  return (h >>> 0) % 2 ** 31 || 1;
}
/** Harflar o'yini: mijoz topgan so'zni darhol tekshira oladi, lekin to'g'ri so'zlar ro'yxatini ko'rmaydi (tuz — o'yin id'si). */
export const wordHash = (salt: string, word: string): string => seedFrom(`${salt}:${norm(word)}`).toString(36);
