// SEO maqolalar (qidiruvdan kirish uchun): 6 tilda, bir xil slug'lar. Natija: public/<til-yo'li>/<slug>.html va indeks sahifalari.
// Kontent: scripts/seo/articles/<til>.ts. Faqat ochiq (hisobsiz) sahifalar; ilovada ko'rsatilishi shart emas.
import { ALL_SLUGS as SLUGS, type ArticleBody, type Lang6, type Slug } from './articles/types';
import { UZ } from './articles/uz';
import { RU } from './articles/ru';
import { EN } from './articles/en';
import { KK } from './articles/kk';
import { KY } from './articles/ky';
import { TG } from './articles/tg';
import { MORE_UZ } from './articles/more-uz';
import { MORE_RU } from './articles/more-ru';
import { MORE_EN } from './articles/more-en';
import { MORE_KK } from './articles/more-kk';
import { MORE_KY } from './articles/more-ky';
import { MORE_TG } from './articles/more-tg';
import { LANGS_UZ } from './articles/langs-uz';
import { LANGS_RU } from './articles/langs-ru';
import { LANGS_EN } from './articles/langs-en';
import { LANGS_KK } from './articles/langs-kk';
import { LANGS_KY } from './articles/langs-ky';
import { LANGS_TG } from './articles/langs-tg';

export const SITE = 'https://sellzen.uz';
export const ARTICLE_DATE = '2026-12-01';
export const LANGS: Lang6[] = ['uz', 'ru', 'en', 'kk', 'ky', 'tg'];
const SETS: Record<Lang6, Record<string, ArticleBody>> = { uz: { ...UZ, ...MORE_UZ, ...LANGS_UZ }, ru: { ...RU, ...MORE_RU, ...LANGS_RU }, en: { ...EN, ...MORE_EN, ...LANGS_EN }, kk: { ...KK, ...MORE_KK, ...LANGS_KK }, ky: { ...KY, ...MORE_KY, ...LANGS_KY }, tg: { ...TG, ...MORE_TG, ...LANGS_TG } };
/** Til yo'li: uz — /maqolalar, boshqalari — /<til>/<bo'lim>. */
export const ART_DIR: Record<Lang6, string> = { uz: '/maqolalar', ru: '/ru/stati', en: '/en/articles', kk: '/kk/makalalar', ky: '/ky/makalalar', tg: '/tg/maqolaho' };
const NAME: Record<Lang6, string> = { uz: 'O‘zbekcha', ru: 'Русский', en: 'English', kk: 'Қазақша', ky: 'Кыргызча', tg: 'Тоҷикӣ' };
const OG_LOCALE: Record<Lang6, string> = { uz: 'uz_UZ', ru: 'ru_RU', en: 'en_US', kk: 'kk_KZ', ky: 'ky_KG', tg: 'tg_TJ' };

interface Ui { all: string; h1: string; lead: string; app: string; related: string; faq: string; ctaH: string; ctaP: string; ctaB: string; tag: string; home: string; updated: string; footApp: string; footTest: string; footPricing: string; footBot: string; footLegal: [string, string]; langLabel: string }
const UI: Record<Lang6, Ui> = {
  uz: { all: 'Barcha maqolalar', h1: 'Ingliz, koreys, nemis, turk va rus tillari, IELTS, CEFR va SAT bo‘yicha maqolalar', lead: 'Imtihonga tayyorgarlik, grammatika, so‘z boyligi va gapirish bo‘yicha amaliy qo‘llanmalar — o‘zbek tilida.', app: 'Ilovani ochish', related: 'Shuningdek o‘qing', faq: 'Ko‘p so‘raladigan savollar', ctaH: 'Bepul daraja testi bilan boshlang', ctaP: 'Taxminan 3 daqiqada darajangizni aniqlang va shaxsiy reja oling — ro‘yxatdan o‘tmasdan.', ctaB: 'Testni boshlash', tag: 'Ingliz tili, IELTS, CEFR va SAT — AI ustoz bilan.', home: 'Bosh sahifa', updated: 'Yangilangan', footApp: 'Ilova', footTest: 'Daraja testi', footPricing: 'Narxlar', footBot: 'Telegram bot', footLegal: ['Maxfiylik', 'Shartlar'], langLabel: 'Til' },
  ru: { all: 'Все статьи', h1: 'Статьи об английском, корейском, немецком, турецком и русском, IELTS, CEFR и SAT', lead: 'Практические руководства по подготовке к экзаменам, грамматике, словарному запасу и разговору.', app: 'Открыть приложение', related: 'Читайте также', faq: 'Частые вопросы', ctaH: 'Начните с бесплатного теста уровня', ctaP: 'Определите свой уровень примерно за 3 минуты и получите личный план — без регистрации.', ctaB: 'Начать тест', tag: 'Английский, IELTS, CEFR и SAT — с AI-наставником.', home: 'Главная', updated: 'Обновлено', footApp: 'Приложение', footTest: 'Тест уровня', footPricing: 'Цены', footBot: 'Telegram-бот', footLegal: ['Конфиденциальность', 'Условия'], langLabel: 'Язык' },
  en: { all: 'All articles', h1: 'Articles on English, Korean, German, Turkish and Russian, IELTS, CEFR and SAT', lead: 'Practical guides on exam preparation, grammar, vocabulary and speaking.', app: 'Open the app', related: 'Keep reading', faq: 'Frequently asked questions', ctaH: 'Start with the free level test', ctaP: 'Find your level in about 3 minutes and get a personal plan — no sign-up needed.', ctaB: 'Start the test', tag: 'English, IELTS, CEFR and SAT — with an AI tutor.', home: 'Home', updated: 'Updated', footApp: 'App', footTest: 'Level test', footPricing: 'Pricing', footBot: 'Telegram bot', footLegal: ['Privacy', 'Terms'], langLabel: 'Language' },
  kk: { all: 'Барлық мақалалар', h1: 'Ағылшын, корей, неміс, түрік және орыс тілдері, IELTS, CEFR және SAT туралы мақалалар', lead: 'Емтиханға дайындық, грамматика, сөздік қор және сөйлеу бойынша практикалық нұсқаулар.', app: 'Қосымшаны ашу', related: 'Мыналарды да оқыңыз', faq: 'Жиі қойылатын сұрақтар', ctaH: 'Тегін деңгей тестінен бастаңыз', ctaP: 'Деңгейіңізді шамамен 3 минутта анықтап, жеке жоспар алыңыз — тіркелмей-ақ.', ctaB: 'Тестті бастау', tag: 'Ағылшын тілі, IELTS, CEFR және SAT — AI тәлімгермен.', home: 'Басты бет', updated: 'Жаңартылды', footApp: 'Қосымша', footTest: 'Деңгей тесті', footPricing: 'Бағалар', footBot: 'Telegram бот', footLegal: ['Құпиялылық', 'Шарттар'], langLabel: 'Тіл' },
  ky: { all: 'Бардык макалалар', h1: 'Англис, корей, немис, түрк жана орус тилдери, IELTS, CEFR жана SAT боюнча макалалар', lead: 'Экзаменге даярдык, грамматика, сөз байлыгы жана сүйлөө боюнча практикалык колдонмолор.', app: 'Тиркемени ачуу', related: 'Муну да окуңуз', faq: 'Көп берилүүчү суроолор', ctaH: 'Акысыз деңгээл тестинен баштаңыз', ctaP: 'Деңгээлиңизди болжол менен 3 мүнөттө аныктап, жеке план алыңыз — катталбай эле.', ctaB: 'Тестти баштоо', tag: 'Англис тили, IELTS, CEFR жана SAT — AI мугалим менен.', home: 'Башкы бет', updated: 'Жаңыртылды', footApp: 'Тиркеме', footTest: 'Деңгээл тести', footPricing: 'Баалар', footBot: 'Telegram бот', footLegal: ['Купуялуулук', 'Шарттар'], langLabel: 'Тил' },
  tg: { all: 'Ҳамаи мақолаҳо', h1: 'Мақолаҳо дар бораи забонҳои англисӣ, кореягӣ, олмонӣ, туркӣ ва русӣ, IELTS, CEFR ва SAT', lead: 'Дастурҳои амалӣ оид ба омодагӣ ба имтиҳон, грамматика, захираи луғат ва гуфтугӯ.', app: 'Кушодани барнома', related: 'Инчунин хонед', faq: 'Саволҳои зиёд додашаванда', ctaH: 'Бо санҷиши ройгони сатҳ оғоз кунед', ctaP: 'Сатҳи худро тақрибан дар 3 дақиқа муайян кунед ва нақшаи шахсӣ гиред — бе қайд шудан.', ctaB: 'Оғози санҷиш', tag: 'Забони англисӣ, IELTS, CEFR ва SAT — бо устоди AI.', home: 'Саҳифаи асосӣ', updated: 'Навсозӣ шуд', footApp: 'Барнома', footTest: 'Санҷиши сатҳ', footPricing: 'Нархҳо', footBot: 'Боти Telegram', footLegal: ['Махфият', 'Шартҳо'], langLabel: 'Забон' },
};
/** Ochiq vositalar sahifalari (faqat uz va ru'da mavjud) — maqolalardan ichki havola. */
const TOOL: Record<string, Partial<Record<Lang6, [string, string]>>> = {
  'ielts-band-qanday-hisoblanadi': { uz: ['/vositalar/ielts-band-kalkulyator', 'IELTS band kalkulyatori'] },
  'cefr-darajalari-qaysi-daraja': { uz: ['/vositalar/cefr-darajalari', 'CEFR darajalari jadvali'], ru: ['/ru/vositalar/urovni-cefr', 'Таблица уровней CEFR'] },
  'multilevel-imtihoni': { uz: ['/vositalar/multilevel-ball-hisoblash', 'Multilevel ball hisoblagich'], ru: ['/ru/vositalar/multilevel-bally', 'Калькулятор баллов Multilevel'] },
  'ingliz-tili-darajasini-aniqlash': { uz: ['/vositalar/ingliz-tili-darajasini-aniqlash', 'Bepul daraja testi'], ru: ['/ru/vositalar/test-urovnya-angliyskogo', 'Бесплатный тест уровня'] },
  'ielts-writing-task-2-insho-tuzilishi': { uz: ['/vositalar/ielts-writing-task-2-savollari', 'Writing Task 2 savollari'] },
  'ielts-speaking-uch-qism': { uz: ['/vositalar/ielts-speaking-part-2-mavzulari', 'Speaking Part 2 mavzulari'] },
};


/** Sayt tanlagichidagi bayroqlar (SVG, emoji emas — Windows'da chiqmaydi). */
function flag(lang: Lang6): string {
  const W = 24, H = 16;
  const body: Record<Lang6, string> = {
    uz: `<rect width="${W}" height="${H}" fill="#fff"/><rect width="${W}" height="5.2" fill="#0099B5"/><rect y="10.8" width="${W}" height="5.2" fill="#1EB53A"/><rect y="5.2" width="${W}" height="0.6" fill="#CE1126"/><rect y="10.2" width="${W}" height="0.6" fill="#CE1126"/><circle cx="4" cy="2.6" r="1.6" fill="#fff"/><circle cx="4.7" cy="2.6" r="1.4" fill="#0099B5"/>`,
    ru: `<rect width="${W}" height="${H}" fill="#fff"/><rect y="5.33" width="${W}" height="5.34" fill="#0039A6"/><rect y="10.67" width="${W}" height="5.33" fill="#D52B1E"/>`,
    en: `<rect width="${W}" height="${H}" fill="#012169"/><path d="M0 0L${W} ${H}M${W} 0L0 ${H}" stroke="#fff" stroke-width="3.2"/><path d="M0 0L${W} ${H}M${W} 0L0 ${H}" stroke="#C8102E" stroke-width="1.2"/><path d="M${W / 2} 0V${H}M0 ${H / 2}H${W}" stroke="#fff" stroke-width="5"/><path d="M${W / 2} 0V${H}M0 ${H / 2}H${W}" stroke="#C8102E" stroke-width="2.8"/>`,
    kk: `<rect width="${W}" height="${H}" fill="#00AFCA"/><circle cx="12" cy="7" r="3" fill="#FEC50C"/><path d="M8 11.5q4 2 8 0" stroke="#FEC50C" stroke-width="0.9" fill="none"/><rect x="1.4" y="1.5" width="1" height="13" fill="#FEC50C" opacity="0.85"/>`,
    ky: `<rect width="${W}" height="${H}" fill="#E8112D"/><circle cx="12" cy="8" r="4.2" fill="#FFEF00"/><circle cx="12" cy="8" r="2.4" fill="#E8112D"/><path d="M10.2 8h3.6M12 6.2v3.6" stroke="#FFEF00" stroke-width="0.7"/>`,
    tg: `<rect width="${W}" height="${H}" fill="#fff"/><rect width="${W}" height="4.6" fill="#CC0000"/><rect y="11.4" width="${W}" height="4.6" fill="#006600"/><path d="M10 9.6h4l-.5-1.6-1.5.8-1.5-.8z" fill="#F8C300"/><circle cx="12" cy="6.6" r="0.6" fill="#F8C300"/>`,
  };
  return `<svg class="flag" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><clipPath id="fl-${lang}"><rect width="${W}" height="${H}" rx="3"/></clipPath><g clip-path="url(#fl-${lang})">${body[lang]}</g><rect width="${W}" height="${H}" rx="3" fill="none" stroke="rgba(0,0,0,.18)"/></svg>`;
}

const LOGO_SVG = '<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3A4A66"/><stop offset=".45" stop-color="#9DB0C9"/><stop offset=".6" stop-color="#5B6E8C"/><stop offset="1" stop-color="#26344E"/></linearGradient></defs><path d="M86 38V30.5L50 9.5L14 30.5V46.5L86 53.5V69.5L50 90.5L14 69.5V62" fill="none" stroke="url(#lg)" stroke-width="13" stroke-linejoin="round"/></svg>';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
export const artPath = (lang: Lang6, slug?: string): string => `${ART_DIR[lang]}/${slug ?? ''}`;
const url = (lang: Lang6, slug?: string): string => `${SITE}${artPath(lang, slug)}`;

const CSS = `:root{--bg:#f4f7f8;--card:#fff;--ink:#0B1F3A;--muted:#55627a;--line:#e1e7ec;--acc:#0F766E;--acc2:#2563eb}
@media (prefers-color-scheme:dark){:root{--bg:#0b1422;--card:#132033;--ink:#eef3f8;--muted:#a3b0c2;--line:#22324a;--acc:#2dd4bf;--acc2:#60a5fa}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header,main,footer{max-width:780px;margin:0 auto;padding:0 16px}
header .hr{display:flex;align-items:center;gap:10px}header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:18px;padding-bottom:6px;flex-wrap:wrap}
.logo{display:inline-flex;align-items:center;gap:8px;color:var(--ink);text-decoration:none}.logo svg{width:30px;height:30px}.logo .word{font-weight:800;letter-spacing:.06em;font-size:16px}.logo em{font-style:normal;color:var(--muted)}
.btn{display:inline-block;font:inherit;font-weight:700;padding:11px 18px;border-radius:99px;border:0;background:var(--ink);color:var(--bg);text-decoration:none}.btn.sm{padding:9px 14px;font-size:14px}
details.lang-pick{position:relative}details.lang-pick>summary{list-style:none;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:12px;background:var(--card);border:1px solid var(--line);font-weight:800;font-size:14px;color:var(--ink)}details.lang-pick>summary::-webkit-details-marker{display:none}details.lang-pick>summary::after{content:"";width:6px;height:6px;border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);transform:rotate(45deg);margin:-3px 0 0 2px}
details.lang-pick[open]>summary::after{transform:rotate(-135deg);margin-top:3px}.flag{border-radius:3px;display:block}
.lang-menu{position:absolute;z-index:20;top:calc(100% + 6px);left:0;min-width:150px;list-style:none;margin:0;padding:6px;background:var(--card);border:1px solid var(--line);border-radius:14px;box-shadow:0 12px 30px rgba(0,0,0,.18)}.lang-menu a{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;color:var(--ink);text-decoration:none;font-size:14px}.lang-menu a:hover,.lang-menu a.on{background:var(--bg)}.lang-menu b{font-weight:800}.lang-menu span{color:var(--muted);font-size:13px;margin-left:auto}
.crumbs{font-size:14px;color:var(--muted);margin:16px 0 0}.crumbs a{color:var(--muted)}
h1{font-size:clamp(26px,5vw,38px);line-height:1.18;margin:10px 0 10px}h2{font-size:22px;margin:30px 0 8px;line-height:1.25}
.lead{color:var(--muted);font-size:18px;margin:0 0 14px}.meta{font-size:14px;color:var(--muted)}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;margin:18px 0}
.cta{background:linear-gradient(135deg,var(--acc),var(--acc2));color:#fff;border:0}.cta h2{margin-top:0}.cta p{margin:6px 0 14px}.cta .btn{background:#fff;color:#0B1F3A}
.tool{border-left:4px solid var(--acc)}a{color:var(--acc)}
.list{display:grid;gap:12px}.list a.item{display:block;text-decoration:none;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px}.list a.item b{display:block;font-size:18px;line-height:1.3;margin-bottom:4px}.list a.item span{color:var(--muted);font-size:15px}
details{border-top:1px solid var(--line);padding:10px 0}summary{cursor:pointer;font-weight:650}
footer{margin-top:30px;padding-top:22px;padding-bottom:40px;font-size:14px;color:var(--muted);border-top:1px solid var(--line)}footer a{color:var(--ink);text-decoration:none;margin-right:14px}footer p{margin:10px 0 0}`;

function head(lang: Lang6, o: { title: string; desc: string; canonical: string; alts: Record<string, string>; type: 'article' | 'website'; ld: unknown[] }): string {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)} — Sellzen</title>
<meta name="description" content="${esc(o.desc)}">
<link rel="canonical" href="${o.canonical}">
${Object.entries(o.alts).map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${u}">`).join('\n')}
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.desc)}">
<meta property="og:type" content="${o.type}">
<meta property="og:url" content="${o.canonical}">
<meta property="og:locale" content="${OG_LOCALE[lang]}">
<meta property="og:site_name" content="Sellzen">
<link rel="icon" href="/favicon.svg">
<style>${CSS}</style>
${o.ld.map((x) => `<script type="application/ld+json">${json(x)}</script>`).join('\n')}
</head>`;
}
const altsFor = (slug?: string): Record<string, string> => ({ ...Object.fromEntries(LANGS.map((l) => [l, url(l, slug)])), 'x-default': url('uz', slug) });

/** Maqola tilidagi huquqiy sahifalar (gen.ts LEGAL_PATHS bilan bir xil): ilgari en/kk/ky/tg o'zbekcha sahifaga ketardi. */
const LEGAL_HREF: Record<'privacy' | 'terms', Record<Lang6, string>> = {
  privacy: { uz: '/maxfiylik', ru: '/ru/konfidentsialnost', en: '/en/privacy', kk: '/kk/qupiyalyq', ky: '/ky/kupuyaluuluk', tg: '/tg/mahfiyat' },
  terms: { uz: '/shartlar', ru: '/ru/usloviya', en: '/en/terms', kk: '/kk/sharttar', ky: '/ky/sharttar', tg: '/tg/shartho' },
};
function frame(lang: Lang6, slug: string | undefined, inner: string): string {
  const u = UI[lang];
  const langNav = `<details class="lang-pick"><summary aria-label="${esc(u.langLabel)}: ${NAME[lang]}">${flag(lang)}<b>${lang.toUpperCase()}</b></summary><ul class="lang-menu" aria-label="${esc(u.langLabel)}">${LANGS.map((l) => `<li><a href="${artPath(l, slug)}" hreflang="${l}" lang="${l}" data-l="${l}"${l === lang ? ' class="on" aria-current="true"' : ''}>${flag(l)}<b>${l.toUpperCase()}</b><span>${NAME[l]}</span></a></li>`).join('')}</ul></details>`;
  return `<body>
<header><a class="logo" href="/" aria-label="Sellzen">${LOGO_SVG}<span class="word">SELLZEN<em>.UZ</em></span></a><div class="hr">${langNav}<a class="btn sm" href="/#/">${u.app}</a></div></header>
<main>
${inner}
<section class="card cta"><h2>${u.ctaH}</h2><p>${u.ctaP}</p><a class="btn" href="/#/placement" onclick="try{navigator.sendBeacon('/api/event',new Blob(['{&quot;name&quot;:&quot;seo_cta&quot;}'],{type:'application/json'}))}catch(e){}">${u.ctaB}</a></section>
</main>
<footer><a class="logo" href="/" aria-label="Sellzen">${LOGO_SVG}<span class="word">SELLZEN<em>.UZ</em></span></a><p>${u.tag}</p><p><a href="/#/">${u.footApp}</a><a href="/#/placement">${u.footTest}</a><a href="/#/pricing">${u.footPricing}</a><a href="https://t.me/Sellzenbot" rel="noopener">${u.footBot}</a><a href="${LEGAL_HREF.privacy[lang]}">${u.footLegal[0]}</a><a href="${LEGAL_HREF.terms[lang]}">${u.footLegal[1]}</a></p></footer>
<script>${SCRIPT(lang)}</script>
</body>
</html>
`;
}

/** Tanlangan tilni ilova bilan bir xil kalitda (bandly.lang) saqlaydi: «Testni boshlash» bosilganda ilova shu tilda ochiladi. Qidiruv botlariga ta'sir qilmaydi (qayta yo'naltirish yo'q). */
const SCRIPT = (lang: Lang6): string => `(function(){var K='bandly.lang';try{if(!localStorage.getItem(K))localStorage.setItem(K,'${lang}')}catch(e){}document.querySelectorAll('.lang-menu a').forEach(function(a){a.addEventListener('click',function(){try{localStorage.setItem(K,a.getAttribute('data-l'))}catch(e){}})});document.addEventListener('click',function(e){var d=document.querySelector('details.lang-pick');if(d&&d.open&&!d.contains(e.target))d.open=false});document.addEventListener('keydown',function(e){if(e.key==='Escape'){var d=document.querySelector('details.lang-pick');if(d)d.open=false}})})();`;

function articlePage(lang: Lang6, slug: string): string {
  const u = UI[lang], a = SETS[lang][slug];
  const idx = SLUGS.indexOf(slug);
  const rel = [1, 2, 3].map((k) => SLUGS[(idx + k) % SLUGS.length]!);
  const tool = TOOL[slug]?.[lang];
  const ld = [
    { '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.desc, inLanguage: lang, datePublished: ARTICLE_DATE, dateModified: ARTICLE_DATE, mainEntityOfPage: url(lang, slug), author: { '@type': 'Organization', name: 'Sellzen' }, publisher: { '@type': 'Organization', name: 'Sellzen', url: SITE } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Sellzen', item: `${SITE}/` }, { '@type': 'ListItem', position: 2, name: u.all, item: url(lang) }, { '@type': 'ListItem', position: 3, name: a.title, item: url(lang, slug) }] },
    ...(a.faq.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: a.faq.map(([q, ans]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: ans } })) }] : []),
  ];
  const inner = `<p class="crumbs"><a href="/">${u.home}</a> › <a href="${artPath(lang)}">${u.all}</a></p>
<article>
<h1>${esc(a.title)}</h1>
<p class="meta">${u.updated}: ${ARTICLE_DATE}</p>
<p class="lead">${esc(a.intro)}</p>
${tool ? `<p class="card tool"><a href="${tool[0]}">${esc(tool[1])} →</a></p>` : ''}
${a.secs.map(([h, ...ps]) => `<h2>${esc(h!)}</h2>\n${ps.map((p) => `<p>${esc(p)}</p>`).join('\n')}`).join('\n')}
<h2>${u.faq}</h2>
${a.faq.map(([q, ans]) => `<details><summary>${esc(q)}</summary><p>${esc(ans)}</p></details>`).join('\n')}
</article>
<h2>${u.related}</h2>
<div class="list">${rel.map((s) => `<a class="item" href="${artPath(lang, s)}"><b>${esc(SETS[lang][s].title)}</b><span>${esc(SETS[lang][s].desc)}</span></a>`).join('')}</div>`;
  return head(lang, { title: a.title, desc: a.desc, canonical: url(lang, slug), alts: altsFor(slug), type: 'article', ld }) + '\n' + frame(lang, slug, inner);
}

function indexPage(lang: Lang6): string {
  const u = UI[lang];
  const ld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: u.h1, description: u.lead, url: url(lang), inLanguage: lang, publisher: { '@type': 'Organization', name: 'Sellzen' }, hasPart: SLUGS.map((s) => ({ '@type': 'Article', headline: SETS[lang][s].title, url: url(lang, s) })) }];
  const inner = `<h1>${esc(u.h1)}</h1>
<p class="lead">${esc(u.lead)}</p>
<div class="list">${SLUGS.map((s) => `<a class="item" href="${artPath(lang, s)}"><b>${esc(SETS[lang][s].title)}</b><span>${esc(SETS[lang][s].desc)}</span></a>`).join('')}</div>`;
  return head(lang, { title: u.h1, desc: u.lead, canonical: url(lang), alts: altsFor(), type: 'website', ld }) + '\n' + frame(lang, undefined, inner);
}

/** public/ ichidagi yo'l → HTML. */
export function articleFiles(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const lang of LANGS) {
    const dir = ART_DIR[lang].slice(1);
    out[`${dir}/index.html`] = indexPage(lang);
    for (const s of SLUGS) out[`${dir}/${s}.html`] = articlePage(lang, s);
  }
  return out;
}
/** Sitemap uchun yo'llar. */
export function articleUrls(): string[] { return LANGS.flatMap((l) => [artPath(l), ...SLUGS.map((s) => artPath(l, s))]); }
