import { SCORE_HINT, familyRows, type CahayaRows, type FamilyFieldLabels, type FamilySample } from "./cahaya-templates";

/**
 * The Arcade family's templates (arcade.ts draws them). Imports only its sister list
 * (cahaya-templates.ts): editorial-designs.ts and editorial-style.ts list them.
 *
 * The look: one post is one screen of a game. Titles, numbers and menus use the pixel face
 * Jersey 10, only at multiples of 18.67 px (its grid); explanations and credits stay in Archivo.
 * The photo is sharp and full bleed, the interface sits on it. Yellow is for the cursor, the main
 * number and one key word.
 */
export type ArcadeLayout = "dialog" | "rilis" | "versus" | "ulasan" | "hottake" | "tanya" | "polling" | "stage" | "reels" | "reels-maskot";
export const ARCADE_DIMENSIONS = { width: 1080, height: 1440 } as const;
export const ARCADE_REELS_DIMENSIONS = { width: 1080, height: 1920 } as const;

export type ArcadeRubrik = "berita" | "rilis" | "versus" | "polling" | "ulasan" | "hottake" | "tanya" | "kyc";

type FamilyTemplate = { id: string; slug: string; name: string; layout: ArcadeLayout; modes: readonly ("single" | "carousel")[]; rubrik: ArcadeRubrik; dimensions: { width: number; height: number } };
const template = (slug: string, name: string, layout: ArcadeLayout, rubrik: ArcadeRubrik, mode: "single" | "carousel" = "single"): FamilyTemplate =>
  ({ id: `tmpl_arcade_${slug.replaceAll("-", "_")}`, slug: `arcade-${slug}`, name: `Arcade · ${name}`, layout, modes: [mode], rubrik, dimensions: layout.startsWith("reels") ? ARCADE_REELS_DIMENSIONS : ARCADE_DIMENSIONS });
export const ARCADE_TEMPLATES: ReadonlyArray<FamilyTemplate> = [
  template("berita", "Berita", "dialog", "berita"),
  template("rilis", "Rilis", "rilis", "rilis"),
  template("versus", "Versus", "versus", "versus"),
  template("ulasan", "Ulasan", "ulasan", "ulasan"),
  template("hottake", "Hot Take", "hottake", "hottake"),
  template("tanya", "Tanya", "tanya", "tanya"),
  template("polling", "Polling", "polling", "polling"),
  template("stage", "Stage", "stage", "kyc", "carousel"),
  template("reels-cover", "Cover Reels", "reels", "berita"),
  template("reels-cover-maskot", "Cover Reels + Maskot", "reels-maskot", "berita"),
];
export const ARCADE_LAYOUTS: readonly ArcadeLayout[] = ARCADE_TEMPLATES.map((entry) => entry.layout);
/** The family's Reels covers: designs for a video's cover (CoverPicker "Desain"), never an image post. */
export const ARCADE_REELS_COVER_IDS: readonly string[] = ARCADE_TEMPLATES.filter((entry) => entry.layout.startsWith("reels")).map((entry) => entry.id);
export const arcadeLayoutFor = (templateId?: string | null): ArcadeLayout | undefined => ARCADE_TEMPLATES.find((entry) => entry.id === templateId)?.layout;

/** A Stage carousel's content pages: a level (photo and dialog box) or one number from the data. */
export type ArcadePage = "level" | "data";
export const ARCADE_PAGES: ReadonlyArray<{ id: ArcadePage; name: string }> = [
  { id: "level", name: "Level: foto dan kotak teks" },
  { id: "data", name: "Data: satu angka besar" },
];
export type ArcadePageSeed = { type: "cover" | "textImage" | "closing"; style?: { arPage: ArcadePage } };
/** A new Stage: the cover, a level, a number, a level and the "continue?" screen. */
export function arcadeCarouselPages(layout: ArcadeLayout | undefined): ArcadePageSeed[] {
  if (layout !== "stage") return [{ type: "cover" }];
  return [{ type: "cover" }, ...(["level", "data", "level"] as const).map((arPage) => ({ type: "textImage" as const, style: { arPage } })), { type: "closing" }];
}

const styleKey = (style: any, key: string): unknown => style?.editorialStyle?.[key] ?? style?.[key];
/** What a page draws: a single post's layout, or a Stage page. */
export type ArcadeKind = ArcadeLayout | "stage-level" | "stage-data" | "stage-penutup";
export function arcadeKind(style: Record<string, any> | null | undefined, slideType: string | null | undefined): ArcadeKind {
  if (slideType === "closing") return "stage-penutup";
  if (slideType === "textImage") return styleKey(style, "arPage") === "data" ? "stage-data" : "stage-level";
  const layout = styleKey(style, "arLayout");
  return (ARCADE_LAYOUTS as readonly unknown[]).includes(layout) ? layout as ArcadeLayout : "dialog";
}
/** The mascot's screens, a data page and the last screen draw no photo. */
export const arcadeNeedsPhoto = (slideType: string | null | undefined, style: Record<string, any> | null | undefined): boolean =>
  !["tanya", "reels-maskot", "stage-data", "stage-penutup"].includes(arcadeKind(style, slideType));

/** The rows a layout takes (content.stats: { value, label }), with the editor's words for them. */
export const ARCADE_ROWS: Partial<Record<ArcadeKind, CahayaRows>> = {
  rilis: { title: "Platform", value: "", label: "Platform", add: "Tambah platform", max: 4, min: 0, labelPlaceholder: "Contoh: PS5" },
  versus: { title: "Yang diadu", value: "Isi bar (%)", label: "Nama", add: "Tambah nama", max: 2, min: 2, valuePlaceholder: "75", labelPlaceholder: "Contoh: nama tokoh" },
  ulasan: { title: "Nilai per kategori", value: "Nilai (0-10)", label: "Kategori", add: "Tambah kategori", max: 4, min: 0, valuePlaceholder: "8", labelPlaceholder: "Contoh: Cerita" },
  hottake: { title: "Pilihan menu", value: "", label: "Pilihan", add: "Tambah pilihan", max: 2, min: 0, labelPlaceholder: "Contoh: Setuju" },
  polling: { title: "Pilihan", value: "Keterangan", label: "Pilihan", add: "Tambah pilihan", max: 4, min: 2, valuePlaceholder: "Opsional", labelPlaceholder: "Contoh: nama tokoh" },
};

/**
 * Why a page cannot be rendered yet, in Indonesian, else null. Scores and the number of a data page
 * come from a person; the AI leaves them empty.
 */
export function arcadePageIssue(slideType: string | null | undefined, content: Record<string, any> | null | undefined, style: Record<string, any> | null | undefined): string | null {
  const kind = arcadeKind(style, slideType);
  const has = (key: string) => Boolean(String(content?.[key] ?? "").trim());
  const rows = familyRows(content?.stats, ARCADE_ROWS[kind]?.max || 0);
  if (kind === "rilis") return has("subtitle") ? null : "isi tanggalnya dulu.";
  if (kind === "versus") return rows.length < 2 ? "isi dua nama yang diadu." : has("secondaryImage") ? null : "pilih foto kedua.";
  if (kind === "ulasan") return !has("nkNumber") ? "isi skornya dulu. AI tidak mengisi skor." : rows.some((row) => !row.value) ? "isi nilai tiap baris. AI tidak mengisi nilai." : null;
  if (kind === "polling") return rows.length < 2 ? "isi minimal dua pilihan." : null;
  if (kind === "stage-data") return has("nkNumber") ? null : "isi angka besarnya, atau ganti tata letak halamannya.";
  return null;
}
/** Pages whose bottom line is a credit: not a question, a Stage cover or the last screen. */
export const arcadeTakesCredit = (layout: ArcadeLayout | undefined, slideType: string | null | undefined): boolean =>
  slideType === "textImage" || (slideType === "cover" && !["tanya", "stage"].includes(layout || ""));

/** A level's number: its place among the carousel's levels (a data page is not one). */
export const arcadeItemNumber = (slides: ReadonlyArray<{ templateSlideType?: string | null; styleOverrides?: any }>, index: number): number =>
  slides.slice(0, index + 1).filter((slide) => slide.templateSlideType === "textImage" && styleKey(slide.styleOverrides, "arPage") !== "data").length;

/** How many of a bar's segments are lit for a value out of `of` (a percentage by default); without a number all are. */
export function litSegments(value: string, count: number, of = 100): number {
  const number = parseFloat(value.replace(",", "."));
  return Number.isFinite(number) ? Math.max(0, Math.min(count, Math.round((number / of) * count))) : count;
}
/** The pixel face's sizes from `size` down to 56 px, as shares: whole steps of 18.67 px, its grid. */
export function pixelSteps(size: number): string {
  const grid = 56 / 3, full = Math.round(size / grid);
  return ["1", ...Array.from({ length: Math.max(0, full - 3) }, (_, i) => ((full - 1 - i) * grid / size).toFixed(4).replace(/^0/, "").replace(/0+$/, ""))].join(",");
}

/** Each rubrik's tile colour and its 8 × 8 icon, one string per row (# = a pixel). */
const QUESTION = [".#####..", "##...##.", ".....##.", "...###..", "...##...", "........", "...##...", "...##..."];
export const ARCADE_RUBRIKS: Record<ArcadeRubrik, { name: string; tile: string; icon: readonly string[] }> = {
  berita: { name: "Berita", tile: "#EEFF33", icon: ["...##...", "...##...", "...##...", "...##...", "...##...", "........", "...##...", "...##..."] },
  rilis: { name: "Rilis", tile: "#EEFF33", icon: ["##......", "######..", "#######.", "######..", "##......", "##......", "##......", "##......"] },
  versus: { name: "Versus", tile: "#EEFF33", icon: ["##....##", "###..###", ".######.", "..####..", "..####..", ".######.", "###..###", "##....##"] },
  polling: { name: "Polling", tile: "#EEFF33", icon: QUESTION },
  ulasan: { name: "Ulasan", tile: "#FF9ECF", icon: ["...##...", "...##...", "########", ".######.", "..####..", ".######.", ".##..##.", ".#....#."] },
  hottake: { name: "Hot Take", tile: "#FF8A3D", icon: ["...#....", "..##....", "..###.#.", ".######.", "########", "###..###", "##....##", ".##..##."] },
  tanya: { name: "Tanya", tile: "#8CEBD0", icon: QUESTION },
  kyc: { name: "Tahukah Kamu", tile: "#9EC5FF", icon: ["########", "#..##..#", "#..##..#", "#..##..#", "#..##..#", "########", "...##...", "........"] },
};

/** An icon's rows as an SVG path of one-pixel squares. */
export const pixelIconPath = (rows: readonly string[]): string =>
  rows.flatMap((row, y) => [...row].map((cell, x) => (cell === "#" ? `M${x} ${y}h1v1h-1z` : ""))).join("");

export interface ArcadeStyle { layout: ArcadeLayout; rubrik: ArcadeRubrik; mascot: boolean; pose: string; autoFit: boolean }

export function resolveArcadeStyle(style: Record<string, any> | undefined, layoutFallback: ArcadeLayout = "dialog"): ArcadeStyle {
  const s = style || {};
  const layout = (ARCADE_LAYOUTS as readonly string[]).includes(s.arLayout) ? s.arLayout as ArcadeLayout : layoutFallback;
  return {
    layout,
    rubrik: typeof s.arRubrik === "string" && Object.hasOwn(ARCADE_RUBRIKS, s.arRubrik) ? s.arRubrik as ArcadeRubrik : ARCADE_TEMPLATES.find((entry) => entry.layout === layout)?.rubrik || "berita",
    mascot: s.chMascot !== false,
    pose: typeof s.chPose === "string" ? s.chPose : "",
    autoFit: s.headline?.autoFit !== false,
  };
}

/** An Indonesian message for a page style the family cannot draw, else null. */
export function validateArcadeStyle(value: Record<string, any>): string | null {
  if (value.arLayout !== undefined && !(ARCADE_LAYOUTS as readonly string[]).includes(value.arLayout)) return "Tata letak Arcade tidak dikenal.";
  if (value.arRubrik !== undefined && !Object.hasOwn(ARCADE_RUBRIKS, String(value.arRubrik))) return "Rubrik Arcade tidak dikenal.";
  if (value.arPage !== undefined && !ARCADE_PAGES.some((page) => page.id === value.arPage)) return "Tata letak halaman Arcade tidak dikenal.";
  return null;
}

/** Editor labels per layout (cover fields); "" hides a field. Badge = the line at the bottom left. */
const CREDIT = { source: "Kredit", sourcePlaceholder: "Contoh: © pemilik karya" };
const EVENT = { badge: "Acara atau asal kabar (opsional)", badgePlaceholder: "Contoh: nama acara" };
export const ARCADE_FIELD_LABELS: Record<ArcadeLayout, FamilyFieldLabels> = {
  dialog: { badge: "Acara atau asal kabar (opsional)", title: "Isi dialog (3 baris)", subtitle: "Nama game", source: "Kredit", badgePlaceholder: "Contoh: nama acara", subtitlePlaceholder: "Contoh: judul game lengkap", sourcePlaceholder: "Contoh: © pemilik karya" },
  rilis: { ...EVENT, title: "Nama game", subtitle: "Tanggal", subtitlePlaceholder: "Contoh: 8 April 2027", ...CREDIT },
  versus: { badge: "Baris kiri bawah (opsional)", badgePlaceholder: "Contoh: nama game", title: "Judul duel (2 baris)", subtitle: "", ...CREDIT },
  ulasan: { badge: "Catatan skor", badgePlaceholder: "Kosong: Skor versi, lalu nama workspace", title: "Nama game", subtitle: "Kesimpulan satu kalimat", subtitlePlaceholder: "Contoh: wajib dicoba kalau suka genrenya", number: "Skor", numberPlaceholder: "Contoh: 8,5", numberHint: SCORE_HINT, ...CREDIT },
  hottake: { badge: "Ajakan", badgePlaceholder: "Kosong: Tulis pilihanmu di komentar", title: "Pendapat (3 baris)", subtitle: "Nama bos", subtitlePlaceholder: "Contoh: nama tokoh atau topik", extra: "Perannya", extraPlaceholder: "Contoh: Bos terakhir", number: "Sisa bar bos (%)", numberPlaceholder: "Kosong: hampir habis", ...CREDIT },
  tanya: { badge: "", title: "Pertanyaan (3 baris)", subtitle: "Siapa yang bertanya", subtitlePlaceholder: "Contoh: @akun nanya:", source: "Isi kotak dialog", sourcePlaceholder: "Kosong: Geser, aku jawab." },
  polling: { badge: "Ajakan", badgePlaceholder: "Kosong: Tulis nomornya di komentar", title: "Pertanyaan (2 baris)", subtitle: "", ...CREDIT },
  stage: { badge: "Nomor episode", badgePlaceholder: "Contoh: 12", title: "Judul pertanyaan (4 baris)", subtitle: "Ajakan", subtitlePlaceholder: "Kosong: Geser untuk mulai", source: "" },
  reels: { badge: "", title: "Judul (4 baris)", subtitle: "Ajakan", subtitlePlaceholder: "Kosong: Mulai", source: "" },
  "reels-maskot": { badge: "", title: "Judul (2 baris)", subtitle: "", source: "" },
};

/** Sample words for template pictures (bank, pickers). */
const SAMPLE = { badge: "", source: "© Pemilik karya" };
export const ARCADE_SAMPLES: Record<ArcadeLayout, FamilySample> = {
  dialog: { headline: "Kabar\ngame baru\nhari ini", badge: "Nama acara", summary: "Judul Game", source: "© Pemilik karya" },
  rilis: { ...SAMPLE, headline: "Judul Game", badge: "Nama acara", summary: "8 April 2027", content: { stats: [{ label: "Switch 2" }, { label: "PS5" }, { label: "PC" }] } },
  versus: { ...SAMPLE, headline: "Dua jagoan,\nsatu pemenang", badge: "Judul Game", summary: "", content: { stats: [{ label: "Kiri", value: "75" }, { label: "Kanan", value: "92" }] } },
  ulasan: { ...SAMPLE, headline: "Judul Game", summary: "Kesimpulan dalam satu kalimat", content: { nkNumber: "8,5", stats: [{ label: "Cerita", value: "9" }, { label: "Gameplay", value: "8" }, { label: "Visual", value: "9" }, { label: "Musik", value: "8" }] } },
  hottake: { ...SAMPLE, headline: "**Bukan** yang\nterbaik di\nserinya", summary: "Nama bos", content: { nkExtra: "Bos terakhir" } },
  tanya: { headline: "Pertanyaan\ndari pengikut\nsoal game?", badge: "", summary: "@akun nanya:", source: "" },
  polling: { ...SAMPLE, headline: "Mana yang\npaling susah?", summary: "", content: { stats: [{ label: "Satu" }, { label: "Dua" }, { label: "Tiga" }, { label: "Empat" }] } },
  stage: { headline: "Kenapa hal ini\nselalu ada\ndi game?", badge: "", summary: "", source: "" },
  reels: { headline: "Judul video\nyang bikin\npenasaran", badge: "", summary: "", source: "" },
  "reels-maskot": { headline: "Pertanyaan\n**yang seru?**", badge: "", summary: "", source: "" },
};
