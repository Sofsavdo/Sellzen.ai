import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { L } from '../i18n';

interface GroupConfig {
  chatRef: string; channelRef: string; enabled: boolean; deleteService: boolean; requireSubscription: boolean;
  blockLinks: boolean; blockedWords: string[]; rewardEnabled: boolean; holdDays: number;
  tiers: { members: number; days: number }[]; quizQuestions: { prompt: string; options: string[]; answerIndex: number; explanation: string }[]; members?: number; qualified?: number;
  botGroupAdmin?: boolean; canDeleteMessages?: boolean; canRestrictMembers?: boolean; canInviteUsers?: boolean; botChannelAdmin?: boolean;
}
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
  const [tiers, setTiers] = useState('10:30\n25:90\n50:180\n100:365');
  const [quizText, setQuizText] = useState('[]');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const data = await call<{ groups: GroupConfig[]; webhook: WebhookStatus | null }>();
      const active = data.groups[0];
      if (!active) throw new Error(L('Guruh sozlamasi topilmadi.'));
      setGroup(active); setWebhook(data.webhook); setWords(active.blockedWords.join('\n')); setTiers(active.tiers.map((t) => `${t.members}:${t.days}`).join('\n')); setQuizText(JSON.stringify(active.quizQuestions, null, 2));
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
  };
  useEffect(() => { void load(); }, []);

  const save = async () => {
    if (!group) return;
    let parsedTiers: { members: number; days: number }[];
    let quizQuestions: GroupConfig['quizQuestions'];
    try {
      parsedTiers = tiers.split(/\r?\n/).map((row) => row.trim()).filter(Boolean).map((row) => {
        const [members, days, ...extra] = row.split(':').map(Number);
        if (extra.length || !Number.isInteger(members) || !Number.isInteger(days)) throw new Error(L('Mukofot qatori “takliflar:kunlar” ko‘rinishida bo‘lsin. Masalan: 10:30'));
        return { members, days };
      });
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

  const toggle = (key: 'enabled' | 'deleteService' | 'requireSubscription' | 'blockLinks' | 'rewardEnabled', label: string) => group && (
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
      <label className="limit-row" style={{ display: 'grid', gap: 6, marginTop: 12 }}><b>{L('Mukofot pog‘onalari')}</b><small className="muted">{L('Har qator: faol takliflar soni:Starter kunlari. Yuqori pog‘ona oldingi mukofot bilan orasidagi farqni qo‘shadi.')}</small>
        <textarea rows={5} value={tiers} onChange={(e) => setTiers(e.target.value)} />
      </label>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : L('Saqlash')}</button></div>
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
