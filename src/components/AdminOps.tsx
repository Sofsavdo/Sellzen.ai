// Admin kabinetining ish bo'limlari: foydalanuvchini topish va qo'lda obuna berish, so'nggi to'lovlar, xodimlar (rollar).
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { fmtDate, fmtDateTime, fmtSum } from '../lib/pay';
import { L } from '../i18n';
import { AdminTable, PanelHead, Tone, type Col } from './AdminTable';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { ...init, headers: { 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? L('Xato {0}', [r.status]));
  return j as T;
}
const ROLE_UZ: Record<string, string> = { admin: 'admin', methodologist: L('metodist'), creator: L('hamkor (bloger)'), teacher: L('o‘qituvchi'), sales: L('operator (sotuv)') };
const TRACK_UZ: Record<string, string> = { exam: L('Imtihon (eski)'), grammar: 'General English', mocks: L('Mock'), general: 'Starter', all: 'Premium', premium: L('VIP (eski)'), voice: L('Ovozli ustoz'), lang: L('Tillar'),
  pack_voice5: L('Paket: ovoz 5 daqiqa'), pack_voice: L('Paket: ovoz 15 daqiqa'), pack_writing: L('Paket: Writing'), pack_speaking: L('Paket: Speaking'), pass_day: L('Kunlik ruxsat'), pass_week: L('Haftalik ruxsat') };
/** Noma'lum (masalan lang_a1_ru) tariflar uchun ham o'qiladigan nom */
const trackName = (t: string): string => TRACK_UZ[t] ?? (/^lang_(a\d)_(\w+)$/.test(t) ? L('Til ochish: {0} {1}', [t.split('_')[2]!.toUpperCase(), t.split('_')[1]!.toUpperCase()]) : t);
const STATUS_UZ: Record<string, string> = { success: L('to‘langan'), pending: L('kutilmoqda'), prepared: L('kutilmoqda'), cancel: L('bekor'), cancelled: L('bekor'), expired: L('muddati o‘tgan'), error: L('xato') };
/** All Access = barcha yo'llar bir xil muddatgacha: bitta qator bo'lib ko'rinadi. */
function groupSubs(subs: { track: string; until: number }[]): { track: string; until: number }[] {
  const tracks = new Set(subs.map((s) => s.track));
  if (['exam', 'grammar', 'mocks'].every((t) => tracks.has(t)) && new Set(subs.map((s) => Math.round(s.until / 864e5))).size === 1) return [{ track: 'all', until: subs[0]!.until }];
  return subs;
}
const inputStyle = { padding: 8, borderRadius: 10, border: '1.5px solid var(--line)', minWidth: 0 } as const;
/** Kiritish to'xtagach (350 ms) qiymat — serverga har harfda so'rov yubormaslik uchun. */
function useDebounced<T>(v: T, ms = 350): T { const [d, setD] = useState(v); useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]); return d; }
const ago = (ms: number): string => { const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 3600 ? L('{0} daq oldin', [Math.max(1, Math.round(s / 60))]) : s < 86_400 ? L('{0} soat oldin', [Math.round(s / 3600)]) : L('{0} kun oldin', [Math.round(s / 86_400)]); };
const PAY_TONE: Record<string, 'ok' | 'warn' | 'bad' | 'mute'> = { success: 'ok', pending: 'warn', prepared: 'warn', cancel: 'mute', cancelled: 'mute', expired: 'mute', error: 'bad' };

interface User { id: number; nickname: string; xp: number; streak: number; role: string | null; createdAt: number; updatedAt: number; subs: { track: string; until: number }[]; paidCount: number; paidSum: number; lastPaidAt: number | null; voiceMinLeft?: number }

/** O'quvchilar: qidiruv, filtr (obunali/to'lagan/bepul/xodim/yangi), saralash; qatorda — qo'lda obuna berish va tarix. */
export function UsersPanel() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('new');
  const [limit, setLimit] = useState('100');
  const [data, setData] = useState<{ users: User[]; total: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState<{ id: number; what: 'grant' | 'minutes' | 'history' } | null>(null);
  const [minutes, setMinutes] = useState(15);
  const [plan, setPlan] = useState('all');
  const [days, setDays] = useState(30);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => { setLoading(true); try { setData(await call<{ users: User[]; total: number }>(`/api/staff/users?q=${encodeURIComponent(dq.trim())}&filter=${filter}&sort=${sort}&limit=${limit}`)); } catch (e) { setMsg((e as Error).message); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [dq, filter, sort, limit]); // eslint-disable-line react-hooks/exhaustive-deps
  const give = async (nickname: string) => {
    if (busy) return;
    if (reason.trim().length < 3) { setMsg(L('Avval sababini yozing (masalan: to‘lov kvitansiyasi, kompensatsiya).')); return; }
    if (!window.confirm(L('{0} ga {1} — {2} kun obuna berilsinmi?', [nickname, TRACK_UZ[plan]!, days]))) return;
    setBusy(true);
    try { const r = await call<{ until: number }>('/api/staff/grant', { method: 'POST', body: JSON.stringify({ nickname, track: plan, days, reason: reason.trim() }) }); setMsg(L('{0}: obuna {1} gacha.', [nickname, fmtDate(r.until)])); setReason(''); setOpen(null); await load(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const giveMinutes = async (nickname: string) => {
    if (busy) return;
    if (reason.trim().length < 3) { setMsg(L('Avval sababini yozing (masalan: to‘lov kvitansiyasi, kompensatsiya).')); return; }
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) { setMsg(L('Daqiqa 1–600 oralig‘ida bo‘lsin')); return; }
    if (!window.confirm(L('{0} ga {1} daqiqa AI ustoz qo‘shilsinmi?', [nickname, minutes]))) return;
    setBusy(true);
    try { const r = await call<{ leftMin: number }>('/api/staff/voice-minutes', { method: 'POST', body: JSON.stringify({ nickname, minutes, reason: reason.trim() }) }); setMsg(L('{0}: +{1} daqiqa qo‘shildi, qo‘shimcha daqiqalar qoldig‘i {2}.', [nickname, minutes, r.leftMin])); setReason(''); setOpen(null); await load(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const toggle = (id: number, what: 'grant' | 'minutes' | 'history') => setOpen(open?.id === id && open.what === what ? null : { id, what });
  const btn = (u: User, what: 'grant' | 'minutes' | 'history', label: string) => <button className={`btn sm${open?.id === u.id && open.what === what ? ' primary' : ''}`} onClick={() => toggle(u.id, what)}>{label}</button>;
  const now = Date.now();
  const cols: Col<User>[] = [
    { key: 'nick', label: L('O‘quvchi'), primary: true, value: (u) => u.nickname, render: (u) => <><b>{u.nickname}</b>{u.role && <> <Tone tone="info">{ROLE_UZ[u.role] ?? u.role}</Tone></>}<span className="a-sub">{L('Qo‘shilgan: {0}', [fmtDateTime(u.createdAt)])}</span></> },
    { key: 'sub', label: L('Obuna'), value: (u) => Math.max(0, ...u.subs.map((s) => s.until)), render: (u) => { const a = groupSubs(u.subs.filter((s) => s.until > now)); const extra = u.voiceMinLeft ? <span className="a-sub">{L('+{0} daqiqa AI ustoz', [u.voiceMinLeft])}</span> : null; return a.length ? <div className="a-actions" style={{ gap: 4 }}>{a.map((s) => <Tone key={s.track} tone="ok">{trackName(s.track)} · {fmtDate(s.until)}</Tone>)}{extra}</div> : <><Tone tone="mute">{L('Bepul')}</Tone>{extra}</>; } },
    { key: 'paid', label: L('To‘lagan'), align: 'right', value: (u) => u.paidSum, render: (u) => (u.paidCount ? <span className="a-num"><b>{fmtSum(u.paidSum)}</b><span className="a-sub">{L('{0} ta to‘lov', [u.paidCount])}</span></span> : '—') },
    { key: 'xp', label: L('XP'), align: 'right', value: (u) => u.xp, render: (u) => <span className="a-num">{u.xp.toLocaleString('ru-RU')}<span className="a-sub">🔥 {u.streak}</span></span> },
    { key: 'seen', label: L('Oxirgi faollik'), value: (u) => u.updatedAt, render: (u) => <span>{ago(u.updatedAt)}<span className="a-sub">{fmtDateTime(u.updatedAt)}</span></span> },
    { key: 'act', label: L('Amallar'), noCsv: true, render: (u) => <div className="a-actions">{btn(u, 'grant', L('Obuna berish'))}{btn(u, 'minutes', L('Daqiqa qo‘shish'))}{btn(u, 'history', L('Tarix'))}</div> },
  ];
  return (
    <section className="card">
      {msg && <p className="notice" role="status">{msg}</p>}
      <AdminTable rows={data?.users ?? null} total={data?.total} loading={loading} cols={cols} rowKey={(u) => u.id} csv="sellzen-users"
        search={{ placeholder: L('Ism bo‘yicha qidirish'), value: q, onChange: setQ }}
        filters={[
          { id: 'filter', label: L('Kimlar'), value: filter, onChange: setFilter, options: [{ value: 'all', label: L('Hammasi') }, { value: 'subscribed', label: L('Obunasi faol') }, { value: 'paying', label: L('To‘lov qilgan') }, { value: 'free', label: L('Bepul') }, { value: 'new7', label: L('Yangi (7 kun)') }, { value: 'staff', label: L('Xodimlar') }] },
          { id: 'sort', label: L('Tartib'), value: sort, onChange: setSort, options: [{ value: 'new', label: L('Eng yangi') }, { value: 'active', label: L('Oxirgi faol') }, { value: 'xp', label: L('XP bo‘yicha') }, { value: 'paid', label: L('To‘lov summasi') }] },
          { id: 'limit', label: L('Ko‘rsatish'), value: limit, onChange: setLimit, options: ['100', '200', '500'].map((n) => ({ value: n, label: L('{0} ta', [n]) })) },
        ]}
        expand={(u) => open?.id !== u.id ? null : open.what === 'history' ? <UserTimeline id={u.id} /> : open.what === 'minutes' ? (
          <form className="a-form" onSubmit={(e) => { e.preventDefault(); void giveMinutes(u.nickname); }}>
            <label>{L('Daqiqa')}<select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{[5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{L('{0} daqiqa', [m])}</option>)}</select></label>
            <label style={{ flex: '1 1 200px' }}>{L('Sabab (majburiy)')}<input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={L('masalan: to‘lov kvitansiyasi')} /></label>
            <button className="btn sm primary" type="submit" disabled={busy}>{L('{0} ga daqiqa qo‘shish', [u.nickname])}</button>
            <small className="muted" style={{ flexBasis: '100%' }}>{L('Daqiqalar muddatsiz: tarif limiti tugagach sarflanadi. Bepul o‘quvchi ham shu daqiqalar bilan AI ustoz bilan gaplasha oladi.')}</small>
          </form>
        ) : (
          <form className="a-form" onSubmit={(e) => { e.preventDefault(); void give(u.nickname); }}>
            <label>{L('Tarif')}<select value={plan} onChange={(e) => setPlan(e.target.value)}>{['all', 'general'].map((t) => <option key={t} value={t}>{TRACK_UZ[t]}</option>)}</select></label>
            <label>{L('Muddat')}<select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90, 365].map((d) => <option key={d} value={d}>{L('{0} kun', [d])}</option>)}</select></label>
            <label style={{ flex: '1 1 200px' }}>{L('Sabab (majburiy)')}<input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={L('masalan: to‘lov kvitansiyasi')} /></label>
            <button className="btn sm primary" type="submit" disabled={busy}>{L('{0} ga obuna berish', [u.nickname])}</button>
          </form>
        )} />
    </section>
  );
}

interface Payment { id: string; playerId?: number; nickname: string; track: string; days: number; amount: number; hamyon_amount: number | null; status: string; note: string | null; error: string | null; created_at: number; paid_at: number | null; claimed_at?: number | null; promo_code?: string | null; method?: 'tez' | 'card' }
interface PayList { payments: Payment[]; total: number; counts: { all: number; paid: number; pending: number; claimed: number; failed: number; paidSum: number } }

/** To'lovlar: holat bo'yicha tezkor tanlov (soni bilan), tarif, davr, laqab bo'yicha filtr; «To'ladim» deganlarni qo'lda tasdiqlash. */
export function PaymentsPanel() {
  const [group, setGroup] = useState('');
  const [track, setTrack] = useState('');
  const [days, setDays] = useState('30');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [data, setData] = useState<PayList | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const load = async () => { setLoading(true); try { setData(await call<PayList>(`/api/staff/payments?group=${group}&track=${track}&days=${days}&q=${encodeURIComponent(dq.trim())}&limit=500`)); setMsg(''); } catch (e) { setMsg((e as Error).message); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [group, track, days, dq]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Pul haqiqatan tushganini ko'rgach (bank ilovasi / karta xabari) obunani qo'lda yoqish. */
  const approve = async (p: Payment): Promise<void> => {
    const tez = p.method === 'tez';
    if (!window.confirm(tez ? L('Avval TezCheck’dan to‘lov holati so‘raladi. To‘langan bo‘lsa obuna yoqiladi. Davom etilsinmi?') : L('Pul tushganiga ishonchingiz komilmi? Obuna darhol yoqiladi.'))) return;
    const post = (force: boolean) => fetch(`/api/admin/payments/${p.id}/approve`, { method: 'POST', headers: { 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' }, body: JSON.stringify(force ? { force: true } : {}) });
    try {
      let r = await post(false);
      let j = (await r.json().catch(() => ({}))) as { error?: string; code?: string; provider?: string };
      if (r.status === 409 && j.code === 'provider_unpaid') {
        if (!window.confirm(L('{0} Pul baribir tushganini aniq bilsangiz, obunani qo‘lda yoqing. Yoqilsinmi?', [j.error ?? '']))) { setMsg(j.error ?? ''); return; }
        r = await post(true); j = (await r.json().catch(() => ({}))) as typeof j;
      }
      if (!r.ok) throw new Error(j.error ?? L('Xato {0}', [r.status]));
      setMsg((j as { provider?: string }).provider === 'paid' ? L('TezCheck to‘lovni tasdiqladi, obuna yoqildi.') : L('Obuna yoqildi.'));
      await load();
    } catch (e) { setMsg((e as Error).message); }
  };
  const c = data?.counts;
  const chips: [string, string, number | undefined][] = [['', L('Hammasi'), c?.all], ['paid', L('To‘langan'), c?.paid], ['claimed', L('«To‘ladim» dedi'), c?.claimed], ['pending', L('Kutilmoqda'), c?.pending], ['failed', L('Bekor / xato'), c?.failed]];
  const cols: Col<Payment>[] = [
    { key: 'time', label: L('Vaqt'), primary: true, value: (p) => p.created_at, render: (p) => <><b>{fmtDateTime(p.created_at)}</b>{p.claimed_at ? <span className="a-sub">{L('«O‘tkazdim» bosildi: {0}', [fmtDateTime(p.claimed_at)])}</span> : null}{p.paid_at ? <span className="a-sub ok">{L('To‘langan: {0}', [fmtDateTime(p.paid_at)])}</span> : null}</> },
    { key: 'nick', label: L('O‘quvchi'), value: (p) => p.nickname, render: (p) => <b>{p.nickname}</b> },
    { key: 'track', label: L('Tarif'), value: (p) => `${trackName(p.track)} · ${p.days}`, render: (p) => <>{trackName(p.track)}<span className="a-sub">{p.days} {L('kun')}{p.promo_code ? ` · ${p.promo_code}` : ''}</span></> },
    { key: 'method', label: L('Usul'), value: (p) => (p.method === 'tez' ? 'TezCheck' : L('Karta')), render: (p) => <Tone tone={p.method === 'tez' ? 'info' : 'mute'}>{p.method === 'tez' ? 'TezCheck' : L('Karta')}</Tone> },
    { key: 'sum', label: L('Summa'), align: 'right', value: (p) => p.hamyon_amount ?? p.amount, render: (p) => <b className="a-num">{fmtSum(p.hamyon_amount ?? p.amount)}</b> },
    { key: 'st', label: L('Holat'), value: (p) => STATUS_UZ[p.status] ?? p.status, render: (p) => <><Tone tone={PAY_TONE[p.status] ?? 'mute'}>{STATUS_UZ[p.status] ?? p.status}</Tone>{p.claimed_at && p.status !== 'success' && <> <Tone tone="warn">{L('To‘ladim dedi')}</Tone></>}{p.error && <span className="a-sub">{p.error}</span>}</> },
    { key: 'act', label: '', noCsv: true, render: (p) => (['pending', 'prepared', 'cancelled', 'expired'].includes(p.status) ? <button className={`btn sm${p.claimed_at ? ' primary' : ''}`} onClick={() => void approve(p)}>{L('Qo‘lda tasdiqlash')}</button> : null) },
  ];
  return (
    <section className="card">
      <PanelHead title={L('To‘lovlar ro‘yxati')} sub={c ? L('Tanlangan davrda to‘langan: {0} ta · {1}', [c.paid, fmtSum(c.paidSum)]) : undefined} />
      {msg && <p className="notice">{msg}</p>}
      {c && c.claimed > 0 && group !== 'claimed' && <p className="notice">{L('«Men o‘tkazdim» deb bosilgan, lekin tushmagan: {0} ta. Bank ilovasida summani tekshiring va pul tushgan bo‘lsa «Qo‘lda tasdiqlash»ni bosing.', [c.claimed])} <button className="btn sm" onClick={() => setGroup('claimed')}>{L('Ko‘rsatish')}</button></p>}
      <div className="a-chips" role="tablist" aria-label={L('Holat')}>{chips.map(([k, label, n]) => <button key={k} type="button" role="tab" aria-selected={group === k} className={`a-chip${group === k ? ' on' : ''}`} onClick={() => setGroup(k)}>{label}{n !== undefined && <b>{n}</b>}</button>)}</div>
      <AdminTable rows={data?.payments ?? null} total={data?.total} loading={loading} cols={cols} rowKey={(p) => p.id} csv="sellzen-payments" initialSort={{ key: 'time', dir: 'desc' }}
        rowClass={(p) => (p.claimed_at && p.status !== 'success' ? 'row-warn' : undefined)}
        search={{ placeholder: L('Ism bo‘yicha qidirish'), value: q, onChange: setQ }}
        filters={[
          { id: 'track', label: L('Tarif'), value: track, onChange: setTrack, options: [{ value: '', label: L('Hamma tariflar') }, ...['all', 'general', 'pack_voice5', 'pack_voice', 'pack_writing', 'pack_speaking', 'pass_day', 'pass_week', 'premium', 'exam', 'grammar', 'mocks', 'voice', 'lang'].map((k) => ({ value: k, label: TRACK_UZ[k]! }))] },
          { id: 'days', label: L('Davr'), value: days, onChange: setDays, options: [{ value: '30', label: L('30 kun') }, { value: '1', label: L('Bugun') }, { value: '7', label: L('7 kun') }, { value: '90', label: L('90 kun') }, { value: '0', label: L('Hamma vaqt') }] },
        ]} />
    </section>
  );
}

/** Xodimlar: metodist, hamkor (bloger), o'qituvchi, operator rollarini laqab bo'yicha berish / olib tashlash. */
export function StaffPanel() {
  const [list, setList] = useState<{ nickname: string; role: string }[] | null>(null);
  const [nick, setNick] = useState('');
  const [kind, setKind] = useState<'methodologist' | 'creator' | 'teacher' | 'sales'>('methodologist');
  const [role, setRoleF] = useState('');
  const [msg, setMsg] = useState('');
  const load = async () => { try { setList((await call<{ staff: { nickname: string; role: string }[] }>('/api/staff')).staff); } catch (e) { setMsg((e as Error).message); } };
  useEffect(() => { void load(); }, []);
  const setRole = async (nickname: string, on: boolean) => {
    if (!on && !window.confirm(L('{0} — rol olib tashlansinmi?', [nickname]))) return;
    try { await call('/api/staff/role', { method: 'POST', body: JSON.stringify({ nickname, role: on ? kind : null }) }); setNick(''); setMsg(on ? L('{0} — {1}.', [nickname, ROLE_UZ[kind]!]) : L('{0} — rol olib tashlandi.', [nickname])); await load(); } catch (e) { setMsg((e as Error).message); }
  };
  const rows = (list ?? []).filter((x) => !role || x.role === role);
  return (
    <section className="card">
      <PanelHead title={L('Rollar')} sub={L('Xodim avval saytda hisob ochadi, so‘ng rolni tanlab, ismini kiriting. Metodist — darslar, hamkor — referal, o‘qituvchi — guruhlar, operator — lidlar.')} />
      <form className="a-form" onSubmit={(e) => { e.preventDefault(); if (nick.trim().length >= 2) void setRole(nick.trim(), true); }}>
        <label>{L('Rol')}<select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>{(['methodologist', 'creator', 'teacher', 'sales'] as const).map((r) => <option key={r} value={r}>{ROLE_UZ[r]}</option>)}</select></label>
        <label style={{ flex: '1 1 180px' }}>{L('Ism')}<input value={nick} onChange={(e) => setNick(e.target.value)} placeholder={L('Ism')} /></label>
        <button className="btn sm primary" type="submit" disabled={nick.trim().length < 2}>{L('Rol berish')}</button>
      </form>
      {msg && <p className="notice">{msg}</p>}
      <div style={{ marginTop: 12 }}>
        <AdminTable rows={list === null ? null : rows} cols={[
          { key: 'n', label: L('Ism'), primary: true, value: (x) => x.nickname, render: (x) => <b>{x.nickname}</b> },
          { key: 'r', label: L('Rol'), value: (x) => ROLE_UZ[x.role] ?? x.role, render: (x) => <Tone tone={x.role === 'admin' ? 'bad' : 'info'}>{ROLE_UZ[x.role] ?? x.role}</Tone> },
          { key: 'a', label: '', noCsv: true, render: (x) => (x.role !== 'admin' ? <button className="btn sm" onClick={() => void setRole(x.nickname, false)}>{L('Olib tashlash')}</button> : null) },
        ]} rowKey={(x) => x.nickname} empty={L('Hali xodim yo‘q.')}
          search={{ placeholder: L('Ism bo‘yicha qidirish'), text: (x) => x.nickname }}
          filters={[{ id: 'role', label: L('Rol'), value: role, onChange: setRoleF, options: [{ value: '', label: L('Hamma rollar') }, ...Object.entries(ROLE_UZ).map(([k, v]) => ({ value: k, label: v }))] }]} />
      </div>
    </section>
  );
}

interface Lead { playerId: number; nickname: string; phone: string; source: string; goal: string | null; level: string | null; minutes: number | null; status: string; note: string | null; handledBy: string | null; signedUpAt: number; lastActiveAt: number; xp: number; subscribedUntil: number | null; paidCount: number; createdAt: number }
const LEAD_UZ: Record<string, string> = { new: L('yangi'), called: L('qo‘ng‘iroq qilindi'), no_answer: L('javob bermadi'), interested: L('qiziqdi'), paid: L('obuna oldi'), declined: L('rad etdi') };
const LEAD_TONE: Record<string, 'ok' | 'warn' | 'bad' | 'info' | 'mute'> = { new: 'info', called: 'mute', no_answer: 'warn', interested: 'warn', paid: 'ok', declined: 'bad' };
const GOAL_UZ: Record<string, string> = { general: L('Umumiy ingliz tili'), ielts: 'IELTS', cefr: 'CEFR', sat: 'SAT', speaking: L('Gapirish'), work: L('Ish'), travel: L('Sayohat'), school: L('Maktab') };

/** Lidlar (operator / admin): holat bo'yicha tezkor tanlov, maqsad va manba filtri, qidiruv (laqab, telefon, izoh); holat va izoh shu yerda; CSV. */
export function LeadsPanel() {
  const [list, setList] = useState<Lead[] | null>(null);
  const [status, setStatus] = useState('');
  const [goal, setGoal] = useState('');
  const [source, setSource] = useState('');
  const [msg, setMsg] = useState('');
  const load = async () => { try { setList((await call<{ leads: Lead[] }>('/api/staff/leads?limit=2000')).leads); } catch (e) { setMsg((e as Error).message); } };
  useEffect(() => { void load(); }, []);
  const set = async (l: Lead, patch: { status?: string; note?: string }) => { try { await call('/api/staff/leads', { method: 'POST', body: JSON.stringify({ playerId: l.playerId, ...patch }) }); await load(); } catch (e) { setMsg((e as Error).message); } };
  const now = Date.now();
  const count = (s: string) => (list ?? []).filter((l) => !s || l.status === s).length;
  const rows = (list ?? []).filter((l) => (!status || l.status === status) && (!goal || l.goal === goal) && (!source || (source === 'telegram' ? l.source === 'telegram' : l.source !== 'telegram')));
  const cols: Col<Lead>[] = [
    { key: 'n', label: L('O‘quvchi'), primary: true, value: (l) => l.nickname, render: (l) => <><b>{l.nickname}</b>{l.subscribedUntil && l.subscribedUntil > now ? <> <Tone tone="ok">{L('obuna')} {fmtDate(l.subscribedUntil)}</Tone></> : null}<span className="a-sub">{fmtDateTime(l.signedUpAt)} · {l.xp} {L('XP')}</span></> },
    { key: 'p', label: L('Telefon'), value: (l) => l.phone, render: (l) => <><a href={`tel:${l.phone}`}><b>{l.phone}</b></a>{l.source === 'telegram' && <span className="a-sub">{L('Telegram ✓')}</span>}</> },
    { key: 'g', label: L('Maqsad'), value: (l) => (l.goal ? GOAL_UZ[l.goal] ?? l.goal : ''), render: (l) => <>{l.goal ? GOAL_UZ[l.goal] ?? l.goal : '—'}{l.level && ` · ${l.level}`}{l.minutes ? <span className="a-sub">{L('{0} daq/kun', [l.minutes])}</span> : null}</> },
    { key: 's', label: L('Holat'), value: (l) => LEAD_UZ[l.status] ?? l.status, render: (l) => <><select className={`lead-st tone-${LEAD_TONE[l.status] ?? 'mute'}`} value={l.status} onChange={(e) => void set(l, { status: e.target.value })} aria-label={L('Holat')}>{Object.entries(LEAD_UZ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>{l.handledBy && <span className="a-sub">{l.handledBy}</span>}</> },
    { key: 'note', label: L('Izoh'), value: (l) => l.note ?? '', render: (l) => <input key={`${l.playerId}:${l.note ?? ''}`} defaultValue={l.note ?? ''} placeholder={L('Izoh')} onBlur={(e) => { if (e.target.value !== (l.note ?? '')) void set(l, { note: e.target.value }); }} style={{ ...inputStyle, width: '100%', minWidth: 140 }} /> },
    { key: 'seen', label: L('Oxirgi faollik'), hideMobile: true, value: (l) => l.lastActiveAt, render: (l) => ago(l.lastActiveAt) },
  ];
  return (
    <section className="card">
      {msg && <p className="notice">{msg}</p>}
      <div className="a-chips" role="tablist" aria-label={L('Holat')}>{[['', L('Hammasi')] as const, ...Object.entries(LEAD_UZ)].map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={status === k} className={`a-chip${status === k ? ' on' : ''}`} onClick={() => setStatus(k)}>{v} <b>{count(k)}</b></button>)}</div>
      <AdminTable rows={list === null ? null : rows} cols={cols} rowKey={(l) => l.playerId} csv="sellzen-leads" empty={L('Hali lid yo‘q.')}
        search={{ placeholder: L('Ism, telefon yoki izoh'), text: (l) => `${l.nickname} ${l.phone} ${l.note ?? ''}` }}
        filters={[
          { id: 'goal', label: L('Maqsad'), value: goal, onChange: setGoal, options: [{ value: '', label: L('Hamma maqsadlar') }, ...Object.entries(GOAL_UZ).map(([k, v]) => ({ value: k, label: v }))] },
          { id: 'src', label: L('Manba'), value: source, onChange: setSource, options: [{ value: '', label: L('Hammasi') }, { value: 'telegram', label: 'Telegram' }, { value: 'site', label: L('Sayt') }] },
        ]} />
    </section>
  );
}

interface AuditRow { id: number; ts: number; action: string; target: string | null; actor: string | null; detail?: string | null }
const ACTION_UZ: Record<string, string> = {
  'settings.update': L('Limit yoki narx o‘zgartirildi'), 'subscription.grant': L('Qo‘lda obuna berildi'), 'voice.grant': L('AI ustoz daqiqasi qo‘shildi'), 'role.set': L('Rol o‘zgartirildi'),
  'cert.revoke': L('Sertifikat bekor qilindi'), 'cert.rule.update': L('Sertifikat mezoni o‘zgartirildi'), 'cert.settings.update': L('Sertifikat dizayni o‘zgartirildi'),
  'campaign.create': L('Kampaniya yaratildi'), 'campaign.update': L('Kampaniya o‘zgartirildi'), 'creator.post.review': L('Hamkor posti tekshirildi'),
  'creator.flag.resolve': L('Gumonli holat yopildi'), 'creator.ledger.manual': L('Mukofot daftariga qo‘lda yozuv'), 'creator.ledger.paid': L('Hamkorga to‘lov belgilandi'),
  'creator.refund': L('Qaytarish qayd etildi'), 'creator.profile': L('Hamkor profili o‘zgartirildi'), 'creator.export': L('Hamkorlar CSV yuklab olindi'),
  'reward.rule.create': L('Mukofot qoidasi yaratildi'), 'reward.rule.update': L('Mukofot qoidasi o‘zgartirildi'), 'reward.rule.enable': L('Mukofot qoidasi yoqildi'), 'reward.rule.disable': L('Mukofot qoidasi o‘chirildi'),
  'account.erase': L('Hisob o‘chirildi (o‘quvchi so‘rovi)'), 'creator.elchi.active': L('Elchi holati o‘zgartirildi'), 'creator.video.return': L('Video mukofoti qaytarildi'),
  'creator.video.settle': L('Video mukofoti hisoblandi'), 'creator.video.terms': L('Video shartlari o‘zgartirildi'), 'partner.davra.batch': L('Davra hamkor to‘lovlari'),
  'partner.join': L('Hamkorlik arizasi ko‘rildi'), 'pass.promo': L('Kun/Hafta aksiyasi o‘zgartirildi'), 'pay.approve': L('To‘lov qo‘lda tasdiqlandi'),
  'pay.card.add': L('To‘lov kartasi qo‘shildi'), 'pay.card.edit': L('To‘lov kartasi o‘zgartirildi'), 'pay.card.remove': L('To‘lov kartasi o‘chirildi'), 'pay.config': L('To‘lov sozlamalari o‘zgartirildi'),
  'promo.active': L('Promokod yoqildi/o‘chirildi'), 'promo.create': L('Promokod yaratildi'),
  'telegram.group.daily': L('Guruh: kunlik post sozlandi'), 'telegram.group.menu': L('Guruh: menyu sozlandi'), 'telegram.group.quiz': L('Guruh: viktorina sozlandi'),
  'telegram.group.race': L('Guruh: musobaqa sozlandi'), 'telegram.group.update': L('Guruh sozlamalari o‘zgartirildi'), 'telegram.group.winners': L('Guruh: g‘oliblar e’lon qilindi'),
  'telegram.poll.create': L('So‘rovnoma yaratildi'), 'telegram.poll.update': L('So‘rovnoma o‘zgartirildi'), 'telegram.poll.delete': L('So‘rovnoma o‘chirildi'), 'telegram.poll.post': L('So‘rovnoma guruhga yuborildi'), 'telegram.poll.close': L('So‘rovnoma yopildi'), 'telegram.poll.duplicate': L('So‘rovnoma nusxalandi'),
  'telegram.channel.games': L('Kanalga o‘yinlar posti yuborildi'),
  'contest.config': L('Konkurs sozlamalari o‘zgartirildi'), 'contest.announce': L('Konkurs e’loni yuborildi'), 'contest.recheck': L('Konkurs: yakuniy tekshiruv'), 'contest.winners': L('Konkurs g‘oliblari e’lon qilindi'), 'contest.new_round': L('Yangi konkurs boshlandi'), 'telegram.channel.games_auto': L('Kanal o‘yinlari vaqti o‘zgartirildi'),
  'contest.entry.approve': L('Konkurs rasmi kanalga chiqarildi'), 'contest.entry.reject': L('Konkurs rasmi rad etildi'), 'contest.entry.disqualify': L('Konkurs ishtirokchisi chetlatildi'), 'contest.entry.restore': L('Konkurs ishtirokchisi tiklandi'),
  'telegram.webhook.refresh': L('Telegram bot ulanishi yangilandi'),
};
/** Jurnal tafsiloti (JSON) — qisqa «kalit: qiymat» ko'rinishida; uzun bo'lsa qirqiladi */
function auditDetail(d: string | null | undefined): string {
  if (!d) return '';
  try {
    const o = JSON.parse(d) as unknown;
    if (o && typeof o === 'object' && !Array.isArray(o)) { const t = Object.entries(o as Record<string, unknown>).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · '); return t.length > 160 ? `${t.slice(0, 160)}…` : t; }
    const t = JSON.stringify(o); return t.length > 160 ? `${t.slice(0, 160)}…` : t;
  } catch { return d.slice(0, 160); }
}

/** Kim, qachon, nimani o'zgartirdi — barcha admin amallari; amal turi va xodim bo'yicha filtr, qidiruv. */
export function AuditPanel() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [msg, setMsg] = useState('');
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  useEffect(() => {
    void call<{ audit: AuditRow[] }>('/api/certadmin/audit?limit=500').then((j) => setRows(j.audit)).catch((e: Error) => setMsg(e.message));
    void call<{ items: { key: string; label: string }[] }>('/api/admin/settings').then((j) => setLabels(Object.fromEntries(j.items.map((x) => [x.key, L(x.label)])))).catch(() => undefined);
  }, []);
  const target = (a: AuditRow) => (a.action === 'settings.update' && a.target ? a.target.split(',').map((k) => labels[k] ?? k).join('; ') : a.target);
  const actions = [...new Set((rows ?? []).map((a) => a.action))];
  const actors = [...new Set((rows ?? []).map((a) => a.actor ?? ''))].filter(Boolean);
  const list = (rows ?? []).filter((a) => (!action || a.action === action) && (!actor || a.actor === actor));
  return (
    <section className="card">
      <PanelHead title={L('Amallar jurnali')} sub={L('Kim, qachon, nimani o‘zgartirdi (so‘nggi 500 ta).')} />
      {msg && <p className="notice">{msg}</p>}
      <AdminTable rows={rows === null ? null : list} rowKey={(a) => a.id} csv="sellzen-audit" empty={L('Hali yozuv yo‘q.')} initialSort={{ key: 't', dir: 'desc' }}
        search={{ placeholder: L('Qidirish'), text: (a) => `${a.actor ?? ''} ${ACTION_UZ[a.action] ?? a.action} ${target(a) ?? ''} ${a.detail ?? ''}` }}
        filters={[
          { id: 'act', label: L('Amal'), value: action, onChange: setAction, options: [{ value: '', label: L('Hamma amallar') }, ...actions.map((k) => ({ value: k, label: ACTION_UZ[k] ?? k }))] },
          { id: 'who', label: L('Kim'), value: actor, onChange: setActor, options: [{ value: '', label: L('Hamma xodimlar') }, ...actors.map((k) => ({ value: k, label: k }))] },
        ]}
        cols={[
          { key: 't', label: L('Vaqt'), primary: true, value: (a) => a.ts, render: (a) => <b>{fmtDateTime(a.ts)}</b> },
          { key: 'who', label: L('Kim'), value: (a) => a.actor ?? L('tizim'), render: (a) => a.actor ?? <Tone tone="mute">{L('tizim')}</Tone> },
          { key: 'a', label: L('Amal'), value: (a) => ACTION_UZ[a.action] ?? a.action, render: (a) => <>{ACTION_UZ[a.action] ?? a.action}{a.target && <span className="a-sub">{target(a)}</span>}</> },
          { key: 'd', label: L('Tafsilot'), value: (a) => auditDetail(a.detail), render: (a) => <span className="a-sub" style={{ whiteSpace: 'normal', wordBreak: 'break-word' }}>{auditDetail(a.detail)}</span> },
        ]} />
    </section>
  );
}

interface TlEvent { ts: number; kind: string; text: string }
const PAY_ST: Record<string, string> = { success: L('to‘langan'), pending: L('kutilmoqda'), prepared: L('kutilmoqda'), cancel: L('bekor'), cancelled: L('bekor'), expired: L('muddati o‘tgan'), error: L('xato') };
function tlText(e: TlEvent): string {
  const [a, b, c, d, f] = e.text.split('|');
  switch (e.kind) {
    case 'joined': return L('Ro‘yxatdan o‘tdi');
    case 'login': return L('Hisobga kirdi (yangi qurilma/sessiya)');
    case 'seen': return e.text === 'lastActive' ? L('Oxirgi faollik (progress yangilandi)') : L('Sessiyada oxirgi ko‘rinish');
    case 'payment': return `${L('To‘lovga urindi')}: ${trackName(a ?? '')} · ${b} ${L('kun')} · ${fmtSum(Number(c))} · ${PAY_ST[d ?? ''] ?? d}${f ? ` (${f})` : ''}`;
    case 'paid': return `${L('To‘lov qabul qilindi')}: ${trackName(a ?? '')} · ${b} ${L('kun')} · ${fmtSum(Number(c))}`;
    case 'grant': return `${L('Qo‘lda obuna berildi')} ${(c ?? '') || ''}`.trim() + (b ? ` — ${b}` : '');
    case 'minutes': return L('AI ustoz daqiqasi qo‘shildi') + (b ? ` — ${b}` : '');
    case 'role': return L('Rol o‘zgardi');
    default: return e.text;
  }
}
/** Bitta foydalanuvchi tarixi: qachon qo'shilgan, kirishlar, to'lovga urinishlar (soat va daqiqa bilan), obuna berilishi. */
export function UserTimeline({ id }: { id: number }) {
  const [ev, setEv] = useState<TlEvent[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { void call<{ events: TlEvent[] }>(`/api/admin/users/${id}/timeline`).then((j) => setEv(j.events)).catch((e: Error) => setErr(e.message)); }, [id]);
  return (
    <div style={{ marginTop: 8, textAlign: 'left', minWidth: 260 }}>
      {err && <small className="notice">{err}</small>}
      {ev && <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5 }}>{ev.map((e, i) => <li key={`${e.ts}${i}`}><b>{fmtDateTime(e.ts)}</b> — {tlText(e)}</li>)}</ul>}
    </div>
  );
}

const SECTION_UZ: Record<string, string> = { home: L('Bosh sahifa'), learn: L('Darslar'), lang: L('Til kurslari'), coach: L('Sellzen ustoz'), exam: L('Imtihon'), pricing: L('Tariflar/to‘lov'), profile: L('Profil'), games: L('O‘yinlar'), mistakes: L('Xatolar'), auth: L('Kirish/ro‘yxat'), admin: L('Admin'), groups: L('Guruhlar'), partners: L('Hamkorlik'), support: L('Yordam'), other: L('Boshqa') };
interface Online { total: number; users: number; guests: number; bySection: Record<string, number>; list: { playerId: number; nickname: string; route: string; section: string; seenAgo: number; onlineFor: number; inRouteFor: number }[] }
const dur = (s: number): string => (s < 60 ? L('{0} soniya', [s]) : s < 3600 ? L('{0} daqiqa', [Math.round(s / 60)]) : L('{0} soat {1} daqiqa', [Math.floor(s / 3600), Math.round((s % 3600) / 60)]));
/** Hozir onlayn: nechta odam, qaysi bo'limda, kim (laqab) va qancha vaqtdan beri. 10 soniyada yangilanadi. */
export function OnlinePanel() {
  const [d, setD] = useState<Online | null>(null);
  const [err, setErr] = useState('');
  const [sec, setSec] = useState('');
  useEffect(() => {
    let dead = false;
    const load = () => void call<Online>('/api/admin/online').then((j) => { if (!dead) { setD(j); setErr(''); } }).catch((e: Error) => { if (!dead) setErr(e.message); });
    load(); const iv = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 10_000);
    return () => { dead = true; clearInterval(iv); };
  }, []);
  return (
    <section className="card">
      <PanelHead title={L('Hozir onlayn')} sub={L('Oxirgi 90 soniyada ilovada bo‘lganlar. Mehmonlar anonim sanaladi. 10 soniyada yangilanadi.')} />
      {err && <p className="notice">{err}</p>}
      {d && (
        <>
          <div className="kpis three">
            <div className="kpi2"><span>{L('Jami onlayn')}</span><b style={{ fontSize: 26 }}>{d.total}</b></div>
            <div className="kpi2"><span>{L('Kirgan o‘quvchilar')}</span><b style={{ fontSize: 26 }}>{d.users}</b></div>
            <div className="kpi2"><span>{L('Mehmonlar')}</span><b style={{ fontSize: 26 }}>{d.guests}</b></div>
          </div>
          <div className="a-chips" style={{ marginTop: 10 }} role="tablist" aria-label={L('Bo‘lim')}>
            <button type="button" className={`a-chip${!sec ? ' on' : ''}`} onClick={() => setSec('')}>{L('Hammasi')} <b>{d.total}</b></button>
            {Object.entries(d.bySection).sort((a, b) => b[1] - a[1]).map(([k, n]) => <button key={k} type="button" className={`a-chip${sec === k ? ' on' : ''}`} onClick={() => setSec(sec === k ? '' : k)}>{SECTION_UZ[k] ?? k} <b>{n}</b></button>)}
          </div>
          {d.total === 0 && <p className="atable-empty">{L('Hozir hech kim yo‘q.')}</p>}
          {d.list.length > 0 && <AdminTable rows={d.list.filter((u) => !sec || u.section === sec)} rowKey={(u) => u.playerId} initialSort={{ key: 'on', dir: 'desc' }}
            search={{ placeholder: L('Ism bo‘yicha qidirish'), text: (u) => `${u.nickname} ${u.route}` }}
            cols={[
              { key: 'n', label: L('Ism'), primary: true, value: (u) => u.nickname, render: (u) => <b>{u.nickname}</b> },
              { key: 's', label: L('Bo‘lim'), value: (u) => SECTION_UZ[u.section] ?? u.section, render: (u) => <>{SECTION_UZ[u.section] ?? u.section}<span className="a-sub">{u.route}</span></> },
              { key: 'r', label: L('Shu bo‘limda'), value: (u) => u.inRouteFor, render: (u) => dur(u.inRouteFor) },
              { key: 'on', label: L('Onlayn'), value: (u) => u.onlineFor, render: (u) => dur(u.onlineFor) },
            ]} />}
        </>
      )}
    </section>
  );
}
