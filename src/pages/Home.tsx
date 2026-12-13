import { Accent, Rich } from '../components/Accent';
import { InstallBanner } from '../components/InstallBanner';
import { LangCard, TILES } from '../components/LangCard';
import { Flag } from '../components/Flags';
import { ArrowRight, BookOpenCheck, Check, Compass, Flame, Headphones, Megaphone, Plus, Send } from 'lucide-react';
import { UserAvatar } from '../components/UserAvatar';
import { useEffect, useState } from 'react';
import { authConfig, getAccount } from '../lib/account';
import { ALL_LESSONS, UNITS } from '../content/lessons';
import { PlanCard } from '../components/PlanCard';
import { ExamHero } from '../components/ExamHero';
import { Illo } from '../components/Illo';
import { PRing } from '../components/PRing';
import { WeekBars } from '../components/WeekBars';
import { listeningTests, readingTests } from '../content/mockTests';
import { vocab } from '../content/vocab';
import { useProfile } from '../lib/store';
import { dayKey, displayStreak, levelProgress } from '../lib/game';
import { loadProgress, nextLesson } from '../lib/lessons';
import { openExamTab } from '../lib/examTab';
import { loadAnswers } from '../lib/onboarding';
import { L, getLang } from '../i18n';
import { formatNumber } from '../i18n/format';

import { FREE_INFO, PLANS_ON_SALE, type PlanId } from '../config';
import { planRows } from '../lib/planRows';
import { fmtSum } from '../lib/pay';
import { QuickLinks } from '../components/QuickLinks';
import { track } from '../lib/track';

/** Raqam alohida ko'rsatilganda unga mos so'z: "396 уроков", "1 lesson" (o'zbekchada — qisqa nom). */
const unitOf = (n: number, withNum: string, bare: string): string => (getLang() === 'uz' ? bare : withNum.replace(String(n), '').replace(/\s+/g, ' ').trim());
const num = (n: number): string => formatNumber(getLang(), n);

/** Ro'yxatdan o'tish → shaxsiy reja (maqsad) → daraja testi: mehmon uchun yagona yo'l. */
const SIGNUP = `#/login?next=${encodeURIComponent('#/start')}`;

const faq: [string, string][] = [
  [L('Nima bepul?'), L('Darajani aniqlash testi, Mock Arena (Listening va Reading), so‘z o‘yinlari va darslarning bir qismi.')],
  [L('Qanday kiraman?'), L('Telegram orqali, bir bosishda. Progress, reyting va obuna boshqa qurilmada ham ochiladi.')],
  [L('Ovozim saqlanadimi?'), L('Yo‘q. Ovoz yozuvi serverimizda saqlanmaydi. Ovozli ustoz bilan gaplashganda ovoz nutqni tanish uchun AI xizmatlariga real vaqtda uzatiladi (batafsil — Maxfiylik siyosatida).')],
];

/** preview=true — #/welcome: yangi foydalanuvchi ko'radigan sahifa (progressdan qat'i nazar; reklama havolasi uchun ham). */
/** Sarlavha bitta tarjima kaliti: so'z tartibi tilga qarab o'zgaradi, [[...]] — sariq belgilanadigan qism. Belgi bo'lmasa oddiy matn. */
function HeroTitle({ text }: { text: string }) {
  const m = /^(.*?)\[\[(.+?)\]\](.*)$/s.exec(text);
  if (!m) return <>{text}</>;
  return <>{m[1]}<span className="hl">{m[2]}</span>{m[3]}</>;
}

export default function Home({ preview = false }: { preview?: boolean }) {
  const p = useProfile();
  const lvl = p.level;
  const acc = getAccount();
  const isNew = preview || !acc || (!lvl && p.xp === 0);
  const [bot, setBot] = useState<string | null>(null);
  useEffect(() => { void authConfig().then((c) => setBot(c.telegram?.bot ?? null)); }, []);
  const tests = readingTests.length + listeningTests.length;
  const onboarded = !!loadAnswers();
  useEffect(() => { if (isNew && !acc) track('landing_view'); }, [isNew, acc]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isNew) return (
    <div>
      <section className="w-hero">
        <div>
          <div className="row"><span className="eyebrow" style={{ whiteSpace: 'nowrap', marginBottom: 0 }}>{L('General English · IELTS · CEFR · SAT')}</span></div>
          <h1><HeroTitle text={L('Ingliz tilini [[o‘yin kabi]] o‘rganing')} /></h1>
          <p className="lead">{L('A1–C2 darslar, bepul mock testlar va o‘zbekcha tushuntiradigan Sellzen.')}</p>
          <div className="cta">
            {!acc ? <>
              {/* Mehmon faqat landingni ko'radi: ro'yxatdan o'tish → maqsad va reja → daraja testi (natija darhol hisobda) */}
              <a className="btn primary lg" href={SIGNUP} onClick={() => track('signup_start')}>{L('Bepul boshlash')} <ArrowRight size={18} /></a>
              <a className="btn lg" href="#/login">{L('Kirish')}</a>
            </> : onboarded
              ? <><a className="btn primary lg" href="#/placement">{L('Darajamni aniqlash')} <ArrowRight size={18} /></a><a className="btn lg" href="#/start">{L('Mening rejam')}</a></>
              : <><a className="btn primary lg" href="#/start">{L('Shaxsiy reja tuzish')} <ArrowRight size={18} /></a><a className="btn lg" href="#/placement">{L('Darajamni aniqlash')}</a></>}
          </div>
        </div>
        <div className="w-art" aria-hidden="true">
          <Illo kind="books" className="main" />
          <Illo kind="headphones" className="a" />
          <Illo kind="trophy" className="b" />
          <span className="burst b1">{'Hello'}</span>
          <span className="burst b2">{getLang() === 'en' ? '안녕!' : L('Salom')}</span>{/* inglizcha interfeysda «Salom» ham «Hello» bo'lib, ikki bir xil yorliq chiqardi */}
        </div>
        <div className="w-foot">
          <LangCard />
          <div className="w-proof card">
            <div><b>{num(ALL_LESSONS.length)}</b><span>{unitOf(ALL_LESSONS.length, L('{0} ta dars', [ALL_LESSONS.length]), L('dars'))}</span></div>
            <div><b>{num(tests)}</b><span>{unitOf(tests, L('{0} ta bepul test', [tests]), L('bepul test'))}</span></div>
            <div><b>{num(vocab.length)}</b><span>{unitOf(vocab.length, L('{0} so‘z', [vocab.length]), L('so‘z'))}</span></div>
            <div><b>{L('3 daq')}</b><span>{L('daraja testi')}</span></div>
          </div>
        </div>
      </section>

      <div className="section-title" style={{ marginTop: 26 }}><h2><Accent text={L('Nimani *o‘rganasiz?*')} /></h2></div>
      <div className="courses">
        <a className="course c-coral tall" href="#/learn"><h3>{L('Ingliz tili')}</h3><p>{L('A1 dan C2 gacha darslar xaritasi')}</p><span className="go"><ArrowRight size={17} /></span><span className="lv-chips" aria-hidden="true">{['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((lv) => <i key={lv}>{lv}</i>)}</span><span className="tag">{L('Boshlash bepul')}</span><Illo kind="books" /></a>
        <a className="course c-butter" href="#/exam" onClick={() => openExamTab('ielts')}><h3>{L('IELTS')}</h3><p>{L('4 ko‘nikma, AI baho')}</p><span className="go"><ArrowRight size={17} /></span><Illo kind="target" /></a>
        <a className="course c-mint" href="#/exam" onClick={() => openExamTab('cefr')}><h3>{L('CEFR')}</h3><p>{L('Multilevel')}</p><span className="go"><ArrowRight size={17} /></span><Illo kind="cap" /></a>
        <a className="course c-sky" href="#/exam" onClick={() => openExamTab('sat')}><h3>{L('SAT')}</h3><p>{L('Reading & Writing')}</p><span className="go"><ArrowRight size={17} /></span><Illo kind="pencil" /></a>
        <a className="course c-pink" href="#/coach"><h3>{L('Sellzen')}</h3><p>{L('Ovozli suhbat')}</p><span className="go"><ArrowRight size={17} /></span><Illo kind="chat" /></a>
        <a className="course c-sky wide" href="#/shadow"><h3>{L('Shadowing')}</h3><p>{L('Eshit va takrorla: sahnalar, ovoz va subtitr')}</p><span className="go"><ArrowRight size={17} /></span><Illo kind="headphones" /></a>
        <a className="course c-lilac wide" href="#/exam" onClick={() => openExamTab('ielts')}><h3>{L('Mock Arena')}</h3><p>{tests}  {L('ta test, taymer va izohlar')}</p><span className="go"><ArrowRight size={17} /></span><span className="tag">{L('Bepul')}</span><Illo kind="clock" /></a>
        {/* Boshqa til kurslari: bosh sahifada ingliz tilidan tashqari kurslar ham ko'rinsin (audit, 2026-12-13) */}
        <div className="course c-peach wide lang-course">
          <h3>{L('Boshqa tillar')}</h3><p>{L('Noldan B2 gacha darslar')}</p>
          <div className="lc-flags">{TILES.filter((x) => x.code !== 'en' && !(x.code === 'ru' && getLang() === 'ru')).map((x) => <a key={x.code} href={x.href}><Flag code={x.code} /><b>{x.name()}</b></a>)}</div>
        </div>
      </div>

      {!acc && (
        <>
          <div className="section-title"><h2><Accent text={L('Qanday *ishlaydi?*')} /></h2></div>
          <ol className="how-steps">
            <li><b>1</b><div><h3>{L('Ro‘yxatdan o‘ting')}</h3><p>{L('Telegram orqali, bir bosishda — bepul.')}</p></div></li>
            <li><b>2</b><div><h3>{L('Maqsad va daraja')}</h3><p>{L('Maqsadingizni tanlaysiz, 3 daqiqalik test darajangizni aniqlaydi.')}</p></div></li>
            <li><b>3</b><div><h3>{L('O‘rganing va sinang')}</h3><p>{L('Darslar, Sellzen va mock testlar — bitta joyda, natija hisobingizda.')}</p></div></li>
          </ol>
          <div className="section-title"><h2>{L('Narxlar')}</h2></div>
          <div className="land-prices">
            {(['free', ...PLANS_ON_SALE.map((x) => x.id)] as ('free' | PlanId)[]).map((id) => {
              const pl = id === 'free' ? null : PLANS_ON_SALE.find((x) => x.id === id)!;
              return (
                <div key={id} className={`card${pl?.recommended ? ' best' : ''}`}>
                  <h3>{pl ? pl.title : 'Free'}</h3>
                  <p className="price">{pl ? `${fmtSum(pl.monthlyUzs)} ${L('so‘m / oy')}` : `0 ${L('so‘m')}`}</p>
                  <ul>{planRows(id).filter((r) => id === 'free' || r.up).slice(0, 3).map((r) => <li key={r.key}><Check size={15} />{r.label.split(':')[0]}: {r.value}</li>)}</ul>
                </div>
              );
            })}
          </div>
          <div className="row" style={{ justifyContent: 'center', margin: '6px 0 22px' }}><a className="btn primary lg" href={SIGNUP} onClick={() => track('signup_start')}>{L('Bepul boshlash')} <ArrowRight size={18} /></a></div>
        </>
      )}

      {bot && (
        <a className="card tg-promo" href={`https://t.me/${bot}`} target="_blank" rel="noopener noreferrer">
          <span className="blob blue"><Send /></span>
          <div><h3 style={{ margin: 0 }}>{L('Telegram’da ham')}</h3><p className="muted" style={{ margin: '4px 0 0' }}>@{bot}</p></div>
          <ArrowRight size={18} />
        </a>
      )}

      <a className="card partner-promo" href="#/partners">
        <span className="blob"><Megaphone /></span>
        <div><h3 style={{ margin: 0 }}>{L('Bloger yoki o‘qituvchimisiz?')}</h3><p className="muted" style={{ margin: '4px 0 0' }}>{L('Sellzen haqida video qiling — har bir video uchun to‘lov, ko‘rishlar va kelgan o‘quvchilar uchun bonus oling.')}</p></div>
        <ArrowRight size={18} />
      </a>

      <div className="section-title"><h2>{L('Savollar')}</h2></div>
      <div className="faq">
        {faq.map(([q, a]) => <details key={q}><summary>{q}<Plus size={20} /></summary><p>{a}</p></details>)}
      </div>
    </div>
  );

  const streak = displayStreak(p, dayKey());
  const lp = levelProgress(p.xp);
  const progress = loadProgress();
  const next = nextLesson(UNITS, progress, lvl);
  const nl = next ? UNITS.find((u) => u.id === next.unitId)?.lessons.find((l) => l.id === next.lessonId) : null;
  const nu = next ? UNITS.find((u) => u.id === next.unitId) : null;
  const total = UNITS.reduce((s, u) => s + u.lessons.length, 0);
  const passed = UNITS.flatMap((u) => u.lessons).filter((l) => progress[l.id]?.passedAt).length;
  const left = Math.max(0, p.dailyGoal - p.dailyXp);
  const h = new Date().getHours();
  const hello = h < 12 ? L('Xayrli tong') : h < 18 ? L('Xayrli kun') : L('Xayrli kech');

  return (
    <div className="home">
      <div className="hello">
        <UserAvatar acc={acc} className="avatar xs" />
        <div className="grow">
          <h2>{hello}{acc?.nickname ? `, ${acc.nickname}` : ''}!</h2>
          <small>{lvl ? L('Daraja {0}', [lvl]) : L('Daraja aniqlanmagan')} · {Math.round(lp.pct * 100)}{L('% keyingi bosqichgacha')}</small>
        </div>
      </div>

      <InstallBanner />

      {!lvl && (
        <div className="banner">
          <div><h3><Compass size={20} style={{ verticalAlign: -4 }} />  {L('Darajangizni aniqlang')}</h3><p>{L('3 daqiqalik test — kunlik reja shunga qarab tuziladi.')}</p></div>
          <a className="btn primary" href="#/placement">{L('Boshlash')} <ArrowRight size={18} /></a>
        </div>
      )}

      {/* Ketma-ketlik (egasi, 2026-12-08): ism → Tillar → Shadowing → Bugungi reja */}
      <LangCard />

      {/* Shadowing — asosiy mashq: bosh sahifada ko'rinib tursin (egasi qarori, 2026-12-08) */}
      {lvl && <div className="banner">
        <div><h3><Headphones size={20} style={{ verticalAlign: -4 }} />  {L('Shadowing')}</h3><p>{L('Gapni eshiting va darhol, aynan o‘sha ritm va ohangda takrorlang. Bu talaffuz va ravonlikning eng tez yo‘li.')}</p></div>
        <a className="btn primary" href="#/shadow">{L('Boshlash')} <ArrowRight size={18} /></a>
      </div>}

      {lvl && <PlanCard />}
      <ExamHero />

      {/* Bitta ixcham kartochka: davom ettirish + asosiy ko'rsatkichlar + bugungi maqsad (avval 4 ta katta blok edi) */}
      <section className="card prog">
        {/* Bugungi reja ko'rinsa, u keyingi darsni allaqachon ko'rsatadi — bir xil dars ikki marta chiqmasin (UX tekshiruvi, 2026-11-26) */}
        {!lvl && <a className="prog-next" href={nl ? `#/learn/${nl.id}` : '#/learn'}>
          <span className="prog-ic"><BookOpenCheck size={20} /></span>
          <span className="grow"><small>{nl ? L('Davom ettirish') : L('Darslar')}</small><b>{nl ? nl.titleUz : L('Darslar xaritasi')}</b><em>{nu ? `${nu.level} · ${nu.titleUz}` : L('{0}/{1} dars o‘tildi', [passed, total])}</em></span>
          <ArrowRight size={18} className="prog-go" />
        </a>}
        <div className="prog-stats">
          <a className="st-coral" href="#/learn"><b>{passed}<small>/{total}</small></b><span>{L('dars')}</span></a>
          <a className="st-orange" href="#/league"><b><Flame size={15} />{streak}</b><span>{L('kunlik seriya')}</span></a>
          <div className="st-mint"><b>{Math.min(p.dailyXp, p.dailyGoal)}<small>/{p.dailyGoal}</small></b><span>{L('bugun XP')}</span></div>
          <div className="st-brand"><b>{lp.level}</b><span>{lvl ? `${lvl} · ${L('bosqich')}` : L('bosqich')}</span></div>
        </div>
        <div className="prog-bar" role="progressbar" aria-valuemin={0} aria-valuemax={p.dailyGoal} aria-valuenow={Math.min(p.dailyXp, p.dailyGoal)} aria-label={L('Kunlik maqsad {0}/{1} XP', [p.dailyXp, p.dailyGoal])}><i style={{ width: `${Math.min(1, p.dailyXp / Math.max(1, p.dailyGoal)) * 100}%` }} /></div>
      </section>

      <QuickLinks />
      {!acc && <p className="notice"><Rich text={L('Progress hozir faqat shu qurilmada. [Hisob oching](#/profile) — boshqa qurilmada ham ochiladi.')} /></p>}
      {!lvl && <PlanCard />}
    </div>
  );
}
