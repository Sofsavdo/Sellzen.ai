// Admin kabineti: analitika (Umumiy · O'sish · Natijalar · Tizim), lidlar, foydalanuvchilar, to'lovlar, xodimlar, sertifikatlar.
// Analitika yuklanmasa ham boshqa tablar ishlaydi (avval xato butun kabinetni to'sardi).
import { Activity, Award, BarChart3, Route, Clock, CreditCard, Wallet, Megaphone, MessageCircle, Phone, RefreshCw, Share2, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react';
import { CohortPanel, type Cohort2 } from '../components/AdminCohort';
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { fmtSum } from '../lib/pay';
import { CertAdmin } from '../components/CertAdmin';
import { SupportInbox } from '../components/SupportInbox';
import { CreatorAdmin } from '../components/CreatorAdmin';
import { ActivityPanel, FinancePanel } from '../components/AdminInsights';
import { AuditPanel, LeadsPanel, OnlinePanel, PaymentsPanel, StaffPanel, UsersPanel } from '../components/AdminOps';
import { LimitsPanel } from '../components/AdminLimits';
import { FlowPanel } from '../components/AdminFlow';
import { OwnPayPanel } from '../components/AdminPayOwn';
import { PromoCodesPanel } from '../components/AdminPromoCodes';
import { BroadcastPanel } from '../components/AdminBroadcast';
import { AdminTelegramGroups } from '../components/AdminTelegramGroups';
import { AdminTelegramPolls } from '../components/AdminTelegramPolls';
import { AdminContest } from '../components/AdminContest';
import { AdminInstagram } from '../components/AdminInstagram';
import { AdminTable } from '../components/AdminTable';
import { L, LANG_NAMES, LANGS } from '../i18n';
import { ARTICLES_DIR } from '../lib/articles';

interface Day { day: string; signups: number; active: number; paid: number; revenue: number; aiUsd: number }
interface Data {
  generatedAt: number;
  totals: { players: number; telegram: number; payingNow: number; subscribedNow?: number; dau: number; wau: number; mau: number; spanActive?: number };
  days: Day[]; retention: { cohort: number; d1: number | null; d7: number | null; d30: number | null };
  funnel: { step: string; n: number }[]; bySource: { source: string; events: number; xp: number }[];
  aiByFeature: { feature: string; usd: number }[]; revenue30: number; paid30: number;
  walls?: { walled: number; converted: number; rate: number | null; today: number };
  backup?: { enabled: boolean; keepDays: number; newestLocalAt: number | null; localCount: number; lastError: string | null; offsite: 'not_configured' | 'misconfigured' | 'configured'; lastOffsiteAt: number | null; lastOffsiteError: string | null; stale: boolean };
  growth?: { events: Record<string, { total: number; unique: number }>; visitors: { landing: number; signupStart: number; pricing: number; checkout: number; landingToSignupStartPct: number | null }; cohort: { signups: number; placement: number; lesson: number; mock: number; paid: number; renewed: number; placementPct: number | null; lessonPct: number | null; mockPct: number | null; paidPct: number | null }; previous: { signups: number; placement: number; lesson: number; mock: number; paid: number; renewed: number }; referredSignups: number; referredActivated: number; referredSharePct: number | null };
  cohort2?: Cohort2; definitions?: Record<string, string>;
  sources?: SourceRow[];
  sourcesLast?: SourceRow[];
  bands?: { learners: number; withBaseline: number; measured: number; avgGain: number | null; medianGain: number | null; shareHalf: number | null; shareOne: number | null; avgDays: number | null; officials: number; officialVsBaseline: number | null };
}

type Tab = 'stats' | 'flow' | 'online' | 'activity' | 'finance' | 'limits' | 'leads' | 'users' | 'payments' | 'staff' | 'creators' | 'certs' | 'inbox' | 'telegram' | 'social';
type Sub = 'overview' | 'growth' | 'results' | 'system';

const num = (n: number) => n.toLocaleString('ru-RU');
const pct = (v: number | null) => (v === null ? '—' : `${v}%`);
const signed = (v: number | null, d = 2) => (v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(d)}`);
/** Oldingi teng davrga nisbatan o'zgarish (foiz). */
function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (!prev) return null;
  const d = Math.round(((cur - prev) / prev) * 100);
  return <em className={`adelta ${d >= 0 ? 'up' : 'down'}`}>{d >= 0 ? '▲' : '▼'} {Math.abs(d)}%</em>;
}

/** Oddiy ustunli grafik (SVG): kunlik qiymatlar. */
function Bars({ days, pick, color, label, fmt = num }: { days: Day[]; pick: (d: Day) => number; color: string; label: string; fmt?: (n: number) => string }) {
  const vals = days.map(pick), max = Math.max(1, ...vals), W = 600, H = 110, bw = W / Math.max(1, vals.length);
  return (
    <figure className="abars">
      <figcaption>{label} <b>{fmt(vals.reduce((a, b) => a + b, 0))}</b></figcaption>
      <svg viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label={label}>
        {vals.map((v, i) => <rect key={i} x={i * bw + 1.5} y={H - (v / max) * H} width={Math.max(2, bw - 3)} height={Math.max(v ? 2 : 0, (v / max) * H)} rx="3" fill={color} opacity={i === vals.length - 1 ? 1 : 0.75}><title>{`${days[i]!.day}: ${fmt(v)}`}</title></rect>)}
        <text x="0" y={H + 14} fontSize="11" fill="currentColor" opacity=".6">{days[0]?.day.slice(5)}</text>
        <text x={W} y={H + 14} fontSize="11" fill="currentColor" opacity=".6" textAnchor="end">{days.at(-1)?.day.slice(5)}</text>
      </svg>
    </figure>
  );
}

/** Voronka: har bosqich — soni, birinchi bosqichga nisbatan ulushi va oldingi davr bilan farqi. */
function Funnel({ steps }: { steps: { label: string; n: number; prev?: number }[] }) {
  const top = Math.max(1, steps[0]?.n ?? 1);
  return (
    <div className="afunnel">
      {steps.map((s, i) => (
        <div key={s.label} className="afstep">
          <span>{s.label}</span>
          <div className="afbar"><i style={{ width: `${Math.max(s.n ? 2 : 0, (s.n / top) * 100)}%` }} /></div>
          <b>{num(s.n)}</b>
          <small>{i === 0 ? '' : `${Math.round((s.n / top) * 1000) / 10}%`}</small>
          <small>{s.prev !== undefined ? <Delta cur={s.n} prev={s.prev} /> : null}</small>
        </div>
      ))}
    </div>
  );
}

const SOURCE: Record<string, string> = { lesson: L('Darslar'), boss: L('Boss jangi'), game: L('So‘z o‘yinlari'), exam: L('Imtihon'), grammar: L('Grammatika'), practice: L('Mashq'), mistakes: L('Xatolar ustida ishlash'), placement: L('Daraja testi'), quest: L('Kunlik vazifalar'), other: L('Boshqa'), mock: L('Mock test'), referral: L('Taklif bonusi') };
const FEATURE: Record<string, string> = { coach: L('Sellzen (matn)'), live: L('Sellzen (ovozli qo‘ng‘iroq)'), followup: L('Speaking savollari'), i18n: L('Tarjima'), stt: L('Nutqni tanish'), studio_voice: L('Studio ovozi'), tts_feedback: L('Ovozli izoh'), writing_eval: L('Writing baholash'), speaking_eval: L('Speaking baholash') };

/** Bo'limlar ko'p ishlatilishi bo'yicha tartiblangan; telefonda hammasi ko'rinadi (gorizontal aylantirish yo'q). */
const TABS = [
  ['stats', L('Analitika'), BarChart3], ['flow', L('Oqim'), Route], ['online', L('Onlayn'), Activity], ['activity', L('Faollik'), Clock], ['finance', L('Moliya'), Wallet], ['users', L('O‘quvchilar'), Users], ['payments', L('To‘lovlar'), CreditCard], ['leads', L('Lidlar'), Phone],
  ['limits', L('Limitlar'), SlidersHorizontal], ['telegram', L('Telegram guruh'), MessageCircle], ['social', L('Ijtimoiy tarmoqlar'), Share2], ['certs', L('Sertifikatlar'), Award], ['creators', L('Hamkorlar'), Megaphone], ['staff', L('Xodimlar'), ShieldCheck], ['inbox', L('Yozishmalar'), MessageCircle],
] as const;

/** Har bo'lim sarlavhasi ostidagi qisqa izoh. */
const TAB_SUB: Record<Tab, string> = {
  stats: L('Asosiy ko‘rsatkichlar, o‘sish voronkasi, natijalar va xarajat.'), flow: L('O‘quvchilar qayerda to‘xtab qoladi va qayerdan chiqib ketadi.'), online: L('Hozir saytda kim bor va qaysi bo‘limda.'), activity: L('Qaysi soat va kunlarda faol, qancha qoladi, qayerdan chiqib ketadi.'),
  finance: L('Daromad, AI xarajati, foyda/zarar va prognoz.'), users: L('O‘quvchini topish, obuna holati, qo‘lda obuna berish va tarix.'), payments: L('Barcha to‘lovlar: holat, tarif va davr bo‘yicha filtr, qo‘lda tasdiqlash.'),
  leads: L('Telefon qoldirganlar: holat, izoh, qo‘ng‘iroq natijasi.'), limits: L('Bepul tarif limitlari, promokodlar va xabar yuborish.'), telegram: L('Guruh moderatsiyasi, majburiy obuna va do‘st taklif qilish kampaniyasi.'), social: L('Instagramga kunlik post va profil tahlili: qamrov, saqlash, hooklar.'), certs: L('Berilgan sertifikatlar va mezonlar.'),
  creators: L('Hamkorlar (blogerlar), kampaniyalar va mukofotlar.'), staff: L('Rollar va barcha admin amallari jurnali.'), inbox: L('Foydalanuvchilar bilan yozishmalar.'),
};

type SourceRow = { source: string; campaign: string | null; signups: number; leveled: number; lessoned: number; mocked: number; payers: number; revenue: number };

/** Manba voronkasi: birinchi teginish (qayerdan kelib qolgan) va oxirgi teginish (ro'yxatdan oldin oxirgi turtki) — alohida. Har modelda bir hisob — bitta qator. */
function SourcesPanel({ first, last }: { first: SourceRow[]; last: SourceRow[] }) {
  const [model, setModel] = useState<'first' | 'last'>('first');
  const rows = model === 'first' ? first : last;
  return (
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{model === 'first' ? L('Manba bo‘yicha voronka (birinchi teginish)') : L('Manba bo‘yicha voronka (oxirgi teginish)')}</h3>
      <div className="row" style={{ gap: 6, marginBottom: 8 }}>
        <button className={`btn sm ${model === 'first' ? 'primary' : ''}`} onClick={() => setModel('first')}>{L('Birinchi teginish')}</button>
        <button className={`btn sm ${model === 'last' ? 'primary' : ''}`} onClick={() => setModel('last')}>{L('Oxirgi teginish')}</button>
      </div>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>{L('Bot havolasi: t.me/sellzenbot?start=src-instagram-reel01 · sayt: ?utm_source=instagram&utm_campaign=reel01. Bir hisob — bitta qator.')}</p>
      <AdminTable rows={rows} rowKey={(r) => `${r.source}|${r.campaign ?? ''}`} csv={`sellzen-sources-${model}`} initialSort={{ key: 'signups', dir: 'desc' }}
        search={{ placeholder: L('Manba yoki kampaniya'), text: (r) => `${r.source} ${r.campaign ?? ''}` }}
        cols={[
          { key: 'src', label: L('Manba'), primary: true, value: (r) => r.source, render: (r) => <b>{r.source}</b> },
          { key: 'camp', label: L('Kampaniya'), value: (r) => r.campaign ?? '' },
          { key: 'signups', label: L('Ro‘yxat'), align: 'right', value: (r) => r.signups, render: (r) => num(r.signups) },
          { key: 'lev', label: L('Daraja testi'), align: 'right', value: (r) => r.leveled, render: (r) => num(r.leveled) },
          { key: 'les', label: L('Dars'), align: 'right', value: (r) => r.lessoned, render: (r) => num(r.lessoned) },
          { key: 'mock', label: L('Mock'), align: 'right', value: (r) => r.mocked, render: (r) => num(r.mocked) },
          { key: 'pay', label: L('To‘lagan'), align: 'right', value: (r) => r.payers, render: (r) => num(r.payers) },
          { key: 'rev', label: L('Tushum'), align: 'right', value: (r) => r.revenue, render: (r) => <b>{fmtSum(r.revenue)}</b> },
        ]} />
    </section>
  );
}

export default function Admin() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [span, setSpan] = useState(30);
  const [tab, setTabState] = useState<Tab>(() => { try { const t = sessionStorage.getItem('admin.tab') as Tab | null; return t && TABS.some(([k]) => k === t) ? t : 'stats'; } catch { return 'stats'; } });
  const setTab = (t: Tab) => { setTabState(t); try { sessionStorage.setItem('admin.tab', t); } catch { /* ixtiyoriy */ } };
  const [sub, setSub] = useState<Sub>('overview');
  const load = async () => {
    setErr('');
    try {
      const r = await fetch(`/api/admin/analytics?days=${span}`, { headers: { 'x-token': getAccount()?.token ?? '' } });
      const j = await r.json();
      if (!r.ok) throw new Error((j as { error?: string }).error ?? L('Xato {0}', [r.status]));
      setData(j as Data);
    } catch (e) { setErr((e as Error).message); }
  };
  useEffect(() => { void load(); }, [span]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = TABS.find(([k]) => k === tab)!;
  const CurIcon = cur[2];
  const tabs = (
    <>
      <nav className="admin-nav" role="tablist" aria-label={L('Admin kabineti')}>
        {TABS.map(([k, label, Icon]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Icon size={17} aria-hidden="true" /><span>{label}</span></button>)}
      </nav>
      {tab !== 'stats' && <div className="admin-title"><div><h2><CurIcon size={22} aria-hidden="true" /> {cur[1]}</h2><p>{TAB_SUB[tab]}</p></div></div>}
    </>
  );
  if (tab !== 'stats') return <div className="admin-page">{tabs}{tab === 'limits' ? <><LimitsPanel /><PromoCodesPanel /><BroadcastPanel /></> : tab === 'telegram' ? <><AdminContest /><AdminTelegramGroups /><AdminTelegramPolls /></> : tab === 'social' ? <AdminInstagram /> : tab === 'flow' ? <FlowPanel /> : tab === 'online' ? <OnlinePanel /> : tab === 'activity' ? <ActivityPanel /> : tab === 'finance' ? <FinancePanel /> : tab === 'leads' ? <LeadsPanel /> : tab === 'users' ? <UsersPanel /> : tab === 'payments' ? <><PaymentsPanel /><OwnPayPanel /></> : tab === 'staff' ? <><StaffPanel /><AuditPanel /></> : tab === 'inbox' ? <SupportInbox /> : tab === 'creators' ? <CreatorAdmin /> : <CertAdmin />}</div>;

  const head = (
    <section className="card page-head t-sky">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0 }}><BarChart3 size={22} style={{ verticalAlign: -3 }} /> {L('Analitika')}</h2>
          <small className="muted">{TAB_SUB.stats}{data ? ` · ${L('Yangilangan: {0}', [new Date(data.generatedAt).toLocaleString('ru-RU')])}` : ''}</small>
        </div>
        <div className="row">
          <div className="seg seg-inline" role="tablist" aria-label={L('Davr')}>{[7, 30, 90].map((d) => <button key={d} type="button" className={span === d ? 'on' : ''} onClick={() => setSpan(d)}>{L('{0} kun', [d])}</button>)}</div>
          <button className="icon-btn" onClick={() => void load()} aria-label={L('Yangilash')}><RefreshCw size={18} /></button>
        </div>
      </div>
      <div className="seg seg-scroll" role="tablist" aria-label={L('Bo‘lim')} style={{ marginTop: 12 }}>
        {([['overview', L('Umumiy')], ['growth', L('O‘sish')], ['results', L('Natijalar')], ['system', L('Xarajat va tizim')]] as const).map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={sub === k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{label}</button>)}
      </div>
    </section>
  );

  if (err) return <div className="admin-page">{tabs}{head}<div className="card"><p className="notice">{err}</p></div></div>;
  if (!data) return <div className="admin-page">{tabs}{head}<div className="card"><p className="muted">{L('Yuklanmoqda…')}</p></div></div>;

  const t = data.totals;
  const newInPeriod = data.days.reduce((a, d) => a + d.signups, 0);
  const aiTotal = data.days.reduce((a, d) => a + d.aiUsd, 0);
  const g = data.growth;
  const ev = (k: string) => g?.events[k] ?? { total: 0, unique: 0 };

  return (
    <div className="admin-page">
      {tabs}
      {head}

      {sub === 'overview' && <>
        <div className="kpis">
          <div className="kpi2"><span>{L('O‘quvchilar')}</span><b>{num(t.players)}</b><small>{L('Davrda yangi: {0}', [num(newInPeriod)])} · {L('Telegram orqali: {0}', [num(t.telegram)])}</small></div>
          <div className="kpi2"><span>{L('Bugun faol')}</span><b>{num(t.dau)}</b><small>{L('7 kun: {0} · 30 kun: {1}', [num(t.wau), num(t.mau)])}</small></div>
          <div className="kpi2"><span>{L('To‘lovchi obunachilar')}</span><b>{num(t.payingNow)}</b><small>{t.players ? `${Math.round((t.payingNow / t.players) * 1000) / 10}%` : '—'}{t.subscribedNow !== undefined && t.subscribedNow !== t.payingNow ? ` · ${L('sovg‘a bilan: {0}', [t.subscribedNow])}` : ''}</small></div>
          <div className="kpi2"><span>{L('Tushum ({0} kun)', [span])}</span><b>{fmtSum(data.revenue30)}</b><small>{L('{0} ta to‘lov', [data.paid30])}</small></div>
        </div>
        <div className="acharts">
          <section className="card"><Bars days={data.days} pick={(d) => d.active} color="var(--brand)" label={L('Kunlik faol o‘quvchilar')} /></section>
          <section className="card"><Bars days={data.days} pick={(d) => d.signups} color="var(--teal)" label={L('Yangi o‘quvchilar')} /></section>
          <section className="card"><Bars days={data.days} pick={(d) => d.revenue} color="var(--yellow)" label={L('Tushum (so‘m)')} fmt={(n) => fmtSum(n)} /></section>
        </div>
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Saqlanib qolish')}</h3>
          <p className="muted" style={{ marginTop: 0 }}>{L('Oxirgi 60 kunda ro‘yxatdan o‘tgan {0} kishi', [data.retention.cohort])}</p>
          <div className="kpis three">
            <div className="kpi2"><span>{L('1-kun')}</span><b>{pct(data.retention.d1)}</b></div>
            <div className="kpi2"><span>{L('7-kun')}</span><b>{pct(data.retention.d7)}</b></div>
            <div className="kpi2"><span>{L('30-kun')}</span><b>{pct(data.retention.d30)}</b></div>
          </div>
        </section>
      </>}

      {sub === 'growth' && <>
        <section className="card admin-articles">
          <h3 style={{ marginTop: 0 }}>{L('SEO maqolalar')}</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{L('Qidiruvdan kirish uchun ochiq maqolalar. Ilova menyusida ko‘rsatilmaydi; kompyuterda sahifa pastidagi «Maqolalar» havolasi orqali ham ochiladi.')}</p>
          <div className="chips">{LANGS.map((l) => <a key={l} className="chip" href={ARTICLES_DIR[l]} target="_blank" rel="noopener">{LANG_NAMES[l]}</a>)}</div>
        </section>
        {data.cohort2 && <CohortPanel c={data.cohort2} />}
        {data.sources && data.sources.length > 0 && <SourcesPanel first={data.sources} last={data.sourcesLast ?? []} />}
        {g && (
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{L('Voronka: shu davrda ro‘yxatdan o‘tganlar')}</h3>
            <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{L('Har bir odam bir marta hisoblanadi. Foiz — ro‘yxatdan o‘tganlarga nisbatan; o‘q — oldingi teng davrga nisbatan.')}</p>
            <Funnel steps={[
              { label: L('Ro‘yxatdan o‘tdi'), n: g.cohort.signups, prev: g.previous.signups },
              { label: L('Daraja testi'), n: g.cohort.placement, prev: g.previous.placement },
              { label: L('Birinchi dars'), n: g.cohort.lesson, prev: g.previous.lesson },
              { label: L('Mock test'), n: g.cohort.mock, prev: g.previous.mock },
              { label: L('To‘lov qildi'), n: g.cohort.paid, prev: g.previous.paid },
              { label: L('Qayta to‘lov'), n: g.cohort.renewed, prev: g.previous.renewed },
            ]} />
          </section>
        )}
        {g && (
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{L('Til kurslari: qayerda to‘xtashadi')}</h3>
            <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{L('Anonim: odam emas, brauzer hisoblanadi. Birinchi ustun — noyob brauzerlar, ikkinchisi — jami hodisalar. Darslar bosqichlari: nechta dars o‘tilganda hodisa yoziladi.')}</p>
            <AdminTable rows={(([
                [L('Kursni ochdi'), 'lang_view_ko'], [L('Dars boshladi'), 'lang_start_ko'], [L('Dars tugatdi'), 'lang_done_ko'],
                [L('3 ta dars o‘tdi'), 'lang_ms_3'], [L('8 ta dars o‘tdi'), 'lang_ms_8'], [L('16 ta dars o‘tdi'), 'lang_ms_16'], [L('32 ta dars o‘tdi'), 'lang_ms_32'], [L('60 ta dars o‘tdi'), 'lang_ms_60'],
                [L('Daraja testi/reja'), 'lang_plan_ko'], [L('Unit nazorati'), 'lang_exam_ko'], [L('EPS mashq testi'), 'lang_mock_ko'], [L('Goethe mashq testi'), 'lang_mock_de'], [L('Gapirish mashqi'), 'lang_speak_ko'],
                [L('Nemis: kursni ochdi'), 'lang_view_de'], [L('Nemis: dars boshladi'), 'lang_start_de'], [L('Nemis: dars tugatdi'), 'lang_done_de'], [L('Kutish: nemis'), 'lang_waitlist_de'], [L('Rus: kursni ochdi'), 'lang_view_ru'], [L('Rus: dars boshladi'), 'lang_start_ru'], [L('Rus: dars tugatdi'), 'lang_done_ru'], [L('Turk: kursni ochdi'), 'lang_view_tr'], [L('Turk: dars boshladi'), 'lang_start_tr'], [L('Turk: dars tugatdi'), 'lang_done_tr'], [L('Til do‘stlar bilan ochildi'), 'lang_unlock_invite'], [L('Kutish: rus'), 'lang_waitlist_ru'], [L('Kutish: turk'), 'lang_waitlist_tr'], [L('Kutish: arab'), 'lang_waitlist_ar'],
              ] as const)).map(([label, k]) => ({ label, k, u: ev(k).unique, t: ev(k).total }))} rowKey={(r) => r.k} search={{ placeholder: L('Bosqich'), text: (r) => r.label }} cols={[
              { key: 'l', label: L('Bosqich'), primary: true, value: (r) => r.label },
              { key: 'u', label: L('Noyob'), align: 'right', value: (r) => r.u, render: (r) => num(r.u) },
              { key: 't', label: L('Jami'), align: 'right', value: (r) => r.t, render: (r) => num(r.t) },
            ]} />
          </section>
        )}
        {g && (
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{L('Mehmonlar (noyob brauzerlar)')}</h3>
            <div className="kpis">
              <div className="kpi2"><span>{L('Landingni ochdi')}</span><b>{num(g.visitors.landing)}</b></div>
              <div className="kpi2"><span>{L('«Bepul boshlash»ni bosdi')}</span><b>{num(g.visitors.signupStart)}</b><small>{pct(g.visitors.landingToSignupStartPct)}</small></div>
              <div className="kpi2"><span>{L('Narxlarni ko‘rdi')}</span><b>{num(g.visitors.pricing)}</b></div>
              <div className="kpi2"><span>{L('To‘lovni boshladi')}</span><b>{num(g.visitors.checkout)}</b></div>
            </div>
          </section>
        )}
        <div className="dash2">
          {g && (
            <section className="card">
              <h3 style={{ marginTop: 0 }}>{L('Taklif va ulashish')}</h3>
              <div className="kpis three">
                <div className="kpi2"><span>{L('Taklif orqali kelgan')}</span><b>{num(g.referredSignups)}</b><small>{pct(g.referredSharePct)}</small></div>
                <div className="kpi2"><span>{L('Ulardan faollashgan')}</span><b>{num(g.referredActivated)}</b></div>
                <div className="kpi2"><span>{L('Ulashishlar')}</span><b>{num(ev('share_placement_tg').total + ev('share_placement_img').total + ev('duel_share').total + ev('share_mock').total)}</b></div>
              </div>
            </section>
          )}
          {g && (
            <section className="card">
              <h3 style={{ marginTop: 0 }}>{L('Mehmon mock voronkasi')}</h3>
              <div className="kpis">
                <div className="kpi2"><span>{L('Mockni boshladi')}</span><b>{num(ev('mock_guest_start').unique)}</b></div>
                <div className="kpi2"><span>{L('Topshirdi')}</span><b>{num(ev('mock_guest_submit').unique)}</b></div>
                <div className="kpi2"><span>{L('Ro‘yxatdan o‘tishni bosdi')}</span><b>{num(ev('mock_guest_signup_click').unique)}</b></div>
                <div className="kpi2"><span>{L('Natijasi ochildi')}</span><b>{num(ev('mock_guest_unlocked').unique)}</b></div>
              </div>
            </section>
          )}
          {data.walls && (
            <section className="card">
              <h3 style={{ marginTop: 0 }}>{L('Bepul tarif chegarasi (30 kun)')}</h3>
              <div className="kpis three">
                <div className="kpi2"><span>{L('Chegaraga yetgan')}</span><b>{num(data.walls.walled)}</b><small>{L('bugun: {0}', [data.walls.today])}</small></div>
                <div className="kpi2"><span>{L('7 kunda obuna olgan')}</span><b>{num(data.walls.converted)}</b></div>
                <div className="kpi2"><span>{L('Konversiya')}</span><b>{pct(data.walls.rate)}</b></div>
              </div>
            </section>
          )}
        </div>
        <details className="card">
          <summary><b>{L('Barcha vaqt voronkasi')}</b></summary>
          <Funnel steps={data.funnel.map((f) => ({ label: L(f.step), n: f.n }))} />
        </details>
      </>}

      {sub === 'results' && (data.bands ? (
        <section className="card">
          <h3 style={{ marginTop: 0 }}>{L('Band o‘sishi (haqiqiy natijalar)')}</h3>
          <p className="muted" style={{ marginTop: 0 }}>{L('Boshlang‘ich to‘liq imtihondan kamida 14 kun keyin yana imtihon topshirganlar hisoblanadi. Marketingda faqat shu raqamlarga tayaning.')}</p>
          <div className="kpis">
            <div className="kpi2"><span>{L('Boshlang‘ich o‘lchangan')}</span><b>{num(data.bands.withBaseline)}</b></div>
            <div className="kpi2"><span>{L('Qayta o‘lchangan')}</span><b>{num(data.bands.measured)}</b></div>
            <div className="kpi2"><span>{L('O‘rtacha o‘sish')}</span><b>{signed(data.bands.avgGain)}</b><small>{L('Mediana')}: {signed(data.bands.medianGain, 1)}</small></div>
            <div className="kpi2"><span>{L('O‘rtacha muddat')}</span><b>{data.bands.avgDays === null ? '—' : L('{0} kun', [data.bands.avgDays])}</b></div>
            <div className="kpi2"><span>{L('+0.5 va undan ko‘p')}</span><b>{pct(data.bands.shareHalf)}</b></div>
            <div className="kpi2"><span>{L('+1.0 va undan ko‘p')}</span><b>{pct(data.bands.shareOne)}</b></div>
            <div className="kpi2"><span>{L('Rasmiy natija kiritgan')}</span><b>{num(data.bands.officials)}</b><small>{L('Rasmiy − boshlang‘ich')}: {signed(data.bands.officialVsBaseline)}</small></div>
          </div>
          {data.bands.measured < 30 && <p className="notice">{L('Hozircha {0} ta o‘lchov. Ishonchli xulosa uchun kamida 30 ta qayta o‘lchangan o‘quvchi kerak.', [data.bands.measured])}</p>}
        </section>
      ) : <div className="card"><p className="muted">{L('Hali ma’lumot yo‘q.')}</p></div>)}

      {sub === 'system' && <>
        <div className="dash2">
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{L('AI xarajati ({0} kun)', [span])}</h3>
            <div className="kpis three">
              <div className="kpi2"><span>{L('Jami')}</span><b>${aiTotal.toFixed(2)}</b></div>
              <div className="kpi2"><span>{L('Kuniga o‘rtacha')}</span><b>${(aiTotal / Math.max(1, data.days.length)).toFixed(2)}</b></div>
              <div className="kpi2"><span>{L('Faol o‘quvchiga')}</span><b>{(t.spanActive ?? t.mau) ? `$${(aiTotal / (t.spanActive ?? t.mau)).toFixed(3)}` : '—'}</b></div>
            </div>
            <AdminTable rows={data.aiByFeature} rowKey={(s) => s.feature} empty={L('Hali ma’lumot yo‘q.')} initialSort={{ key: 'usd', dir: 'desc' }} cols={[
              { key: 'f', label: L('Funksiya'), primary: true, value: (s) => FEATURE[s.feature] ?? s.feature },
              { key: 'usd', label: L('USD'), align: 'right', value: (s) => s.usd, render: (s) => <b>${s.usd.toFixed(2)}</b> },
            ]} />
          </section>
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{L('Faoliyat turlari ({0} kun)', [span])}</h3>
            <AdminTable rows={data.bySource} rowKey={(s) => s.source} empty={L('Hali ma’lumot yo‘q.')} initialSort={{ key: 'e', dir: 'desc' }} cols={[
              { key: 't', label: L('Tur'), primary: true, value: (s) => SOURCE[s.source] ?? s.source },
              { key: 'e', label: L('Hodisa'), align: 'right', value: (s) => s.events, render: (s) => num(s.events) },
              { key: 'xp', label: L('XP'), align: 'right', value: (s) => s.xp, render: (s) => num(s.xp) },
            ]} />
          </section>
        </div>
        {data.backup && (
          <section className="card">
            <h3 style={{ marginTop: 0 }}>{L('Zaxira nusxa')}</h3>
            <div className="kpis">
              <div className="kpi2"><span>{L('Oxirgi mahalliy nusxa')}</span><b style={{ fontSize: 20 }}>{data.backup.newestLocalAt ? new Date(data.backup.newestLocalAt).toLocaleString('ru-RU') : '—'}</b><small>{L('{0} ta nusxa, {1} kun saqlanadi', [data.backup.localCount, data.backup.keepDays])}</small></div>
              <div className="kpi2"><span>{L('Tashqi ombor')}</span><b style={{ fontSize: 20 }}>{data.backup.offsite === 'configured' ? L('ulangan') : data.backup.offsite === 'misconfigured' ? L('noto‘g‘ri sozlangan') : L('ulanmagan')}</b><small>{data.backup.lastOffsiteAt ? new Date(data.backup.lastOffsiteAt).toLocaleString('ru-RU') : L('hali yuborilmagan')}</small></div>
            </div>
            {!data.backup.enabled && <p className="notice">{L('Avtomatik zaxira o‘chiq.')}</p>}
            {data.backup.stale && <p className="notice">{L('Oxirgi 27 soatda yangi nusxa olinmagan.')}</p>}
            {data.backup.lastError && <p className="notice">{L('Mahalliy nusxa xatosi: {0}', [data.backup.lastError])}</p>}
            {data.backup.lastOffsiteError && <p className="notice">{L('Tashqi nusxa xatosi: {0}', [data.backup.lastOffsiteError])}</p>}
            {data.backup.offsite !== 'configured' && <p className="muted" style={{ fontSize: 13 }}>{L('Nusxalar server diski ichida: disk yo‘qolsa, ular ham yo‘qoladi. BACKUP_S3_* sozlang.')}</p>}
          </section>
        )}
      </>}
    </div>
  );
}
