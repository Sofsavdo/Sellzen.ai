// Admin → Limitlar: Kun/Hafta pass aksiyasi sanasi. Pass sotuvlari alohida yoqiladi; doimiy rejim o‘chiq va sanalar bo‘sh bo‘lsa, taklif ko‘rinmaydi.
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { L } from '../i18n';

interface Win { startsAt: number | null; endsAt: number | null }
const toLocal = (ms: number | null): string => { if (!ms) return ''; const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000); return d.toISOString().slice(0, 16); };
const fromLocal = (v: string): number | null => (v ? new Date(v).getTime() : null);
const hdr = () => ({ 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' });

export function PassPromoPanel() {
  const [w, setW] = useState<{ s: string; e: string } | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { void fetch('/api/admin/pass-promo', { headers: hdr() }).then((r) => r.json()).then((j: Win) => setW({ s: toLocal(j.startsAt), e: toLocal(j.endsAt) })).catch(() => setMsg(L('Xato {0}', ['']))); }, []);
  if (!w) return null;
  const save = async (clear = false) => {
    const body = clear ? { startsAt: null, endsAt: null } : { startsAt: fromLocal(w.s), endsAt: fromLocal(w.e) };
    const r = await fetch('/api/admin/pass-promo', { method: 'PUT', headers: hdr(), body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as Win & { error?: string };
    if (!r.ok) { setMsg(j.error ?? L('Xato {0}', [r.status])); return; }
    setW({ s: toLocal(j.startsAt), e: toLocal(j.endsAt) }); setMsg(L('Saqlandi.'));
  };
  const input = { padding: 8, borderRadius: 10, border: '1.5px solid var(--line)' } as const;
  return (
    <div className="pass-promo-admin">
      <h4 className="limit-sub">{L('Aksiya sanasi')}</h4>
      <p className="muted" style={{ fontSize: 13 }}>{L('Pass sotuvlari yoqilgan bo‘lsa, doimiy rejimda sanalar shart emas. Doimiy rejim o‘chiq va sana bo‘sh bo‘lsa, taklif berilmaydi. Tugash vaqtigacha mijozga taymer ko‘rinadi.')}</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
        <label>{L('Boshlanish')}<br /><input type="datetime-local" style={input} value={w.s} onChange={(e) => setW({ ...w, s: e.target.value })} /></label>
        <label>{L('Tugash')}<br /><input type="datetime-local" style={input} value={w.e} onChange={(e) => setW({ ...w, e: e.target.value })} /></label>
        <button className="btn primary" onClick={() => void save()}>{L('Saqlash')}</button>
        <button className="btn" onClick={() => void save(true)}>{L('Tozalash')}</button>
      </div>
      {msg && <p className="notice" role="status">{msg}</p>}
    </div>
  );
}
