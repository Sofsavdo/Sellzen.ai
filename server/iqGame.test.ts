// IQ test: savollar generatori, baholash (Davra testlaridan ko'chirildi) va Sellzen o'yin oqimi (mehmon, chaqiruv, reyting).
import assert from 'node:assert/strict';
import { ApiError, createDb, join as joinPlayer } from './db';
import { buildIqTest, IQ_TEST_LENGTH } from './iq/iq-bank';
import { estimateIq } from './iq/iq-scoring';
import { cleanGuestName, iqChallengeInfo, iqRating, isRushed, MIN_DURATION_MS, startIq, submitIq } from './iqGame';

const figKey = (f: unknown): string => JSON.stringify(f);

// Generator: 25 ta topshiriq, osondan qiyinga, to'g'ri javob bor, variantlar takrorlanmaydi
for (let seed = 1; seed <= 150; seed++) {
  const { items, key } = buildIqTest(seed);
  assert.equal(items.length, IQ_TEST_LENGTH); assert.equal(key.length, IQ_TEST_LENGTH);
  items.forEach((item, i) => {
    const k = key[i]!;
    assert.ok(k.correct >= 0 && k.correct < item.options.length, `seed ${seed} item ${i}`);
    assert.ok(item.options.length >= 4);
    const keys = item.options.map(figKey);
    if (item.kind === 'odd') assert.equal(keys.filter((x) => x === keys[k.correct]).length, 1);
    else assert.equal(new Set(keys).size, keys.length, `seed ${seed} item ${i} (${item.kind})`);
    if (i > 0) assert.ok(item.level >= items[i - 1]!.level);
  });
}
// Turlar xilma-xil: har biri 2–4 marta, ketma-ket emas, bir darajada bir martadan
for (let seed = 1; seed <= 200; seed++) {
  const { key } = buildIqTest(seed);
  const counts = new Map<string, number>();
  key.forEach((k, i) => {
    counts.set(k.kind, (counts.get(k.kind) ?? 0) + 1);
    if (i > 0) assert.notEqual(k.kind, key[i - 1]!.kind, `seed ${seed} item ${i}`);
    assert.equal(key.filter((x) => x.level === k.level && x.kind === k.kind).length, 1);
  });
  assert.equal(counts.size, 9);
  for (const n of counts.values()) assert.ok(n >= 2 && n <= 4);
}
// Bir urug' — bir xil test (chaqiruv shunga tayanadi)
assert.deepEqual(buildIqTest(42), buildIqTest(42));
assert.notDeepEqual(buildIqTest(42).items, buildIqTest(43).items);
// To'g'ri javob bir joyda turib qolmaydi
{
  const counts: Record<string, number[]> = {};
  for (let seed = 1; seed <= 300; seed++) for (const k of buildIqTest(seed).key) { const arr = (counts[k.kind] ??= [0, 0, 0, 0, 0, 0]); arr[k.correct] = (arr[k.correct] ?? 0) + 1; }
  for (const [kind, arr] of Object.entries(counts)) {
    const total = arr.reduce((a, b) => a + b, 0);
    const slots = kind === 'rotation' ? 4 : 5;
    assert.ok(Math.max(...arr) / total < 2.2 / slots, kind);
  }
}
// Mijozga boradigan topshiriqlarda javob yo'q
assert.doesNotMatch(JSON.stringify(buildIqTest(7).items), /correct|answer/i);

// Baholash
const { key } = buildIqTest(11);
const answersWith = (n: (i: number) => boolean) => key.map((k, i) => (n(i) ? k.correct : (k.correct + 1) % k.options));
const top = estimateIq(key, answersWith(() => true)), bottom = estimateIq(key, answersWith(() => false)), half = estimateIq(key, answersWith((i) => i % 2 === 0));
assert.ok(top.iq >= 125 && bottom.iq <= 75 && half.iq > bottom.iq && half.iq < top.iq);
assert.equal(top.correct, IQ_TEST_LENGTH);
{
  const order = key.map((_, i) => i).sort((a, b) => key[a]!.level - key[b]!.level || a - b);
  let last = 0;
  for (let n = 0; n <= key.length; n++) { const s = new Set(order.slice(0, n)); const e = estimateIq(key, answersWith((i) => s.has(i))); assert.ok(e.iq >= last, 'bitta ko‘p to‘g‘ri javob ballni tushirmaydi'); last = e.iq; }
}
const mid = estimateIq(key, answersWith((i) => key[i]!.level <= 3));
assert.ok(mid.iq > 90 && mid.iq < 125 && mid.low < mid.iq && mid.high > mid.iq && mid.percentile > 20);
assert.equal(estimateIq(key, undefined).answered, 0);
assert.equal(estimateIq(key, ['x', null, 99, -1]).correct, 0);
{
  let sum = 0;
  for (let s = 0; s < 40; s++) { const { key: k } = buildIqTest(1000 + s); sum += estimateIq(k, k.map((e, i) => (i * 7 + s) % e.options)).iq; }
  assert.ok(sum / 40 < 85, 'tasodifiy tanlash o‘rtachadan ancha past');
}
// Shoshilish
assert.equal(isRushed(Array(25).fill(800), 25), true);
assert.equal(isRushed(Array(25).fill(9_000), 25), false);
assert.equal(isRushed([...Array(10).fill(500), ...Array(15).fill(8_000)], 25), false);
assert.equal(isRushed(undefined, 25), false);

// ---- Sellzen o'yin oqimi ----
const db = createDb();
const T = Date.UTC(2026, 11, 14, 8);
const fails = (f: () => unknown, status: number, m: string) => assert.throws(f, (e: ApiError) => e.status === status, m);
const slow = Array(25).fill(8_000);
const a = joinPlayer(db, 'Aziza', T);
const b = joinPlayer(db, 'Bobur', T);
const answersFor = (play: { items: { id: string }[] }, seedKey: ReturnType<typeof buildIqTest>['key'], good: (i: number) => boolean) =>
  play.items.map((_, i) => (good(i) ? seedKey[i]!.correct : (seedKey[i]!.correct + 1) % seedKey[i]!.options));
const seedOf = (id: string) => (db.prepare('SELECT seed FROM iq_plays WHERE id = ?').get(id) as { seed: number }).seed;

// Hisobli o'yinchi: natija reytingga kiradi, XP beriladi, javob kaliti mijozga bormaydi
const pa = startIq(db, a.token, null, undefined, '1.1.1.1', T);
assert.equal(pa.items.length, 25); assert.equal(pa.challenger, null);
const ra = submitIq(db, a.token, pa.id, answersFor(pa, buildIqTest(seedOf(pa.id)).key, () => true), slow, T + MIN_DURATION_MS + 1);
assert.equal(ra.counted, true); assert.ok(ra.iq >= 125); assert.ok(ra.xp > 0 && ra.xp <= 70);
assert.deepEqual(ra.rating.me, { rank: 1, iq: ra.iq });
fails(() => submitIq(db, a.token, pa.id, [], slow, T + MIN_DURATION_MS + 2), 409, 'ikki marta yakunlab bo‘lmaydi');
// Boshqaning hisobli testini yakunlab bo'lmaydi
const pb0 = startIq(db, b.token, null, undefined, '2.2.2.2', T);
fails(() => submitIq(db, a.token, pb0.id, [], slow, T + MIN_DURATION_MS + 1), 404, 'begona test');

// Shoshilgan / juda tez / kam javob — hisobga olinmaydi, XP yo'q
const rushed = submitIq(db, b.token, pb0.id, answersFor(pb0, buildIqTest(seedOf(pb0.id)).key, () => true), Array(25).fill(500), T + 10_000);
assert.equal(rushed.counted, false); assert.ok(rushed.flags.includes('rushed') && rushed.flags.includes('too_fast')); assert.equal(rushed.xp, 0);
fails(() => iqChallengeInfo(db, pb0.id), 404, 'hisoblanmagan natija bilan chaqirib bo‘lmaydi');

// Chaqiruv: mehmon (ro'yxatdan o'tmagan) Aziza havolasidan kiradi — xuddi shu savollar, natija solishtiriladi
assert.deepEqual(iqChallengeInfo(db, pa.id), { nickname: 'Aziza', iq: ra.iq, title: ra.band });
const g = startIq(db, '', pa.id, '  Do‘st\u0000 <b>Ali</b>  ', '3.3.3.3', T);
assert.equal(g.challenger?.nickname, 'Aziza');
assert.deepEqual(g.items, pa.items, 'chaqiruvda bir xil savollar');
const rg = submitIq(db, '', g.id, answersFor(g, buildIqTest(seedOf(g.id)).key, (i) => i < 12), slow, T + MIN_DURATION_MS + 5);
assert.equal(rg.counted, true);
assert.equal(rg.versus?.nickname, 'Aziza'); assert.equal(rg.versus?.won, false);
assert.equal(rg.rating.me, null, 'mehmon reytingga kirmaydi');
assert.equal(iqRating(db, a.token, T).players, 1, 'reyting faqat hisobli o‘yinchilar');
// Mehmon natijasi bilan ham chaqirish mumkin (ismi tozalangan)
assert.equal(iqChallengeInfo(db, g.id).nickname, 'Do‘st bAli/b');
// O'z chaqiruvini o'zi yechsa — yangi urug' (savollarni yodlab natijani ko'tarib bo'lmaydi)
const own = startIq(db, a.token, pa.id, undefined, '1.1.1.1', T + 1);
assert.equal(own.challenger, null);

// Mehmon chegarasi: IP bo'yicha soatiga 12 ta; ism tozalash
for (let i = 0; i < 12; i++) startIq(db, '', null, null, '9.9.9.9', T + i);
fails(() => startIq(db, '', null, null, '9.9.9.9', T + 20), 429, 'mehmon chegarasi');
startIq(db, '', null, null, '9.9.9.9', T + 3_600_001 + 20);
assert.equal(cleanGuestName('   '), null);
assert.equal(cleanGuestName('x'.repeat(40))?.length, 24);
console.log('iqGame: ok');
