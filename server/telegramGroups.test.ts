import assert from 'node:assert/strict';
import { createDb } from './db';
import { ensureTelegramGroupTables, handleTelegramGroupUpdate, liftLegacyMutes, sweepTempMessages, updateTelegramGroup } from './telegramGroups';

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
assert.ok(!calls.some((x) => x.method === 'restrictChatMember'), 'kirgan a’zo yozishdan cheklanmaydi');

const chat2 = { id: -1001234567891, username: 'SellzenAi', type: 'supergroup' }; // alohida admin keshi bilan
// --- Obunasiz a'zo: xabari o'chadi, eslatma faqat unga; yetib bormasa — guruhda 20 soniyalik xabar ---
let channelStatus = 'left'; let ephemeralFails = false; let nextId = 500;
const calls2: { method: string; body: Record<string, unknown> }[] = [];
const api2 = async (method: string, body: Record<string, unknown>) => {
  calls2.push({ method, body });
  if (method === 'getChatMember') return body.chat_id === '@sellzen_ai' ? { status: channelStatus } : { status: 'restricted', can_send_messages: false, until_date: 0 };
  if (method === 'getChatAdministrators') return [{ user: { id: 1 } }];
  if (method === 'getChat') return { permissions: { can_send_messages: true, can_send_photos: true, can_add_web_page_previews: false } };
  if (method === 'sendMessage' && body.ephemeral_message_parameters && ephemeralFails) throw new Error('Bad Request: USER_NOT_PARTICIPANT');
  if (method === 'sendMessage') return { message_id: nextId++ };
  return true;
};
const u1 = { id: 501, first_name: 'Ali<b>' };
await handleTelegramGroupUpdate(db, api2, { message: { message_id: 10, chat: chat2, from: u1, text: 'salom' } });
assert.ok(calls2.some((x) => x.method === 'deleteMessage' && x.body.message_id === 10), 'obunasiz xabar o‘chadi');
const eph = calls2.find((x) => x.method === 'sendMessage');
assert.deepEqual(eph?.body.ephemeral_message_parameters, { receiver_user_id: 501 }, 'eslatma faqat o‘sha odamga');
assert.ok(JSON.stringify(eph?.body.reply_markup).includes('gsub:'), 'Tekshirish tugmasi bor');
assert.ok(!calls2.some((x) => x.method === 'restrictChatMember'), 'yozishdan cheklanmaydi');

calls2.length = 0;
await handleTelegramGroupUpdate(db, api2, { message: { message_id: 11, chat: chat2, from: u1, text: 'yana' } });
assert.equal(calls2.filter((x) => x.method === 'sendMessage').length, 0, 'bir daqiqada ikkinchi eslatma yo‘q (guruh to‘lmaydi)');

calls2.length = 0; ephemeralFails = true;
const u2 = { id: 502, first_name: 'Vali' };
await handleTelegramGroupUpdate(db, api2, { message: { message_id: 12, chat: chat2, from: u2, text: 'salom' } });
const sends = calls2.filter((x) => x.method === 'sendMessage');
assert.equal(sends.length, 2, 'shaxsiy xabar yetmasa — oddiy xabar');
assert.ok(String(sends[1]!.body.text).startsWith('<a href="tg://user?id=502">Vali</a>'), 'ismi bilan murojaat');
assert.ok(db.prepare('SELECT 1 FROM telegram_group_temp_messages WHERE message_id=?').get(sends[1]!.body && 501), 'o‘chirish navbatiga yozildi');
calls2.length = 0;
assert.equal(await sweepTempMessages(db, api2, Date.now() + 25_000), 1);
assert.ok(calls2.some((x) => x.method === 'deleteMessage' && x.body.message_id === 501), '20 soniyadan keyin o‘chadi');

// Admin xabariga tegilmaydi
calls2.length = 0;
assert.equal(await handleTelegramGroupUpdate(db, api2, { message: { message_id: 13, chat: chat2, from: { id: 1 }, text: 'e’lon' } }), false);
assert.ok(!calls2.some((x) => x.method === 'deleteMessage'));

// Tekshirish: obuna bo'lgan bo'lsa cheklov olinadi (guruhning standart ruxsatlari bilan)
channelStatus = 'member'; calls2.length = 0;
await handleTelegramGroupUpdate(db, api2, { callback_query: { id: 'q1', from: { id: 502 }, data: `gsub:${chat2.id}`, message: { message_id: 501, chat: chat2, from: { id: 9, is_bot: true } } } });
const r = calls2.find((x) => x.method === 'restrictChatMember');
assert.deepEqual(r?.body.permissions, { can_send_messages: true, can_send_photos: true, can_add_web_page_previews: false }, 'guruh sozlamasidan ortiq huquq berilmaydi');
assert.ok(calls2.some((x) => x.method === 'answerCallbackQuery' && /tasdiqlandi/.test(String(x.body.text))));
assert.ok(calls2.some((x) => x.method === 'deleteMessage' && x.body.message_id === 501), 'vaqtinchalik eslatma darhol o‘chadi');

// Eski versiya qo'ygan cheklovlar bir marta olinadi (faqat kanalga obuna bo'lmaganlar — obunali cheklanganni admin qo'lda cheklagan bo'lishi mumkin)
calls2.length = 0; channelStatus = 'left';
const lifted = await liftLegacyMutes(db, api2, Date.now(), 0);
assert.ok(lifted >= 1);
assert.equal(await liftLegacyMutes(db, api2, Date.now(), 0), 0, 'faqat bir marta');

console.log('telegramGroups.test: OK');
