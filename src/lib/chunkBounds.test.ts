// lang/ bo'lagi (til kurslari, ~1,7 MB) faqat lazy sahifadan ochiladi va o'zi asosiy bo'lakdan import qiladi.
// Asosiy bo'lakdagi fayl undan statik import qilsa, ikki bo'lak bir-birini import qiladi va sayt oq ekran bo'ladi (2026-12-14, PR #344).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const SRC = resolve(dirname(new URL(import.meta.url).pathname), '..');
const inLang = (rel: string): boolean => /^(lang\/|content\/course\/|pages\/Course\.tsx$)/.test(rel) && !/^lang\/(courseDict|geHints|l10n|readScript|hangul)\.ts$/.test(rel);
const files: string[] = [];
const walk = (d: string): void => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(n) && !/\.test\.ts$/.test(n)) files.push(p); } };
walk(SRC);
const bad: string[] = [];
for (const f of files) {
  const rel = relative(SRC, f);
  if (inLang(rel)) continue;
  const code = readFileSync(f, 'utf8');
  for (const m of code.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'(\.[^']+)'/gm)) {
    const base = resolve(dirname(f), m[1]);
    const file = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find((p) => { try { return statSync(p).isFile(); } catch { return false; } });
    if (file && inLang(relative(SRC, file))) bad.push(`${rel} → ${m[1]}`);
  }
}
assert.deepEqual(bad, [], `asosiy bo'lakdan lang/ bo'lagiga statik import (oq ekran xavfi):\n${bad.join('\n')}`);
console.log('chunkBounds: OK');
