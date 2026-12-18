// Admin → Ijtimoiy tarmoqlar: Instagram ulanishi, kunlik post (yoqish, soatlar, namuna, hozir chiqarish) va profil tahlili (qamrov, saqlash, hooklar).
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { L } from '../i18n';

type DailyKind = 'invite' | 'mock' | 'lesson' | 'game' | 'iq' | 'blitz' | 'q_blank' | 'q_tr';
type Metrics = Record<string, number>;
interface MediaRow { mediaId: string; ours: boolean; kind: DailyKind | null; hook: string; type: string; permalink: string | null; postedAt: number; metrics: Metrics; saveRate: number | null; engagementRate: number | null }
interface HookRow { hook: string; posts: number; avgReach: number; saveRate: number | null; engagementRate: number | null }
interface View {
  configured: boolean; tokenKind: 'instagram' | 'facebook' | null; settings: { enabled: boolean; hours: number[] };
  preview: { kind: DailyKind; hour: number; day: string; hook: string; caption: string; image: string };
  posts: { id: string; at: number; kind: DailyKind; hook: string; status: string; error: string | null; permalink: string | null }[];
  lastError: { where: string; message: string; at: number } | null; lastSyncAt: number | null; bioLink: string | null;
  analytics: {
    account: { username: string; followers?: number; mediaCount?: number } | null;
    followers: { now: number | null; d7: number | null; d30: number | null };
    days: { day: string; followers: number | null; reach: number | null; views: number | null; profileViews: number | null }[];
    media: MediaRow[]; hooks: HookRow[]; kinds: { kind: DailyKind; posts: number; avgReach: number; saveRate: number | null }[];
  };
}

async function call(init?: RequestInit, path = ''): Promise<View> {
  const res = await fetch(`/api/admin/instagram${path}`, { ...init, headers: { 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? L('Xato {0}', [res.status]));
  return body as View;
}

const kindLabel = (k: DailyKind | null): string => k ? ({
  invite: L('Do‘st taklif qilish'), mock: L('Mock test'), lesson: L('Dars boshlash'), game: L('Guruhda o‘yin'),
  iq: L('IQ test'), blitz: L('Blits o‘yini'), q_blank: L('Savol: bo‘sh joyni to‘ldir'), q_tr: L('Savol: tarjima'),
})[k] : '—';
const statusLabel = (s: string): string => ({ published: L('chiqdi'), failed: L('chiqmadi'), unknown: L('noma’lum'), pending: L('kutilmoqda') } as Record<string, string>)[s] ?? s;
const tashTime = (at: number) => { const d = new Date(at + 5 * 3_600_000); return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
const n = (v: number | null | undefined) => v == null ? '—' : v.toLocaleString('ru-RU');
const pct = (v: number | null) => v == null ? '—' : `${v}%`;
const diff = (now: number | null, then: number | null) => now == null || then == null ? '—' : `${now - then >= 0 ? '+' : ''}${now - then}`;
const cell = { padding: '4px 8px', textAlign: 'left' as const, borderBottom: '1px solid var(--border, #ddd)', verticalAlign: 'top' as const };

export function AdminInstagram() {
  const [v, setV] = useState<View | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [hoursText, setHoursText] = useState('');

  const apply = (x: View) => { setV(x); setEnabled(x.settings.enabled); setHoursText(x.settings.hours.join(', ')); };
  useEffect(() => { void call().then(apply).catch((e) => setNote({ ok: false, text: (e as Error).message })); }, []);

  const run = async (fn: () => Promise<View>, ok: string) => {
    setBusy(true); setNote(null);
    try { apply(await fn()); setNote({ ok: true, text: ok }); } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const save = () => {
    const hours = hoursText.split(/[,\s]+/).filter(Boolean).map(Number);
    return run(() => call({ method: 'PUT', body: JSON.stringify({ enabled, hours }) }), L('Sozlamalar saqlandi.'));
  };
  const postNow = () => {
    if (!window.confirm(L('Post hozir Instagram profilingizga chiqadi va uni hamma ko‘radi. Davom etasizmi?'))) return;
    return run(() => call({ method: 'POST' }, '/post'), L('Post Instagramga chiqdi.'));
  };

  if (!v) return <section className="card"><h3 style={{ marginTop: 0 }}>{'Instagram'}</h3>{note ? <p className="notice" role="status">{note.text}</p> : <p className="muted">{L('Yuklanmoqda…')}</p>}</section>;
  const a = v.analytics;
  const last7 = a.days.slice(-7);
  const reach7 = last7.reduce((s, d) => s + (d.reach ?? 0), 0);

  return <>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{'Instagram'}</h3>
      {note && <p className={note.ok ? 'notice ok' : 'notice'} role="status">{note.text}</p>}
      {!v.configured
        ? <p className="notice">{L('Instagram ulanmagan: Railway’da INSTAGRAM_ACCESS_TOKEN o‘zgaruvchisini qo‘ying, keyin bu sahifani yangilang.')}</p>
        : <p>{a.account ? <><b>@{a.account.username}</b> · {L('Obunachilar: {0}', [n(a.followers.now)])} · {L('Postlar: {0}', [n(a.account.mediaCount)])}</> : L('Token qo‘yilgan, akkaunt hali tekshirilmagan.')}</p>}
      {v.lastError && <p className="notice">{L('Oxirgi xato ({0}): {1}', [tashTime(v.lastError.at), v.lastError.message])}</p>}
      {v.configured && !a.account && <p className="muted">{L('Token turi: {0}', [v.tokenKind === 'facebook' ? 'Facebook (EAA…)' : 'Instagram (IG…)'])}
        {v.tokenKind === 'facebook' && <> {L('Bu Facebook tokeni. Meta ilovasining Instagram bo‘limida yaratilgan, IG bilan boshlanadigan tokenni qo‘ying yoki Railway’da INSTAGRAM_USER_ID qo‘shing.')}</>}</p>}
      {v.bioLink && <p className="muted" style={{ fontSize: 13 }}>{L('Profil (bio) havolasi: {0}. Shu havola orqali kelganlar «Analitika» dagi manbalarda instagram bo‘lib ko‘rinadi.', [v.bioLink])}</p>}
      {v.configured && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" disabled={busy} onClick={() => void run(() => call({ method: 'POST' }, '/sync'), L('Instagram ma’lumotlari yangilandi.'))}>{L('Tekshirish va yangilash')}</button></div>}
    </section>

    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Instagramga kunlik post')}</h3>
      <p className="muted">{L('Telegramdagi kunlik xabar navbati bilan Instagramga rasmli post chiqadi: chorlov kartasi yoki kun savoli. Savolga javob izohda, to‘g‘ri javob keyingi postda yoziladi. Instagram’da havola bosilmaydi, shuning uchun postlar profildagi havolaga yo‘naltiradi.')}</p>
      <div className="limit-rows">
        <label className="limit-row"><b>{L('Instagramga kunlik postni yoqish')}</b><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /></label>
        <label className="limit-row"><b>{L('Soatlar (Toshkent vaqti, ko‘pi bilan 3 ta)')}</b><input value={hoursText} onChange={(e) => setHoursText(e.target.value)} placeholder="20" /></label>
      </div>
      <div style={{ marginTop: 12 }}>
        <b>{L('Navbatdagi post: {0}, {1} soat {2}:00', [kindLabel(v.preview.kind), v.preview.day.slice(5), String(v.preview.hour).padStart(2, '0')])}</b>
        <div className="row" style={{ gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', marginTop: 8 }}>
          <img src={v.preview.image} alt="" width={216} height={270} style={{ borderRadius: 12, objectFit: 'cover' }} />
          <pre style={{ whiteSpace: 'pre-wrap', margin: 0, flex: '1 1 260px', fontSize: 13 }}>{v.preview.caption}</pre>
        </div>
      </div>
      {v.posts.length > 0 && <div style={{ marginTop: 12, overflowX: 'auto' }}>
        <b>{L('Oxirgi postlar')}</b>
        <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%', marginTop: 6 }}><tbody>
          {v.posts.map((p) => <tr key={p.id}><td style={cell}>{tashTime(p.at)}</td><td style={cell}>{kindLabel(p.kind)}</td>
            <td style={cell}>{p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer">{statusLabel(p.status)}</a> : statusLabel(p.status)}{p.error ? ` · ${p.error}` : ''}</td></tr>)}
        </tbody></table>
      </div>}
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
        <button className="btn" disabled={busy || !v.configured} onClick={() => void postNow()}>{L('Hozir bitta post chiqarish')}</button>
        <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : L('Saqlash')}</button>
      </div>
    </section>

    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Instagram tahlili')}</h3>
      {!a.media.length ? <p className="muted">{L('Tahlil hali yo‘q: Instagram ulangach bir necha daqiqada yig‘iladi, keyin har 6 soatda yangilanadi.')}</p> : <>
        <p>{L('Obunachilar: {0} · 7 kunda: {1} · 30 kunda: {2}', [n(a.followers.now), diff(a.followers.now, a.followers.d7), diff(a.followers.now, a.followers.d30)])}{last7.length ? ` · ${L('Oxirgi 7 kun qamrovi: {0}', [n(reach7)])}` : ''}</p>
        <p className="muted" style={{ fontSize: 13 }}>{L('Faollik % = (layk + izoh + saqlash + ulashish) / qamrov. Saqlash % kontent foydali ekanining eng yaxshi belgisi. Ma’lumot har 6 soatda yangilanadi{0}.', [v.lastSyncAt ? `, ${L('oxirgisi {0}', [tashTime(v.lastSyncAt)])}` : ''])}</p>
        {a.hooks.length > 0 && <div style={{ overflowX: 'auto', marginTop: 8 }}>
          <b>{L('Qaysi hook ishlayapti')}</b>
          <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%', marginTop: 6 }}>
            <thead><tr><th style={cell}>{L('Hook (birinchi qator)')}</th><th style={cell}>{L('Postlar')}</th><th style={cell}>{L('O‘rtacha qamrov')}</th><th style={cell}>{L('Saqlash %')}</th><th style={cell}>{L('Faollik %')}</th></tr></thead>
            <tbody>{a.hooks.map((h, i) => <tr key={i}><td style={cell}>{h.hook}</td><td style={cell}>{h.posts}</td><td style={cell}>{n(h.avgReach)}</td><td style={cell}>{pct(h.saveRate)}</td><td style={cell}>{pct(h.engagementRate)}</td></tr>)}</tbody>
          </table>
        </div>}
        {a.kinds.length > 0 && <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <b>{L('Avtomatik postlar turi bo‘yicha')}</b>
          <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%', marginTop: 6 }}>
            <thead><tr><th style={cell}>{L('Xabar turi')}</th><th style={cell}>{L('Postlar')}</th><th style={cell}>{L('O‘rtacha qamrov')}</th><th style={cell}>{L('Saqlash %')}</th></tr></thead>
            <tbody>{a.kinds.map((k) => <tr key={k.kind}><td style={cell}>{kindLabel(k.kind)}</td><td style={cell}>{k.posts}</td><td style={cell}>{n(k.avgReach)}</td><td style={cell}>{pct(k.saveRate)}</td></tr>)}</tbody>
          </table>
        </div>}
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <b>{L('Oxirgi postlar (profildagi hammasi)')}</b>
          <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%', marginTop: 6 }}>
            <thead><tr><th style={cell}>{L('Sana')}</th><th style={cell}>{L('Hook (birinchi qator)')}</th><th style={cell}>{L('Qamrov')}</th><th style={cell}>{L('Ko‘rishlar')}</th><th style={cell}>{L('Layklar')}</th><th style={cell}>{L('Izohlar')}</th><th style={cell}>{L('Saqlashlar')}</th><th style={cell}>{L('Ulashishlar')}</th><th style={cell}>{L('Faollik %')}</th></tr></thead>
            <tbody>{a.media.map((m) => <tr key={m.mediaId}>
              <td style={cell}>{tashTime(m.postedAt)}{m.type === 'REELS' ? ' · Reels' : ''}{m.ours ? ' · 🤖' : ''}</td>
              <td style={cell}>{m.permalink ? <a href={m.permalink} target="_blank" rel="noreferrer">{m.hook || '—'}</a> : (m.hook || '—')}</td>
              <td style={cell}>{n(m.metrics.reach)}</td><td style={cell}>{n(m.metrics.views)}</td><td style={cell}>{n(m.metrics.likes)}</td><td style={cell}>{n(m.metrics.comments)}</td>
              <td style={cell}>{n(m.metrics.saved)}</td><td style={cell}>{n(m.metrics.shares)}</td><td style={cell}>{pct(m.engagementRate)}</td>
            </tr>)}</tbody>
          </table>
          <p className="muted" style={{ fontSize: 12 }}>{L('🤖 — Sellzen avtomatik chiqargan post.')}</p>
        </div>
      </>}
    </section>
  </>;
}
