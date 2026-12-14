// So'z top (Davra'dan, egasi 2026-12-14), ikki rejim:
//  • Tarjima — o'zbekcha ma'noga qarab harflardan so'zni yig'ish (60 soniya, tanlangan til va daraja);
//  • Harflar — berilgan harflardan imkon qadar ko'p so'z tuzish (90 soniya; koreys tilida hozircha yo'q).
import { useState } from 'react';
import { Puzzle } from 'lucide-react';
import { L } from '../../i18n';
import type { RoundGame } from '../../lib/account';
import { challengeParam, GuestName, InviteBanner, LangPicker, LETTERS_LANGS, GAME_LANGS, LevelPicker, readGuestName, RoundRatingCard, RoundResultView, useChallenger, useLangLevel, useRound, useRoundRating } from './RoundKit';

const MODE_KEY = 'bandly.games.wordtopMode';

export default function WordTop() {
  const [challenge] = useState(challengeParam);
  const { info, gone } = useChallenger(challenge);
  const [mode, setModeState] = useState<RoundGame>(() => { try { return localStorage.getItem(MODE_KEY) === 'letters' ? 'letters' : 'translate'; } catch { return 'translate'; } });
  const setMode = (m: RoundGame) => { setModeState(m); try { localStorage.setItem(MODE_KEY, m); } catch { /* */ } };
  const { lang, level, setLang, setLevel } = useLangLevel(mode === 'letters' ? LETTERS_LANGS : GAME_LANGS);
  const [name, setName] = useState(readGuestName);
  const round = useRound();
  const rating = useRoundRating(mode, lang, mode === 'letters' ? 'all' : level);
  const ratingTitle = L('Haftalik reyting');

  if (round.stage) return round.stage;
  if (round.phase === 'done' && round.result) return <RoundResultView r={round.result} ratingTitle={ratingTitle} onAgain={round.again} />;
  const invited = info && !gone ? info : null;
  return (
    <div className="iq-page">
      {invited && <InviteBanner who={invited} game={invited.game} lang={invited.lang} level={invited.level} />}
      <div className="card page-head with-illo t-mint">
        <h2><Puzzle size={24} style={{ verticalAlign: -4 }} />  {L('So‘z top')}</h2>
        <p>{mode === 'letters' ? L('Berilgan harflardan imkon qadar ko‘p so‘z tuzing. 90 soniya, uzun so‘z ko‘proq ball beradi.') : L('O‘zbekcha ma’noga qarab so‘zni harflardan yig‘ing. 60 soniya, tezlik ham hisobga olinadi.')}</p>
      </div>
      {round.err && <p className="card notice">{round.err}</p>}
      {!invited && (
        <section className="card rk-setup">
          <div className="rk-chips" role="radiogroup" aria-label={L('Rejim')}>
            <button type="button" role="radio" aria-checked={mode === 'translate'} className={`rk-chip${mode === 'translate' ? ' on' : ''}`} onClick={() => setMode('translate')}>{L('Tarjima')}</button>
            <button type="button" role="radio" aria-checked={mode === 'letters'} className={`rk-chip${mode === 'letters' ? ' on' : ''}`} onClick={() => setMode('letters')}>{L('Harflardan so‘z')}</button>
          </div>
          <LangPicker langs={mode === 'letters' ? LETTERS_LANGS : GAME_LANGS} lang={lang} onLang={setLang} />
          {mode === 'translate' && <LevelPicker lang={lang} level={level} onLevel={setLevel} />}
          {mode === 'letters' && <p className="evidence">{L('Koreys tilida bu rejim hozircha yo‘q: so‘zlar harflarga emas, bo‘g‘inlarga bo‘linadi.')}</p>}
        </section>
      )}
      <GuestName value={name} onChange={setName} />
      <button type="button" className="btn primary big" disabled={round.busy} onClick={() => void round.begin(invited ? { game: invited.game, lang: invited.lang, challenge, name } : { game: mode, lang, level: mode === 'letters' ? undefined : level, name })}>
        {invited ? L('Chaqiruvni qabul qilish') : L('Boshlash')}
      </button>
      {!invited && <RoundRatingCard rating={rating} title={mode === 'letters' ? ratingTitle : `${ratingTitle} · ${level}`} />}
    </div>
  );
}
