// Milliy sertifikat (CEFR Multilevel) — gapirish mashqi: 3 turdagi topshiriq (Part 1: qisqa savollar, Part 2: 1 daqiqa tayyorgarlik + uzun javob, Part 3: muhokama).
// Mikrofon bilan javob (server tanishi) yoki yozib javob; tekshiruv qoidaviy: hajm va ko'rsatilgan fikrlar qamrovi (AI baho emas).
import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CEFR_SPEAKING, type CefrSpeakingSet } from '../content/cefrProductive';
import { SpeechError, listenTurn, sttSupported, type Signal } from '../lib/speech';
import { coverage } from '../lib/shadow';
import { wordCount } from '../lib/lessons';
import { markFullCefr, loadFullCefr } from '../lib/fullCefr';
import { focusField } from '../lib/keyboard';
import { saveResult } from '../lib/storage';
import { L } from '../i18n';

type Stage = 'p1' | 'p2' | 'p3' | 'end';
const PREP = 60;

/** Bitta javob: mikrofon yoki yozma. cues bo'lsa — ko'rsatilgan fikrlar qamrovi tekshiriladi. */
function Answer({ prompt, maxMs, minWords, cues, onResult }: { prompt: string; maxMs: number; minWords: number; cues?: { label: string; keys: string[] }[]; onResult: (r: { words: number; cover: number | null }) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [typed, setTyped] = useState(!sttSupported());
  const [res, setRes] = useState<{ words: number; hit: boolean[] | null; pct: number | null } | null>(null);
  const sig = useRef<Signal>({ cancelled: false });
  const end = useRef<(() => void) | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { sig.current = { cancelled: false }; return () => { sig.current.cancelled = true; end.current?.(); }; }, []);
  useEffect(() => { if (typed && !res) focusField(area.current); }, [typed, res]);
  const judge = (said: string) => {
    const c = cues ? coverage(said, cues.map((x) => ({ label: x.label, keys: x.keys }))) : null;
    const r = { words: wordCount(said), hit: c?.hit ?? null, pct: c?.pct ?? null };
    setRes(r); onResult({ words: r.words, cover: r.pct });
  };
  const listen = async () => {
    setErr(''); setBusy(true); sig.current = { cancelled: false };
    try {
      const r = await listenTurn({ silenceMs: 3500, maxMs, noSpeechMs: 9000, lang: 'en-US', onInterim: setText, signal: sig.current, endRef: end });
      if (!r.text.trim()) setErr(r.heard === false ? L('Mikrofondan ovoz kelmadi. Telefonni og‘izga yaqinroq tuting va yana bosing.') : L('Gapingiz tanilmadi. Sekinroq va aniqroq ayting, yana bosing.'));
      else { setText(r.text); judge(r.text); }
    } catch (e) {
      setErr(e instanceof SpeechError && e.code === 'denied' ? L('Mikrofonga ruxsat berilmagan. Brauzer sozlamalarida ruxsat bering.') : L('Nutqni tanib bo‘lmadi. Yozib javob bering.'));
      setTyped(true);
    } finally { setBusy(false); }
  };
  return (
    <div className="sstep">
      <p style={{ whiteSpace: 'pre-line', fontWeight: 600 }}>{prompt}</p>
      {cues && <ul className="evidence">{cues.map((c, i) => <li key={c.label}>{res?.hit ? (res.hit[i] ? '✓ ' : '✗ ') : ''}{c.label}</li>)}</ul>}
      {!res && !typed && (
        <div className="row">
          {busy ? <button className="btn primary" onClick={() => end.current?.()}><Square size={14} />  {L('Tugatdim')}</button> : <button className="btn primary" onClick={() => void listen()}><Mic size={15} />  {L('Aytish')}</button>}
          <button className="btn sm" disabled={busy} onClick={() => setTyped(true)}>{L('Yozib javob berish')}</button>
        </div>
      )}
      {busy && <p className="evidence">{L('Tinglayapman… {0}', [text])}</p>}
      {typed && !res && (
        <>
          <textarea ref={area} className="answer" rows={4} autoCapitalize="sentences" autoCorrect="off" spellCheck={false} value={text} placeholder={L('Javobingizni inglizcha yozing…')} onChange={(e) => setText(e.target.value)} />
          <button className="btn primary" disabled={!text.trim()} onClick={() => judge(text)}>{L('Tekshirish')}</button>
        </>
      )}
      {err && <p className="notice" role="alert">{err}</p>}
      {res && (
        <div className="fb-block">
          <small>{L('Sizning javobingiz')}</small>
          <p>{text}</p>
          <p className="evidence">{L('{0} so‘z', [res.words])} · {res.words >= minWords ? L('hajm yetarli') : L('juda qisqa: kamida {0} so‘z ayting', [minWords])}{res.pct !== null ? ` · ${L('fikrlar qamrovi')} ${res.pct}%` : ''}</p>
        </div>
      )}
    </div>
  );
}

export default function CefrSpeaking() {
  const full = loadFullCefr();
  const [set, setSet] = useState<CefrSpeakingSet>(() => CEFR_SPEAKING.find((s) => s.id === full?.setId) ?? CEFR_SPEAKING[0]!);
  const [stage, setStage] = useState<Stage>('p1');
  const [q, setQ] = useState(0);
  const [prep, setPrep] = useState<number | null>(null);
  const [covers, setCovers] = useState<number[]>([]);
  useEffect(() => { if (prep === null || prep <= 0) return; const t = setTimeout(() => setPrep((x) => (x === null ? x : x - 1)), 1000); return () => clearTimeout(t); }, [prep]);
  const reset = (s: CefrSpeakingSet) => { setSet(s); setStage('p1'); setQ(0); setPrep(null); setCovers([]); };
  const finish = (cs: number[]) => {
    const avg = cs.length ? Math.round(cs.reduce((a, b) => a + b, 0) / cs.length) : 0;
    saveResult({ kind: 'practice', title: L('CEFR gapirish ({0}-to‘plam)', [set.id]), correct: avg, total: 100 });
    markFullCefr({ speakingDone: true, speakingPct: avg });
    setStage('end');
  };
  const next = () => {
    if (stage === 'p1') { if (q + 1 < set.part1.length) setQ(q + 1); else { setStage('p2'); setQ(0); setPrep(PREP); } }
    else if (stage === 'p2') { setStage('p3'); setQ(0); }
    else if (stage === 'p3') { if (q + 1 < set.part3.length) setQ(q + 1); else finish(covers); }
  };
  const record = (r: { words: number; cover: number | null }) => setCovers((c) => [...c, r.cover ?? Math.min(100, Math.round((r.words / 40) * 100))]);
  const stageNo = stage === 'p1' ? 1 : stage === 'p2' ? 2 : 3;
  return (
    <div>
      <div className="card">
        <h2 style={{ margin: 0 }}>{L('CEFR gapirish')}</h2>
        <p className="evidence">{L('3 turdagi topshiriq: qisqa savollar, tayyorgarlikdan keyin uzun javob va muhokama. Imtihonda jami 15 daqiqa. Tekshiruv qoidaviy: hajm va ko‘rsatilgan fikrlar.')}</p>
        <div className="lvl-tabs" role="tablist" aria-label={L('To‘plam')}>
          {CEFR_SPEAKING.map((s) => <button key={s.id} role="tab" aria-selected={set.id === s.id} className={set.id === s.id ? 'on' : ''} onClick={() => reset(s)}>{s.id}</button>)}
        </div>
        <p className="evidence">{set.topic}</p>
      </div>
      {stage !== 'end' ? (
        <section className="card" key={`${stage}-${q}-${set.id}`}>
          <span className="pill">{L('Part {0}', [stageNo])}</span>
          {stage === 'p1' && <><p className="evidence">{L('Savol {0} / {1}', [q + 1, set.part1.length])}</p><Answer prompt={set.part1[q]!} maxMs={45_000} minWords={12} onResult={record} /></>}
          {stage === 'p2' && (
            <>
              {prep !== null && prep > 0
                ? <><p className="evidence">{L('Tayyorgarlik: {0} soniya', [prep])}</p><p style={{ fontWeight: 600 }}>{set.part2.title}</p><ul className="evidence">{set.part2.cues.map((c) => <li key={c.label}>{c.label}</li>)}</ul><button className="btn" onClick={() => setPrep(0)}>{L('Tayyorman')}</button></>
                : <Answer prompt={set.part2.title} maxMs={130_000} minWords={60} cues={set.part2.cues} onResult={record} />}
            </>
          )}
          {stage === 'p3' && <><p className="evidence">{L('Savol {0} / {1}', [q + 1, set.part3.length])}</p><Answer prompt={set.part3[q]!} maxMs={90_000} minWords={40} onResult={record} /></>}
          <button className="btn next-step" onClick={next}>{stage === 'p3' && q + 1 >= set.part3.length ? L('Yakunlash') : L('Keyingisi')} →</button>
        </section>
      ) : (
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Mashq tugadi')}</h3>
          <p>{L('Umumiy qamrov: {0}%', [covers.length ? Math.round(covers.reduce((a, b) => a + b, 0) / covers.length) : 0])}</p>
          <p className="evidence">{L('Bu rasmiy ball emas: faqat javoblar hajmi va ko‘rsatilgan fikrlar qamrovi hisoblanadi.')}</p>
          <div className="row"><button className="btn" onClick={() => reset(set)}>{L('Qayta bajarish')}</button><a className="btn primary" href="#/mocks/full-cefr">{L('To‘liq imtihonga qaytish')}</a></div>
        </section>
      )}
    </div>
  );
}
