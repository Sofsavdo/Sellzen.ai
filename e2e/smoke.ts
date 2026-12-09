// Tezkor tutun tekshiruvi: yangi build'da asosiy sahifalar brauzerda oq ekransiz ochiladimi (modul aylanasi / "Cannot access ... before initialization").
// Ishga tushirish: npm run build && npx tsx e2e/smoke.ts   (haqiqiy pul/AI ishlatilmaydi, server test rejimida)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright') as typeof import('playwright');
if (!existsSync('dist/index.html')) throw new Error('dist/ yo‘q — avval `npm run build`');
const dir = mkdtempSync(join(tmpdir(), 'sz-smoke-'));
const PORT = 39000 + Math.floor(Math.random() * 900);
const env: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/KEY|TOKEN|SECRET|HAMYON|TELEGRAM|^AI_|GEMINI|ELEVEN|S3|ADMIN|PUBLIC_URL|PRICE|PAY_DEMO/i.test(k)) env[k] = v;
Object.assign(env, { PORT: String(PORT), HOST: '127.0.0.1', DB_PATH: join(dir, 's.sqlite'), BACKUP_DISABLED: '1', NODE_ENV: 'test', API_RATE_PER_MIN: '100000' });
const srv = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env, stdio: 'ignore' });
const base = `http://127.0.0.1:${PORT}`;
for (let i = 0; ; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* kutamiz */ } if (i > 150) { srv.kill(); throw new Error('server ishga tushmadi'); } await new Promise((r) => setTimeout(r, 200)); }

const routes = ['', 'welcome', 'english', 'learn', 'learn/a1-s1-l1', 'grammar', 'exam', 'mocks/cefr', 'mocks/sat', 'mocks/full', 'mocks/full-cefr', 'mocks/cefr/writing', 'mocks/cefr/speaking', 'mocks/full-sat', 'shadow', 'shadow/neighbour', 'profile', 'coach', 'pricing', 'practice', 'games', 'games/spell', 'league', 'mistakes', 'homework', 'results', 'certificates', 'ielts', 'cefr', 'sat', 'duel', 'placement', 'start', 'support', 'tools', 'til/de', 'til/ko', 'til/ru', 'til/tr'];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
const errs: string[] = [];
page.on('pageerror', (e) => errs.push(e.message));
let bad = 0;
for (const r of routes) {
  const before = errs.length;
  await page.goto(`${base}/#/${r}`); await page.waitForTimeout(1200);
  // Sovuq yuklanish (birinchi sahifa, band CI): katta bo'laklar kechroq keladi — chizilishini 8 soniyagacha kutamiz; oq ekran baribir ushlanadi
  let len = (await page.locator('body').innerText()).length;
  for (let i = 0; len < 100 && i < 34; i++) { await page.waitForTimeout(200); len = (await page.locator('body').innerText()).length; }
  const e = errs.slice(before);
  if (len < 100 || e.length) { bad++; console.log('MUAMMO', r || 'bosh sahifa', 'matn uzunligi', len, JSON.stringify(e)); }
}
await browser.close(); srv.kill();
console.log(bad ? `smoke: ${bad} ta sahifada muammo` : `smoke: OK (${routes.length} sahifa)`);
process.exit(bad ? 1 : 0);
