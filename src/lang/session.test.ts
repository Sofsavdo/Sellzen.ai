import assert from 'node:assert/strict';
import { COURSES, lessonsOf } from '../content/course';
import { mergeSnapshot } from '../lib/progressMerge';
import { decompose, readSyllable } from './hangul';
import { buildSession, cardIdsOf, emptyProgress, grade, isDone, isUnlocked, nextLesson, seeded, examDone, examId, examItems, examOpen, hasExam, readiness, MOCK_FULL_MIN_LESSONS, MOCK_FULL_N, answerOf, crossedMilestones, lessonsDone, passageItem, MOCK_MIN_LESSONS, mockFullOpen, mockItems, mockOpen, mockPool, mockScore } from './session';
import { applyResults, markDone } from './store';
import type { Card, Exercise } from './types';

const ko = COURSES.ko;
const lessons = lessonsOf(ko);
const rnd0 = () => seeded(42);
let p = emptyProgress();

// 1) Har bir dars uchun sessiya tuziladi: o'rgatish bilan boshlanadi, hajmi chegarada, har bir pick'da to'g'ri javob variantlar ichida va takrorlanmaydi
for (const l of lessons) {
  const s = buildSession({ course: ko, lesson: l, progress: p, now: 1e12, rnd: rnd0() });
  assert.ok(s.length >= 8 && s.length <= 60, `${l.id}: hajm ${s.length}`);
  assert.equal(s[0]!.kind, 'learn', `${l.id}: yangi dars o'rgatishdan boshlanadi`);
  for (const e of s) {
    if (e.kind === 'pick') {
      assert.ok(e.options.length >= 2 && e.options.length <= 4, `${l.id}: variantlar soni`);
      assert.equal(new Set(e.options).size, e.options.length, `${l.id}: variantlar takrorlanmaydi (${e.options})`);
      assert.ok(e.answer >= 0 && e.answer < e.options.length);
    }
    if (e.kind === 'build') { assert.equal(grade(e, { tiles: e.answer.split(' ') }), true); assert.ok(e.tiles.length >= 2); }
    if (e.kind === 'match') assert.ok(e.pairs.length >= 3);
  }
}

// 2) Variantlik: bir xil dars ikki xil urug'da turli mashqlar beradi (yodlab bo'lmaydi)
const l3 = lessons[2]!;
const a = JSON.stringify(buildSession({ course: ko, lesson: l3, progress: p, now: 1, rnd: seeded(1) }));
const b = JSON.stringify(buildSession({ course: ko, lesson: l3, progress: p, now: 1, rnd: seeded(2) }));
assert.notEqual(a, b);
assert.equal(a, JSON.stringify(buildSession({ course: ko, lesson: l3, progress: p, now: 1, rnd: seeded(1) })), 'bir xil urug\' — bir xil natija');

// 3) Tekshirish
const pick = buildSession({ course: ko, lesson: lessons[0]!, progress: p, now: 1, rnd: rnd0() }).find((e): e is Extract<Exercise, { kind: 'pick' }> => e.kind === 'pick')!;
assert.equal(grade(pick, { pick: pick.answer }), true); assert.equal(grade(pick, { pick: (pick.answer + 1) % pick.options.length }), false);
const type: Exercise = { kind: 'type', cardId: 'x', promptUz: 'ona', answer: '어머니' };
assert.equal(grade(type, { text: ' 어머니 ' }), true); assert.equal(grade(type, { text: '어머이' }), false);
const build: Exercise = { kind: 'build', id: 'b', promptUz: 'Men talabaman', tiles: ['입니다', '저', '학생', '는'], answer: '저는 학생입니다' };
assert.equal(grade(build, { tiles: ['저', '는', '학생', '입니다'] }), true); assert.equal(grade(build, { tiles: ['학생', '저', '는', '입니다'] }), false);
assert.equal(grade({ kind: 'match', pairs: [{ id: '1', a: 'a', b: 'b' }, { id: '2', a: 'c', b: 'd' }] }, { matched: 2, mistakes: 0 }), true);
assert.equal(grade({ kind: 'match', pairs: [{ id: '1', a: 'a', b: 'b' }, { id: '2', a: 'c', b: 'd' }] }, { matched: 2, mistakes: 1 }), false);

// 4) Progress: natija SRS ga yoziladi; ochilish; takrorlash keyingi sessiyaga qo'shiladi
const first = lessons[0]!;
const ids = first.cards.map((c) => c.id);
p = applyResults(p, first.id, ids.map((id, i) => ({ id, ok: i % 2 === 0 })), 80, 1000);
assert.equal(p.done[first.id]!.best, 80); assert.equal(isDone(p, first.id), true);
assert.equal(p.srs[ids[0]!]!.box, 1); assert.equal(p.srs[ids[1]!]!.box, 0);
assert.equal(isUnlocked(ko, p, lessons[1]!.id), true); assert.equal(isUnlocked(ko, p, lessons[2]!.id), false);
assert.equal(nextLesson(ko, p)!.id, lessons[1]!.id);
const later = 1000 + 3 * 86_400_000;
const s2 = buildSession({ course: ko, lesson: lessons[1]!, progress: p, now: later, rnd: rnd0() });
assert.ok(s2.some((e) => e.kind === 'pick' && ids.includes(e.cardId)), 'oldingi darsdagi muddati kelgan karta takrorlanadi');
// past aniqlik: dars o'tilmaydi
const q = applyResults(emptyProgress(), first.id, [{ id: ids[0]!, ok: false }], 40, 5);
assert.equal(isDone(q, first.id), false); assert.equal(isUnlocked(ko, q, lessons[1]!.id), false);
// Hangul tekshiruvi orqali o'tkazib yuborish
const skipped = markDone(emptyProgress(), lessons.slice(0, 8).map((l) => l.id), 90, 1);
assert.equal(nextLesson(ko, skipped)!.id, 'ko.u1l1');

// 5) Qurilmalar o'rtasida birlashtirish: o'tilgan dars va ko'proq ko'rilgan karta yo'qolmaydi
const A = JSON.stringify({ ko: p }), B = JSON.stringify({ ko: applyResults(emptyProgress(), lessons[1]!.id, [{ id: lessons[1]!.cards[0]!.id, ok: true }], 70, 2000) });
const m = JSON.parse(mergeSnapshot({ 'bandly.course.v1': A }, { 'bandly.course.v1': B })['bandly.course.v1']!).ko;
assert.ok(m.done[first.id] && m.done[lessons[1]!.id]);

// 6) cardIdsOf
assert.deepEqual(cardIdsOf(pick), [pick.cardId]);
// 7) bo'g'inlar o'qilishi: har bir mashq bo'g'ini haqiqiy Hangul
for (const l of lessons) for (const s of l.syllables ?? []) { assert.ok(decompose(s), `${l.id}: ${s}`); assert.ok(readSyllable(s).length > 0); }
console.log('session.test: OK');
// Hangul tekshiruvi
import { hangulCheck } from './session';
const hc = hangulCheck(ko, seeded(7));
assert.ok(hc.length >= 12 && hc.every((e) => e.kind === 'pick' && e.mode === 'read'), 'Hangul tekshiruvi: faqat o‘qish savollari');
console.log('session.test (hangulCheck): OK');

// Gapirish mashqlari: faqat speak yoqilganda, faqat so'z/ibora kartalaridan
const noSpeak = buildSession({ course: ko, lesson: lessons[2]!, progress: emptyProgress(), now: 1, rnd: seeded(3) });
assert.ok(!noSpeak.some((e) => e.kind === 'speak'));
const withSpeak = buildSession({ course: ko, lesson: lessons[2]!, progress: emptyProgress(), now: 1, rnd: seeded(3), speak: true });
const sp = withSpeak.filter((e): e is Extract<Exercise, { kind: 'speak' }> => e.kind === 'speak');
assert.equal(sp.length, 2); for (const e of sp) assert.ok([...e.tx].length >= 2 && e.say);
assert.equal(grade(sp[0]!, { text: sp[0]!.tx }), false, 'speak interfeysda baholanadi');
console.log('session.test (speak): OK');

// Takrorlash sessiyasi, missiya (suhbat), yozish, ko'nikmalar
import { buildReview, dueCards, skillOf, talkFor, REVIEW_MIN, weakCards } from './session';
import { addSkills, applyResults as apply2, skillPct } from './store';
{
  const empty = buildReview({ course: ko, progress: emptyProgress(), now: 1, rnd: seeded(1) });
  assert.equal(empty.length, 0, 'hech narsa o‘rganilmagan: takrorlash yo‘q');
  // 3 kun o'tgach: o'rganilgan kartalar muddati keldi
  const l1 = lessons[1]!; let pr = apply2(emptyProgress(), l1.id, l1.cards.map((c) => ({ id: c.id, ok: true })), 90, 1000);
  const later = 1000 + 5 * 86_400_000;
  assert.ok(dueCards(ko, pr, later).length >= REVIEW_MIN);
  const rev = buildReview({ course: ko, progress: pr, now: later, rnd: seeded(5), speak: true });
  assert.ok(rev.length >= REVIEW_MIN && rev.every((e) => e.kind !== 'learn'), 'takrorlashda yangi o‘rgatish yo‘q');
  assert.ok(rev.some((e) => e.kind === 'speak'));
  // hali vaqti kelmagan: takrorlash bo'sh, lekin ko'p xato qilingan kartalar "zaif" ro'yxatda
  assert.equal(dueCards(ko, pr, 2000).length, 0);
  const pw = emptyProgress(); for (const c of l1.cards) pw.srs[c.id] = { box: 2, due: 9e12, seen: 4, correct: 1, wrong: 3 }; // ko'p xato, lekin vaqti hali kelmagan
  assert.ok(weakCards(ko, pw, 2000).length >= REVIEW_MIN);
  assert.ok(buildReview({ course: ko, progress: pw, now: 2000, rnd: seeded(2) }).length >= REVIEW_MIN, 'zaif kartalar takrorlanadi');
}
{
  const u1l2 = lessons.find((l) => l.id === 'ko.u1l2')!;
  const talk = talkFor(ko, u1l2, seeded(3)) as Extract<Exercise, { kind: 'talk' }>;
  assert.ok(talk && talk.turns.length === u1l2.dialog!.length);
  for (const t of talk.turns) if (t.who === 'B') { assert.equal(t.options!.length, 3); assert.equal(t.options![t.answer!], t.tx); assert.equal(new Set(t.options).size, 3, 'variantlar takrorlanmaydi'); } else assert.equal(t.options, undefined);
  const full = buildSession({ course: ko, lesson: u1l2, progress: emptyProgress(), now: 1, rnd: seeded(4) });
  assert.ok(full.some((e) => e.kind === 'talk') && full.some((e) => e.kind === 'write'), 'dars missiya va yozishni o‘z ichiga oladi');
  const w = full.find((e): e is Extract<Exercise, { kind: 'write' }> => e.kind === 'write')!;
  assert.equal(grade(w, { text: w.accept[0]! }), true); assert.equal(grade(w, { text: ' ' + w.accept[0] + '. ' }), true, 'bo‘sh joy va tinish belgisi e’tiborsiz'); assert.equal(grade(w, { text: '틀림' }), false);
  assert.equal(skillOf(w), 'write'); assert.equal(skillOf(talk), 'listen');
}
{
  let sk = addSkills(undefined, { listen: { ok: 8, n: 10 } });
  assert.equal(skillPct(sk, 'listen'), 80); assert.equal(skillPct(sk, 'speak'), null, 'ma’lumot kam: ko‘rsatilmaydi');
  for (let i = 0; i < 20; i++) sk = addSkills(sk, { listen: { ok: 0, n: 10 } }); // oxirgi natijalar muhimroq
  assert.ok((skillPct(sk, 'listen') ?? 100) < 20, 'yomon natijalar profilni tushiradi');
  const pr = apply2(emptyProgress(), 'ko.h1', [], 80, 1, { read: { ok: 4, n: 5 } });
  assert.equal(skillPct(pr.skills, 'read'), 80);
}
console.log('session.test (takrorlash, missiya, yozish, ko‘nikma): OK');

// Daraja testi va reja
import { MINUTES_OPTIONS, placementItems, placementOutcome, planSummary } from './session';
import { addDaily, localDay, savePlan, todayMinutes } from './store';
{
  const h = ko.modules[0]!, u1 = ko.modules[1]!;
  const items = placementItems(ko, u1, seeded(9), 4);
  assert.equal(items.length, 4); assert.ok(items.every((e) => e.kind === 'pick'), 'jim test: faqat tanlash');
  const items2 = placementItems(ko, u1, seeded(10), 4);
  assert.notEqual(JSON.stringify(items), JSON.stringify(items2), 'har safar boshqa savollar');
  // natija: Hangul o'tdi, 1-unit o'tmadi → 1-unit boshidan
  let o = placementOutcome(ko, [h.id]);
  assert.equal(o.doneIds.length, h.lessons.length); assert.equal(o.start!.id, 'ko.u1l1');
  o = placementOutcome(ko, []); assert.equal(o.doneIds.length, 0); assert.equal(o.start!.id, 'ko.h1');
  o = placementOutcome(ko, ko.modules.map((m) => m.id)); assert.equal(o.start, null, 'hammasi o‘tgan');
  // reja: har 10 daqiqada 1 dars
  const pr0 = emptyProgress();
  const total = lessons.length;
  assert.deepEqual(planSummary(ko, pr0, 10), { remaining: total, perDay: 1, days: total });
  assert.equal(planSummary(ko, pr0, 30).perDay, 3); assert.equal(planSummary(ko, pr0, 30).days, Math.ceil(total / 3));
  assert.deepEqual([...MINUTES_OPTIONS], [10, 15, 20, 30]);
  // kunlik hisob: bir kunda yig'iladi, ertasi kuni nolga tushadi
  const t0 = new Date(2026, 11, 1, 10).getTime();
  let d = addDaily(undefined, 300, t0); d = addDaily(d, 240, t0 + 3600_000);
  assert.deepEqual(d, { day: localDay(t0), secs: 540, sessions: 2 });
  assert.equal(todayMinutes({ srs: {}, done: {}, daily: d }, t0 + 7200_000), 9);
  assert.equal(todayMinutes({ srs: {}, done: {}, daily: d }, t0 + 30 * 3600_000), 0, 'ertasi kuni 0');
  // savePlan o'tilgan darslarni belgilaydi (localStorage yo'q muhitda sinab bo'lmaydi — sof qismi): markDone orqali
  const placed = markDone(emptyProgress(), o.doneIds, 80, 1); assert.ok(isDone(placed, 'ko.h1'));
  void savePlan;
  // qurilmalar: reja — oxirgisi; kunlik — ko'prog'i
  const A = JSON.stringify({ ko: { srs: {}, done: {}, plan: { goal: 'work', minutes: 10, at: 5, startLesson: null, tested: true }, daily: { day: '2026-12-01', secs: 100, sessions: 1 } } });
  const B = JSON.stringify({ ko: { srs: {}, done: {}, plan: { goal: 'fun', minutes: 20, at: 9, startLesson: null, tested: false }, daily: { day: '2026-12-01', secs: 400, sessions: 3 } } });
  const mm = JSON.parse(mergeSnapshot({ 'bandly.course.v1': A }, { 'bandly.course.v1': B })['bandly.course.v1']!).ko;
  assert.equal(mm.plan.goal, 'fun'); assert.equal(mm.daily.secs, 400);
}
console.log('session.test (daraja testi, reja): OK');

// Unit nazorati va tayyorlik
{
  const u3 = ko.modules.find((m) => m.id === 'ko.u3')!;
  assert.ok(!hasExam(ko, ko.modules[0]!), 'Hangul uchun alohida tekshiruv bor'); assert.ok(hasExam(ko, u3));
  const ex = examItems(ko, u3, seeded(3));
  assert.ok(ex.length >= 12, `nazorat savollari: ${ex.length}`);
  assert.ok(ex.some((e) => e.kind === 'build') && ex.some((e) => e.kind === 'write') && ex.some((e) => e.kind === 'pick'));
  // har dars kamida bitta karta bilan qatnashadi
  const own = new Map(u3.lessons.map((l) => [l.id, new Set(l.cards.map((c) => c.id))]));
  for (const l of u3.lessons) assert.ok(ex.some((e) => e.kind === 'pick' && own.get(l.id)!.has(e.cardId)), `${l.id}: nazoratda yo‘q`);
  assert.notEqual(JSON.stringify(ex), JSON.stringify(examItems(ko, u3, seeded(4))), 'har safar boshqacha');
  // ochilish: hamma darslar o'tilgach
  let pr = emptyProgress(); assert.ok(!examOpen(pr, u3));
  pr = markDone(pr, u3.lessons.map((l) => l.id), 80, 1); assert.ok(examOpen(pr, u3));
  assert.ok(!examDone(pr, u3.id)); pr = markDone(pr, [examId(u3.id)], 65, 2); assert.ok(!examDone(pr, u3.id), '70% dan past');
  pr = markDone(pr, [examId(u3.id)], 75, 3); assert.ok(examDone(pr, u3.id));
  // tayyorlik
  const r0 = readiness(ko, emptyProgress());
  assert.equal(r0.pct, 0); assert.ok(!r0.ready); assert.equal(r0.lessons.total, ko.modules.length === 9 ? 32 : r0.lessons.total);
  assert.ok(r0.exams.total >= 8, 'unit nazoratlari hisoblangan');
  const all = ko.modules.filter((m) => (m.level ?? 'A1') === 'A1');
  let full = markDone(emptyProgress(), all.flatMap((m) => m.lessons.map((l) => l.id)), 90, 1);
  assert.ok(!readiness(ko, full).ready, 'nazoratsiz tayyor emas'); assert.equal(readiness(ko, full).pct, 60);
  full = markDone(full, all.filter((m) => hasExam(ko, m)).map((m) => examId(m.id)), 90, 2);
  assert.ok(readiness(ko, full).ready === false, 'ko‘nikma ma’lumoti yo‘q — hali tayyor deb bo‘lmaydi'); assert.equal(readiness(ko, full).pct, 100);
  full = { ...full, skills: { listen: { ok: 9, n: 10 }, read: { ok: 9, n: 10 }, write: { ok: 8, n: 10 }, speak: { ok: 7, n: 10 } } };
  assert.ok(readiness(ko, full).ready); assert.equal(readiness(ko, full).skillsAvg, 83);
  assert.ok(!readiness(ko, { ...full, skills: { ...full.skills!, write: { ok: 1, n: 10 }, read: { ok: 1, n: 10 } } }).ready, 'ko‘nikma past — tayyor emas');
}
console.log('session.test (nazorat, tayyorlik): OK');

// EPS-TOPIK mashq testi
{
  assert.ok(!mockOpen(ko, emptyProgress()), 'bo‘sh progressda yopiq');
  const some = markDone(emptyProgress(), lessons.slice(0, MOCK_MIN_LESSONS).map((l) => l.id), 80, 1);
  assert.ok(mockOpen(ko, some)); assert.ok(!mockFullOpen(ko, some), 'to‘liq test 40 darsdan keyin');
  const doneIds = new Set(lessons.slice(0, MOCK_MIN_LESSONS).map((l) => l.id));
  const owned = new Set<string>();
  for (const l of lessons.filter((x) => doneIds.has(x.id))) { l.cards.forEach((c) => owned.add(c.id)); (l.sentences ?? []).forEach((s) => owned.add(s.id)); (l.dialog ?? []).forEach((_, i) => owned.add(`${l.id}.d${i + 1}`)); }
  for (const sec of ['listen', 'read'] as const) {
    const it = mockItems(ko, some, sec, seeded(5));
    assert.equal(it.length, 15); assert.ok(it.every((e) => e.kind === 'pick' && e.options.length === 4 && owned.has(e.cardId)), `${sec}: faqat o‘tilgan darslardan, 4 variant`);
    assert.ok(it.every((e) => e.kind === 'pick' && e.mode === (sec === 'listen' ? 'hear' : 'see')));
    assert.notEqual(JSON.stringify(it), JSON.stringify(mockItems(ko, some, sec, seeded(6))), 'har safar boshqacha');
    const texts = it.map((e) => (e.kind === 'pick' ? e.say : '')); assert.equal(new Set(texts).size, texts.length, 'savollar takrorlanmaydi');
  }
  // to'liq test: 20 + 20, o'tilgan 40 darsdan, savollar takrorlanmaydi
  const big = markDone(emptyProgress(), lessons.slice(0, MOCK_FULL_MIN_LESSONS).map((l) => l.id), 80, 1);
  assert.ok(mockFullOpen(ko, big));
  const full = mockItems(ko, big, 'listen', seeded(7), MOCK_FULL_N); assert.equal(full.length, 20);
  assert.equal(new Set(full.map((e) => (e.kind === 'pick' ? e.say : ''))).size, 20);
  assert.ok(mockPool(ko, big).length >= 120, 'savollar banki yetarli');
  assert.equal(mockScore(80, 60), 140); assert.equal(mockScore(150, -5), 100, 'chegaralanadi');
}
console.log('session.test (EPS mashq testi): OK');

// Nemis: Goethe uslubidagi mashq testi (Hören + Lesen, 15 + 15)
import { GOETHE_MIN_LESSONS, GOETHE_PASS_PCT, goetheOpen } from './session';
{
  const de = COURSES.de;
  const dl = lessonsOf(de);
  assert.ok(!goetheOpen(de, emptyProgress()), 'bo‘sh progressda yopiq');
  assert.equal(GOETHE_PASS_PCT, 60, 'Goethe: har modul 60%');
  const p = markDone(emptyProgress(), dl.slice(0, GOETHE_MIN_LESSONS).map((l) => l.id), 80, 1);
  assert.ok(goetheOpen(de, p));
  for (const sec of ['listen', 'read'] as const) {
    const it = mockItems(de, p, sec, seeded(3));
    assert.equal(it.length, 15, `de ${sec}: 15 savol`);
    const texts = it.map((e) => (e.kind === 'pick' ? e.say : e.kind)); assert.equal(new Set(texts).size, texts.length, 'takrorlanmaydi');
  }
}
console.log('session.test (Goethe mashq testi): OK');

// Matnni tushunish (passage)
{
  const r1 = lessons.find((l) => l.id === 'ko.r1l1')!;
  assert.equal(r1.passages!.length, 5);
  const ses = buildSession({ course: ko, lesson: r1, progress: emptyProgress(), now: 1, rnd: seeded(2) });
  const comp = ses.filter((e) => e.kind === 'pick' && e.mode === 'comp');
  assert.equal(comp.length, 2, 'darsda 2 ta matn savoli');
  for (const e of comp) if (e.kind === 'pick') {
    assert.ok(e.question && e.translation && e.options.length === 4);
    assert.equal(skillOf(e), 'read'); assert.deepEqual(cardIdsOf(e), [], 'matn savoli SRS kartasi emas');
    assert.ok(grade(e, { pick: e.answer }) && !grade(e, { pick: (e.answer + 1) % 4 }));
  }
  const l = passageItem(r1.passages![0]!, seeded(1), true); assert.equal(skillOf(l), 'listen');
  // mock: o'tilgan matnlar bo'lsa ~30% savollar matn
  const allDone = markDone(emptyProgress(), lessons.map((x) => x.id), 90, 1);
  const rd = mockItems(ko, allDone, 'read', seeded(9), 25), ls = mockItems(ko, allDone, 'listen', seeded(9), 25);
  assert.equal(rd.filter((e) => e.kind === 'pick' && e.mode === 'comp' && !e.listenOnly).length, 7);
  assert.equal(ls.filter((e) => e.kind === 'pick' && e.mode === 'comp' && e.listenOnly).length, 7, 'tinglashda matn ko‘rsatilmaydi');
  assert.equal(rd.length, 25); assert.equal(ls.length, 25);
}
console.log('session.test (matnni tushunish): OK');

// Bosqichlar (anonim statistika)
{
  assert.deepEqual(crossedMilestones(0, 1), []); assert.deepEqual(crossedMilestones(2, 3), [3]); assert.deepEqual(crossedMilestones(3, 4), [], 'bir marta');
  assert.deepEqual(crossedMilestones(7, 17), [8, 16], 'bir nechta kesib o‘tilsa hammasi');
  const a = markDone(emptyProgress(), lessons.slice(0, 5).map((l) => l.id), 80, 1);
  assert.equal(lessonsDone(ko, a), 5); assert.equal(lessonsDone(ko, markDone(a, [examId('ko.u1'), 'mock.eps'], 90, 2)), 5, 'nazorat va mashq testi darslar sonini oshirmaydi');
}
console.log('session.test (bosqichlar): OK');

// Birinchi savollar: hali tanishtirilmagan harf javob varianti bo'lib chiqmaydi
{
  const h1 = lessons.find((l) => l.id === 'ko.h1')!;
  for (let sd = 1; sd <= 8; sd++) {
    const ses = buildSession({ course: ko, lesson: h1, progress: emptyProgress(), now: 1, rnd: seeded(sd) });
    const seen = new Set<string>(); // ko'rsatilgan (o'rgatilgan) harflar
    for (const e of ses.slice(0, 12)) {
      if (e.kind === 'learn') { seen.add(e.card.tx); continue; }
      if (e.kind === 'pick') assert.ok(e.options.every((o) => seen.has(o)), `seed ${sd}: o‘rgatilmagan variant ${JSON.stringify(e.options.filter((o) => !seen.has(o)))}`);
    }
  }
}
console.log('session.test (tanishtirilmagan variantlar yo‘q): OK');

// ENG MUHIM QOIDA: hech narsa tanishtirilmasdan savol bo'lmaydi (hamma darslar, bir nechta urug')
{
  const allCards = (): Card[] => lessons.flatMap((l) => l.cards);
  for (const l of lessons) for (let sd = 1; sd <= 4; sd++) {
    const idx = lessons.findIndex((x) => x.id === l.id);
    const earlierIds = new Set(lessons.slice(0, idx).flatMap((x) => x.cards).map((c) => c.id));
    const byId = new Map<string, Card>(allCards().map((c) => [c.id, c]));
    const shown = new Map<string, Card>(); // ko'rsatilgan kartalar (oldingi darslar + shu sessiyada learn bilan)
    for (const id of earlierIds) shown.set(id, byId.get(id)!);
    const sylSeen = new Map<string, Card>();
    const ses = buildSession({ course: ko, lesson: l, progress: emptyProgress(), now: 1, rnd: seeded(sd), speak: true });
    let firstTestAt = -1;
    ses.forEach((e, i) => {
      if (e.kind === 'learn') { if (e.card.kind === 'syllable') sylSeen.set(e.card.id, e.card); else shown.set(e.card.id, e.card); return; }
      if (e.kind !== 'pick' && e.kind !== 'match' && e.kind !== 'type' && e.kind !== 'speak' && e.kind !== 'trace') return;
      if (firstTestAt < 0) firstTestAt = i;
      const ids = e.kind === 'pick' || e.kind === 'type' || e.kind === 'speak' || e.kind === 'trace' ? [e.cardId] : e.pairs.map((p) => p.id);
      for (const id of ids) {
        if (e.kind === 'pick' && e.mode === 'comp') continue;
        const known = shown.has(id) || sylSeen.has(id) || id.startsWith('ko.syl.');
        assert.ok(known, `${l.id} (urug‘ ${sd}): «${id}» tanishtirilmasdan savol bo‘ldi (${i}-qadam, ${e.kind})`);
      }
      if (e.kind === 'pick' && (e.mode === 'hear' || e.mode === 'see') && !e.cardId.startsWith('ko.syl.') && [...shown.values()].some((c) => c.id === e.cardId && (c.kind === 'word' || c.kind === 'phrase'))) {
        assert.ok(e.options.every((o) => !/^[ㄱ-ㆎ가-힣]+$/.test(o)), `${l.id} (urug‘ ${sd}): ${i}-qadam: so‘z savolida harf/bo‘g‘in variant aralashgan ${JSON.stringify(e.options)}`);
      }
      if (e.kind === 'pick' && e.mode !== 'comp' && i < 40) {
        // variantlar faqat ko'rilgan kartalardan (oldingi darslar + shu sessiyada o'rgatilganlar + ko'rilgan bo'g'inlar)
        const nz = (t: string): string => t.replace(/[.!?…]+$/u, '').toLocaleLowerCase(); const ok = new Set<string>(); for (const c of [...shown.values(), ...sylSeen.values()]) ok.add(nz(answerOf(e.mode, c)));
        // bo'g'in savollari — o'qish (decoding) mashqi: bo'g'inlar o'rgatilgan harflardan yig'iladi, shuning uchun tekshirilmaydi
        if (!e.cardId.startsWith('ko.syl.')) assert.ok(e.options.every((o) => ok.has(nz(o))), `${l.id} (urug‘ ${sd}): ${i}-qadamda tanishtirilmagan variant: ${JSON.stringify(e.options.filter((o) => !ok.has(nz(o))))}`);
      }
    });
    assert.ok(ses[0]!.kind === 'learn' || earlierIds.size > 0 || lessons.indexOf(l) > 0, `${l.id}: birinchi dars o‘rgatishdan boshlanishi kerak`);
  }
}
console.log('session.test (tanishtirilmasdan savol yo‘q — hamma darslar): OK');

// Qo'lda yozish: Hangul darslarida bor (ustidan chizish + xotiradan), faqat shu darsda o'rgatilgan harflar, unit darslarida yo'q
{
  for (const l of lessons) {
    const ses = buildSession({ course: ko, lesson: l, progress: emptyProgress(), now: 1, rnd: seeded(5) });
    const tr = ses.filter((e) => e.kind === 'trace');
    if (l.id.startsWith('ko.h') && l.cards.some((c) => c.kind === 'letter' && c.tx !== 'ㅇ')) {
      assert.ok(tr.length >= 2 && tr.some((e) => e.kind === 'trace' && e.memory) && tr.some((e) => e.kind === 'trace' && !e.memory), `${l.id}: qo‘lda yozish (ustidan + xotiradan)`);
      const own = new Set(l.cards.filter((c) => c.kind === 'letter').map((c) => c.tx));
      assert.ok(tr.every((e) => e.kind === 'trace' && own.has(e.glyph)), `${l.id}: faqat shu darsdagi harflar`);
      assert.ok(tr.every((e) => skillOf(e) === 'write'));
    } else assert.equal(tr.length, 0, `${l.id}: unit darslarida yozish tracing yo‘q`);
  }
}
console.log('session.test (qo‘lda yozish): OK');

// Rasmli so'zlar: pic rejimi — variantlar rasmlar, noyob, to'g'ri javob so'zga mos; tanishtirilgan rasmlardan
{
  const { PICS } = await import('../content/course/ko/pics');
  const used = new Set(lessons.flatMap((l) => l.cards).filter((c) => c.pic).map((c) => c.tx));
  for (const k of Object.keys(PICS)) assert.ok(lessons.flatMap((l) => l.cards).some((c) => c.tx === k && c.kind !== 'letter'), `pics.ts: «${k}» kursda yo‘q (keraksiz yozuv)`);
  assert.ok(used.size >= 60, `rasmli so‘zlar: ${used.size}`);
  let picCount = 0;
  for (const l of lessons) for (let sd = 1; sd <= 3; sd++) for (const e of buildSession({ course: ko, lesson: l, progress: emptyProgress(), now: 1, rnd: seeded(sd) })) {
    if (e.kind !== 'pick' || e.mode !== 'pic') continue; picCount++;
    assert.equal(new Set(e.options).size, e.options.length, `${l.id}: rasm variantlari noyob`);
    const card = lessons.flatMap((x) => x.cards).find((c) => c.id === e.cardId)!;
    assert.equal(e.options[e.answer], card.pic, `${l.id}: to‘g‘ri rasm`); assert.equal(e.prompt, card.tx);
    assert.ok(e.options.length >= 2, `${l.id}: rasmli savolda kamida 2 variant`);
  }
  assert.ok(picCount > 100, `rasmli savollar: ${picCount}`);
}
console.log('session.test (rasmli so‘zlar): OK');

// Darsni ikki qismga bo'lish: har bir sessiya 2 ta ~4 daqiqalik qism; bo'linish yangi karta bilan uning savoli orasida emas; hech narsa tanishtirilmasdan so'ralmaydi
{
  const { splitSession, audioOf } = await import('./session');
  let sizes: number[] = [];
  for (const l of lessons) for (let sd = 1; sd <= 4; sd++) {
    const full = buildSession({ course: ko, lesson: l, progress: emptyProgress(), now: 1, rnd: seeded(sd) });
    const [a, b] = splitSession(full);
    assert.deepEqual([...a, ...b], full, `${l.id}: bo‘lish tartibni buzmasligi kerak`);
    if (full.length >= 14) {
      assert.ok(a.length >= 8 && b.length >= 8, `${l.id}: qismlar muvozanatli (${a.length}/${b.length})`);
      assert.ok(Math.abs(a.length - b.length) <= Math.ceil(full.length * 0.31), `${l.id}: qismlar teng emas (${a.length}/${b.length})`);
      assert.notEqual(a[a.length - 1]!.kind, 'learn', `${l.id}: 1-qism yangi karta bilan tugamasligi kerak`);
      assert.ok(a.length <= 26 && b.length <= 26, `${l.id}: qism juda uzun (${a.length}/${b.length})`);
    }
    sizes.push(Math.max(a.length, b.length));
    // har bir qismdagi har bir ovoz matni kursda bor (ovozsiz mashq yo'q)
    for (const e of full) for (const t of audioOf(e)) assert.ok(t.text.length > 0);
  }
  assert.ok(Math.max(...sizes) <= 26, `eng uzun qism: ${Math.max(...sizes)}`);
  assert.deepEqual(splitSession([]), [[], []]);
}
console.log('session.test (2 qismli dars): OK');

// Gap tuzish (build) bo'laklari — barcha tillar: oxirgi tinish belgisi ko'rinmaydi (aks holda nuqta oxirgi so'zni oshkor qiladi),
// bo'laklar to'g'ri tartibda javobni beradi, ortiqcha (chalg'ituvchi) so'z javobga kirmaydi
for (const lang of ['ko', 'de', 'ru', 'tr'] as const) {
  const course = COURSES[lang];
  for (const lesson of lessonsOf(course)) for (const sd of [1, 2]) {
    for (const ex of buildSession({ course, lesson, progress: emptyProgress(), now: 1, rnd: seeded(sd) })) {
      if (ex.kind !== 'build') continue;
      for (const t of ex.tiles) assert.ok(!/[.!?…]$/.test(t) && t.trim() === t && t.length > 0, `${lesson.id}: bo'lak «${t}» tinish belgisi bilan tugaydi yoki bo'sh`);
      const src = lesson.sentences!.find((s) => s.id === ex.id)!;
      assert.equal(grade(ex, { tiles: src.parts.map((x) => x.replace(/[.!?…]+$/u, '')) }), true, `${lesson.id}: to'g'ri tartib qabul qilinmadi «${ex.answer}»`);
    }
  }
}

// Yozma javob: turkcha harflarsiz (ş ç ğ ı ö ü) yozuv va ruscha ayol/erkak shakli qabul qilinadi; boshqa tillarga ta'sir qilmaydi.
{
  const w = (id: string, accept: string[]): Exercise => ({ kind: 'write', id, promptUz: '', accept });
  assert.equal(grade(w('ru.u35l1.w1', ['Я не согла́сен.']), { text: 'Я не согласна' }), true, 'ru: ayol shakli');
  assert.equal(grade(w('ru.x.w1', ['Я была дома.']), { text: 'я был дома' }), true, 'ru: erkak shakli');
  assert.equal(grade(w('ru.x.w1', ['Я учился в Ташкенте.']), { text: 'Я училась в Ташкенте' }), true, 'ru: -лся/-лась');
  assert.equal(grade(w('ru.x.w1', ['Он был дома.']), { text: 'Он была дома' }), false, 'ru: "я" siz gapda jins almashmaydi');
  assert.equal(grade(w('tr.x.w1', ['Güzel bir şehir.']), { text: 'Guzel bir sehir' }), true, 'tr: harflarsiz yozuv');
  assert.equal(grade(w('tr.x.w1', ['Kız çok akıllı.']), { text: 'kiz cok akilli' }), true, 'tr: ı → i');
  assert.equal(grade(w('tr.x.w1', ['Kız']), { text: 'Kuz' }), false, 'tr: boshqa harf baribir xato');
  assert.equal(grade(w('de.x.w1', ['Das ist schön.']), { text: 'Das ist schon' }), false, 'de: ö o\'rniga o qabul qilinmaydi');
  assert.equal(grade({ kind: 'type', cardId: 'tr.u1l1.c1', promptUz: '', answer: 'teşekkürler' }, { text: 'tesekkurler' }), true, 'tr: type');
}
console.log('session.test (gap tuzish bo‘laklari, ko/de/ru/tr): OK');
