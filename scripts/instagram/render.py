# Instagram kunlik post kartalari (1080x1350 JPEG): server/instagramCopy.json -> public/ig/*.jpg va public/ig/q/*.jpg
# Ishlatish: python3 scripts/instagram/render.py   (Pillow va Inter shrifti kerak; INTER_DIR bilan shrift papkasi)
import json, math, random, sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W, H = 1080, 1350
F = os.environ.get('INTER_DIR', '/usr/share/fonts/opentype/inter/')  # Inter / Inter Display (OTF)
def font(name, size): return ImageFont.truetype(F + name, size)
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
ICON = Image.open(os.path.join(ROOT, 'public/brand/icon-512.png')).convert('RGBA')
YELLOW = (255, 212, 59); WHITE = (255, 255, 255); NAVY = (22, 35, 63)

def background(seed, hue, H=H):
    rnd = random.Random(seed)
    top, bot = (18, 28, 58), hue
    im = Image.new('RGB', (W, H))
    px = im.load()
    for y in range(H):
        t = y / (H - 1)
        c = tuple(int(top[i] * (1 - t) + bot[i] * t) for i in range(3))
        for x in range(W): px[x, y] = c
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0)); g = ImageDraw.Draw(glow)
    cx, cy = rnd.randint(650, 1000), rnd.randint(250, 600)
    g.ellipse((cx - 420, cy - 420, cx + 420, cy + 420), fill=(140, 110, 255, 90))
    g.ellipse((-300, H - 500, 400, H + 200), fill=(90, 160, 255, 60))
    glow = glow.filter(ImageFilter.GaussianBlur(140))
    im = Image.alpha_composite(im.convert('RGBA'), glow)
    d = ImageDraw.Draw(im)
    # yulduzchalar
    for _ in range(9):
        x, y, r = rnd.choice([(rnd.randint(W - 70, W - 30), rnd.randint(60, H - 300)), (rnd.randint(620, W - 60), rnd.randint(60, 200)), (rnd.randint(700, W - 60), rnd.randint(H - 200, H - 60))]) + (rnd.choice([6, 8, 11]),)
        d.polygon([(x, y - r * 2), (x + r * 0.45, y - r * 0.45), (x + r * 2, y), (x + r * 0.45, y + r * 0.45), (x, y + r * 2), (x - r * 0.45, y + r * 0.45), (x - r * 2, y), (x - r * 0.45, y - r * 0.45)], fill=(255, 255, 255, rnd.choice([150, 200, 230])))
    # yoy chiziq
    arc = Image.new('RGBA', (W, H), (0, 0, 0, 0)); a = ImageDraw.Draw(arc)
    a.arc((-500, 520, W + 700, 1900), 200, 330, fill=(150, 190, 255, 110), width=4)
    return Image.alpha_composite(im, arc)

def overlay(im, fn):
    lay = Image.new('RGBA', im.size, (0, 0, 0, 0)); fn(ImageDraw.Draw(lay)); im.alpha_composite(lay)

def header(im, chip, top=0):
    d = ImageDraw.Draw(im)
    ic = ICON.resize((112, 112), Image.LANCZOS); im.alpha_composite(ic, (72, 64 + top))
    d.text((208, 82 + top), 'SELLZEN', font=font('InterDisplay-Black.otf', 66), fill=WHITE)
    if chip:
        f = font('InterDisplay-SemiBold.otf', 38)
        w = d.textlength(chip, font=f)
        overlay(im, lambda o: o.rounded_rectangle((72, 222 + top, 72 + w + 56, 222 + top + 74), radius=37, fill=(255, 255, 255, 38), outline=(255, 255, 255, 90), width=2))
        d.text((100, 236 + top), chip, font=f, fill=(225, 230, 255))

def wrap(d, text, f, width):
    out = []
    for para in text.split('\n'):
        line = ''
        for w in para.split(' '):
            t = (line + ' ' + w).strip()
            if d.textlength(t, font=f) <= width: line = t
            else: out.append(line); line = w
        out.append(line)
    return out

def footer(im, text, bottom=170):
    d = ImageDraw.Draw(im)
    f = font('InterDisplay-SemiBold.otf', 42)
    w = d.textlength(text, font=f)
    x0, y0 = 72, im.size[1] - bottom
    d.rounded_rectangle((x0, y0, x0 + w + 130, y0 + 100), radius=50, fill=WHITE)
    d.ellipse((x0 + 40, y0 + 38, x0 + 64, y0 + 62), fill=(34, 197, 94))
    d.text((x0 + 88, y0 + 24), text, font=f, fill=NAVY)

def cta(spec, path):
    im = background(spec['seed'], tuple(spec['hue']))
    header(im, spec['chip'])
    d = ImageDraw.Draw(im)
    f = font('InterDisplay-Black.otf', 124)
    y = 360
    for i, part in enumerate(spec['headline']):
        for ln in wrap(d, part, f, W - 150):
            d.text((72, y), ln, font=f, fill=YELLOW if i == 1 else WHITE); y += 136
    y += 30
    fs = font('InterDisplay-Medium.otf', 50)
    for ln in wrap(d, spec['sub'], fs, W - 150):
        d.text((72, y), ln, font=fs, fill=(214, 222, 245)); y += 68
    assert y < H - 200, (path, y)
    footer(im, spec.get('footer', 'Bepul · havola profilda'))
    im.convert('RGB').save(path, 'JPEG', quality=86, optimize=True, progressive=True)

def question(q, path, seed):
    im = background(seed, (58, 47, 184) if q['kind'] == 'q_blank' else (32, 96, 170))
    header(im, 'KUN SAVOLI · ' + ('Bo‘sh joyni to‘ldir' if q['kind'] == 'q_blank' else 'Tez tarjima'))
    d = ImageDraw.Draw(im)
    prompt, hint = q['prompt'], q['ask']
    # savol kartasi
    size = 92
    while True:
        f = font('InterDisplay-ExtraBold.otf', size)
        lines = wrap(d, prompt, f, W - 230)
        if len(lines) <= 2 or size <= 60: break
        size -= 6
    fh = font('InterDisplay-Medium.otf', 40)
    hl = wrap(d, hint, fh, W - 230)
    ch = 60 + len(lines) * (size + 18) + 20 + len(hl) * 54 + 50
    y0 = 340
    d.rounded_rectangle((72, y0, W - 72, y0 + ch), radius=44, fill=WHITE)
    y = y0 + 56
    for ln in lines: d.text((115, y), ln, font=f, fill=NAVY); y += size + 18
    y += 16
    for ln in hl: d.text((115, y), ln, font=fh, fill=(90, 100, 130)); y += 54
    # variantlar 2x2
    fo = font('InterDisplay-Bold.otf', 46)
    bh = 150 if y0 + ch + 44 + 2 * 150 + 28 < H - 190 else 124
    y = y0 + ch + 44; bw = (W - 144 - 28) // 2
    for i, opt in enumerate(q['options'][:4]):
        x = 72 + (i % 2) * (bw + 28); yy = y + (i // 2) * (bh + 28)
        overlay(im, lambda o: o.rounded_rectangle((x, yy, x + bw, yy + bh), radius=34, fill=(255, 255, 255, 46), outline=(255, 255, 255, 120), width=3))
        d.ellipse((x + 24, yy + 41, x + 92, yy + 109), fill=YELLOW)
        L = 'ABCD'[i]; fl = font('InterDisplay-Black.otf', 40)
        d.text((x + 58 - d.textlength(L, font=fl) / 2, yy + 51), L, font=fl, fill=NAVY)
        s = 46
        while d.textlength(opt, font=font('InterDisplay-Bold.otf', s)) > bw - 130 and s > 28: s -= 2
        d.text((x + 112, yy + 75), opt, font=font('InterDisplay-Bold.otf', s), fill=WHITE, anchor='lm')
    assert y + 2 * bh + 28 < H - 190, (path, y)
    footer(im, 'Javob harfini izohga yozing')
    im.convert('RGB').save(path, 'JPEG', quality=86, optimize=True, progressive=True)


# ---------- Qo'shimcha: imkoniyatlar, foydali faktlar, stories (1080x1920) ----------
SH = 1920          # stories balandligi
STOP, SBOT = 230, 330   # stories: tepada va pastda Instagram tugmalari uchun bo'sh joy
RED = (255, 107, 107); GREEN = (74, 222, 128)

def save(im, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.convert('RGB').save(path, 'JPEG', quality=84, optimize=True, progressive=True)

def headline_block(d, parts, y, size=124, maxw=W - 150):
    f = font('InterDisplay-Black.otf', size)
    for i, part in enumerate(parts):
        for ln in wrap(d, part, f, maxw):
            d.text((72, y), ln, font=f, fill=YELLOW if i == 1 else WHITE); y += int(size * 1.1)
    return y

def para(d, text, y, size=50, fill=(214, 222, 245), maxw=W - 150, name='InterDisplay-Medium.otf', x=72):
    fs = font(name, size)
    for ln in wrap(d, text, fs, maxw):
        d.text((x, y), ln, font=fs, fill=fill); y += int(size * 1.36)
    return y

def feature_card(spec, path, story=False):
    h = SH if story else H; top = STOP if story else 0
    im = background(spec['seed'], tuple(spec['hue']), h)
    header(im, spec['chip'], top)
    d = ImageDraw.Draw(im)
    y = headline_block(d, spec['headline'], (720 if story else 360), 132 if story else 124)
    y = para(d, spec['sub'], y + 30, 54 if story else 50)
    assert y < h - (SBOT if story else 200), (path, y)
    footer(im, '@sellzen.ai · havola profilda' if story else 'Bepul · havola profilda', SBOT if story else 170)
    save(im, path)

def mark(d, x, y, ok, r=34):
    d.ellipse((x, y, x + 2 * r, y + 2 * r), fill=GREEN if ok else RED)
    c = (x + r, y + r)
    if ok: d.line([(c[0] - 15, c[1] + 1), (c[0] - 4, c[1] + 13), (c[0] + 17, c[1] - 12)], fill=NAVY, width=8, joint='curve')
    else:
        d.line([(c[0] - 13, c[1] - 13), (c[0] + 13, c[1] + 13)], fill=NAVY, width=8); d.line([(c[0] - 13, c[1] + 13), (c[0] + 13, c[1] - 13)], fill=NAVY, width=8)

def fit(d, text, name, size, maxw, minsize=48):
    while d.textlength(text, font=font(name, size)) > maxw and size > minsize: size -= 4
    return font(name, size), size

CHIP = {'mistake': 'KO‘P UCHRAYDIGAN XATO', 'idiom': 'KUN IBORASI', 'sound': 'TO‘G‘RI TALAFFUZ'}
def fact_card(x, path, seed, story=False):
    h = SH if story else H; top = STOP if story else 0
    hue = {'mistake': (150, 50, 90), 'idiom': (60, 70, 190), 'sound': (30, 110, 150)}[x['type']]
    im = background(seed, hue, h)
    header(im, CHIP[x['type']], top)
    d = ImageDraw.Draw(im)
    y = (720 if story else 380)
    if x['type'] == 'mistake':
        for ok, text in ((False, x['wrong']), (True, x['right'])):
            f, sz = fit(d, text, 'InterDisplay-ExtraBold.otf', 84, W - 330)
            bh = 170
            overlay(im, lambda o: o.rounded_rectangle((72, y, W - 72, y + bh), radius=40, fill=(255, 255, 255, 30 if not ok else 52), outline=(255, 255, 255, 110), width=3))
            mark(d, 110, y + bh // 2 - 34, ok)
            d.text((210, y + bh // 2), text, font=f, fill=(255, 205, 205) if not ok else WHITE, anchor='lm')
            if not ok: d.line([(210, y + bh // 2 + 4), (210 + d.textlength(text, font=f), y + bh // 2 + 4)], fill=RED, width=6)
            y += bh + 30
        y = para(d, x['note'], y + 30, 52 if story else 48, WHITE, name='InterDisplay-SemiBold.otf')
    else:
        f, sz = fit(d, x['phrase'], 'InterDisplay-Black.otf', 120, W - 150, 64)
        for ln in wrap(d, x['phrase'], f, W - 150): d.text((72, y), ln, font=f, fill=YELLOW); y += int(sz * 1.1)
        y += 20
        if x['type'] == 'idiom':
            y = para(d, 'Ma’nosi: ' + x['meaning'], y, 56 if story else 52, WHITE, name='InterDisplay-SemiBold.otf')
        else:
            y = para(d, 'Aytiladi: ' + x['say'], y, 60 if story else 56, WHITE, name='InterDisplay-Bold.otf')
            y = para(d, x['note'], y + 10, 48 if story else 44)
    y += 40
    fe = font('InterDisplay-Medium.otf', 46 if story else 42)
    ex = wrap(d, x['example'], fe, W - 250)
    bh = 70 + len(ex) * 60
    d.rounded_rectangle((72, y, W - 72, y + bh), radius=36, fill=WHITE)
    yy = y + 35
    for ln in ex: d.text((118, yy), ln, font=fe, fill=NAVY); yy += 60
    y += bh
    assert y < h - (SBOT if story else 200), (path, y)
    footer(im, '@sellzen.ai · saqlab qo‘ying' if story else 'Saqlab qo‘ying · kuzatib boring', SBOT if story else 170)
    save(im, path)

def story_question(q, path, answer=False):
    im = background(q['seed'], (40, 90, 180) if not answer else (30, 120, 90), SH)
    header(im, 'KUN SAVOLI' if not answer else 'JAVOB', STOP)
    d = ImageDraw.Draw(im)
    y = 660
    f, sz = fit(d, q['prompt'], 'InterDisplay-ExtraBold.otf', 92, W - 230, 60)
    lines = wrap(d, q['prompt'], f, W - 230)
    ch = 90 + len(lines) * (sz + 18)
    d.rounded_rectangle((72, y, W - 72, y + ch), radius=44, fill=WHITE)
    yy = y + 45
    for ln in lines: d.text((115, yy), ln, font=f, fill=NAVY); yy += sz + 18
    y += ch + 44
    for i, opt in enumerate(q['options']):
        good = answer and i == q['correct']
        bh = 140
        overlay(im, lambda o: o.rounded_rectangle((72, y, W - 72, y + bh), radius=36, fill=(74, 222, 128, 120) if good else (255, 255, 255, 40 if not answer else 22), outline=(255, 255, 255, 120), width=3))
        d.ellipse((100, y + 36, 168, y + 104), fill=YELLOW if not answer or good else (180, 190, 210))
        L = 'ABC'[i]; fl = font('InterDisplay-Black.otf', 40)
        d.text((134 - d.textlength(L, font=fl) / 2, y + 46), L, font=fl, fill=NAVY)
        fo, _ = fit(d, opt, 'InterDisplay-Bold.otf', 52, W - 330, 30)
        d.text((196, y + bh // 2), opt, font=fo, fill=WHITE if not answer or good else (200, 208, 228), anchor='lm')
        y += bh + 26
    if answer: y = para(d, q['reveal'], y + 24, 48, WHITE, name='InterDisplay-SemiBold.otf')
    assert y < SH - SBOT, (path, y)
    footer(im, 'Javobingizni DM’ga yozing' if not answer else '@sellzen.ai · ertaga yangi savol', SBOT)
    save(im, path)

def render_more(spec, outdir):
    for f in spec['features']:
        feature_card(f, f"{outdir}/{f['file']}"); feature_card(f, f"{outdir}/s/f-{f['key']}.jpg", True)
    for i, x in enumerate(spec['facts']):
        fact_card(x, f"{outdir}/x/{x['id']}.jpg", 500 + i); fact_card(x, f"{outdir}/s/x-{x['id']}.jpg", 500 + i, True)
    for q in spec['storyQuestions']:
        story_question(q, f"{outdir}/s/q-{q['id']}.jpg"); story_question(q, f"{outdir}/s/a-{q['id']}.jpg", True)
    for f in spec['follow']: feature_card(f, f"{outdir}/s/follow-{f['key']}.jpg", True)

if __name__ == '__main__':
    spec = json.load(open(os.path.join(ROOT, 'server/instagramCopy.json'))); outdir = os.path.join(ROOT, 'public/ig')
    os.makedirs(outdir + '/q', exist_ok=True)
    for c in spec['cta']: cta(c, f"{outdir}/{c['file']}")
    for i, q in enumerate(spec['questions']): question(q, f"{outdir}/q/{q['id']}.jpg", 1000 + i)
    if len(sys.argv) < 2 or sys.argv[1] != '--old': render_more(spec, outdir)
    print('ok')
