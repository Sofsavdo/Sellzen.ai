import { ClipboardCheck, Mic, PenLine } from 'lucide-react';
import { Tile } from './Tile';
import { L } from '../i18n';

/** Milliy sertifikat (CEFR) bo'limlari: to'liq imtihon, yozma ish va gapirish — Mock sahifasida va Mock CEFR sahifasida. */
export function CefrTiles() {
  return (
    <div className="grid grid-2x2">
      <Tile href="#/mocks/full-cefr" icon={ClipboardCheck} tone="ink" title={L('To‘liq imtihon (Milliy sertifikat)')} text={L('Listening, Reading, Writing va Speaking — bir o‘tirishda')} />
      <Tile href="#/mocks/cefr/writing" icon={PenLine} tone="orange" title={L('Writing: 12 ta to‘plam')} text={L('1-topshiriq — xat, 2-topshiriq — insho')} badge={<span className="badge on">{L('Bepul')}</span>} />
      <Tile href="#/mocks/cefr/speaking" icon={Mic} tone="purple" title={L('Speaking: 12 ta to‘plam')} text={L('3 turdagi topshiriq, mikrofon yoki yozma')} badge={<span className="badge on">{L('Bepul')}</span>} />
    </div>
  );
}
