// So'z poygasi (ingliz tili): 60 soniya, 3 jon, kombo ball. Ko'rinishi Davra o'yinlaridek (egasi, 2026-12-14): rangli tasma va rasm,
// raund butun ekranni egallaydi va bitta ekranga sig'adi, chiqish tugmasi bor.
import { Heart } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { vocabById, vocabForLevel } from '../../content/vocab';
import { LockCard } from '../../components/Gate';
import { useCountdown } from '../../components/hooks';
import { pickSession } from '../../lib/srs';
import { addXp, consumeGame, getProfile, recordReview } from '../../lib/store';
import { buildOptions } from '../../lib/vocabGame';
import { recordWordItem } from '../../lib/adaptive/record';
import { GameHero } from '../../components/gameLook';
import { markGamesBack } from '../../components/gamesList';
import { L } from '../../i18n';
import '../../games.css';
import { ResultCard } from './RoundKit';
import { PlayHead, PlayStage } from './PlayStage';

const SECONDS = 60;
const LETTERS = ['A', 'B', 'C', 'D'];
type Phase = 'intro' | 'play' | 'end';
const backToGames = (): void => { markGamesBack(); window.location.hash = '#/'; };

export default function WordRush() {
  const [phase, setPhase] = useState<Phase>('intro');
  const [queue, setQueue] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [lives, setLives] = useState(3);
  const [combo, setCombo] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [missed, setMissed] = useState<string[]>([]);
  const [earned, setEarned] = useState(0);
  const [locked, setLocked] = useState(false);
  const stats = useRef({ score: 0, correct: 0, total: 0, done: false });
  const [left, reset] = useCountdown(SECONDS, phase === 'play', () => finish());

  const cur = queue.length ? vocabById[queue[idx % queue.length]] : undefined;
  const dir: 'en' | 'uz' = idx % 2 === 0 ? 'en' : 'uz';
  const options = useMemo(() => (cur ? buildOptions(cur, dir, vocabForLevel(getProfile().level)) : []), [cur, dir]);

  function finish() {
    if (stats.current.done) return;
    stats.current.done = true;
    const xp = Math.round(stats.current.score / 4) + (stats.current.correct >= 15 ? 10 : 0);
    setEarned(xp);
    addXp(xp);
    setPhase('end');
    window.scrollTo({ top: 0 });
  }

  function start() {
    if (!consumeGame()) { setLocked(true); return; }
    setQueue(pickSession(vocabForLevel(getProfile().level).map((w) => w.id), getProfile().srs, Date.now(), 24));
    setIdx(0); setLives(3); setCombo(0); setScore(0); setPicked(null); setMissed([]);
    stats.current = { score: 0, correct: 0, total: 0, done: false };
    reset(SECONDS);
    setPhase('play');
  }

  function answer(id: string) {
    if (picked !== null || !cur) return;
    const ok = id === cur.id;
    setPicked(id);
    stats.current.total += 1;
    recordReview(cur.id, ok);
    recordWordItem(cur.id, ok);
    let nextLives = lives;
    if (ok) {
      const mult = 1 + Math.min(4, Math.floor(combo / 3));
      stats.current.score += 10 * mult;
      stats.current.correct += 1;
      setScore(stats.current.score);
      setCombo(combo + 1);
    } else {
      nextLives = lives - 1;
      setLives(nextLives);
      setCombo(0);
      setMissed((m) => (m.includes(cur.id) ? m : [...m, cur.id]));
    }
    setTimeout(() => {
      if (stats.current.done) return;
      if (nextLives <= 0) { finish(); return; }
      setPicked(null);
      setIdx((i) => i + 1);
    }, 650);
  }

  if (locked) return <LockCard track="exam" reason={L('Bugungi bepul o‘yinlar tugadi. Istalgan tarifda o‘yinlar cheksiz.')} />;

  if (phase === 'intro') {
    return (
      <div className="iq-page rk-page">
        <GameHero look="rush" title={L('So‘z poygasi')}>{L('60 soniya va 3 jon. Inglizcha so‘zning ma’nosini yoki ma’noning inglizchasini toping, ketma-ket to‘g‘ri javoblar ballni oshiradi.')}</GameHero>
        <button type="button" className="btn primary big rk-start" onClick={start}>{L('Boshlash')}</button>
      </div>
    );
  }

  if (phase === 'end') {
    const acc = stats.current.total ? Math.round((stats.current.correct / stats.current.total) * 100) : 0;
    return (
      <div className="iq-page rk-page">
        <ResultCard title={L('So‘z poygasi natijasi')} big={String(score)} lines={[L('To‘g‘ri: {0} / {1} ({2}%)', [stats.current.correct, stats.current.total, acc]), `+${earned} ${L('XP')}`]} />
        <div className="rk-result-actions">
          <button type="button" className="btn primary" onClick={start}>{L('Yana bir bor')}</button>
          <button type="button" className="btn" onClick={backToGames}>{L('O‘yinlarga qaytish')}</button>
        </div>
        {missed.length > 0 && (
          <details className="card rk-review" open>
            <summary><h3>{L('Xato qilgan so‘zlaringiz')}</h3></summary>
            <ul>{missed.map((id) => <li key={id}><b>{vocabById[id].word}</b><span>{vocabById[id].uz}</span></li>)}</ul>
          </details>
        )}
      </div>
    );
  }

  const mult = 1 + Math.min(4, Math.floor(combo / 3));
  return (
    <PlayStage onExit={() => { stats.current.done = true; setPhase('intro'); }}>
      <PlayHead left={left} total={SECONDS} label={L('{0} ball · x{1}', [score, mult])} current={SECONDS - left} max={SECONDS} />
      <div className="rk-lives" aria-label={L('{0} ta jon', [lives])}>{[0, 1, 2].map((i) => <Heart key={i} size={20} color="#e5484d" fill={i < lives ? '#e5484d' : 'none'} aria-hidden="true" />)}</div>
      <div className="question-card" key={idx}>
        <p className="rk-ask">{dir === 'en' ? L('Ma’nosini toping') : L('Inglizchasini toping')}</p>
        <h2 className="play-question">{cur ? (dir === 'en' ? cur.word : cur.uz) : ''}</h2>
      </div>
      <div className="rk-answers" role="group" aria-label={L('Javoblar')}>
        {options.map((o, k) => {
          const state = picked === null ? '' : o.id === cur?.id ? ' right' : o.id === picked ? ' bad' : '';
          return (
            <button key={o.id} type="button" className={`rk-answer a${k}${state}`} disabled={picked !== null} onClick={() => answer(o.id)}>
              <span className="answer-letter" aria-hidden="true">{LETTERS[k]}</span>
              <span className="answer-text">{o.text}</span>
            </button>
          );
        })}
      </div>
    </PlayStage>
  );
}
