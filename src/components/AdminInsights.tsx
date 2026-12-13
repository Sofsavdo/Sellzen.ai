// Admin: faollik tahlili (soatlar, sessiya uzunligi, bo'limlar) va moliya (AI xarajat, daromad, foyda/zarar, prognoz).
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { fmtSum } from '../lib/pay';
import { L } from '../i18n';
import { AdminTable } from './AdminTable';

async function call<T>(path: string): Promise<T> {
  const r = await fetch(path, { headers: { 'x-token': getAccount()?.token ?? '' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? L('Xato {0}', [r.status]));
  return j as T;
}
const SECTION_UZ: Record<string, string> = { home: L('Bosh sahifa'), learn: L('Darslar'), lang: L('Til kurslari'), coach: L('Sellzen ustoz'), exam: L('Imtihon'), pricing: L('Tariflar/to‘lov'), profile: L('Profil'), games: L('O‘yinlar'), mistakes: L('Xatolar'), auth: L('Kirish/ro‘yxat'), admin: L('Admin'), groups: L('Guruhlar'), partners: L('Hamkorlik'), support: L('Yordam'), other: L('Boshqa') };
const WEEKDAY_UZ = [L('Dushanba'), L('Seshanba'), L('Chorshanba'), L('Payshanba'), L('Juma'), L('Shanba'), L('Yakshanba')];
const mmss = (s: number): string => (s < 60 ? L('{0} soniya', [s]) : L('{0} daqiqa', [Math.round(s / 60)]));
const usd = (n: number): string => `$${n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n.toFixed(3)}`;
const sign = (n: number): string => (n < 0 ? '−' : '') + fmtSum(Math.abs(n));
const Bar = ({ pct, tone = 'var(--brand)' }: { pct: number; tone?: string }) => <span style={{ display: 'inline-block', height: 10, width: `${Math.max(2, Math.min(100, pct))}%`, background: tone, borderRadius: 5, verticalAlign: 'middle' }} />;
const PERIODS = [1, 7, 30, 90];
const Kpi = ({ label, value, tone }: { label: string; value: string; tone?: string }) => <div className="kpi2"><span>{label}</span><b style={{ fontSize: 22, color: tone }}>{value}</b></div>;

interface Activity { days: number; totals: { users: number; guests: number; minutes: number; sessions: number; avgSessionSec: number }; byHour: { hour: number; users: number; minutes: number }[]; byWeekday: { weekday: number; users: number; minutes: number }[]; byDay: { day: string; users: number; guests: number; minutes: number; sessions: number; avgSessionSec: number }[]; sections: { section: string; minutes: number; users: number; sharePct: number; avgSecPerUser: number }[]; dwell: { bucket: string; sessions: number; sharePct: number }[]; exits: { section: string; sessions: number; shortSessions: number }[]; lingerers: { section: string; sessions: number }[]; weekly: { weekStart: string; users: number; minutes: number; minutesPerUser: number }[] }

/** Qaysi soatlarda faol, qancha qoladi, qayerda ushlanib qoladi va qayerdan ketadi. */
export function ActivityPanel() {
  const [days, setDays] = useState(1);
  const [d, setD] = useState<Activity | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { setErr(''); void call<Activity>(`/api/admin/activity?days=${days}`).then(setD).catch((e: Error) => setErr(e.message)); }, [days]);
  const maxH = Math.max(1, ...(d?.byHour.map((h) => h.users) ?? [1]));
  const maxW = Math.max(1, ...(d?.byWeekday.map((h) => h.users) ?? [1]));
  const sess = Math.max(1, d?.totals.sessions ?? 1);
  return (
    <>
      <section className="card">
        <h3 style={{ marginTop: 0 }}>{L('Faollik tahlili')}</h3>
        <p className="muted" style={{ fontSize: 13 }}>{L('Ma’lumot yangi versiya ishga tushgandan boshlab yig‘iladi (Toshkent vaqti). Sessiya — 5 daqiqadan ko‘p jim qolmagan tashrif.')}</p>
        <div className="atool"><label className="atool-f"><span>{L('Davr')}</span><select value={days} onChange={(e) => setDays(Number(e.target.value))}>{PERIODS.map((p) => <option key={p} value={p}>{p === 1 ? L('Bugun') : L('Oxirgi {0} kun', [p])}</option>)}</select></label></div>
        {err && <p className="notice">{err}</p>}
        {d && <div className="kpis" style={{ margin: '10px 0' }}>
          <Kpi label={L('Kirgan o‘quvchilar')} value={String(d.totals.users)} /><Kpi label={L('Mehmonlar')} value={String(d.totals.guests)} /><Kpi label={L('Sessiyalar')} value={String(d.totals.sessions)} />
          <Kpi label={L('O‘rtacha sessiya')} value={mmss(d.totals.avgSessionSec)} /><Kpi label={L('Jami vaqt')} value={L('{0} daqiqa', [d.totals.minutes])} />
        </div>}
      </section>
      {d && <>
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Soatlar bo‘yicha faollik (Toshkent vaqti)')}</h3>
          <div className="table-scroll"><table className="data"><thead><tr><th>{L('Soat')}</th><th>{L('Odam')}</th><th /><th>{L('Daqiqa')}</th></tr></thead>
            <tbody>{d.byHour.map((h) => <tr key={h.hour}><td>{String(h.hour).padStart(2, '0')}:00</td><td>{h.users}</td><td style={{ width: '55%' }}><Bar pct={(100 * h.users) / maxH} /></td><td>{h.minutes}</td></tr>)}</tbody></table></div>
        </section>
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Hafta kunlari bo‘yicha')}</h3>
          <div className="table-scroll"><table className="data"><thead><tr><th>{L('Kun')}</th><th>{L('Odam')}</th><th /><th>{L('Daqiqa')}</th></tr></thead>
            <tbody>{d.byWeekday.map((h) => <tr key={h.weekday}><td>{WEEKDAY_UZ[h.weekday]}</td><td>{h.users}</td><td style={{ width: '55%' }}><Bar pct={(100 * h.users) / maxW} tone="var(--ok)" /></td><td>{h.minutes}</td></tr>)}</tbody></table></div>
        </section>
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Qancha ushlanib qoladi')}</h3>
          <p className="muted" style={{ fontSize: 13 }}>{L('Sessiyalar uzunligi (daqiqa) bo‘yicha taqsimot.')}</p>
          <div className="table-scroll"><table className="data"><thead><tr><th>{L('Daqiqa')}</th><th>{L('Sessiyalar')}</th><th /><th>%</th></tr></thead>
            <tbody>{d.dwell.map((b) => <tr key={b.bucket}><td>{b.bucket}</td><td>{b.sessions}</td><td style={{ width: '55%' }}><Bar pct={(100 * b.sessions) / sess} /></td><td>{b.sharePct}%</td></tr>)}</tbody></table></div>
          {d.lingerers.length > 0 && <><h4>{L('5 daqiqadan ko‘p qolganlar — asosan qayerda')}</h4><div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>{d.lingerers.map((x) => <span key={x.section} className="badge on">{SECTION_UZ[x.section] ?? x.section}: {x.sessions}</span>)}</div></>}
        </section>
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Bo‘limlar bo‘yicha vaqt')}</h3>
          <div className="table-scroll"><table className="data"><thead><tr><th>{L('Bo‘lim')}</th><th>{L('Daqiqa')}</th><th>%</th><th>{L('Odam')}</th><th>{L('Odamga o‘rtacha')}</th></tr></thead>
            <tbody>{d.sections.map((s) => <tr key={s.section}><td>{SECTION_UZ[s.section] ?? s.section}</td><td>{s.minutes}</td><td>{s.sharePct}%</td><td>{s.users}</td><td>{mmss(s.avgSecPerUser)}</td></tr>)}</tbody></table></div>
        </section>
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Qayerdan chiqib ketishadi')}</h3>
          <p className="muted" style={{ fontSize: 13 }}>{L('Sessiya oxirgi bo‘lgan bo‘lim; «tez ketdi» — 1 daqiqadan kam qolganlar.')}</p>
          <div className="table-scroll"><table className="data"><thead><tr><th>{L('Bo‘lim')}</th><th>{L('Sessiyalar')}</th><th>{L('Tez ketdi')}</th></tr></thead>
            <tbody>{d.exits.map((x) => <tr key={x.section}><td>{SECTION_UZ[x.section] ?? x.section}</td><td>{x.sessions}</td><td>{x.shortSessions}</td></tr>)}</tbody></table></div>
        </section>
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Kunlar va haftalar')}</h3>
          <div className="table-scroll"><table className="data"><thead><tr><th>{L('Kun')}</th><th>{L('O‘quvchi')}</th><th>{L('Mehmon')}</th><th>{L('Sessiya')}</th><th>{L('O‘rtacha sessiya')}</th><th>{L('Daqiqa')}</th></tr></thead>
            <tbody>{[...d.byDay].reverse().map((x) => <tr key={x.day}><td>{x.day}</td><td>{x.users}</td><td>{x.guests}</td><td>{x.sessions}</td><td>{x.sessions ? mmss(x.avgSessionSec) : '—'}</td><td>{x.minutes}</td></tr>)}</tbody></table></div>
          {d.weekly.length > 0 && <div style={{ marginTop: 12 }}><div className="table-scroll"><table className="data"><thead><tr><th>{L('Hafta boshi')}</th><th>{L('Odam')}</th><th>{L('Daqiqa')}</th><th>{L('Odamga daqiqa')}</th></tr></thead>
            <tbody>{d.weekly.map((w) => <tr key={w.weekStart}><td>{w.weekStart}</td><td>{w.users}</td><td>{w.minutes}</td><td>{w.minutesPerUser}</td></tr>)}</tbody></table></div></div>}
        </section>
      </>}
    </>
  );
}

interface UserCost { playerId: number | null; nickname: string; paid: boolean; today: number; week: number; month: number; period: number; allTime: number; events: number; topFeature: string | null; joinedAt: number | null; revenueUzs: number }
interface FeatureCost { feature: string; cost: number; events: number; users: number; costPerUser: number; freeCost: number; paidCost: number }
interface Costs { days: number; totals: { period: number; today: number; week: number; month: number; freeCost: number; paidCost: number; freeSharePct: number; users: number }; users: UserCost[]; features: FeatureCost[]; allFeatures: string[] }
interface Scn { rev: number; cost: number; fixed: number; profit: number }
interface Fin { days: number; usdRate: number; series: { day: string; revenueUzs: number; payments: number; aiUsd: number; aiUzs: number; profitUzs: number; dau: number; costPerDauUzs: number; revenuePerDauUzs: number }[]; totals: { revenueUzs: number; aiUzs: number; aiUsd: number; fixedUzs: number; profitUzs: number; payments: number; payers: number; lossDays: number; profitDays: number; avgDau: number; revenuePerDauUzs: number; costPerDauUzs: number }; forecast: { basis: { daysUsed: number; avgRevPerDay: number; avgCostPerDay: number; weeklyGrowthRev: number; weeklyGrowthCost: number; confidence: 'low' | 'medium' | 'good' }; horizons: { days: number; conservative: Scn; base: Scn; optimistic: Scn }[] }; trackingSince: string | null }
const ls = (k: string, d: string): string => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lset = (k: string, v: string): void => { try { localStorage.setItem(k, v); } catch { /* */ } };
const FEATURE_UZ: Record<string, string> = { live: L('Ovozli ustoz (Live)'), coach: L('Matnli ustoz'), tts: L('Ovoz berish (TTS)'), stt: L('Ovoz tanish (STT)'), speaking: L('Speaking baho'), writing: L('Writing baho'), support: L('Yordam chati'), translate: L('Tarjima') };
const featName = (f: string): string => FEATURE_UZ[f] ?? f;

/** AI xarajat (kim, qancha, qaysi funksiya), kunlik foyda/zarar va 1/3/6 oylik prognoz. */
export function FinancePanel() {
  const [days, setDays] = useState(30);
  const [rate, setRate] = useState(ls('admin.usdRate', '12700'));
  const [fixed, setFixed] = useState(ls('admin.fixedMonthly', '0'));
  const [plan, setPlan] = useState<'all' | 'free' | 'paid'>('all');
  const [feature, setFeature] = useState('');
  const [q, setQ] = useState('');
  const [fin, setFin] = useState<Fin | null>(null);
  const [costs, setCosts] = useState<Costs | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    lset('admin.usdRate', rate); lset('admin.fixedMonthly', fixed);
    const t = setTimeout(() => { setErr(''); void call<Fin>(`/api/admin/finance?days=${days}&rate=${encodeURIComponent(rate)}&fixed=${encodeURIComponent(fixed)}`).then(setFin).catch((e: Error) => setErr(e.message)); }, 400);
    return () => clearTimeout(t);
  }, [days, rate, fixed]);
  useEffect(() => { const t = setTimeout(() => void call<Costs>(`/api/admin/costs?days=${days}&plan=${plan}&feature=${encodeURIComponent(feature)}&q=${encodeURIComponent(q)}`).then(setCosts).catch((e: Error) => setErr(e.message)), 300); return () => clearTimeout(t); }, [days, plan, feature, q]);
  const toUzs = (u: number): number => Math.round(u * (Number(rate) || 0));
  const conf = { low: L('past (ma’lumot kam)'), medium: L('o‘rtacha'), good: L('yaxshi') };
  return (
    <>
      <section className="card">
        <h3 style={{ marginTop: 0 }}>{L('Moliya: daromad, xarajat, foyda')}</h3>
        <p className="muted" style={{ fontSize: 13 }}>{L('Daromad — muvaffaqiyatli to‘lovlar (to‘langan kuni). AI xarajat — haqiqiy sarf, dollarda; so‘mga siz kiritgan kurs bo‘yicha aylantiriladi. Boshqa xarajatlar (hosting, reklama) ni oylik summada kiriting.')}</p>
        <div className="atool">
          <label className="atool-f"><span>{L('Davr')}</span><select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90, 180].map((p) => <option key={p} value={p}>{L('Oxirgi {0} kun', [p])}</option>)}</select></label>
          <label className="atool-f"><span>{L('1 $ = so‘m')}</span><input inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value.replace(/\D/g, ''))} /></label>
          <label className="atool-f"><span>{L('Boshqa xarajat, so‘m/oy')}</span><input inputMode="numeric" value={fixed} onChange={(e) => setFixed(e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        {err && <p className="notice">{err}</p>}
        {fin && <div className="kpis" style={{ margin: '12px 0' }}>
          <Kpi label={L('Daromad')} value={fmtSum(fin.totals.revenueUzs)} /><Kpi label={L('AI xarajat')} value={`${fmtSum(fin.totals.aiUzs)} (${usd(fin.totals.aiUsd)})`} />
          <Kpi label={L('Foyda / zarar')} value={sign(fin.totals.profitUzs)} tone={fin.totals.profitUzs < 0 ? 'var(--bad)' : 'var(--ok)'} />
          <Kpi label={L('To‘lovlar / to‘lovchilar')} value={`${fin.totals.payments} / ${fin.totals.payers}`} /><Kpi label={L('Zarar / foyda kunlari')} value={`${fin.totals.lossDays} / ${fin.totals.profitDays}`} />
          <Kpi label={L('O‘rtacha kunlik faol (DAU)')} value={String(fin.totals.avgDau)} /><Kpi label={L('Bitta faolga daromad / xarajat')} value={`${fmtSum(fin.totals.revenuePerDauUzs)} / ${fmtSum(fin.totals.costPerDauUzs)}`} />
        </div>}
        {fin && fin.trackingSince && <p className="muted" style={{ fontSize: 12.5 }}>{L('Faol foydalanuvchilar soni {0} dan beri hisoblanadi.', [fin.trackingSince])}</p>}
      </section>
      {fin && <>
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Prognoz (1 / 3 / 6 oy)')}</h3>
          <p className="muted" style={{ fontSize: 13 }}>{L('Taxmin, kafolat emas. Asos: oxirgi 14 kun o‘rtachasi; haftalik o‘sish oxirgi 7 kunni oldingi 7 kun bilan solishtirib topiladi. Daromad va xarajat alohida o‘sadi.')}</p>
          <p style={{ fontSize: 13.5 }}>{L('Asos: kuniga daromad {0}, AI xarajat {1}; haftalik o‘sish: daromad {2}%, xarajat {3}%. Ishonchlilik: {4} ({5} kun).', [fmtSum(fin.forecast.basis.avgRevPerDay), fmtSum(fin.forecast.basis.avgCostPerDay), fin.forecast.basis.weeklyGrowthRev, fin.forecast.basis.weeklyGrowthCost, conf[fin.forecast.basis.confidence], fin.forecast.basis.daysUsed])}</p>
          <div className="table-scroll"><table className="data"><thead><tr><th>{L('Muddat')}</th><th>{L('Senariy')}</th><th>{L('Daromad')}</th><th>{L('AI xarajat')}</th><th>{L('Boshqa xarajat')}</th><th>{L('Foyda / zarar')}</th></tr></thead>
            <tbody>{fin.forecast.horizons.flatMap((h) => ([['conservative', L('Pasimistik')], ['base', L('Asosiy')], ['optimistic', L('Optimistik')]] as const).map(([k, name], i) => { const s = h[k]; return <tr key={`${h.days}${k}`}><td>{i === 0 ? L('{0} oy', [h.days / 30]) : ''}</td><td>{name}</td><td>{fmtSum(s.rev)}</td><td>{fmtSum(s.cost)}</td><td>{fmtSum(s.fixed)}</td><td style={{ color: s.profit < 0 ? 'var(--bad)' : 'var(--ok)', fontWeight: 700 }}>{sign(s.profit)}</td></tr>; }))}</tbody></table></div>
        </section>
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Kunlik foyda / zarar')}</h3>
          <AdminTable rows={fin.series} rowKey={(s) => s.day} csv="sellzen-finance-daily" initialSort={{ key: 'd', dir: 'desc' }} cols={[
            { key: 'd', label: L('Kun'), primary: true, value: (s) => s.day, render: (s) => <b>{s.day}</b> },
            { key: 'r', label: L('Daromad'), align: 'right', value: (s) => s.revenueUzs, render: (s) => <>{fmtSum(s.revenueUzs)}{s.payments ? <span className="a-sub">{L('{0} ta to‘lov', [s.payments])}</span> : null}</> },
            { key: 'c', label: L('AI xarajat'), align: 'right', value: (s) => s.aiUzs, render: (s) => <>{fmtSum(s.aiUzs)}<span className="a-sub">{usd(s.aiUsd)}</span></> },
            { key: 'p', label: L('Foyda / zarar'), align: 'right', value: (s) => s.profitUzs, render: (s) => <b style={{ color: s.profitUzs < 0 ? 'var(--bad)' : 'var(--ok)' }}>{sign(s.profitUzs)}</b> },
            { key: 'a', label: L('Faol'), align: 'right', value: (s) => s.dau, render: (s) => s.dau || '—' },
            { key: 'rd', label: L('Faolga daromad'), align: 'right', hideMobile: true, value: (s) => s.revenuePerDauUzs, render: (s) => (s.dau ? fmtSum(s.revenuePerDauUzs) : '—') },
            { key: 'cd', label: L('Faolga xarajat'), align: 'right', hideMobile: true, value: (s) => s.costPerDauUzs, render: (s) => (s.dau ? fmtSum(s.costPerDauUzs) : '—') },
          ]} />
        </section>
      </>}
      <section className="card">
        <h3 style={{ marginTop: 0 }}>{L('AI xarajat: kim qancha sarflayapti')}</h3>
        <div className="atool">
          <label className="atool-search"><Search size={16} aria-hidden="true" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Laqab bo‘yicha qidirish')} aria-label={L('Laqab bo‘yicha qidirish')} /></label>
          <label className={`atool-f${plan !== 'all' ? ' on' : ''}`}><span>{L('Foydalanuvchi turi')}</span><select value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)}><option value="all">{L('Hammasi')}</option><option value="free">{L('Faqat bepul (to‘lamagan)')}</option><option value="paid">{L('Faqat to‘lovchilar')}</option></select></label>
          <label className={`atool-f${feature ? ' on' : ''}`}><span>{L('Funksiya')}</span><select value={feature} onChange={(e) => setFeature(e.target.value)}><option value="">{L('Hamma funksiyalar')}</option>{(costs?.allFeatures ?? []).map((f) => <option key={f} value={f}>{featName(f)}</option>)}</select></label>
        </div>
        {costs && <div className="kpis" style={{ margin: '12px 0' }}>
          <Kpi label={L('Bugun')} value={usd(costs.totals.today)} /><Kpi label={L('7 kun')} value={usd(costs.totals.week)} /><Kpi label={L('30 kun')} value={usd(costs.totals.month)} />
          <Kpi label={L('Tanlangan davr')} value={`${usd(costs.totals.period)} (${fmtSum(toUzs(costs.totals.period))})`} />
          <Kpi label={L('Bepul foydalanuvchilar xarajati (zarar)')} value={`${usd(costs.totals.freeCost)} · ${costs.totals.freeSharePct}%`} tone={costs.totals.freeCost > 0 ? 'var(--bad)' : undefined} />
        </div>}
        <AdminTable rows={costs ? costs.users : null} rowKey={(u) => `${u.playerId}:${u.nickname}`} csv="sellzen-ai-costs" initialSort={{ key: 'p', dir: 'desc' }} cols={[
          { key: 'n', label: L('Laqab'), primary: true, value: (u) => u.nickname, render: (u) => <><b>{u.nickname}</b> <span className={`tone tone-${u.paid ? 'ok' : 'mute'}`}>{u.paid ? L('to‘lovchi') : L('bepul')}</span></> },
          { key: 't', label: L('Bugun'), align: 'right', value: (u) => u.today, render: (u) => usd(u.today) },
          { key: 'w', label: L('7 kun'), align: 'right', hideMobile: true, value: (u) => u.week, render: (u) => usd(u.week) },
          { key: 'm', label: L('30 kun'), align: 'right', hideMobile: true, value: (u) => u.month, render: (u) => usd(u.month) },
          { key: 'p', label: L('Davr'), align: 'right', value: (u) => u.period, render: (u) => <b>{usd(u.period)}</b> },
          { key: 'a', label: L('Kirgandan beri'), align: 'right', value: (u) => u.allTime, render: (u) => <>{usd(u.allTime)}<span className="a-sub">{u.events} {L('so‘rov')}</span></> },
          { key: 'f', label: L('Eng ko‘p'), value: (u) => (u.topFeature ? featName(u.topFeature) : ''), render: (u) => (u.topFeature ? featName(u.topFeature) : '—') },
          { key: 'r', label: L('To‘lagan'), align: 'right', value: (u) => u.revenueUzs, render: (u) => (u.revenueUzs ? <>{fmtSum(u.revenueUzs)}<span className={`a-sub ${u.revenueUzs - toUzs(u.allTime) < 0 ? 'bad' : 'ok'}`}>{L('farq: {0}', [sign(u.revenueUzs - toUzs(u.allTime))])}</span></> : '—') },
        ]} />
      </section>
      {costs && costs.features.length > 0 && <section className="card">
        <h3 style={{ marginTop: 0 }}>{L('Qaysi funksiyaga talab yuqori va pul qayerga ketmoqda')}</h3>
        <div className="table-scroll"><table className="data"><thead><tr><th>{L('Funksiya')}</th><th>{L('Xarajat')}</th><th /><th>{L('So‘rovlar')}</th><th>{L('Odam')}</th><th>{L('Odamga')}</th><th>{L('Bepul (zarar)')}</th><th>{L('To‘lovchi')}</th></tr></thead>
          <tbody>{costs.features.map((f) => <tr key={f.feature}><td>{featName(f.feature)}</td><td><b>{usd(f.cost)}</b></td><td style={{ width: '20%' }}><Bar pct={(100 * f.cost) / Math.max(0.000001, costs.features[0]!.cost)} tone="var(--bad)" /></td><td>{f.events}</td><td>{f.users}</td><td>{usd(f.costPerUser)}</td><td style={{ color: f.freeCost > 0 ? 'var(--bad)' : undefined }}>{usd(f.freeCost)}</td><td>{usd(f.paidCost)}</td></tr>)}</tbody></table></div>
      </section>}
    </>
  );
}
