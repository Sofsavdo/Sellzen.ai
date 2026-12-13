// Kunlik sessiya: darsdagi kartalardan HAR SAFAR yangi mashqlar hosil qiladi (qat'iy savol banki emas — yodlab bo'lmaydi),
// takrorlash (SRS) bilan aralashtiradi va javoblarni deterministik tekshiradi. Sof funksiyalar: tasodifiylik tashqaridan beriladi (testlanadi).
import { isDue } from '../lib/srs';
import { answerMatches, langOfId, normalizeAnswer } from './answer';
import { decompose, readSyllable } from './hangul';
import { getLang } from '../i18n';
import { readFor } from './readScript';
import { isSilent, isSilentId } from './silent';
import type { Card, CefrLevel, Exercise, Passage, LangCourse, LangLesson, LangModule, LangProgress, PickMode, Skill, TalkTurn } from './types';

export type Rnd = () => number;
/** Test uchun barqaror tasodifiy son generatori. */
export function seeded(seed: number): Rnd { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function shuffle<T>(xs: readonly T[], rnd: Rnd): T[] { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; }

export const PASS_PCT = 60;          // keyingi darsni ochish uchun eng kam aniqlik
export const SESSION_MAX = 24;       // bir sessiyadagi mashqlar (≈ 8–12 daqiqa)

const SYL_PREFIX = 'ko.syl.';
/** Hangul bo'g'ini uchun SRS id (alohida karta emas: faqat takrorlash hisobi uchun). */
export const sylId = (tx: string): string => `${SYL_PREFIX}${tx}`;

const sylCard = (tx: string): Card => { const r = readFor(readSyllable(tx), getLang(), 'ko'); return { id: sylId(tx), tx, read: r, uz: r, kind: 'syllable' }; };

/** Karta turiga qarab: mashq javob variantlari nimadan iborat. */
export function answerOf(mode: PickMode, c: Card): string {
  if (mode === 'pic') return c.pic ?? '';
  if (mode === 'back') return c.tx;
  if (mode === 'hear') return c.kind === 'letter' || c.kind === 'syllable' ? c.tx : c.uz;
  if (mode === 'see') return c.kind === 'letter' || c.kind === 'syllable' ? c.read : c.uz;
  return c.read; // read
}
const promptOf = (mode: PickMode, c: Card): string => (mode === 'hear' ? '' : mode === 'back' ? c.uz : c.tx); // pic: so'z (tx), variantlar — rasmlar

/** Javob turi: harf/bo'g'in (yozuv belgisi yoki o'qilishi) va so'z/ibora (o'zbekcha ma'no yoki koreyscha so'z) — ularni variantlarda aralashtirib bo'lmaydi. */
const isSymbol = (c: Card): boolean => c.kind === 'letter' || c.kind === 'syllable';

function distractors(card: Card, mode: PickMode, pool: Card[], rnd: Rnd, n: number): string[] {
  const correct = answerOf(mode, card);
  const seen = new Set<string>([correct]);
  const same = pool.filter((p) => (mode === 'pic' ? !!p.pic : isSymbol(p) === isSymbol(card)));
  const sameKind = shuffle(same.filter((p) => p.id !== card.id && p.kind === card.kind), rnd);
  const rest = shuffle(same.filter((p) => p.id !== card.id && p.kind !== card.kind), rnd);
  // Bo'g'in o'qishda eng foydali chalg'ituvchi: bir xil undosh yoki bir xil unlili bo'g'inlar
  const near = card.kind === 'syllable' ? shuffle(pool.filter((p) => { const a = decompose(card.tx), b = decompose(p.tx); return p.id !== card.id && !!a && !!b && (a.cho === b.cho || a.jung === b.jung); }), rnd) : [];
  // Javobga uzunligi (so'zlar soni) o'xshash variantlar oldin: gap va bitta so'z aralashsa, uzunlikning o'zi javobni oshkor qiladi
  const closer = (list: Card[]): Card[] => { const w = (t: string): number => t.trim().split(/\s+/).length; const base = w(correct); return [...list].sort((a, b) => Math.abs(w(answerOf(mode, a)) - base) - Math.abs(w(answerOf(mode, b)) - base)); };
  const out: string[] = [];
  for (const p of [...near, ...closer(sameKind), ...closer(rest)]) { const v = answerOf(mode, p); if (!seen.has(v) && v) { seen.add(v); out.push(v); if (out.length >= n) break; } }
  return out;
}

/** Variantlarda oxirgi tinish belgisi ko'rsatilmaydi: faqat bitta variantda nuqta/undov bo'lsa, u javobni oshkor qiladi. */
const optionText = (t: string): string => t.replace(/[.!?…]+$/u, '') || t;

export function makePick(card: Card, mode: PickMode, pool: Card[], rnd: Rnd): Exercise | null {
  if (mode === 'hear' && isSilentId(card.id)) mode = 'see'; // ovozsiz kurs: eshitish o'rniga yozuvni o'qib ma'nosini tanlash
  if (mode === 'pic' && !card.pic) return null;
  const wrong = distractors(card, mode, pool, rnd, 3);
  if (wrong.length < 1) return null;
  // O'zbekcha variantlar (eshitish/ko'rish) va kirill variantlar bir xil bosh harf bilan: aks holda faqat bittasining bosh harfi javobni oshkor qiladi
  const cap = (t: string): string => t.charAt(0).toLocaleUpperCase() + t.slice(1);
  const fmt = (t: string): string => { const x = optionText(t); return ((mode === 'hear' || mode === 'see') && !isSymbol(card)) || (mode === 'back' && /^[\u0400-\u04FF]/.test(x)) ? cap(x) : x; };
  const correct = fmt(answerOf(mode, card));
  const wrongF = [...new Set(wrong.map(fmt))].filter((w) => w !== correct);
  if (wrongF.length < 1) return null;
  const options = shuffle([correct, ...wrongF], rnd);
  return { kind: 'pick', mode, cardId: card.id, prompt: promptOf(mode, card), say: card.say ?? card.tx, options, answer: options.indexOf(correct) };
}

const MODES: Record<Card['kind'], PickMode[]> = {
  letter: ['hear', 'see'], syllable: ['read', 'hear'], word: ['see', 'hear', 'back', 'read'], phrase: ['hear', 'back'],
};
const modesOf = (c: Card): PickMode[] => (c.pic && c.kind === 'word' ? [...MODES[c.kind], 'pic'] : MODES[c.kind]);
const isHangulOnly = (s: string): boolean => [...s.replace(/\s/g, '')].every((c) => !!decompose(c));
/** Yozish mashqi uchun mos so'zmi: koreys — faqat Hangul bo'g'inlari (≤5); nemis — harflar (ä ö ü ß bilan, ≤12); rus — kirill harflari (urg'u belgisi hisobga olinmaydi, ≤12). */
const isTypable = (lang: string, s: string): boolean => {
  if (lang === 'ko') return isHangulOnly(s) && [...s].length <= 5;
  if (lang === 'ru') { const p = s.normalize('NFD').replace(/\u0301/g, '').normalize('NFC'); return /^[А-Яа-яЁё]+$/.test(p) && p.length <= 12; }
  if (lang === 'tr') return /^[A-Za-zÇĞİÖŞÜçğıöşü]+$/.test(s) && s.length <= 12;
  return /^[A-Za-zäöüÄÖÜß]+$/.test(s) && s.length <= 12;
};

/** Gap tuzish bo'laklarida oxirgi tinish belgisi ko'rsatilmaydi (aks holda nuqta oxirgi so'zni oshkor qiladi); javob tinish belgilarini hisobga olmaydi. */
const tileText = (t: string): string => t.replace(/[.!?…]+$/u, '');

/** Matnni tushunish savoli: variantlar aralashtiriladi; listenOnly — matn ko'rsatilmaydi, faqat eshitiladi. */
export function passageItem(ps: Passage, rnd: Rnd, listenOnly = false): Exercise {
  const options = shuffle(ps.options, rnd); const correct = ps.options[ps.answer]!;
  return { kind: 'pick', mode: 'comp', cardId: ps.id, prompt: ps.tx, say: ps.tx, options, answer: options.indexOf(correct), question: ps.q, translation: ps.uz, ...(listenOnly && !isSilentId(ps.id) ? { listenOnly: true } : {}) };
}

export interface BuildOptions { course: LangCourse; lesson: LangLesson; progress: LangProgress; now: number; rnd: Rnd; max?: number; /** Gapirish mashqlari (hisob + mikrofon + server tanishi kerak) */ speak?: boolean }

/** Darsga mos mashqlar ketma-ketligi: o'rgatish (yangi kartalar) → aralash mashq + takrorlash → juftlash → ishlab chiqarish (yozish/gap tuzish). */
export function buildSession({ course, lesson, progress, now, rnd, max = SESSION_MAX, speak: speakIn = false }: BuildOptions): Exercise[] {
  const speak = speakIn && !isSilent(course.id); // ovozsiz kurs: namuna ovozi yo'q — gapirish mashqi yo'q
  const srs = progress.srs;
  const known = course.modules.some((m) => m.lessons.some((l) => l.id === lesson.id));
  const earlier = priorLessons(course, lesson.id);
  const pool: Card[] = [...(known ? [...earlier, lesson] : []).flatMap((l) => l.cards), ...(lesson.syllables ?? []).map(sylCard)];
  const own = lesson.cards;
  const unseen = own.filter((c) => !srs[c.id]);

  // 1) O'rgatish: ENG MUHIM QOIDA — hech narsa tanishtirilmasdan savol bo'lmaydi. Yangi kartalarning HAMMASI 3 tadan «ko'rsatish → darhol eslash» bilan o'tadi;
  //    savol variantlari faqat o'quvchi shu paytgacha ko'rgan kartalardan. Tartib: harflar → bo'g'inlar (o'qishni mashq qilish) → so'z va iboralar.
  const teach: Exercise[] = [];
  const earlierCards = new Set(earlier.flatMap((l) => l.cards).map((c) => c.id));
  const shown: Card[] = [];
  const hangulLesson = lesson.id.startsWith('ko.h');
  const soundLesson = hangulLesson || lesson.id.startsWith('de.s') || lesson.id.startsWith('ru.a') || lesson.id.startsWith('tr.a'); // o'qish asoslari darslari: so'z ko'rsatilganda o'qilishi ham ko'rsatiladi
  const introduce = (cards: Card[]): void => {
    for (let i = 0; i < cards.length; i += 3) {
      const g = cards.slice(i, i + 3);
      for (const c of g) teach.push({ kind: 'learn', card: c });
      shown.push(...g);
      const seenPool = [...pool.filter((c) => earlierCards.has(c.id)), ...shown];
      for (const c of shuffle(g, rnd)) {
        const picOk = !!c.pic && seenPool.filter((x) => x.pic).length >= 3;
        const p = makePick(c, c.kind === 'letter' || c.kind === 'syllable' ? 'hear' : picOk ? 'pic' : 'see', seenPool, rnd);
        if (p) teach.push(soundLesson && p.kind === 'pick' && (p.mode === 'see' || p.mode === 'pic') ? { ...p, hint: c.read } : p);
      }
    }
  };
  const syllableCards = (lesson.syllables ?? []).slice(0, 4).filter((t) => !srs[sylId(t)]).map(sylCard);
  introduce(unseen.filter((c) => c.kind === 'letter'));
  introduce(syllableCards);
  introduce(unseen.filter((c) => c.kind !== 'letter'));

  // 2) Aralash mashq: har kartaga 2 xil turdagi savol
  const mid: Exercise[] = [];
  for (const c of own) {
    const modes = shuffle(modesOf(c), rnd).slice(0, unseen.includes(c) ? 1 : 2); // bu sessiyada yangi o'rgatilgan kartaga o'rgatish savoli birinchi eslash edi: aralash mashqda 1 ta savol yetadi
    for (const m of modes) { const p = makePick(c, m, pool, rnd); if (p) mid.push(soundLesson && (m === 'see' || m === 'pic') && p.kind === 'pick' && c.kind !== 'letter' ? { ...p, hint: c.read } : p); }
  }
  // Hangul bo'g'inlari: o'qish (asosiy ko'nikma) va eshitib tanish
  const syls = shuffle(lesson.syllables ?? [], rnd);
  for (const s of syls.slice(0, 6)) { const p = makePick(sylCard(s), 'read', pool, rnd); if (p) mid.push(p); }
  for (const s of syls.slice(6, 9)) { const p = makePick(sylCard(s), 'hear', pool, rnd); if (p) mid.push(p); }

  // 3) Takrorlash: oldingi darslardagi muddati kelgan kartalar (kuniga bir necha dona)
  const dueOld = earlier.flatMap((l) => l.cards).filter((c) => srs[c.id] && isDue(srs[c.id], now)).sort((a, b) => srs[a.id]!.box - srs[b.id]!.box).slice(0, 4);
  const reviews: Exercise[] = [];
  for (const c of dueOld) { const p = makePick(c, shuffle(modesOf(c), rnd)[0]!, pool, rnd); if (p) reviews.push(p); }

  // Aralashtirish: bir xil karta ketma-ket kelmasin
  const mixed: Exercise[] = [];
  let bag = shuffle(mid, rnd);
  while (bag.length) {
    const last = mixed[mixed.length - 1];
    const i = bag.findIndex((e) => !(last && last.kind === 'pick' && e.kind === 'pick' && last.cardId === e.cardId));
    const k = i < 0 ? 0 : i;
    mixed.push(bag[k]!); bag = bag.filter((_, j) => j !== k);
  }

  // 4) Juftlash va ishlab chiqarish
  const tail: Exercise[] = [];
  const matchable = shuffle(own.filter((c) => c.kind !== 'phrase'), rnd).slice(0, 4);
  if (matchable.length >= 3) tail.push({ kind: 'match', pairs: matchable.map((c) => ({ id: c.id, a: c.tx, b: c.kind === 'letter' ? c.read : c.uz, say: c.say ?? c.tx })) });
  for (const s of shuffle(lesson.sentences ?? [], rnd).slice(0, 2)) {
    const extra = shuffle(pool.filter((c) => c.kind === 'word' && !s.parts.includes(c.tx)), rnd).slice(0, 1).map((c) => c.tx);
    tail.push({ kind: 'build', id: s.id, promptUz: s.uz, tiles: shuffle([...s.parts.map(tileText), ...extra], rnd), answer: s.tx, say: s.say ?? s.tx });
  }
  if (lesson.typing) {
    for (const c of shuffle(own.filter((x) => x.kind === 'word' && isTypable(course.id, x.tx)), rnd).slice(0, 2)) {
      tail.push({ kind: 'type', cardId: c.id, promptUz: c.uz, answer: c.tx, say: c.say ?? c.tx });
    }
  }

  // Qo'lda yozish (Hangul darslari): shu darsdagi harflardan 2 tasini ustidan chizish, 2 tasini xotiradan yozish
  if (hangulLesson) {
    const letters = lesson.cards.filter((c) => c.kind === 'letter' && c.tx !== 'ㅇ');
    const mix = shuffle(letters, rnd);
    for (const [k, c] of mix.slice(0, 4).entries()) tail.push({ kind: 'trace', cardId: c.id, glyph: c.tx, cue: c.kind === 'letter' ? c.read : c.tx, memory: k >= 2, say: c.say ?? c.tx });
  }

  // Matnni tushunish (belgi, e'lon, jadval): darsda bo'lsa 2 tasi
  for (const ps of shuffle(lesson.passages ?? [], rnd).slice(0, 2)) tail.push(passageItem(ps, rnd));

  // Missiya: dars suhbatini rol bo'yicha o'ynash (sherik gapi eshitiladi, o'quvchi javobni tanlaydi) va yozish topshiriqlari
  const talk = talkFor(course, lesson, rnd); if (talk) tail.push(talk);
  for (const w of shuffle(lesson.writing ?? [], rnd).slice(0, 2)) tail.push({ kind: 'write', id: w.id, promptUz: w.promptUz, ...(w.hintUz ? { hintUz: w.hintUz } : {}), accept: w.accept });

  // Gapirish: so'z/ibora kartalaridan 2 tasi (eshitib takrorlash). Faqat mikrofon va tanish bor bo'lsa
  if (speak) {
    for (const c of shuffle(own.filter((x) => (x.kind === 'word' || x.kind === 'phrase') && [...x.tx.replace(/\s/g, '')].length >= 2), rnd).slice(0, 2)) tail.push({ kind: 'speak', cardId: c.id, tx: c.tx, read: c.read, uz: c.uz, say: c.say ?? c.tx });
  }

  // Hajm: o'rgatish va ishlab chiqarish saqlanadi, o'rtadagi aralash mashq qisqartiriladi
  // Takrorlash mashqlari qisqartirishda tushib qolmaydi: o'rtadagi aralash mashqlar orasiga teng taqsimlab qo'yiladi
  const room = Math.max(6, max - teach.length - tail.length - reviews.length);
  const core = mixed.slice(0, room);
  const step = Math.max(1, Math.floor(core.length / (reviews.length + 1)));
  reviews.forEach((r, k) => core.splice(Math.min(core.length, (k + 1) * step + k), 0, r));
  return [...teach, ...core, ...tail];
}


/** Mashq ishlatadigan ovoz fayllari (oldindan yuklash va «hammasi ovozlashtirilganmi» tekshiruvi uchun). Suhbatdagi B rol — ikkinchi ovoz. */
export function audioOf(ex: Exercise): { text: string; voice: 'a' | 'b' }[] {
  const a = (text: string | undefined, voice: 'a' | 'b' = 'a'): { text: string; voice: 'a' | 'b' }[] => (text ? [{ text, voice }] : []);
  switch (ex.kind) {
    case 'learn': return a(ex.card.say ?? ex.card.tx);
    case 'trace': case 'pick': case 'build': case 'type': return a(ex.say);
    case 'speak': return a(ex.say);
    case 'match': return ex.pairs.flatMap((p) => a(p.say));
    case 'talk': return ex.turns.flatMap((t) => a(t.say, t.who === 'B' ? 'b' : 'a'));
    case 'write': return [];
  }
}

/** Darsni ikki qismga bo'ladi (har biri ≈ 4 daqiqa). Bo'linish «yangi kartalar → ularning savollari» orasida emas, balki savollardan keyin, o'rtaga eng yaqin joyda. */
export function splitSession(ex: Exercise[]): [Exercise[], Exercise[]] {
  const n = ex.length;
  if (n < 14) return [ex, []];
  let best = -1;
  for (let i = Math.floor(n * 0.35); i <= Math.ceil(n * 0.65); i++) {
    if (ex[i - 1]!.kind === 'learn') continue; // yangi karta ko'rsatildi — uning savoli shu qismda bo'lsin
    if (best < 0 || Math.abs(i - n / 2) < Math.abs(best - n / 2)) best = i;
  }
  if (best < 0) best = Math.floor(n / 2);
  return [ex.slice(0, best), ex.slice(best)];
}

// ---------------- Tekshirish ----------------
/** Mashq qaysi ko'nikmani o'lchaydi (profil uchun). */
export function skillOf(ex: Exercise): Skill | null {
  switch (ex.kind) {
    case 'pick': return ex.mode === 'hear' || ex.listenOnly ? 'listen' : 'read';
    case 'match': return 'read';
    case 'talk': return 'listen';
    case 'build': case 'type': case 'write': case 'trace': return 'write';
    case 'speak': return 'speak';
    case 'learn': return null;
  }
}

export type Answer = { pick: number } | { tiles: string[] } | { text: string } | { matched: number; mistakes: number };

export function grade(ex: Exercise, a: Answer): boolean {
  switch (ex.kind) {
    case 'learn': return true;
    case 'pick': return 'pick' in a && a.pick === ex.answer;
    case 'build': return 'tiles' in a && normalizeAnswer(a.tiles.join('')) === normalizeAnswer(ex.answer);
    case 'type': return 'text' in a && answerMatches(ex.answer, a.text, langOfId(ex.cardId));
    case 'match': return 'matched' in a && a.matched === ex.pairs.length && a.mistakes === 0;
    case 'trace': return false; // chizilgan iz interfeysda (trace.ts scoreInk) baholanadi
    case 'speak': return false; // tekshiruv interfeysda (compareKo): serverdan matn kelgandan keyin
    case 'talk': return false; // suhbat: xatolar sanog'i interfeysda
    case 'write': return 'text' in a && ex.accept.some((x) => answerMatches(x, a.text, langOfId(ex.id)));
  }
}

/** Qaysi SRS kartalariga ta'sir qiladi (to'g'ri/noto'g'ri). */
export function cardIdsOf(ex: Exercise): string[] {
  switch (ex.kind) {
    case 'pick': return ex.mode === 'comp' ? [] : [ex.cardId];
    case 'type': case 'trace': return [ex.cardId];
    case 'match': return ex.pairs.map((p) => p.id);
    default: return [];
  }
}

// ---------------- Progress / ochilish ----------------
export const emptyProgress = (): LangProgress => ({ srs: {}, done: {} });

export function isDone(p: LangProgress, lessonId: string): boolean { return (p.done[lessonId]?.best ?? -1) >= PASS_PCT; }
/** Dars ochiqmi: birinchisi doim, qolganlari oldingi dars o'tilgach (yoki Hangul tekshiruvi orqali). */
/** Darsdan oldingi darslar. Ixtiyoriy (kasb) modullar bir-biridan mustaqil: ularda faqat asosiy kurs va o'z moduli oldingi hisoblanadi. */
export function priorLessons(course: LangCourse, lessonId: string): LangLesson[] {
  const mod = course.modules.find((m) => m.lessons.some((l) => l.id === lessonId));
  if (!mod) return [];
  const core = course.modules.filter((m) => !m.optional).flatMap((m) => m.lessons);
  if (!mod.optional) return core.slice(0, Math.max(0, core.findIndex((l) => l.id === lessonId)));
  // Ixtiyoriy (kasb) modul o'z darajasigacha bo'lgan asosiy kursdan keyin ochiladi: A2 kasb moduli B1 ni kutmaydi
  const rank = (lv?: string): number => ['A1', 'A2', 'B1', 'B2'].indexOf(lv ?? 'A1');
  const upTo = course.modules.filter((m) => !m.optional && rank(m.level) <= rank(mod.level ?? 'B2')).flatMap((m) => m.lessons);
  return [...upTo, ...mod.lessons.slice(0, mod.lessons.findIndex((l) => l.id === lessonId))];
}
export function isUnlocked(course: LangCourse, p: LangProgress, lessonId: string): boolean {
  const prior = priorLessons(course, lessonId);
  return prior.length === 0 || isDone(p, prior[prior.length - 1]!.id);
}
/** Keyingi dars — faqat asosiy kursdan (ixtiyoriy kasb modullari o'quvchi o'zi tanlaydi). */
export function nextLesson(course: LangCourse, p: LangProgress): LangLesson | null {
  return course.modules.filter((m) => !m.optional).flatMap((m) => m.lessons).find((l) => !isDone(p, l.id)) ?? null;
}

/** Hangul tekshiruvi (bilganlar uchun): barcha Hangul darslaridagi bo'g'inlar va so'zlardan 16 ta o'qish savoli. 85% va yuqori — Hangul o'tilgan. */
export function hangulCheck(course: LangCourse, rnd: Rnd, count = 16): Exercise[] {
  const hangul = course.modules[0]!.lessons;
  const syls = [...new Set(hangul.flatMap((l) => l.syllables ?? []))];
  const words = hangul.flatMap((l) => l.cards).filter((c) => c.kind === 'word');
  const pool: Card[] = [...syls.map(sylCard), ...words];
  const out: Exercise[] = [];
  const pickSyl = shuffle(syls, rnd).slice(0, Math.ceil(count * 0.65));
  const pickWords = shuffle(words, rnd).slice(0, count - pickSyl.length);
  for (const t of shuffle([...pickSyl.map(sylCard), ...pickWords], rnd)) { const e = makePick(t, 'read', pool, rnd); if (e) out.push(e); }
  return out;
}

/** Dars suhbatidan rolli o'yin: B (o'quvchi) gaplari uchun 3 variant (to'g'risi + boshqa darslardagi javoblar). */
export function talkFor(course: LangCourse, lesson: LangLesson, rnd: Rnd): Exercise | null {
  const d = lesson.dialog;
  if (!d || !d.some((x) => x.who === 'B')) return null;
  const lessons = course.modules.flatMap((m) => m.lessons);
  const pool = [...new Set([...lessons.flatMap((l) => l.dialog ?? []).filter((x) => x.who === 'B').map((x) => x.tx), ...lessons.flatMap((l) => l.cards).filter((c) => c.kind === 'phrase').map((c) => c.tx)])];
  const turns: TalkTurn[] = d.map((line) => {
    const base: TalkTurn = { who: line.who, tx: line.tx, read: line.read, uz: line.uz, say: line.tx };
    if (line.who !== 'B') return base;
    const wrong = shuffle(pool.filter((t) => t !== line.tx), rnd).slice(0, 2);
    const options = shuffle([line.tx, ...wrong], rnd);
    return { ...base, options, answer: options.indexOf(line.tx) };
  });
  return { kind: 'talk', id: `${lesson.id}.talk`, introUz: lesson.titleUz, turns };
}

// ---------------- Takrorlash sessiyasi (dars ichida emas, istalgan vaqtda) ----------------
export const allCards = (course: LangCourse): Card[] => course.modules.flatMap((m) => m.lessons).flatMap((l) => l.cards);
/** Muddati kelgan kartalar: eng past quti birinchi. */
export function dueCards(course: LangCourse, progress: LangProgress, now: number): Card[] {
  return allCards(course).filter((c) => progress.srs[c.id] && isDue(progress.srs[c.id], now)).sort((a, b) => progress.srs[a.id]!.box - progress.srs[b.id]!.box || progress.srs[a.id]!.due - progress.srs[b.id]!.due);
}
/** "Zaif" kartalar: ko'p xato qilingan, hali takrorlash vaqti kelmagan. */
export function weakCards(course: LangCourse, progress: LangProgress, now: number): Card[] {
  return allCards(course).filter((c) => { const st = progress.srs[c.id]; return !!st && st.wrong > st.correct && !isDue(st, now); });
}
export const REVIEW_MIN = 4;
export function buildReview({ course, progress, now, rnd, n = 14, speak = false }: { course: LangCourse; progress: LangProgress; now: number; rnd: Rnd; n?: number; speak?: boolean }): Exercise[] {
  const due = dueCards(course, progress, now);
  const picked = [...due.slice(0, n), ...shuffle(weakCards(course, progress, now), rnd).slice(0, Math.max(0, Math.min(4, n - due.length)))].slice(0, n);
  if (picked.length < REVIEW_MIN) return [];
  const pool = allCards(course);
  const out: Exercise[] = [];
  for (const c of picked) { const p = makePick(c, shuffle(modesOf(c), rnd)[0]!, pool, rnd); if (p) out.push(p); }
  const matchable = shuffle(picked.filter((c) => c.kind !== 'phrase'), rnd).slice(0, 4);
  if (matchable.length >= 3) out.push({ kind: 'match', pairs: matchable.map((c) => ({ id: c.id, a: c.tx, b: c.kind === 'letter' ? c.read : c.uz, say: c.say ?? c.tx })) });
  if (speak && !isSilent(course.id)) for (const c of shuffle(picked.filter((x) => (x.kind === 'word' || x.kind === 'phrase') && [...x.tx.replace(/\s/g, '')].length >= 2), rnd).slice(0, 1)) out.push({ kind: 'speak', cardId: c.id, tx: c.tx, read: c.read, uz: c.uz, say: c.say ?? c.tx });
  return out;
}

// ---------------- Daraja testi (joylashtirish) va shaxsiy reja ----------------
export const PLACE_HANGUL_PCT = 85;   // Hangul tekshiruvidan o'tish
export const PLACE_MODULE_PCT = 75;   // keyingi modullar: 4 savoldan 3 tasi

/** Modul bo'yicha qisqa diagnostik savollar (4 ta): modul kartalaridan, har xil turda. Javob ko'rsatilmaydi (jim test). */
export function placementItems(course: LangCourse, mod: LangModule, rnd: Rnd, n = 4): Exercise[] {
  const idx = course.modules.findIndex((m) => m.id === mod.id);
  const pool = course.modules.slice(0, idx + 1).flatMap((m) => m.lessons).flatMap((l) => l.cards);
  const own = mod.lessons.flatMap((l) => l.cards).filter((c) => c.kind !== 'letter');
  const out: Exercise[] = [];
  const kinds: PickMode[] = ['see', 'hear', 'back', 'read'];
  for (const [k, c] of shuffle(own, rnd).entries()) {
    if (out.length >= n) break;
    const modes = MODES[c.kind].filter((m) => kinds.includes(m));
    const e = makePick(c, modes[k % modes.length]!, pool, rnd);
    if (e) out.push(e);
  }
  return out;
}

/** Test natijasidan: o'tilgan modullar → "o'tilgan" deb belgilanadigan darslar va boshlanadigan dars. */
export function placementOutcome(course: LangCourse, passedModules: string[]): { doneIds: string[]; start: LangLesson | null } {
  const passed = new Set(passedModules);
  const doneIds = course.modules.filter((m) => passed.has(m.id)).flatMap((m) => m.lessons.map((l) => l.id));
  const start = course.modules.flatMap((m) => m.lessons).find((l) => !doneIds.includes(l.id)) ?? null;
  return { doneIds, start };
}

export const MINUTES_OPTIONS = [10, 15, 20, 30] as const;
export interface PlanSummary { remaining: number; perDay: number; days: number }
/** Kursning qolgan qismini tugatish: bir dars ≈ 8 daqiqa + takrorlash ≈ 2 daqiqa → har 10 daqiqada bitta dars. */
export function planSummary(course: LangCourse, progress: LangProgress, minutes: number): PlanSummary {
  const remaining = course.modules.flatMap((m) => m.lessons).filter((l) => !isDone(progress, l.id)).length;
  const perDay = Math.max(1, Math.floor(minutes / 10));
  return { remaining, perDay, days: Math.ceil(remaining / perDay) };
}

// ---------------- Unit nazorati va tayyorlik ----------------
export const EXAM_PASS_PCT = 70;
export const examId = (moduleId: string): string => `exam.${moduleId}`;
/** Nazorat faqat Hangul bo'lmagan (gap va suhbatli) modullarda. */
export const hasExam = (course: LangCourse, mod: LangModule): boolean => course.modules[0]?.id !== mod.id && mod.lessons.some((l) => (l.sentences?.length ?? 0) > 0);
export const examDone = (p: LangProgress, moduleId: string): boolean => (p.done[examId(moduleId)]?.best ?? -1) >= EXAM_PASS_PCT;
export const examOpen = (p: LangProgress, mod: LangModule): boolean => mod.lessons.every((l) => isDone(p, l.id));

/** Unit nazorati: har darsdan teng ulushda kartalar (eshitish, o'qish, tarjima), gap tuzish va yozish. Jim: javob ko'rsatilmaydi. */
export function examItems(course: LangCourse, mod: LangModule, rnd: Rnd, picks = 10): Exercise[] {
  const idx = course.modules.findIndex((m) => m.id === mod.id);
  const pool = course.modules.slice(0, idx + 1).flatMap((m) => m.lessons).flatMap((l) => l.cards);
  const kinds: PickMode[] = ['see', 'hear', 'back', 'read'];
  // darslar bo'yicha navbat bilan: hech bir dars tashlab ketilmaydi
  const queues = mod.lessons.map((l) => shuffle(l.cards.filter((c) => c.kind !== 'letter'), rnd));
  const chosen: Card[] = [];
  for (let r = 0; chosen.length < picks && queues.some((q) => q.length > r); r++) for (const q of queues) { if (q[r] && chosen.length < picks) chosen.push(q[r]!); }
  const out: Exercise[] = [];
  for (const [k, c] of chosen.entries()) {
    const modes = MODES[c.kind].filter((m) => kinds.includes(m));
    const e = makePick(c, modes[k % modes.length]!, pool, rnd);
    if (e) out.push(e);
  }
  const tail: Exercise[] = [];
  for (const l of shuffle(mod.lessons.filter((x) => (x.sentences?.length ?? 0) > 0), rnd).slice(0, 3)) {
    const s = shuffle(l.sentences!, rnd)[0]!;
    const extra = shuffle(pool.filter((c) => c.kind === 'word' && !s.parts.includes(c.tx)), rnd).slice(0, 1).map((c) => c.tx);
    tail.push({ kind: 'build', id: s.id, promptUz: s.uz, tiles: shuffle([...s.parts.map(tileText), ...extra], rnd), answer: s.tx, say: s.say ?? s.tx });
  }
  for (const l of shuffle(mod.lessons.filter((x) => (x.passages?.length ?? 0) > 0), rnd).slice(0, 2)) tail.push(passageItem(shuffle(l.passages!, rnd)[0]!, rnd));
  for (const l of shuffle(mod.lessons.filter((x) => (x.writing?.length ?? 0) > 0), rnd).slice(0, 2)) {
    const w = shuffle(l.writing!, rnd)[0]!;
    tail.push({ kind: 'write', id: w.id, promptUz: w.promptUz, ...(w.hintUz ? { hintUz: w.hintUz } : {}), accept: w.accept });
  }
  return [...shuffle(out, rnd), ...tail];
}

export interface Readiness { level: CefrLevel; lessons: { done: number; total: number }; exams: { passed: number; total: number }; skillsAvg: number | null; pct: number; ready: boolean; todo: string[] }
/** Daraja tayyorligi: darslar (60%) + unit nazoratlari (40%); «tayyor» — hammasi o'tilgan va ko'nikmalar o'rtacha ≥ 65%. */
export function readiness(course: LangCourse, p: LangProgress, level: CefrLevel = 'A1'): Readiness {
  const mods = course.modules.filter((m) => !m.optional && (m.level ?? 'A1') === level);
  const lessons = mods.flatMap((m) => m.lessons);
  const exMods = mods.filter((m) => hasExam(course, m));
  const done = lessons.filter((l) => isDone(p, l.id)).length;
  const passed = exMods.filter((m) => examDone(p, m.id)).length;
  const vals = (['listen', 'read', 'write', 'speak'] as const).map((k) => (p.skills && p.skills[k].n >= 3 ? (100 * p.skills[k].ok) / p.skills[k].n : null)).filter((v): v is number => v !== null);
  const skillsAvg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  const pct = Math.round(100 * (0.6 * (lessons.length ? done / lessons.length : 0) + 0.4 * (exMods.length ? passed / exMods.length : 1)));
  const todo: string[] = [];
  if (done < lessons.length) todo.push('lessons');
  if (passed < exMods.length) todo.push('exams');
  if (skillsAvg !== null && skillsAvg < 65) todo.push('skills');
  const ready = done === lessons.length && passed === exMods.length && (skillsAvg ?? 0) >= 65;
  return { level, lessons: { done, total: lessons.length }, exams: { passed, total: exMods.length }, skillsAvg, pct, ready, todo };
}

// ---------------- EPS-TOPIK mashq testi ----------------
// Haqiqiy imtihon 2 bo'lim: tinglash va o'qish (4 variantli savollar). Bu — mashq: o'tilgan darslar matnlaridan, taxminiy ball (rasmiy imtihon emas).
export const MOCK_ID = 'mock.eps';
export const MOCK_FULL_ID = 'mock.eps.full';
export const MOCK_MIN_LESSONS = 20;       // qisqa test ochilishi uchun o'tilgan darslar
export const MOCK_FULL_MIN_LESSONS = 40;  // to'liq test (20 + 20) uchun
export const MOCK_SECTION_N = 15;
/** Nemis tili: Goethe-Zertifikat uslubidagi mashq (Hören + Lesen). Rasmiy imtihonda har modul alohida, o'tish chegarasi 60%. */
export const GOETHE_ID = 'mock.goethe';
export const GOETHE_MIN_LESSONS = 30;
export const GOETHE_PASS_PCT = 60;

export const MOCK_FULL_MINUTES = 50; // rasmiy UBT: tinglash + o'qish birga 50 daqiqa
export const MOCK_FULL_N = 20;         // rasmiy UBT formati: tinglash 20 + o'qish 20 = 40 savol, 50 daqiqa (2025)
export type MockSection = 'listen' | 'read';
const doneCount = (course: LangCourse, p: LangProgress): number => course.modules.flatMap((m) => m.lessons).filter((l) => isDone(p, l.id)).length;
export const mockOpen = (course: LangCourse, p: LangProgress): boolean => doneCount(course, p) >= MOCK_MIN_LESSONS;
export const mockFullOpen = (course: LangCourse, p: LangProgress): boolean => doneCount(course, p) >= MOCK_FULL_MIN_LESSONS;
export const goetheOpen = (course: LangCourse, p: LangProgress): boolean => doneCount(course, p) >= GOETHE_MIN_LESSONS;

/** Test matnlari: o'tilgan darslardagi so'z, ibora, gap va suhbat qatorlari (hammasida audio bor). Juda qisqa (≤2 bo'g'in) matnlar savol bo'lmaydi. */
export function mockPool(course: LangCourse, p: LangProgress): Card[] {
  const out: Card[] = []; const seen = new Set<string>();
  const add = (c: Card) => { if (!seen.has(c.tx) && [...c.tx.replace(/[\s.,!?]/g, '')].length >= 3) { seen.add(c.tx); out.push(c); } };
  for (const l of course.modules.flatMap((m) => m.lessons)) {
    if (!isDone(p, l.id)) continue;
    for (const c of l.cards) if (c.kind === 'word' || c.kind === 'phrase') add(c);
    for (const s of l.sentences ?? []) add({ id: s.id, tx: s.tx, read: s.read, uz: s.uz, kind: 'phrase' });
    (l.dialog ?? []).forEach((d, i) => add({ id: `${l.id}.d${i + 1}`, tx: d.tx, read: d.read, uz: d.uz, kind: 'phrase' }));
  }
  return out;
}

/** O'tilgan darslardagi matnlar (belgi/e'lon/xabar) — tushunish savollari uchun. */
export const mockPassages = (course: LangCourse, p: LangProgress): Passage[] => course.modules.flatMap((m) => m.lessons).filter((l) => isDone(p, l.id)).flatMap((l) => l.passages ?? []);

/** Bo'lim savollari: tinglash — eshitib ma'nosini tanlash; o'qish — yozuvni o'qib ma'nosini tanlash. O'tilgan matnlar bo'lsa, savollarning ~30% i matnni tushunish (tinglashda matn ko'rsatilmaydi). */
export function mockItems(course: LangCourse, p: LangProgress, section: MockSection, rnd: Rnd, n = MOCK_SECTION_N): Exercise[] {
  const pool = mockPool(course, p);
  const mode: PickMode = section === 'listen' ? 'hear' : 'see';
  const passages = shuffle(mockPassages(course, p), rnd).slice(0, Math.floor(n * 0.3));
  const out: Exercise[] = passages.map((ps) => passageItem(ps, rnd, section === 'listen'));
  for (const c of shuffle(pool, rnd)) {
    if (out.length >= n) break;
    const e = makePick(c, mode, pool, rnd);
    if (e) out.push(e);
  }
  return shuffle(out, rnd);
}
/** Taxminiy ball: har bo'lim 100 gacha, jami 200 (rasmiy imtihon shkalasiga o'xshash). */
export const mockScore = (listenPct: number, readPct: number): number => Math.round(Math.max(0, Math.min(100, listenPct)) + Math.max(0, Math.min(100, readPct)));

// ---------------- Bosqichlar (anonim statistika uchun) ----------------
/** O'tilgan darslar soni (nazorat va mashq testlari hisobga olinmaydi). */
export const lessonsDone = (course: LangCourse, p: LangProgress): number => course.modules.flatMap((m) => m.lessons).filter((l) => isDone(p, l.id)).length;
export const LESSON_MILESTONES = [3, 8, 16, 32, 60] as const;
/** Oldin va keyin o'tilgan darslar soni orasida kesib o'tilgan bosqichlar (har biri bir marta). */
export const crossedMilestones = (before: number, after: number): number[] => LESSON_MILESTONES.filter((m) => before < m && after >= m);
