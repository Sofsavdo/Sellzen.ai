import { CalendarCheck, ArrowRight, Play } from 'lucide-react';
import { trackUser } from '../lib/track';
import { startRun, type RunTask } from '../lib/planRun';
import { ALL_NODES, nodeById, skillNodeTitle, topicOfNode } from '../content/curriculum/inventory';
import { ALL_LESSONS, nextIeltsLesson, nextSatLesson } from '../content/lessons';
import { loadAdaptive } from '../lib/adaptive/store';
import { useEffect, useState } from 'react';
import { adjustMinutes, loadLog, recordPlanned, review } from '../lib/planLog';
import { localDayKey } from '../lib/adaptive/store';
import { buildDailyPlan } from '../lib/dailyPlan';
import { GOALS, MINUTES, loadPrefs, savePrefs, weekStart, weeklyLessonTarget, type PlanPrefs } from '../lib/planPrefs';
import { loadSkills } from '../lib/skillCheck';
import { loadProgress } from '../lib/lessons';
import { setTarget } from '../lib/store';
import { useProfile } from '../lib/store';
import { dueMistakes } from '../lib/mistakes';
import { openExamTab } from '../lib/examTab';
import { L } from '../i18n';
import { FreeLeft } from './DailyLimit';
import { T, useGeDict } from '../lang/courseDict';

export const ERR_UZ: Record<string, string> = {
  'G.tense': L('zamonlar'), 'G.article': L('artikllar'), 'G.preposition': L('predloglar'), 'G.sva': L('ega-kesim moslashuvi'), 'G.word_order': L('so‘z tartibi'), 'G.modal': L('modal fe’llar'),
  'G.conditional': L('shart gaplar'), 'G.plural': L('ko‘plik'), 'G.pronoun': L('olmoshlar'), 'G.quantifier': L('miqdor'), 'G.passive': L('majhul nisbat'), 'G.relative_clause': L('nisbiy gaplar'),
  'G.comparison': L('taqqoslash'), 'G.gerund_infinitive': L('gerund/infinitiv'), 'G.complex_structure': L('murakkab tuzilmalar'), 'V.word_choice': L('so‘z tanlash'), 'V.spelling': L('imlo'),
  'R.inference': L('xulosa chiqarish (Reading)'), 'R.detail': L('tafsilotni topish (Reading)'), 'R.main_idea': L('asosiy g‘oya (Reading)'),
  'L.detail': L('tafsilotni eshitish (Listening)'), 'L.gist': L('umumiy mazmun (Listening)'), 'L.distractor': L('chalg‘ituvchi javoblar (Listening)'),
  'V.collocation': L('so‘z birikmalari'), 'V.form': L('so‘z shakli'), 'P.stress': L('urg‘u'), 'P.phoneme': L('tovushlar talaffuzi'), 'P.intonation': L('ohang'),
  'S.hesitation': L('to‘xtalib qolish (Speaking)'), 'S.fluency': L('ravonlik (Speaking)'), 'S.coherence': L('fikrni bog‘lash (Speaking)'),
  'W.coherence': L('bog‘lanish (Writing)'), 'W.task_response': L('topshiriqqa javob (Writing)'), 'W.organisation': L('tuzilish (Writing)'), 'W.sentence_variety': L('gap xilma-xilligi (Writing)'),
};

/** "Today's plan": built only from the learner's real placement level and answered items; never invented numbers. */
export function PlanCard() {
  const p = useProfile();
  if (!p.level) {
    return (
      <section className="card"><h3><CalendarCheck size={18} />  {L('Bugungi reja')}</h3>
        <p className="muted">{L('Reja sizning real darajangizga qurilishi uchun avval daraja testini topshiring.')}</p>
        <a className="btn sm primary" href="#/placement">{L('Darajani aniqlash')} <ArrowRight size={14} /></a>
      </section>
    );
  }
  return <PlanBody />;
}

/** Separate component so its hooks always run in the same order (the level check above returns early). */
function PlanBody() {
  useGeDict();
  const p = useProfile();
  const [prefs, setPrefs] = useState<PlanPrefs>(() => loadPrefs());
  const [edit, setEdit] = useState(false);
  const [full, setFull] = useState(false);
  const [showAllTasks, setShowAllTasks] = useState(false);
  const mistakesDue = dueMistakes().length;
  const skills = loadSkills();
  const examDate = p.examDate ? new Date(p.examDate).getTime() : undefined;
  const saved = loadAdaptive();
  const today = localDayKey(Date.now());
  const rv = review(loadLog(), saved.mastery, today);
  const load = adjustMinutes(prefs.minutes, rv);
  const minutes = full ? prefs.minutes : load.minutes;
  const { tasks: plan } = buildDailyPlan({ level: p.level!, saved, prefs: { ...prefs, minutes }, skills, examDate, now: Date.now() });
  const planKey = plan.map((t) => t.nodeId).join(',');
  useEffect(() => { trackUser('plan_open'); }, []); // creator voronkasi: shaxsiy reja ochildi (kuniga bir marta sanaladi)
  useEffect(() => { recordPlanned(today, planKey ? planKey.split(',') : []); }, [today, planKey]);
  // Analytics 2.0: bugungi rejadagi barcha vazifalar bugun bajarilgan bo'lsa — plan_done (kuniga bir marta sanaladi)
  const plannedToday = loadLog()[today] ?? [];
  const planDone = plannedToday.length > 0 && plannedToday.every((id) => saved.mastery[id]?.lastDay === today);
  useEffect(() => { if (planDone) trackUser('plan_done'); }, [planDone]);
  const weekTarget = weeklyLessonTarget(prefs.minutes);
  const since = weekStart();
  const lp = loadProgress();
  const weekDone = Object.values(lp).filter((x) => x.passedAt && x.passedAt >= since).length;
  const update = (np: PlanPrefs) => { setPrefs(np); savePrefs(np); };
  const rows = plan.map((t) => {
    const node = nodeById(t.nodeId);
    const isVocab = node?.skill === 'vocabulary';
    const skillTitle = skillNodeTitle(t.nodeId);
    const lesson = ALL_LESSONS.find((x) => `ge.lesson.${x.lesson.id}` === t.nodeId);
    const title = lesson ? L('Dars: {0}', [T(lesson.lesson.titleUz)]) : skillTitle ?? (isVocab ? L('So‘z boyligi · {0}', [node!.level]) : (topicOfNode(t.nodeId) ?? t.nodeId));
    const href = lesson ? `#/learn/${lesson.lesson.id}` : node?.skill === 'reading' ? '#/mocks/reading' : node?.skill === 'listening' ? '#/mocks/listening' : isVocab ? '#/games' : '#/grammar';
    return { t, title, href, lessonId: lesson?.lesson.id };
  });
  // IELTS maqsadli o'quvchiga har kuni 1 ta IELTS kursi darsi (imtihon ko'nikmasi) — General English darslariga qo'shimcha
  const ie = prefs.goal === 'ielts' ? nextIeltsLesson(lp, p.level) : undefined;
  const ieRow = ie ? { href: `#/learn/${ie.lesson.id}`, title: L('IELTS darsi: {0}', [T(ie.lesson.titleUz)]), lessonId: ie.lesson.id, minutes: ie.lesson.minutes } : null;
  // SAT maqsadli o'quvchiga ham har kuni 1 ta SAT kursi darsi (General English emas, imtihon darsligi)
  const sa = prefs.goal === 'sat' ? nextSatLesson(lp) : undefined;
  const saRow = sa ? { href: `#/learn/${sa.lesson.id}`, title: L('SAT darsi: {0}', [T(sa.lesson.titleUz)]), lessonId: sa.lesson.id, minutes: sa.lesson.minutes } : null;
  /** Bir bosishda: xatolar (bo'lsa) → reja vazifalari ketma-ket; pastdagi panel keyingisiga olib boradi. */
  const runTasks: RunTask[] = [
    ...(mistakesDue > 0 ? [{ href: '#/mistakes', title: L('Xatolar ustida ishlash') }] : []),
    ...rows.map((r) => ({ href: r.href, title: r.title, lessonId: r.lessonId })),
    ...(ieRow ? [{ href: ieRow.href, title: ieRow.title, lessonId: ieRow.lessonId }] : []),
    ...(saRow ? [{ href: saRow.href, title: saRow.title, lessonId: saRow.lessonId }] : []),
    ...(prefs.goal === 'sat' ? [{ href: '#/exam', title: L('SAT mashqi') }] : []),
    ...(prefs.goal === 'cefr' ? [{ href: '#/cefr', title: L('CEFR Multilevel') }] : []),
  ];
  const cardRows: { key: string; title: string; href: string; meta: string; exam?: boolean }[] = [
    ...(mistakesDue > 0 ? [{ key: 'mistakes', title: L('Xatolar ustida ishlash · {0} ta', [mistakesDue]), href: '#/mistakes', meta: L('5 daq') }] : []),
    ...(ieRow ? [{ key: 'ielts', title: ieRow.title, href: ieRow.href, meta: `${ieRow.minutes} ${L('daq')}` }] : []),
    ...(saRow ? [{ key: 'sat', title: saRow.title, href: saRow.href, meta: `${saRow.minutes} ${L('daq')}` }] : []),
    ...(prefs.goal === 'sat' ? [{ key: 'sat-practice', title: L('SAT mashqi'), href: '#/exam', meta: L('Bugungi mashq'), exam: true }] : []),
    ...(prefs.goal === 'cefr' ? [{ key: 'cefr-practice', title: L('CEFR Multilevel'), href: '#/cefr', meta: L('Bugungi mashq') }] : []),
    ...rows.map(({ t, title, href }) => ({ key: t.nodeId, title, href, meta: `${t.minutes} ${L('daq')}` })),
  ];
  const begin = () => { const g = rows.find((r) => r.href === '#/grammar'); if (g) { try { sessionStorage.setItem('bandly.nextTopic', g.title); } catch { /* */ } } startRun(runTasks); };
  return (
    <section className="card plan-today">
      <div className="plan-head"><h3><CalendarCheck size={18} />  {L('Bugungi reja')} <span className="pill">{plan.reduce((s, t) => s + t.minutes, 0)}  {L('daqiqa')}</span></h3><button type="button" className="linkbtn" onClick={() => setEdit((e) => !e)}>{edit ? L('Yopish') : L('Sozlash')}</button></div>
      {runTasks.length > 0 && <button type="button" className="btn primary plan-go" onClick={begin}><Play size={16} />  {L('Rejani boshlash')} · {L('{0} ta vazifa', [runTasks.length])}</button>}
      <p className="plan-line">{L('{0} daq', [plan.reduce((s, t) => s + t.minutes, 0)])} · {L('Haftada {0}/{1} dars', [weekDone, weekTarget])}<FreeLeft course="ge" /></p>
      {edit && (
        <div className="q">
          <p><b>{L('Maqsadingiz')}</b></p>
          <p className="row">{GOALS.map((g) => <button key={g.id} type="button" className={`chipbtn ${prefs.goal === g.id ? 'on' : ''}`} onClick={() => update({ ...prefs, goal: g.id })}>{g.labelUz}</button>)}</p>
          <p><b>{L('Kuniga qancha vaqt ajrata olasiz?')}</b></p>
          <p className="row">{MINUTES.map((m) => <button key={m} type="button" className={`chipbtn ${prefs.minutes === m ? 'on' : ''}`} onClick={() => update({ ...prefs, minutes: m })}>{m}  {L('daq')}</button>)}</p>
          {prefs.goal !== 'general' && (
            <p className="row"><label>{L('Imtihon sanasi:')} <input type="date" value={p.examDate ?? ''} onChange={(e) => setTarget(p.target, e.target.value || null)} /></label></p>
          )}
          <p className="muted" style={{ fontSize: 13 }}>{L('Haftalik maqsad: kuniga {0} daqiqa × 5 kun ÷ ~12 daqiqalik dars = {1} ta dars.', [prefs.minutes, weekTarget])}</p>
        </div>
      )}
      {load.lowered && !full && <button type="button" className="plan-lowered" title={L('Oxirgi {0} kunda rejaning {1}% i bajarildi', [rv.days, Math.round((rv.rate ?? 0) * 100)])} onClick={() => setFull(true)}>{L('To‘liq reja')}</button>}
      {plan.length === 0 && <p className="muted">{L('Bugun uchun yangi vazifa topilmadi. Grammar bo‘limida mashq qilib ko‘ring.')}</p>}
      <div className="stack">
        {cardRows.slice(0, showAllTasks ? cardRows.length : 2).map(({ key, title, href, meta, exam }) => (
          <a key={key} className="path-step" href={href} onClick={() => { if (exam) openExamTab('sat'); if (href === '#/grammar') { try { sessionStorage.setItem('bandly.nextTopic', title); } catch { /* ignore */ } } }}>
            <b>{title}</b><span>{meta}</span>
          </a>
        ))}
      </div>
      {cardRows.length > 2 && <button type="button" className="plan-more linkbtn" onClick={() => setShowAllTasks((show) => !show)}>{showAllTasks ? L('Kamroq ko‘rsatish') : L('Yana {0} ta vazifa', [cardRows.length - 2])}</button>}
    </section>
  );
}
