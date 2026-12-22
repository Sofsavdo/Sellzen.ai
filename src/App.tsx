import { ArrowLeft, X } from 'lucide-react';
import { Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Gate } from './components/Gate';
import { useHash } from './components/hooks';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { TabBar } from './components/TabBar';
import { PaySheet } from './components/PaySheet';
import { Toasts } from './components/Toasts';
import { sectionOf } from './components/nav';
import { clearCourse } from './lib/courseFrom';
import { authRoute, setupRoute } from './lib/setupGate';
import { lazyPage } from './lib/lazyPage';
import { getAccount, onAccountChange } from './lib/account';
import { cloudVerified } from './lib/cloud';
import { SubNav } from './components/SubNav';
import { PlanRunBar } from './components/PlanRunBar';
import { useT } from './i18n';
import Home from './pages/Home';
import Exam from './pages/Exam';
import Pricing from './pages/Pricing';
import Support from './pages/Support';
import { SupportWidget } from './components/SupportWidget';
import { PageBoundary } from './components/PageBoundary';
import { useStaleBuild } from './lib/updateCheck';
import { usePresence } from './lib/presence';
import Placement from './pages/Placement';
import Start from './pages/Start';
import Practice from './pages/Practice';
import FullExam from './pages/FullExam';
import Homework from './pages/Homework';
import Results from './pages/Results';
import ShadowHub from './pages/Shadow';
import Profile from './pages/Profile';
import League from './pages/League';
import DuelHub, { DuelRoom } from './pages/Duel';
import Reading from './pages/Reading';
import Listening from './pages/Listening';
import TestList from './pages/TestList';
import { listeningTests, readingTests } from './content/mockTests';
import Grammar from './pages/Grammar';
import Writing from './pages/Writing';
import Speaking from './pages/Speaking';
import Tools from './pages/Tools';
import GamesHub from './pages/games/GamesHub';
import IqTest from './pages/games/IqTest';
import Blitz from './pages/games/Blitz';
import WordTop from './pages/games/WordTop';
import Daily from './pages/games/Daily';
import { GameDuelHub, GameDuelRoom } from './pages/games/GameDuel';
import { GAME_ROUTE, markGamesBack } from './components/gamesList';
import { watchKeyboard } from './lib/keyboard';
import WordRush from './pages/games/WordRush';
import Pairs from './pages/games/Pairs';
import Spell from './pages/games/Spell';
import Learn from './pages/Learn';
import English from './pages/English';
import LessonPage from './pages/Lesson';
import SkillCheck from './pages/SkillCheck';
import Coach from './pages/Coach';
import Mistakes from './pages/Mistakes';
import Challenge from './pages/Challenge';
import Boss from './pages/Boss';
import Groups from './pages/Groups';
import Login from './pages/Login';
import { L } from './i18n';
// Kam ishlatiladigan og'ir sahifalar alohida bo'laklarda (vite.config.ts manualChunks): xodimlar paneli, sertifikat
// chizish + QR, IELTS kursi kontenti. Ular kerak bo'lganda yuklanadi — asosiy "app" bo'lagi kichrayadi.
const Studio = lazyPage(() => import('./pages/Studio'));
const Admin = lazyPage(() => import('./pages/Admin'));
const Creator = lazyPage(() => import('./pages/Creator'));
const Partners = lazyPage(() => import('./pages/Partners'));
const ResetPassword = lazyPage(() => import('./pages/ResetPassword'));
const Leads = lazyPage(() => import('./pages/Leads'));
const IeltsCourse = lazyPage(() => import('./pages/IeltsCourse'));
const SatCourse = lazyPage(() => import('./pages/SatCourse'));
const CefrCourse = lazyPage(() => import('./pages/CefrCourse'));
const FullCefr = lazyPage(() => import('./pages/FullCefr'));
const CefrWriting = lazyPage(() => import('./pages/CefrWriting'));
const CefrSpeaking = lazyPage(() => import('./pages/CefrSpeaking'));
const FullSat = lazyPage(() => import('./pages/FullSat'));
const MockCefr = lazyPage(() => import('./pages/MockExam').then((m) => m && { default: m.MockCefr }));
const MockSat = lazyPage(() => import('./pages/MockExam').then((m) => m && { default: m.MockSat }));
const Certificates = lazyPage(() => import('./pages/Certificates'));
const Install = lazyPage(() => import('./pages/Install'));
const Course = lazyPage(() => import('./pages/Course'));
const CertificateVerify = lazyPage(() => import('./pages/CertificateVerify'));
const Loading = () => <div className="page-loading" role="status" aria-label={L('Yuklanmoqda…')}><div className="card skel" /><div className="card skel" /></div>; // sahifa joyini egallaydi — footer sakramaydi

const routes: Record<string, () => ReactNode> = {
  '#/': () => <Home />,
  '#/welcome': () => <Home preview />,
  '#/studio': () => <Studio />,
  '#/admin': () => <Admin />,
  '#/creator': () => <Creator />,
  '#/leads': () => <Leads />,
  '#/groups': () => <Groups />,
  '#/english': () => <English />,
  '#/learn': () => <Learn />,
  '#/skills': () => <SkillCheck />,
  '#/coach': () => <Coach />,
  '#/mistakes': () => <Mistakes />,
  '#/challenge': () => <Challenge />,
  '#/exam': () => <Exam />,
  '#/ielts': () => <IeltsCourse />,
  '#/sat': () => <SatCourse />,
  '#/cefr': () => <CefrCourse />,
  // B varianti: Writing/Speaking mashqi ochiq; AI baho obunasizlarga haftasiga 1 tadan (server tekshiradi)
  '#/exam/writing': () => <Writing />,
  '#/exam/speaking': () => <Speaking />,
  '#/grammar': () => <Grammar />,
  '#/mocks': () => <Exam />, // eski manzil: endi bitta «Imtihon» sahifasi
  // PXD-09 (owner, 2026-11-15): the full objective mock (Listening + Reading) is free (DR-19); AI-scored Writing/Speaking stay in the plan (their own routes are gated).
  '#/mocks/full': () => <FullExam />,
  '#/mocks/cefr': () => <MockCefr />,
  '#/mocks/full-cefr': () => <FullCefr />,
  '#/mocks/full-sat': () => <FullSat />,
  '#/mocks/cefr/writing': () => <CefrWriting />,
  '#/mocks/cefr/speaking': () => <CefrSpeaking />,
  '#/mocks/sat': () => <MockSat />,
  '#/games': () => <GamesHub />,
  '#/games/rush': () => <WordRush />,
  '#/games/pairs': () => <Pairs />,
  '#/games/spell': () => <Spell />,
  '#/games/iq': () => <IqTest />,
  '#/games/blitz': () => <Blitz />,
  '#/games/wordtop': () => <WordTop />,
  '#/games/daily': () => <Daily />,
  '#/games/duel': () => <GameDuelHub />,
  '#/tools': () => <Tools />,
  '#/pricing': () => <Pricing />,
  '#/support': () => <Support />,
  '#/partners': () => <Partners />,
  '#/league': () => <League />,
  '#/duel': () => <DuelHub />,
  '#/profile': () => <Profile />,
  '#/certificates': () => <Certificates />,
  '#/ilova': () => <Install />,
  '#/placement': () => <Placement />,
  '#/start': () => <Start />,
  '#/practice': () => <Practice />,
  '#/homework': () => <Homework />,
  '#/results': () => <Results />,
  '#/shadow': () => <ShadowHub />,
};

/** #/exam|mocks/reading|listening[/id] yo'nalishi: ro'yxat yoki bitta test, tegishli obuna bilan */
function testRoute(hash: string): ReactNode | null {
  const m = hash.match(/^#\/(exam|mocks)\/(reading|listening)(?:\/([\w-]+))?$/);
  if (!m) return null;
  const [, track, kind, id] = m as [string, 'exam' | 'mocks', 'reading' | 'listening', string | undefined];
  let body: ReactNode;
  if (!id) body = <TestList track={track} kind={kind} />;
  else if (kind === 'reading') { const t = readingTests.find((x) => x.id === id); body = t ? <Reading test={t} /> : <TestList track={track} kind={kind} />; }
  else { const t = listeningTests.find((x) => x.id === id); body = t ? <Listening test={t} /> : <TestList track={track} kind={kind} />; }
  // Obyektiv Reading/Listening testlari bepul (Mock Arena, DR-19) — ular "Imtihon" bo'limidan ochilganda ham bir xil testlar,
  // shuning uchun u yerda ham qulflanmaydi. Pullik qism: Writing/Speaking va AI baholash.
  void track;
  return <>{body}</>;
}

/** Ommaviy sertifikat tekshirish: /certificate/<ID> (QR-kod) — hash yo'llaridan oldin, hisobsiz. */
/** Bo'lim ichidagi ro'yxat sahifalari: tepada «orqaga» havolasi (yuqori menyu o'rniga) */
const INNER = /^#\/(learn|ielts|cefr|sat|grammar|practice|mistakes|shadow|homework|results|tools|mocks|mocks\/cefr|mocks\/sat|mocks\/full-cefr|mocks\/full-sat|mocks\/cefr\/(writing|speaking)|certificates)$/; // «Obuna» (pricing) — orqaga «Profil» havolasisiz: unga sarlavhadagi tugmadan ham kiriladi

export default function App() {
  const certId = typeof location !== 'undefined' ? location.pathname.match(/^\/certificate\/([A-Za-z0-9-]{6,40})\/?$/)?.[1] : undefined;
  return certId ? <Suspense fallback={<Loading />}><CertificateVerify id={certId.toUpperCase()} /></Suspense> : <MainApp />;
}

function MainApp() {
  const { stale, update } = useStaleBuild();
  const hash = useHash();
  usePresence(hash); // admin «Hozir onlayn»: kim qaysi bo'limda
  const t = useT();
  const [acc, setAcc] = useState(() => !!getAccount());
  useEffect(() => onAccountChange(() => setAcc(!!getAccount())), []);
  useEffect(() => watchKeyboard(), []); // klaviatura ochiq: pastdagi panellar yozish maydonini to'smaydi
  // Har sahifada bitta h1 (ekran o'quvchilar uchun): bo'lim nomi menyudan
  const where = sectionOf(hash);
  const section = where?.exact ?? where?.page;
  // Menyu bosilganda yangi sahifa har doim tepadan boshlansin
  // Sahifa almashganda tepaga (o'quv xaritasi o'zi hozirgi dars joyini ochadi)
  useLayoutEffect(() => { if (hash !== '#/learn') window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }, [hash]);
  useEffect(() => { document.title = section ? `${t(section.label)} — Sellzen` : L('Sellzen — ingliz tili, IELTS, CEFR, SAT va Sellzen ustoz'); }, [section, t]);
  // Tavsif (meta description) ham tanlangan tilda — ulashilgan havola va brauzer ko'rinishi uchun
  useEffect(() => { document.querySelector('meta[name="description"]')?.setAttribute('content', L('Sellzen: A1 dan C2 gacha ingliz tili darslari, shaxsiy reja, IELTS mock testlar, CEFR va SAT tayyorgarligi hamda shaxsiy ovozli ustoz — Sellzen.')); }, []);
  // Kirgan o'quvchi: avval shaxsiy reja (Sellzen uslubi bilan), keyin daraja testi — shundan keyin darslar darajaga qarab ochiladi
  useEffect(() => {
    const check = () => { const to = setupRoute(window.location.hash || '#/'); if (to) window.location.hash = to; };
    const t = setTimeout(check, 600);
    // Hisob progressi serverdan o'qilguncha qaror qilinmaydi (setupGate): shu vaqt ichida qayta tekshiramiz (eng ko'pi ~15 s)
    let n = 0;
    const poll = setInterval(() => { if (!getAccount() || cloudVerified() || ++n > 20) { clearInterval(poll); if (cloudVerified()) check(); } }, 750);
    const off = onAccountChange(() => setTimeout(check, 600));
    return () => { clearTimeout(t); clearInterval(poll); off(); };
  }, [hash]);
  // CEFR kursi konteksti faqat kursning o'zida va undan ochilgan darslarda saqlanadi — boshqa sahifaga o'tilsa tozalanadi
  useEffect(() => { if (hash !== '#/cefr' && !/^#\/learn\/[\w-]+$/.test(hash)) clearCourse(); }, [hash]);
  const shadowId = hash.match(/^#\/shadow\/([\w-]+)$/)?.[1];
  const lessonId = hash.match(/^#\/learn\/([\w-]+)$/)?.[1];
  const bossUnit = hash.match(/^#\/boss\/([\w-]+)$/)?.[1];
  const duelCode = hash.match(/^#\/duel\/([A-Za-z0-9]{4,8})$/)?.[1];
  const gameDuel = hash.match(/^#\/games\/duel\/([A-Za-z0-9]{6})$/)?.[1];
  const tr = testRoute(hash);
  const langPage = /^#\/til(\/|$)/.test(hash);
  // Yagona kirish qoidasi (setupGate.authRoute): mehmon ichki sahifada — login sahifasiga, kirgandan keyin — so'ralgan sahifaga
  const redirect = authRoute(hash, acc);
  useLayoutEffect(() => { if (redirect) window.location.replace(redirect); }, [redirect]);
  const wall = !acc ? redirect !== null || hash.startsWith('#/login') : hash.startsWith('#/login');
  // Sellzen (ovozli ustoz) sahifasi ekranga sig'adi: sayt pastki qismi yo'q, skrol yo'q (egasi, 2026-11-25)
  const fit = !wall && hash === '#/coach';
  const page = /^#\/reset(\?|$)/.test(hash) ? <ResetPassword /> : wall ? <Login /> : langPage ? <Suspense fallback={<Loading />}><Course hash={hash} /></Suspense> : tr ? tr : lessonId ? <LessonPage key={lessonId} id={lessonId} /> : bossUnit ? <Boss key={bossUnit} unitId={bossUnit} /> : shadowId ? <ShadowHub id={shadowId} /> : duelCode ? <DuelRoom key={duelCode} code={duelCode.toUpperCase()} /> : gameDuel ? <GameDuelRoom key={gameDuel} code={gameDuel.toUpperCase()} /> : (routes[hash] ?? routes[hash.split('?')[0]!] ?? routes['#/'])(); // so'rov qismi bilan ham (masalan, #/partners?elchi=kod)
  return (
    <>
      {!shadowId && <Header hash={hash} />}
      <main className={`container${fit ? ' fit' : ''}`}>{hash !== '#/welcome' && (section || /^#\/(skills|groups)/.test(hash)) && <h1 className="sr-only">{section ? t(section.label) : L('Sellzen')}</h1>}{!wall && where && where.section.children.length > 1 && !lessonId && !tr && !bossUnit && !duelCode && !gameDuel && !shadowId && <SubNav items={where.section.children} hash={hash} active={where.section.children.some((c) => c.href === where.page.href) ? where.page.href : where.section.item.href} />}{!wall && where && where.section.children.length <= 1 && hash !== where.section.item.href && INNER.test(hash) && <a className="back-link" href={where.section.item.href}><ArrowLeft size={15} />  {t(where.section.item.label)}</a>}{!wall && GAME_ROUTE.test(hash) && <a className="back-link game-exit" href="#/" onClick={markGamesBack}><X size={15} />  {L('O‘yinlardan chiqish')}</a>}<PageBoundary route={hash}><Suspense fallback={<Loading />}>{page}</Suspense></PageBoundary></main>
      {!fit && <Footer />}
      <PlanRunBar hash={hash} />
      <TabBar hash={hash} />
      {stale && <div className="update-bar" role="status"><span>{L('Yangi versiya tayyor')}</span> <button type="button" className="btn sm primary" onClick={update}>{L('Yangilash')}</button></div>}
      {!wall && <SupportWidget hash={hash} />}
      <Toasts />
      <PaySheet />
    </>
  );
}
