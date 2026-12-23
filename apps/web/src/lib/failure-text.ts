/**
 * Why a content could not be prepared, in the app's own words.
 *
 * The worker keeps an error as it came. Ours are written for people ("Media terlalu besar. Batas
 * impor adalah 300 MB.") and pass through. The rest is what a website, yt-dlp or ffmpeg answered,
 * in English and often with a long address: that becomes one plain sentence, and the original goes
 * to `detail`, for whoever wants to see it.
 */
export type FailureText = { text: string; detail: string | null };

const PLATFORM: Record<string, string> = { x: "X", twitter: "X", youtube: "YouTube", tiktok: "TikTok", facebook: "Facebook", instagram: "Instagram" };

/** Words, codes and addresses our own messages never use. */
const TECHNICAL = /https?:\/\/|^\s*(?:\w*Error|WARNING)\b\s*:|\b(?:failed|cannot|could not|unable to|unexpected|undefined|not found|timed? ?out|aborted|forbidden|unauthori[sz]ed|sign in|log in|no body|unsupported|exited|exit code|is required|ECONN\w*|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ENOENT|EPIPE)\b/i;

/** In this order: "503 Service Unavailable" is busy, not gone. */
const REASONS: Array<[RegExp, (from: string) => string]> = [
  [/\b(?:429|5\d\d)\b|too many requests|bad gateway/i, (from) => `${from} sedang sibuk atau bermasalah.`],
  [/\b(?:404|410)\b|not found|no longer|unavailable|been removed|deleted/i, (from) => `Post atau file di ${from} sudah tidak ada, atau tidak publik.`],
  [/\b(?:401|403)\b|forbidden|unauthori[sz]ed|sign in|log in|cookies|private|not a bot/i, (from) => `${from} menolak permintaan dari server.`],
  [/timed? ?out|aborted|network|socket|fetch failed|connection|\b(?:ECONN\w*|ENOTFOUND|EAI_AGAIN|EPIPE)\b/i, (from) => `Koneksi ke ${from} terputus.`],
];

/** `importing`: the media still had to come from the link; otherwise it was here and could not be processed. */
export function failureText(message: string | null | undefined, { sourceType, importing }: { sourceType?: string | null; importing: boolean }): FailureText {
  const raw = (message || "").trim();
  const from = PLATFORM[String(sourceType || "").toLowerCase()];
  const general = importing ? `Video atau foto dari ${from ?? "link ini"} tidak bisa diambil.` : "Medianya sudah diambil, tetapi gagal diproses di server.";
  if (!raw) return { text: general, detail: null };
  if (!TECHNICAL.test(raw)) return { text: raw, detail: null };
  // Without the addresses: the numbers in them are not answers.
  const words = raw.replace(/https?:\/\/\S+/g, " ");
  const reason = importing ? REASONS.find(([pattern]) => pattern.test(words))?.[1](from ?? "Situs sumbernya") : undefined;
  return { text: reason ? `${general} ${reason}` : general, detail: raw };
}
