// Profil: do'stlarni taklif qilish — shaxsiy havola (sayt va Telegram), ulashish, statistika.
import { ChevronDown, Copy, Gift, Send, Share2 } from 'lucide-react';
import { trackUser } from '../lib/track';
import { useState } from 'react';
import { useCached } from '../lib/cached';
import { getAccount } from '../lib/account';
import { L } from '../i18n';

interface Ref {
  code: string; invited: number; activated: number; xpEach: number; qualified?: number; bot: string | null;
  campaign?: { qualified: number; holdDays: number; tiers: { members: number; days: number; voiceMin?: number; discountPct?: number }[]; chatRef: string; channelRef: string } | null;
  groupInviteUrl?: string | null;
  /** Taklif eslatmalari faqat guruh ichida chiqadi: false bo'lsa — o'zi ham guruhga qo'shilishi kerak. */
  inGroup?: boolean | null;
  groupUrl?: string | null;
}

/** collapsible — profil boshida yig'iladigan ko'rinish (egasi, 2026-12-15: «qidirib topishlari qiyin»). */
export function InviteCard({ collapsible = false }: { collapsible?: boolean } = {}) {
  const acc = getAccount();
  const [r] = useCached<Ref>('referral', acc?.token ?? '', acc ? () => fetch('/api/referral', { headers: { 'x-token': acc.token } }).then((x) => (x.ok ? (x.json() as Promise<Ref>) : null)) : null);
  const [msg, setMsg] = useState('');
  if (!acc) return null;
  if (!r) return <section className={`card ${collapsible ? 'invite-fold-skel' : 'invite-skel'}`} aria-hidden="true" />; // birinchi ochilish: joy oldindan band
  const link = r.bot ? `https://t.me/${r.bot}?start=ref_${r.code}` : `${location.origin}/?ref=${r.code}`;
  const text = L('Men Sellzen’da ingliz tilini o‘rganyapman — sen ham qo‘shil:');
  const qualified = r.campaign?.qualified ?? 0;
  const next = r.campaign?.tiers.find((t) => qualified < t.members) ?? r.campaign?.tiers.at(-1);
  const target = next?.members ?? 0;
  const goalPct = target ? Math.min(100, qualified / target * 100) : 0;
  const share = async () => {
    trackUser('referral_share');
    try { if (navigator.share) { await navigator.share({ title: 'Sellzen', text, url: link }); return; } } catch { /* bekor qilindi */ }
    await navigator.clipboard?.writeText(`${text} ${link}`).catch(() => undefined); setMsg(L('Havola nusxalandi'));
  };
  const intro = <p className="muted" style={{ margin: '2px 0 10px' }}>{L('Do‘stingiz ro‘yxatdan o‘tib, birinchi darsni bajarsa — ikkalangizga +{0} XP.', [r.xpEach])}</p>;
  const body = (<>
      {r.campaign && next && (
        <div className="invite-goal">
          <p><b>{L('Guruhdagi {0} faol do‘st — {1}', [next.members, [next.days ? L('{0} kun Starter', [next.days]) : '', next.voiceMin ? L('{0} daqiqa AI ustoz', [next.voiceMin]) : '', next.discountPct ? L('Premium’ga {0}% chegirma', [next.discountPct]) : ''].filter(Boolean).join(' + ')])}</b></p>
          <div className="invite-bar" role="progressbar" aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(qualified, target)} aria-label={L('Guruhdagi taklif mukofoti')}><i style={{ width: `${goalPct}%` }} /></div>
          <small className="muted">{L('{0} ta taklif tasdiqlandi. Do‘st guruhga qo‘shilib, {1} kun qolsa sanaladi. Har 5 ta do‘st uchun yana +1 daqiqa AI ustoz.', [qualified, r.campaign.holdDays])}</small>
          {r.groupInviteUrl
            ? <div className="invite-link"><code>{r.groupInviteUrl.replace(/^https?:\/\//, '')}</code><button className="icon-btn sm" aria-label={L('Guruh havolasini nusxalash')} onClick={() => { void navigator.clipboard?.writeText(r.groupInviteUrl!).then(() => setMsg(L('Havola nusxalandi'))); }}><Copy size={16} /></button></div>
            : r.bot
              ? <a className="btn sm" href={`https://t.me/${r.bot}?start=taklif`} target="_blank" rel="noreferrer"><Send size={14} /> {L('Guruh havolasini botdan olish')}</a>
              : null}
          {r.groupInviteUrl && r.inGroup === false && (
            <p className="muted" style={{ margin: '8px 0 0' }}>
              {L('Do‘stingiz qo‘shilgani haqidagi xabar faqat guruh ichida, sizga ko‘rinadigan bo‘lib chiqadi. Uni ko‘rish uchun o‘zingiz ham guruhga qo‘shiling.')}
              {r.groupUrl && <>{' '}<a href={r.groupUrl} target="_blank" rel="noreferrer">{L('Guruhga qo‘shilish')}</a></>}
            </p>
          )}
        </div>
      )}
      <div className="invite-link"><code>{link.replace(/^https?:\/\//, '')}</code><button className="icon-btn sm" aria-label={L('Nusxalash')} onClick={() => { void navigator.clipboard?.writeText(link).then(() => setMsg(L('Havola nusxalandi'))); }}><Copy size={16} /></button></div>
      <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
        <span className="muted">{L('Ro‘yxatdan o‘tgan: {0} · dars boshlagan: {1}', [r.invited, r.activated])}</span>
        <button className="btn primary sm" onClick={() => void share()}><Share2 size={15} /> {L('Ulashish')}</button>
      </div>
      {msg && <p className="evidence">{msg}</p>}
  </>);
  if (collapsible) {
    const summary = r.campaign && target
      ? L('{0} / {1} do‘st · keyingi sovg‘agacha {2} ta', [qualified, target, Math.max(0, target - qualified)])
      : L('Ro‘yxatdan o‘tgan: {0} · dars boshlagan: {1}', [r.invited, r.activated]);
    return (
      <details className="card invite invite-fold">
        <summary>
          <span className="blob orange"><Gift /></span>
          <span className="invite-sum"><b>{L('Do‘stlarni taklif qilish')}</b><small className="muted">{summary}</small></span>
          <ChevronDown className="invite-chev" size={18} aria-hidden="true" />
        </summary>
        <div className="invite-fold-body">{intro}{body}</div>
      </details>
    );
  }
  return (
    <section className="card invite">
      <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
        <span className="blob orange"><Gift /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ margin: 0 }}>{L('Taklif havolangiz')}</h3>
          {intro}
        </div>
      </div>
      {body}
    </section>
  );
}
