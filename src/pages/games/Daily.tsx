// Kunlik chaqiruv (Davra'dan, egasi 2026-12-14): har kuni hamma uchun bir xil 10 ta savol (Toshkent vaqti bilan yangilanadi).
// Reytingga kunning birinchi urinishi kiradi; birinchi urinish qo'shimcha XP beradi.
import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { L } from '../../i18n';
import { challengeParam, GuestName, InviteBanner, LangPicker, readGuestName, RoundRatingCard, RoundResultView, useChallenger, useLangLevel, useRound, useRoundRating } from './RoundKit';

export default function Daily() {
  const [challenge] = useState(challengeParam);
  const { info, gone } = useChallenger(challenge);
  const { lang, setLang } = useLangLevel();
  const [name, setName] = useState(readGuestName);
  const round = useRound();
  const rating = useRoundRating('daily', lang, 'all');
  const ratingTitle = L('Bugungi reyting');

  if (round.stage) return round.stage;
  if (round.phase === 'done' && round.result) return <RoundResultView r={round.result} ratingTitle={ratingTitle} onAgain={round.again} />;
  const invited = info && !gone ? info : null;
  return (
    <div className="iq-page">
      {invited && <InviteBanner who={invited} game="daily" lang={invited.lang} />}
      <div className="card page-head with-illo t-peach">
        <h2><CalendarDays size={24} style={{ verticalAlign: -4 }} />  {L('Kunlik chaqiruv')}</h2>
        <p>{L('Bugun hamma uchun bir xil 10 ta savol, 60 soniya. Reytingga kunning birinchi urinishi kiradi, ertaga yangi savollar.')}</p>
      </div>
      {round.err && <p className="card notice">{round.err}</p>}
      {!invited && <section className="card rk-setup"><LangPicker lang={lang} onLang={setLang} /></section>}
      <GuestName value={name} onChange={setName} />
      <button type="button" className="btn primary big" disabled={round.busy} onClick={() => void round.begin(invited ? { game: 'daily', lang: invited.lang, challenge, name } : { game: 'daily', lang, name })}>
        {invited ? L('Chaqiruvni qabul qilish') : L('Bugungi chaqiruvni boshlash')}
      </button>
      {!invited && <RoundRatingCard rating={rating} title={ratingTitle} />}
    </div>
  );
}
