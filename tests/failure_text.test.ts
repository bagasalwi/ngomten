import { describe, expect, test } from "bun:test";
import { failureText } from "../apps/web/src/lib/failure-text";

/** A failed import says what happened in Indonesian; the server's own words are one click away (23 Dec 2026). */
const importing = (message: string | null, sourceType = "x") => failureText(message, { sourceType, importing: true });

describe("why a link could not be imported", () => {
  test("a refused download names the platform, not the address", () => {
    const raw = "Failed to download media from https://video.twimg.com/ext_tw_video/2/pu/vid/avc1/720x1280/a.mp4?tag=14: 403 Forbidden";
    expect(importing(raw)).toEqual({ text: "Video atau foto dari X tidak bisa diambil. X menolak permintaan dari server.", detail: raw });
    expect(importing("ERROR: [youtube] k5ZEaHo37A4: Sign in to confirm you’re not a bot. Use --cookies-from-browser", "youtube").text).toBe("Video atau foto dari YouTube tidak bisa diambil. YouTube menolak permintaan dari server.");
  });
  test("gone, busy, and a lost connection are told apart", () => {
    expect(importing("Failed to download media from https://a.b/c.mp4: 404 Not Found", "tiktok").text).toContain("Post atau file di TikTok sudah tidak ada, atau tidak publik.");
    expect(importing("ERROR: [facebook] 1: This video is no longer available", "facebook").text).toContain("sudah tidak ada");
    expect(importing("Failed to download media from https://a.b/c.mp4: 503 Service Unavailable").text).toContain("X sedang sibuk atau bermasalah.");
    // A number inside the address is not the answer.
    expect(importing("Failed to download media from https://video.twimg.com/ext_tw_video/503/404/a.mp4: 403 Forbidden").text).toContain("X menolak permintaan dari server.");
    expect(importing("Failed to download media from https://a.b/c.mp4: 429 Too Many Requests").text).toContain("X sedang sibuk atau bermasalah.");
    for (const lost of ["fetch failed", "The operation timed out.", "connect ECONNRESET 104.244.42.1:443", "The operation was aborted"]) expect(importing(lost).text).toContain("Koneksi ke X terputus.");
  });
  test("what we wrote ourselves is shown as it is", () => {
    for (const ours of [
      "Media terlalu besar. Batas impor adalah 300 MB.", "Video di post X ini tidak bisa di-download dari server.", "Link video tidak didukung.",
      "Playlist dan live stream tidak didukung. Gunakan link ke satu video yang sudah selesai.", "Format video dari sumber tidak didukung.",
      "yt-dlp belum terpasang di server, jadi video dari link ini tidak bisa di-download. App Admin: jalankan deploy/install-yt-dlp.sh atau isi YT_DLP_PATH (lihat Status sistem).",
      "Source tidak dapat diproses.", "Batas unggah adalah 500 MB. Buka lagi di editor setelah diperkecil.", "Ekspor belum selesai, elemen video masih disiapkan.", "File dari sumber tidak berisi video yang dapat diproses.",
    ]) expect(importing(ours)).toEqual({ text: ours, detail: null });
  });
  test("an unknown source, no message, and a failure after the import", () => {
    expect(importing(null, "")).toEqual({ text: "Video atau foto dari link ini tidak bisa diambil.", detail: null });
    expect(importing("Media response has no body", "article").text).toBe("Video atau foto dari link ini tidak bisa diambil.");
    const after = failureText("ffmpeg exited with code 1", { sourceType: "x", importing: false });
    expect(after).toEqual({ text: "Medianya sudah diambil, tetapi gagal diproses di server.", detail: "ffmpeg exited with code 1" });
  });
});
