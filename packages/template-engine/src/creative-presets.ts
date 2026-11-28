/**
 * "Kreatif": ready designs that are not glass (comic paper, a trading card, a home-video tape, a
 * chat, a scrapbook). Like the Kaca designs they are ordinary template-builder documents, one for
 * Reels (9:16, with a video layer) and one for a post (4:5). Texts stay between 210 px from the top
 * and 440 px from the bottom of a reel; decoration may run to the edge.
 * A layer turns around its own centre, so layers that must turn together share one centre; the
 * video of a reel cannot turn, so the reel versions keep photo frames straight.
 */
import { makeLayer, type Layer, type LayerDoc } from "./layers";
import { part, type GlassPreset } from "./glass-presets";
import { applyTone, type DesignToneSet } from "./design-tones";

type Format = "9:16" | "4:5";
type Spec = [Parameters<typeof makeLayer>[0], Partial<Layer>];
const frame = (format: Format) => (format === "9:16" ? { h: 1920, top: 210, bottom: 1480, reel: true } : { h: 1350, top: 64, bottom: 1286, reel: false });
const INK = "#111111", YELLOW = "#FFE02E", WHITE = "#FFFFFF";
const build = (format: Format, background: string, layers: Spec[]): LayerDoc =>
  ({ version: 1, format, background, layers: layers.map(([type, over], index) => makeLayer(type, over, `c${index + 1}`)) });
const media = (reel: boolean, over: Partial<Layer>): Spec => (reel ? ["video", { name: "Video", ...over }] : ["image", { name: "Foto utama", ...over }]);
const extra = (n: number) => `extra${n}` as Layer["bind"];

/** 9. Komik: comic paper, a thick-lined panel, a red burst and the title in a speech bubble. */
function komik(format: Format): LayerDoc {
  const f = frame(format);
  const panel = f.reel ? { x: 60, y: 290, w: 960, h: 740 } : { x: 60, y: 110, w: 960, h: 600 };
  const turn = f.reel ? 0 : -1.4;
  const bubbleH = f.reel ? 340 : 320, bubbleY = f.bottom - 96 - bubbleH;
  const burst = f.reel ? { x: 742, y: 214, w: 310, h: 310 } : { x: 772, y: 64, w: 280, h: 280 };
  return build(format, "#FFF6DC", [
    ["rect", { name: "Titik komik", x: 0, y: 0, w: 1080, h: f.h, fill: "transparent", pattern: "halftone", radius: 0, opacity: .55 }],
    ["rect", { name: "Pita kuning", x: -80, y: panel.y + 330, w: 1240, h: f.reel ? 520 : 420, fill: YELLOW, stroke: INK, strokeW: 10, radius: 0, rot: -5 }],
    ...part("Panel", [
      ["rect", { name: "Bayangan panel", x: panel.x + 18, y: panel.y + 18, w: panel.w, h: panel.h, fill: INK, radius: 0, rot: turn }],
      media(f.reel, { ...panel, radius: 0, stroke: INK, strokeW: 12, rot: turn }),
      ...(f.reel ? [["rect", { name: "Garis panel", ...panel, fill: "transparent", stroke: INK, strokeW: 12, radius: 0 }] as Spec] : []),
      // The category as yellow caption boxes, one per label, as wide as each label needs.
      ["badge", { x: panel.x + 34, y: panel.y + 34, w: 640, h: 70, font: "bangers", size: 44, weight: 400, fill: YELLOW, color: INK, radius: 0, padX: 26, gap: 14, upper: true }],
    ]),
    ...part("Ledakan", [
      ["rect", { name: "Ledakan", ...burst, shape: "burst", fill: "#E8312B", stroke: INK, hard: 10, radius: 0, rot: 9 }],
      ["text", { bind: extra(1), name: "Teks ledakan", text: "Tahukah kamu?", ...burst, font: "bangers", size: f.reel ? 58 : 52, weight: 400, lh: .95, color: WHITE, align: "center", valign: "center", pad: 46, upper: true, rot: 9, autoFit: true }],
    ]),
    ...part("Balon", [
      ["rect", { name: "Balon kata", x: 70, y: bubbleY, w: 940, h: bubbleH, shape: "bubble", fill: WHITE, stroke: INK, strokeW: 10, hard: 14, radius: 70 }],
      ["text", { bind: "title", x: 122, y: bubbleY + 38, w: 836, h: bubbleH - 76, font: "bangers", size: f.reel ? 80 : 68, weight: 400, lh: 1.04, ls: 1, color: INK, emph: INK, mark: YELLOW, upper: true, valign: "center", autoFit: true }],
    ]),
    ...part("Kaki", [
      ["logo", { x: 70, y: f.bottom - 54, w: 220, h: 50, variant: "mokultur", align: "left" }],
      ["text", { bind: "source", x: 420, y: f.bottom - 48, w: 590, h: 40, size: 30, weight: 700, color: INK, align: "right", valign: "center" }],
    ]),
  ]);
}

/** 10. Kartu: a trading card with a foil edge: name, type, a window for the picture, three data rows and one fact. */
function kartu(format: Format): LayerDoc {
  const f = frame(format);
  const card = f.reel ? { x: 110, y: 250, w: 860, h: 1210 } : { x: 180, y: 70, w: 720, h: 1210 };
  const x = card.x + 52, w = card.w - 104, top = card.y + 46;
  const art = f.reel ? 520 : 470, rowH = f.reel ? 62 : 56, rowGap = 12;
  const rowsY = top + 82 + art + 22, factY = rowsY + 3 * rowH + 2 * rowGap + 22, baseY = card.y + card.h - 78;
  const ink = "#1B1630";
  const row = (i: number, label: string): Spec[] => {
    const y = rowsY + i * (rowH + rowGap);
    return [
      ["rect", { name: `Baris data ${i + 1}`, x, y, w, h: rowH, fill: "#E9E1CC", radius: 16 }],
      ["text", { bind: extra(i * 2 + 1), name: `Label ${i + 1}`, text: label, x: x + 22, y, w: 180, h: rowH, size: 26, weight: 800, color: "#6A4BD6", valign: "center" }],
      ["text", { bind: extra(i * 2 + 2), name: `Isi ${i + 1}`, text: "Isi singkat", x: x + 210, y, w: w - 232, h: rowH, size: 26, weight: 500, color: ink, valign: "center", autoFit: true }],
    ];
  };
  return build(format, "#17112F", [
    ...part("Kartu", [
      ["rect", { name: "Tepi foil", ...card, pattern: "foil", radius: 56, shadow: 70 }],
      ["rect", { name: "Kartu", x: card.x + 20, y: card.y + 20, w: card.w - 40, h: card.h - 40, fill: "#F6F1E4", radius: 40 }],
      ["text", { bind: "title", name: "Nama", x, y: top, w: w - 210, h: 66, font: "archivo", size: 52, weight: 800, lh: 1, ls: -1, color: ink, emph: ink, valign: "center", autoFit: true }],
      ["badge", { x: x + w - 200, y: top + 4, w: 200, h: 58, size: 26, weight: 700, fill: ink, color: "#FFE86A", radius: 29, padX: 24, gap: 8, align: "right" }],
      ["rect", { name: "Bingkai gambar", x: x - 8, y: top + 82 - 8, w: w + 16, h: art + 16, fill: ink, radius: 30 }],
      media(f.reel, { x, y: top + 82, w, h: art, radius: 22 }),
      ...row(0, "Debut"), ...row(1, "Kreator"), ...row(2, "Asal"),
      ["text", { bind: "subtitle", name: "Fakta", x, y: factY, w, h: baseY - factY - 16, size: f.reel ? 32 : 28, weight: 600, lh: 1.22, ls: -.4, color: ink, autoFit: true }],
      ["logo", { x, y: baseY, w: 190, h: 40, variant: "mokultur", align: "left" }],
      ["text", { name: "Bintang", text: "★★★★★", x: x + w / 2 - 110, y: baseY - 2, w: 220, h: 44, size: 32, weight: 700, ls: 4, color: "#E0A400", align: "center", valign: "center" }],
      ["text", { bind: extra(7), name: "Nomor kartu", text: "No. 001", x: x + w - 200, y: baseY, w: 200, h: 40, size: 26, weight: 700, color: "#5B556F", align: "right", valign: "center" }],
    ]),
  ]);
}

/** 11. Rekaman: the photo or video as a home video: screen lines, REC and a clock, and a tape label written by hand. */
function rekaman(format: Format): LayerDoc {
  const f = frame(format);
  const labelH = 344, y = f.bottom - labelH - (f.reel ? 10 : 0);
  const osd = { font: "vt323", weight: 400, color: WHITE, pattern: "chroma" as const, lh: 1, valign: "center" as const };
  return build(format, "#000000", [
    media(f.reel, { x: 0, y: 0, w: 1080, h: f.h }),
    ["rect", { name: "Garis layar", x: 0, y: 0, w: 1080, h: f.h, fill: "transparent", pattern: "scanlines", radius: 0 }],
    ["rect", { name: "Tepi gelap", x: 0, y: 0, w: 1080, h: f.h, fill: "transparent", pattern: "vignette", radius: 0 }],
    ["rect", { name: "Gangguan pita", x: 0, y: Math.round(f.h * .57), w: 1080, h: 46, fill: "transparent", pattern: "tracking", radius: 0, opacity: .55 }],
    ...part("Tulisan layar", [
      ["ellipse", { name: "Titik REC", x: 64, y: f.top + 18, w: 34, h: 34, fill: "#FF2B3D", shadow: 18 }],
      ["text", { name: "REC", text: "REC", x: 118, y: f.top, w: 220, h: 70, size: 70, ls: 3, ...osd }],
      ["text", { bind: extra(1), name: "Waktu rekaman", text: "SP 0:12:36", x: 556, y: f.top, w: 460, h: 70, size: 70, ls: 3, align: "right", ...osd }],
      ["text", { bind: extra(2), name: "Tanggal rekaman", text: "NOV 14 2026", x: 64, y: f.top + 84, w: 560, h: 56, size: 52, ls: 2, ...osd }],
    ]),
    ...part("Label", [
      ["rect", { name: "Label kaset", x: 70, y, w: 940, h: labelH, fill: "#F4EFE2", radius: 10, shadow: 50 }],
      ["rect", { name: "Pita warna", x: 70, y, w: 940, h: 54, pattern: "bands", radius: 0 }],
      ["text", { bind: extra(3), name: "Tulisan kecil", text: "MOKULTUR HOME VIDEO", x: 110, y: y + 78, w: 640, h: 30, size: 24, weight: 700, ls: 3.4, color: "#6B6558", valign: "center" }],
      ["text", { name: "Kode kaset", text: "E-180", x: 770, y: y + 78, w: 200, h: 30, size: 24, weight: 700, ls: 3.4, color: "#6B6558", align: "right", valign: "center" }],
      ["text", { bind: "title", x: 110, y: y + 120, w: 860, h: 148, font: "permanent-marker", size: 70, weight: 400, lh: 1.06, color: "#1B2CC1", emph: "#1B2CC1", valign: "center", autoFit: true }],
      ["line", { name: "Garis label", x: 110, y: y + 276, w: 860, h: 3, radius: 0, fill: "#CFC7B3" }],
      ["text", { bind: "subtitle", x: 110, y: y + 286, w: 860, h: 44, font: "special-elite", size: 32, weight: 400, color: "#3A362D", valign: "center", autoFit: true }],
    ]),
  ]);
}

/**
 * 12. Obrolan: the story as a chat: an opening message, the title as a big message, the picture or
 * video, and a reply. Bubbles sit 14 px apart; the picture or video gets more room (28 px in a reel,
 * 24 px in a post) so it does not touch the bubbles around it.
 */
function obrolan(format: Format): LayerDoc {
  const f = frame(format);
  const head = f.top + 150;
  const s = f.reel
    ? { stamp: 396, a: [446, 100], big: [560, 190], shot: [778, 420, 800], out: [1226, 100], typing: [1340, 80], body: 44, bigSize: 54 }
    : { stamp: 250, a: [296, 90], big: [398, 170], shot: [592, 340, 620], out: [956, 90], typing: [1060, 70], body: 38, bigSize: 46 };
  const grey = CHAT_GREY;
  return build(format, "#000000", [
    ["backdrop", { x: 0, y: 0, w: 1080, h: f.h, blur: 70, dim: .62 }],
    ...part("Percakapan", [
      ["rect", { name: "Balon pembuka", x: 44, y: s.a[0], w: 560, h: s.a[1], shape: "chat-in", fill: grey, radius: 46 }],
      ["text", { bind: extra(3), name: "Pesan pembuka", text: "Eh, udah lihat belum?", x: 78, y: s.a[0], w: 492, h: s.a[1], size: s.body, weight: 500, ls: -.6, color: WHITE, valign: "center", autoFit: true }],
      ["rect", { name: "Balon judul", x: 44, y: s.big[0], w: 900, h: s.big[1], shape: "chat-in", fill: grey, radius: 46 }],
      ["text", { bind: "title", x: 78, y: s.big[0] + 16, w: 832, h: s.big[1] - 32, size: s.bigSize, weight: 700, lh: 1.12, ls: -1.4, color: WHITE, emph: "#FFE86A", valign: "center", autoFit: true }],
      ["rect", { name: "Balon balasan", x: 276, y: s.out[0], w: 760, h: s.out[1], shape: "chat-out", fill: "#0A84FF", radius: 46 }],
      ["text", { bind: extra(4), name: "Balasan", text: "Serius? Yang mana paling keren?", x: 310, y: s.out[0], w: 692, h: s.out[1], size: s.body, weight: 500, ls: -.6, color: WHITE, valign: "center", autoFit: true }],
      ["rect", { name: "Balon mengetik", x: 44, y: s.typing[0], w: 150, h: s.typing[1], shape: "chat-in", fill: grey, radius: 40 }],
      ...[0, 1, 2].map((i): Spec => ["ellipse", { name: `Titik ${i + 1}`, x: 78 + i * 32, y: s.typing[0] + s.typing[1] / 2 - 10, w: 20, h: 20, fill: "#8E8E93", opacity: 1 - i * .25 }]),
      ["text", { bind: extra(2), name: "Waktu", text: "Hari ini 09.41", x: 340, y: s.stamp, w: 400, h: 34, size: 26, weight: 600, color: "#8E8E93", align: "center", valign: "center" }],
      media(f.reel, { x: 44, y: s.shot[0], w: s.shot[2], h: s.shot[1], radius: 46 }),
    ]),
    ...part("Bilah atas", [
      ["glass", { name: "Bilah atas", x: 0, y: 0, w: 1080, h: head, radius: 0, fill: "#1C1C1E", tint: .72, blur: 30, shadow: 0 }],
      // The Mokultur logo is yellow itself, so it sits on a white circle (Latar logo in the editors changes it).
      ["ellipse", { name: "Lingkar avatar", x: 56, y: f.top + 22, w: 104, h: 104, fill: WHITE }],
      ["logo", { x: 66, y: f.top + 54, w: 84, h: 40, variant: "mokultur", align: "center" }],
      ["text", { bind: "handle", x: 186, y: f.top + 24, w: 700, h: 52, size: 40, weight: 650, ls: -.8, color: WHITE, valign: "center" }],
      ["text", { bind: extra(1), name: "Status", text: "baru saja aktif", x: 186, y: f.top + 80, w: 700, h: 38, size: 28, weight: 500, color: "#8E8E93", valign: "center" }],
      // A thin line under the bar instead of a shadow; the Kartu panel can hide it.
      ["line", { name: "Garis bawah", x: 0, y: head - 2, w: 1080, h: 2, radius: 0, fill: "#FFFFFF1F" }],
    ]),
  ]);
}

const CHAT_GREY = "#26252A", CHAT_LIGHT = "#E9E9EB";
/**
 * Obrolan's colour sets (Warna desain): the dark chat over the blurred picture, and a white chat on
 * a plain white page (no blurred picture), where the bubbles turn light grey, the texts dark, the
 * title's bold words get a yellow marker, and the top bar a light pane over a thin grey line.
 */
export const OBROLAN_TONES: DesignToneSet = {
  match: ["Balon pembuka", "Balon judul", "Bilah atas", "Lingkar avatar"],
  tones: [
    {
      id: "gelap", label: "Gelap", background: "#000000",
      layers: {
        "Latar buram": { hidden: false },
        "Balon pembuka": { fill: CHAT_GREY }, "Balon judul": { fill: CHAT_GREY }, "Balon mengetik": { fill: CHAT_GREY },
        "Pesan pembuka": { color: WHITE }, "Judul konten": { color: WHITE, emph: "#FFE86A", mark: "transparent" }, "Akun sosial": { color: WHITE },
        "Video": { fill: "#111111" }, "Foto utama": { fill: "#2A2D33" },
        "Bilah atas": { fill: "#1C1C1E", tint: .72, blur: 30, shadow: 0 }, "Garis bawah": { fill: "#FFFFFF1F" },
        "Lingkar avatar": { stroke: "#000000", strokeW: 0 },
      },
    },
    {
      id: "putih", label: "Putih", background: WHITE,
      layers: {
        "Latar buram": { hidden: true },
        "Balon pembuka": { fill: CHAT_LIGHT }, "Balon judul": { fill: CHAT_LIGHT }, "Balon mengetik": { fill: CHAT_LIGHT },
        "Pesan pembuka": { color: INK }, "Judul konten": { color: INK, emph: INK, mark: "#FFE86A" }, "Akun sosial": { color: INK },
        "Video": { fill: CHAT_LIGHT }, "Foto utama": { fill: CHAT_LIGHT },
        "Bilah atas": { fill: "#F6F6F8", tint: 1, blur: 0, shadow: 0 }, "Garis bawah": { fill: "#D9D9DE" },
        "Lingkar avatar": { stroke: "#DCDCE0", strokeW: 3 },
      },
    },
  ],
};

/** 13. Kolase: a scrapbook page: a taped photo, a label-maker tag, the title on a torn strip with a marker, a note by hand. */
function kolase(format: Format): LayerDoc {
  const f = frame(format);
  const photo = f.reel ? { x: 110, y: 330, w: 840, h: 610 } : { x: 150, y: 150, w: 760, h: 520 };
  const turn = f.reel ? 0 : -3.2;
  const stripH = f.reel ? 330 : 300, stripY = f.bottom - 84 - stripH;
  return build(format, "#E4D7BD", [
    ["rect", { name: "Kertas", x: 0, y: 0, w: 1080, h: f.h, fill: "#E4D7BD", pattern: "paper", radius: 0 }],
    ...part("Foto", [
      ["rect", { name: "Bingkai foto", ...photo, fill: WHITE, radius: 0, rot: turn, shadow: 46 }],
      media(f.reel, { x: photo.x + 22, y: photo.y + 22, w: photo.w - 44, h: photo.h - 44, radius: 0, rot: turn }),
      ["rect", { name: "Selotip kuning", x: photo.x - 56, y: photo.y - 26, w: 230, h: 64, fill: "#FFE02EB8", radius: 0, rot: -38 }],
      ["rect", { name: "Selotip biru", x: photo.x + photo.w - 170, y: photo.y + photo.h - 44, w: 230, h: 64, fill: "#78C8FF99", radius: 0, rot: -32 }],
    ]),
    // The category as label-maker tape, one strip per label, as wide as each label needs.
    ...part("Label", [
      ["badge", { x: 70, y: f.top, w: 660, h: 66, font: "archivo", size: 36, weight: 800, fill: "#151515", color: WHITE, radius: 0, padX: 30, gap: 12, upper: true, rot: -2 }],
    ]),
    ...part("Logo", [
      ["logo", { x: 790, y: f.top + 4, w: 220, h: 54, variant: "mokultur", align: "right" }],
    ]),
    ...part("Coretan", [
      ["text", { bind: extra(1), name: "Coretan tangan", text: "ini yang bikin nangis ↑", x: 430, y: photo.y + photo.h + 16, w: 580, h: 70, font: "caveat", size: 58, weight: 700, color: "#C8102E", align: "right", valign: "center", rot: -4 }],
    ]),
    ...part("Judul", [
      ["rect", { name: "Sobekan kertas", x: 50, y: stripY, w: 980, h: stripH, shape: "torn", fill: "#FFFDF6", radius: 0, rot: 1.2, shadow: 40 }],
      ["text", { bind: "title", x: 106, y: stripY + 46, w: 868, h: stripH - 92, font: "anton", size: f.reel ? 86 : 70, weight: 400, lh: 1.04, ls: .4, color: "#1A1A1A", emph: "#1A1A1A", mark: YELLOW, upper: true, valign: "center", autoFit: true, rot: 1.2 }],
    ]),
    ...part("Kaki", [
      ["text", { bind: "source", x: 70, y: f.bottom - 44, w: 600, h: 40, font: "special-elite", size: 30, weight: 400, color: "#4A4030", valign: "center" }],
      ["text", { bind: "handle", x: 690, y: f.bottom - 44, w: 320, h: 40, font: "special-elite", size: 30, weight: 400, color: "#4A4030", align: "right", valign: "center" }],
    ]),
  ]);
}

export const CREATIVE_PRESETS: GlassPreset[] = [
  { id: "komik", name: "Kreatif · Komik", note: "Kertas komik: panel bergaris tebal, ledakan merah, dan judul di balon kata", make: komik },
  { id: "kartu", name: "Kreatif · Kartu", note: "Kartu koleksi bertepi foil: nama, jendela gambar, tiga baris data, dan satu fakta", make: kartu },
  { id: "rekaman", name: "Kreatif · Rekaman", note: "Seperti rekaman kaset video: garis layar, REC dan waktu, label kaset bertulisan tangan", make: rekaman },
  { id: "obrolan", name: "Kreatif · Obrolan", note: "Cerita sebagai percakapan: pesan pembuka, judul, gambar atau video, lalu balasan", make: obrolan, tones: OBROLAN_TONES },
  { id: "obrolan-putih", name: "Kreatif · Obrolan Putih", note: "Percakapan yang sama di latar putih penuh: balon terang, teks gelap", make: (format) => applyTone(obrolan(format), OBROLAN_TONES.tones[1]), tones: OBROLAN_TONES },
  { id: "kolase", name: "Kreatif · Kolase", note: "Buku tempel: foto berselotip, label timbul, judul di sobekan kertas dengan stabilo", make: kolase },
];
