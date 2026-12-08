import { ArrowRight, Check, Mic, Snail, Square, Volume2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { confetti, sfx } from '../../lib/fx';
import { dayKey } from '../../lib/game';
import { getAccount } from '../../lib/account';
import { addXp } from '../../lib/store';
import { SttError, parkMic, recordTurn, recorderSupported, transcribeTurn } from '../../lib/voiceTurn';
import { SpeechError } from '../../lib/speech';
import { track } from '../../lib/track';
import { getLang, L } from '../../i18n';
import { readFor } from '../readScript';
import { playAudio, prefetchAudio, preloadAudio, stopAudio, unlockAudio } from '../audio';
import { breakdown, composeJamo, jamoOf } from '../hangul';
import { picUrl } from '../../content/course/ko/pics';
import { audioOf, buildSession, crossedMilestones, grade, lessonsDone, PASS_PCT, shuffle, skillOf, type Answer } from '../session';
import { compareKo, compareWords, type SpeakResult } from '../speakCheck';
import { normalizeAnswer } from '../answer';
import { applyResults, loadProgress, saveProgress } from '../store';
import type { Card, Exercise, LangCourse, LangLesson, Skill } from '../types';
import { AudioStatus } from './AudioStatus';
import { LangCtx, useLang } from './langCtx';
import { ArtText } from './ArtText';
import { LatinInput } from './LatinInput';
import { primeKeyboard, releaseKeyboard, focusField } from '../../lib/keyboard';
import { isSilent } from '../silent';
import { CyrInput } from './CyrInput';
import { LANG_TEXT } from './langText';
import { JamoKeyboard } from './Keyboard';
import { TraceView } from './TraceView';


/** So'z rasmi (vektor, kichik fayl): ekranda ko'rinadi, ekran o'qigichga rasm nomi aytiladi. */
function PicImg({ slug }: { slug: string }) {
  return <img className="pic-img" src={picUrl(slug)} alt={slug} width={120} height={120} decoding="async" draggable={false} />;
}

function Speak({ text, label }: { text: string; label?: string }) {
  const LANG = useLang();
  if (isSilent(LANG)) return null; // ovozsiz kurs: tinglash tugmasi yo'q
  return (
    <span className="speak-row">
      <button type="button" className="speak-btn" onClick={() => void playAudio(LANG, text)} aria-label={label ?? L('Tinglash')}><Volume2 size={22} aria-hidden="true" /></button>
      <button type="button" className="speak-btn slow" onClick={() => void playAudio(LANG, text, 0.7)} aria-label={L('Sekinroq tinglash')}><Snail size={20} aria-hidden="true" /></button>
    </span>
  );
}

function LearnView({ card, onNext, decode }: { card: Card; onNext: () => void; decode?: boolean }) {
  const LANG = useLang();
  const say = card.say ?? card.tx;
  useEffect(() => { void playAudio(LANG, say); }, [say]);
  const parts = LANG === 'ko' && decode && (card.kind === 'word' || card.kind === 'phrase') ? breakdown(card.tx) : [];
  const jamo = LANG === 'ko' && card.kind === 'syllable' ? jamoOf(card.tx) : [];
  return (
    <div className="ex ex-learn">
      <div className="ex-tag">{L('Yangi')}</div>
      {card.pic && <div className="pic-big"><PicImg slug={card.pic} /></div>}
      <div className="big-tx" lang={LANG}><ArtText text={card.tx} /></div>
      {jamo.length > 1 && <div className="compose" lang={LANG} aria-label={L('Bo‘g‘in harflardan yig‘iladi')}>{jamo.join(' + ')} = {card.tx}</div>}
      {parts.length > 1 && <div className="decode" aria-label={L('Bo‘g‘inma-bo‘g‘in o‘qilishi')}>{parts.map((p, i) => <span key={i} className="decode-chip"><b lang={LANG}>{p.syl}</b> = {readFor(p.read, getLang(), 'ko')}</span>)}</div>}
      {card.read.toLowerCase() !== card.tx.toLowerCase() && <div className="read-line">{card.read}</div>}
      {!((card.kind === 'letter' || card.kind === 'syllable') && card.uz.startsWith(card.read)) && <div className="uz-line">{card.uz}</div>}
      {card.note && <p className="note-line">{card.note}</p>}
      <Speak text={say} />
      <button type="button" className="btn primary lg ex-next" onClick={onNext}>{L('Davom etish')} <ArrowRight size={18} aria-hidden="true" /></button>
    </div>
  );
}

function PickView({ ex, onDone, quiet }: { ex: Extract<Exercise, { kind: 'pick' }>; onDone: (ok: boolean, answer: string) => void; quiet?: boolean }) {
  const LANG = useLang();
  const [chosen, setChosen] = useState<number | null>(null);
  const comp = ex.mode === 'comp';
  const audioOnly = ex.mode === 'hear' || !!ex.listenOnly;
  useEffect(() => { setChosen(null); if (audioOnly && ex.say) void playAudio(LANG, ex.say); }, [ex]); // eslint-disable-line react-hooks/exhaustive-deps
  const hearToTx = ex.options.some((o) => /[ᄀ-ᇿ㄰-㆏가-힣\u0400-\u04FF]/.test(o));
  const pic = ex.mode === 'pic';
  const q = pic ? L('Qaysi rasm?') : comp ? (ex.listenOnly ? L('Eshiting va savolga javob bering') : L('Matnni o‘qing va savolga javob bering')) : ex.mode === 'hear' ? L('Nimani eshitdingiz?') : ex.mode === 'back' ? LANG_TEXT[LANG].which() : ex.mode === 'read' ? L('Qanday o‘qiladi?') : L('Bu nima?');
  return (
    <div className="ex">
      <div className="ex-q">{q}</div>
      {audioOnly ? <div className="ex-hear"><Speak text={ex.say ?? ''} /></div>
        : comp ? <div className="ex-pass" lang={LANG}>{ex.prompt}{ex.say && <Speak text={ex.say} />}</div>
        : <div className={ex.mode === 'back' ? 'uz-big' : 'big-tx'} lang={ex.mode === 'back' ? undefined : LANG}>{ex.prompt}{ex.mode !== 'back' && ex.say && <Speak text={ex.say} />}</div>}
      {ex.hint && ex.hint.toLowerCase() !== ex.prompt.toLowerCase() && (ex.mode === 'see' || pic) && <div className="read-line hint-line">{ex.hint}</div>}
      {comp && ex.question && <div className="ex-ques">{ex.question}</div>}
      <div className={`opts${pic ? ' pic-opts' : ''}`} role="group" aria-label={L('Javob variantlari')}>
        {ex.options.map((o, i) => {
          const state = chosen === null ? '' : quiet ? (i === chosen ? ' sel' : '') : i === ex.answer ? ' ok' : i === chosen ? ' bad' : '';
          return <button key={o} type="button" className={`opt${state}${pic ? ' pic' : ''}${hearToTx && ex.mode !== 'back' && !pic ? ' ko' : ''}${ex.mode === 'back' ? ' ko' : ''}`} disabled={chosen !== null} lang={ex.mode === 'back' || (ex.mode === 'hear' && hearToTx) ? LANG : undefined}
            onClick={() => { setChosen(i); onDone(i === ex.answer, pic ? '' : ex.options[ex.answer]!); }}>{pic ? <PicImg slug={o} /> : (hearToTx || ex.mode === 'back') ? <ArtText text={o} /> : o}</button>;
        })}
      </div>
      {comp && chosen !== null && !quiet && ex.translation && <div className="ex-trans muted" role="note">{L('Tarjimasi')}: {ex.translation}</div>}
    </div>
  );
}

function BuildView({ ex, onDone }: { ex: Extract<Exercise, { kind: 'build' }>; onDone: (ok: boolean, answer: string) => void }) {
  const LANG = useLang();
  const [used, setUsed] = useState<number[]>([]);
  const [locked, setLocked] = useState(false);
  useEffect(() => { setUsed([]); setLocked(false); }, [ex]);
  const picked = used.map((i) => ex.tiles[i]!);
  const check = () => { setLocked(true); onDone(grade(ex, { tiles: picked }), ex.answer); };
  return (
    <div className="ex">
      <div className="ex-q">{LANG_TEXT[LANG].build()}</div>
      <div className="uz-big">{ex.promptUz}</div>
      <div className="build-line" lang={LANG} aria-live="polite">{picked.length ? picked.map((t, k) => <button key={k} type="button" className="tile on" disabled={locked} onClick={() => setUsed(used.filter((_, j) => j !== k))}>{t}</button>) : <span className="jamo-ph">{L('So‘zlarni tanlang')}</span>}</div>
      <div className="tiles" lang={LANG}>{ex.tiles.map((t, i) => <button key={i} type="button" className="tile" disabled={locked || used.includes(i)} onClick={() => setUsed([...used, i])}>{t}</button>)}</div>
      <button type="button" className="btn primary lg ex-next" disabled={locked || picked.length === 0} onClick={check}>{L('Tekshirish')}</button>
    </div>
  );
}

function TypeView({ ex, onDone }: { ex: Extract<Exercise, { kind: 'type' }>; onDone: (ok: boolean, answer: string) => void }) {
  const LANG = useLang();
  const [raw, setRaw] = useState('');
  const [locked, setLocked] = useState(false);
  useEffect(() => { setRaw(''); setLocked(false); }, [ex]);
  const check = () => { setLocked(true); onDone(grade(ex, { text: LANG === 'ko' ? composeJamo(raw) : raw }), ex.answer); };
  return (
    <div className="ex">
      <div className="ex-q">{LANG_TEXT[LANG].write()}</div>
      <div className="uz-big">{ex.promptUz}{ex.say && <Speak text={ex.say} />}</div>
      {LANG === 'ko' ? <JamoKeyboard value={raw} onChange={setRaw} disabled={locked} /> : LANG === 'ru' ? <CyrInput value={raw} onChange={setRaw} disabled={locked} onEnter={check} /> : <LatinInput value={raw} onChange={setRaw} disabled={locked} lang={LANG} onEnter={check} />}
      <button type="button" className="btn primary lg ex-next" disabled={locked || !raw} onClick={check}>{L('Tekshirish')}</button>
    </div>
  );
}

/** Gapirish: eshiting → takrorlab ayting → server koreyscha taniydi → bo'g'in va jamo darajasida solishtiriladi. Bir necha urinish bepul; eng yaxshisi hisobga olinadi. */
function SpeakView({ ex, onDone, onSkip }: { ex: Extract<Exercise, { kind: 'speak' }>; onDone: (ok: boolean, correct: string, silent?: boolean) => void; onSkip: () => void }) {
  const LANG = useLang();
  const [phase, setPhase] = useState<'idle' | 'rec' | 'proc' | 'res'>('idle');
  const [lvl, setLvl] = useState(0);
  const [res, setRes] = useState<SpeakResult | null>(null);
  const [best, setBest] = useState<SpeakResult | null>(null);
  const [err, setErr] = useState('');
  const [tries, setTries] = useState(0);
  const canMic = !!getAccount() && recorderSupported();
  const [typing, setTyping] = useState(!canMic); // yozib javob: mikrofon yo'q yoki o'quvchi xohlasa (kichik qator, ekranni to'smaydi)
  const [typed, setTyped] = useState('');
  const endRef = useRef<(() => void) | null>(null);
  const sig = useRef({ cancelled: false });
  useEffect(() => { void playAudio(LANG, ex.say); return () => { sig.current.cancelled = true; endRef.current?.(); parkMic(); }; }, [ex]);

  const checkTyped = () => {
    const v = typed.trim(); if (!v) return;
    setErr('');
    const r = LANG === 'ko' ? compareKo(ex.tx, v) : compareWords(ex.tx, v, normalizeAnswer);
    setRes(r); setBest((b) => (!b || r.pct > b.pct ? r : b)); setTries((n) => n + 1); setPhase('res'); track(`lang_speak_${LANG}`);
  };
  const start = async () => {
    stopAudio(); setErr(''); setPhase('rec'); setLvl(0); sig.current = { cancelled: false };
    try {
      const rec = await recordTurn({ silenceMs: 1300, maxMs: 12_000, noSpeechMs: 6000, endRef, signal: sig.current, onLevel: setLvl });
      if (!rec.blob) { setErr(rec.heard === false ? L('Mikrofondan ovoz kelmadi. Telefonni og‘izga yaqinroq tuting, mikrofon ruxsatini tekshiring va yana bosing.') : L('Gapingiz tanilmadi. Sekinroq va aniqroq ayting, yana bosing.')); setPhase('idle'); return; }
      setPhase('proc');
      const t = await transcribeTurn(rec, LANG);
      if (!t.text.trim()) { setErr(L('Gapingiz tanilmadi. Sekinroq va aniqroq ayting, yana bosing.')); setPhase('idle'); return; }
      const r = LANG === 'ko' ? compareKo(ex.tx, t.text) : compareWords(ex.tx, t.text, normalizeAnswer);
      setRes(r); setBest((b) => (!b || r.pct > b.pct ? r : b)); setTries((n) => n + 1); setPhase('res'); track(`lang_speak_${LANG}`);
    } catch (e) {
      setErr(e instanceof SttError ? e.message : e instanceof SpeechError ? (e.code === 'denied' ? L('Mikrofonga ruxsat berilmagan. Brauzer sozlamalarida ruxsat bering.') : e.code === 'nomic' ? L('Mikrofon topilmadi.') : L('Gapingiz tanilmadi. Sekinroq va aniqroq ayting, yana bosing.')) : L('Gapingiz tanilmadi. Sekinroq va aniqroq ayting, yana bosing.'));
      setPhase('idle');
    }
  };

  return (
    <div className="ex ex-speak">
      <div className="ex-q">{L('Eshiting va takrorlab ayting')}</div>
      <div className="big-tx" lang={LANG}>{ex.tx}</div>
      <div className="read-line">{ex.read}</div>
      <div className="uz-line">{ex.uz}</div>
      <Speak text={ex.say} />
      {phase === 'rec' ? (
        <div className="mic-live" role="status">
          <span className="mic-meter" aria-hidden="true" style={{ '--lvl': lvl } as CSSProperties}><i /></span>
          <span className="muted">{L('Tinglayapman…')}</span>
          <button type="button" className="btn primary lg" onClick={() => endRef.current?.()}><Square size={16} aria-hidden="true" /> {L('Tugatdim')}</button>
        </div>
      ) : phase === 'proc' ? <p className="muted" role="status">{L('Tekshirilmoqda…')}</p>
        : canMic && <button type="button" className={`btn lg${phase === 'res' ? '' : ' primary'}`} onClick={() => void start()}><Mic size={18} aria-hidden="true" /> {phase === 'res' ? L('Qayta aytish') : L('Aytish')}</button>}
      {typing && phase !== 'rec' && phase !== 'proc' && (
        <form className="sp-type" onSubmit={(e) => { e.preventDefault(); checkTyped(); }}>
          <input ref={(el) => { if (el && !el.dataset.f) { el.dataset.f = '1'; focusField(el); } }} lang={LANG} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={L('Gapni yozing')} aria-label={L('Gapni yozing')} autoCapitalize="off" autoComplete="off" spellCheck={false} />
          <button type="submit" className="btn sm primary" disabled={!typed.trim()}>{L('Tekshirish')}</button>
        </form>
      )}
      {err && <p className="bad" role="alert">{err}</p>}
      {res && phase === 'res' && (
        <div className={`sp-res ${res.ok ? 'ok' : 'bad'}`} role="status">
          <b>{res.ok ? L('Aniq aytdingiz!') : L('Yana bir urinib ko‘ring')} · {L('Mos kelish: {0}%', [res.pct])}</b>
          <div className="sp-diff" lang={LANG} aria-label={L('Bo‘g‘inlar bo‘yicha')}>{res.diff.map((d, k) => <span key={k} className={d.state}>{d.t}</span>)}</div>
          <small className="muted">{L('Siz aytdingiz')}: <span lang={LANG}>{res.heard}</span></small>
          {res.tips.map((t) => <p key={t} className="sp-tip">{t}</p>)}
        </div>
      )}
      <div className="sp-actions">
        {best && phase === 'res' && <button type="button" className="btn primary lg" onClick={() => onDone(best.ok, '', true)}>{L('Davom etish')} <ArrowRight size={18} aria-hidden="true" /></button>}
        {canMic && !typing && phase !== 'rec' && phase !== 'proc' && <button type="button" className="link-btn" onClick={() => setTyping(true)}>{L('Gapira olmayman — yozib javob beraman')}</button>}
        {phase !== 'rec' && phase !== 'proc' && !best && (tries === 0 || !!err || !canMic) && <button type="button" className="link-btn" onClick={onSkip}>{L('O‘tkazib yuborish')}</button>}
      </div>
    </div>
  );
}

/** Missiya: haqiqiy vaziyatni rol bo'yicha o'ynash. Sherik gapi eshitiladi (o'qilishi va ma'nosi ostida), o'quvchi navbatida to'g'ri javobni tanlaydi. */
function TalkView({ ex, onDone }: { ex: Extract<Exercise, { kind: 'talk' }>; onDone: (ok: boolean, correct: string, silent?: boolean) => void }) {
  const LANG = useLang();
  const [step, setStep] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [bad, setBad] = useState<number[]>([]); // shu navbatda noto'g'ri tanlanganlar: o'chiq qoladi
  const endRef = useRef<HTMLDivElement>(null);
  const turn = ex.turns[step];
  useEffect(() => { if (turn && turn.who === 'A') { void playAudio(LANG, turn.say, 1, 'a'); } }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [step, bad]);
  const finished = step >= ex.turns.length;
  const choose = (i: number) => {
    if (!turn || turn.answer === undefined) return;
    if (i === turn.answer) { setBad([]); void playAudio(LANG, turn.say, 1, 'b'); sfx('ok'); setStep(step + 1); } else { setBad((b) => (b.includes(i) ? b : [...b, i])); setMistakes((m) => m + 1); sfx('bad'); }
  };
  return (
    <div className="ex ex-talk">
      <div className="ex-q">{L('Missiya')}: {ex.introUz}</div>
      <p className="muted">{L('Siz — pastdagi (o‘ng) qatnashchisiz. To‘g‘ri javobni tanlang.')}</p>
      <div className="chat" aria-live="polite">
        {ex.turns.slice(0, Math.min(step + 1, ex.turns.length)).map((t, k) => {
          const shown = t.who === 'A' || k < step;
          if (!shown) return null;
          return (
            <div key={k} className={`bubble ${t.who === 'A' ? 'them' : 'me'}`}>
              <span lang={LANG} className="b-ko">{t.tx}</span><small>{t.read}</small><small className="muted">{t.uz}</small>
              {t.who === 'A' && !isSilent(LANG) && <button type="button" className="speak-btn mini" onClick={() => void playAudio(LANG, t.say, 1, t.who === 'B' ? 'b' : 'a')} aria-label={L('Tinglash')}><Volume2 size={16} aria-hidden="true" /></button>}
            </div>
          );
        })}
      </div>
      {!finished && turn?.who === 'B' && turn.options && (
        <div className="opts one" role="group" aria-label={L('Javob variantlari')}>
          {turn.options.map((o, i) => <button key={o} type="button" className={`opt ko${bad.includes(i) ? ' bad' : ''}`} lang={LANG} disabled={bad.includes(i)} onClick={() => choose(i)}>{o}</button>)}
        </div>
      )}
      {!finished && turn?.who === 'A' && <button type="button" className="btn primary lg ex-next" onClick={() => setStep(step + 1)}>{L('Davom etish')} <ArrowRight size={18} aria-hidden="true" /></button>}
      {finished && (
        <div className={`sp-res ${mistakes <= 1 ? 'ok' : 'bad'}`} role="status">
          <b>{mistakes === 0 ? L('Xatosiz suhbat!') : mistakes <= 1 ? L('Yaxshi suhbat!') : L('Suhbatni yana mashq qiling')}</b>
          <button type="button" className="btn primary lg" onClick={() => onDone(mistakes <= 1, '', true)}>{L('Davom etish')} <ArrowRight size={18} aria-hidden="true" /></button>
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}

/** Yo'naltirilgan yozish: o'quvchi gapni koreyscha yozadi (ekrandagi jamo klaviaturasi), aniq tekshiriladi. */
function WriteView({ ex, onDone }: { ex: Extract<Exercise, { kind: 'write' }>; onDone: (ok: boolean, correct: string) => void }) {
  const LANG = useLang();
  const [raw, setRaw] = useState('');
  const [locked, setLocked] = useState(false);
  useEffect(() => { setRaw(''); setLocked(false); }, [ex]);
  const check = () => { setLocked(true); const text = LANG === 'ko' ? composeJamo(raw) : raw; onDone(grade(ex, { text }), ex.accept[0]!); };
  return (
    <div className="ex">
      <div className="ex-q">{LANG_TEXT[LANG].write()}</div>
      <div className="uz-big">{ex.promptUz}</div>
      {ex.hintUz && <p className="muted" lang={LANG}>{L('Maslahat')}: {ex.hintUz}</p>}
      {LANG === 'ko' ? <JamoKeyboard value={raw} onChange={setRaw} disabled={locked} space /> : LANG === 'ru' ? <CyrInput value={raw} onChange={setRaw} disabled={locked} onEnter={check} /> : <LatinInput value={raw} onChange={setRaw} disabled={locked} lang={LANG} onEnter={check} />}
      <button type="button" className="btn primary lg ex-next" disabled={locked || !raw} onClick={check}>{L('Tekshirish')}</button>
    </div>
  );
}

function MatchView({ ex, onDone }: { ex: Extract<Exercise, { kind: 'match' }>; onDone: (ok: boolean, answer: string) => void }) {
  const LANG = useLang();
  const left = useMemo(() => ex.pairs.map((p) => ({ id: p.id, t: p.a })), [ex]);
  const right = useMemo(() => shuffle(ex.pairs.map((p) => ({ id: p.id, t: p.b })), Math.random), [ex]);
  const [sel, setSel] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [miss, setMiss] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => { setSel(null); setDone([]); setMiss(0); }, [ex]);
  const tapRight = (id: string) => {
    if (!sel) return;
    if (sel === id) { const nd = [...done, id]; setDone(nd); setSel(null); sfx('ok'); if (nd.length === ex.pairs.length) onDone(miss === 0, ''); }
    else { setMiss(miss + 1); setFlash(id); setTimeout(() => setFlash(null), 450); sfx('bad'); }
  };
  return (
    <div className="ex">
      <div className="ex-q">{L('Juftini toping')}</div>
      <div className="match">
        <div className="match-col" lang={LANG}>{left.map((l) => <button key={l.id} type="button" className={`opt ko${sel === l.id ? ' sel' : ''}${done.includes(l.id) ? ' ok' : ''}`} disabled={done.includes(l.id)} onClick={() => { setSel(l.id); { const pr = ex.pairs.find((p) => p.id === l.id)!; void playAudio(LANG, pr.say ?? pr.a); }; }}>{l.t}</button>)}</div>
        <div className="match-col">{right.map((r) => <button key={r.id} type="button" className={`opt${done.includes(r.id) ? ' ok' : ''}${flash === r.id ? ' bad' : ''}`} disabled={done.includes(r.id)} onClick={() => tapRight(r.id)}>{r.t}</button>)}</div>
      </div>
    </div>
  );
}

const cardOf = (course: LangCourse, id: string): Card | undefined => course.modules.flatMap((m) => m.lessons).flatMap((l) => l.cards).find((c) => c.id === id);

/** Dars sessiyasi: mashqlar ketma-ketligi, har javobdan keyin qisqa fikr, xatolar oxirida bir marta qayta so'raladi (jazosiz). */
/** Standart dars sessiyasi (hisob bor va mikrofon bo'lsa — gapirish mashqlari ham). */
export const defaultSession = (course: LangCourse, lesson: LangLesson): Exercise[] => buildSession({ course, lesson, progress: loadProgress(course.id), now: Date.now(), rnd: Math.random, speak: true }); // mikrofon yo'q bo'lsa ham: gapirish mashqida yozib javob beriladi

export interface FinishResult { pct: number; passed: boolean; xp: number; ok: number; total: number }
/** Dars qismi: 1-qism darsni «o'tilgan» qilmaydi (alohida kalit), 2-qism ikkala qismning umumiy foizi bilan darsni yopadi. */
export interface PartInfo { n: 1 | 2; carry?: { ok: number; total: number } }
export const partKey = (lessonId: string): string => `${lessonId}.p1`;

export function Player({ course, lesson, build, passPct = PASS_PCT, quiet = false, part, onExit, onFinished }: {
  course: LangCourse; lesson: LangLesson; build?: () => Exercise[]; passPct?: number; /** jim test (daraja testi): javob ko'rsatilmaydi, qayta so'ralmaydi, XP/progress yozilmaydi */ quiet?: boolean; part?: PartInfo;
  onExit: () => void; onFinished: (r: FinishResult) => void;
}) {
  const LANG = course.id;
  const [queue, setQueue] = useState<Exercise[]>(() => build ? build() : defaultSession(course, lesson));
  const [i, setI] = useState(0);
  const [fb, setFb] = useState<{ ok: boolean; correct: string; card?: Card } | null>(null);
  const results = useRef<{ id: string; ok: boolean }[]>([]);
  const firstTry = useRef(new Set<number>());
  const retried = useRef(new Set<number>());
  const scored = useRef({ ok: 0, total: 0 });
  const startedAt = useRef(Date.now());
  const skillTally = useRef<Partial<Record<Skill, { ok: number; n: number }>>>({});
  const [finished, setFinished] = useState<FinishResult | null>(null);
  useEffect(() => { unlockAudio(); preloadAudio(LANG); prefetchAudio(LANG, queue.flatMap(audioOf)); for (const s of new Set(queue.flatMap((e) => (e.kind === 'learn' && e.card.pic ? [e.card.pic] : e.kind === 'pick' && e.mode === 'pic' ? e.options : [])))) { const im = new Image(); im.src = picUrl(s); } if (!quiet && part?.n !== 2) track(`lang_start_${LANG}`); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const ex = queue[i];
  const total = queue.length;

  const answered = (ok: boolean, correct: string, silent = false) => {
    if (!ex) return;
    if (!firstTry.current.has(i) && !retried.current.has(i)) {
      firstTry.current.add(i);
      scored.current.total++; if (ok) scored.current.ok++;
      const sk = skillOf(ex); if (sk) { const t = (skillTally.current[sk] ??= { ok: 0, n: 0 }); t.n++; if (ok) t.ok++; }
      const ids = ex.kind === 'pick' || ex.kind === 'type' ? [ex.cardId] : ex.kind === 'match' ? ex.pairs.map((p) => p.id) : [];
      for (const id of ids) results.current.push({ id, ok });
      if (!ok && !quiet && ex.kind !== 'speak' && ex.kind !== 'talk') { const again = queue.length; retried.current.add(again); setQueue((q) => [...q, ex]); } // xato: oxirida yana bir marta
    }
    if (quiet) { next(); return; }
    sfx(ok ? 'ok' : 'bad');
    if (silent) { next(); return; } // gapirish: o'z natija paneli bor
    const card = ex.kind === 'pick' || ex.kind === 'type' || ex.kind === 'trace' ? cardOf(course, ex.cardId) : undefined;
    setFb({ ok, correct, card });
  };

  const next = () => {
    setFb(null);
    // Keyingi mashqda telefon klaviaturasi kerak bo'lsa (nemis/turk), tugma bosilishi ichida ochamiz; rus (ekrandagi) va koreys (jamo) klaviaturasida OS klaviaturasi kerak emas
    const nx = queue[i + 1];
    if (nx && (nx.kind === 'type' || nx.kind === 'write') && (LANG === 'de' || LANG === 'tr')) primeKeyboard(); else releaseKeyboard();
    if (i + 1 < queue.length) { setI(i + 1); return; }
    // yakun
    const { ok, total: nTot } = scored.current;
    const partPct = nTot ? Math.round((100 * ok) / nTot) : 100;
    const carry = part?.carry;
    const pct = carry ? Math.round((100 * (ok + carry.ok)) / Math.max(1, nTot + carry.total)) : partPct; // 2-qism: butun dars bo'yicha
    const passed = pct >= passPct;
    if (quiet) { const r0 = { pct, passed, xp: 0, ok, total: nTot }; setFinished(r0); onFinished(r0); return; }
    const prev = loadProgress(LANG);
    const first = part?.n === 1; // 1-qism: faqat takrorlash natijalari va vaqt; dars o'tilmaydi
    const prog = applyResults(prev, first ? partKey(lesson.id) : lesson.id, results.current, first ? partPct : pct, Date.now(), skillTally.current, (Date.now() - startedAt.current) / 1000);
    saveProgress(LANG, prog);
    if (!first && course.id === 'ko') for (const m of crossedMilestones(lessonsDone(course, prev), lessonsDone(course, prog))) track(`lang_ms_${m}` as 'lang_ms_3');
    const xp = first ? 5 + Math.round(partPct / 20) : passed ? 15 + Math.round(pct / 10) : 5;
    addXp(xp, 'lesson', `${first ? partKey(lesson.id) : lesson.id}:${dayKey()}`);
    if (passed && !first) { confetti(60); sfx('level'); }
    if (!first) track(`lang_done_${course.id}`);
    const r = { pct: first ? partPct : pct, passed: first ? true : passed, xp, ok, total: nTot };
    setFinished(r); onFinished(r);
  };

  if (finished) return null;
  if (!ex) return null;
  const pctBar = Math.round((i / total) * 100);

  return (
    <LangCtx.Provider value={LANG}>
    <div className={`player${fb ? ' has-fb' : ''}`}>
      <AudioStatus />
      <div className="player-top">
        <button type="button" className="icon-btn" onClick={onExit} aria-label={L('Chiqish')}><X size={20} aria-hidden="true" /></button>
        {part && <span className="part-tag">{part.n}/2</span>}
      <div className="pbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pctBar} aria-label={L('Dars bo‘yicha')}><i style={{ width: `${pctBar}%` }} /></div>
      </div>
      <div className="player-body">
        {ex.kind === 'trace' && <TraceView key={i} ex={ex} onDone={answered} />}
        {ex.kind === 'learn' && <LearnView key={i} card={ex.card} onNext={next} decode={lesson.id.startsWith('ko.h')} />}
        {ex.kind === 'pick' && <PickView key={i} ex={ex} onDone={answered} quiet={quiet} />}
        {ex.kind === 'build' && <BuildView key={i} ex={ex} onDone={answered} />}
        {ex.kind === 'type' && <TypeView key={i} ex={ex} onDone={answered} />}
        {ex.kind === 'talk' && <TalkView key={i} ex={ex} onDone={answered} />}
        {ex.kind === 'write' && <WriteView key={i} ex={ex} onDone={answered} />}
        {ex.kind === 'speak' && <SpeakView key={i} ex={ex} onDone={answered} onSkip={next} />}
        {ex.kind === 'match' && <MatchView key={i} ex={ex} onDone={answered} />}
      </div>
      {fb && (
        <div className={`fb ${fb.ok ? 'ok' : 'bad'}`} role="status">
          <div className="fb-head">{fb.ok ? <><Check size={20} aria-hidden="true" /> {L('To‘g‘ri!')}</> : <><X size={20} aria-hidden="true" /> {L('Aniq javob')}</>}</div>
          {!fb.ok && fb.correct && <div className="fb-ans" lang={LANG}>{fb.correct}</div>}
          {fb.card && <div className="fb-card"><span lang={LANG} className="fb-ko"><ArtText text={fb.card.tx} /></span> {!isSilent(LANG) && <button type="button" className="speak-btn ref-play" onClick={() => void playAudio(LANG, fb.card!.say ?? fb.card!.tx)} aria-label={L('Tinglash')}><Volume2 size={16} aria-hidden="true" /></button>}{[...new Set([fb.card.read, fb.card.uz])].filter(Boolean).map((t) => <span key={t}> · {t}</span>)}</div>}
          <button type="button" className="btn primary lg" autoFocus onClick={next}>{L('Davom etish')} <ArrowRight size={18} aria-hidden="true" /></button>
        </div>
      )}
    </div>
    </LangCtx.Provider>
  );
}

export type { Answer };
