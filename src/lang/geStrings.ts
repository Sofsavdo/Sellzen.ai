// Ingliz tili kursi (General English, IELTS, SAT, CEFR) ichidagi o'zbekcha tushuntirishlar: tarjima uchun manba matnlar.
import { IELTS_UNITS, SAT_UNITS, UNITS } from '../content/lessons';
import { promptHints } from './geHints';

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();
const KEY = /(Uz|uz)$/;

/** Dars ichidagi barcha o'zbekcha maydonlar (…Uz, uz): takrorlanmaydi, tartib barqaror. */
export function geStrings(): string[] {
  const out = new Set<string>();
  const walk = (o: unknown, k = ''): void => {
    if (typeof o === 'string') { if (KEY.test(k) && /\p{L}/u.test(o)) out.add(norm(o)); if (k === 'prompt') for (const h of promptHints(o)) out.add(h); return; }
    if (Array.isArray(o)) { for (const x of o) walk(x, k); return; }
    if (o && typeof o === 'object') for (const [kk, v] of Object.entries(o)) walk(v, kk);
  };
  walk([UNITS, IELTS_UNITS, SAT_UNITS]);
  return [...out];
}

