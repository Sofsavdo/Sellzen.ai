// Juftlik (ingliz tili): inglizcha so'z va uning ma'nosini juftlash. Ko'rinishi Davra o'yinlaridek (egasi, 2026-12-14):
// raund butun ekranni egallaydi, ikki ustun bitta ekranga sig'adi, chiqish tugmasi bor.
import { Clock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { vocabById, vocabForLevel } from '../../content/vocab';
import { LockCard } from '../../components/Gate';
import { fmt } from '../../components/hooks';
import { pickSession } from '../../lib/srs';
import { addXp, consumeGame, getProfile, recordReview } from '../../lib/store';
import { distinctWords, shuffle } from '../../lib/vocabGame';
import { recordWordItem } from '../../lib/adaptive/record';
import { GameHero } from '../../components/gameLook';
import { markGamesBack } from '../../components/gamesList';
import { L } from '../../i18n';
import '../../games.css';
import { ResultCard } from './RoundKit';
import { PlayCount, PlayStage } from './PlayStage';

const backToGames = (): void => { markGamesBack(); window.location.hash = '#/'; };

export default function Pairs() {
  const [phase, setPhase] = useState<'intro' | 'play' | 'end'>('intro');
  const [words, setWords] = useState<string[]>([]);
  const [rightOrder, setRightOrder] = useState<string[]>([]);
  const [selL, setSelL] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [wrongFlash, setWrongFlash] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState<Record<string, number>>({});
  const [elapsed, setElapsed] = useState(0);
  const [earned, setEarned] = useState(0);
  const [locked, setLocked] = useState(false);
  const mistakesRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (phase !== 'play') return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);

  function start() {
    if (!consumeGame()) { setLocked(true); return; }
    const ids = distinctWords(pickSession(vocabForLevel(getProfile().level).map((w) => w.id), getProfile().srs, Date.now(), 14), vocabById, 6); // bir xil ma'noli so'zlar bir turda chiqmasin
    setWords(ids);
    setRightOrder(shuffle(ids));
    setSelL(null); setMatched([]); setMistakes({}); mistakesRef.current = {}; setElapsed(0);
    setPhase('play');
  }

  function pickRight(id: string) {
    if (!selL || matched.includes(id)) return;
    if (id === selL) {
      recordReview(id, !mistakesRef.current[id]);
      recordWordItem(id, !mistakesRef.current[id]);
      const next = [...matched, id];
      setMatched(next);
      setSelL(null);
      if (next.length === words.length) {
        const total = Object.values(mistakesRef.current).reduce((a, b) => a + b, 0);
        const xp = Math.max(10, 40 - total * 4 - Math.floor(elapsed / 10) * 2);
        setEarned(xp);
        addXp(xp);
        setTimeout(() => { setPhase('end'); window.scrollTo({ top: 0 }); }, 300);
      }
    } else {
      mistakesRef.current = { ...mistakesRef.current, [selL]: (mistakesRef.current[selL] ?? 0) + 1 };
      setMistakes(mistakesRef.current);
      setWrongFlash(id);
      setTimeout(() => setWrongFlash(null), 400);
      setSelL(null);
    }
  }

  if (locked) return <LockCard track="exam" reason={L('Bugungi bepul o‘yinlar tugadi. Istalgan tarifda o‘yinlar cheksiz.')} />;

  if (phase === 'intro') {
    return (
      <div className="iq-page rk-page">
        <GameHero look="pairs" title={L('Juftlik')}>{L('6 ta inglizcha so‘z va 6 ta ma’no. Chapdan so‘zni, o‘ngdan uning ma’nosini tanlang: tez va xatosiz topsangiz, ko‘proq XP olasiz.')}</GameHero>
        <button type="button" className="btn primary big rk-start" onClick={start}>{L('Boshlash')}</button>
      </div>
    );
  }

  if (phase === 'end') {
    const total = Object.values(mistakes).reduce((a, b) => a + b, 0);
    return (
      <div className="iq-page rk-page">
        <ResultCard title={L('Hammasi topildi!')} big={fmt(elapsed)} lines={[L('Xatolar: {0}', [total]), `+${earned} ${L('XP')}`]} />
        <div className="rk-result-actions">
          <button type="button" className="btn primary" onClick={start}>{L('Yana bir bor')}</button>
          <button type="button" className="btn" onClick={backToGames}>{L('O‘yinlarga qaytish')}</button>
        </div>
      </div>
    );
  }

  return (
    <PlayStage onExit={() => setPhase('intro')} className="rk-pairs-stage">
      <PlayCount badge={<><Clock size={16} aria-hidden="true" /> {fmt(elapsed)}</>} label={`${matched.length} / ${words.length}`} current={matched.length} max={words.length} />
      <p className="rk-ask">{L('So‘zni tanlang, keyin uning ma’nosini')}</p>
      <div className="rk-pairs">
        <div className="rk-pair-col">
          {words.map((id) => (
            <button key={id} type="button" disabled={matched.includes(id)} className={`rk-pair en${matched.includes(id) ? ' done' : selL === id ? ' sel' : ''}`} onClick={() => setSelL(id)}>{vocabById[id].word}</button>
          ))}
        </div>
        <div className="rk-pair-col">
          {rightOrder.map((id) => (
            <button key={id} type="button" disabled={matched.includes(id)} className={`rk-pair${matched.includes(id) ? ' done' : wrongFlash === id ? ' bad' : ''}`} onClick={() => pickRight(id)}>{vocabById[id].uz}</button>
          ))}
        </div>
      </div>
    </PlayStage>
  );
}
