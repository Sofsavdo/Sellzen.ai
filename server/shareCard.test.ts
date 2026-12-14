// Natija kartasi (Telegram xabari): rasm faqat JPEG, havola faqat o'z saytimiz, eski rasm o'chadi.
import assert from 'node:assert/strict';
import { ShareCardStore, ownLink, preparedBody, CARD_MAX_BYTES } from './shareCard';

const jpeg = (n = 500) => { const b = Buffer.alloc(n, 1); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return b; };
let now = 0;
const s = new ShareCardStore(() => now);
const k = s.put(jpeg());
assert.ok(k && /^[\w-]{16}$/.test(k));
assert.equal(s.get(k!)?.length, 500);
assert.equal(s.put(Buffer.from('not a jpeg, but long enough to pass the size check'.repeat(5))), null);
assert.equal(s.put(jpeg(CARD_MAX_BYTES + 1)), null);
now += 25 * 3600_000;
assert.equal(s.get(k!), null, '24 soatdan keyin o‘chadi');
for (let i = 0; i < 200; i++) s.put(jpeg());
assert.ok(s.size <= 150, 'xotira cheklangan');

const hosts = ['sellzen.uz', 'www.sellzen.uz'];
assert.equal(ownLink('https://sellzen.uz/?ref=a#/games/iq?c=1', hosts), 'https://sellzen.uz/?ref=a#/games/iq?c=1');
assert.equal(ownLink('https://evil.example/#/x', hosts), null);
assert.equal(ownLink('http://sellzen.uz/', hosts), null);
assert.equal(ownLink(42, hosts), null);

const body = preparedBody(7, 'abc', 'https://sellzen.uz/api/games/share-card/abc.jpg', { text: 'Mendan  o‘ta\nolasanmi?', url: 'https://sellzen.uz/', button: 'O‘ynash' });
assert.equal(body.user_id, 7);
assert.equal(body.result.type, 'photo');
assert.equal(body.result.caption, 'Mendan o‘ta olasanmi?\n\nhttps://sellzen.uz/');
assert.deepEqual(body.result.reply_markup.inline_keyboard[0]![0], { text: 'O‘ynash', url: 'https://sellzen.uz/' });
console.log('shareCard.test: OK');
