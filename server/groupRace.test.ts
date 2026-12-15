import assert from 'node:assert/strict';
import { createDb } from './db';
import { buildChoice } from './games/pools';
import { RACE_GAP_MS, RACE_START, RACE_WORDS, ROUND_MS, activeRace, answerRace, raceTick, startRace, weeklyRaceTop } from './groupRace';
import { ensureTelegramGroupTables, groupMenuKeyboard, handleTelegramGroupUpdate, updateTelegramGroup } from './telegramGroups';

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
console.log('groupRace: OK');
