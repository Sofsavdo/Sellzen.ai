// Til o'yinlari uchun so'z havzalari (egasi, 2026-12-14: «Davra kabi tillarga moslab o'yinlar»).
// Savollar Sellzen'ning o'z kontentidan yasaladi: ingliz tili lug'ati (CEFR A1–C1) va til kurslari kartalari (nemis, rus, koreys, turk; A1–B2).
// Hammasi urug'dan (seed) deterministik: chaqiruv, duel va kunlik o'yinda hamma bir xil savollarni oladi, kalit faqat serverda.
import { COURSES } from '../../src/content/course/index';
import { vocab } from '../../src/content/vocab';
import { gameVocab } from '../../src/content/gameVocab';
import { Rng } from '../iq/iq-rng';
import { norm, seedFrom, wordHash } from '../../src/lib/gameWords';

export { norm, seedFrom };

export const GAME_LANGS = ['en', 'de', 'ru', 'ko', 'tr'] as const;
export type GameLang = (typeof GAME_LANGS)[number];
export const LANG_LEVELS: Record<GameLang, readonly string[]> = {
  en: ['A1', 'A2', 'B1', 'B2', 'C1'], de: ['A1', 'A2', 'B1', 'B2'], ru: ['A1', 'A2', 'B1', 'B2'], ko: ['A1', 'A2', 'B1', 'B2'], tr: ['A1', 'A2', 'B1', 'B2'],
};
export const isGameLang = (v: unknown): v is GameLang => typeof v === 'string' && (GAME_LANGS as readonly string[]).includes(v);
export const isLevel = (lang: GameLang, v: unknown): v is string => typeof v === 'string' && LANG_LEVELS[lang].includes(v);

/** `word` — harf o'yinlari uchun bitta so'z (nemis otlarida artiklsiz: «der Gast» → «gast»); yo'q bo'lsa yozuv ibora. */
export interface Entry { tx: string; uz: string; level: string; single: boolean; word?: string }

/** Ko'rinadigan shakl: urg'u belgisi qoladi (o'qishga yordam beradi). */
const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim();
const LETTERS_ONLY = /^\p{L}+$/u;
const keyOf = (s: string): string => norm(s);
const ARTICLE = /^(der|die|das) (\p{L}+)$/u;
/** Harf o'yinlari uchun so'z shakli: bitta so'z yoki nemischa «artikl + ot» dagi ot. */
function wordOf(lang: GameLang, tx: string): string | undefined {
  const n = norm(tx);
  if (LETTERS_ONLY.test(n)) return n;
  const m = lang === 'de' ? ARTICLE.exec(n) : null;
  return m ? m[2] : undefined;
}

const cache = new Map<GameLang, Entry[]>();
/** Til bo'yicha barcha yaroqli juftliklar (so'z yoki qisqa ibora → o'zbekcha ma'no), takrorlarsiz. */
export function entries(lang: GameLang): Entry[] {
  const hit = cache.get(lang);
  if (hit) return hit;
  const raw: Entry[] = [];
  if (lang === 'en') {
    for (const w of vocab) { const word = wordOf(lang, w.word); raw.push({ tx: tidy(w.word), uz: tidy(w.uz), level: w.level, single: !!word, word }); }
    // O‘yin uchun qo‘shimcha so‘zlar: lug‘atdagilar ustun, takrorlari pastda chetlanadi.
    for (const w of gameVocab) { const word = wordOf(lang, w.word); raw.push({ tx: tidy(w.word), uz: tidy(w.uz), level: w.level, single: !!word, word }); }
  } else {
    for (const m of COURSES[lang].modules) for (const l of m.lessons) for (const c of l.cards) {
      if (c.kind !== 'word' && c.kind !== 'phrase') continue;
      const word = c.kind === 'word' ? wordOf(lang, c.tx) : undefined;
      raw.push({ tx: tidy(c.tx), uz: tidy(c.uz), level: m.level ?? 'A1', single: !!word, word });
    }
  }
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const e of raw) {
    const k = keyOf(e.tx);
    if (!k || !e.uz || e.tx.length > 40 || e.uz.length > 60 || seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  cache.set(lang, out);
  return out;
}

/** Daraja havzasi: shu daraja so'zlari; kam bo'lsa qo'shni darajalar bilan to'ldiriladi. */
export function poolFor(lang: GameLang, levels: readonly string[], filter: (e: Entry) => boolean = () => true, min = 60): Entry[] {
  const all = entries(lang).filter(filter);
  const pool = all.filter((e) => levels.includes(e.level));
  if (pool.length >= min) return pool;
  const order = LANG_LEVELS[lang];
  const idx = Math.max(0, order.indexOf(levels[0]!));
  const extra = all.filter((e) => !levels.includes(e.level)).sort((a, b) => Math.abs(order.indexOf(a.level) - idx) - Math.abs(order.indexOf(b.level) - idx));
  return [...pool, ...extra.slice(0, Math.max(0, min - pool.length))];
}


/**
 * Yaqinda ko'rilgan so'zlarni chetlash (egasi, 2026-12-15: «takror kelib zeriktirmasin»).
 * Chetlangandan keyin ham yetarli so'z qolsa — faqat yangilari, aks holda to'liq havza (daraja buzilmasin).
 */
export function freshOf(pool: Entry[], skip: ReadonlySet<string> | undefined, need: number): Entry[] {
  if (!skip?.size) return pool;
  const fresh = pool.filter((e) => !skip.has(norm(e.tx)));
  return fresh.length >= need ? fresh : pool;
}

// ---------------- Blits: 4 variantli savollar ----------------
export interface ChoiceQuestion { id: string; text: string; ask: 'meaning' | 'word'; options: string[] }
export interface ChoiceRound { questions: ChoiceQuestion[]; key: { id: string; correct: number }[]; review: Record<string, { tx: string; uz: string }> }

/** Variant «shakli»: bitta so'z, 2–3 so'zli ibora yoki gap — noto'g'ri variantlar to'g'ri javobga o'xshash bo'lsin. */
const shapeOf = (t: string): number => { const n = t.trim().split(/\s+/).length; return n <= 1 ? 1 : n <= 3 ? 2 : 3; };

/** Savollar: yarmi «so'zning ma'nosi», yarmi «ma'noning so'zi»; noto'g'ri variantlar shu havzadan, matni farq qiladi. */
export function buildChoice(seed: number, lang: GameLang, levels: readonly string[], n: number, skip?: ReadonlySet<string>): ChoiceRound {
  const rng = new Rng(seed);
  const pool = poolFor(lang, levels);
  // Savollar yaqinda ko'rilmagan so'zlardan; noto'g'ri variantlar esa butun havzadan
  const fresh = freshOf(pool, skip, Math.max(2 * n, 60));
  // Bir raundda bir xil ma'noli (yoki bir xil yozilgan) ikki so'z bo'lmasin: savol matni takrorlanmaydi
  const seenSides = new Set<string>();
  const picked: Entry[] = [];
  for (const e of rng.shuffle(fresh)) {
    if (picked.length === n) break;
    const a = `t:${norm(e.tx)}`, b = `u:${norm(e.uz)}`;
    if (seenSides.has(a) || seenSides.has(b)) continue;
    seenSides.add(a); seenSides.add(b); picked.push(e);
  }
  const questions: ChoiceQuestion[] = [];
  const key: ChoiceRound['key'] = [];
  const review: ChoiceRound['review'] = {};
  picked.forEach((e, i) => {
    const ask: ChoiceQuestion['ask'] = rng.next() < 0.5 ? 'meaning' : 'word';
    const side = (x: Entry) => (ask === 'meaning' ? x.uz : x.tx);
    const right = side(e);
    const used = new Set([norm(right), norm(ask === 'meaning' ? e.tx : e.uz)]);
    const wrong: string[] = [];
    const shape = shapeOf(right);
    const order = rng.shuffle(pool);
    // Avval shakli bir xil variantlar, yetmasa — istalgan
    for (const sameShape of [true, false]) for (const d of order) {
      if (wrong.length === 3) break;
      const t = side(d), k = norm(t);
      if ((sameShape && shapeOf(t) !== shape) || used.has(k) || norm(d.uz) === norm(e.uz) || norm(d.tx) === norm(e.tx)) continue;
      used.add(k); wrong.push(t);
    }
    const options = rng.shuffle([right, ...wrong]);
    const id = `q${i + 1}`;
    questions.push({ id, text: ask === 'meaning' ? e.tx : e.uz, ask, options });
    key.push({ id, correct: options.indexOf(right) });
    review[id] = { tx: e.tx, uz: e.uz };
  });
  return { questions, key, review };
}

// ---------------- So'z top: tarjima (harflardan so'z yig'ish) ----------------
export interface TileQuestion { id: string; uz: string; tiles: string[]; size: number }
export interface TileRound { questions: TileQuestion[]; key: { id: string; answer: string }[]; review: Record<string, { tx: string; uz: string }> }

const chars = (w: string): string[] => [...norm(w)];
const wordChars = (e: Entry): string[] => [...(e.word ?? norm(e.tx))];

/** Ma'no ko'rsatiladi, o'quvchi so'zni aralashtirilgan harflardan yig'adi (har birida 2 ta ortiqcha harf). */
export function buildTiles(seed: number, lang: GameLang, levels: readonly string[], n: number, skip?: ReadonlySet<string>): TileRound {
  const rng = new Rng(seed);
  const max = lang === 'ko' ? 5 : 9;
  const min = lang === 'ko' ? 2 : 3;
  const pool = poolFor(lang, levels, (e) => e.single && wordChars(e).length >= min && wordChars(e).length <= max, 40);
  const alphabet = [...new Set(pool.flatMap(wordChars))];
  const picked = rng.shuffle(freshOf(pool, skip, Math.max(2 * n, 40))).slice(0, n);
  const questions: TileQuestion[] = [];
  const key: TileRound['key'] = [];
  const review: TileRound['review'] = {};
  picked.forEach((e, i) => {
    const word = wordChars(e);
    const decoys = rng.shuffle(alphabet.filter((c) => !word.includes(c))).slice(0, 2);
    const id = `t${i + 1}`;
    questions.push({ id, uz: e.uz, tiles: rng.shuffle([...word, ...decoys]), size: word.length });
    key.push({ id, answer: word.join('') });
    review[id] = { tx: e.tx, uz: e.uz };
  });
  return { questions, key, review };
}

// ---------------- So'z top: harflar (berilgan harflardan imkon qadar ko'p so'z) ----------------
export const MIN_WORD: Record<GameLang, number> = { en: 3, de: 3, ru: 3, tr: 3, ko: 2 };
const SEED_LEN: Record<GameLang, [number, number]> = { en: [6, 8], de: [6, 8], ru: [6, 8], tr: [6, 8], ko: [3, 5] };
/** Koreys tilida harflar o'yini yo'q: bo'g'in bloklaridan so'z deyarli chiqmaydi (faqat tarjima rejimi). */
export const LETTERS_LANGS: readonly GameLang[] = ['en', 'de', 'ru', 'tr'];
/** Raund o'yin bo'lishi uchun urug' so'zdan tashqari kamida shuncha so'z chiqishi kerak. */
export const MIN_EXTRA_WORDS = 3;

export function letterCounts(word: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const ch of word) m.set(ch, (m.get(ch) ?? 0) + 1);
  return m;
}
export function buildable(word: string, letters: Map<string, number>): boolean {
  for (const [ch, n] of letterCounts(word)) if ((letters.get(ch) ?? 0) < n) return false;
  return true;
}

interface Dict { words: string[]; meaning: Map<string, string>; seeds: { word: string; valid: string[] }[] }
const dicts = new Map<GameLang, Dict>();
/** Lug'at (bitta so'zli yozuvlar) va yaroqli urug' so'zlar ro'yxati — til bo'yicha bir marta hisoblanadi. */
export function dictFor(lang: GameLang): Dict {
  const hit = dicts.get(lang);
  if (hit) return hit;
  const meaning = new Map<string, string>();
  for (const e of entries(lang)) {
    if (!e.word) continue;
    const w = e.word;
    if ([...w].length >= MIN_WORD[lang] && !meaning.has(w)) meaning.set(w, e.uz);
  }
  const words = [...meaning.keys()];
  const [lo, hi] = SEED_LEN[lang];
  const seeds: Dict['seeds'] = [];
  for (const s of words) {
    const len = [...s].length;
    if (len < lo || len > hi) continue;
    const counts = letterCounts(s);
    const valid = words.filter((w) => buildable(w, counts));
    if (valid.length - 1 >= MIN_EXTRA_WORDS) seeds.push({ word: s, valid });
  }
  const d = { words, meaning, seeds };
  dicts.set(lang, d);
  return d;
}

export interface LettersRound { seedWord: string; letters: string[]; valid: string[]; hashes: string[]; min: number }
/** `salt` — o'yin id'si: xeshlar har o'yinda boshqacha, bir o'yindagi xeshdan boshqasida foydalanib bo'lmaydi. */
export function buildLetters(seed: number, lang: GameLang, salt: string): LettersRound | null {
  if (!LETTERS_LANGS.includes(lang)) return null;
  const d = dictFor(lang);
  if (d.seeds.length === 0) return null;
  const rng = new Rng(seed);
  const s = rng.pick(d.seeds);
  return { seedWord: s.word, letters: rng.shuffle([...s.word]), valid: s.valid, hashes: rng.shuffle(s.valid.map((w) => wordHash(salt, w))), min: MIN_WORD[lang] };
}
