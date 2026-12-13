import { ArrowRight, Check, CheckCircle2, Gift, Lock, Sparkles, Volume2 } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { COURSES, lessonById, lessonsOf } from '../content/course';
import { splitSession, buildReview, dueCards, examDone, EXAM_PASS_PCT, examId, examItems, examOpen, hangulCheck, GOETHE_ID, GOETHE_MIN_LESSONS, GOETHE_PASS_PCT, goetheOpen, hasExam, isDone, isUnlocked, MOCK_FULL_ID, MOCK_FULL_MIN_LESSONS, MOCK_FULL_MINUTES, MOCK_FULL_N, MOCK_ID, MOCK_MIN_LESSONS, MOCK_SECTION_N, mockFullOpen, mockItems, mockOpen, mockScore, nextLesson, PASS_PCT, readiness, REVIEW_MIN, weakCards } from '../lang/session';
import { loadProgress, markDone, saveProgress, savePlan, skillPct, todayMinutes } from '../lang/store';
import { dayKey, displayStreak } from '../lib/game';
import { getProfile, useProfile } from '../lib/store';
import { hasLangAccess } from '../lib/entitlement';
import { isLangLocked, isModuleLocked, tierOf, tierOfLesson, type LangAccess } from '../lang/access';
import { isOpen, useUnlock } from '../lang/unlock';
import { LangUnlock } from '../lang/ui/Unlock';
import { getAccount } from '../lib/account';
import { recorderSupported } from '../lib/voiceTurn';
import { Placement } from '../lang/ui/Placement';
import { Annotated, readAnn, writeAnn } from '../lang/ui/Annotated';
import { Reference } from '../lang/ui/Reference';
import { LANG_TEXT } from '../lang/ui/langText';
import { defaultSession, partKey, Player, type FinishResult } from '../lang/ui/Player';
import { playAudio, preloadAudio, unlockAudio } from '../lang/audio';
import { isSilent } from '../lang/silent';
import type { Exercise, LangCourse, LangLesson, LangModule, Skill } from '../lang/types';
import { track } from '../lib/track';
import { getLang, L } from '../i18n';
import { Flag } from '../components/Flags';
import '../lang/lang.css';
import { courseDictPending, ensureCourseDict, localize, useCourseDictVersion } from '../lang/courseDict';

const KO = COURSES.ko;
const DE = COURSES.de;
const RU = COURSES.ru;
const TR = COURSES.tr;
const go = (h: string) => { window.location.hash = h; };
/** Til yo'li: til('ko') → #/til/ko, til('de', 'review') → #/til/de/review */
/** «1) … 2) … 3) …» bitta paragrafda bo'lsa — tartibli ro'yxat (aks holda null). */
const numbered = (t: string): string[] | null => { const parts = t.split(/(?:^|\s)\d\)\s+/).map((x) => x.trim()).filter(Boolean); return parts.length >= 2 && /^\s*1\)\s/.test(t) ? parts : null; };
const til = (id: string, sub?: string): string => '#/til/' + id + (sub ? '/' + sub : '');
const HCHECK_PCT = 85;
/** Shu tildagi huquq: full — «Tillar»/All Access/Premium (hamma tillar); a1/a2 — shu til do'stlar yoki to'lov bilan ochilgan. Qulf faqat admin LANG_PAYWALL=2 qilganda ishlaydi. */
const useLangAccess = (course: LangCourse): LangAccess => {
  const p = useProfile();
  const [, tick] = useState(0);
  const { s } = useUnlock();
  // Server sozlamasi (LANG_PAYWALL) yuklanishi kechiksa ham qulf holati to'g'rilanadi
  useEffect(() => { void import('../lib/pay').then((m) => m.payConfig()).then(() => tick((n) => n + 1)).catch(() => undefined); }, []);
  return { full: hasLangAccess(p) || !!s?.full, a1: isOpen(s, course.id, 'a1'), a2: isOpen(s, course.id, 'a2') };
};
/** Nemis kursi hamma uchun ochiq. */
const DE_LIVE = true;
/** Rus kursi hamma uchun ochiq. */
const RU_LIVE = true;
/** Turk kursi hamma uchun ochiq. */
const TR_LIVE = true;

/** #/til — tillar markazi; #/til/ko — kurs xaritasi; #/til/ko/<dars> — dars. */
export default function Course({ hash }: { hash: string }) {
  return <><h1 className="sr-only">{L('Tillar')}</h1><Screens hash={hash} /></>;
}

function Screens({ hash }: { hash: string }) {
  const m = hash.match(/^#\/til(?:\/([a-z]{2}))?(?:\/([\w.-]+))?$/);
  const lang = m?.[1]; const lessonId = m?.[2];
  useCourseDictVersion(); // kurs lug'ati yuklanganda qayta chiziladi
  const raw = lang === 'ko' ? KO : lang === 'de' && DE_LIVE ? DE : lang === 'ru' ? RU : lang === 'tr' && TR_LIVE ? TR : null;
  if (raw) ensureCourseDict(raw.id);
  if (raw && courseDictPending(raw.id)) return <div className="page-loading" role="status" aria-label={L('Yuklanmoqda…')}><div className="card skel" /><div className="card skel" /></div>;
  // Interfeys tili o'zbekcha bo'lmasa — tushuntirish, ma'no va topshiriqlar shu tilda (o'rganilayotgan til matni o'zgarmaydi)
  const course = raw ? localize(raw) : null;
  if (lang === 'ko' && lessonId === 'check') return <HangulCheck course={course!} />;
  if (course && lessonId === 'review') return <ReviewScreen course={course} />;
  if (lang === 'ko' && lessonId === 'placement') return <Placement course={course!} onDone={go} />;
  if (lang === 'ko' && lessonId === 'ref') return <Reference course={course!} onGo={go} />;
  if (lang === 'ko' && lessonId === 'mock') return <MockScreen course={course!} />;
  if (lang === 'ko' && lessonId === 'mock-full') return <MockScreen course={course!} full />;
  if (lang === 'de' && DE_LIVE && lessonId === 'mock') return <GoetheScreen course={course!} />;
  if (course && lessonId?.startsWith('exam-')) { const mod = course.modules.find((x) => x.id === lessonId.slice(5)); if (mod && hasExam(course, mod)) return <ExamGate course={course} mod={mod} />; }
  if (course && lessonId) { const l = lessonById(course, lessonId); if (l) return <LessonScreen key={l.id} course={course} lesson={l} />; }
  if (course) return <CourseMap course={course} />;
  return <Hub />;
}

const pctOf = (c: LangCourse): number => { const p = loadProgress(c.id); const ls = lessonsOf(c); return Math.round((100 * ls.filter((l) => isDone(p, l.id)).length) / ls.length); };

/** Tez kunda chiqadigan tillar (hozir hammasi ochiq: nemis, rus, turk; arab vaqtincha rejadan chiqarilgan). «Xabar bering» bosishlari anonim hisoblanadi (Admin → O'sish): talab shu bilan o'lchanadi. */
const SOON = [
  { code: 'ru', lang: 'ru', title: () => L('Rus tili'), chip: () => L('Tez kunda') },
  { code: 'tr', lang: 'tr', title: () => L('Turk tili'), chip: () => L('Tez kunda') },
  // Arab tili vaqtincha rejadan chiqarilgan (egasi qarori, 2026-12-03): kutish kartasi ko'rsatilmaydi.
] as const;

function SoonCard({ code, title, chip }: (typeof SOON)[number]) {
  const key = `bandly.langwait.${code}`;
  const [waited, setWaited] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  return (
    <section className="card lang-card soon" aria-labelledby={`${code}-t`}>
      <Flag code={code} className="lang-flagimg" />
      <div className="lang-main">
        <h3 id={`${code}-t`}>{title()} <span className="chip">{chip()}</span></h3>
      </div>
      <button type="button" className="btn" disabled={waited} onClick={() => { track(`lang_waitlist_${code}`); try { localStorage.setItem(key, '1'); } catch { /* xotira yopiq */ } setWaited(true); }}>{waited ? <><Check size={16} aria-hidden="true" /> {L('Qayd etildi')}</> : L('Xabar bering')}</button>
    </section>
  );
}

function Hub() {
  const pct = pctOf(KO);
  return (
    <div className="lang-hub">
      <section className="card page-head"><h2>{L('Tillar')}</h2><p className="muted">{L('Har kuni 10–15 daqiqa: o‘qish, tinglash, gapirish, yozish.')}</p></section>
      <section className="card lang-card" aria-labelledby="en-t">
        <Flag code="en" className="lang-flagimg" />
        <div className="lang-main">
          <h3 id="en-t">{L('Ingliz tili')}</h3>
          <p className="muted">{L('General English · IELTS · CEFR · SAT')}</p>
        </div>
        <button type="button" className="btn primary" onClick={() => go('#/learn')}>{L('Ochish')} <ArrowRight size={16} aria-hidden="true" /></button>
      </section>
      {DE_LIVE && (
        <section className="card lang-card" aria-labelledby="de-t">
          <Flag code="de" className="lang-flagimg" />
          <div className="lang-main">
            <h3 id="de-t">{L('Nemis tili')}</h3>
            <p className="muted">{L('Noldan B2 gacha · {0} ta dars · kasb modullari', [lessonsOf(DE).length])}</p>
            <div className="pbar slim" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pctOf(DE)} aria-label={L('Kurs bo‘yicha')}><i style={{ width: `${pctOf(DE)}%` }} /></div>
          </div>
          <button type="button" className="btn primary" onClick={() => { track('lang_view_de'); go('#/til/de'); }}>{pctOf(DE) ? L('Davom etish') : L('Boshlash')} <ArrowRight size={16} aria-hidden="true" /></button>
        </section>
      )}
      <section className="card lang-card" aria-labelledby="ko-t">
        <Flag code="ko" className="lang-flagimg" />
        <div className="lang-main">
          <h3 id="ko-t">{L('Koreys tili')}</h3>
          <p className="muted">{L('Hangul’dan B2 gacha · {0} ta dars', [lessonsOf(KO).length])}</p>
          <div className="pbar slim" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={L('Kurs bo‘yicha')}><i style={{ width: `${pct}%` }} /></div>
        </div>
        <button type="button" className="btn primary" onClick={() => { track('lang_view_ko'); go('#/til/ko'); }}>{pct ? L('Davom etish') : L('Boshlash')} <ArrowRight size={16} aria-hidden="true" /></button>
      </section>
      {RU_LIVE && getLang() !== 'ru' && ( // rus tilidagi interfeysda rus tili kursi ko'rsatilmaydi
        <section className="card lang-card" aria-labelledby="ru-t">
          <Flag code="ru" className="lang-flagimg" />
          <div className="lang-main">
            <h3 id="ru-t">{L('Rus tili')}</h3>
            <p className="muted">{L('Kirill alifbosidan B2 gacha · {0} ta dars', [lessonsOf(RU).length])}</p>
            <div className="pbar slim" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pctOf(RU)} aria-label={L('Kurs bo‘yicha')}><i style={{ width: `${pctOf(RU)}%` }} /></div>
          </div>
          <button type="button" className="btn primary" onClick={() => { track('lang_view_ru'); go('#/til/ru'); }}>{pctOf(RU) ? L('Davom etish') : L('Boshlash')} <ArrowRight size={16} aria-hidden="true" /></button>
        </section>
      )}
      {TR_LIVE && (
        <section className="card lang-card" aria-labelledby="tr-t">
          <Flag code="tr" className="lang-flagimg" />
          <div className="lang-main">
            <h3 id="tr-t">{L('Turk tili')}</h3>
            <p className="muted">{L('Alifbodan B2 gacha · {0} ta dars', [lessonsOf(TR).length])}</p>
            <div className="pbar slim" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pctOf(TR)} aria-label={L('Kurs bo‘yicha')}><i style={{ width: `${pctOf(TR)}%` }} /></div>
          </div>
          <button type="button" className="btn primary" onClick={() => { track('lang_view_tr'); go('#/til/tr'); }}>{pctOf(TR) ? L('Davom etish') : L('Boshlash')} <ArrowRight size={16} aria-hidden="true" /></button>
        </section>
      )}
      {SOON.filter((t) => !(RU_LIVE && t.code === 'ru') && !(TR_LIVE && t.code === 'tr')).map((t) => <SoonCard key={t.code} {...t} />)}
    </div>
  );
}

function CourseMap({ course }: { course: LangCourse }) {
  const p = useMemo(() => loadProgress(course.id), [course]);
  const next = nextLesson(course, p);
  const access = useLangAccess(course);
  const hangulDone = course.id !== 'ko' || course.modules[0]!.lessons.every((l) => isDone(p, l.id));
  return (
    <div className="lang-map">
      <section className="card page-head">
        <h2 lang={course.id}>{course.nativeName} <span className="muted">· {LANG_TEXT[course.id].name()}</span></h2>
        <p className="muted">{L('Har dars 6–10 daqiqa: yangi so‘zlar, eshitish, o‘qish va yozish. Mashqlar har safar yangicha tuziladi.')}</p>
        {next && <button type="button" className="btn primary lg lang-today" onClick={() => go(til(course.id, next.id))}><span className="lt-txt"><small>{isDone(p, next.id) ? L('Takrorlash') : L('Bugungi dars')}</small><b>{next.titleUz}</b></span> <ArrowRight size={18} aria-hidden="true" /></button>}
        {isSilent(course.id) && <p className="muted silent-note">{L('Bu kursda ovoz hali qo‘shilmagan: hozircha o‘qish, yozish va suhbat mashqlari. Ovoz tez orada qo‘shiladi.')}</p>}
        {!hangulDone && <p className="muted skip-line">{L('Hangul’ni bilasizmi?')} <button type="button" className="link-btn" onClick={() => go(til(course.id, 'check'))}>{L('Qisqa tekshiruvdan o‘ting')}</button></p>}
      </section>
      {course.id === 'ko' && <PlanCard course={course} />}
      {course.id === 'ko' && <section className="card ref-link"><button type="button" className="btn" onClick={() => go(til(course.id, 'ref'))}>{L('Ma’lumotnoma: grammatika va lug‘at')} <ArrowRight size={16} aria-hidden="true" /></button></section>}
      {course.id === 'ko' && <ReadinessCard course={course} />}
      {course.id === 'de' && <GoetheCard course={course} />}
      <ReviewCard course={course} />
      <SkillsCard course={course} />
      {course.modules.map((mod, mi) => (
        <Fragment key={mod.id}>
        {!mod.optional && !!mod.level && mod.level !== course.modules[mi - 1]?.level && <h3 className="lang-level-h">{L('{0} daraja', [mod.level])}</h3>}
        {mod.optional && !course.modules[mi - 1]?.optional && <section className="card"><h3>{L('Kasb bo‘yicha qo‘shimcha modullar')}</h3><p className="muted">{L('Ixtiyoriy: asosiy kurs (A1–A2) tugagach ochiladi. O‘zingizga kerak kasbni tanlang — modullar bir-biriga bog‘liq emas.')}</p></section>}
        <section className="card lang-module" aria-labelledby={`m-${mod.id}`}>
          <h3 id={`m-${mod.id}`}>{mod.titleUz}</h3>
          <p className="muted">{mod.descUz}</p>
          <ol className="lesson-list">
            {mod.lessons.map((l) => {
              const seq = isUnlocked(course, p, l.id); const done = isDone(p, l.id); const best = p.done[l.id]?.best;
              // Shart faqat navbati kelgan darsda ko'rinadi (oldingi darslar tugagach): undan oldin hech qanday belgi, narx yoki shart yo'q
              const pro = seq && isLangLocked(course, l.id, p, access); const open = seq && !pro;
              return (
                <li key={l.id}>
                  <button type="button" className={`lesson-row${done ? ' done' : ''}${open ? '' : ' locked'}${pro ? ' pro' : ''}`} disabled={!seq} onClick={() => go(til(course.id, l.id))}>
                    <span className="lr-ico" aria-hidden="true">{done ? <CheckCircle2 size={22} /> : pro ? <Gift size={19} /> : open ? <Sparkles size={20} /> : <Lock size={18} />}</span>
                    <span className="lr-main"><b>{l.titleUz}</b><small>{l.canDoUz}</small></span>
                    <span className="lr-meta">{done ? `${best}%` : p.done[partKey(l.id)] ? `1/2 · ${L('davom eting')}` : L('2 × 4 daq')}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {hasExam(course, mod) && <ExamRow course={course} mod={mod} />}
        </section>
        </Fragment>
      ))}
    </div>
  );
}

function LessonScreen({ course, lesson }: { course: LangCourse; lesson: LangLesson }) {
  const [stage, setStage] = useState<'intro' | 'play' | 'between' | 'done'>('intro');
  const [ann, setAnn] = useState(readAnn);
  const [res, setRes] = useState<{ pct: number; passed: boolean; xp: number } | null>(null);
  useEffect(() => { preloadAudio(course.id); }, [course.id]);
  // Dars ikki qismga bo'linadi (har biri ≈ 4 daqiqa): sessiya bir marta quriladi va ikkiga kesiladi
  const [plan, setPlan] = useState<{ parts: Exercise[][]; at: number; carry?: { ok: number; total: number }; first?: FinishResult } | null>(null);
  const begin = () => { unlockAudio(); const parts = splitSession(defaultSession(course, lesson)).filter((x) => x.length > 0); setPlan({ parts, at: 0 }); setStage('play'); };
  const p = loadProgress(course.id);
  const access = useLangAccess(course);
  const open = isUnlocked(course, p, lesson.id);
  const all = lessonsOf(course); const idx = all.findIndex((l) => l.id === lesson.id);
  const nxt = all[idx + 1];
  // Avval ketma-ketlik: navbati kelmagan darsda oddiy «oldingi darsdan keyin» xabari (shart va narx bu yerda ko'rsatilmaydi)
  if (open && isLangLocked(course, lesson.id, p, access)) { const t = tierOfLesson(course, lesson.id); return <LangUnlock course={course} tier={t === 'a1' ? 'a1' : 'a2'} />; }
  if (!open) return <div className="card"><p>{L('Bu dars oldingi darsdan keyin ochiladi.')}</p><button type="button" className="btn" onClick={() => go(til(course.id))}>{L('Xaritaga qaytish')}</button></div>;
  if (stage === 'play' && plan) {
    const two = plan.parts.length > 1;
    return <Player key={plan.at} course={course} lesson={lesson} build={() => plan.parts[plan.at]!} part={two ? { n: (plan.at + 1) as 1 | 2, ...(plan.carry ? { carry: plan.carry } : {}) } : undefined} onExit={() => go(til(course.id))}
      onFinished={(r) => {
        if (two && plan.at === 0) { setPlan({ ...plan, carry: { ok: r.ok, total: r.total }, first: r }); setStage('between'); return; }
        setRes(r); setStage('done');
      }} />;
  }
  if (stage === 'between' && plan) {
    return (
      <div className="card lang-between">
        <div className="done-ring ok">1/2</div>
        <h2>{L('1-qism tugadi!')}</h2>
        <p className="muted">{L('Yaxshi ish. Dam oling yoki davom eting: 2-qism ham taxminan 4 daqiqa.')}</p>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button type="button" className="btn primary lg" onClick={() => { unlockAudio(); setPlan({ ...plan, at: 1 }); setStage('play'); }}>{L('2-qism')} <ArrowRight size={18} aria-hidden="true" /></button>
          <button type="button" className="btn" onClick={() => go(til(course.id))}>{L('Keyinroq')}</button>
        </div>
        <p className="muted small">{L('Keyinroq qaytsangiz, dars boshidan, lekin allaqachon o‘rganganlaringiz qisqaroq o‘tadi.')}</p>
      </div>
    );
  }
  if (stage === 'done' && res) {
    return (
      <div className="card lang-done">
        <div className={`done-ring ${res.passed ? 'ok' : 'bad'}`}>{res.pct}%</div>
        <h2>{res.passed ? L('Dars o‘tildi!') : L('Yana bir urinib ko‘ring')}</h2>
        <p className="muted">{res.passed ? L('Siz endi: {0}', [lesson.canDoUz]) : L('Keyingi darsni ochish uchun kamida {0}% kerak.', [PASS_PCT])}</p>
        <p className="muted">{`+${res.xp}`} {'XP'}</p>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          {res.passed && nxt && <button type="button" className="btn primary lg" onClick={() => go(til(course.id, nxt.id))}>{L('Keyingi dars')} <ArrowRight size={18} aria-hidden="true" /></button>}
          <button type="button" className="btn" onClick={() => { setRes(null); begin(); }}>{L('Qayta mashq')}</button>
          <button type="button" className="btn" onClick={() => go(til(course.id))}>{L('Xarita')}</button>
        </div>
      </div>
    );
  }
  const learned = isDone(p, lesson.id); // qayta kirganlarga tushuntirish yig'iq turadi
  const explain = lesson.blocks.map((b, k) => (
    <section className="card" key={k}>
      {b.title && <h3><Annotated text={b.title} show={ann && course.id === 'ko'} /></h3>}
      {b.body.map((t, j) => { const steps = numbered(t); return steps ? <ol key={j} className="intro-steps">{steps.map((x, n) => <li key={n}><Annotated text={x} show={ann && course.id === 'ko'} /></li>)}</ol> : <p key={j}><Annotated text={t} show={ann && course.id === 'ko'} /></p>; })}
    </section>
  ));
  const annToggle = (
    <label className="ann-toggle"><input type="checkbox" checked={ann} onChange={(e) => { setAnn(e.target.checked); writeAnn(e.target.checked); }} /> {LANG_TEXT[course.id].ann()}</label>
  );
  const start = <button type="button" className="btn primary lg" onClick={begin}>{L('Boshlash')} <ArrowRight size={18} aria-hidden="true" /></button>;
  return (
    <div className="lang-intro">
      <section className="card">
        <p className="eyebrow">{L('Dars {0} · 2 qism, har biri 4 daqiqa', [idx + 1])}</p>
        <h2>{lesson.titleUz}</h2>
        <p className="canDo"><Check size={18} aria-hidden="true" /> {L('Dars oxirida')}: {lesson.canDoUz}</p>
        {learned && start}
      </section>
      {lesson.blocks.length > 0 && course.id === 'ko' && annToggle}
      {learned ? <details className="intro-details"><summary>{L('Tushuntirishni qayta ko‘rish')}</summary>{explain}</details> : explain}
      {lesson.dialog && (
        <section className="card"><h3>{L('Suhbat namunasi')}</h3>
          <ul className="dialog">{lesson.dialog.map((d, k) => <li key={k} className={d.who === 'B' ? 'b' : ''}><span lang={course.id} className="d-ko">{d.tx}{!isSilent(course.id) && <button type="button" className="speak-btn ref-play" onClick={() => void playAudio(course.id, d.tx, 1, d.who === 'B' ? 'b' : 'a')} aria-label={L('Tinglash')}><Volume2 size={16} aria-hidden="true" /></button>}</span>{d.read.toLowerCase() !== d.tx.toLowerCase() && <small>{d.read}</small>}<small className="muted">{d.uz}</small></li>)}</ul>
        </section>
      )}
      {!learned && <section className="card intro-start">{start}</section>}
    </div>
  );
}

/** Hangul'ni bilganlar uchun tekshiruv: 85% va yuqori — barcha Hangul darslari o'tilgan hisoblanadi. */
function HangulCheck({ course }: { course: LangCourse }) {
  const [res, setRes] = useState<{ pct: number; passed: boolean } | null>(null);
  const lesson = course.modules[0]!.lessons[0]!;
  if (res) {
    return (
      <div className="card lang-done">
        <div className={`done-ring ${res.passed ? 'ok' : 'bad'}`}>{res.pct}%</div>
        <h2>{res.passed ? L('Hangul’ni bilasiz!') : L('Hangul’ni noldan o‘rganamiz')}</h2>
        <p className="muted">{res.passed ? L('Hangul darslari o‘tilgan deb belgilandi. 1-unitdan boshlaymiz.') : L('Natija 85% dan past. Hangul darslaridan boshlash sizga qulay bo‘ladi.')}</p>
        <button type="button" className="btn primary lg" onClick={() => go(til(course.id))}>{L('Davom etish')} <ArrowRight size={18} aria-hidden="true" /></button>
      </div>
    );
  }
  return <Player course={course} lesson={lesson} passPct={HCHECK_PCT} build={() => hangulCheck(course, Math.random)} onExit={() => go(til(course.id))}
    onFinished={(r) => {
      if (r.pct >= HCHECK_PCT) { const ids = course.modules[0]!.lessons.map((l) => l.id); saveProgress(course.id, markDone(loadProgress(course.id), ids, r.pct, Date.now())); }
      setRes({ pct: r.pct, passed: r.pct >= HCHECK_PCT });
    }} />;
}


const SKILL_LABEL: Record<Skill, () => string> = { listen: () => L('Tinglash'), read: () => L('O‘qish'), write: () => L('Yozish'), speak: () => L('Gapirish') };

/** Takrorlash kartochkasi: eslab qolishning asosi — muddati kelgan so'zlar har kuni qisqa takrorlanadi. */
function ReviewCard({ course }: { course: LangCourse }) {
  const p = useMemo(() => loadProgress(course.id), [course]);
  const now = Date.now();
  const due = dueCards(course, p, now).length, weak = weakCards(course, p, now).length;
  const seen = Object.keys(p.srs).length;
  if (!seen) return null;
  const ready = due + Math.min(weak, 4) >= REVIEW_MIN;
  return (
    <section className="card review-card" aria-labelledby="rv-t">
      <div className="rv-main">
        <h3 id="rv-t">{L('Takrorlash')}</h3>
        <p className="muted">{ready ? L('{0} ta so‘z takrorlashni kutyapti — 3–5 daqiqa. Shu bilan ular uzoq xotirada qoladi.', [due + Math.min(weak, 4)]) : L('Hozircha takrorlash kerak emas. Yangi dars qiling — keyin yana chiqadi.')}</p>
      </div>
      <button type="button" className={`btn${ready ? ' primary' : ''}`} disabled={!ready} onClick={() => go(til(course.id, 'review'))}>{L('Takrorlash')} <ArrowRight size={16} aria-hidden="true" /></button>
    </section>
  );
}

/** Ko'nikmalar profili: har bir ko'nikma bo'yicha so'nggi aniqlik. Kuchsizi qaysi ekani darrov ko'rinadi. */
function SkillsCard({ course }: { course: LangCourse }) {
  const p = useMemo(() => loadProgress(course.id), [course]);
  const ks: Skill[] = ['listen', 'read', 'write', 'speak'];
  if (!ks.some((k) => skillPct(p.skills, k) !== null)) return null;
  const known = ks.map((k) => ({ k, v: skillPct(p.skills, k) })).filter((x): x is { k: Skill; v: number } => x.v !== null);
  const weakest = known.sort((a, b) => a.v - b.v)[0];
  return (
    <section className="card skills-card" aria-labelledby="sk-t">
      <h3 id="sk-t">{L('Ko‘nikmalaringiz')}</h3>
      <ul className="skill-list">
        {ks.map((k) => { const v = skillPct(p.skills, k); return (
          <li key={k}><span>{SKILL_LABEL[k]()}</span><div className="pbar slim" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v ?? 0} aria-label={SKILL_LABEL[k]()}><i style={{ width: `${v ?? 0}%` }} /></div><b>{v === null ? '—' : `${v}%`}</b></li>
        ); })}
      </ul>
      {weakest && weakest.v < 80 && <p className="muted">{L('Eng ko‘p mashq kerak: {0}.', [SKILL_LABEL[weakest.k]()])}</p>}
    </section>
  );
}

/** Takrorlash sessiyasi: dars emas — barcha o'tilgan kartalardan muddati kelganlar. */
function ReviewScreen({ course }: { course: LangCourse }) {
  const [stage, setStage] = useState<'play' | 'done'>('play');
  const [res, setRes] = useState<{ pct: number; passed: boolean; xp: number } | null>(null);
  const lesson: LangLesson = useMemo(() => ({ id: `${course.id}.review`, titleUz: L('Takrorlash'), canDoUz: '', minutes: 5, blocks: [], cards: [] }), [course]);
  const build = () => buildReview({ course, progress: loadProgress(course.id), now: Date.now(), rnd: Math.random, speak: true });
  const probe = useMemo(() => build().length, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!probe) return <div className="card lang-done"><h2>{L('Hozircha takrorlash kerak emas')}</h2><button type="button" className="btn primary" onClick={() => go(til(course.id))}>{L('Xaritaga qaytish')}</button></div>;
  if (stage === 'play') return <Player course={course} lesson={lesson} build={build} passPct={0} onExit={() => go(til(course.id))} onFinished={(r) => { setRes(r); setStage('done'); }} />;
  return (
    <div className="card lang-done">
      <div className={`done-ring ${(res?.pct ?? 0) >= 70 ? 'ok' : 'bad'}`}>{res?.pct}%</div>
      <h2>{L('Takrorlash tugadi!')}</h2>
      <p className="muted">{(res?.pct ?? 0) >= 70 ? L('Zo‘r! So‘zlar xotirangizda mustahkamlandi.') : L('Qiyin so‘zlar yaqin kunlarda yana chiqadi — shunda esda qoladi.')}</p>
      <p className="muted">{`+${res?.xp ?? 0}`} {'XP'}</p>
      <button type="button" className="btn primary lg" onClick={() => go(til(course.id))}>{L('Xaritaga qaytish')}</button>
    </div>
  );
}

/** Shaxsiy reja yo'q bo'lsa — daraja testiga taklif; bor bo'lsa — bugungi maqsad (daqiqa) va seriya. */
function PlanCard({ course }: { course: LangCourse }) {
  const p = useMemo(() => loadProgress(course.id), [course]);
  const plan = p.plan;
  if (!plan) {
    return (
      <section className="card plan-card" aria-labelledby="pl-t">
        <h3 id="pl-t">{L('Shaxsiy reja tuzing')}</h3>
        <p className="muted">{L('3–4 daqiqalik test sizni to‘g‘ri joydan boshlaydi, kunlik vaqt va maqsadingizga mos reja tuziladi. Noldan boshlasangiz — testsiz.')}</p>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn primary" onClick={() => go(til(course.id, 'placement'))}>{L('Reja tuzish')} <ArrowRight size={16} aria-hidden="true" /></button>
          <button type="button" className="btn" onClick={() => { savePlan(course.id, { goal: 'daily', minutes: 15, at: Date.now(), startLesson: null, tested: false }, null, Date.now()); window.location.reload(); }}>{L('Boshidan boshlayman')}</button>
        </div>
      </section>
    );
  }
  const min = todayMinutes(p, Date.now());
  const pct = Math.min(100, Math.round((100 * min) / plan.minutes));
  const streak = displayStreak(getProfile(), dayKey());
  return (
    <section className="card plan-card" aria-labelledby="pl-t">
      <h3 id="pl-t">{min >= plan.minutes ? L('Bugungi maqsad bajarildi!') : L('Bugungi maqsad')}</h3>
      <div className="pbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={L('Bugungi maqsad')}><i style={{ width: `${pct}%` }} /></div>
      <p className="muted">{min >= plan.minutes ? L('Zo‘r! Yana mashq qilsangiz — yaxshi, qilmasangiz ham seriyangiz saqlanadi.') : L('Bugun: {0} / {1} daqiqa', [min, plan.minutes])}{streak > 0 ? ` · ${L('Seriya: {0} kun', [streak])}` : ''}</p>
      <button type="button" className="link-btn" onClick={() => go(til(course.id, 'placement'))}>{L('Rejani o‘zgartirish yoki testni qayta topshirish')}</button>
    </section>
  );
}

/** Unit nazorati qatori: hamma darslar o'tilgach ochiladi; 70% dan o'tadi. */
function ExamGate({ course, mod }: { course: LangCourse; mod: LangModule }) {
  const access = useLangAccess(course);
  return isModuleLocked(course, mod, access) ? <LangUnlock course={course} tier={tierOf(course, mod) === 'a1' ? 'a1' : 'a2'} /> : <ExamScreen course={course} mod={mod} />;
}

function ExamRow({ course, mod }: { course: LangCourse; mod: LangModule }) {
  const p = useMemo(() => loadProgress(course.id), [course]);
  const pro = isModuleLocked(course, mod, useLangAccess(course));
  const open = examOpen(p, mod) && !pro; const done = examDone(p, mod.id); const best = p.done[examId(mod.id)]?.best;
  return (
    <button type="button" className={`lesson-row exam-row${done ? ' done' : ''}${open ? '' : ' locked'}`} disabled={!open} onClick={() => go(til(course.id, 'exam-' + mod.id))}>
      <span className="lr-ico" aria-hidden="true">{done ? <CheckCircle2 size={22} /> : open ? <Sparkles size={20} /> : <Lock size={18} />}</span>
      <span className="lr-main"><b>{L('Unit nazorati')}</b><small>{open ? L('Unitdagi hamma darslardan aralash test. O‘tish: 70%.') : L('Avval shu unitning hamma darslarini o‘ting.')}</small></span>
      <span className="lr-meta">{done ? `${best}%` : open ? L('5 daq') : ''}</span>
    </button>
  );
}

/** Unit nazorati (jim test): javob ko'rsatilmaydi; natija xotirada saqlanadi, o'tmasa — qaysi darslarni takrorlash maslahati. */
function ExamScreen({ course, mod }: { course: LangCourse; mod: LangModule }) {
  const [res, setRes] = useState<{ pct: number; passed: boolean } | null>(null);
  const lesson: LangLesson = useMemo(() => ({ id: examId(mod.id), titleUz: L('Unit nazorati'), canDoUz: '', minutes: 5, blocks: [], cards: [] }), [mod]);
  if (!examOpen(loadProgress(course.id), mod)) return <div className="card lang-done"><h2>{L('Nazorat hali yopiq')}</h2><p className="muted">{L('Avval shu unitning hamma darslarini o‘ting.')}</p><button type="button" className="btn primary" onClick={() => go(til(course.id))}>{L('Xaritaga qaytish')}</button></div>;
  if (res) {
    return (
      <div className="card lang-done">
        <div className={`done-ring ${res.passed ? 'ok' : 'bad'}`}>{res.pct}%</div>
        <h2>{res.passed ? L('Unit nazoratidan o‘tdingiz!') : L('Hali tayyor emas')}</h2>
        <p className="muted">{res.passed ? L('Bu unit mustahkam. Keyingisiga o‘ting.') : L('O‘tish uchun 70% kerak. Unit darslarini yana bir bor mashq qiling va qayta urinib ko‘ring.')}</p>
        <button type="button" className="btn primary lg" onClick={() => go(til(course.id))}>{L('Xaritaga qaytish')} <ArrowRight size={18} aria-hidden="true" /></button>
        {!res.passed && <button type="button" className="btn" onClick={() => setRes(null)}>{L('Qayta urinish')}</button>}
      </div>
    );
  }
  return <Player course={course} lesson={lesson} quiet passPct={EXAM_PASS_PCT} build={() => examItems(course, mod, Math.random)} onExit={() => go(til(course.id))}
    onFinished={(r) => { if (r.pct >= EXAM_PASS_PCT) saveProgress(course.id, markDone(loadProgress(course.id), [examId(mod.id)], r.pct, Date.now())); track('lang_exam_ko'); setRes({ pct: r.pct, passed: r.pct >= EXAM_PASS_PCT }); }} />;
}

/** Daraja tayyorligi: darslar + unit nazoratlari + ko'nikmalar. A1 tugagach A2 ko'rsatiladi. Halol: bu o'z-o'zini baholash, rasmiy imtihon emas. */
function ReadinessCard({ course }: { course: LangCourse }) {
  const p = useMemo(() => loadProgress(course.id), [course]);
  const r = useMemo(() => { const a1 = readiness(course, p, 'A1'); return a1.ready ? readiness(course, p, 'A2') : a1; }, [course, p]);
  const mockBest = p.done[MOCK_ID]?.best; const fullBest = p.done[MOCK_FULL_ID]?.best;
  if (r.lessons.done === 0) return null;
  const a2 = r.level === 'A2';
  const title = a2 ? (r.ready ? L('A2 darajasiga tayyorsiz!') : L('A2 daraja tayyorligi')) : (r.ready ? L('A1 darajasiga tayyorsiz!') : L('A1 daraja tayyorligi'));
  return (
    <section className="card lang-ready" aria-labelledby="rd-h">
      <h3 id="rd-h">{title} <span className="muted">· {r.pct}%</span></h3>
      <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.pct} aria-label={title}><i style={{ width: `${r.pct}%` }} /></div>
      <ul className="ready-list">
        <li className={r.lessons.done === r.lessons.total ? 'ok' : ''}>{L('Darslar')}: {r.lessons.done}/{r.lessons.total}</li>
        <li className={r.exams.passed === r.exams.total ? 'ok' : ''}>{L('Unit nazoratlari')}: {r.exams.passed}/{r.exams.total}</li>
        <li className={r.skillsAvg !== null && r.skillsAvg >= 65 ? 'ok' : ''}>{L('Ko‘nikmalar o‘rtachasi')}: {r.skillsAvg === null ? '—' : `${r.skillsAvg}%`} <span className="muted">({L('kerak: 65%')})</span></li>
      </ul>
      <p className="muted">{a2
        ? (r.ready ? L('A2 tugadi: ish joyi, xarid, yo‘l va suhbatdagi asosiy vaziyatlarni o‘qib va eshitib tushunasiz. Endi EPS-TOPIK mashq testidan o‘ting. Eslatma: bu o‘z-o‘zini baholash, rasmiy imtihon emas. Gapirish va erkin yozishni jonli suhbatdosh yoki o‘qituvchi bilan mashq qiling — dastur tayyorlaydi, lekin ularning o‘rnini bosmaydi.') : L('A2 — kundalik hayot va ish joyi: salomatlik, xarid, yo‘l, ish ko‘rsatmalari, suhbat va matnlarni tushunish. Rasmiy imtihon (EPS-TOPIK) ga tayyorlanish uchun bu bosqich ham kerak.'))
        : (r.ready ? L('Siz kundalik oddiy vaziyatlarda o‘zingizni tushuntira olasiz. Keyingi bosqich — A2. Eslatma: bu o‘z-o‘zini baholash, rasmiy imtihon emas.') : L('A1 — boshlang‘ich daraja: tanishuv, sanash, do‘kon, yo‘l va ish joyidagi eng zarur gaplar. Rasmiy imtihon (EPS-TOPIK) uchun keyingi bosqichlar ham kerak bo‘ladi.'))}</p>
      <div className="mock-row">
        {mockOpen(course, p)
          ? <button type="button" className="btn" onClick={() => go(til(course.id, 'mock'))}>{L('EPS-TOPIK mashq testi')}{mockBest ? ` · ${L('eng yaxshi')}: ${Math.round(mockBest * 2)}/200` : ''} <ArrowRight size={16} aria-hidden="true" /></button>
          : <p className="muted">{L('EPS-TOPIK mashq testi {0} ta dars o‘tilgach ochiladi.', [MOCK_MIN_LESSONS])}</p>}
        {mockOpen(course, p) && (mockFullOpen(course, p)
          ? <button type="button" className="btn" onClick={() => go(til(course.id, 'mock-full'))}>{L('To‘liq mashq testi (40 savol)')}{fullBest ? ` · ${L('eng yaxshi')}: ${Math.round(fullBest * 2)}/200` : ''} <ArrowRight size={16} aria-hidden="true" /></button>
          : <p className="muted">{L('To‘liq mashq testi (40 savol) {0} ta dars o‘tilgach ochiladi.', [MOCK_FULL_MIN_LESSONS])}</p>)}
      </div>
    </section>
  );
}

/** Nemis: Goethe uslubidagi mashq testi kartasi (xaritada). */
function GoetheCard({ course }: { course: LangCourse }) {
  const p = useMemo(() => loadProgress(course.id), [course]);
  const best = p.done[GOETHE_ID]?.best;
  return (
    <section className="card lang-ready" aria-labelledby="gz-h">
      <h3 id="gz-h">{L('Goethe uslubidagi mashq testi')}</h3>
      <p className="muted">{L('Hören (tinglash) va Lesen (o‘qish) — har biri 15 savol, o‘tilgan darslardan. Rasmiy Goethe-Zertifikat imtihonida 4 modul bor va har biri alohida kamida 60% bilan o‘tiladi.')}</p>
      <div className="mock-row">
        {goetheOpen(course, p)
          ? <button type="button" className="btn" onClick={() => go(til(course.id, 'mock'))}>{L('Testni boshlash')}{best ? ` · ${L('eng yaxshi')}: ${Math.round(best)}%` : ''} <ArrowRight size={16} aria-hidden="true" /></button>
          : <p className="muted">{L('Test {0} ta dars o‘tilgach ochiladi.', [GOETHE_MIN_LESSONS])}</p>}
      </div>
    </section>
  );
}

/** Nemis: Goethe uslubidagi mashq testi — Hören 15 + Lesen 15 (jim test). Natija har modul bo'yicha %, 60% — rasmiy o'tish chegarasi. */
function GoetheScreen({ course }: { course: LangCourse }) {
  const N = MOCK_SECTION_N;
  const [stage, setStage] = useState<'intro' | 'listen' | 'read' | 'done'>('intro');
  const [pcts, setPcts] = useState<{ listen: number; read: number }>({ listen: 0, read: 0 });
  const p0 = useMemo(() => loadProgress(course.id), [course]);
  const mk = (id: string, t: string): LangLesson => ({ id, titleUz: t, canDoUz: '', minutes: 5, blocks: [], cards: [] });
  const listenLesson = useMemo(() => mk(`${GOETHE_ID}.listen`, 'Hören'), []); // eslint-disable-line react-hooks/exhaustive-deps
  const readLesson = useMemo(() => mk(`${GOETHE_ID}.read`, 'Lesen'), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!goetheOpen(course, p0)) return <div className="card lang-done"><h2>{L('Test hali yopiq')}</h2><p className="muted">{L('Test {0} ta dars o‘tilgach ochiladi.', [GOETHE_MIN_LESSONS])}</p><button type="button" className="btn primary" onClick={() => go(til(course.id))}>{L('Xaritaga qaytish')}</button></div>;
  if (stage === 'intro') {
    return (
      <div className="card lang-done">
        <h2>{L('Goethe uslubidagi mashq testi')}</h2>
        <p className="muted">{L('Ikki modul: Hören (tinglash) va Lesen (o‘qish), har biri 15 savol. Javoblar test oxirigacha ko‘rsatilmaydi. Savollar siz o‘tgan darslardan tuziladi.')}</p>
        <p className="muted">{L('Rasmiy imtihonda Schreiben (yozish) va Sprechen (gapirish) ham bor — ularni darslardagi yozish va gapirish mashqlarida tayyorlang. Bu sertifikat emas, faqat mashq.')}</p>
        <button type="button" className="btn primary lg" onClick={() => setStage('listen')}>{L('Boshlash')} <ArrowRight size={18} aria-hidden="true" /></button>
      </div>
    );
  }
  if (stage === 'listen') return <Player key="listen" course={course} lesson={listenLesson} quiet passPct={0} build={() => mockItems(course, loadProgress(course.id), 'listen', Math.random, N)} onExit={() => go(til(course.id))} onFinished={(r) => { setPcts((x) => ({ ...x, listen: r.pct })); setStage('read'); }} />;
  if (stage === 'read') return <Player key="read" course={course} lesson={readLesson} quiet passPct={0} build={() => mockItems(course, loadProgress(course.id), 'read', Math.random, N)} onExit={() => go(til(course.id))} onFinished={(r) => {
    saveProgress(course.id, markDone(loadProgress(course.id), [GOETHE_ID], (pcts.listen + r.pct) / 2, Date.now())); track('lang_mock_de');
    setPcts((x) => ({ ...x, read: r.pct })); setStage('done');
  }} />;
  const ok = (x: number) => Math.round(x) >= GOETHE_PASS_PCT;
  const both = ok(pcts.listen) && ok(pcts.read);
  return (
    <div className="card lang-done">
      <div className={`done-ring ${both ? 'ok' : 'bad'}`}>{Math.round((pcts.listen + pcts.read) / 2)}%</div>
      <h2>{both ? L('Ikkala modul ham 60% dan yuqori') : L('Hali 60% ga yetmagan modul bor')}</h2>
      <ul className="ready-list"><li className={ok(pcts.listen) ? 'ok' : ''}>{`Hören: ${Math.round(pcts.listen)}%`}</li><li className={ok(pcts.read) ? 'ok' : ''}>{`Lesen: ${Math.round(pcts.read)}%`}</li></ul>
      <p className="muted">{L('Rasmiy imtihonda har modul alohida kamida 60% bilan o‘tiladi. Bu mashq testi: rasmiy imtihonda matnlar uzunroq va murakkabroq bo‘ladi.')}</p>
      <button type="button" className="btn primary lg" onClick={() => go(til(course.id))}>{L('Xaritaga qaytish')} <ArrowRight size={18} aria-hidden="true" /></button>
      <button type="button" className="btn" onClick={() => { setPcts({ listen: 0, read: 0 }); setStage('intro'); }}>{L('Qayta urinish')}</button>
    </div>
  );
}

/** EPS-TOPIK mashq testi: tinglash (15) va o'qish (15) — jim test, o'tilgan darslar kartalaridan; taxminiy ball 200 dan. */
/** To‘liq mashq testi uchun teskari sanoq: rasmiy EPS-TOPIK (UBT) — jami 50 daqiqa. */
function MockClock({ startAt }: { startAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, MOCK_FULL_MINUTES * 60 - Math.floor((now - startAt) / 1000));
  const mm = String(Math.floor(left / 60)).padStart(2, '0'); const ss = String(left % 60).padStart(2, '0');
  return <div className={`mock-clock${left <= 300 ? ' low' : ''}`} role="timer" aria-live="off">{left > 0 ? <>{L('Qolgan vaqt')}: <b>{mm}:{ss}</b></> : <b>{L('Vaqt tugadi')}</b>}</div>;
}

function MockScreen({ course, full = false }: { course: LangCourse; full?: boolean }) {
  const N = full ? MOCK_FULL_N : 15; const ID = full ? MOCK_FULL_ID : MOCK_ID;
  const [stage, setStage] = useState<'intro' | 'listen' | 'read' | 'done'>('intro');
  const [pcts, setPcts] = useState<{ listen: number; read: number }>({ listen: 0, read: 0 });
  const [startAt, setStartAt] = useState(0); const [endAt, setEndAt] = useState(0);
  const p0 = useMemo(() => loadProgress(course.id), [course]);
  const clock = full && startAt > 0 && (stage === 'listen' || stage === 'read') ? <MockClock startAt={startAt} /> : null;
  const mk = (id: string): LangLesson => ({ id, titleUz: id.endsWith('listen') ? L('Tinglash') : L('O‘qish'), canDoUz: '', minutes: 5, blocks: [], cards: [] });
  const listenLesson = useMemo(() => mk(`${ID}.listen`), []); // eslint-disable-line react-hooks/exhaustive-deps
  const readLesson = useMemo(() => mk(`${ID}.read`), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (full ? !mockFullOpen(course, p0) : !mockOpen(course, p0)) return <div className="card lang-done"><h2>{L('Test hali yopiq')}</h2><p className="muted">{full ? L('To‘liq mashq testi (40 savol) {0} ta dars o‘tilgach ochiladi.', [MOCK_FULL_MIN_LESSONS]) : L('EPS-TOPIK mashq testi {0} ta dars o‘tilgach ochiladi.', [MOCK_MIN_LESSONS])}</p><button type="button" className="btn primary" onClick={() => go(til(course.id))}>{L('Xaritaga qaytish')}</button></div>;
  if (stage === 'intro') {
    return (
      <div className="card lang-done">
        <h2>{full ? L('To‘liq mashq testi (40 savol)') : L('EPS-TOPIK mashq testi')}</h2>
        <p className="muted">{full ? L('Ikki bo‘lim: tinglash va o‘qish, har biri 20 savol — hozirgi rasmiy EPS-TOPIK (UBT) hajmi; rasmiy imtihonda jami 50 daqiqa beriladi. Javoblar test oxirigacha ko‘rsatilmaydi. Savollar siz o‘tgan darslardan tuziladi.') : L('Ikki bo‘lim: tinglash va o‘qish, har biri 15 savol. Javoblar test oxirigacha ko‘rsatilmaydi. Savollar siz o‘tgan darslardan tuziladi.')}</p>
        <p className="muted">{L('Natija — taxminiy ball (200 dan). Rasmiy imtihondagi o‘tish balli har yili o‘zgaradi, shuning uchun bu faqat mashq.')}</p>
        <button type="button" className="btn primary lg" onClick={() => { setStartAt(Date.now()); setEndAt(0); setStage('listen'); }}>{L('Boshlash')} <ArrowRight size={18} aria-hidden="true" /></button>
      </div>
    );
  }
  if (stage === 'listen') return <>{clock}<Player key="listen" course={course} lesson={listenLesson} quiet passPct={0} build={() => mockItems(course, loadProgress(course.id), 'listen', Math.random, N)} onExit={() => go(til(course.id))} onFinished={(r) => { setPcts((x) => ({ ...x, listen: r.pct })); setStage('read'); }} /></>;
  if (stage === 'read') return <>{clock}<Player key="read" course={course} lesson={readLesson} quiet passPct={0} build={() => mockItems(course, loadProgress(course.id), 'read', Math.random, N)} onExit={() => go(til(course.id))} onFinished={(r) => {
    const total = mockScore(pcts.listen, r.pct); const avg = (pcts.listen + r.pct) / 2;
    saveProgress(course.id, markDone(loadProgress(course.id), [ID], avg, Date.now())); track('lang_mock_ko');
    setPcts((x) => ({ ...x, read: r.pct })); setEndAt(Date.now()); void total; setStage('done');
  }} /></>;
  const total = mockScore(pcts.listen, pcts.read);
  const weak = pcts.listen < pcts.read ? L('Tinglashni ko‘proq mashq qiling: audio mashqlarni takrorlang.') : pcts.read < pcts.listen ? L('O‘qishni ko‘proq mashq qiling: yangi so‘zlar va iboralarni takrorlang.') : L('Ikkala bo‘lim bir xil darajada.');
  return (
    <div className="card lang-done">
      <div className={`done-ring ${total >= 120 ? 'ok' : 'bad'}`}>{total}</div>
      <h2>{L('Taxminiy ball')}: {total}/200</h2>
      <ul className="ready-list"><li>{L('Tinglash')}: {Math.round(pcts.listen)}%</li><li>{L('O‘qish')}: {Math.round(pcts.read)}%</li></ul>
      <p className="muted">{weak}</p>
      {full && startAt > 0 && endAt > 0 && <p className="muted">{L('Sarflangan vaqt: {0} daqiqa (rasmiy limit {1} daqiqa).', [Math.ceil((endAt - startAt) / 60000), MOCK_FULL_MINUTES])}{endAt - startAt > MOCK_FULL_MINUTES * 60000 ? ' ' + L('Vaqtdan oshdingiz — rasmiy imtihonda javob berilmagan savollar hisoblanmaydi.') : ''}</p>}
      <p className="muted">{L('Bu mashq testi: rasmiy imtihonda savollar boshqacha va murakkabroq bo‘ladi.')}</p>
      <button type="button" className="btn primary lg" onClick={() => go(til(course.id))}>{L('Xaritaga qaytish')} <ArrowRight size={18} aria-hidden="true" /></button>
      <button type="button" className="btn" onClick={() => { setPcts({ listen: 0, read: 0 }); setStage('intro'); }}>{L('Qayta urinish')}</button>
    </div>
  );
}
