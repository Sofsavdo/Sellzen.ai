// Locale-aware helpers built on Intl only (no hand-written formatting). Browser ICU data may differ slightly from Node's; tests assert categories, not exact glyphs, for non-core locales.
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

export const pluralCategories = (locale: string): Intl.LDMLPluralRule[] => new Intl.PluralRules(locale).resolvedOptions().pluralCategories as Intl.LDMLPluralRule[];

/** Pick the plural form for n; falls back to `other` if the locale needs a category the catalogue lacks. */
export function plural(locale: string, n: number, forms: PluralForms): string {
  const cat = new Intl.PluralRules(locale).select(n);
  return (forms[cat] ?? forms.other).replace('{n}', formatNumber(locale, n));
}
/** Categories the locale requires that the given forms do not define — catalogue lint. */
export const missingPluralForms = (locale: string, forms: PluralForms): Intl.LDMLPluralRule[] => pluralCategories(locale).filter((c) => !(c in forms));

/** Some browsers ship without ICU data for kk/ky/tg/uz and fall back to English "1,744"; those locales group digits like Russian, so borrow its rules. */
const numberLocale = (locale: string): string => (locale === 'en' || Intl.NumberFormat.supportedLocalesOf(locale).length ? locale : 'ru');
export const formatNumber = (locale: string, n: number, opts?: Intl.NumberFormatOptions): string => new Intl.NumberFormat(numberLocale(locale), opts).format(n);
export const formatDate = (locale: string, ts: number, timeZone: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string => new Intl.DateTimeFormat(locale, { timeZone, ...opts }).format(ts);
/** amountMinor is in the currency's minor unit (e.g. tiyin); the number of decimals comes from Intl, not from us. */
export function formatMoney(locale: string, amountMinor: number, currency: string): string {
  const f = new Intl.NumberFormat(locale, { style: 'currency', currency });
  const digits = f.resolvedOptions().maximumFractionDigits ?? 2;
  return f.format(amountMinor / 10 ** digits);
}
/** Local calendar day key (YYYY-MM-DD) in an IANA time zone — used for daily limits and streaks. */
export const dayKeyIn = (ts: number, timeZone: string): string => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ts);

const PLURAL_ORDER: Intl.LDMLPluralRule[] = ['zero', 'one', 'two', 'few', 'many'];
/** Tarjimadagi {0:урок|урока|уроков} shakllaridan n ga mosini tanlaydi: shakllar tilning one/few/many... tartibida, ortiqchasi — other. */
export function pluralPick(locale: string, n: number, forms: string[]): string {
  let cats: Intl.LDMLPluralRule[] = []; let cat: Intl.LDMLPluralRule = 'other';
  try { const pr = new Intl.PluralRules(locale); const all = pr.resolvedOptions().pluralCategories as Intl.LDMLPluralRule[]; cats = PLURAL_ORDER.filter((c) => all.includes(c)); cat = pr.select(n); } catch { /* Intl yo'q */ }
  const i = cat === 'other' ? (forms.length > cats.length ? cats.length : Math.min(1, forms.length - 1)) : cats.indexOf(cat);
  return forms[i] ?? forms[forms.length - 1]!;
}
/** {k:shakl1|shakl2|...} o'rinlarini to'ldiradi (son vars[k] dan; formatlangan "1 000" ham tushuniladi, son bo'lmasa — oxirgi shakl). */
export const fillPlurals = (locale: string, s: string, get: (k: string) => unknown): string => s.replace(/\{(\w+):([^{}]+)\}/g, (_m, k: string, f: string) => {
  const v = get(k); const forms = f.split('|');
  const n = Number(String(v ?? '').replace(/[\s\u00a0\u202f,]/g, ''));
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? pluralPick(locale, n, forms) : forms[forms.length - 1]!;
});
