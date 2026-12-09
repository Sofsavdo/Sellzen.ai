import { ClipboardCheck } from 'lucide-react';
import { Tile } from './Tile';
import { L } from '../i18n';

/** Digital SAT: to'liq vaqtli mock (4 modul) — Mock sahifasida va Mock SAT sahifasida. */
export function SatTiles() {
  return (
    <div className="grid grid-2x2">
      <Tile href="#/mocks/full-sat" icon={ClipboardCheck} tone="ink" title={L('To‘liq SAT mock')} text={L('4 ta vaqtli modul: Reading and Writing va Math, 134 daqiqa')} badge={<span className="badge on">{L('Bepul')}</span>} />
    </div>
  );
}
