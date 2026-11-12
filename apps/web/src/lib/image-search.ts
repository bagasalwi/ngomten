/**
 * "Cari gambar" in the editors (12 Nov 2026): the two calls the image picker makes. Pictures from
 * the web for the page being edited, and the picked one joining the content's images (the server
 * downloads it and keeps where it came from; the caption credits it once a design uses it).
 */
import type { FoundImage } from "@mokusocial/shared";

export interface ImageSearchAnswer { query: string; byAI: boolean; images: FoundImage[]; message?: string }

async function post(path: string, body: unknown, failure: string): Promise<any> {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Koneksi terputus. Coba lagi.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof payload?.error === "string" && payload.error ? payload.error : failure);
  return payload;
}

/** Pictures for the words; without `query` the AI writes them from the page (`title`, `subtitle`) and the content. */
export async function findWebImages(contentId: string, input: { query?: string; title?: string; subtitle?: string }): Promise<ImageSearchAnswer> {
  const payload = await post(`/api/content/${contentId}/image-search`, input, "Pencarian gambar gagal. Coba lagi.");
  return { query: String(payload?.query || ""), byAI: Boolean(payload?.byAI), images: Array.isArray(payload?.images) ? payload.images : [], message: typeof payload?.message === "string" ? payload.message : undefined };
}

/** The picked picture as an image of the content (the asset). */
export async function importWebImage(contentId: string, image: Pick<FoundImage, "url" | "pageUrl" | "pageTitle" | "description">): Promise<any> {
  const payload = await post(`/api/content/${contentId}/assets/web`, { url: image.url, pageUrl: image.pageUrl, title: image.pageTitle || image.description }, "Gambar ini tidak bisa diambil. Coba gambar lain.");
  return payload.asset;
}
