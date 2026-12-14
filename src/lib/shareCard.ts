import { BRAND } from '../brand';

/** Matnni berilgan kenglikka (belgilar soni) qatorlarga bo'ladi. */
export function wrapLines(text: string, maxChars: number): string[] {
  const out: string[] = []; let line = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if ((line + ' ' + w).trim().length > maxChars && line) { out.push(line); line = w; } else line = (line + ' ' + w).trim();
  }
  if (line) out.push(line);
  return out;
}

/** Ulashish uchun kvadrat rasm (PNG): maslahat yoki so'z. Faqat brauzerda. */
export async function renderCard(opts: { title: string; body: string; foot: string; sub?: string }): Promise<Blob | null> {
  const S = 1080;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d'); if (!g) return null;
  const bg = g.createLinearGradient(0, 0, S, S); bg.addColorStop(0, '#12162b'); bg.addColorStop(1, '#2a1230');
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  const glow = g.createRadialGradient(S * 0.85, S * 0.1, 10, S * 0.85, S * 0.1, S * 0.7); glow.addColorStop(0, 'rgba(255,75,58,.55)'); glow.addColorStop(1, 'rgba(255,75,58,0)');
  g.fillStyle = glow; g.fillRect(0, 0, S, S);
  g.fillStyle = '#ffb02e'; g.font = '800 120px Georgia, serif'; g.fillText('“', 80, 190);
  g.fillStyle = '#ff7a6b'; g.font = '700 34px system-ui, sans-serif'; g.fillText(opts.title.toUpperCase(), 80, 290);
  g.fillStyle = '#ffffff'; g.font = '700 66px system-ui, sans-serif';
  const lines = wrapLines(opts.body, 24); lines.slice(0, 7).forEach((l, i) => g.fillText(l, 80, 390 + i * 84));
  if (opts.sub) { g.fillStyle = '#c9cde6'; g.font = '500 38px system-ui, sans-serif'; wrapLines(opts.sub, 44).slice(0, 3).forEach((l, i) => g.fillText(l, 80, 390 + Math.min(lines.length, 7) * 84 + 30 + i * 52)); }
  g.fillStyle = '#ffb02e'; g.fillRect(80, 930, 110, 6);
  g.fillStyle = '#fff'; g.font = 'italic 600 38px system-ui, sans-serif'; g.fillText(opts.foot, 80, 990);
  g.textAlign = 'right'; g.fillStyle = '#0F766E'; g.font = '700 44px Outfit Variable, system-ui, sans-serif'; g.fillText(BRAND.name, S - 80, 990);
  return new Promise((r) => c.toBlob((b) => r(b), 'image/png'));
}

/** Natija havolasi: kirgan o'quvchida taklif kodi bilan (do'st shu havoladan ro'yxatdan o'tsa taklif qilganga yoziladi). */
export function resultLink(path: string, ref?: string | null, base: string = BRAND.url): string {
  return `${base.replace(/\/$/, '')}/${ref ? `?ref=${encodeURIComponent(ref)}` : ''}#${path.startsWith('/') ? path : `/${path}`}`;
}

export interface StoryOpts {
  eyebrow: string;          // "Mening ingliz tili darajam"
  big: string;              // "B1"
  title: string;            // "O'rta"
  sub?: string;             // "IELTS ~4.0–5.0"
  steps?: { labels: string[]; active: number }; // CEFR shkalasi, active — joriy indeks
  cta: string;              // "Sen ham 3 daqiqada tekshir"
  link: string;             // ko'rinadigan manzil (qisqa)
}

/** Story formatidagi (1080×1920, Instagram/Telegram) natija rasmi. Faqat brauzerda. */
export async function renderStory(o: StoryOpts): Promise<Blob | null> {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); if (!g) return null;
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0B1F3A'); bg.addColorStop(1, '#123f4a');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W * 0.8, H * 0.18, 20, W * 0.8, H * 0.18, W * 0.9); glow.addColorStop(0, 'rgba(45,212,191,.35)'); glow.addColorStop(1, 'rgba(45,212,191,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.fillStyle = '#5eead4'; g.font = '700 46px Outfit Variable, system-ui, sans-serif'; g.fillText(BRAND.name.toUpperCase(), W / 2, 170);
  g.fillStyle = '#cbd5e1'; g.font = '600 52px Inter Variable, system-ui, sans-serif'; g.fillText(o.eyebrow, W / 2, 470);
  g.fillStyle = '#ffffff'; g.font = '800 340px Outfit Variable, system-ui, sans-serif'; g.fillText(o.big, W / 2, 820);
  g.fillStyle = '#ffffff'; g.font = '700 72px Inter Variable, system-ui, sans-serif'; g.fillText(o.title, W / 2, 950);
  if (o.sub) { g.fillStyle = '#fbbf24'; g.font = '700 56px Inter Variable, system-ui, sans-serif'; g.fillText(o.sub, W / 2, 1040); }
  if (o.steps) {
    const n = o.steps.labels.length, gap = 18, bw = Math.min(150, (W - 160 - gap * (n - 1)) / n), x0 = (W - (bw * n + gap * (n - 1))) / 2;
    o.steps.labels.forEach((l, i) => {
      const x = x0 + i * (bw + gap), on = i === o.steps!.active, done = i < o.steps!.active;
      g.fillStyle = on ? '#2dd4bf' : done ? 'rgba(45,212,191,.35)' : 'rgba(255,255,255,.12)';
      g.beginPath(); g.roundRect(x, 1150, bw, 110, 28); g.fill();
      g.fillStyle = on ? '#0B1F3A' : '#e2e8f0'; g.font = '800 48px Outfit Variable, system-ui, sans-serif'; g.fillText(l, x + bw / 2, 1222);
    });
  }
  g.fillStyle = '#ffffff'; g.font = '700 64px Inter Variable, system-ui, sans-serif';
  wrapLines(o.cta, 26).slice(0, 2).forEach((l, i) => g.fillText(l, W / 2, 1480 + i * 84));
  g.fillStyle = '#2dd4bf'; g.beginPath(); g.roundRect(W / 2 - 330, 1660, 660, 120, 60); g.fill();
  g.fillStyle = '#0B1F3A'; g.font = '800 52px Outfit Variable, system-ui, sans-serif'; g.fillText(o.link, W / 2, 1738);
  return new Promise((r) => c.toBlob((b) => r(b), 'image/png'));
}

export interface ResultCardOpts { eyebrow: string; big: string; title: string; sub?: string; cta: string; link: string; play?: string }

/** "Mendan o'ta olasanmi?" ni ikki qatorga, kengliklari teng bo'ladigan joydan bo'ladi. */
export function splitTwo(text: string, width: (s: string) => number): [string, string] {
  const w = text.trim().split(/\s+/);
  if (w.length < 2) return [text.trim(), ''];
  let best: [string, string] = [w[0], w.slice(1).join(' ')], score = Infinity;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(' '), b = w.slice(i).join(' ');
    const m = Math.max(width(a), width(b));
    if (m < score) { score = m; best = [a, b]; }
  }
  return best;
}

const loadImg = (src: string) => new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const SHOT = '/brand/shot-home.jpg';

/**
 * O'yin natija kartasi (kvadrat 1080×1080), Sellzen reklama uslubida: to'q ko'k-binafsha fon, neon yoylar,
 * logotip, ilova ekrani bilan telefon, katta natija va "Mendan o'ta olasanmi?" chaqirig'i.
 * Dizayn manbasi: Figma "Sellzen — natija kartasi" (o'lchamlar va ranglar o'sha yerdan).
 * Telegram xabari uchun JPEG kerak (savePreparedInlineMessage faqat JPEG qabul qiladi), ekranga PNG.
 */
export async function renderResultCard(o: ResultCardOpts, type: 'image/png' | 'image/jpeg' = 'image/png'): Promise<Blob | null> {
  const S = 1080, L = 72, MAXW = 540;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d'); if (!g) return null;
  const OUT = 'Outfit Variable, Outfit, system-ui, sans-serif', INT = 'Inter Variable, Inter, system-ui, sans-serif';
  try { await Promise.all([document.fonts.load(`900 100px ${OUT}`), document.fonts.load(`800 100px ${OUT}`), document.fonts.load(`700 40px ${INT}`), document.fonts.load(`600 30px ${INT}`)]); } catch { /* shrift yo'q bo'lsa tizim shrifti */ }
  const shot = await loadImg(SHOT);

  // Fon: diagonal gradient + rangli nurlar
  const bg = g.createLinearGradient(0, 0, S, S);
  bg.addColorStop(0, '#160F5C'); bg.addColorStop(0.55, '#2A22B5'); bg.addColorStop(1, '#0A0B33');
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  const glow = (x: number, y: number, r: number, color: string, a: number) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, color.replace('A', String(a))); gr.addColorStop(1, color.replace('A', '0'));
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  };
  glow(900, 120, 560, 'rgba(139,92,246,A)', 0.55);
  glow(50, 870, 520, 'rgba(59,130,246,A)', 0.5);
  glow(970, 970, 380, 'rgba(236,72,153,A)', 0.35);
  glow(280, 400, 330, 'rgba(250,204,21,A)', 0.14);

  // Neon yoylar
  const arc = (cx: number, cy: number, rx: number, ry: number, rot: number, c1: string, c2: string, w: number) => {
    const gr = g.createLinearGradient(cx - rx, cy, cx + rx, cy);
    gr.addColorStop(0, c1 + '00'); gr.addColorStop(0.5, c1); gr.addColorStop(1, c2);
    g.save(); g.strokeStyle = gr; g.lineWidth = w; g.lineCap = 'round'; g.shadowColor = c1; g.shadowBlur = 22;
    g.beginPath(); g.ellipse(cx, cy, rx, ry, rot, 3.4, 6.0); g.stroke(); g.restore();
  };
  arc(830, 450, 450, 150, -0.31, '#22D3EE', '#A78BFA', 4);
  arc(710, 830, 410, 130, 0.21, '#F472B6', '#60A5FA', 3);

  // Uchqunlar (4 qirrali yulduzcha)
  const spark = (x: number, y: number, s: number, color: string) => {
    g.save(); g.translate(x, y); g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 16; g.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.14 : s / 2, a = (i * Math.PI) / 4 - Math.PI / 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill(); g.restore();
  };
  spark(617, 167, 34, '#FDE68A'); spark(991, 271, 22, '#FFFFFF'); spark(573, 653, 26, '#A5F3FC'); spark(1025, 615, 30, '#FDE68A'); spark(479, 99, 18, '#FFFFFF');

  // Telefon: ilovaning haqiqiy ekrani
  g.save(); g.translate(842, 700); g.rotate(-9 * Math.PI / 180);
  g.shadowColor = 'rgba(139,92,246,.55)'; g.shadowBlur = 70;
  const pw = 380, ph = 790, px = -pw / 2, py = -ph / 2;
  const body = g.createLinearGradient(0, py, 0, py + ph); body.addColorStop(0, '#2B2D42'); body.addColorStop(1, '#0B0C17');
  g.fillStyle = body; g.beginPath(); g.roundRect(px, py, pw, ph, 60); g.fill();
  g.shadowBlur = 0; g.strokeStyle = 'rgba(107,111,154,.7)'; g.lineWidth = 3; g.stroke();
  g.beginPath(); g.roundRect(px + 14, py + 14, pw - 28, ph - 28, 48); g.save(); g.clip();
  g.fillStyle = '#F4F3FF'; g.fillRect(px + 14, py + 14, pw - 28, ph - 28);
  if (shot) {
    // yuqorida kamera uchun joy qoldiriladi (holat paneli)
    const top = 44, sw = pw - 28, sh = ph - 28 - top, k = Math.max(sw / shot.width, sh / shot.height);
    const dw = shot.width * k, dh = shot.height * k;
    g.drawImage(shot, px + 14 + (sw - dw) / 2, py + 14 + top, dw, dh);
  }
  g.restore();
  g.fillStyle = '#0B0C17'; g.beginPath(); g.roundRect(-48, py + 24, 96, 26, 13); g.fill();
  g.restore();

  // Logotip plitkasi + SELLZEN
  g.save(); g.shadowColor = 'rgba(11,10,46,.45)'; g.shadowBlur = 36; g.shadowOffsetY = 16;
  g.fillStyle = '#FFFFFF'; g.beginPath(); g.roundRect(L, 64, 104, 104, 28); g.fill(); g.restore();
  g.save(); g.translate(L + 16, 80); g.scale(0.72, 0.72);
  const mg = g.createLinearGradient(0, 0, 100, 100); mg.addColorStop(0, '#3B3FE0'); mg.addColorStop(0.5, '#6D5BFF'); mg.addColorStop(1, '#1E1B8F');
  g.strokeStyle = mg; g.lineWidth = 14; g.lineJoin = 'round';
  g.stroke(new Path2D('M86 38V30.5L50 9.5L14 30.5V46.5L86 53.5V69.5L50 90.5L14 69.5V62')); g.restore();
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = '#FFFFFF'; g.font = `800 50px ${OUT}`; g.fillText(BRAND.name.toUpperCase(), 200, 135);

  const fit = (text: string, font: (px: number) => string, px: number, max: number, min = 22) => { let p = px; g.font = font(p); while (p > min && g.measureText(text).width > max) { p -= 2; g.font = font(p); } return p; };

  // Eyebrow: shisha tabletka
  fit(o.eyebrow, (p) => `600 ${p}px ${INT}`, 32, MAXW - 52);
  const ew = g.measureText(o.eyebrow).width + 52;
  g.fillStyle = 'rgba(255,255,255,.12)'; g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 2;
  g.beginPath(); g.roundRect(L, 216, ew, 62, 31); g.fill(); g.stroke();
  g.fillStyle = '#E0E7FF'; g.fillText(o.eyebrow, L + 26, 258);

  // Katta natija
  fit(o.big, (p) => `900 ${p}px ${OUT}`, 230, MAXW, 80);
  const bigG = g.createLinearGradient(0, 300, 0, 490); bigG.addColorStop(0, '#FFFFFF'); bigG.addColorStop(1, '#FDE68A');
  g.save(); g.shadowColor = 'rgba(250,204,21,.35)'; g.shadowBlur = 40; g.fillStyle = bigG; g.fillText(o.big, L - 8, 488); g.restore();

  // Sarlavha va sariq chip
  g.fillStyle = '#FFFFFF'; fit(o.title, (p) => `700 ${p}px ${INT}`, 46, MAXW); g.fillText(o.title, L, 576);
  if (o.sub) {
    fit(o.sub, (p) => `700 ${p}px ${INT}`, 32, MAXW - 44);
    const sw = g.measureText(o.sub).width + 44;
    g.fillStyle = '#FACC15'; g.beginPath(); g.roundRect(L, 604, sw, 58, 14); g.fill();
    g.fillStyle = '#1E1B4B'; g.fillText(o.sub, L + 22, 645);
  }

  // Chaqiriq: ikki qator, ikkinchisi sariq
  g.font = `800 92px ${OUT}`;
  const [l1, l2] = splitTwo(o.cta, (s) => g.measureText(s).width);
  const cp = Math.min(fit(l1, (p) => `800 ${p}px ${OUT}`, 92, MAXW, 50), fit(l2 || l1, (p) => `800 ${p}px ${OUT}`, 92, MAXW, 50));
  g.font = `800 ${cp}px ${OUT}`;
  g.fillStyle = '#FFFFFF'; g.fillText(l1, L - 4, 790);
  if (l2) { g.fillStyle = '#FACC15'; g.fillText(l2, L - 4, 790 + cp + 2); }

  // CTA: oq tabletka, yashil nuqta, "Bepul o'yna — sellzen.uz"
  const cta = o.play ? `${o.play} — ${o.link}` : o.link;
  fit(cta, (p) => `700 ${p}px ${INT}`, 38, 560 - 160 + 40);
  const cw = Math.max(420, Math.min(600, g.measureText(cta).width + 140));
  g.save(); g.shadowColor = 'rgba(11,10,46,.5)'; g.shadowBlur = 40; g.shadowOffsetY = 18;
  g.fillStyle = '#FFFFFF'; g.beginPath(); g.roundRect(L, 916, cw, 104, 52); g.fill(); g.restore();
  g.save(); g.shadowColor = 'rgba(34,197,94,.6)'; g.shadowBlur = 12; g.fillStyle = '#22C55E'; g.beginPath(); g.arc(L + 53, 968, 15, 0, Math.PI * 2); g.fill(); g.restore();
  g.fillStyle = '#1E1B4B'; g.fillText(cta, L + 88, 982);

  return new Promise((r) => c.toBlob((b) => r(b), type, 0.9));
}

/** Ulashish (mobil) yoki yuklab olish. */
export async function shareCard(blob: Blob, name: string, text: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], `${name}.png`, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file], text }); return 'shared'; } catch { /* bekor qilindi */ } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}
