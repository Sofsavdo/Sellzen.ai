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

def background(seed, hue):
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

def header(im, chip):
    d = ImageDraw.Draw(im)
    ic = ICON.resize((112, 112), Image.LANCZOS); im.alpha_composite(ic, (72, 64))
    d.text((208, 82), 'SELLZEN', font=font('InterDisplay-Black.otf', 66), fill=WHITE)
    if chip:
        f = font('InterDisplay-SemiBold.otf', 38)
        w = d.textlength(chip, font=f)
        overlay(im, lambda o: o.rounded_rectangle((72, 222, 72 + w + 56, 222 + 74), radius=37, fill=(255, 255, 255, 38), outline=(255, 255, 255, 90), width=2))
        d.text((100, 236), chip, font=f, fill=(225, 230, 255))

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

def footer(im, text):
    d = ImageDraw.Draw(im)
    f = font('InterDisplay-SemiBold.otf', 42)
    w = d.textlength(text, font=f)
    x0, y0 = 72, H - 170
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

if __name__ == '__main__':
    spec = json.load(open(os.path.join(ROOT, 'server/instagramCopy.json'))); outdir = os.path.join(ROOT, 'public/ig')
    os.makedirs(outdir + '/q', exist_ok=True)
    for c in spec['cta']: cta(c, f"{outdir}/{c['file']}")
    for i, q in enumerate(spec['questions']): question(q, f"{outdir}/q/{q['id']}.jpg", 1000 + i)
    print('ok')
