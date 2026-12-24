import type { JobTypeValue } from "@ngomten/shared";
import type { StatusTone } from "$lib/components/StatusBadge.svelte";

/** The server's background work in words (dashboard: Sedang diproses; Admin aplikasi: Antrean proses). */
const JOB_LABEL: Record<JobTypeValue, string> = {
  "content.process": "Proses konten", "content.bedah": "Bedah artikel", "content.regenerate": "Buat ulang konten",
  "media.download": "Ambil media", "media.import": "Ambil video tambahan", "media.normalize": "Normalisasi media", "media.slim": "Perkecil video", "media.join": "Gabung video & foto", "media.frames": "Ambil gambar dari video", "media.transcribe": "Buat subtitle",
  "video.render": "Render video", "carousel.render": "Render carousel", "caption.generate": "Buat caption", "metadata.resolve": "Cari metadata", "lyrics.resolve": "Cari lirik",
  "source-monitor.poll": "Cek sumber otomatis", "weekly-releases.poll": "Jadwal Rilis minggu ini", "weekly-releases.create": "Rilis minggu ini",
  "publication.instagram": "Publikasi ke Instagram", "publication.facebook": "Publikasi ke Facebook", "publication.tiktok": "Publikasi ke TikTok",
};
export const jobLabel = (type: string) => (JOB_LABEL as Record<string, string>)[type] ?? type;

const JOB_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  pending: { label: "Menunggu", tone: "neutral" }, locked: { label: "Diambil", tone: "neutral" }, running: { label: "Berjalan", tone: "info" },
  completed: { label: "Selesai", tone: "success" }, failed: { label: "Gagal", tone: "danger" },
};
export const jobStatus = (status: string) => JOB_STATUS[status] ?? { label: status, tone: "neutral" as StatusTone };
