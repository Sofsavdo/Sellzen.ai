// SEO maqolalar (public/<til-yo'li>/): ilova interfeysida ko'zga tashlanmaydi; kompyuter footer'ida kichik havola va admin panelda ro'yxat.
// Yo'llar scripts/seo/articles.ts dagi ART_DIR bilan bir xil bo'lishi shart (articles.test.ts tekshiradi).
import type { Lang } from '../i18n';

export const ARTICLES_DIR: Record<Lang, string> = { uz: '/maqolalar/', ru: '/ru/stati/', en: '/en/articles/', kk: '/kk/makalalar/', ky: '/ky/makalalar/', tg: '/tg/maqolaho/' };
export const articlesHref = (lang: Lang): string => ARTICLES_DIR[lang] ?? ARTICLES_DIR.uz;

/** Huquqiy sahifalar har 6 tilda (scripts/seo/gen.ts → LEGAL_PATHS bilan bir xil). */
export const LEGAL_HREF: Record<'privacy' | 'terms', Record<Lang, string>> = {
  privacy: { uz: '/maxfiylik', ru: '/ru/konfidentsialnost', en: '/en/privacy', kk: '/kk/qupiyalyq', ky: '/ky/kupuyaluuluk', tg: '/tg/mahfiyat' },
  terms: { uz: '/shartlar', ru: '/ru/usloviya', en: '/en/terms', kk: '/kk/sharttar', ky: '/ky/sharttar', tg: '/tg/shartho' },
};
export const legalHref = (kind: 'privacy' | 'terms', lang: Lang): string => LEGAL_HREF[kind][lang];
/** Bepul vositalar faqat o'zbek va rus tilida: boshqa interfeys tillarida ruscha versiya. */
/** Ochiq vositalar sahifalari faqat o'zbek va rus tilida bor; boshqa tillarda — ilova ichidagi tarjima qilingan vositalar sahifasi. */
export const toolsHref = (lang: Lang): string => (lang === 'uz' ? '/vositalar/' : lang === 'ru' ? '/ru/vositalar/' : '#/tools');
