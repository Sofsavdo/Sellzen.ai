#!/usr/bin/env python3
"""Sellzen "jallod ustoz" Reels generator (2026-12-19).

Renders a 1080x1920 vertical video of a Sellzen voice-call: the app's own AI tutor avatar (ported from
src/components/AiAvatar.tsx + design3.css) reacts to a learner with emotions, karaoke subtitles from
ElevenLabs word timings, teaching cards, hook banner and CTA.

Usage: python3 scripts/video/jallod.py scripts/video/v01-i-am-agree.json OUT.mp4
Needs: ffmpeg with librsvg, numpy, Pillow, Inter fonts (/usr/share/fonts/opentype/inter).
"""
import json, math, os, subprocess, sys, wave, shutil
import numpy as np
from PIL import ImageFont

W, H, FPS = 1080, 1920, 30
FONT_DIR = os.environ.get('INTER_DIR', '/usr/share/fonts/opentype/inter/')
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
INK = '#e8ecff'; SURFACE = '#1b1e3f'
COLORS = dict(idle='#2DD4BF', listen='#38BDF8', think='#A5B4FC', talk='#FB923C', happy='#34D399', love='#F472B6',
              laugh='#FBBF24', angry='#EF4444', sad='#94A3B8', serious='#64748B', smug='#818CF8')
SHAPES = {
    'pill': ('M74 54 H126 A48 48 0 0 1 126 150 H74 A48 48 0 0 1 74 54 Z', 102),
    'bubble': ('M68 44 H132 A40 40 0 0 1 172 84 V100 A40 40 0 0 1 132 140 H88 L52 170 L62 140 H68 A40 40 0 0 1 28 100 V84 A40 40 0 0 1 68 44 Z', 92),
    'cloud': ('M62 146 A30 30 0 0 1 52 90 A32 32 0 0 1 104 62 A32 32 0 0 1 154 92 A28 28 0 0 1 144 146 Z', 106),
    'heart': ('M100 164 C36 122 24 86 46 62 C68 42 94 54 100 76 C106 54 132 42 154 62 C176 86 164 122 100 164 Z', 96),
    'egg': ('M100 32 C150 32 168 80 164 112 C160 146 132 168 100 168 C68 168 40 146 36 112 C32 80 50 32 100 32 Z', 104),
}

def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')

_fonts = {}
def tw(text, size, weight='Black'):
    k = (size, weight)
    if k not in _fonts: _fonts[k] = ImageFont.truetype(FONT_DIR + f'InterDisplay-{weight}.otf', size)
    return _fonts[k].getlength(text)

# ---------------------------------------------------------------- avatar (port of AiAvatar.tsx)
def look_for(phase, emotion):
    if phase == 'listening': return 'pill', 'attentive', COLORS['listen']
    if phase == 'idle': return 'pill', 'calm', COLORS['idle']
    return {
        'angry': ('pill', 'angry', COLORS['angry']), 'laugh': ('bubble', 'laugh', COLORS['laugh']),
        'happy': ('egg', 'happy', COLORS['happy']), 'impressed': ('heart', 'love', COLORS['love']),
        'disappointed': ('cloud', 'sad', COLORS['sad']), 'serious': ('pill', 'stern', COLORS['serious']),
        'sarcastic': ('egg', 'smug', COLORS['smug']),
    }.get(emotion, ('bubble', 'talk', COLORS['talk']))

def eye(x, kind, t):
    m = 1 if x < 0 else -1
    hl = f'<circle fill="#fff" cx="{x + 2}" cy="{-8 if kind == "big" else -6}" r="{3 if kind == "big" else 2.2}"/>'
    if kind == 'angry':
        return f'<g><path fill="{INK}" d="M{x - 9 * m} -8 L{x + 9 * m} -1 C{x + 9 * m} 6 {x + 5 * m} 9 {x} 9 C{x - 6 * m} 9 {x - 9 * m} 4 {x - 9 * m} -8 Z"/>{hl}</g>'
    if kind == 'sad':
        return f'<g><path fill="{INK}" d="M{x - 8 * m} -1 L{x + 8 * m} -7 C{x + 9 * m} 2 {x + 5 * m} 9 {x} 9 C{x - 6 * m} 9 {x - 9 * m} 5 {x - 8 * m} -1 Z"/><circle fill="#fff" cx="{x + 1}" cy="2" r="2"/></g>'
    if kind == 'lid':
        return f'<g><ellipse fill="{INK}" cx="{x}" cy="0" rx="8" ry="4.5"/><path fill="none" stroke="{INK}" stroke-width="3.5" stroke-linecap="round" d="M{x - 10} -3 Q{x} -7 {x + 10} -3"/></g>'
    ph = (t % 4.2) / 4.2
    sy = 1.0 if ph < 0.94 else (0.1 + 0.9 * abs(ph - 0.97) / 0.03)
    rx, ry = (8.5, 11) if kind == 'big' else (7, 9)
    return f'<g transform="translate({x} -4) scale(1 {sy:.3f}) translate({-x} 4)"><ellipse fill="{INK}" cx="{x}" cy="-4" rx="{rx}" ry="{ry}"/>{hl}</g>'

def eyes(mood, lidded, t):
    arc = lambda x: f'<path fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="round" d="M{x - 9} 2 Q{x} -12 {x + 9} 2"/>'
    beat = 1 + 0.07 * max(0, math.sin(2 * math.pi * t / 0.7))
    heart = lambda x: f'<g transform="translate({x} 0) scale({beat:.3f}) translate({-x} 0)"><path fill="#e11d48" d="M{x} 7 C{x - 13} -1 {x - 9} -13 {x} -6 C{x + 9} -13 {x + 13} -1 {x} 7 Z"/></g>'
    if mood == 'happy': return arc(-24) + arc(24)
    if mood == 'love': return heart(-24) + heart(24)
    if mood == 'angry': return eye(-24, 'angry', t) + eye(24, 'angry', t)
    if mood == 'sad': return eye(-24, 'sad', t) + eye(24, 'sad', t)
    if mood == 'attentive': return eye(-24, 'big', t) + eye(24, 'big', t)
    if mood in ('smug', 'stern') or lidded: return eye(-24, 'lid', t) + eye(24, 'lid', t)
    return eye(-24, 'round', t) + eye(24, 'round', t)

def open_mouth(d, h, teeth=None, tongue=True):
    s = f'<path fill="#4a1d35" stroke="{INK}" stroke-width="3" stroke-linejoin="round" d="{d}"/>'
    if tongue and h > 5: s += f'<ellipse fill="#fb7185" cx="0" cy="{22 + h * 0.72:.2f}" rx="7" ry="{min(5, h * 0.28):.2f}"/>'
    if teeth == 'top': s += '<path fill="#fff" d="M-13 17.2 Q0 20 13 17.2 L12 21 Q0 23.5 -12 21 Z"/>'
    if teeth == 'grit':
        s += f'<path fill="#fff" d="M-14 21 Q0 17.5 14 21 L14 {24 + h * 0.15:.2f} Q0 {21 + h * 0.15:.2f} -14 {24 + h * 0.15:.2f} Z"/>'
        s += f'<path fill="#fff" d="M-13 {21 + h:.2f} Q0 {24.5 + h:.2f} 13 {21 + h:.2f} L13 {24 + h:.2f} Q0 {27 + h:.2f} -13 {24 + h:.2f} Z"/>'
    return s

def mouth(mood, speaking, level, look):
    line = lambda d: f'<path fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" d="{d}"/>'
    h = 2 + level * 16 if speaking else 0
    if speaking:
        if mood == 'angry': return open_mouth(f'M-17 21 Q0 16 17 21 L15 {25 + h:.2f} Q0 {29 + h:.2f} -15 {25 + h:.2f} Z', h, 'grit', False)
        if mood in ('happy', 'love'): return open_mouth(f'M-15 18 Q0 22 15 18 Q12 {30 + h:.2f} 0 {30 + h:.2f} Q-12 {30 + h:.2f} -15 18 Z', h + 6, 'top' if mood == 'happy' else None)
        if mood == 'sad': return open_mouth(f'M-10 30 Q0 {23 - h * 0.25:.2f} 10 30 Q6 {33 + h * 0.6:.2f} 0 {33 + h * 0.6:.2f} Q-6 {33 + h * 0.6:.2f} -10 30 Z', h * 0.5, None, False)
        if mood == 'stern': return open_mouth(f'M-14 24 L14 24 L13 {26 + h * 0.6:.2f} Q0 {27 + h * 0.6:.2f} -13 {26 + h * 0.6:.2f} Z', h * 0.6, None, False)
        if mood == 'smug': return open_mouth(f'M-12 26 Q2 27 14 19 Q8 {30 + h * 0.7:.2f} -2 {30 + h * 0.6:.2f} Q-10 {30 + h * 0.4:.2f} -12 26 Z', h * 0.6, None, False)
        return open_mouth(f'M-11 21 Q0 18 11 21 Q11 {24 + h:.2f} 0 {25 + h:.2f} Q-11 {24 + h:.2f} -11 21 Z', h)
    if mood == 'happy': return line('M-15 19 Q0 35 15 19')
    if mood == 'love': return f'<ellipse fill="#4a1d35" stroke="{INK}" stroke-width="3" cx="0" cy="26" rx="6" ry="7"/>'
    if mood == 'angry': return line('M-14 32 Q0 18 14 32')
    if mood == 'sad': return line('M-12 31 Q-6 25 0 29 Q6 25 12 31')
    if mood == 'attentive': return f'<ellipse fill="#4a1d35" stroke="{INK}" stroke-width="3" cx="0" cy="26" rx="6" ry="{4 + level * 6:.2f}"/>'
    if mood == 'smug': return line('M-10 25 Q2 28 13 19')
    if mood == 'stern': return line('M-12 26 H12')
    return line('M-10 24 Q0 28 12 21') if look >= 2 else line('M-12 20 Q0 32 12 20')

def brows(mood, lidded, speaking, level):
    tf = {'angry': ((2, 4, 24), (-2, 4, -24)), 'sad': ((0, -3, -20), (0, -3, 20)), 'stern': ((2, 5, 12), (-2, 5, -12)),
          'happy': ((0, -4, 0), (0, -4, 0)), 'love': ((0, -7, 0), (0, -7, 0)), 'attentive': ((0, -5, 0), (0, -5, 0))}.get(mood)
    if tf is None and (mood == 'smug' or lidded): tf = ((0, 3, 4), (0, 3, -4))
    if tf is None: tf = ((0, 0, 0), (0, 0, 0))
    sw = 6 if mood == 'angry' else 5.5 if mood == 'stern' else 4.5
    dy = -3 * level if speaking else 0
    out = f'<g transform="translate(0 {dy:.2f})">'
    for (bx, (tx, ty, r)) in zip((-24, 24), tf):
        out += f'<g transform="translate({bx} -20) translate({tx} {ty}) rotate({r})"><path fill="none" stroke="{INK}" stroke-width="{sw}" stroke-linecap="round" d="M-10 1 Q0 -3 10 1"/></g>'
    return out + '</g>'

def head_tf(mood, lidded, speaking, t):
    if mood == 'angry': return 'translate(0 3) scale(1.06)'
    if mood == 'sad': return 'rotate(-6) translate(0 5)'
    if mood == 'smug' or lidded: return 'rotate(-6)'
    if mood == 'attentive': return 'rotate(-5)'
    if mood == 'love': return f'rotate({4 * math.sin(2 * math.pi * t / 1.6):.2f})'
    if speaking and mood == 'talk':
        p = (t % 1.8) / 1.8
        return f'rotate({-2.5 * math.sin(2 * math.pi * p):.2f})'
    return ''

def anger_marks(t):
    s = 1 + 0.25 * (0.5 - 0.5 * math.cos(2 * math.pi * t / 0.5))
    out = f'<g transform="translate(42 -34) scale({s:.3f})"><path fill="none" stroke="#ef4444" stroke-width="3.2" stroke-linecap="round" d="M-7 -2 Q-2 -2 -2 -7 M2 -7 Q2 -2 7 -2 M7 2 Q2 2 2 7 M-2 7 Q-2 2 -7 2"/></g>'
    for sd in (-1, 1):
        out += f'<g transform="translate({sd * 50} -6)">'
        for i in range(3):
            p = ((t - i * 0.18) % 1.1) / 1.1
            op = (p / 0.25 * 0.9) if p < 0.25 else 0.9 * (1 - (p - 0.25) / 0.75)
            out += f'<circle fill="#cbd5e1" opacity="{op:.2f}" cx="{sd * i * 3}" cy="{-i * 7 - 22 * p:.2f}" r="{(4 - i) * (0.6 + 0.8 * p):.2f}"/>'
        out += '</g>'
    return out

def tears(t):
    out = ''
    for i, x in enumerate((-26, 26)):
        sx = -3 if x < 0 else 3; ex = -1 if x < 0 else 1
        out += f'<path fill="none" stroke="#60a5fa" stroke-width="3" opacity=".55" stroke-linecap="round" d="M{x} 8 Q{x + sx} 18 {x + ex} 30"/>'
        p = ((t + i * 0.4) % 1.6) / 1.6
        op = min(1, p / 0.25) * (1 - max(0, p - 0.25) / 0.75)
        out += f'<path fill="#60a5fa" opacity="{op:.2f}" transform="translate(0 {26 * p:.2f})" d="M{x} 8 Q{x - 4} 18 {x} 22 Q{x + 4} 18 {x} 8 Z"/>'
    return out

def fx(emotion, speaking, t):
    """Effects around the face, in a 128x128 box that maps to the avatar box enlarged by 14% each side."""
    behind, front = '', ''
    if emotion == 'angry' and speaking:
        g = 0.75 + 0.25 * math.sin(2 * math.pi * t / 0.9)
        behind += f'<circle cx="64" cy="62" r="{62 * (0.95 + 0.08 * g):.2f}" fill="url(#gl)" opacity="{g:.2f}"/>'
        flames = [(30, 74, .9), (27, 60, 1), (32, 47, 1.15), (42, 40, 1.35), (53, 37, 1.55), (64, 36, 1.7), (75, 37, 1.55), (86, 40, 1.35), (96, 47, 1.15), (101, 60, 1), (98, 74, .9)]
        for i, (x, y, s) in enumerate(flames):
            f = 0.82 + 0.3 * abs(math.sin(math.pi * (t + i * 0.13) / 0.42))
            behind += f'<g transform="translate({x} {y + 6}) scale({s}) translate(0 2) scale(1 {f:.3f}) translate(0 -2)"><path fill="url(#fl)" d="M0 2 C-7 -2 -7 -12 0 -24 C2 -16 7 -12 6 -5 C5 0 3 2 0 2 Z"/></g>'
        for k, (x, y, sd) in enumerate(((30, 38, -1), (98, 38, 1))):
            front += f'<g transform="translate({x} {y})">'
            for i in range(3):
                p = ((t - (i + k * 3) * 0.2) % 1.3) / 1.3
                op = (p / 0.3) if p < 0.3 else (1 - (p - 0.3) / 0.7)
                front += f'<circle fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.2" opacity="{op * 0.9:.2f}" cx="{sd * i * 4 + sd * 6 * p:.2f}" cy="{-i * 3 - 14 * p:.2f}" r="{(5 + i * 2) * (0.7 + 0.6 * p):.2f}"/>'
            front += '</g>'
    if emotion == 'disappointed':
        dy = 1.5 * math.sin(2 * math.pi * t / 3)
        front += f'<g transform="translate(0 {dy - 14:.2f})"><path fill="#94a3b8" stroke="#64748b" stroke-width="1.2" d="M50 30 a6 6 0 0 1 5 -8 a9 9 0 0 1 16 -2 a7 7 0 0 1 10 6 a6 6 0 0 1 -1 11 H54 a6 6 0 0 1 -4 -7 Z"/>'
        for i, x in enumerate((56, 62, 68, 74)):
            p = ((t + i * 0.14) % 0.7) / 0.7
            front += f'<line stroke="#60a5fa" stroke-width="2" stroke-linecap="round" opacity="{1 - p:.2f}" x1="{x}" y1="{41 + 8 * p:.2f}" x2="{x - 1.5}" y2="{47 + 8 * p:.2f}"/>'
        front += '</g>'
    if emotion == 'impressed' and speaking:
        for i in range(5):
            p = ((t + i * 0.37) % 1.85) / 1.85
            x = 20 + i * 22 + 4 * math.sin(2 * math.pi * p)
            y = 100 - 90 * p
            front += f'<g transform="translate({x:.2f} {y:.2f}) scale({0.6 + 0.5 * p:.2f})" opacity="{1 - p:.2f}"><path fill="#f472b6" d="M0 6 C-10 -1 -7 -10 0 -4 C7 -10 10 -1 0 6 Z"/></g>'
    return behind, front

def avatar_svg(st, t, x, y, size):
    """st: dict(phase, emotion, level, look, shape, mood, color, prev_shape, p_shape, p_pop)"""
    phase, emotion, level, look = st['phase'], st['emotion'], st['level'], st['look']
    shape, mood, color = st['shape'], st['mood'], st['color']
    speaking = phase == 'speaking'
    lidded = mood in ('calm', 'talk') and look >= 2
    s = size / 200
    box = size * 1.28; bx = x + size / 2 - box / 2; by = y + size / 2 - box / 2
    behind, front = fx(emotion if speaking or emotion == 'disappointed' else 'neutral', speaking, t)
    out = ''
    if behind: out += f'<g transform="translate({bx:.1f} {by:.1f}) scale({box / 128:.4f})">{behind}</g>'
    # face motion
    ftf = ''
    if speaking and emotion == 'angry':
        ftf = f'translate({6 * math.sin(2 * math.pi * t / 0.28):.2f} {1.5 * math.sin(2 * math.pi * t / 0.14):.2f}) rotate({1.6 * math.sin(2 * math.pi * t / 0.28):.2f} 100 100)'
    elif speaking and emotion == 'impressed':
        p = (t % 0.8) / 0.8; sc = 1 + (0.07 * math.sin(math.pi * p / 0.3) if p < 0.3 else -0.01 * math.sin(math.pi * (p - 0.3) / 0.7))
        ftf = f'translate(100 100) scale({sc:.3f}) translate(-100 -100)'
    elif speaking:
        sc = 1 + 0.035 * math.sin(math.pi * (t % 1.0))
        ftf = f'translate(100 100) scale({sc:.3f}) translate(-100 -100)'
    elif phase == 'listening':
        sc = 1 + level * 0.08
        ftf = f'translate(100 100) scale({sc:.3f}) translate(-100 -100)'
    glow = 'url(#angryGlow)' if speaking and emotion == 'angry' else 'url(#softGlow)'
    out += f'<g transform="translate({x:.1f} {y:.1f}) scale({s:.4f})"><g transform="{ftf}" filter="{glow}">'
    out += '<ellipse fill="rgba(0,0,0,.35)" cx="100" cy="184" rx="52" ry="7"/>'
    def shape_path(name, op):
        return f'<path fill="{SURFACE}" stroke="{color}" stroke-width="7" stroke-linejoin="round" opacity="{op:.2f}" d="{SHAPES[name][0]}"/>'
    if st.get('prev_shape') and st['prev_shape'] != shape and st['p_shape'] < 1:
        out += shape_path(st['prev_shape'], 1 - st['p_shape'])
        out += shape_path(shape, st['p_shape'])
        fy = SHAPES[st['prev_shape']][1] + (SHAPES[shape][1] - SHAPES[st['prev_shape']][1]) * st['p_shape']
    else:
        out += shape_path(shape, 1); fy = SHAPES[shape][1]
    pop = 0.7 + 0.3 * min(1, st.get('p_pop', 1))
    cheek = ''
    if mood == 'angry': cheek = '<ellipse fill="#dc2626" opacity=".5" cx="-36" cy="14" rx="9.9" ry="6"/><ellipse fill="#dc2626" opacity=".5" cx="36" cy="14" rx="9.9" ry="6"/>'
    if mood == 'love': cheek = '<ellipse fill="#fb7185" opacity=".8" cx="-36" cy="14" rx="10.3" ry="6.3"/><ellipse fill="#fb7185" opacity=".8" cx="36" cy="14" rx="10.3" ry="6.3"/>'
    if mood == 'happy': cheek = '<ellipse fill="#fb7185" opacity=".55" cx="-36" cy="14" rx="9" ry="5.5"/><ellipse fill="#fb7185" opacity=".55" cx="36" cy="14" rx="9" ry="5.5"/>'
    out += f'<g transform="translate(100 {fy:.2f})"><g transform="translate(0 5) {head_tf(mood, lidded, speaking, t)} translate(0 -5)">'
    out += cheek + brows(mood, lidded, speaking, level)
    out += f'<g transform="scale({pop:.3f})">{eyes(mood, lidded, t)}</g>'
    out += f'<g transform="translate(0 24) scale({pop:.3f}) translate(0 -24)">{mouth(mood, speaking, level, look)}</g>'
    if mood == 'sad': out += tears(t)
    if mood == 'angry': out += anger_marks(t)
    out += '</g></g></g></g>'
    if front: out += f'<g transform="translate({bx:.1f} {by:.1f}) scale({box / 128:.4f})">{front}</g>'
    return out

# ---------------------------------------------------------------- audio + timeline
def wav_data(path):
    with wave.open(path) as w:
        n = w.getnframes(); sr = w.getframerate()
        a = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768
    return a, sr

PHONE = ('highpass=f=260,lowpass=f=3400,acompressor=threshold=0.08:ratio=4:attack=5:release=90,'
         'aecho=0.8:0.45:17|33:0.22|0.12,volume=1.6')

def prep_line(spec, ln, i, workdir):
    """Cut a line from a raw take; learners get a phone-mic + room colour so they sound recorded, not synthesized."""
    if 'file' in ln: return os.path.join(spec['audioDir'], ln['file'] + '.wav')
    raw = os.path.join(spec['rawDir'], ln['src'][0] + '.mp3'); a, b = ln['src'][1], ln['src'][2]
    out = os.path.join(workdir, f'line{i:02d}.wav')
    af = 'afade=t=in:d=0.03'
    phone = ln['who'] == 'learner' and spec.get('phone', False)  # 2026-12-19: user preferred clean learner audio like video 1
    if phone: af = PHONE + ',' + af
    if ln.get('beep'): af += f",volume=enable='between(t,{ln['beep'][0]},{ln['beep'][1]})':volume=0"
    cmd = ['ffmpeg', '-v', 'error', '-y', '-ss', str(a), '-to', str(b), '-i', raw]
    if phone:
        cmd += ['-f', 'lavfi', '-i', f'anoisesrc=color=pink:amplitude=0.006:duration={b - a + 0.1:.2f}',
                '-filter_complex', f'[0:a]aresample=44100,{af}[v];[1:a]aresample=44100,lowpass=f=1800[n];[v][n]amix=inputs=2:normalize=0:duration=first,aformat=channel_layouts=mono[o]', '-map', '[o]']
    else:
        cmd += ['-af', af + ',aresample=44100,aformat=channel_layouts=mono']
    subprocess.run(cmd + ['-ar', '44100', out], check=True)
    return out

def auto_words(ln, rms, peak):
    """Karaoke timing without ASR: spread words (by length) over the frames where the voice is active."""
    words = ln['text'].split()
    active = [k for k, v in enumerate(rms) if v > 0.12 * peak]
    if not active: active = list(range(len(rms)))
    w = [max(2, len(x.strip('«»“”.,!?…—:'))) for x in words]
    if ln.get('beep'):
        bi = words.index('***'); w[bi] = 0
    tot = sum(w); acc = 0; out = []
    for x, wt in zip(words, w):
        if x == '***':
            out.append([x, ln['beep'][0], ln['beep'][1]]); continue
        k0 = active[min(len(active) - 1, int(acc / tot * len(active)))]
        acc += wt
        k1 = active[min(len(active) - 1, max(0, int(acc / tot * len(active)) - 1))]
        out.append([x, k0 / FPS, (k1 + 1) / FPS])
    return out

def build_timeline(spec, workdir=None):
    lines = spec['lines']; t = 0.35
    workdir = workdir or spec.get('audioDir') or '/tmp'
    for i, ln in enumerate(lines):
        ln['wav'] = prep_line(spec, ln, i, workdir)
        a, sr = wav_data(ln['wav'])
        ln['dur'] = len(a) / sr; ln['start'] = t
        hop = sr // FPS
        rms = np.array([math.sqrt(float(np.mean(a[j:j + hop * 2] ** 2))) if j < len(a) else 0 for j in range(0, len(a), hop)])
        peak = max(1e-4, float(np.percentile(rms, 95)))
        ln['lvl'] = np.clip(rms / peak, 0, 1)
        if 'words' not in ln: ln['words'] = auto_words(ln, rms, peak)
        gap = 0.18 if (i + 1 < len(lines) and lines[i + 1]['who'] != ln['who']) else 0.3
        t += ln['dur'] + gap + ln.get('pause_after', 0)
    spec['end'] = t + 1.3
    return spec

def state_at(spec, t):
    lines = spec['lines']
    cur = None; prev = None
    for ln in lines:
        if ln['start'] <= t < ln['start'] + ln['dur']: cur = ln; break
        if ln['start'] + ln['dur'] <= t: prev = ln
    if cur:
        k = min(len(cur['lvl']) - 1, int((t - cur['start']) * FPS))
        lvl = float(cur['lvl'][k])
        if cur['who'] == 'learner': phase, emo = 'listening', 'neutral'
        else: phase, emo = 'speaking', cur.get('emotion', 'neutral')
    elif prev is None:
        phase, emo, lvl = 'idle', 'neutral', 0
    elif prev['who'] == 'learner':
        phase, emo, lvl = 'listening', 'neutral', 0
    else:
        phase, emo, lvl = 'after', prev.get('emotion', 'neutral'), 0
    if phase == 'after':  # tutor finished a line: keep the mood with a closed mouth
        shape, mood, color = look_for('speaking', emo)
        return dict(phase='quiet', emotion=emo, level=0, look=3, shape=shape, mood=mood, color=color, line=None)
    shape, mood, color = look_for(phase, emo)
    return dict(phase=phase, emotion=emo, level=lvl, look=3, shape=shape, mood=mood, color=color, line=cur)

# ---------------------------------------------------------------- layout pieces
def wrap(words, size, maxw):
    rows, row, w = [], [], 0
    sp = tw(' ', size)
    for wd in words:
        ww = tw(wd, size)
        if row and w + sp + ww > maxw: rows.append(row); row, w = [], 0
        row.append(wd); w += (sp if len(row) > 1 else 0) + ww
    if row: rows.append(row)
    return rows

def text(x, y, s, size, fill='#fff', weight=900, anchor='middle', extra=''):
    return f'<text x="{x:.1f}" y="{y:.1f}" font-family="Inter Display" font-weight="{weight}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" {extra}>{esc(s)}</text>'

def subtitle(ln, t, y0):
    if not ln: return ''
    lt = t - ln['start']
    words = [w[0] for w in ln['words']]
    size = 66; rows = wrap(words, size, 940)
    who = 'Ustoz' if ln['who'] == 'tutor' else 'Siz'
    col = {'angry': '#EF4444', 'disappointed': '#94A3B8', 'serious': '#64748B', 'impressed': '#F472B6', 'happy': '#34D399'}.get(ln.get('emotion'), '#38BDF8' if ln['who'] == 'learner' else '#FB923C')
    pw = tw(who, 34, 'Bold') + 56
    out = f'<rect x="{540 - pw / 2:.1f}" y="{y0}" width="{pw:.1f}" height="58" rx="29" fill="{col}"/>' + text(540, y0 + 41, who, 34, '#0b0d1f', 800)
    # karaoke window: at most 2 rows, the row with the current word first (scrolls as the line goes on)
    starts = []; acc = 0
    for row in rows: starts.append(acc); acc += len(row)
    cur = 0
    for ri, st0 in enumerate(starts):
        if lt >= ln['words'][st0][1] - 0.05: cur = ri
    first = max(0, min(cur, len(rows) - 2))
    if ln['who'] == 'learner':  # a live mic meter next to "Siz": it reads as a person talking into the phone
        k = min(len(ln['lvl']) - 1, max(0, int(lt * FPS)))
        for bi in range(7):
            v = float(ln['lvl'][max(0, k - bi * 2)]) if 0 <= lt <= ln['dur'] else 0
            h = 8 + 34 * v
            out += f'<rect x="{540 + pw / 2 + 18 + bi * 13:.1f}" y="{y0 + 29 - h / 2:.1f}" width="8" height="{h:.1f}" rx="4" fill="#38BDF8"/>'
            out += f'<rect x="{540 - pw / 2 - 26 - bi * 13:.1f}" y="{y0 + 29 - h / 2:.1f}" width="8" height="{h:.1f}" rx="4" fill="#38BDF8"/>'
    y = y0 + 140; idx = starts[first]
    for row in rows[first:first + 2]:
        total = sum(tw(wd, size) for wd in row) + tw(' ', size) * (len(row) - 1)
        x = 540 - total / 2
        for wd in row:
            _, a, b = ln['words'][idx]
            fill = '#FDE047' if a <= lt < b + 0.12 else ('#ffffff' if lt >= b else 'rgba(255,255,255,.5)')
            if wd == '***' and lt >= a: fill = '#EF4444'
            out += text(x, y, wd, size, fill, 900, 'start', 'stroke="#0b0d1f" stroke-width="10" paint-order="stroke" stroke-linejoin="round"')
            x += tw(wd, size) + tw(' ', size); idx += 1
        y += 84
    return out

def check_icon(cx, cy, good):
    if good: return f'<circle cx="{cx}" cy="{cy}" r="26" fill="#16a34a"/><path d="M{cx - 12} {cy} L{cx - 3} {cy + 10} L{cx + 13} {cy - 10}" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'
    return f'<circle cx="{cx}" cy="{cy}" r="26" fill="#dc2626"/><path d="M{cx - 10} {cy - 10} L{cx + 10} {cy + 10} M{cx + 10} {cy - 10} L{cx - 10} {cy + 10}" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>'

def draw_card(c, y, op, sc_p):
    sc = 0.85 + 0.15 * sc_p
    kind = c['kind']
    bg, bd = {'good': ('#14532d', '#22c55e'), 'bad': ('#450a0a', '#ef4444')}.get(kind, ('#1e293b', '#94a3b8'))
    tx = c['text']; size = 56
    while size > 34 and tw(tx, size) + 150 > 1000: size -= 2
    w = tw(tx, size) + 150
    g = f'<rect x="{540 - w / 2:.1f}" y="{y}" width="{w:.1f}" height="96" rx="24" fill="{bg}" stroke="{bd}" stroke-width="4"/>'
    if kind in ('good', 'bad'): g += check_icon(540 - w / 2 + 58, y + 48, kind == 'good')
    else:
        g += f'<circle cx="{540 - w / 2 + 58:.1f}" cy="{y + 48}" r="26" fill="#94a3b8"/>' + text(540 - w / 2 + 58, y + 60, c.get('label', '?'), 34, '#0b0d1f', 900)
    g += text(540 - w / 2 + 102, y + 48 + size * 0.36, tx, size, '#fff', 900, 'start')
    if kind == 'bad':
        g += f'<line x1="{540 - w / 2 + 98:.1f}" y1="{y + 48}" x2="{540 + w / 2 - 30:.1f}" y2="{y + 48}" stroke="#ef4444" stroke-width="7" stroke-linecap="round"/>'
    return f'<g opacity="{op:.2f}" transform="translate(540 {y + 48}) scale({sc:.3f}) translate(-540 {-(y + 48)})">{g}</g>'

def board_items(spec, t):
    items = []
    for ln in spec['lines']:
        if ln['start'] > t: break
        if ln.get('clear'): items = []
        for c in ln.get('cards', []):
            ta = ln['start'] + c['at']
            if ta <= t: items.append((ta, c))
    cta_start = next((l['start'] for l in spec['lines'] if l.get('cta')), 1e9)
    fade = 1 - min(1, max(0, (t - cta_start) / 0.3))
    if fade <= 0: return [], 0
    return items[-spec.get('boardMax', 3):], fade

def board(spec, t):
    items, fade = board_items(spec, t); out = ''; y = 1215
    for ta, c in items:
        out += draw_card(c, y, min(1, (t - ta) / 0.25) * fade, min(1, (t - ta) / 0.25)); y += 116
    return out

def countdown(spec, t, y0):
    for ln in spec['lines']:
        pa = ln.get('pause_after', 0)
        e = ln['start'] + ln['dur']
        if pa and e + 0.25 <= t < e + pa:
            left = e + pa - t; num = math.ceil(left - 1e-6)
            frac = (left % 1) or 1
            cy = y0 + 110; r = 92
            dash = 2 * math.pi * r * frac
            pop = 1 + 0.12 * max(0, frac - 0.8) / 0.2
            g = f'<circle cx="540" cy="{cy}" r="{r + 14}" fill="#0b0d1f" stroke="rgba(255,255,255,.15)" stroke-width="10"/>'
            g += f'<circle cx="540" cy="{cy}" r="{r}" fill="none" stroke="#FDE047" stroke-width="14" stroke-linecap="round" stroke-dasharray="{dash:.1f} 999" transform="rotate(-90 540 {cy})"/>'
            g += text(540, cy + 46, str(num), 130, '#FDE047', 900)
            return f'<g transform="translate(540 {cy}) scale({pop:.3f}) translate(-540 {-cy})">{g}</g>' + text(540, cy + 175, 'O‘ylang…', 44, 'rgba(255,255,255,.8)', 800)
    return ''

def cards(spec, t):
    out = ''; y = 1215
    teach = next((ln for ln in spec['lines'] if ln.get('cards')), None)
    if not teach: return ''
    li = spec['lines'].index(teach)
    until = spec['lines'][min(li + 1, len(spec['lines']) - 1)]
    t_end = until['start'] + until['dur'] + 0.4
    if t > t_end + 0.3: return ''
    fade = 1 - max(0, (t - t_end) / 0.3)
    for c in teach['cards']:
        ta = teach['start'] + c['at']
        if t < ta: continue
        p = min(1, (t - ta) / 0.25)
        sc = 0.85 + 0.15 * p
        good = c['kind'] == 'good'
        bg = '#14532d' if good else '#450a0a'; bd = '#22c55e' if good else '#ef4444'
        tx = c['text']; size = 56
        while size > 34 and tw(tx, size) + 150 > 1000: size -= 2
        w = tw(tx, size) + 150
        g = f'<rect x="{540 - w / 2:.1f}" y="{y}" width="{w:.1f}" height="96" rx="24" fill="{bg}" stroke="{bd}" stroke-width="4"/>'
        g += check_icon(540 - w / 2 + 58, y + 48, good)
        g += text(540 - w / 2 + 102, y + 48 + size * 0.36, tx, size, '#fff', 900, 'start')
        if not good:
            g += f'<line x1="{540 - w / 2 + 98:.1f}" y1="{y + 48}" x2="{540 + w / 2 - 30:.1f}" y2="{y + 48}" stroke="#ef4444" stroke-width="7" stroke-linecap="round"/>'
        out += f'<g opacity="{p * fade:.2f}" transform="translate(540 {y + 48}) scale({sc:.3f}) translate(-540 {-(y + 48)})">{g}</g>'
        y += 116
    return out

def hook(spec, t):
    if t > 3.4: return ''
    p = min(1, t / 0.25); op = 1 - max(0, (t - 3.1) / 0.3)
    rows = spec['hook']; size = 70
    w = max(tw(r, size) for r in rows) + 90; h = 70 + 90 * len(rows)
    y = 210
    g = f'<rect x="{540 - w / 2:.1f}" y="{y}" width="{w:.1f}" height="{h}" rx="34" fill="#ffffff"/>'
    for i, r in enumerate(rows):
        g += text(540, y + 100 + i * 90, r, size, '#0b0d1f' if i == 0 else '#dc2626', 900)
    sc = 0.8 + 0.2 * p
    return f'<g opacity="{op:.2f}" transform="translate(540 {y + h / 2}) scale({sc:.3f}) translate(-540 {-(y + h / 2)})">{g}</g>'

def cta(spec, t):
    ln = next((l for l in spec['lines'] if l.get('cta')), None)
    if not ln or t < ln['start']: return ''
    p = min(1, (t - ln['start']) / 0.3)
    c = spec['cta']; size = 64
    w = max(tw(r, size) for r in c['title']) + 100; y = 200; h = 80 + 84 * len(c['title']) + 110
    g = f'<rect x="{540 - w / 2:.1f}" y="{y}" width="{w:.1f}" height="{h}" rx="36" fill="#ffffff"/>'
    for i, r in enumerate(c['title']):
        g += text(540, y + 96 + i * 84, r, size, '#0b0d1f', 900)
    sw = tw(c['sub'], 46, 'Black') + 150; sy = y + 70 + 84 * len(c['title'])
    g += f'<rect x="{540 - sw / 2:.1f}" y="{sy}" width="{sw:.1f}" height="84" rx="42" fill="#FDE047"/>'
    g += text(540 - 30, sy + 58, c['sub'], 46, '#0b0d1f', 900)
    px = 540 + sw / 2 - 62; py = sy + 42
    g += f'<path d="M{px - 18} {py - 16} L{px + 22} {py} L{px - 18} {py + 16} L{px - 10} {py} Z" fill="#0b0d1f"/>'
    sc = 0.85 + 0.15 * p
    return f'<g opacity="{p:.2f}" transform="translate(540 {y + h / 2}) scale({sc:.3f}) translate(-540 {-(y + h / 2)})">{g}</g>'

def frame_svg(spec, t, st):
    angry = st['phase'] == 'speaking' and st['emotion'] == 'angry'
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
           '<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0d1f"/><stop offset="1" stop-color="#1a1d45"/></linearGradient>',
           f'<radialGradient id="halo"><stop offset="0" stop-color="{st["color"]}" stop-opacity=".30"/><stop offset="1" stop-color="{st["color"]}" stop-opacity="0"/></radialGradient>',
           '<radialGradient id="vig" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#ef4444" stop-opacity="0"/><stop offset="1" stop-color="#ef4444" stop-opacity=".55"/></radialGradient>',
           '<linearGradient id="fl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#dc2626"/><stop offset=".55" stop-color="#f97316"/><stop offset="1" stop-color="#fde047"/></linearGradient>',
           '<radialGradient id="gl"><stop offset=".45" stop-color="#f97316" stop-opacity=".55"/><stop offset="1" stop-color="#ef4444" stop-opacity="0"/></radialGradient>',
           '<filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#000" flood-opacity=".45"/></filter>',
           '<filter id="angryGlow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="14" flood-color="#ef4444" flood-opacity=".75"/></filter>',
           '</defs>', f'<rect width="{W}" height="{H}" fill="url(#bg)"/>',
           f'<circle cx="540" cy="800" r="560" fill="url(#halo)"/>']
    if angry:
        pulse = 0.65 + 0.35 * math.sin(2 * math.pi * t / 0.6)
        out.append(f'<rect width="{W}" height="{H}" fill="url(#vig)" opacity="{pulse:.2f}"/>')
    # top bar
    out.append(text(70, 118, 'SELLZEN', 46, '#ffffff', 900, 'start', 'letter-spacing="2"'))
    bw = tw(spec['badge'], 32, 'Bold') + 84; bc = spec.get('badgeColor', '#ef4444')
    out.append(f'<rect x="{1010 - bw:.1f}" y="74" width="{bw:.1f}" height="60" rx="30" fill="{bc}" fill-opacity=".18" stroke="{bc}" stroke-width="2.5"/>')
    blink = 1 if (t % 1.2) < 0.8 else 0.3
    out.append(f'<circle cx="{1010 - bw + 34:.1f}" cy="104" r="9" fill="{bc}" opacity="{blink}"/>')
    out.append(text(1010 - bw + 54, 116, spec['badge'], 32, '#ffffff', 700, 'start'))
    secs = int(t) + 7
    out.append(text(540, 182, f'Ovozli dars · 00:{secs:02d}', 30, 'rgba(255,255,255,.6)', 600))
    out.append(avatar_svg(st, t, 160, 420, 760))
    if spec.get('board'):
        out.append(board(spec, t))
        nb = len(board_items(spec, t)[0])
        y_sub = min(1590, 1245 + 116 * nb) if nb else 1330
    else:
        out.append(cards(spec, t))
    y_sub = y_sub if spec.get('board') else 1560 if any(1 for ln in spec['lines'] if ln.get('cards') and ln['start'] + 3 <= t <= spec['lines'][spec['lines'].index(ln) + 1]['start'] + spec['lines'][spec['lines'].index(ln) + 1]['dur'] + 0.4) else 1330
    ln = st['line']
    if ln is None:  # keep last subtitle 0.25 s after the line ends
        for l in spec['lines']:
            if l['start'] + l['dur'] <= t < l['start'] + l['dur'] + 0.25: ln = l
    out.append(subtitle(ln, t, y_sub)); out.append(countdown(spec, t, y_sub))
    out.append(hook(spec, t)); out.append(cta(spec, t))
    out.append(text(540, 1868, '@sellzen.ai', 34, 'rgba(255,255,255,.75)', 700))
    out.append(text(1010, 1868, spec['series'], 30, 'rgba(255,255,255,.55)', 700, 'end'))
    out.append('</svg>')
    return ''.join(out)

def main(spec_path, out_mp4):
    spec0 = json.load(open(spec_path))
    tmp = os.path.join(os.path.dirname(os.path.abspath(out_mp4)), f'.frames-{spec0["id"]}')
    shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    spec = build_timeline(spec0, tmp)
    n = int(spec['end'] * FPS)
    hist = []  # (shape, mood) per frame for transitions
    for f in range(n):
        t = f / FPS
        st = state_at(spec, t)
        # cross-fade shapes (0.35 s) and pop eyes/mouth (0.22 s) after a change
        hist.append((st['shape'], st['mood']))
        k = len(hist) - 1; j = k
        while j > 0 and hist[j - 1][0] == st['shape']: j -= 1
        if j > 0 and (k - j) / FPS < 0.35:
            st['prev_shape'] = hist[j - 1][0]; st['p_shape'] = (k - j) / FPS / 0.35
        j2 = k
        while j2 > 0 and hist[j2 - 1][1] == st['mood']: j2 -= 1
        st['p_pop'] = 1 if j2 == 0 else min(1, (k - j2) / FPS / 0.22)
        with open(os.path.join(tmp, f'f{f:05d}.svg'), 'w') as fh: fh.write(frame_svg(spec, t, st))
    # audio: place each line at its start
    inputs, filters = [], []
    n_in = 0
    for i, ln in enumerate(spec['lines']):
        inputs += ['-i', ln['wav']]
        filters.append(f'[{n_in}:a]adelay={int(ln["start"] * 1000)}|{int(ln["start"] * 1000)}[a{n_in}]'); n_in += 1
        if ln.get('beep'):
            b0, b1 = ln['beep']
            inputs += ['-f', 'lavfi', '-i', f'sine=frequency=1000:sample_rate=44100:duration={b1 - b0:.2f}']
            d = int((ln['start'] + b0) * 1000)
            filters.append(f'[{n_in}:a]volume=0.35,afade=t=in:d=0.01,afade=t=out:st={b1 - b0 - 0.02:.2f}:d=0.02,adelay={d}|{d}[a{n_in}]'); n_in += 1
        pa = ln.get('pause_after', 0)
        for k in range(int(pa)):  # soft clock tick each second of a thinking pause
            inputs += ['-f', 'lavfi', '-i', 'sine=frequency=1600:sample_rate=44100:duration=0.05']
            d = int((ln['start'] + ln['dur'] + 0.1 + k) * 1000)
            filters.append(f'[{n_in}:a]volume=0.25,afade=t=out:st=0.03:d=0.02,adelay={d}|{d}[a{n_in}]'); n_in += 1
    mix = ''.join(f'[a{i}]' for i in range(n_in))
    filters.append(f'{mix}amix=inputs={n_in}:normalize=0,apad,atrim=0:{spec["end"]:.2f},loudnorm=I=-14:TP=-1.5:LRA=11[aout]')
    wav = os.path.join(tmp, 'mix.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', ';'.join(filters), '-map', '[aout]', '-ar', '44100', wav], check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-c:v', 'librsvg', '-i', os.path.join(tmp, 'f%05d.svg'), '-i', wav,
                    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'medium', '-crf', '19', '-r', str(FPS),
                    '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out_mp4], check=True)
    shutil.rmtree(tmp, ignore_errors=True)
    print(out_mp4, f'{spec["end"]:.1f}s', n, 'frames')

if __name__ == '__main__':
    if len(sys.argv) > 3 and sys.argv[3] == '--frame':  # debug: render single frames as PNG
        os.makedirs('/tmp/jallod-dbg', exist_ok=True)
        spec = build_timeline(json.load(open(sys.argv[1])), '/tmp/jallod-dbg')
        for ts in sys.argv[4:]:
            t = float(ts); st = state_at(spec, t); st['p_pop'] = 1
            p = f'{sys.argv[2]}-{ts}.svg'
            open(p, 'w').write(frame_svg(spec, t, st))
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-c:v', 'librsvg', '-i', p, p[:-4] + '.png'], check=True)
        sys.exit(0)
    main(sys.argv[1], sys.argv[2])
