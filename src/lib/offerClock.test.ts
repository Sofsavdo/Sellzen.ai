import assert from 'node:assert/strict';
import { OFFER_HOURS, dayIndex, offerTick } from './offerClock';

const H = 3_600_000;
const at = (iso: string): number => Date.parse(iso); // Toshkent = UTC+5
const t0 = at('2026-12-08T09:00:00+05:00');

// Birinchi kirish: 12 soat
const a = offerTick(t0, null);
assert.equal(a.left, OFFER_HOURS * H);
// Boshqa bo'limga o'tib qaytish (1 soatdan keyin): taymer qaytadan boshlanmaydi, davom etadi
const b = offerTick(t0 + H, a.state);
assert.equal(b.left, 11 * H);
assert.deepEqual(b.state, a.state);
// Sahifani yangilash (yana 5 soat): davom etadi
assert.equal(offerTick(t0 + 6 * H, b.state).left, 6 * H);
// Muddat o'tgach, o'sha kun ichida — taymer yo'q va YANGILANMAYDI (kuniga ikki marta qayta boshlanmaydi)
const late = offerTick(at('2026-12-08T22:00:00+05:00'), a.state);
assert.equal(late.left, null);
assert.deepEqual(late.state, a.state);
// Ertasi kuni (muddat tugagan, yangi kun) — yangi 12 soatlik taymer
const next = offerTick(at('2026-12-09T08:00:00+05:00'), a.state);
assert.equal(next.left, 12 * H);
assert.equal(next.state.day, dayIndex(at('2026-12-09T08:00:00+05:00')));
// Tunda boshlangan taymer (20:00 → 08:00) ertasi kuni ertalab hali faol bo'lsa — davom etadi, yangilanmaydi
const n = offerTick(at('2026-12-08T20:00:00+05:00'), null);
assert.equal(offerTick(at('2026-12-09T02:00:00+05:00'), n.state).left, 6 * H);
// Buzilgan saqlangan qiymat — yangidan
assert.equal(offerTick(t0, { day: NaN, deadline: NaN }).left, 12 * H);
console.log('offerClock.test: OK');
