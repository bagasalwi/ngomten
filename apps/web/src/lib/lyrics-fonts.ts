/**
 * Loads a Music lyric font in the browser only when an output uses it (the Japanese fonts are
 * about 1 MB per weight). The WOFF2 files are built from the same TTFs libass burns in, see
 * packages/template-engine/src/lyrics-fonts.ts. Call from onMount or event handlers only.
 */
import { CJK_CHAR, lyricsFontFaceCss, lyricsFontsNeeded } from "@mokusocial/template-engine";

const loading = new Map<string, Promise<void>>();

export function loadLyricsFont(family: string): Promise<void> {
  const css = lyricsFontFaceCss(family);
  if (!css || typeof document === "undefined") return Promise.resolve();
  let pending = loading.get(family);
  if (!pending) {
    const style = document.createElement("style");
    style.dataset.lyricsFont = family;
    style.textContent = css;
    document.head.appendChild(style);
    pending = Promise.all([400, 700].map((weight) => document.fonts.load(`${weight} 40px '${family}'`, "夜Aa"))).then(() => undefined, () => undefined);
    loading.set(family, pending);
  }
  return pending;
}

/** The lyric font and, for a Latin font on Japanese lyrics, the Japanese fallback. */
export function loadLyricsFonts(family: string, texts: string[] = []): Promise<void> {
  const japanese = texts.some((text) => CJK_CHAR.test(text));
  return Promise.all(lyricsFontsNeeded(family, japanese).map(loadLyricsFont)).then(() => undefined);
}
