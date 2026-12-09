// To'liq Digital SAT simulyatsiyasi: 4 ta vaqtli modul + tanaffus. Rasmiy imtihon emas; SAT bali taxmin qilinmaydi (faqat to'g'ri javoblar va mavzular bo'yicha natija).
import { ArrowRight, Clock, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DIGITAL_SAT as F } from '../content/examFormats';
import { ItemView } from '../components/LessonItem';
import { BREAK_MIN, SAT_MODULES, bankOf, loadFullSat, pickModules, saveFullSat, type FullSatState } from '../lib/fullSat';
import { checkItem } from '../lib/lessons';
import { saveResult } from '../lib/storage';
import { L } from '../i18n';
import { fullMockAllowed, noteFullMockStarted } from '../lib/fullMockGate';
import { useProfile } from '../lib/store';
import { LockCard } from '../components/Gate';

const mmss = (ms: number): string => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export default function FullSat() {
  const [st, setSt] = useState<FullSatState | null>(loadFullSat());
  const profile = useProfile();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const put = (s: FullSatState | null) => { saveFullSat(s); setSt(s); };

  const start = () => { if (!fullMockAllowed('sat', profile)) return; noteFullMockStarted('sat', profile); put({ startedAt: Date.now(), picks: pickModules(Math.random), step: 0, moduleEndsAt: Date.now() + SAT_MODULES[0]!.minutes * 60_000, answers: {} }); };
  const finishModule = () => {
    if (!st) return;
    const next = st.step + 1;
    if (next >= SAT_MODULES.length) {
      // yakun: natija tarixiga
      const tot = SAT_MODULES.reduce((a, m) => { const bank = bankOf(m); const ans = st.answers[m.id] ?? []; return a + st.picks[m.id]!.filter((bi, k) => checkItem(bank[bi]!.item, ans[k])).length; }, 0);
      saveResult({ kind: 'practice', title: L('To‘liq SAT mock'), correct: tot, total: SAT_MODULES.reduce((a, m) => a + m.questions, 0) });
      put({ ...st, step: next, moduleEndsAt: null });
    } else if (SAT_MODULES[st.step]!.id === 'rw2') put({ ...st, step: next, moduleEndsAt: null, breakEndsAt: Date.now() + BREAK_MIN * 60_000 });
    else put({ ...st, step: next, moduleEndsAt: Date.now() + SAT_MODULES[next]!.minutes * 60_000 });
  };
  const startAfterBreak = () => { if (st) put({ ...st, breakEndsAt: null, moduleEndsAt: Date.now() + SAT_MODULES[st.step]!.minutes * 60_000 }); };
  // Vaqt tugasa — modul o'zi topshiriladi
  useEffect(() => { if (st && st.moduleEndsAt && now >= st.moduleEndsAt) finishModule(); }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!st && !fullMockAllowed('sat', profile)) return <LockCard track="exam" reason={L('Birinchi to‘liq mock bepul edi. Keyingi to‘liq imtihonlar va batafsil tahlil Premium tarifida; bo‘limma-bo‘lim mashqlar bepul.')} />;
  if (!st) {
    return (
      <div className="stage">
        <div className="stage-center">
          <h2 className="say">{L('Digital SAT: to‘liq mock')}</h2>
          <p className="lead" style={{ maxWidth: 620 }}>{L('4 ta vaqtli modul: Reading and Writing (2 × 27 savol, 32 daqiqa) va Math (2 × 22 savol, 35 daqiqa), orasida 10 daqiqa tanaffus.')}</p>
          <ul className="rules">
            <li>{L('Jami {0} savol, {1} daqiqa. Vaqt tugasa, modul o‘zi topshiriladi.', [F.totals.questions, F.totals.minutes])}</li>
            <li>{L('Savollar har safar yangicha aralashtiriladi. Modullar moslashmaydi va SAT bali taxmin qilinmaydi: faqat to‘g‘ri javoblar va mavzular bo‘yicha natija ko‘rsatiladi.')}</li>
          </ul>
          <button className="btn primary lg" onClick={start}>{L('Imtihonni boshlash')} <ArrowRight size={18} /></button>
        </div>
      </div>
    );
  }

  if (st.breakEndsAt) {
    const left = st.breakEndsAt - now;
    return (
      <div className="stage"><div className="stage-center">
        <h2 className="say">{L('Tanaffus')}</h2>
        <p className="lead"><Clock size={18} />  <b>{mmss(left)}</b></p>
        <button className="btn primary lg" onClick={startAfterBreak}>{left > 0 ? L('Tanaffusni tugatish') : L('Math modullarini boshlash')} <ArrowRight size={18} /></button>
      </div></div>
    );
  }

  if (st.step >= SAT_MODULES.length) {
    const rows = SAT_MODULES.map((m) => { const bank = bankOf(m); const ans = st.answers[m.id] ?? []; const ok = st.picks[m.id]!.filter((bi, k) => checkItem(bank[bi]!.item, ans[k])).length; return { m, ok }; });
    const byDomain = new Map<string, { ok: number; n: number }>();
    for (const m of SAT_MODULES) { const bank = bankOf(m); const ans = st.answers[m.id] ?? []; st.picks[m.id]!.forEach((bi, k) => { const d = bank[bi]!.domain; const e = byDomain.get(d) ?? { ok: 0, n: 0 }; e.n++; if (checkItem(bank[bi]!.item, ans[k])) e.ok++; byDomain.set(d, e); }); }
    return (
      <div>
        <section className="card">
          <h2 style={{ marginTop: 0 }}>{L('Imtihon yakunlandi')}</h2>
          <ul>{rows.map(({ m, ok }) => <li key={m.id}><b>{m.name}</b>: {ok} / {m.questions}</li>)}</ul>
          <h3>{L('Mavzular bo‘yicha')}</h3>
          <ul>{[...byDomain].map(([d, v]) => <li key={d}>{d}: {v.ok} / {v.n} ({Math.round((100 * v.ok) / v.n)}%)</li>)}</ul>
          <p className="evidence">{L('Bu mashq simulyatsiyasi: SAT bali taxmin qilinmaydi. Rasmiy ball uchun College Board’ning bepul Bluebook testlaridan foydalaning.')}</p>
          <button className="btn" onClick={() => put(null)}><RotateCcw size={14} />  {L('Qaytadan boshlash')}</button>
        </section>
      </div>
    );
  }

  const m = SAT_MODULES[st.step]!;
  const bank = bankOf(m);
  const ans = st.answers[m.id] ?? [];
  const left = (st.moduleEndsAt ?? now) - now;
  const setAns = (k: number, v: unknown) => { const a = [...ans]; a[k] = v as never; put({ ...st, answers: { ...st.answers, [m.id]: a } }); };
  return (
    <div>
      <section className="card" style={{ position: 'sticky', top: 8, zIndex: 5 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <b>{L('Modul {0} / {1}', [st.step + 1, SAT_MODULES.length])} · {m.name}</b>
          <span className={left < 120_000 ? 'bad' : ''}><Clock size={16} />  <b>{mmss(left)}</b></span>
        </div>
      </section>
      {st.picks[m.id]!.map((bi, k) => (
        <section key={bi} className="card">
          <p className="evidence" style={{ margin: 0 }}>{k + 1}. {bank[bi]!.domain}</p>
          <ItemView item={bank[bi]!.item} value={ans[k]} revealed={false} onChange={(v) => setAns(k, v)} />
        </section>
      ))}
      <button className="btn primary next-step" onClick={finishModule}>{st.step === SAT_MODULES.length - 1 ? L('Imtihonni yakunlash') : L('Modulni topshirish')} →</button>
    </div>
  );
}
