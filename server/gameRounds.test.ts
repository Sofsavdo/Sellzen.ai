// Til o'yinlari: savollar to'plami, baholash, mehmon o'yini, chaqiruv, kunlik chaqiruv va duel.
import assert from 'node:assert/strict';
import { ApiError, createDb, join as joinPlayer, playerIdOf } from './db';
import { buildChoice, buildLetters, buildTiles, dictFor, GAME_LANGS, LANG_LEVELS, LETTERS_LANGS, norm } from './games/pools';
import { scoreChoice, scoreLetters, scoreTiles, SEED_BONUS, speedBonus } from './games/scoring';
import { createGameDuel, dayOf, DAILY_LEVELS, getGameDuel, roundChallengeInfo, roundRating, roundXp, setPlayName, SPEC, startRound, submitRound } from './gameRounds';
import { wordHash } from '../src/lib/gameWords';

// To'plamlar: har til va darajada savollar bor, to'g'ri javob variantlarda bitta, variantlar takrorlanmaydi
for (const lang of GAME_LANGS) {
  for (const level of LANG_LEVELS[lang]) {
    for (let seed = 1; seed <= 15; seed++) {
      const r = buildChoice(seed, lang, [level], 40);
      assert.equal(r.questions.length, 40, `${lang} ${level}`);
      assert.equal(new Set(r.questions.map((q) => q.text)).size, 40, `${lang} ${level}: savollar takrorlanmasin`);
      r.questions.forEach((q, i) => {
        assert.equal(q.options.length, 4);
        assert.equal(new Set(q.options.map(norm)).size, 4, `${lang} ${level} ${seed} ${q.text}`);
        const k = r.key[i]!;
        assert.ok(k.correct >= 0 && k.correct < 4);
        const rv = r.review[q.id]!;
        assert.equal(q.options[k.correct], q.ask === 'meaning' ? rv.uz : rv.tx);
      });
      // Bir xil urug' — bir xil savollar (chaqiruv shunga tayanadi)
      assert.deepEqual(buildChoice(seed, lang, [level], 40).questions, r.questions);
    }
    const t = buildTiles(3, lang, [level], 25);
    assert.equal(t.questions.length, 25);
    t.questions.forEach((q, i) => {
      const ans = [...t.key[i]!.answer];
      assert.equal(q.size, ans.length);
      // Kerakli harflarning hammasi kartochkalarda bor
      const pool = [...q.tiles];
      for (const ch of ans) { const j = pool.indexOf(ch); assert.ok(j >= 0, `${lang} ${q.uz}: ${ch}`); pool.splice(j, 1); }
    });
  }
}
// Harflar o'yini: koreys tilidan boshqa tillarda; har so'z urug' harflaridan yasaladi; xeshlar o'yin id'siga bog'liq
for (const lang of LETTERS_LANGS) {
  for (let seed = 1; seed <= 10; seed++) {
    const r = buildLetters(seed, lang, 'play1')!;
    assert.ok(r && r.valid.includes(r.seedWord) && r.valid.length >= 4, lang);
    assert.deepEqual([...r.letters].sort(), [...r.seedWord].sort());
    assert.deepEqual(new Set(r.hashes), new Set(r.valid.map((w) => wordHash('play1', w))));
    assert.notDeepEqual(buildLetters(seed, lang, 'play2')!.hashes.sort(), [...r.hashes].sort());
  }
  assert.ok(dictFor(lang).meaning.size > 300);
}
assert.equal(buildLetters(1, 'ko', 'x'), null);

// Baholash: tezlik bonusi, imkonsiz tezlik, vaqtdan tashqari javoblar
assert.equal(speedBonus(0), 10); assert.equal(speedBonus(5_000), 0); assert.equal(speedBonus(2_500), 5);
const key = [{ id: 'q1', correct: 2 }, { id: 'q2', correct: 0 }, { id: 'q3', correct: 1 }];
let o = scoreChoice(key, [{ q: 'q1', choice: 2, ms: 2_500 }, { q: 'q1', choice: 2, ms: 1000 }, { q: 'q2', choice: 1, ms: 1000 }, { q: 'zz', choice: 0, ms: 10 }], { durationMs: 60_000, elapsedMs: 10_000 });
assert.deepEqual([o.score, o.correct, o.answered, o.flags, o.wrong], [15, 1, 2, [], ['q2']]);
o = scoreChoice(key, [{ q: 'q1', choice: 2, ms: 100 }], { durationMs: 60_000, elapsedMs: 10_000 });
assert.deepEqual(o.flags, ['too_fast']);
o = scoreChoice(key, [{ q: 'q1', choice: 2, ms: 30_000 }, { q: 'q2', choice: 0, ms: 30_000 }], { durationMs: 60_000, elapsedMs: 10_000 });
assert.ok(o.flags.includes('time_mismatch'));
o = scoreChoice(key, [{ q: 'q1', choice: 2, ms: 62_000 }, { q: 'q2', choice: 0, ms: 5_000 }], { durationMs: 60_000, elapsedMs: 70_000 });
assert.equal(o.answered, 1, 'raund vaqtidan keyingi javob olinmaydi');
o = scoreTiles([{ id: 't1', answer: 'haus' }], [{ q: 't1', text: ' Haus ', ms: 2_000 }], { durationMs: 60_000, elapsedMs: 5_000 });
assert.equal(o.correct, 1);
const lt = scoreLetters(['stone', 'one', 'tone', 'note'], 'stone', ['tone', 'tone', 'ONE', 'xyz', 'no', 'stone'], 3);
assert.equal(lt.score, 20 + 10 + 30 + SEED_BONUS); assert.equal(lt.rejected, 3); assert.ok(lt.usedSeed);

// O'yin oqimi
const db = createDb();
let now = Date.UTC(2026, 11, 14, 8, 0, 0);
const a = joinPlayer(db, 'Ali', now), b = joinPlayer(db, 'Vali', now);
const seedOf = (id: string): number => (db.prepare('SELECT seed FROM game_plays WHERE id = ?').get(id) as { seed: number }).seed;
const perfect = (id: string, lang: 'en' | 'de' | 'ru' | 'ko' | 'tr', levels: string[], n: number, ms = 1500) =>
  buildChoice(seedOf(id), lang, levels, n).key.slice(0, 20).map((k) => ({ q: k.id, choice: k.correct, ms }));

// Mehmon: ro'yxatsiz o'ynaydi, natija hisoblanadi, lekin reytingga kirmaydi
const g = startRound(db, '', { game: 'blitz', lang: 'en', level: 'A1', name: 'Mehmon' }, '1.1.1.1', now);
assert.equal(g.questions!.length, SPEC.blitz.n); assert.equal(g.challenger, null);
assert.ok(!JSON.stringify(g).includes('"correct"'), 'kalit mijozga yuborilmaydi');
let r = submitRound(db, '', g.id, { answers: perfect(g.id, 'en', ['A1'], 40) }, now + 40_000);
assert.equal(r.correct, 20); assert.ok(r.counted); assert.equal(r.rating.players, 0);
assert.throws(() => submitRound(db, '', g.id, { answers: [] }, now + 41_000), (e: ApiError) => e.status === 409);

// Hisobli o'yinchi: reytingga kiradi, XP oladi
const s1 = startRound(db, a.token, { game: 'blitz', lang: 'en', level: 'A1' }, 'x', now);
r = submitRound(db, a.token, s1.id, { answers: perfect(s1.id, 'en', ['A1'], 40) }, now + 40_000);
assert.ok(r.counted); assert.equal(r.xp, roundXp(20, true, false)); assert.equal(r.xp, 40);
assert.equal(r.rating.me!.rank, 1);
// Boshqasi tokenisiz yakunlay olmaydi
const s1b = startRound(db, a.token, { game: 'blitz', lang: 'en', level: 'A1' }, 'x', now);
assert.throws(() => submitRound(db, b.token, s1b.id, { answers: [] }, now + 1000), (e: ApiError) => e.status === 404);
// Juda kech yuborilgan natija hisoblanmaydi
r = submitRound(db, a.token, s1b.id, { answers: perfect(s1b.id, 'en', ['A1'], 40) }, now + 120_000);
assert.ok(!r.counted && r.flags.includes('late'));

// Chaqiruv: do'st xuddi shu savollarni yechadi va natijalar solishtiriladi
const info = roundChallengeInfo(db, s1.id);
assert.deepEqual([info.nickname, info.game, info.lang, info.level], ['Ali', 'blitz', 'en', 'A1']);
const c1 = startRound(db, b.token, { challenge: s1.id, game: 'letters', lang: 'en' }, 'x', now);
assert.deepEqual([c1.game, c1.lang, c1.level, c1.challenger?.nickname], ['blitz', 'en', 'A1', 'Ali']);
assert.deepEqual(c1.questions, s1.questions);
r = submitRound(db, b.token, c1.id, { answers: perfect(c1.id, 'en', ['A1'], 40).slice(0, 5) }, now + 20_000);
assert.equal(r.versus!.won, false); assert.equal(r.versus!.nickname, 'Ali');
// O'z chaqiruvi — yangi savollar
const own = startRound(db, a.token, { challenge: s1.id, game: 'blitz', lang: 'en', level: 'A1' }, 'x', now);
assert.equal(own.challenger, null);
// Hisoblanmagan o'yin chaqiruv bo'lolmaydi
assert.throws(() => roundChallengeInfo(db, s1b.id), (e: ApiError) => e.status === 404);

// Kunlik chaqiruv: hamma uchun bir xil, faqat birinchi urinish hisoblanadi
const d1 = startRound(db, a.token, { game: 'daily', lang: 'en' }, 'x', now);
const d2 = startRound(db, b.token, { game: 'daily', lang: 'en' }, 'x', now);
assert.equal(d1.day, dayOf(now)); assert.deepEqual(d1.questions, d2.questions); assert.equal(d1.questions!.length, 10);
r = submitRound(db, a.token, d1.id, { answers: perfect(d1.id, 'en', DAILY_LEVELS.en, 10) }, now + 30_000);
assert.ok(r.counted); assert.equal(r.xp, roundXp(10, true, true));
const d3 = startRound(db, a.token, { game: 'daily', lang: 'en' }, 'x', now);
r = submitRound(db, a.token, d3.id, { answers: perfect(d3.id, 'en', DAILY_LEVELS.en, 10) }, now + 30_000);
assert.ok(!r.counted && r.flags.includes('daily_repeat'));
assert.equal(roundRating(db, a.token, 'daily', 'en', null, null, now).me!.score, 170);
// Toshkent yarim tunida yangi kun
assert.equal(dayOf(Date.UTC(2026, 11, 14, 18, 59)), '2026-12-14'); assert.equal(dayOf(Date.UTC(2026, 11, 14, 19, 1)), '2026-12-15');

// Harflar o'yini (90 soniya)
const l1 = startRound(db, '', { game: 'letters', lang: 'en' }, '2.2.2.2', now);
assert.ok(l1.letters && l1.letters.hashes.length === l1.letters.total);
const lr = buildLetters(seedOf(l1.id), 'en', l1.id)!;
r = submitRound(db, '', l1.id, { words: lr.valid.slice(0, 3) }, now + 60_000);
assert.ok(r.counted); assert.equal(r.correct, 3); assert.ok(r.review.length === lr.valid.length && r.review.filter((x) => x.found).length === 3);
assert.throws(() => startRound(db, '', { game: 'letters', lang: 'ko' }, '2.2.2.2', now), (e: ApiError) => e.status === 409);
// Noto'g'ri ma'lumot
assert.throws(() => startRound(db, '', { game: 'blitz', lang: 'fr', level: 'A1' }, '3.3.3.3', now), (e: ApiError) => e.status === 400);
assert.throws(() => startRound(db, '', { game: 'blitz', lang: 'en', level: 'C2' }, '3.3.3.3', now), (e: ApiError) => e.status === 400);
// O'yinlar faqat ingliz tilida (egasi, 2026-12-14)
for (const lang of ['de', 'ru', 'ko', 'tr']) assert.throws(() => startRound(db, '', { game: 'blitz', lang, level: 'A1' }, '3.3.3.3', now), (e: ApiError) => e.status === 409);
assert.throws(() => startRound(db, '', { game: 'daily', lang: 'ru' }, '3.3.3.3', now), (e: ApiError) => e.status === 409);

// Duel: mehmon ham ochadi; do'stlar chaqiruv orqali o'ynab jadvalga tushadi
const du = createGameDuel(db, '', 'round', g.id, '1.1.1.1', now);
assert.equal(du.code.length, 6); assert.equal(du.board.length, 1); assert.equal(du.creator, 'Mehmon');
assert.equal(createGameDuel(db, '', 'round', g.id, '1.1.1.1', now).code, du.code, 'bir o‘yindan bitta duel');
const j = startRound(db, b.token, { challenge: du.play }, 'x', now);
submitRound(db, b.token, j.id, { answers: perfect(j.id, 'en', ['A1'], 40).slice(0, 10) }, now + 20_000);
const board = getGameDuel(db, du.code.toLowerCase()).board;
assert.deepEqual(board.map((x) => x.nickname), ['Mehmon', 'Vali']);
// Boshqaning hisobli o'yinidan duel ochib bo'lmaydi; hisoblanmagan natijadan ham
assert.throws(() => createGameDuel(db, b.token, 'round', s1.id, 'x', now), (e: ApiError) => e.status === 404);
assert.throws(() => createGameDuel(db, a.token, 'round', s1b.id, 'x', now), (e: ApiError) => e.status === 409);
assert.throws(() => getGameDuel(db, 'ZZZZZZ'), (e: ApiError) => e.status === 404);

// IQ duel: IQ test natijasidan ham duel ochiladi; jadvalda IQ ballari
db.prepare("INSERT INTO iq_plays (id, player_id, guest_name, seed, started_at, finished_at, iq, counted) VALUES ('iqplay01', NULL, 'Sardor', 7, ?, ?, 118, 1)").run(now, now + 600_000);
db.prepare("INSERT INTO iq_plays (id, player_id, guest_name, seed, challenge_of, started_at, finished_at, iq, counted) VALUES ('iqplay02', ?, NULL, 7, 'iqplay01', ?, ?, 124, 1)").run(playerIdOf(db, b.token, now), now, now + 600_000);
const iqd = createGameDuel(db, '', 'iq', 'iqplay01', '4.4.4.4', now);
assert.equal(iqd.game, 'iq'); assert.deepEqual(iqd.board.map((x) => x.score), [124, 118]); assert.equal(iqd.creator, 'Sardor');

// Mehmon ismi natijadan keyin yoziladi; hisobli o'yinga va 24 soatdan keyin yozilmaydi
const gn = startRound(db, '', { game: 'blitz', lang: 'en', level: 'A2' }, '5.5.5.5', now);
setPlayName(db, 'round', gn.id, '  Zarina  ', now + 60_000);
assert.equal((db.prepare('SELECT guest_name FROM game_plays WHERE id = ?').get(gn.id) as { guest_name: string }).guest_name, 'Zarina');
assert.throws(() => setPlayName(db, 'round', s1.id, 'X', now), (e: ApiError) => e.status === 404);
assert.throws(() => setPlayName(db, 'round', gn.id, 'X', now + 25 * 3_600_000), (e: ApiError) => e.status === 404);
assert.throws(() => setPlayName(db, 'bad', gn.id, 'X', now), (e: ApiError) => e.status === 400);
setPlayName(db, 'iq', 'iqplay01', 'Sardor aka', now);
assert.equal(getGameDuel(db, iqd.code).creator, 'Sardor aka');

// Takrorsiz: o'yinchining oxirgi o'yinlarida chiqqan so'zlar yangi o'yinda qaytmaydi; chaqiruv aynan shu savollarni beradi
{
  const fdb = createDb(':memory:');
  const t = Date.UTC(2026, 11, 15, 8);
  const pa = joinPlayer(fdb, 'Zarina', t), pb = joinPlayer(fdb, 'Bek', t);
  const wordsOf = (id: string): string[] => JSON.parse(String((fdb.prepare('SELECT words FROM game_plays WHERE id = ?').get(id) as { words: string }).words));
  const plays = [0, 1, 2].map((i) => startRound(fdb, pa.token, { game: 'blitz', lang: 'en', level: 'A1' }, 'x', t + i * 120_000));
  const [w0, w1, w2] = plays.map((x) => new Set(wordsOf(x.id)));
  for (const w of w1!) assert.ok(!w0!.has(w), `qayta chiqdi: ${w}`);
  for (const w of w2!) assert.ok(!w0!.has(w) && !w1!.has(w), `qayta chiqdi: ${w}`);
  // baholash chetlangan so'zlar bilan qayta yasalgan savollarga mos
  const row = fdb.prepare('SELECT seed, skip FROM game_plays WHERE id = ?').get(plays[2]!.id) as { seed: number; skip: string };
  const key = buildChoice(row.seed, 'en', ['A1'], 40, new Set(JSON.parse(row.skip))).key;
  const done = submitRound(fdb, pa.token, plays[2]!.id, { answers: key.slice(0, 20).map((k) => ({ q: k.id, choice: k.correct, ms: 1500 })) }, t + 240_000 + 40_000);
  assert.equal(done.correct, 20, 'takrorsiz o‘yin to‘g‘ri baholanadi');
  const ch = startRound(fdb, pb.token, { challenge: plays[2]!.id }, 'x', t + 300_000);
  assert.deepEqual(ch.questions, plays[2]!.questions, 'do‘st xuddi shu savollarni oladi');
  // tarjima (harflar) o'yini ham
  const t1 = startRound(fdb, pa.token, { game: 'translate', lang: 'en', level: 'A1' }, 'x', t + 400_000);
  const t2 = startRound(fdb, pa.token, { game: 'translate', lang: 'en', level: 'A1' }, 'x', t + 500_000);
  const tw1 = new Set(wordsOf(t1.id));
  for (const w of wordsOf(t2.id)) assert.ok(!tw1.has(w), `tarjimada qayta chiqdi: ${w}`);
}

console.log('gameRounds: ok');
