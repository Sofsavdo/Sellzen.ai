import { PromoBar } from '../components/PromoBar';
import { Accent } from '../components/Accent';
import { ArrowRight, CheckCircle2, Lock, Sparkles } from 'lucide-react';
import { Fragment } from 'react';
import { QuestsCard } from '../components/QuestsCard';
import { UNITS } from '../content/lessons';
import { isUnlocked, loadProgress, nextLesson } from '../lib/lessons';
import { useProfile } from '../lib/store';
import { FreeLeft } from '../components/DailyLimit';
import { L } from '../i18n';
import { T, useGeDict } from '../lang/courseDict';

/** General English: boshqa til kurslari kabi oddiy xarita — daraja → bo'lim → darslar ro'yxati (2026-12-04, egasi: «roadmap o'yin» paneli olib tashlandi). */
export default function Learn() {
  useGeDict();
  const p = useProfile();
  const progress = loadProgress();
  const all = UNITS.flatMap((u) => u.lessons);
  const next = nextLesson(UNITS, progress, p.level);
  const nextLessonObj = next ? all.find((l) => l.id === next.lessonId) : undefined;
  const passed = all.filter((l) => progress[l.id]?.passedAt).length;
  const levels = [...new Set(UNITS.map((u) => u.level))];
  const jump = (lv: string) => document.getElementById(`ge-lv-${lv}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="lang-map ge-map">
      <PromoBar />
      <section className="card page-head">
        <h2 style={{ margin: 0 }}><Accent text={L('General *English*')} /></h2>
        <p className="muted" style={{ margin: '6px 0 12px' }}>{passed}/{all.length}  {L('dars ·')} {p.level ? L('darajangiz {0}', [p.level]) : <a href="#/placement">{L('darajani aniqlash')}</a>}<FreeLeft course="ge" /></p>
        {next && nextLessonObj && <a className="btn primary lg lang-today" href={`#/learn/${next.lessonId}`}><span className="lt-txt"><small>{progress[next.lessonId]?.passedAt ? L('Takrorlash') : L('Bugungi dars')}</small><b>{T(nextLessonObj.titleUz)}</b></span> <ArrowRight size={18} aria-hidden="true" /></a>}
        <div className="chips" role="navigation" aria-label={L('Daraja')} style={{ marginTop: 12 }}>
          {levels.map((lv) => <button key={lv} type="button" className={`chip ${p.level === lv ? 'on' : ''}`} onClick={() => jump(lv)}>{lv}{p.level === lv ? L(' · siz') : ''}</button>)}
        </div>
      </section>
      {p.level && <QuestsCard />}
      {UNITS.map((u, ui) => {
        const done = u.lessons.filter((l) => progress[l.id]?.passedAt).length;
        return (
          <Fragment key={u.id}>
            {u.level !== UNITS[ui - 1]?.level && <h3 className="lang-level-h" id={`ge-lv-${u.level}`}>{L('{0} daraja', [u.level])}</h3>}
            <section className="card lang-module" aria-labelledby={`u-${u.id}`}>
              <h3 id={`u-${u.id}`}>{T(u.titleUz)} <span className="muted" style={{ fontSize: 13, fontWeight: 600 }}>· {done}/{u.lessons.length}</span></h3>
              <ol className="lesson-list">
                {u.lessons.map((l, i) => {
                  const open = isUnlocked(u, i, progress, { units: UNITS, level: p.level });
                  const pr = progress[l.id]; const ok = !!pr?.passedAt;
                  const inner = (
                    <>
                      <span className="lr-ico" aria-hidden="true">{ok ? <CheckCircle2 size={22} /> : open ? <Sparkles size={20} /> : <Lock size={18} />}</span>
                      <span className="lr-main"><b>{i + 1}. {T(l.titleUz)}</b><small>{T(l.objectiveUz)}</small></span>
                      <span className="lr-meta">{ok ? `${Math.round(pr!.best * 100)}%` : `${l.minutes} ${L('daq')}`}</span>
                    </>
                  );
                  return <li key={l.id}>{open ? <a className={`lesson-row${ok ? ' done' : ''}`} href={`#/learn/${l.id}`}>{inner}</a> : <div className="lesson-row locked" aria-disabled="true">{inner}</div>}</li>;
                })}
              </ol>
            </section>
          </Fragment>
        );
      })}
    </div>
  );
}
