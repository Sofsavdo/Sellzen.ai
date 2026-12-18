// Telegram Mini App rejimi va Login Widget (saytda). Server tomoni: server/telegram.ts.
// Mini App havolasi: /?tg=1&r=/mocks — Telegram URL hash'iga o'z ma'lumotini (tgWebAppData) qo'shadi;
// telegram-web-app.js uni o'qib bo'lgach, hash bizning marshrutga almashtiriladi.
import { getAccount, loginTelegram, logout as accountLogout } from './account';
import { getLang } from '../i18n';

interface TgWebApp {
  initData: string; colorScheme?: 'light' | 'dark'; ready(): void; expand(): void;
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void };
  setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void;
  openLink?(url: string, options?: { try_instant_view?: boolean }): void;
  disableVerticalSwipes?(): void; enableVerticalSwipes?(): void;
  viewportHeight?: number; onEvent?(e: string, cb: (p?: { error?: string }) => void): void; offEvent?(e: string, cb: (p?: { error?: string }) => void): void;
  /** Bot API 8.0+: serverda tayyorlangan xabarni (rasm + matn + havola) o'quvchi tanlagan chatga yuborish. */
  shareMessage?(id: string, cb?: (sent: boolean) => void): void; openTelegramLink?(url: string): void;
}
declare global { interface Window { Telegram?: { WebApp?: TgWebApp }; sellzenTgAuth?: (u: unknown) => void } }

const loadScript = (src: string, ms = 4000): Promise<void> => new Promise((resolve) => {
  if (window.Telegram?.WebApp) { resolve(); return; } // index.html allaqachon yuklagan
  const done = () => resolve(); setTimeout(done, ms);
  // index.html <head> da boshlangan yuklash (id="tg-sdk"): ikkinchi marta yuklamaymiz, tugashini kutamiz
  const early = document.getElementById('tg-sdk');
  if (early?.dataset.done) { resolve(); return; }
  if (early) { early.addEventListener('load', done); early.addEventListener('error', done); return; }
  const s = document.createElement('script'); s.src = src; s.async = true;
  s.onload = done; s.onerror = done;
  document.head.appendChild(s);
});

export const webApp = (): TgWebApp | null => (window.Telegram?.WebApp?.initData ? window.Telegram.WebApp : null);
export const inTelegram = (): boolean => document.documentElement.dataset.tg === '1';

/** main.tsx dan render'dan oldin chaqiriladi. Oddiy saytda hech narsa qilmaydi. */
export async function bootTelegram(): Promise<void> {
  const q = new URLSearchParams(location.search);
  const fromTg = q.get('tg') === '1' || location.hash.includes('tgWebAppData') || sessionStorage.getItem('bandly.tg') === '1';
  if (!fromTg) return;
  await loadScript('https://telegram.org/js/telegram-web-app.js');
  const wa = webApp();
  const route = q.get('r');
  if (q.has('tg') || location.hash.includes('tgWebAppData')) history.replaceState(null, '', `${location.pathname}#${route && route.startsWith('/') ? route : '/'}`);
  if (!wa) return; // Telegram tashqarisida ?tg=1 bilan ochilgan — oddiy sayt
  try { sessionStorage.setItem('bandly.tg', '1'); } catch { /* */ }
  document.documentElement.dataset.tg = '1';
  wa.ready(); wa.expand();
  // Orqaga tugmasi: bosh sahifadan boshqa joyda ko'rinadi
  const syncBack = () => (location.hash && location.hash !== '#/' ? wa.BackButton.show() : wa.BackButton.hide());
  wa.BackButton.onClick(() => (history.length > 1 ? history.back() : (location.hash = '#/')));
  window.addEventListener('hashchange', syncBack); syncBack();
  // Avtomatik kirish (Telegram ichida parol ham, tugma ham kerak emas)
  if (!getAccount() || !sessionStorage.getItem('bandly.tg.auth')) {
    try { sessionStorage.setItem('bandly.tg.auth', '1'); await loginTelegram('webapp', wa.initData); } catch { try { sessionStorage.removeItem('bandly.tg.auth'); } catch { /* */ } /* server Telegram'ni hali sozlamagan bo'lishi mumkin — sayt baribir ishlaydi */ }
  }
}

/** Qo'ng'iroq paytida Telegram oynasi pastga surib yig'ilmasin (bosib-gapirishda barmoq siljisa oyna "skrol" bo'lib ketardi). Bot API 7.7+. */
export function lockTelegramSwipes(on: boolean): void { const wa = webApp(); try { if (on) wa?.disableVerticalSwipes?.(); else wa?.enableVerticalSwipes?.(); } catch { /* eski Telegram */ } }

/** Telegram ichida avtomatik kirish qayta urinishi. */
export async function retryWebAppLogin(): Promise<void> { const wa = webApp(); if (wa) await loginTelegram('webapp', wa.initData); }

/** Saytdagi "Telegram orqali kirish" tugmasini (rasmiy widget) berilgan elementga joylaydi. */
export function mountLoginWidget(el: HTMLElement, bot: string, onDone: (err: string | null) => void): void {
  window.sellzenTgAuth = (u: unknown) => { loginTelegram('widget', u).then(() => onDone(null), (e: Error) => onDone(e.message)); };
  el.innerHTML = '';
  const s = document.createElement('script');
  s.async = true; s.src = 'https://telegram.org/js/telegram-widget.js?22';
  s.setAttribute('data-telegram-login', bot);
  s.setAttribute('data-size', 'large');
  s.setAttribute('data-radius', '12');
  s.setAttribute('data-userpic', 'false');
  // Tugma matni sayt tilida: Telegram widget'i qozoq/qirg'iz/tojik tillarini bilmaydi — ularga ruscha (o'zbekcha emas).
  const lang = getLang();
  s.setAttribute('data-lang', lang === 'uz' || lang === 'en' || lang === 'ru' ? lang : 'ru');
  s.setAttribute('data-request-access', 'write');
  s.setAttribute('data-onauth', 'sellzenTgAuth(user)');
  el.appendChild(s);
  fitWidget(el);
}

/** Rasmiy tugma (iframe) "<Ism> sifatida kirish" bo'lganda uzun bo'ladi va tor ekranda kesilib qolardi: sig'masa — mutanosib kichraytiriladi. */
function fitWidget(el: HTMLElement): void {
  let k = 1;
  const fit = () => {
    const f = el.querySelector('iframe'); if (!f) return;
    const w = f.offsetWidth, h = f.offsetHeight, max = el.clientWidth;
    const nk = w > max && max > 0 ? max / w : 1;
    if (Math.abs(nk - k) < 0.01) return;
    k = nk; f.style.transform = k < 1 ? `scale(${k})` : ''; el.style.height = k < 1 ? `${Math.ceil(h * k)}px` : '';
  };
  if (typeof MutationObserver !== 'undefined') new MutationObserver(fit).observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['width', 'height', 'style'] });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(el);
}

export const logout = accountLogout;

/** Telegram'dagi shaxsiy chatni ochadi (masalan, admin bilan). Mini App ichida Telegram'ning o'zida ochiladi, saytda — yangi oynada. */
export function openTelegramChat(username: string): void {
  const url = `https://t.me/${username.replace(/^@/, '')}`;
  const wa = webApp();
  if (wa?.openTelegramLink) { wa.openTelegramLink(url); return; }
  window.open(url, '_blank', 'noopener,noreferrer');
}
