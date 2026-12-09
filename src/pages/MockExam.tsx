import { Illo } from '../components/Illo';
import { CefrPrep } from '../components/CefrPrep';
import { CefrTiles } from '../components/CefrTiles';
import { SatPrep } from '../components/SatPrep';
import { SatTiles } from '../components/SatTiles';
import { L } from '../i18n';

/** Mock CEFR: Multilevel formatidagi mashq testlari (Reading, Listening, Writing) — «Imtihon» bo'limida alohida. */
export function MockCefr() {
  return (
    <div>
      <div className="card page-head with-illo t-butter">
        <h2 style={{ margin: 0 }}>{L('Mock CEFR (Milliy sertifikat)')}</h2>
        <p style={{ margin: '6px 0 0' }}>{L('CEFR Multilevel formatidagi mashq testlari: taymer, avtomatik baho va izohlar.')}</p>
        <Illo kind="target" size={120} />
      </div>
      <CefrTiles />
      <CefrPrep />
    </div>
  );
}

/** Mock SAT: Digital SAT uslubidagi mashq to'plamlari. */
export function MockSat() {
  return (
    <div>
      <div className="card page-head with-illo">
        <h2 style={{ margin: 0 }}>{L('Mock SAT')}</h2>
        <p style={{ margin: '6px 0 0' }}>{L('Digital SAT uslubidagi mashq to‘plamlari: Reading and Writing va Math.')}</p>
        <Illo kind="clock" size={120} />
      </div>
      <SatTiles />
      <SatPrep />
    </div>
  );
}
