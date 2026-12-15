// Guruhdagi tugmali o'yin turlari (egasi, 2026-12-15: «Tez tarjima»ga o'xshash yana 4 ta til o'yini).
// Hammasi bir xil dvigatelda (server/groupRace.ts): bitta xabar, 4 ta variant tugmada, birinchi 3 ta to'g'ri javob 3·2·1 ball,
// ball va hafta reytingi umumiy. Bu yerda faqat savollar yasaladi; savollar o'yin boshida jadvalga yoziladi.
import { Rng } from './iq/iq-rng';
import { norm, poolFor, type Entry } from './games/pools';
import { BLANKS, EMOJIS } from './games/groupBanks';

export type RaceKind = 'tr' | 'scr' | 'chain' | 'blank' | 'emoji';
export const RACE_KINDS: readonly RaceKind[] = ['tr', 'scr', 'chain', 'blank', 'emoji'];
export const isRaceKind = (v: unknown): v is RaceKind => typeof v === 'string' && (RACE_KINDS as readonly string[]).includes(v);

/** Bitta savol: matn, 4 ta variant, to'g'ri variant raqami, keyin ko'rsatiladigan javob va takrorlanmaslik kaliti. */
export interface RaceQ { line: string; options: string[]; correct: number; reveal: string; key: string }

export const KIND_INFO: Record<RaceKind, { title: string; button: string; unit: string }> = {
  tr: { title: '🎯 Tez tarjima', button: '🎯 Tez tarjima', unit: 'so‘z' },
  scr: { title: '🔤 Aralash harflar', button: '🔤 Aralash harflar', unit: 'so‘z' },
  chain: { title: '🔗 So‘z zanjiri', button: '🔗 So‘z zanjiri', unit: 'so‘z' },
  blank: { title: '✏️ Bo‘sh joyni to‘ldir', button: '✏️ Bo‘sh joy', unit: 'gap' },
  emoji: { title: '🧩 Emoji topishmoq', button: '🧩 Emoji topishmoq', unit: 'topishmoq' },
};

const LEVELS = ['A1', 'A2'];
const lower = (s: string) => s.toLowerCase();
/** Avval yaqinda chiqmaganlar, yetmasa qolganlari (bank tugab qolsa ham o'yin boshlanadi). */
function pickFresh<T>(rng: Rng, items: readonly T[], keyOf: (x: T) => string, skip: ReadonlySet<string>, n: number): T[] {
  const fresh = rng.shuffle(items.filter((x) => !skip.has(keyOf(x))));
  const old = rng.shuffle(items.filter((x) => skip.has(keyOf(x))));
  return [...fresh, ...old].slice(0, n);
}
function withOptions(rng: Rng, right: string, wrong: string[]): { options: string[]; correct: number } {
  const options = rng.shuffle([right, ...wrong.slice(0, 3)]);
  return { options, correct: options.indexOf(right) };
}
const sorted = (w: string) => [...w].sort().join('');

// ---------- Aralash harflar ----------
const plainWord = (e: Entry) => e.single && /^[a-z]{4,8}$/.test(lower(e.tx));
function buildScramble(rng: Rng, n: number, skip: ReadonlySet<string>): RaceQ[] {
  const pool = poolFor('en', LEVELS, plainWord, 200);
  const words = new Set(pool.map((e) => lower(e.tx)));
  const out: RaceQ[] = [];
  for (const e of pickFresh(rng, pool, (x) => lower(x.tx), skip, n * 3)) {
    if (out.length === n) break;
    const w = lower(e.tx);
    if (new Set(w).size < 3) continue; // «noon» kabi so'zlarni aralashtirib bo'lmaydi
    let mixed = w;
    for (let i = 0; i < 12 && (mixed === w || words.has(mixed)); i++) mixed = rng.shuffle([...w]).join('');
    if (mixed === w || words.has(mixed)) continue;
    const wrong = rng.shuffle(pool.filter((d) => { const t = lower(d.tx); return t.length === w.length && t !== w && sorted(t) !== sorted(w); })).slice(0, 3).map((d) => lower(d.tx));
    if (wrong.length < 3) continue;
    const { options, correct } = withOptions(rng, w, wrong);
    out.push({ line: `Harflar: ${mixed.toUpperCase().split('').join(' ')}\nShu harflardan qaysi so‘z chiqadi?`, options, correct, reveal: `${w} — ${e.uz}`, key: w });
  }
  return out;
}

// ---------- So'z zanjiri ----------
// Keyingi so'z oldingisining oxirgi harfi bilan boshlanadi; hamma variant shu harf bilan, to'g'risini ma'nosidan topasiz.
function buildChain(rng: Rng, n: number, skip: ReadonlySet<string>): RaceQ[] {
  const pool = poolFor('en', LEVELS, (e) => e.single && /^[a-z]{3,9}$/.test(lower(e.tx)), 200);
  const byFirst = new Map<string, Entry[]>();
  for (const e of pool) { const f = lower(e.tx)[0]!; byFirst.set(f, [...(byFirst.get(f) ?? []), e]); }
  const ok = (letter: string) => (byFirst.get(letter)?.length ?? 0) >= 6;
  const lastOf = (e: Entry) => lower(e.tx).slice(-1);
  const used = new Set<string>();
  let prev = rng.pick(pool.filter((e) => ok(lastOf(e))));
  used.add(lower(prev.tx));
  const chain = [lower(prev.tx)];
  const out: RaceQ[] = [];
  for (let i = 0; i < n; i++) {
    const letter = lastOf(prev);
    const group = byFirst.get(letter) ?? [];
    const cand = group.filter((e) => !used.has(lower(e.tx)));
    const fresh = cand.filter((e) => !skip.has(lower(e.tx)));
    const goodNext = (list: Entry[]) => list.filter((e) => ok(lastOf(e)));
    const target = rng.pick(goodNext(fresh).length ? goodNext(fresh) : goodNext(cand).length ? goodNext(cand) : cand);
    if (!target) break;
    const w = lower(target.tx);
    const wrong = rng.shuffle(group.filter((d) => lower(d.tx) !== w && norm(d.uz) !== norm(target.uz))).slice(0, 3).map((d) => lower(d.tx));
    if (wrong.length < 3) break;
    const { options, correct } = withOptions(rng, w, wrong);
    out.push({ line: `Zanjir: ${chain.slice(-3).join(' → ')} → ?\nKeyingi so‘z «${letter.toUpperCase()}» harfi bilan boshlanadi va «${target.uz}» degani.`, options, correct, reveal: `${w} — ${target.uz}`, key: w });
    used.add(w); chain.push(w); prev = target;
  }
  return out;
}

// ---------- Bo'sh joyni to'ldir ----------
function buildBlank(rng: Rng, n: number, skip: ReadonlySet<string>): RaceQ[] {
  return pickFresh(rng, BLANKS, (b) => b.s, skip, n).map((b) => {
    const { options, correct } = withOptions(rng, b.a, [...b.w]);
    return { line: `${b.s}\nBo‘sh joyga qaysi so‘z mos keladi?`, options, correct, reveal: `${b.s.replace('___', b.a)} (${b.uz})`, key: b.s };
  });
}

// ---------- Emoji topishmoq ----------
/** Emoji belgilari (kod nuqtalari; birlashtiruvchi va variant belgilari hisobga olinmaydi). */
const glyphs = (s: string) => new Set(Array.from(s).filter((c) => !/[\u200d\ufe0f]/u.test(c) && !/\p{Emoji_Modifier}/u.test(c)));
function buildEmoji(rng: Rng, n: number, skip: ReadonlySet<string>): RaceQ[] {
  return pickFresh(rng, EMOJIS, (x) => x.a, skip, n).map((item) => {
    const mine = glyphs(item.e);
    // Bir xil emojili topishmoqlar variant bo'lmaydi: javob faqat bitta bo'lsin
    const wrong = rng.shuffle(EMOJIS.filter((d) => d.a !== item.a && ![...glyphs(d.e)].some((g) => mine.has(g)))).slice(0, 3).map((d) => d.a);
    const { options, correct } = withOptions(rng, item.a, wrong);
    return { line: `${item.e}\nBu emojilar qaysi so‘z yoki ibora?`, options, correct, reveal: `${item.e} = ${item.a} (${item.uz})`, key: item.a };
  });
}

/** Yangi o'yin savollari (Tez tarjima bundan mustasno — u urug'dan yasaladi). */
export function buildKind(kind: Exclude<RaceKind, 'tr'>, seed: number, n: number, skip: ReadonlySet<string> = new Set()): RaceQ[] {
  const rng = new Rng(seed);
  if (kind === 'scr') return buildScramble(rng, n, skip);
  if (kind === 'chain') return buildChain(rng, n, skip);
  if (kind === 'blank') return buildBlank(rng, n, skip);
  return buildEmoji(rng, n, skip);
}
