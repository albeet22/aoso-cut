# SPDX-License-Identifier: LGPL-3.0-or-later
# Copyright (C) 2026 AWS ALRAMMAHI
"""Draws the third sticker set (original artwork) into public/stickers/pack.

Uses the drawing helpers of make-stickers.py. Entries are marked "extra" in
index.json, so this script can be run again without touching the others.

Usage: python3 scripts/make-stickers-extra.py   (after make-stickers.py)
"""
import importlib.util, json, math, os, random

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("ms", os.path.join(HERE, "make-stickers.py"))
ms = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ms)

OUT = ms.OUT
PALETTE = ms.PALETTE
svg, shadowed, text_path = ms.svg, ms.shadowed, ms.text_path

AR_FONTS = {
    "rakkas": ("rakkas", "arabic", 400),
    "reem": ("reem-kufi", "arabic", 700),
    "messiri": ("el-messiri", "arabic", 700),
    "lemonada": ("lemonada", "arabic", 700),
    "badeen": ("badeen-display", "arabic", 400),
    "beiruti": ("beiruti", "arabic", 700),
    "changa": ("changa", "arabic", 700),
    "marhey": ("marhey", "arabic", 700),
    "kufam": ("kufam", "arabic", 700),
}
EN_FONTS = {
    "lilita": ("lilita-one", "latin", 400),
    "chewy": ("chewy", "latin", 400),
    "fredoka": ("fredoka", "latin", 700),
    "anton": ("anton", "latin", 400),
    "bangers": ("bangers", "latin", 400),
}

AR_WORDS = [
    ("يلا", "lets go"), ("بسرعة", "hurry fast"), ("اسمعوا", "listen"), ("شوفوا", "look watch"), ("انتظر", "wait"),
    ("خلصنا", "done finished"), ("بداية", "start beginning"), ("الختام", "ending"), ("المقدمة", "intro"), ("الخلاصة", "summary"),
    ("نصيحة اليوم", "tip of the day"), ("سؤال اليوم", "question of the day"), ("معلومة سريعة", "quick fact"), ("هل تعلم؟", "did you know"),
    ("أهم شي", "most important"), ("ملاحظة", "note"), ("مهم جداً", "very important"), ("للعلم", "fyi"), ("خطير", "dangerous serious"),
    ("روعة", "wonderful"), ("جميل", "beautiful"), ("حلو", "nice sweet"), ("لذيذ", "delicious tasty"), ("يمي", "yummy"),
    ("جوع", "hungry"), ("قهوة", "coffee"), ("شاي", "tea"), ("فطور", "breakfast"), ("غداء", "lunch"), ("عشاء", "dinner"),
    ("حلويات", "sweets dessert"), ("سفرة", "trip"), ("البحر", "sea beach"), ("الصحراء", "desert"), ("المدينة", "city"),
    ("الطبيعة", "nature"), ("صيف", "summer"), ("شتاء", "winter"), ("ربيع", "spring"), ("خريف", "autumn"),
    ("يوم جميل", "nice day"), ("ليلة سعيدة", "good night"), ("نوم", "sleep"), ("تعب", "tired"), ("ملل", "bored"),
    ("فرحة", "joy happy"), ("حب", "love"), ("صداقة", "friendship"), ("عائلة", "family"), ("أمي", "mom mother"), ("أبي", "dad father"),
    ("أخي", "brother"), ("أختي", "sister"), ("أصدقائي", "my friends"), ("حبيبي", "darling"), ("الغالي", "dear"),
    ("أنا", "me i"), ("نحن", "we us"), ("أنت", "you"), ("هو", "he"), ("هي", "she"),
    ("نعم", "yes"), ("لا", "no"), ("ربما", "maybe"), ("أكيد", "sure"), ("مستحيل", "impossible"),
    ("ممنوع", "forbidden"), ("مسموح", "allowed"), ("مغلق", "closed"), ("مفتوح", "open"), ("جاهز", "ready"),
    ("ابدأ", "start"), ("توقف", "stop"), ("استمر", "continue"), ("كرر", "repeat"), ("جرّب", "try"),
    ("تعلم", "learn"), ("ادرس", "study"), ("اقرأ", "read"), ("اكتب", "write"), ("فكّر", "think"),
    ("فوز كبير", "big win"), ("المركز الأول", "first place"), ("بطل", "champion hero"), ("هدف", "goal"), ("تحدي اليوم", "daily challenge"),
    ("أفضل لحظة", "best moment"), ("لقطة اليوم", "shot of the day"), ("ذكريات", "memories"), ("قريباً جداً", "very soon"), ("انتهى العرض", "offer ended"),
    ("الكمية محدودة", "limited stock"), ("آخر فرصة", "last chance"), ("سارع", "hurry"), ("هدية", "gift"), ("مفاجأة كبيرة", "big surprise"),
    ("عيد سعيد", "happy eid"), ("رمضان مبارك", "ramadan mubarak"), ("تقبل الله", "may god accept"), ("حج مبرور", "hajj"), ("عام سعيد", "happy new year"),
    ("يوم الأم", "mothers day"), ("اليوم الوطني", "national day"), ("تخرّج", "graduation"), ("زواج مبارك", "wedding"), ("مولود جديد", "new baby"),
]
EN_WORDS = [
    "OMG", "LOL", "BRB", "IRL", "FYI", "DIY", "OOTD", "POV", "TBT", "FOMO", "ICYMI", "GRWM", "ASMR", "VLOG", "Q&A",
    "STORY TIME", "BEHIND THE SCENES", "BLOOPERS", "HIGHLIGHTS", "RECAP", "TUTORIAL", "HOW TO", "STEP BY STEP", "LIFE HACK", "MUST WATCH",
    "MUST HAVE", "FAVOURITE", "TOP PICK", "EDITOR'S CHOICE", "BEST VALUE", "NEW IN", "BACK IN STOCK", "LAST CHANCE", "FLASH SALE", "BLACK FRIDAY",
    "CYBER MONDAY", "BUY 1 GET 1", "FREE SHIPPING", "LIMITED EDITION", "PRE-ORDER", "JUST DROPPED", "HOT", "COLD", "SPICY", "SWEET",
    "DELICIOUS", "FRESH", "HOMEMADE", "VEGAN", "HEALTHY", "WORKOUT", "NO PAIN NO GAIN", "BEAST MODE", "MONDAY MOOD", "WEEKEND",
    "FRIYAY", "HAPPY HOUR", "PARTY", "CHEERS", "SURPRISE", "BIG NEWS", "ANNOUNCEMENT", "SAVE THE DATE", "THANK U", "MISS YOU",
    "BFF", "SQUAD", "FAMILY", "BABY", "MOM", "DAD", "LOVE YOU", "XOXO", "CUTE", "AWW",
    "EPIC", "LEGEND", "BOSS", "GOALS", "FACTS", "TRUTH", "MIND BLOWN", "SHOCKED", "SAD", "ANGRY",
    "CALM", "RELAX", "FOCUS", "DREAM BIG", "BE KIND", "STAY SAFE", "GOOD VIBES", "KEEP GOING", "YOU GOT THIS", "BELIEVE",
    "LEVEL 99", "NEW RECORD", "HIGH SCORE", "BOSS FIGHT", "CRITICAL HIT", "VICTORY", "DEFEAT", "RESPAWN", "AFK", "NOOB",
]

# ------------------------------------------------------------------ drawings
FACE_COLORS = {"yellow": "#ffd23f", "orange": "#ff9f1c", "pink": "#ff8fc7", "blue": "#7dd3fc", "green": "#9be564"}


def face(kind, color):
    fill = FACE_COLORS[color]
    s = 100
    eyes = mouth = extra = ""
    ink = "#2b1d0e"
    if kind in ("smile", "laugh", "love", "cool", "wink", "blush"):
        if kind == "love":
            eyes = "".join(f'<path d="{ms.heart_path(cx, 78, 14)}" fill="#e5262f"/>' for cx in (70, 130))
        elif kind == "cool":
            eyes = '<path d="M40,70 L160,70 L152,92 Q130,104 108,92 L100,80 L92,92 Q70,104 48,92 Z" fill="#141414"/>'
        elif kind == "wink":
            eyes = f'<circle cx="70" cy="80" r="11" fill="{ink}"/><path d="M118,82 Q130,70 142,82" stroke="{ink}" stroke-width="7" fill="none" stroke-linecap="round"/>'
        elif kind == "laugh":
            eyes = f'<path d="M56,84 Q70,68 84,84" stroke="{ink}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M116,84 Q130,68 144,84" stroke="{ink}" stroke-width="7" fill="none" stroke-linecap="round"/>'
        else:
            eyes = f'<circle cx="70" cy="80" r="11" fill="{ink}"/><circle cx="130" cy="80" r="11" fill="{ink}"/>'
        if kind == "laugh":
            mouth = f'<path d="M55,115 Q100,175 145,115 Z" fill="{ink}"/><path d="M75,140 Q100,160 125,140 Q100,150 75,140" fill="#e5262f"/>'
        else:
            mouth = f'<path d="M62,120 Q100,155 138,120" stroke="{ink}" stroke-width="8" fill="none" stroke-linecap="round"/>'
        if kind == "blush":
            extra = '<ellipse cx="55" cy="112" rx="14" ry="8" fill="#ff5d8f" opacity="0.6"/><ellipse cx="145" cy="112" rx="14" ry="8" fill="#ff5d8f" opacity="0.6"/>'
    elif kind == "sad":
        eyes = f'<circle cx="70" cy="85" r="10" fill="{ink}"/><circle cx="130" cy="85" r="10" fill="{ink}"/>'
        mouth = f'<path d="M65,145 Q100,115 135,145" stroke="{ink}" stroke-width="8" fill="none" stroke-linecap="round"/>'
        extra = '<path d="M132,100 Q124,118 132,124 Q140,118 132,100Z" fill="#4cc9f0"/>'
    elif kind == "angry":
        eyes = f'<path d="M50,66 L88,80" stroke="{ink}" stroke-width="8" stroke-linecap="round"/><path d="M150,66 L112,80" stroke="{ink}" stroke-width="8" stroke-linecap="round"/><circle cx="72" cy="92" r="9" fill="{ink}"/><circle cx="128" cy="92" r="9" fill="{ink}"/>'
        mouth = f'<path d="M68,140 Q100,122 132,140" stroke="{ink}" stroke-width="8" fill="none" stroke-linecap="round"/>'
    elif kind == "shock":
        eyes = f'<circle cx="70" cy="80" r="15" fill="#fff" stroke="{ink}" stroke-width="5"/><circle cx="70" cy="80" r="6" fill="{ink}"/><circle cx="130" cy="80" r="15" fill="#fff" stroke="{ink}" stroke-width="5"/><circle cx="130" cy="80" r="6" fill="{ink}"/>'
        mouth = f'<ellipse cx="100" cy="135" rx="17" ry="22" fill="{ink}"/>'
    elif kind == "sleepy":
        eyes = f'<path d="M56,84 Q70,94 84,84" stroke="{ink}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M116,84 Q130,94 144,84" stroke="{ink}" stroke-width="7" fill="none" stroke-linecap="round"/>'
        mouth = f'<ellipse cx="100" cy="135" rx="10" ry="8" fill="{ink}"/>'
        extra = f'<path d="M150,20 L172,20 L150,44 L172,44" stroke="#3a86ff" stroke-width="6" fill="none" stroke-linejoin="round" stroke-linecap="round"/>'
    elif kind == "think":
        eyes = f'<circle cx="70" cy="78" r="10" fill="{ink}"/><circle cx="130" cy="74" r="10" fill="{ink}"/><path d="M110,56 L148,50" stroke="{ink}" stroke-width="7" stroke-linecap="round"/>'
        mouth = f'<path d="M70,135 L128,128" stroke="{ink}" stroke-width="8" stroke-linecap="round"/>'
    elif kind == "silly":
        eyes = f'<circle cx="70" cy="80" r="11" fill="{ink}"/><path d="M116,72 L144,88 M144,72 L116,88" stroke="{ink}" stroke-width="7" stroke-linecap="round"/>'
        mouth = f'<path d="M62,118 Q100,150 138,118" stroke="{ink}" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M88,132 Q100,170 116,132" fill="#ff5d8f" stroke="{ink}" stroke-width="5"/>'
    body = f'<circle cx="100" cy="100" r="92" fill="{fill}" stroke="#141414" stroke-width="7"/>{extra}{eyes}{mouth}'
    return svg(200, 200, shadowed(body))


def weather(kind, style):
    sun, cloud, rain, snow, bolt, moon = "#ffc300", "#ffffff", "#4cc9f0", "#e0fbfc", "#ffd60a", "#ffe8a3"
    edge = "#141414" if style != "soft" else "#9ca3af"
    sw = 6
    cloud_d = "M45,150 Q15,150 15,122 Q15,95 45,95 Q50,55 95,55 Q135,55 145,90 Q185,88 185,122 Q185,150 155,150 Z"
    parts = []
    if kind in ("sun", "partly"):
        cx, cy, r = (100, 100, 42) if kind == "sun" else (130, 70, 32)
        for i in range(12):
            a = i * math.pi / 6
            parts.append(f'<line x1="{cx + math.cos(a) * (r + 10):.1f}" y1="{cy + math.sin(a) * (r + 10):.1f}" x2="{cx + math.cos(a) * (r + 30):.1f}" y2="{cy + math.sin(a) * (r + 30):.1f}" stroke="{sun}" stroke-width="10" stroke-linecap="round"/>')
        parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{sun}" stroke="{edge}" stroke-width="{sw}"/>')
    if kind == "moon":
        parts.append(f'<path d="M120,30 A75,75 0 1 0 170,140 A60,60 0 1 1 120,30 Z" fill="{moon}" stroke="{edge}" stroke-width="{sw}"/>')
        for x, y, r in ((50, 50, 10), (40, 120, 7), (165, 50, 8)):
            parts.append(f'<polygon points="{ms.star_points(x, y, r * 1.6)}" fill="{sun}"/>')
    if kind in ("cloud", "partly", "rain", "storm", "snow"):
        parts.append(f'<path d="{cloud_d}" fill="{cloud if kind != "storm" else "#9aa5b1"}" stroke="{edge}" stroke-width="{sw}" stroke-linejoin="round"/>')
    if kind == "rain":
        for x in (60, 100, 140):
            parts.append(f'<path d="M{x},165 Q{x - 8},182 {x},190 Q{x + 8},182 {x},165Z" fill="{rain}" stroke="{edge}" stroke-width="3"/>')
    if kind == "snow":
        for x in (60, 100, 140):
            parts.append(f'<g stroke="{snow}" stroke-width="5" stroke-linecap="round"><line x1="{x}" y1="165" x2="{x}" y2="190"/><line x1="{x - 11}" y1="171" x2="{x + 11}" y2="184"/><line x1="{x + 11}" y1="171" x2="{x - 11}" y2="184"/></g>')
    if kind == "storm":
        parts.append(f'<polygon points="105,130 80,175 100,175 88,205 130,160 108,160 122,130" fill="{bolt}" stroke="{edge}" stroke-width="4" stroke-linejoin="round"/>')
    if kind == "rainbow":
        for i, c in enumerate(("#e5262f", "#ff8a00", "#ffd23f", "#22b35e", "#1e88e5", "#7c4dff")):
            r = 90 - i * 11
            parts.append(f'<path d="M{100 - r},150 A{r},{r} 0 0 1 {100 + r},150" stroke="{c}" stroke-width="11" fill="none"/>')
    body = "".join(parts)
    return svg(200, 210, shadowed(body) if style == "bold" else body)


def balloon(color):
    bg, _ = PALETTE[color]
    body = (
        f'<path d="M100,170 Q92,200 106,230" stroke="#555" stroke-width="3" fill="none"/>'
        f'<ellipse cx="100" cy="90" rx="62" ry="78" fill="{bg}" stroke="#141414" stroke-width="5"/>'
        f'<polygon points="92,166 108,166 100,178" fill="{bg}" stroke="#141414" stroke-width="4" stroke-linejoin="round"/>'
        f'<ellipse cx="78" cy="60" rx="12" ry="22" fill="#ffffff" opacity="0.45" transform="rotate(-20 78 60)"/>'
    )
    return svg(200, 235, shadowed(body))


def gift(color):
    bg, _ = PALETTE[color]
    ribbon = "#ffd23f" if color != "yellow" else "#e5262f"
    body = (
        f'<rect x="25" y="80" width="150" height="110" rx="8" fill="{bg}" stroke="#141414" stroke-width="6"/>'
        f'<rect x="15" y="55" width="170" height="40" rx="8" fill="{bg}" stroke="#141414" stroke-width="6"/>'
        f'<rect x="88" y="55" width="24" height="135" fill="{ribbon}" stroke="#141414" stroke-width="4"/>'
        f'<path d="M100,55 C70,10 40,40 70,55 Z M100,55 C130,10 160,40 130,55 Z" fill="{ribbon}" stroke="#141414" stroke-width="5" stroke-linejoin="round"/>'
    )
    return svg(200, 200, shadowed(body))


def cake(color):
    bg, _ = PALETTE[color]
    body = (
        f'<rect x="30" y="110" width="140" height="70" rx="10" fill="{bg}" stroke="#141414" stroke-width="6"/>'
        f'<path d="M30,125 Q47,145 65,125 Q82,145 100,125 Q117,145 135,125 Q152,145 170,125 L170,118 L30,118 Z" fill="#ffffff" stroke="#141414" stroke-width="4"/>'
        + "".join(
            f'<rect x="{x - 5}" y="70" width="10" height="42" fill="#7dd3fc" stroke="#141414" stroke-width="3"/>'
            f'<path d="M{x},50 Q{x + 9},62 {x},70 Q{x - 9},62 {x},50Z" fill="#ff9f1c"/>'
            for x in (70, 100, 130)
        )
    )
    return svg(200, 190, shadowed(body))


def party_hat(color):
    bg, _ = PALETTE[color]
    body = (
        f'<polygon points="100,20 160,180 40,180" fill="{bg}" stroke="#141414" stroke-width="6" stroke-linejoin="round"/>'
        f'<path d="M70,100 L130,100 M57,140 L143,140" stroke="#ffffff" stroke-width="10"/>'
        f'<circle cx="100" cy="20" r="16" fill="#ffd23f" stroke="#141414" stroke-width="5"/>'
    )
    return svg(200, 190, shadowed(body))


def crescent(color):
    bg, _ = PALETTE[color]
    body = (
        f'<path d="M110,15 A85,85 0 1 0 175,150 A68,68 0 1 1 110,15 Z" fill="{bg}" stroke="#141414" stroke-width="6"/>'
        f'<polygon points="{ms.star_points(140, 70, 26)}" fill="{bg}" stroke="#141414" stroke-width="5" stroke-linejoin="round"/>'
    )
    return svg(190, 200, shadowed(body))


def lantern(color):
    bg, _ = PALETTE[color]
    body = (
        '<path d="M100,5 L100,25" stroke="#141414" stroke-width="5"/><circle cx="100" cy="10" r="8" fill="none" stroke="#141414" stroke-width="5"/>'
        f'<polygon points="70,40 130,40 115,25 85,25" fill="#d4a017" stroke="#141414" stroke-width="5" stroke-linejoin="round"/>'
        f'<path d="M60,40 L140,40 L150,150 L50,150 Z" fill="{bg}" stroke="#141414" stroke-width="6" stroke-linejoin="round"/>'
        '<path d="M100,60 Q115,95 100,130 Q85,95 100,60Z" fill="#ffe066" opacity="0.95"/>'
        '<path d="M75,40 L70,150 M125,40 L130,150" stroke="#141414" stroke-width="4" opacity="0.6"/>'
        f'<polygon points="50,150 150,150 130,175 70,175" fill="#d4a017" stroke="#141414" stroke-width="5" stroke-linejoin="round"/>'
    )
    return svg(200, 180, shadowed(body))


def octastar(color):
    bg, fg = PALETTE[color]
    sq = lambda rot: f'<rect x="40" y="40" width="120" height="120" fill="{bg}" stroke="#141414" stroke-width="6" transform="rotate({rot} 100 100)"/>'
    body = sq(0) + sq(45) + f'<rect x="40" y="40" width="120" height="120" fill="{bg}" transform="rotate(0 100 100)"/><circle cx="100" cy="100" r="30" fill="none" stroke="{fg}" stroke-width="6"/>'
    return svg(200, 200, shadowed(body))


def trophy(color):
    metal = {"gold": "#f5c542", "silver": "#c0c7d1", "bronze": "#cd7f32"}[color]
    body = (
        f'<path d="M55,30 L145,30 L140,95 Q100,135 60,95 Z" fill="{metal}" stroke="#141414" stroke-width="6" stroke-linejoin="round"/>'
        f'<path d="M55,40 Q15,40 25,75 Q35,100 62,100" stroke="#141414" stroke-width="6" fill="none"/>'
        f'<path d="M145,40 Q185,40 175,75 Q165,100 138,100" stroke="#141414" stroke-width="6" fill="none"/>'
        f'<rect x="90" y="118" width="20" height="30" fill="{metal}" stroke="#141414" stroke-width="5"/>'
        f'<rect x="60" y="148" width="80" height="26" rx="4" fill="{metal}" stroke="#141414" stroke-width="6"/>'
        f'<polygon points="{ms.star_points(100, 65, 20)}" fill="#ffffff" opacity="0.8"/>'
    )
    return svg(200, 180, shadowed(body))


def medal(place):
    metal = ["#f5c542", "#c0c7d1", "#cd7f32"][place - 1]
    d, tw, asc, _ = text_path(str(place), 62, EN_FONTS["fredoka"])
    body = (
        '<polygon points="60,0 95,0 120,80 85,80" fill="#1e88e5" stroke="#141414" stroke-width="5"/>'
        '<polygon points="140,0 105,0 80,80 115,80" fill="#e5262f" stroke="#141414" stroke-width="5"/>'
        f'<circle cx="100" cy="125" r="58" fill="{metal}" stroke="#141414" stroke-width="7"/>'
        f'<circle cx="100" cy="125" r="44" fill="none" stroke="#ffffff" stroke-width="4" opacity="0.7"/>'
        f'<path d="{d}" transform="translate({100 - tw / 2:.1f} {125 + asc * 0.38:.1f})" fill="#141414"/>'
    )
    return svg(200, 190, shadowed(body))


def crown(color):
    metal = {"gold": "#f5c542", "silver": "#c0c7d1", "pink": "#ff8fc7", "purple": "#a855f7"}[color]
    body = (
        f'<polygon points="25,150 175,150 185,50 140,95 100,30 60,95 15,50" fill="{metal}" stroke="#141414" stroke-width="7" stroke-linejoin="round"/>'
        f'<rect x="25" y="150" width="150" height="26" rx="4" fill="{metal}" stroke="#141414" stroke-width="6"/>'
        + "".join(f'<circle cx="{x}" cy="{y}" r="11" fill="{c}" stroke="#141414" stroke-width="4"/>' for x, y, c in ((15, 50, "#e5262f"), (100, 30, "#1e88e5"), (185, 50, "#22b35e")))
    )
    return svg(200, 185, shadowed(body))


def stars_row(n, color):
    fill = {"gold": "#ffc300", "red": "#e5262f", "white": "#ffffff"}[color]
    body = "".join(
        f'<polygon points="{ms.star_points(40 + i * 80, 40, 36)}" fill="{fill if i < n else "#3a3a3a"}" stroke="#141414" stroke-width="5" stroke-linejoin="round"/>'
        for i in range(5)
    )
    return svg(400, 80, shadowed(body))


def thumb(up, color):
    bg, fg = PALETTE[color]
    hand = (
        '<path d="M70,95 L95,40 Q102,25 115,32 Q125,40 120,60 L114,85 L160,85 Q178,88 174,106 L162,160 Q158,172 145,172 L70,172 Z" '
        f'fill="{fg}" stroke="#141414" stroke-width="6" stroke-linejoin="round"/>'
        '<rect x="35" y="92" width="35" height="85" rx="6" fill="#141414"/>'
    )
    flip = "" if up else ' transform="rotate(180 105 110)"'
    body = f'<circle cx="105" cy="105" r="100" fill="{bg}" stroke="#ffffff" stroke-width="7"/><g{flip}>{hand}</g>'
    return svg(210, 210, shadowed(body))


def check(ok, style):
    color = "#22b35e" if ok else "#e5262f"
    mark = '<path d="M55,105 L88,138 L150,68" stroke="#ffffff" stroke-width="20" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' if ok else '<path d="M65,65 L135,135 M135,65 L65,135" stroke="#ffffff" stroke-width="20" stroke-linecap="round"/>'
    shape = f'<circle cx="100" cy="100" r="90" fill="{color}" stroke="#ffffff" stroke-width="7"/>' if style == "circle" else f'<rect x="12" y="12" width="176" height="176" rx="36" fill="{color}" stroke="#ffffff" stroke-width="7"/>'
    return svg(200, 200, shadowed(shape + mark))


def like_counter(text, color):
    bg, fg = PALETTE[color]
    d, tw, asc, desc = text_path(text, 64, EN_FONTS["fredoka"])
    h = 100
    w = tw + 140
    heart = ms.heart_path(55, 52, 26)
    body = (
        f'<rect x="0" y="0" width="{w:.1f}" height="{h}" rx="50" fill="{bg}" stroke="#ffffff" stroke-width="7"/>'
        f'<path d="{heart}" fill="{fg}"/>'
        f'<path d="{d}" transform="translate(105 {50 + asc * 0.38:.1f})" fill="{fg}"/>'
    )
    return svg(w, h, shadowed(body))


def word_bubble(text, color, flip, spec):
    bg, fg = PALETTE[color]
    d, tw, asc, desc = text_path(text, 70, spec)
    w = max(tw + 90, 180)
    h = 130
    tail = f"{w * 0.25:.1f},{h - 4} {w * 0.12:.1f},{h + 45} {w * 0.42:.1f},{h - 4}"
    if flip:
        tail = f"{w * 0.75:.1f},{h - 4} {w * 0.88:.1f},{h + 45} {w * 0.58:.1f},{h - 4}"
    body = (
        f'<polygon points="{tail}" fill="{bg}" stroke="#141414" stroke-width="6" stroke-linejoin="round"/>'
        f'<rect x="0" y="0" width="{w:.1f}" height="{h}" rx="55" fill="{bg}" stroke="#141414" stroke-width="6"/>'
        f'<polygon points="{tail}" fill="{bg}" transform="translate(0 -8)"/>'
        f'<path d="{d}" transform="translate({(w - tw) / 2:.1f} {h / 2 + asc * 0.36:.1f})" fill="{fg}"/>'
    )
    return svg(w, h + 45, shadowed(body))


def main():
    index_path = os.path.join(OUT, "index.json")
    existing = json.load(open(index_path))
    keep = [e for e in existing if not e.get("extra")]
    for e in existing:
        if e.get("extra"):
            try:
                os.remove(os.path.join(OUT, f"{e['id']}.svg"))
            except FileNotFoundError:
                pass
    ids = {e["id"] for e in keep}
    entries = []

    def add(id_, name, group, tags, content):
        assert id_ not in ids, id_
        ids.add(id_)
        open(os.path.join(OUT, f"{id_}.svg"), "w").write(content)
        entries.append({"id": id_, "name": name, "tags": tags, "group": group, "generated": True, "extra": True})

    colors = ["red", "yellow", "blue", "green", "pink", "purple", "orange", "black", "white", "teal"]
    ar_specs = list(AR_FONTS.values())
    for i, (ar, en) in enumerate(AR_WORDS):
        base = f"ar3-{i:03d}"
        tags = en.split() + [ar]
        add(f"{base}-pill", ar, "arabic", tags, ms.label_pill(ar, colors[i % 10], spec=ar_specs[i % len(ar_specs)]))
        add(f"{base}-tag", ar, "arabic", tags, ms.label_tag(ar, colors[(i + 3) % 10], spec=ar_specs[(i + 4) % len(ar_specs)]))
        add(f"{base}-big", ar, "arabic", tags, ms.label_outline(ar, colors[(i + 6) % 10], spec=ar_specs[(i + 7) % len(ar_specs)]))
        if i % 2 == 0:
            add(f"{base}-ribbon", ar, "arabic", tags, ms.label_ribbon(ar, colors[(i + 1) % 10], spec=ar_specs[(i + 2) % len(ar_specs)]))
    en_specs = list(EN_FONTS.values())
    for i, word in enumerate(EN_WORDS):
        base = f"en3-{ms.slug(word) or i}-{i:03d}"
        tags = word.lower().split()
        add(f"{base}-pill", word.title(), "words", tags, ms.label_pill(word, colors[(i + 2) % 10], spec=en_specs[i % len(en_specs)]))
        add(f"{base}-big", word.title(), "words", tags, ms.label_outline(word, colors[(i + 5) % 10], spec=en_specs[(i + 2) % len(en_specs)]))
        add(f"{base}-tag", word.title(), "words", tags, ms.label_tag(word, colors[(i + 8) % 10], spec=en_specs[(i + 3) % len(en_specs)]))
    for kind in ("smile", "laugh", "love", "cool", "wink", "blush", "sad", "angry", "shock", "sleepy", "think", "silly"):
        for color in FACE_COLORS:
            add(f"face-{kind}-{color}", f"{kind.title()} face", "faces", ["face", "emotion", "smiley", kind, color], face(kind, color))
    for kind in ("sun", "partly", "cloud", "rain", "storm", "snow", "moon", "rainbow"):
        for style in ("bold", "flat", "soft"):
            add(f"weather-{kind}-{style}", f"{kind.title()} weather", "weather", ["weather", kind, style], weather(kind, style))
    for c in colors:
        add(f"balloon-{c}", "Balloon", "occasions", ["balloon", "party", "birthday", c], balloon(c))
    for c in ("red", "blue", "green", "pink", "purple", "yellow"):
        add(f"gift-{c}", "Gift", "occasions", ["gift", "present", "box", "birthday", c], gift(c))
        add(f"party-hat-{c}", "Party hat", "occasions", ["party", "hat", "birthday", c], party_hat(c))
        add(f"lantern-{c}", "Lantern", "occasions", ["lantern", "fanoos", "ramadan", "فانوس", c], lantern(c))
    for c in ("pink", "blue", "yellow"):
        add(f"cake-{c}", "Cake", "occasions", ["cake", "birthday", "candles", c], cake(c))
    for c in ("yellow", "white", "green", "teal"):
        add(f"crescent-{c}", "Crescent", "occasions", ["crescent", "moon", "ramadan", "eid", "هلال", c], crescent(c))
    for c in ("yellow", "green", "blue", "teal", "purple", "red"):
        add(f"octastar-{c}", "Eight-point star", "occasions", ["star", "islamic", "pattern", "ramadan", c], octastar(c))
    for c in ("gold", "silver", "bronze"):
        add(f"trophy-{c}", "Trophy", "occasions", ["trophy", "cup", "winner", "champion", c], trophy(c))
    for p in (1, 2, 3):
        add(f"medal-{p}", f"Medal {p}", "occasions", ["medal", "winner", "place", str(p)], medal(p))
    for c in ("gold", "silver", "pink", "purple"):
        add(f"crown-{c}", "Crown", "occasions", ["crown", "king", "queen", "winner", c], crown(c))
    for n in range(1, 6):
        for c in ("gold", "red", "white"):
            add(f"rating-{n}-{c}", f"{n} stars", "ratings", ["rating", "stars", "review", str(n), c], stars_row(n, c))
    for c in ("blue", "red", "green", "black", "purple", "orange"):
        add(f"thumb-up-{c}", "Thumbs up", "ratings", ["like", "thumbs up", "good", c], thumb(True, c))
        add(f"thumb-down-{c}", "Thumbs down", "ratings", ["dislike", "thumbs down", "bad", c], thumb(False, c))
    for ok in (True, False):
        for style in ("circle", "square"):
            add(f"{'yes' if ok else 'no'}-{style}", "Check mark" if ok else "Cross mark", "ratings", ["check", "correct", "yes"] if ok else ["cross", "wrong", "no"], check(ok, style))
    for i, text in enumerate(("+1", "99", "1K", "10K", "100K", "1M")):
        for c in ("red", "pink"):
            add(f"likes-{ms.slug(text) or 'plus1'}-{i}-{c}", f"{text} likes", "ratings", ["likes", "hearts", "counter", text, c], like_counter(text, c))
    bubble_words = [("OMG", "en"), ("LOL", "en"), ("WOW", "en"), ("HAHA", "en"), ("?!", "en"), ("YES!", "en"), ("NO!", "en"), ("HI!", "en"), ("BYE!", "en"), ("WHAT?", "en"),
                    ("واو", "ar"), ("ههه", "ar"), ("يا سلام", "ar"), ("لا!", "ar"), ("نعم!", "ar"), ("مرحبا", "ar"), ("وداعاً", "ar"), ("ماذا؟", "ar")]
    for i, (text, lang) in enumerate(bubble_words):
        spec_ = AR_FONTS["marhey"] if lang == "ar" else EN_FONTS["bangers"]
        for j, c in enumerate(("white", "yellow", "pink")):
            add(f"say-{i:02d}-{c}", text, "callouts", ["bubble", "speech", "say", text, c], word_bubble(text, c, j == 1, spec_))
    for n in range(1, 11):
        ar_num = "".join("٠١٢٣٤٥٦٧٨٩"[int(ch)] for ch in str(n))
        for c in ("blue", "orange"):
            add(f"step-{n}-{c}", f"Step {n}", "numbers", ["step", str(n), "tutorial", c], ms.label_pill(f"STEP {n}", c, spec=EN_FONTS["lilita"]))
            add(f"step-ar-{n}-{c}", f"الخطوة {ar_num}", "numbers", ["step", "خطوة", str(n), c], ms.label_pill(f"الخطوة {ar_num}", "green" if c == "blue" else "purple", spec=AR_FONTS["changa"]))

    json.dump(keep + entries, open(index_path, "w"), ensure_ascii=False, indent=1)
    print(len(entries), "extra stickers drawn;", len(keep) + len(entries), "in the pack")


if __name__ == "__main__":
    main()
