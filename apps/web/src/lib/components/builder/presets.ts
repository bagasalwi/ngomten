import { DESIGN_PRESETS, GLASS_FORMATS, makeLayer, type LayerDoc } from "@mokusocial/template-engine";

/** Starting points in the builder: a full design to adjust instead of an empty canvas. */
export const LAYER_PRESETS: Array<{ name: string; note: string; make: () => LayerDoc }> = [
  {
    name: "Poster split",
    note: "Foto atas, judul besar di bawah",
    make: () => ({ version: 1, format: "4:5", background: "#FFFFFF", layers: [
      makeLayer("image", { name: "Foto utama", x: 40, y: 40, w: 1000, h: 740, radius: 32 }),
      makeLayer("logo", { x: 70, y: 70, w: 280, h: 64, align: "left" }),
      makeLayer("badge", { x: 40, y: 820, w: 1000, h: 44 }),
      makeLayer("text", { bind: "title", x: 40, y: 884, w: 1000, h: 300, size: 72, weight: 800, lh: 1.05, ls: -2.5, emph: "#2B50FF", autoFit: true }),
      makeLayer("line", { x: 40, y: 1222, w: 1000, h: 3, radius: 0 }),
      makeLayer("text", { bind: "source", x: 40, y: 1250, w: 520, h: 40, size: 20, weight: 600, color: "#4B5563" }),
      makeLayer("footer", { x: 560, y: 1250, w: 480, h: 40, size: 20 }),
    ] }),
  },
  {
    name: "Kartu bawah",
    note: "Foto penuh, kartu putih di bawah",
    make: () => ({ version: 1, format: "4:5", background: "#000000", layers: [
      makeLayer("image", { name: "Foto utama", x: 0, y: 0, w: 1080, h: 1350 }),
      makeLayer("logo", { x: 390, y: 60, w: 300, h: 72 }),
      makeLayer("rect", { name: "Kartu", x: 32, y: 880, w: 1016, h: 430, fill: "#FFFFFF", radius: 44 }),
      makeLayer("badge", { x: 68, y: 920, w: 900, h: 40 }),
      makeLayer("text", { bind: "title", x: 68, y: 980, w: 944, h: 230, size: 62, weight: 400, lh: 1.12, ls: -2, autoFit: true }),
      makeLayer("text", { bind: "source", x: 68, y: 1240, w: 480, h: 36, size: 18 }),
      makeLayer("footer", { x: 560, y: 1238, w: 452, h: 40, size: 18 }),
    ] }),
  },
  {
    name: "Kutipan",
    note: "Kutipan besar dengan foto bulat",
    make: () => ({ version: 1, format: "1:1", background: "#F1FF32", layers: [
      makeLayer("text", { name: "Tanda kutip", text: "“", x: 60, y: 20, w: 220, h: 240, size: 260, font: "georgia", lh: 1 }),
      makeLayer("text", { bind: "title", x: 80, y: 240, w: 920, h: 470, size: 74, font: "georgia", lh: 1.08, ls: -1.5, valign: "center", autoFit: true }),
      makeLayer("image", { name: "Foto bulat", x: 80, y: 790, w: 180, h: 180, radius: 999, strokeW: 6 }),
      makeLayer("text", { bind: "source", x: 290, y: 830, w: 460, h: 100, size: 26, valign: "center" }),
      makeLayer("logo", { x: 760, y: 870, w: 260, h: 64, align: "right" }),
    ] }),
  },
  {
    name: "Carousel editorial",
    note: "3 halaman: cover, isi, penutup",
    make: () => ({ version: 1, format: "4:5", background: "#111111", name: "Cover", layers: [
      makeLayer("image", { name: "Foto utama", x: 0, y: 0, w: 1080, h: 1350 }),
      makeLayer("rect", { name: "Gradasi", x: 0, y: 700, w: 1080, h: 650, fill: "#000000", opacity: .55 }),
      makeLayer("logo", { x: 60, y: 60, w: 280, h: 64, align: "left" }),
      makeLayer("badge", { x: 60, y: 900, w: 960, h: 44 }),
      makeLayer("text", { bind: "title", x: 60, y: 964, w: 960, h: 290, size: 76, weight: 800, lh: 1.04, ls: -2.5, color: "#FFFFFF", emph: "#F1FF32", autoFit: true }),
      makeLayer("text", { bind: "source", x: 60, y: 1276, w: 600, h: 34, size: 18, color: "#D1D5DB" }),
    ], pages: [
      { id: "isi", name: "Isi", background: "#FFFFFF", layers: [
        makeLayer("image", { name: "Foto", x: 60, y: 60, w: 960, h: 620, radius: 28 }),
        makeLayer("text", { bind: "title", x: 60, y: 720, w: 960, h: 170, size: 54, weight: 800, lh: 1.08, ls: -1.5, autoFit: true }),
        makeLayer("text", { bind: "subtitle", x: 60, y: 900, w: 960, h: 330, size: 32, weight: 400, lh: 1.35, color: "#374151", autoFit: true }),
        makeLayer("footer", { x: 480, y: 1270, w: 540, h: 36, size: 18 }),
      ] },
      { id: "penutup", name: "Penutup", background: "#F1FF32", layers: [
        makeLayer("text", { name: "Ajakan", text: "Ikuti untuk **kabar kultur** setiap hari", x: 80, y: 420, w: 920, h: 360, size: 84, weight: 800, lh: 1.05, ls: -2.5, align: "center", valign: "center" }),
        makeLayer("logo", { x: 340, y: 860, w: 400, h: 90 }),
        makeLayer("footer", { x: 140, y: 1220, w: 800, h: 40, size: 22, align: "center" }),
      ] },
    ] }),
  },
  {
    name: "Reels kartu",
    note: "9:16 · video di tengah, kartu judul di bawah",
    make: () => ({ version: 1, format: "9:16", background: "#000000", layers: [
      makeLayer("logo", { x: 390, y: 110, w: 300, h: 76 }),
      makeLayer("video", { x: 0, y: 300, w: 1080, h: 1080 }),
      makeLayer("rect", { name: "Kartu", x: 40, y: 1240, w: 1000, h: 420, fill: "#FFFFFF", radius: 44 }),
      makeLayer("badge", { x: 76, y: 1280, w: 900, h: 42 }),
      makeLayer("text", { bind: "title", x: 76, y: 1340, w: 928, h: 230, size: 62, weight: 400, lh: 1.12, ls: -2, autoFit: true }),
      makeLayer("text", { bind: "source", x: 76, y: 1600, w: 460, h: 34, size: 18 }),
      makeLayer("footer", { x: 540, y: 1598, w: 464, h: 38, size: 18 }),
    ] }),
  },
  // Kaca (frosted glass) and Kreatif (comic, card, tape, chat, scrapbook): each for Reels (9:16) and for a post (4:5).
  ...DESIGN_PRESETS.flatMap((preset) => GLASS_FORMATS.map(({ format, label }) => ({ name: `${preset.name} (${label})`, note: preset.note, make: () => preset.make(format) }))),
  {
    name: "Kosong",
    note: "Kanvas putih 4:5",
    make: () => ({ version: 1, format: "4:5", background: "#FFFFFF", layers: [] }),
  },
];
