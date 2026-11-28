/**
 * "Kaca": ready designs in the look of frosted glass (panes that blur the photo or video behind
 * them, a bright rim, white text). Each is an ordinary template-builder document, one for Reels
 * (9:16, with a video layer) and one for a post (4:5), so a workspace can use it as it is or
 * change it in the builder. Reels keep clear of the top 210 px and the bottom 440 px, which the
 * apps cover.
 */
import { makeLayer, type Layer, type LayerDoc } from "./layers";
import type { DesignToneSet } from "./design-tones";

type Format = "9:16" | "4:5";
const WHITE = "#FFFFFF", SOFT = "#FFFFFFD1", YELLOW = "#FFE02E", INK = "#171717", HIGHLIGHT = "#FFE86A";
const frame = (format: Format) => (format === "9:16" ? { h: 1920, top: 210, bottom: 1480 } : { h: 1350, top: 64, bottom: 1286 });

/** Layer ids are fixed per design, so two copies of a preset are the same document. */
function build(format: Format, layers: Array<[Parameters<typeof makeLayer>[0], Partial<Layer>]>): LayerDoc {
  return { version: 1, format, background: "#0E0E12", layers: layers.map(([type, over], index) => makeLayer(type, over, `k${index + 1}`)) };
}
/** Layers that belong together: one part of the design, moved and scaled as one in the editors (Tata letak). */
export const part = (group: string, specs: Array<[Parameters<typeof makeLayer>[0], Partial<Layer>]>): Array<[Parameters<typeof makeLayer>[0], Partial<Layer>]> =>
  specs.map(([type, over]) => [type, { ...over, group }]);
/** The photo of a post, or the video of a reel, in one box. */
const media = (format: Format, over: Partial<Layer>): [Parameters<typeof makeLayer>[0], Partial<Layer>] =>
  format === "9:16" ? ["video", { name: "Video", ...over }] : ["image", { name: "Foto utama", ...over }];
/** The brand logo in a small glass capsule, centred at the top. */
const logoCapsule = (top: number): Array<[Parameters<typeof makeLayer>[0], Partial<Layer>]> => part("Logo", [
  ["glass", { name: "Kapsul logo", x: 370, y: top, w: 340, h: 96, radius: 48, blur: 26, tint: .22, shadow: 40 }],
  ["logo", { x: 400, y: top + 26, w: 280, h: 44, variant: "mokultur", align: "center" }],
]);
const pill = (x: number, y: number, w: number): [Parameters<typeof makeLayer>[0], Partial<Layer>] =>
  ["badge", { x, y, w, h: 68, size: 29, weight: 600, fill: YELLOW, color: INK, radius: 34, padX: 30, gap: 12 }];
const title = (over: Partial<Layer>): [Parameters<typeof makeLayer>[0], Partial<Layer>] =>
  ["text", { bind: "title", weight: 700, lh: 1.08, ls: -2, color: WHITE, emph: HIGHLIGHT, autoFit: true, shadow: 14, ...over }];
const small = (over: Partial<Layer>): [Parameters<typeof makeLayer>[0], Partial<Layer>] =>
  ["text", { size: 28, weight: 500, lh: 1.2, ls: -.2, color: SOFT, valign: "center", ...over }];

/** 1. Lembar: the photo or video fills the frame; one sheet of glass low on it holds the category, title and source. */
function lembar(format: Format): LayerDoc {
  const f = frame(format);
  const h = format === "9:16" ? 460 : 440, y = f.bottom - h;
  return build(format, [
    media(format, { x: 0, y: 0, w: 1080, h: f.h }),
    ...logoCapsule(f.top),
    ...part("Kartu", [
      ["glass", { name: "Lembar kaca", x: 56, y, w: 968, h, radius: 64 }],
      pill(112, y + 52, 856),
      title({ x: 112, y: y + 146, w: 856, h: h - 146 - 96, size: format === "9:16" ? 68 : 62 }),
      small({ bind: "source", x: 112, y: y + h - 82, w: 540, h: 40 }),
      small({ bind: "handle", x: 652, y: y + h - 82, w: 316, h: 40, align: "right" }),
    ]),
  ]);
}

/** 2. Kutipan: the picture as a blurred wallpaper; a tall glass card with the clip or photo, the quote and who said it. */
function kutipan(format: Format): LayerDoc {
  const f = frame(format);
  const reel = format === "9:16";
  const top = f.top + (reel ? 150 : 130), h = f.bottom - top, shot = reel ? 466 : 300;
  return build(format, [
    ["backdrop", { x: 0, y: 0, w: 1080, h: f.h, blur: 40, dim: .2 }],
    ...part("Kartu", [
      ["glass", { name: "Kartu kaca", x: 76, y: top, w: 928, h, radius: 64 }],
      media(format, { x: 126, y: top + 50, w: 828, h: shot, radius: 44 }),
      ["text", { name: "Tanda kutip", text: "“", x: 126, y: top + shot + 84, w: 160, h: 96, size: 190, weight: 800, lh: .8, color: YELLOW }],
      title({ name: "Kutipan", x: 126, y: top + shot + 180, w: 828, h: h - shot - 180 - 156, size: reel ? 70 : 58, weight: 600, lh: 1.14, valign: "center" }),
      ["text", { bind: "source", x: 126, y: top + h - 126, w: 828, h: 44, size: 34, weight: 650, color: WHITE, valign: "center" }],
      small({ bind: "subtitle", x: 126, y: top + h - 80, w: 828, h: 40 }),
    ]),
    ...logoCapsule(f.top),
  ]);
}

/** 3. Widget: a window for the photo or video, then glass tiles: one for the title, two small ones for short facts. */
function widget(format: Format): LayerDoc {
  const f = frame(format);
  const reel = format === "9:16";
  const top = f.top + (reel ? 130 : 120);
  const tile = reel ? 180 : 150, big = reel ? 320 : 280, gap = 26;
  const tilesY = f.bottom - tile, bigY = tilesY - gap - big, shot = bigY - gap - top;
  return build(format, [
    ["backdrop", { x: 0, y: 0, w: 1080, h: f.h, blur: 60, dim: .26 }],
    ...part("Kotak judul", [
      ["glass", { name: "Kotak judul", x: 56, y: bigY, w: 968, h: big, radius: 64 }],
      pill(108, bigY + 44, 864),
      title({ x: 108, y: bigY + 132, w: 864, h: big - 132 - 40, size: reel ? 60 : 52 }),
    ]),
    ...part("Kotak data", [
      ["glass", { name: "Kotak kiri", x: 56, y: tilesY, w: 471, h: tile, radius: 52 }],
      small({ name: "Label kiri", text: "Dari", x: 96, y: tilesY + 30, w: 391, h: 36 }),
      ["text", { bind: "subtitle", x: 96, y: tilesY + 70, w: 391, h: tile - 100, size: 42, weight: 700, lh: 1.1, ls: -1, color: WHITE, autoFit: true }],
      ["glass", { name: "Kotak kanan", x: 553, y: tilesY, w: 471, h: tile, radius: 52 }],
      small({ name: "Label kanan", text: "Sumber", x: 593, y: tilesY + 30, w: 391, h: 36 }),
      ["text", { bind: "source", x: 593, y: tilesY + 70, w: 391, h: tile - 100, size: 42, weight: 700, lh: 1.1, ls: -1, color: WHITE, autoFit: true }],
    ]),
    ...part("Jendela", [
      media(format, { x: 56, y: top, w: 968, h: shot, radius: 64 }),
    ]),
    ...logoCapsule(f.top),
  ]);
}

/** 5. Pemutar: the photo or video as a rounded cover over a blurred wallpaper, with a player bar of glass. */
function pemutar(format: Format): LayerDoc {
  const f = frame(format);
  const reel = format === "9:16";
  const bar = 330, barY = f.bottom - bar;
  const cover = reel ? { x: 90, y: f.top + 130, w: 900, h: 900 } : { x: 190, y: f.top + 116, w: 700, h: 700 };
  const lineY = barY + 226;
  return build(format, [
    ["backdrop", { x: 0, y: 0, w: 1080, h: f.h, blur: 70, dim: .3 }],
    ...part("Sampul", [
      media(format, { ...cover, radius: reel ? 72 : 60 }),
    ]),
    ...logoCapsule(f.top),
    ...part("Pemutar", [
      ["glass", { name: "Bilah pemutar", x: 56, y: barY, w: 968, h: bar, radius: 64 }],
      // Room for two lines: a long title wraps instead of shrinking to one small line.
      title({ x: 108, y: barY + 34, w: 864, h: 112, size: 48, valign: "center" }),
      small({ bind: "subtitle", x: 108, y: barY + 150, w: 864, h: 40 }),
      ["line", { name: "Garis putar", x: 108, y: lineY, w: 864, h: 12, radius: 6, fill: "#FFFFFF47" }],
      ["line", { name: "Sudah diputar", x: 108, y: lineY, w: 294, h: 12, radius: 6, fill: WHITE }],
      ["ellipse", { name: "Titik putar", x: 387, y: lineY - 9, w: 30, h: 30, fill: WHITE, shadow: 10 }],
      small({ name: "Waktu mulai", text: "0:12", x: 108, y: lineY + 24, w: 200, h: 36, size: 26 }),
      small({ name: "Waktu selesai", text: "0:36", x: 772, y: lineY + 24, w: 200, h: 36, size: 26, align: "right" }),
    ]),
  ]);
}

/** 4. Daftar: a title, then rows of glass. A post's rows carry a small picture each; a reel has its video on top and numbered rows. */
function daftar(format: Format): LayerDoc {
  const f = frame(format);
  const reel = format === "9:16";
  const rowH = 174, gap = 22, rows = [0, 1, 2].map((i) => f.bottom - (3 - i) * rowH - (2 - i) * gap);
  const pictures = ["image", "secondaryImage", "tertiaryImage"] as const;
  const row = (i: number): Array<[Parameters<typeof makeLayer>[0], Partial<Layer>]> => {
    const y = rows[i], n = i + 1;
    const lead: Array<[Parameters<typeof makeLayer>[0], Partial<Layer>]> = reel
      ? [["ellipse", { name: `Bulatan ${n}`, x: 86, y: y + 34, w: 106, h: 106, fill: YELLOW }], ["text", { name: `Nomor ${n}`, text: String(n), x: 86, y: y + 34, w: 106, h: 106, size: 56, weight: 800, color: INK, align: "center", valign: "center", lh: 1 }]]
      : [["image", { name: `Gambar baris ${n}`, media: pictures[i], x: 78, y: y + 22, w: 130, h: 130, radius: 34 }], ["text", { name: `Nomor ${n}`, text: String(n), x: 884, y: y + 40, w: 96, h: 94, size: 64, weight: 750, color: WHITE, align: "right", valign: "center", lh: 1 }]];
    return [
      ["glass", { name: `Baris kaca ${n}`, x: 56, y, w: 968, h: rowH, radius: 56 }],
      ...lead,
      ["text", { bind: `extra${n}` as Layer["bind"], name: `Baris ${n}`, text: `Judul baris ${n}`, x: 236, y: y + 34, w: reel ? 740 : 630, h: 56, size: 40, weight: 650, lh: 1.12, ls: -1, color: WHITE, valign: "center", autoFit: true }],
      small({ bind: `extra${n + 3}` as Layer["bind"], name: `Keterangan ${n}`, text: "Keterangan singkat", x: 236, y: y + 94, w: reel ? 740 : 630, h: 44 }),
    ];
  };
  const head: Array<[Parameters<typeof makeLayer>[0], Partial<Layer>]> = reel
    ? [title({ x: 64, y: 744, w: 952, h: 150, size: 54, valign: "center" })]
    : [pill(64, f.top + 130, 952), title({ x: 64, y: f.top + 218, w: 952, h: 160, size: 62 })];
  return build(format, [
    ["backdrop", { x: 0, y: 0, w: 1080, h: f.h, blur: 50, dim: .3 }],
    ...part("Judul", [
      ...head,
    ]),
    ...part("Baris", [
      ...row(0), ...row(1), ...row(2),
    ]),
    ...part("Video", [
      ...(reel ? [media(format, { x: 56, y: 340, w: 968, h: 380, radius: 56 })] : []),
    ]),
    ...logoCapsule(f.top),
  ]);
}

/** 6. Pulau: the photo or video fills the frame; a dark capsule at the top opens into the title, two small chips sit low. */
function pulau(format: Format): LayerDoc {
  const f = frame(format);
  const h = format === "9:16" ? 380 : 330, chipY = f.bottom - 84;
  return build(format, [
    media(format, { x: 0, y: 0, w: 1080, h: f.h }),
    ...part("Pulau", [
      ["glass", { name: "Pulau", x: 56, y: f.top, w: 968, h, radius: 76, fill: "#101014", tint: .74, blur: 40 }],
      ["logo", { x: 100, y: f.top + 36, w: 240, h: 42, variant: "mokultur", align: "left" }],
      ["text", { bind: "extra1", name: "Label kanan", text: "Baru saja", x: 560, y: f.top + 34, w: 420, h: 46, size: 28, weight: 600, color: HIGHLIGHT, align: "right", valign: "center" }],
      title({ x: 100, y: f.top + 104, w: 880, h: h - 104 - 40, size: format === "9:16" ? 64 : 56, shadow: 0 }),
    ]),
    ...part("Keping bawah", [
      ["glass", { name: "Keping kategori", x: 56, y: chipY, w: 470, h: 84, radius: 42, blur: 26, tint: .22, shadow: 40 }],
      ["badge", { x: 76, y: chipY + 14, w: 430, h: 56, size: 30, weight: 600, fill: "transparent", color: WHITE, padX: 14, gap: 4, align: "center" }],
      ["glass", { name: "Keping sumber", x: 554, y: chipY, w: 470, h: 84, radius: 42, blur: 26, tint: .22, shadow: 40 }],
      small({ bind: "source", x: 574, y: chipY + 20, w: 430, h: 44, size: 30, weight: 550, color: WHITE, align: "center", autoFit: true }),
    ]),
  ]);
}

/** 7. Banding: two windows (a reel: its video and a photo; a post: two photos) with a glass lens between, and a card for the verdict. */
function banding(format: Format): LayerDoc {
  const f = frame(format);
  const reel = format === "9:16";
  const cardH = reel ? 248 : 260, cardY = f.bottom - cardH;
  const a = reel ? { x: 56, y: 340, w: 968, h: 420 } : { x: 56, y: f.top + 124, w: 471, h: 640 };
  const b = reel ? { x: 56, y: 786, w: 968, h: 420 } : { x: 553, y: f.top + 124, w: 471, h: 640 };
  const lens = reel ? { x: 465, y: 698 } : { x: 465, y: f.top + 124 + 245 };
  const tag = (n: 1 | 2, box: { x: number; y: number }, sample: string): Array<[Parameters<typeof makeLayer>[0], Partial<Layer>]> => [
    ["glass", { name: `Keping label ${n}`, x: box.x + 26, y: box.y + 26, w: 220, h: 66, radius: 33, blur: 26, tint: .24, shadow: 30 }],
    ["text", { bind: `extra${n}` as Layer["bind"], name: n === 1 ? "Label kiri / atas" : "Label kanan / bawah", text: sample, x: box.x + 26, y: box.y + 26, w: 220, h: 66, size: 28, weight: 600, color: WHITE, align: "center", valign: "center" }],
  ];
  return build(format, [
    ["backdrop", { x: 0, y: 0, w: 1080, h: f.h, blur: 60, dim: .34 }],
    ...part("Kartu", [
      ["glass", { name: "Kartu kesimpulan", x: 56, y: cardY, w: 968, h: cardH, radius: 64 }],
      pill(108, cardY + 36, 864),
      title({ x: 108, y: cardY + 118, w: 864, h: cardH - 118 - 30, size: 50 }),
    ]),
    ...part("Jendela", [
      ["image", { name: reel ? "Foto pembanding" : "Foto kanan", media: reel ? "image" : "secondaryImage", ...b, radius: 60 }],
      reel ? ["video", { name: "Video", ...a, radius: 60 }] : ["image", { name: "Foto kiri", media: "image", ...a, radius: 60 }],
      ...tag(1, a, "Komik"), ...tag(2, b, "Film"),
      ["glass", { name: "Lensa", x: lens.x, y: lens.y, w: 150, h: 150, radius: 75, blur: 30, tint: .26, shadow: 50 }],
      ["text", { bind: "extra3", name: "Teks lensa", text: "VS", x: lens.x, y: lens.y, w: 150, h: 150, size: 44, weight: 800, ls: -1.5, color: WHITE, align: "center", valign: "center" }],
    ]),
    ...logoCapsule(f.top),
  ]);
}

/** 8. Tanggal: the photo or video fills the frame; a calendar tile of glass sits beside the title, with a strip for the place. */
function tanggal(format: Format): LayerDoc {
  const f = frame(format);
  const stripY = f.bottom - 84, y = stripY - 22 - 280;
  return build(format, [
    media(format, { x: 0, y: 0, w: 1080, h: f.h }),
    ...logoCapsule(f.top),
    ...part("Tanggal", [
      ["glass", { name: "Kotak tanggal", x: 56, y, w: 300, h: 280, radius: 60 }],
      ["rect", { name: "Pita bulan", x: 76, y: y + 20, w: 260, h: 64, fill: YELLOW, radius: 32 }],
      ["text", { bind: "extra1", name: "Bulan", text: "Desember", x: 76, y: y + 20, w: 260, h: 64, size: 32, weight: 700, color: INK, align: "center", valign: "center" }],
      ["text", { bind: "extra2", name: "Tanggal", text: "18", x: 56, y: y + 92, w: 300, h: 140, size: 130, weight: 750, ls: -6, lh: 1, color: WHITE, align: "center", valign: "center", shadow: 14 }],
      small({ bind: "extra3", name: "Tahun", text: "2026", x: 56, y: y + 230, w: 300, h: 36, align: "center" }),
    ]),
    ...part("Judul", [
      ["glass", { name: "Kotak judul", x: 382, y, w: 642, h: 280, radius: 60 }],
      pill(424, y + 34, 558),
      title({ x: 424, y: y + 116, w: 558, h: 134, size: 48 }),
    ]),
    ...part("Bilah tempat", [
      ["glass", { name: "Bilah tempat", x: 56, y: stripY, w: 968, h: 84, radius: 42, blur: 26, tint: .22, shadow: 40 }],
      small({ bind: "extra4", name: "Tempat / platform", text: "Bioskop seluruh Indonesia", x: 96, y: stripY + 20, w: 560, h: 44, size: 30, weight: 550, color: WHITE }),
      small({ bind: "handle", x: 664, y: stripY + 20, w: 320, h: 44, size: 30, weight: 550, color: WHITE, align: "right" }),
    ]),
  ]);
}

/** A ready design; `tones`: its colour sets (Warna desain), when it has more than one. */
export interface GlassPreset { id: string; name: string; note: string; make: (format: Format) => LayerDoc; tones?: DesignToneSet }
export const GLASS_PRESETS: GlassPreset[] = [
  { id: "lembar", name: "Kaca · Lembar", note: "Foto atau video penuh, lembar kaca di bawah untuk kategori, judul, dan sumber", make: lembar },
  { id: "kutipan", name: "Kaca · Kutipan", note: "Latar buram, kartu kaca berisi klip atau foto, kutipan, dan siapa yang mengucapkannya", make: kutipan },
  { id: "widget", name: "Kaca · Widget", note: "Jendela foto atau video, lalu kotak kaca untuk judul dan dua data singkat", make: widget },
  { id: "pemutar", name: "Kaca · Pemutar", note: "Sampul bersudut bulat di atas latar buram, dengan bilah kaca seperti pemutar musik", make: pemutar },
  { id: "daftar", name: "Kaca · Daftar", note: "Judul, lalu tiga baris kaca untuk peringkat atau daftar; tiap baris punya teksnya sendiri", make: daftar },
  { id: "pulau", name: "Kaca · Pulau", note: "Foto atau video penuh, kapsul kaca gelap di atas untuk judul, dua keping kecil di bawah", make: pulau },
  { id: "banding", name: "Kaca · Banding", note: "Dua jendela dengan lensa kaca di tengah dan kartu kesimpulan, untuk membandingkan dua hal", make: banding },
  { id: "tanggal", name: "Kaca · Tanggal", note: "Foto atau video penuh, kotak tanggal dari kaca di samping judul, dan bilah untuk tempat", make: tanggal },
];
export const GLASS_FORMATS: Array<{ format: Format; label: string }> = [{ format: "9:16", label: "Reels" }, { format: "4:5", label: "Post" }];

