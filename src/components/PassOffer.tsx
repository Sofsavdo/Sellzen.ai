import { Check, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { L } from '../i18n';
import { fmtSum, hasPaidPlan, payConfig, startPurchase, type PayConfig } from '../lib/pay';

type Kind = 'day' | 'week';
const TRACK: Record<Kind, 'pass_day' | 'pass_week'> = { day: 'pass_day', week: 'pass_week' };

/** Aksiya: Kun pass / Hafta pass — qisqa muddatli ruxsat (admin → Limitlar → narxlar; narx 0 bo'lsa ko'rinmaydi). Faol obunasi borlarga ko'rsatilmaydi. */
const pad = (n: number): string => String(n).padStart(2, '0');
/** Qolgan vaqt: «2 kun 03:12:45» (server soati bilan tuzatilgan). */
export function fmtLeft(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(t / 86400);
  return `${d > 0 ? `${L('{0} kun', [d])} ` : ''}${pad(Math.floor((t % 86400) / 3600))}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`;
}

/** Aksiya oynasi: hozir yoqiqmi va qachon tugaydi (server soati bilan). */
export function usePromo(cfg: PayConfig | null): { open: boolean; endsIn: number | null } {
  const skew = useMemo(() => (cfg?.promo ? cfg.promo.now - Date.now() : 0), [cfg]);
  const [tick, setTick] = useState(0);
  const ends = cfg?.promo?.endsAt ?? null;
  const on = !!cfg?.enabled;
  useEffect(() => { if (!on) return; const t = setInterval(() => setTick((x) => x + 1), 1000); return () => clearInterval(t); }, [on]);
  void tick;
  const now = Date.now() + skew, w = cfg?.promo;
  const open = !w || ((w.startsAt === null || now >= w.startsAt) && (w.endsAt === null || now < w.endsAt));
  // Taymer faqat admin aksiyaning haqiqiy tugash sanasini qo'ygan bo'lsa ko'rinadi (har kuni qayta boshlanadigan "soxta" taymer olib tashlandi — audit, 2026-12-13)
  const endsIn = ends ? ends - now : null;
  return { open, endsIn };
}

export function PassOffer({ compact = false }: { compact?: boolean }) {
  const [cfg, setCfg] = useState<PayConfig | null>(null);
  useEffect(() => {
    const load = () => { void payConfig().then(setCfg); };
    load();
    const timer = setInterval(load, 30_000);
    const onFocus = () => { if (document.visibilityState === 'visible') { void payConfig().then(setCfg); } };
    document.addEventListener('visibilitychange', onFocus);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onFocus); };
  }, []);
  const promo = usePromo(cfg);
  const passes = cfg?.enabled && promo.open && cfg.limits?.passes?.enabled ? cfg.limits.passes : undefined;
  if (!passes || hasPaidPlan()) return null;
  const items = (['day', 'week'] as Kind[]).filter((k) => passes[k]?.price > 0);
  if (!items.length) return null;
  return (
    <section className={`pass-offer ${compact ? 'compact' : ''}`} aria-label={L('Qisqa muddatga ochish')}>
      {!compact && <h3><Zap size={18} aria-hidden="true" /> {L('Obunasiz — qisqa muddatga ochish')}</h3>}
      {!compact && <p className="muted pass-sub">{L('Oylik obuna shart emas: kerakli muddatga bir marta to‘laysiz, o‘zi yangilanmaydi.')}</p>}
      {promo.endsIn !== null && promo.endsIn > 0 && <p className="pass-timer" role="timer">{L('Aksiya tugashiga: {0}', [fmtLeft(promo.endsIn)])}</p>}
      <div className="pass-grid">
        {items.map((k) => (
          <div className="pass-card" key={k}>
            <b>{k === 'day' ? L('1 kun') : L('7 kun')}</b>
            <div className="price">{fmtSum(passes[k].price)} {L('so‘m')}</div>
            {!compact && (
              <ul className="pass-list">
                <li><Check size={15} aria-hidden="true" />{L('Darslar, grammar va mock testlar — cheklovsiz')}</li>
                <li><Check size={15} aria-hidden="true" />{L('Sellzen bilan {0} daqiqa ovozli suhbat', [passes[k].voiceMin])}</li>
              </ul>
            )}
            <button className={`btn ${k === 'day' ? 'primary' : ''}`} onClick={() => startPurchase(TRACK[k], k === 'day' ? 1 : 7)}>{k === 'day' ? L('1 kunga faollashtirish') : L('7 kunga faollashtirish')}</button>
          </div>
        ))}
      </div>
    </section>
  );
}
