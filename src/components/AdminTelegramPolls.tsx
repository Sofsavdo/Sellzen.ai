// Admin → Telegram: guruh va kanal so'rovnomalari — yaratish (qoralama), tahrirlash, guruhga yoki kanalga yuborish, natijalarni kuzatish, yopish, nusxa olish.
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { L } from '../i18n';

interface Poll {
  id: string; target: 'group' | 'channel'; question: string; options: string[]; anonymous: boolean; multiple: boolean;
  status: 'draft' | 'open' | 'closed'; closeHours: number | null; closeAt: number | null; scheduledAt: number | null;
  votes: number[]; totalVoters: number; createdAt: number; postedAt: number | null; closedAt: number | null;
}
interface Draft { id: string | null; target: 'group' | 'channel'; question: string; options: string[]; anonymous: boolean; multiple: boolean; closeHours: string }
const MAX_OPTIONS = 10;
const EMPTY: Draft = { id: null, target: 'group', question: '', options: ['', ''], anonymous: true, multiple: false, closeHours: '' };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? L('Xato {0}', [res.status]));
  return body as T;
}
const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString() : '—');

export function AdminTelegramPolls() {
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [filter, setFilter] = useState<'all' | Poll['status']>('all');
  const [voters, setVoters] = useState<{ id: string; list: { name: string; options: number[] }[] } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => { try { setPolls((await call<{ polls: Poll[] }>('/api/admin/telegram-polls')).polls); } catch (e) { setMessage({ ok: false, text: (e as Error).message }); } };
  useEffect(() => { void load(); }, []);
  const anyOpen = !!polls?.some((p) => p.status === 'open');
  useEffect(() => { if (!anyOpen) return; const t = setInterval(() => void load(), 30_000); return () => clearInterval(t); }, [anyOpen]);

  const run = async (fn: () => Promise<{ polls: Poll[] }>, ok: string) => {
    setBusy(true); setMessage(null);
    try { setPolls((await fn()).polls); setMessage({ ok: true, text: ok }); return true; }
    catch (e) { setMessage({ ok: false, text: (e as Error).message }); return false; }
    finally { setBusy(false); }
  };
  const save = async () => {
    const body = JSON.stringify({ target: draft.target, question: draft.question, options: draft.options.map((o) => o.trim()).filter(Boolean), anonymous: draft.anonymous, multiple: draft.multiple, closeHours: draft.closeHours === '' ? null : Number(draft.closeHours) });
    const ok = await run(() => call(draft.id ? `/api/admin/telegram-polls/${draft.id}` : '/api/admin/telegram-polls', { method: draft.id ? 'PUT' : 'POST', body }), draft.id ? L('So‘rovnoma saqlandi.') : L('Qoralama yaratildi. Endi uni yuborishingiz mumkin.'));
    if (ok) setDraft(EMPTY);
  };
  const act = (p: Poll, a: 'post' | 'close' | 'duplicate', confirmText: string | null, ok: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    void run(() => call(`/api/admin/telegram-polls/${p.id}/${a}`, { method: 'POST' }), ok);
  };
  const remove = (p: Poll) => { if (window.confirm(L('So‘rovnoma paneldan o‘chiriladi (guruhdagi xabar qoladi). Davom etasizmi?'))) void run(() => call(`/api/admin/telegram-polls/${p.id}`, { method: 'DELETE' }), L('O‘chirildi.')); };
  const edit = (p: Poll) => { setDraft({ id: p.id, target: p.target, question: p.question, options: [...p.options], anonymous: p.anonymous, multiple: p.multiple, closeHours: p.closeHours ? String(p.closeHours) : '' }); window.scrollTo?.({ top: 0, behavior: 'smooth' }); };
  const showVoters = async (p: Poll) => {
    try { setVoters({ id: p.id, list: (await call<{ voters: { name: string; options: number[] }[] }>(`/api/admin/telegram-polls/${p.id}/voters`)).voters }); }
    catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
  };

  const editingOpen = !!draft.id && polls?.find((p) => p.id === draft.id)?.status === 'open';
  const statusText = { draft: L('Qoralama'), open: L('Ochiq'), closed: L('Yopilgan') };
  const shown = (polls ?? []).filter((p) => filter === 'all' || p.status === filter);

  return <>
    {message && <p className={message.ok ? 'notice ok' : 'notice'} role="status">{message.text}</p>}
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{draft.id ? L('So‘rovnomani tahrirlash') : L('Yangi so‘rovnoma')}</h3>
      <p className="muted">{L('Avval qoralama saqlanadi, keyin guruhga yoki kanalga yuboriladi. Kanalda so‘rovnoma doim anonim bo‘ladi. Telegram yuborilgan so‘rovnomaning savoli va variantlarini o‘zgartirishga ruxsat bermaydi: bunday holda nusxa olib, yangisini yuboring.')}</p>
      <div className="row" style={{ gap: 6, alignItems: 'center', marginBottom: 10 }}><b>{L('Qayerga')}</b>
        {(['group', 'channel'] as const).map((t) => <button key={t} className={`btn sm${draft.target === t ? ' primary' : ''}`} disabled={editingOpen} onClick={() => setDraft({ ...draft, target: t, anonymous: t === 'channel' ? true : draft.anonymous })}>{t === 'group' ? L('Guruh') : L('Kanal')}</button>)}
      </div>
      <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('Savol')}</b>
        <input value={draft.question} maxLength={300} disabled={editingOpen} onChange={(e) => setDraft({ ...draft, question: e.target.value })} placeholder={L('Masalan: Qaysi mavzuni ko‘proq o‘rganmoqchisiz?')} />
      </label>
      <div style={{ display: 'grid', gap: 6, marginTop: 10 }}><b>{L('Javob variantlari')}</b>
        {draft.options.map((o, i) => <div className="row" key={i} style={{ gap: 6 }}>
          <input style={{ flex: 1 }} value={o} maxLength={100} disabled={editingOpen} aria-label={L('{0}-variant', [i + 1])} onChange={(e) => setDraft({ ...draft, options: draft.options.map((x, j) => j === i ? e.target.value : x) })} />
          <button className="btn sm" disabled={editingOpen || draft.options.length <= 2} onClick={() => setDraft({ ...draft, options: draft.options.filter((_, j) => j !== i) })}>{L('O‘chirish')}</button>
        </div>)}
        <div className="row"><button className="btn sm" disabled={editingOpen || draft.options.length >= MAX_OPTIONS} onClick={() => setDraft({ ...draft, options: [...draft.options, ''] })}>{L('+ Variant qo‘shish')}</button></div>
      </div>
      <div className="limit-rows" style={{ marginTop: 10 }}>
        <label className="limit-row" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><b>{L('Anonim (kim nima tanlagani ko‘rinmaydi)')}</b><input type="checkbox" role="switch" disabled={editingOpen || draft.target === 'channel'} checked={draft.anonymous} onChange={(e) => setDraft({ ...draft, anonymous: e.target.checked })} /></label>
        <label className="limit-row" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><b>{L('Bir nechta javob tanlash mumkin')}</b><input type="checkbox" role="switch" disabled={editingOpen} checked={draft.multiple} onChange={(e) => setDraft({ ...draft, multiple: e.target.checked })} /></label>
        <label className="limit-row"><b>{L('Avtomatik yopish, soat (bo‘sh — qo‘lda)')}</b><input type="number" min={1} max={720} value={draft.closeHours} onChange={(e) => setDraft({ ...draft, closeHours: e.target.value })} /></label>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
        {draft.id && <button className="btn sm" disabled={busy} onClick={() => setDraft(EMPTY)}>{L('Bekor qilish')}</button>}
        <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : draft.id ? L('Saqlash') : L('Qoralama saqlash')}</button>
      </div>
    </section>
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0 }}>{L('So‘rovnomalar')}</h3>
        <div className="row" style={{ gap: 6 }}>
          {(['all', 'open', 'draft', 'closed'] as const).map((f) => <button key={f} className={`btn sm${filter === f ? ' primary' : ''}`} onClick={() => setFilter(f)}>{f === 'all' ? L('Hammasi') : statusText[f]}</button>)}
          <button className="btn sm" onClick={() => void load()}>{L('Yangilash')}</button>
        </div>
      </div>
      {!polls ? <p className="muted">{L('Yuklanmoqda…')}</p> : !shown.length ? <p className="muted">{L('So‘rovnoma yo‘q.')}</p> : shown.map((p) => {
        const total = p.votes.reduce((a, b) => a + b, 0);
        return <div key={p.id} className="limit-row" style={{ display: 'grid', gap: 8, marginTop: 12 }}>
          <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}><b>{p.question}</b><span className="muted">{statusText[p.status]}</span></div>
          <small className="muted">{p.target === 'channel' ? L('Kanal') : L('Guruh')} · {p.anonymous ? L('Anonim') : L('Ochiq ovoz')}{p.multiple ? ` · ${L('bir nechta javob')}` : ''} · {p.status === 'draft' && p.scheduledAt ? L('O‘zi yuboriladi: {0}', [when(p.scheduledAt)]) : L('Yuborilgan: {0}', [when(p.postedAt)])}{p.closeAt && p.status === 'open' ? ` · ${L('Yopiladi: {0}', [when(p.closeAt)])}` : ''}{p.closedAt ? ` · ${L('Yopilgan: {0}', [when(p.closedAt)])}` : ''}</small>
          {p.options.map((o, i) => { const v = p.votes[i] ?? 0, pct = total ? Math.round(v / total * 100) : 0; return <div key={i} style={{ display: 'grid', gap: 2 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}><span>{o}</span><span className="muted">{p.status === 'draft' ? '' : `${v} · ${pct}%`}</span></div>
            {p.status !== 'draft' && <div className="invite-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={o}><i style={{ width: `${pct}%` }} /></div>}
          </div>; })}
          {p.status !== 'draft' && <small className="muted">{L('Ovoz berganlar: {0}', [p.totalVoters])}</small>}
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {p.status === 'draft' && <><button className="btn sm" disabled={busy} onClick={() => edit(p)}>{L('Tahrirlash')}</button>
              {p.target === 'channel'
                ? <button className="btn sm primary" disabled={busy} onClick={() => act(p, 'post', L('So‘rovnoma hozir kanalga yuboriladi. Davom etasizmi?'), L('Kanalga yuborildi.'))}>{L('Kanalga yuborish')}</button>
                : <button className="btn sm primary" disabled={busy} onClick={() => act(p, 'post', L('So‘rovnoma hozir guruhga yuboriladi. Davom etasizmi?'), L('Guruhga yuborildi.'))}>{L('Guruhga yuborish')}</button>}</>}
            {p.status === 'open' && <><button className="btn sm" disabled={busy} onClick={() => edit(p)}>{L('Yopish vaqtini o‘zgartirish')}</button>
              <button className="btn sm" disabled={busy} onClick={() => act(p, 'close', L('So‘rovnoma yopiladi va boshqa ovoz qabul qilinmaydi. Davom etasizmi?'), L('So‘rovnoma yopildi.'))}>{L('Yopish')}</button></>}
            {!p.anonymous && p.status !== 'draft' && <button className="btn sm" onClick={() => void showVoters(p)}>{L('Kim ovoz berdi')}</button>}
            <button className="btn sm" disabled={busy} onClick={() => act(p, 'duplicate', null, L('Nusxa qoralama sifatida yaratildi.'))}>{L('Nusxa olish')}</button>
            {p.status !== 'open' && <button className="btn sm" disabled={busy} onClick={() => remove(p)}>{L('O‘chirish')}</button>}
          </div>
          {voters?.id === p.id && <div className="table-scroll"><table className="data"><thead><tr><th>{L('Ism')}</th><th>{L('Tanlovi')}</th></tr></thead>
            <tbody>{voters.list.length ? voters.list.map((v, i) => <tr key={i}><td>{v.name}</td><td>{v.options.map((x) => p.options[x] ?? '?').join(', ')}</td></tr>) : <tr><td colSpan={2} className="muted">{L('Hali ovoz yo‘q.')}</td></tr>}</tbody></table></div>}
        </div>;
      })}
    </section>
  </>;
}
