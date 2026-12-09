import { CheckCircle2, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { focusField } from '../lib/keyboard';
import type { WritingTask } from '../content/lessons/types';
import { checkWriting, wordCount, type WritingCheck } from '../lib/lessons';
import { logErrors } from '../lib/adaptive/store';
import { addMistake } from '../lib/mistakes';
import type { TaxonomyId } from '../lib/adaptive/taxonomy';
import { AiFeedback } from './AiFeedback';
import { getProfile } from '../lib/store';
import { L } from '../i18n';
import { T, useGeDict } from '../lang/courseDict';

// grammarCheck rule id → error type (only where the mapping is clear)
const ISSUE_TAX: Record<string, TaxonomyId> = { '3sg': 'G.sva', dont3: 'G.sva', 'didnt-past': 'G.tense', 'more-adj': 'G.comparison', peoples: 'G.plural', informations: 'G.plural', 'am-study': 'G.tense', 'years-old': 'V.word_choice', 'listen-music': 'G.preposition', 'depend-of': 'G.preposition', 'married-with': 'G.preposition' };

/** Writing step: rule-based checks only (length, required structures, forbidden patterns, known learner errors). Not an AI or band score. */
/** onDone: topshiriq talablari bajarilganda (keyingi qadam shundan keyin ochiladi). */
export function LessonWrite({ task, onDone, onFail, autoFocus = false }: { task: WritingTask; onDone?: () => void; /** talab bajarilmagan har bir urinishda (dars sahifasi shu bo'yicha «baribir davom etish» yo'lini ochadi) */ onFail?: () => void; /** dars yozish bosqichida: ekran ochilishi bilan klaviatura. Sahifada bir nechta topshiriq bo'lsa — o'chiq (fokus oxirgisiga ketmasin) */ autoFocus?: boolean }) {
  useGeDict();
  const [text, setText] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (autoFocus) focusField(area.current); }, [autoFocus]); // yozish bosqichi ochilishi bilan klaviatura
  const [res, setRes] = useState<WritingCheck | null>(null);
  const run = () => {
    const r = checkWriting(task, text);
    setRes(r);
    if (r.passed) onDone?.(); else onFail?.();
    logErrors(r.issues.map((i) => ISSUE_TAX[i.id]).filter((x): x is TaxonomyId => !!x));
    for (const i of r.issues) { try { addMistake('writing', { kind: 'fix', wrong: i.wrong, right: i.right, whyUz: i.ruleUz }, ISSUE_TAX[i.id] ? [ISSUE_TAX[i.id]!] : []); } catch { /* not a usable pair */ } }
  };
  return (
    <div>
      <p style={{ whiteSpace: 'pre-line' }}><b>{L('Topshiriq:')}</b> {T(task.promptUz)}</p>
      <textarea ref={area} className="answer" rows={5} enterKeyHint="enter" autoCapitalize="sentences" autoCorrect="off" spellCheck={false} style={{ width: '100%' }} value={text} placeholder={L('Inglizcha yozing…')} onChange={(e) => { setText(e.target.value); setRes(null); }} />
      <p className="muted" style={{ fontSize: 13 }}>{wordCount(text)}  {L('so‘z · talab:')} {task.maxWords ? `${task.minWords}–${task.maxWords}` : `kamida ${task.minWords}`}</p>
      <button type="button" className="btn primary" disabled={!text.trim()} onClick={run}>{L('Tekshirish')}</button>
      {res && (
        <div style={{ marginTop: 12 }}>
          <ul>
            <li>{res.enoughWords && !res.tooLong ? <CheckCircle2 size={14} className="ok" /> : <XCircle size={14} className="bad" />}  {L('Hajm:')} {res.words}  {L('so‘z')}{res.tooLong ? L(' (ko‘pi bilan {0})', [task.maxWords]) : ''}</li>
            {res.reqs.map((r) => <li key={T(r.labelUz)}>{r.ok ? <CheckCircle2 size={14} className="ok" /> : <XCircle size={14} className="bad" />} {T(r.labelUz)}</li>)}
            {res.forbidden.map((f) => <li key={f} className="bad"><XCircle size={14} /> {f}</li>)}
            {res.issues.map((i) => <li key={i.id + i.wrong}><XCircle size={14} className="bad" /> «{i.wrong}» → «{i.right}»: <span className="muted">{i.ruleUz}</span></li>)}
          </ul>
          <p className={res.passed ? 'ok' : 'bad'}>{res.passed ? L('Topshiriq talablari bajarildi.') : L('Yuqoridagilarni tuzatib, qayta tekshiring.')}</p>
          {task.model && <p><b>{L('Namuna javob:')}</b> <span className="muted">{task.model}</span></p>}
          <p className="muted" style={{ fontSize: 13 }}>{L('Qoidaviy tekshiruv: asosiy xatolarni topadi.')}</p>
          <AiFeedback target={T(task.promptUz)} text={text} level={getProfile().level} />
        </div>
      )}
    </div>
  );
}
