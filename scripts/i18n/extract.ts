// Tarjima katalogi: L('...') chaqiruvlari, nav kalitlari, dars kontenti va server xabarlari → src/i18n/catalog.json
// Ishlatish: npx tsx scripts/i18n/extract.ts [--check]  (--check: katalog eskirgan bo'lsa 1 bilan tugaydi)
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { isUzContent, isUzText } from './detect';
import { englishOnly } from './english';
import { uz } from '../../src/i18n/uz';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'src/i18n/catalog.json');
// Interfeys (ekranlar, server xabarlari, bot) alohida ro'yxatda ham: shu qism har bir tilda TO'LIQ bo'lishi shart (locales.test)
const OUT_UI = join(ROOT, 'src/i18n/catalog-ui.json');
const set = new Set<string>();
const uiSet = new Set<string>();
let section: 'ui' | 'content' | 'server' = 'ui';
// Faqat inglizcha (yoki brend) matn tarjima qilinmaydi: Grammar, Mock Arena, Reading, Beginner — barcha tillarda o'zgarmaydi
// Inglizcha o'quv materiali (o'zbekcha so'z aralashgani uchun avtomatik aniqlanmaydi) — hech qachon tarjima qilinmaydi
const KEEP_EN = new Set(JSON.parse(readFileSync(join(ROOT, 'src/i18n/keep-english.json'), 'utf8')) as string[]);
const add = (s: string) => { const t = s.replace(/\s+/g, ' ').trim(); if (t.length >= 2 && !/^[A-Z]\.[a-z_]+$/.test(t) && !englishOnly(t) && !KEEP_EN.has(t)) { set.add(t); if (section !== 'content') uiSet.add(t); } };

const walk = (d: string, out: string[], skip: (p: string) => boolean) => { for (const f of readdirSync(d)) { const p = join(d, f); if (skip(p)) continue; if (statSync(p).isDirectory()) walk(p, out, skip); else if (/\.tsx?$/.test(f) && !/\.(test|d)\.tsx?$/.test(f)) out.push(p); } };

// 1) Interfeys: L('...') va t('kalit')
const ui: string[] = []; walk(join(ROOT, 'src'), ui, (p) => p.includes('/content/') || p.endsWith('/i18n'));
for (const f of ui) {
  const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const v = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'L' && n.arguments[0] && (ts.isStringLiteral(n.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(n.arguments[0]))) add(n.arguments[0].text);
    ts.forEachChild(n, v);
  };
  v(sf);
}
for (const s of Object.values(uz)) add(s);

section = 'content';
// 2) Dars kontenti (ilova ishga tushganda deepTranslate qiladigan modullar bilan bir xil ro'yxat)
const MODS = ['lessons', 'vocab', 'roasts', 'writingGuide', 'mockTests', 'curriculum/inventory', 'curriculum/pilot', 'mockShared', 'speakingModels', 'speakingEasy', 'speaking', 'scenes', 'practice', 'placement', 'grammar', 'writing', 'tips', 'skillCheck', 'personas', 'listeningTests', 'readingTests', 'examFormats', 'lines', 'vocabWriting', 'satPractice'];
const seen = new WeakSet<object>();
const deep = (v: unknown, key = ''): void => {
  if (typeof v === 'string') { if (isUzContent(key, v)) add(v); return; }
  if (!v || typeof v !== 'object' || seen.has(v as object)) return;
  seen.add(v as object);
  if (Array.isArray(v)) v.forEach((x) => deep(x, key)); else for (const [k, x] of Object.entries(v as Record<string, unknown>)) deep(x, k);
};
for (const m of MODS) { const mod = await import(pathToFileURL(join(ROOT, 'src/content', m)).href); for (const [k, v] of Object.entries(mod)) deep(v, k); }
// Evristika o'tkazib yuboradigan aralash satrlar (formulalar «sifat + ly», ko'rsatmalar «(inkor)» va h.k.) — qo'lda ro'yxat.
// Har biri kontentda haqiqatan bo'lishi shart (eskirgani --check da xato beradi).
const contentStrings = new Set<string>();
const collect = (v: unknown, s2 = new WeakSet<object>()): void => { if (typeof v === 'string') { contentStrings.add(v.replace(/\s+/g, ' ').trim()); return; } if (!v || typeof v !== 'object' || s2.has(v as object)) return; s2.add(v as object); Object.values(v as Record<string, unknown>).forEach((x) => collect(x, s2)); };
for (const m of MODS) { const mod = await import(pathToFileURL(join(ROOT, 'src/content', m)).href); collect(mod); }
const EXTRA = JSON.parse(readFileSync(join(ROOT, 'src/i18n/extra-content.json'), 'utf8')) as string[];
const staleExtra = EXTRA.filter((x) => !contentStrings.has(x));
if (staleExtra.length) { console.error(`extra-content.json: kontentda topilmadi (${staleExtra.length}): ${staleExtra.slice(0, 3).join(' | ')}`); process.exit(1); }
for (const x of EXTRA) if (!KEEP_EN.has(x)) set.add(x); // qo'lda tanlangan: englishOnly evristikasini chetlab o'tadi («double + son»)

section = 'server';
// 3) Server xabarlari (xatolar, bot matnlari): `${x}` → {0}
const srv: string[] = []; walk(join(ROOT, 'server'), srv, (p) => p.endsWith('botStats.ts') || p.endsWith('contest.ts')); // botStats — faqat admin uchun o'zbekcha /stat xabari; contest — o'zbekcha kanal konkursi (tr() orqali emas, tarjima qilinmaydi)
for (const f of srv) {
  const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const v = (n: ts.Node): void => {
    // tr('...') — aniq tarjimaga yuborilgan matn (bot, server xabarlari): evristikaga qaramay har doim katalogga
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'tr' && n.arguments[0] && (ts.isStringLiteral(n.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(n.arguments[0]))) { const t = n.arguments[0].text.replace(/\s+/g, ' ').trim(); if (t.length >= 2 && !KEEP_EN.has(t)) set.add(t); }
    // Texnik qatorlar (yo'llar, alifbolar) va AI ko'rsatmalari (inglizcha, modelga) foydalanuvchiga ko'rinmaydi — tarjima qilinmaydi
    const technical = (t: string) => /^(CREATE|INSERT|SELECT|UPDATE|DELETE|ALTER) /.test(t) || /%[sd]/.test(t) || /^Sellzen: http/.test(t) || /^\.{0,2}\//.test(t) || /^[0-9A-Z]{16,}$/.test(t) || /\b(learner|Never|introduce yourself|speak|tutor|transcript)\b/.test(t) || /^,\s*PUBLIC_URL/.test(t) || /^\[(ai|bot|live|stt|cardpay)\] /.test(t) || /^\s*(signed-url: |bo‘lindi=)/.test(t) || /^tests\/\{0\}/.test(t) || /^[A-Za-z0-9]{20}$/.test(t) || /^"[^"]+"(, "[^"]+")+$/.test(t); // oxirgisi: AI ko'rsatmasidagi namuna so'zlar ro'yxati ("tentak", "…")
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && isUzText(n.text) && !technical(n.text) && !/^(You|Text|Reply|Output|Keep|Level|Unit|The |This |- )/.test(n.text)) add(n.text);
    else if (ts.isTemplateExpression(n)) { let s = n.head.text; n.templateSpans.forEach((sp, i) => { s += `{${i}}` + sp.literal.text; }); if (isUzText(s) && !technical(s) && !/[<>]|\b(You|learner|JSON|Mistakes they made)\b/.test(s) && !/^- /.test(s)) add(s); n.templateSpans.forEach((sp) => v(sp.expression)); return; }
    ts.forEachChild(n, v);
  };
  v(sf);
}

const fmt = (l: string[]) => JSON.stringify(l, null, 0).replace(/","/g, '",\n"') + '\n';
const list = [...set].sort(), uiList = [...uiSet].sort();
const json = fmt(list), uiJson = fmt(uiList);
if (process.argv.includes('--check')) {
  const read = (f: string) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };
  if (read(OUT) !== json || read(OUT_UI) !== uiJson) { console.error('src/i18n/catalog.json eskirgan: npx tsx scripts/i18n/extract.ts'); process.exit(1); }
  console.log(`i18n catalog: OK (${list.length}, interfeys ${uiList.length})`);
} else { writeFileSync(OUT, json); writeFileSync(OUT_UI, uiJson); console.log(`catalog: ${list.length} ta matn (interfeys ${uiList.length}) → src/i18n/catalog.json, catalog-ui.json`); }
