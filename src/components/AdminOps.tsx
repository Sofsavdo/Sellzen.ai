// Admin kabinetining ish bo'limlari: foydalanuvchini topish va qo'lda obuna berish, so'nggi to'lovlar, xodimlar (rollar).
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { fmtDate, fmtDateTime, fmtSum } from '../lib/pay';
import { L } from '../i18n';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { ...init, headers: { 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? L('Xato {0}', [r.status]));
  return j as T;
}
const ROLE_UZ: Record<string, string> = { admin: 'admin', methodologist: L('metodist'), creator: L('hamkor (bloger)'), teacher: L('o‘qituvchi'), sales: L('operator (sotuv)') };
const TRACK_UZ: Record<string, string> = { exam: L('Imtihon'), grammar: 'General English', mocks: L('Mock'), general: 'Starter', all: 'Premium', premium: 'VIP', voice: L('Ovozli ustoz'), lang: L('Tillar') };
const STATUS_UZ: Record<string, string> = { success: L('to‘langan'), pending: L('kutilmoqda'), prepared: L('kutilmoqda'), cancel: L('bekor'), cancelled: L('bekor'), expired: L('muddati o‘tgan'), error: L('xato') };
/** All Access = barcha yo'llar bir xil muddatgacha: bitta qator bo'lib ko'rinadi. */
function groupSubs(subs: { track: string; until: number }[]): { track: string; until: number }[] {
  const tracks = new Set(subs.map((s) => s.track));
  if (['exam', 'grammar', 'mocks'].every((t) => tracks.has(t)) && new Set(subs.map((s) => Math.round(s.until / 864e5))).size === 1) return [{ track: 'all', until: subs[0]!.until }];
  return subs;
}
const inputStyle = { padding: 8, borderRadius: 10, border: '1.5px solid var(--line)', minWidth: 0 } as const;

interface User { id: number; nickname: string; xp: number; streak: number; role: string | null; createdAt: number; updatedAt: number; subs: { track: string; until: number }[]; paidCount: number; paidSum: number; lastPaidAt: number | null }

/** Qo'llab-quvvatlash: laqab bo'yicha topish, obunalarni ko'rish va qo'lda obuna berish (to'lov kelmay qolgan hollar, sovg'a, hamkorlar). */
export function UsersPanel() {
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<User[] | null>(null);
  const [msg, setMsg] = useState('');
  const [plan, setPlan] = useState('all');
  const [days, setDays] = useState(30);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const search = async (keepMsg = false) => { try { setUsers((await call<{ users: User[] }>(`/api/staff/users?q=${encodeURIComponent(q.trim())}`)).users); if (!keepMsg) setMsg(''); } catch (e) { setMsg((e as Error).message); } };
  useEffect(() => { void search(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const give = async (nickname: string) => {
    if (busy) return;
    if (reason.trim().length < 3) { setMsg(L('Avval sababini yozing (masalan: to‘lov kvitansiyasi, kompensatsiya).')); return; }
    if (!window.confirm(L('{0} ga {1} — {2} kun obuna berilsinmi?', [nickname, TRACK_UZ[plan]!, days]))) return;
    setBusy(true);
    try { const r = await call<{ until: number }>('/api/staff/grant', { method: 'POST', body: JSON.stringify({ nickname, track: plan, days, reason: reason.trim() }) }); setMsg(L('{0}: obuna {1} gacha.', [nickname, fmtDate(r.until)])); setReason(''); await search(true); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const now = Date.now();
  const [history, setHistory] = useState<number | null>(null);
  return (
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Foydalanuvchilar')}</h3>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Laqab bo‘yicha qidirish')} aria-label={L('Laqab bo‘yicha qidirish')} style={{ ...inputStyle, flex: '1 1 160px' }} />
        <button className="btn sm primary" type="submit"><Search size={15} /> {L('Qidirish')}</button>
      </form>
      <div className="row" style={{ marginTop: 10 }}>
        <span className="muted" style={{ fontSize: 13 }}>{L('Qo‘lda obuna:')}</span>
        <select value={plan} onChange={(e) => setPlan(e.target.value)} aria-label={L('Tarif')}>{['all', 'premium', 'general', 'exam', 'lang'].map((t) => <option key={t} value={t}>{TRACK_UZ[t]}</option>)}</select>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label={L('Muddat')}>{[7, 30, 90, 365].map((d) => <option key={d} value={d}>{L('{0} kun', [d])}</option>)}</select>
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={L('Sabab (majburiy)')} aria-label={L('Sabab')} style={{ ...inputStyle, flex: '1 1 160px' }} />
      </div>
      {msg && <p className="notice" role="status">{msg}</p>}
      {users && (users.length === 0 ? <p className="muted">{L('Topilmadi.')}</p> : (
        <div className="table-scroll"><table className="data"><thead><tr><th>{L('Laqab')}</th><th>{L('XP')}</th><th>{L('Obuna')}</th><th>{L('To‘lovlar')}</th><th>{L('Oxirgi faollik')}</th></tr></thead>
          <tbody>{users.map((u) => {
            const active = groupSubs(u.subs.filter((s) => s.until > now));
            return (
              <tr key={u.id}>
                <td><b>{u.nickname}</b>{u.role && <small className="muted"> · {ROLE_UZ[u.role] ?? u.role}</small>}<br /><small className="muted">{L('Qo‘shilgan: {0}', [fmtDateTime(u.createdAt)])}</small><br /><button className="btn sm" style={{ marginTop: 6 }} disabled={busy} onClick={() => void give(u.nickname)}>{L('Obuna berish')}</button></td>
                <td>{u.xp}<br /><small className="muted">🔥 {u.streak}</small></td>
                <td>{active.length ? active.map((s) => <div key={s.track}><small>{TRACK_UZ[s.track] ?? s.track}: {fmtDate(s.until)}</small></div>) : <small className="muted">{L('Bepul')}</small>}</td>
                <td>{u.paidCount ? <>{u.paidCount} · {fmtSum(u.paidSum)}</> : '—'}</td>
                <td><small>{fmtDateTime(u.updatedAt)}</small><br /><button className="btn sm" style={{ marginTop: 6 }} onClick={() => setHistory(history === u.id ? null : u.id)}>{L('Tarix')}</button>{history === u.id && <UserTimeline id={u.id} />}</td>
              </tr>
            );
          })}</tbody></table></div>
      ))}
    </section>
  );
}

interface Payment { id: string; nickname: string; track: string; days: number; amount: number; hamyon_amount: number | null; status: string; note: string | null; error: string | null; created_at: number; paid_at: number | null; claimed_at?: number | null }

/** So'nggi 100 ta to'lov: holati, summasi, xatosi — to'lov bilan bog'liq murojaatlarni tez tekshirish uchun. */
export function PaymentsPanel() {
  const [list, setList] = useState<Payment[] | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { void call<{ payments: Payment[] }>('/api/staff/payments').then((j) => setList(j.payments)).catch((e: Error) => setMsg(e.message)); }, []);
  const paid = (list ?? []).filter((p) => p.status === 'success');
  // «Men o'tkazdim» bosilgan, lekin yetkazilmagan: pul tushganini bank ilovasida tekshirib, qo'lda tasdiqlash kerak bo'lishi mumkin
  const claimed = (list ?? []).filter((p) => p.claimed_at && p.status !== 'success');
  /** Pul haqiqatan tushganini ko'rgach (bank ilovasi / karta xabari) obunani qo'lda yoqish. */
  const approve = async (id: string): Promise<void> => {
    if (!window.confirm(L('Pul tushganiga ishonchingiz komilmi? Obuna darhol yoqiladi.'))) return;
    try { await call(`/api/admin/payments/${id}/approve`, { method: 'POST' }); setList((await call<{ payments: Payment[] }>('/api/staff/payments')).payments); setMsg(''); } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('To‘lovlar (so‘nggi 100)')}</h3>
      {msg && <p className="notice">{msg}</p>}
      {list && <p className="muted">{L('To‘langan: {0} ta · {1} so‘m', [paid.length, fmtSum(paid.reduce((s, p) => s + (p.hamyon_amount ?? p.amount), 0))])}</p>}
      {claimed.length > 0 && <p className="notice">{L('«Men o‘tkazdim» deb bosilgan, lekin tushmagan: {0} ta. Bank ilovasida summani tekshiring va pul tushgan bo‘lsa «Qo‘lda tasdiqlash»ni bosing.', [claimed.length])}</p>}
      {list && (list.length === 0 ? <p className="muted">{L('Hali to‘lov yo‘q.')}</p> : (
        <div className="table-scroll"><table className="data"><thead><tr><th>{L('To‘lovga urinish vaqti')}</th><th>{L('Laqab')}</th><th>{L('Tarif')}</th><th>{L('Summa')}</th><th>{L('Holat')}</th><th /></tr></thead>
          <tbody>{list.map((p) => <tr key={p.id}><td><small>{fmtDateTime(p.created_at)}</small>{p.claimed_at ? <><br /><small className="muted">{L('«O‘tkazdim» bosildi: {0}', [fmtDateTime(p.claimed_at)])}</small></> : null}{p.paid_at ? <><br /><small className="ok">{L('To‘langan: {0}', [fmtDateTime(p.paid_at)])}</small></> : null}</td><td>{p.nickname}</td><td>{TRACK_UZ[p.track] ?? p.track} · {p.days} {L('kun')}</td><td>{fmtSum(p.hamyon_amount ?? p.amount)}</td><td><span className={`badge${p.status === 'success' ? ' on' : ''}`}>{STATUS_UZ[p.status] ?? p.status}</span>{p.claimed_at && p.status !== 'success' && <><br /><span className="badge warn">{L('To‘ladim dedi')}</span></>}{p.error && <><br /><small className="muted">{p.error}</small></>}</td><td>{['pending', 'prepared', 'cancelled', 'expired'].includes(p.status) && <button className="btn sm" onClick={() => void approve(p.id)}>{L('Qo‘lda tasdiqlash')}</button>}</td></tr>)}</tbody></table></div>
      ))}
    </section>
  );
}

/** Xodimlar: metodist, hamkor (bloger), o'qituvchi rollarini laqab bo'yicha berish / olib tashlash. */
export function StaffPanel() {
  const [list, setList] = useState<{ nickname: string; role: string }[]>([]);
  const [nick, setNick] = useState('');
  const [kind, setKind] = useState<'methodologist' | 'creator' | 'teacher' | 'sales'>('methodologist');
  const [msg, setMsg] = useState('');
  const load = async () => { try { setList((await call<{ staff: { nickname: string; role: string }[] }>('/api/staff')).staff); } catch (e) { setMsg((e as Error).message); } };
  useEffect(() => { void load(); }, []);
  const setRole = async (nickname: string, on: boolean) => { try { await call('/api/staff/role', { method: 'POST', body: JSON.stringify({ nickname, role: on ? kind : null }) }); setNick(''); setMsg(on ? L('{0} — {1}.', [nickname, ROLE_UZ[kind]!]) : L('{0} — rol olib tashlandi.', [nickname])); await load(); } catch (e) { setMsg((e as Error).message); } };
  return (
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Xodimlar')}</h3>
      <p className="muted" style={{ fontSize: 13 }}>{L('Xodim avval saytda hisob ochadi, so‘ng rolni tanlab, laqabini yozing. Metodist — darslar, hamkor — referal, o‘qituvchi — guruhlar, operator — lidlar.')}</p>
      <div className="row"><select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label={L('Rol')}>{(['methodologist', 'creator', 'teacher', 'sales'] as const).map((r) => <option key={r} value={r}>{ROLE_UZ[r]}</option>)}</select><input value={nick} onChange={(e) => setNick(e.target.value)} placeholder={L('Laqab')} aria-label={L('Laqab')} style={inputStyle} /><button className="btn sm primary" disabled={nick.trim().length < 2} onClick={() => void setRole(nick.trim(), true)}>{L('Rol berish')}</button></div>
      {list.length === 0 && <p className="muted">{L('Hali xodim yo‘q.')}</p>}
      <ul>{list.map((x) => <li key={x.nickname}>{x.nickname} — {ROLE_UZ[x.role] ?? x.role} {x.role !== 'admin' && <button className="btn sm" onClick={() => void setRole(x.nickname, false)}>{L('Olib tashlash')}</button>}</li>)}</ul>
      {msg && <p className="notice">{msg}</p>}
    </section>
  );
}

interface Lead { playerId: number; nickname: string; phone: string; source: string; goal: string | null; level: string | null; minutes: number | null; status: string; note: string | null; handledBy: string | null; signedUpAt: number; lastActiveAt: number; xp: number; subscribedUntil: number | null; paidCount: number; createdAt: number }
const LEAD_UZ: Record<string, string> = { new: L('yangi'), called: L('qo‘ng‘iroq qilindi'), no_answer: L('javob bermadi'), interested: L('qiziqdi'), paid: L('obuna oldi'), declined: L('rad etdi') };
const GOAL_UZ: Record<string, string> = { general: L('Umumiy ingliz tili'), ielts: 'IELTS', cefr: 'CEFR', sat: 'SAT', speaking: L('Gapirish'), work: L('Ish'), travel: L('Sayohat'), school: L('Maktab') };

/** Lidlar (operator / admin): rozilik bilan qoldirilgan raqamlar, maqsad va daraja, obuna holati; holat va izoh; CSV. */
export function LeadsPanel() {
  const [list, setList] = useState<Lead[] | null>(null);
  const [filter, setFilter] = useState('');
  const [msg, setMsg] = useState('');
  const load = async () => { try { setList((await call<{ leads: Lead[] }>(`/api/staff/leads${filter ? `?status=${filter}` : ''}`)).leads); } catch (e) { setMsg((e as Error).message); } };
  useEffect(() => { void load(); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = async (l: Lead, patch: { status?: string; note?: string }) => { try { await call('/api/staff/leads', { method: 'POST', body: JSON.stringify({ playerId: l.playerId, ...patch }) }); await load(); } catch (e) { setMsg((e as Error).message); } };
  const csv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['nickname', 'phone', 'goal', 'level', 'minutes', 'status', 'note', 'signed_up', 'last_active', 'xp', 'subscribed_until', 'payments'];
    const rows = (list ?? []).map((l) => [l.nickname, l.phone, l.goal, l.level, l.minutes, l.status, l.note, new Date(l.signedUpAt).toISOString(), new Date(l.lastActiveAt).toISOString(), l.xp, l.subscribedUntil ? new Date(l.subscribedUntil).toISOString() : '', l.paidCount].map(esc).join(','));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([[head.join(','), ...rows].join('\n')], { type: 'text/csv' })); a.download = `sellzen-leads-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };
  const now = Date.now();
  return (
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>{L('Lidlar')} {list && <span className="pill">{list.length}</span>}</h3>
        <div className="row">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={L('Holat')}><option value="">{L('Hammasi')}</option>{Object.entries(LEAD_UZ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <button className="btn sm" onClick={csv} disabled={!list?.length}>{L('CSV')}</button>
        </div>
      </div>
      {msg && <p className="notice">{msg}</p>}
      {list && (list.length === 0 ? <p className="muted">{L('Hali lid yo‘q.')}</p> : (
        <div className="table-scroll"><table className="data wrap"><thead><tr><th>{L('O‘quvchi')}</th><th>{L('Telefon')}</th><th>{L('Maqsad')}</th><th>{L('Holat')}</th><th>{L('Izoh')}</th></tr></thead>
          <tbody>{list.map((l) => (
            <tr key={l.playerId}>
              <td><b>{l.nickname}</b><br /><small className="muted">{fmtDateTime(l.signedUpAt)} · {l.xp} {L('XP')}{l.subscribedUntil && l.subscribedUntil > now ? ` · ${L('obuna')} ${fmtDate(l.subscribedUntil)}` : ''}</small></td>
              <td><a href={`tel:${l.phone}`}>{l.phone}</a>{l.source === 'telegram' && <><br /><small className="muted">{L('Telegram ✓')}</small></>}</td>
              <td>{l.goal ? GOAL_UZ[l.goal] ?? l.goal : '—'}{l.level && ` · ${l.level}`}{l.minutes && <><br /><small className="muted">{L('{0} daq/kun', [l.minutes])}</small></>}</td>
              <td><select value={l.status} onChange={(e) => void set(l, { status: e.target.value })} aria-label={L('Holat')}>{Object.entries(LEAD_UZ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>{l.handledBy && <><br /><small className="muted">{l.handledBy}</small></>}</td>
              <td><input defaultValue={l.note ?? ''} placeholder={L('Izoh')} onBlur={(e) => { if (e.target.value !== (l.note ?? '')) void set(l, { note: e.target.value }); }} style={{ ...inputStyle, width: '100%' }} /></td>
            </tr>
          ))}</tbody></table></div>
      ))}
    </section>
  );
}

interface AuditRow { id: number; ts: number; action: string; target: string | null; actor: string | null }
const ACTION_UZ: Record<string, string> = {
  'settings.update': L('Limit yoki narx o‘zgartirildi'), 'subscription.grant': L('Qo‘lda obuna berildi'), 'role.set': L('Rol o‘zgartirildi'),
  'cert.revoke': L('Sertifikat bekor qilindi'), 'cert.rule.update': L('Sertifikat mezoni o‘zgartirildi'), 'cert.settings.update': L('Sertifikat dizayni o‘zgartirildi'),
  'campaign.create': L('Kampaniya yaratildi'), 'campaign.update': L('Kampaniya o‘zgartirildi'), 'creator.post.review': L('Hamkor posti tekshirildi'),
  'creator.flag.resolve': L('Gumonli holat yopildi'), 'creator.ledger.manual': L('Mukofot daftariga qo‘lda yozuv'), 'creator.ledger.paid': L('Hamkorga to‘lov belgilandi'),
  'creator.refund': L('Qaytarish qayd etildi'), 'creator.profile': L('Hamkor profili o‘zgartirildi'), 'creator.export': L('Hamkorlar CSV yuklab olindi'),
  'reward.rule.create': L('Mukofot qoidasi yaratildi'), 'reward.rule.update': L('Mukofot qoidasi o‘zgartirildi'), 'reward.rule.enable': L('Mukofot qoidasi yoqildi'), 'reward.rule.disable': L('Mukofot qoidasi o‘chirildi'),
};

/** Kim, qachon, nimani o'zgartirdi — barcha admin amallari (limitlar, obuna, rollar, sertifikatlar, hamkorlar). */
export function AuditPanel() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [msg, setMsg] = useState('');
  const [labels, setLabels] = useState<Record<string, string>>({});
  useEffect(() => {
    void call<{ audit: AuditRow[] }>('/api/certadmin/audit?limit=100').then((j) => setRows(j.audit)).catch((e: Error) => setMsg(e.message));
    void call<{ items: { key: string; label: string }[] }>('/api/admin/settings').then((j) => setLabels(Object.fromEntries(j.items.map((x) => [x.key, L(x.label)])))).catch(() => undefined);
  }, []);
  const target = (a: AuditRow) => (a.action === 'settings.update' && a.target ? a.target.split(',').map((k) => labels[k] ?? k).join('; ') : a.target);
  return (
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Amallar jurnali')}</h3>
      {msg && <p className="notice">{msg}</p>}
      {rows && (rows.length === 0 ? <p className="muted">{L('Hali yozuv yo‘q.')}</p> : (
        <div className="table-scroll"><table className="data wrap"><thead><tr><th>{L('Vaqt')}</th><th>{L('Kim')}</th><th>{L('Amal')}</th></tr></thead>
          <tbody>{rows.map((a) => <tr key={a.id}><td><small>{new Date(a.ts).toLocaleString('ru-RU')}</small></td><td>{a.actor ?? L('tizim')}</td><td>{ACTION_UZ[a.action] ?? a.action}{a.target && <><br /><small className="muted">{target(a)}</small></>}</td></tr>)}</tbody></table></div>
      ))}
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
    case 'payment': return `${L('To‘lovga urindi')}: ${TRACK_UZ[a ?? ''] ?? a} · ${b} ${L('kun')} · ${fmtSum(Number(c))} · ${PAY_ST[d ?? ''] ?? d}${f ? ` (${f})` : ''}`;
    case 'paid': return `${L('To‘lov qabul qilindi')}: ${TRACK_UZ[a ?? ''] ?? a} · ${b} ${L('kun')} · ${fmtSum(Number(c))}`;
    case 'grant': return `${L('Qo‘lda obuna berildi')} ${(c ?? '') || ''}`.trim() + (b ? ` — ${b}` : '');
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
  useEffect(() => {
    let dead = false;
    const load = () => void call<Online>('/api/admin/online').then((j) => { if (!dead) { setD(j); setErr(''); } }).catch((e: Error) => { if (!dead) setErr(e.message); });
    load(); const iv = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 10_000);
    return () => { dead = true; clearInterval(iv); };
  }, []);
  return (
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Hozir onlayn')}</h3>
      <p className="muted" style={{ fontSize: 13 }}>{L('Oxirgi 90 soniyada ilovada bo‘lganlar. Mehmonlar anonim sanaladi.')}</p>
      {err && <p className="notice">{err}</p>}
      {d && (
        <>
          <div className="kpis" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '8px 0' }}>
            <div className="kpi2"><span>{L('Jami onlayn')}</span><b style={{ fontSize: 26 }}>{d.total}</b></div>
            <div className="kpi2"><span>{L('Kirgan o‘quvchilar')}</span><b style={{ fontSize: 26 }}>{d.users}</b></div>
            <div className="kpi2"><span>{L('Mehmonlar')}</span><b style={{ fontSize: 26 }}>{d.guests}</b></div>
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {Object.entries(d.bySection).sort((a, b) => b[1] - a[1]).map(([k, n]) => <span key={k} className="badge on">{SECTION_UZ[k] ?? k}: {n}</span>)}
            {d.total === 0 && <span className="muted">{L('Hozir hech kim yo‘q.')}</span>}
          </div>
          {d.list.length > 0 && (
            <div style={{ marginTop: 10 }}><div className="table-scroll"><table className="data"><thead><tr><th>{L('Laqab')}</th><th>{L('Bo‘lim')}</th><th>{L('Shu bo‘limda')}</th><th>{L('Onlayn')}</th></tr></thead>
              <tbody>{d.list.map((u) => <tr key={u.playerId}><td><b>{u.nickname}</b></td><td>{SECTION_UZ[u.section] ?? u.section}<br /><small className="muted">{u.route}</small></td><td>{dur(u.inRouteFor)}</td><td>{dur(u.onlineFor)}</td></tr>)}</tbody></table></div></div>
          )}
        </>
      )}
    </section>
  );
}
