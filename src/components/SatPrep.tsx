import { useMemo, useState } from 'react';
import { DIGITAL_SAT as F } from '../content/examFormats';
import { SAT_MATH, SAT_RW, type SatItem } from '../content/satPractice';
import { checkItem, type ItemAnswer } from '../lib/lessons';
import { addXp } from '../lib/store';
import { ItemView } from './LessonItem';
import { DailyLimit } from './DailyLimit';
import { requestUnlock } from '../lib/freeQuota';
import { L } from '../i18n';

function Batch({ items, title, onNext }: { items: SatItem[]; title: string; onNext?: () => void }) {
  const [ans, setAns] = useState<ItemAnswer[]>([]);
  const [done, setDone] = useState(false);
  const correct = items.filter((x, i) => checkItem(x.item, ans[i])).length;
  const byDomain = [...new Set(items.map((x) => x.domain))].map((d) => {
    const idx = items.map((x, i) => (x.domain === d ? i : -1)).filter((i) => i >= 0);
    return { d, ok: idx.filter((i) => checkItem(items[i]!.item, ans[i])).length, n: idx.length };
  });
  return (
    <div>
      <h3>{title}</h3>
      {items.map((x, i) => (
        <div key={i}>
          <p className="muted" style={{ fontSize: 12, margin: '10px 0 0' }}>{x.domain}</p>
          <ItemView item={x.item} value={ans[i]} revealed={done} onChange={(v) => setAns((a) => { const n = [...a]; n[i] = v; return n; })} />
        </div>
      ))}
      {!done
        ? <button className="btn primary" style={{ marginTop: 12 }} disabled={!ans.some((a) => a !== undefined)} onClick={() => { setDone(true); addXp(correct * 2); }}>{L('Natijani ko‘rish')}</button>
        : (
          <div style={{ marginTop: 12 }}>
            <p className="row"><span className="pill">{correct}/{items.length}  {L('to‘g‘ri')}</span>{byDomain.map((b) => <span key={b.d} className="pill" style={{ whiteSpace: 'normal' }}>{b.d}: {b.ok}/{b.n}</span>)}</p>
            <p className="row">
              <button className="btn" onClick={() => { setAns([]); setDone(false); }}>{L('Qayta ishlash')}</button>
              {onNext && <button className="btn primary" onClick={onNext}>{L('Keyingi to‘plam')}</button>}
            </p>
          </div>
        )}
    </div>
  );
}

const PAGE = 10;

/** Savollar ro'yxati: mavzu bo'yicha filtr + 10 tadan to'plamlar. "Hammasi"da mavzular navbat bilan aralashtiriladi. */
function Practice({ items, title }: { items: SatItem[]; title: string }) {
  const domains = useMemo(() => [...new Set(items.map((x) => x.domain))], [items]);
  const [domain, setDomain] = useState<string>('all');
  const [page, setPage] = useState(0);
  const list = useMemo(() => {
    if (domain !== 'all') return items.filter((x) => x.domain === domain);
    const groups = domains.map((d) => items.filter((x) => x.domain === d));
    const out: SatItem[] = [];
    for (let i = 0; out.length < items.length; i++) for (const g of groups) if (g[i]) out.push(g[i]!);
    return out;
  }, [items, domains, domain]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const batch = list.slice(cur * PAGE, cur * PAGE + PAGE);
  return (
    <div>
      <p className="row"><span className="muted">{L('Mavzu:')}</span>
        {['all', ...domains].map((d) => (
          <button key={d} type="button" className={`chipbtn ${domain === d ? 'on' : ''}`} onClick={() => { setDomain(d); setPage(0); }}>{d === 'all' ? L('Hammasi') : d} ({d === 'all' ? items.length : items.filter((x) => x.domain === d).length})</button>
        ))}
      </p>
      <p className="row"><span className="muted">{L('To‘plam (10 savoldan):')}</span>
        {Array.from({ length: pages }, (_, i) => (
          <button key={i} type="button" className={`chipbtn ${cur === i ? 'on' : ''}`} onClick={() => setPage(i)}>{i + 1}</button>
        ))}
      </p>
      <Batch key={`${domain}-${cur}`} items={batch} title={`${title} · ${cur + 1}/${pages}`} onNext={cur + 1 < pages ? () => setPage(cur + 1) : undefined} />
    </div>
  );
}

/** Digital SAT: verified structure + Sellzen's ORIGINAL practice items. No SAT score is estimated. */
export function SatPrep() {
  const [set, setSetState] = useState<'rw' | 'math' | null>(null);
  const [limitAt, setLimitAt] = useState<number | null>(null);
  // Bepul tarif: har bir SAT to'plami — "dars"; kuniga bittasi yangi ochiladi (ochilgani doim ochiq)
  const setSet = (v: 'rw' | 'math') => { setLimitAt(null); void requestUnlock('sat', `sat-${v}`).then((r) => { if (r.ok) setSetState(v); else { setSetState(null); setLimitAt(r.resetAt); } }); };
  return (
    <div>
      <details className="card fold">
        <summary><h3 style={{ display: 'inline', margin: 0 }}>{L('Digital SAT tuzilishi')}</h3></summary>
        <p className="muted" style={{ fontSize: 13 }}>{L('Rasmiy College Board sahifalari {0} sanasida tekshirildi.', [F.verifiedAt])}</p>
        <div className="stack">
          {F.sections.map((s) => (
            <div key={s.nameUz} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line)' }}>
              <span><b>{s.nameUz}</b> <span className="muted">· {s.questions}  {L('savol · {0}', [s.modules])}</span></span><b>{s.minutes}  {L('daq')}</b>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line)' }}><span>{L('Jami (bo‘limlar orasida {0} daqiqa tanaffus)', [F.totals.breakMin])}</span><b>{F.totals.questions}  {L('savol · {0} daq', [F.totals.minutes])}</b></div>
        </div>
        <p style={{ marginTop: 10 }}>{F.adaptiveUz}</p>
        <p><b>{L('Ball:')}</b>  {L('umumiy')} {F.scores.total}, {F.scores.section}.</p>
        <p className="muted">{F.passagesUz}</p>
        <p><b>{L('Bo‘limlar mazmuni:')}</b></p>
        <ul>{F.domains.map((d) => <li key={d.name}><b>{d.section === 'rw' ? 'R&W' : 'Math'} · {d.name}</b> <span className="muted">— {d.uz}</span></li>)}</ul>
        <ul className="muted" style={{ fontSize: 13 }}>{F.notesUz.map((n) => <li key={n}>{n}</li>)}</ul>
        <p className="muted" style={{ fontSize: 13 }}>{L('Manbalar:')} {F.sources.map((x, i) => <span key={x.url}>{i ? ' · ' : ''}<a href={x.url} target="_blank" rel="noreferrer">{x.title}</a></span>)}</p>
            </details>
      <div className="card">
        <h3>{L('Mashq')}</h3>
        <p className="row">
          <button type="button" className={`chipbtn ${set === 'rw' ? 'on' : ''}`} onClick={() => setSet('rw')}>{L('Reading and Writing · {0} savol', [SAT_RW.length])}</button>
          <button type="button" className={`chipbtn ${set === 'math' ? 'on' : ''}`} onClick={() => setSet('math')}>{L('Math · {0} savol', [SAT_MATH.length])}</button>
        </p>
        {limitAt !== null && <DailyLimit course="sat" resetAt={limitAt} back="#/exam" />}
        {set === 'rw' && <Practice key="rw" items={SAT_RW} title={L('Reading and Writing')} />}
        {set === 'math' && <Practice key="math" items={SAT_MATH} title={L('Math')} />}
      </div>
    </div>
  );
}
