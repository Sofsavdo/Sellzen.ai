// Yozilgan javoblarni tekshirishdan oldin tekislash (barcha mashq turlari uchun yagona qoida).
/** Telefon klaviaturalari yuboradigan «ko'rinmas» farqlarni tekislaydi: qattiq probel (NBSP) va maxsus probellar, nol kenglikdagi belgilar,
 *  o'zbekcha apostroflar (ʻ ʼ), kirill/turk o'xshash harflar (І, а, о, ı...). Foydalanuvchi to'g'ri yozsa ham tekshiruv «xato» demasin. */
const HOMOGLYPH: Record<string, string> = { 'І': 'I', 'і': 'i', 'Ӏ': 'I', 'А': 'A', 'а': 'a', 'В': 'B', 'Е': 'E', 'е': 'e', 'К': 'K', 'М': 'M', 'Н': 'H', 'О': 'O', 'о': 'o', 'Р': 'P', 'р': 'p', 'С': 'C', 'с': 'c', 'Т': 'T', 'Х': 'X', 'х': 'x', 'у': 'y', 'ı': 'i', 'İ': 'I' };
export function cleanTyped(s: string): string {
  return s.normalize('NFKC')
    .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '')
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/[ʼʻ’‘`´]/g, "'")
    .replace(/[ІіӀАаВЕеКМНОоРрСсТХху\u0131\u0130]/g, (c) => HOMOGLYPH[c] ?? c);
}


/** Yakka kichik «l» (yoki «|») — «I» deb olinadi (sans-serif shriftda bir xil ko'rinadi; ingliz tilida yakka «l» so'zi yo'q), «l'm / l'll / l've / l'd» ham. */
export const lookalikeI = (s: string): string => s.replace(/(^|[^A-Za-z0-9'])[l|](?=(?:'(?:m|ll|ve|d)\b)|[^A-Za-z0-9'])/g, '$1I');

/** Yozma (erkin matn) javoblar uchun: cleanTyped + yakka «l» → «I» + ketma-ket probel, tab va qator o'tishlari bitta probelga
 *  (qoliplar «a large number of» kabi bitta probel bilan yozilgan, foydalanuvchi esa tez-tez ikki probel qo'yadi). */
export function cleanWriting(s: string): string {
  return lookalikeI(cleanTyped(s)).replace(/\s+/g, ' ').trim();
}
