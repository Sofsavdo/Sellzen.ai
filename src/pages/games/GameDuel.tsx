// Duel (egasi 2026-12-14): istalgan o'yin natijasidan (Blits, So'z top, kunlik chaqiruv, IQ test) qisqa kodli duel ochiladi.
// Havola orqali kirgan do'stlar xuddi shu savollarni yechadi va hamma natijasi bitta jadvalda ko'rinadi. Ro'yxatdan o'tish shart emas.
import { useEffect, useState } from 'react';
import { ArrowRight, Trophy } from 'lucide-react';
import { GameHero, GameIcon } from '../../components/gameLook';
import { L } from '../../i18n';
import { fetchGameDuel, myRefCode, type GameDuelInfo } from '../../lib/account';
import { resultLink } from '../../lib/shareCard';
import { ChallengeGate, gamePath, gameTitle, myPlays, ResultShare } from './RoundKit';
import '../../iq.css';
import '../../rounds.css';

export function GameDuelHub() {
  return (
    <div className="iq-page rk-page">
      <GameHero look="duel" title={L('Duel')}>{L('Istalgan o‘yinni o‘ynang, natija sahifasida «Duel ochish» tugmasini bosing va havolani do‘stlaringizga yuboring. Ular xuddi shu savollarni yechadi, hammaning natijasi bitta jadvalda ko‘rinadi.')}</GameHero>
      <div className="game-list">
        <a className="gm-row" href="#/games/blitz"><GameIcon look="blitz" /><span className="gtx"><b>{L('Blits')}</b></span><ArrowRight size={18} /></a>
        <a className="gm-row" href="#/games/wordtop"><GameIcon look="wordtop" /><span className="gtx"><b>{L('So‘z top')}</b></span><ArrowRight size={18} /></a>
        <a className="gm-row" href="#/games/daily"><GameIcon look="daily" /><span className="gtx"><b>{L('Kunlik chaqiruv')}</b></span><ArrowRight size={18} /></a>
        <a className="gm-row" href="#/games/iq"><GameIcon look="iq" /><span className="gtx"><b>{L('IQ test')}</b></span><ArrowRight size={18} /></a>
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
  const what = `${gameTitle(d.game)}${d.level && d.level !== 'all' ? ` ${d.level}` : ''}`;
  const top = d.board[0];
  const link = resultLink(`/games/duel/${d.code}`, ref);
  const text = L('«{0}» duelida eng yaxshi natija {1}. Mendan o‘ta olasanmi?', [what, top?.score ?? 0]);
  const card = { eyebrow: L('Duel'), big: String(top?.score ?? 0), title: what, sub: L('{0} ta ishtirokchi', [d.board.length]), cta: L('Mendan o‘ta olasanmi?'), link: 'sellzen.uz', play: L('Bepul o‘yna') };
  const board = (
    <section className="card iq-rating rk-board">
      <h3><Trophy size={18} style={{ verticalAlign: -3 }} />  {L('Duel jadvali')}</h3>
      <ol className="iq-rating-list">
        {d.board.map((r, i) => <li key={r.id} className={mine.has(r.id) ? 'me' : ''}><span>{i + 1}</span><span>{r.nickname || L('Mehmon')}</span><strong>{r.score}</strong></li>)}
      </ol>
    </section>
  );
  // Havola orqali kelgan do'st: avval «Alisher «Blits» o'yinida 1240 ball oldi. Undan o'ta olasanmi?» va «O'ynash»
  if (!played && top) return (
    <ChallengeGate
      look={d.game === 'iq' ? 'iq' : d.game === 'blitz' ? 'blitz' : d.game === 'daily' ? 'daily' : 'wordtop'}
      name={top.nickname} score={top.score} href={`#${gamePath(d.game)}?c=${d.play}&go=1`}
      line={d.game === 'iq'
        ? (top.nickname ? L('{0} IQ testida', [top.nickname]) : L('Do‘stingiz IQ testida'))
        : (top.nickname ? L('{0} «{1}» o‘yinida', [top.nickname, what]) : L('Do‘stingiz «{0}» o‘yinida', [what]))}
      note={L('Bepul, ro‘yxatdan o‘tishsiz. {0} ta ishtirokchi, natijangiz shu jadvalga tushadi.', [d.board.length])}
    >{board}</ChallengeGate>
  );
  return (
    <div className="iq-page rk-page">
      <p className="card iq-versus iq-invite">{L('Duel kodi: {0}. Do‘stlaringizni chaqiring!', [d.code])}</p>
      <GameHero look="duel" title={L('Duel')} />
      {!played && <a className="btn primary big" href={`#${gamePath(d.game)}?c=${d.play}`}>{L('Duelni boshlash')}</a>}
      {board}
      <ResultShare card={card} link={link} text={text} file={`sellzen-duel-${d.code}`} />
    </div>
  );
}
