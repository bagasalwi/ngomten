/**
 * Riwayat aktivitas in words (client-safe): what each audit entry means, who did it, the values
 * before and after, and whether Urungkan can put the "before" back (the server checks again).
 */
export const UNDOABLE_EVENTS = [
  "output.fields_changed", "slide.fields_changed", "caption.text_changed", "caption.edited", "caption.option_applied",
  "content.renamed", "content.type_changed", "content.origin_changed", "content.curated", "content.uncurated", "content.deleted",
] as const;
export type UndoableEvent = (typeof UNDOABLE_EVENTS)[number];
export const isUndoable = (eventType: string): eventType is UndoableEvent => (UNDOABLE_EVENTS as readonly string[]).includes(eventType);

export const ACTIVITY_LABEL: Record<string, { label: string; icon: string }> = {
  "content.created": { label: "Konten dibuat", icon: "plus" },
  "content.prepared": { label: "Sumber selesai diproses", icon: "check" },
  "content.import_failed": { label: "Impor sumber gagal", icon: "x-circle" },
  "content.processing_failed": { label: "Pemrosesan gagal", icon: "x-circle" },
  "content.caption_failed": { label: "Caption AI gagal", icon: "x-circle" },
  "content.recycled": { label: "Dibuat dari daur ulang", icon: "recycle" },
  "content.approved": { label: "Disetujui", icon: "check-circle" },
  "content.posted_manually": { label: "Ditandai sudah diposting", icon: "check-circle" },
  "content.manual_post_removed": { label: "Tanda posting dihapus", icon: "x-circle" },
  "content.downloaded": { label: "Hasil render di-download", icon: "download" },
  "content.marked_downloaded": { label: "Ditandai sudah di-download", icon: "check-circle" },
  "content.download_unmarked": { label: "Tanda di-download dihapus", icon: "x-circle" },
  "content.renamed": { label: "Nama konten diganti", icon: "pen" },
  "content.curated": { label: "Ditandai final", icon: "check-circle" },
  "content.uncurated": { label: "Tanda final dihapus", icon: "x-circle" },
  "content.type_changed": { label: "Tipe konten diubah", icon: "pen" },
  "content.origin_changed": { label: "Asal konten diubah", icon: "pen" },
  "content.identity_changed": { label: "Identitas karya diubah", icon: "pen" },
  "content.deleted": { label: "Dipindahkan ke Tempat sampah", icon: "trash" },
  "content.restored": { label: "Dipulihkan dari Tempat sampah", icon: "undo" },
  "content.archived": { label: "Dipindahkan ke Arsip", icon: "archive" },
  "content.unarchived": { label: "Dikeluarkan dari Arsip", icon: "unarchive" },
  "content.files_purged": { label: "File dihapus", icon: "trash" },
  "content.regenerate_requested": { label: "Buat ulang diminta", icon: "refresh" },
  "content.regenerated": { label: "File dibuat ulang", icon: "refresh" },
  "output.fields_changed": { label: "Teks desain diubah", icon: "pen" },
  "slide.fields_changed": { label: "Teks halaman diubah", icon: "pen" },
  "output.render_requested": { label: "Render dijalankan", icon: "film" },
  "caption.text_changed": { label: "Caption diedit", icon: "captions" },
  "caption.edited": { label: "Versi caption baru", icon: "captions" },
  "caption.option_applied": { label: "Pilihan caption dipakai", icon: "captions" },
  "change.undone": { label: "Perubahan diurungkan", icon: "undo" },
};
export const activityOf = (eventType: string) => ACTIVITY_LABEL[eventType] || { label: eventType, icon: "activity" };

const FIELD_LABEL: Record<string, string> = {
  headline: "Judul", title: "Judul", category: "Kategori", source: "Sumber", taglineCopy: "Tagline", contentType: "Tipe konten",
  origin: "Asal konten", curatedAt: "Final", titleLocked: "Nama dikunci",
};
const short = (value: unknown, max = 60) => {
  const text = value === null || value === undefined || value === "" ? "—" : typeof value === "string" ? value.replace(/\*\*/g, "").replace(/\s+/g, " ") : JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

export function activityDetails(value: unknown): Record<string, any> {
  if (typeof value === "string") { try { return JSON.parse(value); } catch { return {}; } }
  return value && typeof value === "object" ? (value as Record<string, any>) : {};
}

/** "Judul: Lama → Baru" lines for an entry with before/after values (captions say it in words). */
export function changeLines(eventType: string, details: Record<string, any>): string[] {
  if (eventType.startsWith("caption.")) {
    if (eventType === "caption.text_changed") return [`${short(details.before?.renderedContent, 40)} → ${short(details.after?.renderedContent, 40)}`];
    if (eventType === "caption.option_applied") return [`Pilihan ${details.option ?? "?"}${details.bulk ? " (massal)" : ""}`];
    if (eventType === "caption.edited") return [`Bagian: ${(details.parts || []).join(", ") || "—"}`];
    return [];
  }
  const before = details.before && typeof details.before === "object" ? details.before : {};
  const after = details.after && typeof details.after === "object" ? details.after : {};
  return Object.keys(after).filter((key) => key !== "curatedBy").map((key) => `${FIELD_LABEL[key] || key}: ${short(before[key])} → ${short(after[key])}`);
}

/** "oleh @bagas" / "oleh token OpenBot" / "otomatis". */
export function actorLabel(log: { actorId?: string | null; details?: unknown }, names: Record<string, string>): string {
  const details = activityDetails(log.details);
  if (details.actor?.type === "agent") return `oleh token ${details.actor.tokenName || "API"}`;
  if (!log.actorId || log.actorId === "system" || log.actorId === "usr_auto") return "otomatis";
  return `oleh ${names[log.actorId] || "anggota"}`;
}
