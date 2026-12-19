import assert from 'node:assert/strict';
import { createDb } from './db';
import { closeDuePolls, closePoll, createPoll, deletePoll, duplicatePoll, ensureTelegramPollTables, handlePollUpdate, listPolls, pollVoters, audienceSchedule, postPoll, postScheduledPolls, seedAudiencePolls, updatePoll } from './telegramPolls';

const db = createDb(':memory:');
ensureTelegramPollTables(db);
const chat = '@sellzenai';
const calls: { method: string; body: Record<string, unknown> }[] = [];
let failSend = false;
const api = async (method: string, body: Record<string, unknown>) => {
  calls.push({ method, body });
  if (method === 'sendPoll') { if (failSend) throw new Error('Bad Request: not enough rights'); return { message_id: 70, chat: { id: -100555 }, poll: { id: 'tgpoll1' } }; }
  if (method === 'stopPoll') return { id: 'tgpoll1', options: [{ text: 'A', voter_count: 3 }, { text: 'B', voter_count: 1 }, { text: 'C', voter_count: 0 }], total_voter_count: 4, is_closed: true };
  return {};
};

assert.throws(() => createPoll(db, chat, { question: 'Savol?', options: ['Faqat bitta'] }), /2–10/);
assert.throws(() => createPoll(db, chat, { question: 'Savol?', options: ['A', 'a'] }), /takrorlanmasin/);
const p = createPoll(db, chat, { question: '  Qaysi   mavzu? ', options: ['Grammatika', ' Speaking ', ''], anonymous: false, multiple: true, closeHours: 2 }, 1000);
assert.equal(p.question, 'Qaysi mavzu?'); assert.deepEqual(p.options, ['Grammatika', 'Speaking']); assert.equal(p.status, 'draft');

const edited = updatePoll(db, p.id, { question: 'Qaysi mavzu kerak?', options: ['Grammatika', 'Speaking', 'IELTS'] }, 2000);
assert.deepEqual(edited.options, ['Grammatika', 'Speaking', 'IELTS'], 'qoralama to‘liq tahrirlanadi');

// Yuborish xato bo'lsa qoralama bo'lib qoladi
failSend = true;
await assert.rejects(() => postPoll(db, api, p.id, 3000), /Guruhga yuborilmadi/);
assert.equal(listPolls(db, chat)[0]!.status, 'draft');
failSend = false;
const posted = await postPoll(db, api, p.id, 3000);
assert.equal(posted.status, 'open'); assert.equal(posted.closeAt, 3000 + 2 * 3_600_000);
const sp = calls.find((c) => c.method === 'sendPoll')!.body;
assert.equal(sp.chat_id, chat); assert.equal(sp.is_anonymous, false); assert.equal(sp.allows_multiple_answers, true);
await assert.rejects(() => postPoll(db, api, p.id), /allaqachon/, 'ikki marta yuborilmaydi');
assert.throws(() => updatePoll(db, p.id, { question: 'Boshqa savol' }), /ruxsat bermaydi/);
assert.equal(updatePoll(db, p.id, { closeHours: 5 }).closeAt, 3000 + 5 * 3_600_000, 'ochiq so‘rovnomada faqat yopish vaqti');
assert.throws(() => deletePoll(db, p.id), /Avval/);

// Natijalar Telegram yangilanishlaridan
assert.equal(handlePollUpdate(db, { poll: { id: 'tgpoll1', options: [{ voter_count: 2 }, { voter_count: 1 }, { voter_count: 0 }], total_voter_count: 3, is_closed: false } }), true);
assert.deepEqual(listPolls(db, chat)[0]!.votes, [2, 1, 0]);
assert.equal(handlePollUpdate(db, { poll_answer: { poll_id: 'tgpoll1', user: { id: 501 }, option_ids: [0, 2] } }), true);
assert.equal(handlePollUpdate(db, { poll_answer: { poll_id: 'tgpoll1', user: { id: 502 }, option_ids: [1] } }), true);
assert.equal(handlePollUpdate(db, { poll_answer: { poll_id: 'tgpoll1', user: { id: 502 }, option_ids: [] } }), true, 'ovozni qaytarib olish');
assert.deepEqual(pollVoters(db, p.id), [{ name: 'TG 501', options: [0, 2] }]);
assert.equal(handlePollUpdate(db, { poll: { id: 'boshqa', options: [] } }), false, 'begona so‘rovnoma');
assert.equal(handlePollUpdate(db, { message: { text: 'salom' } }), false);

// Vaqti o'tganda o'zi yopiladi
assert.equal(await closeDuePolls(db, api, 3000 + 4 * 3_600_000), 0);
assert.equal(await closeDuePolls(db, api, 3000 + 5 * 3_600_000), 1);
const closed = listPolls(db, chat)[0]!;
assert.equal(closed.status, 'closed'); assert.deepEqual(closed.votes, [3, 1, 0]); assert.equal(closed.totalVoters, 4);
await assert.rejects(() => closePoll(db, api, p.id), /Faqat ochiq/);

const copy = duplicatePoll(db, p.id, 9000);
assert.equal(copy.status, 'draft'); assert.equal(copy.question, 'Qaysi mavzu kerak?'); assert.notEqual(copy.id, p.id);
deletePoll(db, p.id);
assert.deepEqual(listPolls(db, chat).map((x) => x.id), [copy.id]);

// Kanalga yuborish: doim anonim, bog'langan kanalga ketadi, natija logga yoziladi
const ch = createPoll(db, chat, { target: 'channel', question: 'Yoshingiz?', options: ['A', 'B', 'C'], anonymous: false, closeHours: 12 }, 10_000);
assert.equal(ch.target, 'channel'); assert.equal(ch.anonymous, true, 'kanalda anonim');
await assert.rejects(() => postPoll(db, api, ch.id, 11_000), /Kanal sozlanmagan/);
assert.equal(listPolls(db, chat).find((x) => x.id === ch.id)!.status, 'draft');
calls.length = 0;
const chOpen = await postPoll(db, api, ch.id, 11_000, '@sellzen_ai');
assert.equal(chOpen.status, 'open'); assert.equal(chOpen.closeAt, 11_000 + 12 * 3_600_000);
assert.equal(calls[0]!.body.chat_id, '@sellzen_ai'); assert.equal(calls[0]!.body.is_anonymous, true);
assert.throws(() => updatePoll(db, ch.id, { target: 'group' }), /ruxsat bermaydi/, 'yuborilgandan keyin joyi o‘zgarmaydi');
const logs: string[] = []; const origLog = console.log; console.log = (...a: unknown[]) => { logs.push(a.map(String).join(' ')); };
try { assert.equal(await closeDuePolls(db, api, 11_000 + 12 * 3_600_000), 1); } finally { console.log = origLog; }
assert.equal(calls.at(-1)!.body.chat_id, '-100555', 'yuborilgan chatda yopiladi');
assert.ok(logs.some((l) => l.includes('[telegram-poll] natija') && l.includes('channel') && l.includes('Yoshingiz?') && l.includes('A = 3 (75%)')), logs.join('\n'));
assert.equal(duplicatePoll(db, ch.id).target, 'channel', 'nusxa joyini saqlaydi');

// Auditoriya qoralamalari: bir marta, savol tartibida, kanal + 12 soat
const T0 = Date.UTC(2026, 11, 18, 7, 20); // 12:20 Toshkent
const db2 = createDb(':memory:'); ensureTelegramPollTables(db2);
assert.equal(seedAudiencePolls(db2, chat, T0), 6);
const seeded = listPolls(db2, chat);
assert.equal(seeded.length, 6); assert.equal(seeded[0]!.question, 'Yoshingiz nechada?'); assert.equal(seeded[5]!.question, 'Kurs pulini odatda kim to‘laydi?');
assert.ok(seeded.every((x) => x.target === 'channel' && x.anonymous && x.closeHours === 12 && x.status === 'draft'));
assert.deepEqual(seeded.map((x) => x.scheduledAt), [0, 3, 6, 9].map((h) => T0 + 5 * 60_000 + h * 3_600_000).concat([Date.UTC(2026, 11, 19, 3), Date.UTC(2026, 11, 19, 6)]), 'har 3 soatda, tungilari 08:00 va 11:00 ga');
// Bot o'zi yuboradi: vaqti kelganda bittadan, eng eskisidan
calls.length = 0;
assert.equal(await postScheduledPolls(db2, api, '@sellzen_ai', T0 + 60_000), 0, 'vaqti kelmagan');
const quiet = console.log; console.log = () => {};
try {
  assert.equal(await postScheduledPolls(db2, api, '@sellzen_ai', T0 + 5 * 60_000), 1);
  assert.equal(await postScheduledPolls(db2, api, '@sellzen_ai', T0 + 5 * 60_000), 0, 'ikkinchisi hali erta');
} finally { console.log = quiet; }
assert.equal(calls.length, 1); assert.equal(calls[0]!.body.chat_id, '@sellzen_ai'); assert.equal(calls[0]!.body.question, 'Yoshingiz nechada?');
assert.equal(listPolls(db2, chat).find((x) => x.question === 'Yoshingiz nechada?')!.closeAt, T0 + 5 * 60_000 + 12 * 3_600_000);
failSend = true;
const warn = console.warn; console.warn = () => {};
try { assert.equal(await postScheduledPolls(db2, api, '@sellzen_ai', T0 + 5 * 60_000 + 3 * 3_600_000), 0); } finally { console.warn = warn; failSend = false; }
assert.equal(listPolls(db2, chat).find((x) => x.question === 'Qayerda yashaysiz?')!.status, 'draft', 'xato bo‘lsa keyin qayta uriniladi');
deletePoll(db2, seeded[5]!.id);
ensureTelegramPollTables(db2);
assert.equal(seedAudiencePolls(db2, chat, T0 + 1), 0, 'o‘chirilgani qaytib kelmaydi');
assert.equal(listPolls(db2, chat).length, 5);
assert.deepEqual(audienceSchedule(Date.UTC(2026, 11, 18, 19, 0), 2), [Date.UTC(2026, 11, 19, 3), Date.UTC(2026, 11, 19, 6)], 'kechasi yoqilsa ertalabdan boshlanadi');
// Shu chatda bitta so'rovnoma: yangisi chiqqach eskisi yopiladi (natija saqlanadi) va xabari o'chiriladi
{
  const d3 = createDb(':memory:');
  ensureTelegramPollTables(d3);
  const c3: { method: string; body: Record<string, unknown> }[] = [];
  let m = 500;
  const api3 = async (method: string, body: Record<string, unknown>) => {
    c3.push({ method, body });
    if (method === 'sendPoll') { m++; return { message_id: m, chat: { id: -100777 }, poll: { id: `tg${m}` } }; }
    if (method === 'stopPoll') return { options: [{ voter_count: 2 }, { voter_count: 1 }], total_voter_count: 3 };
    return true;
  };
  const a = createPoll(d3, chat, { question: 'Birinchi?', options: ['Ha', 'Yo‘q'] }, 1);
  const b = createPoll(d3, chat, { question: 'Ikkinchi?', options: ['Ha', 'Yo‘q'] }, 2);
  await postPoll(d3, api3, a.id, 10);
  assert.equal(c3.some((c) => c.method === 'deleteMessage'), false, 'birinchisida o‘chiradigan narsa yo‘q');
  await postPoll(d3, api3, b.id, 20);
  assert.ok(c3.some((c) => c.method === 'stopPoll' && c.body.message_id === 501), 'eskisi avval yopildi');
  assert.ok(c3.some((c) => c.method === 'deleteMessage' && c.body.message_id === 501), 'eskisi o‘chirildi');
  const old = listPolls(d3, chat).find((x) => x.id === a.id)!;
  assert.equal(old.status, 'closed'); assert.deepEqual(old.votes, [2, 1], 'natija saqlandi');
  assert.equal(listPolls(d3, chat).find((x) => x.id === b.id)!.status, 'open');
}
console.log('telegramPolls.test: OK');
