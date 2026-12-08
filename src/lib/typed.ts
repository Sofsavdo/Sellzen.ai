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

