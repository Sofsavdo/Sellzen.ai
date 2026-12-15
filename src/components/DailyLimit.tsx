// Bepul darslar limiti tugaganda: yangilanishgacha taymer + uchta yo'l (kutish, do'st, tarif). Sodda: bitta sarlavha, taymer, tugmalar.
import { Clock, Crown, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SALE_PLANS, planForTrack } from '../config';
import { getAccount } from '../lib/account';
import { freeWindow as freeWindowOf, friendCredit, resetWithFriends, syncFree } from '../lib/freeQuota';
import { COURSE_TRACK, type Course } from '../lib/freeRules';
import { fmtSum, payConfig, startPurchase, type PayConfig } from '../lib/pay';
import { L } from '../i18n';
import { PassOffer, usePromo } from './PassOffer';
import { trackUser } from '../lib/track';

export const hms = (ms: number): string => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export function DailyLimit({ course, resetAt, back, friend = true, title }: { course: Course; resetAt: number; back: string; /** do'st krediti bilan ochish (faqat serverda hisoblanadigan limitlar uchun) */ friend?: boolean; title?: string }) {
  const [now, setNow] = useState(Date.now());
  const [cfg, setCfg] = useState<PayConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { void payConfig().then(setCfg); void syncFree().then(() => setNow(Date.now())); trackUser('paywall_view'); }, []);
  const plan = SALE_PLANS.find((p) => p.id === planForTrack(COURSE_TRACK[course]))!;
  const price = cfg?.periods[0]?.prices[plan.id] ?? plan.monthlyUzs;
  const promo = usePromo(cfg);
  const passOn = !!cfg?.enabled && promo.open && ((cfg.limits?.passes?.day?.price ?? 0) > 0 || (cfg.limits?.passes?.week?.price ?? 0) > 0);
  const left = resetAt - now;
  const fr = friendCredit();
  const canFriend = friend && !!getAccount() && fr.cost > 0 && fr.available >= fr.cost;
  const open = async () => { setBusy(true); setErr(''); const r = await resetWithFriends(course); setBusy(false); if (r.ok) window.location.reload(); else setErr(r.message ?? L('Hozir ochib bo‘lmadi')); };
  return (
    <section className="card daily-limit">
      <h2 style={{ marginTop: 0 }}>{left > 0 ? (title ?? L('Bepul darslar vaqtincha tugadi')) : L('Bepul limit yangilandi')}</h2>
      {left > 0
        ? <div className="dl-timer"><Clock size={18} />  {L('Yangilanishiga:')} <b>{hms(left)}</b></div>
        : <button className="btn primary" onClick={() => window.location.reload()}>{L('Davom etish')}</button>}
      {left > 0 && <>
        <PassOffer compact />
        <div className="row" style={{ marginTop: 12 }}>
          {cfg?.enabled
            ? <button className={passOn || canFriend ? 'btn' : 'btn primary'} onClick={() => startPurchase(plan.id, 30)}><Crown size={16} />  {L('{0} — {1} so‘m/oy', [plan.title, fmtSum(price)])}</button>
            : <a className="btn primary" href="#/pricing"><Crown size={16} />  {L('Obuna bilan davom etish')}</a>}
          {!friend ? null : canFriend
            ? <button className="btn primary" disabled={busy} onClick={() => void open()}><Users size={16} />  {L('Do‘st krediti bilan hozir ochish')}</button>
            : <a className="btn" href="#/profile"><Users size={16} />  {L('Do‘st taklif qilish')}</a>}
          <a className="btn" href={back}>{L('Orqaga')}</a>
        </div>
        {err && <p className="notice" role="alert">{err}</p>}
      </>}
    </section>
  );
}

/** Kurs sahifalarida: limit bor bo'lsa — qolgan soni; tugagan bo'lsa — yangilanish taymeri. Obunachiga ko'rinmaydi. */
export function FreeLeft({ course, unit = 'lesson', sep = true }: { course: Course; unit?: 'lesson' | 'topic'; /** false — alohida qatorda (oldida «·» belgisi yo'q) */ sep?: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const w = freeWindowOf(course, now);
  if (!w) return null;
  return <>{sep && ' · '}<a href="#/pricing" className="pill">{w.left > 0 ? (unit === 'topic' ? L('Bepul: {0} ta yangi mavzu', [w.left]) : L('Bepul: {0} ta yangi dars', [w.left])) : (unit === 'topic' ? L('Yangi mavzu: {0}', [hms((w.resetAt ?? now) - now)]) : L('Yangi dars: {0}', [hms((w.resetAt ?? now) - now)]))}</a></>;
}
