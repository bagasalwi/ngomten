/**
 * "Kaca": ready designs in the look of frosted glass (panes that blur the photo or video behind
 * them, a bright rim, white text). Each is an ordinary template-builder document, one for Reels
 * (9:16, with a video layer) and one for a post (4:5), so a workspace can use it as it is or
 * change it in the builder. Reels keep clear of the top 210 px and the bottom 440 px, which the
 * apps cover.
 */
import { makeLayer, type Layer, type LayerDoc } from "./layers";

type Format = "9:16" | "4:5";
const WHITE = "#FFFFFF", SOFT = "#FFFFFFD1", YELLOW = "#FFE02E", INK = "#171717", HIGHLIGHT = "#FFE86A";
const frame = (format: Format) => (format === "9:16" ? { h: 1920, top: 210, bottom: 1480 } : { h: 1350, top: 64, bottom: 1286 });

/** Layer ids are fixed per design, so two copies of a preset are the same document. */
function build(format: Format, layers: Array<[Parameters<typeof makeLayer>[0], Partial<Layer>]>): LayerDoc {
  return { version: 1, format, background: "#0E0E12", layers: layers.map(([type, over], index) => makeLayer(type, over, `k${index + 1}`)) };
}
/** The photo of a post, or the video of a reel, in one box. */
const media = (format: Format, over: Partial<Layer>): [Parameters<typeof makeLayer>[0], Partial<Layer>] =>
  format === "9:16" ? ["video", { name: "Video", ...over }] : ["image", { name: "Foto utama", ...over }];
/** The brand logo in a small glass capsule, centred at the top. */
const logoCapsule = (top: number): Array<[Parameters<typeof makeLayer>[0], Partial<Layer>]> => [
  ["glass", { name: "Kapsul logo", x: 370, y: top, w: 340, h: 96, radius: 48, blur: 26, tint: .22, shadow: 40 }],
  ["logo", { x: 400, y: top + 26, w: 280, h: 44, variant: "mokultur", align: "center" }],
];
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
    ["glass", { name: "Lembar kaca", x: 56, y, w: 968, h, radius: 64 }],
    pill(112, y + 52, 856),
    title({ x: 112, y: y + 146, w: 856, h: h - 146 - 96, size: format === "9:16" ? 68 : 62 }),
    small({ bind: "source", x: 112, y: y + h - 82, w: 540, h: 40 }),
    small({ bind: "handle", x: 652, y: y + h - 82, w: 316, h: 40, align: "right" }),
  ]);
}

/** 2. Kutipan: the picture as a blurred wallpaper; a tall glass card with the clip or photo, the quote and who said it. */
function kutipan(format: Format): LayerDoc {
  const f = frame(format);
  const reel = format === "9:16";
  const top = f.top + (reel ? 150 : 130), h = f.bottom - top, shot = reel ? 466 : 300;
  return build(format, [
    ["backdrop", { x: 0, y: 0, w: 1080, h: f.h, blur: 40, dim: .2 }],
    ["glass", { name: "Kartu kaca", x: 76, y: top, w: 928, h, radius: 64 }],
    media(format, { x: 126, y: top + 50, w: 828, h: shot, radius: 44 }),
    ...logoCapsule(f.top),
    ["text", { name: "Tanda kutip", text: "“", x: 126, y: top + shot + 84, w: 160, h: 96, size: 190, weight: 800, lh: .8, color: YELLOW }],
    title({ name: "Kutipan", x: 126, y: top + shot + 180, w: 828, h: h - shot - 180 - 156, size: reel ? 70 : 58, weight: 600, lh: 1.14, valign: "center" }),
    ["text", { bind: "source", x: 126, y: top + h - 126, w: 828, h: 44, size: 34, weight: 650, color: WHITE, valign: "center" }],
    small({ bind: "subtitle", x: 126, y: top + h - 80, w: 828, h: 40 }),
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
    ["glass", { name: "Kotak judul", x: 56, y: bigY, w: 968, h: big, radius: 64 }],
    pill(108, bigY + 44, 864),
    title({ x: 108, y: bigY + 132, w: 864, h: big - 132 - 40, size: reel ? 60 : 52 }),
    ["glass", { name: "Kotak kiri", x: 56, y: tilesY, w: 471, h: tile, radius: 52 }],
    small({ name: "Label kiri", text: "Dari", x: 96, y: tilesY + 30, w: 391, h: 36 }),
    ["text", { bind: "subtitle", x: 96, y: tilesY + 70, w: 391, h: tile - 100, size: 42, weight: 700, lh: 1.1, ls: -1, color: WHITE, autoFit: true }],
    ["glass", { name: "Kotak kanan", x: 553, y: tilesY, w: 471, h: tile, radius: 52 }],
    small({ name: "Label kanan", text: "Sumber", x: 593, y: tilesY + 30, w: 391, h: 36 }),
    ["text", { bind: "source", x: 593, y: tilesY + 70, w: 391, h: tile - 100, size: 42, weight: 700, lh: 1.1, ls: -1, color: WHITE, autoFit: true }],
    media(format, { x: 56, y: top, w: 968, h: shot, radius: 64 }),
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
    media(format, { ...cover, radius: reel ? 72 : 60 }),
    ...logoCapsule(f.top),
    ["glass", { name: "Bilah pemutar", x: 56, y: barY, w: 968, h: bar, radius: 64 }],
    // Room for two lines: a long title wraps instead of shrinking to one small line.
    title({ x: 108, y: barY + 34, w: 864, h: 112, size: 48, valign: "center" }),
    small({ bind: "subtitle", x: 108, y: barY + 150, w: 864, h: 40 }),
    ["line", { name: "Garis putar", x: 108, y: lineY, w: 864, h: 12, radius: 6, fill: "#FFFFFF47" }],
    ["line", { name: "Sudah diputar", x: 108, y: lineY, w: 294, h: 12, radius: 6, fill: WHITE }],
    ["ellipse", { name: "Titik putar", x: 387, y: lineY - 9, w: 30, h: 30, fill: WHITE, shadow: 10 }],
    small({ name: "Waktu mulai", text: "0:12", x: 108, y: lineY + 24, w: 200, h: 36, size: 26 }),
    small({ name: "Waktu selesai", text: "0:36", x: 772, y: lineY + 24, w: 200, h: 36, size: 26, align: "right" }),
  ]);
}

export interface GlassPreset { id: string; name: string; note: string; make: (format: Format) => LayerDoc }
export const GLASS_PRESETS: GlassPreset[] = [
  { id: "lembar", name: "Kaca · Lembar", note: "Foto atau video penuh, lembar kaca di bawah untuk kategori, judul, dan sumber", make: lembar },
  { id: "kutipan", name: "Kaca · Kutipan", note: "Latar buram, kartu kaca berisi klip atau foto, kutipan, dan siapa yang mengucapkannya", make: kutipan },
  { id: "widget", name: "Kaca · Widget", note: "Jendela foto atau video, lalu kotak kaca untuk judul dan dua data singkat", make: widget },
  { id: "pemutar", name: "Kaca · Pemutar", note: "Sampul bersudut bulat di atas latar buram, dengan bilah kaca seperti pemutar musik", make: pemutar },
];
export const GLASS_FORMATS: Array<{ format: Format; label: string }> = [{ format: "9:16", label: "Reels" }, { format: "4:5", label: "Post" }];
