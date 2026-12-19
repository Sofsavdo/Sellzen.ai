#!/usr/bin/env python3
"""Sellzen two-character dialogue Reels (Aziz and Malika), 2026-12-19.

Original flat characters with audio-driven mouths, blinking, glances and emotions, drawn per frame as SVG and
encoded with ffmpeg (librsvg). Reuses timeline, cards, hook, CTA and karaoke helpers from jallod.py.

Usage: python3 scripts/video/dialog.py scripts/video/d02-cafe.json OUT.mp4 [--frame t1 t2 ...]
"""
import json, math, os, subprocess, sys, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import jallod as J
from jallod import W, H, FPS, text, tw, wrap, draw_card, board_items

CHAR = {
    'aziz': dict(name='Aziz', x=330, skin='#E9B98F', skin2='#D9A177', hair='#2B1D16', shirt='#3B82F6', shirt2='#2563EB', col='#60A5FA', blink=0.0),
    'malika': dict(name='Malika', x=750, skin='#F3C9A6', skin2='#E3AE88', hair='#4A2A1C', shirt='#EC4899', shirt2='#DB2777', col='#F472B6', blink=1.7),
}
SCENES = {
    'cafe': ('#3B2416', '#1C120C', '#7C4A2D'),
    'office': ('#1E293B', '#0F172A', '#475569'),
    'room': ('#2E1F47', '#140E22', '#5B3F86'),
}

def scene_svg(kind, t):
    top, bot, acc = SCENES[kind]
    s = f'<defs><linearGradient id="sbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bot}"/></linearGradient></defs>'
    s += f'<rect width="{W}" height="{H}" fill="url(#sbg)"/>'
    if kind == 'cafe':
        s += '<rect x="90" y="560" width="300" height="170" rx="14" fill="#1F140D" stroke="#A16207" stroke-width="5"/>'
        for i, w in enumerate((200, 160, 220)):
            s += f'<rect x="120" y="{596 + i * 42}" width="{w}" height="14" rx="7" fill="#FDE68A" opacity=".55"/>'
        for i in range(3):  # pendant lamps
            x = 640 + i * 150; sw = 4 * math.sin(t * 1.2 + i)
            s += f'<line x1="{x}" y1="0" x2="{x + sw}" y2="520" stroke="#000" stroke-opacity=".4" stroke-width="4"/>'
            s += f'<path d="M{x + sw - 46} 560 Q{x + sw} 500 {x + sw + 46} 560 Z" fill="#F59E0B"/><ellipse cx="{x + sw}" cy="566" rx="26" ry="9" fill="#FEF3C7"/>'
    elif kind == 'office':
        s += '<rect x="610" y="520" width="380" height="250" rx="10" fill="#0B1220" stroke="#64748B" stroke-width="6"/>'
        s += '<line x1="800" y1="520" x2="800" y2="770" stroke="#64748B" stroke-width="6"/><line x1="610" y1="645" x2="990" y2="645" stroke="#64748B" stroke-width="6"/>'
        for i, (x, h) in enumerate(((640, 90), (700, 140), (760, 110), (830, 170), (900, 120), (950, 80))):
            s += f'<rect x="{x}" y="{770 - h}" width="40" height="{h}" fill="#1E3A8A" opacity=".7"/>'
        s += '<circle cx="190" cy="600" r="62" fill="#0F172A" stroke="#94A3B8" stroke-width="6"/>'
        a = t * 0.5; s += f'<line x1="190" y1="600" x2="{190 + 40 * math.sin(a):.1f}" y2="{600 - 40 * math.cos(a):.1f}" stroke="#E2E8F0" stroke-width="6" stroke-linecap="round"/>'
    else:
        s += '<rect x="120" y="540" width="260" height="200" rx="16" fill="#1A1230" stroke="#8B5CF6" stroke-width="5"/>'
        s += '<circle cx="300" cy="600" r="30" fill="#FDE68A" opacity=".8"/>'
        s += '<rect x="700" y="560" width="230" height="160" rx="14" fill="#1A1230" stroke="#8B5CF6" stroke-width="5"/>'
    # counter / desk in the foreground
    s += f'<rect x="0" y="1185" width="{W}" height="245" fill="{acc}"/><rect x="0" y="1185" width="{W}" height="22" fill="#000" opacity=".25"/>'
    if kind == 'cafe':
        s += '<path d="M470 1150 h70 l-8 50 h-54 Z" fill="#F8FAFC"/><path d="M540 1162 q22 4 0 26" fill="none" stroke="#F8FAFC" stroke-width="7"/>'
        for i in range(3):
            y = 1130 - (t * 30 + i * 20) % 60
            s += f'<path d="M{490 + i * 14} {y + 18} q-8 -9 0 -18" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="4"/>'
    if kind == 'office':
        s += '<rect x="440" y="1140" width="200" height="60" rx="6" fill="#E2E8F0"/><rect x="452" y="1152" width="176" height="6" rx="3" fill="#94A3B8"/>'
    return s

def char_svg(key, st, t):
    c = CHAR[key]; x = c['x']; y = 840
    speaking = st['who'] == key and st['lvl'] is not None
    lvl = st['lvl'] if speaking else 0
    emo = st['emo'].get(key, 'neutral')
    other = 'malika' if key == 'aziz' else 'aziz'
    look = (CHAR[other]['x'] - x) / abs(CHAR[other]['x'] - x)
    bob = (math.sin(t * 9) * 3 * lvl) if speaking else math.sin(t * 1.6 + c['blink']) * 2
    tilt = (math.sin(t * 5.3) * 4 * lvl) if speaking else (-6 * look if emo in ('worried', 'sad') else 0)
    if emo == 'laugh': bob += abs(math.sin(t * 14)) * 8; tilt = 6 * math.sin(t * 7)
    dim = 1 if speaking or st['who'] is None else 0.88
    out = f'<g opacity="{dim}">'
    if speaking:
        out += f'<circle cx="{x}" cy="{y + 60}" r="250" fill="{c["col"]}" opacity="{0.10 + 0.10 * lvl:.2f}"/>'
    # body
    out += f'<path d="M{x - 150} 1330 Q{x - 150} 1050 {x} 1040 Q{x + 150} 1050 {x + 150} 1330 Z" fill="{c["shirt"]}"/>'
    out += f'<path d="M{x - 40} 1046 L{x} 1100 L{x + 40} 1046 Z" fill="{c["shirt2"]}"/>'
    out += f'<rect x="{x - 34}" y="{y + 110}" width="68" height="80" rx="20" fill="{c["skin2"]}"/>'
    g = f'<g transform="translate(0 {bob:.1f}) rotate({tilt:.2f} {x} {y + 120})">'
    if key == 'malika':  # long hair behind the head
        g += f'<path d="M{x - 135} {y - 10} Q{x - 150} {y + 170} {x - 110} {y + 230} L{x + 110} {y + 230} Q{x + 150} {y + 170} {x + 135} {y - 10} Z" fill="{c["hair"]}"/>'
    g += f'<ellipse cx="{x}" cy="{y}" rx="118" ry="132" fill="{c["skin"]}"/>'
    g += f'<ellipse cx="{x - 118}" cy="{y + 10}" rx="18" ry="28" fill="{c["skin2"]}"/><ellipse cx="{x + 118}" cy="{y + 10}" rx="18" ry="28" fill="{c["skin2"]}"/>'
    if key == 'aziz':
        g += f'<path d="M{x - 122} {y - 20} Q{x - 130} {y - 150} {x} {y - 148} Q{x + 132} {y - 150} {x + 122} {y - 20} Q{x + 100} {y - 90} {x + 20} {y - 92} Q{x - 60} {y - 70} {x - 122} {y - 20} Z" fill="{c["hair"]}"/>'
    else:
        g += f'<path d="M{x - 124} {y - 4} Q{x - 128} {y - 156} {x + 10} {y - 150} Q{x + 136} {y - 140} {x + 126} {y - 4} Q{x + 80} {y - 100} {x - 10} {y - 96} Q{x - 70} {y - 60} {x - 124} {y - 4} Z" fill="{c["hair"]}"/>'
    # eyes (blink, glance toward the other person)
    ph = (t + c['blink']) % 3.6
    open_ = 0.1 if ph < 0.12 else 1
    if emo == 'laugh': open_ = 0.25
    for ex in (-44, 44):
        cx = x + ex; cy = y + 2
        g += f'<ellipse cx="{cx}" cy="{cy}" rx="22" ry="{26 * open_:.1f}" fill="#fff"/>'
        if open_ > 0.5:
            g += f'<circle cx="{cx + 7 * look:.1f}" cy="{cy + 3}" r="12" fill="#1F2937"/><circle cx="{cx + 7 * look + 4:.1f}" cy="{cy - 2}" r="4" fill="#fff"/>'
    # brows
    br = {'surprised': (-18, 0), 'worried': (-8, 10), 'sad': (-6, 12), 'frustrated': (0, -14), 'angry': (4, -16), 'stern': (2, -8)}.get(emo, (0, 0))
    lift = br[0] - 6 * lvl
    for sgn in (-1, 1):
        bx = x + 44 * sgn
        g += f'<path d="M{bx - 24} {y - 40 + lift + br[1] * (1 if sgn < 0 else -1) * 0.5:.1f} Q{bx} {y - 50 + lift:.1f} {bx + 24} {y - 40 + lift - br[1] * (1 if sgn < 0 else -1) * 0.5:.1f}" fill="none" stroke="{c["hair"]}" stroke-width="9" stroke-linecap="round"/>'
    if emo in ('embarrassed', 'laugh', 'happy'):
        g += f'<ellipse cx="{x - 70}" cy="{y + 44}" rx="22" ry="12" fill="#F87171" opacity=".45"/><ellipse cx="{x + 70}" cy="{y + 44}" rx="22" ry="12" fill="#F87171" opacity=".45"/>'
    # mouth
    my = y + 70
    if speaking and lvl > 0.06:
        h = 8 + 34 * lvl; w = 30 + 10 * lvl
        g += f'<ellipse cx="{x}" cy="{my:.1f}" rx="{w:.1f}" ry="{h / 2:.1f}" fill="#7F1D1D"/>'
        if h > 18: g += f'<ellipse cx="{x}" cy="{my + h / 2 - 6:.1f}" rx="{w * 0.55:.1f}" ry="5" fill="#F87171"/>'
    elif emo in ('laugh',):
        g += f'<path d="M{x - 38} {my - 8} Q{x} {my + 40} {x + 38} {my - 8} Z" fill="#7F1D1D"/>'
    elif emo in ('sad', 'worried', 'frustrated'):
        g += f'<path d="M{x - 28} {my + 10} Q{x} {my - 10} {x + 28} {my + 10}" fill="none" stroke="#7F1D1D" stroke-width="7" stroke-linecap="round"/>'
    elif emo == 'surprised':
        g += f'<ellipse cx="{x}" cy="{my}" rx="14" ry="18" fill="#7F1D1D"/>'
    else:
        g += f'<path d="M{x - 30} {my - 4} Q{x} {my + 20} {x + 30} {my - 4}" fill="none" stroke="#7F1D1D" stroke-width="7" stroke-linecap="round"/>'
    if emo == 'worried' or (emo == 'frustrated' and not speaking):  # sweat drop
        g += f'<path d="M{x + 104} {y - 60} q14 24 0 34 q-14 -10 0 -34 Z" fill="#7DD3FC"/>'
    g += '</g>'
    out += g + '</g>'
    return out

def subtitle(ln, t, y0):
    if not ln: return ''
    lt = t - ln['start']; c = CHAR[ln['who']]
    words = [w[0] for w in ln['words']]; size = 64; rows = wrap(words, size, 960)
    pw = tw(c['name'], 34, 'Bold') + 56
    out = f'<rect x="{540 - pw / 2:.1f}" y="{y0}" width="{pw:.1f}" height="58" rx="29" fill="{c["col"]}"/>' + text(540, y0 + 41, c['name'], 34, '#0b0d1f', 800)
    starts = []; acc = 0
    for row in rows: starts.append(acc); acc += len(row)
    cur = 0
    for ri, s0 in enumerate(starts):
        if lt >= ln['words'][s0][1] - 0.05: cur = ri
    first = max(0, min(cur, len(rows) - 2)); y = y0 + 138; idx = starts[first]
    for row in rows[first:first + 2]:
        total = sum(tw(wd, size) for wd in row) + tw(' ', size) * (len(row) - 1); x = 540 - total / 2
        for wd in row:
            _, a, b = ln['words'][idx]
            fill = '#FDE047' if a <= lt < b + 0.12 else ('#ffffff' if lt >= b else 'rgba(255,255,255,.5)')
            out += text(x, y, wd, size, fill, 900, 'start', 'stroke="#0b0d1f" stroke-width="10" paint-order="stroke" stroke-linejoin="round"')
            x += tw(wd, size) + tw(' ', size); idx += 1
        y += 82
    return out

def state_at(spec, t):
    cur = None; emo = dict(spec.get('mood0', {}))
    for ln in spec['lines']:
        if ln['start'] <= t:
            emo.update(ln.get('mood', {}))
            if ln.get('emotion'): emo[ln['who']] = ln['emotion']
        if ln['start'] <= t < ln['start'] + ln['dur']: cur = ln
    if cur:
        k = min(len(cur['lvl']) - 1, int((t - cur['start']) * FPS))
        return dict(who=cur['who'], lvl=float(cur['lvl'][k]), emo=emo, line=cur)
    return dict(who=None, lvl=None, emo=emo, line=None)

def board(spec, t):
    items, fade = board_items(spec, t); out = ''; y = 250
    for ta, c in items:
        p = min(1, (t - ta) / 0.25); out += draw_card(c, y, p * fade, p); y += 116
    return out

def frame_svg(spec, t, st):
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">', scene_svg(spec['scene'], t)]
    out.append(char_svg('aziz', st, t)); out.append(char_svg('malika', st, t))
    out.append(f'<rect x="0" y="1430" width="{W}" height="490" fill="#0b0d1f" opacity=".82"/>')
    out.append(f'<rect x="0" y="0" width="{W}" height="200" fill="#0b0d1f" opacity=".55"/>')
    out.append(text(70, 118, 'SELLZEN', 46, '#ffffff', 900, 'start', 'letter-spacing="2"'))
    bw = tw(spec['badge'], 32, 'Bold') + 60
    out.append(f'<rect x="{1010 - bw:.1f}" y="74" width="{bw:.1f}" height="60" rx="30" fill="#FDE047"/>')
    out.append(text(1010 - bw / 2, 116, spec['badge'], 32, '#0b0d1f', 800))
    if t > 3.4: out.append(board(spec, t))
    ln = st['line']
    if ln is None:
        for l in spec['lines']:
            if l['start'] + l['dur'] <= t < l['start'] + l['dur'] + 0.25: ln = l
    out.append(subtitle(ln, t, 1462))
    out.append(J.hook(spec, t)); out.append(J.cta(spec, t))
    out.append(text(540, 1868, '@sellzen.ai', 34, 'rgba(255,255,255,.75)', 700))
    out.append(text(1010, 1868, spec['series'], 30, 'rgba(255,255,255,.55)', 700, 'end'))
    out.append('</svg>')
    return ''.join(out)

ROOM = 'aecho=0.8:0.5:23|41:0.12|0.07'

def main(spec_path, out_mp4):
    spec0 = json.load(open(spec_path))
    tmp = os.path.join(os.path.dirname(os.path.abspath(out_mp4)), f'.frames-{spec0["id"]}')
    shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    spec = J.build_timeline(spec0, tmp)
    n = int(spec['end'] * FPS)
    for f in range(n):
        t = f / FPS
        with open(os.path.join(tmp, f'f{f:05d}.svg'), 'w') as fh: fh.write(frame_svg(spec, t, state_at(spec, t)))
    inputs, filters = [], []
    for i, ln in enumerate(spec['lines']):
        inputs += ['-i', ln['wav']]; d = int(ln['start'] * 1000)
        filters.append(f'[{i}:a]{ROOM},adelay={d}|{d}[a{i}]')
    k = len(spec['lines'])  # quiet room tone under the whole clip so the two voices share one space
    inputs += ['-f', 'lavfi', '-i', f'anoisesrc=color=brown:amplitude=0.012:duration={spec["end"]:.2f}']
    filters.append(f'[{k}:a]aresample=44100,lowpass=f=900,volume=0.6[a{k}]')
    mix = ''.join(f'[a{i}]' for i in range(k + 1))
    filters.append(f'{mix}amix=inputs={k + 1}:normalize=0,apad,atrim=0:{spec["end"]:.2f},loudnorm=I=-14:TP=-1.5:LRA=11[aout]')
    wav = os.path.join(tmp, 'mix.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', ';'.join(filters), '-map', '[aout]', '-ar', '44100', wav], check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-c:v', 'librsvg', '-i', os.path.join(tmp, 'f%05d.svg'), '-i', wav,
                    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'medium', '-crf', '19', '-r', str(FPS),
                    '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out_mp4], check=True)
    shutil.rmtree(tmp, ignore_errors=True)
    print(out_mp4, f'{spec["end"]:.1f}s', n, 'frames')

if __name__ == '__main__':
    if len(sys.argv) > 3 and sys.argv[3] == '--frame':
        os.makedirs('/tmp/dialog-dbg', exist_ok=True)
        spec = J.build_timeline(json.load(open(sys.argv[1])), '/tmp/dialog-dbg')
        for ts in sys.argv[4:]:
            t = float(ts); p = f'{sys.argv[2]}-{ts}.svg'
            open(p, 'w').write(frame_svg(spec, t, state_at(spec, t)))
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-c:v', 'librsvg', '-i', p, p[:-4] + '.png'], check=True)
        sys.exit(0)
    main(sys.argv[1], sys.argv[2])
