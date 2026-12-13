import { RankBadge } from '../components/RankBadge';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { vocabById } from '../content/vocab';
import { JoinForm } from '../components/JoinForm';
import { createDuel, duelUrl, fetchDuel, getAccount, myRefCode, submitDuel, type DuelInfo } from '../lib/account';
import { addXp, recordReview } from '../lib/store';
import { buildOptions } from '../lib/vocabGame';
import { recordWordItem } from '../lib/adaptive/record';
import { L } from '../i18n';
import { track } from '../lib/track';

const SECONDS = 12;

function ShareBox({ code }: { code: string }) {
  const [ref, setRef] = useState<string | null>(null);
  useEffect(() => { void myRefCode().then(setRef); }, []);
  const url = duelUrl(code, ref);
  const [copied, setCopied] = useState(false);
  const text = L('Sellzen duelida meni yutib ko‘ring!');
  return (
    <div className="card">
      <h3>{L('Do‘stingizni chaqiring')}</h3>
      <p className="bubble" style={{ wordBreak: 'break-all' }}>{url}</p>
      <div className="row">
        <button className="btn" onClick={() => { track('duel_share'); void navigator.clipboard?.writeText(url).then(() => setCopied(true)); }}>{copied ? L('Nusxalandi') : L('Havolani nusxalash')}</button>
        <a className="btn" target="_blank" rel="noreferrer" onClick={() => track('duel_share')} href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`}>{L('Telegramda ulashish')}</a>
        {typeof navigator.share === 'function' && <button className="btn" onClick={() => { track('duel_share'); void navigator.share({ title: 'Sellzen duel', text, url }); }}>{L('Ulashish')}</button>}
      </div>
    </div>
  );
}

function Play({ info, onDone }: { info: DuelInfo; onDone: (i: DuelInfo) => void }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [left, setLeft] = useState(SECONDS);
  const [err, setErr] = useState('');
  const qStart = useRef(Date.now());
  const t0 = useRef(Date.now());
  const acc = useRef({ score: 0, correct: 0 });
  const finished = useRef(false);

  const word = vocabById[info.words[i]];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const opts = useMemo(() => buildOptions(word, 'en'), [i, info.code]);
  useEffect(() => { qStart.current = Date.now(); setLeft(SECONDS); setPicked(null); }, [i]);

  const finish = useCallback(async () => {
    if (finished.current) return;
    finished.current = true;
    try {
      const res = await submitDuel(info.code, acc.current.score, acc.current.correct, Math.max(5000, Date.now() - t0.current));
      addXp(25);
      onDone(res);
    } catch (e) { setErr((e as Error).message); }
  }, [info.code, onDone]);

  const next = useCallback(() => { if (i + 1 >= info.words.length) void finish(); else setI((n) => n + 1); }, [i, info.words.length, finish]);

  const answer = useCallback((id: string | null) => {
    if (picked !== null) return;
    const rem = Math.max(0, SECONDS - (Date.now() - qStart.current) / 1000);
    const ok = id === word.id;
    recordReview(word.id, ok);
    recordWordItem(word.id, ok);
    setPicked(id ?? '__timeout');
    if (ok) {
      const pts = 100 + Math.min(50, Math.max(0, Math.round((rem / SECONDS) * 50)));
      acc.current = { score: acc.current.score + pts, correct: acc.current.correct + 1 };
      setScore(acc.current.score); setCorrect(acc.current.correct);
    }
    setTimeout(next, 700);
  }, [picked, word, next]);

  useEffect(() => {
    const id = setInterval(() => {
      const rem = SECONDS - (Date.now() - qStart.current) / 1000;
      setLeft(Math.max(0, rem));
      if (rem <= 0) answer(null);
    }, 100);
    return () => clearInterval(id);
  }, [answer]);

  if (err) return <div className="card"><p className="notice">{err}</p></div>;
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="pill">{i + 1} / {info.words.length}</span>
        <span className="combo">{score}  {L('ball')}</span>
        <span className="pill">{correct}  {L('to‘g‘ri')}</span>
      </div>
      <div className="bar" style={{ margin: '10px 0' }}><i style={{ width: `${(left / SECONDS) * 100}%`, background: left < 4 ? 'var(--bad)' : undefined }} /></div>
      <div className="pill">{L('Ma’nosini toping')}</div>
      <div className="qword">{word.word}</div>
      <div className="opts">
        {opts.map((o) => {
          const cls = picked === null ? 'opt' : o.id === word.id ? 'opt right' : o.id === picked ? 'opt bad' : 'opt';
          return <button key={o.id} className={cls} disabled={picked !== null} onClick={() => answer(o.id)}>{o.text}</button>;
        })}
      </div>
    </div>
  );
}

function Results({ info }: { info: DuelInfo }) {
  return (
    <div className="card">
      <div className="table-scroll"><table className="data" style={{ width: '100%' }}>
        <thead><tr><th>#</th><th>{L('Ism')}</th><th>{L('Ball')}</th><th>{L('To‘g‘ri')}</th><th>{L('Vaqt')}</th></tr></thead>
        <tbody>
          {info.players.map((p) => (
            <tr key={p.nickname} style={p.me ? { background: 'rgba(255,77,61,.12)', fontWeight: 700 } : undefined}>
              <td><RankBadge n={p.rank} /></td>
              <td>{p.nickname}{p.me ? L(' (siz)') : ''}</td>
              <td>{p.score ?? L('kutilmoqda')}</td><td>{p.correct ?? '—'}</td><td>{p.ms ? `${Math.round(p.ms / 1000)} s` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <p className="evidence">{L('Ball teng bo‘lsa tezroq tugatgan yutadi. Natijalar har 4 soniyada yangilanadi.')}</p>
    </div>
  );
}

export function DuelRoom({ code }: { code: string }) {
  const [acc, setAcc] = useState(getAccount());
  const [info, setInfo] = useState<DuelInfo | null>(null);
  const [err, setErr] = useState('');
  const [playing, setPlaying] = useState(false);

  const load = useCallback(async () => { try { setInfo(await fetchDuel(code)); setErr(''); } catch (e) { setErr((e as Error).message); } }, [code]);
  useEffect(() => { void load(); const t = setInterval(() => { if (!playing) void load(); }, 4000); return () => clearInterval(t); }, [load, playing]);
  useEffect(() => { if (!getAccount()) track('duel_guest_view'); }, [code]);

  if (err && !info) return <div className="card"><p className="notice">{err}</p><a className="btn" href="#/duel">{L('Duellar')}</a></div>;
  if (!info) return <div className="card">{L('Yuklanmoqda…')}</div>;
  // Mehmon (taklif havolasidan kelgan): avval kim chaqirgani va natijalar, keyin kirish — "ko'r → qiziq → kir → o'yna"
  if (!acc) {
    const host = info.players.find((p) => p.score !== null) ?? info.players[0];
    return (
      <div>
        <div className="card hero">
          <div>
            <h2 style={{ margin: 0 }}>{host ? L('{0} sizni duelga chaqirdi!', [host.nickname]) : `${L('Duel')} ${info.code}`}</h2>
            <p style={{ margin: '4px 0' }}>{L('10 ta so‘z, har biriga {0} soniya. Tez va to‘g‘ri javob ko‘proq ball beradi.', [SECONDS])}</p>
            {info.expired && <span className="badge">{L('Muddati tugagan')}</span>}
          </div>
        </div>
        <Results info={info} />
        {!info.expired && <JoinForm onJoined={setAcc} text={L('Duelda qatnashish uchun hisobingizga kiring.')} />}
      </div>
    );
  }
  if (playing) return <Play info={info} onDone={(i) => { setInfo(i); setPlaying(false); }} />;

  return (
    <div>
      <div className="card hero">
        <div>
          <h2 style={{ margin: 0 }}>{L('Duel {0}', [info.code])}</h2>
          <p style={{ margin: '4px 0' }}>{L('10 ta so‘z, har biriga {0} soniya. Tez va to‘g‘ri javob ko‘proq ball beradi.', [SECONDS])}</p>
          {info.expired ? <span className="badge">{L('Muddati tugagan')}</span> : info.iFinished ? <span className="badge on">{L('Siz o‘ynadingiz')}</span> :
            info.full && !info.players.some((p) => p.me) ? <span className="badge">{L('Duel to‘lgan')}</span> :
              <button className="btn primary" onClick={() => setPlaying(true)}>{L('O‘ynash')}</button>}
        </div>
      </div>
      <Results info={info} />
      {!info.expired && <ShareBox code={info.code} />}
    </div>
  );
}

export default function DuelHub() {
  const [acc, setAcc] = useState(getAccount());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [codeIn, setCodeIn] = useState('');
  const create = async () => {
    setBusy(true);
    try { const d = await createDuel(); window.location.hash = `#/duel/${d.code}`; } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  if (!acc) return <JoinForm onJoined={setAcc} text={L('Duel uchun hisobingizga kiring.')} />;
  return (
    <div>
      <div className="card hero">
        <div>
          <h2 style={{ margin: 0 }}>{L('Duel')}</h2>
          <p style={{ margin: '4px 0' }}>{L('Do‘stingizni 10 so‘zlik bellashuvga chaqiring.')}</p>
          <button className="btn primary" disabled={busy} onClick={() => void create()}>{L('Yangi duel yaratish')}</button>
        </div>
      </div>
      <div className="card">
        <h3>{L('Kod bilan qo‘shilish')}</h3>
        <div className="row">
          <input type="text" value={codeIn} maxLength={8} placeholder={L('Masalan: K7M2QX')} onChange={(e) => setCodeIn(e.target.value.toUpperCase())}
            style={{ padding: 10, borderRadius: 10, border: '2px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', fontSize: 16, textTransform: 'uppercase' }} />
          <a className="btn" href={codeIn.length >= 4 ? `#/duel/${codeIn}` : undefined} aria-disabled={codeIn.length < 4}>{L('Qo‘shilish')}</a>
        </div>
        {err && <p className="notice" style={{ marginTop: 10 }}>{err}</p>}
      </div>
    </div>
  );
}
