import { CheckCircle2, RotateCcw, Volume2, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Item } from '../content/lessons/types';
import { checkItem, correctAnswerText, optionOrder, type ItemAnswer } from '../lib/lessons';
import { say, stopSpeaking } from '../lib/speech';
import { clipKnown, hasClip } from '../lib/clips';
import { L } from '../i18n';
import { localPrompt, useGeDict } from '../lang/courseDict';

/** Savolning to'g'ri javob(lar)i matni: ishora tarjimasi javobni oshkor qilsa, ishora ko'rsatilmaydi. */
function itemAnswers(item: Item): string[] {
  if (item.kind === 'gap') return item.accept;
  if (item.kind === 'choice') return [item.options[item.answer] ?? ''];
  if (item.kind === 'multi') return item.answers.map((i) => item.options[i] ?? '');
  return [];
}

/** Renders one deterministic exercise item (choice / gap / order) with optional reveal of the answer. Shared by lessons and mistake review. */
export function ItemView({ item, value, onChange, revealed, quiet = false }: { item: Item; value: ItemAnswer; onChange: (v: ItemAnswer) => void; revealed: boolean; /** o'yin rejimi: izoh pastki panelda ko'rsatiladi */ quiet?: boolean }) {
  useGeDict(); // ishora tarjimalari (ingliz kursi lug'ati) yuklanganda qayta chiziladi
  const ok = revealed && checkItem(item, value);
  const listen = item.kind === 'choice' || item.kind === 'gap' ? item.listen : undefined;
  return (
    <div className="q">
      {listen && <ListenClip key={listen} text={listen} revealed={revealed} />}
      <p><b>{item.kind === 'order' ? L('So‘zlardan to‘g‘ri gap tuzing:') : localPrompt(item.prompt, itemAnswers(item))}</b></p>
      {item.kind === 'choice' && (
        <div className="stack">
          {optionOrder(item).map((i) => { const o = item.options[i]!; return (
            <button key={o} type="button" className={`opt ${revealed ? (i === item.answer ? 'right' : i === value ? 'bad' : '') : value === i ? 'sel' : ''}`} disabled={revealed} onClick={() => onChange(i)}>{o}</button>
          ); })}
        </div>
      )}
      {item.kind === 'multi' && (() => {
        const sel = Array.isArray(value) ? (value as number[]) : [];
        const toggle = (i: number) => { if (revealed) return; const n = sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i].sort((a, b) => a - b); onChange(n.length ? n : undefined); };
        return (
          <div className="stack" role="group" aria-label={L('Bir nechta to‘g‘ri javob bor')}>
            <small className="muted">{L('Bir nechta to‘g‘ri javob bor')}</small>
            {optionOrder(item).map((i) => {
              const o = item.options[i]!;
              const right = item.answers.includes(i), on = sel.includes(i);
              return <button key={o} type="button" role="checkbox" aria-checked={on} className={`opt multi ${revealed ? (right ? 'right' : on ? 'bad' : '') : on ? 'sel' : ''}`} disabled={revealed} onClick={() => toggle(i)}><span className="mbox" aria-hidden="true">{on ? '✓' : ''}</span>{o}</button>;
            })}
          </div>
        );
      })()}
      {item.kind === 'gap' && <GapInput value={typeof value === 'string' ? value : ''} revealed={revealed} onChange={onChange} />}
      {item.kind === 'order' && <OrderInput key={item.answer} item={item} value={(Array.isArray(value) ? value : []) as string[]} onChange={onChange} disabled={revealed} />}
      {revealed && !quiet && (
        <p style={{ marginTop: 8 }}>
          {ok ? <span className="ok"><CheckCircle2 size={16} />  {L('To‘g‘ri.')} </span> : <span className="bad"><XCircle size={16} />  {L('Noto‘g‘ri. To‘g‘ri javob: «')}{correctAnswerText(item)}». </span>}
          <span className="muted">{item.explainUz}</span>
        </p>
      )}
    </div>
  );
}

/** Bo'sh joyni to'ldirish: savol chiqishi bilan klaviatura o'zi ochiladi (telefonda «klaviatura chiqmayapti» shikoyati), avtotuzatish va bosh harf o'chiq. */
export function GapInput({ value, revealed, onChange }: { value: string; revealed: boolean; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!revealed) { try { ref.current?.focus({ preventScroll: true }); } catch { /* fokus bo'lmasa — o'quvchi maydonni bosadi */ } } }, [revealed]);
  return <input ref={ref} type="text" className="gap-input" inputMode="text" enterKeyHint="done" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={revealed} value={value} placeholder={L('Javobni yozing')} aria-label={L('Javobni yozing')} onChange={(e) => onChange(e.target.value)} />;
}

export function OrderInput({ item, value, onChange, disabled }: { item: Extract<Item, { kind: 'order' }>; value: string[]; onChange: (v: string[]) => void; disabled: boolean }) {
  const pool = item.words.map((w, i) => ({ w, i }));
  const [picked, setPicked] = useState<number[]>([]);
  // Javob tashqaridan tozalansa (keyingi savol, qayta urinish) — tanlangan so'zlar ham tozalanadi, eski tanlov qolib ketmaydi
  useEffect(() => { if (!value.length && picked.length) setPicked([]); }, [value.length, picked.length]);
  const add = (i: number) => { if (disabled || picked.includes(i)) return; const n = [...picked, i]; setPicked(n); onChange(n.map((k) => item.words[k]!)); };
  const undo = () => { if (disabled) return; const n = picked.slice(0, -1); setPicked(n); onChange(n.map((k) => item.words[k]!)); };
  return (
    <div>
      <div className="card" style={{ minHeight: 48, padding: 10, margin: '6px 0' }}>{value.length ? value.join(' ') : <span className="muted">{L('So‘zlarni tartib bilan bosing')}</span>}</div>
      <div className="row">
        {pool.map(({ w, i }) => <button key={i} type="button" className="chipbtn" disabled={disabled || picked.includes(i)} style={picked.includes(i) ? { opacity: 0.35 } : undefined} onClick={() => add(i)}>{w}</button>)}
        <button type="button" className="btn sm" disabled={disabled || !picked.length} onClick={undo}><RotateCcw size={14} />  {L('Orqaga')}</button>
      </div>
    </div>
  );
}


/** Listening savoli: ElevenLabs audiosi ikki martagacha eshitiladi (imtihonda bir marta — o'rganishda ikki marta), matn javobdan keyin ochiladi.
 *  Audio fayli hali tayyor bo'lmasa — brauzer ovozi ishlatilmaydi, matn darhol ko'rsatiladi. */
function ListenClip({ text, revealed }: { text: string; revealed: boolean }) {
  const [plays, setPlays] = useState(0);
  const [ready, setReady] = useState<boolean | null>(clipKnown(text) ?? true); // manifest kelmagan bo'lsa ham tugma darhol ko'rinadi
  useEffect(() => { let on = true; void hasClip(text).then((ok) => { if (on) setReady(ok); }); return () => { on = false; }; }, [text]);
  const play = () => { stopSpeaking(); setPlays((n) => n + 1); void say(text, { cancelled: false }); };
  return (
    <div className="listen-clip">
      {ready && <button type="button" className="btn listen-btn" disabled={plays >= 2 && !revealed} onClick={play}><Volume2 size={18} />  {plays === 0 ? L('Eshitish') : plays >= 2 && !revealed ? L('2 marta eshitildi') : L('Yana eshitish')}</button>}
      {(revealed || ready === false) && <p className="muted listen-script">«{text}»</p>}
    </div>
  );
}
