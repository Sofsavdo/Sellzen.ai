import { Lightbulb, Mic, ShieldCheck, Sparkles } from 'lucide-react';
import { trackUser } from '../lib/track';
import { Illo } from '../components/Illo';
import { useEffect, useRef, useState } from 'react';
import { EvalCard } from '../components/EvalCard';
import { JoinForm } from '../components/JoinForm';
import { getAccount } from '../lib/account';
import { aiEnabled, aiEvaluateSpeaking, aiFollowup, packAudio, type Evaluation } from '../lib/ai';
import { AiAvatar, type AiPhase } from '../components/AiAvatar';
import type { CoachEmotion } from '../content/personas';
import { capBand } from '../lib/progress';
import { reviewAll } from '../lib/speakingReview';
import { Examiner, summarize, type Summary, type TurnStat } from '../lib/examiner';
import { SpeechError, speechErrorText, sayReaction, stopSpeaking, type MicStatus, type Signal, type TurnResult } from '../lib/speech';
import { recorderSupported, serverSttReady, serverTurn, sttStatusPending, waitSttStatus } from '../lib/voiceTurn';
import { sayExam } from '../lib/examVoice';
import { clarityLevel, clarityPct, weakList } from '../lib/pronunciation';
import type { Reaction } from '../content/roasts';
import { detectSlip } from '../lib/roast';
import { saveResult } from '../lib/storage';
import { addXp, personaLevel, useProfile } from '../lib/store';
import { focusField } from '../lib/keyboard';
import { L } from '../i18n';

type Stage = 'intro' | 'live' | 'report';
type Status = 'speaking' | 'listening' | 'prep' | 'thinking';
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function Speaking() {
  const profile = useProfile();
  const [acct, setAcct] = useState(getAccount());
  // Ovoz faqat serverda taniladi (ElevenLabs Scribe): brauzer tanishi ishlatilmaydi. Hisobsiz yoki server o'chiq bo'lsa — yozma rejim.
  const [sttReady, setSttReady] = useState(() => serverSttReady());
  useEffect(() => { void (sttStatusPending() ? waitSttStatus() : Promise.resolve()).then(() => setSttReady(serverSttReady())); }, [acct]);
  const supported = sttReady && recorderSupported() && !!acct;
  const [stage, setStage] = useState<Stage>('intro');
  const [textOnly, setTextOnly] = useState(false);
  const textMode = textOnly || !supported; // ovozli rejim faqat server tanishi bilan; aks holda yozma
  const [caption, setCaption] = useState('');
  const [hint, setHint] = useState('');
  const [reaction, setReaction] = useState<Reaction | null>(null);
  const [flash, setFlash] = useState(false);
  const flashed = useRef(false);
  const [status, setStatus] = useState<Status>('thinking');
  const [part, setPart] = useState(0);
  const [interim, setInterim] = useState('');
  const [prepLeft, setPrepLeft] = useState(60);
  const [elapsed, setElapsed] = useState(0);
  const [err, setErr] = useState('');
  const [typed, setTyped] = useState('');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [turns, setTurns] = useState<TurnStat[]>([]);
  const [timed, setTimed] = useState(true);
  const [aiOn, setAiOn] = useState(false);
  const [aiEval, setAiEval] = useState<Evaluation | null>(null);
  const [aiState, setAiState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [aiErr, setAiErr] = useState('');
  const [mic, setMic] = useState<MicStatus>('starting');
  const [review, setReview] = useState<string | null>(null);
  const reviewRes = useRef<((a: 'ok' | 'redo') => void) | null>(null);
  const forceText = useRef(false);
  const clipsRef = useRef<{ turn: number; blob: Blob; mime: string }[]>([]); // javoblar ovozi: faqat xotirada, hisobotda AI eshitishi uchun; ekrandan chiqilsa o'chadi
  const clarRef = useRef<{ score: number | null; seconds: number; weak: string[] }[]>([]);
  const [clarity, setClarity] = useState<{ pct: number | null; weak: string[] }>({ pct: null, weak: [] });
  useEffect(() => { void aiEnabled().then(setAiOn); }, []);

  const sig = useRef<Signal>({ cancelled: false });
  const endRef = useRef<(() => void) | null>(null);
  const textResolve = useRef<((r: TurnResult) => void) | null>(null);
  const prepSkip = useRef<(() => void) | null>(null);
  const textModeRef = useRef(textMode);
  textModeRef.current = textMode;

  useEffect(() => () => { sig.current.cancelled = true; stopSpeaking(); endRef.current?.(); }, []);

  const prep = () => new Promise<void>((resolve) => {
    setStatus('prep'); setPrepLeft(60);
    let left = 60;
    const id = setInterval(() => { left -= 1; setPrepLeft(left); if (left <= 0 || sig.current.cancelled) done(); }, 1000);
    function done() { clearInterval(id); prepSkip.current = null; resolve(); }
    prepSkip.current = done;
  });

  const getTurn = async (mono: boolean): Promise<TurnResult> => {
    const t0 = Date.now();
    const tick = setInterval(() => setElapsed((Date.now() - t0) / 1000), 250);
    setMic('starting');
    try {
      if (!textModeRef.current) {
        // Vaqtincha xato (tarmoq, server band, juda qisqa ovoz) yoki mikrofon butunlay jim: bir marta qayta tinglaymiz —
        // bitta uzilish tufayli butun suhbat yozma rejimga o'tib ketmasin. Ruxsat yo'q / mikrofon yo'q — darhol yozma rejim.
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const r = await serverTurn({
              silenceMs: mono ? 6000 : 2300, maxMs: mono ? 125_000 : 60_000, noSpeechMs: 12_000,
              onInterim: (t) => { setInterim(t); if (personaLevel() >= 1 && !flashed.current && detectSlip(t)) { flashed.current = true; setFlash(true); } },
              onStatus: setMic, signal: sig.current, endRef,
            });
            if (sig.current.cancelled || forceText.current) { if (!forceText.current) return r; break; }
            if (!r.text.trim() && r.heard === false && attempt === 0) { setErr(L('Mikrofon ovoz olmadi. Mikrofon yoqilganini va ovoz balandligini tekshirib, qayta gapiring.')); continue; }
            setErr('');
            return r;
          } catch (e) {
            if (sig.current.cancelled) break;
            if (e instanceof SpeechError && e.retryable && attempt === 0) { setErr(L('Aloqa uzildi — qayta tinglayapman…')); continue; }
            setErr(L('{0} Suhbat yozma davom etadi.', [speechErrorText(e)]));
            break;
          }
        }
        setTextOnly(true); textModeRef.current = true; setTimed(false); forceText.current = false;
      }
      return await new Promise<TurnResult>((resolve) => { textResolve.current = resolve; });
    } finally { clearInterval(tick); }
  };

  /** Ovozli javobdan keyin tanilgan matnni ko'rsatadi: noto'g'ri tushunilgan bo'lsa qayta aytish mumkin. */
  const confirmTurn = (text: string): Promise<'ok' | 'redo'> => new Promise((resolve) => {
    setReview(text);
    const finishWith = (a: 'ok' | 'redo') => { clearTimeout(timer); reviewRes.current = null; setReview(null); resolve(a); };
    const timer = setTimeout(() => finishWith('ok'), 3200);
    reviewRes.current = finishWith;
  });

  const run = async () => {
    setErr(''); setSummary(null); setAiEval(null); setAiState('idle'); setTimed(supported && !textMode); clarRef.current = []; clipsRef.current = []; setClarity({ pct: null, weak: [] });
    const useAiNow = aiOn && !!getAccount();
    let aiAsked = 0;
    sig.current = { cancelled: false };
    const ex = new Examiner(Math.random, personaLevel(profile), profile.level);
    setStage('live'); trackUser('speaking_start');
    let step = ex.start();
    while (!sig.current.cancelled) {
      setPart(step.part); setInterim(''); setTyped(''); setElapsed(0); setFlash(false); flashed.current = false;
      if (step.reaction) { setReaction(step.reaction); setStatus('speaking'); await sayReaction(step.reaction, sig.current); if (sig.current.cancelled) return; }
      setCaption(step.say); setHint(ex.hintFor(step.say) ?? ''); setStatus('speaking');
      await sayExam(step.say, sig.current); // tayyor klip → server ovozi (AI savoli) → jim (matn ekranda); brauzer ovozi yo'q
      if (sig.current.cancelled) return;
      if (step.wait === 'end') break;
      if (step.wait === 'prep') { await prep(); if (sig.current.cancelled) return; step = ex.beginMonologue(); continue; }
      setReaction(null);
      let r: TurnResult;
      for (;;) {
        setStatus('listening'); setInterim('');
        r = await getTurn(step.wait === 'monologue');
        if (sig.current.cancelled) return;
        if (textModeRef.current || !r.text.trim()) break;
        setStatus('thinking');
        if ((await confirmTurn(r.text)) === 'ok') break;
        if (sig.current.cancelled) return;
      }
      setStatus('thinking');
      if (!textModeRef.current && r.text.trim()) clarRef.current.push({ score: r.score ?? null, seconds: r.seconds, weak: r.weak ?? [] });
      const before = ex.turns.length;
      step = ex.answer(r.text, textModeRef.current ? 0 : r.seconds, r.latencyMs);
      if (!textModeRef.current && r.blob && r.mime && ex.turns.length > before) clipsRef.current.push({ turn: before, blob: r.blob, mime: r.mime });
      // AI: yaxshi javobdan keyin skriptdagi savol o'rniga javobga bog'liq savol (xatoda skript davom etadi)
      const last = ex.turns.at(-1);
      if (useAiNow && aiAsked < 4 && ex.turns.length > before && last && last.words >= 8 && step.wait === 'answer' && (step.part === 1 || step.part === 3)) {
        const r2 = await aiFollowup(last.q, last.text, personaLevel());
        if (sig.current.cancelled) return;
        if (r2.closed) aiAsked = 4; // tarif yo'q yoki limit tugagan: har javobdan keyin bekorga kutmaymiz (jurnal: haftasiga ~680 ta 402)
        if (r2.question) { aiAsked += 1; ex.overrideQuestion(r2.question); step = { ...step, say: r2.question }; }
        // Aniq grammatik xato topilgan bo'lsa qoidaviy tuzatish qoladi, aks holda AI reaksiyasi
        if (r2.reaction && !(step.reaction && detectSlip(last.text))) step = { ...step, reaction: r2.reaction };
      }
    }
    if (sig.current.cancelled) return;
    const useTimed = !textModeRef.current;
    const s = summarize(ex.turns, useTimed);
    setTurns(ex.turns); setSummary(s); setTimed(useTimed); setClarity({ pct: clarityPct(clarRef.current), weak: weakList(clarRef.current) }); setStage('report');
    if (useAiNow) { setAiState('loading'); void packAudio(clipsRef.current).then((audio) => { clipsRef.current = []; /* ovoz xotiradan tozalanadi */ return aiEvaluateSpeaking(ex.turns.map((t) => ({ q: t.q, text: t.text })), audio); }).then((e) => { setAiEval(e); setAiState('idle'); saveResult({ kind: 'speaking', title: L('Speaking: AI baho'), correct: ex.turns.filter((t) => t.words >= 12).length, total: ex.turns.length, band: e.overall, level: profile.level ?? undefined }); }).catch((e: Error) => { setAiErr(e.message); setAiState('error'); }); }
    saveResult({ kind: 'speaking', title: 'Speaking: jonli suhbat', correct: ex.turns.filter((t) => t.words >= 12).length, total: ex.turns.length, band: capBand(Math.min(6.5, Math.round(((s.fluencyBand + s.lexicalBand) / 2) * 2) / 2), profile.level ?? undefined), level: profile.level ?? undefined });
    addXp(30);
  };

  const abort = () => { sig.current.cancelled = true; stopSpeaking(); endRef.current?.(); prepSkip.current?.(); reviewRes.current?.('ok'); setStage('intro'); };
  const switchToText = () => { forceText.current = true; endRef.current?.(); };
  const submitText = () => { if (!typed.trim()) return; textResolve.current?.({ text: typed.trim(), seconds: 0, latencyMs: 0 }); textResolve.current = null; };

  if (stage === 'intro') {
    return (
      <div>
        <div className="stage">
          <div className="hero">
            <Illo kind="mic" size={96} />
            <div>
              <span className="eyebrow"><Mic size={15} />  {L('Jonli ovozli suhbat')}</span>
              <h2 style={{ marginBottom: 8 }}>{L('Speaking: ustoz bilan suhbat')}</h2>
              <p style={{ color: 'var(--ink-2)' }}>{L('IELTS tartibida: Part 1, Part 2 (monolog), Part 3.')}</p>
              <div className="row">
                <span className="pill"><ShieldCheck size={14} />  {L('Ovoz saqlanmaydi')}</span>
                <span className="pill">{L('Part 1 · 2 · 3')}</span>
                <span className="pill">{L('~10 daqiqa')}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <h3>{L('Boshlashdan oldin')}</h3>
          {!supported && <p className="notice">{!acct ? L('Ovozli suhbat uchun hisobingizga kiring (ovoz serverda taniladi). Hozircha yozib javob berishingiz mumkin.') : !recorderSupported() ? L('Bu brauzer mikrofonni yozib olishni qo‘llamaydi — yozib javob bering.') : L('Ovozli tanish hozir band yoki o‘chiq — yozib javob bering.')}</p>}
          {!acct && <JoinForm onJoined={setAcct} text={L('Ovozli suhbat va AI baho uchun hisobingizga kiring.')} />}
          <p><label><input type="checkbox" checked={textMode} disabled={!supported} onChange={(e) => setTextOnly(e.target.checked)} />  {L('Mikrofonsiz rejim (yozib javob berish)')}</label></p>
          <button className="btn primary lg" onClick={() => void run()}><Mic size={18} />  {L('Suhbatni boshlash')}</button>
          <p className="evidence" style={{ marginTop: 14 }}>
            
            {aiOn ? L('Imtihonchi savollarni IELTS tartibida beradi va javobingizga qarab qo‘shimcha savol so‘raydi. Qisqa javobda «batafsilroq ayting» deydi.') : L('Imtihonchi savollarni IELTS tartibida beradi. Qisqa javobda «batafsilroq ayting» deydi.')}
          </p>
        </div>
      </div>
    );
  }

  if (stage === 'report' && summary) {
    return (
      <div>
        <div className="card hero">
          <Illo kind="trophy" size={90} />
          <div>
            <h2 style={{ margin: 0 }}>{L('Suhbat tugadi')}</h2>
            <p style={{ margin: '4px 0' }}>{L('+30 XP.')} </p>
            <div className="row">
              <span className="pill">{L('Fluency (taxm.):')} <b>{summary.fluencyBand.toFixed(1)}</b></span>
              <span className="pill">{L('Lexical (taxm.):')} <b>{summary.lexicalBand.toFixed(1)}</b></span>
              {clarity.pct !== null && <span className="pill">{L('Tushunarlilik (taxm.):')} <b>{clarity.pct}%</b></span>}
              {!aiEval && <span className="pill">{aiState === 'loading' ? L('AI baholayapti…') : L('Grammar va Pronunciation: AI kerak')}</span>}
            </div>
          </div>
        </div>
        {clarity.pct !== null && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>{L('Nutq aniqligi')}: <span className="big">{clarity.pct}%</span></h3>
            <p>{clarityLevel(clarity.pct) === 'high' ? L('Nutqingiz aniq tanildi — so‘zlarning deyarli hammasi birinchi eshitishdayoq tushunarli bo‘ldi.') : clarityLevel(clarity.pct) === 'mid' ? L('Ko‘p so‘zlar aniq tanildi, ayrimlari noaniq chiqdi. Quyidagi so‘zlarni sekinroq va aniqroq ayting.') : L('Bir qancha so‘zlar noaniq chiqdi. Sekinroq gapiring, har bir so‘zning oxirgi tovushini aniq ayting va quyidagi so‘zlarni mashq qiling.')}</p>
            {clarity.weak.length > 0 && <p className="fb-line">{L('Noaniq chiqqan so‘zlar:')} {clarity.weak.map((w) => <span key={w} className="chip-up">{w}</span>)}</p>}
          </div>
        )}
        {aiEval && <EvalCard ev={aiEval} source="coach" title={L('AI baho (suhbat matni bo‘yicha)')} />}
        {aiState === 'error' && <p className="notice">{L('AI baho berolmadi:')} {aiErr}{/tarif|limit/i.test(aiErr) && <> <a href="#/pricing">{L('Tariflar')}</a></>}{L('. Quyidagi qoidaviy tahlil ishlaydi.')}</p>}
        <div className="card">
          <div className="table-scroll"><table className="data wrap">
            <tbody>
              <tr><td>{L('Javoblar soni')}</td><td>{summary.answers}</td></tr>
              <tr><td>{L('Jami so‘zlar / o‘rtacha javob')}</td><td>{summary.words} / {summary.avgWords.toFixed(1)}</td></tr>
              <tr><td>{L('Nutq tezligi')}</td><td>{timed && summary.wpm !== null ? L('{0} so‘z/daqiqa', [summary.wpm]) : L('yozma rejimda o‘lchanmaydi')}</td></tr>
              <tr><td>{L('To‘ldiruvchilar (um, uh)')}</td><td>{L('har 100 so‘zga {0}', [summary.fillerPer100.toFixed(1)])}</td></tr>
              <tr><td>{L('Javobdan oldin o‘ylash')}</td><td>{summary.avgLatencySec !== null ? `${summary.avgLatencySec.toFixed(1)} s` : '—'}</td></tr>
              <tr><td>{L('So‘z xilma-xilligi')}</td><td>{(summary.lexicalRatio * 100).toFixed(0)}%</td></tr>
            </tbody>
          </table></div>
          <h3>{L('Tavsiyalar')}</h3>
          <ul>{summary.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
        <div className="card">
          <h3>{L('Javoblar tahlili')}</h3>
          <p className="evidence">{L('Har javob bo‘yicha xatolar va yaxshiroq variant.')}</p>
        </div>
        {reviewAll(turns).map((r, i) => (
          <div className="card review" key={i}>
            <div className="row"><span className="pill">{L('Part {0}', [r.part])}</span><b>{r.q}</b></div>
            <div className="fb-block"><small>{L('Sizning javobingiz')}</small><p>{r.text || L('(javob yo‘q)')}</p></div>
            {r.lengthNote && <p className="fb-line">• {r.lengthNote}</p>}
            {r.issues.map((x) => <div key={x.id} className="fb-line"><b><del>{x.wrong}</del> → <ins>{x.right}</ins></b><br /><span>{x.ruleUz}</span></div>)}
            {(r.advanced.length > 0 || r.phrases.length > 0) && <p className="fb-line ok">{L('Yaxshi:')} {[...r.phrases, ...r.advanced].map((w) => <span key={w} className="chip-ok">{w}</span>)}</p>}
            {r.model && (
              <div className="fb-block up">
                <small><Sparkles size={13} />  {L('Bunday aytsa yaxshiroq (namuna)')}</small>
                <p>{r.model.model}</p>
                <p className="fb-line">{r.model.phrases.map((w) => <span key={w} className="chip-up">{w}</span>)}</p>
                <p className="fb-line"><Lightbulb size={14} style={{ verticalAlign: -2 }} /> {r.model.tipUz}</p>
              </div>
            )}
          </div>
        ))}
        <div className="card">
          <div className="row" style={{ marginTop: 10 }}><button className="btn primary" onClick={() => setStage('intro')}>{L('Qayta o‘tish')}</button></div>
        </div>
      </div>
    );
  }

  // Imtihonchi yuzi: holatga (tinglayapti/o'ylayapti/gapiryapti) va hissiyotga (kulish, g'azab, hayrat…) qarab o'zgaradi — Coach'dagi bilan bir xil AiAvatar
  const avPhase: AiPhase = flash && status === 'listening' ? 'speaking' : status === 'speaking' ? 'speaking' : status === 'listening' ? 'listening' : status === 'prep' ? 'idle' : 'thinking';
  const avEmotion: CoachEmotion = flash && status === 'listening' ? 'angry' : reaction && status === 'speaking' ? reaction.emotion : status === 'speaking' && part === 0 ? 'happy' : 'neutral'; // tanishuvda iliq tabassum
  const statusLabel = status === 'speaking' ? L('Ustoz gapiryapti') : status === 'listening' ? L('Sizni tinglayapti') : status === 'prep' ? L('Tayyorgarlik vaqti') : L('O‘ylayapti');
  return (
    <div>
      <div className="stage">
        <div className="stage-top">
          <span className="pill">{part === 0 ? 'Tanishuv' : `Part ${part}`}</span>
          <span className={`pill ${status === 'listening' ? 'ok' : ''}`}>{statusLabel}</span>
          <button className="btn sm" onClick={abort}>{L('Tugatish')}</button>
        </div>
        <div className="stage-center">
          <div className={`mascot-wrap ${status}`}><AiAvatar phase={avPhase} emotion={avEmotion} size={150} look={personaLevel(profile)} /></div>
          {reaction && <div className="bubble" style={{ maxWidth: 640 }}><b>{reaction.uz}</b><div className="evidence">{reaction.en}</div></div>}
          <div className="say">{caption}</div>
          {hint && <p className="hint-uz"><b>{L('O‘zbekcha:')}</b> {hint}</p>}
          {status === 'listening' && !textMode && <span className="wave" aria-hidden="true" style={{ opacity: mic === 'speech' ? 1 : .35 }}><i /><i /><i /><i /><i /><i /><i /></span>}
          {status === 'listening' && !textMode && <span className={`pill ${mic === 'starting' ? '' : 'ok'}`}>{mic === 'starting' ? L('Mikrofon ulanmoqda…') : mic === 'mic' ? L('Mikrofon tayyor, gapiring') : 'Eshityapman'}</span>}
          {err && <p className="notice">{err}</p>}
          {review !== null && (
            <div style={{ width: '100%', maxWidth: 720 }}>
              <div className="transcript"><span className="evidence">{L('Siz aytdingiz:')}</span><br /><b>{review}</b></div>
              <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
                <button className="btn primary" onClick={() => reviewRes.current?.('ok')}>{L('To‘g‘ri, davom etish')}</button>
                <button className="btn" onClick={() => reviewRes.current?.('redo')}>{L('Noto‘g‘ri tushundi, qayta aytaman')}</button>
              </div>
            </div>
          )}

          {status === 'prep' && (
            <div className="row" style={{ justifyContent: 'center' }}>
              <span className="timer">{mmss(prepLeft)}</span>
              <button className="btn primary" onClick={() => prepSkip.current?.()}>{L('Tayyorman')}</button>
              <span className="evidence" style={{ width: '100%' }}>{L('Fikrlaringizni o‘ylab oling. Hech narsa yozib olinmaydi.')}</span>
            </div>
          )}

          {status === 'listening' && !textMode && (
            <>
              <div className="transcript">{interim || <span className="evidence">{L('Gapiring…')}</span>}</div>
              <div className="row" style={{ justifyContent: 'center' }}>
                {part === 2 && <span className="timer">{mmss(elapsed)} / 2:00</span>}
                <button className="btn primary lg" onClick={() => endRef.current?.()}>{L('Men tugatdim')}</button>
              </div>
              <span className="evidence">{L('Ikki soniya jim qolsangiz ham javob tugaydi.')}</span>
              <button className="btn sm" onClick={switchToText}>{L('Mikrofon ishlamayaptimi? Yozib javob berish')}</button>
            </>
          )}

          {status === 'listening' && textMode && (
            <div style={{ width: '100%', maxWidth: 720 }}>
              <textarea ref={(el) => { if (el && !el.dataset.f) { el.dataset.f = '1'; focusField(el); } }} className="essay" style={{ minHeight: 110 }} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={L('Javobingizni inglizcha yozing…')} />
              <div className="row" style={{ marginTop: 10, justifyContent: 'center' }}><button className="btn primary" disabled={!typed.trim()} onClick={submitText}>{L('Yuborish')}</button></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
