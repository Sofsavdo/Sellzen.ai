// Blits (Davra'dan, egasi 2026-12-14): 60 soniya, so'z va 4 variant, tezlik bonusi. Savollar Sellzen kurslaridan,
// tanlangan til va CEFR darajasiga mos. Chaqiruv havolasi #/games/blitz?c=<id>: do'st xuddi shu savollarni yechadi.
import { useState } from 'react';
import { Zap } from 'lucide-react';
import { L } from '../../i18n';
import { challengeParam, GuestName, InviteBanner, LangPicker, LevelPicker, readGuestName, RoundRatingCard, RoundResultView, useChallenger, useLangLevel, useRound, useRoundRating } from './RoundKit';

export default function Blitz() {
  const [challenge] = useState(challengeParam);
  const { info, gone } = useChallenger(challenge);
  const { lang, level, setLang, setLevel } = useLangLevel();
  const [name, setName] = useState(readGuestName);
  const round = useRound();
  const rating = useRoundRating('blitz', lang, level);
  const ratingTitle = L('Haftalik reyting');

  if (round.stage) return round.stage;
  if (round.phase === 'done' && round.result) return <RoundResultView r={round.result} ratingTitle={ratingTitle} onAgain={round.again} />;
  const invited = info && !gone ? info : null;
  return (
    <div className="iq-page">
      {invited && <InviteBanner who={invited} game={invited.game} lang={invited.lang} level={invited.level} />}
      <div className="card page-head with-illo t-lilac">
        <h2><Zap size={24} style={{ verticalAlign: -4 }} />  {L('Blits')}</h2>
        <p>{L('60 soniya: so‘z va to‘rtta variant. Qancha tez va to‘g‘ri javob bersangiz, shuncha ko‘p ball. Bepul.')}</p>
      </div>
      {round.err && <p className="card notice">{round.err}</p>}
      {!invited && (
        <section className="card rk-setup">
          <LangPicker lang={lang} onLang={setLang} />
          <LevelPicker lang={lang} level={level} onLevel={setLevel} />
        </section>
      )}
      <GuestName value={name} onChange={setName} />
      <button type="button" className="btn primary big" disabled={round.busy} onClick={() => void round.begin(invited ? { game: 'blitz', lang: invited.lang, challenge, name } : { game: 'blitz', lang, level, name })}>
        {invited ? L('Chaqiruvni qabul qilish') : L('Boshlash')}
      </button>
      {!invited && <RoundRatingCard rating={rating} title={`${ratingTitle} · ${level}`} />}
    </div>
  );
}
