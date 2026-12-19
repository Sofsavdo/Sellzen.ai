import assert from 'node:assert/strict';
import { createDb } from './db';
import { channelVideoCaption, channelVideoTick, ensureChannelVideoTables, nextChannelVideo } from './channelVideo';
import { VIDEO_SERIES } from './instagram';

const db = createDb(':memory:'); ensureChannelVideoTables(db);
const at = (day: number, hourTz: number, min = 2) => Date.UTC(2026, 11, 19 + day, hourTz - 5, min);
const calls: { m: string; b: any }[] = [];
let fail = false;
const api = async (m: string, b: Record<string, unknown>) => { calls.push({ m, b }); if (fail) throw new Error('Bad Request: wrong file'); return { message_id: 77 }; };

assert.equal(await channelVideoTick(db, api, ['@sellzen'], 'https://sellzen.uz', 'sellzenbot', at(0, 18)), 0, 'boshqa soatda yo‘q');
assert.equal(await channelVideoTick(db, api, ['@sellzen'], null, 'sellzenbot', at(0, 19)), 0, 'PUBLIC_URL yo‘q');
assert.equal(await channelVideoTick(db, api, ['@sellzen'], 'https://sellzen.uz', 'sellzenbot', at(0, 19)), 1);
assert.equal(calls[0]!.m, 'sendVideo'); assert.equal(calls[0]!.b.video, `https://sellzen.uz/ig/reels/${VIDEO_SERIES[0]!.n}.mp4`);
assert.ok(String(calls[0]!.b.caption).startsWith(VIDEO_SERIES[0]!.hook)); assert.ok(String(calls[0]!.b.caption).includes('start=src-telegram-reel01'));
assert.equal(await channelVideoTick(db, api, ['@sellzen'], 'https://sellzen.uz', 'sellzenbot', at(0, 19, 30)), 0, 'kuniga bitta');
// Xato: keyingi tekshiruvda o'sha video qayta yuboriladi, navbat siljimaydi
fail = true;
assert.equal(await channelVideoTick(db, api, ['@sellzen'], 'https://sellzen.uz', 'sellzenbot', at(1, 19)), 0);
fail = false;
assert.equal(await channelVideoTick(db, api, ['@sellzen'], 'https://sellzen.uz', 'sellzenbot', at(1, 19, 7)), 1);
assert.equal(calls.at(-1)!.b.video, `https://sellzen.uz/ig/reels/${VIDEO_SERIES[1]!.n}.mp4`);
assert.equal(nextChannelVideo(db, '@sellzen')?.n, VIDEO_SERIES[2]!.n);
assert.ok(channelVideoCaption(VIDEO_SERIES[0]!, null).length <= 1024);
console.log('channelVideo: OK');
