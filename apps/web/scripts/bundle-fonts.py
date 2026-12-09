# SPDX-License-Identifier: LGPL-3.0-or-later
# Copyright (C) 2026 AWS ALRAMMAHI
"""Copies fonts from unpacked @fontsource packages into public/fonts/bundled.

Usage: python3 bundle-fonts.py <folder with unpacked packages>
Each package folder holds `package/` as npm unpacks it. Regular (400) and
bold (700) weights of the Arabic and Latin subsets are kept.
"""
import json, os, re, shutil, sys

src = sys.argv[1]
out = os.path.join(os.path.dirname(__file__), "..", "public", "fonts", "bundled")
shutil.rmtree(out, ignore_errors=True)
os.makedirs(out)
css_all, families, total = [], [], 0
for pkg in sorted(os.listdir(src)):
    base = os.path.join(src, pkg, "package")
    slug = pkg.replace("fontsource-", "").rsplit("-", 1)[0]
    weights = [w for w in (400, 700) if os.path.exists(f"{base}/{w}.css")]
    if not weights:
        cands = sorted(int(f[:-4]) for f in os.listdir(base) if re.fullmatch(r"\d+\.css", f))
        weights = [min(cands, key=lambda w: abs(w - 400))]
    fam, arabic = None, False
    os.makedirs(f"{out}/{slug}", exist_ok=True)
    for w in weights:
        css = open(f"{base}/{w}.css").read()
        for block in re.findall(r"/\*[^*]*\*/\s*@font-face\s*\{[^}]*\}", css):
            sub = re.search(r"/\* \S+-(\S+?)-\d+-normal \*/", block)
            subset = sub.group(1) if sub else ""
            if subset not in ("arabic", "latin", "latin-ext"):
                continue
            arabic = arabic or subset == "arabic"
            fam = re.search(r"font-family: '([^']+)'", block).group(1)
            woff2 = re.search(r"url\(\./files/([^)]+\.woff2)\)", block).group(1)
            shutil.copy(f"{base}/files/{woff2}", f"{out}/{slug}/{woff2}")
            total += os.path.getsize(f"{out}/{slug}/{woff2}")
            block = re.sub(r"src: [^;]+;", f"src: url(/fonts/bundled/{slug}/{woff2}) format('woff2');", block)
            css_all.append(block)
    if fam is None:
        shutil.rmtree(f"{out}/{slug}")
        continue
    shutil.copy(f"{base}/LICENSE", f"{out}/{slug}/LICENSE")
    families.append({"family": fam, "slug": slug, "weights": weights, "arabic": arabic})
open(f"{out}/fonts.css", "w").write(
    "/* Fonts shipped with AOSO CUT under open font licences (OFL 1.1 or Apache 2.0, see each folder's LICENSE). */\n"
    + "\n".join(css_all) + "\n"
)
json.dump(families, open(f"{out}/fonts.json", "w"), ensure_ascii=False, indent=1)
print(len(families), "families,", round(total / 1e6, 1), "MB")
