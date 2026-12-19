import assert from 'node:assert/strict';
import { createDb } from './db';
import { channelGamesSettings, channelGamesTick, ensureChannelGamesTables, lastChannelGamesPost, updateChannelGamesSettings } from './channelGamesDaily';

const db = createDb(':memory:');
ensureChannelGamesTables(db);
// Toshkent soati (UTC+5)
const at = (day: number, hourTz: number, min = 2) => Date.UTC(2026, 11, 18 + day, hourTz - 5, min);
let sent = 0, fail = false;
const post = async () => { if (fail) throw new Error('Telegram sendMessage: Forbidden'); sent++; return { channelRef: '@sellzen_ai', messageId: 100 + sent }; };

(async () => {
  assert.deepEqual(channelGamesSettings(db), { enabled: true, hour: 10 }, 'standart: yoqilgan, 10:00');
  // Kechqurun (22:40) ishga tushdi: bugun chiqmaydi, ertaga 10:00 da chiqadi
  assert.equal(await channelGamesTick(db, post, at(0, 22, 40)), false);
  assert.equal(await channelGamesTick(db, post, at(1, 9, 58)), false, '10:00 dan oldin chiqmaydi');
  assert.equal(await channelGamesTick(db, post, at(1, 10, 1)), true, '10:00 da chiqadi');
  assert.equal(await channelGamesTick(db, post, at(1, 10, 6)), false, 'bir kunda bir marta');
  assert.equal(await channelGamesTick(db, post, at(1, 11, 30)), false);
  assert.equal(sent, 1);
  assert.equal(lastChannelGamesPost(db)?.day, '2026-12-19');
  // Xato bo'lsa keyingi tekshiruvda qayta uriniladi
  fail = true;
  await assert.rejects(channelGamesTick(db, post, at(2, 10, 1)));
  fail = false;
  assert.equal(await channelGamesTick(db, post, at(2, 10, 6)), true, 'xatodan keyin qayta yuborildi');
  // Server o'chiq bo'lib qolsa: 3 soat ichida yetkaziladi, undan keyin shu kun o'tkaziladi
  assert.equal(await channelGamesTick(db, post, at(3, 12, 55)), true);
  assert.equal(await channelGamesTick(db, post, at(4, 13, 5)), false);
  // Admin o'chirsa chiqmaydi, soatni o'zgartirsa yangi soatda chiqadi
  updateChannelGamesSettings(db, { enabled: false });
  assert.equal(await channelGamesTick(db, post, at(5, 10, 1)), false);
  updateChannelGamesSettings(db, { enabled: true, hour: 18 });
  assert.deepEqual(channelGamesSettings(db), { enabled: true, hour: 18 });
  assert.equal(await channelGamesTick(db, post, at(5, 10, 1)), false);
  assert.equal(await channelGamesTick(db, post, at(5, 18, 1)), true);
  assert.throws(() => updateChannelGamesSettings(db, { hour: 24 }), /0–23/);
  assert.throws(() => updateChannelGamesSettings(db, { hour: 1.5 }), /0–23/);
  console.log('channelGamesDaily.test: ok');
})().catch((e) => { console.error(e); process.exit(1); });

// Kanalda bitta o'yinlar posti: yangisi chiqqach eskilari o'chiriladi
(async () => {
  const { replaceGamesPost } = await import('./channelGamesDaily');
  const d2 = createDb(':memory:');
  d2.exec("CREATE TABLE IF NOT EXISTS admin_audit (id INTEGER PRIMARY KEY, ts INTEGER, actor_id INTEGER, action TEXT, target TEXT, detail TEXT)");
  d2.prepare("INSERT INTO admin_audit(ts, actor_id, action, target, detail) VALUES(?,?,?,?,?)").run(1, 1, 'telegram.channel.games', '@ch', JSON.stringify({ messageId: 7 }));
  ensureChannelGamesTables(d2);
  const deleted: number[] = []; let fail = '';
  const api = async (m: string, b: Record<string, unknown>) => { assert.equal(m, 'deleteMessage'); if (fail) throw new Error(fail); deleted.push(Number(b.message_id)); return true; };
  assert.equal(await replaceGamesPost(d2, api, '@ch', 10), 1, 'kecha admin yuborgan post (audit) o‘chdi');
  assert.deepEqual(deleted, [7]);
  fail = 'Telegram deleteMessage: fetch failed';
  assert.equal(await replaceGamesPost(d2, api, '@ch', 11), 0, 'tarmoq xatosi: keyinroq');
  fail = '';
  assert.equal(await replaceGamesPost(d2, api, '@ch', 12), 2, '10 va 11 o‘chdi');
  assert.deepEqual(deleted.sort((a, b) => a - b), [7, 10, 11]);
  fail = "Bad Request: message can't be deleted";
  assert.equal(await replaceGamesPost(d2, api, '@ch', 13), 0);
  fail = '';
  assert.equal(await replaceGamesPost(d2, api, '@ch', 14), 1, 'o‘chirib bo‘lmaydigani ro‘yxatdan chiqdi, faqat 13 qoldi');
  ensureChannelGamesTables(d2); // qayta ishga tushish: audit qayta qo'shilmaydi
  deleted.length = 0;
  assert.equal(await replaceGamesPost(d2, api, '@ch', 15), 1);
  assert.deepEqual(deleted, [14]);
  console.log('channelGamesDaily.test (tozalash): ok');
})().catch((e) => { console.error(e); process.exit(1); });
