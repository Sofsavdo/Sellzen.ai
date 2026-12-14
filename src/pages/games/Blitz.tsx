// Blits (Davra'dan, egasi 2026-12-14): 60 soniya, inglizcha so'z va 4 variant, tezlik bonusi. Savollar Sellzen kurslaridan,
// tanlangan CEFR darajasiga mos. Chaqiruv havolasi #/games/blitz?c=<id>: do'st xuddi shu savollarni yechadi.
import { useState } from 'react';
import { L } from '../../i18n';
import { GameHero } from '../../components/gameLook';
import { challengeParam, InviteBanner, LevelPicker, RoundRatingCard, RoundResultView, useChallenger, useLevel, useRound, useRoundRating } from './RoundKit';

export default function Blitz() {
  const [challenge] = useState(challengeParam);
  const { info, gone } = useChallenger(challenge);
  const { level, setLevel } = useLevel();
  const round = useRound();
  const rating = useRoundRating('blitz', level);
  const ratingTitle = L('Haftalik reyting');

  if (round.stage) return round.stage;
  if (round.phase === 'done' && round.result) return <RoundResultView r={round.result} ratingTitle={ratingTitle} onAgain={round.again} />;
  const invited = info && !gone ? info : null;
  return (
    <div className="iq-page rk-page">
      {invited && <InviteBanner who={invited} game={invited.game} level={invited.level} />}
      <GameHero look="blitz" title={L('Blits')}>{L('60 soniya: inglizcha so‘z va to‘rtta variant. Qancha tez va to‘g‘ri javob bersangiz, shuncha ko‘p ball.')}</GameHero>
      {round.err && <p className="card notice">{round.err}</p>}
      {!invited && <LevelPicker level={level} onLevel={setLevel} />}
      <button type="button" className="btn primary big rk-start" disabled={round.busy} onClick={() => void round.begin(invited ? { game: 'blitz', challenge } : { game: 'blitz', level })}>
        {invited ? L('Chaqiruvni qabul qilish') : L('Boshlash')}
      </button>
      {!invited && <RoundRatingCard rating={rating} title={`${ratingTitle} · ${level}`} />}
    </div>
  );
}
