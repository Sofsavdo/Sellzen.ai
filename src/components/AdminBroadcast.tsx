// Admin → Limitlar: Telegram bot e'loni. Faqat Telegram'ga ulangan va eslatma yoqilgan (/stop demagan) o'quvchilarga; 12 soatda bittadan.
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { L } from '../i18n';

interface Info { recent: { id: number; at: number; text: string; audience: string; total: number; sent: number; failed: number; status: string }[]; enabled: boolean; counts: Record<string, number> }
const hdr = () => ({ 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' });
const input = { padding: 8, borderRadius: 10, border: '1.5px solid var(--line)', minWidth: 0 } as const;
const time = (ms: number): string => new Date(ms).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function BroadcastPanel() {
  const [info, setInfo] = useState<Info | null>(null);
  const [f, setF] = useState({ text: '', route: 'pricing', audience: 'all' });
  const [count, setCount] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const load = async () => { try { const r = await fetch('/api/admin/broadcast', { headers: hdr() }); if (r.ok) setInfo((await r.json()) as Info); } catch { /* */ } };
  useEffect(() => { void load(); }, []);
  if (!info?.enabled) return null;
  const call = async (confirm: boolean) => {
    setMsg('');
    const r = await fetch('/api/admin/broadcast', { method: 'POST', headers: hdr(), body: JSON.stringify({ ...f, confirm }) });
    const j = (await r.json().catch(() => ({}))) as { count?: number; started?: boolean; error?: string };
    if (!r.ok) { setMsg(j.error ?? L('Xato {0}', [r.status])); return; }
    if (!confirm) { setCount(j.count ?? 0); return; }
    setCount(null); setMsg(L('Yuborildi: {0}', [j.count ?? 0])); setF({ ...f, text: '' }); void load();
  };
  return (
    <section className="card" style={{ marginTop: 14 }}>
      <h3 style={{ marginTop: 0 }}>{L('Bot e‘loni')}</h3>
      <p className="muted" style={{ fontSize: 13 }}>{L('Faqat eslatmalarni o‘chirmagan, Telegram’ga ulangan o‘quvchilarga. 9:00–22:00 (Toshkent), 12 soatda bittadan.')}</p>
      <textarea style={{ ...input, width: '100%', minHeight: 90 }} maxLength={600} value={f.text} onChange={(e) => { setF({ ...f, text: e.target.value }); setCount(null); }} placeholder={L('E‘lon matni')} />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end', marginTop: 8 }}>
        <label>{L('Kimlarga')}<br />
          <select style={input} value={f.audience} onChange={(e) => { setF({ ...f, audience: e.target.value }); setCount(null); }}>
            <option value="all">{L('Hammasiga')} ({info.counts.all})</option>
            <option value="free">{L('Obunasizlarga')} ({info.counts.free})</option>
            <option value="inactive">{L('7 kun kirmaganlarga')} ({info.counts.inactive})</option>
          </select>
        </label>
        <label>{L('Tugma')}<br />
          <select style={input} value={f.route} onChange={(e) => setF({ ...f, route: e.target.value })}>
            <option value="pricing">{L('Obuna turlari')}</option>
            <option value="learn">{L('Darsni boshlash')}</option>
            <option value="coach">{L('Gaplashish')}</option>
            <option value="placement">{L('Daraja testi')}</option>
            <option value="ilova">{L('Ilovani o‘rnatish')}</option>
            <option value="none">{L('Tugmasiz')}</option>
          </select>
        </label>
        {count === null
          ? <button className="btn" disabled={f.text.trim().length < 5} onClick={() => void call(false)}>{L('Hisoblash')}</button>
          : <button className="btn primary" onClick={() => void call(true)}>{L('Yuborish')}: {count}</button>}
      </div>
      {msg && <p className="notice" role="status">{msg}</p>}
      {!!info.recent.length && (
        <div className="table-scroll"><table className="data wrap">
          <thead><tr><th>{L('Vaqt')}</th><th>{L('Kimlarga')}</th><th>{L('Yuborildi: {0}', [''])}</th></tr></thead>
          <tbody>{info.recent.map((r) => <tr key={r.id}><td>{time(r.at)}</td><td>{r.audience}</td><td>{r.sent} / {r.total}{r.failed ? ` (${r.failed})` : ''}</td></tr>)}</tbody>
        </table></div>
      )}
    </section>
  );
}
