import assert from 'node:assert/strict';
import { createDb } from './db';
import { DAILY_KINDS, ROTATION, buildDailyPost, dailyPreview, dailySettings, dailyTick, ensureDailyTables, handleDailyCallback, kindForDay, sendDaily, updateDailySettings, type DailyKind } from './dailyPost';

const DAY = 86_400_000;
const db = createDb(':memory:');
ensureDailyTables(db);
const G = '@sellzenai', CH = '@sellzen_ai';

// Navbat: barcha turlar bor, ketma-ket ikki kun bir xil tur emas (aylanib kelganda ham)
for (const k of DAILY_KINDS) assert.ok(ROTATION.includes(k), `navbatda ${k} bor`);
for (let i = 0; i < ROTATION.length; i++) assert.notEqual(ROTATION[i], ROTATION[(i + 1) % ROTATION.length], 'ketma-ket bir xil tur yo‘q');
// 20:00 Toshkent = 15:00 UTC
const at = (day: number, hourTz = 20) => Date.UTC(2026, 11, 15 + day, hourTz - 5, 2);
assert.notEqual(kindForDay(at(0)), kindForDay(at(1)), 'ertaga boshqa tur');
assert.equal(kindForDay(Date.UTC(2026, 11, 15, 19, 30)), kindForDay(at(1)), 'Toshkent yarim tunidan keyin — ertangi kun');

// Sozlamalar: standart 20:00, soat tekshiriladi
assert.deepEqual(dailySettings(db, G), { enabled: true, hour: 20, group: true, channel: true });
assert.throws(() => updateDailySettings(db, G, { hour: 24 }), /0–23/);
assert.throws(() => updateDailySettings(db, G, { hour: 'x' }), /0–23/);
assert.deepEqual(updateDailySettings(db, G, { channel: false }), { enabled: true, hour: 20, group: true, channel: false });
updateDailySettings(db, G, { channel: true });

// Har bir tur: matn bor, url tugmalar botga, rangli (style)
const ctx = (target: 'group' | 'channel', now = at(0)) => ({ target, bot: 'SellzenBot', groupRef: G, now });
for (const k of DAILY_KINDS) for (const target of ['group', 'channel'] as const) {
  const b = buildDailyPost(k, ctx(target));
  assert.ok(b.text.length > 20, `${k}/${target}: matn bor`);
  const btns = b.reply_markup.inline_keyboard.flat();
  assert.ok(btns.length >= 1, `${k}/${target}: tugma bor`);
  for (const x of btns) {
    assert.ok(x.url || x.callback_data, 'har tugmada url yoki callback');
    if (x.url) assert.match(String(x.url), /^https:\/\/t\.me\/(SellzenBot\?start=(taklif|go_[a-z]+)|sellzenai)$/, `${k}: havola`);
    if (x.style) assert.ok(['success', 'primary', 'danger'].includes(String(x.style)), 'rang Bot API 9.4 qiymati');
    assert.equal(x.web_app, undefined, 'kanal/guruhda web_app tugmasi ishlamaydi');
  }
  assert.ok(btns.some((x) => x.style), `${k}/${target}: kamida bitta rangli tugma`);
}
// O'yin: guruhda o'yinni shu yerda boshlaydigan tugmalar, kanalda guruhga havola
assert.ok(buildDailyPost('game', ctx('group')).reply_markup.inline_keyboard.flat().every((x) => String(x.callback_data).startsWith('wrs:')));
assert.equal(buildDailyPost('game', ctx('channel')).reply_markup.inline_keyboard.flat()[0].url, 'https://t.me/sellzenai');
// Taklif: sovg'alar yoqilmagan bo'lsa sovg'a va'da qilinmaydi
assert.doesNotMatch(buildDailyPost('invite', ctx('channel')).text, /sovg‘a/);
assert.match(buildDailyPost('invite', { ...ctx('channel'), rewardLine: '• 10 ta do‘st — 1 oy Starter' }).text, /10 ta do‘st/);
// Savol: variantlar va to'g'ri javob
for (const k of ['q_blank', 'q_tr'] as DailyKind[]) {
  const b = buildDailyPost(k, ctx('channel'));
  assert.ok(b.q && b.q.options.length >= 2 && b.q.correct >= 0 && b.q.correct < b.q.options.length, `${k}: savol to‘liq`);
  assert.equal(b.reply_markup.inline_keyboard.filter((r) => String(r[0].callback_data ?? '').startsWith('dq:?:')).length, b.q!.options.length);
}

// Yuborish: kuniga bir marta, kechagisi o'chiriladi
const calls: { method: string; body: any }[] = [];
let mid = 100;
const api = async (method: string, body: Record<string, unknown>) => { calls.push({ method, body }); return method === 'sendMessage' ? { message_id: ++mid } : true; };
const deps = { api, bot: 'SellzenBot' };
const groups = [{ chatRef: G, channelRef: CH, enabled: true }];

assert.equal(await dailyTick(db, deps, groups, at(0, 19)), 0, '19:00 da hech narsa');
assert.equal(await dailyTick(db, deps, groups, at(0)), 2, '20:00 da guruh va kanalga');
assert.deepEqual(calls.filter((c) => c.method === 'sendMessage').map((c) => c.body.chat_id).sort(), [CH, G].sort());
assert.equal(await dailyTick(db, deps, groups, at(0) + 300_000), 0, 'shu kuni qayta yuborilmaydi');
calls.length = 0;
assert.equal(await dailyTick(db, deps, groups, at(1)), 2, 'ertasi kuni yana');
const deleted = calls.filter((c) => c.method === 'deleteMessage').map((c) => c.body.chat_id).sort();
assert.deepEqual(deleted, [CH, G].sort(), 'kechagi xabarlar o‘chirildi');

// O'chirilgan sozlama: yubormaydi; yopiq guruh: yubormaydi
updateDailySettings(db, G, { enabled: false });
assert.equal(await dailyTick(db, deps, groups, at(2)), 0);
updateDailySettings(db, G, { enabled: true, group: false });
assert.equal(await dailyTick(db, deps, [{ ...groups[0]!, enabled: false }], at(2)), 0);
calls.length = 0;
assert.equal(await dailyTick(db, deps, groups, at(2)), 1, 'faqat kanalga');
assert.equal(calls.find((c) => c.method === 'sendMessage')?.body.chat_id, CH);
updateDailySettings(db, G, { group: true });

// Xato (huquq yo'q): bron bekor, keyingi tekshiruvda qayta uriniladi
const bad = async (method: string) => { if (method === 'sendMessage') throw new Error('Forbidden: not enough rights'); return true; };
await assert.rejects(sendDaily(db, { api: bad, bot: null }, '@other', 'channel', '@otherch', at(3)));
assert.equal((await sendDaily(db, deps, '@other', 'channel', '@otherch', at(3))).posted, true, 'xatodan keyin qayta yuboriladi');

// Savolga javob: to'g'ri/noto'g'ri faqat bosganga (alert), bir martalik
let qDay = 0; while (!['q_blank', 'q_tr'].includes(kindForDay(at(qDay)))) qDay++;
calls.length = 0;
const r = await sendDaily(db, deps, '@quiz', 'group', '@quiz', at(qDay));
assert.equal(r.posted, true);
const sent = calls.find((c) => c.method === 'sendMessage')!.body;
const optRows = sent.reply_markup.inline_keyboard.filter((row: any[]) => String(row[0].callback_data ?? '').startsWith('dq:'));
assert.ok(optRows.every((row: any[]) => /^dq:[a-f0-9]{12}:\d$/.test(row[0].callback_data)), 'tugmada xabar id');
const stored = JSON.parse((db.prepare("SELECT q FROM telegram_daily_posts WHERE chat_ref='@quiz'").get() as { q: string }).q) as { correct: number };
const wrongIdx = stored.correct === 0 ? 1 : 0;
const press = async (user: number, idx: number, now = at(qDay) + 60_000) => {
  calls.length = 0;
  const handled = await handleDailyCallback(db, api, { callback_query: { id: 'cb', from: { id: user }, data: optRows[idx][0].callback_data } }, now);
  assert.equal(handled, true);
  const a = calls.find((c) => c.method === 'answerCallbackQuery')!.body;
  assert.equal(a.show_alert, true, 'natija faqat bosganga (alert)');
  assert.ok(String(a.text).length < 200, 'alert 200 belgidan qisqa');
  return String(a.text);
};
assert.match(await press(1, stored.correct), /^✅ To‘g‘ri!/);
assert.match(await press(2, wrongIdx), /^❌ Noto‘g‘ri\.\nTo‘g‘ri javob: /);
assert.match(await press(2, stored.correct), /allaqachon javob bergansiz/, 'ikkinchi bosish natijani o‘zgartirmaydi');
assert.match(await press(3, stored.correct), /Javob berganlar: 3, to‘g‘ri topganlar: 2\./);
assert.match(await press(4, stored.correct, at(qDay) + 4 * DAY), /yopilgan/, 'eski savol yopiladi');
calls.length = 0;
assert.equal(await handleDailyCallback(db, api, { callback_query: { id: 'cb', from: { id: 5 }, data: 'dq:zzz' } }), true);
assert.match(String(calls[0]?.body.text), /yopilgan/);
assert.equal(await handleDailyCallback(db, api, { callback_query: { id: 'cb', from: { id: 5 }, data: 'wrs:tr' } }), false, 'boshqa tugmalarga tegmaydi');

// Admin ko'rinishi: hech narsa yubormaydi
calls.length = 0;
const p = dailyPreview(db, G, 'SellzenBot', at(0));
assert.equal(p.kind, kindForDay(at(0)));
assert.equal(p.days.length, 7);
assert.ok(p.text && p.buttons.length);
assert.equal(calls.length, 0);

console.log('dailyPost.test: OK');
