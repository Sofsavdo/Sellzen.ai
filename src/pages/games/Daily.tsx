// Kunlik chaqiruv (Davra'dan, egasi 2026-12-14): har kuni hamma uchun bir xil 10 ta inglizcha savol (Toshkent vaqti bilan yangilanadi).
// Reytingga kunning birinchi urinishi kiradi; birinchi urinish qo'shimcha XP beradi.
import { useState } from 'react';
import { L } from '../../i18n';
import { GameHero } from '../../components/gameLook';
import { challengeParam, ChallengeLoading, RoundChallengeGate, RoundRatingCard, RoundResultView, useChallenger, useRound, useRoundRating } from './RoundKit';

export default function Daily() {
  const [challenge] = useState(challengeParam);
  const { info, gone } = useChallenger(challenge);
  const round = useRound();
  const rating = useRoundRating('daily', 'all');
  const ratingTitle = L('Bugungi reyting');

  if (round.stage) return round.stage;
  if (round.phase === 'done' && round.result) return <RoundResultView r={round.result} ratingTitle={ratingTitle} onAgain={round.again} />;
  if (challenge && !info && !gone) return <ChallengeLoading />;
  if (info && !gone) return <RoundChallengeGate who={info} game={info.game} level={info.level} round={round} challenge={challenge} />;
  return (
    <div className="iq-page rk-page">
      <GameHero look="daily" title={L('Kunlik chaqiruv')}>{L('Bugun hamma uchun bir xil 10 ta savol, 60 soniya. Reytingga kunning birinchi urinishi kiradi, ertaga yangi savollar.')}</GameHero>
      {round.err && <p className="card notice">{round.err}</p>}
      <button type="button" className="btn primary big rk-start" disabled={round.busy} onClick={() => void round.begin({ game: 'daily' })}>
        {L('Bugungi chaqiruvni boshlash')}
      </button>
      <RoundRatingCard rating={rating} title={ratingTitle} />
    </div>
  );
}
