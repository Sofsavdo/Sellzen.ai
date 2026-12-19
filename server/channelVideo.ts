// Telegram kanalga kunlik video (2026-12-19): Instagram'dagi video seriya kanalga ham 19:00 da chiqadi.
// Video sayt manzilidan yuboriladi (public/ig/reels/NN.mp4); bitta kanalga bitta video bir marta, kuniga bittadan, seriya tugagach to'xtaydi.
// Kunlik chorlov postlaridan farqli, eski video o'chirilmaydi: bu kanal kontenti.
import type { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { TZ_OFFSET_MS, tzDay } from './day';
import { VIDEO_SERIES, VIDEO_REEL_HOUR, VIDEO_TG_TAIL, type VideoItem } from './instagram';

export type TgApi = (method: string, body: Record<string, unknown>) => Promise<any>;

export function ensureChannelVideoTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS telegram_video_posts (id TEXT PRIMARY KEY, chat TEXT NOT NULL, day TEXT NOT NULL, video TEXT NOT NULL, status TEXT NOT NULL,
    message_id INTEGER, error TEXT, at INTEGER NOT NULL, UNIQUE(chat, day));`);
}

export function nextChannelVideo(db: DatabaseSync, chat: string): VideoItem | null {
  const used = new Set((db.prepare("SELECT video FROM telegram_video_posts WHERE chat=? AND status<>'failed'").all(chat) as { video: string }[]).map((r) => r.video));
  return VIDEO_SERIES.find((v) => !used.has(v.n)) ?? null;
}

export function channelVideoCaption(v: VideoItem, bot: string | null): string {
  const link = bot ? `https://t.me/${bot}?start=src-telegram-reel${v.n}` : '';
  return [v.hook, v.caption, link ? `${VIDEO_TG_TAIL} ${link}` : ''].filter(Boolean).join('\n\n').slice(0, 1024);
}

/** Har 5 daqiqada: soat 19 da (Toshkent) har bir yoqilgan kanalga bugungi videoni bir marta yuboradi. Xato bo'lsa keyingi tekshiruvda qayta urinadi. */
export async function channelVideoTick(db: DatabaseSync, api: TgApi, channels: string[], publicUrl: string | null | undefined, bot: string | null, now = Date.now()): Promise<number> {
  if (!publicUrl || new Date(now + TZ_OFFSET_MS).getUTCHours() !== VIDEO_REEL_HOUR) return 0;
  const day = tzDay(now); let sent = 0;
  for (const chat of channels) {
    const old = db.prepare('SELECT id, status, video FROM telegram_video_posts WHERE chat=? AND day=?').get(chat, day) as { id: string; status: string; video: string } | undefined;
    if (old && old.status !== 'failed') continue;
    const v = old ? VIDEO_SERIES.find((x) => x.n === old.video) ?? null : nextChannelVideo(db, chat);
    if (!v) continue;
    const id = old?.id ?? randomBytes(6).toString('hex');
    if (old) db.prepare("UPDATE telegram_video_posts SET status='pending', error=NULL, at=? WHERE id=?").run(now, id);
    else db.prepare("INSERT INTO telegram_video_posts(id,chat,day,video,status,at) VALUES(?,?,?,?,'pending',?)").run(id, chat, day, v.n, now);
    try {
      const r = await api('sendVideo', { chat_id: chat, video: `${publicUrl}/ig/reels/${v.n}.mp4`, caption: channelVideoCaption(v, bot), supports_streaming: true, width: 1080, height: 1920 });
      db.prepare("UPDATE telegram_video_posts SET status='sent', message_id=? WHERE id=?").run(Number(r?.message_id ?? 0) || null, id);
      sent++;
    } catch (e) {
      db.prepare("UPDATE telegram_video_posts SET status='failed', error=? WHERE id=?").run((e as Error).message.slice(0, 300), id);
      console.warn('[channel-video] %s: %s', chat, (e as Error).message.slice(0, 300));
    }
  }
  return sent;
}
