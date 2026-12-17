import assert from 'node:assert/strict';
import { createDb } from './db';
import { announceWinnersTick, buildWinnersPost, postGroupMenu, startGroupQuiz, ensureTelegramGroupTables, handleTelegramGroupUpdate, publishWinners, liftLegacyMutes, reconcileTelegramGroupRewards, sweepTempMessages, topInviters, updateTelegramGroup } from './telegramGroups';
import { ensurePassTable, ensurePromoDiscount } from './passes';
import { ensureXpTables } from './xp';
import { packLeft } from './packs';
import { activeDiscount } from './promo';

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

// Referal mukofotlari: Starter kunlari + AI ustoz daqiqalari + faqat Premium'ga chegirma, tabrik faqat o'ziga
{
  ensurePassTable(db); ensurePromoDiscount(db); ensureXpTables(db);
  assert.throws(() => updateTelegramGroup(db, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', tiers: [{ members: 3 }] }), /kamida bitta sovg/);
  updateTelegramGroup(db, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', rewardEnabled: true, holdDays: 7, discountDays: 5,
    tiers: [{ members: 2, days: 0, voiceMin: 30 }, { members: 3, days: 7, voiceMin: 0, discountPct: 20 }, { members: 5, days: 30 }] });
  const now = Date.now(), old = now - 10 * 86_400_000;
  const mk = (tg: number, nick: string) => Number(db.prepare('INSERT INTO players (token, nickname, tg_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(`t${tg}`, nick, tg, now, now).lastInsertRowid);
  const host = mk(9001, 'Host');
  for (const [i, tg] of [9101, 9102, 9103].entries()) {
    const pid = mk(tg, `F${i}`);
    db.prepare("INSERT INTO xp_events VALUES (?, ?, 'lesson', 5, 5, ?)").run(pid, `e${tg}`, now);
    db.prepare('INSERT OR REPLACE INTO telegram_group_members(chat_ref,user_tg_id,joined_at,left_at,inviter_tg_id) VALUES(?,?,?,NULL,?)').run('@sellzenai', tg, old, 9001);
  }
  const sent: { method: string; body: Record<string, unknown> }[] = [];
  const apiR = async (method: string, body: Record<string, unknown>) => { sent.push({ method, body }); return { status: 'member' }; };
  const days = await reconcileTelegramGroupRewards(db, apiR, now);
  assert.equal(days, 7, '3 ta do‘st — 7 kun Starter');
  assert.equal(packLeft(db, host, 'voice'), 30 * 60, '2-pog‘ona daqiqalari ham beriladi');
  const d = activeDiscount(db, host, now);
  assert.equal(d?.percent, 20); assert.equal(d?.plan, 'all');
  assert.equal(activeDiscount(db, host, now, 'general'), null, 'chegirma Starter’ga ishlamaydi');
  assert.equal(activeDiscount(db, host, now, 'all')?.percent, 20, 'Premium’ga ishlaydi');
  assert.ok(Math.abs((d!.until - now) - 5 * 86_400_000) < 1000, 'muddat admin sozlagan 5 kun');
  const dm = sent.filter((x) => x.method === 'sendMessage');
  assert.equal(dm.length, 1);
  assert.notEqual(dm[0]!.body.chat_id, 9001, 'bot shaxsiy xabar yubormaydi');
  assert.equal((dm[0]!.body.ephemeral_message_parameters as { receiver_user_id: number }).receiver_user_id, 9001, 'guruhda faqat taklif qilganga ko‘rinadi');
  assert.match(String(dm[0]!.body.text), /Siz qo‘shgan 3 ta do‘st sanaldi/);
  assert.match(String(dm[0]!.body.text), /\+7 kun Starter, \+30 daqiqa AI ustoz, Premium tarifiga 20% chegirma/);
  assert.match(String(dm[0]!.body.text), /Yana 2 ta do‘st qo‘shsangiz — 30 kun Starter/);
  assert.match(String(dm[0]!.body.text), /Har 5 ta do‘st uchun yana \+1 daqiqa AI ustoz/);
  sent.length = 0;
  assert.equal(await reconcileTelegramGroupRewards(db, apiR, now), 0, 'qayta ishga tushganda takror bermaydi');
  assert.equal(packLeft(db, host, 'voice'), 30 * 60);
  assert.equal(sent.filter((x) => x.method === 'sendMessage').length, 0);
  const top = topInviters(db, '@sellzenai');
  assert.deepEqual(top[0], { tgId: 9001, name: 'Host', joined: 3, qualified: 3, rewardedAt: 3 });

  // /taklif guruhda: xabar o'chadi, natija faqat o'ziga (ephemeral)
  const c3: { method: string; body: Record<string, unknown> }[] = [];
  const api3 = async (method: string, body: Record<string, unknown>) => {
    c3.push({ method, body });
    if (method === 'getChatAdministrators') return [];
    if (method === 'createChatInviteLink') return { invite_link: 'https://t.me/+host' };
    return { status: 'member', message_id: 77 };
  };
  const chat3 = { id: -1001234567892, username: 'SellzenAi', type: 'supergroup' };
  assert.equal(await handleTelegramGroupUpdate(db, api3, { message: { message_id: 9, chat: chat3, from: { id: 9001, first_name: 'Host' }, text: '/taklif' } }, 'Sellzenbot'), true);
  assert.equal(c3[0]?.method, 'deleteMessage');
  const card = c3.find((x) => x.method === 'sendMessage');
  assert.ok(card?.body.ephemeral_message_parameters || card?.body.receiver_user_id || JSON.stringify(card?.body).includes('9001'), 'shaxsiy xabar');
  assert.match(String(card?.body.text), /3 ta, shartni bajarganlar: 3 ta/);
  assert.match(String(card?.body.text), /Keyingi sovg‘a 5 ta do‘stda/);
  assert.match(JSON.stringify(card?.body.reply_markup), /t\.me\/share\/url/);
  // G'oliblar e'loni: faqat ism va sovg'a, ovozsiz; yangi g'olib bo'lmasa hech narsa yozilmaydi
  const later = now + 60_000;
  const post = buildWinnersPost(db, '@sellzenai', later);
  assert.equal(post.winners, 2);
  assert.match(post.text, /Eng ko‘p do‘st chaqirganlar:\n1\. Host — 3 ta do‘st/);
  assert.match(post.text, /1\. Host — 3 ta do‘st: 7 kun Starter \+ Premium’ga 20% chegirma/);
  assert.doesNotMatch(post.text, /F0|F1|F2/, 'taklif qilinganlar nomi chiqmaydi');
  const c4: { method: string; body: Record<string, unknown> }[] = [];
  const api4 = async (method: string, body: Record<string, unknown>) => { c4.push({ method, body }); return { message_id: 501 }; };
  assert.deepEqual(await publishWinners(db, api4, '@sellzenai', 'manual:1', later), { posted: true, winners: 2 });
  assert.equal(c4[0]?.body.disable_notification, true);
  assert.deepEqual(await publishWinners(db, api4, '@sellzenai', 'manual:2', later + 1000), { posted: false, winners: 0 }, 'yangi g‘olib yo‘q — yozilmaydi');
  assert.equal(c4.length, 1);
  const local = new Date(later + 5 * 3_600_000);
  updateTelegramGroup(db, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', winnersEnabled: true, winnersWeekday: local.getUTCDay(), winnersHour: (local.getUTCHours() + 1) % 24 });
  assert.equal(await announceWinnersTick(db, api4, later), 0, 'boshqa soatda yubormaydi');
  assert.equal(c4.length, 1);
}

// --- Tugmalar: buyruqsiz ishlash, to'g'ridan-to'g'ri qo'shganlar ham sanaladi ---
{
  const dbm = createDb(':memory:');
  ensureTelegramGroupTables(dbm);
  updateTelegramGroup(dbm, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, requireSubscription: true, rewardEnabled: true, holdDays: 7, tiers: [{ members: 3, days: 7 }, { members: 10, days: 30 }] });
  const cm: { method: string; body: Record<string, unknown> }[] = [];
  let mid = 900;
  const apim = async (method: string, body: Record<string, unknown>) => {
    cm.push({ method, body });
    if (method === 'getChatAdministrators') return [];
    if (method === 'createChatInviteLink') return { invite_link: 'https://t.me/+adder' };
    if (method === 'sendMessage') return { message_id: mid++ };
    return { status: 'member' };
  };
  const chatm = { id: -1009990001112, username: 'SellzenAi', type: 'supergroup' };
  // A'zo 556 ni 555 guruhga o'zi qo'shdi → 555 ga sanaladi; obunali yangi a'zoga tugmali xush kelibsiz faqat o'ziga
  await handleTelegramGroupUpdate(dbm, apim, { chat_member: { chat: chatm, from: { id: 555 }, old_chat_member: { status: 'left' }, new_chat_member: { status: 'member', user: { id: 556, is_bot: false } } } }, 'Sellzenbot');
  assert.equal((dbm.prepare('SELECT inviter_tg_id FROM telegram_group_members WHERE user_tg_id=556').get() as any).inviter_tg_id, 555, 'qo‘shgan odamga sanaladi');
  const welcome = cm.find((x) => x.method === 'sendMessage' && (x.body.ephemeral_message_parameters as { receiver_user_id?: number })?.receiver_user_id === 556);
  assert.ok(welcome, 'xush kelibsiz faqat o‘ziga');
  assert.ok(cm.some((x) => x.method === 'sendMessage' && (x.body.ephemeral_message_parameters as { receiver_user_id?: number })?.receiver_user_id === 555), 'qo‘shgan odamga ham eslatma');
  assert.match(JSON.stringify(welcome?.body.reply_markup), /ginv:/);
  // O'zi kirdi (havolasiz) → hech kimga sanalmaydi
  await handleTelegramGroupUpdate(dbm, apim, { chat_member: { chat: chatm, from: { id: 557 }, old_chat_member: { status: 'left' }, new_chat_member: { status: 'member', user: { id: 557, is_bot: false } } } });
  assert.equal((dbm.prepare('SELECT inviter_tg_id FROM telegram_group_members WHERE user_tg_id=557').get() as any).inviter_tg_id, null);
  // Havola orqali kirgan: havola egasi ustun
  dbm.prepare('INSERT INTO telegram_group_invite_links(chat_ref,inviter_tg_id,invite_link,created_at) VALUES(?,?,?,?)').run('@sellzenai', 700, 'https://t.me/+own700', Date.now());
  await handleTelegramGroupUpdate(dbm, apim, { chat_member: { chat: chatm, from: { id: 558 }, invite_link: { invite_link: 'https://t.me/+own700' }, old_chat_member: { status: 'left' }, new_chat_member: { status: 'member', user: { id: 558, is_bot: false } } } });
  assert.equal((dbm.prepare('SELECT inviter_tg_id FROM telegram_group_members WHERE user_tg_id=558').get() as any).inviter_tg_id, 700);

  // «📊 Mening natijam»: oyna faqat bosgan odamga, guruhga hech narsa yozilmaydi
  cm.length = 0;
  assert.equal(await handleTelegramGroupUpdate(dbm, apim, { callback_query: { id: 'cb1', from: { id: 555 }, data: 'gst:', message: { message_id: 1, chat: chatm } } }), true);
  assert.equal(cm.length, 1); assert.equal(cm[0]!.method, 'answerCallbackQuery'); assert.equal(cm[0]!.body.show_alert, true);
  assert.match(String(cm[0]!.body.text), /Siz qo‘shgan do‘stlar: 1 ta/);
  assert.match(String(cm[0]!.body.text), /yana 3 ta \(3 ta do‘stda: 7 kun Starter\)/);
  assert.ok(String(cm[0]!.body.text).length <= 200);
  // «🎁 Do'stni taklif qilish»: havola faqat o'ziga ko'rinadigan xabarda
  cm.length = 0;
  assert.equal(await handleTelegramGroupUpdate(dbm, apim, { callback_query: { id: 'cb2', from: { id: 555, first_name: 'Ali' }, data: 'ginv:', message: { message_id: 1, chat: chatm } } }, 'Sellzenbot'), true);
  const inv = cm.find((x) => x.method === 'sendMessage');
  assert.ok(inv?.body.ephemeral_message_parameters); assert.match(String(inv?.body.text), /https:\/\/t\.me\/\+adder/);
  assert.equal(cm.at(-1)?.method, 'answerCallbackQuery');
  // Tugmali e'lon: yuboriladi, qadaladi; qayta yuborilsa eskisi o'chadi
  cm.length = 0;
  const r1 = await postGroupMenu(dbm, apim, '@sellzenai', true);
  assert.equal(r1.pinned, true);
  const menuMsg = cm.find((x) => x.method === 'sendMessage');
  assert.match(String(menuMsg?.body.text), /3 ta do‘st — 7 kun Starter/);
  assert.match(JSON.stringify(menuMsg?.body.reply_markup), /gst:/);
  assert.equal(menuMsg?.body.disable_notification, true);
  cm.length = 0;
  const r2 = await postGroupMenu(dbm, apim, '@sellzenai', false);
  assert.ok(cm.some((x) => x.method === 'deleteMessage' && x.body.message_id === r1.messageId), 'eski e’lon o‘chadi');
  assert.ok(!cm.some((x) => x.method === 'pinChatMessage'));
  assert.notEqual(r2.messageId, r1.messageId);
}

// --- Quiz: buyruqsiz boshlash, savollar navbat bilan, ketma-ket bosishdan himoya, «Keyingi savol» faqat admin ---
{
  const dbq = createDb(':memory:');
  ensureTelegramGroupTables(dbq);
  const qs = [{ prompt: 'Question one?', options: ['a', 'b'], answerIndex: 1, explanation: 'B' }, { prompt: 'Question two?', options: ['x', 'y', 'z'], answerIndex: 0, explanation: '' }];
  updateTelegramGroup(dbq, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', quizQuestions: qs });
  const cq: { method: string; body: Record<string, unknown> }[] = [];
  let qid = 300;
  const apiq = async (method: string, body: Record<string, unknown>) => {
    cq.push({ method, body });
    if (method === 'getChatAdministrators') return [{ user: { id: 1 } }];
    if (method === 'getChatMember') return { status: 'member' };
    if (method === 'sendMessage') return { message_id: qid++ };
    return true;
  };
  const t0 = Date.now();
  const first = await startGroupQuiz(dbq, apiq, undefined, t0);
  assert.equal(first.number, 1); assert.equal(first.total, 2);
  assert.match(String(cq[0]!.body.text), /Question one\?/);
  assert.match(JSON.stringify(cq[0]!.body.reply_markup), /qzn:/);
  await assert.rejects(startGroupQuiz(dbq, apiq, undefined, t0 + 30_000), /2 daqiqadan/);
  cq.length = 0;
  const second = await startGroupQuiz(dbq, apiq, undefined, t0 + 3 * 60_000);
  assert.equal(second.number, 2);
  assert.deepEqual(cq.filter((x) => x.method === 'deleteMessage').map((x) => x.body.message_id), [300], 'oldingi quiz xabari o‘chirildi');
  // javob: oxirgi quiz xabariga
  const chatq = { id: -1003330001112, username: 'SellzenAi', type: 'supergroup' };
  cq.length = 0;
  await handleTelegramGroupUpdate(dbq, apiq, { callback_query: { id: 'a1', from: { id: 50, first_name: 'Vali' }, data: `qz:${second.id}:0`, message: { message_id: 301, chat: chatq } } });
  assert.match(String(cq.find((x) => x.method === 'answerCallbackQuery')?.body.text), /To‘g‘ri/);
  // eski quiz yopilgan
  cq.length = 0;
  await handleTelegramGroupUpdate(dbq, apiq, { callback_query: { id: 'a2', from: { id: 51 }, data: `qz:${first.id}:1`, message: { message_id: 300, chat: chatq } } });
  assert.match(String(cq.find((x) => x.method === 'answerCallbackQuery')?.body.text), /yopilgan/);
  // «Keyingi savol»: oddiy a'zo bosa olmaydi
  cq.length = 0;
  await handleTelegramGroupUpdate(dbq, apiq, { callback_query: { id: 'n1', from: { id: 50 }, data: 'qzn:', message: { message_id: 301, chat: chatq } } });
  assert.ok(!cq.some((x) => x.method === 'sendMessage'));
  assert.match(String(cq.find((x) => x.method === 'answerCallbackQuery')?.body.text), /admini/);
}

// --- Yangi sanash: 24 soat qolsa yetarli; qayta kirgan, eski nofaol, belgisi yo'q a'zolar sanalmaydi; har 5 do'stga +1 daqiqa ---
{
  const dbb = createDb(':memory:');
  ensureTelegramGroupTables(dbb); ensurePassTable(dbb); ensurePromoDiscount(dbb); ensureXpTables(dbb);
  updateTelegramGroup(dbb, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, rewardEnabled: true, holdDays: 1, tiers: [{ members: 25, days: 30 }] });
  const now = Date.now(), H = 3_600_000;
  const host = Number(dbb.prepare('INSERT INTO players (token, nickname, tg_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('th', 'Host', 8001, now, now).lastInsertRowid);
  const add = (tg: number, joinedAgo: number, extra: { rejoin?: number; has_username?: number; user_name?: string } = {}) =>
    dbb.prepare('INSERT INTO telegram_group_members(chat_ref,user_tg_id,joined_at,left_at,inviter_tg_id,rejoin,has_username,user_name) VALUES(?,?,?,NULL,?,?,?,?)')
      .run('@sellzenai', tg, now - joinedAgo, 8001, extra.rejoin ?? 0, extra.has_username ?? 1, extra.user_name ?? `U${tg}`);
  for (let i = 0; i < 6; i++) add(8100 + i, 25 * H);
  add(8200, 25 * H, { rejoin: 1 });
  add(8201, 2 * H);
  add(8202, 25 * H, { has_username: 0 });
  add(8203, 25 * H, { user_name: 'Deleted Account' });
  dbb.prepare('INSERT INTO players (token, nickname, tg_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('to', 'Old', 8204, now - 60 * 86_400_000, now - 60 * 86_400_000);
  add(8204, 25 * H);
  add(8205, 10 * 86_400_000);
  const sb: { method: string; body: Record<string, unknown> }[] = [];
  const apiB = async (method: string, body: Record<string, unknown>) => { sb.push({ method, body }); return method === 'getUserProfilePhotos' ? { total_count: 0 } : { status: 'member' }; };
  await reconcileTelegramGroupRewards(dbb, apiB, now);
  const counted = (dbb.prepare('SELECT user_tg_id AS tg FROM telegram_group_members WHERE qualified_at IS NOT NULL ORDER BY tg').all() as { tg: number }[]).map((r) => r.tg);
  assert.deepEqual(counted, [8100, 8101, 8102, 8103, 8104, 8105], 'faqat 24 soat qolgan, haqiqiy yangi a’zolar');
  assert.equal(packLeft(dbb, host, 'voice'), 60, '5 ta do‘st uchun +1 daqiqa AI ustoz');
  const notes = sb.filter((x) => x.method === 'sendMessage');
  assert.equal(notes.length, 1);
  assert.equal((notes[0]!.body.ephemeral_message_parameters as { receiver_user_id: number }).receiver_user_id, 8001);
  assert.notEqual(notes[0]!.body.chat_id, 8001, 'shaxsiyga yozilmaydi');
  assert.match(String(notes[0]!.body.text), /6 ta do‘st sanaldi/);
  assert.match(String(notes[0]!.body.text), /\+1 daqiqa AI ustoz/);
  assert.match(String(notes[0]!.body.text), /Yana 19 ta do‘st qo‘shsangiz — 30 kun Starter/);
  // Takroran ishga tushganda bonus va eslatma qaytarilmaydi
  sb.length = 0;
  await reconcileTelegramGroupRewards(dbb, apiB, now + 60_000);
  assert.equal(packLeft(dbb, host, 'voice'), 60);
  assert.equal(sb.filter((x) => x.method === 'sendMessage').length, 0);
  // Profil rasmi bor bo'lsa, username'siz a'zo ham sanaladi
  const apiP = async (method: string, body: Record<string, unknown>) => { sb.push({ method, body }); return method === 'getUserProfilePhotos' ? { total_count: 2 } : { status: 'member' }; };
  await reconcileTelegramGroupRewards(dbb, apiP, now + 120_000);
  assert.ok(dbb.prepare('SELECT 1 FROM telegram_group_members WHERE user_tg_id=8202 AND qualified_at IS NOT NULL').get());
  assert.ok(!dbb.prepare('SELECT 1 FROM telegram_group_members WHERE user_tg_id IN (8200,8203,8204) AND qualified_at IS NOT NULL').get());
}

// --- Do'st qo'shilganda taklif qilganga darhol, guruh ichida faqat o'ziga eslatma ---
{
  const dbj = createDb(':memory:');
  ensureTelegramGroupTables(dbj);
  updateTelegramGroup(dbj, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, rewardEnabled: true, holdDays: 1, tiers: [{ members: 25, days: 30 }] });
  const cj: { method: string; body: Record<string, unknown> }[] = [];
  const apiJ = async (method: string, body: Record<string, unknown>) => { cj.push({ method, body }); return { status: 'member', message_id: 1 }; };
  const chatj = { id: -1001234567899, username: 'SellzenAi', type: 'supergroup' };
  const join = (adder: number, user: number, first: string) => handleTelegramGroupUpdate(dbj, apiJ, { chat_member: { chat: chatj, from: { id: adder, is_bot: false }, old_chat_member: { status: 'left' }, new_chat_member: { status: 'member', user: { id: user, is_bot: false, first_name: first } } } }, 'Sellzenbot');
  await join(7001, 7101, 'Ali');
  const toHost = cj.filter((x) => x.method === 'sendMessage' && (x.body.ephemeral_message_parameters as { receiver_user_id?: number })?.receiver_user_id === 7001);
  assert.equal(toHost.length, 1, 'qo‘shgan odamga darhol eslatma');
  assert.equal(toHost[0]!.body.chat_id, chatj.id, 'guruh ichida, shaxsiyda emas');
  assert.match(String(toHost[0]!.body.text), /Ali guruhga qo‘shildi\. U 24 soat guruhda qolsa, sizga sanaladi/);
  assert.match(String(toHost[0]!.body.text), /Hozir: 0 ta do‘st sanalgan, 1 tasi kutilmoqda/);
  assert.match(String(toHost[0]!.body.text), /Yana 25 ta do‘st qo‘shsangiz — 30 kun Starter/);
  // Chiqib qayta kirgan sanalmaydi va bu aytiladi
  await handleTelegramGroupUpdate(dbj, apiJ, { chat_member: { chat: chatj, from: { id: 7101 }, old_chat_member: { status: 'member' }, new_chat_member: { status: 'left', user: { id: 7101, is_bot: false } } } });
  cj.length = 0;
  await join(7001, 7101, 'Ali');
  const again = cj.find((x) => x.method === 'sendMessage' && (x.body.ephemeral_message_parameters as { receiver_user_id?: number })?.receiver_user_id === 7001);
  assert.match(String(again?.body.text), /Ali avval ham guruhda bo‘lgan, shuning uchun sanalmaydi/);
  assert.match(String(again?.body.text), /Hozir: 0 ta do‘st sanalgan, 0 tasi kutilmoqda/);
  // O'zi kirgan (taklifsiz) odam uchun hech kimga taklif eslatmasi chiqmaydi
  cj.length = 0;
  await join(7102, 7102, 'Vali');
  assert.ok(!cj.some((x) => x.method === 'sendMessage' && (x.body.ephemeral_message_parameters as { receiver_user_id?: number })?.receiver_user_id !== 7102));
}

// --- Taklif qilgan odam guruhda yo'q (havolani botdan/saytdan olgan): eslatma saqlanadi, guruhga kirganda yoki yozganda chiqadi ---
{
  const dbn = createDb(':memory:');
  ensureTelegramGroupTables(dbn);
  updateTelegramGroup(dbn, { chatRef: '@SellzenAi', channelRef: '@Sellzen_AI', enabled: true, requireSubscription: false, rewardEnabled: true, holdDays: 1, tiers: [{ members: 25, days: 30 }] });
  const cn: { method: string; body: Record<string, unknown> }[] = [];
  const outside = new Set([6001]);
  const apiN = async (method: string, body: Record<string, unknown>) => {
    cn.push({ method, body });
    const to = (body.ephemeral_message_parameters as { receiver_user_id?: number } | undefined)?.receiver_user_id;
    if (method === 'sendMessage' && to && outside.has(to)) throw new Error('Telegram sendMessage: Bad Request: USER_NOT_PARTICIPANT');
    if (method === 'getChatMember') { if (outside.has(Number(body.user_id))) throw new Error('Bad Request: USER_NOT_PARTICIPANT'); return { status: 'member' }; }
    return { status: 'member', message_id: 1 };
  };
  const chatn = { id: -1001234567898, username: 'SellzenAi', type: 'supergroup' };
  const link = 'https://t.me/+outsider';
  dbn.prepare('INSERT INTO telegram_group_invite_links(chat_ref,inviter_tg_id,invite_link,created_at) VALUES(?,?,?,?)').run('@sellzenai', 6001, link, Date.now());
  const joinVia = (user: number, first: string) => handleTelegramGroupUpdate(dbn, apiN, { chat_member: { chat: chatn, from: { id: user, is_bot: false }, invite_link: { invite_link: link }, old_chat_member: { status: 'left' }, new_chat_member: { status: 'member', user: { id: user, is_bot: false, first_name: first } } } }, 'Sellzenbot');
  await joinVia(6101, 'Ali');
  await joinVia(6102, 'Vali');
  const held = dbn.prepare('SELECT text FROM telegram_group_pending_notes WHERE tg_id=6001 ORDER BY id').all() as { text: string }[];
  assert.equal(held.length, 2, 'yetmagan eslatmalar yo‘qolmaydi');
  assert.match(held[0]!.text, /Ali guruhga qo‘shildi/);
  assert.ok(!cn.some((x) => x.method === 'sendMessage' && x.body.chat_id === 6001), 'bot shaxsiyga yozmaydi');
  // U guruhga o'zi kirganda — saqlangan eslatmalar bitta xabarda, faqat unga ko'rinadi
  outside.delete(6001); cn.length = 0;
  await handleTelegramGroupUpdate(dbn, apiN, { chat_member: { chat: chatn, from: { id: 6001, is_bot: false }, old_chat_member: { status: 'left' }, new_chat_member: { status: 'member', user: { id: 6001, is_bot: false, first_name: 'Host' } } } }, 'Sellzenbot');
  const out = cn.filter((x) => x.method === 'sendMessage' && (x.body.ephemeral_message_parameters as { receiver_user_id?: number })?.receiver_user_id === 6001 && /Siz guruhda bo‘lmaganingizda/.test(String(x.body.text)));
  assert.equal(out.length, 1);
  assert.match(String(out[0]!.body.text), /Ali guruhga qo‘shildi[\s\S]*Vali guruhga qo‘shildi/);
  assert.equal(out[0]!.body.chat_id, chatn.id);
  assert.equal((dbn.prepare('SELECT COUNT(*) AS n FROM telegram_group_pending_notes').get() as { n: number }).n, 0, 'chiqqandan keyin o‘chadi');
  // Mukofot eslatmasi ham (har soatlik tekshiruv) guruhda bo'lmasa saqlanadi va u guruhda yozganda chiqadi
  outside.add(6002);
  dbn.prepare('INSERT INTO telegram_group_invite_links(chat_ref,inviter_tg_id,invite_link,created_at) VALUES(?,?,?,?)').run('@sellzenai', 6002, 'https://t.me/+o2', Date.now());
  const t0 = Date.now() - 26 * 3_600_000;
  dbn.prepare(`INSERT INTO telegram_group_members(chat_ref,user_tg_id,joined_at,inviter_tg_id,invite_link,has_username,user_name) VALUES('@sellzenai',6201,?,6002,'https://t.me/+o2',1,'Sami')`).run(t0);
  await reconcileTelegramGroupRewards(dbn, apiN);
  assert.ok(dbn.prepare('SELECT 1 FROM telegram_group_members WHERE user_tg_id=6201 AND qualified_at IS NOT NULL').get(), 'do‘st sanaldi');
  assert.match((dbn.prepare('SELECT text FROM telegram_group_pending_notes WHERE tg_id=6002').get() as { text: string }).text, /1 ta do‘st sanaldi/);
  outside.delete(6002); cn.length = 0;
  await handleTelegramGroupUpdate(dbn, apiN, { message: { message_id: 9, chat: chatn, from: { id: 6002, is_bot: false, first_name: 'H2' }, text: 'salom' } }, 'Sellzenbot');
  assert.ok(cn.some((x) => x.method === 'sendMessage' && (x.body.ephemeral_message_parameters as { receiver_user_id?: number })?.receiver_user_id === 6002 && /1 ta do‘st sanaldi/.test(String(x.body.text))));
  // Guruhda bor odamga yetgan eslatma saqlanmaydi
  assert.equal((dbn.prepare('SELECT COUNT(*) AS n FROM telegram_group_pending_notes').get() as { n: number }).n, 0);
}

console.log('telegramGroups.test: OK');
