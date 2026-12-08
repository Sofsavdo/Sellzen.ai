import assert from 'node:assert/strict';
import { usesWindow, COURSES, courseTracks, DEFAULT_LIMITS as LIM, applyReset, applyUnlock, decide, emptyState, leftNow, nextReset, tashkentDay, weekKey, windowOf } from './freeRules';

// Toshkent kuni (boshqa hisoblar uchun): UTC 19:00 = Toshkent 00:00 (keyingi kun)
assert.equal(tashkentDay(Date.UTC(2026, 10, 18, 18, 59)), '2026-11-18');
assert.equal(tashkentDay(Date.UTC(2026, 10, 18, 19, 0)), '2026-11-19');
assert.equal(nextReset(Date.UTC(2026, 10, 18, 10, 0)), Date.UTC(2026, 10, 18, 19, 0));
assert.equal(weekKey(Date.UTC(2026, 10, 18, 10)), '2026-11-16', 'hafta dushanbadan');

const H = 3600_000, t0 = Date.UTC(2026, 10, 18, 8, 0); // 13:00 Toshkent
const L = { ...LIM, firstDay: 3, perDay: 2, windowHours: 5 };
let s = emptyState();
// Hali hech narsa ochilmagan: oyna yo'q, birinchi oyna limiti 3 ta
assert.equal(windowOf(s, 'ge', t0, L).start, null); assert.equal(leftNow(s, 'ge', t0, L), 3);
// 13:00 da kirdi — oyna 18:00 gacha; birinchi oynada 3 ta
for (const [k, id] of ['a1-u1-l1', 'a1-u1-l2', 'a1-u1-l3'].entries()) { const r = decide(s, 'ge', id, t0 + k * 10 * 60_000, L); assert.ok(r.ok, id); s = applyUnlock(s, 'ge', id, t0 + k * 10 * 60_000); }
const w = windowOf(s, 'ge', t0 + H, L);
assert.equal(w.left, 0); assert.equal(w.resetAt, t0 + 5 * H, 'taymer kirgan paytdan (13:00) +5 soat = 18:00');
const no = decide(s, 'ge', 'a1-u2-l1', t0 + H, L); assert.equal(no.ok, false); assert.equal(no.resetAt, t0 + 5 * H);
assert.deepEqual(decide(s, 'ge', 'a1-u1-l2', t0 + H, L).already, true, 'ochilgan dars — takrorlash bepul');
assert.ok(decide(s, 'ielts', 'ie-rs-l1', t0 + H, L).ok, 'boshqa kursning o‘z limiti bor');
// 18:00 dan keyin oyna yangilanadi: endi perDay = 2; kirilmasa limit TO'PLANMAYDI (ertasi kuni ham 2 ta)
const next = t0 + 20 * H;
assert.equal(leftNow(s, 'ge', next, L), 2, 'to‘planmaydi — faqat 2');
s = applyUnlock(s, 'ge', 'a1-u2-l1', next);
const w2 = windowOf(s, 'ge', next + 60_000, L);
assert.equal(w2.left, 1); assert.equal(w2.start, next, 'yangi oyna shu dars ochilgan paytdan boshlanadi');
s = applyUnlock(s, 'ge', 'a1-u2-l2', next + 30 * 60_000);
assert.equal(windowOf(s, 'ge', next + H, L).resetAt, next + 5 * H);
assert.equal(decide(s, 'ge', 'a1-u2-l3', next + H, L).ok, false);
assert.equal(applyUnlock(s, 'ge', 'a1-u1-l1', next), s, 'qayta ochish holatni o‘zgartirmaydi');
// Do'st krediti: oynani erta tugatadi, keyingi dars yangi oyna ochadi
const s2 = applyReset(s, 'ge', next + 2 * H);
assert.equal(leftNow(s2, 'ge', next + 2 * H, L), 2, 'reset — darhol yangi limit');
assert.equal(leftNow(s2, 'ielts', next + 2 * H, L), L.firstDay, 'reset boshqa kursga tegmaydi');
// Birinchi dars oynani boshlaydi: perDay=1 bo'lsa darhol taymer ma'lum
const one = { ...L, firstDay: 1, perDay: 1 };
const r1 = decide(emptyState(), 'sat', 'sat-rw', t0, one); assert.ok(r1.ok); assert.equal(r1.resetAt, t0 + 5 * H);
// Sozlanadigan chegaralar
assert.ok(decide(emptyState(), 'sat', 'sat-rw', t0, { ...LIM, firstDay: 0, perDay: 0 }).ok === false);
// Shadowing — alohida «kurs»: Starter ham, Exam ham to'liq ochadi; bepulga oynada cheklangan
assert.ok(COURSES.includes('shadow')); assert.deepEqual(courseTracks('shadow'), ['grammar', 'exam']); assert.deepEqual(courseTracks('ielts'), ['exam']);
assert.ok(decide(emptyState(), 'shadow', 'airport', t0, L).ok);
assert.ok(COURSES.includes('grammar')); assert.deepEqual(courseTracks('grammar'), ['grammar']); assert.ok(decide(emptyState(), 'grammar', 'gt5', t0, L).ok);
// AI baholash bepulga yopiq
assert.equal(LIM.writingPerWeek, 0); assert.equal(LIM.speakingPerWeek, 0);
// Qurilmadagi limit oynasi (Mashq): birinchi foydalanishdan 5 soat; to'planmaydi
{
  const w0 = usesWindow([], t0, 5, 5); assert.equal(w0.left, 5); assert.equal(w0.resetAt, null);
  const u = [t0, t0 + 10 * 60_000, t0 + 20 * 60_000, t0 + 30 * 60_000, t0 + 40 * 60_000];
  const w1 = usesWindow(u, t0 + H, 5, 5); assert.equal(w1.left, 0); assert.equal(w1.resetAt, t0 + 5 * H);
  const w2 = usesWindow(u, t0 + 5 * H, 5, 5); assert.equal(w2.left, 5, 'oyna tugadi — yangi 5 ta'); assert.deepEqual(w2.fresh, []);
  assert.equal(usesWindow(u.slice(0, 2), t0 + H, 5, 5).left, 3);
}
console.log('freeRules.test: OK');
