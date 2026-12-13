import assert from 'node:assert/strict';
import { UNITS, ALL_LESSONS, LESSON_NODES, lessonById } from './index';
import { validateLesson, checkItem, scoreCheck, normalize, isUnlocked, PASS_RATE, correctAnswerText, checkWriting, wordCount, optionOrder } from '../../lib/lessons';
import { validateGraph } from '../../lib/adaptive/graph';
import { ALL_NODES } from '../curriculum/inventory';

// content is structurally valid
for (const { lesson } of ALL_LESSONS) assert.deepEqual(validateLesson(lesson), [], lesson.id);
assert.equal(new Set(ALL_LESSONS.map((x) => x.lesson.id)).size, ALL_LESSONS.length, 'unique lesson ids');
assert.ok(UNITS.every((u) => u.status === 'pilot'), 'new lessons are pilot (visible with review-pending label), never claimed as reviewed');
// every item's stated correct answer passes its own checker (no broken keys)
for (const { lesson } of ALL_LESSONS) for (const it of [...lesson.practice, ...lesson.check]) {
  const ans = it.kind === 'choice' ? it.answer : it.kind === 'gap' ? it.accept[0]! : it.kind === 'multi' ? it.answers : it.answer.split(' ');
  assert.ok(checkItem(it, ans), `${lesson.id}: key fails "${correctAnswerText(it)}"`);
}
// graph: lessons form one A1-rooted path and the whole curriculum stays valid
assert.deepEqual(validateGraph(LESSON_NODES), []);
assert.deepEqual(validateGraph(ALL_NODES), []);
assert.equal(LESSON_NODES[0]!.prerequisites.length, 0); assert.equal(LESSON_NODES[0]!.level, 'A1');
// checker behaviour
assert.equal(normalize("  I’M   Ali. "), "i'm ali");
assert.ok(checkItem({ kind: 'gap', prompt: 'x ___', accept: ['aren’t', 'are not'], explainUz: '.' }, "aren't"), 'straight vs curly apostrophe');
assert.ok(!checkItem({ kind: 'gap', prompt: 'x ___', accept: ['is'], explainUz: '.' }, 'are'));
assert.ok(checkItem({ kind: 'order', words: ['b', 'a'], answer: 'a b', explainUz: '.' }, ['a', 'b']));
assert.ok(!checkItem({ kind: 'choice', prompt: 'p', options: ['x', 'y'], answer: 1, explainUz: '.' }, undefined), 'unanswered is wrong');
// ko'p tanlovli mashq: to'g'ri variantlarning aynan o'zi tanlangan bo'lsagina to'g'ri
{
  const m = { kind: 'multi' as const, prompt: 'Choose ALL the correct sentences.', options: ['a', 'b', 'c', 'd'], answers: [0, 2], explainUz: '.' };
  assert.ok(checkItem(m, [0, 2]) && checkItem(m, [2, 0]), 'tartibdan qat’i nazar');
  assert.ok(!checkItem(m, [0]) && !checkItem(m, [0, 2, 3]) && !checkItem(m, [1, 3]) && !checkItem(m, []) && !checkItem(m, undefined), 'yetishmaydi, ortiqcha yoki xato — noto‘g‘ri');
  assert.equal(correctAnswerText(m), 'a · c');
  assert.equal(validateLesson({ ...lessonById('a1-u11-l1')!.lesson, practice: [...lessonById('a1-u11-l1')!.lesson.practice, { ...m, answers: [0, 1, 2, 3] }] }).length, 1, 'hamma variant to‘g‘ri bo‘lishi mumkin emas');
  assert.ok(ALL_LESSONS.some((x) => x.lesson.practice.some((it) => it.kind === 'multi')), 'kontentda ko‘p tanlovli mashq bor');
}
// scoring and pass mark
const items = lessonById('a1-u1-l1')!.lesson.check;
const keys = items.map((it) => (it.kind === 'choice' ? it.answer : it.kind === 'gap' ? it.accept[0]! : it.kind === 'multi' ? it.answers : it.answer.split(' ')));
assert.equal(scoreCheck(items, keys).passed, true);
const oneWrong = [...keys]; oneWrong[0] = 99; assert.equal(scoreCheck(items, oneWrong).correct, items.length - 1);
assert.equal(scoreCheck(items, oneWrong).passed, (items.length - 1) / items.length >= PASS_RATE);
assert.equal(scoreCheck(items, []).passed, false);
// unlocking
const u = UNITS[0]!;
assert.ok(isUnlocked(u, 0, {})); assert.ok(!isUnlocked(u, 1, {}));
assert.ok(isUnlocked(u, 1, { [u.lessons[0]!.id]: { attempts: 1, best: 1, passedAt: 1 } }));
assert.ok(!isUnlocked(u, 1, { [u.lessons[0]!.id]: { attempts: 2, best: 0.5, passedAt: null } }));
// writing: every lesson has a task; checker catches typical errors and missing structures
assert.ok(ALL_LESSONS.every((x) => !!x.lesson.writing), 'every pilot lesson has a writing task');
const wt = lessonById('b1-u2-l2')!.lesson.writing!;
const bad = checkWriting(wt, 'If it will rain tomorrow, we will stay at home. If I will pass, I will be happy and I will celebrate a lot.');
assert.equal(bad.passed, false); assert.ok(bad.forbidden.length > 0, 'if + will is flagged');
const short = checkWriting(lessonById('a1-u1-l1')!.lesson.writing!, 'I am Ali.');
assert.equal(short.enoughWords, false); assert.ok(short.reqs.some((r) => !r.ok));
const err = checkWriting(lessonById('a1-u2-l2')!.lesson.writing!, 'My brother work in a bank. He go to work by bus. She likes tea and reads books every day.');
assert.ok(err.issues.length > 0 && !err.passed, 'known learner error (3rd person -s) is caught');
const inv = checkWriting(lessonById('c1-u1-l1')!.lesson.writing!, 'Never I have seen such a beautiful place in my life. Rarely we travel so far. It was an amazing trip with my family and friends.');
assert.ok(!inv.passed && inv.forbidden.length > 0, 'non-inverted "Never I have" is flagged');
const acad = checkWriting(lessonById('c1-u1-l3')!.lesson.writing!, 'Lots of young people can\'t find jobs and there was a considerable increase in prices, so the situation became difficult.');
assert.ok(!acad.passed && acad.forbidden.length > 0, 'informal words are flagged in the academic rewrite');
assert.equal(wordCount("I'm from Tashkent, it’s big."), 5);
const { nextLesson } = await import('../../lib/lessons');
assert.equal(nextLesson(UNITS, {}, null)!.lessonId, 'a1-s1-l1', 'noldan boshlovchi Starter bo‘limidan boshlaydi');
assert.equal(nextLesson(UNITS, { 'a1-u1-l1': { attempts: 1, best: 1, passedAt: 1 } }, null)!.lessonId, 'a1-u1-l2', 'kursni boshlagan o‘quvchi Starter ga qaytarilmaydi');
{ // Starter majburiy emas: a1-u1 ochiq; o'tilgan dars yangi dars qo'shilsa ham yopilmaydi
  const a1u1 = UNITS.find((x) => x.id === 'a1-u1')!; const a2u1 = UNITS.find((x) => x.id === 'a2-u1')!;
  assert.ok(isUnlocked(a1u1, 0, {}, { units: UNITS, level: null }));
  assert.ok(isUnlocked(a2u1, 0, { 'a2-u1-l1': { attempts: 1, best: 1, passedAt: 1 } }, { units: UNITS, level: 'A1' }));
  assert.ok(!isUnlocked(a2u1, 0, {}, { units: UNITS, level: 'A1' }), 'A1 tugamaguncha A2 yopiq');
}
assert.equal(nextLesson(UNITS, {}, 'B1')!.lessonId, 'b1-u1-l1', 'starts at the learner level');
assert.equal(nextLesson(UNITS, { 'b1-u1-l1': { attempts: 1, best: 1, passedAt: 1 } }, 'B1')!.lessonId, 'b1-u1-l2');
const { lessonWordIds } = await import('./index');
const { vocab } = await import('../vocab');
for (const { lesson } of ALL_LESSONS) assert.equal(lessonWordIds(lesson.id).length, (lesson.vocab ?? []).length, `${lesson.id}: every lesson word exists in the shared word list`);
assert.equal(new Set(vocab.map((w) => w.id)).size, vocab.length, 'vocab ids stay unique');
// IELTS kursi: tuzilma, kalitlar, so'zlar, ochilish va keyingi dars
const { IELTS_LESSONS, IELTS_UNITS, ieltsUnlocked, nextInCourse, nextIeltsLesson, isIeltsLesson } = await import('./index');
const { IELTS_TRACKS } = await import('../ielts');
assert.ok(IELTS_LESSONS.length >= 10, 'IELTS kursida darslar bor');
for (const { lesson } of IELTS_LESSONS) {
  assert.deepEqual(validateLesson(lesson), [], lesson.id);
  assert.ok(isIeltsLesson(lesson.id), `${lesson.id}: id ie- bilan boshlanadi`);
  for (const it of [...lesson.practice, ...lesson.check]) {
    const ans = it.kind === 'choice' ? it.answer : it.kind === 'gap' ? it.accept[0]! : it.kind === 'multi' ? it.answers : it.answer.split(' ');
    assert.ok(checkItem(it, ans), `${lesson.id}: key fails "${correctAnswerText(it)}"`);
  }
  assert.equal(lessonWordIds(lesson.id).length, (lesson.vocab ?? []).length, `${lesson.id}: so'zlar umumiy ro'yxatda bor`);
  assert.ok((lesson.vocab ?? []).length >= 3, `${lesson.id}: juftini top o'yini uchun ≥3 so'z`);
  assert.ok(lessonById(lesson.id)?.lesson === lesson, `${lesson.id}: lessonById topadi`);
}
const allIds = [...ALL_LESSONS, ...IELTS_LESSONS].map((x) => x.lesson.id);
assert.equal(new Set(allIds).size, allIds.length, 'GE va IELTS dars id lari takrorlanmaydi');
assert.ok(IELTS_UNITS.every((u) => u.status === 'pilot'));
// prompt bir dars ichida takrorlanmasin
for (const { lesson } of IELTS_LESSONS) { const pr = [...lesson.practice, ...lesson.check].map((it) => it.kind === 'order' ? it.answer : `${it.kind === 'multi' ? '' : it.listen ?? ''}|${it.prompt}`); assert.equal(new Set(pr).size, pr.length, `${lesson.id}: takror savol`); }
const rt = IELTS_TRACKS[0]!;
const passAll = Object.fromEntries(rt.start.lessons.map((l) => [l.id, { attempts: 1, best: 1, passedAt: 1 }]));
assert.ok(ieltsUnlocked(rt.start, 0, {}, 'A2'), 'Start doim ochiq');
assert.ok(!ieltsUnlocked(rt.start, 1, {}, 'A2'), 'Start ichida ketma-ket');
assert.ok(!ieltsUnlocked(rt.core, 0, {}, 'A2'), 'A2 uchun Core yopiq');
assert.ok(ieltsUnlocked(rt.core, 0, {}, 'B2'), 'B2 uchun Core ochiq');
assert.ok(ieltsUnlocked(rt.core, 0, passAll, 'A2'), 'Start tugagach Core ochiladi');
assert.equal(nextIeltsLesson({}, 'A2')!.lesson.id, rt.start.lessons[0]!.id);
assert.equal(nextIeltsLesson({}, 'B2')!.lesson.id, rt.core.lessons[0]!.id, 'B2 Core dan boshlaydi');
assert.equal(nextIeltsLesson(passAll, 'A2')!.lesson.id, IELTS_TRACKS[1]!.start.lessons[0]!.id, 'A2: Reading Start dan keyin Listening Start');
assert.equal(IELTS_LESSONS.length, 36, 'IELTS kursi: 36 dars'); assert.deepEqual(IELTS_TRACKS.map((t) => t.skill), ['reading', 'listening', 'writing', 'speaking']);
assert.equal(nextInCourse(rt.start.lessons[0]!.id)!.lesson.id, rt.start.lessons[1]!.id);
assert.equal(nextInCourse(rt.start.lessons.at(-1)!.id)!.lesson.id, rt.core.lessons[0]!.id, 'Start → Core');
assert.equal(nextInCourse(ALL_LESSONS[0]!.lesson.id)!.lesson.id, ALL_LESSONS[1]!.lesson.id, 'GE darsidan keyin GE darsi');
assert.ok(!isIeltsLesson(nextInCourse(ALL_LESSONS.at(-1)!.lesson.id)?.lesson.id ?? ''), 'GE oxiridan IELTS ga sakramaydi');
// SAT kursi: tuzilma, kalitlar, so'zlar, ochilish va keyingi dars
const { SAT_LESSONS, SAT_UNITS, satUnlocked, nextSatLesson, isSatLesson } = await import('./index');
assert.equal(SAT_LESSONS.length, 29, 'SAT kursi: 29 dars (R&W 13 + Math 16)');
assert.equal(SAT_UNITS.length, 8);
for (const { lesson } of SAT_LESSONS) {
  assert.deepEqual(validateLesson(lesson), [], lesson.id);
  assert.ok(isSatLesson(lesson.id) && !isIeltsLesson(lesson.id), `${lesson.id}: id sat- bilan boshlanadi`);
  assert.ok(lesson.skipSpeak, `${lesson.id}: SAT darsida gapirish bosqichi yo'q`);
  assert.ok(lesson.practice.length >= 6 && lesson.check.length >= 6, `${lesson.id}: ≥6 mashq va ≥6 tekshiruv`);
  assert.ok(lesson.examples.length >= 4 && lesson.explanationUz.length >= 3, `${lesson.id}: misol va tushuntirish yetarli`);
  for (const it of [...lesson.practice, ...lesson.check]) {
    const ans = it.kind === 'choice' ? it.answer : it.kind === 'gap' ? it.accept[0]! : it.kind === 'multi' ? it.answers : it.answer.split(' ');
    assert.ok(checkItem(it, ans), `${lesson.id}: key fails "${correctAnswerText(it)}"`);
  }
  assert.equal(lessonWordIds(lesson.id).length, (lesson.vocab ?? []).length, `${lesson.id}: so'zlar umumiy ro'yxatda bor`);
  assert.ok((lesson.vocab ?? []).length >= 3, `${lesson.id}: ≥3 so'z`);
  assert.ok(lessonById(lesson.id)?.lesson === lesson, `${lesson.id}: lessonById topadi`);
  const pr = [...lesson.practice, ...lesson.check].map((it) => `${it.kind}|${it.kind === 'order' ? it.words.join(' ') : it.prompt}|${it.kind === 'multi' || it.kind === 'choice' ? it.options.join('~') : ''}`); assert.equal(new Set(pr).size, pr.length, `${lesson.id}: savollar takrorlanmaydi`);
}
{ // to'g'ri javob variantlar orasida bir joyda to'planib qolmasin (choice kalitlari turli xil)
  const idx = SAT_LESSONS.flatMap(({ lesson }) => [...lesson.practice, ...lesson.check]).filter((it) => it.kind === 'choice').map((it) => (it.kind === 'choice' ? it.answer : -1));
  const share = [0, 1, 2, 3].map((k) => idx.filter((x) => x === k).length / idx.length);
  assert.ok(share.every((x) => x > 0.12 && x < 0.5), `SAT kalitlari taqsimoti: ${share.map((x) => x.toFixed(2)).join(' / ')}`);
}
const ids2 = [...ALL_LESSONS, ...IELTS_LESSONS, ...SAT_LESSONS].map((x) => x.lesson.id);
assert.equal(new Set(ids2).size, ids2.length, 'GE, IELTS va SAT dars id lari takrorlanmaydi');
assert.ok(SAT_UNITS.every((u) => u.status === 'pilot'));
{
  const rwFirst = SAT_UNITS[0]!, rwSecond = SAT_UNITS[1]!, mathFirst = SAT_UNITS.find((u) => u.id === 'sat-m1')!;
  assert.ok(satUnlocked(rwFirst, 0, {}) && satUnlocked(mathFirst, 0, {}), 'ikkala yo‘lning birinchi darsi ochiq');
  assert.ok(!satUnlocked(rwFirst, 1, {}), 'bo‘lim ichida ketma-ket');
  assert.ok(!satUnlocked(rwSecond, 0, {}), 'keyingi bo‘lim oldingisi tugagach ochiladi');
  const done = Object.fromEntries(rwFirst.lessons.map((l) => [l.id, { attempts: 1, best: 1, passedAt: 1 }]));
  assert.ok(satUnlocked(rwSecond, 0, done), 'oldingi bo‘lim tugagach keyingisi ochiladi');
  assert.equal(nextSatLesson({})!.lesson.id, rwFirst.lessons[0]!.id);
  assert.equal(nextSatLesson({}, 'math')!.lesson.id, mathFirst.lessons[0]!.id);
  assert.equal(nextInCourse(rwFirst.lessons[0]!.id)!.lesson.id, rwFirst.lessons[1]!.id);
  assert.equal(nextInCourse(rwFirst.lessons.at(-1)!.id)!.lesson.id, rwSecond.lessons[0]!.id, 'bo‘lim oxiridan keyingi bo‘lim boshiga');
  assert.equal(nextInCourse(SAT_UNITS.find((u) => u.id === 'sat-rw4')!.lessons.at(-1)!.id), undefined, 'Reading & Writing dan Math ga sakramaydi');
  assert.equal(nextInCourse(SAT_UNITS.at(-1)!.lessons.at(-1)!.id), undefined, 'kurs oxiri');
}
console.log(`lessons.test: IELTS ${IELTS_UNITS.length} units, ${IELTS_LESSONS.length} lessons`);
// To'liq gap (fikr-mulohaza): bo'shliq to'ldiriladi, ishoralar olib tashlanadi, qisqartmalar yopishadi
{
  const { fullSentence } = await import('../../lib/lessons');
  const g = (prompt: string, ans: string) => fullSentence({ kind: 'gap', prompt, accept: [ans], explainUz: '' } as never);
  assert.equal(g('I always ___ (have) breakfast.', 'have'), 'I always have breakfast.');
  assert.equal(g('They ___ at school today. (inkor)', 'aren’t'), 'They aren’t at school today.');
  assert.equal(g('The door bell! — I ___ open it.', '’ll'), 'The door bell! — I’ll open it.');
  assert.equal(g('I live in ___ Tashkent.', '—'), 'I live in Tashkent.');
  assert.equal(g('1st = ___', 'first'), null, 'tenglik savoli — gap emas');
  assert.equal(fullSentence({ kind: 'order', words: ['up', 'I'], answer: 'I get up', explainUz: '' } as never), 'I get up');
  assert.equal(fullSentence({ kind: 'choice', prompt: 'Choose the correct sentence.', options: ['She have.', 'She has two sisters.'], answer: 1, explainUz: '' } as never), 'She has two sisters.');
  const all = UNITS.flatMap((u) => u.lessons.flatMap((l) => [...l.practice, ...l.check]));
  const bad = all.map((it) => fullSentence(it)).filter((f): f is string => !!f && /___|\(|\)|\s{2}/.test(f));
  assert.deepEqual(bad, [], 'barcha to‘liq gaplar toza');
  assert.ok(all.filter((it) => fullSentence(it)).length > all.length * 0.9, 'mashqlarning 90%+ i to‘liq gap bilan izohlanadi');
}
// Variantlar tartibi: aralashtirilgan, barqaror, to'g'ri javob ekranda "doim birinchi" emas (kontentda 90% gacha birinchi turgan bo'limlar bor)
{
  const items = ALL_LESSONS.flatMap((x) => [...x.lesson.practice, ...x.lesson.check]).filter((it) => it.kind === 'choice');
  for (const it of items) { const o = optionOrder(it); assert.deepEqual([...o].sort((a, b) => a - b), it.options.map((_, i) => i), 'permutatsiya'); assert.deepEqual(optionOrder(it), o, 'barqaror'); }
  const first = items.filter((it) => it.kind === 'choice' && optionOrder(it)[0] === it.answer).length / items.length;
  assert.ok(first < 0.45, `to'g'ri javob ekranda birinchi: ${Math.round(first * 100)}%`);
  for (const lv of ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']) {
    const li = ALL_LESSONS.filter((x) => x.lesson.id.startsWith(lv.toLowerCase())).flatMap((x) => [...x.lesson.practice, ...x.lesson.check]).filter((it) => it.kind === 'choice');
    const f = li.filter((it) => it.kind === 'choice' && optionOrder(it)[0] === it.answer).length / li.length;
    assert.ok(f < 0.5, `${lv}: to'g'ri javob ekranda birinchi ${Math.round(f * 100)}%`);
  }
}
// B1–C2: gap topshirig'ining qavsdagi ko'rsatmasi javobning o'zi bo'lmasin (aks holda mashq ko'chirishga aylanadi). Ko'rsatma — bosh harf (w…) yoki asos so'z (stay → staying).
{
  const leak = ALL_LESSONS.filter((x) => /^(b1|b2|c1|c2)-/.test(x.lesson.id)).flatMap((x) => [...x.lesson.practice, ...x.lesson.check].map((it) => ({ id: x.lesson.id, it })))
    .filter(({ it }) => it.kind === 'gap' && (() => { const m = it.prompt.match(/\(([^()]*)\)\s*$/); return !!m && it.accept.some((a) => a.trim().toLowerCase() === m[1]!.trim().toLowerCase()); })());
  assert.equal(leak.length, 0, `javob qavsda ko'rinib turibdi: ${leak.slice(0, 3).map((l) => l.id + ' ' + (l.it.kind === 'gap' ? l.it.prompt : '')).join(' | ')}`);
}
console.log(`lessons.test: OK (${UNITS.length} units, ${ALL_LESSONS.length} lessons, ${ALL_LESSONS.reduce((s, x) => s + x.lesson.practice.length + x.lesson.check.length, 0)} items)`);
