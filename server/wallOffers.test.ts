import assert from 'node:assert/strict';
import { byToken, createDb, loginTelegram } from './db';
import { dueOffers, offerMessage, runWallOffers } from './wallOffers';
import { setPromo } from './passes';

const DAY = 86_400_000;
const ON = { PASS_SALES_ENABLED: '1' } as NodeJS.ProcessEnv;
const T = Date.UTC(2026, 10, 17, 9, 0);          // 14:00 Toshkent
const NIGHT = Date.UTC(2026, 10, 17, 20, 0);     // 01:00 Toshkent (ertasi) — tun
const db = createDb(':memory:');
const mk = (tg: number, nick: string) => byToken(db, loginTelegram(db, tg, nick, undefined, T - 5 * DAY).token);
const a = mk(1, 'Ali'), b = mk(2, 'Vali'), c = mk(3, 'Sami'), d = mk(4, 'Nodir');
const day = '2026-11-17';
for (const p of [a, b, c]) db.prepare('INSERT INTO free_walls (player_id, day, course, at) VALUES (?, ?, ?, ?)').run(p.id, day, 'general', T - 3_600_000);
db.prepare("INSERT INTO subscriptions (player_id, track, until) VALUES (?, 'grammar', ?)").run(b.id, T + DAY); // obunasi bor
db.prepare('UPDATE players SET remind = 0 WHERE id = ?').run(c.id);                                         // /stop
// d — devorga urilmagan

assert.deepEqual(dueOffers(db, T).map((x) => x.tgId), [1], 'faqat devorga urilgan, obunasiz va eslatma yoqilgan');
assert.equal(dueOffers(db, NIGHT).length, 0, 'tunda yozilmaydi');

const sent: Record<string, unknown>[] = [];
assert.equal(await runWallOffers(db, async (m) => { sent.push(m); }, 'https://x/app', T), 0, 'passlar o‘chiq bo‘lsa taklif yuborilmaydi');
assert.equal(await runWallOffers(db, async (m) => { sent.push(m); }, 'https://x/app', T, undefined, ON), 1);
const txt = String(sent[0]!.text);
assert.match(txt, /1 kunga faollashtirish — 9 900 so‘m/);
assert.match(txt, /7 kunga faollashtirish — 29 900 so‘m/);
assert.equal(dueOffers(db, T + 600_000).length, 0, 'kuniga bir marta');
assert.equal((sent[0]!.reply_markup as { inline_keyboard: { web_app: { url: string } }[][] }).inline_keyboard[0]![0]!.web_app.url, 'https://x/app');

// Aksiya oynasi yopiq bo'lsa narxlar ko'rsatilmaydi (faqat promo kod eslatmasi)
setPromo(db, T + 10 * DAY, T + 20 * DAY);
const CLOSED = { PASS_SALES_ENABLED: '1', PASS_ALWAYS_ON: '0' } as NodeJS.ProcessEnv;
assert.doesNotMatch(String(offerMessage({ id: a.id, tgId: 1, lang: null }, 'u', db, T, undefined, CLOSED).text), /Kun pass/);
// Telegram bloklagan bo'lsa eslatma o'chadi
const e = mk(5, 'Blok'); db.prepare('INSERT INTO free_walls (player_id, day, course, at) VALUES (?, ?, ?, ?)').run(e.id, day, 'general', T - 1000);
await runWallOffers(db, async () => { throw new Error('Forbidden: bot was blocked by the user'); }, 'u', T + 4 * 3_600_000, undefined, ON);
assert.equal((db.prepare('SELECT remind FROM players WHERE id = ?').get(e.id) as { remind: number }).remind, 0);
void d;
console.log('wallOffers.test: OK');
