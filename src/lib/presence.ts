// «Hozir onlayn» uchun yengil yurak urishi: yo'l o'zgarganda va har ~40 soniyada (ekran ochiq bo'lsa) serverga yo'l yuboriladi.
// Mehmon uchun tasodifiy anonim identifikator (sessionStorage'da, hech qanday shaxsiy ma'lumotsiz). Xato bo'lsa — jim.
import { useEffect } from 'react';
import { getAccount } from './account';

const vid = (): string => {
  try { let v = sessionStorage.getItem('sz.vid'); if (!v) { v = Math.random().toString(36).slice(2, 12) + Date.now().toString(36); sessionStorage.setItem('sz.vid', v); } return v; } catch { return ''; }
};
export function sendBeat(route: string): void {
  if (!import.meta.env.PROD || document.visibilityState === 'hidden') return;
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const t = getAccount()?.token; if (t) headers['x-token'] = t;
  try { void fetch('/api/presence', { method: 'POST', headers, body: JSON.stringify({ route: (route || '#/').split('?')[0], vid: vid() }), keepalive: true }).catch(() => undefined); } catch { /* */ }
}
export function usePresence(hash: string): void {
  useEffect(() => { const t = setTimeout(() => sendBeat(hash), 800); return () => clearTimeout(t); }, [hash]);
  useEffect(() => {
    const iv = setInterval(() => sendBeat(window.location.hash || '#/'), 40_000);
    const vis = () => { if (document.visibilityState === 'visible') sendBeat(window.location.hash || '#/'); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, []);
}
