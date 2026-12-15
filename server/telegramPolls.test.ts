import assert from 'node:assert/strict';
import { createDb } from './db';
import { closeDuePolls, closePoll, createPoll, deletePoll, duplicatePoll, ensureTelegramPollTables, handlePollUpdate, listPolls, pollVoters, postPoll, updatePoll } from './telegramPolls';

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
console.log('telegramPolls.test: OK');
