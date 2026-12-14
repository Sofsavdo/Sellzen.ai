// Imlo sinovi (ingliz tili): ma'noga qarab inglizcha so'zni yozish. Ko'rinishi Davra o'yinlaridek (egasi, 2026-12-14).
// Raund butun ekranni egallaydi; klaviatura ochilganda raund ko'rinadigan oynaga moslashadi (PlayStage), maydon klaviatura ostida qolmaydi.
import { Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { focusField, primeKeyboard } from '../../lib/keyboard';
import { vocabById, vocabForLevel } from '../../content/vocab';
import { LockCard } from '../../components/Gate';
import { norm } from '../../lib/grade';
import { blankExample, speak, spellingAccepts } from '../../lib/vocabGame';
import { pickSession } from '../../lib/srs';
import { addXp, consumeGame, getProfile, recordReview } from '../../lib/store';
import { recordWordItem } from '../../lib/adaptive/record';
import { GameHero } from '../../components/gameLook';
import { markGamesBack } from '../../components/gamesList';
import { L } from '../../i18n';
import '../../games.css';
import { ResultCard } from './RoundKit';
import { PlayCount, PlayStage } from './PlayStage';

const SIZE = 8;
const backToGames = (): void => { markGamesBack(); window.location.hash = '#/'; };

export default function Spell() {
  const [phase, setPhase] = useState<'intro' | 'play' | 'end'>('intro');
  const [ids, setIds] = useState<string[]>([]);
  const [i, setI] = useState(0);
  const [text, setText] = useState('');
  const [result, setResult] = useState<'ok' | 'bad' | null>(null);
  const [correct, setCorrect] = useState(0);
  const [earned, setEarned] = useState(0);
  const [missed, setMissed] = useState<string[]>([]);
  const [locked, setLocked] = useState(false);
  const correctRef = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  // Har yangi so'zda yozish maydoniga fokus (autoFocus faqat birinchi marta ishlardi — keyingi so'zlarda klaviatura chiqmasdi)
  useEffect(() => { if (phase === 'play' && !result) focusField(field.current); }, [phase, i, result]);

  function start() {
    primeKeyboard();
    if (!consumeGame()) { setLocked(true); return; }
    setIds(pickSession(vocabForLevel(getProfile().level).map((w) => w.id), getProfile().srs, Date.now(), SIZE));
    setI(0); setText(''); setResult(null); setCorrect(0); correctRef.current = 0; setMissed([]);
    setPhase('play');
  }

  function check() {
    if (result || !text.trim()) return;
    const w = vocabById[ids[i]];
    const ok = norm(text) === norm(w.word) || spellingAccepts(w, text);
    recordReview(w.id, ok);
    recordWordItem(w.id, ok, 'spelling');
    setResult(ok ? 'ok' : 'bad');
    if (ok) { correctRef.current += 1; setCorrect(correctRef.current); } else setMissed((m) => [...m, w.id]);
  }

  function next() {
    if (i + 1 >= ids.length) {
      const xp = correctRef.current * 6 + (correctRef.current === ids.length ? 10 : 0);
      setEarned(xp);
      addXp(xp);
      (document.activeElement as HTMLElement | null)?.blur?.();
      setPhase('end');
      window.scrollTo({ top: 0 });
      return;
    }
    setI(i + 1); setText(''); setResult(null);
  }

  if (locked) return <LockCard track="exam" reason={L('Bugungi bepul o‘yinlar tugadi. Istalgan tarifda o‘yinlar cheksiz.')} />;

  if (phase === 'intro') {
    return (
      <div className="iq-page rk-page">
        <GameHero look="spell" title={L('Imlo sinovi')}>{L('8 ta so‘z: ma’nosiga qarab inglizchasini yozing. Talaffuzini eshitib olsangiz ham bo‘ladi.')}</GameHero>
        <button type="button" className="btn primary big rk-start" onClick={start}>{L('Boshlash')}</button>
      </div>
    );
  }

  if (phase === 'end') {
    return (
      <div className="iq-page rk-page">
        <ResultCard title={L('Imlo sinovi natijasi')} big={`${correct} / ${ids.length}`} lines={[`+${earned} ${L('XP')}`]} />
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

  const w = vocabById[ids[i]];
  if (!w) return null;
  return (
    <PlayStage onExit={() => { (document.activeElement as HTMLElement | null)?.blur?.(); setPhase('intro'); }} className="rk-spell">
      <PlayCount label={`${i + 1} / ${ids.length}`} current={i} max={ids.length} />
      <div className="question-card" key={w.id}>
        <p className="rk-ask">{L('Inglizchasini yozing')}</p>
        <h2 className="play-question">{w.uz}</h2>
        <p className="rk-hint rk-hide-kb">{w.def}</p>
        <p className="rk-hint">{blankExample(w)}</p>
        <button type="button" className="speak-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => speak(w.word)}><Volume2 size={16} aria-hidden="true" /> {L('Eshitish')}</button>
      </div>
      <div className="rk-type">
        <input ref={field} type="text" className={`rk-type-input${result ? ` ${result}` : ''}`} enterKeyHint={result ? 'next' : 'done'} autoCorrect="off" autoComplete="off" autoCapitalize="off" spellCheck={false} readOnly={!!result} value={text}
          aria-label={L('Inglizcha so‘z')}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (result ? next() : check()); }}
          placeholder={`${w.word[0]}${' _'.repeat(Math.max(0, w.word.length - 1))}`} />
        {result && <p className={`rk-verdict ${result}`}>{result === 'ok' ? L('To‘g‘ri!') : L('To‘g‘ri javob: {0}', [w.word])}</p>}
        {!result
          ? <button type="button" className="btn primary rk-finish" disabled={!text.trim()} onMouseDown={(e) => e.preventDefault()} onClick={check}>{L('Tekshirish')}</button>
          : <button type="button" className="btn primary rk-finish" onMouseDown={(e) => e.preventDefault()} onClick={() => { primeKeyboard(); next(); }}>{i + 1 >= ids.length ? L('Yakunlash') : L('Keyingi')}</button>}
      </div>
    </PlayStage>
  );
}
