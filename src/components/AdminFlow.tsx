// Foydalanuvchi oqimi: ro'yxatdan o'tishdan to'lovgacha qayerda to'xtab qolishadi, qayerdan chiqib ketishadi (server/flowReport.ts).
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { L } from '../i18n';
import { AdminTable, PanelHead } from './AdminTable';

interface FlowStep { key: string; label: string; users: number; pct: number | null; dropPct: number | null }
interface Flow {
  days: number; signups: number; steps: FlowStep[];
  biggestLeak: { from: string; to: string; lost: number; dropPct: number } | null;
  churn: { eligible: number; gone: number; goneNoActivity: number; byActiveDays: { bucket: string; users: number }[]; lastSource: { source: string; users: number }[] };
  lessons: { started: number; finished: number; completionPct: number | null };
  walls: { hits: number; users: number; byCourse: { course: string; users: number }[]; thenPricing: number; thenPaid: number };
  ai: { tutorUsers: number; evalUsers: number; byFeature: { feature: string; users: number }[] };
  games: { started: number; finished: number; registered: number; guests: number; byGame: { game: string; started: number; finished: number }[] };
  exits: { section: string; visits: number; shortVisits: number; avgSec: number }[];
  timeBySection: { section: string; minutes: number; users: number }[];
  payments: { status: string; attempts: number; users: number }[];
  guest: { key: string; unique: number }[];
}

async function call<T>(path: string): Promise<T> {
  const r = await fetch(path, { headers: { 'x-token': getAccount()?.token ?? '' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? L('Xato {0}', [r.status]));
  return j as T;
}
const SECTION_UZ: Record<string, string> = { home: L('Bosh sahifa'), learn: L('Darslar'), lang: L('Til kurslari'), coach: L('Sellzen ustoz'), exam: L('Imtihon'), pricing: L('Tariflar/to‘lov'), profile: L('Profil'), games: L('O‘yinlar'), mistakes: L('Xatolar'), auth: L('Kirish/ro‘yxat'), admin: L('Admin'), groups: L('Guruhlar'), partners: L('Hamkorlik'), support: L('Yordam'), other: L('Boshqa') };
const SOURCE_UZ: Record<string, string> = { lesson: L('Dars'), mock: L('Mock'), placement: L('Daraja testi'), daily: L('Kunlik reja'), game: L('O‘yin'), '(hech narsa)': L('Hech narsa qilmagan') };
const GUEST_UZ: Record<string, string> = { landing_view: L('Bosh sahifani ko‘rdi'), signup_start: L('Ro‘yxatni boshladi'), login_widget_missing: L('Telegram kirish oynasi chiqmadi'), placement_start: L('Daraja testini boshladi'), placement_done: L('Daraja testini tugatdi'), mock_guest_start: L('Mehmon mock boshladi'), mock_guest_submit: L('Mehmon mock topshirdi'), mock_guest_signup_click: L('Natija uchun ro‘yxatga bosdi'), mock_guest_unlocked: L('Natijasini ochdi'), pricing_view: L('Tariflarni ko‘rdi'), checkout_start: L('To‘lovni boshladi') };
const PAY_UZ: Record<string, string> = { success: L('to‘langan'), pending: L('kutilmoqda'), prepared: L('kutilmoqda'), cancel: L('bekor'), cancelled: L('bekor'), expired: L('muddati o‘tgan'), error: L('xato') };
const Bar = ({ pct, tone = 'var(--brand)' }: { pct: number; tone?: string }) => <span style={{ display: 'inline-block', height: 10, width: `${Math.max(2, Math.min(100, pct))}%`, background: tone, borderRadius: 5, verticalAlign: 'middle' }} />;
const pc = (x: number | null): string => (x === null ? '—' : `${x}%`);
const share = (a: number, b: number): string => (b > 0 ? `${Math.round((100 * a) / b)}%` : '—');

export function FlowPanel() {
  const [days, setDays] = useState(30);
  const [d, setD] = useState<Flow | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { setErr(''); setD(null); void call<Flow>(`/api/admin/flow?days=${days}`).then(setD).catch((e: Error) => setErr(e.message)); }, [days]);
  const max = d?.steps[0]?.users || 1;
  return (
    <>
      <section className="card">
        <PanelHead title={L('Ro‘yxatdan to‘lovgacha')} sub={L('Shu davrda ro‘yxatdan o‘tganlar (xodimlar va o‘chirilgan hisoblarsiz). Har qadam — nechta o‘quvchi yetib keldi va oldingi qadamdan qancha tushib qoldi.')}>
          <label className="atool-f"><span>{L('Davr')}</span><select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90].map((p) => <option key={p} value={p}>{L('Oxirgi {0} kun', [p])}</option>)}</select></label>
        </PanelHead>
        {err && <p className="notice">{err}</p>}
        {!d && !err && <p className="muted">{L('Yuklanmoqda…')}</p>}
        {d && <>
          {d.biggestLeak && <p className="notice"><b>{L('Eng katta yo‘qotish')}:</b> {L(d.biggestLeak.from)} → {L(d.biggestLeak.to)}: −{d.biggestLeak.lost} ({d.biggestLeak.dropPct}%)</p>}
          <AdminTable rows={d.steps} rowKey={(s) => s.key} empty={L('Hali ma’lumot yo‘q.')} cols={[
            { key: 'l', label: L('Qadam'), primary: true, value: (s) => L(s.label) },
            { key: 'u', label: L('O‘quvchi'), align: 'right', value: (s) => s.users, render: (s) => <b>{s.users}</b> },
            { key: 'b', label: '', value: (s) => s.users, render: (s) => <Bar pct={(100 * s.users) / max} /> },
            { key: 'p', label: L('Ro‘yxatdan'), align: 'right', value: (s) => s.pct ?? -1, render: (s) => pc(s.pct) },
            { key: 'd', label: L('Tushib qoldi'), align: 'right', value: (s) => s.dropPct ?? -1, render: (s) => (s.dropPct ? <span style={{ color: s.dropPct >= 50 ? 'var(--danger, #c0392b)' : undefined }}>−{s.dropPct}%</span> : '—') },
          ]} />
        </>}
      </section>
      {d && <div className="dash2">
        <section className="card">
          <PanelHead title={L('Kim ketib qoldi')} sub={L('Kamida 7 kun oldin ro‘yxatdan o‘tib, oxirgi 7 kunda hech narsa qilmaganlar.')} />
          <p><b>{d.churn.gone}</b> / {d.churn.eligible} ({share(d.churn.gone, d.churn.eligible)}) · {L('umuman mashq qilmaganlar')}: <b>{d.churn.goneNoActivity}</b></p>
          <AdminTable rows={d.churn.byActiveDays} rowKey={(r) => r.bucket} empty="—" cols={[
            { key: 'b', label: L('Ketishdan oldin faol kunlar'), primary: true, value: (r) => r.bucket },
            { key: 'u', label: L('O‘quvchi'), align: 'right', value: (r) => r.users },
          ]} />
          <AdminTable rows={d.churn.lastSource} rowKey={(r) => r.source} empty="—" cols={[
            { key: 's', label: L('Oxirgi qilgan ishi'), primary: true, value: (r) => SOURCE_UZ[r.source] ?? r.source },
            { key: 'u', label: L('O‘quvchi'), align: 'right', value: (r) => r.users },
          ]} />
        </section>
        <section className="card">
          <PanelHead title={L('Bepul chegara va to‘lov')} sub={L('Bepul limitga yetganlar keyin nima qildi.')} />
          <p>{L('Chegaraga yetdi')}: <b>{d.walls.users}</b> ({d.walls.hits} {L('marta')}) · {L('keyin tariflarni ko‘rdi')}: <b>{d.walls.thenPricing}</b> ({share(d.walls.thenPricing, d.walls.users)}) · {L('keyin to‘ladi')}: <b>{d.walls.thenPaid}</b> ({share(d.walls.thenPaid, d.walls.users)})</p>
          <AdminTable rows={d.payments} rowKey={(r) => r.status} empty="—" cols={[
            { key: 's', label: L('To‘lov urinishi'), primary: true, value: (r) => PAY_UZ[r.status] ?? r.status },
            { key: 'a', label: L('Marta'), align: 'right', value: (r) => r.attempts },
            { key: 'u', label: L('O‘quvchi'), align: 'right', value: (r) => r.users },
          ]} />
          <p className="muted" style={{ fontSize: 13 }}>{L('Darslar: {0} kishi boshladi, {1} kishi tugatdi ({2}).', [d.lessons.started, d.lessons.finished, pc(d.lessons.completionPct)])}</p>
        </section>
      </div>}
      {d && <div className="dash2">
        <section className="card">
          <PanelHead title={L('Qayerdan chiqib ketishadi')} sub={L('Tashrif oxirgi bo‘lgan bo‘lim; «qisqa» — 30 soniyadan kam qolgan.')} />
          <AdminTable rows={d.exits} rowKey={(r) => r.section} empty={L('Hali ma’lumot yo‘q.')} initialSort={{ key: 'v', dir: 'desc' }} cols={[
            { key: 's', label: L('Bo‘lim'), primary: true, value: (r) => SECTION_UZ[r.section] ?? r.section },
            { key: 'v', label: L('Tashrif'), align: 'right', value: (r) => r.visits },
            { key: 'q', label: L('Qisqa'), align: 'right', value: (r) => r.shortVisits, render: (r) => `${r.shortVisits} (${share(r.shortVisits, r.visits)})` },
            { key: 'a', label: L('O‘rtacha'), align: 'right', value: (r) => r.avgSec, render: (r) => L('{0} soniya', [r.avgSec]) },
          ]} />
        </section>
        <section className="card">
          <PanelHead title={L('AI ustoz va o‘yinlar')} sub={L('Qaysi qo‘shimcha bo‘limlardan haqiqatan foydalanishadi.')} />
          <p>{L('AI ustoz')}: <b>{d.ai.tutorUsers}</b> · {L('AI baholash')}: <b>{d.ai.evalUsers}</b> · {L('O‘yinlar')}: <b>{d.games.started}</b> {L('boshlandi')}, <b>{d.games.finished}</b> {L('tugadi')} ({L('mehmon')}: {d.games.guests})</p>
          <AdminTable rows={d.games.byGame} rowKey={(r) => r.game} empty="—" cols={[
            { key: 'g', label: L('O‘yin'), primary: true, value: (r) => r.game },
            { key: 's', label: L('Boshlandi'), align: 'right', value: (r) => r.started },
            { key: 'f', label: L('Tugadi'), align: 'right', value: (r) => r.finished, render: (r) => `${r.finished} (${share(r.finished, r.started)})` },
          ]} />
          {d.guest.length > 0 && <AdminTable rows={d.guest} rowKey={(r) => r.key} empty="—" cols={[
            { key: 'k', label: L('Mehmonlar (anonim)'), primary: true, value: (r) => GUEST_UZ[r.key] ?? r.key },
            { key: 'u', label: L('Noyob'), align: 'right', value: (r) => r.unique },
          ]} />}
        </section>
      </div>}
    </>
  );
}
