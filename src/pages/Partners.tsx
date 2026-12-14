// Hamkorlik: blogerlar, elchilar va ijtimoiy tarmog'i bor o'quvchilar uchun ommaviy sahifa (mehmon ham ochadi).
// Egasi (2026-11-28): bloger va elchi bo'lish TASDIQSIZ — kirgan har bir foydalanuvchi bir bosishda hamkor bo'ladi (POST /api/partners/join);
// admin tekshiruvi daromadni tasdiqlashda (video: tasdiqlash / o'zgartirish so'rash / rad etish). Faqat o'qituvchi ariza qoldiradi.
// Egasi (2026-11-26): "ko'p qismlar tushunarsiz va murakkab" — sahifa soddalashtirildi: bitta jadval, egasining 3 ta misoli, 4 ta qisqa shart.
// Summalar va normalar serverdan (admin tahrirlaydi: server/videoPay.ts) — sahifada qattiq yozilgan summa yo'q.
import { useEffect, useState } from 'react';
import { ArrowRight, Check, Gift, Megaphone, Users, Video } from 'lucide-react';
import { InviteCard } from '../components/InviteCard';
import { getAccount } from '../lib/account';
import { fmtSum } from '../lib/pay';
import { L } from '../i18n';

interface Tier { min: number; som: number }
interface VideoTerms { baseSom: number; windowDays: number; payDays: number; viewTiers: Tier[]; learnerTiers: Tier[]; instagram: string }
interface Terms { open?: boolean; elchiOk?: boolean; rules: { kind: string; pct: number | null; som: number | null; holdDays: number }[]; invite: { xp: number; days: number }; video: VideoTerms | null; elchi: { som: number; tiers: Tier[]; payDays: number } | null }
type JoinKind = 'blogger' | 'elchi';
/** Kirish sahifasiga ketishdan oldingi tanlov: kirgandan keyin shu yo'l darhol bajariladi. */
const INTENT_KEY = 'sellzen.partner.intent';
/** Elchi havolasi (#/partners?elchi=kod): kirish sahifasidan qaytganda ham saqlanadi. */
const ELCHI_KEY = 'sellzen.elchi';
function elchiCode(): string {
  const c = new URLSearchParams(location.hash.split('?')[1] ?? '').get('elchi') ?? '';
  try { if (/^[a-z2-9]{6,10}$/.test(c)) sessionStorage.setItem(ELCHI_KEY, c); return sessionStorage.getItem(ELCHI_KEY) ?? ''; } catch { return /^[a-z2-9]{6,10}$/.test(c) ? c : ''; }
}
const n = (x: number): string => fmtSum(x);
const som = (x: number): string => L('{0} so‘m', [n(x)]);

/** Server bilan bir xil hisob: har qatorda erishilgan ENG YUQORI pog'ona (ustma-ust qo'shilmaydi). */
const bonus = (t: Tier[], x: number): number => t.reduce((s, y) => (x >= y.min ? y.som : s), 0);

/** Egasining misollari: birinchi normaga yetmagan, o'rtadagi va eng yuqori natija (normalar o'zgarsa misollar ham o'zgaradi). */
function examples(v: VideoTerms): { views: number; learners: number; parts: number[] }[] {
  const vt = v.viewTiers, lt = v.learnerTiers;
  if (!vt.length || !lt.length) return [];
  const topV = vt.at(-1)!.min, topL = lt.at(-1)!.min;
  const raw = [
    { views: vt[0]!.min - 1, learners: lt[0]!.min - 1 },
    { views: Math.max(vt[0]!.min, Math.floor((topV * 0.99) / 1000) * 1000), learners: Math.max(lt[0]!.min, topL - 1) },
    { views: topV, learners: topL },
  ];
  const seen = new Set<string>();
  return raw.filter((e) => { const k = `${bonus(vt, e.views)}:${bonus(lt, e.learners)}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((e) => ({ ...e, parts: [v.baseSom, bonus(vt, e.views), bonus(lt, e.learners)].filter((x, i) => i === 0 || x > 0) }));
}

export default function Partners() {
  const acc = getAccount();
  const [terms, setTerms] = useState<Terms | null>(null);
  const [f, setF] = useState({ name: '', link: '', audience: '', contact: '', note: '' });
  const [det, setDet] = useState({ link: '', contact: '', audience: '' });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const [joining, setJoining] = useState<JoinKind | null>(null);
  const [joinErr, setJoinErr] = useState('');
  const [role, setRole] = useState<string | null>(null);
  const [elchi, setElchi] = useState(elchiCode);
  useEffect(() => { void fetch(`/api/partners/terms${elchi ? `?elchi=${elchi}` : ''}`).then((r) => (r.ok ? r.json() : null)).then((t: Terms | null) => {
    setTerms(t);
    if (t && elchi && t.elchiOk === false) { try { sessionStorage.removeItem(ELCHI_KEY); } catch { /* */ } setElchi(''); } // noto'g'ri yoki o'chirilgan kod — odatdagidek bloger bo'ladi
  }).catch(() => undefined); }, [elchi]);
  useEffect(() => { if (acc) void fetch('/api/me', { headers: { 'x-token': acc.token } }).then((r) => (r.ok ? r.json() : null)).then((j: { role?: string | null } | null) => setRole(j?.role ?? null)).catch(() => undefined); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const v = terms?.video ?? null;
  const el = terms?.elchi ?? null;
  const isPartner = role === 'creator' || role === 'admin';
  const loginHref = `#/login?next=${encodeURIComponent(elchi ? `#/partners?elchi=${elchi}` : '#/partners')}`;
  /** Bloger/elchi bo'lish: tasdiqsiz. Kirmagan bo'lsa — avval kirish (qaytgach tanlangan yo'l o'zi bajariladi). */
  const join = async (kind: JoinKind): Promise<void> => {
    if (!acc) { try { sessionStorage.setItem(INTENT_KEY, kind); } catch { /* */ } window.location.hash = loginHref; return; }
    setJoinErr(''); setJoining(kind);
    try {
      const r = await fetch('/api/partners/join', { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': acc.token }, body: JSON.stringify({ kind, ...det, ...(elchi && kind === 'blogger' ? { elchi } : {}) }) });
      const j = await r.json().catch(() => ({})) as { error?: string };
      if (!r.ok) throw new Error(j.error || L('Yuborib bo‘lmadi — qayta urinib ko‘ring.'));
      try { sessionStorage.removeItem(INTENT_KEY); sessionStorage.removeItem(ELCHI_KEY); } catch { /* */ }
      window.dispatchEvent(new Event('sellzen:role')); // menyudagi «Hamkor kabineti» darhol paydo bo'lsin
      window.location.hash = '#/creator';
    } catch (x) { setJoinErr((x as Error).message); } finally { setJoining(null); }
  };
  useEffect(() => {
    if (!acc) return;
    let k: string | null = null;
    try { k = sessionStorage.getItem(INTENT_KEY); sessionStorage.removeItem(INTENT_KEY); } catch { /* */ }
    if (k === 'blogger' || k === 'elchi') void join(k);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await fetch('/api/partners/apply', { method: 'POST', headers: { 'content-type': 'application/json', ...(acc ? { 'x-token': acc.token } : {}) }, body: JSON.stringify({ kind: 'teacher', ...f, consent }) });
      const j = await r.json().catch(() => ({})) as { error?: string };
      if (!r.ok) throw new Error(j.error || L('Yuborib bo‘lmadi — qayta urinib ko‘ring.'));
      setSent(true);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const setD = (k: keyof typeof det) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setDet({ ...det, [k]: e.target.value });
  const ex = v ? examples(v) : [];
  const best = ex.length ? ex.at(-1)!.parts.reduce((a, b) => a + b, 0) : 0;

  const detail = !!(v || el);
  // Bo'lim yopiq (server PARTNERS_OPEN=1 bo'lmasa): yangi ariza va qo'shilish qabul qilinmaydi. Mavjud hamkorlar shartlarni ko'raveradi.
  if (terms && terms.open === false && !isPartner) return (
    <div className="partners">
      <section className="w-hero partners-hero">
        <div>
          <span className="eyebrow"><Megaphone size={15} />  {L('Hamkorlik')}</span>
          <h1>{L('Hamkorlik bo‘limi hozircha yopiq')}</h1>
          <p className="lead">{L('Yangi arizalar qabul qilinmayapti. Bo‘lim qayta ochilganda shu sahifada e’lon qilamiz.')}</p>
        </div>
      </section>
    </div>
  );
  return (
    <div className="partners">
      <section className="w-hero partners-hero">
        <div>
          <span className="eyebrow"><Megaphone size={15} />  {L('Hamkorlik')}</span>
          <h1>{L('Uch yo‘l: taklif qiling, video qiling, elchi bo‘ling')}</h1>
          <p className="lead">{L('Ariza va kutish yo‘q: bir bosishda boshlaysiz. Admin daromadni tasdiqlashda tekshiradi.')}</p>
          {isPartner && <a className="btn primary lg" href="#/creator">{L('Hamkor kabineti')} <ArrowRight size={18} /></a>}
          {joinErr && <p className="notice" role="alert" style={{ marginTop: 10 }}>{joinErr}</p>}
          {elchi && !isPartner && <p className="evidence" role="note" style={{ marginTop: 8 }}>{L('Sizni Sellzen elchisi taklif qildi.')}</p>}
        </div>
      </section>

      {/* Uchta aniq yo'l: har birida bitta jumla va bitta tugma */}
      <div className="path-grid">
        <section className="card path-card">
          <span className="blob orange"><Gift /></span>
          <h2>{L('Do‘stlarni taklif qiling')}</h2>
          {acc
            ? <InviteCard />
            : <><p className="muted">{L('Kirgach shaxsiy havolangizni olasiz — do‘stlaringiz ro‘yxatdan o‘tsa, bonus olasiz.')}</p><a className="btn primary" href={loginHref}>{L('Kirish')} <ArrowRight size={16} /></a></>}
        </section>

        <section className="card path-card">
          <span className="blob blue"><Video /></span>
          <h2>{L('Bloger bo‘lish')}</h2>
          <p className="path-pay">{v ? L('Har bir video uchun {0}.', [som(v.baseSom)]) : L('Blogerlar, o‘qituvchilar va ijtimoiy tarmog‘i bor o‘quvchilar uchun: shaxsiy havola va har bir kelgan o‘quvchi kabinetingizda ko‘rinadi.')}</p>
          {isPartner
            ? <a className="btn primary" href="#/creator">{L('Hamkor kabineti')} <ArrowRight size={16} /></a>
            : <button type="button" className="btn primary" disabled={joining !== null} onClick={() => void join('blogger')}>{acc ? L('Bloger bo‘lish') : L('Kirish va bloger bo‘lish')} <ArrowRight size={16} /></button>}
          {!isPartner && (
            <details className="fold">
              <summary>{L('Sahifangiz va aloqangiz (ixtiyoriy)')}</summary>
              <label>{L('Sahifangiz yoki kanalingiz')}<input maxLength={200} value={det.link} onChange={setD('link')} placeholder={L('instagram.com/… yoki @kanal')} /></label>
              <label>{L('Telegram yoki telefon')}<input maxLength={60} value={det.contact} onChange={setD('contact')} placeholder={L('@username yoki +998 90 123 45 67')} /></label>
              <label>{L('Obunachilar soni')}
                <select value={det.audience} onChange={setD('audience')}>
                  <option value="">{L('Tanlang')}</option>
                  <option value="<1k">{L('1 000 gacha')}</option>
                  <option value="1k-10k">{'1 000 – 10 000'}</option>
                  <option value="10k-100k">{'10 000 – 100 000'}</option>
                  <option value="100k+">{L('100 000 dan ko‘p')}</option>
                </select>
              </label>
            </details>
          )}
        </section>

        {el && (
          <section className="card path-card">
            <span className="blob purple"><Users /></span>
            <h2>{L('Elchi bo‘lish')}</h2>
            <p className="path-pay">{L('Har faol bloger uchun')} — {som(el.som)}</p>
            {isPartner
              ? <a className="btn primary" href="#/creator">{L('Hamkor kabineti')} <ArrowRight size={16} /></a>
              : <button type="button" className="btn primary" disabled={joining !== null} onClick={() => void join('elchi')}>{acc ? L('Elchi bo‘lish') : L('Kirish va elchi bo‘lish')} <ArrowRight size={16} /></button>}
          </section>
        )}
      </div>

      {detail && (
        <details className="fold partners-more">
          <summary>{L('Batafsil: narxlar, misollar va shartlar')}</summary>
          {v && (
            <>
              <h3>{L('Bitta video uchun qancha olasiz?')}</h3>
              <section className="vp-table">
                <div className="vp-row base"><span>{L('Video joylaganingiz uchun')}</span><b>{som(v.baseSom)}</b></div>
                {v.viewTiers.map((t) => <div className="vp-row" key={`v${t.min}`}><span>{L('{0} va undan ko‘p ko‘rish', [n(t.min)])}</span><b>+{som(t.som)}</b></div>)}
                {v.learnerTiers.map((t) => <div className="vp-row" key={`l${t.min}`}><span>{L('{0} va undan ko‘p o‘quvchi', [n(t.min)])}</span><b>+{som(t.som)}</b></div>)}
                <p className="muted">{L('Ko‘rish va o‘quvchi bonuslari ustma-ust qo‘shilmaydi: har biridan eng yuqorisi olinadi.')}</p>
              </section>
              {ex.length > 0 && (
                <>
                  <h3>{L('Misollar')}</h3>
                  <div className="vp-examples">
                    {ex.map((e) => {
                      const total = e.parts.reduce((a, b) => a + b, 0);
                      return (
                        <section className="card vp-ex" key={`${e.views}-${e.learners}`}>
                          <p className="vp-ex-in">{L('{0} ko‘rish, {1} o‘quvchi', [n(e.views), n(e.learners)])}</p>
                          <p className="vp-ex-calc">{e.parts.length > 1 ? `${e.parts.map(n).join(' + ')} =` : L('faqat video uchun')}</p>
                          <b className="vp-ex-total">{som(total)}</b>
                        </section>
                      );
                    })}
                  </div>
                  {best > 0 && <p className="vp-month">{L('Oyiga 15 ta video: 15 × {0} = {1} so‘mgacha', [n(best), n(best * 15)])}</p>}
                </>
              )}
              <h3>{L('Shartlar')}</h3>
              <ul className="vp-rules">
                <li><Check size={16} />{L('sellzen.uz yoki shaxsiy havolangiz profil bio’sida va video izohida tursin.')}</li>
                <li><Check size={16} />{v.instagram ? L('Videoda Instagram sahifamizni belgilang: {0}.', [`@${v.instagram}`]) : L('Videoda Sellzen Instagram sahifasini belgilang.')}</li>
                <li><Check size={16} />{L('Hisob video joylanganidan {0} kun o‘tib, bir marta qilinadi. Keyingi ko‘rishlar hisobga olinmaydi.', [v.windowDays])}</li>
                <li><Check size={16} />{L('Summa tasdiqlangach {0} kun ichida to‘lanadi.', [v.payDays])}</li>
                <li><Check size={16} />{L('Admin har bir videoni va hisobni tekshiradi: tasdiqlaydi, tuzatishga qaytaradi yoki rad etadi. Video uchun to‘lov — sahifangizda kamida 1 000 obunachi bo‘lsa.')}</li>
              </ul>
              <p className="muted">{L('O‘quvchi — havolangiz orqali ro‘yxatdan o‘tib, darsni boshlagan odam.')}</p>
            </>
          )}
          {el && (
            <>
              <h3><Users size={18} style={{ verticalAlign: -3 }} /> {L('Video qilmaysizmi? Elchi bo‘ling')}</h3>
              <section className="vp-table">
                <p style={{ marginTop: 0 }}>{L('Tanish blogerlaringizni elchi havolangiz orqali olib keling. Blogeringizning birinchi videosi tasdiqlansa — siz to‘lov olasiz.')}</p>
                <div className="vp-row base"><span>{L('Har faol bloger uchun')}</span><b>{som(el.som)}</b></div>
                {el.tiers.map((t) => <div className="vp-row" key={`e${t.min}`}><span>{L('Oyda {0} ta faol bloger', [n(t.min)])}</span><b>+{som(t.som)}</b></div>)}
                <p className="muted">{(() => { const k = el.tiers.at(-1)?.min ?? 10; return L('Misol: oyda {0} ta faol bloger — {0} × {1} + {2} = {3}.', [n(k), n(el.som), n(bonus(el.tiers, k)), som(el.som * k + bonus(el.tiers, k))]); })()}</p>
                <p className="muted">{L('Elchi bir vaqtda bloger ham bo‘la oladi. Pul tasdiqdan keyin {0} kun ichida to‘lanadi.', [el.payDays])}</p>
              </section>
            </>
          )}
        </details>
      )}

      <details className="fold partners-more" id="partner-form">
        <summary>{L('O‘qituvchimisiz? Ariza qoldiring')}</summary>
        {sent ? (
          <div className="partner-sent" role="status"><Check size={22} /><h3>{L('Arizangiz qabul qilindi')}</h3><p>{L('Ko‘rsatgan aloqangiz orqali bog‘lanamiz.')}</p></div>
        ) : (
          <form className="partner-form" onSubmit={(e) => void submit(e)}>
            <label>{L('Ismingiz')}<input required maxLength={60} value={f.name} onChange={set('name')} autoComplete="name" /></label>
            <label>{L('Sahifangiz yoki kanalingiz')}<input required maxLength={200} value={f.link} onChange={set('link')} placeholder={L('instagram.com/… yoki @kanal')} /></label>
            <label>{L('Obunachilar soni')}
              <select required value={f.audience} onChange={set('audience')}>
                <option value="" disabled>{L('Tanlang')}</option>
                <option value="<1k">{L('1 000 gacha')}</option>
                <option value="1k-10k">{'1 000 – 10 000'}</option>
                <option value="10k-100k">{'10 000 – 100 000'}</option>
                <option value="100k+">{L('100 000 dan ko‘p')}</option>
              </select>
            </label>
            <label>{L('Telegram yoki telefon')}<input required maxLength={60} value={f.contact} onChange={set('contact')} placeholder={L('@username yoki +998 90 123 45 67')} inputMode="text" /></label>
            <label>{L('Izoh (ixtiyoriy)')}<textarea maxLength={500} rows={3} value={f.note} onChange={set('note')} placeholder={L('Qanday kontent qilasiz, qaysi auditoriya')} /></label>
            <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> {L('Ma’lumotlarimni hamkorlik bo‘yicha bog‘lanish uchun ishlatishga roziman')}</label>
            {err && <p className="notice" role="alert">{err}</p>}
            <button className="btn primary lg" type="submit" disabled={busy || !consent}>{busy ? L('Yuborilmoqda…') : L('Ariza yuborish')}</button>
          </form>
        )}
      </details>
    </div>
  );
}
