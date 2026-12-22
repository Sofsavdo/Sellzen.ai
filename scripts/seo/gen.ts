// Ochiq (hisobsiz) SEO sahifalari: public/vositalar/*.html, robots.txt, sitemap.xml.
// Google topa oladigan oddiy HTML (SPA emas): matn sahifaning o'zida, hisoblash kichik ichki skript bilan.
// Ishlatish: npx tsx scripts/seo/gen.ts   (test: scripts/seo/gen.test.ts — fayllar kontent bilan mosligini tekshiradi)
import { mkdirSync, writeFileSync } from 'node:fs';
import { articleFiles, articleUrls } from './articles';
import { LEGAL_DATE_X, PRIVACY_DATE_X, LEGAL_UPDATED_X, PRIVACY_X, TERMS_X, type ExtraLang } from './legal-i18n';
import { join } from 'node:path';
import { LISTENING_TABLE, READING_ACADEMIC_TABLE, READING_GENERAL_TABLE } from '../../src/lib/band';
import { UZ_MULTILEVEL } from '../../src/content/examFormats';
import { part1Topics, part2Cards } from '../../src/content/speaking';
import { writingPrompts } from '../../src/content/writing';

export const SITE = 'https://sellzen.uz';
const ROOT = new URL('../../public/', import.meta.url).pathname;

/** IELTS ↔ CEFR: ielts.org "IELTS and the CEFR" (2026-11-18 da o'qildi). Chegara ballar (5.0, 8.0) — oraliq holat. */
export const IELTS_CEFR = [
  { cefr: 'C2', ielts: '8.5–9.0', min: 8.5 },
  { cefr: 'C1', ielts: '7.0–8.0', min: 7 },
  { cefr: 'B2', ielts: '5.5–6.5', min: 5.5 },
  { cefr: 'B1', ielts: '4.0–5.0', min: 4 },
];
const IELTS_SRC = { title: 'IELTS and the CEFR — ielts.org', url: 'https://ielts.org/organisations/ielts-for-organisations/compare-ielts/ielts-and-the-cefr' };

/** Ilovadagi brend belgisi (src/components/Logo.tsx bilan bir xil shakl). */
const LOGO = '<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3A4A66"/><stop offset=".45" stop-color="#9DB0C9"/><stop offset=".6" stop-color="#5B6E8C"/><stop offset="1" stop-color="#26344E"/></linearGradient></defs><path d="M86 38V30.5L50 9.5L14 30.5V46.5L86 53.5V69.5L50 90.5L14 69.5V62" fill="none" stroke="url(#lg)" stroke-width="13" stroke-linejoin="round"/></svg>';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

type Lang = 'uz' | 'ru' | ExtraLang;
/** Vositalar (tools) faqat o'zbek va rus tilida: boshqa tillarda ruscha vositalarga havola. */
const toolLang = (l: Lang): 'uz' | 'ru' => (l === 'uz' ? 'uz' : 'ru');
interface Page { slug: string; title: string; short: string; blurb: string; ru?: string; group: 'level' | 'score' | 'prep' }
/** O'zbekcha sahifalar; `ru` — ruscha versiyaning slug'i (hreflang juftligi). */
const PAGES: Page[] = [
  { slug: 'ingliz-tili-darajasini-aniqlash', group: 'level', title: 'Ingliz tili darajasini aniqlash testi', short: 'Daraja testi', blurb: '20 tagacha savol, ~3 daqiqa: A1 dan C1 gacha darajangiz va shaxsiy reja — bepul.', ru: 'test-urovnya-angliyskogo' },
  { slug: 'ielts-band-kalkulyator', group: 'score', title: 'IELTS band kalkulyatori', short: 'Band kalkulyatori', blurb: 'To‘g‘ri javoblar sonidan band va Overall ball, rasmiy yaxlitlash qoidasi bilan.', ru: 'kalkulyator-ballov-ielts' },
  { slug: 'multilevel-ball-hisoblash', group: 'score', title: 'CEFR Multilevel ball hisoblash', short: 'Multilevel ball', blurb: 'Multilevel balingiz (0–75) qaysi darajaga (B1, B2, C1) teng va imtihon formati.', ru: 'multilevel-bally' },
  { slug: 'cefr-darajalari', group: 'level', title: 'CEFR darajalari: A1 dan C2 gacha', short: 'CEFR darajalari', blurb: 'Har bir daraja nimani anglatadi, IELTS va Multilevel’dagi taxminiy mosligi.', ru: 'urovni-cefr' },
  { slug: 'ielts-cefr-multilevel', group: 'level', title: 'IELTS ↔ CEFR ↔ Multilevel', short: 'IELTS ↔ CEFR', blurb: 'IELTS balini CEFR darajasi va O‘zbekiston Multilevel ballari bilan solishtirish.', ru: 'ielts-cefr-multilevel-sootvetstvie' },
  { slug: 'ielts-speaking-part-2-mavzulari', group: 'prep', title: 'IELTS Speaking Part 2 mavzulari', short: 'Speaking Part 2', blurb: 'Part 2 kartochkalari ro‘yxati va har biriga Part 3 savollari.', ru: 'ielts-speaking-part-2-temy' },
  { slug: 'ielts-writing-task-2-savollari', group: 'prep', title: 'IELTS Writing Task 2 savollari', short: 'Writing Task 2', blurb: 'Insho turlari bo‘yicha guruhlangan Task 2 savollari.', ru: 'ielts-writing-task-2-voprosy' },
  { slug: 'speaking-writing-mavzular', group: 'prep', title: 'IELTS Speaking va Writing mavzulari', short: 'Mavzu generatori', blurb: 'Tasodifiy Speaking va Writing mavzulari, imtihon taymeri bilan.', ru: 'generator-tem-speaking-writing' },
];
/** O'zbekcha vositalarning ruscha nusxalari (2026-12-20): ilgari ruschada faqat 3 ta vosita bor edi. */
const RU_NEW: Page[] = [
  { slug: 'kalkulyator-ballov-ielts', group: 'score', title: 'Калькулятор баллов IELTS', short: 'Калькулятор IELTS', blurb: 'Band и Overall по числу правильных ответов, с официальным правилом округления.' },
  { slug: 'ielts-cefr-multilevel-sootvetstvie', group: 'level', title: 'IELTS ↔ CEFR ↔ Multilevel', short: 'IELTS ↔ CEFR', blurb: 'Сравнение балла IELTS с уровнем CEFR и баллами Multilevel в Узбекистане.' },
  { slug: 'ielts-speaking-part-2-temy', group: 'prep', title: 'Темы IELTS Speaking Part 2', short: 'Speaking Part 2', blurb: 'Список карточек Part 2 и вопросы Part 3 к каждой.' },
  { slug: 'ielts-writing-task-2-voprosy', group: 'prep', title: 'Вопросы IELTS Writing Task 2', short: 'Writing Task 2', blurb: 'Вопросы Task 2, сгруппированные по типам эссе.' },
  { slug: 'generator-tem-speaking-writing', group: 'prep', title: 'Темы IELTS Speaking и Writing', short: 'Генератор тем', blurb: 'Случайные темы Speaking и Writing с таймером экзамена.' },
];
const RU_PAGES: Page[] = [
  { slug: 'test-urovnya-angliyskogo', group: 'level', title: 'Тест на уровень английского', short: 'Тест уровня', blurb: 'До 20 вопросов, ~3 минуты: ваш уровень от A1 до C1 и личный план — бесплатно.' },
  { slug: 'multilevel-bally', group: 'score', title: 'Баллы CEFR Multilevel', short: 'Баллы Multilevel', blurb: 'Какому уровню (B1, B2, C1) соответствуют баллы Multilevel (0–75) и формат экзамена.' },
  { slug: 'urovni-cefr', group: 'level', title: 'Уровни CEFR: от A1 до C2', short: 'Уровни CEFR', blurb: 'Что означает каждый уровень и примерное соответствие IELTS и Multilevel.' },
  ...RU_NEW,
];
/** Ruscha son shakli: 1 карточка, 2 карточки, 5 карточек. */
const ruN = (n: number, one: string, few: string, many: string) => { const a = n % 10, b = n % 100; return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`; };
/** Ilova havolalari sahifa tilida ochilsin: /#/placement → /?lang=ru#/placement (ilova ?lang= ni tanlangan til sifatida eslab qoladi). Bosh sahifa ham. */
const PAGE_LANGS = ['ru', 'en', 'kk', 'ky', 'tg'] as const;
export const withAppLang = (html: string, lang: string) => html.replaceAll('href="/#/', `href="/?lang=${lang}#/`).replaceAll('href="/"', `href="/?lang=${lang}"`);
const pathOf = (lang: Lang, slug: string) => `${toolLang(lang) === 'ru' ? '/ru' : ''}/vositalar/${slug}`;
const pairOf = (lang: Lang, slug: string): { uz: string; ru: string } | null => {
  const uz = lang === 'uz' ? PAGES.find((p) => p.slug === slug) : PAGES.find((p) => p.ru === slug);
  return uz?.ru ? { uz: uz.slug, ru: uz.ru } : null;
};
const UI = {
  uz: { all: 'Barcha vositalar', app: 'Ilovani ochish', groups: { level: 'Darajangizni bilib oling', score: 'Ballni hisoblash', prep: 'Imtihonga tayyorgarlik' }, open: 'Ochish', fTools: 'Bepul vositalar', fApp: 'Sellzen', fLinks: [['/#/', 'Ilova'], ['/#/placement', 'Daraja testi'], ['/#/pricing', 'Narxlar'], ['https://t.me/Sellzenbot', 'Telegram bot'], ['https://t.me/Sellzen_AI', 'Telegram kanal'], ['/shartlar', 'Foydalanish shartlari'], ['/maxfiylik', 'Maxfiylik siyosati']], tag: 'Ingliz tili, IELTS, CEFR va SAT — AI ustoz bilan.', nav: 'Vositalar', ctaH: 'Ingliz tili darajangizni bepul aniqlang', ctaP: '3 daqiqalik test: A1 dan C1 gacha darajangiz, maqsadingizga mos kunlik reja, darslar va mock testlar.', ctaB: 'Testni boshlash', foot: 'Sellzen — o‘zbek tilida ingliz tili va IELTS, CEFR, SAT tayyorgarligi. Bu vositalar bepul va ro‘yxatdan o‘tishsiz ishlaydi. Sellzen IELTS, Cambridge yoki UzBMB’ning rasmiy hamkori emas; natijalar taxminiy.' },
  ru: { all: 'Все инструменты', app: 'Открыть приложение', groups: { level: 'Узнайте свой уровень', score: 'Расчёт баллов', prep: 'Подготовка к экзамену' }, open: 'Открыть', fTools: 'Бесплатные инструменты', fApp: 'Sellzen', fLinks: [['/#/', 'Приложение'], ['/#/placement', 'Тест уровня'], ['/#/pricing', 'Тарифы'], ['https://t.me/Sellzenbot', 'Telegram-бот'], ['https://t.me/Sellzen_AI', 'Telegram-канал'], ['/ru/usloviya', 'Условия использования'], ['/ru/konfidentsialnost', 'Политика конфиденциальности']], tag: 'Английский, IELTS, CEFR и SAT — с AI-наставником.', nav: 'Инструменты', ctaH: 'Узнайте свой уровень английского бесплатно', ctaP: 'Тест на 3 минуты: уровень от A1 до C1, ежедневный план под вашу цель, уроки и пробные экзамены.', ctaB: 'Начать тест', foot: 'Sellzen — английский язык и подготовка к IELTS, CEFR, SAT. Инструменты бесплатны и работают без регистрации. Sellzen не является официальным партнёром IELTS, Cambridge или UzBMB; результаты приблизительные.' },
  en: { all: 'All tools', app: 'Open the app', groups: { level: 'Find your level', score: 'Score calculators', prep: 'Exam preparation' }, open: 'Open', fTools: 'Free tools', fApp: 'Sellzen', fLinks: [['/#/', 'App'], ['/#/placement', 'Level test'], ['/#/pricing', 'Plans'], ['https://t.me/Sellzenbot', 'Telegram bot'], ['https://t.me/Sellzen_AI', 'Telegram channel'], ['/en/terms', 'Terms of Use'], ['/en/privacy', 'Privacy Policy']], tag: 'English, IELTS, CEFR and SAT — with an AI tutor.', nav: 'Tools', ctaH: 'Find out your English level for free', ctaP: 'A 3-minute test: your level from A1 to C1, a daily plan for your goal, lessons and mock tests.', ctaB: 'Start the test', foot: 'Sellzen — English and IELTS, CEFR, SAT preparation. Sellzen is not an official partner of IELTS, Cambridge or UzBMB; results are approximate.' },
  kk: { all: 'Барлық құралдар', app: 'Қолданбаны ашу', groups: { level: 'Деңгейіңізді біліңіз', score: 'Балл есептеу', prep: 'Емтиханға дайындық' }, open: 'Ашу', fTools: 'Тегін құралдар', fApp: 'Sellzen', fLinks: [['/#/', 'Қолданба'], ['/#/placement', 'Деңгей тесті'], ['/#/pricing', 'Тарифтер'], ['https://t.me/Sellzenbot', 'Telegram бот'], ['https://t.me/Sellzen_AI', 'Telegram арнасы'], ['/kk/sharttar', 'Пайдалану шарттары'], ['/kk/qupiyalyq', 'Құпиялылық саясаты']], tag: 'Ағылшын тілі, IELTS, CEFR және SAT — AI ұстазбен.', nav: 'Құралдар', ctaH: 'Ағылшын тілі деңгейіңізді тегін біліңіз', ctaP: '3 минуттық тест: A1-ден C1-ге дейінгі деңгейіңіз, мақсатыңызға сай күндік жоспар, сабақтар және mock тесттер.', ctaB: 'Тестті бастау', foot: 'Sellzen — ағылшын тілі және IELTS, CEFR, SAT дайындығы. Sellzen IELTS, Cambridge немесе UzBMB-нің ресми серіктесі емес; нәтижелер шамамен.' },
  ky: { all: 'Бардык куралдар', app: 'Тиркемени ачуу', groups: { level: 'Деңгээлиңизди билиңиз', score: 'Балл эсептөө', prep: 'Экзаменге даярдык' }, open: 'Ачуу', fTools: 'Акысыз куралдар', fApp: 'Sellzen', fLinks: [['/#/', 'Тиркеме'], ['/#/placement', 'Деңгээл тести'], ['/#/pricing', 'Тарифтер'], ['https://t.me/Sellzenbot', 'Telegram бот'], ['https://t.me/Sellzen_AI', 'Telegram каналы'], ['/ky/sharttar', 'Колдонуу шарттары'], ['/ky/kupuyaluuluk', 'Купуялык саясаты']], tag: 'Англис тили, IELTS, CEFR жана SAT — AI окутуучу менен.', nav: 'Куралдар', ctaH: 'Англис тили деңгээлиңизди акысыз билиңиз', ctaP: '3 мүнөттүк тест: A1ден C1ге чейинки деңгээлиңиз, максатыңызга ылайык күндүк план, сабактар жана mock тесттер.', ctaB: 'Тестти баштоо', foot: 'Sellzen — англис тили жана IELTS, CEFR, SAT даярдыгы. Sellzen IELTS, Cambridge же UzBMB\'нин расмий өнөктөшү эмес; жыйынтыктар болжолдуу.' },
  tg: { all: 'Ҳамаи абзорҳо', app: 'Кушодани барнома', groups: { level: 'Сатҳи худро донед', score: 'Ҳисоби хол', prep: 'Омодагӣ ба имтиҳон' }, open: 'Кушодан', fTools: 'Абзорҳои ройгон', fApp: 'Sellzen', fLinks: [['/#/', 'Барнома'], ['/#/placement', 'Санҷиши сатҳ'], ['/#/pricing', 'Тарифҳо'], ['https://t.me/Sellzenbot', 'Боти Telegram'], ['https://t.me/Sellzen_AI', 'Канали Telegram'], ['/tg/shartho', 'Шартҳои истифода'], ['/tg/mahfiyat', 'Сиёсати махфият']], tag: 'Забони англисӣ, IELTS, CEFR ва SAT — бо устоди AI.', nav: 'Абзорҳо', ctaH: 'Сатҳи забони англисии худро ройгон муайян кунед', ctaP: 'Санҷиши 3-дақиқаӣ: сатҳи шумо аз A1 то C1, нақшаи рӯзона мувофиқи ҳадаф, дарсҳо ва санҷишҳои mock.', ctaB: 'Оғози санҷиш', foot: 'Sellzen — забони англисӣ ва омодагӣ ба IELTS, CEFR, SAT. Sellzen шарики расмии IELTS, Cambridge ё UzBMB нест; натиҷаҳо тахминӣ мебошанд.' },
} as const;

function layout(o: { slug: string; title: string; description: string; body: string; script?: string; lang?: Lang; kind?: 'tool' | 'page'; faq?: { q: string; a: string }[]; langPaths?: Partial<Record<Lang, string>> & { uz: string } }): string {
  const lang: Lang = o.lang ?? 'uz';
  const url = `${SITE}${o.langPaths ? (o.langPaths[lang] ?? o.langPaths.uz) : pathOf(lang, o.slug)}`; // indeks sahifalari — slash bilan (sitemap va hreflang bilan bir xil)
  const pair = o.langPaths ? o.langPaths : o.slug ? pairOf(lang, o.slug) : { uz: '', ru: '' };
  /** Boshqa tildagi juft sahifaning yo'li (huquqiy sahifalarda to'g'ridan-to'g'ri yo'l, vositalarda slug orqali). */
  const hl = (l: Lang): string => (o.langPaths ? (o.langPaths[l] ?? o.langPaths.uz) : pathOf(l, (pair as Record<string, string>)[l] ?? ''));
  const altLangs = (o.langPaths ? Object.keys(o.langPaths) : ['uz', 'ru']) as Lang[];
  const alt = pair ? [...altLangs.map((l) => `<link rel="alternate" hreflang="${l}" href="${SITE}${hl(l)}">`), `<link rel="alternate" hreflang="x-default" href="${SITE}${hl('uz')}">`].join('\n') : '';
  const pages = toolLang(lang) === 'ru' ? RU_PAGES : PAGES;
  const ui = UI[lang];
  const ld: unknown[] = [o.kind === 'page'
    ? { '@context': 'https://schema.org', '@type': 'WebPage', name: o.title, url, inLanguage: lang, publisher: { '@type': 'Organization', name: 'Sellzen' } }
    : { '@context': 'https://schema.org', '@type': 'WebApplication', name: o.title, url, applicationCategory: 'EducationalApplication', inLanguage: lang, offers: { '@type': 'Offer', price: '0', priceCurrency: 'UZS' }, publisher: { '@type': 'Organization', name: 'Sellzen' } }];
  if (o.faq?.length) ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: o.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)} — Sellzen</title>
<meta name="description" content="${esc(o.description)}">
<link rel="canonical" href="${url}">
${alt}
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<link rel="icon" href="/favicon.svg">
<style>
:root{--bg:#f4f7f8;--card:#fff;--ink:#0B1F3A;--muted:#55627a;--line:#e1e7ec;--acc:#0F766E;--acc2:#2563eb;--ok:#1f9d61}
@media (prefers-color-scheme:dark){:root{--bg:#0b1422;--card:#132033;--ink:#eef3f8;--muted:#a3b0c2;--line:#22324a;--acc:#2dd4bf;--acc2:#60a5fa;--ok:#4cc98e}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header,main,footer,nav.tools{max-width:960px;margin:0 auto;padding:0 16px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:18px;padding-bottom:6px;flex-wrap:wrap}
.logo{display:inline-flex;align-items:center;gap:8px;color:var(--ink);text-decoration:none}.logo svg{width:30px;height:30px}.logo .word{font-weight:800;letter-spacing:.06em;font-size:16px}.logo em{font-style:normal;color:var(--muted)}.hright{display:flex;align-items:center;gap:12px}.lang{font-size:14px;color:var(--muted);text-decoration:none;font-weight:600}.btn.sm{padding:9px 14px;font-size:14px}
nav.tools{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-top:8px;padding-bottom:4px;white-space:nowrap}nav.tools::-webkit-scrollbar{display:none}nav.tools a{flex:0 0 auto;font-size:14px;padding:6px 12px;border-radius:99px;color:var(--ink);text-decoration:none;border:1px solid var(--line);background:var(--card)}nav.tools a.on{background:var(--ink);color:var(--bg);border-color:var(--ink)}
h1{font-size:clamp(26px,5vw,38px);line-height:1.15;margin:18px 0 8px}h2{font-size:21px;margin:26px 0 8px}
.lead{color:var(--muted);margin:0 0 18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;margin:14px 0}
label{display:block;font-weight:650;margin:10px 0 4px}input,select{width:100%;font:inherit;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}
.big{font-size:44px;font-weight:800;color:var(--acc);line-height:1}
.pill{display:inline-block;padding:4px 10px;border-radius:99px;background:var(--bg);border:1px solid var(--line);font-size:14px;margin:2px 4px 2px 0}
table{width:100%;border-collapse:collapse;font-size:15px}th,td{text-align:left;padding:9px 8px;border-bottom:1px solid var(--line)}th{color:var(--muted);font-weight:650}
.btn{display:inline-block;font:inherit;font-weight:700;padding:12px 18px;border-radius:99px;border:0;background:var(--ink);color:var(--bg);text-decoration:none;cursor:pointer}
.btn.alt{background:var(--card);color:var(--ink);border:1px solid var(--line)}
.cta{background:linear-gradient(135deg,var(--acc),var(--acc2));color:#fff;border:0}.cta p{margin:6px 0 14px}.cta .btn{background:#fff;color:#0B1F3A}
.muted{color:var(--muted)}.note{font-size:14px;color:var(--muted)}ul.src{padding-left:18px;font-size:14px}a{color:var(--acc)}
footer{margin-top:28px;padding-top:26px;padding-bottom:40px;font-size:14px;color:var(--muted);border-top:1px solid var(--line)}.fgrid{display:grid;gap:22px;grid-template-columns:1.4fr 1fr 1fr}.fgrid h3{font-size:12px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);margin:4px 0 8px}.fgrid a:not(.logo){display:block;color:var(--ink);text-decoration:none;padding:3px 0}.fgrid a:not(.logo):hover{color:var(--acc)}.fbrand p{margin:10px 0 0;max-width:280px}.fnote{font-size:12.5px;margin:14px 0 0}@media(max-width:640px){.fgrid{grid-template-columns:1fr 1fr}.fbrand{grid-column:1/-1}}
.groups h2{font-size:14px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:26px 0 10px}.tiles{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}.tile{display:flex;flex-direction:column;gap:6px;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;text-decoration:none;color:var(--ink);transition:border-color .15s,transform .15s}.tile:hover{border-color:var(--acc);transform:translateY(-1px)}.tile b{font-size:17px;line-height:1.3}.tile span{color:var(--muted);font-size:14.5px;flex:1}.tile i{font-style:normal;color:var(--acc);font-weight:700;font-size:14px}
.timer{font-variant-numeric:tabular-nums;font-size:34px;font-weight:800}
</style>
${ld.map((x) => `<script type="application/ld+json">${json(x)}</script>`).join('\n')}
</head>
<body>
<header><a class="logo" href="/" aria-label="Sellzen">${LOGO}<span class="word">SELLZEN<em>.UZ</em></span></a><div class="hright">${pair ? altLangs.filter((l) => l !== lang).map((l) => `<a class="lang" href="${hl(l)}" hreflang="${l}">${l.toUpperCase()}</a>`).join('') : ''}<a class="btn sm" href="/#/">${ui.app}</a></div></header>
${o.slug ? `<nav class="tools" aria-label="${ui.nav}"><a href="${pathOf(lang, '')}">← ${ui.all}</a>${pages.map((p) => `<a href="${pathOf(lang, p.slug)}"${p.slug === o.slug ? ' class="on" aria-current="page"' : ''}>${esc(p.short)}</a>`).join('')}</nav>` : ''}
<main>
${o.body}
<section class="card cta"><h2 style="margin-top:0">${ui.ctaH}</h2><p>${ui.ctaP}</p><a class="btn" href="/#/placement" onclick="try{navigator.sendBeacon('/api/event',new Blob(['{&quot;name&quot;:&quot;seo_cta&quot;}'],{type:'application/json'}))}catch(e){}">${ui.ctaB}</a></section>
</main>
<footer><div class="fgrid"><div class="fbrand"><a class="logo" href="/" aria-label="Sellzen">${LOGO}<span class="word">SELLZEN<em>.UZ</em></span></a><p>${ui.tag}</p></div><div><h3>${ui.fTools}</h3>${pages.map((p) => `<a href="${pathOf(lang, p.slug)}">${esc(p.short)}</a>`).join('')}</div><div><h3>${ui.fApp}</h3>${ui.fLinks.map(([h, t]) => `<a href="${h}"${h.startsWith('http') ? ' rel="noopener"' : ''}>${t}</a>`).join('')}</div></div><p class="fnote">${ui.foot}</p><p class="fnote">© 2026 Sellzen</p></footer>
${o.slug ? '<script>var t=document.querySelector("nav.tools .on");if(t)t.parentNode.scrollLeft=t.offsetLeft-16;</script>' : ''}
${o.script ? `<script>${o.script}</script>` : ''}
</body>
</html>
`;
}

function bandPage(lang: Lang = 'uz'): string {
  const ru = lang === 'ru';
  const opts = Array.from({ length: 19 }, (_, i) => i / 2).reverse().map((b) => `<option value="${b}"${b === 6 ? ' selected' : ''}>${b.toFixed(1)}</option>`).join('');
  const body = `<h1>${ru ? 'Калькулятор баллов IELTS' : 'IELTS band kalkulyatori'}</h1>
<p class="lead">${ru ? 'Введите число правильных ответов в Listening и Reading, выберите баллы за Writing и Speaking — сразу увидите общий балл IELTS (Overall) и сколько не хватает до следующей половины балла.' : 'Listening va Reading’dagi to‘g‘ri javoblar sonini kiriting, Writing va Speaking balingizni tanlang — umumiy (Overall) IELTS balingiz va keyingi yarim ballga nima yetmayotgani darhol chiqadi.'}</p>
<section class="card">
<div class="grid">
<div><label for="l">${ru ? 'Listening: правильные ответы (0–40)' : 'Listening: to‘g‘ri javoblar (0–40)'}</label><input id="l" type="number" min="0" max="40" value="28" inputmode="numeric"></div>
<div><label for="r">${ru ? 'Reading: правильные ответы (0–40)' : 'Reading: to‘g‘ri javoblar (0–40)'}</label><input id="r" type="number" min="0" max="40" value="27" inputmode="numeric"></div>
<div><label for="m">${ru ? 'Модуль Reading' : 'Reading moduli'}</label><select id="m"><option value="a">Academic</option><option value="g">General Training</option></select></div>
<div><label for="w">Writing band</label><select id="w">${opts}</select></div>
<div><label for="s">Speaking band</label><select id="s">${opts}</select></div>
</div>
</section>
<section class="card" aria-live="polite">
<div class="grid"><div><div class="muted">Overall</div><div class="big" id="ov">–</div></div><div id="parts"></div></div>
<p id="why" style="margin:12px 0 0"></p><p id="tip" style="margin:6px 0 0"></p>
</section>
<h2>${ru ? 'Как считается Overall' : 'Overall ball qanday hisoblanadi'}</h2>
<p>${ru ? 'Берётся среднее четырёх частей (Listening, Reading, Writing, Speaking) и округляется до ближайшей половины балла. Если среднее заканчивается на .25, оно повышается до следующей половины (например, 6.25 → 6.5), если на .75 — до следующего целого (6.75 → 7.0). Поэтому повышение одной части на полбалла часто поднимает и общий балл.' : 'To‘rtta bo‘lim (Listening, Reading, Writing, Speaking) balining o‘rtachasi olinadi va eng yaqin yarim ballga yaxlitlanadi. O‘rtacha .25 bilan tugasa, keyingi yarim ballga (masalan, 6.25 → 6.5), .75 bilan tugasa, keyingi butun ballga (6.75 → 7.0) ko‘tariladi. Shu sababli bitta bo‘limni yarim ballga oshirish ko‘pincha umumiy balni ham ko‘taradi.'}</p>
<h2>${ru ? 'Таблица: правильные ответы → band' : 'To‘g‘ri javoblar → band jadvali'}</h2>
<p class="note">${ru ? 'В Listening и Reading по 40 вопросов. Таблицы основаны на публично опубликованных примерных шкалах перевода: на реальном экзамене границы могут отличаться на один-два балла в зависимости от версии теста.' : 'Listening va Reading uchun 40 ta savol beriladi. Quyidagi jadvallar ommaviy e’lon qilingan taxminiy o‘tkazish jadvallariga asoslangan: haqiqiy imtihonda chegaralar test versiyasiga qarab bir-ikki ballga farq qilishi mumkin.'}</p>
<div class="card" style="overflow-x:auto"><table><thead><tr><th>Band</th><th>Listening</th><th>Reading (Academic)</th><th>Reading (General)</th></tr></thead><tbody>
${[9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4].map((b) => { const f = (t: ReadonlyArray<readonly [number, number]>) => { const i = t.findIndex((x) => x[1] === b); return i < 0 ? '–' : `${t[i]![0]}${i > 0 ? `–${t[i - 1]![0] - 1}` : '–40'}`.replace(/^(\d+)–\1$/, '$1'); }; return `<tr><td><b>${b.toFixed(1)}</b></td><td>${f(LISTENING_TABLE)}</td><td>${f(READING_ACADEMIC_TABLE)}</td><td>${f(READING_GENERAL_TABLE)}</td></tr>`; }).join('\n')}
</tbody></table></div>
<p class="note">${ru ? 'Writing и Speaking экзаменатор оценивает по 4 критериям. Определить их самостоятельно сложно — в Sellzen письменные работы и речь оценивает AI по этим же критериям.' : 'Writing va Speaking’ni imtihonchi 4 mezon bo‘yicha baholaydi. Ularni o‘zingiz aniqlash qiyin — Sellzen’da yozma ish va gapirish AI tomonidan shu mezonlar bo‘yicha baholanadi.'}</p>`;
  const B = ru ? { avg: 'Среднее: ', max: 'Максимальный балл!', one: ['Для следующего балла (', ') достаточно поднять одну из четырёх частей на полбалла.'], more: ['Для следующего балла (', ') сумма частей должна вырасти ещё примерно на ', ' балла.'] }
    : { avg: 'O‘rtacha: ', max: 'Maksimal ball!', one: ['Keyingi ball (', ') uchun to‘rt bo‘limdan bittasini yarim ballga oshirish yetadi.'], more: ['Keyingi ball (', ') uchun bo‘limlar yig‘indisi yana taxminan ', ' ballga oshishi kerak.'] };
  const script = `const T={l:${json(LISTENING_TABLE)},a:${json(READING_ACADEMIC_TABLE)},g:${json(READING_GENERAL_TABLE)}};
const band=(raw,t)=>{raw=Math.max(0,Math.min(40,Math.floor(+raw||0)));for(const [m,b] of t)if(raw>=m)return b;return 0};
const round=a=>Math.floor(a*2+0.5)/2;const $=id=>document.getElementById(id);
function calc(){const L=band($('l').value,T.l),R=band($('r').value,T[$('m').value]),W=+$('w').value,S=+$('s').value;const avg=(L+R+W+S)/4,o=round(avg);
$('ov').textContent=o.toFixed(1);$('parts').innerHTML=[['Listening',L],['Reading',R],['Writing',W],['Speaking',S]].map(([n,b])=>'<span class="pill">'+n+': <b>'+b.toFixed(1)+'</b></span>').join('');
$('why').textContent='${B.avg}('+[L,R,W,S].map(x=>x.toFixed(1)).join(' + ')+') ÷ 4 = '+avg.toFixed(3).replace(/0+$/,'').replace(/\\.$/,'')+' → '+o.toFixed(1);
if(o>=9){$('tip').textContent='${B.max}';return}const need=(o+0.5)*4-0.25*4-(L+R+W+S);const half=Math.max(0.5,Math.ceil(need*2)/2);
$('tip').textContent=need<=0.5?'${B.one[0]}'+(o+0.5).toFixed(1)+'${B.one[1]}':'${B.more[0]}'+(o+0.5).toFixed(1)+'${B.more[1]}'+half.toFixed(1)+'${B.more[2]}'}
['l','r','m','w','s'].forEach(i=>$(i).addEventListener('input',calc));calc();`;
  return ru
    ? layout({ slug: 'kalkulyator-ballov-ielts', title: 'Калькулятор баллов IELTS (расчёт Overall)', description: 'Переведите правильные ответы IELTS Listening и Reading в band и рассчитайте Overall по официальному правилу округления. Бесплатно, на русском.', body, script, lang })
    : layout({ slug: 'ielts-band-kalkulyator', title: 'IELTS band kalkulyatori (Overall ball hisoblash)', description: 'IELTS Listening va Reading to‘g‘ri javoblarini band’ga o‘tkazing va Overall balni rasmiy yaxlitlash qoidasi bilan hisoblang. Bepul, o‘zbek tilida.', body, script });
}

function cefrPage(lang: Lang = 'uz'): string {
  const ru = lang === 'ru';
  const below = ru ? 'ниже B1' : 'B1 dan past';
  const ml = UZ_MULTILEVEL.scoring.value.cutoffs;
  const mlOf = (lv: string) => ml.find((c) => c.level === lv)?.range ?? '—';
  const body = `<h1>IELTS ↔ CEFR ↔ Multilevel</h1>
<p class="lead">${ru ? 'Какому уровню CEFR соответствует ваш балл IELTS и какому диапазону баллов этот уровень равен на экзамене CEFR Multilevel в Узбекистане — на одной странице.' : 'IELTS balingiz qaysi CEFR darajasiga to‘g‘ri keladi va O‘zbekistondagi CEFR Multilevel imtihonida bu daraja qaysi ball oralig‘iga teng — bir sahifada.'}</p>
<section class="card" aria-live="polite">
<div class="grid">
<div><label for="i">IELTS band</label><select id="i">${Array.from({ length: 11 }, (_, k) => 9 - k / 2).map((b) => `<option value="${b}"${b === 6.5 ? ' selected' : ''}>${b.toFixed(1)}</option>`).join('')}</select><p id="io" style="margin:10px 0 0"></p></div>
<div><label for="mlv">${ru ? 'Ваш балл Multilevel (0–75)' : 'Multilevel balingiz (0–75)'}</label><input id="mlv" type="number" min="0" max="75" value="55" inputmode="numeric"><p id="mo" style="margin:10px 0 0"></p></div>
</div>
</section>
<div class="card" style="overflow-x:auto"><table><thead><tr><th>CEFR</th><th>IELTS band</th><th>${ru ? 'Баллы Multilevel' : 'Multilevel ball'}</th></tr></thead><tbody>
${IELTS_CEFR.map((r) => `<tr><td><b>${r.cefr}</b></td><td>${r.ielts}</td><td>${r.cefr === 'C2' ? (ru ? '— (в Multilevel нет C2)' : '— (Multilevel’da C2 yo‘q)') : mlOf(r.cefr)}</td></tr>`).join('\n')}
<tr><td>${below}</td><td>${ru ? 'ниже 4.0' : '4.0 dan past'}</td><td>${mlOf('B1 dan past')}</td></tr>
</tbody></table></div>
<h2>${ru ? 'Насколько точно это соответствие?' : 'Bu moslik qanchalik aniq?'}</h2>
<p>${ru ? 'Как подчёркивает сам IELTS, баллы IELTS и уровни CEFR не равны друг другу в точности: это примерное соответствие. Пограничные баллы могут относиться к двум уровням — например, 5.0 может быть B1 или B2, а 8.0 — C1 или C2. Университеты обычно требуют IELTS 7.0 для уровня C1.' : 'IELTS’ning o‘zi ta’kidlaganidek, IELTS ballari va CEFR darajalari bir-biriga aynan teng emas: bu taxminiy moslik. Chegaradagi ballar ikki darajaga ham to‘g‘ri kelishi mumkin — masalan, 5.0 B1 yoki B2, 8.0 esa C1 yoki C2 bo‘lishi mumkin. Universitetlar odatda C1 uchun IELTS 7.0 ni talab qiladi.'}</p>
<p>${ru ? 'Multilevel и IELTS напрямую не сравниваются: оба привязаны к уровням CEFR, поэтому таблица выше показывает соответствие через общий уровень. Multilevel присваивает уровни B1, B2 и C1.' : 'Multilevel va IELTS to‘g‘ridan-to‘g‘ri taqqoslanmaydi: ikkalasi ham CEFR darajasiga bog‘langan, shuning uchun yuqoridagi jadval umumiy daraja orqali moslik ko‘rsatadi. Multilevel B1, B2 va C1 darajalarini beradi.'}</p>
<h2>${ru ? 'Источники' : 'Manbalar'}</h2>
<ul class="src"><li><a href="${IELTS_SRC.url}" rel="nofollow">${esc(IELTS_SRC.title)}</a> (${ru ? 'прочитано 2026-11-18' : '2026-11-18 da o‘qildi'})</li>${UZ_MULTILEVEL.sources.map((s) => `<li><a href="${esc(s.url)}" rel="nofollow">${esc(s.title)}</a> (${ru ? `прочитано ${UZ_MULTILEVEL.verifiedAt}` : `${UZ_MULTILEVEL.verifiedAt} da o‘qildi`})</li>`).join('')}</ul>
<p class="note">${ru ? `Пороговые баллы Multilevel взяты из источника «${esc(UZ_MULTILEVEL.scoring.source ?? '')}»; позже они могли измениться.` : `Multilevel ball chegaralari ${esc(UZ_MULTILEVEL.scoring.source ?? '')} dan olingan; keyinchalik o‘zgargan bo‘lishi mumkin.`}</p>`;
  const S = ru ? { border: 'пограничный балл — ', b5: 'B1 или B2', b8: 'C1 или C2', below: 'CEFR: ниже B1', lvl: 'Уровень: ', ie: ' · в IELTS примерно ', none: 'Уровень не определён' }
    : { border: 'chegara ball — ', b5: 'B1 yoki B2', b8: 'C1 yoki C2', below: 'CEFR: B1 dan past', lvl: 'Daraja: ', ie: ' · IELTS’da taxminan ', none: 'Daraja aniqlanmadi' };
  const script = `const M=${json(IELTS_CEFR)};const ML=${json(ml.map((c) => ({ level: c.level === 'B1 dan past' ? below : c.level, lo: Number(c.range.split('–')[0]), hi: Number(c.range.split('–')[1]) })))};const $=id=>document.getElementById(id);
function f(){const b=+$('i').value;const r=M.find(x=>b>=x.min);const border=b===5||b===8;$('io').innerHTML=r?'CEFR: <b>'+r.cefr+'</b>'+(border?' <span class="muted">(${S.border}'+(b===5?'${S.b5}':'${S.b8}')+')</span>':''):'${S.below}';
const v=Math.max(0,Math.min(75,Math.round(+$('mlv').value||0)));const m=ML.find(x=>v>=x.lo&&v<=x.hi)||(v<ML[ML.length-1].lo?ML[ML.length-1]:null);const ie=m&&M.find(x=>x.cefr===m.level);$('mo').innerHTML=m?'${S.lvl}<b>'+m.level+'</b>'+(ie?'${S.ie}<b>'+ie.ielts+'</b>':''):'${S.none}'}
['i','mlv'].forEach(i=>$(i).addEventListener('input',f));f();`;
  return ru
    ? layout({ slug: 'ielts-cefr-multilevel-sootvetstvie', title: 'IELTS ↔ CEFR ↔ Multilevel: соответствие баллов', description: 'Сравните балл IELTS с уровнем CEFR (B1, B2, C1, C2) и баллами CEFR Multilevel в Узбекистане. На основе официальных источников, на русском.', body, script, lang })
    : layout({ slug: 'ielts-cefr-multilevel', title: 'IELTS ↔ CEFR ↔ Multilevel: ballar mosligi', description: 'IELTS balini CEFR darajasiga (B1, B2, C1, C2) va O‘zbekistondagi CEFR Multilevel ballariga solishtiring. Rasmiy manbalar asosida, o‘zbek tilida.', body, script });
}

function topicsPage(lang: Lang = 'uz'): string {
  const ru = lang === 'ru';
  const T = ru ? { h: 'Генератор тем IELTS Speaking и Writing', l: 'Тренируйтесь со случайной темой и реальным временем экзамена: Speaking Part 1, карточка Part 2 (1 минута на подготовку + 2 минуты речи), вопросы Part 3 и эссе Writing Task 2 (40 минут).', other: 'Другая тема', card: 'Карточка Speaking Part 2', about: 'Расскажите о следующем:', prep: 'Подготовка: 1 минута, затем говорите 2 минуты.', go: 'Запустить таймер', otherCard: 'Другая карточка', p3: 'Part 3 (по этой теме)', min: 'Не менее 250 слов, 40 минут.', talk: 'Говорите! 2 минуты.', end: 'Время вышло. Переходите к вопросам Part 3.' }
    : { h: 'IELTS Speaking va Writing mavzu generatori', l: 'Tasodifiy imtihon mavzusi va haqiqiy vaqt bilan mashq qiling: Speaking Part 1, Part 2 kartochkasi (1 daqiqa tayyorgarlik + 2 daqiqa nutq), Part 3 savollari va Writing Task 2 inshosi (40 daqiqa).', other: 'Boshqa mavzu', card: 'Speaking Part 2 kartochkasi', about: 'Quyidagilar haqida gapiring:', prep: 'Tayyorgarlik: 1 daqiqa, keyin 2 daqiqa gapiring.', go: 'Taymerni boshlash', otherCard: 'Boshqa kartochka', p3: 'Part 3 (shu mavzu bo‘yicha)', min: 'Kamida 250 so‘z, 40 daqiqa.', talk: 'Gapiring! 2 daqiqa.', end: 'Vaqt tugadi. Part 3 savollariga o‘ting.' };
  const p1 = part1Topics.map((t) => ({ t: t.topic, q: t.questions }));
  const p2 = part2Cards.map((c) => ({ t: c.title, p: c.points, q: c.part3 }));
  const w2 = writingPrompts.filter((w) => w.task === 2).map((w) => w.prompt);
  const body = `<h1>${T.h}</h1>
<p class="lead">${T.l}</p>
<section class="card"><h2 style="margin-top:0">Speaking Part 1</h2><p class="muted" id="p1t"></p><ol id="p1"></ol><button class="btn alt" data-new="p1">${T.other}</button></section>
<section class="card"><h2 style="margin-top:0">${T.card}</h2><p><b id="p2t"></b></p><p class="muted" style="margin:0">${T.about}</p><ul id="p2"></ul>
<div class="timer" id="t2">1:00</div><p class="note" id="t2l">${T.prep}</p>
<button class="btn" id="go2">${T.go}</button> <button class="btn alt" data-new="p2">${T.otherCard}</button>
<h2>${T.p3}</h2><ol id="p3"></ol></section>
<section class="card"><h2 style="margin-top:0">Writing Task 2</h2><p id="w2"></p><div class="timer" id="tw">40:00</div><p class="note">${T.min}</p><button class="btn" id="gow">${T.go}</button> <button class="btn alt" data-new="w2">${T.other}</button></section>
<p class="note">${ru ? `В базе ${ruN(p1.length, 'тема', 'темы', 'тем')} Part 1, ${ruN(p2.length, 'карточка', 'карточки', 'карточек')} Part 2 и ${ruN(w2.length, 'вопрос', 'вопроса', 'вопросов')} Writing Task 2. Темы — собственные учебные материалы Sellzen (не официальные вопросы IELTS). Напишите или проговорите ответ в Sellzen и получите оценку AI.` : `Bu bazada ${p1.length} ta Part 1 mavzusi, ${p2.length} ta Part 2 kartochkasi va ${w2.length} ta Writing Task 2 savoli bor. Mavzular Sellzen’ning o‘z mashq materiali (rasmiy IELTS savollari emas). Javobingizni Sellzen’da yozib yoki aytib, AI bahosini olishingiz mumkin.`}</p>`;
  const script = `const D={p1:${json(p1)},p2:${json(p2)},w2:${json(w2)}};const $=id=>document.getElementById(id);const pick=a=>a[Math.floor(Math.random()*a.length)];
const li=a=>a.map(x=>'<li>'+x.replace(/[<>&]/g,'')+'</li>').join('');
function n1(){const t=pick(D.p1);$('p1t').textContent=t.t;$('p1').innerHTML=li(t.q)}
function n2(){const c=pick(D.p2);$('p2t').textContent=c.t;$('p2').innerHTML=li(c.p);$('p3').innerHTML=li(c.q);stop();$('t2').textContent='1:00';$('t2l').textContent='${T.prep}'}
function nw(){$('w2').textContent=pick(D.w2);stopW();$('tw').textContent='40:00'}
const fmt=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');let iv=null,ivw=null;
function stop(){clearInterval(iv);iv=null}function stopW(){clearInterval(ivw);ivw=null}
$('go2').onclick=()=>{stop();let phase=0,left=60;$('t2').textContent=fmt(left);iv=setInterval(()=>{left--;if(left<0){if(phase===0){phase=1;left=120;$('t2l').textContent='${T.talk}'}else{stop();$('t2l').textContent='${T.end}';return}}$('t2').textContent=fmt(left)},1000)};
$('gow').onclick=()=>{stopW();let left=2400;ivw=setInterval(()=>{left--;$('tw').textContent=fmt(Math.max(0,left));if(left<=0)stopW()},1000)};
document.querySelectorAll('[data-new]').forEach(b=>b.addEventListener('click',()=>({p1:n1,p2:n2,w2:nw})[b.dataset.new]()));n1();n2();nw();`;
  return ru
    ? layout({ slug: 'generator-tem-speaking-writing', title: 'Генератор тем IELTS Speaking и Writing (с таймером)', description: 'Случайные темы IELTS Speaking Part 1, 2, 3 и Writing Task 2 с реальным временем экзамена. Бесплатно, без регистрации.', body, script, lang })
    : layout({ slug: 'speaking-writing-mavzular', title: 'IELTS Speaking va Writing mavzu generatori (taymer bilan)', description: 'Tasodifiy IELTS Speaking Part 1, 2, 3 va Writing Task 2 mavzulari, haqiqiy imtihon vaqti bilan. Bepul, ro‘yxatdan o‘tishsiz.', body, script });
}

function indexPage(lang: Lang = 'uz'): string {
  const pages = lang === 'ru' ? RU_PAGES : PAGES;
  const h = lang === 'ru' ? { t: 'Бесплатные инструменты для английского и IELTS', l: 'Работают без регистрации.', d: 'Тест на уровень английского, калькулятор баллов IELTS, баллы CEFR Multilevel, уровни CEFR и темы IELTS Speaking/Writing — бесплатно.' } : { t: 'Bepul ingliz tili va IELTS vositalari', l: 'Ro‘yxatdan o‘tishsiz ishlaydigan, o‘zbek tilidagi bepul vositalar.', d: 'Ingliz tili daraja testi, IELTS band kalkulyatori, Multilevel ball hisoblash, CEFR darajalari va IELTS Speaking/Writing mavzulari — bepul, o‘zbek tilida.' };
  const body = `<h1>${h.t}</h1>
<p class="lead">${h.l}</p>
<div class="groups">${(['level', 'score', 'prep'] as const).filter((g) => pages.some((p) => p.group === g)).map((g) => `<h2>${UI[lang].groups[g]}</h2><div class="tiles">${pages.filter((p) => p.group === g).map((p) => `<a class="tile" href="${pathOf(lang, p.slug)}"><b>${esc(p.title)}</b><span>${esc(p.blurb)}</span><i>${UI[lang].open} →</i></a>`).join('')}</div>`).join('\n')}</div>`;
  return layout({ slug: '', title: h.t, description: h.d, body, lang, kind: 'page' });
}

const ML_CUT = () => UZ_MULTILEVEL.scoring.value.cutoffs.map((c) => ({ level: c.level, lo: Number(c.range.split('–')[0]), hi: Number(c.range.split('–')[1]) }));
const ML_SRC = () => `<ul class="src">${UZ_MULTILEVEL.sources.map((x) => `<li><a href="${esc(x.url)}" rel="nofollow">${esc(x.title)}</a> (${UZ_MULTILEVEL.verifiedAt})</li>`).join('')}</ul>`;

function multilevelPage(lang: Lang): string {
  const ru = lang === 'ru';
  const secName: Record<string, [string, string]> = { listening: ['Tinglab tushunish (Listening)', 'Аудирование (Listening)'], reading: ['O‘qish (Reading)', 'Чтение (Reading)'], writing: ['Yozma ish (Writing)', 'Письмо (Writing)'], speaking: ['Gapirish (Speaking)', 'Говорение (Speaking)'] };
  const items = (v: string) => (ru ? v.replace('2 ta topshiriq: 1-topshiriq', '2 задания: 1-е').replace('2-topshiriq', '2-е').replace('ta topshiriq', 'заданий').replace(/so‘z/g, 'слов').replace('3 turdagi topshiriq', '3 типа заданий') : v);
  const t = ru
    ? { h: 'Баллы CEFR Multilevel: калькулятор уровня', l: 'Введите свой балл Multilevel (0–75) — узнаете уровень (B1, B2 или C1). Ниже — пороговые баллы и формат экзамена по официальным источникам.', in: 'Ваш балл Multilevel (0–75)', cut: 'Пороговые баллы', fmt: 'Формат экзамена', sec: 'Раздел', it: 'Задания', min: 'Время (мин)', lv: 'Уровень', sc: 'Балл', src: 'Источники', below: 'ниже B1', note: 'Пороговые значения взяты из публикации UzBMB; со временем они могут измениться — проверяйте на официальном сайте.', none: 'Уровень не определён', d: 'Калькулятор баллов CEFR Multilevel (0–75): какой уровень B1, B2 или C1. Пороговые баллы и формат экзамена по официальным источникам.' }
    : { h: 'CEFR Multilevel ball hisoblash', l: 'Multilevel balingizni (0–75) kiriting — qaysi darajaga (B1, B2 yoki C1) teng ekanini ko‘rasiz. Quyida ball chegaralari va imtihon formati rasmiy manbalar asosida.', in: 'Multilevel balingiz (0–75)', cut: 'Ball chegaralari', fmt: 'Imtihon formati', sec: 'Bo‘lim', it: 'Topshiriqlar', min: 'Vaqt (daq)', lv: 'Daraja', sc: 'Ball', src: 'Manbalar', below: 'B1 dan past', note: 'Chegaralar UzBMB nashridan olingan; keyinchalik o‘zgargan bo‘lishi mumkin — rasmiy saytda tekshiring.', none: 'Daraja aniqlanmadi', d: 'CEFR Multilevel ballini (0–75) darajaga aylantiring: B1, B2 yoki C1. Ball chegaralari va imtihon formati rasmiy manbalar asosida, bepul.' };
  const cut = ML_CUT();
  const body = `<h1>${t.h}</h1>
<p class="lead">${t.l}</p>
<section class="card" aria-live="polite"><label for="mlv">${t.in}</label><input id="mlv" type="number" min="0" max="75" value="55" inputmode="numeric"><p class="big" id="lvl" style="margin:14px 0 0">–</p></section>
<h2>${t.cut}</h2>
<div class="card" style="overflow-x:auto"><table><thead><tr><th>${t.lv}</th><th>${t.sc}</th></tr></thead><tbody>
${cut.map((c) => `<tr><td><b>${c.level === 'B1 dan past' ? t.below : c.level}</b></td><td>${c.lo}–${c.hi}</td></tr>`).join('\n')}
</tbody></table></div>
<h2>${t.fmt}</h2>
<div class="card" style="overflow-x:auto"><table><thead><tr><th>${t.sec}</th><th>${t.it}</th><th>${t.min}</th></tr></thead><tbody>
${UZ_MULTILEVEL.sections.map((x) => `<tr><td>${secName[x.id]![ru ? 1 : 0]}</td><td>${esc(items(x.items.value))}</td><td>${x.minutes.value}</td></tr>`).join('\n')}
</tbody></table></div>
<p class="note">${t.note}</p>
<h2>${t.src}</h2>${ML_SRC()}`;
  const script = `const C=${json(cut.map((c) => ({ ...c, level: c.level === 'B1 dan past' ? t.below : c.level })))};const $=id=>document.getElementById(id);
function f(){const v=Math.max(0,Math.min(75,Math.round(+$('mlv').value||0)));const m=C.find(x=>v>=x.lo&&v<=x.hi)||(v<C[C.length-1].lo?C[C.length-1]:null);$('lvl').textContent=m?m.level:${json(t.none)}}
$('mlv').addEventListener('input',f);f();`;
  return layout({ slug: ru ? 'multilevel-bally' : 'multilevel-ball-hisoblash', title: t.h, description: t.d, body, script, lang });
}

const CEFR_DESC: Record<string, [string, string]> = {
  A1: ['Eng oddiy so‘z va iboralarni tushunasiz, o‘zingiz haqingizda qisqa gaplar tuza olasiz.', 'Понимаете простейшие слова и фразы, можете коротко рассказать о себе.'],
  A2: ['Kundalik mavzularda (oila, xarid, ish) sodda suhbat qura olasiz.', 'Можете вести простой разговор на бытовые темы (семья, покупки, работа).'],
  B1: ['Tanish mavzularda fikr bildirasiz, sayohatda o‘zingizni bemalol his qilasiz.', 'Высказываете мнение на знакомые темы, уверенно общаетесь в поездках.'],
  B2: ['Murakkab matnlarni tushunasiz, ona tilida so‘zlashuvchi bilan erkin gaplashasiz.', 'Понимаете сложные тексты, свободно общаетесь с носителями языка.'],
  C1: ['Akademik va kasbiy mavzularda aniq va moslashuvchan ifodalanasiz.', 'Точно и гибко выражаетесь на академические и профессиональные темы.'],
  C2: ['Deyarli hamma narsani oson tushunasiz, nozik ma’no farqlarini ham ifodalaysiz.', 'Легко понимаете практически всё и передаёте тонкие оттенки смысла.'],
};
function cefrLevelsPage(lang: Lang): string {
  const ru = lang === 'ru';
  const ml = (lv: string) => UZ_MULTILEVEL.scoring.value.cutoffs.find((c) => c.level === lv)?.range;
  const ie = (lv: string) => IELTS_CEFR.find((r) => r.cefr === lv)?.ielts;
  const t = ru
    ? { h: 'Уровни CEFR: от A1 до C2', l: 'CEFR — общеевропейская шкала владения языком из шести уровней. Здесь — что означает каждый уровень и как он примерно соотносится с IELTS и узбекским экзаменом Multilevel.', lv: 'Уровень', what: 'Что вы умеете', ie: 'IELTS (примерно)', ml: 'Multilevel', no: 'официального соответствия нет', noml: 'не присваивается', how: 'Как узнать свой уровень', howp: 'Пройдите бесплатный тест Sellzen: до 20 вопросов, около 3 минут, результат от A1 до C1 и план занятий.', faq: [{ q: 'Какой уровень CEFR соответствует IELTS 6.5?', a: 'По данным IELTS, баллы 5.5–6.5 соответствуют уровню B2. Это приблизительное соответствие, а не точное равенство.' }, { q: 'Какие уровни даёт экзамен Multilevel?', a: 'Экзамен CEFR Multilevel в Узбекистане присваивает уровни B1, B2 и C1 (максимальный балл — 75).' }], d: 'Уровни CEFR A1, A2, B1, B2, C1, C2: что означает каждый уровень и примерное соответствие IELTS и экзамену Multilevel.' }
    : { h: 'CEFR darajalari: A1 dan C2 gacha', l: 'CEFR — tilni bilishning olti darajali Yevropa shkalasi. Bu yerda har bir daraja nimani anglatishi va IELTS hamda O‘zbekistondagi Multilevel imtihoniga taxminan qanday mos kelishi.', lv: 'Daraja', what: 'Nimani uddalaysiz', ie: 'IELTS (taxminan)', ml: 'Multilevel', no: 'rasmiy moslik yo‘q', noml: 'berilmaydi', how: 'Darajangizni qanday aniqlash mumkin', howp: 'Sellzen’ning bepul testini topshiring: 20 tagacha savol, taxminan 3 daqiqa, A1 dan C1 gacha natija va shaxsiy reja.', faq: [{ q: 'IELTS 6.5 qaysi CEFR darajasiga to‘g‘ri keladi?', a: 'IELTS ma’lumotiga ko‘ra 5.5–6.5 ball B2 darajasiga mos keladi. Bu aynan tenglik emas, taxminiy moslik.' }, { q: 'Multilevel imtihoni qaysi darajalarni beradi?', a: 'O‘zbekistondagi CEFR Multilevel imtihoni B1, B2 va C1 darajalarini beradi (eng yuqori ball — 75).' }], d: 'CEFR darajalari A1, A2, B1, B2, C1, C2: har biri nimani anglatadi, IELTS va Multilevel imtihoniga taxminiy mosligi. O‘zbek tilida.' };
  const body = `<h1>${t.h}</h1>
<p class="lead">${t.l}</p>
<div class="card" style="overflow-x:auto"><table><thead><tr><th>${t.lv}</th><th>${t.what}</th><th>${t.ie}</th><th>${t.ml}</th></tr></thead><tbody>
${['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((lv) => `<tr><td><b>${lv}</b></td><td>${CEFR_DESC[lv]![ru ? 1 : 0]}</td><td>${ie(lv) ?? `<span class="muted">${t.no}</span>`}</td><td>${ml(lv) ?? `<span class="muted">${t.noml}</span>`}</td></tr>`).join('\n')}
</tbody></table></div>
<h2>${t.how}</h2><p>${t.howp}</p><p><a class="btn" href="/#/placement">${UI[lang].ctaB}</a></p>
<h2>FAQ</h2>${t.faq.map((f) => `<details class="card"><summary><b>${esc(f.q)}</b></summary><p>${esc(f.a)}</p></details>`).join('')}
<h2>${ru ? 'Источники' : 'Manbalar'}</h2><ul class="src"><li><a href="${IELTS_SRC.url}" rel="nofollow">${esc(IELTS_SRC.title)}</a> (2026-11-18)</li>${UZ_MULTILEVEL.sources.map((x) => `<li><a href="${esc(x.url)}" rel="nofollow">${esc(x.title)}</a> (${UZ_MULTILEVEL.verifiedAt})</li>`).join('')}</ul>`;
  return layout({ slug: ru ? 'urovni-cefr' : 'cefr-darajalari', title: t.h, description: t.d, body, lang, kind: 'page', faq: t.faq });
}

function placementLanding(lang: Lang): string {
  const ru = lang === 'ru';
  const t = ru
    ? { h: 'Тест на уровень английского — бесплатно, 3 минуты', l: 'Короткий адаптивный тест Sellzen определяет ваш уровень по шкале CEFR (A1–C1) и сразу составляет план занятий под вашу цель: IELTS, Multilevel или разговорный английский.', s: [['До 20 вопросов', 'Вопросы подстраиваются: блоки A1 → C1, переход дальше после 3 правильных из 4.'], ['≈ 3 минуты', 'Без таймера и без регистрации — результат сразу.'], ['Личный план', 'Уровень, цель по IELTS и ежедневный план уроков, игр и пробных тестов.']], faq: [{ q: 'Это официальный тест?', a: 'Нет. Это бесплатный ориентировочный тест Sellzen; он не заменяет официальные экзамены IELTS или Multilevel.' }, { q: 'Нужна регистрация?', a: 'Нет, тест проходится без регистрации. Чтобы сохранить план и прогресс, можно войти через Telegram.' }], d: 'Бесплатный тест на уровень английского: до 20 вопросов, около 3 минут, уровень от A1 до C1 по CEFR и личный план подготовки. Без регистрации.' }
    : { h: 'Ingliz tili darajasini aniqlash testi — bepul, 3 daqiqa', l: 'Sellzen’ning qisqa moslashuvchan testi CEFR shkalasi bo‘yicha darajangizni (A1–C1) aniqlaydi va darhol maqsadingizga — IELTS, Multilevel yoki so‘zlashuv ingliz tiliga — mos reja tuzadi.', s: [['20 tagacha savol', 'Savollar moslashadi: A1 → C1 bloklari, 4 tadan 3 tasiga to‘g‘ri javob bersangiz keyingisiga o‘tasiz.'], ['≈ 3 daqiqa', 'Taymersiz va ro‘yxatdan o‘tishsiz — natija darhol.'], ['Shaxsiy reja', 'Daraja, IELTS maqsadi va kunlik dars, o‘yin va mock testlar rejasi.']], faq: [{ q: 'Bu rasmiy testmi?', a: 'Yo‘q. Bu Sellzen’ning bepul, taxminiy testi; rasmiy IELTS yoki Multilevel imtihonlari o‘rnini bosmaydi.' }, { q: 'Ro‘yxatdan o‘tish kerakmi?', a: 'Yo‘q, testni ro‘yxatdan o‘tmasdan topshirasiz. Reja va progressni saqlash uchun Telegram orqali kirishingiz mumkin.' }], d: 'Bepul ingliz tili daraja testi: 20 tagacha savol, taxminan 3 daqiqa, CEFR bo‘yicha A1 dan C1 gacha natija va shaxsiy reja. Ro‘yxatdan o‘tishsiz.' };
  const body = `<h1>${t.h}</h1>
<p class="lead">${t.l}</p>
<p><a class="btn" href="/#/placement">${UI[lang].ctaB}</a></p>
<div class="grid">${t.s.map(([a, b]) => `<section class="card"><h2 style="margin-top:0">${a}</h2><p class="muted" style="margin:0">${b}</p></section>`).join('')}</div>
<h2>FAQ</h2>${t.faq.map((f) => `<details class="card"><summary><b>${esc(f.q)}</b></summary><p>${esc(f.a)}</p></details>`).join('')}`;
  return layout({ slug: ru ? 'test-urovnya-angliyskogo' : 'ingliz-tili-darajasini-aniqlash', title: t.h, description: t.d, body, lang, kind: 'page', faq: t.faq });
}

function part2ListPage(lang: Lang = 'uz'): string {
  const ru = lang === 'ru';
  const n = part2Cards.length;
  const body = `<h1>${ru ? `Темы IELTS Speaking Part 2 (${ruN(n, 'карточка', 'карточки', 'карточек')})` : `IELTS Speaking Part 2 mavzulari (${n} ta kartochka)`}</h1>
<p class="lead">${ru ? 'На каждую карточку — 1 минута подготовки и 1–2 минуты речи. Под ней — вопросы Part 3 по этой теме. Это собственные учебные карточки Sellzen (не официальные вопросы IELTS).' : 'Har bir kartochka uchun 1 daqiqa tayyorgarlik va 1–2 daqiqa nutq. Ostida shu mavzu bo‘yicha Part 3 savollari. Bular Sellzen’ning o‘z mashq kartochkalari (rasmiy IELTS savollari emas).'}</p>
<p><a class="btn alt" href="${ru ? pathOf('ru', 'generator-tem-speaking-writing') : '/vositalar/speaking-writing-mavzular'}">${ru ? 'Случайная карточка + таймер' : 'Tasodifiy kartochka + taymer'}</a></p>
${part2Cards.map((c, i) => `<section class="card"><h2 style="margin-top:0">${i + 1}. ${esc(c.title)}</h2><ul>${c.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><details><summary>${ru ? 'Вопросы Part 3' : 'Part 3 savollari'}</summary><ol>${c.part3.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></details></section>`).join('\n')}`;
  return ru
    ? layout({ slug: 'ielts-speaking-part-2-temy', title: `Темы IELTS Speaking Part 2: ${ruN(n, 'карточка', 'карточки', 'карточек')} и вопросы Part 3`, description: `${ruN(n, 'учебная карточка', 'учебные карточки', 'учебных карточек')} для IELTS Speaking Part 2 и вопросы Part 3 к каждой. Пояснения на русском, бесплатно.`, body, kind: 'page', lang })
    : layout({ slug: 'ielts-speaking-part-2-mavzulari', title: `IELTS Speaking Part 2 mavzulari: ${n} ta kartochka va Part 3 savollari`, description: `IELTS Speaking Part 2 uchun ${n} ta mashq kartochkasi va har biriga Part 3 savollari. O‘zbek tilida tushuntirish, bepul.`, body, kind: 'page' });
}

const W2_TYPE_RU: Record<string, string> = { agree: 'Agree / disagree (ваше мнение)', discuss: 'Discuss both views (две точки зрения)', advdis: 'Advantages / disadvantages (плюсы и минусы)', evaluate: 'Positive or negative development (оценка)', cause: 'Causes and effects (причины и следствия)', problem: 'Problem / solution (проблема и решение)', two: 'Two-part question (два вопроса)' };
const W2_TYPE: Record<string, string> = { agree: 'Agree / disagree (fikringiz)', discuss: 'Discuss both views (ikki fikr)', advdis: 'Advantages / disadvantages', evaluate: 'Positive or negative development (baholash)', cause: 'Causes and effects (sabab va oqibat)', problem: 'Problem / solution (muammo va yechim)', two: 'Two-part question (ikki savol)' };
function task2ListPage(lang: Lang = 'uz'): string {
  const ru = lang === 'ru';
  const w2 = writingPrompts.filter((w) => w.task === 2) as { prompt: string; type?: string }[];
  const groups = new Map<string, string[]>();
  for (const w of w2) { const k = w.type ?? 'other'; groups.set(k, [...(groups.get(k) ?? []), w.prompt]); }
  const body = `<h1>${ru ? `Вопросы IELTS Writing Task 2 (${w2.length})` : `IELTS Writing Task 2 savollari (${w2.length} ta)`}</h1>
<p class="lead">${ru ? 'Вопросы Task 2, сгруппированные по типу эссе: не менее 250 слов, 40 минут. Это собственные учебные вопросы Sellzen (не официальные вопросы IELTS). Напишите эссе в Sellzen и получите оценку AI по 4 критериям.' : 'Insho turi bo‘yicha guruhlangan Task 2 savollari: kamida 250 so‘z, 40 daqiqa. Bular Sellzen’ning o‘z mashq savollari (rasmiy IELTS savollari emas). Inshoingizni Sellzen’da yozib, 4 mezon bo‘yicha AI bahosini olishingiz mumkin.'}</p>
${[...groups].map(([k, list]) => `<section class="card"><h2 style="margin-top:0">${esc((ru ? W2_TYPE_RU : W2_TYPE)[k] ?? k)} — ${ru ? list.length : `${list.length} ta`}</h2><ol>${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></section>`).join('\n')}`;
  if (ru) return layout({ slug: 'ielts-writing-task-2-voprosy', title: `Вопросы IELTS Writing Task 2: ${ruN(w2.length, 'тема', 'темы', 'тем')} по типам эссе`, description: `${ruN(w2.length, 'учебный вопрос', 'учебных вопроса', 'учебных вопросов')} для IELTS Writing Task 2: agree/disagree, discuss, advantages/disadvantages, problem/solution. Бесплатно, на русском.`, body, kind: 'page', lang });
  return layout({ slug: 'ielts-writing-task-2-savollari', title: `IELTS Writing Task 2 savollari: ${w2.length} ta mavzu insho turlari bo‘yicha`, description: `IELTS Writing Task 2 uchun ${w2.length} ta mashq savoli: agree/disagree, discuss, advantages/disadvantages, problem/solution. Bepul, o‘zbek tilida.`, body, kind: 'page' });
}


// ---- Huquqiy sahifalar: Maxfiylik siyosati va Foydalanish shartlari (reklama platformalari va foydalanuvchi uchun ochiq havola kerak) ----
interface Sec { h: string; p?: string[]; ul?: string[] }
const LEGAL_DATE = { uz: '2026-yil 4-dekabr', ru: '4 декабря 2026 г.' };
// Maxfiylik siyosati 22-dekabrda yangilangan (server joylashuvi va zaxira haqidagi qator haqiqatga moslandi); shartlar — 4-dekabr
const PRIVACY_DATE = { uz: '2026-yil 22-dekabr', ru: '22 декабря 2026 г.' };
const secHtml = (secs: Sec[]) => secs.map((x) => `<section class="card"><h2 style="margin-top:0">${esc(x.h)}</h2>${(x.p ?? []).map((t) => `<p>${esc(t)}</p>`).join('')}${x.ul ? `<ul>${x.ul.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</section>`).join('\n');
const LEGAL: Record<'privacy' | 'terms', Record<'uz' | 'ru', { title: string; desc: string; lead: string; secs: Sec[] }>> = {
  privacy: {
    uz: {
      title: 'Maxfiylik siyosati',
      desc: 'Sellzen qanday ma’lumotlarni yig‘adi, nima uchun foydalanadi, kimlarga uzatadi va ularni qanday o‘chirish yoki o‘zgartirish mumkin.',
      lead: 'Bu sahifada Sellzen (sellzen.uz va Telegram: @Sellzenbot) ma’lumotlaringiz bilan qanday ishlashini oddiy tilda tushuntiramiz.',
      secs: [
        { h: '1. Qaysi ma’lumotlarni yig‘amiz', ul: [
          'Hisob: laqab; telefon raqami (telefon va parol bilan kirsangiz yoki Telegram orqali ulashsangiz); Telegram identifikatori va ismi (Telegram orqali kirsangiz). Parolingiz saqlanmaydi — faqat qaytarib bo‘lmaydigan xesh (scrypt) saqlanadi.',
          'O‘quv ma’lumotlari: daraja testi, dars, mashq va mock test natijalari; XP va seriya; xatolaringiz; Writing va Speaking uchun yozgan yoki aytgan matnlaringiz va ularning baholari; maqsad va o‘quv rejangiz.',
          'Ovozli ustoz: suhbat paytida mikrofon ovozi nutqni tanish va javob berish uchun xizmat ko‘rsatuvchilarga real vaqtda uzatiladi. Ovoz yozuvini serverimizda saqlamaymiz. Speaking imtihoni: har bir javobingizning ovozi nutqni tanish uchun ovoz xizmatiga, imtihon oxirida esa talaffuzni baholash uchun sun’iy intellekt xizmatiga (Google) uzatiladi; ovoz yozuvi serverimizda saqlanmaydi, qurilmangizda ham baholashdan keyin o‘chadi. Ustoz sizni eslab qolishi uchun suhbatdan muhim faktlar (maqsad, qiziqish, qiyinchilik) qisqa matn ko‘rinishida saqlanadi.',
          'To‘lov: tarif, muddat, summa va to‘lov holati. Karta ma’lumotlaringiz bizga ko‘rinmaydi: to‘lov Hamyon xizmati orqali kartadan kartaga o‘tkazma sifatida amalga oshadi.',
          'Aloqa: telefon raqamingizni faqat «men bilan bog‘laning» rozilik belgisini qo‘ysangiz, maslahat berish uchun ishlatamiz.',
          'Texnik ma’lumotlar: qurilma va brauzer turi, IP manzil, xatolar jurnali, ilova ichidagi harakatlar (qaysi sahifa ochildi, dars tugadimi) — xizmatni ishonchli saqlash va yaxshilash uchun. Hozircha uchinchi tomon reklama piksellarini ishlatmaymiz; ishlatsak, bu sahifani yangilaymiz.',
          'Qurilmangizda saqlanadigan ma’lumotlar (brauzer xotirasi): til, daraja va progress nusxasi.',
        ] },
        { h: '2. Nima uchun foydalanamiz', ul: [
          'Xizmatni ko‘rsatish: darslar, reja, AI ustoz, baholash.',
          'Progressni qurilmalaringiz o‘rtasida sinxronlash.',
          'To‘lovni tasdiqlash va obunani ochish.',
          'Xavfsizlik va suiiste’molning oldini olish.',
          'Mahsulotni yaxshilash (umumiy statistika).',
          'Rozilik bergan bo‘lsangiz — siz bilan bog‘lanish.',
        ] },
        { h: '3. Kimlarga uzatiladi', p: ['Xizmat ishlashi uchun quyidagi ishonchli xizmatlardan foydalanamiz. Ma’lumotlaringizni sotmaymiz va reklama uchun uzatmaymiz.'], ul: [
          'Sun’iy intellekt va ovoz xizmatlari provayderlari — AI ustoz, baholash, nutqni tanish va ovoz sintezi uchun matn va ovoz.',
          'Telegram — kirish va xabarlar.',
          'Hamyon — to‘lovni qabul qilish.',
          'Railway — hosting (serverlar Singapurda joylashgan), ma’lumotlarning zaxira nusxasi har kuni olinadi.',
          'Qonun talab qilgan hollarda vakolatli organlarga.',
        ] },
        { h: '4. Saqlash muddati', p: ['Ma’lumotlar hisobingiz mavjud bo‘lguncha saqlanadi. Hisobni o‘chirsangiz, shaxsiy ma’lumotlaringiz (progress, natijalar, xotira, telefon, sessiyalar) o‘chiriladi; qonun talab qiladigan hisob-kitob yozuvlari (to‘lovlar) anonim holda kerakli muddatga saqlanib qolishi mumkin.'] },
        { h: '5. Huquqlaringiz', p: ['O‘z ma’lumotlaringizning nusxasini olish, tuzatish yoki o‘chirishni so‘rash, rozilikni qaytarib olish huquqingiz bor. Hisobingizni ilovada «Profil → Hisobni o‘chirish» orqali o‘zingiz o‘chirishingiz mumkin. Boshqa so‘rovlar uchun Telegram’da @Sellzenbot ga yozing — so‘rovni ko‘rib chiqamiz va javob beramiz.'] },
        { h: '6. Bolalar', p: ['14 yoshdan kichik bolalar xizmatdan faqat ota-onasi yoki vasiysining roziligi bilan foydalanishi mumkin.'] },
        { h: '7. Xavfsizlik', p: ['Aloqa HTTPS bilan himoyalangan, parollar xesh ko‘rinishida saqlanadi, kirish urinishlari cheklanadi, zaxira nusxalar olinadi. Shunga qaramay, hech bir tizim mutlaq xavfsizlikni kafolatlay olmaydi.'] },
        { h: '8. Boshqa mamlakatlarda qayta ishlash', p: ['Yuqoridagi xizmatlar O‘zbekiston tashqarisida joylashgan bo‘lishi mumkin. Sellzen’dan foydalanib, ma’lumotlaringiz shu xizmatlarda qayta ishlanishiga rozilik bildirasiz.'] },
        { h: '9. O‘zgarishlar va aloqa', p: ['Siyosat o‘zgarsa, shu sahifada yangilaymiz. Savollar uchun: Telegram @Sellzenbot yoki kanal @Sellzen_AI.'] },
      ],
    },
    ru: {
      title: 'Политика конфиденциальности',
      desc: 'Какие данные собирает Sellzen, зачем использует, кому передаёт и как их можно удалить или изменить.',
      lead: 'На этой странице простым языком объясняем, как Sellzen (sellzen.uz и Telegram: @Sellzenbot) работает с вашими данными.',
      secs: [
        { h: '1. Какие данные мы собираем', ul: [
          'Аккаунт: никнейм; номер телефона (если входите по телефону и паролю или делитесь им через Telegram); идентификатор и имя в Telegram (если входите через Telegram). Пароль не хранится — хранится только необратимый хеш (scrypt).',
          'Учебные данные: результаты теста уровня, уроков, упражнений и мок-тестов; XP и серия; ваши ошибки; тексты, которые вы пишете или говорите для Writing и Speaking, и их оценки; цель и учебный план.',
          'Голосовой наставник: во время разговора звук микрофона передаётся сервисам-исполнителям в реальном времени для распознавания речи и ответа. Аудиозапись на нашем сервере не сохраняется. Экзамен Speaking: звук каждого вашего ответа передаётся сервису распознавания речи, а по окончании экзамена — сервису искусственного интеллекта (Google) для оценки произношения; аудиозапись на нашем сервере не сохраняется и стирается на устройстве после оценки. Чтобы наставник вас помнил, важные факты из беседы (цель, интересы, трудности) сохраняются в виде короткого текста.',
          'Оплата: тариф, срок, сумма и статус платежа. Данные вашей карты нам не видны: оплата проходит через сервис Hamyon как перевод с карты на карту.',
          'Связь: номер телефона используется для консультации только если вы поставили отметку согласия «свяжитесь со мной».',
          'Технические данные: тип устройства и браузера, IP-адрес, журнал ошибок, действия в приложении (какая страница открыта, завершён ли урок) — чтобы поддерживать и улучшать сервис. Сторонние рекламные пиксели пока не используются; если начнём, обновим эту страницу.',
          'Данные на вашем устройстве (память браузера): язык, уровень и копия прогресса.',
        ] },
        { h: '2. Зачем мы их используем', ul: [
          'Предоставление сервиса: уроки, план, AI-наставник, оценивание.',
          'Синхронизация прогресса между вашими устройствами.',
          'Подтверждение оплаты и открытие подписки.',
          'Безопасность и предотвращение злоупотреблений.',
          'Улучшение продукта (общая статистика).',
          'Связь с вами — если вы дали согласие.',
        ] },
        { h: '3. Кому передаются данные', p: ['Для работы сервиса мы используем следующие сервисы. Мы не продаём ваши данные и не передаём их для рекламы.'], ul: [
          'Провайдеры сервисов искусственного интеллекта и голоса — текст и голос для AI-наставника, оценивания, распознавания речи и синтеза голоса.',
          'Telegram — вход и сообщения.',
          'Hamyon — приём платежей.',
          'Railway — хостинг (серверы в Сингапуре), резервная копия данных создаётся ежедневно.',
          'Уполномоченные органы — в случаях, предусмотренных законом.',
        ] },
        { h: '4. Срок хранения', p: ['Данные хранятся, пока существует ваш аккаунт. Если вы удалите аккаунт, личные данные (прогресс, результаты, память наставника, телефон, сессии) будут удалены; учётные записи, которые обязаны храниться по закону (платежи), могут сохраняться в обезличенном виде необходимый срок.'] },
        { h: '5. Ваши права', p: ['Вы вправе получить копию своих данных, попросить исправить или удалить их, отозвать согласие. Аккаунт можно удалить самостоятельно в приложении: «Профиль → Удалить аккаунт». По другим вопросам напишите в Telegram @Sellzenbot — мы рассмотрим запрос и ответим.'] },
        { h: '6. Дети', p: ['Дети младше 14 лет могут пользоваться сервисом только с согласия родителей или опекунов.'] },
        { h: '7. Безопасность', p: ['Соединение защищено HTTPS, пароли хранятся в виде хеша, попытки входа ограничиваются, создаются резервные копии. Тем не менее ни одна система не гарантирует абсолютной безопасности.'] },
        { h: '8. Обработка в других странах', p: ['Перечисленные сервисы могут находиться за пределами Узбекистана. Пользуясь Sellzen, вы соглашаетесь на обработку данных в этих сервисах.'] },
        { h: '9. Изменения и контакты', p: ['Если политика изменится, мы обновим эту страницу. Вопросы: Telegram @Sellzenbot или канал @Sellzen_AI.'] },
      ],
    },
  },
  terms: {
    uz: {
      title: 'Foydalanish shartlari',
      desc: 'Sellzen’dan foydalanish qoidalari: hisob, bepul va pullik tariflar, to‘lov tartibi, AI ustoz va natijalar haqida muhim shartlar.',
      lead: 'Sellzen’dan foydalanishni boshlab, quyidagi shartlarga rozilik bildirasiz.',
      secs: [
        { h: '1. Xizmat haqida', p: ['Sellzen — ingliz tili (A1–C2), IELTS, CEFR/Multilevel va SAT tayyorgarligi hamda chet tillari kurslari uchun onlayn platforma: darslar, mashqlar, mock testlar va Sellzen ovozli ustoz.'] },
        { h: '2. Hisob', ul: ['Hisob laqab, telefon raqami va parol yoki Telegram orqali ochiladi; ma’lumotlar to‘g‘ri bo‘lishi kerak.', 'Hisobingizni boshqalarga bermang va parolni sir saqlang.', '14 yoshdan kichiklar faqat ota-ona yoki vasiy roziligi bilan foydalanadi.'] },
        { h: '3. Bepul va pullik tariflar', ul: [
          'Bepul tarifda kunlik va haftalik limitlar bor; joriy qiymatlar «Tariflar» sahifasida ko‘rsatilgan.',
          'Pullik tariflar: Starter, Premium va VIP (muddatlar 30, 90 va 365 kun), shuningdek 1 yoki 7 kunlik pass; narxlar so‘mda «Tariflar» sahifasida.',
          'To‘lov bir martalik va avtomatik yangilanmaydi. Muddat tugagach pullik imkoniyatlar yopiladi, bepul tarif va saqlangan progress qoladi.',
        ] },
        { h: '4. To‘lov tartibi', ul: [
          'To‘lov Hamyon orqali kartadan kartaga o‘tkazma bilan amalga oshadi: ilovada ko‘rsatilgan aniq summani ko‘rsatilgan kartaga o‘tkazing (band summa bo‘lsa, summa 1–2 so‘mga farq qilishi mumkin).',
          'To‘lov tasdiqlangach obuna avtomatik ochiladi. Muammo bo‘lsa, Telegram’da @Sellzenbot ga yozing.',
          'To‘lovni qaytarish so‘rovlari alohida ko‘rib chiqiladi va qonunchilikka muvofiq hal qilinadi.',
        ] },
        { h: '5. Natijalar kafolatlanmaydi', p: ['Sellzen o‘qishga yordam beradi, lekin aniq imtihon ballini kafolatlamaydi. Ilovadagi ball va daraja baholari taxminiy. IELTS, CEFR, Cambridge, SAT va Multilevel nomlari tegishli tashkilotlarga tegishli; Sellzen ular bilan bog‘liq emas va ularning rasmiy mahsuloti emas.'] },
        { h: '6. AI ustoz', p: ['AI ustoz va baholash xato qilishi mumkin; ularni tavsiya sifatida qabul qiling. AI ga parol, karta raqami kabi maxfiy ma’lumotlarni yozmang.'] },
        { h: '7. Foydalanish qoidalari', p: ['Quyidagilar taqiqlanadi: qonunga zid harakatlar, boshqalarni haqorat qilish, tizimga hujum qilish yoki avtomatik skriptlar bilan yuklama berish, kontentni ommaviy nusxalash yoki qayta sotish. Qoida buzilsa, hisob cheklanishi mumkin.'] },
        { h: '8. Intellektual mulk', p: ['Darslar, mashqlar, testlar va dizayn Sellzen’ga tegishli. Ularni shaxsiy o‘qish uchun ishlatish mumkin.'] },
        { h: '9. Mas’uliyat', p: ['Xizmat «mavjud holda» taqdim etiladi; texnik uzilishlar bo‘lishi mumkin. Qonunchilik ruxsat bergan doirada Sellzen bilvosita zararlar uchun javobgar emas.'] },
        { h: '10. O‘zgarishlar va aloqa', p: ['Shartlar o‘zgarsa, shu sahifada yangilaymiz. Maxfiylik masalalari uchun «Maxfiylik siyosati» sahifasiga qarang. Savollar: Telegram @Sellzenbot yoki kanal @Sellzen_AI.'] },
      ],
    },
    ru: {
      title: 'Условия использования',
      desc: 'Правила использования Sellzen: аккаунт, бесплатные и платные тарифы, порядок оплаты, AI-наставник и важные условия о результатах.',
      lead: 'Начиная пользоваться Sellzen, вы соглашаетесь со следующими условиями.',
      secs: [
        { h: '1. О сервисе', p: ['Sellzen — онлайн-платформа для изучения английского (A1–C2), подготовки к IELTS, CEFR/Multilevel и SAT, а также курсов иностранных языков: уроки, упражнения, мок-тесты и AI-наставник Sellzen.'] },
        { h: '2. Аккаунт', ul: ['Аккаунт создаётся через никнейм, номер телефона и пароль или через Telegram; данные должны быть верными.', 'Не передавайте аккаунт другим и храните пароль в тайне.', 'Дети младше 14 лет пользуются сервисом только с согласия родителей или опекунов.'] },
        { h: '3. Бесплатные и платные тарифы', ul: [
          'В бесплатном тарифе действуют дневные и недельные лимиты; текущие значения указаны на странице «Тарифы».',
          'Платные тарифы: Starter, Premium и VIP (сроки 30, 90 и 365 дней), а также пропуск на 1 или 7 дней; цены в сумах — на странице «Тарифы».',
          'Оплата разовая и не продлевается автоматически. По окончании срока платные возможности закрываются, бесплатный тариф и сохранённый прогресс остаются.',
        ] },
        { h: '4. Порядок оплаты', ul: [
          'Оплата проходит через Hamyon переводом с карты на карту: переведите точную сумму, указанную в приложении, на указанную карту (если сумма занята, она может отличаться на 1–2 сума).',
          'После подтверждения платежа подписка открывается автоматически. При проблемах напишите в Telegram @Sellzenbot.',
          'Запросы на возврат платежа рассматриваются отдельно и решаются в соответствии с законодательством.',
        ] },
        { h: '5. Результаты не гарантируются', p: ['Sellzen помогает учиться, но не гарантирует конкретный балл на экзамене. Оценки баллов и уровня в приложении приблизительные. Названия IELTS, CEFR, Cambridge, SAT и Multilevel принадлежат соответствующим организациям; Sellzen не связан с ними и не является их официальным продуктом.'] },
        { h: '6. AI-наставник', p: ['AI-наставник и оценивание могут ошибаться; воспринимайте их как рекомендации. Не пишите в AI пароли, номера карт и другие конфиденциальные данные.'] },
        { h: '7. Правила использования', p: ['Запрещено: противозаконные действия, оскорбления, атаки на систему или создание нагрузки автоматическими скриптами, массовое копирование или перепродажа контента. При нарушении аккаунт может быть ограничен.'] },
        { h: '8. Интеллектуальная собственность', p: ['Уроки, упражнения, тесты и дизайн принадлежат Sellzen. Их можно использовать для личного обучения.'] },
        { h: '9. Ответственность', p: ['Сервис предоставляется «как есть»; возможны технические перерывы. В пределах, разрешённых законом, Sellzen не отвечает за косвенные убытки.'] },
        { h: '10. Изменения и контакты', p: ['Если условия изменятся, мы обновим эту страницу. По вопросам конфиденциальности см. «Политику конфиденциальности». Вопросы: Telegram @Sellzenbot или канал @Sellzen_AI.'] },
      ],
    },
  },
};
export const LEGAL_PATHS = {
  privacy: { uz: '/maxfiylik', ru: '/ru/konfidentsialnost', en: '/en/privacy', kk: '/kk/qupiyalyq', ky: '/ky/kupuyaluuluk', tg: '/tg/mahfiyat' },
  terms: { uz: '/shartlar', ru: '/ru/usloviya', en: '/en/terms', kk: '/kk/sharttar', ky: '/ky/sharttar', tg: '/tg/shartho' },
} as const;
function legalPage(kind: 'privacy' | 'terms', lang: Lang): string {
  const c = lang === 'uz' || lang === 'ru' ? LEGAL[kind][lang] : (kind === 'privacy' ? PRIVACY_X : TERMS_X)[lang];
  const updated = lang === 'uz' ? 'Oxirgi yangilanish' : lang === 'ru' ? 'Последнее обновление' : LEGAL_UPDATED_X[lang];
  const date = kind === 'privacy' ? (lang === 'uz' || lang === 'ru' ? PRIVACY_DATE[lang] : PRIVACY_DATE_X[lang]) : lang === 'uz' || lang === 'ru' ? LEGAL_DATE[lang] : LEGAL_DATE_X[lang];
  const body = `<h1>${esc(c.title)}</h1><p class="lead">${esc(c.lead)}</p><p class="muted">${updated}: ${date}</p>\n${secHtml(c.secs)}`;
  return layout({ slug: '', title: c.title, description: c.desc, body, lang, kind: 'page', langPaths: LEGAL_PATHS[kind] });
}

export function generate(): Record<string, string> {
  const files: Record<string, string> = {
    'vositalar/index.html': indexPage('uz'),
    'vositalar/ingliz-tili-darajasini-aniqlash.html': placementLanding('uz'),
    'vositalar/ielts-band-kalkulyator.html': bandPage(),
    'vositalar/multilevel-ball-hisoblash.html': multilevelPage('uz'),
    'vositalar/cefr-darajalari.html': cefrLevelsPage('uz'),
    'vositalar/ielts-cefr-multilevel.html': cefrPage(),
    'vositalar/ielts-speaking-part-2-mavzulari.html': part2ListPage(),
    'vositalar/ielts-writing-task-2-savollari.html': task2ListPage(),
    'vositalar/speaking-writing-mavzular.html': topicsPage(),
    'ru/vositalar/index.html': indexPage('ru'),
    'ru/vositalar/test-urovnya-angliyskogo.html': placementLanding('ru'),
    'ru/vositalar/multilevel-bally.html': multilevelPage('ru'),
    'ru/vositalar/urovni-cefr.html': cefrLevelsPage('ru'),
    'ru/vositalar/kalkulyator-ballov-ielts.html': bandPage('ru'),
    'ru/vositalar/ielts-cefr-multilevel-sootvetstvie.html': cefrPage('ru'),
    'ru/vositalar/ielts-speaking-part-2-temy.html': part2ListPage('ru'),
    'ru/vositalar/ielts-writing-task-2-voprosy.html': task2ListPage('ru'),
    'ru/vositalar/generator-tem-speaking-writing.html': topicsPage('ru'),
    'maxfiylik.html': legalPage('privacy', 'uz'),
    'shartlar.html': legalPage('terms', 'uz'),
    'ru/konfidentsialnost.html': legalPage('privacy', 'ru'),
    'ru/usloviya.html': legalPage('terms', 'ru'),
    ...Object.fromEntries((['en', 'kk', 'ky', 'tg'] as const).flatMap((l) => [[`${LEGAL_PATHS.privacy[l].slice(1)}.html`, legalPage('privacy', l)], [`${LEGAL_PATHS.terms[l].slice(1)}.html`, legalPage('terms', l)]])),
    ...articleFiles(),
    'robots.txt': `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /r/\nSitemap: ${SITE}/sitemap.xml\n`,
  };
  // lastmod — qidiruv tizimlari yangilangan sahifalarni tezroq qayta o'qishi uchun (kontent o'zgarganda yangilang)
  const LASTMOD = '2026-12-01';
  // Har sahifaning o'z sanasi: hujjatlar 4-dekabrda, shu sahifalar 20-dekabrda o'zgargan (hammasiga bitta sana qo'yilmasin)
  const LEGAL_ISO = '2026-12-04';
  const CHANGED: Record<string, string> = { '/ru/vositalar/multilevel-bally': '2026-12-20', '/vositalar/multilevel-ball-hisoblash': '2026-12-20', '/vositalar/ielts-cefr-multilevel': '2026-12-20', ...Object.fromEntries(RU_NEW.map((p) => [pathOf('ru', p.slug), '2026-12-20'])), '/ru/vositalar/': '2026-12-20' };
  const legalUrls = new Set<string>(Object.values(LEGAL_PATHS).flatMap((v) => Object.values(v)));
  const privacyUrls = new Set<string>(Object.values(LEGAL_PATHS.privacy));
  const modOf = (u: string) => CHANGED[u] ?? (privacyUrls.has(u) ? '2026-12-22' : legalUrls.has(u) ? LEGAL_ISO : LASTMOD);
  const urls = ['/', '/vositalar/', ...PAGES.map((p) => pathOf('uz', p.slug)), '/ru/vositalar/', ...RU_PAGES.map((p) => pathOf('ru', p.slug)), ...Object.values(LEGAL_PATHS).flatMap((v) => Object.values(v)), ...articleUrls()];
  files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${modOf(u)}</lastmod>${u === '/' ? '<changefreq>weekly</changefreq><priority>1.0</priority>' : ''}</url>`).join('\n')}\n</urlset>\n`;
  for (const [p, h] of Object.entries(files)) { const l = PAGE_LANGS.find((x) => p.startsWith(`${x}/`)); if (l && p.endsWith('.html')) files[p] = withAppLang(h, l); }
  return files;
}

if (process.argv[1]?.endsWith('gen.ts')) {
  for (const [path, content] of Object.entries(generate())) { mkdirSync(join(ROOT, path, '..'), { recursive: true }); writeFileSync(join(ROOT, path), content); }
  console.log('SEO sahifalari yozildi:', Object.keys(generate()).join(', '));
}
