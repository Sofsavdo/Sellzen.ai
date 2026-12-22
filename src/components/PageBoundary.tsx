import { Component, type ErrorInfo, type ReactNode } from 'react';
import { L } from '../i18n';

// Sahifa xatosi butun ilovani oq ekranga aylantirmasin (2026-12-14 da bitta import xatosi hammaga oq ekran berdi):
// xato faqat shu sahifa o'rnida xabar bilan ko'rinadi, menyu va qolgan bo'limlar ishlab turadi. Xato qisqa ko'rinishda
// serverga yoziladi (jurnalda «[client-error]») — foydalanuvchi aytmasa ham ko'rinadi. Sahifa almashganda (hash) tiklanadi.

const CHUNK = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|reading 'default'|_result\.default/i;

/** Xatoni serverga yuborish: faqat xabar, sahifa yo'li va stekning boshi — shaxsiy ma'lumot yo'q. Xato bo'lsa jim. */
export function reportClientError(err: unknown, route: string): void {
  try {
    const e = err instanceof Error ? err : new Error(String(err));
    const body = JSON.stringify({ msg: e.message.slice(0, 300), stack: (e.stack ?? '').split('\n').slice(0, 4).join(' | ').slice(0, 600), route: route.slice(0, 120) });
    void fetch('/api/client-error', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
  } catch { /* hisobot ixtiyoriy */ }
}

export class PageBoundary extends Component<{ route: string; children: ReactNode }, { err: Error | null }> {
  state: { err: Error | null } = { err: null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error, info: ErrorInfo) {
    // Yangi versiya chiqqach eski bo'lak fayli topilmadi — bir marta o'zi yangilanadi (main.tsx dagi vite:preloadError bilan bir xil qoida)
    if (CHUNK.test(err.message)) {
      try { const k = 'sz.chunkReload'; if (Date.now() - Number(sessionStorage.getItem(k) || 0) > 60_000) { sessionStorage.setItem(k, String(Date.now())); location.reload(); return; } } catch { /* sessionStorage yo'q */ }
    }
    reportClientError(Object.assign(new Error(err.message), { stack: `${err.stack ?? ''}\n${(info.componentStack ?? '').trim().split('\n')[0] ?? ''}` }), this.props.route);
  }
  componentDidUpdate(prev: { route: string }) { if (prev.route !== this.props.route && this.state.err) this.setState({ err: null }); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card page-error" role="alert">
        <h2>{L('Sahifani ochib bo‘lmadi')}</h2>
        <p className="muted">{L('Xatolik haqida xabar oldik. Qayta urinib ko‘ring yoki bosh sahifaga qayting.')}</p>
        <div className="row">
          <button type="button" className="btn primary" onClick={() => location.reload()}>{L('Qayta urinish')}</button>
          <a className="btn" href="#/">{L('Bosh sahifa')}</a>
        </div>
      </div>
    );
  }
}
