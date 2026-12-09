# SPDX-License-Identifier: LGPL-3.0-or-later
# Copyright (C) 2026 AWS ALRAMMAHI
"""Draws the AOSO CUT sticker pack (original artwork) into public/stickers/pack.

Lettering is shaped with HarfBuzz (so Arabic joins correctly) and turned into
outlines, so the SVGs need no fonts. Fonts come from public/fonts/bundled
(SIL Open Font License).

Usage: python3 scripts/make-stickers.py
Requires: fonttools, brotli, uharfbuzz.
"""
import io, json, math, os, random, re

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(__file__), "..", "public")
FONTS = os.path.join(ROOT, "fonts", "bundled")
OUT = os.path.join(ROOT, "stickers", "pack")

_fonts = {}


def font(slug, subset, weight):
    key = (slug, subset, weight)
    if key not in _fonts:
        path = os.path.join(FONTS, slug, f"{slug}-{subset}-{weight}-normal.woff2")
        tt = TTFont(path)
        tt.flavor = None
        buf = io.BytesIO()
        tt.save(buf)
        data = buf.getvalue()
        face = hb.Face(data)
        hbfont = hb.Font(face)
        tt = TTFont(io.BytesIO(data))
        _fonts[key] = (hbfont, tt, tt.getGlyphSet(), tt["head"].unitsPerEm, tt["hhea"].ascent, tt["hhea"].descent)
    return _fonts[key]


ARABIC = ("cairo", "arabic", 700)
LATIN = ("bangers", "latin", 400)
LATIN_BOLD = ("anton", "latin", 400)
ARABIC_FANCY = ("lalezar", "arabic", 400)
ARABIC_CALLI = ("aref-ruqaa", "arabic", 700)


def is_arabic(text):
    return any("؀" <= c <= "ۿ" for c in text)


def text_path(text, size, spec=None):
    """SVG path of `text` at `size` px, baseline at y=0, starting at x=0. Returns (d, width, ascent, descent)."""
    spec = spec or (ARABIC if is_arabic(text) else LATIN)
    hbfont, tt, glyphs, upem, asc, desc = font(*spec)
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(hbfont, buf, {"kern": True, "liga": True})
    scale = size / upem
    pen = SVGPathPen(glyphs)
    x = 0
    order = tt.getGlyphOrder()
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = order[info.codepoint]
        tpen = TransformPen(pen, (scale, 0, 0, -scale, (x + pos.x_offset) * scale, -pos.y_offset * scale))
        glyphs[name].draw(tpen)
        x += pos.x_advance
    return pen.getCommands(), x * scale, asc * scale, -desc * scale


def _short(match):
    text = f"{float(match.group()):.1f}"
    return text[:-2] if text.endswith(".0") else text


def svg(w, h, body, pad=24):
    body = re.sub(r"-?\d+\.\d+", _short, body)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad} {-pad} {w + 2 * pad:.2f} {h + 2 * pad:.2f}" '
        f'width="{int(w + 2 * pad)}" height="{int(h + 2 * pad)}">{body}</svg>'
    )


def shadowed(inner, dx=3, dy=5):
    """A soft drop shadow made from a dark copy of the artwork."""
    dark = inner.replace('fill="#', 'data-f="#').replace('stroke="#', 'data-s="#')
    return f'<g transform="translate({dx} {dy})" opacity="0.28" fill="#000" stroke="#000">{dark}</g>{inner}'


PALETTE = {
    "red": ("#e5262f", "#ffffff"),
    "yellow": ("#ffd23f", "#1a1a1a"),
    "blue": ("#1e88e5", "#ffffff"),
    "green": ("#22b35e", "#ffffff"),
    "pink": ("#ff4fa3", "#ffffff"),
    "purple": ("#7c4dff", "#ffffff"),
    "orange": ("#ff8a00", "#ffffff"),
    "black": ("#141414", "#ffffff"),
    "white": ("#ffffff", "#141414"),
    "teal": ("#00b8a9", "#ffffff"),
}
COLOR_NAMES = {
    "red": "red", "yellow": "yellow", "blue": "blue", "green": "green", "pink": "pink",
    "purple": "purple", "orange": "orange", "black": "black", "white": "white", "teal": "teal",
}


def label_pill(text, color, size=72, spec=None):
    bg, fg = PALETTE[color]
    d, tw, asc, desc = text_path(text, size, spec)
    padx, pady = size * 0.55, size * 0.3
    h = asc * 0.95 + desc + pady * 2
    w = tw + padx * 2
    base = pady + asc * 0.85
    inner = (
        f'<rect x="0" y="0" width="{w:.2f}" height="{h:.2f}" rx="{h / 2:.2f}" fill="{bg}" stroke="#ffffff" stroke-width="7"/>'
        f'<path d="{d}" transform="translate({padx:.2f} {base:.2f})" fill="{fg}"/>'
    )
    return svg(w, h, shadowed(inner))


def label_tag(text, color, size=70, spec=None):
    bg, fg = PALETTE[color]
    d, tw, asc, desc = text_path(text, size, spec)
    padx, pady = size * 0.45, size * 0.28
    h = asc * 0.95 + desc + pady * 2
    notch = h * 0.42
    w = tw + padx * 2 + notch
    base = pady + asc * 0.85
    poly = f"0,{h / 2:.2f} {notch:.2f},0 {w:.2f},0 {w:.2f},{h:.2f} {notch:.2f},{h:.2f}"
    inner = (
        f'<polygon points="{poly}" fill="{bg}" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>'
        f'<circle cx="{notch * 0.75:.2f}" cy="{h / 2:.2f}" r="{h * 0.09:.2f}" fill="#ffffff"/>'
        f'<path d="{d}" transform="translate({notch + padx:.2f} {base:.2f})" fill="{fg}"/>'
    )
    return svg(w, h, shadowed(inner))


def label_outline(text, color, size=110, spec=None):
    """Big comic lettering: white letters with a thick coloured edge, slightly slanted."""
    bg, _ = PALETTE[color]
    d, tw, asc, desc = text_path(text, size, spec)
    h = asc + desc
    edge = size * 0.16
    inner = (
        f'<g transform="translate({edge:.2f} {asc + edge * 0.5:.2f}) skewX(-6)">'
        f'<path d="{d}" fill="{bg}" stroke="{bg}" stroke-width="{edge * 2:.2f}" stroke-linejoin="round"/>'
        f'<path d="{d}" fill="#ffffff" stroke="#141414" stroke-width="{edge * 0.25:.2f}" stroke-linejoin="round"/></g>'
    )
    return svg(tw + edge * 2.6, h + edge, shadowed(inner, 4, 6))


def label_ribbon(text, color, size=64, spec=None):
    bg, fg = PALETTE[color]
    d, tw, asc, desc = text_path(text, size, spec)
    padx, pady = size * 0.6, size * 0.3
    h = asc * 0.95 + desc + pady * 2
    w = tw + padx * 2
    fold = h * 0.45
    base = pady + asc * 0.85
    dark = "#00000055"
    inner = (
        f'<polygon points="{-fold:.2f},{h * 0.25:.2f} {fold * 0.4:.2f},{h * 0.25:.2f} {fold * 0.4:.2f},{h * 1.15:.2f} {-fold:.2f},{h * 1.15:.2f} {-fold * 0.55:.2f},{h * 0.7:.2f}" fill="{bg}"/>'
        f'<polygon points="{w + fold:.2f},{h * 0.25:.2f} {w - fold * 0.4:.2f},{h * 0.25:.2f} {w - fold * 0.4:.2f},{h * 1.15:.2f} {w + fold:.2f},{h * 1.15:.2f} {w + fold * 0.55:.2f},{h * 0.7:.2f}" fill="{bg}"/>'
        f'<polygon points="{fold * 0.4:.2f},{h:.2f} {fold * 0.4:.2f},{h * 1.15:.2f} {fold * 0.4 + fold * 0.5:.2f},{h:.2f}" fill="{dark}"/>'
        f'<rect x="0" y="0" width="{w:.2f}" height="{h:.2f}" fill="{bg}"/>'
        f'<path d="{d}" transform="translate({padx:.2f} {base:.2f})" fill="{fg}"/>'
    )
    return svg(w + fold * 2, h * 1.2, f'<g transform="translate({fold:.2f} 0)">{shadowed(inner)}</g>')


def burst(points, inner_r, outer_r, color, text=None, size=60, wobble=0.0, seed=1):
    rnd = random.Random(seed)
    pts = []
    for i in range(points * 2):
        r = outer_r if i % 2 == 0 else inner_r
        r *= 1 + (rnd.random() - 0.5) * wobble
        a = math.pi * i / points - math.pi / 2
        pts.append(f"{outer_r + r * math.cos(a):.2f},{outer_r + r * math.sin(a):.2f}")
    bg, fg = PALETTE[color]
    body = f'<polygon points="{" ".join(pts)}" fill="{bg}" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>'
    if text:
        d, tw, asc, desc = text_path(text, size)
        s = min(1.0, inner_r * 1.5 / max(tw, 1))
        body += f'<path d="{d}" transform="translate({outer_r - tw * s / 2:.2f} {outer_r + asc * s * 0.4:.2f}) scale({s:.3f})" fill="{fg}"/>'
    return svg(outer_r * 2, outer_r * 2, shadowed(body))


# ------------------------------------------------------------------ shapes
def heart_path(cx, cy, s):
    return (
        f"M{cx:.1f},{cy + s * 0.9:.1f} C{cx - s * 1.6:.1f},{cy - s * 0.1:.1f} {cx - s * 0.9:.1f},{cy - s * 1.3:.1f} {cx:.1f},{cy - s * 0.45:.1f} "
        f"C{cx + s * 0.9:.1f},{cy - s * 1.3:.1f} {cx + s * 1.6:.1f},{cy - s * 0.1:.1f} {cx:.1f},{cy + s * 0.9:.1f}Z"
    )


def star_points(cx, cy, r, inner=0.45, n=5):
    pts = []
    for i in range(n * 2):
        rr = r if i % 2 == 0 else r * inner
        a = math.pi * i / n - math.pi / 2
        pts.append(f"{cx + rr * math.cos(a):.1f},{cy + rr * math.sin(a):.1f}")
    return " ".join(pts)


def sparkle_path(cx, cy, r):
    k = r * 0.18
    return f"M{cx},{cy - r} Q{cx + k},{cy - k} {cx + r},{cy} Q{cx + k},{cy + k} {cx},{cy + r} Q{cx - k},{cy + k} {cx - r},{cy} Q{cx - k},{cy - k} {cx},{cy - r}Z"


ARROWS = {
    "straight": "M10,60 L150,60 M120,25 L160,60 L120,95",
    "curved": "M15,120 C40,30 110,20 150,55 M118,35 L155,58 L120,82",
    "bent": "M20,20 L20,100 L140,100 M110,70 L145,100 L110,130",
    "zigzag": "M10,90 L50,40 L90,90 L130,40 M110,30 L138,34 L136,62",
    "loop": "M15,110 C60,110 90,20 60,20 C30,20 50,110 150,100 M125,78 L152,100 L122,118",
    "uturn": "M140,30 L60,30 C10,30 10,110 60,110 L120,110 M100,85 L128,110 L100,135",
    "squiggle": "M10,70 C30,30 50,110 70,70 C90,30 110,110 130,70 L155,70 M132,48 L158,70 L132,92",
    "double": "M30,60 L130,60 M60,30 L25,60 L60,90 M100,30 L135,60 L100,90",
    "down": "M60,10 L60,140 M25,105 L60,145 L95,105",
    "swoosh": "M10,130 C60,130 120,100 150,30 M120,38 L152,26 L158,60",
}


def arrow(kind, color):
    bg, _ = PALETTE[color]
    edge = "#141414" if color != "black" else "#ffffff"
    d = ARROWS[kind]
    inner = (
        f'<path d="{d}" fill="none" stroke="{edge}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>'
        f'<path d="{d}" fill="none" stroke="{bg}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>'
    )
    return svg(165, 150, inner)


def bubble(kind, color, flip):
    bg, fg = PALETTE[color]
    stroke = "#141414"
    tail_x = 60 if not flip else 160
    tail_dx = -25 if not flip else 25
    if kind == "speech":
        shape = (
            f'<ellipse cx="110" cy="70" rx="100" ry="62" fill="{bg}" stroke="{stroke}" stroke-width="7"/>'
            f'<path d="M{tail_x},118 L{tail_x + tail_dx},165 L{tail_x + 35 * (1 if not flip else -1)},124" fill="{bg}" stroke="{stroke}" stroke-width="7" stroke-linejoin="round"/>'
            f'<ellipse cx="110" cy="70" rx="93" ry="55" fill="{bg}"/>'
        )
    elif kind == "box":
        shape = (
            f'<rect x="10" y="10" width="200" height="115" rx="22" fill="{bg}" stroke="{stroke}" stroke-width="7"/>'
            f'<path d="M{tail_x},120 L{tail_x + tail_dx},168 L{tail_x + 40 * (1 if not flip else -1)},121" fill="{bg}" stroke="{stroke}" stroke-width="7" stroke-linejoin="round"/>'
            f'<rect x="14" y="14" width="192" height="104" rx="18" fill="{bg}"/>'
        )
    elif kind == "thought":
        bumps = "".join(
            f'<circle cx="{110 + 92 * math.cos(a):.1f}" cy="{70 + 52 * math.sin(a):.1f}" r="30" fill="{bg}" stroke="{stroke}" stroke-width="7"/>'
            for a in [i * math.pi / 5 for i in range(10)]
        )
        tail = "".join(
            f'<circle cx="{tail_x + tail_dx * k:.1f}" cy="{135 + 16 * k:.1f}" r="{12 - 3 * k}" fill="{bg}" stroke="{stroke}" stroke-width="6"/>' for k in range(3)
        )
        shape = bumps + f'<ellipse cx="110" cy="70" rx="95" ry="56" fill="{bg}"/>' + tail
    else:  # shout
        pts = []
        for i in range(28):
            r = 1.0 if i % 2 == 0 else 0.78
            a = math.pi * 2 * i / 28
            pts.append(f"{110 + 105 * r * math.cos(a):.1f},{75 + 68 * r * math.sin(a):.1f}")
        shape = f'<polygon points="{" ".join(pts)}" fill="{bg}" stroke="{stroke}" stroke-width="7" stroke-linejoin="round"/>'
    return svg(220, 175, shadowed(shape))


ICONS = {
    "heart": lambda c: f'<path d="{heart_path(60, 62, 40)}" fill="{c}"/>',
    "comment": lambda c: f'<path d="M15,20 H105 Q115,20 115,30 V80 Q115,90 105,90 H50 L28,110 L32,90 H15 Q5,90 5,80 V30 Q5,20 15,20Z" fill="{c}"/>',
    "share": lambda c: f'<path d="M70,15 L115,55 L70,95 V72 C40,72 20,82 5,105 C10,65 30,42 70,38Z" fill="{c}"/>',
    "bell": lambda c: f'<path d="M60,10 C85,10 95,32 95,55 V75 L108,92 H12 L25,75 V55 C25,32 35,10 60,10Z" fill="{c}"/><circle cx="60" cy="102" r="10" fill="{c}"/>',
    "bookmark": lambda c: f'<path d="M25,8 H95 V112 L60,88 L25,112Z" fill="{c}"/>',
    "play": lambda c: f'<circle cx="60" cy="60" r="55" fill="{c}"/><path d="M47,34 L88,60 L47,86Z" fill="#ffffff" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>',
    "eye": lambda c: f'<path d="M5,60 Q60,5 115,60 Q60,115 5,60Z" fill="{c}"/><circle cx="60" cy="60" r="20" fill="#ffffff"/><circle cx="60" cy="60" r="10" fill="{c}"/>',
    "star": lambda c: f'<polygon points="{star_points(60, 62, 55)}" fill="{c}"/>',
    "thumb": lambda c: f'<path d="M10,52 H32 V110 H10Z M40,52 L62,12 Q74,10 74,26 L70,46 H104 Q116,48 112,62 L102,104 Q98,112 88,112 H40Z" fill="{c}"/>',
    "follow": lambda c: f'<circle cx="48" cy="38" r="24" fill="{c}"/><path d="M8,108 Q8,70 48,70 Q88,70 88,108Z" fill="{c}"/><path d="M98,40 V80 M78,60 H118" stroke="{c}" stroke-width="12" stroke-linecap="round"/>',
    "check": lambda c: f'<circle cx="60" cy="60" r="55" fill="{c}"/><path d="M32,62 L52,82 L90,40" fill="none" stroke="#ffffff" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>',
    "cross": lambda c: f'<circle cx="60" cy="60" r="55" fill="{c}"/><path d="M38,38 L82,82 M82,38 L38,82" stroke="#ffffff" stroke-width="14" stroke-linecap="round"/>',
    "plus": lambda c: f'<circle cx="60" cy="60" r="55" fill="{c}"/><path d="M60,32 V88 M32,60 H88" stroke="#ffffff" stroke-width="14" stroke-linecap="round"/>',
    "info": lambda c: f'<circle cx="60" cy="60" r="55" fill="{c}"/><circle cx="60" cy="34" r="8" fill="#ffffff"/><path d="M60,52 V90" stroke="#ffffff" stroke-width="14" stroke-linecap="round"/>',
    "warning": lambda c: f'<path d="M60,8 L115,105 H5Z" fill="{c}" stroke="{c}" stroke-width="10" stroke-linejoin="round"/><path d="M60,40 V72" stroke="#ffffff" stroke-width="12" stroke-linecap="round"/><circle cx="60" cy="90" r="7" fill="#ffffff"/>',
    "pin": lambda c: f'<path d="M60,112 C30,75 18,58 18,42 A42,42 0 0 1 102,42 C102,58 90,75 60,112Z" fill="{c}"/><circle cx="60" cy="42" r="16" fill="#ffffff"/>',
    "music": lambda c: f'<path d="M45,20 L105,8 V82" fill="none" stroke="{c}" stroke-width="12" stroke-linejoin="round"/><path d="M45,20 V94" stroke="{c}" stroke-width="12"/><ellipse cx="32" cy="96" rx="18" ry="14" fill="{c}"/><ellipse cx="92" cy="84" rx="18" ry="14" fill="{c}"/>',
    "camera": lambda c: f'<rect x="5" y="30" width="110" height="78" rx="14" fill="{c}"/><rect x="38" y="16" width="44" height="22" rx="6" fill="{c}"/><circle cx="60" cy="69" r="24" fill="#ffffff"/><circle cx="60" cy="69" r="14" fill="{c}"/>',
    "clock": lambda c: f'<circle cx="60" cy="60" r="55" fill="{c}"/><path d="M60,28 V62 L82,76" fill="none" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>',
    "fire": lambda c: f'<path d="M60,112 C25,112 12,85 22,60 C30,40 45,35 45,12 C70,25 80,45 76,62 C84,56 88,48 88,40 C104,58 106,80 98,94 C92,106 78,112 60,112Z" fill="{c}"/>',
    "lightning": lambda c: f'<path d="M70,5 L22,68 H55 L45,115 L98,48 H64Z" fill="{c}" stroke="{c}" stroke-width="6" stroke-linejoin="round"/>',
    "crown": lambda c: f'<path d="M10,95 L18,35 L42,60 L60,22 L78,60 L102,35 L110,95Z" fill="{c}" stroke="{c}" stroke-width="6" stroke-linejoin="round"/>',
    "gift": lambda c: f'<rect x="12" y="50" width="96" height="62" rx="6" fill="{c}"/><rect x="6" y="34" width="108" height="22" rx="6" fill="{c}"/><path d="M60,34 V112" stroke="#ffffff" stroke-width="10"/><path d="M60,34 C40,8 18,22 34,34 M60,34 C80,8 102,22 86,34" fill="none" stroke="{c}" stroke-width="9"/>',
    "trophy": lambda c: f'<path d="M30,10 H90 V45 A30,30 0 0 1 30,45Z" fill="{c}"/><path d="M30,20 H12 Q10,48 32,52 M90,20 H108 Q110,48 88,52" fill="none" stroke="{c}" stroke-width="8"/><rect x="52" y="72" width="16" height="22" fill="{c}"/><rect x="32" y="94" width="56" height="16" rx="4" fill="{c}"/>',
    "moon": lambda c: f'<path d="M80,10 A52,52 0 1 0 110,85 A42,42 0 1 1 80,10Z" fill="{c}"/>',
    "sun": lambda c: f'<circle cx="60" cy="60" r="28" fill="{c}"/>' + "".join(f'<path d="M{60 + 40 * math.cos(a):.1f},{60 + 40 * math.sin(a):.1f} L{60 + 55 * math.cos(a):.1f},{60 + 55 * math.sin(a):.1f}" stroke="{c}" stroke-width="9" stroke-linecap="round"/>' for a in [i * math.pi / 4 for i in range(8)]),
    "cloud": lambda c: f'<path d="M30,95 A24,24 0 0 1 28,48 A32,32 0 0 1 88,40 A26,26 0 0 1 92,95Z" fill="{c}"/>',
    "location": lambda c: f'<path d="M60,112 C30,75 18,58 18,42 A42,42 0 0 1 102,42 C102,58 90,75 60,112Z" fill="{c}"/><circle cx="60" cy="42" r="14" fill="#ffffff"/>',
    "mic": lambda c: f'<rect x="42" y="8" width="36" height="62" rx="18" fill="{c}"/><path d="M26,52 A34,34 0 0 0 94,52 M60,86 V110 M40,110 H80" fill="none" stroke="{c}" stroke-width="9" stroke-linecap="round"/>',
    "cart": lambda c: f'<path d="M5,15 H25 L38,78 H98 L110,32 H30" fill="none" stroke="{c}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/><circle cx="45" cy="98" r="9" fill="{c}"/><circle cx="90" cy="98" r="9" fill="{c}"/>',
}


def icon_badge(name, color, round_bg):
    bg, fg = PALETTE[color]
    if round_bg:
        body = f'<circle cx="70" cy="70" r="70" fill="{bg}" stroke="#ffffff" stroke-width="6"/><g transform="translate(22 22) scale(0.8)">{ICONS[name](fg)}</g>'
        return svg(140, 140, shadowed(body))
    body = f'<g>{ICONS[name](bg)}</g>'
    if color == "white":
        # Details drawn in white would vanish on a white icon.
        body = body.replace('"#ffffff"', '"#141414"')
    return svg(120, 120, shadowed(body))


def number_badge(text, color, shape):
    bg, fg = PALETTE[color]
    d, tw, asc, desc = text_path(text, 96, ARABIC if is_arabic(text) else LATIN_BOLD)
    s = min(1.0, 90 / max(tw, 1))
    if shape == "circle":
        base = f'<circle cx="70" cy="70" r="66" fill="{bg}" stroke="#ffffff" stroke-width="7"/>'
    elif shape == "square":
        base = f'<rect x="4" y="4" width="132" height="132" rx="26" fill="{bg}" stroke="#ffffff" stroke-width="7"/>'
    else:
        base = f'<polygon points="{star_points(70, 72, 70, 0.62, 8)}" fill="{bg}" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>'
    textg = f'<path d="{d}" transform="translate({70 - tw * s / 2:.2f} {70 + asc * s * 0.42:.2f}) scale({s:.3f})" fill="{fg}"/>'
    return svg(140, 140, shadowed(base + textg))


def frame(kind, color):
    bg, _ = PALETTE[color]
    if kind == "polaroid":
        body = f'<rect x="0" y="0" width="300" height="350" rx="6" fill="#ffffff"/><rect x="20" y="20" width="260" height="260" fill="none" stroke="{bg}" stroke-width="4"/>'
        return svg(300, 350, shadowed(body))
    if kind == "rounded":
        body = f'<rect x="8" y="8" width="384" height="234" rx="34" fill="none" stroke="{bg}" stroke-width="16"/>'
        return svg(400, 250, body)
    if kind == "dashed":
        body = f'<rect x="8" y="8" width="384" height="234" rx="20" fill="none" stroke="{bg}" stroke-width="10" stroke-dasharray="26 16" stroke-linecap="round"/>'
        return svg(400, 250, body)
    if kind == "corners":
        L = 70
        body = "".join(
            f'<path d="{p}" fill="none" stroke="{bg}" stroke-width="14" stroke-linecap="round"/>'
            for p in [f"M8,{L} V8 H{L}", f"M{392 - L},8 H392 V{L}", f"M392,{242 - L} V242 H{392 - L}", f"M{L},242 H8 V{242 - L}"]
        )
        return svg(400, 250, body)
    if kind == "film":
        holes = "".join(f'<rect x="{18 + i * 46}" y="10" width="24" height="16" rx="3" fill="#ffffff"/><rect x="{18 + i * 46}" y="224" width="24" height="16" rx="3" fill="#ffffff"/>' for i in range(8))
        body = f'<path d="M0,0 H380 V250 H0Z M0,36 V214 H380 V36Z" fill="{bg}" fill-rule="evenodd"/>{holes}'
        return svg(380, 250, body)
    # circle
    body = f'<circle cx="130" cy="130" r="122" fill="none" stroke="{bg}" stroke-width="14"/><circle cx="130" cy="130" r="104" fill="none" stroke="{bg}" stroke-width="4" stroke-dasharray="6 10"/>'
    return svg(260, 260, body)


def scribble(kind, color):
    bg, _ = PALETTE[color]
    if kind == "circle":
        d = "M160,30 C90,5 15,30 12,75 C9,125 120,140 190,118 C255,98 250,40 175,25 C150,20 120,22 100,28"
        return svg(260, 150, f'<path d="{d}" fill="none" stroke="{bg}" stroke-width="10" stroke-linecap="round"/>')
    if kind == "underline":
        d = "M8,30 C70,12 150,40 230,18 C250,13 262,16 270,20 M30,48 C100,34 170,52 250,38"
        return svg(280, 60, f'<path d="{d}" fill="none" stroke="{bg}" stroke-width="10" stroke-linecap="round"/>')
    if kind == "strike":
        d = "M8,40 C80,30 160,48 250,26"
        return svg(260, 60, f'<path d="{d}" fill="none" stroke="{bg}" stroke-width="14" stroke-linecap="round"/>')
    if kind == "box":
        d = "M15,18 C90,10 190,14 250,20 C255,60 252,95 246,122 C170,128 80,126 12,120 C8,85 10,50 18,14"
        return svg(265, 140, f'<path d="{d}" fill="none" stroke="{bg}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>')
    # highlight
    return svg(260, 70, f'<path d="M10,40 C80,22 180,30 250,24" fill="none" stroke="{bg}" stroke-width="44" stroke-linecap="round" opacity="0.55"/>')


def decor(kind, color, seed):
    bg, _ = PALETTE[color]
    rnd = random.Random(seed)
    if kind == "hearts":
        body = "".join(
            f'<path d="{heart_path(x, y, s)}" fill="{bg}" stroke="#ffffff" stroke-width="4"/>' for x, y, s in [(60, 70, 40), (140, 50, 26), (130, 120, 20), (30, 140, 16)]
        )
        return svg(190, 170, shadowed(body))
    if kind == "stars":
        body = "".join(f'<polygon points="{star_points(x, y, r)}" fill="{bg}" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>' for x, y, r in [(70, 70, 55), (150, 40, 24), (155, 120, 18)])
        return svg(190, 150, shadowed(body))
    if kind == "sparkles":
        body = "".join(f'<path d="{sparkle_path(x, y, r)}" fill="{bg}"/>' for x, y, r in [(70, 70, 55), (150, 35, 25), (145, 120, 18), (25, 140, 14)])
        return svg(190, 165, body)
    if kind == "confetti":
        cols = [PALETTE[k][0] for k in ("red", "yellow", "blue", "green", "pink", "purple", "orange")]
        body = ""
        for _ in range(40):
            x, y = rnd.uniform(0, 260), rnd.uniform(0, 180)
            c = rnd.choice(cols if color == "white" else [bg, bg, "#ffffff"] + cols[:2])
            if rnd.random() < 0.5:
                body += f'<rect x="{x:.1f}" y="{y:.1f}" width="14" height="7" rx="2" fill="{c}" transform="rotate({rnd.uniform(0, 180):.0f} {x:.1f} {y:.1f})"/>'
            else:
                body += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rnd.uniform(3, 6):.1f}" fill="{c}"/>'
        return svg(270, 190, body)
    if kind == "dots":
        body = "".join(f'<circle cx="{x * 34 + 17}" cy="{y * 34 + 17}" r="9" fill="{bg}"/>' for x in range(6) for y in range(4))
        return svg(204, 136, body)
    # rays
    body = "".join(
        f'<path d="M100,100 L{100 + 100 * math.cos(a - 0.12):.1f},{100 + 100 * math.sin(a - 0.12):.1f} L{100 + 100 * math.cos(a + 0.12):.1f},{100 + 100 * math.sin(a + 0.12):.1f}Z" fill="{bg}" opacity="0.85"/>'
        for a in [i * math.pi / 8 for i in range(16)]
    )
    return svg(200, 200, body)


# ------------------------------------------------------------------ content
AR_WORDS = [
    ("اشترك", "subscribe"), ("تابعني", "follow me"), ("تابعونا", "follow us"), ("لايك", "like"), ("شارك", "share"),
    ("علّق", "comment"), ("جديد", "new"), ("حصري", "exclusive"), ("عاجل", "breaking"), ("مباشر", "live"),
    ("النهاية", "the end"), ("انتظروا", "wait"), ("واو", "wow"), ("ههههه", "haha lol"), ("شكراً", "thanks"),
    ("خصم", "discount sale"), ("تخفيضات", "sale"), ("عرض خاص", "special offer"), ("مجاناً", "free"),
    ("الأكثر مبيعاً", "best seller"), ("قريباً", "coming soon"), ("مبروك", "congrats"), ("ألف مبروك", "congratulations"),
    ("عيد مبارك", "eid"), ("رمضان كريم", "ramadan"), ("كل عام وأنتم بخير", "greetings"), ("جمعة مباركة", "friday"),
    ("عيد ميلاد سعيد", "birthday"), ("صباح الخير", "good morning"), ("مساء الخير", "good evening"), ("أهلاً وسهلاً", "welcome"),
    ("مرحباً", "hello"), ("تهانينا", "congrats"), ("بالتوفيق", "good luck"), ("ما شاء الله", "mashallah"),
    ("الحمد لله", "alhamdulillah"), ("سبحان الله", "subhanallah"), ("رائع", "great"), ("ممتاز", "excellent"),
    ("أحسنت", "well done"), ("صح", "correct right"), ("خطأ", "wrong"), ("انتبه", "attention"), ("تحذير", "warning"),
    ("معلومة", "fact info"), ("نصيحة", "tip"), ("سؤال", "question"), ("الجواب", "answer"), ("قبل", "before"),
    ("بعد", "after"), ("الأفضل", "best"), ("مفاجأة", "surprise"), ("لا تفوّت", "dont miss"), ("الرابط في الوصف", "link"),
    ("اضغط هنا", "click here"), ("اسحب للأعلى", "swipe up"), ("متوفر الآن", "available now"), ("اطلب الآن", "order now"),
    ("توصيل مجاني", "free delivery"), ("جودة عالية", "high quality"), ("مبهر", "amazing"), ("أسطوري", "legendary"),
    ("خرافي", "awesome"), ("نار", "fire hot"), ("حماس", "hype"), ("تحدي", "challenge"), ("فوز", "win"),
    ("خسارة", "lose fail"), ("مراجعة", "review"), ("تجربة", "test"), ("فتح الصندوق", "unboxing"), ("وصفة", "recipe"),
    ("سفر", "travel"), ("أخبار", "news"), ("درس", "lesson"), ("الحلقة", "episode"), ("الجزء الأول", "part 1"),
    ("الجزء الثاني", "part 2"), ("الجزء الثالث", "part 3"), ("الخطوة الأولى", "step 1"), ("الخطوة الثانية", "step 2"),
    ("الخطوة الثالثة", "step 3"), ("لعبة", "game"), ("فيديو جديد", "new video"), ("بث مباشر", "live stream"),
    ("أحبك", "love"), ("آسف", "sorry"), ("يا سلام", "wow"), ("حزين", "sad"), ("صدمة", "shock"), ("ضحك", "laugh"),
]
EN_WORDS = [
    "LIKE", "SHARE", "COMMENT", "FOLLOW ME", "SAVE", "NEW", "SALE", "FREE", "LIMITED", "HOT DEAL", "BEST SELLER",
    "TOP 10", "TRENDING", "VIRAL", "WAIT FOR IT", "PLOT TWIST", "BEFORE", "AFTER", "TIP", "FACT", "MYTH", "TRUE",
    "FALSE", "YES", "NO", "WIN", "FAIL", "LOADING...", "GAME OVER", "LEVEL UP", "NEXT", "SKIP", "REPLAY", "LINK IN BIO",
    "SWIPE UP", "TAP HERE", "ON AIR", "REC", "BREAKING", "UPDATE", "GIVEAWAY", "WINNER", "CONGRATS", "HAPPY BIRTHDAY",
    "THANK YOU", "WELCOME", "GOOD MORNING", "GOOD NIGHT", "COOL", "AWESOME", "NICE", "NO WAY", "LET'S GO", "GG", "MVP",
    "PRO TIP", "HYPE", "CHILL", "VIBES", "LOVE", "SORRY", "HELP", "STOP", "GO", "DONE", "SOLD OUT", "ORDER NOW",
    "SHOP NOW", "LEARN MORE", "WATCH THIS", "DON'T MISS", "COMING SOON", "PART 3", "EPISODE", "DAY 1", "VS", "BONUS",
    "SECRET", "HACK", "QUIZ", "ANSWER", "WOW", "YUMMY", "SPOILER", "UPDATE", "SUBSCRIBE NOW", "100%",
]
DISCOUNTS = ["-10%", "-20%", "-25%", "-30%", "-40%", "-50%", "-60%", "-70%", "2+1", "1+1", "SALE", "NEW"]
AR_DISCOUNTS = ["خصم ١٠٪", "خصم ٢٠٪", "خصم ٣٠٪", "خصم ٥٠٪", "خصم ٧٠٪", "اشترِ ١ واحصل على ١", "عرض اليوم", "لفترة محدودة"]


def slug(text):
    keep = "".join(c if c.isalnum() else "-" for c in text.lower())
    return "-".join(p for p in keep.split("-") if p)


def main():
    index_path = os.path.join(OUT, "index.json")
    existing = json.load(open(index_path))
    original = [e for e in existing if not e.get("generated")]
    ids = {e["id"] for e in original}
    for e in existing:
        if e.get("generated"):
            try:
                os.remove(os.path.join(OUT, f"{e['id']}.svg"))
            except FileNotFoundError:
                pass
    entries = []

    def add(id_, name, group, tags, content):
        assert id_ not in ids, id_
        ids.add(id_)
        open(os.path.join(OUT, f"{id_}.svg"), "w").write(content)
        entries.append({"id": id_, "name": name, "tags": tags, "group": group, "generated": True})

    colors = list(PALETTE)
    for i, (ar, en) in enumerate(AR_WORDS):
        base = f"ar2-{i:03d}"
        c1, c2, c3 = colors[i % 8], colors[(i + 3) % 8], colors[(i + 5) % 8]
        tags = en.split() + [ar]
        add(f"{base}-pill", ar, "arabic", tags, label_pill(ar, c1))
        add(f"{base}-tag", ar, "arabic", tags, label_tag(ar, c2, spec=ARABIC_FANCY))
        add(f"{base}-big", ar, "arabic", tags, label_outline(ar, c3, spec=ARABIC_FANCY))
        if i % 3 == 0:
            add(f"{base}-ribbon", ar, "arabic", tags, label_ribbon(ar, colors[(i + 1) % 8], spec=ARABIC_CALLI))
    for i, word in enumerate(EN_WORDS):
        base = f"en-{slug(word) or i}-{i:03d}"
        tags = word.lower().split()
        add(f"{base}-pill", word.title(), "words", tags, label_pill(word, colors[i % 8]))
        add(f"{base}-big", word.title(), "words", tags, label_outline(word, colors[(i + 4) % 8]))
        if i % 2 == 0:
            add(f"{base}-tag", word.title(), "words", tags, label_tag(word, colors[(i + 2) % 8], spec=LATIN_BOLD))
    for i, d in enumerate(DISCOUNTS):
        for j, c in enumerate(("red", "yellow", "black")):
            add(f"sale-{i:02d}-{c}", d, "sale", ["sale", "discount", "price", d], burst(14, 52, 70, c, d, 58, 0.12 if j == 1 else 0, i + j))
    for i, d in enumerate(AR_DISCOUNTS):
        add(f"sale-ar-{i:02d}-tag", d, "sale", ["sale", "discount", "خصم", d], label_tag(d, ("red", "orange", "black")[i % 3]))
        add(f"sale-ar-{i:02d}-ribbon", d, "sale", ["sale", "discount", "خصم", d], label_ribbon(d, ("red", "green", "purple")[i % 3]))
    for kind in ARROWS:
        for c in ("red", "yellow", "white", "black", "blue", "green", "pink", "orange"):
            add(f"arr-{kind}-{c}", f"{kind.title()} arrow", "callouts", ["arrow", kind, c, "pointer"], arrow(kind, c))
    for kind in ("speech", "box", "thought", "shout"):
        for c in ("white", "yellow", "black", "blue", "pink", "green"):
            for flip in (False, True):
                add(f"bubble-{kind}-{c}-{'r' if flip else 'l'}", f"{kind.title()} bubble", "callouts", ["bubble", "speech", kind, c], bubble(kind, c, flip))
    for name in ICONS:
        for c in ("red", "blue", "yellow", "green", "black", "pink", "white"):
            add(f"icon-{name}-{c}", name.title(), "social", [name, "icon", c], icon_badge(name, c, False))
        for c in ("red", "blue", "purple", "black"):
            add(f"icon-{name}-{c}-round", name.title(), "social", [name, "icon", "button", c], icon_badge(name, c, True))
    numerals = [str(n) for n in range(0, 11)]
    arabic_numerals = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩", "١٠"]
    for n, text in enumerate(numerals):
        for shape, c in (("circle", "red"), ("square", "blue"), ("star", "yellow")):
            add(f"num-{n}-{shape}", text, "numbers", ["number", text, "step", "count"], number_badge(text, c, shape))
    for n, text in enumerate(arabic_numerals):
        for shape, c in (("circle", "green"), ("square", "purple"), ("star", "orange")):
            add(f"num-ar-{n}-{shape}", text, "numbers", ["number", "رقم", text], number_badge(text, c, shape))
    for kind in ("polaroid", "rounded", "dashed", "corners", "film", "circle"):
        for c in ("white", "black", "yellow", "red", "pink", "blue"):
            add(f"frame-{kind}-{c}", f"{kind.title()} frame", "frames", ["frame", "border", kind, c], frame(kind, c))
    for kind in ("circle", "underline", "strike", "box", "highlight"):
        for c in ("red", "yellow", "white", "black", "blue", "green", "pink", "orange"):
            add(f"mark-{kind}-{c}", f"Hand-drawn {kind}", "decor", ["marker", "hand drawn", kind, c], scribble(kind, c))
    for kind in ("hearts", "stars", "sparkles", "confetti", "dots", "rays"):
        for k, c in enumerate(("red", "yellow", "pink", "white", "blue", "purple", "green", "orange")):
            add(f"decor-{kind}-{c}", kind.title(), "decor", [kind, "decoration", c], decor(kind, c, k + 7))
    for k, c in enumerate(("red", "yellow", "blue", "green", "pink", "purple", "orange", "black")):
        for pts in (8, 12, 20):
            add(f"burst-{pts}-{c}", "Burst", "decor", ["burst", "explosion", "star", c], burst(pts, 40 if pts > 8 else 34, 70, c, None, wobble=0.2 if pts == 20 else 0, seed=k))

    json.dump(original + entries, open(index_path, "w"), ensure_ascii=False, indent=1)
    print(len(entries), "stickers drawn;", len(original) + len(entries), "in the pack")


if __name__ == "__main__":
    main()
