import assert from 'node:assert/strict';
import { L, LANGS, LANG_NAMES, __setForTest, deepTranslate, detectLang, t } from './index';

// O'zbekcha — manba: tarjima talab qilinmaydi
__setForTest('uz', {});
assert.equal(t('nav.exam'), 'Mock');
assert.equal(t('greet.progress', { n: 3 }), '3 ta qoldi');
assert.equal(L('{0} ta dars', [5]), '5 ta dars');

// Tarjima topilsa — tarjima, topilmasa — o'zbekcha
__setForTest('ru', { 'Imtihon': 'Экзамен', '{0} ta dars': '{0} уроков', 'Darslar': 'Уроки' });
assert.equal(t('nav.exam'), 'Mock');
assert.equal(L('{0} ta dars', [7]), '7 уроков');
assert.equal(L('Yo‘q matn'), 'Yo‘q matn');


// Ma'lumotlar: o'zbekcha maydonlar tarjima qilinadi, inglizcha misollar o'zgarmaydi
const data = { titleUz: 'Darslar', examples: [{ en: 'I am a student.', uz: 'Darslar' }] };
deepTranslate(data);
assert.equal(data.titleUz, 'Уроки');
assert.equal(data.examples[0]!.en, 'I am a student.');

// Tilni aniqlash: saqlangan > Telegram > brauzer; inglizcha brauzer — o'zbekcha
assert.equal(detectLang('kk', 'ru', ['en']), 'kk');
assert.equal(detectLang(null, 'ru', ['uz']), 'ru');
assert.equal(detectLang(null, null, ['ky-KG', 'ru']), 'ky');
assert.equal(detectLang(null, null, ['en-US']), 'en', 'mehmon, inglizcha brauzer — inglizcha (xalqaro asosiy til)');
assert.equal(detectLang(null, null, ['en-US'], true), 'uz', 'hisobi bor eski foydalanuvchi — o‘zbekcha qoladi');
assert.equal(detectLang(null, null, ['en-US', 'ru'], true), 'ru');
assert.equal(detectLang(null, null, ['de-DE']), 'en', 'noma’lum til — inglizcha');
assert.equal(detectLang('xx', null, []), 'en');
assert.equal(detectLang('xx', null, [], true), 'uz');
assert.equal(LANGS.length, 6);
assert.ok(LANGS.every((l) => LANG_NAMES[l]));
// Ko'plik: {0:...} — songa mos shakl (ruscha one/few/many, inglizcha one/other)
__setForTest('ru', { '{0} ta dars': '{0} {0:урок|урока|уроков}', '{0} / {1} dars': '{0} / {1} {1:урок|урока|уроков}' });
assert.deepEqual([1, 2, 5, 11, 21, 22, 396, 1.5].map((n) => L('{0} ta dars', [n])), ['1 урок', '2 урока', '5 уроков', '11 уроков', '21 урок', '22 урока', '396 уроков', '1.5 урока']);
assert.equal(L('{0} / {1} dars', [3, 21]), '3 / 21 урок');
__setForTest('en', { '{0} ta dars': '{0} {0:lesson|lessons}' });
assert.deepEqual([0, 1, 2].map((n) => L('{0} ta dars', [n])), ['0 lessons', '1 lesson', '2 lessons']);
assert.equal(L('{0} ta dars', ['1 000']), '1 000 lessons', 'formatlangan son ham tushuniladi');
assert.equal(L('{0} ta dars', ['x']), 'x lessons', 'son bo‘lmasa — oxirgi shakl, shablon ko‘rinmaydi');
console.log('i18n.test: OK');
