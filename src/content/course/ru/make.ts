// Rus darslarini yozish yordamchisi (koreys `ko/make.ts` bilan bir xil shakl).
// Urg'u manbada «'» bilan yoziladi (приве'т) va ekranda ´ ko'rinadi (приве́т): o'quvchi urg'uni darhol ko'radi. O'qilishi (`read`) yozilishdan AVTOMATIK hosil bo'ladi.
import { pronounceRu, plainRu } from '../../../lang/ru/pronounce';
import type { Card, CardKind, LangLesson, Passage } from '../../../lang/types';
import type { CardT, DlgT, LessonIn, PassT, SentT, WriteT } from '../ko/make';

/** «приве'т» → «приве́т» (unlidan keyingi ' → urg'u belgisi). */
export const acc = (s: string): string => s.replace(/([аеиоуыэюяАЕИОУЫЭЮЯ])'/g, '$1́');

/** G2P qamramagan so'zlar uchun qo'lda tuzatish (bitta manba; ru.test shuni tekshiradi). Kalit — urg'u belgisisiz, kichik harfli so'z. */
export const READ_FIX: Record<string, string> = {
  'здравствуйте': 'zdrastvuyte', 'здравствуй': 'zdrastvuy', 'пожалуйста': 'pajalusta', 'что': 'shto', 'чтобы': 'shtobi', 'сегодня': 'sivodnya', 'конечно': 'kaneshna', 'скучно': 'skushna',
  'солнце': 'sontse', 'сейчас': 'sichas', 'тебя': 'tibya', 'легко': 'lixko', 'нелегко': 'nilixko', 'себя': 'sibya', 'меня': 'minya', 'чувствуете': 'chustvuyete', 'ничего': 'nichivo', 'чувствую': 'chustvuyu', 'чувствуешь': 'chustvuyesh',
  'пятьдесят': 'pidisyat',
  'шестьдесят': 'shizdisyat',
  'семьдесят': 'semdisit',
  'восемьдесят': 'vosimdisit',
  'яйцо': 'yaytso',
};
const fixWord = (w: string): string => READ_FIX[plainRu(w).toLowerCase()] ?? pronounceRu(w);
export const rd = (tx: string): string => tx.replace(/[А-Яа-яЁё́]+/g, (w) => fixWord(w)).toLowerCase();

export const kindOf = (tx: string): CardKind => (/\s|[?.!,]/.test(tx) ? 'phrase' : 'word');

export type { CardT, DlgT, LessonIn, PassT, SentT, WriteT };
/** Harf kartasi: [yozuv (Б б), o'qilishi, ovoz uchun bo'g'in (ба), izoh?] */
export type LetterT = [tx: string, read: string, say: string, note?: string];
export function mk(o: LessonIn & { letters?: LetterT[] }): LangLesson {
  const letters: Card[] = (o.letters ?? []).map(([tx, read, say, note], i) => ({ id: `${o.id}.l${i + 1}`, tx, read, uz: read, say, kind: 'letter', ...(note ? { note } : {}) }));
  const cards: Card[] = [...letters, ...o.cards.map(([t, uz, note], i): Card => { const tx = acc(t); return { id: `${o.id}.c${i + 1}`, tx, uz, read: rd(tx), kind: kindOf(tx), ...(note ? { note } : {}) }; })];
  return {
    id: o.id, titleUz: o.titleUz, canDoUz: o.canDoUz, minutes: o.minutes ?? 9, typing: o.typing ?? true, blocks: o.blocks.map((b) => ({ ...b, body: b.body.map(acc), ...(b.title ? { title: acc(b.title) } : {}), ...(b.table ? { table: b.table.map((r) => ({ a: acc(r.a), b: acc(r.b), ...(r.c ? { c: acc(r.c) } : {}) })) } : {}) })), cards,
    ...(o.sentences ? { sentences: o.sentences.map(([t, parts, uz], i) => { const tx = acc(t); return { id: `${o.id}.s${i + 1}`, tx, parts: parts.map(acc), uz, read: rd(tx) }; }) } : {}),
    ...(o.dialog ? { dialog: o.dialog.map(([who, t, uz]) => { const tx = acc(t); return { who, tx, uz, read: rd(tx) }; }) } : {}),
    ...(o.passages ? { passages: o.passages.map(([tx, uz, q, options, answer], i): Passage => ({ id: `${o.id}.p${i + 1}`, tx: acc(tx), uz, q, options: [...options].map(acc), answer })) } : {}),
    ...(o.writing ? { writing: o.writing.map(([promptUz, accept, hintUz], i) => ({ id: `${o.id}.w${i + 1}`, promptUz, accept: (Array.isArray(accept) ? accept : [accept]).map((a) => plainRu(acc(a))), ...(hintUz ? { hintUz } : {}) })) } : {}),
  };
}
