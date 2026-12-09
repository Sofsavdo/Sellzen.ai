import assert from 'node:assert/strict';
import { checkWriting, cleanTyped, normalize, wordCount } from './lessons';
import type { WritingTask } from '../content/lessons/types';

// Dars 1 «O'zingizni tanishtiring»: «I am / I'm» va «from» talab qilinadi
const task: WritingTask = { promptUz: 'x', minWords: 12, require: [{ re: String.raw`\b(I am|I'm)\b`, labelUz: 'I am' }, { re: String.raw`\bfrom\b`, labelUz: 'from' }] } as unknown as WritingTask;
const ok = (t: string, why: string) => assert.equal(checkWriting(task, t).reqs.every((r) => r.ok), true, why);
ok('Hello. My name is Laylo I am from Uzbekistan  I am twenty years old', 'oddiy matn');
ok('Hello. My name is Laylo I am from Uzbekistan I am twenty years old', 'qattiq probel (NBSP)');
ok('Hello. My name is Laylo I​ am from Uzbekistan I am twenty years old', 'nol kenglikdagi belgi');
ok('Hello. My name is Laylo Iʼm from Uzbekistan and Iʻm twenty years old', 'o‘zbekcha apostrof');
ok('Hello. My name is Laylo І am from Uzbekistan I am twenty years old', 'kirill І');
ok('Hello. My name is Laylo l am from Uzbekistan I am twenty years old', 'kichik L o‘rniga I');
ok('hello my name is laylo i am from uzbekistan i am twenty years old', 'kichik harflar');
// Tekshiruv hamon haqiqiy xatoni ushlaydi
assert.equal(checkWriting(task, 'Hello. My name is Laylo and I live here with my family and my friends now').reqs[0]!.ok, false, '«I am» yo‘q');
assert.equal(checkWriting(task, 'I am Laylo and I live in the city').reqs[1]!.ok, false, '«from» yo‘q');
assert.equal(wordCount('My name  is Ali'), 4);
assert.equal(normalize('I am  Ali.'), 'i am ali');
assert.equal(cleanTyped('Iʼm'), "I'm");
// Oddiy ingliz so'zlari buzilmaydi (kirill o'xshash harf faqat kirill belgilarda almashtiriladi)
assert.equal(cleanTyped('Hello, world! I like cats.'), 'Hello, world! I like cats.');
// Ikki probel / qator o'tishi / «l'm» — talab qoliplari (bitta probelli) hamon topiladi
const multi: WritingTask = { promptUz: 'x', minWords: 8, require: [{ re: String.raw`\ba large number of\b`, labelUz: 'ibora' }, { re: String.raw`\b(I am|I'm)\b`, labelUz: 'I am' }] } as unknown as WritingTask;
assert.equal(checkWriting(multi, 'A  large   number of people live here.\nl\u2019m sure they are happy now').reqs.every((r) => r.ok), true, 'ikki probel + qator + l’m');
assert.equal(checkWriting(multi, 'A large number of people live here and I am sure they are happy').passed, true);
// Raqam ham so'z; yakka tirnoq so'z emas
assert.equal(wordCount('I am 20 years old'), 5);
assert.equal(wordCount("It's 5 o'clock '"), 3);
console.log('typed.test: OK');
