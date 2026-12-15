import assert from 'node:assert/strict';
import { ApiError, byToken, createDb, loginTelegram } from './db';
import { awardXp } from './xp';
import { assertCanSend, audienceOf, parseInput, recent, runBroadcast } from './broadcast';

const DAY = 86_400_000;
const T = Date.UTC(2026, 10, 17, 9, 0); // 14:00 Toshkent
const db = createDb(':memory:');
const mk = (tg: number, nick: string) => byToken(db, loginTelegram(db, tg, nick, undefined, T - 9 * DAY).token);
const a = mk(1, 'Ali'), b = mk(2, 'Vali'), c = mk(3, 'Sami'), d = mk(4, 'Nodir');
db.prepare("INSERT INTO subscriptions (player_id, track, until) VALUES (?, 'grammar', ?)").run(b.id, T + DAY);   // obunali
db.prepare('UPDATE players SET remind = 0 WHERE id = ?').run(c.id);                                           // /stop — rozi emas
awardXp(db, d.id, 'lesson-b1', 'lesson', 20, T - DAY); // oxirgi kunlarda faol
void a;

// Auditoriya: faqat Telegram'ga ulangan va eslatma yoqilganlar
assert.deepEqual(audienceOf(db, 'all', T).map((x) => x.tgId), [1, 2, 4]);
assert.deepEqual(audienceOf(db, 'free', T).map((x) => x.tgId), [1, 4], 'obunasizlar');
assert.deepEqual(audienceOf(db, 'inactive', T).map((x) => x.tgId), [1, 2], '7 kun faol bo‘lmaganlar');

// Tekshiruvlar
assert.throws(() => parseInput({ text: 'x', route: 'pricing', audience: 'all' }), (e: ApiError) => e.status === 400);
assert.throws(() => parseInput({ text: 'Yaxshi matn', route: 'evil', audience: 'all' }), (e: ApiError) => e.status === 400);
assert.throws(() => parseInput({ text: 'Yaxshi matn', route: 'pricing', audience: 'everyone' }), (e: ApiError) => e.status === 400);
assert.throws(() => assertCanSend(db, Date.UTC(2026, 10, 17, 20, 0)), (e: ApiError) => e.status === 409, 'tunda yuborilmaydi');

// Yuborish
const sent: Record<string, unknown>[] = [];
const r = await runBroadcast(db, parseInput({ text: 'Bugun aksiya: Kun pass 9 900 so‘m!', route: 'pricing', audience: 'free' }), 1, async (m) => { sent.push(m); }, (route) => `https://x/app${route}`, (_l, s) => s, T, 0);
assert.deepEqual([r.total, r.sent, r.failed], [2, 2, 0]);
assert.equal(String(sent[0]!.text), 'Bugun aksiya: Kun pass 9 900 so‘m!');                     // oxirida /stop qatori yo'q
assert.equal((sent[0]!.reply_markup as { inline_keyboard: { web_app: { url: string } }[][] }).inline_keyboard[0]![0]!.web_app.url, 'https://x/app/pricing');
assert.equal(recent(db)[0]!.status, 'done');

// 12 soat ichida ikkinchi e'lon rad etiladi
await assert.rejects(runBroadcast(db, parseInput({ text: 'Yana bir e‘lon', route: 'learn', audience: 'all' }), 1, async () => undefined, (x) => x, (_l, s) => s, T + 3_600_000, 0), (e: ApiError) => e.status === 429);
// 12 soatdan keyin — mumkin; bloklagan foydalanuvchi eslatmadan chiqariladi
const r2 = await runBroadcast(db, parseInput({ text: 'Ertangi e‘lon matni', route: 'learn', audience: 'all' }), 1, async () => { throw new Error('Forbidden: bot was blocked by the user'); }, (x) => x, (_l, s) => s, T + 13 * 3_600_000 > Date.UTC(2026, 10, 17, 17, 0) ? T + DAY : T + 13 * 3_600_000, 0);
assert.equal(r2.failed, 3);
assert.equal(audienceOf(db, 'all', T + DAY).length, 0, 'bloklaganlar ro‘yxatdan chiqdi');
// Tugmasiz e'lon: reply_markup umuman yo'q
assert.equal(parseInput({ text: 'Tugmasiz e‘lon', route: 'none', audience: 'all' }).route, 'none');
{
  const db2 = createDb(':memory:');
  byToken(db2, loginTelegram(db2, 9, 'Zuhra', undefined, T - DAY).token);
  const out: Record<string, unknown>[] = [];
  await runBroadcast(db2, parseInput({ text: 'Tugmasiz e‘lon matni', route: 'none', audience: 'all' }), 1, async (m) => { out.push(m); }, (x) => x, (_l, s) => s, T, 0);
  assert.equal(out.length, 1);
  assert.equal(out[0]!.text, 'Tugmasiz e‘lon matni');
  assert.equal(out[0]!.reply_markup, undefined, 'tugma yo‘q');
}
console.log('broadcast.test: OK');
