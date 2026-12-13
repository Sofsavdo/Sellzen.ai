import assert from 'node:assert/strict';
import { createDb } from './db';
import { ensureTelegramGroupTables, handleTelegramGroupUpdate, updateTelegramGroup } from './telegramGroups';

const db = createDb(':memory:');
ensureTelegramGroupTables(db);
updateTelegramGroup(db, {
  chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, deleteService: true,
  requireSubscription: true, blockLinks: true, blockedWords: ['banned term'], rewardEnabled: true,
  holdDays: 7, tiers: [{ members: 10, days: 30 }],
});
const calls: { method: string; body: Record<string, unknown> }[] = [];
const api = async (method: string, body: Record<string, unknown>) => { calls.push({ method, body }); return { status: 'member' }; };
const chat = { id: -1001234567890, username: 'SellzenAi', type: 'supergroup' };
const base = { message_id: 4, chat, from: { id: 42 }, text: '' };

assert.equal(await handleTelegramGroupUpdate(db, api, { message: { ...base, text: 'Oddiy salom' } }), false, 'oddiy xabarni bot o‘chirmaydi');

calls.length = 0;
assert.equal(await handleTelegramGroupUpdate(db, api, { message: { ...base, text: 'Bu banned term edi' } }), true);
assert.equal(calls[0]?.method, 'deleteMessage', 'bloklangan so‘zli xabar o‘chiriladi');
assert.equal(calls.some((x) => x.method === 'sendMessage'), true, 'muallifga maxfiy izoh yuboriladi');

calls.length = 0;
assert.equal(await handleTelegramGroupUpdate(db, api, { message: { ...base, text: 'bosing', entities: [{ type: 'text_link', offset: 0, length: 5, url: 'https://evil.example' }] } }), true);
assert.equal(calls[0]?.method, 'deleteMessage', 'matnda ko‘rinmaydigan link ham aniqlanadi');

calls.length = 0;
assert.equal(await handleTelegramGroupUpdate(db, api, { edited_message: { ...base, text: 't.me/taqiqlangan' } }), true);
assert.equal(calls[0]?.method, 'deleteMessage', 'tahrirlangan xabar ham filtrlanadi');

calls.length = 0;
assert.equal(await handleTelegramGroupUpdate(db, api, { message: { ...base, new_chat_members: [{ id: 99 }] } }), true);
assert.equal(calls[0]?.method, 'deleteMessage', 'kirish xizmati xabari o‘chiriladi');

calls.length = 0;
const joinedAt = Date.now();
assert.equal(await handleTelegramGroupUpdate(db, api, { chat_member: { chat, from: { id: 1 }, old_chat_member: { status: 'left' }, new_chat_member: { status: 'member', user: { id: 77, is_bot: false } }, date: Math.floor(joinedAt / 1000) } }), true);
assert.ok(db.prepare('SELECT 1 FROM telegram_group_members WHERE chat_ref=? AND user_tg_id=? AND left_at IS NULL').get('@sellzenai', 77), 'kirgan a’zo qayd qilinadi');
assert.ok(calls.some((x) => x.method === 'restrictChatMember'), 'kirgan a’zoga obuna sharti qo‘llanadi');

console.log('telegramGroups.test: OK');
