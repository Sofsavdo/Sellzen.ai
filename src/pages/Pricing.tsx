import { Accent } from '../components/Accent';
import { Crown, Gift, Info, Sparkles, Target, Bot, Mic } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PLANS_ON_SALE, SALE_PERIODS, SALE_PLANS, periodPrice, type PlanId } from '../config';
import { planFor, planRows } from '../lib/planRows';
import { fmtDate, fmtSum, payConfig, startPurchase, type PayConfig } from '../lib/pay';
import { setPlan, useProfile } from '../lib/store';
import { Illo } from '../components/Illo';
import { PassOffer } from '../components/PassOffer';
import { PackOffer } from '../components/PackOffer';
import { PromoRedeem } from '../components/PromoRedeem';
import { AdminContact } from '../components/AdminContact';
import { track, trackUser } from '../lib/track';
import { discountedPrice } from '../lib/discount';
import { leftText, useDiscount } from '../lib/promoDiscount';
import { L } from '../i18n';

const ICON: Record<'free' | PlanId, typeof Bot> = { free: Gift, general: Bot, exam: Target, all: Crown, premium: Mic };
const TONE: Record<'free' | PlanId, string> = { free: 'green', general: 'blue', exam: 'red', all: 'orange', premium: 'purple' };

/** Tariflar sahifasi: Free · Starter · Premium, 1 / 3 / 12 oy. */
export default function Pricing() {
  const p = useProfile();
  const [cfg, setCfg] = useState<PayConfig | null>(null);
  const [ai, setAi] = useState<boolean | null>(null);
  const [days, setDays] = useState(30); // Birinchi ko'rinadigan narx — 1 oylik.
  const disc = useDiscount(); // promo-chegirma (kod kiritilgan bo'lsa): tarif narxlari arzonlashadi
  useEffect(() => {
    track('pricing_view'); trackUser('pricing_view');
    void payConfig().then(setCfg);
    void fetch('/api/ai/status').then((r) => r.json()).then((j: { enabled?: boolean }) => setAi(!!j.enabled)).catch(() => setAi(false));
  }, []);
  const ready = cfg !== null && ai !== null; // sozlamalar kelmaguncha pastki bloklar chizilmaydi: sahifa «sakramaydi»
  const live = !!cfg?.enabled;
  const demo = !live && !!cfg?.demo; // tarmoq xatosida demo tugmalari chiqmaydi
  const per = SALE_PERIODS.find((x) => x.days === days)!;
  const planOf = (id: PlanId) => SALE_PLANS.find((x) => x.id === id)!;
  const priceOf = (id: PlanId) => cfg?.periods.find((x) => x.days === days)?.prices[id] ?? periodPrice(planOf(id).monthlyUzs, days);
  const activeUntil = (id: PlanId): number | null => {
    const tr = planOf(id).tracks.filter((t) => t !== 'mocks' && t !== 'lang'); // eski General obunachisida 'lang' yozuvi yo'q, lekin Starter'da
    const us = tr.map((t) => p.planUntil[t] ?? 0);
    return us.every((u) => u > Date.now()) ? Math.min(...us) : null;
  };
  const demoOn = (id: PlanId) => planOf(id).tracks.every((t) => p.plan[t]);
  // Faol belgisi faqat foydalanuvchining eng yuqori tarifida; undan pastdagilari «tarifingizga kiradi»
  const order = PLANS_ON_SALE.map((x) => x.id);
  const top = [...order].reverse().find((id) => activeUntil(id) !== null) ?? null;
  const below = (id: PlanId) => top !== null && order.indexOf(id) < order.indexOf(top);
  return (
    <div>
      <div className="card page-head with-illo t-mint pricing-head">
        <h2 style={{ margin: 0 }}><Accent text={L('Tarif *tanlang*')} /></h2>
        <p style={{ margin: '6px 0 12px' }}>{L('Mock testlar bepul. Obuna — cheksiz darslar, AI baho va Sellzen.')}</p>
        <div className="price-tabs" role="tablist" aria-label={L('Muddat')}>
          {SALE_PERIODS.map((x) => <button key={x.days} role="tab" aria-selected={x.days === days} className={x.days === days ? 'on' : ''} onClick={() => setDays(x.days)}>{x.label}{x.note && <small> {x.note}</small>}</button>)}
        </div>
        {ready && demo && <p className="note muted">{L('Demo rejim: to‘lov hali ulanmagan.')}</p>}
        {ready && cfg && !live && !demo && <p className="note muted">{L('To‘lov ma’lumotini yuklab bo‘lmadi. Sahifani yangilang.')}</p>}
        {ready && ai === false && <p className="note muted"><Info size={14} />  {L('AI imkoniyatlari tez orada — limitlar AI yoqilgan kundan hisoblanadi.')}</p>}
        <Illo kind="star" size={124} />
      </div>

      {!ready ? <div className="card skel" role="status" aria-label={L('Yuklanmoqda…')} style={{ minHeight: 900 }} /> : <>
      {disc && live && <div className="card promo-disc" role="status"><Sparkles size={18} aria-hidden="true" /> <span><b>{L('{0}% chegirma faol', [disc.percent])}</b> · {disc.plan ? L('{0} tarifini arzonroq to‘lang — qolgan vaqt: {1}', [planOf(disc.plan as Parameters<typeof planOf>[0])?.title ?? disc.plan, leftText(disc.until)]) : L('Istalgan tarifni arzonroq to‘lang — qolgan vaqt: {0}', [leftText(disc.until)])}</span></div>}
      <div className="plans5">
        {(['free', ...PLANS_ON_SALE.map((x) => x.id)] as ('free' | PlanId)[]).map((id) => {
          const Icon = ICON[id];
          const pl = id === 'free' ? null : planOf(id);
          const price = pl ? priceOf(pl.id) : 0;
          const until = pl && pl.id === top ? activeUntil(pl.id) : null;
          const included = !!pl && below(pl.id);
          const monthlyEq = !pl || days === 30 ? null : Math.round(price / (days === 90 ? 3 : 12) / 100) * 100;
          const rec = !!pl?.recommended;
          return (
            <div key={id} className={`card plan5 t-${id}${rec ? ' rec' : ''}`}>
              {rec && <span className="rec-badge"><Sparkles size={13} /> {L('Ko‘pchilik tanlaydi')}</span>}
              <div className="p5-head">
                <span className={`blob ${TONE[id]}`}><Icon /></span>
                <div><h3>{pl ? pl.title : 'Free'}</h3><p className="p5-for">{planFor(id)}</p></div>
              </div>
              <div className="p5-price">
                {pl ? (disc && live && (!disc.plan || disc.plan === pl.id) ? <><s className="p5-old">{fmtSum(price)}</s> <b>{fmtSum(discountedPrice(price, disc.percent))}</b> {L('so‘m')} <span>/ {per.label}</span></> : <><b>{fmtSum(price)}</b> {L('so‘m')} <span>/ {per.label}</span></>) : <><b>0</b> {L('so‘m')}</>}
                {monthlyEq && <small>{L('oyiga ≈ {0} so‘m', [fmtSum(monthlyEq)])}</small>}
                {until && <span className="badge on">{L('Faol: {0} gacha', [fmtDate(until)])}</span>}
              </div>
              <ul className="p5-rows">
                {planRows(id).map((r) => { const RI = r.icon; return <li key={r.key} className={`${r.up ? 'up' : ''}${r.weak ? ' weak' : ''}`}><RI size={16} aria-hidden="true" /><span>{r.label}</span><b>{r.value}</b></li>; })}
              </ul>
              {!pl ? (top ? <p className="muted p5-inc">{L('Tarifingizga kiradi')}</p> : <a className="btn" href="#/placement">{L('Bepul boshlash')}</a>)
                : included ? <p className="muted p5-inc">{L('Tarifingizga kiradi')}</p>
                : live ? <button className={`btn${rec ? ' primary' : ''}`} onClick={() => startPurchase(pl.id, days)}>{until ? L('Uzaytirish') : L('{0} ni tanlash', [pl.title])}</button>
                : demo && <button className="btn" onClick={() => { const on = demoOn(pl.id); pl.tracks.forEach((t) => setPlan(t, !on)); }}>{demoOn(pl.id) ? L('Demo: o‘chirish') : L('Demo: yoqish')}</button>}
            </div>
          );
        })}
      </div>
      <p className="muted p5-note">{L('Yuqori tarifda pastdagilarning hammasi bor. Rangli qiymat — oldingi tarifga nisbatan qo‘shimcha.')}</p>
      {/* Oylik tariflar birinchi; qisqa muddatli ruxsat, paketlar va promo-kod — ulardan keyin (audit, 2026-12-13) */}
      <PassOffer />
      {live && <PackOffer packs={cfg?.packs ?? []} />}
      <PromoRedeem />

      <div className="card">
        <details className="fold"><summary>{L('To‘lov qanday ishlaydi')}</summary>
        <ul className="plain">
          {cfg?.methods?.tez && !cfg.methods.card ? <>
            {/* Egasi, 2026-12-18: to'lov faqat TezCheck (Click/Payme sahifasi) — karta raqami va «To'ladim» tugmasi ko'rsatilmaydi */}
            <li>{L('Tarifni tanlang — Click yoki Payme to‘lov sahifasi ochiladi. Summani tasdiqlang, obuna bir necha soniyada o‘zi yoqiladi.')}</li>
            <li>{L('To‘lovdan keyin ilovaga qayting: tabrik oynasi chiqadi. Obuna yoqilmasa, chek rasmini adminga yuboring.')}</li>
          </> : <>
            <li>{L('Ilova ko‘rsatgan karta raqamiga aynan ko‘rsatilgan summani o‘tkazing. Obuna o‘zi yoqiladi, hech narsa bosish shart emas.')}</li>
            <li>{L('Obuna yoqilmasa, «To‘ladim, lekin yoqilmadi» tugmasini bosib, chek rasmini yuboring.')}</li>
          </>}
          <li>{L('Tushunmagan joyingiz bo‘lsa, adminga yozing:')} <AdminContact admin={cfg?.admin} /></li>
          <li>{L('Obuna avtomatik yangilanmaydi — muddat tugagach, xohlasangiz qayta to‘laysiz.')}</li>
          <li>{L('Obuna hisobingizga yoziladi: boshqa qurilmada ham shu hisob bilan kirasiz.')}</li>
        </ul>
        </details>
      </div>
      </>}
    </div>
  );
}
