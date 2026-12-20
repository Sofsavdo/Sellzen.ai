import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createDb } from './db';
import { DAILY_KINDS } from './dailyPost';
import {
  COPY, buildIgPost, currentToken, ensureInstagramTables, hookOf, igAdminView, igAnalytics, igConfigFromEnv, igPostNow, igSettings, igTick,
  cleanToken, resolveAccount, type IgApi, IG_ROTATION, STORY_ORDER, buildIgStory, igKindForDay, igStoryNow, parseBreakdown, postStory, syncStories, type IgKind,
  pickQuestion, postToInstagram, refreshTokenIfDue, tokenKind, updateIgSettings, type Fetch, type IgConfig, VIDEO_SERIES, videoTick, VIDEO_SERIES2, videoTick2,
} from './instagram';

const DAY = 86_400_000;
const at = (day: number, hourTz = 20, min = 2) => Date.UTC(2026, 11, 17 + day, hourTz - 5, min);

// Matn va rasmlar: har tur uchun karta bor, har rasm fayli mavjud, savollar 4 variantli va to'g'ri javob ichida
for (const k of DAILY_KINDS) {
  if (k === 'q_blank' || k === 'q_tr') assert.ok(COPY.questions.filter((q) => q.kind === k).length >= 10, `${k}: savollar yetarli`);
  else assert.ok(COPY.cta.some((c) => c.kind === k), `${k}: karta bor`);
}
for (const c of COPY.cta) assert.ok(existsSync(new URL(`../public/ig/${c.file}`, import.meta.url)), `rasm bor: ${c.file}`);
for (const q of COPY.questions) {
  assert.ok(existsSync(new URL(`../public/ig/q/${q.id}.jpg`, import.meta.url)), `savol rasmi bor: ${q.id}`);
  assert.equal(q.options.length, 4); assert.ok(q.correct >= 0 && q.correct < 4);
}
assert.equal(new Set(COPY.questions.map((q) => q.id)).size, COPY.questions.length, 'savol id lari takrorlanmaydi');
const img = (f: string) => existsSync(new URL(`../public/ig/${f}`, import.meta.url));
for (const f of COPY.features) assert.ok(img(f.file) && img(`s/f-${f.key}.jpg`), `imkoniyat rasmi: ${f.key}`);
for (const f of COPY.facts) assert.ok(img(`x/${f.id}.jpg`) && img(`s/x-${f.id}.jpg`), `fakt rasmi: ${f.id}`);
for (const q of COPY.storyQuestions) { assert.ok(img(`s/q-${q.id}.jpg`) && img(`s/a-${q.id}.jpg`), `stories savoli: ${q.id}`); assert.ok(q.correct >= 0 && q.correct < q.options.length); }
for (const [n, list] of [['facts', COPY.facts], ['storyQuestions', COPY.storyQuestions], ['features', COPY.features]] as const) { const ids = list.map((x: { id?: string; key?: string }) => x.id ?? x.key); assert.equal(new Set(ids).size, ids.length, `${n}: takrorlangan id`); }
for (const f of COPY.follow) assert.ok(img(`s/follow-${f.key}.jpg`), `kuzatish kartasi: ${f.key}`);
// Instagram navbati: imkoniyat va faktlar bor, ketma-ket ikki kun bir xil emas
assert.ok(IG_ROTATION.includes('feature') && IG_ROTATION.includes('fact'));
IG_ROTATION.forEach((k, i) => assert.notEqual(k, IG_ROTATION[(i + 1) % IG_ROTATION.length], `navbat ${i}`));
assert.equal(igKindForDay(at(0)), IG_ROTATION[Math.floor((at(0) + 5 * 3_600_000) / DAY) % IG_ROTATION.length]);
// Stories: kuniga 5 xil (fakt, savol, imkoniyat, javob, kuzatish), hammasi 1080×1920 kartalar s/ papkasida
const st = STORY_ORDER.map((_, i) => buildIgStory(i, at(0)));
assert.deepEqual(st.map((x) => x.kind), ['s_fact', 's_q', 's_feature', 's_answer', 's_follow']);
for (const x of st) { assert.ok(x.image.startsWith('s/') && img(x.image), x.image); assert.equal(x.caption, ''); assert.ok(x.hook); }
assert.equal(st[1]!.hookId.split(':')[1], st[3]!.hookId.split(':')[1], 'javob — o‘sha kungi savolniki');

// Sozlama: ulanmagan; token turi; standart — o'chiq, 20:00
assert.equal(igConfigFromEnv({}), null);
const cfg = igConfigFromEnv({ INSTAGRAM_ACCESS_TOKEN: ' IGAAtest ', PUBLIC_URL: 'https://sellzen.uz/' })!;
assert.deepEqual(cfg, { token: 'IGAAtest', userId: undefined, publicUrl: 'https://sellzen.uz', version: 'v23.0' });
assert.equal(tokenKind('EAAB123'), 'facebook'); assert.equal(tokenKind('IGAA123'), 'instagram');

const db = createDb(':memory:');
ensureInstagramTables(db);
assert.deepEqual(igSettings(db), { enabled: false, hours: [20], stories: true, storyHours: [9, 12, 15, 18, 21], videos: true }, 'standart: o‘chiq, yoqilsa 1 post + 5 stories');
assert.throws(() => updateIgSettings(db, { hours: [25] }), /0–23/);
assert.deepEqual(updateIgSettings(db, { hours: [20, 10] }), { enabled: false, hours: [10, 20], stories: true, storyHours: [9, 12, 15, 18, 21], videos: true });
assert.throws(() => updateIgSettings(db, { storyHours: [1, 2, 3, 4, 5, 6, 7, 8, 9] }), /8/);
assert.deepEqual(updateIgSettings(db, { stories: false, storyHours: [21, 9] }).storyHours, [9, 21]);
updateIgSettings(db, { stories: true, storyHours: [9, 12, 15, 18, 21] });
updateIgSettings(db, { hours: [20] });

// Post matni: hook birinchi qatorda, havola yo'q (Instagram'da bosilmaydi), hashtaglar 30 tadan kam, 2200 belgidan qisqa
for (const k of [...DAILY_KINDS, 'feature', 'fact'] as IgKind[]) {
  const p = buildIgPost(k, { now: at(0), slot: 0, recentQuestions: [], prevAnswer: 'B) too — This bag is too heavy for me.' });
  assert.equal(hookOf(p.caption), p.hook, `${k}: hook birinchi qatorda`);
  assert.ok(!/https?:\/\//.test(p.caption), `${k}: havola yo‘q`);
  assert.ok(p.caption.length < 2200 && (p.caption.match(/#/g) ?? []).length < 30);
  assert.match(p.caption, /Oldingi savol javobi: B\) too/);
  assert.ok(p.caption.includes(COPY.text.follow), `${k}: kuzatishga chorlov`);
  assert.ok(img(p.image), `${k}: rasm bor`);
  if (p.q) { assert.match(p.caption, /A\) .*\nB\) .*\nC\) .*\nD\) /); assert.equal(p.image, `q/${p.q.id}.jpg`); }
}
// Savollar takrorlanmaydi; hammasi ishlatilgach eng uzoq ishlatilmagani qaytadi
const blanks = COPY.questions.filter((q) => q.kind === 'q_blank').map((q) => q.id);
assert.equal(pickQuestion('q_blank', []).id, blanks[0]);
assert.equal(pickQuestion('q_blank', [blanks[0]!]).id, blanks[1]);
assert.equal(pickQuestion('q_blank', [...blanks].reverse()).id, blanks[0], 'hammasi ishlatilgan: eng eskisi');

// Soxta Meta API
type Call = { method: string; url: string; body?: string };
function fakeMeta(opts: { failMedia?: boolean; failPublish?: boolean; insights?: Record<string, number> } = {}) {
  const calls: Call[] = [];
  let n = 0;
  const f: Fetch = async (url, init) => {
    calls.push({ method: init?.method ?? 'GET', url, body: init?.body });
    const u = new URL(url);
    const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b });
    const bad = (m: string) => ({ ok: false, status: 400, json: async () => ({ error: { message: m, code: 100 } }) });
    if (u.pathname.endsWith('/me')) return ok({ id: 'app1', user_id: '1784', username: 'sellzen.uz' });
    if (u.pathname.endsWith('/1784') && init?.method !== 'POST') return ok({ username: 'sellzen.uz', followers_count: 1200, media_count: 40 });
    if (u.pathname.endsWith('/1784/media') && init?.method === 'POST') return opts.failMedia ? bad('Invalid image') : ok({ id: `c${++n}` });
    if (/\/c\d+$/.test(u.pathname)) return ok({ status_code: 'FINISHED' });
    if (u.pathname.endsWith('/media_publish')) return opts.failPublish ? Promise.reject(new Error('socket hang up')) : ok({ id: `m${n}` });
    if (/\/m\d+$/.test(u.pathname)) return ok({ permalink: `https://www.instagram.com/p/X${n}/` });
    if (u.pathname.endsWith('/1784/media')) return ok({ data: [
      { id: 'm1', caption: 'Ingliz tiling qaysi darajada?\n\nmatn', media_type: 'IMAGE', media_product_type: 'FEED', timestamp: new Date(at(0)).toISOString(), permalink: 'https://www.instagram.com/p/X1/', like_count: 5, comments_count: 1 },
      { id: 'r9', caption: '3 ta xato\nreel', media_type: 'VIDEO', media_product_type: 'REELS', timestamp: new Date(at(-1)).toISOString(), permalink: 'https://www.instagram.com/reel/R9/' },
      { id: 's1', caption: 'story', media_type: 'IMAGE', media_product_type: 'STORY', timestamp: new Date(at(0)).toISOString() },
    ] });
    const bd = (rs: [string, number][]) => ok({ data: [{ name: u.searchParams.get('metric'), total_value: { breakdowns: [{ results: rs.map(([k, v]) => ({ dimension_values: [k], value: v })) }] } }] });
    if (u.pathname.endsWith('/1784/stories')) return ok({ data: [{ id: 'st1', media_type: 'IMAGE', timestamp: new Date(at(0, 9)).toISOString() }] });
    if (u.pathname.endsWith('/collaborators')) return ok({ data: u.pathname.includes('/r9/') ? [{ username: 'partner.uz', invite_status: 'Accepted' }] : [] });
    if (u.searchParams.get('breakdown') === 'follow_type') return bd([['FOLLOWER', 700], ['NON_FOLLOWER', 200]]);
    if (u.searchParams.get('breakdown') === 'story_navigation_action_type') return bd([['tap_forward', 60], ['tap_exit', 40], ['tap_back', 5]]);
    if (u.searchParams.get('metric') === 'follower_demographics') return bd(u.searchParams.get('breakdown') === 'city' ? [['Fergana', 300], ['Tashkent', 500]] : []);
    if (u.pathname.endsWith('/1784/insights')) return ok({ data: [{ name: 'reach', total_value: { value: 900 } }, { name: 'profile_views', total_value: { value: 40 } }] });
    if (u.pathname.endsWith('/insights')) {
      const metric = u.searchParams.get('metric') ?? '';
      if (metric.includes('profile_visits')) return bad('metric not supported'); // birinchi ro'yxat rad etilsa — asosiy ro'yxat
      const vals = opts.insights ?? { reach: 500, saved: 20, shares: 5, likes: 30, comments: 3, views: 800 };
      return ok({ data: metric.split(',').filter((m) => m in vals).map((m) => ({ name: m, values: [{ value: vals[m] }] })) });
    }
    if (u.pathname.endsWith('/refresh_access_token')) return ok({ access_token: 'IGAAnew', expires_in: 5_184_000 });
    return bad(`unexpected ${u.pathname}`);
  };
  return { f, calls };
}
const sleep = async () => undefined;

// O'chiq: soatida ham post chiqmaydi, lekin tahlil yig'iladi
{
  const { f, calls } = fakeMeta();
  const r = await igTick(db, { cfg, fetch: f, sleep }, at(0));
  assert.deepEqual(r, { posted: false, story: false, synced: true });
  assert.ok(!calls.some((c) => c.method === 'POST'), 'o‘chiq: hech narsa nashr qilinmadi');
  const a = igAnalytics(db, at(0));
  assert.equal(a.account?.username, 'sellzen.uz'); assert.equal(a.followers.now, 1200);
  assert.equal(a.media.length, 2, 'story hisobga olinmaydi');
  assert.equal(a.media.find((m) => m.mediaId === 'r9')?.type, 'REELS');
  assert.equal(a.media[0]!.saveRate, 4, 'saqlash ulushi: 20/500 = 4%');
  assert.equal(a.days[0]?.reach, 900);
  assert.equal(a.hooks[0]?.hook, 'Ingliz tiling qaysi darajada?');
  // Collab, qamrov manbai, auditoriya, format va manba kesimlari
  assert.deepEqual(a.media.find((m) => m.mediaId === 'r9')?.collab, ['partner.uz']);
  assert.equal(a.collabApi, 'ok');
  assert.deepEqual(a.reachSplit, { followers: 700, nonFollowers: 200, nonFollowerPct: 22.22 });
  assert.equal(a.demographics?.city?.[0]?.key, 'Tashkent');
  assert.deepEqual(a.sources.map((x) => x.key).sort(), ['collab', 'manual']);
  assert.deepEqual(a.formats.map((x) => x.key).sort(), ['IMAGE', 'REELS']);
  assert.equal(a.summary.posts, 2);
  const codes = a.tips.map((t) => t.code);
  assert.ok(codes.includes('no_data') && codes.includes('non_followers_low') && codes.includes('story_none'), codes.join(','));
  assert.deepEqual(parseBreakdown({}), []);
}

// Yoqilgan: 20:00 da bitta post, xuddi shu soatda qayta tekshiruvda ikkinchisi chiqmaydi
updateIgSettings(db, { enabled: true });
{
  const { f, calls } = fakeMeta();
  const r = await igTick(db, { cfg, fetch: f, sleep }, at(0, 20, 7));
  assert.equal(r.posted, true);
  const create = calls.find((c) => c.method === 'POST' && c.url.endsWith('/1784/media'))!;
  const body = new URLSearchParams(create.body);
  const kind = igKindForDay(at(0), 0, 1);
  const expected = buildIgPost(kind, { now: at(0), slot: 0, recentQuestions: [] });
  assert.equal(body.get('image_url'), `https://sellzen.uz/ig/${expected.image}`);
  assert.equal(hookOf(body.get('caption')), expected.hook);
  assert.ok(create.url.startsWith('https://graph.instagram.com/v23.0/'), 'Instagram tokeni — graph.instagram.com');
  assert.equal((await igTick(db, { cfg, fetch: f, sleep }, at(0, 20, 12))).posted, false, 'bir soatda bitta post');
  assert.equal(calls.filter((c) => c.url.endsWith('/media_publish')).length, 1);
  assert.equal((await igTick(db, { cfg, fetch: f, sleep }, at(0, 16))).posted, false, 'boshqa soatda chiqmaydi');
}

// Stories: yoqilganda 09:00 da bitta stories (matnsiz, media_type=STORIES), qayta tekshiruvda takrorlanmaydi; o'chirilsa chiqmaydi
{
  const { f, calls } = fakeMeta();
  const r = await igTick(db, { cfg, fetch: f, sleep }, at(1, 9, 3));
  assert.equal(r.story, true); assert.equal(r.posted, false);
  const create = new URLSearchParams(calls.find((c) => c.method === 'POST' && c.url.endsWith('/1784/media'))!.body);
  assert.equal(create.get('media_type'), 'STORIES'); assert.equal(create.get('caption'), null);
  assert.equal(create.get('image_url'), `https://sellzen.uz/ig/${buildIgStory(0, at(1, 9)).image}`);
  assert.equal((db.prepare("SELECT surface FROM ig_posts WHERE slot_key=?").get(`s:2026-12-18#0`) as any)?.surface, 'story');
  assert.equal((await igTick(db, { cfg, fetch: f, sleep }, at(1, 9, 30))).story, false, 'bir soatda bitta stories');
  updateIgSettings(db, { stories: false });
  assert.equal((await igTick(db, { cfg, fetch: f, sleep }, at(1, 12, 3))).story, false, 'stories o‘chiq');
  updateIgSettings(db, { stories: true });
  const n = await igStoryNow(db, { cfg, fetch: f, sleep }, at(1, 13));
  assert.equal(n.posted, true);
  assert.equal((db.prepare('SELECT kind FROM ig_posts WHERE id=?').get(n.id!) as any).kind, buildIgStory(STORY_ORDER.indexOf('s_feature'), at(1, 13)).kind, '13:00 dan keyingi slot — 15:00 (imkoniyat)');
  // Stories tahlili: qamrov va chiqib ketish ulushi
  await syncStories(db, { cfg, fetch: f, sleep }, at(1, 14));
  const s1 = igAnalytics(db, at(1, 14)).stories.find((x) => x.mediaId === 'st1')!;
  assert.deepEqual([s1.reach, s1.tapForward, s1.exits, s1.exitRate], [500, 60, 40, 8]);
  assert.ok(igAdminView(db, cfg, at(1, 14)).storyPreview.length === 5);
}

// Xato: rasm rad etilsa — «failed», 3 martagacha qayta urinadi; nashr javobi kelmasa — «unknown», qayta urinilmaydi (ikki marta chiqmasin)
{
  const { f } = fakeMeta({ failMedia: true });
  for (let i = 0; i < 4; i++) await postToInstagram(db, { cfg, fetch: f, sleep }, 'test#fail', 'mock', 0, at(1));
  const row = db.prepare("SELECT status, attempts, error FROM ig_posts WHERE slot_key='test#fail'").get() as any;
  assert.deepEqual([row.status, row.attempts], ['failed', 3]); assert.match(row.error, /Invalid image/);
  const v = igAdminView(db, cfg, at(1));
  assert.match(v.lastError?.message ?? '', /Invalid image/);
  const { f: f2 } = fakeMeta({ failPublish: true });
  const r = await postToInstagram(db, { cfg, fetch: f2, sleep }, 'test#unknown', 'iq', 0, at(1));
  assert.equal(r.posted, false);
  assert.equal((db.prepare("SELECT status FROM ig_posts WHERE slot_key='test#unknown'").get() as any).status, 'unknown');
  assert.deepEqual(await postToInstagram(db, { cfg, fetch: f2, sleep }, 'test#unknown', 'iq', 0, at(1)), { posted: false });
}

// Savol posti chiqqach, keyingi postda javobi yoziladi (bir marta)
{
  const { f, calls } = fakeMeta();
  await postToInstagram(db, { cfg, fetch: f, sleep }, 'q#1', 'q_tr', 0, at(2));
  const q = JSON.parse((db.prepare("SELECT q FROM ig_posts WHERE slot_key='q#1'").get() as any).q);
  await postToInstagram(db, { cfg, fetch: f, sleep }, 'q#2', 'lesson', 0, at(3));
  const cap2 = new URLSearchParams(calls.filter((c) => c.method === 'POST' && c.url.endsWith('/1784/media')).at(-1)!.body).get('caption')!;
  assert.ok(cap2.includes(`Oldingi savol javobi: ${q.letter}) ${q.answer}`));
  await postToInstagram(db, { cfg, fetch: f, sleep }, 'q#3', 'iq', 0, at(4));
  const cap3 = new URLSearchParams(calls.filter((c) => c.method === 'POST' && c.url.endsWith('/1784/media')).at(-1)!.body).get('caption')!;
  assert.ok(!cap3.includes('Oldingi savol javobi'), 'javob bir marta aytiladi');
  // Keyingi savol boshqasi
  await postToInstagram(db, { cfg, fetch: f, sleep }, 'q#4', 'q_tr', 0, at(5));
  const q4 = JSON.parse((db.prepare("SELECT q FROM ig_posts WHERE slot_key='q#4'").get() as any).q);
  assert.notEqual(q4.id, q.id);
}

// Qo'lda «hozir chiqarish» namunadagi tur bilan
{
  const { f } = fakeMeta();
  const v = igAdminView(db, cfg, at(6, 12));
  assert.equal(v.preview.hour, 20); assert.equal(v.preview.image.startsWith('/ig/'), true);
  const r = await igPostNow(db, { cfg, fetch: f, sleep }, at(6, 12));
  assert.equal(r.posted, true);
  assert.equal((db.prepare('SELECT kind FROM ig_posts WHERE id=?').get(r.id!) as any).kind, v.preview.kind);
}

// Tahlil: bizning postlar hook_id bo'yicha guruhlanadi, tur kesimi
{
  const { f } = fakeMeta({ insights: { reach: 1000, saved: 50, shares: 10, likes: 60, comments: 5 } });
  db.prepare("UPDATE ig_state SET at=0 WHERE key='last_sync'").run();
  await igTick(db, { cfg, fetch: f, sleep }, at(7, 9));
  const a = igAnalytics(db, at(7, 9));
  const ours = a.media.filter((m) => m.ours);
  assert.ok(ours.length >= 1 && ours.every((m) => m.hookId));
  assert.equal(a.media.find((m) => m.mediaId === 'm1')?.metrics.reach, 1000);
  assert.ok(a.kinds.length >= 1);
}

// Token: Instagram tokeni 7 kundan keyin yangilanadi va bazada saqlanadi; Railway'da yangi token qo'yilsa — o'sha
{
  const db2 = createDb(':memory:'); ensureInstagramTables(db2);
  const { f } = fakeMeta();
  assert.equal(currentToken(db2, 'IGAAold', at(0)).token, 'IGAAold');
  assert.equal(await refreshTokenIfDue(db2, 'IGAAold', f, at(3)), false, '7 kun o‘tmagan');
  assert.equal(await refreshTokenIfDue(db2, 'IGAAold', f, at(8)), true);
  assert.equal(currentToken(db2, 'IGAAold', at(8)).token, 'IGAAnew');
  assert.equal(currentToken(db2, 'IGAAother', at(9)).token, 'IGAAother', 'Railway token almashsa');
  assert.equal(await refreshTokenIfDue(db2, 'EAAfacebook', f, at(30)), false, 'Facebook tokeni yangilanmaydi');
}

// Facebook (Page) tokeni: graph.facebook.com, sahifaga ulangan Instagram akkaunti topiladi
{
  const db3 = createDb(':memory:'); ensureInstagramTables(db3);
  const calls: string[] = [];
  const f: Fetch = async (url, init) => {
    calls.push(url); const u = new URL(url);
    const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b });
    if (u.pathname.endsWith('/me/accounts')) return ok({ data: [{ name: 'Sahifa' }, { name: 'Sellzen', instagram_business_account: { id: '9001', username: 'sellzen.uz' } }] });
    if (u.pathname.endsWith('/9001') && init?.method !== 'POST') return ok({ username: 'sellzen.uz', followers_count: 10 });
    if (u.pathname.endsWith('/9001/media') && init?.method === 'POST') return ok({ id: 'c1' });
    if (u.pathname.endsWith('/c1')) return ok({ status_code: 'FINISHED' });
    if (u.pathname.endsWith('/media_publish')) return ok({ id: 'm1' });
    return ok({});
  };
  const fb: IgConfig = { token: 'EAAxyz', publicUrl: 'https://sellzen.uz', version: 'v23.0' };
  assert.equal((await postToInstagram(db3, { cfg: fb, fetch: f, sleep }, 'fb#1', 'blitz', 0, at(0))).posted, true);
  assert.ok(calls.every((c) => c.startsWith('https://graph.facebook.com/v23.0/')));
}

// Token nusxalashdagi ortiqcha belgilar; Facebook tokenida sahifa topilmasa aniq xato, INSTAGRAM_USER_ID bilan ishlaydi
assert.equal(cleanToken(' "IGAA12\n34" '), 'IGAA1234');
assert.equal(cleanToken('Bearer EAAB12'), 'EAAB12');
assert.equal(igConfigFromEnv({ INSTAGRAM_ACCESS_TOKEN: "'EAAx'" })!.token, 'EAAx');
{
  const dbA = createDb(':memory:'); ensureInstagramTables(dbA);
  const seen: string[] = [];
  const noPages: IgApi = async (_m, path, params) => {
    seen.push(`${path}?${params?.fields ?? ''}`);
    if (path === '/me/accounts') return { data: [{ name: 'Sellzen' }] };
    if (path === '/me') return { id: 'fbuser' };
    return { username: 'sellzen.ai', followers_count: 10, media_count: 2 };
  };
  await assert.rejects(resolveAccount(dbA, noPages, {}, 'EAAx'), /Facebook token \(EAA…\): 1 page\(s\) visible.*INSTAGRAM_USER_ID/);
  const acc = await resolveAccount(dbA, noPages, { userId: '17841464446018244' }, 'EAAx');
  assert.deepEqual(acc, { id: '17841464446018244', username: 'sellzen.ai', followers: 10, mediaCount: 2 });
  const linked: IgApi = async (_m, path) => path === '/me/accounts'
    ? { data: [{ name: 'A' }, { name: 'B', connected_instagram_account: { id: '178' } }] } : { username: 'x' };
  assert.equal((await resolveAccount(dbA, linked, {}, 'EAAx', Date.now(), true)).id, '178');
  const pageTok: IgApi = async (_m, path) => { if (path === '/me/accounts') throw new Error('nonexisting field'); return path === '/me' ? { instagram_business_account: { id: '179' } } : { username: 'y' }; };
  assert.equal((await resolveAccount(dbA, pageTok, {}, 'EAAx', Date.now(), true)).id, '179');
  const igMe: IgApi = async (_m, path) => path === '/me' ? { id: '180', username: 'z' } : { username: 'z' };
  assert.equal((await resolveAccount(dbA, igMe, {}, 'IGAAx', Date.now(), true)).id, '180');
}

// Video seriya: 19:00 da Reels (video_url, REELS, lentaga ham), 19:30 da o'sha video story'da; ertasi kuni navbatdagisi; o'chirilsa chiqmaydi
{
  for (const v of VIDEO_SERIES) assert.ok(existsSync(new URL(`../public/ig/reels/${v.n}.mp4`, import.meta.url)), `reels/${v.n}.mp4 bor`);
  assert.equal(igSettings(db).videos, true, 'video seriya standart holatda yoqiq');
  const { f, calls } = fakeMeta();
  const r = await igTick(db, { cfg, fetch: f, sleep }, at(2, 19, 3));
  assert.equal(r.posted, true);
  const reel = new URLSearchParams(calls.filter((c) => c.method === 'POST' && c.url.endsWith('/1784/media')).at(-1)!.body);
  assert.equal(reel.get('media_type'), 'REELS'); assert.equal(reel.get('share_to_feed'), 'true');
  assert.equal(reel.get('video_url'), `https://sellzen.uz/ig/reels/${VIDEO_SERIES[0]!.n}.mp4`);
  assert.equal(hookOf(reel.get('caption')), VIDEO_SERIES[0]!.hook);
  assert.equal((await igTick(db, { cfg, fetch: f, sleep }, at(2, 19, 10))).posted, false, 'kuniga bitta Reels');
  const st = await igTick(db, { cfg, fetch: f, sleep }, at(2, 19, 33));
  assert.equal(st.story, true);
  const story = new URLSearchParams(calls.filter((c) => c.method === 'POST' && c.url.endsWith('/1784/media')).at(-1)!.body);
  assert.equal(story.get('media_type'), 'STORIES'); assert.equal(story.get('video_url'), reel.get('video_url')); assert.equal(story.get('caption'), null);
  assert.equal((await igTick(db, { cfg, fetch: f, sleep }, at(2, 19, 40))).story, false, 'story bir marta');
  await igTick(db, { cfg, fetch: f, sleep }, at(3, 19, 3));
  const next = new URLSearchParams(calls.filter((c) => c.method === 'POST' && c.url.endsWith('/1784/media')).at(-1)!.body);
  assert.equal(next.get('video_url'), `https://sellzen.uz/ig/reels/${VIDEO_SERIES[1]!.n}.mp4`, 'ertasi kuni navbatdagi video');
  updateIgSettings(db, { videos: false });
  assert.equal((await igTick(db, { cfg, fetch: f, sleep }, at(4, 19, 3))).posted, false, 'video seriya o‘chiq');
  updateIgSettings(db, { videos: true });
}


// Reels 19:00 da chiqmasa (API vaqtincha bloklangan): 3 urinishdan keyin ham 30 daqiqadan so'ng yana uriniladi, 23:00 gacha
{
  const bad = fakeMeta({ failMedia: true });
  for (const m of [3, 8, 13]) assert.equal((await videoTick(db, { cfg, fetch: bad.f, sleep }, at(5, 19, m))).reel, false);
  const row = () => db.prepare("SELECT status, attempts FROM ig_posts WHERE slot_key='v:2026-12-22'").get() as { status: string; attempts: number };
  assert.deepEqual({ ...row() }, { status: 'failed', attempts: 3 });
  const before = bad.calls.length;
  await videoTick(db, { cfg, fetch: bad.f, sleep }, at(5, 19, 30));
  assert.equal(bad.calls.length, before, '30 daqiqa o‘tmaguncha qayta urinilmaydi');
  const good = fakeMeta();
  assert.equal((await videoTick(db, { cfg, fetch: good.f, sleep }, at(5, 19, 45))).reel, true, 'blok ochilgach o‘sha kuni chiqadi');
  assert.equal(row().status, 'published');
  const bad2 = fakeMeta({ failMedia: true });
  for (const m of [3, 8, 13]) await videoTick(db, { cfg, fetch: bad2.f, sleep }, at(6, 19, m));
  const n2 = bad2.calls.length;
  await videoTick(db, { cfg, fetch: bad2.f, sleep }, at(6, 23, 10));
  assert.equal(bad2.calls.length, n2, '23:00 dan keyin qayta urinilmaydi');
  await videoTick(db, { cfg, fetch: bad2.f, sleep }, at(6, 21, 0));
  assert.ok(bad2.calls.length > n2, '21:00 da yana bir urinish');
}

// Video seriya 2: har kuni 15:00 da Reels (lentaga ham), story'siz; 19:00 seriyasiga xalal bermaydi; chiqmasa 19:00 gacha qayta uriniladi
{
  assert.equal(VIDEO_SERIES2.length, 15);
  for (const v of VIDEO_SERIES2) assert.ok(existsSync(new URL(`../public/ig/reels2/${v.n}.mp4`, import.meta.url)), `reels2/${v.n}.mp4 bor`);
  const { f, calls } = fakeMeta();
  const media = () => calls.filter((c) => c.method === 'POST' && c.url.endsWith('/1784/media'));
  assert.equal((await videoTick2(db, { cfg, fetch: f, sleep }, at(10, 14, 50))).reel, false, '15:00 dan oldin chiqmaydi');
  assert.equal((await igTick(db, { cfg, fetch: f, sleep }, at(10, 15, 2))).posted, true);
  const p1 = new URLSearchParams(media().at(-1)!.body);
  assert.equal(p1.get('media_type'), 'REELS'); assert.equal(p1.get('share_to_feed'), 'true');
  assert.equal(p1.get('video_url'), `https://sellzen.uz/ig/reels2/${VIDEO_SERIES2[0]!.n}.mp4`);
  assert.equal(hookOf(p1.get('caption')), VIDEO_SERIES2[0]!.hook);
  const n1 = media().length;
  await igTick(db, { cfg, fetch: f, sleep }, at(10, 15, 40));
  await igTick(db, { cfg, fetch: f, sleep }, at(10, 16, 10));
  assert.equal(media().length, n1, 'kuniga bitta, story yo‘q');
  await igTick(db, { cfg, fetch: f, sleep }, at(11, 15, 1));
  assert.equal(new URLSearchParams(media().at(-1)!.body).get('video_url'), `https://sellzen.uz/ig/reels2/${VIDEO_SERIES2[1]!.n}.mp4`, 'ertasi kuni navbatdagisi');
  const bad = fakeMeta({ failMedia: true });
  for (const m of [3, 8, 13]) await videoTick2(db, { cfg, fetch: bad.f, sleep }, at(12, 15, m));
  const good = fakeMeta();
  assert.equal((await videoTick2(db, { cfg, fetch: good.f, sleep }, at(12, 15, 50))).reel, true, 'blok ochilgach o‘sha kuni chiqadi');
  assert.equal(new URLSearchParams(good.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/1784/media')).at(-1)!.body).get('video_url'), `https://sellzen.uz/ig/reels2/${VIDEO_SERIES2[2]!.n}.mp4`);
  const bad2 = fakeMeta({ failMedia: true });
  for (const m of [3, 8, 13]) await videoTick2(db, { cfg, fetch: bad2.f, sleep }, at(13, 15, m));
  const n2 = bad2.calls.length;
  await videoTick2(db, { cfg, fetch: bad2.f, sleep }, at(13, 19, 30));
  assert.equal(bad2.calls.length, n2, '19:00 dan keyin qayta urinilmaydi');
}

console.log('instagram: OK');
