"""Builds the Ngomten logo files in docs/brand/ (SVG; PNGs with rsvg-convert, see the end).

The mark is three fanned cards (a carousel) with a geometric n on the front card. The wordmark is
Mokusocial's wordmark font, Newsreader Italic Semibold with tight tracking, turned into paths so the
logo renders the same everywhere without the font installed.

Needs: pip install fonttools brotli uharfbuzz   (and rsvg-convert for the PNGs)
Run from the repository root:  python3 scripts/brand/ngomten-logo.py
"""
import io
import math
import os
import subprocess

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

OUT = "docs/brand"
NEWSREADER = "apps/web/static/fonts/google/s/newsreader/v26/cY9CfjOCX1hbuyalUrK439vCjohC.woff2"
INTER = "apps/video-renderer/fonts/Inter-Regular.ttf"

INK, CREAM, YELLOW, ORANGE = "#1A1A1A", "#FFF6E5", "#FFC53D", "#FF7A45"


class Face:
    """A font (a variable one pinned to `axes`) that turns text into an SVG path."""

    def __init__(self, path, axes=None, track=0.0):
        font = TTFont(path)
        if axes:
            font = instantiateVariableFont(font, axes)
        font.flavor = None
        buf = io.BytesIO()
        font.save(buf)
        self.data = buf.getvalue()
        self.font = TTFont(io.BytesIO(self.data))
        self.glyphs = self.font.getGlyphSet()
        self.order = self.font.getGlyphOrder()
        self.upm = self.font["head"].unitsPerEm
        self.x_height = self.font["OS/2"].sxHeight
        self.track = track

    def path(self, text, size):
        """Path data for `text` at font size `size`, baseline at y=0; returns (d, bounds)."""
        scale = size / self.upm
        hb_font = hb.Font(hb.Face(self.data))
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(hb_font, buf, {"kern": True, "liga": True})
        pen = SVGPathPen(self.glyphs, lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
        bounds = BoundsPen(self.glyphs)
        x = 0
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
            glyph = self.glyphs[self.order[info.codepoint]]
            t = (scale, 0, 0, -scale, (x + pos.x_offset) * scale, 0)
            glyph.draw(TransformPen(pen, t))
            glyph.draw(TransformPen(bounds, t))
            x += pos.x_advance + self.track * self.upm
        return pen.getCommands(), bounds.bounds


# The mark, in a 64-unit box centred on (32, 34): back and middle cards fanned left, front card
# tilted right with the n.
CARDS = [(6, -18, (26, 34)), (10, -8, (30, 34)), (16, 6, (36, 34))]
N = "M26,49V29Q26,21 34,21H38Q46,21 46,29V49H40V30Q40,27 37,27H35Q32,27 32,30V49Z"


def mark(front, letter):
    back, mid, top = CARDS
    return (
        f'<rect x="{back[0]}" y="7" width="40" height="54" rx="6" fill="{YELLOW}" transform="rotate({back[1]} {back[2][0]} {back[2][1]})"/>'
        f'<rect x="{mid[0]}" y="7" width="40" height="54" rx="6" fill="{ORANGE}" transform="rotate({mid[1]} {mid[2][0]} {mid[2][1]})"/>'
        f'<g transform="rotate({top[1]} {top[2][0]} {top[2][1]})"><rect x="{top[0]}" y="7" width="40" height="54" rx="6" fill="{front}"/>'
        f'<path d="{N}" fill="{letter}"/></g>'
    )


def mark_box(pad=2):
    pts = []
    for x0, angle, (cx, cy) in CARDS:
        s, c = math.sin(math.radians(angle)), math.cos(math.radians(angle))
        for x, y in [(x0, 7), (x0 + 40, 7), (x0, 61), (x0 + 40, 61)]:
            dx, dy = x - cx, y - cy
            pts.append((cx + dx * c - dy * s, cy + dx * s + dy * c))
    x0, y0 = min(p[0] for p in pts), min(p[1] for p in pts)
    x1, y1 = max(p[0] for p in pts), max(p[1] for p in pts)
    return (x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad)


def f1(v):
    return f"{v:.1f}"


def svg(box, body, label="Ngomten", size=""):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(f1(v) for v in box)}"{size} '
        f'role="img" aria-label="{label}">{body}</svg>\n'
    )


def main():
    os.makedirs(OUT, exist_ok=True)
    serif = Face(NEWSREADER, {"wght": 600, "opsz": 24}, track=-0.025)
    sans = Face(INTER)
    light, dark = dict(front=INK, letter=CREAM), dict(front=CREAM, letter=INK)

    # Lockup: the wordmark's x-height equals the n on the card and sits on the n's baseline.
    mbox = mark_box()
    word, (wx0, wy0, wx1, wy1) = serif.path("ngomten", 30 * serif.upm / serif.x_height)
    base, gap = 49, 16
    wx = mbox[0] + mbox[2] - 2 + gap - wx0
    top = min(mbox[1], base + wy0) - 2
    bottom = max(mbox[1] + mbox[3], base + wy1) + 2
    lbox = (mbox[0], top, wx + wx1 + 2 - mbox[0], bottom - top)

    def lockup(colors, text):
        return mark(**colors) + f'<path transform="translate({f1(wx)} {base})" fill="{text}" d="{word}"/>'

    def icon(side=100, radius=22, share=0.62):
        s = share * side / max(mbox[2], mbox[3])
        cx, cy = mbox[0] + mbox[2] / 2, mbox[1] + mbox[3] / 2
        return (
            f'<rect width="{side}" height="{side}" rx="{radius}" fill="{INK}"/>'
            f'<g transform="translate({side / 2} {side / 2}) scale({s:.4f}) translate({-cx:.2f} {-cy:.2f})">{mark(**dark)}</g>'
        )

    # Social preview (GitHub, link cards): 1280 x 640.
    W, H = 1280, 640
    lw = 760
    ls = lw / lbox[2]
    lx, ly = (W - lw) / 2, 150
    line1, b1 = sans.path("Studio konten media sosial yang di-host sendiri", 34)
    line2, b2 = sans.path("Open source · AGPL-3.0 · github.com/bagasalwi/ngomten", 26)
    social = (
        f'<rect width="{W}" height="{H}" fill="{CREAM}"/>'
        f'<g transform="translate({f1(lx)} {f1(ly)}) scale({ls:.4f}) translate({f1(-lbox[0])} {f1(-lbox[1])})">{lockup(light, INK)}</g>'
        f'<path transform="translate({f1((W - (b1[2] - b1[0])) / 2 - b1[0])} 452)" fill="#4A4038" d="{line1}"/>'
        f'<path transform="translate({f1((W - (b2[2] - b2[0])) / 2 - b2[0])} 520)" fill="#8A6D3B" d="{line2}"/>'
    )

    files = {
        "ngomten-mark.svg": svg(mbox, mark(**light)),
        "ngomten-mark-dark.svg": svg(mbox, mark(**dark)),
        "ngomten-logo.svg": svg(lbox, lockup(light, INK)),
        "ngomten-logo-dark.svg": svg(lbox, lockup(dark, CREAM)),
        "ngomten-icon.svg": svg((0, 0, 100, 100), icon()),
        "ngomten-social.svg": svg((0, 0, W, H), social, size=f' width="{W}" height="{H}"'),
    }
    for name, content in files.items():
        with open(f"{OUT}/{name}", "w") as fh:
            fh.write(content)

    pngs = [
        ("ngomten-icon.svg", "ngomten-icon-512.png", 512),
        ("ngomten-icon.svg", "ngomten-icon-180.png", 180),
        ("ngomten-icon.svg", "favicon-32.png", 32),
        ("ngomten-social.svg", "ngomten-social.png", 1280),
    ]
    for src, dst, width in pngs:
        subprocess.run(["rsvg-convert", "-w", str(width), f"{OUT}/{src}", "-o", f"{OUT}/{dst}"], check=True)
    print("wrote", ", ".join(list(files) + [p[1] for p in pngs]), "to", OUT)


if __name__ == "__main__":
    main()
