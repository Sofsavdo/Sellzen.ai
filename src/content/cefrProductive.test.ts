import assert from 'node:assert/strict';
import { CEFR_SPEAKING, CEFR_WRITING } from './cefrProductive';
import { checkWriting, wordCount } from '../lib/lessons';

assert.equal(CEFR_WRITING.length, 12);
assert.equal(new Set(CEFR_WRITING.map((s) => s.t1.promptUz)).size, 12, '1-topshiriqlar takrorlanmasin');
assert.equal(new Set(CEFR_WRITING.map((s) => s.t2.promptUz)).size, 12, '2-topshiriqlar takrorlanmasin');
for (const s of CEFR_WRITING) {
  for (const [name, t, min, max] of [['1', s.t1, 100, 150], ['2', s.t2, 200, 250]] as const) {
    assert.equal(t.minWords, min); assert.equal(t.maxWords, max);
    const r = checkWriting(t, t.model);
    assert.deepEqual(r.reqs.filter((x) => !x.ok).map((x) => x.labelUz), [], `${s.id}-${name}: namuna javob o‘z talablariga javob bersin`);
    assert.deepEqual(r.issues, [], `${s.id}-${name}: namunada ma’lum xato bo‘lmasin`);
    assert.ok(wordCount(t.promptUz) >= 8, 'topshiriq matni to‘liq');
  }
  assert.ok(wordCount(s.t1.model) >= 60, `${s.id}: 1-topshiriq namunasi yetarli uzunlikda`);
}
assert.equal(CEFR_SPEAKING.length, 12);
for (const s of CEFR_SPEAKING) {
  assert.equal(s.part1.length, 3, `${s.id}: Part 1 — 3 savol`);
  assert.equal(s.part2.cues.length, 4, `${s.id}: Part 2 — 4 nuqta`);
  for (const c of s.part2.cues) assert.ok(c.keys.length >= 3, `${s.id}: «${c.label}» uchun kalit so‘zlar`);
  assert.equal(s.part3.length, 2, `${s.id}: Part 3 — 2 savol`);
}
assert.equal(new Set(CEFR_SPEAKING.map((s) => s.part2.title)).size, 12);
console.log('cefrProductive.test: OK');
