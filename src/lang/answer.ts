// Javobni solishtirishga tayyorlash (barcha tillar uchun): bo'sh joy, tinish belgilari va katta-kichik harf farqi hisobga olinmaydi;
// nemis harflari klaviaturada bo'lmasa ham qabul qilinadi (ä=ae, ö=oe, ü=ue, ß=ss); ruschada urg'u belgisi olib tashlanadi va ё = е; turkcha İ = i. Koreys matniga ta'sir qilmaydi.
export const normalizeAnswer = (s: string): string => s.normalize('NFD').replace(/\u0301/g, '').normalize('NFC').replace(/İ/g, 'i').toLowerCase().replace(/ё/g, 'е').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[\s.,!?;:¿¡"'‘’“”«»„()\-–—]/g, '');

/** Javob qaysi kursga tegishli: mashq/karta id'si til prefiksi bilan boshlanadi ('tr.u3l1.c2', 'ru.u35l1.w1'). */
export const langOfId = (id: string): string | undefined => /^(ko|de|ru|tr)\./.exec(id)?.[1];

// Turkcha: telefon klaviaturasida ş ç ğ ı ö ü bo'lmasa ham javob qabul qilinadi (to'g'ri yozilishi baribir ko'rsatiladi).
const TR_FOLD: Record<string, string> = { 'ş': 's', 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u' };
const foldTr = (s: string): string => s.replace(/İ/g, 'i').toLowerCase().replace(/[şçğıöüâîû]/g, (c) => TR_FOLD[c] ?? c);

// Ruscha: "я" bilan gapda gapiruvchi ayol ham, erkak ham bo'lishi mumkin — "Я не согласна" ham, "Я не согласен" ham to'g'ri.
const RU_SHORT: [string, string][] = [['согласен', 'согласна'], ['рад', 'рада'], ['готов', 'готова'], ['должен', 'должна'], ['занят', 'занята'], ['уверен', 'уверена'], ['болен', 'больна'], ['свободен', 'свободна'], ['счастлив', 'счастлива'], ['доволен', 'довольна'], ['прав', 'права'], ['сам', 'сама'], ['устал', 'устала']];
const RU_TO_F = new Map(RU_SHORT);
const RU_TO_M = new Map(RU_SHORT.map(([m, f]) => [f, m] as [string, string]));
const RU_PAST: [string, string][] = [['шёл', 'шла'], ['пришёл', 'пришла'], ['ушёл', 'ушла'], ['пошёл', 'пошла'], ['вошёл', 'вошла'], ['нашёл', 'нашла'], ['зашёл', 'зашла'], ['вышел', 'вышла'], ['мог', 'могла'], ['смог', 'смогла'], ['помог', 'помогла'], ['лёг', 'легла'], ['ел', 'ела'], ['съел', 'съела']].map(([m, f]) => [m!.replace(/ё/g, 'е'), f!] as [string, string]);
const RU_PAST_F = new Map(RU_PAST);
const RU_PAST_M = new Map(RU_PAST.map(([m, f]) => [f, m] as [string, string]));
const RU_SKIP = new Set(['не', 'уже', 'тоже', 'ещё', 'еще', 'вчера', 'сегодня', 'давно', 'никогда', 'всегда', 'только', 'очень']);

function ruGender(s: string, to: 'f' | 'm'): string {
  const plain = s.normalize('NFD').replace(/́/g, '').normalize('NFC');
  const words = plain.split(/([А-Яа-яЁё]+)/); // toq indekslar — so'zlar
  const lower = (w: string) => w.toLowerCase();
  if (!words.some((w, i) => i % 2 === 1 && lower(w) === 'я')) return plain;
  const keepCase = (src: string, out: string) => (src[0] === src[0]!.toUpperCase() ? out[0]!.toUpperCase() + out.slice(1) : out);
  let afterYa = false;
  for (let i = 1; i < words.length; i += 2) {
    const w = words[i]!; const lw = lower(w);
    const swap = (to === 'f' ? RU_TO_F : RU_TO_M).get(lw);
    if (swap) words[i] = keepCase(w, swap);
    else if (afterYa) {
      // "я" dan keyingi o'tgan zamon fe'li: делал ↔ делала, учился ↔ училась
      const irregular = (to === 'f' ? RU_PAST_F : RU_PAST_M).get(lw.replace(/ё/g, 'е'));
      let out = lw;
      if (irregular) out = irregular;
      else if (to === 'f') { if (/лся$/.test(lw)) out = lw.replace(/лся$/, 'лась'); else if (/л$/.test(lw)) out = lw + 'а'; }
      else if (/лась$/.test(lw)) out = lw.replace(/лась$/, 'лся');
      else if (/[^л]ла$/.test(lw) && lw.length > 3) out = lw.slice(0, -1);
      words[i] = keepCase(w, out);
    }
    if (lw === 'я') afterYa = true; else if (!RU_SKIP.has(lw)) afterYa = false;
  }
  return words.join('');
}

/** Javob to'g'rimi: umumiy solishtirish + tilga xos yengilliklar (turkcha harflarsiz yozuv, ruscha jins shakli). */
export function answerMatches(expected: string, typed: string, lang?: string): boolean {
  const t = normalizeAnswer(typed);
  if (normalizeAnswer(expected) === t) return true;
  if (lang === 'tr') return normalizeAnswer(foldTr(expected)) === normalizeAnswer(foldTr(typed));
  if (lang === 'ru') return [ruGender(expected, 'f'), ruGender(expected, 'm')].some((v) => normalizeAnswer(v) === t);
  return false;
}
