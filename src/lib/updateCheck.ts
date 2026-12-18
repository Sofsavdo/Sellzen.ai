// Eski keshlangan sahifa (sekin internetda service worker saqlangan nusxani ochadi) yangi versiyani ko'rmay qolmasin:
// sahifa o'z skript xeshini serverdagi bilan solishtiradi. Ilova endigina ochilgan bo'lsa — bir marta o'zi yangilanadi, aks holda «Yangilash» tugmasi chiqadi.
import { useEffect, useState } from 'react';

const own = (): string => /\/assets\/index-([\w-]+)\.js/.exec(document.querySelector('script[type=module][src*="/assets/index-"]')?.getAttribute('src') ?? '')?.[1] ?? '';
const KEY = 'sz.build.reload';
let bootAt = Date.now();

/** Serverdagi versiya mijozdagidan farq qilsa — true. Tarmoq xatosi yoki dev rejimida — false. */
export async function isStale(): Promise<boolean> {
  const mine = own(); if (!mine) return false;
  try {
    const r = await fetch('/api/build', { cache: 'no-store' }); if (!r.ok) return false;
    const j = (await r.json()) as { build?: string };
    return !!j.build && j.build !== mine;
  } catch { return false; }
}

/** Ilova chizilishidan OLDIN (yuklanish ekrani ko'rinib turganda): eski nusxa bo'lsa — darhol yangilanadi.
 *  Avval sayt chizilib, 2–3 soniyadan keyin qayta yuklanardi (egasi, 2026-12-18: «oq ekran, sayt, silkinib yana oq ekran»). */
export async function reloadIfStale(ms = 2500): Promise<boolean> {
  if (!import.meta.env.PROD) return false;
  const stale = await Promise.race([isStale(), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);
  if (!stale) return false;
  try { if (Date.now() - Number(sessionStorage.getItem(KEY) || 0) < 5 * 60_000) return false; sessionStorage.setItem(KEY, String(Date.now())); } catch { return false; }
  location.reload();
  return true;
}

export function useStaleBuild(): { stale: boolean; update: () => void } {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let dead = false;
    const check = async () => {
      if (!(await isStale()) || dead) return;
      const fresh = Date.now() - bootAt < 45_000;           // endigina ochilgan: o'quvchi hali hech narsa qilmagan
      let guarded = false; try { guarded = Date.now() - Number(sessionStorage.getItem(KEY) || 0) < 5 * 60_000; } catch { /* */ }
      if (fresh && !guarded) { try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* */ } location.reload(); return; }
      setStale(true);
    };
    const t = setTimeout(() => void check(), 2500);
    const iv = setInterval(() => void check(), 10 * 60_000);
    const vis = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', vis);
    return () => { dead = true; clearTimeout(t); clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, []);
  return { stale, update: () => { try { sessionStorage.removeItem(KEY); } catch { /* */ } location.reload(); } };
}
