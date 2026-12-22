import { setPhoto, getAccount } from './account';
import { track as trackEvent } from './track';
import { applyServerPlans, getProfile } from './store';
import type { TrackId } from './types';
import { applyServerLimits, type PayPlanId } from '../config';
import { L, getLang } from '../i18n';
import { webApp } from './telegram';

export interface PackInfo { track: 'pack_voice5' | 'pack_voice' | 'pack_writing' | 'pack_speaking'; kind: 'voice' | 'writing' | 'speaking'; price: number; qty: number }
export interface PayConfig { enabled: boolean; demo: boolean; methods?: { tez: boolean; card: boolean }; admin?: string | null; packs?: PackInfo[]; promo?: { startsAt: number | null; endsAt: number | null; now: number }; limits?: import('../config').ServerLimits; periods: { days: number; label: string; note?: string | null; prices: Record<PayPlanId, number> }[] }
export interface PayView { id: string; status: 'pending' | 'prepared' | 'success' | 'cancelled' | 'failed' | 'expired'; track: string; days: number; amount: number; list_amount?: number | null; promo_pct?: number | null; pay_amount: number | null; card: string | null; holder?: string; method?: PayMethod; pay_url?: string | null; expire_at: number; expires_in: number }
/** card — kartaga o'tkazma; tez — TezCheck to'lov sahifasi (Click, Payme). */
export type PayMethod = 'card' | 'tez';

/** lang_a1_ru — bitta tilning A1 qismi (bir martalik), lang_a2_ru — A2+ (30 kun). */
export type PayTrack = PayPlanId | 'pass_day' | 'pass_week' | 'pack_voice5' | 'pack_voice' | 'pack_writing' | 'pack_speaking' | `lang_${'a1' | 'a2'}_${'ko' | 'de' | 'ru' | 'tr'}`;
export const PAY_EVENT = 'sellzen:pay';
/** TezCheck sahifasi ochilgach: fonda to'lov holatini kuzatishni boshlash. */
export const PAY_WATCH_EVENT = 'sellzen:pay-watch';
const OPEN_KEY = 'bandly.pay.open';

let cfg: Promise<PayConfig> | null = null;
let cfgAt = 0;
const CFG_TTL = 30_000;
export const payConfig = (): Promise<PayConfig> => {
  if (cfg && Date.now() - cfgAt < CFG_TTL) return cfg;
  cfgAt = Date.now();
  cfg = fetch('/api/pay/config').then((r) => (r.ok ? (r.json() as Promise<PayConfig>) : Promise.reject(new Error('cfg'))))
    // Admin paneldagi limit va narxlar tariflar matniga yoziladi
    .then((c) => { applyServerLimits(c.limits, c.periods.find((x) => x.days === 30)?.prices); return c; })
    // Tarmoq xatosi demo rejim EMAS: aks holda pullik bo'limlar "Demo" tugmasi bilan ochilib qolardi. Keyingi chaqiruv qayta so'raydi.
    .catch(() => { cfg = null; cfgAt = 0; return { enabled: false, demo: false, periods: [] } as PayConfig; });
  return cfg;
};

/** Admin limit/narx saqlagan zahoti joriy brauzerdagi tarif konfiguratsiyasini yangilaydi. */
export const refreshPayConfig = (): Promise<PayConfig> => { cfg = null; cfgAt = 0; return payConfig(); };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try { res = await fetch(path, init); } catch { throw new Error(L('Server bilan aloqa yo‘q')); }
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(body.error ?? L('Xato {0}', [res.status])), { status: res.status });
  return body;
}
const hdr = () => ({ 'x-token': getAccount()?.token ?? '' });

/** Serverdagi obunalarni profilga yozadi (faqat to'lov ulangan bo'lsa yoki serverda obuna bo'lsa). */
export async function refreshEntitlements(): Promise<void> {
  const a = getAccount();
  if (!a) return;
  const c = await payConfig();
  try {
    const me = await api<{ subs: Record<TrackId, number | null>; photo?: string | null }>('/api/me', { headers: hdr() });
    setPhoto(me.photo);
    const any = Object.values(me.subs).some(Boolean);
    if (c.enabled || any) applyServerPlans(me.subs);
  } catch (e) {
    if (e instanceof Error && e.message === 'Noma’lum token') return;
  }
}

export const createPayment = (track: PayTrack, days: number, method?: PayMethod): Promise<PayView> =>
  api<PayView>('/api/pay/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: getAccount()?.token ?? '', track, days, method }) });
/** To'lov sahifasini ochadi: Mini App ichida Telegram'ning tashqi brauzerida, saytda — yangi oynada. */
export function openPayPage(url: string): void {
  if (!/^https:\/\//.test(url)) return;
  const wa = (window as unknown as { Telegram?: { WebApp?: { openLink?(u: string): void } } }).Telegram?.WebApp;
  if (wa?.openLink) { try { wa.openLink(url); return; } catch { /* quyida oddiy usul */ } }
  window.open(url, '_blank', 'noopener');
}
/** TezCheck to'lov sahifasi. Saytda — shu oynaning o'zida ('tab': «Orqaga» yoki to'lovdan keyin saytga qaytadi).
 *  Telegram Mini App ichida — Telegram'ning o'z brauzerida ('tg'): Mini App boshqa saytga o'zi o'tmaydi, ochiq qoladi va to'lovni kutadi
 *  (Railway loglari, 2026-12-18: Android Telegram'da sahifa ochildi, lekin Mini App joyida qoldi). */
/** Telegram'dan: sahifa sellzen.uz/pay-go.html orqali ochiladi — u shu brauzerga belgi qo'yadi va to'lovdan qaytganda
 *  sayt «Telegramga qaytish» oynasini ko'rsatadi (egasi, 2026-12-18: to'lovdan keyin bot emas, sayt ochilib qolardi). */
export function tgPayLink(url: string, origin = location.origin): string {
  if (!/^https:\/\/([a-z0-9-]+\.)*tezcheck\.uz\//i.test(url)) return url;
  return `${origin}/pay-go.html?u=${encodeURIComponent(url)}&l=${encodeURIComponent(getLang())}`;
}
export function goToPayPage(url: string): 'tab' | 'tg' | false {
  if (!/^https:\/\//.test(url)) return false;
  const wa = webApp();
  if (wa?.openLink) { try { wa.openLink(tgPayLink(url)); return 'tg'; } catch { /* quyida oddiy usul */ } }
  window.location.assign(url);
  return 'tab';
}
export const payStatus = (id: string): Promise<PayView> => api<PayView>(`/api/pay/status/${id}`, { headers: hdr() });
/** «To'ladim»: chek rasmi bilan (egasi, 2026-12-15) — chek adminga boradi, admin tekshirib obunani ochadi. */
export async function payClaim(id: string, file: File): Promise<{ ok: boolean; sent: boolean }> {
  const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = () => rej(new Error(L('Rasmni o‘qib bo‘lmadi'))); r.readAsDataURL(file); });
  return api(`/api/pay/claim/${id}`, { method: 'POST', headers: { ...hdr(), 'content-type': 'application/json' }, body: JSON.stringify({ file: { name: file.name, type: file.type, data } }) });
}
export const payCancel = (id: string, why?: string): Promise<PayView> => api<PayView>(`/api/pay/cancel/${id}`, { method: 'POST', headers: { ...hdr(), 'content-type': 'application/json' }, body: JSON.stringify({ why }) });

export const rememberOpen = (id: string | null): void => { try { if (id) localStorage.setItem(OPEN_KEY, id); else localStorage.removeItem(OPEN_KEY); } catch { /* */ } };
export const openPaymentId = (): string | null => { try { return localStorage.getItem(OPEN_KEY); } catch { return null; } };

/** Sotib olish oynasini ochadi (hisob bo'lmasa, avval laqab so'raydi). */
export function startPurchase(track: PayTrack, days = 30): void {
  trackEvent('checkout_start');
  window.dispatchEvent(new CustomEvent(PAY_EVENT, { detail: { track, days } }));
}

export const hasPaidPlan = (): boolean => Object.values(getProfile().planUntil).some((u) => !!u && u > Date.now());
export const fmtSum = (n: number): string => n.toLocaleString('ru-RU').replace(/,/g, ' ');
export const fmtDate = (ms: number): string => new Date(ms).toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric' });
/** Sana va vaqt (admin jadvallari): «05.12.2026 20:41» — soat va daqiqa bilan. */
export const fmtDateTime = (ms: number): string => new Date(ms).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

/** Ilova ochilganda: to'lov ulangan bo'lsa, obuna holati faqat serverdan olinadi (qurilmadagi eski demo belgilari tozalanadi). */
export async function initPay(): Promise<void> {
  const c = await payConfig();
  if (c.enabled && !c.demo) {
    if (!getAccount()) applyServerPlans({ exam: null, grammar: null, mocks: null, voice: null, lang: null });
    else await refreshEntitlements();
  } else if (getAccount()) await refreshEntitlements();
  setInterval(() => void refreshEntitlements(), 5 * 60_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void refreshEntitlements(); });
}
