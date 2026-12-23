/**
 * Whether an X link gave usable media (20 Dec 2026). A post that cannot be opened, or whose video
 * cannot be downloaded, used to become an image post with whatever was at hand (a stock photo and
 * made-up text, or only the post's photos). Now nothing is saved: the import stops with this
 * message and the content page asks the person what the content is (SourceMediaMissing).
 */
export interface XMediaCheck {
  /** Why the post could not be read (the adapter's message), or null when it was read. */
  unreadable: string | null;
  /** Files the direct X download got (fxtwitter files, then yt-dlp). */
  downloaded: ReadonlyArray<{ type: string }>;
  /** What the post lists (fxtwitter), downloaded one by one when the direct download got nothing. */
  listed: ReadonlyArray<{ type: string }>;
}

/** The reason to stop and ask, or null when the link's media can be used. */
export function missingXMedia({ unreadable, downloaded, listed }: XMediaCheck): string | null {
  if (downloaded.length === 0 && listed.length === 0) {
    return unreadable || "Post X ini tidak berisi video atau foto.";
  }
  const listsVideo = listed.some((media) => media.type === "video");
  if (listsVideo && downloaded.length > 0 && !downloaded.some((media) => media.type === "video")) {
    return "Video di post X ini tidak bisa di-download dari server.";
  }
  return null;
}
