import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { L } from '../i18n';

interface GroupConfig {
  chatRef: string; channelRef: string; enabled: boolean; deleteService: boolean; requireSubscription: boolean;
  blockLinks: boolean; blockedWords: string[]; rewardEnabled: boolean; holdDays: number; discountDays: number;
  winnersEnabled: boolean; winnersWeekday: number; winnersHour: number;
  tiers: Tier[]; quizQuestions: { prompt: string; options: string[]; answerIndex: number; explanation: string }[]; members?: number; qualified?: number;
  topInviters?: { tgId: number; name: string; joined: number; qualified: number; rewardedAt: number | null }[];
  botGroupAdmin?: boolean; canDeleteMessages?: boolean; canRestrictMembers?: boolean; canInviteUsers?: boolean; botChannelAdmin?: boolean;
}
interface Tier { members: number; days: number; voiceMin: number; discountPct: number }
const STARTER_PRESETS = [0, 7, 30, 90, 180];
interface WebhookStatus { checked: boolean; configured: boolean; pendingUpdates: number; lastError: string | null; allowedUpdates: string[] }

async function call<T>(init?: RequestInit, path = '/api/admin/telegram-groups'): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? L('Xato {0}', [res.status]));
  return body as T;
}

export function AdminTelegramGroups() {
  const [group, setGroup] = useState<GroupConfig | null>(null);
  const [webhook, setWebhook] = useState<WebhookStatus | null>(null);
  const [words, setWords] = useState('');
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [quizText, setQuizText] = useState('[]');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ text: string; winners: number } | null>(null);

  const load = async () => {
    try {
      const data = await call<{ groups: GroupConfig[]; webhook: WebhookStatus | null }>();
      const active = data.groups[0];
      if (!active) throw new Error(L('Guruh sozlamasi topilmadi.'));
      setGroup(active); setWebhook(data.webhook); setWords(active.blockedWords.join('\n')); setTiers(active.tiers.map((t) => ({ members: t.members, days: t.days, voiceMin: t.voiceMin ?? 0, discountPct: t.discountPct ?? 0 }))); setQuizText(JSON.stringify(active.quizQuestions, null, 2));
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
  };
  useEffect(() => { void load(); }, []);

  const save = async () => {
    if (!group) return;
    const parsedTiers = tiers;
    let quizQuestions: GroupConfig['quizQuestions'];
    try {
      if (!parsedTiers.length) throw new Error(L('Kamida bitta mukofot pog‘onasi qo‘shing.'));
      if (parsedTiers.some((t) => !t.days && !t.voiceMin && !t.discountPct)) throw new Error(L('Har pog‘onada kamida bitta sovg‘a bo‘lsin.'));
      quizQuestions = JSON.parse(quizText) as GroupConfig['quizQuestions'];
      if (!Array.isArray(quizQuestions) || quizQuestions.length === 0) throw new Error(L('Quiz savollari JSON ro‘yxati bo‘lsin.'));
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); return; }
    const cleanWords = words.split(/\r?\n/).map((w) => w.trim()).filter(Boolean);
    setBusy(true); setMessage(null);
    try {
      const data = await call<{ groups: GroupConfig[] }>({ method: 'PUT', body: JSON.stringify({ group: { ...group, blockedWords: cleanWords, tiers: parsedTiers, quizQuestions } }) });
      const saved = data.groups[0] ?? group;
      setGroup({ ...saved, botGroupAdmin: saved.botGroupAdmin ?? group.botGroupAdmin, canDeleteMessages: saved.canDeleteMessages ?? group.canDeleteMessages,
        canRestrictMembers: saved.canRestrictMembers ?? group.canRestrictMembers, canInviteUsers: saved.canInviteUsers ?? group.canInviteUsers, botChannelAdmin: saved.botChannelAdmin ?? group.botChannelAdmin });
      setQuizText(JSON.stringify(saved.quizQuestions, null, 2)); setMessage({ ok: true, text: L('Sozlamalar saqlandi.') });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };

  const reconnectWebhook = async () => {
    setBusy(true); setMessage(null);
    try {
      const data = await call<{ webhook: WebhookStatus }>({ method: 'POST' }, '/api/admin/telegram-groups/webhook');
      setWebhook(data.webhook); setMessage({ ok: true, text: L('Webhook qayta ulandi.') });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };

  const winners = async (publish: boolean) => {
    if (publish && !window.confirm(L('G‘oliblar ro‘yxati hozir guruhga yuboriladi. Davom etasizmi?'))) return;
    setBusy(true); setMessage(null);
    try {
      if (publish) {
        const r = await call<{ posted: boolean; winners: number }>({ method: 'POST' }, '/api/admin/telegram-groups/winners');
        setMessage({ ok: true, text: r.posted ? L('E’lon guruhga yuborildi: {0} ta g‘olib.', [r.winners]) : L('Oxirgi e’londan beri yangi g‘olib yo‘q — guruhga hech narsa yozilmadi.') });
        setPreview(null);
      } else setPreview(await call<{ text: string; winners: number }>(undefined, '/api/admin/telegram-groups/winners'));
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };

  const [pinMenu, setPinMenu] = useState(true);
  const postMenu = async () => {
    if (!window.confirm(L('Guruhga «Do‘stni taklif qilish» tugmali xabar yuboriladi. Davom etasizmi?'))) return;
    setBusy(true); setMessage(null);
    try {
      const r = await call<{ messageId: number; pinned: boolean }>({ method: 'POST', body: JSON.stringify({ pin: pinMenu }) }, '/api/admin/telegram-groups/menu');
      setMessage({ ok: true, text: pinMenu && !r.pinned ? L('Xabar yuborildi, lekin qadab bo‘lmadi: botga «Xabarlarni qadash» huquqini bering.') : L('Tugmali xabar guruhga yuborildi.') });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };

  const toggle = (key: 'enabled' | 'deleteService' | 'requireSubscription' | 'blockLinks' | 'rewardEnabled' | 'winnersEnabled', label: string) => group && (
    <label className="limit-row" key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <span><b>{L(label)}</b></span>
      <input type="checkbox" role="switch" checked={group[key]} onChange={(e) => setGroup({ ...group, [key]: e.target.checked })} />
    </label>
  );

  if (!group) return <section className="card">{message ? <p className="notice">{message.text}</p> : <p className="muted">{L('Yuklanmoqda…')}</p>}</section>;
  return <>
    {message && <p className={message.ok ? 'notice ok' : 'notice'} role="status">{message.text}</p>}
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Sellzen Telegram guruhi')}</h3>
      <p className="muted">{L('Guruh va kanal username’i yoki Telegram chat ID’si. Bot ikkalasida admin bo‘lishi kerak.')}</p>
      <p className="notice">{L('Botga guruhda xabar o‘chirish, a’zoni cheklash va taklif havolasi yaratish huquqlarini bering. Kanal a’zoligini tekshirish uchun bot kanal admini ham bo‘lsin.')}</p>
      <p className="muted">{L('Bot ruxsatlari holati')}: {L('Guruh admini')} {group.botGroupAdmin ? '✅' : '❌'} · {L('Xabar o‘chirish')} {group.canDeleteMessages ? '✅' : '❌'} · {L('A’zoni cheklash')} {group.canRestrictMembers ? '✅' : '❌'} · {L('Taklif qilish')} {group.canInviteUsers ? '✅' : '❌'} · {L('Kanal admini')} {group.botChannelAdmin ? '✅' : '❌'}</p>
      {webhook && <p className={webhook.checked && webhook.configured && !webhook.lastError ? 'notice ok' : 'notice'}>
        {L('Webhook holati')}: {!webhook.checked ? L('Telegram holatini olib bo‘lmadi') : webhook.configured ? L('Ulangan') : L('Ulanmagan')} · {L('Kutayotgan yangilanishlar')}: {webhook.pendingUpdates}
        {webhook.lastError && <> · {L('Oxirgi xato')}: {webhook.lastError}</>}
        {webhook.checked && <><br />{L('Qabul qilinadigan yangilanishlar')}: {webhook.allowedUpdates.join(', ') || '—'}</>}
      </p>}
      <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 12 }}><button className="btn sm" disabled={busy} onClick={() => void reconnectWebhook()}>{busy ? L('Ulanmoqda…') : L('Webhookni qayta ulash')}</button></div>
      <div className="limit-rows">
        <label className="limit-row"><b>{L('Guruh')}</b><input value={group.chatRef} readOnly aria-readonly="true" /></label>
        <label className="limit-row"><b>{L('Majburiy obuna kanali')}</b><input value={group.channelRef} onChange={(e) => setGroup({ ...group, channelRef: e.target.value })} /></label>
        {toggle('enabled', L('Guruh botini yoqish'))}
        {toggle('deleteService', L('A’zo kirdi/chiqdi xabarlarini o‘chirish'))}
        {toggle('requireSubscription', L('Yozish uchun kanalga obuna bo‘lish sharti'))}
        {toggle('blockLinks', L('A’zolarning havolalarini o‘chirish'))}
      </div>
      <label className="limit-row" style={{ display: 'grid', gap: 6, marginTop: 12 }}><b>{L('Bloklanadigan nomaqbul so‘zlar')}</b><small className="muted">{L('Har qatorga bitta so‘z yoki ibora yozing.')}</small>
        <textarea rows={6} value={words} onChange={(e) => setWords(e.target.value)} placeholder={L('So‘zlarni har qatorga bittadan kiriting')} />
      </label>
      <p className="muted" style={{ fontSize: 13 }}>{L('Guruh a’zolari: {0} · Shartni bajargan takliflar: {1}', [group.members ?? 0, group.qualified ?? 0])}</p>
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Do‘st taklif qilish mukofotlari')}</h3>
      <p className="muted">{L('Taklif qilingan yangi a’zo guruhda va kanalda belgilangan kun qolib, Sellzen’da dars bajargandan keyin sanaladi. /taklif buyrug‘i har bir odam uchun alohida havola beradi.')}</p>
      {toggle('rewardEnabled', L('Taklif mukofotlarini yoqish'))}
      <label className="limit-row"><b>{L('A’zoning guruhda qolish muddati, kun')}</b><input type="number" min={1} max={30} value={group.holdDays} onChange={(e) => setGroup({ ...group, holdDays: Number(e.target.value) })} /></label>
      <label className="limit-row"><b>{L('Premium chegirmasining amal qilish muddati, kun')}</b><input type="number" min={1} max={30} value={group.discountDays} onChange={(e) => setGroup({ ...group, discountDays: Number(e.target.value) })} /></label>
      <div style={{ display: 'grid', gap: 6, marginTop: 12 }}><b>{L('Mukofot pog‘onalari')}</b>
        <small className="muted">{L('Do‘stlar soniga yetganda sovg‘a beriladi. Starter kunlari jami hisoblanadi: yuqori pog‘ona oldingisi bilan farqni qo‘shadi. AI ustoz daqiqalari va Premium chegirmasi har pog‘onada alohida beriladi. Tabrik faqat o‘ziga shaxsiy xabarda boradi.')}</small>
        <div className="table-scroll"><table className="data">
          <thead><tr><th>{L('Do‘stlar')}</th><th>{L('Starter, kun')}</th><th>{L('AI ustoz, daqiqa')}</th><th>{L('Premium chegirma, %')}</th><th /></tr></thead>
          <tbody>{tiers.map((t, i) => {
            const set = (k: keyof Tier, v: number) => setTiers(tiers.map((x, j) => j === i ? { ...x, [k]: Number.isFinite(v) ? v : 0 } : x));
            return <tr key={i}>
              <td><input type="number" min={1} max={100000} value={t.members} onChange={(e) => set('members', Number(e.target.value))} aria-label={L('Do‘stlar soni')} style={{ width: 80 }} /></td>
              <td><select value={STARTER_PRESETS.includes(t.days) ? t.days : -1} onChange={(e) => { const v = Number(e.target.value); if (v >= 0) set('days', v); }} aria-label={L('Starter muddati')}>
                {STARTER_PRESETS.map((d) => <option key={d} value={d}>{d === 0 ? L('yo‘q') : d === 7 ? L('1 hafta') : d === 30 ? L('1 oy') : d === 90 ? L('3 oy') : L('6 oy')}</option>)}
                {!STARTER_PRESETS.includes(t.days) && <option value={-1}>{L('{0} kun', [t.days])}</option>}
              </select></td>
              <td><input type="number" min={0} max={600} value={t.voiceMin} onChange={(e) => set('voiceMin', Number(e.target.value))} aria-label={L('AI ustoz daqiqalari')} style={{ width: 80 }} /></td>
              <td><input type="number" min={0} max={90} value={t.discountPct} onChange={(e) => set('discountPct', Number(e.target.value))} aria-label={L('Premium chegirmasi')} style={{ width: 70 }} /></td>
              <td><button className="btn sm" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>{L('O‘chirish')}</button></td>
            </tr>;
          })}</tbody>
        </table></div>
        <div className="row"><button className="btn sm" disabled={tiers.length >= 12} onClick={() => { const last = tiers.at(-1); setTiers([...tiers, { members: (last?.members ?? 0) + 5, days: last?.days ?? 0, voiceMin: 0, discountPct: 0 }]); }}>{L('+ Pog‘ona qo‘shish')}</button></div>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : L('Saqlash')}</button></div>
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Guruhdagi tugmalar')}</h3>
      <p className="muted">{L('A’zolar buyruq yozmaydi: «🎁 Do‘stni taklif qilish» va «📊 Mening natijam» tugmalarini bosadi. Havola va natija faqat bosgan odamga ko‘rinadi. Yangi a’zoga ham shu tugmalar faqat o‘ziga ko‘rinadigan xabarda chiqadi.')}</p>
      <label className="limit-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span><b>{L('Tepaga qadash')}</b></span>
        <input type="checkbox" role="switch" checked={pinMenu} onChange={(e) => setPinMenu(e.target.checked)} />
      </label>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button className="btn sm" disabled={busy} onClick={() => void postMenu()}>{L('Guruhga tugmali xabar yuborish')}</button>
      </div>
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('G‘oliblar e’loni')}</h3>
      <p className="muted">{L('Oxirgi e’londan beri yangi pog‘onaga yetganlar ro‘yxati guruhga ovozsiz yuboriladi: faqat ism va yutgan sovg‘asi. Boshqalarning natijasi ko‘rsatilmaydi. Yangi g‘olib bo‘lmasa, hech narsa yozilmaydi.')}</p>
      {toggle('winnersEnabled', L('Har hafta avtomatik e’lon qilish'))}
      <label className="limit-row"><b>{L('Hafta kuni')}</b><select value={group.winnersWeekday} onChange={(e) => setGroup({ ...group, winnersWeekday: Number(e.target.value) })}>
        {[L('Yakshanba'), L('Dushanba'), L('Seshanba'), L('Chorshanba'), L('Payshanba'), L('Juma'), L('Shanba')].map((d, i) => <option key={i} value={i}>{d}</option>)}
      </select></label>
      <label className="limit-row"><b>{L('Soat (Toshkent vaqti)')}</b><input type="number" min={0} max={23} value={group.winnersHour} onChange={(e) => setGroup({ ...group, winnersHour: Number(e.target.value) })} /></label>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button className="btn sm" disabled={busy} onClick={() => void winners(false)}>{L('Ko‘rib chiqish')}</button>
        <button className="btn sm" disabled={busy} onClick={() => void winners(true)}>{L('Hozir e’lon qilish')}</button>
        <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : L('Saqlash')}</button>
      </div>
      {preview && (preview.winners ? <pre style={{ whiteSpace: 'pre-wrap', marginTop: 12 }}>{preview.text}</pre> : <p className="muted" style={{ marginTop: 12 }}>{L('Hozircha yangi g‘olib yo‘q.')}</p>)}
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Eng ko‘p taklif qilganlar')}</h3>
      {group.topInviters?.length ? <div className="table-scroll"><table className="data">
        <thead><tr><th>#</th><th>{L('Ism')}</th><th>{L('Qo‘shilgan')}</th><th>{L('Shartni bajargan')}</th><th>{L('Olgan pog‘ona')}</th></tr></thead>
        <tbody>{group.topInviters.map((r, i) => <tr key={r.tgId}><td>{i + 1}</td><td>{r.name || `TG ${r.tgId}`}</td><td>{r.joined}</td><td><b>{r.qualified}</b></td><td>{r.rewardedAt ? L('{0} ta do‘st', [r.rewardedAt]) : '—'}</td></tr>)}</tbody>
      </table></div> : <p className="muted">{L('Hali taklif qilingan a’zo yo‘q.')}</p>}
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Haftalik til musobaqasi')}</h3>
      <p className="muted">{L('Guruh admini haftada bir marta /quiz buyrug‘ini yuboradi. Javoblar tugma orqali olinadi, ballar va kuchli beshlik quiz xabarida jonli yangilanadi.')}</p>
      <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('Savollar banki (JSON)')}</b><small className="muted">{L('Har savolda prompt, options, answerIndex va explanation maydonlari bo‘lsin. Javob indeksi 0 dan boshlanadi.')}</small>
        <textarea rows={16} value={quizText} onChange={(e) => setQuizText(e.target.value)} spellCheck={false} />
      </label>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : L('Saqlash')}</button></div>
    </section>
  </>;
}
