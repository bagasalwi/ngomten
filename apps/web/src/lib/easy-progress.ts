/**
 * Plain-language progress for a content the worker is preparing (content.process): take the
 * source, write the caption, prepare the design. Only uses what the page already polls.
 */
export type EasyStepState = "done" | "active" | "waiting" | "failed";
export interface EasyProgress {
  failed: boolean;
  title: string;
  message: string;
  steps: Array<{ id: "source" | "caption" | "design"; label: string; state: EasyStepState }>;
}

const PLATFORM: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", facebook: "Facebook", x: "X" };

export function easyProgress(
  content: { sourceType?: string | null; contentStatus?: string | null },
  assets: Array<{ role?: string | null }> = [],
  captions: unknown[] = [],
): EasyProgress {
  const status = content.contentStatus || "draft";
  const upload = content.sourceType === "upload";
  const hasSource = assets.some((asset) => asset.role === "source");
  const hasCaption = captions.length > 0;
  const sourceLabel = upload ? "Menyimpan file" : "Mengambil video";

  if (status === "ingest_failed" || status === "processing_failed") {
    const atSource = status === "ingest_failed" || !hasSource;
    return {
      failed: true,
      title: atSource ? (upload ? "File belum bisa disimpan" : "Video belum bisa diambil") : "Video belum bisa diproses",
      message: atSource && !upload
        ? "Pastikan link mengarah ke satu video publik yang masih ada (bukan siaran langsung atau konten privat), lalu coba lagi."
        : "Coba lagi sebentar lagi. Jika tetap gagal, pakai file atau link lain.",
      steps: [
        { id: "source", label: sourceLabel, state: atSource ? "failed" : "done" },
        { id: "caption", label: "Menulis caption", state: atSource ? "waiting" : "failed" },
        { id: "design", label: "Menyiapkan desain", state: "waiting" },
      ],
    };
  }

  const sourceDone = hasSource;
  const captionDone = sourceDone && hasCaption;
  const steps: EasyProgress["steps"] = [
    { id: "source", label: sourceLabel, state: sourceDone ? "done" : "active" },
    { id: "caption", label: "Menulis caption", state: captionDone ? "done" : sourceDone ? "active" : "waiting" },
    { id: "design", label: "Menyiapkan desain", state: captionDone ? "active" : "waiting" },
  ];
  const platform = PLATFORM[content.sourceType || ""];
  // "draft": the job is queued and no worker has picked it up yet.
  const message = status === "draft" && !captionDone ? "Menunggu giliran di antrean…"
    : !sourceDone ? (upload ? "Menyimpan file…" : `Mengunduh video${platform ? ` dari ${platform}` : ""}…`)
    : !captionDone ? "AI sedang menulis caption…"
    : "Menyiapkan desain dan frame video…";
  return { failed: false, title: "Menyiapkan konten…", message, steps };
}
