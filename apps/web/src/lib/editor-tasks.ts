/**
 * The tasks layout's rail, one row per thing in the design (Gambar/Video, Judul, Kategori, …).
 *
 * Inspector sections say which task they belong to with `data-task="<id>"` (space separated when a
 * block serves several), and `data-task-adv` when they are that task's "Opsi lanjutan" (sizes,
 * positions, fonts). The rail lists only the tasks the open editor marks, in this order; untagged
 * sections stay under "Lainnya".
 */
export type EditorTaskId = "media" | "judul" | "baris" | "ekspor" | "kategori" | "teks" | "lirik" | "sumber" | "kartu" | "tataletak" | "warna" | "logo" | "footer" | "subtitle" | "cover" | "sisipan" | "audio";

/** Rail groups, in order (shadcn sidebar groups). */
export const EDITOR_TASK_GROUPS = ["Konten", "Media", "Brand"] as const;
export type EditorTaskGroup = (typeof EDITOR_TASK_GROUPS)[number];

/** "Pengaturan" is the rail's foot (with Template and Lainnya): settings of the output, not of a part of the design. */
export const EDITOR_TASKS: ReadonlyArray<{ id: EditorTaskId; label: string; hint: string; icon: string; group: EditorTaskGroup | "Pengaturan" }> = [
  { id: "judul", label: "Judul", hint: "Teks, ukuran, warna", icon: "pen", group: "Konten" },
  // Ranking List: the rows are the content (their texts, pictures, values and order).
  { id: "baris", label: "Baris", hint: "Isi, gambar, nilai & urutan", icon: "list-ordered", group: "Konten" },
  { id: "kategori", label: "Kategori", hint: "Badge & warnanya", icon: "tag", group: "Konten" },
  { id: "teks", label: "Teks lain", hint: "Ringkasan, label, keterangan", icon: "type", group: "Konten" },
  { id: "lirik", label: "Lirik", hint: "Baris, sinkron & gaya", icon: "music", group: "Konten" },
  { id: "sumber", label: "Sumber", hint: "Kredit & hak cipta", icon: "link", group: "Konten" },
  { id: "media", label: "Gambar / Video", hint: "Ganti, ukuran & posisi", icon: "image", group: "Media" },
  { id: "sisipan", label: "Sisipan gambar", hint: "Foto muncul di detik tertentu", icon: "carousel", group: "Media" },
  { id: "subtitle", label: "Subtitle", hint: "Teks ucapan otomatis", icon: "message", group: "Media" },
  { id: "audio", label: "Audio", hint: "Volume, fade & musik latar", icon: "volume", group: "Media" },
  { id: "cover", label: "Cover", hint: "Gambar sampul reels", icon: "camera", group: "Media" },
  { id: "kartu", label: "Kartu", hint: "Waktu, latar & ukuran", icon: "card", group: "Brand" },
  // Builder designs: move, scale and restyle each part of this content's own copy of the design.
  { id: "tataletak", label: "Tata letak", hint: "Posisi, ukuran, font, warna, kaca", icon: "move", group: "Brand" },
  { id: "warna", label: "Warna", hint: "Palet & kanvas", icon: "palette", group: "Brand" },
  { id: "logo", label: "Logo", hint: "Pilihan, ukuran & posisi", icon: "stamp", group: "Brand" },
  { id: "footer", label: "Footer", hint: "Akun sosial & watermark", icon: "panel-bottom", group: "Brand" },
  { id: "ekspor", label: "Ekspor", hint: "Kualitas & kecepatan render", icon: "download", group: "Pengaturan" },
];

/** Field groups of the reel templates (REELS_CARD_FIELDS, MUSIC_*, HIGHLIGHT_*, REELS_DESIGN_*) → task. */
const GROUP_TASKS: Record<string, EditorTaskId> = {
  Media: "media", Video: "media", Bingkai: "media", Latar: "media",
  Judul: "judul", "Judul lagu": "judul", "Judul atas": "judul", "Judul vertikal": "judul", "Artis & album": "judul", Lagu: "judul",
  Badge: "kategori",
  Subjudul: "teks", Label: "teks", Keterangan: "teks", Kutipan: "teks", "Teks fakta": "teks", "Teks tambahan": "teks", Catatan: "teks",
  Lirik: "lirik",
  Kredit: "sumber",
  Kartu: "kartu", "Kartu lagu": "kartu", Pemutar: "kartu",
  "Pil lagu": "judul", VS: "teks", Transisi: "teks",
  Logo: "logo",
  Footer: "footer",
};

/** The task a template field group belongs to; undefined keeps it under "Lainnya". */
export const taskForGroup = (group: string): EditorTaskId | undefined => GROUP_TASKS[group];

/**
 * The task of a preview element a person selects (the drag layers of Classic White, Reels Card,
 * Music, Highlight and the Reels designs): part ids first, then the part's label as a field group.
 */
const PART_TASKS: Record<string, EditorTaskId> = {
  media: "media", frameA: "media", frameB: "media",
  headline: "judul", header: "judul", title: "judul", tategaki: "judul", pill: "judul",
  badge: "kategori",
  text: "teks", label: "teks", labelA: "teks", labelB: "teks", vs: "teks", caption: "teks", note: "teks",
  lyrics: "lirik",
  source: "sumber", credits: "sumber",
  card: "kartu", player: "kartu",
  logo: "logo",
  footer: "footer",
  insert: "sisipan",
  music: "audio",
};
/** A Reels Card insert selects as "insert:<id>" (card-reels-edit.ts); a subtitle or lyric line on the timeline as "subtitle:<n>" / "lyric:<n>". */
export const taskForPart = (id: string, label = ""): EditorTaskId | undefined =>
  PART_TASKS[id] ?? (id.startsWith("insert:") ? "sisipan" : id.startsWith("subtitle:") ? "subtitle" : id.startsWith("lyric:") ? "lirik" : undefined) ?? taskForGroup(label);
export const isEditorTaskId = (value: unknown): value is EditorTaskId => typeof value === "string" && EDITOR_TASKS.some((task) => task.id === value);

/** A preview element was selected: StudioShell shows its task's panel (when the editor has it). */
export function requestPartTask(from: Element | null | undefined, part: string, label = "") {
  const id = taskForPart(part, label);
  if (from && id) from.dispatchEvent(new CustomEvent("studio-task", { bubbles: true, detail: id }));
}
