/**
 * Sends a large file in pieces (the site sits behind Cloudflare, which refuses request bodies
 * over 100 MB) and answers the upload id that POST /api/content or /api/social/uploads accept.
 * Each piece is retried a few times, so a short network drop does not lose the whole upload.
 */
export const CHUNKED_FROM_BYTES = 64 * 1024 * 1024;

export class UploadAbort extends Error {}

export async function uploadInPieces(file: File, onProgress?: (sent: number, total: number) => void, signal?: AbortSignal): Promise<string> {
  const started = await fetch("/api/uploads", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: JSON.stringify({ name: file.name, type: file.type, size: file.size }),
  });
  const start = await started.json().catch(() => ({}));
  if (!started.ok) throw new Error(start.error || "Unggahan tidak bisa dimulai.");
  const id: string = start.id;
  const chunkSize: number = start.chunkSize;
  let offset = 0;
  onProgress?.(0, file.size);
  try {
    while (offset < file.size) {
      const piece = file.slice(offset, Math.min(offset + chunkSize, file.size));
      let attempt = 0;
      for (;;) {
        try {
          const response = await fetch(`/api/uploads/${id}`, { method: "PUT", body: piece, signal, headers: { "X-Upload-Offset": String(offset) } });
          const body = await response.json().catch(() => ({}));
          if (response.ok) { offset = body.received; break; }
          // The server already has a different amount (a retried piece): continue from there.
          if (response.status === 409 && typeof body.received === "number") { offset = body.received; break; }
          if (response.status < 500) throw new UploadAbort(body.error || "Potongan file ditolak.");
          throw new Error(body.error || `HTTP ${response.status}`);
        } catch (error) {
          if (error instanceof UploadAbort || signal?.aborted || ++attempt >= 5) throw error;
          await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
        }
      }
      onProgress?.(offset, file.size);
    }
    return id;
  } catch (error) {
    fetch(`/api/uploads/${id}`, { method: "DELETE" }).catch(() => {});
    throw error instanceof UploadAbort || signal?.aborted ? error : new Error("Koneksi terputus saat mengunggah. Coba lagi.");
  }
}
