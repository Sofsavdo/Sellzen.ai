import assert from 'node:assert/strict';
import { createDb } from './db';
import { ensureSupportTables } from './support';
import { ensurePayNotifyTable, notifyBuyer, notifyPayment, trackLabel } from './payNotify';

const db = createDb(); ensureSupportTables(db); ensurePayNotifyTable(db);
const player = (nick: string, tg: number | null, user: string | null, role: string | null = null) =>
  Number(db.prepare('INSERT INTO players (token, nickname, created_at, updated_at, tg_id, tg_username, role) VALUES (?, ?, 1, 1, ?, ?, ?)').run(`t_${nick}`, nick, tg, user, role).lastInsertRowid);
const pay = (id: string, pid: number, track: string, days: number, amount: number, extra: Record<string, any> = {}) =>
  db.prepare('INSERT INTO payments (id, player_id, track, days, amount, hamyon_amount, card, status, expire_at, created_at, promo_code, promo_pct, list_amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, pid, track, days, amount, extra.h ?? null, '8600123412341234', extra.status ?? 'pending', 2_000_000_000, 1_700_000_000_000, extra.pc ?? null, extra.pp ?? null, extra.la ?? null);

const ali = player('ali', 222, 'ali_uz'); const noUser = player('vali', 333, null); const web = player('web', null, null);
const admin = player('boss', 111, null, 'admin');
pay('aaaaaaaa01', ali, 'premium', 30, 199000, { h: 199123, pc: 'YANGI', pp: 10, la: 220000 });
pay('aaaaaaaa02', noUser, 'pass_day', 1, 9000);
pay('aaaaaaaa03', web, 'vip', 30, 500000, { status: 'failed' });

const calls: { m: string; b: Record<string, unknown> }[] = []; let fail: (m: string, b: Record<string, unknown>) => boolean = () => false; let failMsg = 'boom';
const api = async (m: string, b: Record<string, unknown>) => { calls.push({ m, b }); if (fail(m, b)) throw new Error(failMsg); return m === 'createForumTopic' ? { message_thread_id: 77 } : { message_id: 1 }; };
const send = calls.filter.bind(calls);

// 1) guruh yo'q → adminlarning DM'i
assert.equal(await notifyPayment(db, api, 'started', 'aaaaaaaa01', {}), true);
assert.equal(calls.length, 1); assert.equal(calls[0]!.b.chat_id, 111);
const t = String(calls[0]!.b.text);
assert.ok(t.includes('@ali_uz') && t.includes('199 123') && t.includes('chegirma 10%'), t);
assert.ok(JSON.stringify(calls[0]!.b.reply_markup).includes('https://t.me/ali_uz'));
// 2) dedupe
assert.equal(await notifyPayment(db, api, 'started', 'aaaaaaaa01', {}), false); assert.equal(calls.length, 1);
// 3) guruh → mavzu yaratiladi va qayta ishlatiladi
calls.length = 0; const env = { SUPPORT_TG_CHAT_ID: '-100777' };
assert.equal(await notifyPayment(db, api, 'claimed', 'aaaaaaaa01', env), true);
assert.deepEqual(calls.map((c) => c.m), ['createForumTopic', 'sendMessage']); assert.equal(calls[1]!.b.message_thread_id, 77);
calls.length = 0; assert.equal(await notifyPayment(db, api, 'paid', 'aaaaaaaa01', env), true);
assert.deepEqual(calls.map((c) => c.m), ['sendMessage']);
// 4) o'chirilgan mavzu → yangisi ochiladi, qayta urinadi
calls.length = 0; let n = 0; failMsg = 'Bad Request: message thread not found'; fail = (m) => m === 'sendMessage' && n++ === 0;
assert.equal(await notifyPayment(db, api, 'started', 'aaaaaaaa02', env), true);
assert.deepEqual(calls.map((c) => c.m), ['sendMessage', 'createForumTopic', 'sendMessage']);
// 5) username yo'q → tg://user?id
const noU = calls.at(-1)!; assert.ok(JSON.stringify(noU.b.reply_markup).includes('tg://user?id=333'));
// 5b) maxfiylik tugmani taqiqlasa — tugmasiz qayta yuboriladi, yangi mavzu ochilmaydi
db.prepare('DELETE FROM pay_notify WHERE payment_id = ?').run('aaaaaaaa02');
calls.length = 0; failMsg = 'Bad Request: BUTTON_USER_PRIVACY_RESTRICTED'; fail = (m, b) => m === 'sendMessage' && JSON.stringify(b.reply_markup ?? '').includes('tg://user');
assert.equal(await notifyPayment(db, api, 'claimed', 'aaaaaaaa02', env), true);
assert.deepEqual(calls.map((c) => c.m), ['sendMessage', 'sendMessage']); assert.ok(!calls[1]!.b.reply_markup && String(calls[1]!.b.text).includes('Telegram ID 333'));
// 5c) boshqa xato — har safar yangi mavzu ochilmaydi
db.prepare('DELETE FROM pay_notify WHERE payment_id = ? AND event = ?').run('aaaaaaaa01', 'paid');
calls.length = 0; failMsg = 'boom'; fail = (m) => m === 'sendMessage';
assert.equal(await notifyPayment(db, api, 'paid', 'aaaaaaaa01', { ...env, ADMIN_TG_IDS: '' }), false);
assert.ok(calls.length >= 1 && !calls.some((c) => c.m === 'createForumTopic'), 'noma’lum xatoda yangi mavzu ochilmaydi');
failMsg = 'boom'; fail = () => false;
// 6) Telegram ulanmagan → tugma yo'q; failed to'lov e'tiborsiz
fail = () => false; calls.length = 0;
db.prepare('UPDATE payments SET status = ? WHERE id = ?').run('pending', 'aaaaaaaa03');
assert.equal(await notifyPayment(db, api, 'started', 'aaaaaaaa03', env), true);
assert.ok(!calls.at(-1)!.b.reply_markup && String(calls.at(-1)!.b.text).includes('ulanmagan'));
db.prepare('UPDATE payments SET status = ? WHERE id = ?').run('failed', 'aaaaaaaa03'); calls.length = 0;
assert.equal(await notifyPayment(db, api, 'claimed', 'aaaaaaaa03', env), false); assert.equal(calls.length, 0);
// 7) hech narsa yetmasa — qayta urinish mumkin (dedupe yozuvi o'chadi)
fail = () => true; assert.equal(await notifyPayment(db, api, 'paid', 'aaaaaaaa02', env), false);
fail = () => false; assert.equal(await notifyPayment(db, api, 'paid', 'aaaaaaaa02', env), true);
assert.ok(trackLabel('pass_day', 1).length > 0 && trackLabel('premium', 30).length > 0);
void send; void admin;
console.log('payNotify.test: ok');

// 7) o'quvchining o'ziga «to'lov qabul qilindi» — faqat muvaffaqiyatli, Telegram ulangan, bir marta, Mini App tugmasi bilan
{
  const o = { tr: () => (x: string) => x, appUrl: () => 'https://sellzen.uz/?tg=1&r=%2F' };
  calls.length = 0; fail = () => false;
  assert.equal(await notifyBuyer(db, api, 'aaaaaaaa01', o), false, 'hali to‘lanmagan');
  db.prepare("UPDATE payments SET status = 'success' WHERE id = ?").run('aaaaaaaa01');
  assert.equal(await notifyBuyer(db, api, 'aaaaaaaa01', o), true);
  assert.equal(calls.length, 1); assert.equal(calls[0]!.b.chat_id, 222);
  assert.ok(String(calls[0]!.b.text).includes('To‘lov qabul qilindi'));
  assert.ok(JSON.stringify(calls[0]!.b.reply_markup).includes('"web_app":{"url":"https://sellzen.uz/?tg=1&r=%2F"}'));
  assert.equal(await notifyBuyer(db, api, 'aaaaaaaa01', o), false, 'takror yuborilmaydi'); assert.equal(calls.length, 1);
  db.prepare("UPDATE payments SET status = 'success' WHERE id = ?").run('aaaaaaaa03');
  assert.equal(await notifyBuyer(db, api, 'aaaaaaaa03', o), false, 'Telegram ulanmagan'); assert.equal(calls.length, 1);
  db.prepare("UPDATE payments SET status = 'success' WHERE id = ?").run('aaaaaaaa02');
  fail = () => true; assert.equal(await notifyBuyer(db, api, 'aaaaaaaa02', o), false, 'bot bloklangan — xato tashlanmaydi'); fail = () => false;
}
