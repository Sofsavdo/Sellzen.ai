import assert from 'node:assert/strict';
import { createDb } from './db';
import { BLANKS, EMOJIS } from './games/groupBanks';
import { KIND_INFO, RACE_KINDS, buildKind, type RaceKind } from './groupKinds';
import { RACE_MENU, RACE_WORDS, ROUND_MS, activeRace, answerRace, gameButtons, kindOfStart, raceAgainKeyboard, raceTick, startData, startRace } from './groupRace';
import { ensureTelegramGroupTables, groupMenuKeyboard, handleTelegramGroupUpdate, updateTelegramGroup } from './telegramGroups';

const NEW: Exclude<RaceKind, 'tr'>[] = ['scr', 'chain', 'blank', 'emoji'];

// ---- Savollar banki va savol yasash ----
assert.ok(BLANKS.length >= 60 && EMOJIS.length >= 60, 'banklar yetarli');
for (const b of BLANKS) { assert.ok(b.s.includes('___'), `bo‘sh joy yo‘q: ${b.s}`); assert.equal(b.w.length, 3); assert.ok(!b.w.includes(b.a), `javob noto‘g‘ri variantda: ${b.a}`); }
for (const kind of NEW) {
  for (let seed = 1; seed <= 40; seed++) {
    const qs = buildKind(kind, seed * 7919, RACE_WORDS);
    assert.equal(qs.length, RACE_WORDS, `${kind}: ${RACE_WORDS} ta savol`);
    assert.equal(new Set(qs.map((q) => q.key)).size, qs.length, `${kind}: savollar takrorlanmaydi`);
    for (const q of qs) {
      assert.equal(q.options.length, 4, `${kind}: 4 variant`);
      assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, 4, `${kind}: variantlar har xil — ${q.options}`);
      assert.ok(q.correct >= 0 && q.correct < 4);
      assert.ok(q.line.length > 0 && q.reveal.length > 0);
    }
  }
  // bir xil urug' — bir xil savollar; oldingi o'yin kalitlari qaytmaydi
  assert.deepEqual(buildKind(kind, 42, RACE_WORDS), buildKind(kind, 42, RACE_WORDS));
  const first = buildKind(kind, 42, RACE_WORDS);
  const next = buildKind(kind, 43, RACE_WORDS, new Set(first.map((q) => q.key)));
  assert.equal(next.filter((q) => first.some((f) => f.key === q.key)).length, 0, `${kind}: yaqinda chiqqanlar qaytmaydi`);
}
// aralash harflar: javob so'zining harflari aralashtirilgan, so'zning o'zi emas
for (const q of buildKind('scr', 5, RACE_WORDS)) {
  const ans = q.options[q.correct]!.toLowerCase();
  const shown = (q.line.match(/[A-Z](?: [A-Z])+/)?.[0] ?? '').replace(/ /g, '').toLowerCase();
  assert.equal([...shown].sort().join(''), [...ans].sort().join(''), `harflar mos: ${q.line}`);
  assert.notEqual(shown, ans, 'aralashtirilgan');
}

// ---- Start tugmalari ----
assert.equal(startData('tr'), 'wrs:');
for (const k of RACE_KINDS) assert.equal(kindOfStart(startData(k)), k);
assert.equal(kindOfStart('wrs:nope'), null);
const menu = groupMenuKeyboard().inline_keyboard.flat().map((b) => b.callback_data);
for (const k of RACE_KINDS) assert.ok(menu.includes(startData(k)), `menyuda ${k}`);
assert.equal(gameButtons('scr').flat().some((b) => b.callback_data === startData('scr')), false);
const again = raceAgainKeyboard('emoji').inline_keyboard;
assert.equal(again.flat().length, 3, 'oxirida uch tugma: yana, boshqa, do‘st chaqirish');
assert.equal(again[0]![0]!.callback_data, startData('emoji'), '«Yana o‘ynash» o‘sha o‘yin');
assert.equal(again[0]![1]!.callback_data, RACE_MENU, '«Boshqa o‘yin»');
assert.equal(again[1]![0]!.callback_data, 'ginv:', '«Do‘stni chaqirish» guruh menyusidagi taklif tugmasi bilan bir xil');

// ---- Har bir yangi o'yin: boshlanadi, ball beradi, tugaydi ----
for (const kind of NEW) {
  const db = createDb(':memory:');
  ensureTelegramGroupTables(db);
  updateTelegramGroup(db, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, requireSubscription: false });
  const calls: { method: string; body: Record<string, any> }[] = [];
  const api = async (method: string, body: Record<string, any>) => { calls.push({ method, body }); if (method === 'getChatAdministrators') return []; return method === 'sendMessage' ? { message_id: 70, chat: { id: -1001 } } : true; };
  const chat = { id: -1001, username: 'SellzenAi', type: 'supergroup' };
  await handleTelegramGroupUpdate(db, api, { callback_query: { id: 'g1', data: startData(kind), from: { id: 5, first_name: 'Ali' }, message: { message_id: 1, chat } } });
  const row = activeRace(db, '@sellzenai')!;
  assert.ok(row, `${kind}: guruh tugmasi o‘yinni boshlaydi`);
  assert.equal(row.kind, kind);
  const sent = calls.find((c) => c.method === 'sendMessage')!;
  assert.ok(String(sent.body.text).includes(KIND_INFO[kind].title), `${kind}: sarlavha`);
  assert.equal(sent.body.reply_markup.inline_keyboard.length, 4);
  const qs = JSON.parse(String(row.qs));
  const press = (user: number, idx: number, choice: number) => ({ id: `cb${user}`, data: `wr:${row.id}:${idx}:${choice}`, from: { id: user, first_name: `U${user}` }, message: { message_id: row.message_id, chat } });
  const yes = async () => true;
  assert.match((await answerRace(db, api, press(1, 0, (qs[0].correct + 1) % 4), yes, Date.now())).text, /Noto‘g‘ri/);
  assert.match((await answerRace(db, api, press(2, 0, qs[0].correct), yes, Date.now())).text, /\+3/);
  // boshqa o'yin ketayotganda yangisi boshlanmaydi
  await assert.rejects(startRace(db, api, '@sellzenai', -1001, true, Date.now(), 'tr'), /ketyapti/);
  let now = Date.now();
  for (let i = 0; i < Number(row.words); i++) { now += ROUND_MS + 1; await raceTick(db, api, now); }
  assert.equal(activeRace(db, '@sellzenai'), undefined, `${kind}: tugadi`);
  const fin = calls.filter((c) => c.method === 'editMessageText').at(-1)!;
  assert.match(String(fin.body.text), /tugadi/);
  assert.match(String(fin.body.text), /U2 — 3 ball/);
  assert.equal(fin.body.reply_markup.inline_keyboard[0][0].callback_data, startData(kind));
}

// ---- «Boshqa o'yin» shu xabarda ro'yxat ochadi; yangi o'yin eski o'yin xabarini o'chiradi ----
{
  const db = createDb(':memory:');
  ensureTelegramGroupTables(db);
  updateTelegramGroup(db, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, requireSubscription: false });
  const calls: { method: string; body: Record<string, any> }[] = [];
  let mid = 200;
  const api = async (method: string, body: Record<string, any>) => { calls.push({ method, body }); if (method === 'getChatAdministrators') return []; return method === 'sendMessage' ? { message_id: ++mid, chat: { id: -1001 } } : true; };
  const chat = { id: -1001, username: 'SellzenAi', type: 'supergroup' };
  const t = Date.now();
  await startRace(db, api, '@sellzenai', -1001, true, t, 'scr');
  const first = activeRace(db, '@sellzenai')!;
  let now = t;
  for (let i = 0; i < Number(first.words); i++) { now += ROUND_MS + 1; await raceTick(db, api, now); }
  calls.length = 0;
  await handleTelegramGroupUpdate(db, api, { callback_query: { id: 'm1', data: RACE_MENU, from: { id: 7, first_name: 'Ali' }, message: { message_id: first.message_id, chat } } });
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 0, 'yangi xabar yozilmaydi');
  const edit = calls.find((c) => c.method === 'editMessageReplyMarkup')!;
  assert.equal(edit.body.message_id, first.message_id, 'o‘sha xabar tahrirlanadi');
  const listed = edit.body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
  for (const k of RACE_KINDS) assert.ok(listed.includes(startData(k)), `ro‘yxatda ${k}`);
  // ro'yxatdan boshqa o'yin tanlanadi: yangi o'yin xabari chiqadi, eski natija xabari o'chadi
  calls.length = 0;
  await startRace(db, api, '@sellzenai', -1001, true, now + 1000, 'emoji');
  const del = calls.filter((c) => c.method === 'deleteMessage').map((c) => c.body.message_id);
  assert.deepEqual(del, [first.message_id], 'eski o‘yin xabari o‘chirildi');
  calls.length = 0;
  await startRace(db, api, '@sellzenai', -1001, true, now + 4 * ROUND_MS, 'chain');
  assert.equal(calls.filter((c) => c.method === 'deleteMessage').length, 1, 'faqat oldingi o‘yin o‘chadi, bir marta');
}
console.log('groupKinds.test: OK');
