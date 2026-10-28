/** Safe base filename from a name ("<judul konten> - <nama output>"), without an extension. */
export function fileStem(name: string, fallback: string): string {
  const stem = name.replace(/\.(mp4|webm|png|jpe?g|zip)$/i, "").normalize("NFKC")
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/g, "").slice(0, 120).trim();
  return stem || fallback;
}

/** "<content title> - <output name>", as downloads name a render (the title cut to 80 characters). */
export function renderFileStem(contentTitle: string | null | undefined, outputName: string | null | undefined, fallback: string): string {
  const title = fileStem(contentTitle || "", "").slice(0, 80).trim();
  return fileStem([title, outputName || ""].filter(Boolean).join(" - "), fallback);
}
