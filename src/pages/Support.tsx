// Adminga yozish: sayt ichidagi chat ↔ adminning Telegrami. O'quvchi matn, rasm yoki fayl yuboradi; admin Telegramda javob beradi.
import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, Paperclip, Send, X } from 'lucide-react';
import { getAccount } from '../lib/account';
import { openTelegramChat } from '../lib/telegram';
import { L } from '../i18n';
import '../support.css';

interface Msg { id: number; dir: 'in' | 'out'; kind: 'text' | 'photo' | 'file'; text: string; fileName: string | null; hasFile: boolean; at: number }
interface Cfg { telegram: string | null; bot: boolean; unread: number }
const FILE_MAX = 3 * 1024 * 1024;
const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,application/pdf,.doc,.docx,.xls,.xlsx,.txt';

const hdr = (): Record<string, string> => ({ 'x-token': getAccount()?.token ?? '' });
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api/support/${path}`, { ...init, headers: { ...hdr(), ...(init?.headers ?? {}) } });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? L('Xatolik yuz berdi'));
  return j;
}
const toB64 = (f: File): Promise<string> => new Promise((ok, no) => { const rd = new FileReader(); rd.onload = () => ok(String(rd.result).split(',')[1] ?? ''); rd.onerror = () => no(rd.error); rd.readAsDataURL(f); });

/** Rasm/fayl tokenli so'rov bilan olinadi (oddiy <img src> sarlavha yubora olmaydi). */
function Attachment({ m }: { m: Msg }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!m.hasFile) return;
    let dead = false; let u = '';
    fetch(`/api/support/file/${m.id}`, { headers: hdr() }).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b && !dead) { u = URL.createObjectURL(b); setUrl(u); } }).catch(() => undefined);
    return () => { dead = true; if (u) URL.revokeObjectURL(u); };
  }, [m.id, m.hasFile]);
  if (!m.hasFile) return <small className="muted">{m.kind === 'photo' ? L('Rasm') : L('Fayl')}</small>;
  if (!url) return <small className="muted">…</small>;
  return m.kind === 'photo'
    ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={m.fileName ?? L('Rasm')} style={{ maxWidth: '100%', maxHeight: 260, borderRadius: 10, display: 'block' }} /></a>
    : <a className="btn" href={url} download={m.fileName ?? 'fayl'}><Paperclip size={14} aria-hidden="true" /> {m.fileName ?? L('Fayl')}</a>;
}

export default function Support({ embedded = false, onSeen }: { embedded?: boolean; onSeen?: () => void } = {}) {
  const acc = getAccount();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const last = useRef(0);

  const load = useCallback(async () => {
    try {
      const r = await api<{ messages: Msg[] }>(`messages?after=${last.current}`);
      if (r.messages.length) { last.current = r.messages[r.messages.length - 1]!.id; setMsgs((x) => [...x, ...r.messages.filter((m) => !x.some((y) => y.id === m.id))]); }
    } catch { /* tarmoq: keyingi urinishda */ }
  }, []);
  useEffect(() => {
    if (!acc) return;
    void api<Cfg>('config').then(setCfg).catch(() => undefined);
    void load().then(() => onSeen?.());
    const t = setInterval(() => { if (!document.hidden) void load(); }, 6000);
    return () => clearInterval(t);
  }, [acc?.token, load]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  const pick = (f: File | undefined) => {
    setErr('');
    if (!f) return;
    if (f.size > FILE_MAX) { setErr(L('Fayl juda katta (3 MB gacha)')); return; }
    setFile(f);
  };
  const send = async () => {
    if (busy || (!text.trim() && !file)) return;
    setBusy(true); setErr('');
    try {
      const body: Record<string, unknown> = { text: text.trim() };
      if (file) body.file = { name: file.name, type: file.type, data: await toB64(file) };
      const r = await api<{ message: Msg }>('send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      last.current = Math.max(last.current, r.message.id);
      setMsgs((x) => [...x, r.message]); setText(''); setFile(null);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const tgLink = cfg?.telegram ? <button type="button" className="btn" onClick={() => openTelegramChat(cfg.telegram!)}><Send size={16} aria-hidden="true" /> {L('Telegramda yozish')}</button> : null;

  if (!acc) return (
    <div className="card" style={{ maxWidth: 640, margin: '0 auto' }}>
      <h2><MessageCircle size={20} aria-hidden="true" /> {L('Adminga yozish')}</h2>
      <p className="muted">{L('Savolingiz yoki to‘lov bo‘yicha muammo bo‘lsa, adminga yozing. Yozish uchun avval kiring.')}</p>
      <a className="btn primary" href={`#/login?next=${encodeURIComponent('#/support')}`}>{L('Kirish')}</a>
    </div>
  );

  return (
    <div className={embedded ? 'support-chat sup-embedded' : 'card support-chat'} style={embedded ? { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } : { maxWidth: 720, margin: '0 auto' }}>
      {!embedded && <h2 style={{ margin: 0 }}><MessageCircle size={20} aria-hidden="true" /> {L('Adminga yozish')}</h2>}
      <p className={embedded ? 'sup-note' : 'muted'} style={embedded ? undefined : { margin: '4px 0 10px' }}>{L('Savol, to‘lov yoki tushunmagan joyingiz bo‘yicha yozing. Rasm yoki fayl ham yuborishingiz mumkin. Admin javobi shu yerda ko‘rinadi.')}</p>
      {tgLink && <p style={{ margin: '0 0 10px' }}>{tgLink}</p>}
      {cfg && !cfg.bot && <p className="muted" role="status">{L('Chat hozir ishlamayapti.')} {cfg.telegram ? L('Telegram orqali yozing.') : ''}</p>}
      <div role="log" aria-live="polite" className="sup-log" style={embedded ? undefined : { minHeight: 220, maxHeight: '52vh' }}>
        {msgs.length === 0 && <p className="sup-empty">{L('Hali xabar yo‘q. Birinchi bo‘lib yozing.')}</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`sup-row${m.dir === 'in' ? ' me' : ''}`}>
            <div className={`sup-b ${m.dir === 'in' ? 'out' : 'in'}`}>
              {m.dir === 'out' && <b style={{ display: 'block', fontSize: 12.5 }}>{L('Admin')}</b>}
              {m.kind !== 'text' && <Attachment m={m} />}
              {m.text}
              <small>{new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {file && <p className="sup-file"><span className="pill"><Paperclip size={13} aria-hidden="true" /> {file.name}</span><button type="button" className="icon-btn sm" aria-label={L('Olib tashlash')} onClick={() => setFile(null)}><X size={14} /></button></p>}
      {err && <p role="alert" className="sup-err">{err}</p>}
      <div className="sup-composer">
        <label className="sup-icon" title={L('Rasm yoki fayl biriktirish')} style={{ cursor: 'pointer' }}>
          <Paperclip size={18} aria-hidden="true" /><span className="sr-only">{L('Rasm yoki fayl biriktirish')}</span>
          <input type="file" accept={ACCEPT} hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <textarea value={text} maxLength={2000} rows={1} placeholder={L('Xabaringiz…')} aria-label={L('Xabaringiz…')}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); void send(); } }} />
        <button type="button" className="sup-icon send" disabled={busy || (!text.trim() && !file)} aria-label={L('Yuborish')} onClick={() => void send()}><Send size={18} aria-hidden="true" /></button>
      </div>
    </div>
  );
}
