// So'z top (Davra'dan, egasi 2026-12-14), ikki rejim, ikkalasi ham ingliz tilida va yozishsiz (harflarni bosib), klaviatura chiqmaydi:
//  • Tarjima — o'zbekcha ma'noga qarab inglizcha so'zni harflardan yig'ish (60 soniya, tanlangan daraja);
//  • Harflar — berilgan harflardan imkon qadar ko'p so'z tuzish (90 soniya).
import { useState } from 'react';
import { L } from '../../i18n';
import type { RoundGame } from '../../lib/account';
import { GameHero } from '../../components/gameLook';
import { challengeParam, ChoiceGrid, InviteBanner, LevelPicker, RoundRatingCard, RoundResultView, useChallenger, useLevel, useRound, useRoundRating } from './RoundKit';

const MODE_KEY = 'bandly.games.wordtopMode';

export default function WordTop() {
  const [challenge] = useState(challengeParam);
  const { info, gone } = useChallenger(challenge);
  const [mode, setModeState] = useState<RoundGame>(() => { try { return localStorage.getItem(MODE_KEY) === 'letters' ? 'letters' : 'translate'; } catch { return 'translate'; } });
  const setMode = (m: string) => { const g: RoundGame = m === 'letters' ? 'letters' : 'translate'; setModeState(g); try { localStorage.setItem(MODE_KEY, g); } catch { /* */ } };
  const { level, setLevel } = useLevel();
  const round = useRound();
  const rating = useRoundRating(mode, mode === 'letters' ? 'all' : level);
  const ratingTitle = L('Haftalik reyting');

  if (round.stage) return round.stage;
  if (round.phase === 'done' && round.result) return <RoundResultView r={round.result} ratingTitle={ratingTitle} onAgain={round.again} />;
  const invited = info && !gone ? info : null;
  return (
    <div className="iq-page rk-page">
      {invited && <InviteBanner who={invited} game={invited.game} level={invited.level} />}
      <GameHero look="wordtop" title={L('So‘z top')}>{L('Inglizcha so‘zlarni harflardan yig‘ing. Yozish shart emas, harflarni bosasiz.')}</GameHero>
      {round.err && <p className="card notice">{round.err}</p>}
      {!invited && (
        <>
          <ChoiceGrid value={mode} onPick={setMode} items={[
            { id: 'translate', title: L('Tarjima'), text: L('Ma’noga qarab so‘zni yig‘ing, 60 soniya') },
            { id: 'letters', title: L('Harflardan so‘z'), text: L('Bir to‘plam harfdan ko‘p so‘z, 90 soniya') },
          ]} />
          {mode === 'translate' && <LevelPicker level={level} onLevel={setLevel} />}
        </>
      )}
      <button type="button" className="btn primary big rk-start" disabled={round.busy} onClick={() => void round.begin(invited ? { game: invited.game, challenge } : { game: mode, level: mode === 'letters' ? undefined : level })}>
        {invited ? L('Chaqiruvni qabul qilish') : L('Boshlash')}
      </button>
      {!invited && <RoundRatingCard rating={rating} title={mode === 'letters' ? ratingTitle : `${ratingTitle} · ${level}`} />}
    </div>
  );
}
