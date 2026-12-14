// Duel (egasi 2026-12-14): istalgan o'yin natijasidan (Blits, So'z top, kunlik chaqiruv, IQ test) qisqa kodli duel ochiladi.
// Havola orqali kirgan do'stlar xuddi shu savollarni yechadi va hamma natijasi bitta jadvalda ko'rinadi. Ro'yxatdan o'tish shart emas.
import { useEffect, useState } from 'react';
import { ArrowRight, Brain, CalendarDays, Puzzle, Swords, Trophy, Zap } from 'lucide-react';
import { L } from '../../i18n';
import { fetchGameDuel, myRefCode, type GameDuelInfo } from '../../lib/account';
import { resultLink, renderStory, shareCard } from '../../lib/shareCard';
import { gamePath, gameTitle, langName, myPlays, ShareRow } from './RoundKit';
import '../../iq.css';
import '../../rounds.css';

export function GameDuelHub() {
  return (
    <div className="iq-page">
      <div className="card page-head with-illo t-lilac">
        <h2><Swords size={24} style={{ verticalAlign: -4 }} />  {L('Duel')}</h2>
        <p>{L('Istalgan o‘yinni o‘ynang, natija sahifasida «Duel ochish» tugmasini bosing va havolani do‘stlaringizga yuboring. Ular xuddi shu savollarni yechadi, hammaning natijasi bitta jadvalda ko‘rinadi.')}</p>
      </div>
      <div className="game-list">
        <a className="gm-row" href="#/games/blitz"><span className="gico"><Zap size={24} /></span><span className="gtx"><b>{L('Blits')}</b></span><ArrowRight size={18} /></a>
        <a className="gm-row g2" href="#/games/wordtop"><span className="gico"><Puzzle size={24} /></span><span className="gtx"><b>{L('So‘z top')}</b></span><ArrowRight size={18} /></a>
        <a className="gm-row g3" href="#/games/daily"><span className="gico"><CalendarDays size={24} /></span><span className="gtx"><b>{L('Kunlik chaqiruv')}</b></span><ArrowRight size={18} /></a>
        <a className="gm-row g4" href="#/games/iq"><span className="gico"><Brain size={24} /></span><span className="gtx"><b>{L('IQ test')}</b></span><ArrowRight size={18} /></a>
      </div>
      <p className="evidence"><a href="#/duel">{L('Hisob bilan so‘z dueli (eski)')}</a></p>
    </div>
  );
}

export function GameDuelRoom({ code }: { code: string }) {
  const [d, setD] = useState<GameDuelInfo | null>(null);
  const [err, setErr] = useState('');
  const [ref, setRef] = useState<string | null>(null);
  useEffect(() => { void fetchGameDuel(code).then(setD).catch((e: Error) => setErr(e.message)); void myRefCode().then(setRef); }, [code]);
  if (err) return <p className="card notice">{err} <a href="#/games/duel">{L('Duellar')}</a></p>;
  if (!d) return <p className="evidence">{L('Yuklanmoqda…')}</p>;
  const mine = myPlays();
  const played = d.board.some((r) => mine.has(r.id));
  const what = `${gameTitle(d.game)}${d.lang ? ` · ${langName(d.lang)}` : ''}${d.level && d.level !== 'all' ? ` ${d.level}` : ''}`;
  const top = d.board[0];
  const link = resultLink(`/games/duel/${d.code}`, ref);
  const text = L('«{0}» duelida eng yaxshi natija {1}. Mendan o‘ta olasanmi?', [what, top?.score ?? 0]);
  const story = async () => {
    const blob = await renderStory({ eyebrow: L('Duel'), big: String(top?.score ?? 0), title: what, sub: L('{0} ta ishtirokchi', [d.board.length]), cta: L('Mendan o‘ta olasanmi?'), link: 'sellzen.uz' });
    if (blob) await shareCard(blob, `sellzen-duel-${d.code}`, `${text} ${link}`);
  };
  return (
    <div className="iq-page">
      <p className="card iq-versus iq-invite">
        {played ? L('Duel kodi: {0}. Do‘stlaringizni chaqiring!', [d.code]) : d.creator ? L('{0} sizni «{1}» dueliga chaqirdi. Eng yaxshi natija: {2}. Undan o‘ta olasizmi?', [d.creator, what, top?.score ?? 0]) : L('Sizni «{0}» dueliga chaqirishdi. Eng yaxshi natija: {1}. Undan o‘ta olasizmi?', [what, top?.score ?? 0])}
      </p>
      {!played && <a className="btn primary big" href={`#${gamePath(d.game)}?c=${d.play}`}>{L('Duelni boshlash')}</a>}
      <section className="card iq-rating">
        <h3><Trophy size={18} style={{ verticalAlign: -3 }} />  {L('Duel jadvali')}</h3>
        <ol className="iq-rating-list">
          {d.board.map((r, i) => <li key={r.id} className={mine.has(r.id) ? 'me' : ''}><span>{i + 1}</span><span>{r.nickname || L('Mehmon')}</span><strong>{r.score}</strong></li>)}
        </ol>
      </section>
      <section className="card iq-share">
        <h3>{L('Do‘stlaringizni chaqiring')}</h3>
        <ShareRow link={link} text={text} story={story} />
      </section>
    </div>
  );
}
