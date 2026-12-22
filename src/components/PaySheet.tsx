import { Check, Clock, Copy, CreditCard, ImageUp, Loader2, Send, Wallet, X } from 'lucide-react';
import { trackUser } from '../lib/track';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LANG_PLAN, SALE_PLANS, TRACK_NAME, type PlanId } from '../config';
import { getAccount, type Account } from '../lib/account';
import { confetti, sfx } from '../lib/fx';
import { PAY_EVENT, PAY_WATCH_EVENT, type PayMethod, type PayTrack, createPayment, fmtSum, goToPayPage, openPaymentId, payCancel, payClaim, payConfig, payStatus, refreshEntitlements, rememberOpen, type PayView } from '../lib/pay';
import { JoinForm } from './JoinForm';
import { AdminContact } from './AdminContact';
import { L } from '../i18n';
import { webApp } from '../lib/telegram';

type Stage = 'account' | 'method' | 'creating' | 'pending' | 'success' | 'ended' | 'error' | 'receipt' | 'sent';

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try { const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); document.body.removeChild(ta); return ok; } catch { return false; }
  }
}
const groupCard = (c: string) => c.replace(/\s+/g, '').replace(/(\d{4})(?=\d)/g, '$1 ');

/** Katta chek rasmini (3 MB dan ortiq) brauzerda kichraytiradi: JPEG, uzun tomoni ≤ 1600 px. */
async function shrink(file: File): Promise<File> {
  if (file.size <= 2_500_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.85));
    return blob ? new File([blob], 'chek.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

/** TezCheck to'lovining holat oynasi shu sessiyada bir marta ko'rsatiladi (har ilova ochilganda qayta chiqmasin). */
function tezShown(id: string): boolean {
  try { const k = 'sz.tezShown'; if (sessionStorage.getItem(k) === id) return true; sessionStorage.setItem(k, id); } catch { /* */ }
  return false;
}

/** Kartaga o'tkazma orqali to'lov oynasi: aniq summa, karta, 5 daqiqalik taymer va holatni kuzatish. */
export function PaySheet() {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>('creating');
  const [want, setWant] = useState<{ track: PayTrack; days: number } | null>(null);
  const [pay, setPay] = useState<PayView | null>(null);
  const [err, setErr] = useState('');
  const [left, setLeft] = useState(0);
  const [note, setNote] = useState('');
  // Sabab so'rovi: 'cancel' — «Bekor qilish» bosildi, 'close' — to'lov ochiq turganda oyna yopilyapti (hook'lar shartli return'dan oldin turishi shart)
  const [asking, setAsking] = useState<false | 'cancel' | 'close'>(false);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [admin, setAdmin] = useState<string | null>('Medik005');
  useEffect(() => { void payConfig().then((c) => { if (c.admin !== undefined) setAdmin(c.admin); }).catch(() => undefined); }, []);
  const deadline = useRef(0);
  const starting = useRef(false); // ikki marta bosilsa ikkinchi to'lov ochilmasin
  const method = useRef<PayMethod | undefined>(undefined); // oxirgi tanlangan usul («Qayta urinish» uchun)

  const begin = useCallback(async (w: { track: PayTrack; days: number }, m: PayMethod | undefined = method.current) => {
    if (starting.current) return;
    starting.current = true;
    method.current = m;
    setErr(''); setStage('creating'); setAsking(false); trackUser('checkout_start');
    const attempt = async (): Promise<PayView> => createPayment(w.track, w.days, m);
    try {
      let v: PayView;
      try { v = await attempt(); } catch (first) {
        // Vaqtinchalik uzilish (to'lov xizmati band / tarmoq): bir marta o'zi qayta urinadi — foydalanuvchi "xato" ko'rib ketib qolmasin
        if (/hozir javob bermayapti|aloqa yo‘q/i.test((first as Error).message)) { await new Promise((r) => setTimeout(r, 1500)); v = await attempt(); } else throw first;
      }
      // Egasi, 2026-12-18: TezCheck — oyna ko'rsatilmaydi, to'g'ridan-to'g'ri to'lov sahifasiga o'tadi (orqaga/to'lovdan keyin saytga qaytadi)
      if (v.method === 'tez') {
        rememberOpen(v.id); setPay(v);
        const went = v.pay_url ? goToPayPage(v.pay_url) : false;
        if (!went) throw new Error(L('To‘lov sahifasi topilmadi. Qaytadan urinib ko‘ring.'));
        // Telegram'da sahifa alohida ochiladi — oynani yopib, fonda to'lovni kutamiz. Saytda sahifa almashmasa (kamdan-kam) — xuddi shunday.
        const wait = (): void => { setOpen(false); window.dispatchEvent(new Event(PAY_WATCH_EVENT)); };
        if (went === 'tg') wait(); else setTimeout(() => { if (document.visibilityState === 'visible') wait(); }, 3000);
        return;
      }
      rememberOpen(v.id); setPay(v); deadline.current = Date.now() + v.expires_in * 1000; setLeft(v.expires_in); setStage('pending');
    } catch (e) { setErr((e as Error).message); setStage('error'); }
    finally { starting.current = false; }
  }, []);

  /** Ikkala usul ulangan bo'lsa — o'quvchi tanlaydi; bittasi bo'lsa — darhol o'sha. */
  const choose = useCallback(async (w: { track: PayTrack; days: number }) => {
    const c = await payConfig().catch(() => null);
    if (c?.methods?.tez && c.methods.card) { method.current = undefined; setStage('method'); return; }
    void begin(w, c?.methods?.tez ? 'tez' : 'card');
  }, [begin]);

  useEffect(() => {
    const on = (e: Event) => {
      const w = (e as CustomEvent<{ track: PayTrack; days: number }>).detail;
      setWant(w); setOpen(true); setPay(null); setNote('');
      if (!getAccount()) setStage('account'); else void choose(w);
    };
    window.addEventListener(PAY_EVENT, on);
    return () => window.removeEventListener(PAY_EVENT, on);
  }, [choose]);

  // Sahifa qayta ochilganda (yoki TezCheck sahifasidan qaytilganda) tugallanmagan to'lovni tiklaymiz
  useEffect(() => {
    let stop = false;
    let watch: ReturnType<typeof setTimeout> | undefined;
    const won = (v: PayView): void => { rememberOpen(null); setPay(v); setStage('success'); setOpen(true); sfx('level'); confetti(80); void refreshEntitlements(); };
    // TezCheck: oyna ochilmaydi — fonda 10 daqiqagacha tekshiramiz, obuna yoqilsa tabrik chiqadi
    let gen = 0; // har resume() yangi kuzatuv: eskisi to'xtaydi (ikki parallel tsikl bo'lmasin)
    const watchTez = (id: string, until: number, g = gen): void => {
      watch = setTimeout(async () => {
        if (stop || g !== gen) return;
        try {
          const v = await payStatus(id);
          if (v.status === 'success') return won(v);
          if (v.status !== 'pending' && v.status !== 'prepared') { rememberOpen(null); return; }
          if (v.expire_at && v.expires_in <= 0) { rememberOpen(null); return; } // to'lov sahifasi muddati o'tgan: endi kutmaymiz
        } catch { /* tarmoq: keyingi urinish */ }
        if (Date.now() < until && g === gen) watchTez(id, until, g);
      }, 4000);
    };
    const resume = (): void => {
      const id = openPaymentId();
      if (!id || !getAccount()) return;
      if (watch) clearTimeout(watch);
      const g = ++gen;
      void payConfig().then(async (c) => {
        if (!c.enabled || stop || g !== gen) return;
        try {
          const v = await payStatus(id);
          if (v.status === 'success') { won(v); return; }
          if (v.status !== 'pending' && v.status !== 'prepared') { rememberOpen(null); return; }
          if (v.method === 'tez') {
            if (v.expire_at && v.expires_in <= 0) { rememberOpen(null); return; }
            watchTez(id, Date.now() + 600_000, g);
            // To'lov sahifasidan qaytgan odamga bir marta holat oynasi: «tekshirilmoqda», chek yuborish, sahifani qayta ochish.
            // Ilgari oyna umuman chiqmasdi — to'lagan, lekin yoqilmagan odam «To'ladim» tugmasini topolmasdi (tahlil, 2026-12-22).
            if (!tezShown(id)) { setPay(v); deadline.current = Date.now() + v.expires_in * 1000; setLeft(v.expires_in); setStage('pending'); setOpen(true); }
            return;
          }
          setPay(v); deadline.current = Date.now() + v.expires_in * 1000; setLeft(v.expires_in); setStage('pending'); setOpen(true);
        } catch (e) {
          // Tarmoq uzilishi yoki server xatosida to'lovni unutmaymiz (keyingi ochilishda yana tekshiriladi); server rad etsa (4xx) — unutamiz
          const st = (e as { status?: number }).status;
          if (st !== undefined && st < 500) rememberOpen(null);
        }
      });
    };
    resume();
    // «Orqaga» bosilganda brauzer sahifani keshdan qaytarishi mumkin — shunda ham tekshiramiz
    const onShow = (e: PageTransitionEvent): void => { if (e.persisted) { setOpen(false); resume(); } };
    // Telegram'ning brauzeridan Mini App'ga qaytilganda (yoki to'lov sahifasi alohida ochilganda) — darhol tekshiramiz
    const onVisible = (): void => { if (document.visibilityState === 'visible') resume(); };
    window.addEventListener('pageshow', onShow);
    window.addEventListener(PAY_WATCH_EVENT, resume);
    document.addEventListener('visibilitychange', onVisible);
    // Telegram (Bot API 8+): Mini App yana oldinga chiqqanda — WebView'da visibilitychange har doim kelmaydi
    const wa = webApp();
    try { wa?.onEvent?.('activated', resume); } catch { /* eski Telegram */ }
    return () => { stop = true; if (watch) clearTimeout(watch); window.removeEventListener('pageshow', onShow); window.removeEventListener(PAY_WATCH_EVENT, resume); document.removeEventListener('visibilitychange', onVisible); try { wa?.offEvent?.('activated', resume); } catch { /* */ } };
  }, []);

  // Taymer
  useEffect(() => {
    if (stage !== 'pending') return undefined;
    const t = setInterval(() => setLeft(Math.max(0, Math.round((deadline.current - Date.now()) / 1000))), 1000);
    return () => clearInterval(t);
  }, [stage]);

  // Holatni kuzatish (Hamyon bilan server o'zi ham tekshiradi: yo'qolgan callback to'lovni to'xtatmaydi)
  useEffect(() => {
    if (stage !== 'pending' || !pay) return undefined;
    let stop = false;
    const tick = async () => {
      try {
        const v = await payStatus(pay.id);
        if (stop) return;
        if (v.status === 'success') { setStage('success'); rememberOpen(null); sfx('level'); confetti(80); void refreshEntitlements(); }
        else if (v.status === 'cancelled' || v.status === 'expired' || v.status === 'failed') { setStage('ended'); rememberOpen(null); }
      } catch { /* tarmoq: keyingi urinish */ }
    };
    const t = setInterval(() => void tick(), 4000);
    void tick();
    return () => { stop = true; clearInterval(t); };
  }, [stage, pay]);

  if (!open) return null;
  const key = pay?.track ?? want?.track;
  const langUnlock = key ? /^lang_(a1|a2)_/.exec(key) : null;
  const plan = langUnlock ? { title: langUnlock[1] === 'a1' ? L('Tilni ochish: A1') : L('Tilni ochish: A2+') } : key ? (key === 'pass_day' ? { title: L('1 kunga faollashtirish') } : key === 'pass_week' ? { title: L('7 kunga faollashtirish') } : key === 'pack_voice' || key === 'pack_voice5' ? { title: L('Qo‘shimcha paket: ovozli suhbat') } : key === 'pack_writing' ? { title: L('Qo‘shimcha paket: AI Writing baholash') } : key === 'pack_speaking' ? { title: L('Qo‘shimcha paket: AI Speaking baholash') } : (key === 'lang' ? LANG_PLAN : SALE_PLANS.find((p) => p.id === key) ?? { title: TRACK_NAME[key as keyof typeof TRACK_NAME] ?? L('Obuna') })) : null;
  /** To'lov ochiq turganda yopilsa — nega to'lamayotganini bir bosishda so'raymiz (ilgari 85% hech narsa demay chiqib ketardi). */
  const close = (): void => { if (stage === 'pending' && pay && !asking) setAsking('close'); else { setAsking(false); setOpen(false); } };
  const cancel = (): void => { if (pay) setAsking('cancel'); };
  /** Bekor qilish sababini bir bosishda so'raymiz (ixtiyoriy) — nega to'lanmayotganini bilish uchun. */
  const cancelWith = async (why?: string): Promise<void> => {
    if (!pay) return;
    try { await payCancel(pay.id, why); } catch { /* */ }
    setAsking(false); rememberOpen(null); setStage('ended');
  };
  /** «To'ladim»: avval holatni tekshiradi (pul tushgan bo'lsa — darhol ochiladi), aks holda chek rasmini so'raydi. */
  const claim = async (): Promise<void> => {
    if (!pay) return;
    setNote('');
    try {
      const v = await payStatus(pay.id);
      if (v.status === 'success') { setStage('success'); rememberOpen(null); sfx('level'); confetti(80); void refreshEntitlements(); return; }
    } catch { /* tarmoq: chek so'raymiz */ }
    setReceipt(null); setStage('receipt');
  };
  const sendReceipt = async (): Promise<void> => {
    if (!pay || !receipt || sending) return;
    setSending(true); setNote('');
    try {
      const r = await payClaim(pay.id, await shrink(receipt));
      if (!r.ok) { setStage('success'); rememberOpen(null); void refreshEntitlements(); return; }
      if (!r.sent) { setNote(L('Chekni yuborib bo‘lmadi. «Admin bilan bog‘lanish» tugmasini bosib, chek rasmini adminga Telegramda yuboring.')); return; }
      setStage('sent');
    } catch (e) { setNote((e as Error).message); }
    finally { setSending(false); }
  };
  const adminLink = <p className="center" style={{ margin: '8px 0 0' }}><AdminContact admin={admin} /></p>;
  const mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, '0');

  return (
    <div className="paysheet-wrap" role="dialog" aria-modal="true" aria-label={L('To‘lov')}>
      <div className="paysheet-back" onClick={close} />
      <div className="paysheet">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>{stage === 'success' ? L('To‘lov qabul qilindi') : stage === 'ended' ? L('To‘lov yakunlandi') : L('{0}: to‘lov', [plan?.title ?? L('Obuna')])}</h3>
          <button className="icon-btn" aria-label={L('Yopish')} onClick={close}><X size={18} /></button>
        </div>

        {stage === 'account' && want && (
          <div>
            <p className="evidence">{L('Obuna hisobingizga bog‘lanadi. Avval hisobingizga kiring.')}</p>
            <JoinForm text={L('Obuna hisobingizga yoziladi: boshqa qurilmada ham shu hisob bilan kirasiz.')} onJoined={(_a: Account) => void choose(want)} />
          </div>
        )}

        {stage === 'method' && want && (
          <div className="pay-body">
            <p className="evidence">{L('To‘lov usulini tanlang')}</p>
            <button className="btn primary pay-method" onClick={() => void begin(want, 'tez')}><Wallet size={18} />  {L('Click yoki Payme orqali')}</button>
            <p className="pay-exact">{L('Karta ma’lumoti va SMS kod faqat to‘lov sahifasida kiritiladi. Obuna to‘lovdan keyin o‘zi yoqiladi.')}</p>
            <button className="btn pay-method" onClick={() => void begin(want, 'card')}><CreditCard size={18} />  {L('Kartaga o‘tkazma')}</button>
            {adminLink}
          </div>
        )}

        {stage === 'creating' && <p className="center"><Loader2 className="spin" size={22} />  {L('To‘lov tayyorlanmoqda…')}</p>}

        {stage === 'error' && (
          <div className="center">
            <p className="notice">{err}</p>
            <div className="row" style={{ justifyContent: 'center' }}>{want && <button className="btn primary" onClick={() => void begin(want)}>{L('Qayta urinish')}</button>}<button className="btn" onClick={() => setOpen(false)}>{L('Yopish')}</button></div>
          </div>
        )}

        {stage === 'pending' && pay && pay.method !== 'tez' && (
          <div className="pay-body">
            <button className="pay-amount" onClick={async () => { if (await copy(String(pay.pay_amount))) setNote(L('Summa nusxalandi')); }}>
              <small>{L('O‘tkazish summasi')}</small>
              <span><span><b>{fmtSum(pay.pay_amount ?? pay.amount)}</b>  {L('so‘m')}</span><Copy size={18} /></span>
            </button>
            {!!pay.promo_pct && !!pay.list_amount && <p className="pay-disc">{L('Promo chegirma: −{0}% (asl narx {1} so‘m)', [pay.promo_pct, fmtSum(pay.list_amount)])}</p>}
            <p className="pay-exact">{L('Aynan shu summani o‘tkazing. Summa boshqacha bo‘lsa, obuna o‘zi yoqilmaydi.')}</p>
            <button className="pay-card" onClick={async () => { if (pay.card && await copy(pay.card.replace(/\s+/g, ''))) setNote(L('Karta raqami nusxalandi')); }}>
              <small><CreditCard size={14} />  {L('Karta raqami')}</small>
              <span><b>{pay.card ? groupCard(pay.card) : '—'}</b><Copy size={18} /></span>
            </button>
            {pay.holder && <p className="pay-holder">{L('Qabul qiluvchi: {0}', [pay.holder])}</p>}
            <div className={`pay-timer ${left < 60 ? 'low' : ''}`}><Clock size={16} />  {L('Qolgan vaqt:')} <b>{mm}:{ss}</b></div>
            <ol className="pay-steps">
              <li>{L('Karta raqami va summani nusxalang, keyin bank ilovangizda «Kartaga o‘tkazma» bo‘limini oching.')}</li>
              <li>{pay.holder ? L('Karta raqamini va aynan shu summani kiriting. Qabul qiluvchi ismi «{0}» ekanini tekshiring.', [pay.holder]) : L('Karta raqamini va aynan shu summani kiriting.')}</li>
              <li>{L('O‘tkazgach shu oynaga qayting: obuna 1–2 daqiqada o‘zi yoqiladi, hech narsa bosish shart emas.')}</li>
            </ol>
            <p className="evidence"><Loader2 className="spin" size={14} />  {L('To‘lovingizni kutyapmiz…')}</p>
            {asking && (
              <div className="pay-why" role="group" aria-label={asking === 'close' ? L('Nega to‘lamayapsiz?') : L('Nega bekor qilyapsiz?')}>
                <b>{asking === 'close' ? L('Ketishdan oldin: nega to‘lamayapsiz?') : L('Nega bekor qilyapsiz?')}</b>
                <button className="btn sm" onClick={() => void cancelWith('trust')}>{L('Kartaga o‘tkazishga ishonchim komil emas')}</button>
                <button className="btn sm" onClick={() => void cancelWith('price')}>{L('Narx qimmat')}</button>
                <button className="btn sm" onClick={() => void cancelWith('method')}>{L('Boshqa to‘lov usuli kerak')}</button>
                <button className="btn sm" onClick={() => void cancelWith('later')}>{L('Keyinroq to‘layman')}</button>
                <button className="btn sm" onClick={() => void cancelWith('other')}>{L('Boshqa sabab')}</button>
                {asking === 'close' && <button className="btn sm" onClick={() => { setAsking(false); setOpen(false); }}>{L('To‘lovni ochiq qoldirib yopish')}</button>}
                <button className="btn sm" onClick={() => setAsking(false)}>{L('Davom etaman')}</button>
              </div>
            )}
            <div className="row"><button className="btn" onClick={cancel}>{L('Bekor qilish')}</button><button className="btn" onClick={() => void claim()}>{L('To‘ladim, lekin yoqilmadi')}</button></div>
            {adminLink}
          </div>
        )}

        {stage === 'pending' && pay && pay.method === 'tez' && (
          <div className="pay-body">
            <p className="evidence"><Loader2 className="spin" size={14} />  {L('To‘lovingiz tekshirilmoqda. To‘lagan bo‘lsangiz, obuna bir necha soniyada o‘zi yoqiladi.')}</p>
            {asking && (
              <div className="pay-why" role="group" aria-label={asking === 'close' ? L('Nega to‘lamayapsiz?') : L('Nega bekor qilyapsiz?')}>
                <b>{asking === 'close' ? L('Ketishdan oldin: nega to‘lamayapsiz?') : L('Nega bekor qilyapsiz?')}</b>
                <button className="btn sm" onClick={() => void cancelWith('price')}>{L('Narx qimmat')}</button>
                <button className="btn sm" onClick={() => void cancelWith('method')}>{L('Boshqa to‘lov usuli kerak')}</button>
                <button className="btn sm" onClick={() => void cancelWith('later')}>{L('Keyinroq to‘layman')}</button>
                <button className="btn sm" onClick={() => void cancelWith('other')}>{L('Boshqa sabab')}</button>
                {asking === 'close' && <button className="btn sm" onClick={() => { setAsking(false); setOpen(false); }}>{L('To‘lovni ochiq qoldirib yopish')}</button>}
                <button className="btn sm" onClick={() => setAsking(false)}>{L('Davom etaman')}</button>
              </div>
            )}
            {pay.pay_url && <button className="btn primary" style={{ width: '100%' }} onClick={() => { if (pay.pay_url) goToPayPage(pay.pay_url); }}><Wallet size={16} />  {L('To‘lov sahifasini qayta ochish')}</button>}
            <div className="row"><button className="btn" onClick={cancel}>{L('Bekor qilish')}</button><button className="btn" onClick={() => void claim()}>{L('To‘ladim, lekin yoqilmadi')}</button></div>
            {adminLink}
          </div>
        )}

        {stage === 'receipt' && pay && (
          <div className="pay-body">
            <p>{L('To‘lov chekining rasmini (skrinshot) yuklang. Admin tekshirib, obunangizni yoqadi.')}</p>
            <label className="btn" style={{ width: '100%', justifyContent: 'center' }}>
              <ImageUp size={16} aria-hidden="true" />  {receipt ? receipt.name : L('Chek rasmini tanlash')}
              <input type="file" accept="image/*" hidden onChange={(e) => { setReceipt(e.target.files?.[0] ?? null); e.target.value = ''; }} />
            </label>
            <button className="btn primary" style={{ width: '100%' }} disabled={!receipt || sending} onClick={() => void sendReceipt()}>{sending ? <Loader2 className="spin" size={16} /> : <Send size={16} />}  {L('Chekni yuborish')}</button>
            <div className="row"><button className="btn" onClick={() => setStage(left > 0 ? 'pending' : 'ended')}>{L('Orqaga')}</button></div>
            {adminLink}
          </div>
        )}

        {stage === 'sent' && (
          <div className="center">
            <span className="paid-ico"><Check size={34} /></span>
            <p>{L('Chek adminga yuborildi. Admin tekshirgach, obunangiz yoqiladi.')}</p>
            {adminLink}
            <button className="btn primary" onClick={() => setOpen(false)}>{L('Yopish')}</button>
          </div>
        )}

        {stage === 'success' && (
          <div className="center">
            <span className="paid-ico"><Check size={34} /></span>
            <p>{L('Obunangiz yoqildi')}{pay && pay.days >= 30 ? ` (${pay.days === 365 ? L('12 oy') : L('{0} oy', [Math.round(pay.days / 30)])})` : ''}{L('. Omad!')}</p>
            <button className="btn primary" onClick={() => setOpen(false)}>{L('Davom etish')}</button>
          </div>
        )}

        {stage === 'ended' && (
          <div className="center">
            <p>{L('To‘lov vaqti tugadi. Pulni o‘tkazgan bo‘lsangiz, chekni yuboring. O‘tkazmagan bo‘lsangiz, qaytadan boshlang.')}</p>
            <div className="row" style={{ justifyContent: 'center' }}>{pay && <button className="btn" onClick={() => void claim()}>{L('Chekni yuborish')}</button>}{want && <button className="btn primary" onClick={() => void begin(want)}>{L('Qayta to‘lash')}</button>}</div>
            {adminLink}
          </div>
        )}
        {note && <p className="evidence center">{note}</p>}
      </div>
    </div>
  );
}
