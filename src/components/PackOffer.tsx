// Qo'shimcha paketlar (oylik tarifi bor o'quvchiga): limit tugaganda ovoz daqiqasi / AI baholash qo'shib olinadi.
import { Plus } from 'lucide-react';
import { fmtSum, hasPaidPlan, startPurchase, type PackInfo } from '../lib/pay';
import { L } from '../i18n';

const TITLE = (p: PackInfo): string => (p.kind === 'voice' ? L('Ovozli suhbat: +{0} daqiqa', [p.qty]) : p.kind === 'writing' ? L('AI Writing baholash: +{0} ta', [p.qty]) : L('AI Speaking baholash: +{0} ta', [p.qty]));

export function PackOffer({ packs }: { packs: PackInfo[] }) {
  if (!packs.length || !hasPaidPlan()) return null;
  return (
    <section className="card packs" aria-labelledby="packs-h">
      <h3 id="packs-h"><Plus size={16} aria-hidden="true" /> {L('Limit tugadimi? Qo‘shimcha paket')}</h3>
      <p className="muted">{L('Paket muddatsiz: oylik limitingiz tugagach ishlatiladi.')}</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        {packs.map((p) => <button key={p.track} className="btn" onClick={() => startPurchase(p.track, 0)}>{TITLE(p)} · {fmtSum(p.price)} {L('so‘m')}</button>)}
      </div>
    </section>
  );
}
