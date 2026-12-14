// IQ test (Davra'dan ko'chirildi, egasi 2026-12-14): 25 ta mantiq topshirig'i, javob kaliti va baholash faqat serverda.
// Natija — sertifikat, ko'nikmalar, reyting va do'stni chaqirish (Telegram: «Mening IQ natijam X. Mendan o'ta olasanmi?»).
// Chaqiruv havolasi #/games/iq?c=<id>: do'st xuddi shu savollarni yechadi va natijalar solishtiriladi.
// O'yin bepul va ro'yxatdan o'tishsiz (egasi, 2026-12-14): mehmon ismini ixtiyoriy yozadi; reyting faqat hisobi borlar uchun.
import { useEffect, useRef, useState } from 'react';
import { Copy, Image as ImageIcon, Send, Trophy } from 'lucide-react';
import { IqFigure } from '../../components/IqFigure';
import { fetchIqChallenge, fetchIqRating, getAccount, myRefCode, startIq, submitIq, type IqChallenger, type IqRating, type IqResult } from '../../lib/account';
import type { IqItem, IqKind } from '../../lib/iqTypes';
import { addXp, consumeGame } from '../../lib/store';
import { renderStory, resultLink, shareCard } from '../../lib/shareCard';
import { L, getLang } from '../../i18n';
import '../../iq.css';
import '../../games.css';
import { GameHero } from '../../components/gameLook';
import { DuelButton, ResultCard, readGuestName, rememberMyPlay, useGuestName } from './RoundKit';
import { PlayStage } from './PlayStage';
import { markGamesBack } from '../../components/gamesList';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
/** Sertifikat shkalasi va hazil uchun mashhur, tasdiqlanmagan baho (rivoyat sifatida ko'rsatiladi). */
const SCALE_MIN = 55;
const SCALE_MAX = 165;
const EINSTEIN = 160;
const pos = (v: number) => ((Math.min(SCALE_MAX, Math.max(SCALE_MIN, v)) - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100;

const prompt = (k: IqKind): string => ({
  matrix: L('Qaysi shakl naqshni to‘ldiradi?'),
  number: L('Keyingi son qaysi?'),
  letter: L('Keyingi harf qaysi?'),
  analogy: L('Oxirgi juftlikka mos shaklni toping.'),
  rotation: L('Qaysi shakl birinchisining aynan o‘zi, faqat burilgan (aks ettirilmagan)?'),
  odd: L('Qaysi shakl boshqalarga mos kelmaydi?'),
  figseries: L('Keyingi shakl qaysi?'),
  numgrid: L('Har qator bitta qoidaga bo‘ysunadi. Qaysi son yetishmayapti?'),
  scales: L('Har belgining o‘z qiymati bor. Oxirgi qator nimaga teng?'),
} as Record<IqKind, string>)[k];

const levelTitle = (n: number): string => [L('Qizishish'), L('Jiddiy qism'), L('Qiyin qism'), L('Yakuniy daraja')][n - 2] ?? '';
const bandTitle = (b: number): string => [L('Yangi boshlovchi'), L('Mantiq izlovchi'), L('O‘tkir aql'), L('Strateg'), L('Daho yo‘lida')][b] ?? '';
const challengeOf = (): string | null => {
  const c = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('c');
  return c && /^[\w-]{6,40}$/.test(c) ? c : null;
};

interface Submission { answers: (number | null)[]; times: number[] }

function Round({ items, onDone, onExit }: { items: IqItem[]; onDone: (s: Submission) => void; onExit: () => void }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [pause, setPause] = useState<number | null>(null);
  const answers = useRef<(number | null)[]>([]);
  const times = useRef<number[]>([]);
  const shownAt = useRef(0);
  useEffect(() => { shownAt.current = Date.now(); }, [index, pause]);

  const item = items[index];
  if (!item) return null;
  const last = index === items.length - 1;
  const next = (choice: number | null) => {
    answers.current[index] = choice;
    times.current[index] = Date.now() - shownAt.current;
    setPicked(null);
    if (last) { onDone({ answers: items.map((_, i) => answers.current[i] ?? null), times: items.map((_, i) => times.current[i] ?? 0) }); return; }
    const upcoming = items[index + 1]!;
    if (upcoming.level !== item.level) setPause(upcoming.level);
    setIndex(index + 1);
  };

  if (pause !== null) {
    return (
      <PlayStage onExit={onExit} className="iq-play">
        <div className="iq-break">
          <p className="iq-break-level">{L('{0}-daraja / 5', [pause])}</p>
          <h2>{levelTitle(pause)}</h2>
          <progress value={index} max={items.length} aria-hidden="true" />
          <p className="evidence">{L('{0} / {1} bajarildi', [index, items.length])}</p>
          <button type="button" className="btn primary big" onClick={() => setPause(null)}>{L('Davom etish')}</button>
        </div>
      </PlayStage>
    );
  }

  const textOptions = item.options.every((o) => o.t === 'text');
  return (
    <PlayStage onExit={onExit} className="iq-play">
      <div className="play-head iq-head">
        <div className="iq-pips" aria-hidden="true">
          {items.map((it, i) => <span key={it.id} className={`iq-pip${i < index ? ' done' : i === index ? ' now' : ''}${i > 0 && items[i - 1]!.level !== it.level ? ' gap' : ''}`} />)}
        </div>
        <span className="evidence">{index + 1} / {items.length}</span>
      </div>
      <h2 className="iq-prompt">{prompt(item.kind)}</h2>
      {item.stem && <div className="iq-stem" key={`stem-${item.id}`}><IqFigure fig={item.stem} label={L('Topshiriq shakli')} /></div>}
      <div className={`iq-options${textOptions ? ' iq-options-text' : ''}`} key={`opts-${item.id}`} role="radiogroup" aria-label={L('Javoblar')}>
        {item.options.map((option, i) => (
          <button key={i} type="button" role="radio" aria-checked={picked === i} className={`iq-option${picked === i ? ' picked' : ''}`} onClick={() => setPicked(i)}>
            <span className="iq-letter" aria-hidden="true">{LETTERS[i]}</span>
            <IqFigure fig={option} label={`${L('Javob')} ${LETTERS[i]}`} />
          </button>
        ))}
      </div>
      <div className="iq-actions">
        <button type="button" className="btn" onClick={() => next(null)}>{L('O‘tkazish')}</button>
        <button type="button" className="btn primary" disabled={picked === null} onClick={() => next(picked)}>{last ? L('Yakunlash') : L('Keyingisi')}</button>
      </div>
    </PlayStage>
  );
}

function Certificate({ name, r }: { name: string; r: IqResult }) {
  const gap = EINSTEIN - r.iq;
  return (
    <section className="iq-cert" aria-label={L('IQ sertifikati')}>
      <div className="iq-cert-frame">
        <p className="iq-cert-kicker">{'SELLZEN · '}{L('IQ SERTIFIKATI')}</p>
        <p className="iq-cert-lead">{L('Ushbu sertifikat tasdiqlaydiki,')}</p>
        {name && <p className="iq-cert-name">{name}</p>}
        <div className="iq-cert-score"><span className="iq-number">{r.iq}</span><span className="iq-cert-unit">{'IQ'}</span></div>
        <p className="iq-cert-title">{bandTitle(r.band)}</p>
        <div className="iq-scale" aria-hidden="true">
          <div className="iq-scale-bar" />
          <span className="iq-scale-mark avg" style={{ left: `${pos(100)}%` }}><i /><b>{L('O‘rtacha')} 100</b></span>
          <span className="iq-scale-mark me" style={{ left: `${pos(r.iq)}%` }}><i /><b>{L('Siz')} {r.iq}</b></span>
          <span className="iq-scale-mark ein" style={{ left: `${pos(EINSTEIN)}%` }}><i /><b>{L('Eynshteyn (rivoyat)')} ~{EINSTEIN}</b></span>
        </div>
        <p className="iq-cert-fun">{gap > 0 ? L('Eynshteyn (rivoyatga ko‘ra ~160) sizdan {0} ball oldinda.', [gap]) : L('Siz Eynshteynning rivoyat qilingan 160 balidan {0} ball yuqorisiz!', [-gap])}</p>
        <p className="iq-cert-meta">{L('Oraliq: {0}–{1}', [r.low, r.high])} · {L('odamlarning {0}% idan yuqori', [r.percentile])}</p>
        <p className="iq-cert-date">{new Date().toLocaleDateString(getLang())}</p>
        <span className="iq-seal" aria-hidden="true">✦</span>
      </div>
    </section>
  );
}

function Skills({ r }: { r: IqResult }) {
  const names = { reasoning: L('Mantiqiy fikrlash'), quantitative: L('Sonlar va qatorlar'), spatial: L('Fazoviy tafakkur') };
  return (
    <ul className="card iq-skills">
      {(['reasoning', 'quantitative', 'spatial'] as const).map((k) => (
        <li key={k}><span>{names[k]}</span><progress value={r.bySkill[k].correct} max={r.bySkill[k].total} aria-hidden="true" /><strong>{r.bySkill[k].correct}/{r.bySkill[k].total}</strong></li>
      ))}
    </ul>
  );
}

function Rating({ rating }: { rating: IqRating | null }) {
  if (!rating || rating.players === 0) return null;
  return (
    <section className="card iq-rating">
      <h3><Trophy size={18} style={{ verticalAlign: -3 }} />  {L('IQ reytingi')}</h3>
      <ol className="iq-rating-list">
        {rating.top.slice(0, 10).map((row) => <li key={`${row.rank}-${row.nickname}`} className={row.me ? 'me' : ''}><span>{row.rank}</span><span>{row.nickname}</span><strong>{row.iq}</strong></li>)}
      </ol>
      <p className="evidence">{rating.me ? L('Sizning o‘rningiz: {0} / {1}', [rating.me.rank, rating.players]) : L('Reytingga kirish uchun testni yakunlang.')}</p>
    </section>
  );
}

/** Natijani ulashish: Telegram (chaqiruv havolasi bilan), story rasmi va havolani nusxalash. */
function Share({ r, guest }: { r: IqResult; guest: ReturnType<typeof useGuestName> }) {
  const [ref, setRef] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { void myRefCode().then(setRef); }, []);
  const link = resultLink(`/games/iq?c=${r.id}`, ref);
  const text = L('Mening IQ natijam: {0}. Mendan o‘ta olasanmi?', [r.iq]);
  const story = async () => {
    await guest.ensure();
    const blob = await renderStory({ eyebrow: guest.name ? L('{0}ning IQ natijasi', [guest.name]) : L('Mening IQ natijam'), big: String(r.iq), title: bandTitle(r.band), sub: L('odamlarning {0}% idan yuqori', [r.percentile]), cta: L('Mendan o‘ta olasanmi?'), link: 'sellzen.uz' });
    if (blob) await shareCard(blob, `sellzen-iq-${r.iq}`, `${text} ${link}`);
  };
  return (
    <section className="card iq-share">
      <h3>{L('Do‘stlaringizni chaqiring')}</h3>
      <p className="evidence">{L('Ular xuddi shu savollarni yechadi va natijasi siznikiga solishtiriladi.')}</p>
      {guest.field}
      <div className="row">
        <a className="btn primary" target="_blank" rel="noreferrer" onClick={() => void guest.ensure()} href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`}><Send size={16} />  {L('Telegramda ulashish')}</a>
        <button type="button" className="btn" onClick={() => void story()}><ImageIcon size={16} />  {L('Natija kartasi')}</button>
        <button type="button" className="btn" onClick={() => void navigator.clipboard?.writeText(`${text} ${link}`).then(() => setCopied(true))}><Copy size={16} />  {copied ? L('Nusxalandi') : L('Havolani nusxalash')}</button>
        <DuelButton kind="iq" play={r.id} before={guest.ensure} />
      </div>
    </section>
  );
}

function Done({ result, rating, onAgain }: { result: IqResult; rating: IqRating | null; onAgain: () => void }) {
  const acc = getAccount();
  const guest = useGuestName('iq', result.id);
  const v = result.versus;
  return (
    <div className="iq-page rk-page">
      {v && (
        <p className={`card iq-versus${v.won ? ' won' : ''}`}>
          {v.won === null ? L('Durang! Ikkalangiz ham {0} ball oldingiz.', [v.iq]) : v.won ? L('Siz {0} dan o‘tdingiz: {1} > {2}!', [v.nickname || L('Do‘stingiz'), result.iq, v.iq]) : L('{0} hozircha oldinda: {1} > {2}. Yana urinib ko‘ring!', [v.nickname || L('Do‘stingiz'), v.iq, result.iq])}
        </p>
      )}
      <ResultCard title={L('Sizning IQ natijangiz')} big={String(result.iq)} lines={[bandTitle(result.band), L('odamlarning {0}% idan yuqori', [result.percentile])]} />
      <div className="rk-result-actions">
        <button type="button" className="btn primary" onClick={onAgain}>{L('Yana bir bor')}</button>
        <button type="button" className="btn" onClick={() => { markGamesBack(); window.location.hash = '#/'; }}>{L('O‘yinlarga qaytish')}</button>
      </div>
      {!result.counted && <p className="card notice">{L('Bu natija reyting va XP ga qo‘shilmadi: javoblar juda kam yoki topshiriqni o‘qishga ulgurmay juda tez berilgan. Shoshilmay qayta urinib ko‘ring.')}</p>}
      {result.counted && <Share r={result} guest={guest} />}
      <Certificate name={guest.name} r={result} />
      <Skills r={result} />
      <Rating rating={rating} />
      {!acc && result.counted && <p className="evidence">{L('Natijangiz IQ reytingiga ham kirishi uchun hisob oching. Bu ixtiyoriy.')} <a href="#/login?next=%23%2Fgames%2Fiq">{L('Hisob ochish')}</a></p>}
      <p className="evidence">{L('Onlayn mantiq testi, klinik tashxis emas. Shkala: o‘rtacha 100, og‘ish 15; ko‘proq odam yechgani sari aniqlashadi.')}</p>
    </div>
  );
}

export default function IqTest() {
  const [phase, setPhase] = useState<'intro' | 'play' | 'done'>('intro');
  const [play, setPlay] = useState<{ id: string; items: IqItem[]; challenger: IqChallenger | null } | null>(null);
  const [result, setResult] = useState<IqResult | null>(null);
  const [rating, setRating] = useState<IqRating | null>(null);
  const [challenger, setChallenger] = useState<IqChallenger | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [challenge] = useState(challengeOf);
  const acc = getAccount();

  useEffect(() => {
    void fetchIqRating().then(setRating).catch(() => undefined);
    if (challenge) void fetchIqChallenge(challenge).then(setChallenger).catch(() => undefined);
  }, [challenge]);

  const start = async () => {
    setErr(''); setBusy(true);
    try {
      const s = await startIq(challenge, acc ? undefined : readGuestName().trim() || undefined);
      consumeGame(); // kunlik «1 ta o'yin» vazifasi (o'yinlar bepul va cheksiz)
      setPlay(s); setPhase('play');
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const finish = async (s: Submission) => {
    if (!play) return;
    try {
      const r = await submitIq(play.id, s.answers, s.times);
      if (r.counted && r.xp > 0) addXp(r.xp, 'game');
      rememberMyPlay(r.id);
      setResult(r); setRating(r.rating); setPhase('done'); window.scrollTo({ top: 0 });
    } catch (e) { setErr((e as Error).message); setPhase('intro'); }
  };
  const toIntro = () => { setPhase('intro'); setResult(null); window.scrollTo({ top: 0 }); };

  if (phase === 'play' && play) return <Round key={play.id} items={play.items} onDone={(s) => void finish(s)} onExit={toIntro} />;
  if (phase === 'done' && result) return <Done result={result} rating={rating} onAgain={toIntro} />;

  const who = challenger ?? play?.challenger ?? null;
  return (
    <div className="iq-page rk-page">
      {/* Chaqiruv havolasidan kelgan: sahifa «uning natijasi X, o'ta olasizmi?» bloki bilan boshlanadi */}
      {who && <p className="card iq-versus iq-invite">{who.nickname ? L('{0} IQ testida {1} ball oldi. Undan o‘ta olasizmi?', [who.nickname, who.iq]) : L('Do‘stingiz IQ testida {0} ball oldi. Undan o‘ta olasizmi?', [who.iq])}</p>}
      <GameHero look="iq" title={L('IQ test')}>{L('25 ta qisqa mantiq topshirig‘i: shakllar, sonlar, naqshlar. Taxminan 15 daqiqa, bepul. Oxirida IQ sertifikatingizni olasiz.')}</GameHero>
      {err && <p className="card notice">{err}</p>}
      <button type="button" className="btn primary big rk-start" disabled={busy} onClick={() => void start()}>{L('Testni boshlash')}</button>
      <p className="evidence">{L('Onlayn mantiq testi, klinik tashxis emas.')}</p>
      <Rating rating={rating} />
    </div>
  );
}
