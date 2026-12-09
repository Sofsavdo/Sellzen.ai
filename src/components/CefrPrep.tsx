import { BookOpen, Headphones } from 'lucide-react';
import { UZ_MULTILEVEL as F } from '../content/examFormats';
import { listeningTests, readingTests } from '../content/mockTests';
import { loadResults } from '../lib/storage';
import { L } from '../i18n';

/** Barcha CEFR mashq testlari: keyingi topshirilmagani katta tugma, qolganlari raqamli qator (✓ — topshirilgan). */
function CefrSet({ kind, icon, label, meta }: { kind: 'reading' | 'listening'; icon: React.ReactNode; label: (n: number) => string; meta: string }) {
  const tests = (kind === 'reading' ? readingTests : listeningTests).filter((t) => t.exam === 'cefr');
  const done = new Set(loadResults().filter((r) => r.kind === kind).map((r) => r.title));
  if (!tests.length) return null;
  const next = Math.max(0, tests.findIndex((t) => !done.has(t.title)));
  return (
    <div>
      <a className="path-step" href={`#/mocks/${kind}/${tests[next]!.id}`}><b>{icon}  {label(next + 1)}</b><span>{meta}</span></a>
      {tests.length > 1 && <p className="row" style={{ marginTop: 6 }}>{tests.map((t, i) => <a key={t.id} className={`chipbtn ${i === next ? 'on' : ''}`} href={`#/mocks/${kind}/${t.id}`} aria-label={label(i + 1)}>{i + 1}{done.has(t.title) ? ' ✓' : ''}</a>)}</p>}
    </div>
  );
}

/** CEFR Multilevel (Uzbekistan): verified format + preparation tools. No official materials are reproduced and no Multilevel score is invented. */
export function CefrPrep() {
  return (
    <div>
      <details className="card fold">
        <summary><h3 style={{ display: 'inline', margin: 0 }}>{F.nameUz}</h3></summary>
        <div className="stack">
          {F.sections.map((x) => (
            <div key={x.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line)' }}>
              <span><b>{x.nameUz}</b> <span className="muted">· {x.items.value}</span></span><b>{x.minutes.value}  {L('daq')}</b>
            </div>
          ))}
        </div>
        <p style={{ marginTop: 10 }}><b>{L('Ball chegaralari (')}{F.scoring.value.scale}):</b> {F.scoring.value.cutoffs.map((c) => `${c.level}: ${c.range}`).join(' · ')}</p>
        <details className="fold"><summary className="muted" style={{ fontSize: 13 }}>{L('Manbalar va izohlar')}</summary>
        <ul className="muted" style={{ fontSize: 13 }}>{F.notesUz.map((n) => <li key={n}>{n}</li>)}</ul>
        <p className="muted" style={{ fontSize: 13 }}>{L('Manbalar:')} {F.sources.map((x, i) => <span key={x.url}>{i ? ' · ' : ''}<a href={x.url} target="_blank" rel="noreferrer">{x.title}</a></span>)}</p>
        </details>
      </details>

      <div className="card">
        <h3>{L('Tayyorgarlik')}</h3>
        <div className="stack">
          <CefrSet kind="reading" icon={<BookOpen size={16} />} label={(n) => L('O‘qish — mashq testi {0}', [n])} meta={L('35 savol · 60 daqiqa · B1→C1 matnlar · bepul')} />
          <CefrSet kind="listening" icon={<Headphones size={16} />} label={(n) => L('Tinglab tushunish — mashq testi {0}', [n])} meta={L('35 savol · 45 daqiqa · 5 qism, turli talaffuzlar · bepul')} />
        </div>
      </div>
    </div>
  );
}
