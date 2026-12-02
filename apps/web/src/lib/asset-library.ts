/**
 * Pustaka in the editors' image picker: the workspace's reusable pictures, and the call that
 * copies a picked one into the content's images (the editor then uses it like an upload).
 */
export interface LibraryImage { id: string; name: string; url: string; thumbnailUrl: string; folder: string | null }

async function answer(response: Response, failure: string): Promise<any> {
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof payload?.error === "string" && payload.error ? payload.error : typeof payload?.message === "string" && payload.message ? payload.message : failure);
  return payload;
}

/** Pictures of Pustaka, newest first; `q` narrows by file name. */
export async function listLibraryImages(q = ""): Promise<LibraryImage[]> {
  const params = new URLSearchParams({ type: "image", limit: "60" });
  if (q.trim()) params.set("q", q.trim());
  let response: Response;
  try {
    response = await fetch(`/api/library?${params}`);
  } catch {
    throw new Error("Koneksi terputus. Coba lagi.");
  }
  const payload = await answer(response, "Pustaka belum bisa dibuka. Coba lagi.");
  return Array.isArray(payload?.items) ? payload.items : [];
}

/** The Pustaka picture as an image of the content (the asset). */
export async function importLibraryImage(contentId: string, libraryAssetId: string): Promise<any> {
  let response: Response;
  try {
    response = await fetch(`/api/content/${encodeURIComponent(contentId)}/assets/library`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ libraryAssetId }) });
  } catch {
    throw new Error("Koneksi terputus. Coba lagi.");
  }
  return (await answer(response, "Gambar ini belum bisa dipakai. Coba lagi.")).asset;
}
