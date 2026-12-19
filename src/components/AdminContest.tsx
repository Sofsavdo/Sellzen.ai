// Admin → Telegram: kanaldagi rasm konkursi — yoqish, tasdiqlash tartibi, yakun vaqti, e'lon (avval o'zingizga, keyin kanalga),
// kelgan rasmlarni tasdiqlash/rad etish, layklar va halollik belgilari, yakuniy tekshiruv, g'oliblarni e'lon qilish.
// Konkurs takrorlanadi: nom, mavzu, g'oliblar soni o'zgaradi, «Yangi konkurs boshlash» keyingi bosqichni ochadi.
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { L } from '../i18n';

interface Stats { total: number; valid: number; left: number; fresh: number; noUsername: number; peak10: number; suspicious: boolean }
interface Entry { id: number; number: number | null; username: string | null; fullName: string; region: string; status: 'pending' | 'posting' | 'approved' | 'rejected' | 'disqualified'; reason: string | null; createdAt: number; link: string | null; stats: Stats }
interface Config { active: boolean; autoApprove: boolean; endsAt: number; announceText: string; announceMessageId: number | null; posterFileId: string | null; title: string; topic: string; winners: number; round: number; customAnnounce: boolean }
interface View { config: Config; channelRef: string; entries: Entry[]; top: number[]; recheck: { running: boolean; at: number | null; checked: number; left: number }; bot: string | null }

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? L('Xato {0}', [res.status]));
  return body as T;
}
/** Toshkent vaqti (UTC+5) bilan «YYYY-MM-DDTHH:MM» ko'rinishi va aksi. */
const toLocal = (ms: number) => new Date(ms + 5 * 3_600_000).toISOString().slice(0, 16);
const fromLocal = (s: string) => Date.parse(`${s}:00Z`) - 5 * 3_600_000;

function PhotoThumb({ id }: { id: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    void fetch(`/api/admin/contest/photo/${id}`, { headers: { 'x-token': getAccount()?.token ?? '' } }).then((r) => r.ok ? r.blob() : null).then((b) => { if (b) { url = URL.createObjectURL(b); setSrc(url); } }).catch(() => undefined);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [id]);
  return src ? <img className="contest-thumb" src={src} alt="" loading="lazy" /> : <div className="contest-thumb" />;
}

export function AdminContest() {
  const [v, setV] = useState<View | null>(null);
  const [text, setText] = useState('');
  const [ends, setEnds] = useState('');
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [winnersN, setWinnersN] = useState('10');
  const [next, setNext] = useState<{ title: string; topic: string; ends: string; winners: string } | null>(null);
  const [image, setImage] = useState<{ base64: string; mime: string; name: string } | null>(null);
  const [filter, setFilter] = useState<'all' | Entry['status']>('all');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = (x: View) => { setV(x); setText(x.config.announceText); setEnds(toLocal(x.config.endsAt)); setTitle(x.config.title); setTopic(x.config.topic); setWinnersN(String(x.config.winners)); };
  const load = async () => { try { apply(await call<View>('/api/admin/contest')); } catch (e) { setMessage({ ok: false, text: (e as Error).message }); } };
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (!v?.config.active) return; const t = setInterval(() => void call<View>('/api/admin/contest').then(setV).catch(() => undefined), 30_000); return () => clearInterval(t); }, [v?.config.active]);

  const run = async (fn: () => Promise<View>, ok: string) => {
    setBusy(true); setMessage(null);
    try { const x = await fn(); setV(x); setMessage({ ok: true, text: ok }); return x; }
    catch (e) { setMessage({ ok: false, text: (e as Error).message }); return null; }
    finally { setBusy(false); }
  };
  const save = (patch: Record<string, unknown>, ok: string) => run(() => call<View>('/api/admin/contest', { method: 'PUT', body: JSON.stringify(patch) }), ok).then((x) => { if (x) apply(x); });
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 8_000_000) { setMessage({ ok: false, text: L('Rasm hajmi 8 MB dan oshmasin.') }); return; }
    // Telegram'ga tez yetishi uchun rasm brauzerda kichraytiriladi (eng uzun tomoni 1600px, JPEG): 2–3 MB'li rasm yuklashda osilib qolgan edi
    void shrinkImage(f).then((base64) => setImage({ base64, mime: 'image/jpeg', name: f.name }))
      .catch(() => { const r = new FileReader(); r.onload = () => setImage({ base64: String(r.result), mime: f.type || 'image/jpeg', name: f.name }); r.readAsDataURL(f); });
  };
  const announce = (toMe: boolean) => {
    if (!toMe && !window.confirm(L('Konkurs e’loni «Konkursda qatnashish» tugmasi bilan {0} kanaliga chiqadi. Davom etasizmi?', [v?.channelRef ?? '']))) return;
    void run(() => call<View>('/api/admin/contest/announce', { method: 'POST', body: JSON.stringify({ toMe, ...(image ? { imageBase64: image.base64, mime: image.mime } : {}) }) }),
      toMe ? L('E’lon Telegram’ingizga yuborildi: tekshirib ko‘ring.') : L('E’lon kanalga chiqdi.')).then((x) => { if (x) setImage(null); });
  };
  const act = (e: Entry, a: 'approve' | 'reject' | 'disqualify' | 'restore') => {
    let reason = '';
    if (a === 'reject' || a === 'disqualify') { const r = window.prompt(a === 'reject' ? L('Rad etish sababi (ishtirokchiga yuboriladi):') : L('Chetlatish sababi:'), a === 'reject' ? L('rasm konkurs shartlariga mos kelmadi') : L('sun’iy layk')); if (r === null) return; reason = r; }
    if (a === 'approve' && !window.confirm(L('{0} rasmi kanalga chiqadi. Davom etasizmi?', [e.fullName]))) return;
    const ok = { approve: L('Rasm kanalga chiqdi.'), reject: L('Rad etildi, ishtirokchiga xabar berildi.'), disqualify: L('Ishtirokchi chetlatildi.'), restore: L('Qayta tiklandi.') }[a];
    void run(() => call<View>(`/api/admin/contest/entries/${e.id}/${a}`, { method: 'POST', body: JSON.stringify({ reason }) }), ok);
  };
  const recheck = () => void run(() => call<View>('/api/admin/contest/recheck', { method: 'POST' }), L('Yakuniy tekshiruv boshlandi. Bir necha daqiqadan keyin sahifani yangilang.'));
  const winners = () => {
    if (!window.confirm(L('G‘oliblar ro‘yxati kanalga chiqadi. Avval yakuniy tekshiruvni o‘tkazganingizga ishonch hosil qiling. Davom etasizmi?'))) return;
    void run(() => call<View>('/api/admin/contest/winners', { method: 'POST' }), L('G‘oliblar kanalda e’lon qilindi.'));
  };

  const saveMeta = () => {
    const w = Number(winnersN), ms = fromLocal(ends);
    void save({ title, topic, winners: w, endsAt: ms }, L('Konkurs sozlamalari saqlandi.'));
  };
  const startRound = () => {
    if (!next) return;
    const ms = fromLocal(next.ends);
    if (!window.confirm(L('Yangi konkurs boshlanadi: «{0}». Hozirgi ishtirokchilar va layklar tarixda qoladi, ro‘yxat noldan boshlanadi. Konkurs o‘chiq holatda bo‘ladi: e’lonni tayyorlab, keyin yoqasiz. Davom etasizmi?', [next.title]))) return;
    void run(() => call<View>('/api/admin/contest/new-round', { method: 'POST', body: JSON.stringify({ title: next.title, topic: next.topic, winners: Number(next.winners), endsAt: ms }) }), L('Yangi konkurs boshlandi. E’lon matni va posterni tayyorlang, keyin konkursni yoqing.'))
      .then((x) => { if (x) { apply(x); setNext(null); setImage(null); } });
  };
  if (!v) return <section className="card">{message ? <p className="notice">{message.text}</p> : <p className="muted">{L('Yuklanmoqda…')}</p>}</section>;
  const c = v.config;
  const statusText: Record<Entry['status'], string> = { pending: L('Kutilmoqda'), posting: L('Chiqarilmoqda'), approved: L('Kanalda'), rejected: L('Rad etilgan'), disqualified: L('Chetlatilgan') };
  const shown = v.entries.filter((e) => filter === 'all' || e.status === filter);
  const pending = v.entries.filter((e) => e.status === 'pending').length;
  const place = (id: number) => { const i = v.top.indexOf(id); return i < 0 ? null : i + 1; };
  return <>
    {message && <p className={message.ok ? 'notice ok' : 'notice'} role="status">{message.text}</p>}
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Kanal konkursi (rasm + layk)')} · {L('{0}-konkurs', [c.round])}</h3>
      <p className="muted">{L('E’londagi tugma botni ochadi: bot rasm, ism-familiya va viloyatni so‘raydi. Rasm kanalga layk va «Do‘stlarga yuborish» tugmalari bilan chiqadi. Layk faqat kanal obunachilaridan, har bir rasmga bittadan sanaladi.')}</p>
      <p className="notice">{L('Bot {0} kanalida admin bo‘lishi va xabar yozish hamda tahrirlash huquqiga ega bo‘lishi kerak.', [v.channelRef])}</p>
      <div className="limit-rows">
        <label className="limit-row" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><b>{L('Konkurs yoqilgan (bot rasm qabul qiladi)')}</b><input type="checkbox" role="switch" disabled={busy} checked={c.active} onChange={(e) => void save({ active: e.target.checked }, e.target.checked ? L('Konkurs yoqildi.') : L('Konkurs o‘chirildi.'))} /></label>
        <label className="limit-row" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span><b>{L('Rasmlar admin tasdig‘isiz darhol kanalga chiqsin')}</b><br /><span className="muted">{L('O‘chiq bo‘lsa, har bir rasm avval shu yerda va Telegram’ingizda tasdiqlanadi.')}</span></span><input type="checkbox" role="switch" disabled={busy} checked={c.autoApprove} onChange={(e) => void save({ autoApprove: e.target.checked }, L('Saqlandi.'))} /></label>
        <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('Konkurs nomi')}</b><input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('Konkurs mavzusi (bot ishtirokchiga shu mavzuda rasm so‘raydi)')}</b><input value={topic} maxLength={120} onChange={(e) => setTopic(e.target.value)} /></label>
        <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('Taqdirlash vaqti: layklar shu paytda yopiladi (Toshkent)')}</b><input type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} /></label>
        <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('G‘oliblar soni')}</b><input type="number" min={1} max={50} value={winnersN} onChange={(e) => setWinnersN(e.target.value)} /></label>
      </div>
      <div className="row" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
        <button className="btn sm primary" disabled={busy || (title === c.title && topic === c.topic && Number(winnersN) === c.winners && fromLocal(ends) === c.endsAt)} onClick={saveMeta}>{L('Sozlamalarni saqlash')}</button>
      </div>
      {!c.customAnnounce && <p className="muted">{L('E’lon matni shablondan: nom, mavzu, vaqt va g‘oliblar soni o‘zgarsa, u ham yangilanadi.')}</p>}
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Konkurs e’loni')}</h3>
      <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('E’lon matni ({0}/1000)', [text.length])}</b>
        <textarea rows={14} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="row" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
        {c.customAnnounce && <button className="btn sm" disabled={busy} onClick={() => { if (window.confirm(L('Siz yozgan e’lon matni o‘rniga shablon qo‘yiladi. Davom etasizmi?'))) void save({ announceText: '' }, L('Shablon matn qo‘yildi.')); }}>{L('Shablonga qaytarish')}</button>}
        <button className="btn sm" disabled={busy || text === c.announceText} onClick={() => void save({ announceText: text }, L('E’lon matni saqlandi.'))}>{L('Matnni saqlash')}</button>
      </div>
      <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{c.posterFileId ? L('Poster yuklangan. Almashtirish uchun yangisini tanlang:') : L('Poster rasmi (ixtiyoriy)')}</b>
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pick(e.target.files?.[0])} />
        {image && <span className="muted">{image.name}</span>}
      </label>
      <div className="row" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
        <button className="btn sm" disabled={busy || text !== c.announceText} onClick={() => announce(true)}>{L('Avval o‘zimga yuborish')}</button>
        <button className="btn sm primary" disabled={busy || !c.active || text !== c.announceText} onClick={() => announce(false)}>{L('Kanalga yuborish')}</button>
      </div>
      {c.announceMessageId && <p className="muted">{L('E’lon kanalda bor (xabar №{0}).', [c.announceMessageId])}</p>}
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Ishtirokchilar')}{pending ? ` · ${L('{0} ta tekshiruvda', [pending])}` : ''}</h3>
      <p className="muted">{L('Haqiqiy layk — hozir kanalda bo‘lganlarning layki. Shubhali belgilar: 10 daqiqada 30 dan ko‘p layk yoki layklarning yarmidan ko‘pi kanalga 1 soat ichida qo‘shilganlardan. Shubhali ishtirokchini tekshirib, kerak bo‘lsa chetlating.')}</p>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {(['all', 'pending', 'approved', 'disqualified', 'rejected'] as const).map((f) => <button key={f} className={`btn sm${filter === f ? ' primary' : ''}`} onClick={() => setFilter(f)}>{f === 'all' ? L('Hammasi') : statusText[f]}</button>)}
      </div>
      {shown.length === 0 && <p className="muted">{L('Hozircha rasm yo‘q.')}</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {shown.map((e) => <div key={e.id} className="contest-entry">
          <PhotoThumb id={e.id} />
          <div className="contest-entry-info">
            <b className="contest-entry-name">{e.number ? `№${e.number} · ` : ''}{e.fullName}</b>
            <div className="muted">{e.region}{e.username ? ` · @${e.username}` : ''}</div>
            <div className="muted">{statusText[e.status]}{place(e.id) ? ` · ${L('{0}-o‘rin', [place(e.id)!])}` : ''}{e.reason ? ` · ${e.reason}` : ''}</div>
          </div>
          {(e.status === 'approved' || e.status === 'disqualified') && <div className="contest-entry-stats">
            <span className="chip">❤️ <b>{e.stats.valid}</b> {L('haqiqiy')}</span>
            <span className="chip">{L('jami')} {e.stats.total}</span>
            <span className="chip">{L('chiqib ketgan')} {e.stats.left}</span>
            <span className="chip">{L('yangi qo‘shilgan')} {e.stats.fresh}</span>
            <span className="chip">{L('username’siz')} {e.stats.noUsername}</span>
            <span className="chip">{L('10 daqiqada eng ko‘p')} {e.stats.peak10}</span>
            {e.stats.suspicious && <span className="chip contest-entry-flag">{L('shubhali')}</span>}
          </div>}
          <div className="contest-entry-actions">
            {e.link && <a className="btn sm" href={e.link} target="_blank" rel="noreferrer">{L('Postni ochish')}</a>}
            {(e.status === 'pending' || e.status === 'rejected') && <button className="btn sm primary" disabled={busy} onClick={() => act(e, 'approve')}>{L('Kanalga chiqarish')}</button>}
            {e.status === 'pending' && <button className="btn sm" disabled={busy} onClick={() => act(e, 'reject')}>{L('Rad etish')}</button>}
            {e.status === 'approved' && <button className="btn sm" disabled={busy} onClick={() => act(e, 'disqualify')}>{L('Chetlatish')}</button>}
            {e.status === 'disqualified' && <button className="btn sm" disabled={busy} onClick={() => act(e, 'restore')}>{L('Qayta tiklash')}</button>}
          </div>
        </div>)}
      </div>
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Yakun')}</h3>
      <p className="muted">{L('Yakuniy tekshiruv eng yuqoridagi 20 ishtirokchiga layk bosganlarning kanalda qolganini Telegram’dan qayta tekshiradi. Chiqib ketganlarning layki hisobdan chiqadi. Keyin g‘oliblarni e’lon qiling.')}</p>
      {v.recheck.at && <p className="muted">{v.recheck.running ? L('Tekshiruv ketyapti…') : L('Oxirgi tekshiruv: {0} kishi tekshirildi, {1} kishi kanaldan chiqib ketgan.', [v.recheck.checked, v.recheck.left])}</p>}
      <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button className="btn sm" disabled={busy || v.recheck.running} onClick={recheck}>{L('Yakuniy tekshiruv')}</button>
        <button className="btn sm primary" disabled={busy || !v.top.length} onClick={winners}>{L('G‘oliblarni kanalda e’lon qilish')}</button>
      </div>
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Yangi konkurs boshlash')}</h3>
      <p className="muted">{L('Konkurs har safar shu tartibda o‘tadi: rasm, layk, g‘oliblar. Yangi konkursda nom, mavzu, taqdirlash vaqti va g‘oliblar sonini kiriting. Hozirgi ishtirokchilar tarixda qoladi.')}</p>
      {!next ? <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn sm" disabled={busy} onClick={() => setNext({ title: '', topic: '', ends: '', winners: String(c.winners) })}>{L('Yangi konkursni tayyorlash')}</button>
      </div> : <div className="limit-rows">
        <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('Konkurs nomi')}</b><input value={next.title} maxLength={60} placeholder={L('Masalan: Navro‘z konkursi')} onChange={(e) => setNext({ ...next, title: e.target.value })} /></label>
        <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('Konkurs mavzusi')}</b><input value={next.topic} maxLength={120} placeholder={L('Masalan: bahor va ingliz tili')} onChange={(e) => setNext({ ...next, topic: e.target.value })} /></label>
        <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('Taqdirlash vaqti (Toshkent)')}</b><input type="datetime-local" value={next.ends} onChange={(e) => setNext({ ...next, ends: e.target.value })} /></label>
        <label className="limit-row" style={{ display: 'grid', gap: 6 }}><b>{L('G‘oliblar soni')}</b><input type="number" min={1} max={50} value={next.winners} onChange={(e) => setNext({ ...next, winners: e.target.value })} /></label>
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn sm" disabled={busy} onClick={() => setNext(null)}>{L('Bekor qilish')}</button>
          <button className="btn sm primary" disabled={busy || next.title.trim().length < 3 || next.topic.trim().length < 3 || !next.ends} onClick={startRound}>{L('Yangi konkursni boshlash')}</button>
        </div>
      </div>}
    </section>
  </>;
}

/** Rasmni eng uzun tomoni 1600px bo'lgan JPEG'ga aylantiradi (data URL). */
async function shrinkImage(f: File, max = 1600, quality = 0.85): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('img')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d');
    if (!g) throw new Error('canvas');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } finally { URL.revokeObjectURL(url); }
}
