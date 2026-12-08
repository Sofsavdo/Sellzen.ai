import { Delete, Keyboard as KbIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { focusField } from '../../lib/keyboard';
import { L } from '../../i18n';

/** Rus klaviaturasi (ЙЦУКЕН) qatorlari: telefonda rus klaviaturasi o'rnatilmagan bo'lsa ham yozish mumkin. */
export const CYR_ROWS = ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбюё'].map((r) => [...r]);

/** Kirill yozuvida javob: ekrandagi klaviatura (asosiy) yoki telefon klaviaturasi (tugma bilan almashtiriladi). Bosh harf shart emas: tekshiruvda katta-kichik harf farqi yo'q. */
export function CyrInput({ value, onChange, disabled, onEnter }: { value: string; onChange: (v: string) => void; disabled?: boolean; onEnter?: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [own, setOwn] = useState(false); // telefonning o'z klaviaturasi
  const add = (ch: string) => {
    const el = ref.current; const a = el?.selectionStart ?? value.length; const b = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, a) + ch + value.slice(b));
    requestAnimationFrame(() => { el?.setSelectionRange(a + ch.length, a + ch.length); });
  };
  const back = () => { const el = ref.current; const a = el?.selectionStart ?? value.length; const b = el?.selectionEnd ?? value.length; if (a !== b) onChange(value.slice(0, a) + value.slice(b)); else if (a > 0) { onChange(value.slice(0, a - 1) + value.slice(a)); requestAnimationFrame(() => el?.setSelectionRange(a - 1, a - 1)); } };
  return (
    <div className="latin-in cyr-in">
      <input ref={ref} className="latin-field" type="text" lang="ru" value={value} disabled={disabled} inputMode={own ? 'text' : 'none'} autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off" aria-label={L('Javobingizni yozing')}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && value.trim() && onEnter) onEnter(); }} />
      {!own && (
        <div className="jamo-keys" role="group" aria-label={L('Rus harflari')}>
          {CYR_ROWS.map((row, i) => (
            <div className="jamo-row" key={i}>
              {row.map((k) => <button key={k} type="button" className="jamo-key cyr-key" disabled={disabled} onClick={() => add(k)} lang="ru">{k}</button>)}
              {i === CYR_ROWS.length - 1 && <button type="button" className="jamo-key wide cyr-key" disabled={disabled || !value} onClick={back} aria-label={L('O‘chirish')}><Delete size={18} aria-hidden="true" /></button>}
            </div>
          ))}
          <div className="jamo-row"><button type="button" className="jamo-key wide cyr-space" disabled={disabled} onClick={() => add(' ')} aria-label={L('Bo‘sh joy')}>␣</button></div>
        </div>
      )}
      <button type="button" className="link-btn cyr-toggle" onClick={() => { const el = ref.current; setOwn(!own); if (el) { el.inputMode = own ? 'none' : 'text'; if (!own) { el.blur(); el.focus({ preventScroll: true }); } } /* bosish ichida, inputMode yangilangach: telefon klaviaturasi darhol ochiladi */ }}><KbIcon size={16} aria-hidden="true" /> {own ? L('Ekrandagi rus klaviaturasi') : L('Telefon klaviaturasi')}</button>
    </div>
  );
}
