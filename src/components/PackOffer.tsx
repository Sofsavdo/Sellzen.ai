// Qo'shimcha paketlar (oylik tarifi bor o'quvchiga): limit tugaganda ovoz daqiqasi / AI baholash qo'shib olinadi.
import { ArrowRight, Mic, PenLine, Plus, Speech } from 'lucide-react';
import { fmtSum, hasPaidPlan, startPurchase, type PackInfo } from '../lib/pay';
import { L } from '../i18n';

const TITLE = (p: PackInfo): string => (p.kind === 'voice' ? L('Ovozli suhbat: +{0} daqiqa', [p.qty]) : p.kind === 'writing' ? L('AI Writing baholash: +{0} ta', [p.qty]) : L('AI Speaking baholash: +{0} ta', [p.qty]));
const ICON = { voice: Mic, writing: PenLine, speaking: Speech } as const;

export function PackOffer({ packs }: { packs: PackInfo[] }) {
  if (!packs.length || !hasPaidPlan()) return null;
  return (
    <section className="card packs" aria-labelledby="packs-h">
      <div className="packs-head"><div><h3 id="packs-h"><Plus size={17} aria-hidden="true" /> {L('Limit tugadimi? Qo‘shimcha paket')}</h3><p className="muted">{L('Paket muddatsiz: oylik limitingiz tugagach ishlatiladi.')}</p></div></div>
      <div className="packs-grid">
        {packs.map((p) => {
          const Icon = ICON[p.kind];
          return <article key={p.track} className="pack-option">
            <span className={`pack-icon ${p.kind}`}><Icon size={19} aria-hidden="true" /></span>
            <div className="pack-info"><b>{TITLE(p)}</b><strong>{fmtSum(p.price)} <small>{L('so‘m')}</small></strong></div>
            <button type="button" className="pack-buy" aria-label={`${L('Sotib olish')}: ${TITLE(p)} · ${fmtSum(p.price)} ${L('so‘m')}`} onClick={() => startPurchase(p.track, 0)}><ArrowRight size={18} aria-hidden="true" /></button>
          </article>;
        })}
      </div>
    </section>
  );
}
