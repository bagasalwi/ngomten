#!/usr/bin/env python3
"""
Builds the Music lyric fonts: one static Regular (400) and Bold (700) instance per family, as a
TTF for libass (apps/video-renderer/fonts) and a WOFF2 with the same glyphs for the editor preview
(apps/web/static/fonts/lyrics). Win metrics are set to the hhea metrics (see set_names). Japanese families are subset to what lyrics use: Latin, kana,
CJK punctuation, full-width forms, a few music symbols and every kanji in Windows-31J (JIS X 0208
levels 1 and 2 plus the NEC/IBM extensions, about 7,000 kanji).

Sources (SIL OFL 1.1), downloaded from the official google/fonts repository into one folder:
  NotoSansJP-VF.ttf  NotoSerifJP-VF.ttf  Oswald-VF.ttf          (variable: instantiated here)
  MPLUSRounded1c-{Regular,Bold}.ttf  ZenMaruGothic-{Regular,Bold}.ttf  Poppins-{Regular,Bold}.ttf

Needs fontTools and brotli:
  python3 -m pip install --target /tmp/ftlib fonttools brotli
  python3 -I scripts/build-lyrics-fonts.py --lib /tmp/ftlib <sources> <ttf-out> <woff2-out>
"""
import argparse
import sys


def kanji_and_kana():
    chars = set()
    for lead in range(0x81, 0xFD):
        for trail in range(0x40, 0xFD):
            try:
                chars.update(bytes([lead, trail]).decode("cp932"))
            except UnicodeDecodeError:
                pass
    return {ord(c) for c in chars}


def unicodes(japanese):
    ranges = [
        (0x20, 0x7E), (0xA0, 0x17F), (0x2000, 0x206F), (0x20AC, 0x20AC), (0x2100, 0x214F), (0x2190, 0x21FF),
        (0x2200, 0x22FF), (0x2460, 0x24FF), (0x2500, 0x25FF), (0x2600, 0x26FF), (0x2700, 0x27BF),
    ]
    if japanese:
        ranges += [(0x3000, 0x303F), (0x3040, 0x309F), (0x30A0, 0x30FF), (0x31F0, 0x31FF), (0xFF00, 0xFFEF)]
    out = {c for a, b in ranges for c in range(a, b + 1)}
    if japanese:
        out |= kanji_and_kana()
    return out


# family, source(s), japanese
FAMILIES = [
    ("Noto Sans JP", "NotoSansJP", {"vf": "NotoSansJP-VF.ttf"}, True),
    ("Noto Serif JP", "NotoSerifJP", {"vf": "NotoSerifJP-VF.ttf"}, True),
    ("M PLUS Rounded 1c", "MPLUSRounded1c", {400: "MPLUSRounded1c-Regular.ttf", 700: "MPLUSRounded1c-Bold.ttf"}, True),
    ("Zen Maru Gothic", "ZenMaruGothic", {400: "ZenMaruGothic-Regular.ttf", 700: "ZenMaruGothic-Bold.ttf"}, True),
    ("Poppins", "Poppins", {400: "Poppins-Regular.ttf", 700: "Poppins-Bold.ttf"}, False),
    ("Oswald", "Oswald", {"vf": "Oswald-VF.ttf"}, False),
]


def set_names(font, family, weight):
    style = "Bold" if weight == 700 else "Regular"
    name = font["name"]
    # Drop typographic/variation names so every renderer sees one family with Regular + Bold.
    name.names = [n for n in name.names if n.nameID not in (16, 17, 21, 22, 25) and n.nameID < 256]
    ps = family.replace(" ", "") + "-" + style
    for nid, value in ((1, family), (2, style), (3, f"{ps};mokusocial-lyrics"), (4, f"{family} {style}" if weight == 700 else family), (6, ps)):
        name.setName(value, nid, 3, 1, 0x409)
        name.removeNames(nameID=nid, platformID=1)
    os2 = font["OS/2"]
    os2.usWeightClass = weight
    os2.fsSelection = (os2.fsSelection & ~0b1100001) | (0b100000 if weight == 700 else 0b1000000)
    font["head"].macStyle = (font["head"].macStyle & ~1) | (1 if weight == 700 else 0)
    # libass sizes text so winAscent + winDescent fill the ASS font size, browsers lay lines out with
    # hhea. Where they differ (Poppins, Oswald: tall win metrics for accents), the text came out
    # small and rows spaced differently; aligning win to hhea makes a row exactly the ASS size tall
    # in both, like Inter and the Japanese fonts.
    hhea = font["hhea"]
    os2.usWinAscent, os2.usWinDescent = hhea.ascent, -hhea.descent
    for table in ("STAT", "fvar", "gvar", "avar", "HVAR", "MVAR", "cvar"):
        if table in font:
            del font[table]


def build(args):
    sys.path.insert(0, args.lib)
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    from fontTools import subset
    import os

    for family, stem, sources, japanese in FAMILIES:
        for weight in (400, 700):
            # Subset first (a variable font keeps its variations), then pin the weight: much less memory.
            font = TTFont(os.path.join(args.sources, sources.get("vf") or sources[weight]))
            options = subset.Options()
            options.hinting = False
            options.desubroutinize = True
            options.name_IDs = ["*"]
            options.name_languages = ["*"]
            options.notdef_outline = True
            options.drop_tables += ["DSIG"]
            options.layout_features = ["kern", "liga", "calt", "ccmp", "locl", "mark", "mkmk", "palt", "halt", "vert", "pwid", "fwid", "hwid"]
            sub = subset.Subsetter(options)
            sub.populate(unicodes=unicodes(japanese))
            sub.subset(font)
            if "vf" in sources:
                font = instancer.instantiateVariableFont(font, {"wght": weight}, static=True)
            set_names(font, family, weight)
            style = "Bold" if weight == 700 else "Regular"
            ttf = os.path.join(args.ttf_out, f"{stem}-{style}.ttf")
            font.flavor = None
            font.save(ttf)
            web = TTFont(ttf)
            web.flavor = "woff2"
            web.save(os.path.join(args.woff2_out, f"{stem}-{style}.woff2"))
            os2, head = web["OS/2"], web["head"]
            print(f"{family:20} {weight} upm={head.unitsPerEm} win={os2.usWinAscent}+{os2.usWinDescent} hhea={web['hhea'].ascent}/{web['hhea'].descent} glyphs={len(web.getGlyphOrder())} ttf={os.path.getsize(ttf)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--lib", default="")
    parser.add_argument("sources")
    parser.add_argument("ttf_out")
    parser.add_argument("woff2_out")
    build(parser.parse_args())
