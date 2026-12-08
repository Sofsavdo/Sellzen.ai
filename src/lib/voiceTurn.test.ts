import assert from 'node:assert/strict';
import { nextFloor, quietSpeechOk, shouldSend, speechThreshold, sttBlockFor, sttRetryable, STT_BLOCK_MS } from './voiceTurn';

// Jim xonada: past chegaradan yuqori ovoz — nutq; shovqinli xonada chegara ko'tariladi
assert.equal(speechThreshold(0.002), 0.014);
assert.ok(Math.abs(speechThreshold(0.02) - 0.064) < 1e-9);
// Gapni bo'lish uchun chegara ancha baland (karnaydagi ustoz ovozi o'quvchi deb olinmasin)
assert.ok(speechThreshold(0.01, true) > speechThreshold(0.01) * 1.5);
// Shovqin darajasi faqat jim paytlarda yangilanadi: baland nutq floor'ni ko'tarmaydi
assert.equal(nextFloor(0.01, 0.2), 0.01);
let f = 0.01; for (let i = 0; i < 200; i++) f = nextFloor(f, 0.004);
assert.ok(f < 0.0045 && f > 0.0039, `floor moslashadi: ${f}`);
// Yozuvni yuborish qarori: gap aniqlansa — yuboriladi; aniqlanmasa ham o'quvchi "Tugatdim" bosgan va mikrofon ovoz olgan bo'lsa yuboriladi
const base = { cancelled: false, speechAt: 0, speechMs: 0, manual: false, recMs: 5000, peak: 0.02 };
assert.equal(shouldSend({ ...base, speechAt: 100, speechMs: 1500 }), true);
assert.equal(shouldSend({ ...base, speechAt: 100, speechMs: 300 }), false, 'yo‘tal/shovqin — yuborilmaydi');
assert.equal(shouldSend({ ...base, manual: true }), true, 'past ovozli telefon: gap sezilmadi, lekin "Tugatdim" bosildi');
assert.equal(shouldSend({ ...base, manual: true, peak: 0.001 }), false, 'mikrofon butunlay jim — yuborilmaydi');
assert.equal(shouldSend({ ...base, manual: true, recMs: 400 }), false, 'tasodifiy bosish — yuborilmaydi');
assert.equal(shouldSend({ ...base, manual: false }), false, 'avtomatik kutish tugadi, gap yo‘q — yuborilmaydi');
assert.equal(shouldSend({ ...base, manual: true, cancelled: true }), false);
assert.equal(shouldSend({ ...base, manual: false, peak: 0, recMs: 3000, blind: true }), true, 'ovoz o‘lchagich ishlamadi: yozuv serverga boradi');
assert.equal(shouldSend({ ...base, manual: true, peak: 0, recMs: 500, blind: true }), false, 'juda qisqa — yuborilmaydi');
console.log('voiceTurn: OK');

// Past ovozli mikrofon: avtomatik gap aniqlanmasa ham, gapga o'xshash ovoz kelgan yozuv serverga yuboriladi (til darslaridagi «ovoz tanimayapti»)
assert.equal(quietSpeechOk({ cancelled: false, recMs: 6000, peak: 0.011 }), true, 'past ovoz (0.011) yuboriladi');
assert.equal(quietSpeechOk({ cancelled: false, recMs: 6000, peak: 0.004 }), false, 'faqat xona shovqini — yuborilmaydi');
assert.equal(quietSpeechOk({ cancelled: false, recMs: 800, peak: 0.02 }), false, 'juda qisqa yozuv');
assert.equal(quietSpeechOk({ cancelled: true, recMs: 6000, peak: 0.02 }), false, 'bekor qilingan');
console.log('voiceTurn quiet speech: OK');
assert.equal(shouldSend({ ...base, manual: true, peak: 0.002, recMs: 1000 }), true, 'past ovozli desktop mikrofoni (0.002) — o‘quvchi bosib turgan yozuv yuboriladi');

// Server tanishi xatolari: butun sessiyani o'ldirmaydi — qisqa muddatga to'xtaydi, vaqtincha xatoda qayta uriniladi
assert.equal(sttBlockFor(503), STT_BLOCK_MS.busy, 'server band — qisqa to‘xtash');
assert.equal(sttBlockFor(429), STT_BLOCK_MS.daily, 'kunlik limit — uzoqroq');
assert.equal(sttBlockFor(0), 0, 'tarmoq uzilishi — to‘xtatilmaydi'); assert.equal(sttBlockFor(400), 0); assert.equal(sttBlockFor(502), 0);
assert.ok(STT_BLOCK_MS.busy < STT_BLOCK_MS.daily);
for (const st of [0, 400, 502, 503, 504]) assert.equal(sttRetryable(st), true, `status ${st} — qayta uriniladi`);
for (const st of [401, 413, 415, 429]) assert.equal(sttRetryable(st), false, `status ${st} — qayta urinish foydasiz`);
console.log('voiceTurn stt recovery: OK');
