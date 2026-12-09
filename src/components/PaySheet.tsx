import { Check, Clock, Copy, CreditCard, Loader2, X } from 'lucide-react';
import { trackUser } from '../lib/track';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LANG_PLAN, SALE_PLANS, TRACK_NAME, type PlanId } from '../config';
import { getAccount, type Account } from '../lib/account';
import { confetti, sfx } from '../lib/fx';
import { PAY_EVENT, type PayTrack, createPayment, fmtSum, openPaymentId, payCancel, payClaim, payConfig, payStatus, refreshEntitlements, rememberOpen, type PayView } from '../lib/pay';
import { JoinForm } from './JoinForm';
import { L } from '../i18n';

type Stage = 'account' | 'creating' | 'pending' | 'success' | 'ended' | 'error';

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try { const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); document.body.removeChild(ta); return ok; } catch { return false; }
  }
}
const groupCard = (c: string) => c.replace(/\s+/g, '').replace(/(\d{4})(?=\d)/g, '$1 ');

/** Kartaga o'tkazma orqali to'lov oynasi: aniq summa, karta, 5 daqiqalik taymer va holatni kuzatish. */
export function PaySheet() {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>('creating');
  const [want, setWant] = useState<{ track: PayTrack; days: number } | null>(null);
  const [pay, setPay] = useState<PayView | null>(null);
  const [err, setErr] = useState('');
  const [left, setLeft] = useState(0);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false); // bekor qilish sababi so'rovi (hook'lar shartli return'dan oldin turishi shart)
  const deadline = useRef(0);

  const begin = useCallback(async (w: { track: PayTrack; days: number }) => {
    setErr(''); setStage('creating'); trackUser('checkout_start');
    const attempt = async (): Promise<PayView> => createPayment(w.track, w.days);
    try {
      let v: PayView;
      try { v = await attempt(); } catch (first) {
        // Vaqtinchalik uzilish (to'lov xizmati band / tarmoq): bir marta o'zi qayta urinadi — foydalanuvchi "xato" ko'rib ketib qolmasin
        if (/hozir javob bermayapti|aloqa yo‘q/i.test((first as Error).message)) { await new Promise((r) => setTimeout(r, 1500)); v = await attempt(); } else throw first;
      }
      rememberOpen(v.id); setPay(v); deadline.current = Date.now() + v.expires_in * 1000; setLeft(v.expires_in); setStage('pending');
    } catch (e) { setErr((e as Error).message); setStage('error'); }
  }, []);

  useEffect(() => {
    const on = (e: Event) => {
      const w = (e as CustomEvent<{ track: PayTrack; days: number }>).detail;
      setWant(w); setOpen(true); setPay(null); setNote('');
      if (!getAccount()) setStage('account'); else void begin(w);
    };
    window.addEventListener(PAY_EVENT, on);
    return () => window.removeEventListener(PAY_EVENT, on);
  }, [begin]);

  // Sahifa qayta ochilganda tugallanmagan to'lovni tiklaymiz
  useEffect(() => {
    const id = openPaymentId();
    if (!id || !getAccount()) return;
    void payConfig().then(async (c) => {
      if (!c.enabled) return;
      try {
        const v = await payStatus(id);
        if (v.status === 'pending' || v.status === 'prepared') { setPay(v); deadline.current = Date.now() + v.expires_in * 1000; setLeft(v.expires_in); setStage('pending'); setOpen(true); }
        else { rememberOpen(null); if (v.status === 'success') void refreshEntitlements(); }
      } catch { rememberOpen(null); }
    });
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
  const plan = langUnlock ? { title: langUnlock[1] === 'a1' ? L('Tilni ochish: A1') : L('Tilni ochish: A2+') } : key ? (key === 'pass_day' ? { title: L('1 kunga faollashtirish') } : key === 'pass_week' ? { title: L('7 kunga faollashtirish') } : key === 'pack_voice' ? { title: L('Qo‘shimcha paket: ovozli suhbat') } : key === 'pack_writing' ? { title: L('Qo‘shimcha paket: AI Writing baholash') } : key === 'pack_speaking' ? { title: L('Qo‘shimcha paket: AI Speaking baholash') } : (key === 'lang' ? LANG_PLAN : SALE_PLANS.find((p) => p.id === key) ?? { title: TRACK_NAME[key as keyof typeof TRACK_NAME] ?? L('Obuna') })) : null;
  const close = () => { if (stage === 'pending') setNote(L('To‘lov fonda kuzatiladi: o‘tkazma qilsangiz, obuna avtomatik yoqiladi.')); setOpen(false); };
  const cancel = (): void => { if (pay) setAsking(true); };
  /** Bekor qilish sababini bir bosishda so'raymiz (ixtiyoriy) — nega to'lanmayotganini bilish uchun. */
  const cancelWith = async (why?: string): Promise<void> => {
    if (!pay) return;
    try { await payCancel(pay.id, why); } catch { /* */ }
    setAsking(false); rememberOpen(null); setStage('ended');
  };
  /** «Men o'tkazdim»: holatni darhol so'raydi (server Hamyon'dan o'zi tekshiradi) va natijani aytadi. */
  const checkNow = async (): Promise<void> => {
    if (!pay) return;
    void payClaim(pay.id);
    setNote(L('To‘lov kutilmoqda…'));
    try {
      const v = await payStatus(pay.id);
      if (v.status === 'success') { setStage('success'); rememberOpen(null); sfx('level'); confetti(80); void refreshEntitlements(); setNote(''); }
      else if (v.status === 'cancelled' || v.status === 'expired' || v.status === 'failed') { setStage('ended'); rememberOpen(null); setNote(''); }
      else setNote(L('Hali tushmadi. Bir necha soniya kuting — tizim avtomatik tekshiradi.'));
    } catch { setNote(L('Hali tushmadi. Bir necha soniya kuting — tizim avtomatik tekshiradi.')); }
  };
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
            <JoinForm text={L('Obuna hisobingizga yoziladi: boshqa qurilmada ham shu hisob bilan kirasiz.')} onJoined={(_a: Account) => void begin(want)} />
          </div>
        )}

        {stage === 'creating' && <p className="center"><Loader2 className="spin" size={22} />  {L('To‘lov tayyorlanmoqda…')}</p>}

        {stage === 'error' && (
          <div className="center">
            <p className="notice">{err}</p>
            <div className="row" style={{ justifyContent: 'center' }}>{want && <button className="btn primary" onClick={() => void begin(want)}>{L('Qayta urinish')}</button>}<button className="btn" onClick={() => setOpen(false)}>{L('Yopish')}</button></div>
          </div>
        )}

        {stage === 'pending' && pay && (
          <div className="pay-body">
            <button className="pay-amount" onClick={async () => { if (await copy(String(pay.pay_amount))) setNote(L('Summa nusxalandi')); }}>
              <small>{L('O‘tkazish summasi')}</small>
              <span><span><b>{fmtSum(pay.pay_amount ?? pay.amount)}</b>  {L('so‘m')}</span><Copy size={18} /></span>
            </button>
            {!!pay.promo_pct && !!pay.list_amount && <p className="pay-disc">{L('Promo chegirma: −{0}% (asl narx {1} so‘m)', [pay.promo_pct, fmtSum(pay.list_amount)])}</p>}
            <p className="pay-exact">{L('Aynan shu summani o‘tkazing')}{pay.pay_amount && pay.pay_amount !== pay.amount ? L(' (asl narxdan {0} so‘m farq tizim to‘lovni aniqlashi uchun kerak)', [fmtSum(pay.pay_amount - pay.amount)]) : ''}{L('. Boshqa summa tanilmaydi.')}</p>
            <button className="pay-card" onClick={async () => { if (pay.card && await copy(pay.card.replace(/\s+/g, ''))) setNote(L('Karta raqami nusxalandi')); }}>
              <small><CreditCard size={14} />  {L('Karta raqami')}</small>
              <span><b>{pay.card ? groupCard(pay.card) : '—'}</b><Copy size={18} /></span>
            </button>
            <div className={`pay-timer ${left < 60 ? 'low' : ''}`}><Clock size={16} />  {L('Qolgan vaqt:')} <b>{mm}:{ss}</b></div>
            <ol className="pay-steps">
              <li>{L('Banking ilovangizda “kartaga o‘tkazma”ni oching.')}</li>
              <li>{L('Yuqoridagi karta va summani kiriting (nusxalash uchun bosing).')}</li>
              <li>{L('O‘tkazma qilingach, obuna bir necha soniyada o‘zi yoqiladi.')}</li>
            </ol>
            <p className="evidence"><Loader2 className="spin" size={14} />  {L('To‘lov kutilmoqda…')}</p>
            <button className="btn primary" style={{ width: '100%' }} onClick={() => void checkNow()}>{L('Men o‘tkazdim — tekshirish')}</button>
            {asking && (
              <div className="pay-why" role="group" aria-label={L('Nega bekor qilyapsiz?')}>
                <b>{L('Nega bekor qilyapsiz?')}</b>
                <button className="btn sm" onClick={() => void cancelWith('trust')}>{L('Kartaga o‘tkazishga ishonchim komil emas')}</button>
                <button className="btn sm" onClick={() => void cancelWith('price')}>{L('Narx qimmat')}</button>
                <button className="btn sm" onClick={() => void cancelWith('method')}>{L('Boshqa to‘lov usuli kerak')}</button>
                <button className="btn sm" onClick={() => void cancelWith('later')}>{L('Keyinroq to‘layman')}</button>
                <button className="btn sm" onClick={() => void cancelWith('other')}>{L('Boshqa sabab')}</button>
                <button className="btn sm" onClick={() => setAsking(false)}>{L('Davom etaman')}</button>
              </div>
            )}
            <div className="row"><button className="btn" onClick={cancel}>{L('Bekor qilish')}</button><button className="btn" onClick={close}>{L('Yopish (fonda kuzatiladi)')}</button></div>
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
            <p>{L('To‘lov amalga oshmadi yoki muddati tugadi. Agar pulni o‘tkazgan bo‘lsangiz, bir necha daqiqa kuting: tizim uni avtomatik tekshiradi. Obuna yoqilmasa, quyidagi tugma orqali yordamga yozing.')}</p>
            <div className="row" style={{ justifyContent: 'center' }}><a className="btn" href="#/support" onClick={() => setOpen(false)}>{L('Yordamga yozish')}</a>{want && <button className="btn primary" onClick={() => void begin(want)}>{L('Qayta to‘lash')}</button>}<button className="btn" onClick={() => setOpen(false)}>{L('Yopish')}</button></div>
          </div>
        )}
        {note && <p className="evidence center">{note}</p>}
      </div>
    </div>
  );
}
