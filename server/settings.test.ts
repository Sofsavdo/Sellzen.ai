// Admin paneldagi limitlar: ustunlik (admin > Railway > standart), tekshiruv, qayta tiklash va darhol kuchga kirish.
import assert from 'node:assert/strict';
import { createDb, join, byToken, ApiError } from './db';
import { ensureSettings, listSettings, publicLimits, settingValue, updateSettings, SETTINGS } from './settings';
import { assessLimit } from './entitle';
import { freeLimitsFromEnv } from './freeQuota';
import { callMonthSeconds } from './callMinutes';
import { refXp, refPlanDays } from './referral';
import { liveConfigFromEnv, liveAllowance } from './live';
import { monthlyPrice } from './pricing';
import { creditMode } from './creatorLinks';

const db = createDb(':memory:');
const env = process.env;
for (const s of SETTINGS) delete env[s.key];
env.FREE_LESSONS_PER_DAY = '2'; // "Railway" qiymati
ensureSettings(db, env);

// Standart va Railway qiymati
assert.equal(settingValue('FREE_FIRST_DAY_LESSONS'), 3);
assert.equal(settingValue('FREE_LESSONS_PER_DAY'), 2);
const v0 = Object.fromEntries(listSettings(db).map((s) => [s.key, s]));
assert.equal(v0.FREE_LESSONS_PER_DAY!.source, 'env');
assert.equal(v0.FREE_FIRST_DAY_LESSONS!.source, 'default');

// So'rov tezligi cheklovi: standart 120/daq, admin 30–5000 oralig'ida o'zgartira oladi (admin paneldan)
assert.equal(settingValue('API_RATE_PER_MIN'), 120);
assert.throws(() => updateSettings(db, { API_RATE_PER_MIN: 10 }, null), ApiError);
assert.throws(() => updateSettings(db, { API_RATE_PER_MIN: 9000 }, null), ApiError);
updateSettings(db, { API_RATE_PER_MIN: 300 }, null);
assert.equal(settingValue('API_RATE_PER_MIN'), 300);
updateSettings(db, { API_RATE_PER_MIN: null }, null);
assert.equal(settingValue('API_RATE_PER_MIN'), 120);

// Admin qiymati Railway'dan ustun va darhol kuchga kiradi (serverni qayta ishga tushirmasdan)
const admin = byToken(db, join(db, 'Boss').token).id;
updateSettings(db, { FREE_LESSONS_PER_DAY: 4, PLAN_EXAM_WRITING: 15, COACH_CALL_MONTH_MINUTES: 90, REF_XP: 50, REF_PLAN_DAYS: 7, LIVE_FREE_WEEKLY_MINUTES: 8, PLAN_PRICE_EXAM: 109_000 }, admin);
assert.equal(freeLimitsFromEnv().perDay, 4);
assert.equal(assessLimit('exam', 'writing'), 15);
assert.equal(assessLimit('all', 'writing'), 20);
assert.equal(assessLimit(null, 'writing'), 0);
assert.equal(callMonthSeconds(), 90 * 60);
assert.equal(refXp(), 50);
assert.equal(refPlanDays(), 7);
assert.equal(monthlyPrice('exam'), 109_000);
const cfg = liveConfigFromEnv('k')!;
assert.equal(cfg.freeWeeklySeconds, 8 * 60, 'sozlama qiymati saqlanadi');
assert.equal(liveAllowance(cfg, { staff: false, subscriberLeftSec: 0, freeUsedWeekSec: 0 }), 0, 'lekin bepul jonli suhbat yopiq (2026-12-08): sozlama hisobga olinmaydi');
updateSettings(db, { LIVE_FREE_WEEKLY_MINUTES: 3 }, admin);
assert.equal(cfg.freeWeeklySeconds, 3 * 60, 'mavjud konfiguratsiya ham yangi qiymatni oladi');

// Mijozga e'lon qilinadigan raqamlar bir xil manbadan
const pub = publicLimits();
assert.equal(pub.plans.exam.writing, 15);
assert.equal(pub.plans.general.voiceMin, 90);
assert.equal(pub.free.lessonsPerDay, 4);
assert.equal(pub.passes.enabled, false, 'kun/hafta pass sotuvlari standart holatda o‘chiq');

// Saqlanadi: server qayta ishga tushganda bazadan o'qiladi
delete env.FREE_LESSONS_PER_DAY; delete env.PLAN_EXAM_WRITING;
ensureSettings(db, env);
assert.equal(settingValue('PLAN_EXAM_WRITING'), 15);

// Noto'g'ri qiymatlar rad etiladi va hech narsa yozilmaydi
for (const bad of [{ FREE_LESSONS_PER_DAY: -1 }, { FREE_LESSONS_PER_DAY: 1.5 }, { REF_XP: 151 }, { PLAN_PRICE_ALL: 500 }, { NOPE: 1 }, { FREE_LESSONS_PER_DAY: '3' }, {}]) {
  assert.throws(() => updateSettings(db, bad as Record<string, unknown>, admin), (e: unknown) => e instanceof ApiError && e.status === 400, JSON.stringify(bad));
}
assert.throws(() => updateSettings(db, { REF_XP: 10, FREE_LESSONS_PER_DAY: 999 }, admin));
assert.equal(refXp(), 50, 'qisman yozilmaydi');

// Qayta tiklash: admin qiymati o'chadi, Railway (server ishga tushgandagi) yoki standart qiymat qaytadi
updateSettings(db, { FREE_LESSONS_PER_DAY: null, REF_PLAN_DAYS: null }, admin);
assert.equal(settingValue('FREE_LESSONS_PER_DAY'), 2, 'Railway qiymati qaytdi');
assert.equal(refPlanDays(), 0);
assert.equal(Object.fromEntries(listSettings(db).map((s) => [s.key, s.source])).FREE_LESSONS_PER_DAY, 'env');

// Creator krediti (birinchi/oxirgi havola) — admin paneldan; admin > eski Railway o'zgaruvchisi > oxirgi havola
{
  assert.equal(settingValue('CREATOR_CREDIT_FIRST'), 0, 'standart — oxirgi havola'); assert.equal(creditMode(), 'last');
  updateSettings(db, { CREATOR_CREDIT_FIRST: 1 }, admin); assert.equal(creditMode(), 'first', 'admin birinchi havolani tanladi — darhol kuchga kirdi');
  assert.throws(() => updateSettings(db, { CREATOR_CREDIT_FIRST: 2 }, admin), ApiError, '0 yoki 1');
  updateSettings(db, { CREATOR_CREDIT_FIRST: null }, admin); assert.equal(creditMode(), 'last', 'admin qiymati o‘chirilsa — standart');
  assert.equal(creditMode({ CREATOR_ATTRIBUTION: 'first' } as NodeJS.ProcessEnv), 'first', 'eski Railway o‘zgaruvchisi hamon ishlaydi');
  assert.equal(creditMode({ CREATOR_ATTRIBUTION: 'first', CREATOR_CREDIT_FIRST: '0' } as NodeJS.ProcessEnv), 'last', 'admin sozlamasi Railway’dan ustun');
  assert.ok(listSettings(db).some((s) => s.key === 'CREATOR_CREDIT_FIRST' && s.group === 'creator'));
}
// Audit yozuvi
const audit = db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'settings.update'").get() as { n: number };
assert.ok(audit.n >= 3);

// Migratsiya: eski "kunlik bepul ovoz" 0 (o'chirilgan) bo'lsa — yangi haftalik ham o'chiq; boshqa qiymat ko'chirilmaydi (yangi standart 5)
{
  const { DatabaseSync } = await import('node:sqlite');
  for (const [old, want] of [[0, 0], [3, 0]] as const) {
    const m = new DatabaseSync(':memory:');
    m.exec('CREATE TABLE app_settings (key TEXT PRIMARY KEY, value REAL NOT NULL, updated_at INTEGER NOT NULL, updated_by INTEGER)');
    m.prepare("INSERT INTO app_settings VALUES ('LIVE_FREE_DAILY_MINUTES', ?, 1, NULL)").run(old);
    const e: NodeJS.ProcessEnv = {};
    ensureSettings(m, e);
    assert.equal(settingValue('LIVE_FREE_WEEKLY_MINUTES', e), want, `eski kunlik ${old} → haftalik ${want}`);
    assert.equal((m.prepare("SELECT COUNT(*) AS n FROM app_settings WHERE key = 'LIVE_FREE_DAILY_MINUTES'").get() as { n: number }).n, 0, 'eski qator o‘chirildi — migratsiya bir marta');
    if (old === 0) { m.prepare("DELETE FROM app_settings WHERE key = 'LIVE_FREE_WEEKLY_MINUTES'").run(); const e3: NodeJS.ProcessEnv = {}; ensureSettings(m, e3); assert.equal(settingValue('LIVE_FREE_WEEKLY_MINUTES', e3), 0, 'standart qiymat endi 0 (bepul jonli suhbat yopiq, 2026-12-08)'); }
  }
  const e2: NodeJS.ProcessEnv = { LIVE_FREE_DAILY_MINUTES: '0' }; const m2 = new DatabaseSync(':memory:'); ensureSettings(m2, e2);
  assert.equal(settingValue('LIVE_FREE_WEEKLY_MINUTES', e2), 0, 'Railway o‘zgaruvchisi 0 — o‘chiq qoladi');
}

// Tariflar v2: adminda saqlangan ESKI qiymatlar bir marta yangisiga o'tadi; saqlanmaganlar standartdan oladi; keyingi admin o'zgarishi saqlanadi
{
  const { DatabaseSync } = await import('node:sqlite');
  const m3 = new DatabaseSync(':memory:'); const e3: NodeJS.ProcessEnv = {};
  ensureSettings(m3, e3); // jadval hosil bo'ladi (belgi yoziladi)
  m3.prepare("DELETE FROM app_settings WHERE key = '_pricing_v2'").run();
  m3.prepare('INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, 1, NULL)').run('PLAN_ALL_VOICE_MINUTES', 120);
  m3.prepare('INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, 1, NULL)').run('PASS_WEEK_PRICE', 24900);
  m3.prepare('INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, 1, NULL)').run('PASS_DAY_PRICE', 0);
  const e4: NodeJS.ProcessEnv = {}; ensureSettings(m3, e4);
  assert.equal(settingValue('PLAN_ALL_VOICE_MINUTES', e4), 80, 'saqlangan eski qiymat yangilandi');
  assert.equal(settingValue('PASS_WEEK_PRICE', e4), 29900);
  assert.equal(settingValue('PREMIUM_DAILY_MINUTES', e4), 15, 'saqlanmagan — yangi standart');
  assert.equal(settingValue('PASS_DAY_PRICE', e4), 0, 'admin o‘chirgan nol narx migratsiya bilan qayta yoqilmaydi');
  updateSettings(m3, { PLAN_ALL_VOICE_MINUTES: 100 }, null, Date.now(), e4);
  const e5: NodeJS.ProcessEnv = {}; ensureSettings(m3, e5);
  assert.equal(settingValue('PLAN_ALL_VOICE_MINUTES', e5), 100, 'migratsiya ikkinchi marta ishlamaydi: adminning yangi qiymati saqlanadi');
  const pl = publicLimits(e5).plans; assert.equal(pl.premium.voiceDaily, 15); assert.equal(pl.premium.voiceMin, 450);
}
// «Tillar» tarifi: standart — to'lov o'chiq (0), admin 1 (ogohlantirish) / 2 (qulf) qiladi; narx sozlanadi
{
  const ml = createDb(); const el: NodeJS.ProcessEnv = {}; ensureSettings(ml, el);
  assert.equal(publicLimits(el).lang.paywall, 0, 'standart: A2+ hamma uchun ochiq');
  assert.equal(settingValue('PLAN_PRICE_LANG', el), 79_000);
  updateSettings(ml, { LANG_PAYWALL: 2, PLAN_PRICE_LANG: 59_000 }, null, Date.now(), el);
  assert.equal(publicLimits(el).lang.paywall, 2); assert.equal(settingValue('PLAN_PRICE_LANG', el), 59_000);
}
console.log('settings.test: OK');
