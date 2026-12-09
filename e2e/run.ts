// Brauzer E2E ssenariylari (Playwright): haqiqiy server jarayoni + qurilgan sayt (dist) + soxta Hamyon + soxta AI + vaqtinchalik baza.
// Haqiqiy pul, haqiqiy AI xarajati yoki haqiqiy foydalanuvchi ma'lumoti ishlatilmaydi.
// Ishga tushirish: npm run test:e2e  (avval `npm run build`). Ekran: 390 px (mobil), xatolar: sahifa JS xatosi va 5xx javoblar.
//   A. Mehmon → daraja testi → natija → ro'yxatdan o'tish (daraja saqlanadi, testga qaytarilmaydi)
//   B. Ro'yxatdan o'tgan o'quvchi → General English darsi → mashq → progress serverga saqlanadi (kesh kalitlarisiz)
//   C. IELTS Reading mock → topshirish → natija → natijalar tarixida
//   D. Writing → AI baholash (soxta AI) → Writing Lab tuzatishi → «Xatolarim»ga tushadi
//   F. Tariflar → to'lov (soxta Hamyon callback) → obuna ochiladi
//   G. Obuna muddati tugadi → pullik bo'lim yopiladi
//   H. Mehmon mock → natija yopiq → ro'yxatdan o'tish → natija akkauntga bog'lanadi (bir marta), shaxsiy reja
//   I. Creator linki → bridge → veb → ro'yxat → creator kabinetida voronka
//   J. Hamkorlik: mehmon bosh sahifadan hamkorlik sahifasiga o'tadi, video to'lovi shartlari va hisob misolini ko'radi, ariza qoldiradi (rozilik majburiy) →
//      admin «Arizalar»da ko'radi va holatini o'zgartiradi; «Video to'lovlari»da shartni tahrirlaydi — sahifada yangi qiymat
//   K. Admin paneli: hamkor mukofot qoidasi — so'mda yaratish, tahrirlash, yoqish (egasi tasdig'i bilan); kredit rejimi «Limitlar»da
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer, type IncomingMessage } from 'node:http';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { grant } from '../server/payments';
import { hamyonSign } from '../server/hamyon';
import { COURSES } from '../src/content/course';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright') as typeof import('playwright');
if (!existsSync('dist/index.html')) throw new Error('dist/ yo‘q — avval `npm run build`');

const SHOP = { shopId: '77', shopKey: 'e2e-shop-key' };
const dir = mkdtempSync(join(tmpdir(), 'sz-e2e-'));
const DB = join(dir, 'e2e.sqlite');
const body = (req: IncomingMessage) => new Promise<string>((r) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => r(s)); });

// ---- Soxta Hamyon ----
const hp = new Map<string, { amount: number; order: string }>();
const hamyon = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x'); res.setHeader('content-type', 'application/json');
  if (url.pathname === '/payment/create') { const f = Object.fromEntries(new URLSearchParams(await body(req))); const id = `E${hp.size + 1}`; hp.set(id, { amount: Number(f.amount), order: f.order_id! }); return res.end(JSON.stringify({ payment_id: id, card: '8600000000000000', amount: Number(f.amount), expires_in: 300 })); }
  if (url.pathname === '/payment/status') return res.end(JSON.stringify({ status: 'pending', amount: 0, shop_id: SHOP.shopId }));
  await body(req); res.end('{}');
});
// ---- Soxta AI (OpenAI formati): Writing baholash JSON'i; tuzatish o'quvchi matnidagi iboraga ----
const ai = createServer(async (req, res) => {
  await body(req); res.setHeader('content-type', 'application/json');
  const ev = { task_response: 6, coherence: 6.5, lexical: 6, grammar: 5.5, strengths: ['Clear position'], improve: ['Use more linking words'], focus: 'Grammar: articles', corrections: [{ said: 'people is', better: 'people are', why: 'Ko‘plik — are', criterion: 'grammar' }, { said: 'this phrase is not in the text', better: 'x', criterion: 'lexical' }] };
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(ev) } }], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
});
const listen = (s: ReturnType<typeof createServer>) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as { port: number }).port)));
const [hamyonPort, aiPort] = [await listen(hamyon), await listen(ai)];

const PORT = 34000 + Math.floor(Math.random() * 2000);
const env: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/KEY|TOKEN|SECRET|HAMYON|TELEGRAM|^AI_|GEMINI|ELEVEN|S3|ADMIN|PUBLIC_URL|PRICE|PAY_DEMO/i.test(k)) env[k] = v;
Object.assign(env, {
  PORT: String(PORT), HOST: '127.0.0.1', DB_PATH: DB, BACKUP_DISABLED: '1', NODE_ENV: 'test',
  HAMYON_SHOP_ID: SHOP.shopId, HAMYON_SHOP_KEY: SHOP.shopKey, HAMYON_BASE_URL: `http://127.0.0.1:${hamyonPort}`,
  API_RATE_PER_MIN: '5000', // barcha ssenariylar bitta IP'dan: umumiy tezlik cheklovi (productionda 120/daq) sinovni to'sib qo'ymasin
  ADMIN_NICKNAMES: 'E2E Admin',
  AI_PROVIDER: 'openai', AI_API_KEY: 'sk-e2e-not-real', AI_MODEL: 'e2e-model', AI_FALLBACK_MODEL: ' ', AI_BASE_URL: `http://127.0.0.1:${aiPort}`, AI_GLOBAL_DAILY_CALLS: '100',
});
const srv = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; srv.stdout.on('data', (c) => (log += c)); srv.stderr.on('data', (c) => (log += c));
const base = `http://127.0.0.1:${PORT}`;
const api = async (path: string, init: RequestInit & { token?: string } = {}) => {
  const r = await fetch(base + path, { ...init, headers: { 'content-type': 'application/json', ...(init.token ? { 'x-token': init.token } : {}) } });
  return { status: r.status, json: await r.json().catch(() => ({})) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};

const browser = await chromium.launch();
const problems: string[] = [];
let scenario = '';
/** Suhbat (chat) ekrani: chat ichki skrolsiz (balandligi cheklanmagan), javob paneli yo'q paytda pastki bo'sh joy katta emas. Har sahifa uchun bir marta. */
const talkChecked = new WeakSet<object>();
async function checkTalkLayout(p: import('playwright').Page): Promise<void> {
  if (talkChecked.has(p)) return; talkChecked.add(p);
  const m = await p.evaluate(() => { const ch = document.querySelector('.ex-talk .chat') as HTMLElement; const pb = document.querySelector('.player-body') as HTMLElement; const cs = getComputedStyle(ch); return { capped: cs.maxHeight !== 'none' || cs.overflowY === 'auto' || cs.overflowY === 'scroll', padBottom: parseFloat(getComputedStyle(pb).paddingBottom) }; });
  assert.ok(!m.capped, 'suhbat (chat) balandligi cheklanmagan va ichki skrolsiz');
  assert.ok(m.padBottom < 120, `javob paneli yo‘q paytda pastki bo‘sh joy katta emas (${m.padBottom}px)`);
  if (process.env.E2E_TALK_SHOT) await p.screenshot({ path: process.env.E2E_TALK_SHOT });
}

async function page(init?: (ls: Record<string, string>) => void, seed: Record<string, string> = {}) {
  const ctx = await browser.newContext({ locale: 'uz-UZ', viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  if (init) await ctx.addInitScript(([s]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); } }, [seed]);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(`${scenario}: JS xato ${e.message.slice(0, 160)}`));
  p.on('response', (r) => { if (r.url().startsWith(base) && r.status() >= 500) problems.push(`${scenario}: HTTP ${r.status()} ${r.request().method()} ${r.url().slice(base.length)}`); });
  return p;
}
const text = (p: import('playwright').Page) => p.evaluate(() => document.querySelector('main')?.innerText ?? '');
const step = async (name: string, fn: () => Promise<void>) => { if (process.env.E2E_ONLY && !process.env.E2E_ONLY.split(',').some((x) => name.startsWith(x))) return; scenario = name; const t0 = Date.now(); await fn(); console.log(`  ✓ ${name} (${Date.now() - t0} ms)`); };

try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* hali ishga tushmoqda */ }
    if (i > 150 || srv.exitCode !== null) throw new Error('server ishga tushmadi:\n' + log);
    await new Promise((r) => setTimeout(r, 200));
  }
  let token = '';
  let adminToken = '';

  await step('A. Mehmon → daraja testi → natija → ro‘yxatdan o‘tish', async () => {
    const p = await page();
    await p.goto(`${base}/#/placement`);
    await p.getByRole('button', { name: 'Testni boshlash' }).click();
    for (let i = 0; i < 80 && !/Sizning darajangiz/.test(await text(p)); i++) {
      const opt = p.locator('main button.opt, main .opts button, main button.option').first();
      await opt.waitFor({ timeout: 5000 }); await opt.click();
      const nx = p.locator('main button:has-text("Keyingi"), main button:has-text("Tekshirish"), main button:has-text("Davom")').first();
      if (await nx.count() && await nx.isEnabled()) await nx.click();
    }
    assert.match(await text(p), /Sizning darajangiz: (A1|A2|B1|B2|C1|C2)/, 'natija ko‘rsatildi');
    // 2026-11-24: natija avtomatik saqlanadi ("Dasturni saqlash" tugmasi yo'q — bosilmasa ham daraja yo'qolmaydi)
    assert.match(await text(p), /Darajangiz saqlandi/, 'natija avtomatik saqlandi');
    assert.equal(await p.getByRole('button', { name: 'Dasturni saqlash' }).count(), 0, 'saqlash tugmasi yo‘q');
    const level = await p.evaluate(() => JSON.parse(localStorage.getItem('bandly.profile.v1') ?? '{}').level as string);
    assert.ok(level, 'daraja qurilmada saqlandi');
    await p.locator('main a:has-text("Bepul ro‘yxatdan o‘tish")').click();
    await p.waitForURL(/#\/login/);
    await p.getByPlaceholder('Laqab').fill('E2E Learner');
    await p.getByRole('button', { name: 'Davom etish' }).click();
    await p.waitForURL(/#\/start/);
    const acc = await p.evaluate(() => JSON.parse(localStorage.getItem('bandly.account.v1') ?? 'null') as { token: string } | null);
    assert.ok(acc?.token, 'hisob ochildi');
    token = acc!.token;
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('bandly.profile.v1') ?? '{}').level), level, 'ro‘yxatdan keyin daraja yo‘qolmadi');
    await p.context().close();
  });

  const learner = (extra: Record<string, string> = {}) => page(() => undefined, {
    'bandly.account.v1': JSON.stringify({ token, nickname: 'E2E Learner' }),
    'bandly.onboard.v1': JSON.stringify({ goal: 'ielts', minutes: 20 }),
    'bandly.profile.v1': JSON.stringify({ level: 'A1', xp: 0 }),
    ...extra,
  });

  await step('B. General English darsi → mashq → progress serverga saqlanadi', async () => {
    const p = await learner();
    const rev0 = (await api('/api/progress', { token })).json.rev as number;
    await p.goto(`${base}/#/learn/a1-u1-l1`);
    await p.waitForTimeout(1200);
    assert.ok((await text(p)).length > 50, 'dars ochildi');
    // Bir necha mashq qadami: variant tanlash / tekshirish / keyingi
    for (let i = 0; i < 25; i++) {
      const b = p.locator('main button.opt:not([disabled]), main button.chip:not([disabled]), main button:has-text("Tekshirish"):not([disabled]), main button:has-text("Keyingi"):not([disabled]), main button:has-text("Boshlash"):not([disabled]), main button:has-text("Davom"):not([disabled])').first();
      if (!(await b.count())) break;
      await b.click(); await p.waitForTimeout(120);
    }
    // Sahifa yashirilganda (ilova yopilganda) progress yuboriladi
    await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    let g = (await api('/api/progress', { token })).json;
    for (let i = 0; i < 30 && g.rev === rev0; i++) { await p.waitForTimeout(200); g = (await api('/api/progress', { token })).json; }
    assert.ok(g.rev > rev0, 'progress serverga yozildi');
    const keys = Object.keys(g.data ?? {});
    assert.ok(keys.includes('bandly.profile.v1'), 'profil saqlandi');
    assert.ok(!keys.some((k) => /content\.v|i18n\./.test(k)), `kesh kalitlari yuborilmadi: ${keys.join(',')}`);
    // General English: til kurslari kabi ro'yxat (bo'lim → darslar), ichki menyuda GE, IELTS, CEFR, SAT, Grammatika
    await p.goto(`${base}/#/learn`); await p.waitForTimeout(1500);
    assert.ok((await p.locator('.ge-map .lang-module').count()) >= 20, 'bo‘limlar ro‘yxati');
    assert.ok((await p.locator('.ge-map a.lesson-row').count()) >= 1, 'ochiq dars bor');
    assert.equal(await p.locator('.lmap2, .chip-route').count(), 0, 'eski «yo‘l xaritasi» paneli yo‘q');
    // 2026-12-08 (#312): Ingliz tili — bitta ro'yxat sahifasi (#/english); ichki sahifalarda yuqori menyu yo'q, «orqaga» havolasi bor
    assert.equal(await p.locator('nav.subnav').count(), 0, 'ichki sahifada yuqori menyu yo‘q');
    assert.equal(await p.locator('main a.back-link').first().getAttribute('href'), '#/english', '«Ingliz tili» ro‘yxatiga qaytish havolasi');
    await p.context().close();
  });

  await step('C. IELTS Reading mock → topshirish → natijalar tarixi', async () => {
    const p = await learner();
    await p.goto(`${base}/#/mocks/reading/reading-5`);
    await p.getByRole('button', { name: 'Testni boshlash' }).click();
    await p.locator('main input[type=radio]').first().waitFor({ state: 'attached' });
    // Har savolga birinchi variant (radio tugmalar label ichida, vizual yashirilgan — foydalanuvchi kabi label bosiladi)
    const answered = await p.evaluate(() => { const seen = new Set<string>(); for (const r of document.querySelectorAll<HTMLInputElement>('main input[type=radio]')) { if (seen.has(r.name)) continue; seen.add(r.name); (r.closest('label') ?? r).click(); } return seen.size; });
    assert.ok(answered >= 5, `savollar: ${answered}`);
    await p.locator('main button:has-text("Topshirish")').first().click();
    await p.locator('button:has-text("Topshirish")').last().click(); // tasdiqlash
    await p.waitForTimeout(1500);
    assert.match(await text(p), /\d+\s*\/\s*\d+|band|Band/i, 'natija ko‘rsatildi');
    await p.goto(`${base}/#/results`); await p.waitForTimeout(1500);
    assert.match(await text(p), /Reading/i, 'natijalar tarixida');
    await p.context().close();
  });

  await step('D. Writing → AI baholash → Writing Lab → Xatolarim', async () => {
    // 2026-12-08: AI bepulga yopildi — AI Writing baholash Premium tarifida (oyiga 20 ta)
    { const raw = new DatabaseSync(DB); grant(raw, 'E2E Learner', 'all', 30); raw.close(); }
    const p = await learner();
    await p.goto(`${base}/#/exam/writing`); await p.waitForTimeout(1500);
    const ta = p.locator('main textarea').first();
    await ta.waitFor({ timeout: 8000 });
    const essay = 'Nowadays many people is moving to big cities because they want better jobs and education. ' + 'In my opinion this trend has both advantages and disadvantages for society and for families. '.repeat(3);
    await ta.fill(essay);
    await p.locator('main button:has-text("Baholash"), main button:has-text("AI baho"), main button:has-text("Tekshirish")').first().click();
    await p.locator('main .lab-list').waitFor({ timeout: 15000 });
    const lab = await p.locator('main .lab-list').innerText();
    assert.match(lab, /people is/); assert.match(lab, /people are/);
    assert.doesNotMatch(lab, /not in the text/, 'matnda yo‘q "tuzatish" ko‘rsatilmaydi');
    const mistakes = await p.evaluate(() => localStorage.getItem('bandly.mistakes.v1') ?? '');
    assert.match(mistakes, /people are/, 'tuzatish takrorlash ro‘yxatiga tushdi');
    await p.context().close();
    { const raw = new DatabaseSync(DB); raw.prepare("DELETE FROM subscriptions WHERE player_id = (SELECT id FROM players WHERE nickname = 'E2E Learner')").run(); raw.close(); } // keyingi qadamlar (F: tarif sotib olish) bepul o'quvchi bilan
  });

  await step('F. Tariflar → to‘lov → obuna ochiladi', async () => {
    const p = await learner();
    await p.goto(`${base}/#/pricing`); await p.waitForTimeout(1200);
    // Tariflar: Free · Starter · Premium · VIP — har kartada bir xil 5 qator
    assert.deepEqual(await p.locator('main .plans5 .plan5 h3').allInnerTexts(), ['Free', 'Starter', 'Premium', 'VIP'], 'to‘rtta tarif');
    assert.equal(await p.locator('main .plans5 .plan5').first().locator('.p5-rows li').count(), 5);
    assert.match(await p.locator('main .plan5.t-general').innerText(), /hammasi ochiq/, 'Starter: barcha chet tillari');
    assert.equal(await p.locator('main .plan5.rec h3').innerText(), 'Premium', 'Premium — tavsiya');
    const buy = p.locator('main .plans5 .plan5.t-general button').first();
    await buy.waitFor({ timeout: 8000 });
    await buy.click();
    // Server to'lov yaratdi (soxta Hamyon) — karta va aniq summa ko'rsatiladi
    for (let i = 0; i < 40 && !hp.size; i++) await p.waitForTimeout(150);
    assert.equal(hp.size, 1, 'to‘lov yaratildi');
    await p.getByText(/8600/).first().waitFor({ timeout: 8000 }); // karta raqami (to'lov oynasi)
    const [hid, h] = [...hp.entries()][0]!;
    // Hamyon complete callback (imzo bilan)
    const f = new URLSearchParams({ shop_id: SHOP.shopId, payment_id: hid, amount: String(h.amount), order_id: h.order, status: 'paid', sign: hamyonSign(SHOP, hid, h.amount) });
    assert.equal((await fetch(`${base}/api/pay/hamyon/complete`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: f })).status, 200);
    const me = (await api('/api/me', { token })).json;
    assert.ok(me.plan, 'obuna ochildi');
    const all = () => p.evaluate(() => document.body.innerText);
    for (let i = 0; i < 80 && !/muvaffaqiyat|faollashdi|ochildi|qabul qilindi|Rahmat/i.test(await all()); i++) await p.waitForTimeout(250);
    assert.match(await all(), /muvaffaqiyat|faollashdi|ochildi|qabul qilindi|Rahmat/i, 'foydalanuvchiga to‘lov natijasi ko‘rsatildi');
    await p.context().close();
  });

  await step('G. Dars ovozi: manifest sekin kelsa ham tugma darhol ko‘rinadi va BIRINCHI bosish ovozni boshlaydi (manifestni kutmaydi)', async () => {
    const nick = `Clip${Date.now() % 1e6}`;
    const tk = String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: nick }) })).json.token);
    const p = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: tk, nickname: nick }), 'bandly.onboard.v1': JSON.stringify({ goal: 'general', minutes: 20 }), 'bandly.profile.v1': JSON.stringify({ level: 'A1', xp: 0 }) });
    let manifestDone = 0; const clipReq: number[] = [];
    p.on('request', (r) => { if (/\/audio\/clips\/[0-9a-f]+\.mp3/.test(r.url())) clipReq.push(Date.now()); });
    await p.route('**/audio/manifest.json', async (route) => { await new Promise((r) => setTimeout(r, 7000)); manifestDone = Date.now(); await route.continue(); });
    await p.goto(`${base}/#/learn/a1-s1-l1`);
    await p.getByRole('button', { name: /Missiyani boshlash/ }).click();
    const sp = p.locator('main button[aria-label^="Eshitish:"]').first();
    await sp.waitFor({ timeout: 4000 }); // manifest hali kelmagan (7 s), tugma allaqachon bor
    assert.equal(manifestDone, 0, 'manifest hali kelmagan edi');
    await sp.click();
    for (let i = 0; i < 30 && !clipReq.length; i++) await p.waitForTimeout(100);
    assert.ok(clipReq.length >= 1, 'birinchi bosishda audio fayl so‘raldi');
    assert.equal(manifestDone, 0, 'audio manifestni KUTMASDAN boshlandi');
    await p.context().close();
  });
  // ---------------- Ilovani o'rnatish (PWA): havola, qurilmaga qarab ko'rsatma, tasma, service worker ----------------
  const UA = {
    android: 'Mozilla/5.0 (Linux; Android 13; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
    tgAndroid: 'Mozilla/5.0 (Linux; Android 13; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36 Telegram-Android/10.9.1',
    iosSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    iosInApp: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0',
    desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  };
  /** Berilgan brauzer (UA) bilan sahifa; promptable — Android'dagi `beforeinstallprompt` hodisasini taqlid qiladi (tanlash: 'accepted'). */
  const uaPage = async (ua: string, o: { mobile?: boolean; promptable?: boolean; seed?: Record<string, string> } = {}) => {
    const ctx = await browser.newContext({ locale: 'uz-UZ', viewport: o.mobile === false ? { width: 1100, height: 800 } : { width: 390, height: 800 }, isMobile: o.mobile !== false, hasTouch: o.mobile !== false, userAgent: ua });
    await ctx.addInitScript(([promptable, seed]) => {
      for (const [k, v] of Object.entries(seed as Record<string, string>)) { try { if (!sessionStorage.getItem('seeded')) localStorage.setItem(k, v); } catch { /* */ } }
      try { sessionStorage.setItem('seeded', '1'); } catch { /* */ }
      const w = window as unknown as { __prompted: number };
      w.__prompted = 0;
      if (promptable) {
        const orig = window.addEventListener.bind(window);
        window.addEventListener = ((t: string, h: EventListenerOrEventListenerObject, opt?: boolean | AddEventListenerOptions) => {
          orig(t, h, opt);
          if (t === 'beforeinstallprompt') setTimeout(() => { const ev = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }; ev.prompt = async () => { w.__prompted++; }; ev.userChoice = Promise.resolve({ outcome: 'accepted' }); (h as EventListener)(ev); }, 50);
        }) as typeof window.addEventListener;
      }
    }, [!!o.promptable, o.seed ?? {}] as const);
    const p = await ctx.newPage(); p.on('pageerror', (e) => problems.push(`${scenario}: JS xato ${e.message.slice(0, 160)}`));
    return { ctx, p };
  };

  await step('PWA-1. Qisqa havola /ilova: sahifaga yo‘naltiradi, faqat xavfsiz `src` belgisi saqlanadi', async () => {
    const r1 = await fetch(`${base}/ilova?src=bot`, { redirect: 'manual' });
    assert.equal(r1.status, 302); assert.equal(r1.headers.get('location'), '/?src=bot#/ilova');
    const r2 = await fetch(`${base}/ilova?src=%3Cscript%3Ealert(1)%3C/script%3E`, { redirect: 'manual' });
    assert.equal(r2.headers.get('location'), '/?src=scriptalert1script#/ilova', 'begona belgilar tozalanadi (sarlavhaga zararli matn tushmaydi)');
    const r3 = await fetch(`${base}/ilova`, { redirect: 'manual' }); assert.equal(r3.headers.get('location'), '/#/ilova');
    const h = await fetch(`${base}/ilova/`, { redirect: 'manual' }); assert.equal(h.status, 302, 'oxiridagi / bilan ham');
    // manifest, service worker va offlayn sahifa beriladi; sw.js keshlanmaydi (yangilanish darhol ko'rinsin)
    const sw = await fetch(`${base}/sw.js`); assert.equal(sw.status, 200); assert.match(sw.headers.get('cache-control') ?? '', /no-cache/); assert.match(sw.headers.get('content-type') ?? '', /javascript/);
    assert.equal((await fetch(`${base}/offline.html`)).status, 200);
    const mf = await fetch(`${base}/manifest.webmanifest`); assert.equal(mf.status, 200); assert.equal(((await mf.json()) as { display: string }).display, 'standalone');
  });

  await step('PWA-2. «Ilovani o‘rnatish» sahifasi: har qurilma uchun bitta aniq ko‘rsatma', async () => {
    // Android Chrome: brauzer o'rnatishga tayyor → bitta tugma; bosilganda brauzerning o'rnatish oynasi (prompt) ochiladi
    let c = await uaPage(UA.android, { promptable: true });
    await c.p.goto(`${base}/#/ilova`);
    await c.p.getByRole('button', { name: 'Ilovani o‘rnatish' }).waitFor({ timeout: 8000 });
    assert.match(await c.p.locator('h1').first().innerText(), /Sellzen ilovasi/);
    await c.p.getByRole('button', { name: 'Ilovani o‘rnatish' }).click();
    await c.p.locator('[data-testid=install-done]').waitFor({ timeout: 5000 }); // rozi bo'ldi → «O'rnatildi» holati
    assert.equal(await c.p.evaluate(() => (window as unknown as { __prompted: number }).__prompted), 1, 'brauzerning o‘rnatish oynasi chaqirildi');
    await c.ctx.close();
    // Android, brauzer hali tayyor emas → qo'lda 2 qadam
    c = await uaPage(UA.android); await c.p.goto(`${base}/#/ilova`);
    await c.p.getByText('Ilovani o‘rnatish — 2 qadam').waitFor({ timeout: 8000 }); assert.equal(await c.p.getByRole('button', { name: 'Ilovani o‘rnatish' }).count(), 0, 'tayyor bo‘lmasa tugma yo‘q'); await c.ctx.close();
    // Ilova o'rnatilib, keyin o'chirilgan: eski «o'rnatildi» belgisi qolgan — baribir o'rnatish yo'li ko'rinadi (tugma yoki 2 qadam), «ikonkani toping» emas
    c = await uaPage(UA.android, { promptable: true, seed: { 'sz.install.done': '1' } }); await c.p.goto(`${base}/#/ilova`);
    await c.p.getByRole('button', { name: 'Ilovani o‘rnatish' }).waitFor({ timeout: 8000 }); assert.equal(await c.p.locator('[data-testid=install-done]').count(), 0, 'o‘chirilgan ilova «o‘rnatilgan» ko‘rinmasin'); await c.ctx.close();
    c = await uaPage(UA.android, { seed: { 'sz.install.done': '1' } }); await c.p.goto(`${base}/#/ilova`);
    await c.p.getByText('Ilovani o‘rnatish — 2 qadam').waitFor({ timeout: 8000 }); assert.equal(await c.p.locator('[data-testid=install-done]').count(), 0); await c.ctx.close();
    // Telegram (Android WebView): o'rnatib bo'lmaydi → tashqi brauzerda ochish va havolani nusxalash
    c = await uaPage(UA.tgAndroid); await c.p.goto(`${base}/#/ilova`);
    await c.p.getByText('Bu yerda o‘rnatib bo‘lmaydi').waitFor({ timeout: 8000 });
    assert.ok(await c.p.getByRole('button', { name: 'Brauzerda ochish' }).isVisible()); assert.ok(await c.p.getByRole('button', { name: 'Havolani nusxalash' }).isVisible());
    assert.equal(await c.p.getByRole('button', { name: 'Ilovani o‘rnatish' }).count(), 0); await c.ctx.close();
    // iPhone Safari: 3 qadam
    c = await uaPage(UA.iosSafari); await c.p.goto(`${base}/#/ilova`);
    await c.p.getByText('iPhone’da o‘rnatish — 3 qadam').waitFor({ timeout: 8000 });
    const t = await c.p.locator('main').innerText(); assert.match(t, /Ulashish/); assert.match(t, /Bosh ekranga qo‘shish/); assert.match(t, /hisobingizga bir marta qayta kirasiz/, 'iPhone: alohida xotira haqida ogohlantirish'); await c.ctx.close();
    // iPhone, boshqa ilova ichida (Instagram): avval Safari'da ochish
    c = await uaPage(UA.iosInApp); await c.p.goto(`${base}/#/ilova`); await c.p.getByText('Bu yerda o‘rnatib bo‘lmaydi').waitFor({ timeout: 8000 }); await c.ctx.close();
    // Kompyuter: telefonda ochish uchun QR kod
    c = await uaPage(UA.desktop, { mobile: false }); await c.p.goto(`${base}/#/ilova`);
    await c.p.getByText('Telefoningizda oching').waitFor({ timeout: 8000 });
    await c.p.waitForFunction(() => { const i = document.querySelector('img.install-qr') as HTMLImageElement | null; return !!i && i.complete && i.naturalWidth > 0; }, null, { timeout: 8000 });
    await c.ctx.close();
  });

  await step('KO-1. Koreys kursi: mehmon xarita ochadi, dars o‘rgatish → mashqlar → natija; audio fayllari 404 emas; o‘tilgan dars keyingisini ochadi', async () => {
    const c = await uaPage(UA.android);
    const audio: string[] = []; const bad: string[] = [];
    c.p.on('response', (r) => { const u = r.url(); if (u.includes('/audio/ko/') && u.endsWith('.mp3')) { audio.push(u); if (r.status() >= 400) bad.push(`${r.status()} ${u}`); } });
    await c.p.goto(`${base}/#/til`); await c.p.getByRole('heading', { name: 'Koreys tili' }).first().waitFor({ timeout: 10000 });
    assert.equal(await c.p.getByRole('button', { name: /Xabar bering/ }).count(), 0, 'kutish kartalari yo‘q: rus va turk ochiq, arab vaqtincha rejadan chiqarilgan');
    assert.doesNotMatch(await c.p.locator('.lang-hub').innerText(), /Arab/, 'hub’da arab tili ko‘rinmaydi');
    await c.p.locator('section[aria-labelledby="ko-t"]').getByRole('button', { name: /Boshlash/ }).click(); await c.p.waitForURL(/#\/til\/ko$/);
    // 2-dars qulf, 1-dars ochiq
    await c.p.locator('.lesson-row').first().waitFor({ timeout: 10000 });
    assert.ok(await c.p.locator('.lesson-row.locked').count() >= 1, 'keyingi darslar qulf');
    await c.p.locator('.lesson-row:not(.locked)').first().click(); await c.p.waitForURL(/#\/til\/ko\/ko\.h1$/);
    // yangi o'quvchi: tushuntirish "Boshlash" tugmasidan OLDIN turadi (avval o'qiydi, keyin mashq)
    await c.p.getByRole('heading', { name: 'Hangul qanday ishlaydi' }).waitFor({ timeout: 8000 });
    const yExplain = (await c.p.getByRole('heading', { name: 'Hangul qanday ishlaydi' }).boundingBox())!.y, yStart = (await c.p.getByRole('button', { name: /^Boshlash/ }).boundingBox())!.y;
    assert.ok(yExplain < yStart || (await c.p.locator('.intro-start').count()) === 1, `tushuntirish tugmadan oldin: ${yExplain} < ${yStart}`);
    assert.equal(await c.p.locator('.intro-hint').count(), 0, 'ortiqcha yo‘riqnoma yo‘q: tushuntirish va «Boshlash» o‘zi yetarli');
    // koreyscha so'zlar yonida o'qilishi (yoqilgan, o'chirsa yo'qoladi va eslab qolinadi)
    assert.ok((await c.p.locator('.lang-intro .ann').count()) >= 1, 'tushuntirishda o‘qilishi ko‘rsatilgan');
    await c.p.getByLabel('Koreyscha so‘zlar yonida o‘qilishini ko‘rsatish').uncheck();
    assert.equal(await c.p.locator('.lang-intro .ann').count(), 0, 'o‘chirilganda o‘qilishi yo‘q');
    assert.equal(await c.p.evaluate(() => localStorage.getItem('bandly.ko.ann')), '0', 'tanlov eslab qolinadi');
    await c.p.getByLabel('Koreyscha so‘zlar yonida o‘qilishini ko‘rsatish').check();
    await c.p.getByRole('button', { name: /^Boshlash/ }).click();
    // O'rgatish tartibi: avval harflar ko'rsatiladi; birinchi savolda variantlar faqat ko'rilgan harflardan (xatosiz o'rganish)
    const learned: string[] = [];
    for (let g = 0; g < 8; g++) {
      if (await c.p.locator('.ex-learn').count()) { learned.push((await c.p.locator('.ex-learn .big-tx').innerText()).trim()); await c.p.locator('.ex-next').click(); await c.p.waitForTimeout(60); continue; }
      break;
    }
    assert.ok(learned.length >= 2 && learned.length <= 3, `savoldan oldin 2–3 harf ko‘rsatildi: ${JSON.stringify(learned)}`);
    const firstOpts = (await c.p.locator('.opts .opt').allInnerTexts()).map((t) => t.trim());
    assert.ok(firstOpts.length >= 2 && firstOpts.length <= 3 && firstOpts.every((o) => learned.includes(o)), `birinchi savol variantlari faqat ko‘rilgan harflardan: ${JSON.stringify(firstOpts)} / ${JSON.stringify(learned)}`);
    // pleyer: har qadamda ko'rinadigan elementga qarab javob beramiz (to'g'riligi ahamiyatsiz — oqim tugashi tekshiriladi)
    let guard = 0, traced = 0, memory = 0;
    while (guard++ < 140) {
      if (await c.p.locator('.lang-done').count()) break;
      if (await c.p.locator('.ex-speak').count()) { // gapirish: mehmonda mikrofon yo'q — yozib javob qatori ko'rinadi (to'smaydi), o'tkazib yuboramiz
        assert.ok(await c.p.locator('.ex-speak .sp-type input').count() === 1, 'mikrofonsiz: yozib javob qatori bor');
        await c.p.locator('.ex-speak').getByRole('button', { name: /O‘tkazib yuborish/ }).click(); continue;
      }
      if (await c.p.locator('.fb').count()) { await c.p.locator('.fb .btn').click(); continue; }
      if (await c.p.locator('.lang-between').count()) { await c.p.locator('.lang-between .btn.primary').click(); continue; }
      if (await c.p.locator('.ex-learn').count()) { await c.p.locator('.ex-next').click(); continue; }
      if (await c.p.locator('.ex-trace').count()) { // qo'lda yozish: kanvasda chizamiz, tekshiramiz
        traced++; if ((await c.p.locator('.ex-trace .ex-q').innerText()).includes('xotiradan')) memory++;
        assert.ok(await c.p.getByRole('button', { name: 'Tekshirish' }).isDisabled(), 'iz bo‘lmaguncha Tekshirish yopiq');
        const box = (await c.p.locator('.trace-canvas').boundingBox())!;
        await c.p.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.2); await c.p.mouse.down(); await c.p.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.8, { steps: 8 }); await c.p.mouse.up();
        await c.p.getByRole('button', { name: 'Tekshirish' }).click(); await c.p.locator('.fb').waitFor({ timeout: 4000 }); continue;
      }
      if (await c.p.locator('.match').count()) {
        for (let k = 0; k < 8 && !(await c.p.locator('.fb').count()); k++) {
          const l = c.p.locator('.match-col').first().locator('.opt:not(.ok)').first(); if (!(await l.count())) break; await l.click();
          const rs = c.p.locator('.match-col').nth(1).locator('.opt:not(.ok)'); const n = await rs.count();
          for (let j = 0; j < n; j++) { await rs.nth(j).click(); if (await c.p.locator('.match-col').first().locator('.opt.sel').count() === 0) break; }
        }
        continue;
      }
      if (await c.p.locator('.tiles').count()) { const ts = c.p.locator('.tiles .tile'); const n = await ts.count(); for (let j = 0; j < n; j++) await ts.nth(j).click({ force: true }).catch(() => undefined); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue; }
      if (await c.p.locator('.jamo').count()) { await c.p.locator('.jamo-key').first().click(); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue; }
      const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); continue; }
      await c.p.waitForTimeout(100);
    }
    await c.p.locator('.lang-done').waitFor({ timeout: 5000 });
    assert.ok(traced >= 3 && memory >= 1, `Hangul darsida qo‘lda yozish bor: ${traced} ta, shundan xotiradan ${memory}`);
    assert.ok(audio.length > 0, 'audio fayllari so‘ralgan'); assert.deepEqual(bad, [], 'audio fayllari topilgan');
    // progress saqlangan (urinish yozilgan)
    const saved = JSON.parse(await c.p.evaluate(() => localStorage.getItem('bandly.course.v1') ?? '{}')) as { ko?: { done: Record<string, { n: number }> } };
    assert.equal(saved.ko?.done['ko.h1']?.n, 1); await c.ctx.close();
    // o'tilgan dars (seed) keyingisini ochadi, Hangul tekshiruvi sahifasi ishlaydi
    const seed = { 'bandly.course.v1': JSON.stringify({ ko: { srs: {}, done: { 'ko.h1': { n: 1, best: 90, at: 1 } } } }) };
    const d = await uaPage(UA.android, { seed }); await d.p.goto(`${base}/#/til/ko`);
    await d.p.locator('.lesson-row.done').first().waitFor({ timeout: 8000 });
    assert.equal(await d.p.locator('.lesson-row:not(.locked)').count(), 2, '1-dars o‘tilgan, 2-dars ochiq');
    await d.p.getByRole('button', { name: /Qisqa tekshiruvdan/ }).click(); await d.p.waitForURL(/#\/til\/ko\/check$/);
    await d.p.locator('.opts .opt').first().waitFor({ timeout: 8000 }); await d.ctx.close();
  });

  await step('KO-2. Koreys kursi: missiya (suhbat), yozish, takrorlash sessiyasi va ko‘nikmalar profili to‘liq ishlaydi', async () => {
    const hangul = ['ko.h1', 'ko.h2', 'ko.h3', 'ko.h4', 'ko.h5', 'ko.h6', 'ko.h7', 'ko.h8', 'ko.u1l1'];
    const done: Record<string, { n: number; best: number; at: number }> = {}; for (const id of hangul) done[id] = { n: 1, best: 90, at: 1 };
    // oldingi kartalar bir necha kun oldin o'rganilgan: takrorlash kerak (muddati o'tgan)
    const srs: Record<string, { box: number; due: number; seen: number; correct: number; wrong: number }> = {};
    for (const id of ['ko.h8.hanguk', 'ko.h8.bap', 'ko.h8.mul', 'ko.h8.jip', 'ko.h8.chaek', 'ko.h8.saram']) srs[id] = { box: 1, due: 1, seen: 2, correct: 2, wrong: 0 };
    const seed = { 'bandly.course.v1': JSON.stringify({ ko: { srs, done, skills: { listen: { ok: 9, n: 10 }, read: { ok: 5, n: 10 }, write: { ok: 0, n: 0 }, speak: { ok: 0, n: 0 } } } }) };
    const c = await uaPage(UA.android, { seed });
    await c.p.goto(`${base}/#/til/ko`);
    // xaritada: takrorlash kartochkasi va ko'nikmalar profili
    await c.p.locator('.review-card').waitFor({ timeout: 10000 });
    assert.match(await c.p.locator('.review-card').innerText(), /6 ta so‘z takrorlashni kutyapti/);
    const sk = await c.p.locator('.skills-card').innerText(); assert.match(sk, /Tinglash/); assert.match(sk, /90%/); assert.match(sk, /50%/); assert.match(sk, /Eng ko‘p mashq kerak: O‘qish/);
    const play = async (until: () => Promise<boolean>) => {
      let guard = 0;
      while (guard++ < 160 && !(await until())) {
        if (await c.p.locator('.ex-speak').count()) { await c.p.locator('.ex-speak').getByRole('button', { name: /O‘tkazib yuborish/ }).click(); continue; } // mikrofonsiz: yozib javob qatori turadi, o'tkazamiz
        if (await c.p.locator('.fb').count()) { await c.p.locator('.fb .btn').click(); continue; }
        if (await c.p.locator('.lang-between').count()) { await c.p.locator('.lang-between .btn.primary').click(); continue; }
        if (await c.p.locator('.ex-learn').count()) { await c.p.locator('.ex-next').click(); continue; }
        if (await c.p.locator('.ex-talk').count()) {
          const o = c.p.locator('.ex-talk .opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); await c.p.waitForTimeout(60); continue; }
          const b = c.p.locator('.ex-talk .btn'); if (await b.count()) { await b.first().click(); continue; }
        }
        if (await c.p.locator('.jamo').count()) { for (const k of [0, 5, 9]) await c.p.locator('.jamo-key').nth(k).click(); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue; }
        if (await c.p.locator('.match').count()) {
          for (let k = 0; k < 8 && !(await c.p.locator('.fb').count()); k++) {
            const l = c.p.locator('.match-col').first().locator('.opt:not(.ok)').first(); if (!(await l.count())) break; await l.click();
            const rs = c.p.locator('.match-col').nth(1).locator('.opt:not(.ok)'); const n = await rs.count();
            for (let j = 0; j < n; j++) { await rs.nth(j).click(); if (!(await c.p.locator('.match-col').first().locator('.opt.sel').count())) break; }
          }
          continue;
        }
        if (await c.p.locator('.tiles').count()) { const ts = c.p.locator('.tiles .tile'); const n = await ts.count(); for (let j = 0; j < n; j++) await ts.nth(j).click({ force: true }).catch(() => undefined); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue; }
        const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); continue; }
        await c.p.waitForTimeout(80);
      }
    };
    // 1) Takrorlash sessiyasi: yangi o'rgatish yo'q, tugagach natija va progress yangilanadi
    await c.p.getByRole('button', { name: /^Takrorlash/ }).first().click(); await c.p.waitForURL(/#\/til\/ko\/review$/);
    await c.p.locator('.player').waitFor({ timeout: 8000 });
    assert.equal(await c.p.locator('.ex-learn').count(), 0, 'takrorlashda yangi o‘rgatish yo‘q');
    await play(async () => (await c.p.locator('.lang-done').count()) > 0);
    await c.p.getByText('Takrorlash tugadi!').waitFor({ timeout: 5000 });
    // 2) Missiya + yozish: 2-unit darsi (suhbat va yozish bor)
    await c.p.goto(`${base}/#/til/ko/ko.u1l2`); await c.p.getByRole('button', { name: /^Boshlash/ }).click();
    const seen = { talk: false, write: false };
    await play(async () => { if (await c.p.locator('.ex-talk').count()) seen.talk = true; if (await c.p.locator('.player-body').getByText('Koreyscha yozing').count()) seen.write = true; return (await c.p.locator('.lang-done').count()) > 0; });
    assert.ok(seen.talk && seen.write, `missiya va yozish ko‘rindi: ${JSON.stringify(seen)}`);
    // progress: ko'nikmalar yangilangan (yozish va tinglash hisobga olingan)
    const saved = JSON.parse(await c.p.evaluate(() => localStorage.getItem('bandly.course.v1') ?? '{}')) as { ko?: { skills?: Record<string, { n: number }>; done: Record<string, { n: number }> } };
    assert.ok((saved.ko?.skills?.write?.n ?? 0) > 0, `yozish ko‘nikmasi hisoblandi: ${JSON.stringify(Object.keys(saved.ko?.done ?? {}))} ${JSON.stringify(saved.ko?.skills)} seen=${JSON.stringify(seen)}`); assert.equal(saved.ko?.done['ko.u1l2']?.n, 1);
    await c.ctx.close();
  });

  await step('KO-3. Koreys kursi: daraja testi va shaxsiy reja — noldan boshlovchi testsiz; bilganlar uchun jim test (javob ko‘rsatilmaydi, XP/progress yozilmaydi); bugungi maqsad', async () => {
    // 1) yangi o'quvchi: reja yo'q → taklif; "noldan" → maqsad → vaqt → natija → xaritada bugungi maqsad
    let c = await uaPage(UA.android);
    await c.p.goto(`${base}/#/til/ko`); await c.p.getByRole('heading', { name: 'Shaxsiy reja tuzing' }).waitFor({ timeout: 10000 });
    await c.p.getByRole('button', { name: /^Reja tuzish/ }).click(); await c.p.waitForURL(/#\/til\/ko\/placement$/);
    await c.p.getByRole('button', { name: 'Yo‘q, noldan boshlayman' }).click();
    await c.p.getByRole('button', { name: 'Koreyada ishlash (EPS-TOPIK)' }).click();
    await c.p.getByRole('button', { name: '20 daqiqa' }).click();
    await c.p.getByRole('heading', { name: 'Shaxsiy rejangiz tayyor' }).waitFor({ timeout: 5000 });
    const txt = await c.p.locator('.lang-done').innerText();
    assert.match(txt, /Kuniga 20 daqiqa/); assert.match(txt, /2 dars\/kun/); assert.match(txt, /Mavjud \d+ ta darsni taxminan \d+ kunda/); assert.match(txt, /eshitib tushunish/);
    await c.p.getByRole('button', { name: /^Boshlash/ }).click(); await c.p.waitForURL(/#\/til\/ko$/);
    await c.p.getByRole('heading', { name: 'Bugungi maqsad' }).waitFor({ timeout: 5000 });
    assert.match(await c.p.locator('.plan-card').innerText(), /Bugun: 0 \/ 20 daqiqa/);
    const saved = JSON.parse(await c.p.evaluate(() => localStorage.getItem('bandly.course.v1') ?? '{}')) as { ko?: { plan?: { goal: string; minutes: number; tested: boolean }; done: Record<string, unknown> } };
    assert.equal(saved.ko?.plan?.goal, 'work'); assert.equal(saved.ko?.plan?.minutes, 20); assert.equal(saved.ko?.plan?.tested, false); assert.deepEqual(Object.keys(saved.ko?.done ?? {}), [], 'noldan: hech narsa o‘tilgan emas');
    await c.ctx.close();
    // 2) bilgan o'quvchi: jim test — javob ko'rsatilmaydi (.fb yo'q, to'g'ri/noto'g'ri belgilanmaydi), XP/progress yozilmaydi; o'tolmasa ham reja tuziladi
    c = await uaPage(UA.android);
    await c.p.goto(`${base}/#/til/ko/placement`);
    await c.p.getByRole('button', { name: 'Ha, o‘qiy olaman' }).click();
    await c.p.locator('.player').waitFor({ timeout: 8000 });
    let shown = 0, revealed = 0, guard = 0;
    while (guard++ < 40 && !(await c.p.getByRole('heading', { name: 'Koreys tilini nima uchun o‘rganasiz?' }).count())) {
      const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { shown++; await o.first().click(); await c.p.waitForTimeout(40); }
      if (await c.p.locator('.fb').count()) revealed++;
      if (await c.p.locator('.opt.ok, .opt.bad').count()) revealed++;
    }
    assert.ok(shown >= 8, `test savollari ko‘rsatildi (${shown})`); assert.equal(revealed, 0, 'jim test: javoblar ko‘rsatilmaydi');
    await c.p.getByRole('button', { name: 'Kundalik muloqot va sayohat' }).click(); await c.p.getByRole('button', { name: '10 daqiqa' }).click();
    await c.p.getByRole('heading', { name: 'Shaxsiy rejangiz tayyor' }).waitFor({ timeout: 5000 });
    const st = await c.p.evaluate(() => ({ course: JSON.parse(localStorage.getItem('bandly.course.v1') ?? '{}'), xpq: localStorage.getItem('bandly.xpq.v1') }));
    assert.equal(st.course.ko?.plan?.tested, true); assert.ok(!st.course.ko?.done?.['ko.placement'], 'test progressga yozilmagan'); assert.ok(!st.xpq || st.xpq === '[]', 'test XP bermaydi');
    await c.ctx.close();
  });

  await step('KO-4. Koreys kursi: unit nazorati (jim test) hamma darslar o‘tilgach ochiladi; tayyorlik kartasi; natija saqlanadi', async () => {
    const ids = ['ko.h1', 'ko.h2', 'ko.h3', 'ko.h4', 'ko.h5', 'ko.h6', 'ko.h7', 'ko.h8', 'ko.u1l1', 'ko.u1l2', 'ko.u1l3', 'ko.u2l1', 'ko.u2l2', 'ko.u2l3'];
    const done: Record<string, { n: number; best: number; at: number }> = {}; for (const id of ids) done[id] = { n: 1, best: 90, at: 1 };
    const c = await uaPage(UA.android, { seed: { 'bandly.course.v1': JSON.stringify({ ko: { srs: {}, done } }) } });
    await c.p.goto(`${base}/#/til/ko`);
    await c.p.getByRole('heading', { name: /A1 daraja tayyorligi/ }).waitFor({ timeout: 10000 });
    const rows = c.p.locator('.exam-row'); assert.equal(await rows.count(), 73, '73 ta unit nazorati qatori (20 ta A1 + 32 ta A2 + 11 ta B1 + 10 ta B2: har bir unit uchun bittadan)');
    assert.equal(await c.p.locator('.exam-row:not(.locked)').count(), 2, '1- va 2-unit nazorati ochiq, qolganlari yopiq');
    await rows.first().click(); await c.p.waitForURL(/#\/til\/ko\/exam-ko\.u1$/);
    await c.p.locator('.player').waitFor({ timeout: 8000 });
    let guard = 0;
    while (guard++ < 120 && !(await c.p.locator('.lang-done').count())) {
      if (await c.p.locator('.ex-speak').count()) { await c.p.locator('.ex-speak').getByRole('button', { name: /O‘tkazib yuborish/ }).click(); continue; } // mikrofonsiz: yozib javob qatori turadi, o'tkazamiz
      if (await c.p.locator('.fb').count()) { await c.p.locator('.fb .btn').click(); continue; }
      if (await c.p.locator('.lang-between').count()) { await c.p.locator('.lang-between .btn.primary').click(); continue; }
      assert.equal(await c.p.locator('.ex-learn').count(), 0, 'nazoratda o‘rgatish yo‘q');
      if (await c.p.locator('.jamo').count()) { for (const k of [0, 5, 9]) await c.p.locator('.jamo-key').nth(k).click(); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue; }
      if (await c.p.locator('.tiles').count()) { const ts = c.p.locator('.tiles .tile'); const n = await ts.count(); for (let j = 0; j < n; j++) await ts.nth(j).click({ force: true }).catch(() => undefined); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue; }
      const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); continue; }
      await c.p.waitForTimeout(80);
    }
    const t = await c.p.locator('.lang-done').innerText();
    assert.match(t, /Hali tayyor emas|Unit nazoratidan o‘tdingiz!/);
    const xp = await c.p.evaluate(() => localStorage.getItem('bandly.xpq.v1')); assert.ok(!xp || xp === '[]', 'nazorat XP bermaydi');
    await c.ctx.close();
  });

  await step('KO-5. Koreys kursi: EPS-TOPIK mashq testi — yopiq (20 darsgacha), keyin tinglash + o‘qish, taxminiy ball 200 dan, eng yaxshi natija saqlanadi', async () => {
    const mkSeed = (n: number) => { const ids = ['ko.h1', 'ko.h2', 'ko.h3', 'ko.h4', 'ko.h5', 'ko.h6', 'ko.h7', 'ko.h8', 'ko.u1l1', 'ko.u1l2', 'ko.u1l3', 'ko.u2l1', 'ko.u2l2', 'ko.u2l3', 'ko.u3l1', 'ko.u3l2', 'ko.u3l3', 'ko.u4l1', 'ko.u4l2', 'ko.u4l3', 'ko.u5l1'].slice(0, n); const done: Record<string, { n: number; best: number; at: number }> = {}; for (const id of ids) done[id] = { n: 1, best: 90, at: 1 }; return { 'bandly.course.v1': JSON.stringify({ ko: { srs: {}, done } }) }; };
    // 1) 10 ta dars: test yopiq
    let c = await uaPage(UA.android, { seed: mkSeed(10) });
    await c.p.goto(`${base}/#/til/ko`); await c.p.getByRole('heading', { name: /A1 daraja tayyorligi/ }).waitFor({ timeout: 10000 });
    assert.match(await c.p.locator('.lang-ready').innerText(), /20 ta dars o‘tilgach ochiladi/);
    await c.p.goto(`${base}/#/til/ko/mock`); await c.p.getByRole('heading', { name: 'Test hali yopiq' }).waitFor({ timeout: 8000 }); await c.ctx.close();
    // 2) 21 ta dars: ochiq, ikki bo'lim
    c = await uaPage(UA.android, { seed: mkSeed(21) });
    await c.p.goto(`${base}/#/til/ko`); await c.p.locator('.lang-ready .mock-row .btn').click(); await c.p.waitForURL(/#\/til\/ko\/mock$/);
    await c.p.getByRole('button', { name: /^Boshlash/ }).click();
    assert.equal(await c.p.getByRole('timer').count(), 0, 'qisqa testda taymer yo‘q');
    let guard = 0, picks = 0;
    while (guard++ < 120 && !(await c.p.locator('.lang-done').count())) {
      const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); picks++; await c.p.waitForTimeout(40); continue; }
      await c.p.waitForTimeout(80);
    }
    assert.ok(picks >= 28, `30 savol javoblandi: ${picks}`);
    const t = await c.p.locator('.lang-done').innerText(); assert.match(t, /Taxminiy ball: \d+\/200/); assert.match(t, /Tinglash: \d+%/); assert.match(t, /O‘qish: \d+%/);
    const saved = JSON.parse(await c.p.evaluate(() => localStorage.getItem('bandly.course.v1') ?? '{}')) as { ko?: { done: Record<string, { best: number }> } };
    assert.ok(saved.ko?.done['mock.eps'] !== undefined, 'natija saqlangan');
    const xp = await c.p.evaluate(() => localStorage.getItem('bandly.xpq.v1')); assert.ok(!xp || xp === '[]', 'mashq testi XP bermaydi');
    await c.ctx.close();
  });

  await step('KO-6. Koreys kursi: ma’lumotnoma (grammatika + lug‘at, qidiruv, audio) va to‘liq mashq testi (20 + 20 savol)', async () => {
    const ids = ['ko.h1', 'ko.h2', 'ko.h3', 'ko.h4', 'ko.h5', 'ko.h6', 'ko.h7', 'ko.h8']; for (let u = 1; u <= 12; u++) for (let k = 1; k <= 3; k++) ids.push(`ko.u${u}l${k}`);
    const done: Record<string, { n: number; best: number; at: number }> = {}; for (const id of ids) done[id] = { n: 1, best: 90, at: 1 };
    const c = await uaPage(UA.android, { seed: { 'bandly.course.v1': JSON.stringify({ ko: { srs: {}, done } }) } });
    // 1) ma'lumotnoma: grammatika
    await c.p.goto(`${base}/#/til/ko`); await c.p.getByRole('button', { name: /^Ma’lumotnoma: grammatika va lug‘at/ }).click(); await c.p.waitForURL(/#\/til\/ko\/ref$/);
    await c.p.locator('.ref-item').first().waitFor({ timeout: 8000 });
    assert.ok((await c.p.locator('.ref-item').count()) >= 50, 'kamida 50 grammatika qolipi');
    assert.match(await c.p.locator('.lang-ref').innerText(), /-\(으\)면 안 돼요|Taqiq: -\(으\)면 안 돼요/);
    const audio: string[] = []; c.p.on('request', (r) => { if (r.url().includes('/audio/ko/')) audio.push(r.url()); });
    await c.p.locator('.ref-item .ref-play').first().click(); await c.p.waitForTimeout(600);
    assert.ok(audio.some((u) => u.endsWith('.mp3')), 'misol audiosi so‘ralgan');
    // 2) lug'at: qidiruv va filtr
    await c.p.getByRole('tab', { name: /^Lug‘at/ }).click(); await c.p.locator('.ref-word').first().waitFor({ timeout: 5000 });
    await c.p.getByLabel('Lug‘atdan qidirish').fill('kimchi'); await c.p.waitForTimeout(150);
    assert.match(await c.p.locator('.ref-list.words').innerText(), /김치/);
    await c.p.getByLabel('Lug‘atdan qidirish').fill('zzzzqq'); await c.p.getByText('Hech narsa topilmadi.').waitFor({ timeout: 3000 });
    // 3) to'liq test: 44 dars o'tilgan → ochiq; 40 savol (20 + 20); natija
    await c.p.goto(`${base}/#/til/ko`); await c.p.getByRole('button', { name: /^To‘liq mashq testi \(40 savol\)/ }).click(); await c.p.waitForURL(/#\/til\/ko\/mock-full$/);
    await c.p.getByRole('button', { name: /^Boshlash/ }).click();
    assert.match(await c.p.getByRole('timer').innerText(), /Qolgan vaqt: (50:00|49:5\d)/, '50 daqiqalik taymer');
    let guard = 0, picks = 0;
    while (guard++ < 400 && !(await c.p.locator('.lang-done').count())) {
      const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); picks++; await c.p.waitForTimeout(30); continue; }
      await c.p.waitForTimeout(60);
    }
    assert.ok(picks >= 38, `40 savol javoblandi: ${picks}`);
    assert.match(await c.p.locator('.lang-done').innerText(), /Taxminiy ball: \d+\/200/);
    assert.match(await c.p.locator('.lang-done').innerText(), /Sarflangan vaqt: \d+ daqiqa \(rasmiy limit 50 daqiqa\)/);
    const saved = JSON.parse(await c.p.evaluate(() => localStorage.getItem('bandly.course.v1') ?? '{}')) as { ko?: { done: Record<string, unknown> } };
    assert.ok(saved.ko?.done['mock.eps.full'] !== undefined, 'to‘liq test natijasi saqlangan');
    await c.ctx.close();
  });

  await step('KO-7. Koreys kursi: matnni tushunish (belgi/e’lon): matn + savol + javobdan keyin tarjima; audio 404 emas', async () => {
    const ids = ['ko.h1', 'ko.h2', 'ko.h3', 'ko.h4', 'ko.h5', 'ko.h6', 'ko.h7', 'ko.h8']; for (let u = 1; u <= 51; u++) for (let k = 1; k <= 3; k++) ids.push(`ko.u${u}l${k}`); for (let k = 1; k <= 3; k++) ids.push(`ko.r0l${k}`);
    const done: Record<string, { n: number; best: number; at: number }> = {}; for (const id of ids) done[id] = { n: 1, best: 90, at: 1 };
    const c = await uaPage(UA.android, { seed: { 'bandly.course.v1': JSON.stringify({ ko: { srs: {}, done } }) } });
    const bad: string[] = []; c.p.on('response', (r) => { if (r.url().includes('/audio/ko/') && r.status() >= 400) bad.push(r.url()); });
    await c.p.goto(`${base}/#/til/ko/ko.r1l1`); await c.p.getByRole('button', { name: /^Boshlash/ }).click();
    let guard = 0, seenPass = false, trans = false;
    while (guard++ < 160 && !(await c.p.locator('.lang-done').count())) {
      if (await c.p.locator('.ex-pass').count()) {
        seenPass = true; assert.ok(await c.p.locator('.ex-ques').count(), 'savol ko‘rsatilgan');
        trans = trans || (await c.p.locator('.ex-trans').count()) > 0;
        if (await c.p.locator('.ex-speak').count()) { await c.p.locator('.ex-speak').getByRole('button', { name: /O‘tkazib yuborish/ }).click(); continue; } // mikrofonsiz: yozib javob qatori turadi, o'tkazamiz
        if (await c.p.locator('.fb').count()) { await c.p.locator('.fb .btn').click(); continue; }
        if (await c.p.locator('.lang-between').count()) { await c.p.locator('.lang-between .btn.primary').click(); continue; }
        const en = c.p.locator('.opts .opt:not(:disabled)'); if (await en.count()) { await en.first().click(); await c.p.waitForTimeout(80); trans = trans || (await c.p.locator('.ex-trans').count()) > 0; continue; }
        await c.p.waitForTimeout(60); continue;
      }
      if (await c.p.locator('.ex-speak').count()) { await c.p.locator('.ex-speak').getByRole('button', { name: /O‘tkazib yuborish/ }).click(); continue; } // mikrofonsiz: yozib javob qatori turadi, o'tkazamiz
      if (await c.p.locator('.fb').count()) { await c.p.locator('.fb .btn').click(); continue; }
      if (await c.p.locator('.lang-between').count()) { await c.p.locator('.lang-between .btn.primary').click(); continue; }
      if (await c.p.locator('.ex-learn').count()) { await c.p.locator('.ex-next').click(); continue; }
      if (await c.p.locator('.match').count()) {
        for (let k = 0; k < 8 && !(await c.p.locator('.fb').count()); k++) {
          const l = c.p.locator('.match-col').first().locator('.opt:not(.ok)').first(); if (!(await l.count())) break; await l.click();
          const rs = c.p.locator('.match-col').nth(1).locator('.opt:not(.ok)'); const n = await rs.count();
          for (let j = 0; j < n; j++) { await rs.nth(j).click(); if (!(await c.p.locator('.match-col').first().locator('.opt.sel').count())) break; }
        }
        continue;
      }
      if (await c.p.locator('.jamo').count()) { for (const k of [0, 5, 9]) await c.p.locator('.jamo-key').nth(k).click(); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue; }
      const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); continue; }
      await c.p.waitForTimeout(80);
    }
    assert.ok(seenPass, 'matn savoli ko‘rindi'); assert.ok(trans, 'javobdan keyin tarjima ko‘rsatildi'); assert.deepEqual(bad, [], 'audio fayllari topilgan');
    await c.ctx.close();
  });

  await step('PWA-5. Brauzerga o‘tkazish: Telegram’dan kirgan o‘quvchi tashqi brauzerda qayta kirmasdan ochiladi (kod bir martalik)', async () => {
    const nick = `Hand${Date.now() % 1e6}`;
    const tk = String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: nick }) })).json.token);
    assert.equal((await api('/api/auth/handoff', { method: 'POST' })).status, 401, 'kirmagan o‘quvchiga kod berilmaydi');
    const code = String((await api('/api/auth/handoff', { method: 'POST', token: tk })).json.code);
    assert.match(code, /^[\w-]{22}$/);
    const c = await uaPage(UA.android); await c.p.goto(`${base}/?h=${code}#/ilova`);
    await c.p.waitForFunction(() => !!localStorage.getItem('bandly.account.v1'), null, { timeout: 15000 });
    const acc = JSON.parse(await c.p.evaluate(() => localStorage.getItem('bandly.account.v1')!)) as { token: string; nickname: string };
    assert.equal(acc.nickname, nick); assert.notEqual(acc.token, tk, 'yangi qurilma — yangi sessiya');
    assert.ok(!c.p.url().includes('h='), 'kod manzildan olib tashlanadi'); await c.ctx.close();
    assert.equal((await api('/api/auth/handoff/redeem', { method: 'POST', body: JSON.stringify({ code }) })).status, 410, 'kod ikkinchi marta ishlamaydi');
    assert.equal((await api('/api/auth/handoff/redeem', { method: 'POST', body: JSON.stringify({ code: 'x' }) })).status, 400);
  });

  await step('PWA-3. Bosh sahifadagi «Ilovani o‘rnating» tasmasi: birinchi kirishdan, rad etilsa jim, kompyuterda yo‘q', async () => {
    const nick = `Inst${Date.now() % 1e6}`;
    const tk = String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: nick }) })).json.token);
    const seed = { 'bandly.account.v1': JSON.stringify({ token: tk, nickname: nick }), 'bandly.onboard.v1': JSON.stringify({ goal: 'ielts', minutes: 20 }), 'bandly.profile.v1': JSON.stringify({ level: 'B1', xp: 10 }) };
    const today = await (async () => { const c0 = await uaPage(UA.android); const d = await c0.p.evaluate(() => new Date().toDateString()); await c0.ctx.close(); return d; })();
    // birinchi kirishdayoq tasma bor (yangi va eski o'quvchilar ilovadan xabar topsin)
    let c = await uaPage(UA.android, { seed }); await c.p.goto(`${base}/#/`); await c.p.locator('.hello').waitFor({ timeout: 10000 });
    await c.p.locator('.install-banner').waitFor({ timeout: 10000 }); await c.ctx.close();
    // keyingi kirish: tasma bor; ✕ → 7 kun jim (qayta yuklaganda ham)
    c = await uaPage(UA.android, { seed: { ...seed, 'sz.install.visits': '2', 'sz.install.day': today } }); await c.p.goto(`${base}/#/`);
    await c.p.locator('.install-banner').waitFor({ timeout: 10000 });
    assert.match(await c.p.locator('.install-banner').innerText(), /telefoningizda ilova/);
    await c.p.locator('.install-banner button[aria-label="Yopish"]').click();
    assert.equal(await c.p.locator('.install-banner').count(), 0);
    await c.p.reload(); await c.p.locator('.hello').waitFor({ timeout: 10000 }); assert.equal(await c.p.locator('.install-banner').count(), 0, 'rad etilgandan keyin jim');
    await c.ctx.close();
    // «O'rnatish» tugmasi → ko'rsatma sahifasi (brauzer hali tayyor emas)
    c = await uaPage(UA.android, { seed: { ...seed, 'sz.install.visits': '3', 'sz.install.day': today } }); await c.p.goto(`${base}/#/`);
    await c.p.locator('.install-banner').getByRole('button', { name: 'O‘rnatish' }).click(); await c.p.waitForURL(/#\/ilova/); await c.ctx.close();
    // kompyuterda tasma yo'q
    c = await uaPage(UA.desktop, { mobile: false, seed: { ...seed, 'sz.install.visits': '5', 'sz.install.day': today } }); await c.p.goto(`${base}/#/`); await c.p.locator('.hello').waitFor({ timeout: 10000 });
    assert.equal(await c.p.locator('.install-banner').count(), 0, 'kompyuterda tasma yo‘q'); await c.ctx.close();
  });

  await step('PWA-4. Service worker: sahifa har doim tarmoqdan, xeshli fayllar keshlanadi, internet yo‘q bo‘lsa offlayn sahifa; API keshlanmaydi; ?nosw=1 o‘chiradi', async () => {
    const c = await uaPage(UA.android);
    await c.p.goto(`${base}/?sw=1#/ilova`);
    await c.p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await c.p.reload(); await c.p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 8000 });
    await c.p.waitForTimeout(800);
    const cached = await c.p.evaluate(async () => (await (await caches.open('sz-assets-v1')).keys()).length);
    assert.ok(cached > 0, `xeshli fayllar keshlandi (${cached} ta)`);
    const apiCached = await c.p.evaluate(async () => { for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (new URL(r.url).pathname.startsWith('/api/')) return true; return false; });
    assert.equal(apiCached, false, 'API javoblari keshlanmaydi');
    await c.ctx.setOffline(true);
    await c.p.goto(`${base}/`).catch(() => undefined);
    await c.p.getByText('Internet aloqasi yo‘q').waitFor({ timeout: 8000 });
    assert.equal(await c.p.evaluate(() => fetch('/api/health').then(() => 'ok', () => 'xato')), 'xato', 'offlaynda API eskirgan javob bermaydi');
    // internet qaytganda offlayn sahifa o'zini qayta yuklaydi ('online' hodisasi) — shu yuklanish tugashini kutamiz, aks holda keyingi o'tish bilan to'qnashadi
    await Promise.all([c.p.waitForEvent('load', { timeout: 5000 }).catch(() => undefined), c.ctx.setOffline(false)]);
    // xavfsizlik klapani: ?nosw=1 service worker va keshni o'chiradi
    await c.p.goto(`${base}/?nosw=1`); await c.p.waitForTimeout(1200);
    assert.equal(await c.p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0, '?nosw=1 service worker’ni o‘chirdi');
    await c.ctx.close();
  });

  await step('F4. 1 kunga faollashtirish (qisqa muddatli ruxsat): tariflarda ko‘rinadi → 9 900 so‘m to‘lov → bo‘limlar ochiladi, ovoz daqiqasi 6 bilan cheklanadi; ikkinchi pass sotilmaydi', async () => {
    const tk = String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: 'Pass Buyer' }) })).json.token);
    const p = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: tk, nickname: 'Pass Buyer' }), 'bandly.onboard.v1': JSON.stringify({ goal: 'ielts', minutes: 20 }), 'bandly.profile.v1': JSON.stringify({ level: 'A1', xp: 0 }) });
    const before = hp.size;
    await p.goto(`${base}/#/pricing`); await p.waitForTimeout(1200);
    assert.ok(await p.locator('.plans-pill').first().isVisible(), '«Obuna» tugmasi sarlavhada doim ko‘rinadi');
    await p.locator('main .pass-offer').waitFor({ timeout: 8000 });
    assert.match(await p.locator('main .pass-offer').innerText(), /1 kun[\s\S]*9\s900[\s\S]*7 kun[\s\S]*29\s900/, 'ikkala pass narxi bilan ko‘rinadi');
    await p.locator('main .pass-card button').first().click();
    for (let i = 0; i < 40 && hp.size === before; i++) await p.waitForTimeout(150);
    assert.equal(hp.size, before + 1, 'pass to‘lovi yaratildi');
    const [hid, h] = [...hp.entries()].at(-1)!;
    assert.ok(h.amount >= 9900 && h.amount < 9910, `summa serverdan: ${h.amount}`);
    const f = new URLSearchParams({ shop_id: SHOP.shopId, payment_id: hid, amount: String(h.amount), order_id: h.order, status: 'paid', sign: hamyonSign(SHOP, hid, h.amount) });
    assert.equal((await fetch(`${base}/api/pay/hamyon/complete`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: f })).status, 200);
    assert.equal((await api('/api/me', { token: tk })).json.plan, 'general', 'bo‘limlar ochildi');
    const mins = (await api('/api/coach/minutes', { token: tk })).json;
    assert.equal(mins.total, 6, `ovoz daqiqasi pass bo‘yicha: ${JSON.stringify(mins)}`);
    assert.equal((await api('/api/pay/create', { method: 'POST', token: tk, body: JSON.stringify({ token: tk, track: 'pass_week', days: 7 }) })).status, 409, 'faol pass bor — yana sotilmaydi');
    await p.context().close();
  });

  await step('F2. SAT kursi: sahifa → dars ochiladi → mashq to‘plamlari (mavzu filtri, 10 talik sahifalar)', async () => {
    const p = await learner();
    await p.goto(`${base}/#/sat`); await p.waitForTimeout(1500);
    assert.match(await text(p), /SAT kursi/, 'SAT kursi sahifasi ochildi');
    const links = await p.locator('main a.lcard').evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));
    assert.ok(links.length >= 1 && links.every((h) => /^#\/learn\/sat-/.test(h)), `SAT dars havolalari: ${links.join(',')}`);
    await p.goto(`${base}/${links[0]}`); await p.waitForTimeout(1500);
    assert.ok((await text(p)).length > 200, 'SAT darsi ochildi');
    assert.ok((await p.locator('main a[href="#/sat"]').count()) >= 1, 'darsdan SAT kursiga qaytish havolasi bor');
    // Mashq savollari: 10 talik to'plamlar + mavzu filtri
    await p.goto(`${base}/#/exam`); await p.waitForTimeout(1200);
    await p.getByRole('tab', { name: /SAT/ }).first().click().catch(() => undefined);
    await p.getByRole('button', { name: /Reading and Writing/ }).first().click(); await p.waitForTimeout(800);
    assert.match(await text(p), /· 1\/\d+/, 'to‘plam raqami ko‘rsatildi');
    assert.ok((await p.locator('main .q').count()) === 10 || (await p.locator('main .q').count()) > 0, 'to‘plamda savollar bor');
    const topic = p.getByRole('button', { name: /Craft and Structure/ }).first();
    await topic.click(); await p.waitForTimeout(500);
    assert.match(await text(p), /Craft and Structure/, 'mavzu filtri ishlaydi');
    await p.context().close();
  });

  await step('F3. CEFR va SAT kurslari: kirish → dars → dars ichida ham «Imtihon» bo‘limi (General English emas)', async () => {
    const p = await learner();
    const activeTab = () => p.evaluate(() => document.querySelector('nav.tabbar a.active')?.getAttribute('href') ?? '');
    const title = () => p.evaluate(() => document.title);
    // CEFR: Ingliz tili ro'yxati (#/english, 2026-12-08) → CEFR kursi → dars
    await p.goto(`${base}/#/english`); await p.waitForTimeout(1200);
    await p.locator('main a[href="#/cefr"]').first().click(); await p.waitForTimeout(1000);
    assert.match(await text(p), /CEFR kursi/, 'CEFR kursi sahifasi ochildi');
    assert.equal(await activeTab(), '#/english', 'CEFR kursida pastki panelda «Ingliz tili» faol');
    assert.match(await title(), /^CEFR kursi/, 'sarlavha — CEFR kursi');
    const cefrLink = await p.locator('main a.lcard').first().getAttribute('href');
    assert.match(cefrLink ?? '', /^#\/learn\//, 'CEFR kursida dars havolasi bor');
    await p.locator('main a.lcard').first().click(); await p.waitForTimeout(1500);
    assert.match(p.url(), /#\/learn\//, 'dars ochildi');
    assert.equal(await activeTab(), '#/english', 'CEFR kursidan ochilgan dars ichida ham «Ingliz tili» faol');
    assert.ok((await p.locator('main a[href="#/cefr"]').count()) >= 1, 'darsdan CEFR kursiga qaytish havolasi bor');
    // General English xaritasiga o'tilsa kontekst tozalanadi: o'sha dars endi General English darsi
    await p.goto(`${base}/#/learn`); await p.waitForTimeout(1200);
    assert.equal(await activeTab(), '#/english', 'General English xaritasida «Darslar» faol');
    await p.goto(`${base}/${cefrLink}`); await p.waitForTimeout(1200);
    assert.equal(await activeTab(), '#/english', 'xaritadan keyin ochilgan dars — General English');
    assert.equal(await p.locator('main a[href="#/cefr"]').count(), 0, 'General English darsida CEFR havolasi yo‘q');
    // SAT: Ingliz tili → SAT kursi → dars (sat-)
    await p.goto(`${base}/#/sat`); await p.waitForTimeout(1200);
    const satCard = await p.locator('main a.lcard').first().getAttribute('href');
    assert.match(satCard ?? '', /^#\/learn\/sat-/, 'SAT kursida birinchi karta — SAT darsi');
    await p.locator('main a.lcard').first().click(); await p.waitForTimeout(1500);
    assert.equal(await activeTab(), '#/english', 'SAT darsida «Ingliz tili» faol');
    assert.match(await title(), /^SAT kursi/, 'sarlavha — SAT kursi');
    await p.goto(`${base}/#/sat`); await p.waitForTimeout(1000);
    assert.equal(await activeTab(), '#/english', 'SAT kursi sahifasida «Ingliz tili» faol');
    // Imtihon bo'limi: bitta sahifa (eski #/mocks manzili ham shu), Mock CEFR/SAT — o'z sahifalarida, faol yorliq «Imtihon»
    for (const [h, t] of [['#/mocks', /Mock/], ['#/mocks/cefr', /CEFR/], ['#/mocks/sat', /SAT/]] as const) { await p.goto(`${base}/${h}`); await p.waitForTimeout(900); assert.match(await text(p), t); assert.equal(await activeTab(), '#/exam', `${h}: «Imtihon» faol`); }
    await p.context().close();
  });

  await step('G. Obuna muddati tugadi → pullik bo‘lim yopiladi', async () => {
    const raw = new DatabaseSync(DB);
    raw.prepare("UPDATE subscriptions SET until = ? WHERE player_id = (SELECT id FROM players WHERE nickname = 'E2E Learner')").run(Date.now() - 60_000);
    raw.close();
    const me = (await api('/api/me', { token })).json;
    assert.equal(me.plan, null, 'server obunani yopdi');
    assert.ok(Object.values(me.subs as Record<string, number | null>).every((v) => v === null));
    const p = await learner();
    await p.goto(`${base}/#/pricing`); await p.waitForTimeout(1500);
    assert.doesNotMatch(await text(p), /Faol obuna|amal qiladi:/i, 'tariflar sahifasida faol obuna ko‘rsatilmaydi');
    await p.context().close();
  });

  await step('H. Mehmon mock → natija yopiq → ro‘yxatdan o‘tish → natija akkauntga bog‘lanadi, reja chiqadi', async () => {
    const p = await page();
    const gradeCalls: string[] = [];
    p.on('request', (r) => { if (r.url().includes('/api/mock/grade')) gradeCalls.push(r.headers()['x-token'] ?? ''); });
    await p.goto(`${base}/#/mocks/reading/reading-5`);
    await p.getByRole('button', { name: 'Testni boshlash' }).click();
    assert.doesNotMatch(p.url(), /#\/login/, 'mehmon login devoriga yo‘naltirilmadi');
    await p.locator('main input[type=radio]').first().waitFor({ state: 'attached' });
    const answerAll = () => p.evaluate(() => { const seen = new Set<string>(); for (const r of document.querySelectorAll<HTMLInputElement>('main input[type=radio]')) { if (seen.has(r.name)) continue; seen.add(r.name); (r.closest('label') ?? r).click(); } return seen.size; });
    assert.ok(await answerAll() >= 5, 'savollar javoblandi');
    // Sahifa yangilansa javoblar yo'qolmaydi
    await p.reload(); await p.locator('main input[type=radio]:checked').first().waitFor({ state: 'attached', timeout: 8000 });
    await p.locator('main button:has-text("Topshirish")').first().click();
    await p.locator('button:has-text("Topshirish")').last().click(); // tasdiqlash
    await p.getByText('Natijani ko‘rish va saqlash uchun bepul ro‘yxatdan o‘ting').waitFor({ timeout: 8000 });
    assert.doesNotMatch(await text(p), /Band:|To‘g‘ri javob/, 'mehmonga natija va javob kalitlari ko‘rsatilmaydi');
    assert.equal(gradeCalls.length, 0, 'mehmon uchun baholash so‘rovi yuborilmadi (kalitlar serverda qoladi)');
    // Yangilash: gate qoladi, javoblar qurilmada
    await p.reload(); await p.getByText('Natijangiz tayyor').first().waitFor({ timeout: 8000 });
    const att = await p.evaluate(() => JSON.parse(localStorage.getItem('bandly.attempt.v1.reading:reading-5') ?? 'null') as { guest?: boolean; status: string; answers: Record<string, unknown> });
    assert.ok(att?.guest === true && att.status === 'submitted' && Object.keys(att.answers).length >= 5, 'mehmon urinishi qurilmada saqlangan');
    assert.equal(await p.getByRole('button', { name: 'Qayta boshlash' }).count(), 0, 'natijani ochmasdan javoblarni o‘chirib bo‘lmaydi');
    // Ro'yxatdan o'tish → o'sha test sahifasiga qaytadi va natija darhol ochiladi (savolnomaga yo'naltirilmaydi)
    await p.locator('main a:has-text("Bepul ro‘yxatdan o‘tish va natijani ochish")').first().click();
    await p.waitForURL(/#\/login/);
    await p.getByPlaceholder('Laqab').fill('Mehmon Mock');
    await p.getByRole('button', { name: 'Davom etish' }).click();
    await p.getByText('Natijangiz hisobingizga saqlandi.').waitFor({ timeout: 15000 }).catch(async (e) => { throw new Error(`natija ochilmadi: ${p.url()} :: ${(await text(p)).slice(0, 900)} :: ${e.message.split('\n')[0]}`); });
    assert.match(p.url(), /#\/mocks\/reading\/reading-5/, 'natija sahifasida qoldi');
    assert.match(await text(p), /\d+\s*\/\s*\d+/, 'natija (to‘g‘ri javoblar soni) ochildi');
    assert.ok(gradeCalls.length >= 1 && gradeCalls.every((t) => t.length > 10), 'baholash faqat hisob tokeni bilan');
    await p.getByText('Natijangiz asosida shaxsiy reja').waitFor({ timeout: 8000 });
    assert.match(await text(p), /Reja shu test natijangizga tayanadi/, 'reja qaysi natijaga tayanishi aytilgan');
    assert.doesNotMatch(await text(p), /taxminiy|kafolatlanmaydi|rasmiy IELTS bahosi emas/, 'egasi (2026-11-26): ishonchni pasaytiruvchi so‘zlar reja kartasida ko‘rinmaydi (shartlar sahifasida bor)');
    const hrefs = await p.locator('.mock-plan a.path-step').evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));
    assert.ok(hrefs.length >= 1 && hrefs.every((h) => /^#\/(learn\/[\w-]+|mocks\/(reading|listening)\/[\w-]+|placement)$/.test(h)), `reja havolalari bevosita: ${hrefs.join(', ')}`);
    await p.waitForTimeout(1800); // 600 ms dan keyin savolnomaga qaytarib yubormasligi kerak
    assert.match(p.url(), /#\/mocks\/reading\/reading-5/, 'natijani ko‘rib bo‘lmay savolnomaga yo‘naltirilmadi');
    // Yangilash: natija ikki marta yozilmaydi
    await p.reload(); await p.getByText('Natijangiz asosida shaxsiy reja').waitFor({ timeout: 10000 });
    await p.waitForTimeout(800);
    const results = await p.evaluate(() => (JSON.parse(localStorage.getItem('bandly.results.v1') ?? '[]') as { title: string }[]).length);
    assert.equal(results, 1, 'natijalar tarixida bitta yozuv');
    // Takroriy so'rov (callback/refresh): server bitta natija, XP ikki marta berilmaydi
    const tk = (await p.evaluate(() => JSON.parse(localStorage.getItem('bandly.account.v1') ?? 'null') as { token: string }))!.token;
    const attemptId = String((await p.evaluate(() => JSON.parse(localStorage.getItem('bandly.attempt.v1.reading:reading-5') ?? 'null') as { startedAt: number })).startedAt);
    const answers = (await p.evaluate(() => JSON.parse(localStorage.getItem('bandly.attempt.v1.reading:reading-5') ?? 'null') as { answers: Record<string, unknown> })).answers;
    const g1 = (await api('/api/mock/grade', { method: 'POST', token: tk, body: JSON.stringify({ kind: 'reading', testId: 'reading-5', answers, attemptId }) })).json;
    const g2 = (await api('/api/mock/grade', { method: 'POST', token: tk, body: JSON.stringify({ kind: 'reading', testId: 'reading-5', answers, attemptId }) })).json;
    assert.equal(g1.resultId, g2.resultId, 'takroriy baholash bitta natija yozuvi'); assert.equal(g2.xp, 0, 'takroriy baholashda XP qayta berilmaydi');
    const raw = new DatabaseSync(DB);
    const n = (raw.prepare("SELECT COUNT(*) AS n FROM exam_results WHERE player_id = (SELECT id FROM players WHERE nickname = 'Mehmon Mock') AND test_id = 'reading-5'").get() as { n: number }).n;
    raw.close();
    assert.equal(n, 1, 'bazada bitta natija');
    await p.context().close();
  });

  await step('I. Creator linki → bridge sahifa → veb → ro‘yxat → creator kabinetida voronka', async () => {
    const mk = async (nickname: string) => String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname }) })).json.token);
    const adminT = await mk('E2E Admin'), crT = await mk('E2E Creator'); adminToken = adminT;
    assert.equal((await api('/api/staff/role', { method: 'POST', token: adminT, body: JSON.stringify({ nickname: 'E2E Creator', role: 'creator' }) })).status, 200);
    const link = (await api('/api/creator/links', { method: 'POST', token: crT, body: JSON.stringify({ kind: 'reel', label: 'E2E Reel', lang: 'ru' }) })).json.link as { code: string };
    // Haqiqiy mobil brauzer UA (HeadlessChrome — bot sifatida filtrlanadi: bu ham to'g'ri xulq)
    const ctx = await browser.newContext({ locale: 'uz-UZ', viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => problems.push(`${scenario}: JS xato ${e.message.slice(0, 160)}`));
    await p.goto(`${base}/r/${link.code}`);
    assert.match(await p.evaluate(() => document.documentElement.lang), /ru/, 'bridge sahifa link tilida');
    assert.ok(await p.locator('#web').count(), 'veb-saytda davom etish tugmasi');
    assert.equal(await p.locator('a[href^="https://t.me/"]').count(), 0, 'bot sozlanmagan — Telegram tugmasi yo‘q');
    await p.locator('#web').click();
    await p.waitForURL(/\/\?ref=[a-z2-9]+&cid=[a-f0-9]{16}#\//);
    await p.waitForSelector('.w-hero', { timeout: 10000 });
    const ls = await p.evaluate(() => ({ ref: localStorage.getItem('bandly.ref'), first: localStorage.getItem('bandly.ref.first'), cid: localStorage.getItem('bandly.cid') }));
    assert.ok(ls.ref?.includes(link.code) && ls.first?.includes(link.code) && /[a-f0-9]{16}/.test(ls.cid ?? ''), 'ref, first-touch va click identifikatori saqlandi');
    await p.locator('.w-hero a.btn.primary').first().click();   // signup_start (click bilan bog'lanadi); sahifa link tilida (ru), shuning uchun matn emas, element bo'yicha
    await p.waitForURL(/#\/login/); await p.waitForTimeout(500);
    const nick = p.locator('input[type=text][maxlength="20"]').first(); await nick.fill('E2E Talaba'); await nick.press('Enter'); // til (ru) va matndan mustaqil
    await p.waitForURL(/#\/start/);
    const ov = (await api('/api/creator/overview?days=30', { token: crT })).json;
    assert.equal(ov.funnel.signups, 1, 'ro‘yxatdan o‘tish creator voronkasida'); assert.equal(ov.funnel.uniqueClicks, 1); assert.equal(ov.funnel.landingViews, 1, 'bridge JS ko‘rishi'); assert.equal(ov.funnel.signupStarts, 1, 'signup_start click bilan bog‘landi');
    assert.equal(ov.links[0].signups, 1);
    // Creator kabineti (brauzerda): link va voronka ko'rinadi, o'quvchi ma'lumoti yo'q
    const c = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: crT, nickname: 'E2E Creator' }) });
    await c.goto(`${base}/#/creator`); await c.getByText('Batafsil statistika').click(); await c.getByText('Havolalar va voronka').waitFor({ timeout: 10000 });
    await c.getByText('E2E Reel').first().waitFor({ timeout: 8000 });
    assert.match(await text(c), /Voronka/); assert.match(await text(c), new RegExp(`/r/${link.code}`), 'qisqa havola ko‘rsatiladi');
    assert.doesNotMatch(await text(c), /E2E Talaba/, 'creator o‘quvchi laqabini ko‘rmaydi');
    await p.context().close(); await c.context().close();
  });

  await step('J. Hamkorlik: mehmon bosh sahifadan hamkorlik sahifasiga o‘tadi, ariza qoldiradi → admin «Arizalar»da ko‘radi', async () => {
    const g = await page();
    await g.goto(`${base}/#/welcome`);
    await g.locator('a.partner-promo').click();
    await g.getByRole('heading', { name: 'Uch yo‘l: taklif qiling, video qiling, elchi bo‘ling' }).waitFor({ timeout: 8000 });
    // Uchta aniq yo'l (taklif, bloger, elchi); narxlar va shartlar «Batafsil» ichida
    assert.equal(await g.locator('.path-card').count(), 3, 'uchta yo‘l kartasi');
    await g.getByText('Batafsil: narxlar, misollar va shartlar').click();
    await g.getByRole('heading', { name: 'Bitta video uchun qancha olasiz?' }).waitFor({ timeout: 8000 });
    // Egasining 3 ta misoli: bonuslar ustma-ust qo'shilmaydi
    const ex = (await g.locator('.vp-examples').innerText()).replace(/[\s\u00a0\u202f]+/g, ' ');
    assert.match(ex, /9 999 ko‘rish, 49 o‘quvchi faqat video uchun 50 000 so‘m/, '1-misol: normaga yetmagan — faqat video uchun');
    assert.match(ex, /99 000 ko‘rish, 99 o‘quvchi 50 000 \+ 50 000 \+ 50 000 = 150 000 so‘m/, '2-misol');
    assert.match(ex, /100 000 ko‘rish, 100 o‘quvchi 50 000 \+ 200 000 \+ 150 000 = 400 000 so‘m/, '3-misol: eng yuqori');
    assert.match((await g.locator('.vp-month').innerText()).replace(/[\s\u00a0\u202f]+/g, ' '), /15 × 400 000 = 6 000 000 so‘mgacha/, 'oyiga 15 video');
    assert.ok(await g.getByText('Summa tasdiqlangach 14 kun ichida to‘lanadi.').count(), 'to‘lov muddati ko‘rinadi');
    // Mehmon «Bloger bo'lish» bosadi → kirish sahifasi (bosh sahifaga emas!), qaytish manzili — shu sahifa
    await g.getByRole('button', { name: 'Kirish va bloger bo‘lish' }).first().click();
    await g.waitForFunction(() => location.hash.startsWith('#/login?next='), undefined, { timeout: 8000 });
    assert.match(decodeURIComponent(await g.evaluate(() => location.hash)), /^#\/login\?next=#\/partners$/, 'kirishdan keyin hamkorlik sahifasiga qaytadi');
    await g.goto(`${base}/#/partners`);
    await g.getByText('O‘qituvchimisiz? Ariza qoldiring').click();
    // O'qituvchi ariza qoldiradi (bloger va elchi uchun ariza yo'q — ular tasdiqsiz boshlaydi)
    const form = g.locator('.partner-form');
    await form.getByLabel('Ismingiz').fill('E2E Ustoz');
    await form.getByLabel('Sahifangiz yoki kanalingiz').fill('tiktok.com/@e2e.ustoz');
    await form.getByLabel('Obunachilar soni').selectOption('10k-100k');
    await form.getByLabel('Telegram yoki telefon').fill('@e2e_bloger');
    const send = g.getByRole('button', { name: 'Ariza yuborish' });
    assert.ok(await send.isDisabled(), 'rozilikdan oldin yuborib bo‘lmaydi');
    await g.getByLabel('Ma’lumotlarimni hamkorlik bo‘yicha bog‘lanish uchun ishlatishga roziman').check();
    await send.click();
    await g.getByText('Arizangiz qabul qilindi').waitFor({ timeout: 8000 });
    const a = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: adminToken, nickname: 'E2E Admin' }) });
    await a.goto(`${base}/#/admin`);
    await a.getByRole('tab', { name: 'Hamkorlar' }).click();
    await a.getByRole('tab', { name: 'Arizalar' }).click();
    await a.getByText('E2E Ustoz').waitFor({ timeout: 8000 });
    assert.ok(await a.getByText('@e2e_bloger').count(), 'aloqa ko‘rinadi');
    await a.getByLabel('Holat').first().selectOption('contacted');
    await a.getByText('Saqlandi').waitFor({ timeout: 8000 });
    const apps = (await api('/api/staff/partners', { token: adminToken })).json.apps as { name: string; status: string }[];
    assert.equal(apps.find((x) => x.name === 'E2E Ustoz')?.status, 'contacted');
    // Admin video to'lov shartlarini tahrirlaydi — hamkorlik sahifasi yangi qiymatni ko'rsatadi
    await a.getByRole('tab', { name: 'Video to‘lovlari' }).click();
    await a.getByText('Shartlarni o‘zgartirish').click();
    await a.getByLabel('Instagram sahifamiz').fill('sellzen.uz');
    await a.getByRole('button', { name: 'Shartlarni saqlash' }).click();
    await a.getByText('Shartlar saqlandi').waitFor({ timeout: 8000 });
    assert.equal((await api('/api/partners/terms')).json.video.instagram, 'sellzen.uz');
    await g.goto(`${base}/#/partners`); await g.reload();
    await g.getByText('Batafsil: narxlar, misollar va shartlar').click();
    await g.getByText('Videoda Instagram sahifamizni belgilang: @sellzen.uz.').waitFor({ timeout: 8000 });
  });

  await step('F5. Promo kod: admin yaratadi → o‘quvchi «Tariflar»da kiritadi → bepul General English (ovozsiz); ikkinchi marta rad etiladi', async () => {
    assert.ok(adminToken, 'admin tokeni');
    const mkc = await api('/api/admin/promo-codes', { method: 'POST', token: adminToken, body: JSON.stringify({ code: 'E2EPROMO', days: 30, maxUses: 5, note: 'e2e' }) });
    assert.equal(mkc.status, 200, JSON.stringify(mkc.json));
    assert.equal((await api('/api/promo/redeem', { method: 'POST', body: JSON.stringify({ code: 'E2EPROMO' }) })).status, 401, 'kirmagan foydalanuvchi ishlata olmaydi');
    const tk = String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: 'Promo Buyer' }) })).json.token);
    const p = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: tk, nickname: 'Promo Buyer' }), 'bandly.onboard.v1': JSON.stringify({ goal: 'ielts', minutes: 20 }), 'bandly.profile.v1': JSON.stringify({ level: 'A1', xp: 0 }) });
    await p.goto(`${base}/#/pricing`); await p.waitForTimeout(1200);
    await p.locator('#promo-code').fill('e2epromo');
    await p.getByRole('button', { name: 'Faollashtirish', exact: true }).click();
    await p.getByText('Promo kod faollashdi: 30 kun Starter.').waitFor({ timeout: 8000 });
    assert.equal((await api('/api/me', { token: tk })).json.plan, 'general', 'bo‘limlar ochildi');
    assert.equal((await api('/api/coach/minutes', { token: tk })).json.total, 0, 'Sellzen daqiqasi yo‘q');
    assert.equal((await api('/api/promo/redeem', { method: 'POST', token: tk, body: JSON.stringify({ code: 'E2EPROMO' }) })).status, 409, 'ikkinchi marta rad etiladi');
    assert.equal((await api('/api/promo/redeem', { method: 'POST', token: tk, body: JSON.stringify({ code: 'NOSUCHCODE' }) })).status, 404);
    await p.context().close();
  });

  await step('LANG-2. «Tillar» tarifi: to‘lov yoqilganda A1 bepul, A2+ qulf (paywall) → admin «Tillar» obunasini beradi → dars ochiladi; to‘lov o‘chirilsa hammasi ochiq', async () => {
    const setPaywall = async (v: number) => assert.equal((await api('/api/admin/settings', { method: 'PUT', token: adminToken, body: JSON.stringify({ values: { LANG_PAYWALL: v } }) })).status, 200);
    const tk = String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: 'Lang Buyer' }) })).json.token);
    // Rus A1 to'liq o'tilgan (A2 ketma-ketlik bo'yicha ochiq), faqat to'lov qulfi sinaladi
    const a1done: Record<string, { n: number; best: number; at: number }> = {}; for (const m of COURSES.ru.modules) if (m.level === 'A1') for (const l of m.lessons) a1done[l.id] = { n: 1, best: 90, at: 1 };
    const prog = JSON.stringify({ ru: { srs: {}, done: a1done } });
    const seed = { 'bandly.account.v1': JSON.stringify({ token: tk, nickname: 'Lang Buyer' }), 'bandly.course.v1': prog };
    try {
      assert.equal((await api('/api/pay/config')).json.limits.lang.paywall, 0, 'standart: to‘lov o‘chiq');
      await setPaywall(2);
      assert.equal((await api('/api/pay/config')).json.limits.lang.paywall, 2);
      const c = await uaPage(UA.android, { seed });
      await c.p.goto(`${base}/#/til/ru`); await c.p.getByText('Kirill alifbosi va o‘qish').first().waitFor({ timeout: 10000 });
      assert.equal(await c.p.locator('.pro-tag').count(), 0, 'xaritada Pro/shart belgilari yo‘q (qo‘rqitmaslik)');
      assert.equal(await c.p.locator('.lang-pro-note').count(), 0, 'xaritada narx/shart kartasi yo‘q');
      await c.p.goto(`${base}/#/til/ru/ru.a1`); await c.p.getByRole('button', { name: /^Boshlash/ }).first().waitFor({ timeout: 8000 });
      await c.p.goto(`${base}/#/til/ru/ru.u11l1`); await c.p.locator('.lang-paywall').waitFor({ timeout: 8000 });
      assert.match(await c.p.locator('.lang-unlock').innerText(), /Starter/, 'A2 qulf ekrani: barcha tillar bir tarifda — Starter');
      assert.match(await c.p.locator('.unlock-way.pay').innerText(), /49\s000/, 'bitta til A2+: 49 000 so‘m / oy');
      assert.match(await c.p.locator('.lang-paywall').innerText(), /A1 tugadi/, 'A2 sharti A1 tugagach chiqadi');
      assert.equal(await c.p.getByRole('button', { name: /^Boshlash/ }).count(), 0, 'qulflangan dars boshlanmaydi');
      await c.p.locator('.unlock-plan').click(); await c.p.waitForURL(/#\/pricing/, { timeout: 5000 });
      await c.p.getByRole('heading', { name: 'Starter', exact: true }).first().waitFor({ timeout: 10000 });
      await c.ctx.close();
      // Admin «Tillar» beradi (faqat shu yo'l): All Access shart emas
      const g = await api('/api/staff/grant', { method: 'POST', token: adminToken, body: JSON.stringify({ nickname: 'Lang Buyer', track: 'lang', days: 30, reason: 'e2e tillar' }) });
      assert.equal(g.status, 200, JSON.stringify(g.json));
      const me = (await api('/api/me', { token: tk })).json;
      assert.ok(me.subs?.lang > Date.now(), '/api/me «lang» muddatini qaytaradi'); assert.notEqual(me.plan, 'general', 'Tillar — AI/imtihon tarifi emas');
      const c2 = await uaPage(UA.android, { seed });
      await c2.p.goto(`${base}/#/til/ru/ru.u11l1`); await c2.p.getByRole('button', { name: /^Boshlash/ }).first().waitFor({ timeout: 10000 });
      assert.equal(await c2.p.locator('.lang-paywall').count(), 0, 'obunachiga paywall yo‘q');
      await c2.ctx.close();
      // Starter (grammar bo'limi) — barcha tillar shartsiz ochiq
      const stTk = String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: 'Lang Starter' }) })).json.token);
      assert.equal((await api('/api/staff/grant', { method: 'POST', token: adminToken, body: JSON.stringify({ nickname: 'Lang Starter', track: 'grammar', days: 30, reason: 'e2e starter' }) })).status, 200);
      assert.equal((await api('/api/lang/status', { token: stTk })).json.full, true, 'Starter — barcha tillar ochiq');
      const c4 = await uaPage(UA.android, { seed: { 'bandly.account.v1': JSON.stringify({ token: stTk, nickname: 'Lang Starter' }), 'bandly.course.v1': prog } });
      await c4.p.goto(`${base}/#/til/ru/ru.u11l1`); await c4.p.getByRole('button', { name: /^Boshlash/ }).first().waitFor({ timeout: 10000 });
      assert.equal(await c4.p.locator('.lang-unlock').count(), 0, 'Starter obunachisiga shart ekrani yo‘q');
      await c4.ctx.close();
      // To'lov o'chirilsa (0) — obunasiz ham hamma ochiq
      await setPaywall(0);
      const c3 = await uaPage(UA.android, { seed: { 'bandly.account.v1': JSON.stringify({ token: String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: 'Lang Free' }) })).json.token), nickname: 'Lang Free' }), 'bandly.course.v1': prog } });
      await c3.p.goto(`${base}/#/til/ru/ru.u11l1`); await c3.p.getByRole('button', { name: /^Boshlash/ }).first().waitFor({ timeout: 10000 });
      assert.equal(await c3.p.locator('.lang-paywall').count(), 0, 'to‘lov o‘chiq: paywall yo‘q');
      await c3.ctx.close();
    } finally { await setPaywall(0); }
  });

  await step('LANG-3. Til ochish: bepul qism tugaguncha shart/narx ko‘rinmaydi → 1-unitdan keyin qisqa shart va shaxsiy havola → 2 faol do‘st → o‘zi ochiladi; A2 sharti A1 tugaguncha yo‘q; boshqa til alohida', async () => {
    const setPaywall = async (v: number) => assert.equal((await api('/api/admin/settings', { method: 'PUT', token: adminToken, body: JSON.stringify({ values: { LANG_PAYWALL: v } }) })).status, 200);
    const tk = String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: 'Invite Host' }) })).json.token);
    const free: Record<string, { n: number; best: number; at: number }> = {}; for (const m of COURSES.ru.modules.slice(0, 2)) for (const l of m.lessons) free[l.id] = { n: 1, best: 90, at: 1 };
    const seed = { 'bandly.account.v1': JSON.stringify({ token: tk, nickname: 'Invite Host' }), 'bandly.course.v1': JSON.stringify({ ru: { srs: {}, done: free } }) };
    try {
      await setPaywall(2);
      const c = await uaPage(UA.android, { seed });
      // Bepul qism tugamaguncha: xaritada narx/shart yo'q, keyingi unit darsi oddiy «oldingi darsdan keyin» bilan yopiq (shart ekrani EMAS)
      const fresh = await uaPage(UA.android, { seed: { 'bandly.account.v1': seed['bandly.account.v1'] } });
      await fresh.p.goto(`${base}/#/til/ru`); await fresh.p.getByText('Kirill alifbosi va o‘qish').first().waitFor({ timeout: 10000 });
      const mapTxt = await fresh.p.locator('.lang-map').innerText();
      assert.doesNotMatch(mapTxt, /\d[\d\s ]*so‘m|do‘stingizni taklif|Pro\b|tarifi?da\b/i, 'xaritada pul va shart haqida hech narsa yo‘q');
      await fresh.p.goto(`${base}/#/til/ru/ru.a1`); await fresh.p.getByRole('button', { name: /^Boshlash/ }).first().waitFor({ timeout: 8000 });
      await fresh.p.goto(`${base}/#/til/ru/ru.u2l1`); await fresh.p.getByText('Bu dars oldingi darsdan keyin ochiladi.').waitFor({ timeout: 8000 });
      assert.equal(await fresh.p.locator('.lang-unlock').count(), 0, 'navbati kelmagan darsda shart ko‘rsatilmaydi');
      await fresh.ctx.close();
      // Boshlanish (alifbo + 1-unit) — shartsiz ochiq
      await c.p.goto(`${base}/#/til/ru/ru.u1l1`); await c.p.getByRole('button', { name: /^Boshlash/ }).first().waitFor({ timeout: 10000 });
      // 2-unit — A1 qulfi: ekranda shaxsiy havola, progress va to'lov
      await c.p.goto(`${base}/#/til/ru/ru.u2l1`); await c.p.locator('.unlock-way.invite .invite-link code').waitFor({ timeout: 10000 });
      const link = await c.p.locator('.unlock-way.invite .invite-link code').innerText();
      assert.match(link, /\?ref=[a-z2-9]{6,10}#\/til\/ru$/, 'havola shu til kursiga olib boradi');
      assert.match(await c.p.locator('.unlock-count').innerText(), /0 \/ 2/);
      assert.match(await c.p.locator('.lang-paywall').innerText(), /2 ta do‘st/, 'shart bitta gapda: 2 do‘st yoki bir martalik to‘lov');
      assert.match(await c.p.locator('.unlock-way.invite a.btn').getAttribute('href') ?? '', /^https:\/\/t\.me\/share\/url\?url=/, 'Telegram’da yuborish tugmasi');
      assert.match(await c.p.locator('.unlock-way.pay').innerText(), /15\s000/, 'A1: 15 000 so‘m bir marta');
      assert.equal(await c.p.getByRole('button', { name: /^Boshlash/ }).count(), 0);
      // 2 ta faol do'st (havola orqali kelgan, Telegram bilan bog'langan, birinchi darsni tugatgan)
      const raw = new DatabaseSync(DB);
      const host = (raw.prepare("SELECT id FROM players WHERE nickname = 'Invite Host'").get() as { id: number }).id;
      for (const [i, nick] of ['Friend One', 'Friend Two'].entries()) {
        await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: nick }) });
        raw.prepare('UPDATE players SET referred_by = ?, ref_rewarded = 1, tg_id = ? WHERE nickname = ?').run(host, 700001 + i, nick);
      }
      raw.close();
      await c.p.reload(); // do'stlar yetarli — o'zi ochiladi (tugma bosish shart emas)
      await c.p.getByRole('button', { name: /^Boshlash/ }).first().waitFor({ timeout: 15000 });
      const st = (await api('/api/lang/status', { token: tk })).json;
      assert.equal(st.unlocks.ru.a1, null, 'rus A1 doimiy ochildi'); assert.equal(st.available, 0, 'do‘stlar sarflandi'); assert.equal(st.unlocks.de.a1, false, 'nemis alohida');
      // A2 sharti A1 tugamaguncha ko'rinmaydi (LANG-2 da A1 tugagach chiqishi tekshiriladi)
      await c.p.goto(`${base}/#/til/ru/ru.u11l1`); await c.p.getByText('Bu dars oldingi darsdan keyin ochiladi.').waitFor({ timeout: 10000 });
      assert.equal(await c.p.locator('.lang-unlock').count(), 0);
      await c.ctx.close();
      // Do'stlar yetmasa — server rad etadi
      assert.equal((await api('/api/lang/unlock', { method: 'POST', token: tk, body: JSON.stringify({ lang: 'de', level: 'a1' }) })).status, 409);
    } finally { await setPaywall(0); }
  });

  await step('DE-G. Nemis: Goethe uslubidagi mashq testi — 30 darsdan keyin ochiladi, Hören 15 + Lesen 15, natija modul bo‘yicha %', async () => {
    const ids = COURSES.de.modules.flatMap((m) => m.lessons).slice(0, 30).map((l) => l.id);
    const done: Record<string, { n: number; best: number; at: number }> = {}; for (const id of ids) done[id] = { n: 1, best: 90, at: 1 };
    const c = await uaPage(UA.android, { seed: { 'bandly.course.v1': JSON.stringify({ de: { srs: {}, done } }) } });
    await c.p.goto(`${base}/#/til/de`); await c.p.getByRole('heading', { name: 'Goethe uslubidagi mashq testi' }).waitFor({ timeout: 10000 });
    await c.p.getByRole('button', { name: /^Testni boshlash/ }).click(); await c.p.waitForURL(/#\/til\/de\/mock$/);
    await c.p.getByRole('button', { name: /^Boshlash/ }).click();
    let guard = 0, picks = 0;
    while (guard++ < 300 && !(await c.p.locator('.lang-done').count())) {
      const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); picks++; await c.p.waitForTimeout(30); continue; }
      await c.p.waitForTimeout(60);
    }
    assert.ok(picks >= 28, `30 savol javoblandi: ${picks}`);
    const txt = await c.p.locator('.lang-done').innerText();
    assert.match(txt, /Hören: \d+%/); assert.match(txt, /Lesen: \d+%/); assert.match(txt, /60%/);
    const saved = JSON.parse(await c.p.evaluate(() => localStorage.getItem('bandly.course.v1') ?? '{}')) as { de?: { done: Record<string, unknown> } };
    assert.ok(saved.de?.done['mock.goethe'] !== undefined, 'Goethe test natijasi saqlangan');
    await c.ctx.close();
  });

  await step('DE-1. Nemis kursi (ichki ko‘rik): tovushlar darsi → mashqlar (lotin yozuvi, ä ö ü ß tugmalari) → natija; audio 404 emas; keyingi dars ochiladi; hub’da ochiq', async () => {
    const c = await uaPage(UA.android, { seed: { 'bandly.de.preview': '1' } });
    const bad: string[] = []; const audio: string[] = []; c.p.on('response', (r) => { const u = r.url(); if (u.includes('/audio/de/') && u.endsWith('.mp3')) { audio.push(u); if (r.status() >= 400) bad.push(`${r.status()} ${u}`); } });
    await c.p.goto(`${base}/#/til`); await c.p.getByRole('heading', { name: 'Nemis tili' }).first().waitFor({ timeout: 10000 });
    assert.ok((await c.p.getByRole('button', { name: /^(Boshlash|Davom etish)/ }).count()) >= 2, 'hub’da koreys va nemis kursi ochiq');
    await c.p.goto(`${base}/#/til/de`); await c.p.getByText('Nemis tovushlari va o‘qish').first().waitFor({ timeout: 10000 });
    await c.p.goto(`${base}/#/til/de/de.s1`); await c.p.getByRole('button', { name: /^Boshlash/ }).first().click();
    let typed = 0, guard = 0;
    while (guard++ < 160 && !(await c.p.locator('.lang-done').count())) {
      if (await c.p.locator('.ex-speak').count()) { await c.p.locator('.ex-speak').getByRole('button', { name: /O‘tkazib yuborish/ }).click(); continue; } // mikrofonsiz: yozib javob qatori turadi, o'tkazamiz
      if (await c.p.locator('.fb').count()) { await c.p.locator('.fb .btn').click(); continue; }
      if (await c.p.locator('.lang-between').count()) { await c.p.waitForTimeout(150); const over = await c.p.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight); assert.ok(over <= 2, `1-qism natija sahifasi skrol bo‘lmasligi kerak (ortiqcha ${over}px)`); await c.p.locator('.lang-between .btn.primary').click(); continue; }
      if (await c.p.locator('.ex-learn').count()) { await c.p.locator('.ex-next').click(); continue; }
      if (await c.p.locator('.latin-in').count()) {
        typed++; assert.equal(await c.p.locator('.latin-keys .jamo-key').count(), 4, 'ä ö ü ß tugmalari');
        await c.p.locator('.latin-field').fill('Haus'); await c.p.locator('.latin-keys .jamo-key').first().click();
        assert.match(await c.p.locator('.latin-field').inputValue(), /Hausä$/, 'umlaut tugmasi matnga qo‘shiladi');
        await c.p.locator('.latin-field').fill('Danke'); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue;
      }
      if (await c.p.locator('.match').count()) {
        for (let k = 0; k < 8 && !(await c.p.locator('.fb').count()); k++) {
          const l = c.p.locator('.match-col').first().locator('.opt:not(.ok)').first(); if (!(await l.count())) break; await l.click();
          const rs = c.p.locator('.match-col').nth(1).locator('.opt:not(.ok)'); const n = await rs.count();
          for (let j = 0; j < n; j++) { await rs.nth(j).click(); if (!(await c.p.locator('.match-col').first().locator('.opt.sel').count())) break; }
        }
        continue;
      }
      if (await c.p.locator('.ex-talk').count()) {
        await checkTalkLayout(c.p);
        const o = c.p.locator('.ex-talk .opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); await c.p.waitForTimeout(60); continue; }
        const b = c.p.locator('.ex-talk .btn'); if (await b.count()) { await b.first().click(); continue; }
      }
      if (await c.p.locator('.tiles').count()) { const ts = c.p.locator('.tiles .tile'); const n = await ts.count(); for (let j = 0; j < n; j++) await ts.nth(j).click({ force: true }).catch(() => undefined); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue; }
      const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); continue; }
      await c.p.waitForTimeout(80);
    }
    await c.p.locator('.lang-done').waitFor({ timeout: 5000 }); await c.p.waitForTimeout(150);
    const overDone = await c.p.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight); assert.ok(overDone <= 2, `dars natijasi sahifasi skrol bo‘lmasligi kerak (ortiqcha ${overDone}px)`);
    assert.ok(typed >= 1, 'lotin yozuvi kiritish mashqi bor');
    assert.ok(audio.length >= 5, `nemis audio fayllari yuklandi (${audio.length})`); assert.deepEqual(bad, [], 'nemis audio 404 emas');
    const saved = JSON.parse(await c.p.evaluate(() => localStorage.getItem('bandly.course.v1') ?? '{}')) as { de?: { done: Record<string, unknown> } };
    assert.ok(saved.de?.done['de.s1'], 'dars o‘tilgan deb saqlandi (2-qismdan keyin)');
    // 3-unit: artikl ranglari (der/die/das) o‘rgatish ekranida ko‘rinadi
    const seed3: Record<string, { n: number; best: number; at: number }> = {}; for (const id of ['de.s1', 'de.s2', 'de.s3', 'de.u1l1', 'de.u1l2', 'de.u1l3', 'de.u2l1', 'de.u2l2', 'de.u2l3']) seed3[id] = { n: 1, best: 90, at: 1 };
    const c2 = await uaPage(UA.android, { seed: { 'bandly.de.preview': '1', 'bandly.course.v1': JSON.stringify({ de: { srs: {}, done: seed3 } }) } });
    await c2.p.goto(`${base}/#/til/de/de.u3l1`); await c2.p.getByRole('button', { name: /^Boshlash/ }).first().click();
    await c2.p.locator('.ex-learn .big-tx .art').first().waitFor({ timeout: 8000 });
    assert.match(await c2.p.locator('.ex-learn .big-tx .art').first().getAttribute('class') ?? '', /art-(der|die|das)/, 'artikl jins rangi sinfi');
    await c2.ctx.close();
    await c.ctx.close();
  });

  await step('RU-1. Rus kursi: hub’da ochiq (migrant so‘zisiz); alifbo darsi → mashqlar (ekrandagi kirill klaviaturasi) → natija; audio 404 emas', async () => {
    const c = await uaPage(UA.android);
    const bad: string[] = []; const audio: string[] = []; c.p.on('response', (r) => { const u = r.url(); if (u.includes('/audio/ru/') && u.endsWith('.mp3')) { audio.push(u); if (r.status() >= 400) bad.push(`${r.status()} ${u}`); } });
    await c.p.goto(`${base}/#/til`); await c.p.getByRole('heading', { name: /Rus tili/ }).first().waitFor({ timeout: 10000 });
    const hub = await c.p.locator('.lang-hub').innerText();
    assert.match(hub, /Kirill alifbosidan/, 'rus kartasi: kirill alifbosidan boshlanadi'); assert.ok((await c.p.getByRole('button', { name: /^(Boshlash|Davom etish)/ }).count()) >= 3, 'hub’da koreys, nemis va rus kursi ochiq'); assert.doesNotMatch(hub, /migrant/i, 'hub’da «migrant» so‘zi yo‘q');
    await c.p.goto(`${base}/#/til/ru`); await c.p.getByText('Kirill alifbosi va o‘qish').first().waitFor({ timeout: 10000 });
    await c.p.goto(`${base}/#/til/ru/ru.a1`); await c.p.getByRole('button', { name: /^Boshlash/ }).first().click();
    let typed = 0, guard = 0;
    while (guard++ < 160 && !(await c.p.locator('.lang-done').count())) {
      if (await c.p.locator('.ex-speak').count()) { await c.p.locator('.ex-speak').getByRole('button', { name: /O‘tkazib yuborish/ }).click(); continue; } // mikrofonsiz: yozib javob qatori turadi, o'tkazamiz
      if (await c.p.locator('.fb').count()) { await c.p.locator('.fb .btn').click(); continue; }
      if (await c.p.locator('.lang-between').count()) { await c.p.locator('.lang-between .btn.primary').click(); continue; }
      if (await c.p.locator('.ex-learn').count()) { await c.p.locator('.ex-next').click(); continue; }
      if (await c.p.locator('.cyr-in').count()) {
        typed++; assert.equal(await c.p.locator('.cyr-in .cyr-key[lang="ru"]').count(), 33, 'ekranda 33 ta rus harfi');
        await c.p.locator('.cyr-in .latin-field').fill('ко'); await c.p.locator('.cyr-in .cyr-key', { hasText: /^т$/ }).click();
        assert.equal(await c.p.locator('.cyr-in .latin-field').inputValue(), 'кот', 'ekrandagi tugma matnga harf qo‘shadi');
        await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue;
      }
      if (await c.p.locator('.match').count()) {
        for (let k = 0; k < 8 && !(await c.p.locator('.fb').count()); k++) {
          const l = c.p.locator('.match-col').first().locator('.opt:not(.ok)').first(); if (!(await l.count())) break; await l.click();
          const rs = c.p.locator('.match-col').nth(1).locator('.opt:not(.ok)'); const n = await rs.count();
          for (let j = 0; j < n; j++) { await rs.nth(j).click(); if (!(await c.p.locator('.match-col').first().locator('.opt.sel').count())) break; }
        }
        continue;
      }
      if (await c.p.locator('.ex-talk').count()) {
        await checkTalkLayout(c.p);
        const o = c.p.locator('.ex-talk .opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); await c.p.waitForTimeout(60); continue; }
        const b = c.p.locator('.ex-talk .btn'); if (await b.count()) { await b.first().click(); continue; }
      }
      if (await c.p.locator('.tiles').count()) { const ts = c.p.locator('.tiles .tile'); const n = await ts.count(); for (let j = 0; j < n; j++) await ts.nth(j).click({ force: true }).catch(() => undefined); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue; }
      const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); continue; }
      await c.p.waitForTimeout(80);
    }
    await c.p.locator('.lang-done').waitFor({ timeout: 5000 });
    assert.ok(typed >= 1, 'kirill yozuvida yozish mashqi bor');
    assert.ok(audio.length >= 5, `rus audio fayllari yuklandi (${audio.length})`); assert.deepEqual(bad, [], 'rus audio 404 emas');
    const saved = JSON.parse(await c.p.evaluate(() => localStorage.getItem('bandly.course.v1') ?? '{}')) as { ru?: { done: Record<string, unknown> } };
    assert.ok(saved.ru?.done['ru.a1'], 'dars o‘tilgan deb saqlandi (2-qismdan keyin)');
    await c.ctx.close();
  });

  await step('TR-1. Turk kursi (ovozli): hub’da ochiq; alifbo darsi → mashqlar (ç ğ ı ö ş ü tugmalari) → natija; tinglash tugmasi bor, audio fayllar 404 emas', async () => {
    const c = await uaPage(UA.android);
    const audio: string[] = [], audioBad: string[] = []; c.p.on('response', (r) => { if (r.url().includes('/audio/tr/')) { audio.push(r.url()); if (r.status() >= 400) audioBad.push(`${r.status()} ${r.url()}`); } });
    await c.p.goto(`${base}/#/til`); await c.p.getByRole('heading', { name: /Turk tili/ }).first().waitFor({ timeout: 10000 });
    assert.match(await c.p.locator('section[aria-labelledby="tr-t"]').innerText(), /Alifbodan B2 gacha · \d+ ta dars/);
    assert.doesNotMatch(await c.p.locator('section[aria-labelledby="tr-t"]').innerText(), /ovoz tez orada/);
    await c.p.locator('section[aria-labelledby="tr-t"]').getByRole('button', { name: /Boshlash/ }).click(); await c.p.waitForURL(/#\/til\/tr$/);
    await c.p.getByText('Turk alifbosi va o‘qish').first().waitFor({ timeout: 10000 });
    assert.equal(await c.p.locator('.silent-note').count(), 0, '«ovoz qo‘shilmagan» yozuvi yo‘q');
    await c.p.goto(`${base}/#/til/tr/tr.a1`); await c.p.getByRole('button', { name: /^Boshlash/ }).first().click();
    let typed = 0, guard = 0, talk = 0, listenBtn = 0;
    while (guard++ < 160 && !(await c.p.locator('.lang-done').count())) {
      listenBtn += await c.p.locator('.ex .speak-btn, .fb .speak-btn').count();
      if (await c.p.locator('.ex-speak').count()) { await c.p.locator('.ex-speak').getByRole('button', { name: /O‘tkazib yuborish/ }).click(); continue; } // mikrofonsiz: yozib javob qatori turadi, o'tkazamiz
      if (await c.p.locator('.fb').count()) { await c.p.locator('.fb .btn').click(); continue; }
      if (await c.p.locator('.lang-between').count()) { await c.p.locator('.lang-between .btn.primary').click(); continue; }
      if (await c.p.locator('.ex-learn').count()) { await c.p.locator('.ex-next').click(); continue; }
      if (await c.p.locator('.latin-in').count()) {
        typed++; const keys = await c.p.locator('.latin-in .jamo-key').allInnerTexts();
        assert.deepEqual(keys, ['ç', 'ğ', 'ı', 'ö', 'ş', 'ü'], 'turkcha harflar tugmalari');
        await c.p.locator('.latin-in .latin-field').fill(''); await c.p.locator('.latin-in .jamo-key', { hasText: /^ç$/ }).click();
        assert.equal(await c.p.locator('.latin-in .latin-field').inputValue(), 'ç', 'tugma matnga harf qo‘shadi');
        await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue;
      }
      if (await c.p.locator('.match').count()) {
        for (let k = 0; k < 8 && !(await c.p.locator('.fb').count()); k++) {
          const l = c.p.locator('.match-col').first().locator('.opt:not(.ok)').first(); if (!(await l.count())) break; await l.click();
          const rs = c.p.locator('.match-col').nth(1).locator('.opt:not(.ok)'); const n = await rs.count();
          for (let j = 0; j < n; j++) { await rs.nth(j).click(); if (!(await c.p.locator('.match-col').first().locator('.opt.sel').count())) break; }
        }
        continue;
      }
      if (await c.p.locator('.ex-talk').count()) {
        talk++; await checkTalkLayout(c.p);
        const o = c.p.locator('.ex-talk .opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); await c.p.waitForTimeout(60); continue; }
        const b = c.p.locator('.ex-talk .btn'); if (await b.count()) { await b.first().click(); continue; }
      }
      if (await c.p.locator('.tiles').count()) { const ts = c.p.locator('.tiles .tile'); const n = await ts.count(); for (let j = 0; j < n; j++) await ts.nth(j).click({ force: true }).catch(() => undefined); await c.p.getByRole('button', { name: 'Tekshirish' }).click(); continue; }
      const o = c.p.locator('.opts .opt:not(:disabled)'); if (await o.count()) { await o.first().click(); continue; }
      await c.p.waitForTimeout(80);
    }
    await c.p.locator('.lang-done').waitFor({ timeout: 5000 });
    assert.ok(typed >= 1, 'turkcha yozish mashqi bor'); assert.ok(talk >= 1, 'suhbat (missiya) matn bilan ishlaydi');
    assert.ok(listenBtn > 0, 'tinglash tugmalari bor');
    assert.ok(audio.length > 0, 'turkcha audio yuklandi'); assert.deepEqual(audioBad, [], 'audio fayllar topildi (404 yo‘q)');
    const saved = JSON.parse(await c.p.evaluate(() => localStorage.getItem('bandly.course.v1') ?? '{}')) as { tr?: { done: Record<string, unknown> } };
    assert.ok(saved.tr?.done['tr.a1'], 'dars o‘tilgan deb saqlandi');
    await c.ctx.close();
  });

  await step('TR-2. Turk tili sharti (boshqa tillar kabi): alifbo + 1-unit bepul → 2-unitda shaxsiy havola (#/til/tr) va bir martalik to‘lov → 2 faol do‘st bilan ochiladi; A2 — alohida shart (do‘st yoki oylik to‘lov), to‘lov turi lang_a2_tr qabul qilinadi', async () => {
    const setPaywall = async (v: number) => assert.equal((await api('/api/admin/settings', { method: 'PUT', token: adminToken, body: JSON.stringify({ values: { LANG_PAYWALL: v } }) })).status, 200);
    const tk = String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: 'Turk Host' }) })).json.token);
    const free: Record<string, { n: number; best: number; at: number }> = {}; for (const m of COURSES.tr.modules.slice(0, 2)) for (const l of m.lessons) free[l.id] = { n: 1, best: 90, at: 1 };
    const acc = JSON.stringify({ token: tk, nickname: 'Turk Host' });
    try {
      await setPaywall(2);
      const c = await uaPage(UA.android, { seed: { 'bandly.account.v1': acc, 'bandly.course.v1': JSON.stringify({ tr: { srs: {}, done: free } }) } });
      await c.p.goto(`${base}/#/til/tr/tr.u1l1`); await c.p.getByRole('button', { name: /^Boshlash/ }).first().waitFor({ timeout: 10000 });
      await c.p.goto(`${base}/#/til/tr/tr.u2l1`); await c.p.locator('.unlock-way.invite .invite-link code').waitFor({ timeout: 10000 });
      assert.match(await c.p.locator('.unlock-way.invite .invite-link code').innerText(), /\?ref=[a-z2-9]{6,10}#\/til\/tr$/, 'havola turk kursiga olib boradi');
      assert.match(await c.p.locator('.lang-paywall').innerText(), /2 ta do‘st/);
      assert.match(await c.p.locator('.unlock-way.pay').innerText(), /15\s000/, 'A1: bir martalik to‘lov');
      assert.equal(await c.p.getByRole('button', { name: /^Boshlash/ }).count(), 0, 'qulflangan dars boshlanmaydi');
      const raw = new DatabaseSync(DB);
      const host = (raw.prepare("SELECT id FROM players WHERE nickname = 'Turk Host'").get() as { id: number }).id;
      for (const [i, nick] of ['Turk Friend 1', 'Turk Friend 2'].entries()) {
        await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: nick }) });
        raw.prepare('UPDATE players SET referred_by = ?, ref_rewarded = 1, tg_id = ? WHERE nickname = ?').run(host, 710001 + i, nick);
      }
      raw.close();
      await c.p.reload(); await c.p.getByRole('button', { name: /^Boshlash/ }).first().waitFor({ timeout: 15000 });
      const st = (await api('/api/lang/status', { token: tk })).json;
      assert.equal(st.unlocks.tr.a1, null, 'turk A1 doimiy ochildi'); assert.equal(st.unlocks.ru.a1, false, 'boshqa til alohida');
      await c.ctx.close();
      // A1 tugagach A2 sharti: do'st yoki oylik to'lov
      const a1: Record<string, { n: number; best: number; at: number }> = {}; for (const m of COURSES.tr.modules) if (m.level === 'A1') for (const l of m.lessons) a1[l.id] = { n: 1, best: 90, at: 1 };
      const a2 = COURSES.tr.modules.find((m) => m.level === 'A2')!.lessons[0]!.id;
      const c2 = await uaPage(UA.android, { seed: { 'bandly.account.v1': acc, 'bandly.course.v1': JSON.stringify({ tr: { srs: {}, done: a1 } }) } });
      await c2.p.goto(`${base}/#/til/tr/${a2}`); await c2.p.locator('.lang-paywall').waitFor({ timeout: 10000 });
      assert.match(await c2.p.locator('.lang-paywall').innerText(), /A1 tugadi/);
      assert.match(await c2.p.locator('.unlock-way.pay').innerText(), /49\s000/, 'A2: oylik to‘lov');
      await c2.ctx.close();
      assert.equal((await api('/api/pay/create', { method: 'POST', token: tk, body: JSON.stringify({ token: tk, track: 'lang_a2_tr', days: 30 }) })).status, 200, 'lang_a2_tr to‘lovi yaratiladi');
    } finally { await setPaywall(0); }
  });

  await step('K. Admin paneli: hamkor mukofot qoidasi — so‘mda yaratish, tahrirlash, yoqish; kredit rejimi «Limitlar»da', async () => {
    const a = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: adminToken, nickname: 'E2E Admin' }) });
    await a.goto(`${base}/#/admin`);
    await a.getByRole('tab', { name: 'Hamkorlar' }).click();
    await a.getByRole('tab', { name: 'Mukofot daftari' }).click();
    await a.getByText('Hali qoida yo‘q').waitFor({ timeout: 8000 });
    // Summalar SO'MDA: 50 000 so'm → serverda 5 000 000 tiyin
    await a.getByPlaceholder('Qoida nomi').fill('E2E faollashgan');
    await a.getByPlaceholder('Summa, so‘m').fill('50000'); await a.getByPlaceholder('Kutish, kun').fill('0'); await a.getByPlaceholder('Muddat, kun').fill('90');
    await a.getByPlaceholder('Hamkor chegarasi, so‘m').fill('200000'); await a.getByPlaceholder('Umumiy byudjet, so‘m').fill('1000000');
    await a.getByRole('button', { name: 'Qoida yaratish' }).click();
    await a.getByText('E2E faollashgan').first().waitFor({ timeout: 8000 });
    let rules = ((await api('/api/creatoradmin/rules', { token: adminToken })).json.rules ?? []) as { name: string; amountMinor: number; capPerCreatorMinor: number; budgetMinor: number; holdDays: number; windowDays: number; enabled: boolean }[];
    let r = rules.find((x) => x.name === 'E2E faollashgan')!;
    assert.deepEqual([r.amountMinor, r.capPerCreatorMinor, r.budgetMinor, r.holdDays, r.windowDays, r.enabled], [5_000_000, 20_000_000, 100_000_000, 0, 90, false], 'so‘m → tiyin; qoida o‘chiq (qoralama) yaratildi');
    // Tahrirlash: summa 70 000 so'm
    await a.getByRole('button', { name: 'Tahrirlash' }).first().click();
    await a.getByPlaceholder('Summa, so‘m').fill('70000');
    await a.getByRole('button', { name: 'Saqlash' }).click();
    for (let i = 0; i < 40; i++) { rules = ((await api('/api/creatoradmin/rules', { token: adminToken })).json.rules ?? []); r = rules.find((x) => x.name === 'E2E faollashgan')!; if (r.amountMinor === 7_000_000) break; await a.waitForTimeout(150); }
    assert.equal(r.amountMinor, 7_000_000, 'tahrirlangan summa saqlandi'); assert.equal(r.capPerCreatorMinor, 20_000_000, 'boshqa shartlar o‘zgarmadi');
    // Yoqish: "Egasi tasdiqlagan" belgisisiz yoqilmaydi; belgilansa yoqiladi
    await a.getByRole('button', { name: 'Yoqish' }).first().click(); await a.waitForTimeout(400);
    assert.equal(((await api('/api/creatoradmin/rules', { token: adminToken })).json.rules as { enabled: boolean }[])[0]!.enabled, false, 'egasi tasdig‘isiz yoqilmaydi');
    await a.getByLabel('Egasi tasdiqlagan').check(); await a.getByRole('button', { name: 'Yoqish' }).first().click();
    for (let i = 0; i < 40; i++) { if (((await api('/api/creatoradmin/rules', { token: adminToken })).json.rules as { enabled: boolean }[])[0]!.enabled) break; await a.waitForTimeout(150); }
    assert.equal(((await api('/api/creatoradmin/rules', { token: adminToken })).json.rules as { enabled: boolean }[])[0]!.enabled, true, 'tasdiqlangach qoida yoqildi');
    assert.match(await text(a), /oxirgi bosilgan havola/, 'kredit rejimi ko‘rsatiladi');
    // Kredit rejimi — Limitlar bo'limida (admin boshqaradi)
    await a.getByRole('tab', { name: 'Limitlar' }).click();
    await a.locator('.limit-tabs').getByRole('tab', { name: 'Bonuslar' }).click(); // 2026-11-24: Limitlar bo'limlarga ajratilgan
    await a.getByText('Creator (hamkor) dasturi').waitFor({ timeout: 8000 });
    assert.match(await text(a), /Creator krediti: qaysi havola hisobga olinadi/);
    await a.context().close();
  });

  await step('K2. Admin «Limitlar»: Tariflar jadvali (Starter · Premium · VIP, eski tariflarsiz); Kun/Hafta pass bo‘limida aksiya taymeri → o‘quvchi bosh sahifasida taymerli pass banneri', async () => {
    const a = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: adminToken, nickname: 'E2E Admin' }) });
    await a.goto(`${base}/#/admin`);
    await a.getByRole('tab', { name: 'Limitlar' }).click();
    await a.locator('.tariff-matrix').waitFor({ timeout: 8000 });
    const rows = await a.locator('.tariff-matrix tbody tr td:first-child b').allInnerTexts();
    assert.deepEqual(rows, ['Starter', 'Premium', 'VIP'], 'tariflar jadvali: faqat sotiladigan tariflar');
    assert.equal(await a.locator('#lim-PLAN_PRICE_ALL').inputValue(), '129000', 'Premium narxi jadvalda');
    assert.doesNotMatch(await a.locator('.limits').innerText(), /eski|sotilmaydi|Exam Preparation|All Access/, 'eski tariflar ko‘rinmaydi');
    await a.locator('.limit-tabs').getByRole('tab', { name: 'Kun/Hafta pass va aksiya' }).click();
    await a.getByRole('heading', { name: 'Aksiya sanasi' }).waitFor({ timeout: 8000 });
    assert.ok(await a.locator('#lim-PASS_DAY_PRICE').count(), 'kunlik pass narxi shu bo‘limda');
    await a.context().close();
    // Aksiya: hozirdan 2 kun — o'quvchi bosh sahifasida banner va taymer
    assert.equal((await api('/api/admin/pass-promo', { method: 'PUT', token: adminToken, body: JSON.stringify({ startsAt: Date.now() - 60_000, endsAt: Date.now() + 2 * 86_400_000 }) })).status, 200);
    const tk = String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname: 'Promo Viewer' }) })).json.token);
    const p = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: tk, nickname: 'Promo Viewer' }), 'bandly.onboard.v1': JSON.stringify({ goal: 'general', minutes: 20 }), 'bandly.profile.v1': JSON.stringify({ level: 'A2', xp: 30 }) });
    await p.goto(`${base}/#/`);
    await p.locator('.promo-bar').waitFor({ timeout: 10000 });
    const bar = await p.locator('.promo-bar').innerText();
    assert.match(bar, /Tugashiga: 1 kun \d\d:\d\d:\d\d/, `taymer ko‘rinadi: ${bar}`);
    assert.match(bar, /1 kun — 9\s900 so‘m[\s\S]*7 kun — 29\s900 so‘m/, 'ikkala pass narxi');
    await p.goto(`${base}/#/learn`); await p.locator('.promo-bar').waitFor({ timeout: 8000 });
    await p.context().close();
    await api('/api/admin/pass-promo', { method: 'PUT', token: adminToken, body: JSON.stringify({ startsAt: null, endsAt: null }) });
  });

  await step('M. O‘z karta-to‘lov: admin paneldan karta qo‘shish, «Yoqilgan» rejim, karta almashtirish va limit', async () => {
    const a = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: adminToken, nickname: 'E2E Admin' }) });
    await a.goto(`${base}/#/admin`);
    await a.getByRole('tab', { name: 'To‘lovlar' }).click();
    await a.getByText('O‘z karta-to‘lov (Hamyon’siz)').waitFor({ timeout: 8000 });
    // 1) Karta qo'shish (UI)
    await a.getByPlaceholder('8600 0000 0000 0000').fill('8600123456789012');
    await a.getByRole('button', { name: 'Qo‘shish' }).click();
    await a.getByText('8600 1234 5678 9012').first().waitFor({ timeout: 8000 });
    // 2) Rejim: Yoqilgan (UI)
    await a.getByLabel('Rejim').selectOption('live');
    await a.getByRole('button', { name: 'Saqlash' }).first().click();
    for (let i = 0; i < 40; i++) { if (((await api('/api/admin/pay/own', { token: adminToken })).json.config ?? {}).mode === 'live') break; await a.waitForTimeout(150); }
    const ov = (await api('/api/admin/pay/own', { token: adminToken })).json;
    assert.equal(ov.config.mode, 'live'); assert.equal(ov.cards.length, 1);
    // 3) Yangi to'lov bizning kartaga ochiladi (Hamyon emas)
    const mkPay = async () => (await api('/api/pay/create', { method: 'POST', body: JSON.stringify({ token: adminToken, track: 'general', days: 30 }) })).json;
    const p1 = await mkPay();
    assert.equal(p1.card, '8600 1234 5678 9012', 'yangi to‘lov o‘z kartamizga'); assert.equal(p1.pay_amount, 69_000);
    // 4) Ikkinchi karta (limit 100 000, zaxira 10%): to'lovlar kartalar o'rtasida taqsimlanadi, limitga sig'maydigani ko'rsatilmaydi
    const add = await api('/api/admin/pay/cards', { method: 'POST', token: adminToken, body: JSON.stringify({ number: '5614 6817 4244 9584', label: 'B', dailyLimit: 100_000 }) });
    assert.equal(add.status, 200); assert.equal(add.json.cards.length, 2);
    const p2 = await mkPay();
    assert.equal(p2.card, '5614 6817 4244 9584', 'ketma-ket to‘lov boshqa kartaga (barobar taqsimlash)'); assert.equal(p2.pay_amount, 69_001, 'summa kartalar bo‘yicha ham noyob');
    const p3 = await mkPay();
    assert.equal(p3.card, '8600 1234 5678 9012', '2-karta 90 000 gacha: yana 69 002 sig‘maydi → 1-karta'); assert.equal(p3.pay_amount, 69_002);
    const cardB = (await api('/api/admin/pay/own', { token: adminToken })).json.cards.find((c: { numberFmt: string }) => c.numberFmt === '5614 6817 4244 9584');
    assert.equal(cardB.reserved, 69_001, 'ochiq to‘lov limitdan band qiladi');
    // 5) Noto'g'ri qiymatlar rad etiladi; admin bo'lmagan kirmaydi
    assert.equal((await api('/api/admin/pay/cards', { method: 'POST', token: adminToken, body: JSON.stringify({ number: '123' }) })).status, 400);
    assert.equal((await api('/api/admin/pay/own', { token })).status, 403, 'oddiy foydalanuvchi ko‘ra olmaydi');
    // 6) Telegram ulanish: API kalitlari yo'q — oqim boshlanmaydi; admin bo'lmagan kirmaydi
    assert.equal(ov.telegram.apiReady, false); assert.equal(ov.telegram.configured, false);
    const tgStart = await api('/api/admin/pay/tg/start', { method: 'POST', token: adminToken, body: JSON.stringify({ phone: '+998901234567' }) });
    assert.equal(tgStart.status, 400); assert.match(String(tgStart.json.error), /TG_API_ID/);
    assert.equal((await api('/api/admin/pay/tg/start', { method: 'POST', token, body: JSON.stringify({ phone: '+998901234567' }) })).status, 403);
    assert.equal((await api('/api/admin/pay/tg/code', { method: 'POST', token: adminToken, body: JSON.stringify({ code: '12345' }) })).status, 400, 'boshlanmagan oqimda kod qabul qilinmaydi');
    // Qaytarish: rejim o'chiq — keyingi ssenariylar Hamyon bilan ishlaydi
    assert.equal((await api('/api/admin/pay/own/config', { method: 'PUT', token: adminToken, body: JSON.stringify({ mode: 'off' }) })).json.config.mode, 'off');
    await a.context().close();
  });

  await step('L. Elchi: bir bosishda elchi bo‘lish (tasdiqsiz) → havola → mehmon kirishga yo‘naltiriladi → bloger bir bosishda bloger bo‘ladi va elchiga bog‘lanadi', async () => {
    const mk = async (nickname: string) => String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname }) })).json.token);
    const elT = await mk('E2E Elchi'), blT = await mk('E2E Elchi Bloger');
    assert.equal((await api('/api/me', { token: elT })).json.role ?? null, null, 'boshida rol yo‘q');
    const el = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: elT, nickname: 'E2E Elchi' }) });
    await el.goto(`${base}/#/partners`);
    await el.getByRole('button', { name: 'Elchi bo‘lish' }).first().click();
    await el.getByRole('heading', { name: 'Elchi: blogerlarni olib keling' }).waitFor({ timeout: 10000 });
    assert.match(el.url(), /#\/creator$/, 'tugma bosh sahifaga emas, hamkor kabinetiga olib boradi');
    assert.equal((await api('/api/me', { token: elT })).json.role, 'creator', 'rol avtomatik berildi — administrator tasdig‘isiz');
    const cab = (await el.locator('.elchi-card').innerText()).replace(/[\s\u00a0\u202f]+/g, ' ');
    assert.match(cab, /Har faol bloger uchun 25 000 so‘m\. Oyda 5 ta — \+50 000 so‘m\. Oyda 10 ta — \+150 000 so‘m\./, 'egasi tasdiqlagan summalar');
    const link = (await el.locator('.elchi-card code').innerText()).trim();
    assert.match(link, /#\/partners\?elchi=[a-z2-9]{6,10}$/);
    // Mehmon: elchi havolasi → «Kirish va bloger bo'lish» kirish sahifasiga olib boradi, qaytish manzilida elchi kodi saqlanadi
    const g = await page();
    await g.goto(link.replace(/^https?:\/\/[^/]+/, base));
    await g.getByText('Batafsil: narxlar, misollar va shartlar').click();
    await g.getByRole('heading', { name: 'Video qilmaysizmi? Elchi bo‘ling' }).waitFor({ timeout: 8000 });
    await g.getByText('Sizni Sellzen elchisi taklif qildi.').waitFor({ timeout: 8000 });
    await g.getByRole('button', { name: 'Kirish va bloger bo‘lish' }).first().click();
    await g.waitForFunction(() => location.hash.startsWith('#/login?next='), undefined, { timeout: 8000 });
    assert.match(decodeURIComponent(await g.evaluate(() => location.hash)), /^#\/login\?next=#\/partners\?elchi=[a-z2-9]{6,10}$/, 'qaytish manzili elchi kodini saqlaydi');
    await g.context().close();
    // Bloger hisobi: bir bosish — bloger bo'ladi, elchiga bog'lanadi (ariza yo'q)
    const b = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: blT, nickname: 'E2E Elchi Bloger' }) });
    await b.goto(link.replace(/^https?:\/\/[^/]+/, base));
    await b.getByText('Sizni Sellzen elchisi taklif qildi.').waitFor({ timeout: 8000 });
    await b.getByRole('button', { name: 'Bloger bo‘lish', exact: true }).click();
    await b.getByRole('heading', { name: 'Hamkor kabineti' }).first().waitFor({ timeout: 10000 });
    assert.match(b.url(), /#\/creator$/);
    assert.equal((await api('/api/me', { token: blT })).json.role, 'creator');
    await b.context().close();
    const info = (await api('/api/creator/elchi', { token: elT })).json;
    assert.deepEqual(info.bloggers.map((x: { nickname: string; activeAt: number | null }) => [x.nickname, x.activeAt]), [['E2E Elchi Bloger', null]], 'bloger elchiga bog‘landi, hali faol emas');
    const apps = (await api('/api/staff/partners', { token: adminToken })).json.apps as { name: string; elchi: string | null; status: string }[];
    const ba = apps.find((x) => x.name === 'E2E Elchi Bloger');
    assert.equal(ba?.elchi, 'E2E Elchi', 'admin yozuvda elchini ko‘radi'); assert.equal(ba?.status, 'approved', 'avtomatik tasdiqlangan yozuv');
    await el.reload();
    await el.getByText('birinchi video kutilmoqda').waitFor({ timeout: 8000 });
    await el.context().close();
  });

  await step('N. Hamkorlik tasdiqsiz: bloger bo‘lish, do‘st taklifi, kirishdan qaytgach avtomatik davom etish; boshqa rol buzilmaydi', async () => {
    const mk = async (nickname: string) => String((await api('/api/join', { method: 'POST', body: JSON.stringify({ nickname }) })).json.token);
    const t1 = await mk('E2E Ochiq Bloger'), t2 = await mk('E2E Kirgan Bloger'), t3 = await mk('E2E Ustoz Rol');
    // 1) Kirgan foydalanuvchi: sahifada do'st taklifi ham bor; «Bloger bo'lish» → kabinet (administratorsiz)
    const p = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: t1, nickname: 'E2E Ochiq Bloger' }) });
    await p.goto(`${base}/#/partners`);
    await p.getByRole('heading', { name: 'Do‘stlarni taklif qiling' }).first().waitFor({ timeout: 8000 });
    await p.getByRole('button', { name: 'Bloger bo‘lish', exact: true }).click();
    await p.getByRole('heading', { name: 'Hamkor kabineti' }).first().waitFor({ timeout: 10000 });
    await p.waitForSelector('a[href="#/creator"]', { state: 'attached', timeout: 8000 }); // menyuda «Hamkor kabineti» darhol paydo bo'ldi (telefonda menyu yig'ilgan — ko'rinmasligi mumkin)
    assert.equal((await api('/api/me', { token: t1 })).json.role, 'creator');
    // qayta kirish: endi sahifada «Hamkor kabineti» tugmasi
    await p.goto(`${base}/#/partners`); await p.reload();
    await p.getByRole('link', { name: 'Hamkor kabineti' }).first().waitFor({ timeout: 8000 });
    assert.equal(await p.getByRole('button', { name: 'Bloger bo‘lish', exact: true }).count(), 0);
    await p.context().close();
    // 2) Kirishdan qaytgach tanlangan yo'l o'zi bajariladi (sessionStorage'dagi niyat)
    const q = await page(() => undefined, { 'bandly.account.v1': JSON.stringify({ token: t2, nickname: 'E2E Kirgan Bloger' }) });
    await q.addInitScript(() => { try { sessionStorage.setItem('sellzen.partner.intent', 'blogger'); } catch { /* */ } });
    await q.goto(`${base}/#/partners`);
    await q.getByRole('heading', { name: 'Hamkor kabineti' }).first().waitFor({ timeout: 10000 });
    assert.equal((await api('/api/me', { token: t2 })).json.role, 'creator', 'kirishdan qaytgach avtomatik bloger bo‘ldi');
    await q.context().close();
    // 3) Boshqa rol (o'qituvchi) buzilmaydi: tushunarli xabar
    assert.equal((await api('/api/staff/role', { method: 'POST', token: adminToken, body: JSON.stringify({ nickname: 'E2E Ustoz Rol', role: 'teacher' }) })).status, 200);
    const r = await api('/api/partners/join', { method: 'POST', token: t3, body: JSON.stringify({ kind: 'blogger' }) });
    assert.equal(r.status, 409); assert.equal((await api('/api/me', { token: t3 })).json.role, 'teacher');
    // 4) Mehmon API'ga kira olmaydi; noto'g'ri tur rad etiladi
    assert.equal((await api('/api/partners/join', { method: 'POST', body: JSON.stringify({ kind: 'blogger' }) })).status, 401);
    assert.equal((await api('/api/partners/join', { method: 'POST', token: t1, body: JSON.stringify({ kind: 'admin' }) })).status, 400);
  });

  await step('UI-1. Ilova tillari × tor telefon (320/360): menyu tugmasi ekranda, pastki panel yorliqlari kesilmaydi, gorizontal skrol yo‘q, ichki menyu va til kartalari bir qatorda', async () => {
    for (const lang of ['ru', 'en', 'tg', 'kk']) for (const width of [320, 360]) {
      const ctx = await browser.newContext({ locale: 'uz-UZ', viewport: { width, height: 700 }, isMobile: true, hasTouch: true });
      await ctx.addInitScript(([l]) => { try { localStorage.setItem('bandly.lang', l as string); } catch { /* */ } }, [lang]);
      const p = await ctx.newPage();
      for (const hash of ['', '#/til', '#/exam', '#/practice']) {
        await p.goto(`${base}/${hash}`, { waitUntil: 'load' }); await p.waitForTimeout(1400);
        const r = await p.evaluate(() => {
          const iw = innerWidth; const bad: string[] = [];
          if (document.documentElement.scrollWidth > iw + 1) bad.push(`gorizontal skrol ${document.documentElement.scrollWidth}>${iw}`);
          const mb = document.querySelector('.menu-btn') as HTMLElement | null; if (mb) { const q = mb.getBoundingClientRect(); if (q.right > iw + 0.5 || q.left < 0) bad.push(`menyu tugmasi ekrandan chiqdi ${Math.round(q.left)}..${Math.round(q.right)}`); }
          for (const sp of document.querySelectorAll('.tabbar a span')) { const e = sp as HTMLElement; if (e.scrollWidth > e.clientWidth + 1) bad.push(`pastki panel yorlig‘i kesildi «${e.innerText}»`); }
          for (const t of document.querySelectorAll('.ls-tile b')) { const e = t as HTMLElement; if (e.getBoundingClientRect().height > 22) bad.push(`til kartasi nomi 2 qator «${e.innerText}»`); }
          for (const t of document.querySelectorAll('.subnav a span')) { const e = t as HTMLElement; if (e.getBoundingClientRect().height > 20) bad.push(`ichki menyu yorlig‘i 2 qator «${e.innerText}»`); }
          return bad;
        });
        assert.deepEqual(r, [], `${lang} ${width}px ${hash || '/'}: ${r.join('; ')}`);
      }
      await ctx.close();
    }
  });

  assert.deepEqual(problems, [], 'brauzerda JS xatosi yoki 5xx bo‘lmasligi kerak');
  console.log('e2e: OK');
} catch (e) {
  console.error(`\n✗ ${scenario}\n`, e, '\n--- server log (oxiri) ---\n', log.slice(-1500), '\n', problems.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close(); srv.kill(); hamyon.close(); ai.close();
  rmSync(dir, { recursive: true, force: true });
}
