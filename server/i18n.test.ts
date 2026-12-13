import assert from 'node:assert/strict';
import { createDb } from './db';
import { __setCatalog, coverage, dictFor, listTranslations, setTranslation, translateBatch, translateMissing, trServer } from './i18n';
import type { AiConfig } from './ai';

const db = createDb();
__setCatalog(['Darslar', '{0} ta dars', 'Topilmadi', 'Mashq qiling']);
const cfg: AiConfig = { provider: 'anthropic', key: 'k', model: 'm', baseUrl: 'http://fake' };
let calls = 0;
const fakeAi = (map: (s: string) => string) => async (_u: string, init?: { body?: string }) => {
  calls++;
  const user = (JSON.parse(String(init?.body)) as { messages: { content: string }[] }).messages[0]!.content;
  const items = JSON.parse(user.match(/\[[\s\S]*\]/)![0]) as string[];
  return new Response(JSON.stringify({ content: [{ text: JSON.stringify(items.map(map)) }] }), { status: 200 });
};

// To'liq tarjima, {o'rinlar} saqlanadi
const RU: Record<string, string> = { Darslar: 'Уроки (ИИ)', '{0} ta dars': '{0} уроков', Topilmadi: 'Не найдено', 'Mashq qiling': 'Тренируйтесь' };
const r = await translateMissing(db, cfg, 'ru', { call: { fetchImpl: fakeAi((s) => RU[s]!) as never } });
assert.deepEqual({ ...r, batches: undefined }, { added: 4, remaining: 0, rejected: 0, batches: undefined });
assert.equal(dictFor(db, 'ru').dict['{0} ta dars'], '{0} {0:урок|урока|уроков}'); // repodagi qo'lda tarjima (ko'plik shakllari bilan) ustun

// Sifat darvozasi: kirilldagi o'zbekcha va lotinda qolgan o'zbekcha bazaga yozilmaydi
assert.equal(await translateBatch(db, cfg, 'ky', ['Mashq qiling'], { fetchImpl: fakeAi(() => 'Машқ қилинг') as never }), 0);
assert.equal(await translateBatch(db, cfg, 'ky', ['Mashq qiling'], { fetchImpl: fakeAi(() => 'Mashq qiling') as never }), 0);
assert.equal(coverage(db).ru.done, 4);

// {o'rin} yo'qolgan tarjima rad etiladi
const bad = await translateBatch(db, cfg, 'kk', ['{0} ta dars'], { fetchImpl: fakeAi(() => 'сабақ') as never });
assert.equal(bad, 0);

// Qo'lda tuzatilgani AI tomonidan qayta yozilmaydi
setTranslation(db, 'ru', 'Darslar', 'Уроки', 'human');
await translateBatch(db, cfg, 'ru', ['Darslar'], { fetchImpl: fakeAi(() => 'AI урок') as never });
assert.equal(dictFor(db, 'ru').dict.Darslar, 'Уроки');
assert.equal(listTranslations(db, 'ru', 'уро')[0]!.by, 'human');

// Server xabarlari: aniq va shablon orqali
assert.equal(trServer(db, 'ru', 'Topilmadi'), 'Не найдено');
assert.equal(trServer(db, 'ru', '5 ta dars'), '5 уроков');
assert.equal(trServer(db, 'ru', '21 ta dars'), '21 урок');
assert.equal(trServer(db, 'uz', 'Topilmadi'), 'Topilmadi');
assert.equal(trServer(db, undefined, 'Topilmadi'), 'Topilmadi');
// Lug'at versiyasi o'zgarishda yangilanadi
const v1 = dictFor(db, 'ru').v; setTranslation(db, 'ru', 'Mashq qiling', 'Занимайтесь', 'human'); assert.notEqual(dictFor(db, 'ru').v, v1);
assert.ok(calls >= 3);

// Til kurslari (repo'dagi qo'lda tarjimalarga to'qnashmasligi uchun sun'iy matnlar): alohida katalog va lug'at; umumiy lug'atga tushmaydi; AI navbati (pool: course) faqat kurs matnlari
{
  const { __setCourseCatalog, courseDictFor, courseCoverage } = await import('./i18n');
  __setCourseCatalog({ de: ['Qqsinov salomlashuv', 'qqsinov ertalab', 'Darslar'], ko: ['qqsinov ertalab', 'Darslar'] });
  const before = Object.keys(dictFor(db, 'ru').dict).length;
  const CR: Record<string, string> = { 'Qqsinov salomlashuv': 'Приветствие', 'qqsinov ertalab': 'утром' };
  const r2 = await translateMissing(db, cfg, 'ru', { pool: 'course', call: { fetchImpl: fakeAi((s) => CR[s]!) as never } });
  assert.deepEqual({ ...r2, batches: undefined }, { batches: undefined,  added: 2, remaining: 0, rejected: 0 }, '«Darslar» umumiy lug\'atda bor — qayta tarjima qilinmaydi');
  assert.equal(Object.keys(dictFor(db, 'ru').dict).length, before, 'kurs matnlari umumiy lug\'atni kattalashtirmaydi');
  const d = courseDictFor(db, 'ru', 'de')!;
  assert.deepEqual(d.dict, { 'Qqsinov salomlashuv': 'Приветствие', 'qqsinov ertalab': 'утром', Darslar: dictFor(db, 'ru').dict.Darslar });
  assert.equal(courseDictFor(db, 'ru', 'xx'), null);
  setTranslation(db, 'ru', 'qqsinov ertalab', 'по утрам', 'human');
  assert.equal(courseDictFor(db, 'ru', 'de')!.dict['qqsinov ertalab'], 'по утрам', 'qo\'lda tuzatilgani ustun, kesh yangilanadi');
  assert.notEqual(courseDictFor(db, 'ru', 'de')!.v, d.v);
  assert.deepEqual(courseCoverage(db).ru, { done: 3, total: 3 });
}
{
  const { __setCourseCatalog, __setCourseRepo, courseDictFor } = await import('./i18n');
  __setCourseCatalog({ de: ['Qqsinov fallback'] });
  __setCourseRepo('ru', { 'Qqsinov fallback': 'Запасной вариант' });
  assert.equal(courseDictFor(db, 'tg', 'de')!.dict['Qqsinov fallback'], 'Запасной вариант', 'tojik: o\'z tarjimasi yo\'q bo\'lsa ruscha');
  __setCourseRepo('tg', { 'Qqsinov fallback': 'Вариант' });
  assert.equal(courseDictFor(db, 'tg', 'de')!.dict['Qqsinov fallback'], 'Вариант', 'o\'z tarjimasi ustun');
  assert.equal(courseDictFor(db, 'en', 'de')!.dict['Qqsinov fallback'], undefined);
}
// Rus kursi: ruscha tarjima (javobni oshkor qiladi) qozoq/qirg'iz/tojikka o'tmaydi va ruscha navbatga kirmaydi; same.json — tarjima talab qilmaydi
{
  const { __setCourseCatalog, __setCourseRepo, __setCourseSame, courseDictFor, courseSources, courseCoverage } = await import('./i18n');
  __setCourseCatalog({ ru: ['Qqruscha «mushuk» deb yozing', 'Qqumumiy'], de: ['Qqumumiy', 'Qqsame inglizcha'] });
  __setCourseSame(['Qqsame inglizcha']);
  __setCourseRepo('ru', { 'Qqruscha «mushuk» deb yozing': 'Напишите по-русски «кошка»', 'Qqumumiy': 'Общее' });
  __setCourseRepo('kk', {});
  assert.equal(courseDictFor(db, 'kk', 'ru')!.dict['Qqruscha «mushuk» deb yozing'], undefined, 'rus kursida ruscha zaxira yo\'q');
  assert.equal(courseDictFor(db, 'kk', 'de')!.dict.Qqumumiy, 'Общее', 'boshqa kurslarda ruscha zaxira bor');
  assert.deepEqual(courseSources('ru'), ['Qqumumiy']);
  assert.deepEqual(courseSources('kk').sort(), ['Qqruscha «mushuk» deb yozing', 'Qqumumiy'].sort());
  assert.deepEqual(courseCoverage(db).ru, { done: 1, total: 1 });
  __setCourseSame([]); __setCourseRepo('kk', {}); __setCourseRepo('ru', {});
}
// Kurs navbati: o'rganilayotgan til so'zlari (turkcha «Bu kim?») qolgan tarjima qabul qilinadi; doim rad etiladigan matn navbatni to'smaydi;
// avtomatik ishga tushirish testda o'chiq
{
  const { __setCourseCatalog, courseDictFor, autoCourseJob, startCourseJob, courseJob } = await import('./i18n');
  __setCourseCatalog({ tr: ['Bu kim? — qqbu kim? (so‘roq)', 'Qqyomon matn', 'Qqyaxshi matn'] });
  const KY: Record<string, string> = { 'Bu kim? — qqbu kim? (so‘roq)': 'Bu kim? — бул ким? (суроо)', 'Qqyomon matn': 'Qqyomon matn', 'Qqyaxshi matn': 'Жакшы текст' };
  const r3 = await translateMissing(db, cfg, 'ky', { pool: 'course', call: { fetchImpl: fakeAi((s) => KY[s]!) as never } });
  assert.equal(r3.added, 2, 'turkcha «Bu kim?» bilan tarjima qabul qilinadi, o‘zgarmagan o‘zbekcha rad etiladi');
  assert.equal(courseDictFor(db, 'ky', 'tr')!.dict['Bu kim? — qqbu kim? (so‘roq)'], 'Bu kim? — бул ким? (суроо)');
  for (let i = 0; i < 3; i++) await translateMissing(db, cfg, 'ky', { pool: 'course', call: { fetchImpl: fakeAi((s) => KY[s]!) as never } });
  const r4 = await translateMissing(db, cfg, 'ky', { pool: 'course', call: { fetchImpl: fakeAi(() => { throw new Error('chaqirilmasligi kerak'); }) as never } });
  assert.equal(r4.added, 0, '3 marta rad etilgan matn navbatga qayta qo‘yilmaydi (AI chaqirilmaydi)');
  assert.equal(autoCourseJob(db, cfg, undefined, { NODE_ENV: 'test' }), null, 'testda avtomatik navbat yo‘q');
  assert.equal(autoCourseJob(db, { ...cfg, provider: 'none' }, undefined, {}), null, 'AI yo‘q — navbat yo‘q');
  void startCourseJob; void courseJob;
  const { revalidateCourse } = await import('./i18n');
  __setCourseCatalog({ tr: ['qqjuma', 'Qqyaxshi matn'] });
  db.prepare("INSERT INTO i18n (lang, src, text, by, updated_at) VALUES ('ky', 'qqjuma', 'qqjuma', 'ai', 1)").run();
  setTranslation(db, 'tg', 'qqjuma', 'qqjuma', 'human');
  assert.equal(revalidateCourse(db), 1, 'o‘zgarmay qaytarilgan AI tarjimasi o‘chiriladi, qo‘lda yozilgani qoladi');
  assert.equal(courseDictFor(db, 'tg', 'tr')!.dict.qqjuma, 'qqjuma');
}
// Kvota himoyasi: kunlik limit va «kvota tugadi» (429) — navbat to'xtaydi, o'quvchilar AI'si uchun kvota qoladi
{
  const { __setCourseCatalog, startCourseJob, courseJob, courseJobBlocked } = await import('./i18n');
  __setCourseCatalog({ tr: ['Qqkvota bir', 'Qqkvota ikki'] });
  assert.equal(courseJobBlocked(), null);
  const q429 = (async () => new Response(JSON.stringify({ error: { message: 'RESOURCE_EXHAUSTED quota' } }), { status: 429 })) as never;
  void q429; void startCourseJob;
  courseJob.pausedUntil = Date.now() + 60_000;
  assert.equal(courseJobBlocked(), 'quota', 'kvota tugaganda navbat to‘xtaydi');
  courseJob.pausedUntil = 0;
  process.env.I18N_DAILY_BATCHES = '0';
  assert.equal(courseJobBlocked(), 'daily', 'kunlik limit');
  delete process.env.I18N_DAILY_BATCHES;
  assert.equal(courseJobBlocked(), null);
  // Google band (503): navbat 30 daqiqa to'xtaydi (o'quvchilar bilan talashmaydi), 3 soat emas
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: { status: 'UNAVAILABLE', message: 'high demand' } }), { status: 503 })) as typeof fetch;
  try {
    assert.equal(startCourseJob(db, cfg, ['kk']), true);
    for (let k = 0; k < 200 && courseJob.running; k++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(courseJob.running, false);
    const left = courseJob.pausedUntil - Date.now();
    assert.ok(left > 25 * 60_000 && left <= 30 * 60_000, `503 → 30 daqiqa tanaffus (${left})`);
    assert.equal(courseJobBlocked(), 'quota');
  } finally { globalThis.fetch = realFetch; courseJob.pausedUntil = 0; }
}
console.log('i18n server: OK');
