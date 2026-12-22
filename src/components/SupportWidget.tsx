// Suzuvchi yordamchi: dumaloq tugma → chat oynasi. «AI yordamchi» umumiy savollarga javob beradi, «Admin» — adminga yozish (alohida suhbat).
import { Suspense, useEffect, useRef, useState } from 'react';
import { Bot, MessageCircle, Send, X } from 'lucide-react';
import { SupportAvatar } from './SupportAvatar';
import { getAccount } from '../lib/account';
import { L } from '../i18n';
import '../support.css';
import { lazyPage } from '../lib/lazyPage';

const AdminChat = lazyPage(() => import('../pages/Support'));
interface AiMsg { role: 'user' | 'ai'; text: string; needAdmin?: boolean }
const KEY = 'sellzen.help.v1';
// Diqqat talab qiladigan sahifalarda (imtihon, duel, bossfight, test) tugma chiqmaydi
const HIDE = /^#\/(exam|mocks)\/([\w-]+\/[\w-]+|writing|speaking|full|cefr|sat)|^#\/(mock|placement|skillcheck|duel|boss|login|support|admin|studio|coach|welcome)(\/|\?|$)|^#\/(ielts|cefr|sat)\/(mock|test|exam)|^#\/test|^#\/learn\/[\w-]+|^#\/til\/[a-z]{2}\/[\w.-]+|^#\/games\/|^#\/shadow\/|^#\/challenge/;

/** Eski saqlangan javoblardagi ```json o'rami va [[ADMIN]] belgisini tozalaydi. */
const clean = (t: string): string => {
  let s = t.trim().replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '');
  const m = s.match(/^\{[\s\S]*"reply"\s*:\s*"([\s\S]*?)"\s*,\s*"needAdmin"/);
  if (m) s = m[1]!.replace(/\\n/g, '\n').replace(/\\"/g, '"');
  return s.replace(/\[\[ADMIN\]\]/gi, '').trim();
};
const load = (): AiMsg[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as AiMsg[]; return Array.isArray(v) ? v.slice(-20).map((m) => ({ ...m, text: clean(m.text) })) : []; } catch { return []; } };
const save = (m: AiMsg[]) => { try { localStorage.setItem(KEY, JSON.stringify(m.slice(-20))); } catch { /* ixtiyoriy */ } };

export function SupportWidget({ hash }: { hash: string }) {
  const [open, setOpen] = useState(false);
  const [tuck, setTuck] = useState(false);
  const [tab, setTab] = useState<'ai' | 'admin'>('ai');
  const [msgs, setMsgs] = useState<AiMsg[]>(load);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [unread, setUnread] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const acc = getAccount();

  useEffect(() => {
    if (!acc) return;
    const poll = () => { if (document.hidden || (open && tab === 'admin')) return; fetch('/api/support/unread', { headers: { 'x-token': acc.token } }).then((r) => (r.ok ? r.json() : null)).then((j: { unread?: number } | null) => { if (j) setUnread(j.unread ?? 0); }).catch(() => undefined); };
    poll(); const t = setInterval(poll, 30000); return () => clearInterval(t);
  }, [acc?.token, open, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length, busy, open, tab]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open]);

  // Sahifani pastga aylantirganda tugma chetga yashirinadi — kontent va tugmalarni to'smaydi; to'xtasa yoki tepaga aylantirilsa qaytadi
  useEffect(() => {
    let last = window.scrollY, t: ReturnType<typeof setTimeout> | undefined;
    const on = () => { const y = window.scrollY; if (y > last + 6) { setTuck(true); clearTimeout(t); t = setTimeout(() => setTuck(false), 1400); } else if (y < last - 6) { clearTimeout(t); setTuck(false); } last = y; };
    window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); clearTimeout(t); };
  }, []);

  if (!acc || HIDE.test(hash)) return null;

  const ask = async (q0?: string) => {
    const q = (q0 ?? text).trim();
    if (!q || busy) return;
    const next = [...msgs, { role: 'user' as const, text: q }];
    setMsgs(next); setText(''); setBusy(true); setErr('');
    // Jurnal (2026-12-15..21): AI band bo'lganda server 11–36 soniyadan keyin 503 qaytargan, savol esa yo'qolardi.
    // 15 soniyada to'xtatamiz, savolni maydonga qaytaramiz (qayta yuborish bir bosish) va adminga yozishni taklif qilamiz.
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15_000);
    try {
      const r = await fetch('/api/support/ask', { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', 'x-token': acc.token, 'x-lang': document.documentElement.lang || '' }, body: JSON.stringify({ text: q, history: msgs.slice(-6).map(({ role, text: t }) => ({ role, text: t })) }) });
      const j = (await r.json().catch(() => ({}))) as { reply?: string; needAdmin?: boolean; error?: string };
      if (!r.ok || !j.reply) throw new Error(r.status >= 500 ? L('Yordamchi hozir band. Savolingizni qayta yuboring yoki adminga yozing.') : (j.error ?? L('Xatolik yuz berdi')));
      const out = [...next, { role: 'ai' as const, text: clean(j.reply), needAdmin: j.needAdmin }]; setMsgs(out); save(out);
    } catch (e) {
      setMsgs(msgs); setText(q);
      setErr((e as Error).name === 'AbortError' ? L('Yordamchi hozir band. Savolingizni qayta yuboring yoki adminga yozing.') : (e as Error).message);
    }
    finally { clearTimeout(timer); setBusy(false); }
  };
  const chips = [L('Tariflar qanday?'), L('Qanday to‘layman?'), L('Qaysi tillarni o‘rgatasiz?'), L('Darslar qanday ishlaydi?')];

  return (
    <>
      {!open && (
        <button type="button" className={`support-fab${tuck ? ' tuck' : ''}`} aria-label={L('Yordamchi')} onClick={() => setOpen(true)}>
          <SupportAvatar size={58} /><span className="support-online" aria-hidden="true" />
          {unread > 0 && <span className="support-badge" aria-label={`${unread}`}>{unread > 9 ? '9+' : unread}</span>}
        </button>
      )}
      {open && (
        <section className="support-win" role="dialog" aria-label={L('Yordamchi')}>
          <header className="support-head">
            <SupportAvatar size={40} />
            <div className="who"><b>{L('Sellzen yordam')}</b><small><i aria-hidden="true" />{L('Odatda tez javob beradi')}</small></div>
            <button type="button" className="x" aria-label={L('Yopish')} onClick={() => setOpen(false)}><X size={18} /></button>
          </header>
          <div className="support-seg" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'ai'} className={tab === 'ai' ? 'on' : ''} onClick={() => setTab('ai')}><Bot size={15} aria-hidden="true" /> {L('AI yordamchi')}</button>
            <button type="button" role="tab" aria-selected={tab === 'admin'} className={tab === 'admin' ? 'on' : ''} onClick={() => setTab('admin')}><MessageCircle size={15} aria-hidden="true" /> {L('Admin')}{unread > 0 && tab !== 'admin' && <span className="dot">{unread}</span>}</button>
          </div>
          <div className="support-main">
            {tab === 'admin' ? <Suspense fallback={<p className="sup-note">…</p>}><AdminChat embedded onSeen={() => setUnread(0)} /></Suspense> : (
              <>
                <div role="log" aria-live="polite" className="sup-log">
                  <div className="sup-row"><span className="av"><SupportAvatar size={28} /></span><div className="sup-b in">{L('Salom! Sellzen yoki til o‘rganish bo‘yicha savol bering.')}</div></div>
                  {msgs.length === 0 && <div className="sup-chips">{chips.map((c) => <button key={c} type="button" disabled={busy} onClick={() => void ask(c)}>{c}</button>)}</div>}
                  {msgs.map((m, i) => m.role === 'user'
                    ? <div key={i} className="sup-row me"><div className="sup-b out">{m.text}</div></div>
                    : <div key={i} className="sup-row"><span className="av"><SupportAvatar size={28} /></span><div className="sup-b in">{m.text}{m.needAdmin && <><br /><button type="button" className="sup-act" onClick={() => setTab('admin')}><MessageCircle size={14} aria-hidden="true" /> {L('Adminga yozish')}</button></>}</div></div>)}
                  {busy && <div className="sup-row"><span className="av"><SupportAvatar size={28} /></span><div className="sup-b in"><span className="sup-typing" aria-label="…"><i /><i /><i /></span></div></div>}
                  <div ref={end} />
                </div>
                {err && <p role="alert" className="sup-err">{err} <button type="button" className="sup-act" style={{ marginTop: 6 }} onClick={() => setTab('admin')}><MessageCircle size={14} aria-hidden="true" /> {L('Adminni chaqirish')}</button></p>}
                <div className="sup-composer">
                  <textarea value={text} rows={1} maxLength={500} placeholder={L('Savolingiz…')} aria-label={L('Savolingiz…')}
                    onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); void ask(); } }} />
                  <button type="button" className="sup-icon send" disabled={busy || !text.trim()} aria-label={L('Yuborish')} onClick={() => void ask()}><Send size={18} aria-hidden="true" /></button>
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
}
