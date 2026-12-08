import { Accent } from '../components/Accent';
import { ArrowRight, BookOpen, Calculator, ClipboardCheck, Headphones, History, Mic, PenLine } from 'lucide-react';
import { hasTrack } from '../lib/entitlement';
import { useState } from 'react';
import { Tile } from '../components/Tile';
import { useProfile } from '../lib/store';
import { CefrPrep } from '../components/CefrPrep';
import { CefrTiles } from '../components/CefrTiles';
import { SatPrep } from '../components/SatPrep';
import { SatTiles } from '../components/SatTiles';
import { Illo } from '../components/Illo';
import { takeExamTab, type ExamTab } from '../lib/examTab';
import { L } from '../i18n';
import { GuestMockResume } from '../components/GuestMockResume';

const skills = [
  { href: '#/exam/reading', icon: BookOpen, tone: 'blue', title: 'Reading', text: L('Matn va savollar, taymer, dalil izohlari'), free: true },
  { href: '#/exam/listening', icon: Headphones, tone: 'red', title: 'Listening', text: L('Tabiiy ovozli audio, forma va test savollari'), free: true },
  { href: '#/exam/writing', icon: PenLine, tone: 'orange', title: 'Writing', text: L('Task 1 va Task 2, taymer, tekshiruv va AI baho'), free: false },
  { href: '#/exam/speaking', icon: Mic, tone: 'purple', title: 'Speaking', text: L('Jonli ovozli suhbat: Part 1, 2, 3'), free: false },
] as const;

export default function Exam() {
  const p = useProfile();
  const [tab, setTab] = useState<ExamTab>(takeExamTab);
  return (
    <div>
      <div className="card page-head with-illo t-butter">
        <h2><Accent text={L('*Mock* testlar')} /> {hasTrack(p, 'exam') && <span className="badge on">{p.planUntil.exam ? L('Obuna faol') : L('Demo')}</span>}</h2>
        <p style={{ margin: '4px 0 6px' }}>{L('Reading va Listening bepul. Writing va Speaking AI baho bilan — tarifda.')}</p>
        <div className="seg seg-dark" role="tablist" aria-label={L('Imtihon')}>
          {(['ielts', 'cefr', 'sat'] as const).map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{k === 'cefr' ? 'CEFR' : k.toUpperCase()}</button>)}
        </div>
        <Illo kind="target" size={128} />
      </div>
      <GuestMockResume />
      {tab === 'ielts' && (
        <div className="grid grid-2x2">
          <Tile href="#/mocks/full" icon={ClipboardCheck} tone="ink" title={L('To‘liq imtihon')} text={L('Listening, Reading, Writing va Speaking — bir o‘tirishda')} />
          {skills.map((s) => <Tile key={s.href} href={s.href} icon={s.icon} tone={s.tone} title={s.title} text={s.text} badge={s.free ? <span className="badge on">{L('Bepul')}</span> : !hasTrack(p, 'exam') && <span className="badge">{L('Tarifda')}</span>} />)}
        </div>
      )}
      {tab === 'cefr' && <CefrTiles />}
      {tab === 'cefr' && <CefrPrep />}
      {tab === 'sat' && <SatTiles />}
      {tab === 'sat' && <SatPrep />}
      {/* Natijalar tarixi va hisoblagich — kerak bo'lsa ochiladi (pastda, yopiq qatorlar) */}
      <div className="card more-opts" style={{ marginTop: 14 }}>
        <a className="more-link" href="#/results"><History size={16} />  <span>{L('Natijalar tarixi')}</span><ArrowRight size={16} /></a>
        <a className="more-link" href="#/tools"><Calculator size={16} />  <span>{L('Band kalkulyatori')}</span><ArrowRight size={16} /></a>
      </div>
    </div>
  );
}
