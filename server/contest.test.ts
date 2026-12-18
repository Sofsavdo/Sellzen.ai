import assert from 'node:assert/strict';
import { createDb } from './db';
import { announceTemplate, approveEntry, contestConfig, DEFAULT_ANNOUNCE, DEFAULT_TITLE, formatWhen, startNewRound, ensureContestTables, entryStats, handleContestUpdate, likeMarkup, listEntries, postAnnouncement, ranking, recheckTopLikers, rejectEntry, setDisqualified, updateContestConfig, validLikes, winnersText, type ContestDeps } from './contest';

const db = createDb(':memory:');
ensureContestTables(db);
const CH = '@sellzen_ai';
const calls: { method: string; body: Record<string, unknown> }[] = [];
const members = new Set<number>([1, 2, 3, 4, 5, 6]);
let msg = 100;
const api = async (method: string, body: Record<string, unknown>) => {
  calls.push({ method, body });
  if (method === 'getChatMember') return { status: members.has(Number(body.user_id)) ? 'member' : 'left' };
  if (method === 'sendPhoto' || method === 'sendDocument' || method === 'sendMessage') return { message_id: ++msg, chat: { id: body.chat_id === CH ? -1001 : Number(body.chat_id) }, photo: [{ file_id: 'small' }, { file_id: 'poster-id' }] };
  return true;
};
const d: ContestDeps = { api, channelRef: () => CH, botUsername: () => 'SellzenBot', isAdmin: (id) => id === 999, adminTgIds: () => [999] };
const last = (m: string) => [...calls].reverse().find((c) => c.method === m)!.body;
const priv = (from: number, extra: Record<string, unknown>) => ({ message: { chat: { id: from, type: 'private' }, from: { id: from, username: `u${from}` }, ...extra } });
const cb = (from: number, data: string, chat: Record<string, unknown> = { id: from, type: 'private' }) => ({ callback_query: { id: `q${from}${data}`, from: { id: from, username: from === 6 ? undefined : `u${from}` }, data, message: { chat, message_id: 5 } } });
const T0 = Date.UTC(2026, 11, 20, 10);

// E'lon matni 1024 belgidan oshmaydi (rasm tagi chegarasi), standart yakun — 31-dekabr 20:00 Toshkent
assert.ok(DEFAULT_ANNOUNCE.length <= 1000, `e’lon ${DEFAULT_ANNOUNCE.length} belgi`);
assert.equal(contestConfig(db).endsAt, Date.UTC(2026, 11, 31, 15));
assert.equal(contestConfig(db).autoApprove, false, 'standart: admin tasdig‘i');

// Konkurs yopiq bo'lsa bot aytadi va hech narsa so'ramaydi
assert.equal(await handleContestUpdate(db, d, priv(1, { text: '/start konkurs' }), T0), true);
assert.match(String(last('sendMessage').text), /ochiq emas/);
await assert.rejects(() => postAnnouncement(db, d, async () => ({}), {}, T0), /Avval konkursni yoqing/, 'yoqilmagan konkurs e’loni kanalga chiqmaydi');
updateContestConfig(db, { active: true }, T0);

// Obuna bo'lmagan: kanalga obuna tugmasi
members.delete(7);
await handleContestUpdate(db, d, priv(7, { text: '/start konkurs' }), T0);
assert.match(String(last('sendMessage').text), /obuna bo‘ling/);

// To'liq oqim: rasm → ism → viloyat → tasdiq → admin'ga
await handleContestUpdate(db, d, priv(1, { text: '/start konkurs' }), T0);
assert.match(String(last('sendMessage').text), /1\/3/);
await handleContestUpdate(db, d, priv(1, { text: 'salom' }), T0);
assert.match(String(last('sendMessage').text), /rasm yuboring/);
await handleContestUpdate(db, d, priv(1, { photo: [{ file_id: 's' }, { file_id: 'big1' }] }), T0);
await handleContestUpdate(db, d, priv(1, { text: 'Aziza' }), T0);
assert.match(String(last('sendMessage').text), /ikki so‘z/);
await handleContestUpdate(db, d, priv(1, { text: 'Aziza Karimova' }), T0);
assert.match(String(last('sendMessage').text), /3\/3/);
await handleContestUpdate(db, d, cb(1, 'kr:3'), T0);
const preview = last('sendPhoto');
assert.equal(preview.photo, 'big1'); assert.match(String(preview.caption), /Aziza Karimova[\s\S]*Farg‘ona/);
await handleContestUpdate(db, d, cb(1, 'ksend'), T0);
assert.match(String(last('sendMessage').text), /admin tekshiruviga/);
const adminMsg = last('sendPhoto');
assert.equal(adminMsg.chat_id, 999); assert.match(JSON.stringify(adminMsg.reply_markup), /ka:1/);
const e1 = listEntries(db, CH)[0]!;
assert.equal(e1.status, 'pending'); assert.equal(e1.fullName, 'Aziza Karimova');

// Bir kishi — bitta rasm
await handleContestUpdate(db, d, priv(1, { text: '/konkurs' }), T0);
assert.match(String(last('sendMessage').text), /tekshiruvida/);

// Boshqa buyruq bosqichni bekor qiladi va odatdagi botga o'tadi
await handleContestUpdate(db, d, priv(2, { text: '/konkurs' }), T0);
assert.equal(await handleContestUpdate(db, d, priv(2, { text: '/help' }), T0), false);
assert.equal(await handleContestUpdate(db, d, priv(2, { text: 'oddiy xabar' }), T0), false);

// Admin bo'lmagan tasdiqlay olmaydi; admin tasdiqlasa kanalga chiqadi, tagida layk + ulashish yonma-yon
await handleContestUpdate(db, d, cb(5, 'ka:1'), T0);
assert.equal(listEntries(db, CH)[0]!.status, 'pending');
await handleContestUpdate(db, d, cb(999, 'ka:1'), T0);
const post = calls.find((c) => c.method === 'sendPhoto' && c.body.chat_id === CH)!.body;
assert.match(String(post.caption), /№1[\s\S]*Aziza Karimova[\s\S]*Farg‘ona[\s\S]*31-dekabr soat 20:00/);
const posted = db.prepare('SELECT * FROM contest_entries WHERE id=1').get() as any;
assert.equal(posted.status, 'approved');
const kb = likeMarkup(db, 1, CH, posted.message_id).inline_keyboard[0]!;
assert.equal(kb.length, 2, 'layk va ulashish bir qatorda');
assert.equal((kb[0] as any).callback_data, 'kl:1');
assert.match(String((kb[1] as any).url), /t\.me%2Fsellzen_ai%2F/);
assert.match(String(last('sendMessage').text), /kanalga chiqdi/);
await assert.rejects(() => approveEntry(db, d, 1, T0).then(() => { throw new Error('ikki marta'); }), /ikki marta/, 'qayta tasdiqlash yangi post chiqarmaydi');

// Layklar: obunachi bosadi, qayta bossa qaytariladi, obunasiz bosa olmaydi
const like = async (who: number, at: number, entry = 1) => { await handleContestUpdate(db, d, cb(who, `kl:${entry}`, { id: -1001, type: 'channel' }), at); return String(last('answerCallbackQuery').text); };
assert.match(await like(2, T0), /qo‘shildi/);
assert.match(await like(2, T0 + 1), /qaytarib/);
assert.match(await like(2, T0 + 2), /qo‘shildi/);
assert.match(await like(7, T0), /obuna bo‘ling/);
await like(3, T0 + 3); await like(4, T0 + 4); await like(6, T0 + 5);
assert.equal(validLikes(db, 1), 4);

// Kanaldan chiqib ketgan — layki hisobdan chiqadi; qaytsa yana sanaladi
const cm = (id: number, oldS: string, newS: string, at: number) => handleContestUpdate(db, d, { chat_member: { chat: { id: -1001, type: 'channel', username: 'Sellzen_AI' }, old_chat_member: { status: oldS, user: { id } }, new_chat_member: { status: newS, user: { id } } } }, at);
assert.equal(await cm(4, 'member', 'left', T0 + 10), false, 'guruh moduliga ham uzatiladi');
assert.equal(validLikes(db, 1), 3);
await cm(4, 'left', 'member', T0 + 20);
assert.equal(validLikes(db, 1), 4);
// Yangi qo'shilib darhol layk bosgan — «yangi» belgisi
await cm(8, 'left', 'member', T0 + 30); members.add(8);
await like(8, T0 + 40);
const st = entryStats(db, 1);
assert.equal(st.valid, 5); assert.equal(st.fresh, 1); assert.equal(st.noUsername, 1); assert.equal(st.suspicious, false);

// Ikkinchi ishtirokchi, tenglik: shu songa oldin yetgan yuqorida
db.prepare("INSERT INTO contest_entries(tg_id, full_name, region, file_id, status, number, chat_id, message_id, created_at) VALUES(50,'Bek Ali','Andijon','f','approved',2,'-1001',300,?)").run(T0);
for (const [i, who] of [1, 2, 3, 5, 6].entries()) db.prepare('INSERT INTO contest_likes(entry_id, tg_id, has_username, at) VALUES(2,?,1,?)').run(who, T0 + 100 + i);
assert.deepEqual(ranking(db, CH).map((e) => e.id), [1, 2], '5 = 5: birinchi ishtirokchi oldinroq yetgan');
assert.match(winnersText(db, CH), /🥇 1\. Aziza Karimova \(Farg‘ona\) — 5/);

// Yakuniy tekshiruv: kanaldan chiqib ketganlar (getChatMember 'left') hisobdan chiqadi
members.delete(5);
const rc = await recheckTopLikers(db, api, CH, 20, 0, () => T0 + 500);
assert.equal(rc.left, 1);
assert.equal(validLikes(db, 2), 4);
assert.deepEqual(ranking(db, CH).map((e) => e.id), [1, 2]);

// Chetlatish: g'oliblar ro'yxatidan chiqadi, tugmalar olinadi; qayta tiklash mumkin
await setDisqualified(db, d, 2, true, 'sotib olingan layk', T0);
assert.deepEqual(ranking(db, CH).map((e) => e.id), [1]);
assert.deepEqual(last('editMessageReplyMarkup').reply_markup, { inline_keyboard: [] });
await setDisqualified(db, d, 2, false, '', T0);
assert.deepEqual(ranking(db, CH).map((e) => e.id), [1, 2]);

// Rad etish: ishtirokchi qayta yubora oladi
await handleContestUpdate(db, d, priv(3, { text: '/konkurs' }), T0);
await handleContestUpdate(db, d, priv(3, { document: { file_id: 'doc3', mime_type: 'image/png' } }), T0);
await handleContestUpdate(db, d, priv(3, { text: "G'ani O'tkir" }), T0);
await handleContestUpdate(db, d, priv(3, { text: 'Namangan' }), T0);
await handleContestUpdate(db, d, cb(3, 'ksend'), T0);
const e3 = Number((db.prepare('SELECT id FROM contest_entries WHERE tg_id=3').get() as { id: number }).id);
await rejectEntry(db, d, e3, 'rasm Sellzen haqida emas', T0);
assert.match(String(last('sendMessage').text), /qabul qilinmadi: rasm Sellzen haqida emas/);
await handleContestUpdate(db, d, priv(3, { text: '/konkurs' }), T0);
assert.match(String(last('sendMessage').text), /1\/3/, 'rad etilgandan keyin yana boshlay oladi');

// Avtomatik rejim: tasdiqsiz darhol kanalga
updateContestConfig(db, { autoApprove: true }, T0);
await handleContestUpdate(db, d, priv(4, { text: '/konkurs' }), T0);
await handleContestUpdate(db, d, priv(4, { photo: [{ file_id: 'p4' }] }), T0);
await handleContestUpdate(db, d, priv(4, { text: 'Lola Rahimova' }), T0);
await handleContestUpdate(db, d, cb(4, 'kr:0'), T0);
await handleContestUpdate(db, d, cb(4, 'ksend'), T0);
assert.equal((db.prepare('SELECT status FROM contest_entries WHERE tg_id=4').get() as { status: string }).status, 'approved');

// Yakuniy vaqtdan keyin: layk va yangi rasm qabul qilinmaydi
const END = contestConfig(db).endsAt;
assert.match(await like(2, END + 1), /yakunlandi/);
await handleContestUpdate(db, d, priv(6, { text: '/konkurs' }), END + 1);
assert.match(String(last('sendMessage').text), /yakunlandi/);

// E'lon: avval admin o'ziga, keyin kanalga; poster bir marta yuklanadi
let uploads = 0;
const upload = async (m: string, f: Record<string, unknown>) => { uploads++; return api(m, f); };
const me = await postAnnouncement(db, d, upload, { image: { bytes: new Uint8Array(200), type: 'image/jpeg' }, toTgId: 999 }, T0);
assert.equal(me.target, 'me'); assert.equal(contestConfig(db).announceMessageId, null);
const ch = await postAnnouncement(db, d, upload, {}, T0);
assert.equal(uploads, 1); assert.equal(last('sendPhoto').photo, 'poster-id');
assert.match(JSON.stringify(last('sendPhoto').reply_markup), /Konkursda qatnashish.*t\.me\/SellzenBot\?start=konkurs/);
assert.equal(contestConfig(db).announceMessageId, ch.messageId); assert.match(String(ch.link), /t\.me\/sellzen_ai\//);

assert.throws(() => updateContestConfig(db, { announceText: 'x'.repeat(1200) }), /1000/);

// Sozlamalar: faqat yoqish/o'chirish birinchi konkursning tayyor e'lonini buzmaydi
updateContestConfig(db, { autoApprove: false }, T0);
assert.equal(contestConfig(db).announceText, DEFAULT_ANNOUNCE);
assert.equal(contestConfig(db).title, DEFAULT_TITLE);
assert.equal(formatWhen(Date.UTC(2027, 2, 21, 15)), '21-mart soat 20:00');
assert.throws(() => updateContestConfig(db, { winners: 0 }), /1 dan 50/);
assert.throws(() => updateContestConfig(db, { topic: 'a' }), /mavzusi/);

// Takroriy konkurs: yangi bosqichda ro'yxat, raqam va bir kishi-bir rasm noldan; eski rasmga layk yopiq
const oldEntry = listEntries(db, CH).find((e) => e.status === 'approved')!;
const R2_END = Date.UTC(2027, 2, 21, 15);
assert.throws(() => startNewRound(db, { title: 'Navro‘z konkursi', topic: 'bahor', endsAt: T0 - 1 }, T0), /kelajakda/);
const r2 = startNewRound(db, { title: 'Navro‘z konkursi', topic: 'bahor va ingliz tili', endsAt: R2_END, winners: 3 }, T0);
assert.equal(r2.round, 2); assert.equal(r2.active, false); assert.equal(r2.announceMessageId, null); assert.equal(r2.posterFileId, null);
assert.equal(r2.announceText, announceTemplate(r2));
assert.match(r2.announceText, /Navro‘z konkursi[\s\S]*Mavzu: bahor va ingliz tili[\s\S]*21-mart soat 20:00[\s\S]*3 kishi g‘olib/);
assert.equal(listEntries(db, CH).length, 0, 'yangi konkursda ro‘yxat bo‘sh');
await handleContestUpdate(db, d, priv(1, { text: '/konkurs' }), T0);
assert.match(String(last('sendMessage').text), /ochiq emas/, 'yangi konkurs yoqilmaguncha rasm qabul qilinmaydi');
updateContestConfig(db, { active: true, autoApprove: true }, T0);
assert.equal(contestConfig(db).announceText, announceTemplate(contestConfig(db)), 'shablon e’lon saqlanadi');
updateContestConfig(db, { winners: 5 }, T0);
assert.match(contestConfig(db).announceText, /5 kishi g‘olib/, 'shablon g‘oliblar soni bilan yangilanadi');
updateContestConfig(db, { announceText: 'Mening e’lonim' }, T0);
updateContestConfig(db, { winners: 3 }, T0);
assert.equal(contestConfig(db).announceText, 'Mening e’lonim', 'admin yozgan matn saqlanadi');
updateContestConfig(db, { announceText: '' }, T0);
assert.equal(contestConfig(db).customAnnounce, false);
await handleContestUpdate(db, d, priv(1, { text: '/konkurs' }), T0);
assert.match(String(last('sendMessage').text), /Navro‘z konkursi[\s\S]*Mavzu: bahor va ingliz tili[\s\S]*1\/3/, 'oldingi ishtirokchi yangi konkursga qatnasha oladi');
await handleContestUpdate(db, d, priv(1, { photo: [{ file_id: 'r2' }] }), T0);
await handleContestUpdate(db, d, priv(1, { text: 'Aziza Karimova' }), T0);
await handleContestUpdate(db, d, cb(1, 'kr:3'), T0);
await handleContestUpdate(db, d, cb(1, 'ksend'), T0);
const n2 = listEntries(db, CH);
assert.equal(n2.length, 1); assert.equal(n2[0]!.number, 1, 'raqamlash yangi konkursda 1 dan'); assert.equal(n2[0]!.status, 'approved');
assert.match(String(last('sendPhoto').caption), /Navro‘z konkursi: ishtirokchi №1[\s\S]*21-mart soat 20:00/);
assert.match(await like(2, T0, oldEntry.id), /yakunlandi/, 'eski konkurs rasmiga layk bosilmaydi');
assert.match(await like(2, T0, n2[0]!.id), /qo‘shildi/);
assert.match(winnersText(db, CH), /Navro‘z konkursi g‘oliblari[\s\S]*Aziza Karimova/);
console.log('contest.test: ok');
process.exit(0);
