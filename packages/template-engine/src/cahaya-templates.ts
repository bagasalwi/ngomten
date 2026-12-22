/**
 * The Cahaya family's templates (cahaya.ts draws them). Imports nothing: editorial-designs.ts and
 * editorial-style.ts list them.
 *
 * The look: one photo, one tilted line of light and very little type. "Cahaya" pages (a hook, an
 * opinion, a number) let the line glow over a page that fades to black, with a thin, large title;
 * "Kaca" pages (information) put the texts on frosted glass, whose blur is the page's own photo.
 * Dark or light is a choice of the page (chTheme), not a template of its own. One post, one line of
 * light; only Dua Foto and Rumor have two.
 */
export type CahayaLayout =
  | "berita" | "kaca" | "maskot" | "tanggal" | "kronologi" | "duafoto" | "ringkasan" | "catatan" | "kutipan" | "rumor" | "duka"
  | "hottake" | "ulasan" | "tanya" | "kyc" | "daftar" | "panorama" | "reels" | "reels-maskot";
export const CAHAYA_DIMENSIONS = { width: 1080, height: 1440 } as const;
export const CAHAYA_REELS_DIMENSIONS = { width: 1080, height: 1920 } as const;

export type CahayaTheme = "gelap" | "terang";
export type CahayaRubrik = "berita" | "kyc" | "ulasan" | "tanya" | "hottake" | "rumor" | "mengenang";
/** Utama: the workspace logo as uploaded; Putih: its version for dark backgrounds; Otomatis picks. */
export type CahayaLogo = "auto" | "utama" | "putih";
/**
 * How a content page of a carousel sits. Tahukah Kamu: glass under the photo, glass over it, or one
 * big number. Daftar: a glass card. Panorama: a text, a date, a grid of names or a timeline, all on
 * glass over one wide photo.
 */
export type CahayaPage = "bawah" | "atas" | "angka" | "kartu" | "teks" | "tanggal" | "kisi" | "linimasa";
export const CAHAYA_PAGES: ReadonlyArray<{ id: CahayaPage; name: string; layout: "kyc" | "daftar" | "panorama" }> = [
  { id: "bawah", name: "Foto di atas, teks di kaca", layout: "kyc" },
  { id: "atas", name: "Teks di kaca, foto di bawah", layout: "kyc" },
  { id: "angka", name: "Angka besar", layout: "kyc" },
  { id: "kartu", name: "Kartu kaca", layout: "daftar" },
  { id: "teks", name: "Judul dan teks", layout: "panorama" },
  { id: "tanggal", name: "Tanggal besar", layout: "panorama" },
  { id: "kisi", name: "Daftar dua kolom", layout: "panorama" },
  { id: "linimasa", name: "Kronologi", layout: "panorama" },
];
/** The arrangements a carousel offers; the first is a new page's. */
export const cahayaPagesFor = (layout: unknown) => {
  const own = CAHAYA_PAGES.filter((page) => page.layout === layout);
  return own.length ? own : CAHAYA_PAGES.filter((page) => page.layout === "kyc");
};

type FamilyTemplate = { id: string; slug: string; name: string; layout: CahayaLayout; modes: readonly ("single" | "carousel")[]; rubrik: CahayaRubrik; dimensions: { width: number; height: number } };
const template = (slug: string, name: string, layout: CahayaLayout, rubrik: CahayaRubrik, mode: "single" | "carousel" = "single"): FamilyTemplate =>
  ({ id: `tmpl_cahaya_${slug.replaceAll("-", "_")}`, slug: `cahaya-${slug}`, name: `Cahaya · ${name}`, layout, modes: [mode], rubrik, dimensions: layout.startsWith("reels") ? CAHAYA_REELS_DIMENSIONS : CAHAYA_DIMENSIONS });
export const CAHAYA_TEMPLATES: ReadonlyArray<FamilyTemplate> = [
  template("berita", "Berita", "berita", "berita"),
  template("berita-kaca", "Berita Kaca", "kaca", "berita"),
  template("berita-maskot", "Berita + Maskot", "maskot", "berita"),
  template("tanggal", "Tanggal Rilis", "tanggal", "berita"),
  template("kronologi", "Kronologi", "kronologi", "berita"),
  template("dua-foto", "Dua Foto", "duafoto", "berita"),
  template("ringkasan", "Ringkasan", "ringkasan", "berita"),
  template("catatan", "Catatan Maskot", "catatan", "berita"),
  template("kutipan", "Kutipan", "kutipan", "berita"),
  template("rumor", "Rumor", "rumor", "rumor"),
  template("duka", "Mengenang", "duka", "mengenang"),
  template("hottake", "Hot Take", "hottake", "hottake"),
  template("ulasan", "Ulasan", "ulasan", "ulasan"),
  template("tanya", "Tanya Jawab", "tanya", "tanya"),
  template("kyc", "Tahukah Kamu", "kyc", "kyc", "carousel"),
  template("daftar", "Daftar", "daftar", "kyc", "carousel"),
  template("panorama", "Panorama", "panorama", "berita", "carousel"),
  template("reels-cover", "Cover Reels", "reels", "berita"),
  template("reels-cover-maskot", "Cover Reels + Maskot", "reels-maskot", "berita"),
];
export const CAHAYA_LAYOUTS: readonly CahayaLayout[] = CAHAYA_TEMPLATES.map((entry) => entry.layout);
/** The family's Reels covers: designs for a video's cover (CoverPicker "Desain"), never an image post. */
export const CAHAYA_REELS_COVER_IDS: readonly string[] = CAHAYA_TEMPLATES.filter((entry) => entry.layout.startsWith("reels")).map((entry) => entry.id);
export const cahayaLayoutFor = (templateId?: string | null): CahayaLayout | undefined => CAHAYA_TEMPLATES.find((entry) => entry.id === templateId)?.layout;

/**
 * A new carousel's pages. Tahukah Kamu: the cover, glass below, a number, glass above and the
 * closing page. Daftar: the cover, four items, the closing page. Panorama: the cover, a date, a
 * grid, a timeline and the closing page.
 */
export type CahayaPageSeed = { type: "cover" | "textImage" | "closing"; style?: { chPage: CahayaPage } };
const seeds = (...pages: CahayaPage[]): CahayaPageSeed[] => [{ type: "cover" }, ...pages.map((chPage) => ({ type: "textImage" as const, style: { chPage } })), { type: "closing" }];
export function cahayaCarouselPages(layout: CahayaLayout | undefined): CahayaPageSeed[] {
  if (layout === "kyc") return seeds("bawah", "angka", "atas");
  if (layout === "daftar") return [{ type: "cover" }, ...Array.from({ length: 4 }, () => ({ type: "textImage" as const })), { type: "closing" }];
  if (layout === "panorama") return seeds("tanggal", "kisi", "linimasa");
  return [{ type: "cover" }];
}

const styleKey = (style: any, key: string): unknown => style?.editorialStyle?.[key] ?? style?.[key];
const pageArrangement = (styleOverrides: any): unknown => styleKey(styleOverrides, "chPage");

/** What a page draws: a single post's layout, a content page's arrangement or a closing page. */
export type CahayaKind = CahayaLayout | "bawah" | "atas" | "angka" | "penutup" | "daftar-isi" | "daftar-penutup" | "panorama-teks" | "panorama-tanggal" | "panorama-kisi" | "panorama-linimasa" | "panorama-penutup";
export function cahayaKind(style: Record<string, any> | null | undefined, slideType: string | null | undefined): CahayaKind {
  const s = resolveCahayaStyle({ ...(style || {}), chLayout: styleKey(style, "chLayout"), chPage: pageArrangement(style) });
  if (slideType === "closing") return s.layout === "daftar" || s.layout === "panorama" ? `${s.layout}-penutup` : "penutup";
  if (slideType !== "textImage") return s.layout;
  return s.layout === "daftar" ? "daftar-isi" : s.layout === "panorama" ? `panorama-${s.page}` as CahayaKind : s.page as CahayaKind;
}

/** Closing pages, a number page and the pages the mascot fills draw no photo; every other page needs one. */
export function cahayaNeedsPhoto(slideType: string | null | undefined, style: Record<string, any> | null | undefined): boolean {
  return slideType !== "closing" && !["angka", "tanya", "reels-maskot"].includes(cahayaKind(style, slideType));
}

/** The rows a layout takes (content.stats: { value, label }), with the editor's words for them. */
export interface CahayaRows { title: string; value: string; label: string; add: string; max: number; min: number; sign?: boolean; valuePlaceholder?: string; labelPlaceholder?: string }
const YEARS: CahayaRows = { title: "Kronologi", value: "Tahun", label: "Kejadian", add: "Tambah tahun", max: 4, min: 2, valuePlaceholder: "2020", labelPlaceholder: "Contoh: film pertama" };
export const CAHAYA_ROWS: Partial<Record<CahayaKind, CahayaRows>> = {
  kronologi: YEARS,
  "panorama-linimasa": YEARS,
  "panorama-kisi": { title: "Isi daftar", value: "", label: "Nama", add: "Tambah nama", max: 8, min: 1, labelPlaceholder: "Contoh: nama kota atau platform" },
  ulasan: { title: "Plus dan minus", value: "Tanda", label: "Alasan", add: "Tambah alasan", max: 4, min: 0, sign: true, labelPlaceholder: "Contoh: ceritanya rapi" },
};
export type FamilyRow = { value: string; label: string };
/** The rows with something in them, trimmed, at most `max`. */
export const familyRows = (stats: unknown, max: number): FamilyRow[] =>
  (Array.isArray(stats) ? stats : []).map((row) => ({ value: String(row?.value ?? "").trim(), label: String(row?.label ?? "").trim() })).filter((row) => row.label).slice(0, max);

/**
 * Why a page cannot be rendered yet, in Indonesian, else null. A score and the number of a number
 * page come from a person: the AI leaves them empty, and the page would say nothing without them.
 */
export function cahayaPageIssue(slideType: string | null | undefined, content: Record<string, any> | null | undefined, style: Record<string, any> | null | undefined): string | null {
  const kind = cahayaKind(style, slideType);
  const has = (key: string) => Boolean(String(content?.[key] ?? "").trim());
  if (kind === "angka") return has("nkNumber") ? null : "isi angka besarnya, atau ganti tata letak halamannya.";
  if (kind === "ulasan") return has("nkNumber") ? null : "isi skornya dulu. AI tidak mengisi skor.";
  if (kind === "tanggal") return has("subtitle") ? null : "isi tanggalnya dulu.";
  if (kind === "panorama-tanggal") return has("body") ? null : "isi tanggalnya dulu.";
  if (kind === "duafoto") return has("secondaryImage") ? null : "pilih foto kedua.";
  const rows = CAHAYA_ROWS[kind];
  if (rows?.min && familyRows(content?.stats, rows.max).length < rows.min) return kind === "panorama-kisi" ? "isi daftarnya dulu." : "isi minimal dua tahun di kronologinya.";
  return null;
}
/**
 * Pages whose bottom line is a credit. Not one: Berita Kaca (a companion fact), a carousel cover
 * without a line, a list's item, a hot take, a question, a note, a quote's speaker, a memorial, the
 * closing page.
 */
export const cahayaTakesCredit = (layout: CahayaLayout | undefined, slideType: string | null | undefined): boolean =>
  slideType === "textImage" ? layout !== "daftar"
    : slideType === "cover" && ["berita", "maskot", "tanggal", "kronologi", "duafoto", "ringkasan", "rumor", "ulasan", "panorama"].includes(layout || "");

type PageRow = { templateSlideType?: string | null; content?: any; styleOverrides?: any };
/** The number a content page shows: its place among the pages that carry one (number pages do not). */
export function cahayaItemNumber(slides: ReadonlyArray<PageRow>, index: number): number {
  return slides.slice(0, index + 1).filter((slide) => slide.templateSlideType === "textImage" && pageArrangement(slide.styleOverrides) !== "angka").length;
}

/**
 * Panorama: pages stand in pairs that share one wide photo, chosen on the first page of the pair.
 * `step` is how high the glass stands (it climbs over four pages); a last page without a partner
 * shows its own photo whole.
 */
export interface CahayaPanorama { part: "kiri" | "kanan" | "utuh"; owner: number; step: number }
export function cahayaPanorama(slides: ReadonlyArray<PageRow>, index: number): CahayaPanorama | undefined {
  const inside = (at: number) => at >= 0 && at < slides.length && slides[at].templateSlideType !== "closing";
  if (!inside(index)) return undefined;
  const right = index % 2 === 1;
  return { part: right ? "kanan" : inside(index + 1) ? "kiri" : "utuh", owner: right ? index - 1 : index, step: index % 4 };
}

/** "8 April 2027" → the day, drawn large, and the year beside it; a text without a year stays whole. */
export function splitDate(value: string): { day: string; year: string } {
  const text = value.trim();
  const match = /^(.+?)[\s,]+(\d{4})$/.exec(text);
  return match ? { day: match[1], year: match[2] } : { day: text, year: "" };
}

/**
 * Segment colours. `bar` marks the strip and the line on glass; `glow` is the beam's light and, on
 * light pages, `line` its solid line (the same hues, darker where white would swallow them).
 */
export const CAHAYA_RUBRIKS: Record<CahayaRubrik, { name: string; gelap: { bar: string; glow: string }; terang: { bar: string; glow: string; line: string } }> = {
  berita: { name: "Berita", gelap: { bar: "#EEFF33", glow: "#EEFF33" }, terang: { bar: "#EEFF33", glow: "#EEFF33", line: "#EEFF33" } },
  kyc: { name: "Tahukah Kamu", gelap: { bar: "#9EC5FF", glow: "#7AB0FF" }, terang: { bar: "#6FA5FF", glow: "#8FBCFF", line: "#4A8CFF" } },
  ulasan: { name: "Ulasan", gelap: { bar: "#FF9ECF", glow: "#FF7DBD" }, terang: { bar: "#FF7DBD", glow: "#FF9ECF", line: "#FF7DBD" } },
  tanya: { name: "Tanya Jawab", gelap: { bar: "#8CEBD0", glow: "#6EF0C6" }, terang: { bar: "#3FD3AA", glow: "#7FE6C8", line: "#22C79A" } },
  hottake: { name: "Hot Take", gelap: { bar: "#FF8A3D", glow: "#FF8232" }, terang: { bar: "#FF7A24", glow: "#FFA065", line: "#FF7A24" } },
  rumor: { name: "Rumor", gelap: { bar: "#EEFF33", glow: "#EEFF33" }, terang: { bar: "#EEFF33", glow: "#EEFF33", line: "#EEFF33" } },
  mengenang: { name: "Mengenang", gelap: { bar: "#FFFFFA", glow: "#F2F2F2" }, terang: { bar: "#141414", glow: "#8A8A86", line: "#141414" } },
};

export interface CahayaStyle { layout: CahayaLayout; theme: CahayaTheme; rubrik: CahayaRubrik; logo: CahayaLogo; page: CahayaPage; mascot: boolean; pose: string; autoFit: boolean }

export function resolveCahayaStyle(style: Record<string, any> | undefined, layoutFallback: CahayaLayout = "berita"): CahayaStyle {
  const s = style || {};
  const layout = (CAHAYA_LAYOUTS as readonly string[]).includes(s.chLayout) ? s.chLayout as CahayaLayout : layoutFallback;
  return {
    layout,
    theme: s.chTheme === "terang" ? "terang" : "gelap",
    rubrik: typeof s.chRubrik === "string" && Object.hasOwn(CAHAYA_RUBRIKS, s.chRubrik) ? s.chRubrik as CahayaRubrik : CAHAYA_TEMPLATES.find((entry) => entry.layout === layout)?.rubrik || "berita",
    logo: s.chLogo === "utama" || s.chLogo === "putih" ? s.chLogo : "auto",
    page: (cahayaPagesFor(layout).find((page) => page.id === s.chPage) || cahayaPagesFor(layout)[0]).id,
    mascot: s.chMascot !== false,
    pose: typeof s.chPose === "string" ? s.chPose : "",
    autoFit: s.headline?.autoFit !== false,
  };
}

/** An Indonesian message for a page style the family cannot draw, else null. */
export function validateCahayaStyle(value: Record<string, any>): string | null {
  if (value.chLayout !== undefined && !(CAHAYA_LAYOUTS as readonly string[]).includes(value.chLayout)) return "Tata letak Cahaya tidak dikenal.";
  if (value.chTheme !== undefined && !["gelap", "terang"].includes(value.chTheme)) return "Tema Cahaya tidak dikenal.";
  if (value.chRubrik !== undefined && !Object.hasOwn(CAHAYA_RUBRIKS, String(value.chRubrik))) return "Rubrik Cahaya tidak dikenal.";
  if (value.chLogo !== undefined && !["auto", "utama", "putih"].includes(value.chLogo)) return "Logo Cahaya tidak dikenal.";
  if (value.chPage !== undefined && !CAHAYA_PAGES.some((page) => page.id === value.chPage)) return "Tata letak halaman Cahaya tidak dikenal.";
  if (value.chMascot !== undefined && typeof value.chMascot !== "boolean") return "Pilihan maskot Cahaya tidak dikenal.";
  return null;
}

/**
 * Editor labels per layout (cover fields); "" hides a field. Source = the line at the bottom,
 * number = content.nkNumber (a person's), extra = content.nkExtra (one more short line).
 */
export interface FamilyFieldLabels { badge: string; title: string; subtitle: string; source: string; number?: string; extra?: string; badgePlaceholder?: string; subtitlePlaceholder?: string; sourcePlaceholder?: string; numberPlaceholder?: string; numberHint?: string; extraPlaceholder?: string; subtitleLong?: boolean }
const LABEL = { badge: "Label di samping rubrik (opsional)", badgePlaceholder: "Contoh: Eksklusif" };
const CREDIT = { source: "Kredit", sourcePlaceholder: "Contoh: © pemilik karya" };
export const SCORE_HINT = "Isi sendiri. AI tidak mengisi skor, dan gambar tanpa skor belum bisa dirender.";
export const CAHAYA_FIELD_LABELS: Record<CahayaLayout, FamilyFieldLabels> = {
  berita: { badge: "Label di samping rubrik (opsional)", title: "Judul (2 baris)", subtitle: "Judul karya", source: "Kredit", badgePlaceholder: "Contoh: Rumor", subtitlePlaceholder: "Contoh: nama game atau film", sourcePlaceholder: "Contoh: © pemilik karya" },
  kaca: { badge: "Label di samping rubrik (opsional)", title: "Nama atau judul (2 baris)", subtitle: "Info utama", source: "Info pendamping", badgePlaceholder: "Contoh: Rumor", subtitlePlaceholder: "Contoh: 8 April 2027", sourcePlaceholder: "Contoh: Switch 2, PS5, PC" },
  maskot: { ...LABEL, title: "Judul (2 baris)", subtitle: "Info utama", subtitlePlaceholder: "Contoh: Switch 2, PS5, PC", ...CREDIT },
  tanggal: { ...LABEL, title: "Judul karya (2 baris)", subtitle: "Tanggal", subtitlePlaceholder: "Contoh: 8 April 2027", ...CREDIT },
  kronologi: { ...LABEL, title: "Judul (2 baris)", subtitle: "", ...CREDIT },
  duafoto: { ...LABEL, title: "Judul (2 baris)", subtitle: "Judul karya", subtitlePlaceholder: "Contoh: nama game atau film", ...CREDIT },
  ringkasan: { ...LABEL, title: "Judul (2 baris)", subtitle: "Ringkasan", subtitleLong: true, subtitlePlaceholder: "Dua kalimat inti kabarnya", extra: "Info utama", extraPlaceholder: "Contoh: Rilis 8 April 2027", ...CREDIT },
  catatan: { ...LABEL, title: "Judul (2 baris)", subtitle: "Catatan", subtitleLong: true, subtitlePlaceholder: "Komentar singkat dari maskot", extra: "Judul catatan", extraPlaceholder: "Kosong: Kata, lalu nama maskot", source: "" },
  kutipan: { ...LABEL, title: "Kutipan (maksimal 2 kalimat)", subtitle: "Siapa yang bilang", subtitlePlaceholder: "Contoh: nama sutradara", source: "Peran dan sumbernya", sourcePlaceholder: "Contoh: sutradara, ke nama media" },
  rumor: { ...LABEL, title: "Isi rumor (3 baris)", subtitle: "", source: "Sumber rumor", sourcePlaceholder: "Contoh: nama akun atau media" },
  duka: { ...LABEL, title: "Nama tokoh", subtitle: "Tahun lahir dan wafat", subtitlePlaceholder: "Contoh: 1950 – 2026", source: "Karya yang paling diingat", sourcePlaceholder: "Contoh: pencipta karya itu" },
  hottake: { ...LABEL, title: "Pendapat (4 baris)", subtitle: "Ajakan", subtitlePlaceholder: "Contoh: Setuju? Tulis di komentar", ...CREDIT },
  ulasan: { ...LABEL, title: "Judul karya (2 baris)", subtitle: "Kesimpulan satu kalimat", subtitlePlaceholder: "Contoh: wajib dicoba kalau suka genrenya", number: "Skor", numberPlaceholder: "Contoh: 8,5", numberHint: SCORE_HINT, ...CREDIT },
  tanya: { ...LABEL, title: "Pertanyaan (3 baris)", subtitle: "Siapa yang bertanya", subtitlePlaceholder: "Contoh: @akun nanya:", source: "Baris bawah", sourcePlaceholder: "Kosong: ajakan geser" },
  kyc: { badge: "Nomor episode", title: "Judul pertanyaan (3 baris)", subtitle: "", source: "", badgePlaceholder: "Contoh: 12" },
  daftar: { badge: "Nomor episode", title: "Isi daftarnya (3 baris)", subtitle: "", source: "", badgePlaceholder: "Contoh: 12", number: "Jumlah", numberPlaceholder: "Otomatis dari jumlah halaman isi" },
  panorama: { ...LABEL, title: "Judul (2 baris)", subtitle: "Asal kabar", subtitlePlaceholder: "Contoh: Diumumkan di nama acara", ...CREDIT },
  reels: { badge: "", title: "Judul (3 baris)", subtitle: "", source: "" },
  "reels-maskot": { badge: "", title: "Judul (2 baris)", subtitle: "", source: "" },
};

/** An owner's credit (©) stays as typed; a site's name becomes "Sumber: …". Arcade uses it too. */
export const creditLine = (source: string): string => (!source || /©|^(sumber|via|foto|kredit|dok)\b/i.test(source) ? source : `Sumber: ${source}`);

/** Sample words for template pictures (bank, pickers). `number`, `extra` and `rows` are the layout's other fields. */
export interface FamilySample { headline: string; badge: string; summary: string; source: string; content?: Record<string, any> }
const SAMPLE = { badge: "", source: "© Pemilik karya" };
export const CAHAYA_SAMPLES: Record<CahayaLayout, FamilySample> = {
  berita: { headline: "Judul berita\ndalam dua baris", badge: "", summary: "Judul karya", source: "© Pemilik karya" },
  kaca: { headline: "Judul karya\nyang rilis", badge: "", summary: "8 April 2027", source: "Bioskop dan streaming" },
  maskot: { ...SAMPLE, headline: "Judul kabar\ndengan maskot", summary: "Info utama" },
  tanggal: { ...SAMPLE, headline: "Judul karya\nyang rilis", summary: "8 April 2027" },
  kronologi: { ...SAMPLE, headline: "Perjalanan\nempat tahun", summary: "", content: { stats: [{ value: "2021", label: "Awal mula" }, { value: "2023", label: "Bab kedua" }, { value: "2025", label: "Bab ketiga" }, { value: "2027", label: "Penutup" }] } },
  duafoto: { ...SAMPLE, headline: "Dua sosok\ndalam satu kabar", summary: "Judul karya" },
  ringkasan: { ...SAMPLE, headline: "Inti kabar\nhari ini", summary: "Dua kalimat yang merangkum kabarnya, cukup untuk yang cuma lewat.", content: { nkExtra: "Info utama" } },
  catatan: { headline: "Kabar dengan\ncatatan maskot", badge: "", summary: "Komentar singkat maskot soal kabar ini.", source: "" },
  kutipan: { headline: "Kutipan paling kuat dari wawancaranya", badge: "", summary: "Nama pembicara", source: "Peran, ke nama media" },
  rumor: { headline: "Judul karya\nkabarnya rilis\nlebih cepat", badge: "", summary: "", source: "nama sumber" },
  duka: { headline: "Nama tokoh", badge: "", summary: "1950 – 2026", source: "Karya yang paling diingat" },
  hottake: { headline: "Pendapat\nyang **bikin**\ndebat di\nkomentar", badge: "", summary: "Setuju? Tulis di komentar", source: "" },
  ulasan: { ...SAMPLE, headline: "Judul\nkarya", summary: "Kesimpulan dalam satu kalimat", content: { nkNumber: "8,5", stats: [{ value: "+", label: "Yang bagus" }, { value: "+", label: "Yang bagus lagi" }, { value: "-", label: "Yang kurang" }] } },
  tanya: { headline: "Pertanyaan dari\npengikut soal\nbudaya pop?", badge: "", summary: "@akun nanya:", source: "" },
  kyc: { headline: "Kenapa hal ini\nselalu terjadi\ndi cerita?", badge: "12", summary: "", source: "" },
  daftar: { headline: "hal yang\nwajib kamu\ntahu", badge: "13", summary: "", source: "", content: { nkNumber: "4" } },
  panorama: { ...SAMPLE, headline: "Yang sudah pasti\ndari kabar ini", summary: "Diumumkan di nama acara" },
  reels: { headline: "Judul video\ndalam tiga baris\nyang bikin klik", badge: "", summary: "", source: "" },
  "reels-maskot": { headline: "Pertanyaan\n**yang seru?**", badge: "", summary: "", source: "" },
};
