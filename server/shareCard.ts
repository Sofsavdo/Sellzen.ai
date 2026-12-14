// O'yin natija kartasini Telegram'da yuborish (Davra'dagidek): Mini App ichida «Do'stlarga yuborish» bosilganda
// rasm + «Mendan o'ta olasanmi?» + havola bitta xabar bo'lib, o'quvchi tanlagan chatga ketadi (Telegram.WebApp.shareMessage).
// Rasm brauzerda chiziladi (JPEG), server uni qisqa muddat xotirada saqlaydi va Telegram uni shu manzildan oladi.
import { randomBytes } from 'node:crypto';

export const CARD_MAX_BYTES = 700_000;
const TTL_MS = 24 * 3600_000;
const MAX_CARDS = 150;

export class ShareCardStore {
  private cards = new Map<string, { bytes: Buffer; at: number }>();
  constructor(private now: () => number = Date.now) {}
  /** JPEG baytlarini saqlaydi va tasodifiy kalit qaytaradi. JPEG bo'lmasa yoki juda katta bo'lsa — null. */
  put(bytes: Buffer): string | null {
    if (bytes.length < 100 || bytes.length > CARD_MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
    this.sweep();
    while (this.cards.size >= MAX_CARDS) { const first = this.cards.keys().next().value; if (first === undefined) break; this.cards.delete(first); }
    const key = randomBytes(12).toString('base64url');
    this.cards.set(key, { bytes, at: this.now() });
    return key;
  }
  get(key: string): Buffer | null {
    const c = this.cards.get(key);
    if (!c) return null;
    if (this.now() - c.at > TTL_MS) { this.cards.delete(key); return null; }
    return c.bytes;
  }
  get size(): number { return this.cards.size; }
  private sweep(): void { const t = this.now(); for (const [k, c] of this.cards) if (t - c.at > TTL_MS) this.cards.delete(k); }
}

/** Ulashiladigan havola faqat o'z saytimizga olib borsin (boshqa saytga yo'naltiruvchi xabar tayyorlanmasin). */
export function ownLink(raw: unknown, hosts: string[]): string | null {
  if (typeof raw !== 'string' || raw.length > 400) return null;
  try { const u = new URL(raw); return u.protocol === 'https:' && hosts.includes(u.host) ? u.toString() : null; } catch { return null; }
}

const clip = (v: unknown, n: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');

/** savePreparedInlineMessage uchun so'rov tanasi: rasm, ostida taklif matni va havola, havola tugmasi. */
export function preparedBody(userId: number, key: string, photoUrl: string, b: { text: unknown; url: string; button: unknown }) {
  const text = clip(b.text, 300), button = clip(b.button, 40) || 'Sellzen';
  return {
    user_id: userId,
    result: {
      type: 'photo', id: key, photo_url: photoUrl, thumbnail_url: photoUrl,
      caption: `${text}\n\n${b.url}`.slice(0, 1024),
      reply_markup: { inline_keyboard: [[{ text: button, url: b.url }]] },
    },
    allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true,
  };
}
