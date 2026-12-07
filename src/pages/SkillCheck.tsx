import { ArrowRight, BookOpen, Headphones, Play } from 'lucide-react';
import { useState } from 'react';
import type { Item } from '../content/lessons/types';
import { checkItem } from '../lib/lessons';
import { estimate, loadSkills, saveSkill, setFor } from '../lib/skillCheck';
import { recordTestAnswers } from '../lib/adaptive/record';
import { say, stopSpeaking } from '../lib/speech';
import { useProfile } from '../lib/store';
import { Illo } from '../components/Illo';
import { L } from '../i18n';
import { localPrompt, useGeDict } from '../lang/courseDict';

type Phase = 'intro' | 'reading' | 'listening' | 'done';
const MAX_PLAYS = 2;

function Questions({ items, answers, onPick, show }: { items: Item[]; answers: (number | undefined)[]; onPick: (i: number, v: number) => void; show: boolean }) {
  return (
    <div>
      {items.map((it, i) => it.kind === 'choice' && (
        <div className="q" key={i}>
          <p><b>{i + 1}. {localPrompt(it.prompt, [it.options[it.answer] ?? ''])}</b></p>
          <div className="stack">
            {it.options.map((o, k) => (
              <button key={o} type="button" disabled={show} className={`opt ${show ? (k === it.answer ? 'right' : answers[i] === k ? 'bad' : '') : answers[i] === k ? 'sel' : ''}`} onClick={() => onPick(i, k)}>{o}</button>
            ))}
          </div>
          {show && <p className="muted" style={{ marginTop: 6 }}>{it.explainUz}</p>}
        </div>
      ))}
    </div>
  );
}

/** Reading + Listening skill check, separate from the grammar/vocabulary placement. */
export default function SkillCheck() {
  useGeDict();
  const p = useProfile();
  const set = setFor(p.level);
  const [phase, setPhase] = useState<Phase>('intro');
  const [rAns, setRAns] = useState<(number | undefined)[]>([]);
  const [lAns, setLAns] = useState<(number | undefined)[]>([]);
  const [rShown, setRShown] = useState(false);
  const [plays, setPlays] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioErr, setAudioErr] = useState(false);
  const prev = loadSkills();

  const score = (items: Item[], ans: (number | undefined)[]) => items.filter((it, i) => checkItem(it, ans[i])).length;
  const finishReading = () => {
    const c = score(set.reading.questions, rAns);
    saveSkill('reading', estimate(set.level, c, set.reading.questions.length), c, set.reading.questions.length);
    recordTestAnswers('reading', set.reading.questions.map((it, i) => ({ type: 'mcq' as const, correct: checkItem(it, rAns[i]) })), set.level, p.level);
    setRShown(true);
  };
  const finishListening = () => {
    const c = score(set.listening.questions, lAns);
    saveSkill('listening', estimate(set.level, c, set.listening.questions.length), c, set.listening.questions.length);
    recordTestAnswers('listening', set.listening.questions.map((it, i) => ({ type: 'mcq' as const, correct: checkItem(it, lAns[i]) })), set.level, p.level);
    stopSpeaking(); setPhase('done');
  };
  const play = async () => {
    if (plays >= MAX_PLAYS || playing) return;
    setPlaying(true); setPlays((n) => n + 1);
    setAudioErr(false);
    try { if (!(await say(set.listening.script, { cancelled: false }))) { setPlays((n) => Math.max(0, n - 1)); setAudioErr(true); } } finally { setPlaying(false); } // audio chalinmasa urinish hisobdan yechilmaydi
  };
  const skills = loadSkills();

  return (
    <div>
      <section className="card page-head with-illo t-sky">
        <h2>{L('Ko‘nikmalar tekshiruvi')}</h2><Illo kind="headphones" size={124} />
        <p>{L('Reading va Listening darajangizni alohida baholaydi.')}</p>
        <p className="row"><span className="pill">{L('To‘plam: {0}', [set.level])}</span><span className="pill">{L('~10 daqiqa')}</span>{p.level ? <span className="pill" style={{ whiteSpace: 'normal' }}>{L('Daraja testi: {0}', [p.level])}</span> : <a className="btn sm" href="#/placement">{L('Avval daraja testi')}</a>}</p>
        {phase === 'intro' && <button className="btn primary" onClick={() => setPhase('reading')}>{L('Boshlash')} <ArrowRight size={14} /></button>}
      </section>

      {phase === 'reading' && (
        <section className="card">
          <h3><BookOpen size={18} />  {L('Reading · {0}', [set.reading.title])}</h3>
          <p style={{ whiteSpace: 'pre-line' }}>{set.reading.text}</p>
          <Questions items={set.reading.questions} answers={rAns} show={rShown} onPick={(i, v) => setRAns((a) => { const n = [...a]; n[i] = v; return n; })} />
          {!rShown
            ? <button className="btn primary" disabled={rAns.filter((x) => x !== undefined).length < set.reading.questions.length} onClick={finishReading}>{L('Javoblarni tekshirish')}</button>
            : <button className="btn primary" onClick={() => setPhase('listening')}>{L('Listening qismiga o‘tish')} <ArrowRight size={14} /></button>}
        </section>
      )}

      {phase === 'listening' && (
        <section className="card">
          <h3><Headphones size={18} />  {L('Listening · {0}', [set.listening.title])}</h3>
          {(
            <>
              <button className="btn" disabled={plays >= MAX_PLAYS || playing} onClick={() => void play()}><Play size={14} /> {playing ? L('O‘qilmoqda…') : L('Eshitish ({0} marta qoldi)', [MAX_PLAYS - plays])}</button>
              {audioErr && <p className="bad" role="alert">{L('Audio hozir yuklanmadi — qayta urinib ko‘ring. Bo‘lmasa Listening’ni o‘tkazib yuborishingiz mumkin.')} <button className="btn sm" onClick={() => setPhase('done')}>{L('Natijaga o‘tish')}</button></p>}
              <Questions items={set.listening.questions} answers={lAns} show={false} onPick={(i, v) => setLAns((a) => { const n = [...a]; n[i] = v; return n; })} />
              <button className="btn primary" disabled={plays === 0 || lAns.filter((x) => x !== undefined).length < set.listening.questions.length} onClick={finishListening}>{L('Natijani ko‘rish')}</button>
            </>
          )}
        </section>
      )}

      {(phase === 'done' || (phase === 'intro' && (prev.reading || prev.listening))) && (
        <section className="card">
          <h3>{phase === 'done' ? L('Natija') : L('Oldingi natija')}</h3>
          <div className="stack">
            {([
              [L('General English (grammatika + so‘z)'), p.level ?? '—'],
              [`Reading${skills.reading ? ` · ${skills.reading.correct}/${skills.reading.total}` : ''}`, skills.reading?.level ?? '—'],
              [`Listening${skills.listening ? ` · ${skills.listening.correct}/${skills.listening.total}` : ''}`, skills.listening?.level ?? '—'],
            ] as const).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line)' }}><span>{k}</span><b>{v}</b></div>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 13 }}>{L('Bugungi reja shu darajaga moslanadi.')}</p>
          <div className="row"><a className="btn primary" href="#/learn">{L('Darslarga o‘tish')}</a><a className="btn" href="#/">{L('Bosh sahifa')}</a></div>
        </section>
      )}
    </div>
  );
}
