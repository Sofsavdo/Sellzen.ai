// Ingliz kursi savollaridagi o'zbekcha ishoralar «(matn)»: katalogda bor, ruscha/inglizcha tarjimasi bor, savolda interfeys tiliga o'giriladi.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IELTS_UNITS, SAT_UNITS, UNITS } from '../content/lessons';
import { promptHints } from './geHints';
import { localizePrompt } from './courseDict';

const HINTS = JSON.parse(readFileSync('src/i18n/ge-hints.json', 'utf8')) as string[];
const used = new Set<string>();
const walk = (o: unknown): void => {
  if (Array.isArray(o)) { o.forEach(walk); return; }
  if (o && typeof o === 'object') { const it = o as Record<string, unknown>; if (typeof it.prompt === 'string') promptHints(it.prompt).forEach((h) => used.add(h)); Object.values(it).forEach(walk); }
};
walk([UNITS, IELTS_UNITS, SAT_UNITS]);
for (const h of HINTS) assert.ok(used.has(h), `ge-hints.json: «${h}» hech bir savolda yo'q (eskirgan)`);
const ge = new Set((JSON.parse(readFileSync('src/i18n/catalog-course.json', 'utf8')) as Record<string, string[]>).ge);
for (const h of HINTS) assert.ok(ge.has(h), `«${h}» kurs katalogida (tarjima navbatiga kiradi)`);
for (const lang of ['ru', 'en']) {
  const repo = JSON.parse(readFileSync(`src/i18n/course/${lang}.json`, 'utf8')) as Record<string, string>;
  const main = JSON.parse(readFileSync(`src/i18n/locales/${lang}.json`, 'utf8')) as Record<string, string>;
  const miss = HINTS.filter((h) => !repo[h] && !main[h]);
  assert.deepEqual(miss, [], `${lang}: barcha ishoralar tarjima qilingan`);
}
// O'girish: ishora tarjimasi qo'yiladi; tarjima javobning o'zi bo'lsa — ishora olib tashlanadi; inglizcha ishoralar tegilmaydi
const tr = (d: Record<string, string>) => (s: string) => d[s] ?? s;
assert.equal(localizePrompt('IELTS Reading has three ______. (matn)', ['passages'], tr({ matn: 'текст' })), 'IELTS Reading has three ______. (текст)');
assert.equal(localizePrompt('This is a ___ umbrella. (qizil)', ['red'], tr({ qizil: 'red' })), 'This is a ___ umbrella.', 'javobni oshkor qiladigan ishora yashiriladi');
assert.equal(localizePrompt('We can ___ that the drug works. (xulosa chiqarmoq)', ['infer', 'conclude'], tr({ 'xulosa chiqarmoq': 'to infer' })), 'We can ___ that the drug works.', '«to infer» = infer');
assert.equal(localizePrompt('A sentence with three parts is a ___. (tricolon)', ['tricolon'], tr({})), 'A sentence with three parts is a ___. (tricolon)', 'inglizcha ishora o‘zgarmaydi');
assert.equal(localizePrompt('The cat is sleeping ___ the sofa (orqasida).', ['behind'], tr({ orqasida: 'behind' })), 'The cat is sleeping ___ the sofa.');
console.log('geHints.test: OK');
