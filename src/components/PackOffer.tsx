// Qo'shimcha paketlar: limit tugaganda ovoz daqiqasi / AI baholash qo'shib olinadi.
// Ovoz daqiqalari (5 va 15 daqiqa) yonma-yon turadi va bepul o'quvchiga ham sotiladi (egasi, 2026-12-15); Writing/Speaking — faqat tarif bilan.
import { ArrowRight, Mic, PenLine, Plus, Speech } from 'lucide-react';
import { fmtSum, hasPaidPlan, startPurchase, type PackInfo } from '../lib/pay';
import { L } from '../i18n';

const TITLE = (p: PackInfo): string => (p.kind === 'voice' ? L('Ovozli suhbat: +{0} daqiqa', [p.qty]) : p.kind === 'writing' ? L('AI Writing baholash: +{0} ta', [p.qty]) : L('AI Speaking baholash: +{0} ta', [p.qty]));
const ICON = { voice: Mic, writing: PenLine, speaking: Speech } as const;

export function PackOffer({ packs }: { packs: PackInfo[] }) {
  const paid = hasPaidPlan();
  const voice = packs.filter((p) => p.kind === 'voice').sort((a, b) => a.qty - b.qty);
  const other = paid ? packs.filter((p) => p.kind !== 'voice') : [];
  if (!voice.length && !other.length) return null;
  return (
    <section className="card packs" aria-labelledby="packs-h">
      <div className="packs-head"><div>
        <h3 id="packs-h"><Plus size={17} aria-hidden="true" /> {paid ? L('Limit tugadimi? Qo‘shimcha paket') : L('Ustoz bilan gaplashish uchun daqiqa')}</h3>
        <p className="muted">{paid ? L('Paket muddatsiz: oylik limitingiz tugagach ishlatiladi.') : L('Tarifsiz ham ishlaydi. Daqiqalar muddatsiz.')}</p>
      </div></div>
      {voice.length > 0 && <div className="packs-duo">
        {voice.map((p) => (
          <button key={p.track} type="button" className="pack-duo" aria-label={`${L('Sotib olish')}: ${TITLE(p)} · ${fmtSum(p.price)} ${L('so‘m')}`} onClick={() => startPurchase(p.track, 0)}>
            <span className="pack-icon voice"><Mic size={19} aria-hidden="true" /></span>
            <b>{L('{0} daqiqa', [p.qty])}</b>
            <strong>{fmtSum(p.price)} <small>{L('so‘m')}</small></strong>
            <span className="pack-duo-cta">{L('Sotib olish')}</span>
          </button>
        ))}
      </div>}
      {other.length > 0 && <div className="packs-grid">
        {other.map((p) => {
          const Icon = ICON[p.kind];
          return <article key={p.track} className="pack-option">
            <span className={`pack-icon ${p.kind}`}><Icon size={19} aria-hidden="true" /></span>
            <div className="pack-info"><b>{TITLE(p)}</b><strong>{fmtSum(p.price)} <small>{L('so‘m')}</small></strong></div>
            <button type="button" className="pack-buy" aria-label={`${L('Sotib olish')}: ${TITLE(p)} · ${fmtSum(p.price)} ${L('so‘m')}`} onClick={() => startPurchase(p.track, 0)}><ArrowRight size={18} aria-hidden="true" /></button>
          </article>;
        })}
      </div>}
    </section>
  );
}
