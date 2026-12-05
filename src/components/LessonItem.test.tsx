// Dars savolidagi javob maydoni: ko'rinadi, klaviatura ochiladi (telefon), avtotuzatish o'chiq; matn maydonlari global uslubdan qolib ketmaydi.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { renderToString } from 'react-dom/server';
import { GapInput } from './LessonItem';

const html = renderToString(<GapInput value="" revealed={false} onChange={() => undefined} />);
assert.ok(html.includes('class="gap-input"') && html.includes('type="text"'), 'javob maydoni bor');
assert.ok(!/disabled/.test(html), 'javob berilmagan savolda maydon yopiq emas');
assert.ok(/autoCapitalize="none"|autocapitalize="none"/i.test(html) && /autoCorrect="off"|autocorrect="off"/i.test(html), 'avtotuzatish va bosh harf o‘chiq');
assert.ok(/disabled/.test(renderToString(<GapInput value="seen" revealed onChange={() => undefined} />)), 'javobdan keyin maydon yopiladi');

// Global uslub: type'siz <input> ham (ko'plab sahifalarda shunday yozilgan) chegara va fon oladi — ko'rinmay qolmaydi
for (const f of ['src/styles.css', 'src/design3.css']) assert.ok(readFileSync(f, 'utf8').includes('input:not([type])'), `${f}: type'siz input uslubi`);
const gap = readFileSync('src/design3.css', 'utf8');
assert.ok(/input\.gap-input\s*\{[^}]*border:/.test(gap), 'gap-input chegarasi bor');
// Hech qaysi matn maydoni uslubni o'chirib (border: 0 / display: none) qo'yilmagan
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = `${d}/${n}`; return statSync(p).isDirectory() ? walk(p) : p.endsWith('.css') ? [p] : []; });
for (const f of walk('src')) assert.ok(!/gap-input[^{]*\{[^}]*(display:\s*none|visibility:\s*hidden|opacity:\s*0\b)/.test(readFileSync(f, 'utf8')), `${f}: gap-input yashirilmagan`);
console.log('LessonItem.test: OK');
