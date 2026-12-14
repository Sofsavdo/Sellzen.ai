// Til o'yinlari uchun umumiy qismlar (Blits, So'z top, kunlik chaqiruv, duel): daraja tanlash, raundlar, natija,
// Telegram'da ulashish («… ball oldim. Mendan o'ta olasanmi?»), natija kartasi, duel va reyting.
// Egasi, 2026-12-14: o'yinlar faqat ingliz tilida; ko'rinish va ishlash Davra'dan (butun ekranli raund, halqali taymer, A/B/C/D javoblar,
// har o'yinning rasmi); raund bir ekranga sig'adi; o'yin boshida yozish maydoni yo'q (ism natija sahifasida, ixtiyoriy).
// O'yinlar bepul va ro'yxatdan o'tishsiz; reyting faqat hisobi borlar uchun.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Delete, Send, SkipForward, Trophy, Volume2, X } from 'lucide-react';
import {
  fetchRoundChallenge, fetchRoundRating, getAccount, myRefCode, prepareGameShare, setPlayName, startRound, submitRound,
  type ChoiceQ, type GameLang, type LettersQ, type RoundAnswer, type RoundChallenger, type RoundGame, type RoundRating, type RoundResult, type RoundStart, type TileQ,
} from '../../lib/account';
import { getProfile, addXp, consumeGame } from '../../lib/store';
import { renderResultCard, resultLink, type ResultCardOpts } from '../../lib/shareCard';
import { webApp } from '../../lib/telegram';
import { norm, wordHash } from '../../lib/gameWords';
import { say, stopSpeaking } from '../../lib/speech';
import { gameArt, type GameLook } from '../../components/gameLook';
import { markGamesBack } from '../../components/gamesList';
import { L } from '../../i18n';
import { PlayHead, PlayStage } from './PlayStage';
import '../../iq.css';
import '../../rounds.css';

export const NAME_KEY = 'bandly.iq.name'; // IQ test bilan bir xil: mehmon ismini bir marta yozadi
const PREFS_KEY = 'bandly.games.prefs';
const MINE_KEY = 'bandly.games.mine';
/** O'zim o'ynagan o'yinlar (duel jadvalida «siz» belgisi uchun; mehmonlar ham ko'radi). */
export const rememberMyPlay = (id: string): void => {
  try { const list = JSON.parse(localStorage.getItem(MINE_KEY) ?? '[]') as string[]; localStorage.setItem(MINE_KEY, JSON.stringify([id, ...list.filter((x) => x !== id)].slice(0, 200))); } catch { /* */ }
};
export const myPlays = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(MINE_KEY) ?? '[]') as string[]); } catch { return new Set(); } };

/** O'yinlar faqat ingliz tilida (egasi, 2026-12-14). */
export const GAME_LANG: GameLang = 'en';
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'] as const;
export const gameTitle = (g: RoundGame | 'iq'): string => ({ blitz: L('Blits'), translate: L('So‘z top'), letters: L('So‘z top'), daily: L('Kunlik chaqiruv'), iq: L('IQ test') })[g];
/** O'yin sahifasi manzili (chaqiruv va duel havolalari uchun). */
export const gamePath = (g: RoundGame | 'iq'): string => ({ blitz: '/games/blitz', translate: '/games/wordtop', letters: '/games/wordtop', daily: '/games/daily', iq: '/games/iq' })[g];

interface Prefs { level?: Partial<Record<string, string>> }
const readPrefs = (): Prefs => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Prefs; } catch { return {}; } };
const savePrefs = (p: Prefs): void => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* */ } };

/** Daraja: oxirgi tanlov, bo'lmasa o'quvchining kursdagi darajasi, bo'lmasa A1. */
export function useLevel() {
  const [level, setLevelState] = useState(() => {
    const saved = readPrefs().level?.en;
    if (saved && (LEVELS as readonly string[]).includes(saved)) return saved;
    const lv = getProfile().level;
    return lv && (LEVELS as readonly string[]).includes(lv) ? lv : 'A1';
  });
  const setLevel = (v: string) => { setLevelState(v); const p = readPrefs(); savePrefs({ ...p, level: { ...p.level, en: v } }); };
  return { level, setLevel };
}

/** Davra'dagi tanlov kartochkalari: beshta daraja bir qatorda. */
export function LevelPicker({ level, onLevel }: { level: string; onLevel: (v: string) => void }) {
  return (
    <div className="rk-levels" role="radiogroup" aria-label={L('Daraja')}>
      {LEVELS.map((v) => (
        <button key={v} type="button" role="radio" aria-checked={v === level} className={`rk-level${v === level ? ' on' : ''}`} onClick={() => onLevel(v)}>
          <b>{v}</b>
        </button>
      ))}
    </div>
  );
}

/** Ikki rejim yoki boshqa tanlov uchun katta kartochkalar (Davra «choice»). */
export function ChoiceGrid({ items, value, onPick }: { items: { id: string; title: string; text: string }[]; value: string; onPick: (id: string) => void }) {
  return (
    <div className="rk-choices" role="radiogroup">
      {items.map((it) => (
        <button key={it.id} type="button" role="radio" aria-checked={it.id === value} className={`rk-choice${it.id === value ? ' on' : ''}`} onClick={() => onPick(it.id)}>
          <b>{it.title}</b><small>{it.text}</small>
        </button>
      ))}
    </div>
  );
}

const autoStarted = new Set<string>();
/** Havolada go=1 bo'lsa, shu chaqiruv bir marta avtomatik boshlanadi (keyingi «Yana bir bor»da yana oyna ko'rinadi). */
export const autoGo = (challenge: string): boolean => {
  if (autoStarted.has(challenge) || new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('go') !== '1') return false;
  autoStarted.add(challenge); return true;
};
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
/** Chaqiruv havolasi (egasi 2026-12-14): do'st o'yindan oldin «Alisher «Blits» o'yinida 1240 ball oldi. Undan o'ta olasanmi?» oynasini
 *  ko'radi va «O'ynash» bilan darhol xuddi shu savollarni yechadi. line — kim va qaysi o'yinda; score — uning natijasi. */
export function ChallengeGate({ look, line, name, score, note, err, busy, onPlay, href, children }: {
  look: GameLook; line: string; name: string; score: number; note: string; err?: string; busy?: boolean;
  onPlay?: () => void; href?: string; children?: ReactNode;
}) {
  return (
    <div className="iq-page rk-page chg-page">
      <section className="chg">
        <span className="chg-glow" aria-hidden="true" />
        <div className="chg-top">
          <span className="chg-ava" aria-hidden="true">{(name.trim().charAt(0) || '?').toUpperCase()}</span>
          <img className="chg-art" src={gameArt(look)} alt="" width={64} height={64} decoding="async" />
        </div>
        <p className="chg-line">{line}</p>
        <p className="chg-score"><b>{score}</b><span>{L('ball oldi')}</span></p>
        <h1 className="chg-ask">{L('Undan o‘ta olasanmi?')}</h1>
        {err && <p className="card notice">{err}</p>}
        {href
          ? <a className="btn big chg-play" href={href}>{L('O‘ynash')}</a>
          : <button type="button" className="btn big chg-play" disabled={busy} onClick={onPlay}>{L('O‘ynash')}</button>}
        <p className="chg-note">{note}</p>
      </section>
      {children}
      <button type="button" className="btn chg-other" onClick={backToGames}>{L('Boshqa o‘yinlar')}</button>
    </div>
  );
}
/** Raund o'yinlari uchun tayyor chaqiruv oynasi. */
export function RoundChallengeGate({ who, game, level, round, challenge }: { who: RoundChallenger; game: RoundGame; level?: string; round: ReturnType<typeof useRound>; challenge: string | null }) {
  // Duel sahifasida «O'ynash» bosilgan bo'lsa (…?c=<id>&go=1), ikkinchi marta so'ramay darhol boshlanadi
  useEffect(() => { if (challenge && autoGo(challenge)) void round.begin({ game, challenge }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const what = `${gameTitle(game)}${level && level !== 'all' ? ` ${level}` : ''}`;
  const look: GameLook = game === 'blitz' ? 'blitz' : game === 'daily' ? 'daily' : 'wordtop';
  return (
    <ChallengeGate
      look={look} name={who.nickname} score={who.score} busy={round.busy} err={round.err}
      line={who.nickname ? L('{0} «{1}» o‘yinida', [who.nickname, what]) : L('Do‘stingiz «{0}» o‘yinida', [what])}
      note={L('Bepul, ro‘yxatdan o‘tishsiz. {0} soniya, xuddi shu savollar.', [SPEC_SEC[game]])}
      onPlay={() => void round.begin({ game, challenge })}
    />
  );
}
const SPEC_SEC: Record<RoundGame, number> = { blitz: 60, daily: 60, translate: 60, letters: 90 };
/** Chaqiruv havolasi ochilganda ma'lumot kelguncha o'yin sahifasi ko'rinmasin. */
export const ChallengeLoading = () => <p className="evidence chg-loading">{L('Yuklanmoqda…')}</p>;

export const readGuestName = (): string => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } };
const saveGuestName = (v: string): void => { try { localStorage.setItem(NAME_KEY, v.trim()); } catch { /* */ } };

/** Qolgan vaqt (soniya). Vaqt tugaganda onEnd bir marta chaqiriladi. */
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

const LETTERS = ['A', 'B', 'C', 'D'];
/** Bosilgan javob shuncha vaqt yonib turadi, keyin keyingi savol (Davra). To'g'ri-noto'g'riligi oxirida ko'rinadi. */
const FLASH_MS = 170;
const sayEn = (text: string): void => { stopSpeaking(); void say(text, { cancelled: false }, 'en-GB'); };

/** Blits va kunlik chaqiruv: so'z va 4 ta variant (A/B/C/D). Javob kaliti serverda, shuning uchun natija oxirida ko'rinadi. */
export function ChoiceRound({ start, onDone, onExit }: { start: RoundStart; onDone: (a: { answers: RoundAnswer[] }) => void; onExit: () => void }) {
  const qs = start.questions as ChoiceQ[];
  const [i, setI] = useState(0);
  const [flash, setFlash] = useState<number | null>(null);
  const answers = useRef<RoundAnswer[]>([]);
  const shown = useRef(Date.now());
  const done = useRef(false);
  const finish = () => { if (!done.current) { done.current = true; stopSpeaking(); onDone({ answers: answers.current }); } };
  const left = useCountdown(start.durationSec, finish);
  useEffect(() => { shown.current = Date.now(); setFlash(null); }, [i]);
  useEffect(() => () => stopSpeaking(), []);
  const q = qs[i];
  if (!q) return null;
  const english = q.ask === 'meaning';
  const pick = (choice: number) => {
    if (flash !== null || done.current) return;
    answers.current.push({ q: q.id, choice, ms: Date.now() - shown.current });
    setFlash(choice);
    setTimeout(() => { if (i + 1 >= qs.length) finish(); else setI(i + 1); }, FLASH_MS);
  };
  return (
    <PlayStage onExit={onExit}>
      <PlayHead left={left} total={start.durationSec} label={`${Math.min(i + 1, qs.length)} / ${qs.length}`} current={i + 1} max={qs.length} />
      <div className="question-card" key={`q-${q.id}`}>
        <p className="rk-ask">{english ? L('Ma’nosini toping') : L('Inglizchasini toping')}</p>
        <h2 className="play-question" lang={english ? 'en' : 'uz'}>{q.text}</h2>
        {english && <button type="button" className="rk-speak" onClick={() => sayEn(q.text)}><Volume2 size={16} aria-hidden="true" />  {L('Eshitish')}</button>}
      </div>
      <div className="rk-answers">
        {q.options.map((o, k) => (
          <button key={`${q.id}-${k}`} type="button" className={`rk-answer a${k % 4}${flash === k ? ' picked' : ''}`} disabled={flash !== null} lang={english ? 'uz' : 'en'} onClick={() => pick(k)}>
            <span className="answer-letter" aria-hidden="true">{LETTERS[k]}</span>
            <span className="answer-text">{o}</span>
          </button>
        ))}
      </div>
    </PlayStage>
  );
}

/** So'z top (tarjima): o'zbekcha ma'noga qarab inglizcha so'z harflardan yig'iladi. Yozish yo'q — klaviatura chiqmaydi. */
export function TilesRound({ start, onDone, onExit }: { start: RoundStart; onDone: (a: { answers: RoundAnswer[] }) => void; onExit: () => void }) {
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
    if (used.includes(k) || used.length >= q.size) return;
    const nu = [...used, k];
    setUsed(nu);
    if (nu.length === q.size) {
      answers.current.push({ q: q.id, text: nu.map((n) => q.tiles[n]).join(''), ms: Date.now() - shown.current });
      setTimeout(next, 220);
    }
  };
  return (
    <PlayStage onExit={onExit}>
      <PlayHead left={left} total={start.durationSec} label={`${Math.min(i + 1, qs.length)} / ${qs.length}`} current={i + 1} max={qs.length} />
      <div className="question-card" key={`q-${q.id}`}>
        <p className="rk-ask">{L('Inglizchasini harflardan yig‘ing')}</p>
        <h2 className="play-question" lang="uz">{q.uz}</h2>
      </div>
      <div className="rk-slots" lang="en" aria-live="polite">
        {Array.from({ length: q.size }, (_, k) => <span key={k} className={`rk-slot${used[k] !== undefined ? ' full' : ''}`}>{used[k] !== undefined ? q.tiles[used[k]!] : ''}</span>)}
      </div>
      <div className="rk-tiles" lang="en" key={`t-${q.id}`}>
        {q.tiles.map((t, k) => <button key={k} type="button" className="rk-tile" disabled={used.includes(k)} onClick={() => tap(k)}>{t}</button>)}
      </div>
      <div className="rk-actions">
        <button type="button" className="btn" disabled={used.length === 0} onClick={() => setUsed(used.slice(0, -1))} aria-label={L('O‘chirish')}><Delete size={18} /></button>
        <button type="button" className="btn" onClick={next}><SkipForward size={18} />  {L('O‘tkazish')}</button>
      </div>
    </PlayStage>
  );
}

/** So'z top (harflar): berilgan harflardan imkon qadar ko'p so'z. Tekshiruv darhol (o'yinga xos xesh), ball serverda. */
export function LettersRound({ start, onDone, onExit }: { start: RoundStart; onDone: (a: { words: string[] }) => void; onExit: () => void }) {
  const lq = start.letters as LettersQ;
  const hashes = useRef(new Set(lq.hashes));
  const [used, setUsed] = useState<number[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const [note, setNote] = useState<'' | 'ok' | 'bad' | 'dup' | 'short'>('');
  const done = useRef(false);
  const foundRef = useRef<string[]>([]);
  const finish = () => { if (!done.current) { done.current = true; onDone({ words: foundRef.current }); } };
  const left = useCountdown(start.durationSec, finish);
  const word = used.map((k) => lq.letters[k]).join('');
  const check = () => {
    const w = norm(word);
    if ([...w].length < lq.min) { setNote('short'); return; }
    if (found.includes(w)) setNote('dup');
    else if (hashes.current.has(wordHash(start.id, w))) { const nf = [w, ...found]; foundRef.current = nf; setFound(nf); setNote('ok'); if (nf.length === lq.total) setTimeout(finish, 300); }
    else setNote('bad');
    setUsed([]);
  };
  const noteText = note === 'dup' ? L('Bu so‘z allaqachon topilgan.') : note === 'bad' ? L('Bunday so‘z ro‘yxatda yo‘q.') : note === 'short' ? L('Kamida {0} harf kerak.', [lq.min]) : note === 'ok' ? L('Topildi!') : L('Kamida {0} harfli so‘zlar tuzing. Uzun so‘z ko‘proq ball beradi.', [lq.min]);
  return (
    <PlayStage onExit={onExit}>
      <PlayHead left={left} total={start.durationSec} label={L('{0} / {1} so‘z', [found.length, lq.total])} current={found.length} max={lq.total} />
      <div className={`rk-current${note ? ` ${note}` : ''}`} lang="en" aria-live="polite">{word || ' '}</div>
      <p className={`rk-note${note && note !== 'ok' ? ' warn' : ''}`}>{noteText}</p>
      <div className="rk-tiles rk-letters" lang="en">
        {lq.letters.map((t, k) => <button key={k} type="button" className="rk-tile" disabled={used.includes(k)} onClick={() => { setNote(''); setUsed([...used, k]); }}>{t}</button>)}
      </div>
      <div className="rk-actions">
        <button type="button" className="btn" disabled={used.length === 0} onClick={() => setUsed(used.slice(0, -1))} aria-label={L('O‘chirish')}><Delete size={18} /></button>
        <button type="button" className="btn" disabled={used.length === 0} onClick={() => setUsed([])}>{L('Tozalash')}</button>
        <button type="button" className="btn primary" disabled={used.length === 0} onClick={check}><Check size={18} />  {L('Tekshirish')}</button>
      </div>
      <ul className="found-words" lang="en">{found.map((w) => <li key={w}>{w}</li>)}</ul>
      <button type="button" className="btn rk-finish" onClick={finish}>{L('Yakunlash')}</button>
    </PlayStage>
  );
}

function shareText(g: RoundGame, score: number): string {
  if (g === 'blitz') return L('Blits o‘yinida {0} ball oldim. Mendan o‘ta olasanmi?', [score]);
  if (g === 'daily') return L('Bugungi kunlik chaqiruvda {0} ball oldim. Mendan o‘ta olasanmi?', [score]);
  return L('«So‘z top» o‘yinida {0} ball oldim. Mendan o‘ta olasanmi?', [score]);
}

/**
 * Mehmon ismi natija sahifasida (o'yin boshida maydon yo'q: klaviatura o'yinni to'smasin). Ism chaqiruv va duelda do'stlarga ko'rinadi.
 * Ulashishdan oldin `ensure()` ism o'zgargan bo'lsa serverga yozadi.
 */
export function useGuestName(kind: 'round' | 'iq', id: string) {
  const guest = !getAccount();
  const [name, setName] = useState(readGuestName);
  const sent = useRef(readGuestName().trim());
  const ensure = async (): Promise<void> => {
    const n = name.trim();
    if (!guest || n === sent.current) return;
    sent.current = n; saveGuestName(n);
    try { await setPlayName(kind, id, n); } catch { /* ism ixtiyoriy */ }
  };
  const field = guest ? (
    <label className="rk-name">{L('Ismingiz (do‘stlaringiz ko‘radi, ixtiyoriy)')}
      <input className="input" maxLength={24} value={name} enterKeyHint="done" autoComplete="given-name"
        onChange={(e) => setName(e.target.value)} onBlur={() => void ensure()} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
    </label>
  ) : null;
  return { name: guest ? name.trim() : getAccount()?.nickname ?? '', field, ensure };
}

const blobToBase64 = (b: Blob): Promise<string> => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = () => rej(r.error); r.readAsDataURL(b);
});

/**
 * Natija kartasi va bitta «Do'stlarga yuborish» tugmasi (Davra'dagidek). Karta oynada darhol ko'rinadi.
 * Telegram ichida: rasm, taklif matni va havola bitta xabar bo'lib o'quvchi tanlagan chatga ketadi (shareMessage).
 * Telefon brauzerida: tizimning ulashish oynasi rasm + matn + havola bilan ochiladi. Boshqa joyda: Telegram ulashish sahifasi.
 */
export function ResultShare({ card, link, text, file, before, children }: { card: ResultCardOpts; link: string; text: string; file: string; before?: () => Promise<void>; children?: ReactNode }) {
  const [png, setPng] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const stamp = JSON.stringify(card);
  useEffect(() => {
    let alive = true, made = '';
    const t = setTimeout(() => void renderResultCard(card).then((b) => {
      if (!alive || !b) return;
      made = URL.createObjectURL(b); setUrl(made); setPng(new File([b], `${file}.png`, { type: 'image/png' }));
    }), 250); // ism yozilayotganda har harfda qayta chizilmasin
    return () => { alive = false; clearTimeout(t); if (made) URL.revokeObjectURL(made); };
  }, [stamp, file]);
  const plain = `${text}\n${link}`;
  const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  const send = async () => {
    const wa = webApp();
    if (wa?.shareMessage) {
      setBusy(true);
      try {
        await before?.();
        const jpg = await renderResultCard(card, 'image/jpeg');
        if (!jpg) throw new Error('rasm');
        const { id } = await prepareGameShare({ initData: wa.initData, image: await blobToBase64(jpg), text, url: link, button: L('O‘ynash') });
        const off = () => { wa.offEvent?.('shareMessageFailed', failed); wa.offEvent?.('shareMessageSent', off); };
        const failed = (p?: { error?: string }) => { off(); if (p?.error !== 'USER_DECLINED') wa.openTelegramLink?.(tgShareUrl); };
        wa.onEvent?.('shareMessageFailed', failed); wa.onEvent?.('shareMessageSent', off);
        wa.shareMessage(id);
      } catch {
        // Eski Telegram yoki rasm tayyorlanmadi: matn va havola baribir ketadi
        if (wa.openTelegramLink) wa.openTelegramLink(tgShareUrl); else window.open(tgShareUrl, '_blank');
      } finally { setBusy(false); }
      return;
    }
    // Ulashish oynasi bosishdan keyin darhol ochilishi kerak: ism serverga parallel yoziladi, kutilmaydi
    void before?.();
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    try {
      if (png && nav.canShare?.({ files: [png] })) { await nav.share({ files: [png], text: plain }); return; }
      if (nav.share) { await nav.share({ text, url: link }); return; }
    } catch (e) { if ((e as Error).name === 'AbortError') return; }
    window.open(tgShareUrl, '_blank', 'noopener');
  };
  return (
    <section className="card rk-share">
      {url ? <img className="rk-card-img" src={url} alt={`${card.eyebrow}: ${card.big}`} width={1080} height={1080} /> : <div className="rk-card-img rk-card-wait" aria-hidden="true" />}
      {children}
      <button type="button" className="btn primary big" disabled={busy} onClick={() => void send()}><Send size={18} />  {busy ? L('Tayyorlanmoqda…') : L('Do‘stlarga yuborish')}</button>
      <p className="evidence">{L('Rasm, taklif va havola birga ketadi. Do‘stingiz xuddi shu savollarni yechadi.')}</p>
    </section>
  );
}

function RoundShare({ r }: { r: RoundResult }) {
  const [ref, setRef] = useState<string | null>(null);
  useEffect(() => { void myRefCode().then(setRef); }, []);
  const guest = useGuestName('round', r.id);
  const link = resultLink(`${gamePath(r.game)}?c=${r.id}`, ref);
  const sub = r.level !== 'all' ? L('Ingliz tili · {0}', [r.level]) : L('Ingliz tili');
  const card = { eyebrow: guest.name ? L('{0}ning natijasi: {1}', [guest.name, gameTitle(r.game)]) : L('Mening natijam: {0}', [gameTitle(r.game)]), big: String(r.score), title: L('{0} ta to‘g‘ri javob', [r.correct]), sub, cta: L('Mendan o‘ta olasanmi?'), link: 'sellzen.uz', play: L('Bepul o‘yna') };
  return <ResultShare card={card} link={link} text={shareText(r.game, r.score)} file={`sellzen-${r.game}-${r.score}`} before={guest.ensure}>{guest.field}</ResultShare>;
}

/** Reyting: yig'iq holda bitta qator (nom va o'rningiz), bosilganda eng yaxshi 5 ta va o'zingiz ochiladi.
 * Ekranni to'sib qo'ymaydi va o'yinchilar ko'paygani sari cho'zilib ketmaydi (egasi, 2026-12-14). */
export function RatingBox({ title, rows, me, players, empty }: { title: string; rows: { key: string; rank: number; name: string; score: number; me: boolean }[]; me: { rank: number } | null; players: number; empty: string }) {
  if (players === 0 || rows.length === 0) return null;
  const top = rows.slice(0, 5);
  const mine = rows.find((r) => r.me);
  const extra = mine && !top.includes(mine) ? mine : null;
  return (
    <details className="card rk-rating">
      <summary>
        <Trophy size={18} aria-hidden="true" />
        <b>{title}</b>
        {me && <span className="rk-rating-me">{L('Sizning o‘rningiz: {0} / {1}', [me.rank, players])}</span>}
      </summary>
      <ol className="iq-rating-list">
        {top.map((row) => <li key={row.key} className={row.me ? 'me' : ''}><span>{row.rank}</span><span>{row.name}</span><strong>{row.score}</strong></li>)}
        {extra && <li key={extra.key} className="me gap"><span>{extra.rank}</span><span>{extra.name}</span><strong>{extra.score}</strong></li>}
      </ol>
      {!me && <p className="evidence">{empty}</p>}
    </details>
  );
}

export function RoundRatingCard({ rating, title }: { rating: RoundRating | null; title: string }) {
  if (!rating) return null;
  return <RatingBox title={title} players={rating.players} me={rating.me} empty={L('Reytingga kirish uchun o‘yinni hisob bilan yakunlang.')}
    rows={rating.top.map((r) => ({ key: `${r.rank}-${r.nickname}`, rank: r.rank, name: r.nickname, score: r.score, me: r.me }))} />;
}

/** Davra natija kartasi: kubok rasmi, o'yin nomi, katta ball va qisqa izoh. */
export function ResultCard({ title, big, lines }: { title: string; big: string; lines: ReactNode[] }) {
  return (
    <section className="card rk-result">
      <img className="rk-result-art" src={gameArt('result')} alt="" width={96} height={96} />
      <p className="rk-result-title">{title}</p>
      <div className="rk-big">{big}</div>
      {lines.filter(Boolean).map((x, k) => <p key={k}>{x}</p>)}
    </section>
  );
}

const backToGames = (): void => { markGamesBack(); window.location.hash = '#/'; };

export function RoundResultView({ r, onAgain, ratingTitle }: { r: RoundResult; onAgain: () => void; ratingTitle: string }) {
  const v = r.versus;
  const letters = r.game === 'letters';
  const reason = r.flags.includes('daily_repeat') ? L('Kunlik chaqiruvda faqat kunning birinchi urinishi hisoblanadi. Ertaga yangi savollar bo‘ladi.')
    : r.flags.includes('late') ? L('Natija vaqt tugaganidan ancha keyin yuborildi, shuning uchun reyting va XP ga qo‘shilmadi.')
    : L('Bu natija reyting va XP ga qo‘shilmadi: javoblar imkonsiz darajada tez berilgan. Shoshilmay qayta urinib ko‘ring.');
  return (
    <div className="iq-page rk-page">
      {v && (
        <p className={`card iq-versus${v.won ? ' won' : ''}`}>
          {v.won === null ? L('Durang! Ikkalangiz ham {0} ball oldingiz.', [v.score]) : v.won ? L('Siz {0} dan o‘tdingiz: {1} > {2}!', [v.nickname || L('Do‘stingiz'), r.score, v.score]) : L('{0} hozircha oldinda: {1} > {2}. Yana urinib ko‘ring!', [v.nickname || L('Do‘stingiz'), v.score, r.score])}
        </p>
      )}
      <ResultCard
        title={`${gameTitle(r.game)}${r.level !== 'all' ? ` · ${r.level}` : ''}`}
        big={L('{0} ball', [r.score])}
        lines={[letters ? L('{0} ta so‘z topildi', [r.correct]) : L('{0} ta to‘g‘ri javob, jami {1} ta', [r.correct, r.answered]), r.xp > 0 ? `+${r.xp} XP` : null]}
      />
      <div className="rk-result-actions">
        <button type="button" className="btn primary big" onClick={onAgain}>{L('Yana bir bor')}</button>
        <button type="button" className="btn big" onClick={backToGames}>{L('O‘yinlarga qaytish')}</button>
      </div>
      {!r.counted && <p className="card notice">{reason}</p>}
      {r.counted && <RoundShare r={r} />}
      {r.review.length > 0 && (
        <details className="card rk-review">
          <summary><h3>{letters ? L('Shu harflardan chiqadigan so‘zlar') : L('Xatolar ustida ishlash')}</h3></summary>
          <ul lang="en">
            {r.review.slice(0, 40).map((w) => <li key={w.tx} className={w.found === undefined ? '' : w.found ? 'ok' : 'miss'}>{w.found === undefined ? <X size={14} aria-hidden="true" /> : w.found ? <Check size={14} aria-hidden="true" /> : null}<strong>{w.tx}</strong>{w.uz && <span lang="uz"> {'—'} {w.uz}</span>}</li>)}
          </ul>
        </details>
      )}
      <RoundRatingCard rating={r.rating} title={ratingTitle} />
      {!getAccount() && r.counted && <p className="evidence">{L('Natijangiz reytingga ham kirishi uchun hisob oching. Bu ixtiyoriy.')} <a href="#/login">{L('Hisob ochish')}</a></p>}
    </div>
  );
}

/** O'yin oqimi: boshlash → raund (butun ekran) → natija. Chaqiruvda o'yin turi va daraja chaqiruvchinikidan olinadi. */
export function useRound() {
  const [phase, setPhase] = useState<'intro' | 'play' | 'done'>('intro');
  const [start, setStart] = useState<RoundStart | null>(null);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const begin = async (o: { game: RoundGame; level?: string; challenge?: string | null }) => {
    setErr(''); setBusy(true);
    try {
      const name = getAccount() ? undefined : readGuestName().trim() || undefined;
      const s = await startRound({ ...o, lang: GAME_LANG, name });
      consumeGame(); // kunlik «1 ta o'yin» vazifasi (o'yinlar bepul va cheksiz)
      setStart(s); setPhase('play');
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
  const again = () => { setResult(null); setStart(null); setPhase('intro'); window.scrollTo({ top: 0 }); };
  const stage = phase === 'play' && start
    ? start.game === 'letters' ? <LettersRound key={start.id} start={start} onExit={again} onDone={(b) => void finish(b)} />
      : start.game === 'translate' ? <TilesRound key={start.id} start={start} onExit={again} onDone={(b) => void finish(b)} />
        : <ChoiceRound key={start.id} start={start} onExit={again} onDone={(b) => void finish(b)} />
    : null;
  return { phase, start, result, err, busy, begin, again, stage };
}

export function useRoundRating(game: RoundGame, level: string) {
  const [rating, setRating] = useState<RoundRating | null>(null);
  useEffect(() => { setRating(null); void fetchRoundRating(game, GAME_LANG, level).then(setRating).catch(() => undefined); }, [game, level]);
  return rating;
}
