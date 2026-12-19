import assert from 'node:assert/strict';
import { createDb } from './db';
import { buildChoice } from './games/pools';
import { RACE_GAP_MS, RACE_START, RACE_WORDS, ROUND_MS, activeRace, answerRace, raceTick, startRace, weeklyRaceTop } from './groupRace';
import { ensureTelegramGroupTables, groupMenuKeyboard, handleTelegramGroupUpdate, postChannelGames, updateTelegramGroup } from './telegramGroups';

const db = createDb(':memory:');
ensureTelegramGroupTables(db);
updateTelegramGroup(db, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, requireSubscription: false });
const calls: { method: string; body: Record<string, any> }[] = [];
let mid = 100;
const api = async (method: string, body: Record<string, any>) => { calls.push({ method, body }); return method === 'sendMessage' ? { message_id: ++mid, chat: { id: -100 } } : true; };
const yes = async () => true;
const t0 = Date.UTC(2026, 11, 15, 6, 0, 0);

const r = await startRace(db, api, '@SellzenAi', -100, false, t0);
assert.equal(r.words, RACE_WORDS);
const sent = calls.find((c) => c.method === 'sendMessage')!;
assert.match(String(sent.body.text), /Tez tarjima · 1\/8/, 'birinchi so‘z ko‘rinadi');
assert.equal(sent.body.reply_markup.inline_keyboard.length, 4, '4 ta variant tugmasi');
await assert.rejects(startRace(db, api, '@SellzenAi', -100, false, t0 + 1000), /ketyapti/, 'bir vaqtda bitta o‘yin');

const row = activeRace(db, '@SellzenAi')!;
const key = buildChoice(Number(row.seed), 'en', ['A1', 'A2'], RACE_WORDS).key;
const press = (user: number, idx: number, choice: number, msg = row.message_id) => ({ id: `cb${user}`, data: `wr:${row.id}:${idx}:${choice}`, from: { id: user, first_name: `U${user}` }, message: { message_id: msg, chat: { id: -100 } } });
const right = key[0]!.correct, wrong = (right + 1) % 4;

// Noto'g'ri javob: ball yo'q, qayta bosib bo'lmaydi
assert.match((await answerRace(db, api, press(1, 0, wrong), yes, t0 + 1000)).text, /Noto‘g‘ri/);
assert.match((await answerRace(db, api, press(1, 0, right), yes, t0 + 1100)).text, /javob bergansiz/, 'bir so‘zga bir marta');
// Birinchi uchta to'g'ri: 3, 2, 1 ball; uchinchisidan keyin keyingi so'z
assert.match((await answerRace(db, api, press(2, 0, right), yes, t0 + 2000)).text, /\+3/);
assert.match((await answerRace(db, api, press(3, 0, right), yes, t0 + 2500)).text, /\+2/);
calls.length = 0;
assert.match((await answerRace(db, api, press(4, 0, right), yes, t0 + 3000)).text, /\+1/);
assert.equal(activeRace(db, '@SellzenAi')!.idx, 1, '3 kishi topgach keyingi so‘z');
const edit = calls.find((c) => c.method === 'editMessageText')!;
assert.match(String(edit.body.text), /2\/8/);
assert.match(String(edit.body.text), /U2 — 3/, 'reyting xabarda');
// Eski so'z tugmasi
assert.match((await answerRace(db, api, press(5, 0, right), yes, t0 + 3500)).text, /yopildi/);
// Obunasiz a'zo ball olmaydi
const no = async () => false;
const res = await answerRace(db, api, press(6, 1, key[1]!.correct), no, t0 + 4000);
assert.equal(res.alert, true); assert.match(res.text, /obuna/);

// Vaqt tugasa tick keyingi so'zga o'tkazadi, oxirida yakuniy xabar va «Yana o'ynash»
let now = t0 + 4000;
for (let i = 1; i < RACE_WORDS; i++) { now += ROUND_MS + 1; calls.length = 0; assert.equal(await raceTick(db, api, now), 1); }
assert.equal(activeRace(db, '@SellzenAi'), undefined, 'o‘yin tugadi');
const fin = calls.find((c) => c.method === 'editMessageText')!;
assert.match(String(fin.body.text), /tugadi/);
assert.match(String(fin.body.text), /🥇 U2 — 3 ball/);
assert.match(String(fin.body.text), /Hafta reytingi/);
assert.equal(fin.body.reply_markup.inline_keyboard[0][0].callback_data, RACE_START);
assert.deepEqual(weeklyRaceTop(db, '@SellzenAi', now).map((x) => x.points), [3, 2, 1]);

// Oddiy a'zo 10 daqiqa kutadi, admin kutmaydi
await assert.rejects(startRace(db, api, '@SellzenAi', -100, false, now + 60_000), /daqiqadan keyin/);
await startRace(db, api, '@SellzenAi', -100, false, now + RACE_GAP_MS + 1);
const second = activeRace(db, '@SellzenAi')!;
// qotib qolgan o'yin: admin yangisini boshlasa eskisi yopiladi
await startRace(db, api, '@SellzenAi', -100, true, now + RACE_GAP_MS + 4 * ROUND_MS);
assert.notEqual(activeRace(db, '@SellzenAi')!.id, second.id);

// Guruh menyusida tugma bor va guruhdagi tugma o'yinni boshlaydi
assert.equal(groupMenuKeyboard().inline_keyboard.some((row) => row[0]!.callback_data === RACE_START), true);
const db2 = createDb(':memory:');
ensureTelegramGroupTables(db2);
updateTelegramGroup(db2, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, requireSubscription: false });
calls.length = 0;
const api2 = async (method: string, body: Record<string, any>) => { calls.push({ method, body }); if (method === 'getChatAdministrators') return []; return method === 'sendMessage' ? { message_id: 7, chat: { id: -1001 } } : true; };
await handleTelegramGroupUpdate(db2, api2, { callback_query: { id: 'x', data: RACE_START, from: { id: 9 }, message: { message_id: 1, chat: { id: -1001, username: 'SellzenAi', type: 'supergroup' } } } });
assert.equal(calls.some((c) => c.method === 'sendMessage' && /Tez tarjima/.test(String(c.body.text))), true, 'guruhdagi tugma o‘yinni boshlaydi');
assert.match(String(calls.find((c) => c.method === 'answerCallbackQuery')!.body.text), /boshlandi/);
// Guruhda oxirgi o'yinlar so'zlari yangi o'yinda qaytmaydi
{
  const db3 = createDb(':memory:');
  ensureTelegramGroupTables(db3);
  updateTelegramGroup(db3, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, requireSubscription: false });
  const seen = new Set<string>();
  for (let i = 0; i < 5; i++) {
    await startRace(db3, api, '@SellzenAi', -100, true, t0 + i * 3_600_000);
    const row = activeRace(db3, '@SellzenAi')!;
    const skip = row.skip ? new Set<string>(JSON.parse(row.skip)) : undefined;
    const words = Object.values(buildChoice(Number(row.seed), 'en', ['A1', 'A2'], RACE_WORDS, skip).review).map((x) => x.tx.toLowerCase());
    for (const w of words) { assert.ok(!seen.has(w), `guruhda qayta chiqdi: ${w}`); seen.add(w); }
    db3.prepare('UPDATE telegram_group_races SET active=0, finished_at=? WHERE id=?').run(t0 + i * 3_600_000 + 1, row.id);
  }
}
// Majburiy obuna: kanalga a'zo bo'lmagan oddiy a'zo o'yinni boshlay olmaydi va javob bera olmaydi, unga obuna tugmasi boradi
{
  const db4 = createDb(':memory:');
  ensureTelegramGroupTables(db4);
  updateTelegramGroup(db4, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, requireSubscription: true });
  const c4: { method: string; body: Record<string, any> }[] = [];
  let member = false;
  const api4 = async (method: string, body: Record<string, any>) => {
    c4.push({ method, body });
    if (method === 'getChatAdministrators') return [];
    if (method === 'getChatMember') return { status: member ? 'member' : 'left' };
    return method === 'sendMessage' ? { message_id: 50, chat: { id: -1001 } } : true;
  };
  const chat = { id: -1001, username: 'SellzenAi', type: 'supergroup' };
  await handleTelegramGroupUpdate(db4, api4, { callback_query: { id: 's1', data: RACE_START, from: { id: 31, first_name: 'Ali' }, message: { message_id: 1, chat } } });
  assert.equal(activeRace(db4, '@sellzenai'), undefined, 'obunasiz a’zo o‘yin boshlay olmaydi');
  assert.match(String(c4.find((c) => c.method === 'answerCallbackQuery')!.body.text), /obuna/);
  const prompt = c4.find((c) => c.method === 'sendMessage')!;
  assert.match(String(prompt.body.text), /o‘yin o‘ynash uchun @sellzen_ai/i);
  assert.equal(prompt.body.reply_markup.inline_keyboard.some((row: any[]) => row.some((b) => /Tekshirish/.test(b.text))), true, 'obuna tugmasi yuboriladi');
  // Obuna bo'lgach o'ynay oladi (kesh: yangi foydalanuvchi)
  member = true; c4.length = 0;
  await handleTelegramGroupUpdate(db4, api4, { callback_query: { id: 's2', data: RACE_START, from: { id: 32, first_name: 'Vali' }, message: { message_id: 1, chat } } });
  const game = activeRace(db4, '@sellzenai');
  assert.ok(game, 'obunachi o‘yinni boshlaydi');
  // Obunasiz a'zo javob bera olmaydi
  member = false; c4.length = 0;
  await handleTelegramGroupUpdate(db4, api4, { callback_query: { id: 's3', data: `wr:${game!.id}:0:0`, from: { id: 33, first_name: 'G' }, message: { message_id: game!.message_id, chat } } });
  assert.equal(Number((db4.prepare('SELECT COUNT(*) AS n FROM telegram_group_race_answers').get() as { n: number }).n), 0, 'obunasiz javob yozilmaydi');
  assert.match(String(c4.find((c) => c.method === 'answerCallbackQuery')!.body.text), /obuna/);
}
// Kanal o'yinlari: o'yinlar posti, o'yin postning o'zida, faqat obunachilar, oxirida «Do'stlarga yuborish»
{
  const db5 = createDb(':memory:');
  ensureTelegramGroupTables(db5);
  updateTelegramGroup(db5, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, requireSubscription: false });
  const c5: { method: string; body: Record<string, any> }[] = [];
  const members5 = new Set([41, 42, 43, 44]);
  const api5 = async (method: string, body: Record<string, any>) => {
    c5.push({ method, body });
    if (method === 'getChatAdministrators') return [];
    if (method === 'getChatMember') return { status: members5.has(Number(body.user_id)) ? 'member' : 'left' };
    return method === 'sendMessage' ? { message_id: 700, chat: { id: -1002 } } : true;
  };
  const post = await postChannelGames(db5, api5);
  assert.equal(post.channelRef, '@sellzen_ai'); assert.equal(post.messageId, 700);
  assert.equal(c5[0]!.body.chat_id, '@sellzen_ai');
  assert.ok(c5[0]!.body.reply_markup.inline_keyboard.flat().some((b: any) => b.callback_data === RACE_START), 'barcha o‘yin tugmalari');
  const chat = { id: -1002, username: 'Sellzen_AI', type: 'channel' };
  const press = (id: string, from: number, data: string, message_id = 700) => handleTelegramGroupUpdate(db5, api5, { callback_query: { id, data, from: { id: from, first_name: `U${from}` }, message: { message_id, chat } } });
  const lastAck = () => String([...c5].reverse().find((c) => c.method === 'answerCallbackQuery')!.body.text);
  // Obunasiz kishi boshlay olmaydi
  await press('k0', 99, RACE_START);
  assert.match(lastAck(), /obuna bo‘ling/);
  assert.equal(activeRace(db5, 'ch:@sellzen_ai'), undefined);
  // Obunachi boshlaydi: yangi xabar emas, o'sha post tahrirlanadi
  c5.length = 0;
  await press('k1', 41, RACE_START);
  const game = activeRace(db5, 'ch:@sellzen_ai');
  assert.ok(game, 'kanalda o‘yin boshlandi');
  assert.equal(Number(game!.message_id), 700);
  assert.equal(c5.some((c) => c.method === 'sendMessage'), false, 'kanalga yangi post yozilmaydi');
  assert.match(String(c5.find((c) => c.method === 'editMessageText')!.body.text), /1\/8/);
  // Javoblar: uch kishi topsa keyingi savol; obunasiz javob yozilmaydi
  const row = db5.prepare('SELECT * FROM telegram_group_races WHERE id=?').get(game!.id) as any;
  const correct = row.qs ? JSON.parse(row.qs)[0].correct : buildChoice(Number(row.seed), 'en', ['A1', 'A2'], Number(row.words)).key[0]!.correct;
  {
    await press('a0', 99, `wr:${game!.id}:0:${correct}`);
    assert.match(lastAck(), /obuna/);
    for (const u of [41, 42, 43]) await press(`a${u}`, u, `wr:${game!.id}:0:${correct}`);
    assert.equal(activeRace(db5, 'ch:@sellzen_ai')!.idx, 1, '3 kishi topdi — keyingi savol');
  }
  // Ikkinchi o'yin shu vaqtda boshlanmaydi; tugagach oddiy a'zo 3 daqiqa kutadi
  await press('k2', 44, RACE_START);
  assert.match(lastAck(), /kanaldagi/);
  const t = Date.now();
  await raceTick(db5, api5, t + 10 * 60_000); // qotib qolgan raundlar yopiladi
  for (let i = 0; i < 10 && activeRace(db5, 'ch:@sellzen_ai'); i++) await raceTick(db5, api5, t + (11 + i) * 60_000);
  assert.equal(activeRace(db5, 'ch:@sellzen_ai'), undefined, 'o‘yin tugadi');
  const fin = [...c5].reverse().find((c) => c.method === 'editMessageText')!.body;
  assert.match(String(fin.text), /tugadi/);
  const kb = fin.reply_markup.inline_keyboard.flat();
  assert.ok(kb.some((b: any) => /Yana o‘ynash/.test(b.text)));
  assert.ok(kb.some((b: any) => /Do‘stlarga yuborish/.test(b.text) && /t\.me%2Fsellzen_ai%2F700/.test(b.url)), 'kanalda taklif o‘rniga ulashish tugmasi');
  assert.equal(kb.some((b: any) => b.callback_data === 'ginv:'), false);
}
// Kanalda natija yozilmay qolsa (Telegram «Too Many Requests»), o'yin qotib qolmaydi: natija keyinroq qayta yoziladi
{
  const d6 = createDb(':memory:');
  ensureTelegramGroupTables(d6);
  const c6: { method: string; body: Record<string, any> }[] = [];
  let limit = '';
  const api6 = async (method: string, body: Record<string, any>) => {
    c6.push({ method, body });
    if (method === 'editMessageText' && limit && /tugadi/.test(String(body.text))) throw new Error(limit);
    return true;
  };
  const t0 = Date.UTC(2026, 11, 19, 5, 0);
  const g = await startRace(d6, api6, 'ch:@sellzen_ai', '@sellzen_ai', true, t0, 'tr', { editMessageId: 900 });
  limit = 'Telegram editMessageText: Too Many Requests: retry after 60';
  let t = t0;
  for (let i = 0; i < RACE_WORDS + 2 && activeRace(d6, 'ch:@sellzen_ai'); i++) { t += ROUND_MS + 1; await raceTick(d6, api6, t); }
  assert.equal(activeRace(d6, 'ch:@sellzen_ai'), undefined, 'o‘yin yopildi');
  const pending = () => Number((d6.prepare('SELECT final_pending FROM telegram_group_races WHERE id=?').get(g.id) as any).final_pending);
  assert.equal(pending(), 1, 'natija yozilmadi — kutilmoqda');
  c6.length = 0;
  await raceTick(d6, api6, t + 5_000);
  assert.equal(c6.length, 0, 'Telegram aytgan vaqtgacha qayta urinilmaydi');
  limit = '';
  await raceTick(d6, api6, t + 61_000);
  assert.equal(pending(), 0, 'natija yozildi');
  assert.match(String(c6.find((c) => c.method === 'editMessageText')!.body.text), /tugadi/);
  // Admin postni o'chirib yuborgan bo'lsa: qayta urinish to'xtaydi
  const g2 = await startRace(d6, api6, 'ch:@sellzen_ai', '@sellzen_ai', true, t + 120_000, 'tr', { editMessageId: 901 });
  limit = 'Telegram editMessageText: Bad Request: message to edit not found';
  t += 120_000;
  for (let i = 0; i < RACE_WORDS + 2 && activeRace(d6, 'ch:@sellzen_ai'); i++) { t += ROUND_MS + 1; await raceTick(d6, api6, t); }
  assert.equal(Number((d6.prepare('SELECT final_pending FROM telegram_group_races WHERE id=?').get(g2.id) as any).final_pending), 0);
}
console.log('groupRace: OK');
