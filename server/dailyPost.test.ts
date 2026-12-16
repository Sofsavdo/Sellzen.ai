import assert from 'node:assert/strict';
import { createDb } from './db';
import { DAILY_KINDS, ROTATION, buildDailyPost, dailyPreview, dailySettings, dailyStats, dailyTick, ensureDailyTables, handleDailyCallback, kindForDay, recordDailyClick, sendDaily, updateDailySettings, type DailyKind } from './dailyPost';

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

// Sozlamalar: standart 10:00, 15:00, 20:00; soatlar tekshiriladi (1–3 ta, 0–23)
assert.deepEqual(dailySettings(db, G), { enabled: true, hours: [10, 15, 20], group: true, channel: true });
assert.throws(() => updateDailySettings(db, G, { hours: [24] }), /0–23/);
assert.throws(() => updateDailySettings(db, G, { hours: [] }), /0–23/);
assert.throws(() => updateDailySettings(db, G, { hours: [8, 12, 16, 20] }), /0–23/, 'kuniga 3 tadan ko‘p emas');
assert.deepEqual(updateDailySettings(db, G, { hours: [20, 9, 9] }).hours, [9, 20], 'takror olib tashlanadi, tartiblanadi');
assert.deepEqual(updateDailySettings(db, G, { channel: false }), { enabled: true, hours: [9, 20], group: true, channel: false });
updateDailySettings(db, G, { channel: true, hours: [10, 15, 20] });
// Kun ichidagi ketma-ket xabarlar ham, kun almashganda ham bir xil tur emas
for (let d = 0; d < 20; d++) for (let sl = 0; sl < 3; sl++) {
  const cur = kindForDay(at(d), sl, 3), nxt = sl < 2 ? kindForDay(at(d), sl + 1, 3) : kindForDay(at(d + 1), 0, 3);
  assert.notEqual(cur, nxt, `kun ${d}, ${sl}-vaqt: keyingi xabar boshqa tur`);
}

// Har bir tur: matn bor, url tugmalar botga, rangli (style)
const ctx = (target: 'group' | 'channel', now = at(0)) => ({ target, bot: 'SellzenBot', groupRef: G, now });
for (const k of DAILY_KINDS) for (const target of ['group', 'channel'] as const) {
  const b = buildDailyPost(k, ctx(target));
  assert.ok(b.text.length > 20, `${k}/${target}: matn bor`);
  const btns = b.reply_markup.inline_keyboard.flat();
  assert.ok(btns.length >= 1, `${k}/${target}: tugma bor`);
  for (const x of btns) {
    assert.ok(x.url || x.callback_data, 'har tugmada url yoki callback');
    if (x.url) assert.match(String(x.url), /^https:\/\/t\.me\/(SellzenBot\?start=(taklif|go_[a-z]+)-dPOSTID|sellzenai)$/, `${k}: havola`);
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

assert.equal(await dailyTick(db, deps, groups, at(0, 9)), 0, '09:00 da hech narsa');
assert.equal(await dailyTick(db, deps, groups, at(0, 10)), 2, '10:00 da guruh va kanalga');
assert.deepEqual(calls.filter((c) => c.method === 'sendMessage').map((c) => c.body.chat_id).sort(), [CH, G].sort());
for (let m = 5; m < 60; m += 5) assert.equal(await dailyTick(db, deps, groups, at(0, 10) + m * 60_000), 0, 'shu soatda qayta yuborilmaydi');
assert.equal(await dailyTick(db, deps, groups, at(0, 12)), 0, '12:00 da hech narsa');
const textAt10 = calls.find((c) => c.method === 'sendMessage' && c.body.chat_id === CH)!.body.text;
calls.length = 0;
assert.equal(await dailyTick(db, deps, groups, at(0, 15)), 2, '15:00 da yana bittadan');
assert.deepEqual(calls.filter((c) => c.method === 'deleteMessage').map((c) => c.body.chat_id).sort(), [CH, G].sort(), '10:00 dagi xabar o‘chirildi');
assert.notEqual(calls.find((c) => c.method === 'sendMessage' && c.body.chat_id === CH)!.body.text, textAt10, '15:00 da boshqa xabar');
assert.equal(await dailyTick(db, deps, groups, at(0, 20)), 2, '20:00 da yana bittadan');
assert.equal(await dailyTick(db, deps, groups, at(0, 21)), 0);
assert.equal((db.prepare("SELECT COUNT(*) AS n FROM telegram_daily_posts WHERE chat_ref=? AND target='channel' AND day LIKE '2026-12-15%'").get(G) as { n: number }).n, 3, 'kuniga 3 ta');
assert.equal((db.prepare("SELECT COUNT(*) AS n FROM telegram_daily_posts WHERE chat_ref=? AND message_id IS NOT NULL").get(G) as { n: number }).n, 2, 'har joyda faqat oxirgi xabar turadi');
calls.length = 0;
assert.equal(await dailyTick(db, deps, groups, at(1, 10)), 2, 'ertasi kuni yana');
const deleted = calls.filter((c) => c.method === 'deleteMessage').map((c) => c.body.chat_id).sort();
assert.deepEqual(deleted, [CH, G].sort(), 'kechagi xabarlar o‘chirildi');

// O'chirish xato bersa (tarmoq/Telegram), eski xabar unutilmaydi: keyingi tekshiruvda qayta o'chiriladi
{
  let failDelete = true;
  const callsF: { method: string; body: any }[] = [];
  const apiF = async (method: string, body: Record<string, unknown>) => {
    callsF.push({ method, body });
    if (method === 'deleteMessage' && failDelete) throw new Error('Telegram deleteMessage: Too Many Requests: retry after 3');
    return method === 'sendMessage' ? { message_id: ++mid } : true;
  };
  const depsF = { api: apiF, bot: 'SellzenBot' };
  assert.equal(await dailyTick(db, depsF, groups, at(1, 15)), 2);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM telegram_daily_posts WHERE chat_ref=? AND message_id IS NOT NULL').get(G) as { n: number }).n, 4, 'o‘chmagan xabarlar eslab qolinadi');
  failDelete = false; callsF.length = 0;
  assert.equal(await dailyTick(db, depsF, groups, at(1, 15) + 5 * 60_000), 0, 'yangi xabar yo‘q');
  assert.equal(callsF.filter((c) => c.method === 'deleteMessage').length, 2, 'eski xabarlar qayta o‘chirildi');
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM telegram_daily_posts WHERE chat_ref=? AND message_id IS NOT NULL').get(G) as { n: number }).n, 2);
}

// O'chirilgan sozlama: yubormaydi; yopiq guruh: yubormaydi
updateDailySettings(db, G, { enabled: false });
assert.equal(await dailyTick(db, deps, groups, at(2)), 0);
assert.equal(await dailyTick(db, deps, groups, at(2, 10)), 0);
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

// Tugma orqali kelganlar: yuborilgan xabarda havola oxirida shu xabar id si; bir odam bir xabarga bir marta sanaladi
const postId = optRows[0][0].callback_data.split(':')[1] as string;
const links = sent.reply_markup.inline_keyboard.flat().filter((b: any) => b.url).map((b: any) => String(b.url));
assert.ok(links.length && links.every((u: string) => u.endsWith(`-d${postId}`)), 'havolada xabar id');
assert.equal(recordDailyClick(db, postId, 7, at(qDay) + 120_000), true);
assert.equal(recordDailyClick(db, postId, 7, at(qDay) + 180_000), false, 'takror bosish sanalmaydi');
assert.equal(recordDailyClick(db, postId, 8, at(qDay) + 180_000), true);
assert.equal(recordDailyClick(db, 'abcdefabcdef', 9), false, 'noma’lum xabar sanalmaydi');
assert.equal(recordDailyClick(db, 'x\' OR 1=1', 9), false);
const st = dailyStats(db, '@quiz', at(qDay) + DAY);
assert.equal(st.posts.length, 1);
assert.deepEqual({ answers: st.posts[0]!.answers, correct: st.posts[0]!.correct, clicks: st.posts[0]!.clicks }, { answers: 3, correct: 2, clicks: 2 });
assert.deepEqual(st.totals, { posts: 1, answers: 3, correct: 2, clicks: 2 });
assert.equal(st.kinds[0]!.kind, r.kind);
assert.equal(dailyStats(db, '@quiz', at(qDay) + 30 * DAY).posts.length, 0, 'eski xabarlar oynadan tashqarida');
const gs = dailyStats(db, G, at(2, 21));
assert.ok(gs.posts.length > 0 && gs.posts.length <= 18 && gs.posts.every((x, i) => i === 0 || gs.posts[i - 1]!.at >= x.at), 'yangilari birinchi');
assert.ok(!gs.posts.some((x) => x.day.includes('#')), 'kun kalitida slot belgisi ko‘rsatilmaydi');
calls.length = 0;
assert.equal(await handleDailyCallback(db, api, { callback_query: { id: 'cb', from: { id: 5 }, data: 'dq:zzz' } }), true);
assert.match(String(calls[0]?.body.text), /yopilgan/);
assert.equal(await handleDailyCallback(db, api, { callback_query: { id: 'cb', from: { id: 5 }, data: 'wrs:tr' } }), false, 'boshqa tugmalarga tegmaydi');

// Admin ko'rinishi: hech narsa yubormaydi
calls.length = 0;
const p = dailyPreview(db, G, 'SellzenBot', at(0, 12));
assert.equal(p.kind, kindForDay(at(0), 1, 3), '12:00 da navbatdagisi — 15:00 dagi xabar');
assert.deepEqual(p.next.slice(0, 3).map((x) => x.hour), [15, 20, 10]);
assert.ok(p.text && p.buttons.length);
assert.equal(calls.length, 0);

console.log('dailyPost.test: OK');
