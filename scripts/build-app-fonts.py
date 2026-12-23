#!/usr/bin/env python3
"""
Builds the small fonts the app's pages and previews download (apps/web/static/fonts/app/) from the
whole ones beside them. Nothing is redrawn: the same outlines and widths with fewer letters, and only
the weights and sizes that are used.

  inter-latin-v1.woff2             Inter for the reels previews: Latin, both axes. The renderer keeps
                                   the whole InterVariable.woff2; a preview loads that only for a
                                   letter outside this file (brandFontFace in template-engine).
  newsreader-400-v1.woff2          the headings in the serif (greeting, login): 36 to 72 px
  newsreader-600-italic-v1.woff2   their bold italic
  wordmark-v1.woff2                "ngomten" in the logo, every size
  serif.css                        the rules for the last three; other scripts stay with Google's files

The files are cached for a month: raise the version when one changes, here, in serif.css and in
BRAND_FONT_LATIN_URL (packages/template-engine/src/brand.ts). Then run tests/app_fonts.test.ts and
tests/app_fonts_browser.test.ts.

Needs fontTools and brotli:
  python3 -m pip install --target /tmp/ftlib fonttools brotli
  python3 -I scripts/build-app-fonts.py --lib /tmp/ftlib
"""
import argparse
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
FONTS = os.path.join(ROOT, "apps/web/static/fonts")
GOOGLE = os.path.join(FONTS, "google")
OUT = os.path.join(FONTS, "app")
VERSION = "v1"

# Google's "latin" cut, as in landing.css and app.css.
GOOGLE_LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"
# BRAND_FONT_LATIN in packages/template-engine/src/brand.ts.
PREVIEW_LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+2000-206F, U+20AC, U+2122, U+2190-2193, U+2212"
# What browsers switch on by themselves, plus the figures the designs ask for (tabular-nums).
FEATURES = ["calt", "ccmp", "clig", "kern", "liga", "locl", "mark", "mkmk", "rclt", "rlig", "rvrn", "case", "dnom", "frac", "numr", "pnum", "tnum"]


def code_points(ranges):
    out = set()
    for part in ranges.split(","):
        first, _, last = part.strip()[2:].partition("-")
        out.update(range(int(first, 16), int(last or first, 16) + 1))
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--lib", help="folder with fontTools and brotli")
    args = parser.parse_args()
    if args.lib:
        sys.path.insert(0, args.lib)
    from fontTools import subset
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    os.makedirs(OUT, exist_ok=True)

    def cut(source, name, characters, features, limits=None):
        font = TTFont(source)
        if limits:
            font = instancer.instantiateVariableFont(font, limits)
        options = subset.Options(layout_features=features, notdef_outline=True, recommended_glyphs=True, name_IDs=["*"])
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=characters)
        subsetter.subset(font)
        font.flavor = "woff2"
        target = os.path.join(OUT, f"{name}-{VERSION}.woff2")
        font.save(target)
        print(f"{os.path.getsize(target) / 1024:6.1f} KB  {os.path.basename(target)}  ({len(font.getGlyphOrder())} glyphs)")

    landing = open(os.path.join(GOOGLE, "landing.css"), encoding="utf8").read()
    faces = [{"subset": name, "css": css, **{key: re.search(rf"{key}: ([^;]+);", css).group(1) for key in ("font-style", "font-weight")}, "file": re.search(r"url\(/fonts/google/([^)]+)\)", css).group(1)}
             for name, css in re.findall(r"/\* ([\w-]+) \*/\n(@font-face \{.*?\n\})", landing, re.S)]
    source = {(face["font-style"], face["font-weight"]): os.path.join(GOOGLE, face["file"]) for face in faces if face["subset"] == "latin"}

    cut(os.path.join(FONTS, "InterVariable.woff2"), "inter-latin", code_points(PREVIEW_LATIN), FEATURES)
    cut(source[("normal", "400")], "newsreader-400", code_points(GOOGLE_LATIN), ["*"], {"wght": 400, "opsz": (36, 72)})
    cut(source[("italic", "600")], "newsreader-600-italic", code_points(GOOGLE_LATIN), ["*"], {"wght": 600, "opsz": (36, 72)})
    cut(source[("italic", "600")], "wordmark", {ord(letter) for letter in "ngomten"}, ["*"], {"wght": 600})

    small = {("normal", "400"): "newsreader-400", ("italic", "600"): "newsreader-600-italic"}
    rules = ["/* Newsreader for the app: the headings in the serif and the logo's name. Written by scripts/build-app-fonts.py. */"]
    for face in faces:
        name = small.get((face["font-style"], face["font-weight"]))
        if name:
            css = face["css"].replace(f"/fonts/google/{face['file']}", f"/fonts/app/{name}-{VERSION}.woff2") if face["subset"] == "latin" else face["css"]
            rules.append(f"/* {face['subset']} */\n{css}")
    rules.append(f"""/* "ngomten" beside the mark: seven letters, so no page downloads the serif for its logo. */
@font-face {{
  font-family: 'Ngomten Wordmark';
  font-style: italic;
  font-weight: 600;
  font-display: swap;
  src: url(/fonts/app/wordmark-{VERSION}.woff2) format('woff2');
}}""")
    with open(os.path.join(OUT, "serif.css"), "w", encoding="utf8") as css:
        css.write("\n".join(rules) + "\n")


if __name__ == "__main__":
    main()
