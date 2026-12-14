// O'yin raundi butun ekranni egallaydi (Davra'dan, egasi 2026-12-14: "bir ekranga sig'ishi kerak").
// <html data-playing> qo'yiladi: sarlavha, pastki menyu, reja paneli, futer va yordamchi tugmasi yashirinadi; raund sahifani aylantirmasdan
// ekranga sig'adi. Balandlik ko'rinadigan oynadan (visualViewport) olinadi: klaviatura ochilsa, raund klaviatura ustida qoladi va to'silmaydi.
import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { L } from '../../i18n';
import '../../rounds.css';

export function PlayStage({ children, onExit, className = '' }: { children: ReactNode; onExit: () => void; className?: string }) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.playing = '1';
    window.scrollTo(0, 0);
    const vv = window.visualViewport;
    // Telegram ichida ko'rinadigan qism WebApp.viewportHeight: oyna undan baland bo'lsa, pastki qism (tugmalar) ekrandan tashqarida qolardi
    const tg = window.Telegram?.WebApp;
    const fit = (): void => {
      const own = vv ? vv.height : window.innerHeight;
      const tgh = tg?.initData && tg.viewportHeight && tg.viewportHeight > 200 ? tg.viewportHeight : Infinity;
      root.style.setProperty('--play-h', `${Math.round(Math.min(own, tgh))}px`);
      root.style.setProperty('--play-top', `${Math.round(vv ? vv.offsetTop : 0)}px`);
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);
    tg?.onEvent?.('viewportChanged', fit);
    return () => {
      delete root.dataset.playing;
      root.style.removeProperty('--play-h');
      root.style.removeProperty('--play-top');
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
      tg?.offEvent?.('viewportChanged', fit);
    };
  }, []);
  return (
    <div className={`play-stage ${className}`.trim()}>
      <button type="button" className="play-exit" aria-label={L('Chiqish')} title={L('Chiqish')} onClick={onExit}><X size={20} aria-hidden="true" /></button>
      {children}
    </div>
  );
}

const RING = 2 * Math.PI * 19;

/** Davra taymeri: halqa, «N s» va «3 / 40» ko'rinishidagi yupqa progress chizig'i. */
export function PlayHead({ left, total, label, current, max }: { left: number; total: number; label: string; current: number; max: number }) {
  return (
    <div className="play-head rk-timer">
      <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
        <circle cx="22" cy="22" r="19" className="rk-ring-track" />
        <circle cx="22" cy="22" r="19" className={`rk-ring-arc${left <= 10 ? ' low' : ''}`} strokeDasharray={RING} strokeDashoffset={RING * (1 - left / total)} />
      </svg>
      <b className="rk-secs" aria-live="off">{L('{0} s', [Math.ceil(left)])}</b>
      <div className="rk-progress">
        <progress value={current} max={Math.max(1, max)} aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  );
}

/** Taymersiz o'yinlar sarlavhasi: chapda kichik belgi (vaqt yoki jonlar), o'ngda «3 / 8» va yupqa chiziq. */
export function PlayCount({ badge, label, current, max }: { badge?: ReactNode; label: string; current: number; max: number }) {
  return (
    <div className="play-head rk-timer rk-count">
      {badge ? <b className="rk-badge">{badge}</b> : <span />}
      <span />
      <div className="rk-progress">
        <progress value={current} max={Math.max(1, max)} aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  );
}
