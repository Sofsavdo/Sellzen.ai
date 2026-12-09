// Hamkor havolasi (masalan, Davra): https://sellzen.uz/?promo=KOD&utm_source=davra#/pricing — kod saqlanadi, kirishdan keyin
// Tariflar sahifasidagi promo maydoniga o'zi tushadi (hash-yo'naltirish query'ni yo'qotmasligi uchun sessionStorage).
const KEY = 'sellzen.pendingPromo';
const OK = /^[A-Za-z0-9-]{4,24}$/;
export function parsePromo(search: string): string | null {
  const c = new URLSearchParams(search).get('promo') ?? '';
  return OK.test(c) ? c.toUpperCase().replace(/-/g, '') : null;
}
export function capturePendingPromo(search: string = window.location.search): void {
  const c = parsePromo(search);
  if (c) try { sessionStorage.setItem(KEY, c); } catch { /* private mode */ }
}
export const pendingPromo = (): string => { try { return sessionStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const clearPendingPromo = (): void => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } };
