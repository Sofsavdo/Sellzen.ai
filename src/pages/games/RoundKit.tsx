// Til o'yinlari uchun umumiy qismlar (Blits, So'z top, kunlik chaqiruv, duel): til/daraja tanlash, raundlar, natija,
// Telegram'da ulashish («… ball oldim. Mendan o'ta olasanmi?»), natija kartasi, duel va reyting.
// O'yinlar bepul va ro'yxatdan o'tishsiz (egasi, 2026-12-14): mehmon ismini ixtiyoriy yozadi; reyting faqat hisobi borlar uchun.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, Delete, Image as ImageIcon, Send, Swords, Trophy, X } from 'lucide-react';
import {
  createGameDuel, fetchRoundChallenge, fetchRoundRating, getAccount, myRefCode, startRound, submitRound,
  type ChoiceQ, type GameLang, type LettersQ, type RoundAnswer, type RoundChallenger, type RoundGame, type RoundRating, type RoundResult, type RoundStart, type TileQ,
} from '../../lib/account';
import { getProfile, addXp, consumeGame } from '../../lib/store';
import { renderStory, resultLink, shareCard } from '../../lib/shareCard';
import { norm, wordHash } from '../../lib/gameWords';
import { L } from '../../i18n';
import '../../iq.css';
import '../../rounds.css';

export const NAME_KEY = 'bandly.iq.name'; // IQ test bilan bir xil: mehmon ismini bir marta yozadi
const PREFS_KEY = 'bandly.games.prefs';
const MINE_KEY = 'bandly.games.mine';
// lang/store.ts bilan bir xil kalit. U yerdan import qilinmaydi: lang/ alohida bo'lak (1,7 MB), statik import uni bosh sahifa bilan birga yuklatib qo'yadi
const COURSE_KEY = 'bandly.course.v1';
/** O'zim o'ynagan o'yinlar (duel jadvalida «siz» belgisi uchun; mehmonlar ham ko'radi). */
export const rememberMyPlay = (id: string): void => {
  try { const list = JSON.parse(localStorage.getItem(MINE_KEY) ?? '[]') as string[]; localStorage.setItem(MINE_KEY, JSON.stringify([id, ...list.filter((x) => x !== id)].slice(0, 200))); } catch { /* */ }
};
export const myPlays = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(MINE_KEY) ?? '[]') as string[]); } catch { return new Set(); } };

export const GAME_LANGS: GameLang[] = ['en', 'de', 'ru', 'ko', 'tr'];
export const LETTERS_LANGS: GameLang[] = ['en', 'de', 'ru', 'tr'];
export const LANG_LEVELS: Record<GameLang, string[]> = { en: ['A1', 'A2', 'B1', 'B2', 'C1'], de: ['A1', 'A2', 'B1', 'B2'], ru: ['A1', 'A2', 'B1', 'B2'], ko: ['A1', 'A2', 'B1', 'B2'], tr: ['A1', 'A2', 'B1', 'B2'] };
const FLAG: Record<GameLang, string> = { en: '🇬🇧', de: '🇩🇪', ru: '🇷🇺', ko: '🇰🇷', tr: '🇹🇷' };
export const langName = (l: GameLang): string => ({ en: L('Ingliz tili'), de: L('Nemis tili'), ru: L('Rus tili'), ko: L('Koreys tili'), tr: L('Turk tili') })[l];
export const gameTitle = (g: RoundGame | 'iq'): string => ({ blitz: L('Blits'), translate: L('So‘z top'), letters: L('So‘z top'), daily: L('Kunlik chaqiruv'), iq: L('IQ test') })[g];
/** O'yin sahifasi manzili (chaqiruv va duel havolalari uchun). */
export const gamePath = (g: RoundGame | 'iq'): string => ({ blitz: '/games/blitz', translate: '/games/wordtop', letters: '/games/wordtop', daily: '/games/daily', iq: '/games/iq' })[g];

interface Prefs { lang?: GameLang; level?: Partial<Record<GameLang, string>> }
const readPrefs = (): Prefs => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Prefs; } catch { return {}; } };
const savePrefs = (p: Prefs): void => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* */ } };

/** Standart til: oxirgi tanlov, bo'lmasa o'rganilayotgan kurs tili, bo'lmasa ingliz tili. */
function defaultLang(): GameLang {
  const p = readPrefs();
  if (p.lang && GAME_LANGS.includes(p.lang)) return p.lang;
  try {
    const course = JSON.parse(localStorage.getItem(COURSE_KEY) ?? '{}') as Record<string, { done?: Record<string, unknown> }>;
    const learning = GAME_LANGS.filter((l) => l !== 'en' && Object.keys(course[l]?.done ?? {}).length > 0);
    if (learning.length > 0) return learning[0]!;
  } catch { /* */ }
  return 'en';
}
function defaultLevel(lang: GameLang): string {
  const saved = readPrefs().level?.[lang];
  if (saved && LANG_LEVELS[lang].includes(saved)) return saved;
  if (lang === 'en') { const lv = getProfile().level; if (lv && LANG_LEVELS.en.includes(lv)) return lv; }
  return 'A1';
}

export function useLangLevel(langs: GameLang[] = GAME_LANGS) {
  const [lang, setLangState] = useState<GameLang>(() => { const l = defaultLang(); return langs.includes(l) ? l : langs[0]!; });
  const [level, setLevelState] = useState(() => defaultLevel(lang));
  useEffect(() => { if (!langs.includes(lang)) setLangState(langs[0]!); }, [langs, lang]);
  const setLang = (l: GameLang) => { setLangState(l); setLevelState(defaultLevel(l)); savePrefs({ ...readPrefs(), lang: l }); };
  const setLevel = (v: string) => { setLevelState(v); const p = readPrefs(); savePrefs({ ...p, level: { ...p.level, [lang]: v } }); };
  return { lang, level, setLang, setLevel };
}

export function LangPicker({ langs = GAME_LANGS, lang, onLang }: { langs?: GameLang[]; lang: GameLang; onLang: (l: GameLang) => void }) {
  return (
    <div className="rk-chips" role="radiogroup" aria-label={L('Til')}>
      {langs.map((l) => <button key={l} type="button" role="radio" aria-checked={l === lang} className={`rk-chip${l === lang ? ' on' : ''}`} onClick={() => onLang(l)}><span aria-hidden="true">{FLAG[l]}</span> {langName(l)}</button>)}
    </div>
  );
}
export function LevelPicker({ lang, level, onLevel }: { lang: GameLang; level: string; onLevel: (v: string) => void }) {
  return (
    <div className="rk-chips" role="radiogroup" aria-label={L('Daraja')}>
      {LANG_LEVELS[lang].map((v) => <button key={v} type="button" role="radio" aria-checked={v === level} className={`rk-chip small${v === level ? ' on' : ''}`} onClick={() => onLevel(v)}>{v}</button>)}
    </div>
  );
}

export const challengeParam = (): string | null => {
  const c = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('c');
  return c && /^[\w-]{6,40}$/.test(c) ? c : null;
};

/** Chaqiruv havolasidan kelganlar uchun: sahifa «uning natijasi X, o'ta olasizmi?» bloki bilan boshlanadi. */
export function useChallenger(challenge: string | null) {
  const [info, setInfo] = useState<(RoundChallenger & { game: RoundGame; lang: GameLang; level: string }) | null>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => { if (challenge) void fetchRoundChallenge(challenge).then(setInfo).catch(() => setGone(true)); }, [challenge]);
  return { info, gone };
}
export function InviteBanner({ who, game, lang, level }: { who: RoundChallenger; game: RoundGame; lang?: GameLang; level?: string }) {
  const what = `${gameTitle(game)}${lang ? ` · ${langName(lang)}` : ''}${level && level !== 'all' ? ` ${level}` : ''}`;
  return (
    <p className="card iq-versus iq-invite">
      {who.nickname ? L('{0} «{1}» o‘yinida {2} ball oldi. Undan o‘ta olasizmi?', [who.nickname, what, who.score]) : L('Do‘stingiz «{0}» o‘yinida {1} ball oldi. Undan o‘ta olasizmi?', [what, who.score])}
    </p>
  );
}

export function GuestName({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  if (getAccount()) return null;
  return (
    <label className="iq-name">{L('Ismingiz (natija kartasi uchun, ixtiyoriy)')}
      <input className="input" maxLength={24} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="given-name" />
    </label>
  );
}
export const readGuestName = (): string => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } };

/** Qolgan vaqt: soniyalar va chiziq. Vaqt tugaganda onEnd bir marta chaqiriladi. */
function useCountdown(totalSec: number, onEnd: () => void) {
  const started = useRef(Date.now());
  const [left, setLeft] = useState(totalSec);
  const ended = useRef(false);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    const t = setInterval(() => {
      const l = Math.max(0, totalSec - (Date.now() - started.current) / 1000);
      setLeft(l);
      if (l <= 0 && !ended.current) { ended.current = true; clearInterval(t); end.current(); }
    }, 200);
    return () => clearInterval(t);
  }, [totalSec]);
  return left;
}
function TimerBar({ left, total, children }: { left: number; total: number; children?: ReactNode }) {
  return (
    <div className="rk-timer">
      <div className={`rk-time${left <= 10 ? ' low' : ''}`}>{Math.ceil(left)}</div>
      <div className="rk-bar" aria-hidden="true"><i style={{ width: `${(left / total) * 100}%` }} /></div>
      {children}
    </div>
  );
}

/** Blits va kunlik chaqiruv: so'z va 4 ta variant. Javob kaliti serverda, shuning uchun natija oxirida ko'rinadi. */
export function ChoiceRound({ start, onDone }: { start: RoundStart; onDone: (a: { answers: RoundAnswer[] }) => void }) {
  const qs = start.questions as ChoiceQ[];
  const [i, setI] = useState(0);
  const [flash, setFlash] = useState<number | null>(null);
  const answers = useRef<RoundAnswer[]>([]);
  const shown = useRef(Date.now());
  const done = useRef(false);
  const finish = () => { if (!done.current) { done.current = true; onDone({ answers: answers.current }); } };
  const left = useCountdown(start.durationSec, finish);
  useEffect(() => { shown.current = Date.now(); setFlash(null); }, [i]);
  const q = qs[i];
  if (!q) return null;
  const pick = (choice: number) => {
    if (flash !== null) return;
    answers.current.push({ q: q.id, choice, ms: Date.now() - shown.current });
    setFlash(choice);
    setTimeout(() => { if (i + 1 >= qs.length) finish(); else setI(i + 1); }, 180);
  };
  return (
    <div className="card rk-stage">
      <TimerBar left={left} total={start.durationSec}><span className="evidence">{L('{0} ta javob', [answers.current.length])}</span></TimerBar>
      <p className="rk-ask">{q.ask === 'meaning' ? L('Ma’nosini toping') : L('Shu ma’nodagi so‘zni toping')}</p>
      <h2 className="rk-word" lang={q.ask === 'meaning' ? start.lang : 'uz'}>{q.text}</h2>
      <div className="rk-options" key={q.id}>
        {q.options.map((o, k) => <button key={k} type="button" className={`rk-option${flash === k ? ' picked' : ''}`} lang={q.ask === 'meaning' ? 'uz' : start.lang} onClick={() => pick(k)}>{o}</button>)}
      </div>
      <button type="button" className="btn ghost small" onClick={finish}>{L('Yakunlash')}</button>
    </div>
  );
}

/** So'z top (tarjima): o'zbekcha ma'noga qarab harflardan so'z yig'iladi. */
export function TilesRound({ start, onDone }: { start: RoundStart; onDone: (a: { answers: RoundAnswer[] }) => void }) {
  const qs = start.tiles as TileQ[];
  const [i, setI] = useState(0);
  const [used, setUsed] = useState<number[]>([]);
  const answers = useRef<RoundAnswer[]>([]);
  const shown = useRef(Date.now());
  const done = useRef(false);
  const finish = () => { if (!done.current) { done.current = true; onDone({ answers: answers.current }); } };
  const left = useCountdown(start.durationSec, finish);
  useEffect(() => { shown.current = Date.now(); setUsed([]); }, [i]);
  const q = qs[i];
  if (!q) return null;
  const next = () => { if (i + 1 >= qs.length) finish(); else setI(i + 1); };
  const tap = (k: number) => {
    if (used.includes(k)) return;
    const nu = [...used, k];
    setUsed(nu);
    if (nu.length === q.size) {
      answers.current.push({ q: q.id, text: nu.map((n) => q.tiles[n]).join(''), ms: Date.now() - shown.current });
      setTimeout(next, 220);
    }
  };
  return (
    <div className="card rk-stage">
      <TimerBar left={left} total={start.durationSec}><span className="evidence">{L('{0} ta so‘z', [answers.current.length])}</span></TimerBar>
      <p className="rk-ask">{L('Tarjimasini harflardan yig‘ing')}</p>
      <h2 className="rk-word" lang="uz">{q.uz}</h2>
      <div className="rk-slots" lang={start.lang} aria-live="polite">
        {Array.from({ length: q.size }, (_, k) => <span key={k} className={`rk-slot${used[k] !== undefined ? ' full' : ''}`}>{used[k] !== undefined ? q.tiles[used[k]!] : ''}</span>)}
      </div>
      <div className="rk-tiles" lang={start.lang} key={q.id}>
        {q.tiles.map((t, k) => <button key={k} type="button" className="rk-tile" disabled={used.includes(k)} onClick={() => tap(k)}>{t}</button>)}
      </div>
      <div className="row rk-row">
        <button type="button" className="btn small" disabled={used.length === 0} onClick={() => setUsed(used.slice(0, -1))} aria-label={L('O‘chirish')}><Delete size={16} /></button>
        <button type="button" className="btn small" onClick={next}>{L('O‘tkazish')}</button>
        <button type="button" className="btn ghost small" onClick={finish}>{L('Yakunlash')}</button>
      </div>
    </div>
  );
}

/** So'z top (harflar): berilgan harflardan imkon qadar ko'p so'z. Tekshiruv darhol (o'yinga xos xesh), ball serverda. */
export function LettersRound({ start, onDone }: { start: RoundStart; onDone: (a: { words: string[] }) => void }) {
  const lq = start.letters as LettersQ;
  const hashes = useRef(new Set(lq.hashes));
  const [used, setUsed] = useState<number[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const [note, setNote] = useState<'' | 'ok' | 'bad' | 'dup'>('');
  const done = useRef(false);
  const foundRef = useRef<string[]>([]);
  const finish = () => { if (!done.current) { done.current = true; onDone({ words: foundRef.current }); } };
  const left = useCountdown(start.durationSec, finish);
  const word = used.map((k) => lq.letters[k]).join('');
  const check = () => {
    const w = norm(word);
    if ([...w].length < lq.min) { setNote('bad'); return; }
    if (found.includes(w)) setNote('dup');
    else if (hashes.current.has(wordHash(start.id, w))) { const nf = [w, ...found]; foundRef.current = nf; setFound(nf); setNote('ok'); if (nf.length === lq.total) setTimeout(finish, 300); }
    else setNote('bad');
    setUsed([]);
  };
  return (
    <div className="card rk-stage">
      <TimerBar left={left} total={start.durationSec}><span className="evidence">{L('{0} / {1} so‘z', [found.length, lq.total])}</span></TimerBar>
      <p className="rk-ask">{L('Shu harflardan kamida {0} harfli so‘zlar tuzing. Eng uzun so‘z ko‘proq ball beradi.', [lq.min])}</p>
      <div className={`rk-slots rk-current${note ? ` ${note}` : ''}`} lang={start.lang} aria-live="polite">{word || ' '}</div>
      <div className="rk-tiles rk-letters" lang={start.lang}>
        {lq.letters.map((t, k) => <button key={k} type="button" className="rk-tile" disabled={used.includes(k)} onClick={() => { setNote(''); setUsed([...used, k]); }}>{t}</button>)}
      </div>
      <div className="row rk-row">
        <button type="button" className="btn small" disabled={used.length === 0} onClick={() => setUsed(used.slice(0, -1))} aria-label={L('O‘chirish')}><Delete size={16} /></button>
        <button type="button" className="btn small" disabled={used.length === 0} onClick={() => setUsed([])}>{L('Tozalash')}</button>
        <button type="button" className="btn primary small" disabled={used.length === 0} onClick={check}><Check size={16} />  {L('Tekshirish')}</button>
      </div>
      {note === 'dup' && <p className="evidence">{L('Bu so‘z allaqachon topilgan.')}</p>}
      {note === 'bad' && <p className="evidence">{L('Bunday so‘z ro‘yxatda yo‘q.')}</p>}
      {found.length > 0 && <ul className="rk-found" lang={start.lang}>{found.map((w) => <li key={w}>{w}</li>)}</ul>}
      <button type="button" className="btn ghost small" onClick={finish}>{L('Yakunlash')}</button>
    </div>
  );
}

function shareText(g: RoundGame, score: number): string {
  if (g === 'blitz') return L('Blits o‘yinida {0} ball oldim. Mendan o‘ta olasanmi?', [score]);
  if (g === 'daily') return L('Bugungi kunlik chaqiruvda {0} ball oldim. Mendan o‘ta olasanmi?', [score]);
  return L('«So‘z top» o‘yinida {0} ball oldim. Mendan o‘ta olasanmi?', [score]);
}

/** Natijadan duel ochish: do'stlar havola orqali xuddi shu savollarni yechadi, jadvalda hamma ko'rinadi. */
export function DuelButton({ kind, play }: { kind: 'round' | 'iq'; play: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const open = async () => {
    setBusy(true); setErr('');
    try { const d = await createGameDuel(kind, play); window.location.hash = `#/games/duel/${d.code}`; } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <button type="button" className="btn" disabled={busy} onClick={() => void open()}><Swords size={16} />  {L('Duel ochish')}</button>
      {err && <span className="evidence">{err}</span>}
    </>
  );
}

export function ShareRow({ link, text, story, duel }: { link: string; text: string; story: () => Promise<void>; duel?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row">
      <a className="btn primary" target="_blank" rel="noreferrer" href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`}><Send size={16} />  {L('Telegramda ulashish')}</a>
      <button type="button" className="btn" onClick={() => void story()}><ImageIcon size={16} />  {L('Natija kartasi')}</button>
      <button type="button" className="btn" onClick={() => void navigator.clipboard?.writeText(`${text} ${link}`).then(() => setCopied(true))}><Copy size={16} />  {copied ? L('Nusxalandi') : L('Havolani nusxalash')}</button>
      {duel}
    </div>
  );
}

function RoundShare({ r }: { r: RoundResult }) {
  const [ref, setRef] = useState<string | null>(null);
  useEffect(() => { void myRefCode().then(setRef); }, []);
  const link = resultLink(`${gamePath(r.game)}?c=${r.id}`, ref);
  const text = shareText(r.game, r.score);
  const sub = `${langName(r.lang)}${r.level !== 'all' ? ` · ${r.level}` : ''}`;
  const story = async () => {
    const blob = await renderStory({ eyebrow: L('Mening natijam: {0}', [gameTitle(r.game)]), big: String(r.score), title: L('{0} ta to‘g‘ri javob', [r.correct]), sub, cta: L('Mendan o‘ta olasanmi?'), link: 'sellzen.uz' });
    if (blob) await shareCard(blob, `sellzen-${r.game}-${r.score}`, `${text} ${link}`);
  };
  return (
    <section className="card iq-share">
      <h3>{L('Do‘stlaringizni chaqiring')}</h3>
      <p className="evidence">{L('Ular xuddi shu savollarni yechadi va natijasi siznikiga solishtiriladi.')}</p>
      <ShareRow link={link} text={text} story={story} duel={<DuelButton kind="round" play={r.id} />} />
    </section>
  );
}

export function RoundRatingCard({ rating, title }: { rating: RoundRating | null; title: string }) {
  if (!rating || rating.players === 0) return null;
  return (
    <section className="card iq-rating">
      <h3><Trophy size={18} style={{ verticalAlign: -3 }} />  {title}</h3>
      <ol className="iq-rating-list">
        {rating.top.map((row) => <li key={`${row.rank}-${row.nickname}`} className={row.me ? 'me' : ''}><span>{row.rank}</span><span>{row.nickname}</span><strong>{row.score}</strong></li>)}
      </ol>
      <p className="evidence">{rating.me ? L('Sizning o‘rningiz: {0} / {1}', [rating.me.rank, rating.players]) : L('Reytingga kirish uchun o‘yinni hisob bilan yakunlang.')}</p>
    </section>
  );
}

export function RoundResultView({ r, onAgain, ratingTitle }: { r: RoundResult; onAgain: () => void; ratingTitle: string }) {
  const v = r.versus;
  const letters = r.game === 'letters';
  const reason = r.flags.includes('daily_repeat') ? L('Kunlik chaqiruvda faqat kunning birinchi urinishi hisoblanadi. Ertaga yangi savollar bo‘ladi.')
    : r.flags.includes('late') ? L('Natija vaqt tugaganidan ancha keyin yuborildi, shuning uchun reyting va XP ga qo‘shilmadi.')
    : L('Bu natija reyting va XP ga qo‘shilmadi: javoblar imkonsiz darajada tez berilgan. Shoshilmay qayta urinib ko‘ring.');
  return (
    <div className="iq-page">
      {v && (
        <p className={`card iq-versus${v.won ? ' won' : ''}`}>
          {v.won === null ? L('Durang! Ikkalangiz ham {0} ball oldingiz.', [v.score]) : v.won ? L('Siz {0} dan o‘tdingiz: {1} > {2}!', [v.nickname || L('Do‘stingiz'), r.score, v.score]) : L('{0} hozircha oldinda: {1} > {2}. Yana urinib ko‘ring!', [v.nickname || L('Do‘stingiz'), v.score, r.score])}
        </p>
      )}
      <section className="card rk-score">
        <p className="rk-ask">{gameTitle(r.game)} · {langName(r.lang)}{r.level !== 'all' ? ` · ${r.level}` : ''}</p>
        <div className="iq-number">{r.score}</div>
        <p>{letters ? L('{0} ta so‘z topildi', [r.correct]) : L('{0} ta to‘g‘ri javob, jami {1} ta', [r.correct, r.answered])}{r.xp > 0 ? ` · +${r.xp} XP` : ''}</p>
      </section>
      {!r.counted && <p className="card notice">{reason}</p>}
      {r.counted && <RoundShare r={r} />}
      {r.review.length > 0 && (
        <section className="card rk-review">
          <h3>{letters ? L('Shu harflardan chiqadigan so‘zlar') : L('Xatolar ustida ishlash')}</h3>
          <ul lang={r.lang}>
            {r.review.slice(0, 40).map((w) => <li key={w.tx} className={w.found === undefined ? '' : w.found ? 'ok' : 'miss'}>{w.found === undefined ? <X size={14} aria-hidden="true" /> : w.found ? <Check size={14} aria-hidden="true" /> : null}<strong>{w.tx}</strong>{w.uz && <span lang="uz"> {'—'} {w.uz}</span>}</li>)}
          </ul>
        </section>
      )}
      <RoundRatingCard rating={r.rating} title={ratingTitle} />
      {!getAccount() && r.counted && <p className="evidence">{L('Natijangiz reytingga ham kirishi uchun hisob oching. Bu ixtiyoriy.')} <a href="#/login">{L('Hisob ochish')}</a></p>}
      <button type="button" className="btn" onClick={onAgain}>{L('Yana bir bor')}</button>
    </div>
  );
}

/** O'yin oqimi: boshlash → raund → natija. Chaqiruvda o'yin turi, til va daraja chaqiruvchinikidan olinadi. */
export function useRound() {
  const [phase, setPhase] = useState<'intro' | 'play' | 'done'>('intro');
  const [start, setStart] = useState<RoundStart | null>(null);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const begin = async (o: { game: RoundGame; lang: GameLang; level?: string; challenge?: string | null; name?: string }) => {
    setErr(''); setBusy(true);
    try {
      if (!getAccount() && o.name !== undefined) { try { localStorage.setItem(NAME_KEY, o.name.trim()); } catch { /* */ } }
      const s = await startRound({ ...o, name: getAccount() ? undefined : o.name?.trim() });
      consumeGame(); // kunlik «1 ta o'yin» vazifasi (o'yinlar bepul va cheksiz)
      setStart(s); setPhase('play'); window.scrollTo({ top: 0 });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const finish = async (body: { answers?: RoundAnswer[]; words?: string[] }) => {
    if (!start) return;
    try {
      const r = await submitRound(start.id, body);
      if (r.counted && r.xp > 0) addXp(r.xp, 'game');
      rememberMyPlay(r.id);
      setResult(r); setPhase('done'); window.scrollTo({ top: 0 });
    } catch (e) { setErr((e as Error).message); setPhase('intro'); }
  };
  const again = () => { setResult(null); setStart(null); setPhase('intro'); };
  const stage = phase === 'play' && start
    ? start.game === 'letters' ? <LettersRound key={start.id} start={start} onDone={(b) => void finish(b)} />
      : start.game === 'translate' ? <TilesRound key={start.id} start={start} onDone={(b) => void finish(b)} />
        : <ChoiceRound key={start.id} start={start} onDone={(b) => void finish(b)} />
    : null;
  return { phase, start, result, err, busy, begin, again, stage };
}

export function useRoundRating(game: RoundGame, lang: GameLang, level: string) {
  const [rating, setRating] = useState<RoundRating | null>(null);
  useEffect(() => { setRating(null); void fetchRoundRating(game, lang, level).then(setRating).catch(() => undefined); }, [game, lang, level]);
  return rating;
}
