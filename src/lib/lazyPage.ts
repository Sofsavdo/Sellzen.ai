import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * React.lazy + eski bo'lak himoyasi. Yangi versiya chiqqach eski bo'lak fayli topilmasa main.tsx dagi `vite:preloadError`
 * sahifani bir marta yangilaydi va `preventDefault()` qiladi — shunda Vite import'ni `undefined` bilan yakunlaydi va
 * oddiy `lazy()` «Cannot read properties of undefined (reading 'default')» bilan yiqilardi (jurnal 2026-12-15..20, #/til, #/certificates).
 * Bu yerda modul kelmasa — sahifa yangilanmoqda: Suspense yuklanish ko'rinishi qoladi, xato oynasi chiqmaydi.
 */
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T } | undefined>): LazyExoticComponent<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  return lazy(() => load().then((m) => m ?? new Promise<{ default: T }>(() => { /* sahifa yangilanmoqda */ })));
}
