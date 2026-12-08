// lang.css butun ilovaga yuklanadi (bitta CSS fayl). `position: fixed` bo'lgan har bir qoida faqat tilni o'rganish pleyeri ichida (.player ...) bo'lishi shart:
// ilgari `.fb` (javob paneli) global edi — Mashq va Shadowing sahifalarida natija paneli ekran pastiga yopishib, «Keyingi» tugmasi va yozish maydonini to'sib qo'yardi.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./lang.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const bad: string[] = [];
for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
  const sel = m[1]!.trim(), body = m[2]!;
  if (/position:\s*fixed/.test(body) && !sel.split(',').every((s) => /^\.(player|call|lang-|audio-status)/.test(s.trim()))) bad.push(sel);
}
assert.deepEqual(bad, [], 'lang.css: global position: fixed qoidalari: ' + bad.join(' | '));
console.log('lang css.test: OK');
