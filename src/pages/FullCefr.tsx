// To'liq CEFR (Milliy sertifikat) imtihoni simulyatsiyasi: Listening → Reading → Writing → Speaking bir o'tirishda.
// Rasmiy imtihon emas va rasmiy ball berilmaydi: har bo'lim natijasi o'z mezoni bo'yicha ko'rsatiladi.
import { ArrowRight, CheckCircle2, Circle, ClipboardCheck, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { CEFR_WRITING } from '../content/cefrProductive';
import { listeningTests, readingTests } from '../content/mockTests';
import { loadFullCefr, pickCefrTests, saveFullCefr, type FullCefrState } from '../lib/fullCefr';
import { loadResults } from '../lib/storage';
import { fullMockAllowed, noteFullMockStarted } from '../lib/fullMockGate';
import { useProfile } from '../lib/store';
import { LockCard } from '../components/Gate';
import { L } from '../i18n';

export default function FullCefr() {
  const [st, setSt] = useState<FullCefrState | null>(loadFullCefr());
  const results = loadResults();
  const profile = useProfile();

  const start = () => {
    if (!fullMockAllowed('cefr', profile)) return;
    noteFullMockStarted('cefr', profile);
    const { listeningId, readingId } = pickCefrTests(results);
    // Yozma va og'zaki to'plam: o'quvchi eng kam ishlagan raqam (har imtihonda yangisi)
    const used = results.filter((r) => /CEFR (yozma ish|gapirish)/.test(r.title)).length;
    const s: FullCefrState = { startedAt: Date.now(), setId: CEFR_WRITING[used % CEFR_WRITING.length]!.id, listeningId, readingId };
    saveFullCefr(s); setSt(s);
  };
  const reset = () => { saveFullCefr(null); setSt(null); };
  const patch = (p: Partial<FullCefrState>) => { const n = { ...st!, ...p }; saveFullCefr(n); setSt(n); };

  if (!st && !fullMockAllowed('cefr', profile)) return <LockCard track="exam" reason={L('Birinchi to‘liq mock bepul edi. Keyingi to‘liq imtihonlar va batafsil tahlil Premium tarifida; bo‘limma-bo‘lim mashqlar bepul.')} />;
  if (!st) {
    return (
      <div className="stage">
        <div className="stage-center">
          <span className="eyebrow"><ClipboardCheck size={15} />  {L('Imtihon simulyatsiyasi')}</span>
          <h2 className="say">{L('Milliy sertifikat (CEFR) tartibida bir o‘tirishda')}</h2>
          <p className="lead" style={{ maxWidth: 620 }}><b>{L('Listening → Reading → Writing → Speaking')}</b>{L('. Imtihondagi vaqtlar bilan.')}</p>
          <ul className="rules">
            <li>{L('Listening: 35 savol, 45 daqiqa · Reading: 35 savol, 60 daqiqa.')}</li>
            <li>{L('Writing: 2 topshiriq, 60 daqiqa · Speaking: 3 turdagi topshiriq, 15 daqiqa.')}</li>
            <li>{L('Telefonni o‘chiring, naushnik taqing va to‘xtamasdan bajaring. Bu mashq: rasmiy ball berilmaydi.')}</li>
          </ul>
          <button className="btn primary lg" onClick={start}>{L('Imtihonni boshlash')} <ArrowRight size={18} /></button>
        </div>
      </div>
    );
  }

  const LT = listeningTests.find((t) => t.id === st.listeningId)!;
  const R = readingTests.find((t) => t.id === st.readingId)!;
  const since = (kind: 'reading' | 'listening', title: string) => results.find((r) => r.kind === kind && r.title === title && Date.parse(r.date) >= st.startedAt);
  const rl = since('listening', LT.title), rr = since('reading', R.title);
  const parts = [
    { name: 'Listening', sub: L('35 savol · {0} daqiqa', [LT.minutes]), href: `#/mocks/listening/${LT.id}`, done: !!rl, score: rl ? `${rl.correct}/${rl.total}` : null },
    { name: 'Reading', sub: L('35 savol · {0} daqiqa', [R.minutes]), href: `#/mocks/reading/${R.id}`, done: !!rr, score: rr ? `${rr.correct}/${rr.total}` : null },
    { name: 'Writing', sub: L('2 topshiriq · 60 daqiqa'), href: '#/mocks/cefr/writing', done: !!st.writingDone, score: st.writingPassed ? L('{0} topshiriq talabga javob berdi', [st.writingPassed]) : null, skip: () => patch({ writingDone: true }) },
    { name: 'Speaking', sub: L('3 turdagi topshiriq · 15 daqiqa'), href: '#/mocks/cefr/speaking', done: !!st.speakingDone, score: st.speakingPct !== undefined ? L('fikrlar qamrovi {0}%', [st.speakingPct]) : null, skip: () => patch({ speakingDone: true }) },
  ];
  const doneN = parts.filter((x) => x.done).length;
  const next = parts.find((x) => !x.done);
  return (
    <div>
      <div className="card">
        <span className="eyebrow"><ClipboardCheck size={15} />  {L('Milliy sertifikat (CEFR)')}</span>
        <h2 style={{ margin: '4px 0' }}>{doneN === 4 ? L('Imtihon yakunlandi') : L('Imtihon davom etmoqda')}</h2>
        <div className="bar"><i style={{ width: `${(doneN / 4) * 100}%` }} /></div>
        <p className="evidence">{doneN}/4  {L('bo‘lim')}</p>
      </div>
      {parts.map((x) => (
        <section key={x.name} className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {x.done ? <CheckCircle2 size={22} className="ok" /> : <Circle size={22} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>{x.name}</b>
            <p className="evidence" style={{ margin: 0 }}>{x.sub}{x.score ? ` · ${x.score}` : ''}</p>
          </div>
          <a className={`btn sm${next === x ? ' primary' : ''}`} href={x.href}>{x.done ? L('Qayta') : L('Boshlash')}</a>
          {!x.done && x.skip && <button className="btn sm" onClick={x.skip}>{L('Bajardim')}</button>}
        </section>
      ))}
      {doneN === 4 && (
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Natijalar')}</h3>
          <ul>{parts.map((x) => <li key={x.name}><b>{x.name}</b>: {x.score ?? '—'}</li>)}</ul>
          <p className="evidence">{L('Bu mashq simulyatsiyasi: rasmiy Milliy sertifikat bali hisoblanmaydi. Reading va Listening natijasi to‘g‘ri javoblar soni bilan ko‘rsatiladi.')}</p>
        </section>
      )}
      <button className="btn" style={{ marginTop: 12 }} onClick={reset}><RotateCcw size={14} />  {L('Qaytadan boshlash')}</button>
    </div>
  );
}
