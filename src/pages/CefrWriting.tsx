// Milliy sertifikat (CEFR Multilevel) — yozma ish mashqi: 12 ta to'plam, har birida 1-topshiriq (xat, 100–150 so'z) va 2-topshiriq (insho, 200–250 so'z).
import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CEFR_WRITING } from '../content/cefrProductive';
import { LessonWrite } from '../components/LessonWrite';
import { markFullCefr, loadFullCefr } from '../lib/fullCefr';
import { saveResult } from '../lib/storage';
import { L } from '../i18n';

const MIN = 60;
const mmss = (s: number): string => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export default function CefrWriting() {
  const full = loadFullCefr();
  const [set, setSet] = useState(() => Math.max(0, CEFR_WRITING.findIndex((s) => s.id === full?.setId)));
  const [left, setLeft] = useState<number | null>(null); // 60 daqiqalik taymer — ixtiyoriy
  const [passed, setPassed] = useState<Record<string, boolean>>({});
  useEffect(() => { if (left === null) return; const t = setInterval(() => setLeft((x) => (x === null ? x : Math.max(0, x - 1))), 1000); return () => clearInterval(t); }, [left === null]);
  const cur = CEFR_WRITING[set]!;
  const done = (n: 1 | 2) => {
    const k = `${cur.id}-${n}`;
    if (passed[k]) return;
    const next = { ...passed, [k]: true }; setPassed(next);
    saveResult({ kind: 'practice', title: L('CEFR yozma ish: {0}-topshiriq ({1}-to‘plam)', [n, cur.id]), correct: 1, total: 1 });
    const both = !!next[`${cur.id}-1`] && !!next[`${cur.id}-2`];
    markFullCefr({ writingPassed: (loadFullCefr()?.writingPassed ?? 0) + 1, ...(both ? { writingDone: true } : {}) });
  };
  return (
    <div>
      <div className="card">
        <h2 style={{ margin: 0 }}>{L('CEFR yozma ish')}</h2>
        <p className="evidence">{L('2 ta topshiriq: 1-topshiriq — xat (100–150 so‘z), 2-topshiriq — insho (200–250 so‘z). Imtihonda ikkalasiga 60 daqiqa beriladi. Tekshiruv qoidaviy: hajm, tuzilma va ma’lum xatolar.')}</p>
        <div className="lvl-tabs" role="tablist" aria-label={L('To‘plam')}>
          {CEFR_WRITING.map((s, i) => <button key={s.id} role="tab" aria-selected={set === i} className={set === i ? 'on' : ''} onClick={() => setSet(i)}>{s.id}</button>)}
        </div>
        {left === null
          ? <button className="btn sm" onClick={() => setLeft(MIN * 60)}><Clock size={14} />  {L('60 daqiqalik taymerni yoqish')}</button>
          : <p className="dl-timer"><Clock size={16} />  <b>{mmss(left)}</b></p>}
      </div>
      <section className="card" key={`t1-${cur.id}`}>
        <h3 style={{ marginTop: 0 }}>{L('1-topshiriq')}</h3>
        <LessonWrite task={cur.t1} onDone={() => done(1)} />
      </section>
      <section className="card" key={`t2-${cur.id}`}>
        <h3 style={{ marginTop: 0 }}>{L('2-topshiriq')}</h3>
        <LessonWrite task={cur.t2} onDone={() => done(2)} />
      </section>
    </div>
  );
}
