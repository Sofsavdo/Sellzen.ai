// public/pay-go.html: Telegram'dan to'lovga o'tish oralig'i. Faqat TezCheck manziliga o'tkazadi va qaytish belgisini qo'yadi.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../../public/pay-go.html', import.meta.url), 'utf8');
const code = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
assert.ok(code, 'skript topilmadi');
assert.match(html, /noindex/);

function run(search: string): { went: string | null; flag: string | null } {
  let went: string | null = null; const store = new Map<string, string>();
  runInNewContext(code, {
    URLSearchParams, JSON, Date,
    location: { search, replace: (u: string) => { went = u; } },
    localStorage: { setItem: (k: string, v: string) => store.set(k, v), getItem: (k: string) => store.get(k) ?? null },
  });
  return { went, flag: store.get('sz.tgpay') ?? null };
}

const pay = 'https://pay.tezcheck.uz/b/abc123?x=1';
const ok = run(`?u=${encodeURIComponent(pay)}&l=ru`);
assert.equal(ok.went, pay);
const f = JSON.parse(ok.flag ?? '{}') as { at: number; l: string };
assert.equal(f.l, 'ru'); assert.ok(Date.now() - f.at < 5000);

// Boshqa sayt, http yoki o'xshash domen — to'lovga emas, bosh sahifaga; belgi qo'yilmaydi
for (const bad of ['https://evil.example/pay', 'http://pay.tezcheck.uz/b/1', 'https://tezcheck.uz.evil.example/b', 'javascript:alert(1)', '']) {
  const r = run(`?u=${encodeURIComponent(bad)}`);
  assert.equal(r.went, '/', bad); assert.equal(r.flag, null, bad);
}
// Til faqat ikki harf
assert.equal((JSON.parse(run(`?u=${encodeURIComponent(pay)}&l=<x>`).flag ?? '{}') as { l: string }).l, '');

// index.html: belgi bo'lsa «Telegramga qaytish» oynasi, Telegram ichida esa Telegram skripti erta yuklanadi
const index = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
assert.match(index, /sz\.tgpay/);
assert.match(index, /id = 'tg-sdk'/);
assert.match(index, /class="boot-splash"/);
console.log('payGo.test: ok');
