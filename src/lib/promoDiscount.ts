// Promo-chegirma (kod orqali): o'quvchi kodni kiritgach, belgilangan soat ichida istalgan tarifni arzon to'laydi. Summani server hisoblaydi.
import { useEffect, useState } from 'react';
import { getAccount } from './account';
import { PAY_EVENT } from './pay';
import { L } from '../i18n';

export interface ActiveDiscount { code: string; percent: number; until: number; plan?: string | null }
export const DISCOUNT_EVENT = 'sellzen:discount';

export async function fetchDiscount(): Promise<ActiveDiscount | null> {
  const a = getAccount();
  if (!a) return null;
  try {
    const r = await fetch('/api/promo/discount', { headers: { 'x-token': a.token } });
    if (!r.ok) return null;
    const j = (await r.json()) as { discount?: ActiveDiscount | null };
    return j.discount && j.discount.until > Date.now() ? j.discount : null;
  } catch { return null; }
}

/** Amaldagi chegirma (kod kiritilganda, to'lovdan keyin va har daqiqada yangilanadi — muddat tugasa o'chadi). */
export function useDiscount(): ActiveDiscount | null {
  const [d, setD] = useState<ActiveDiscount | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => { void fetchDiscount().then((x) => { if (live) setD(x); }); };
    load();
    window.addEventListener(DISCOUNT_EVENT, load); window.addEventListener(PAY_EVENT, load);
    const t = setInterval(() => setD((cur) => (cur && cur.until <= Date.now() ? null : cur)), 30_000);
    return () => { live = false; window.removeEventListener(DISCOUNT_EVENT, load); window.removeEventListener(PAY_EVENT, load); clearInterval(t); };
  }, []);
  return d;
}

/** «23 soat 41 daq» ko'rinishida qolgan vaqt. */
export function leftText(until: number, now = Date.now()): string {
  const m = Math.max(0, Math.floor((until - now) / 60_000));
  return m >= 60 ? L('{0} soat {1} daq', [Math.floor(m / 60), m % 60]) : L('{0} daq', [m]);
}
