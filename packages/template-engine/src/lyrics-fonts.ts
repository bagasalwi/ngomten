/**
 * Fonts for Music lyrics (`lyricsFontFamily`). Every font is a local file: static Regular and Bold
 * TTFs in the libass fontsdir (apps/video-renderer/fonts) and WOFF2 copies built from the same
 * files for the editor preview (apps/web/static/fonts/lyrics), so the MP4 and the preview draw the
 * same glyphs. Rebuilt by scripts/build-lyrics-fonts.py. All SIL OFL 1.1.
 * Browser-safe: used by the editor, the API validation and the renderer.
 */
export interface LyricsFont {
  /** Stored in `lyricsFontFamily`; also the family name in the font files, CSS and ASS. */
  family: string;
  label: string;
  hint: string;
  /** Covers Japanese (kana and the Windows-31J kanji). */
  japanese: boolean;
  /**
   * CSS font size per ASS font size: libass makes winAscent + winDescent fill the ASS size, so the
   * em is unitsPerEm / (winAscent + winDescent) of it. A row is the ASS size tall in both.
   */
  assEm: number;
  /** WOFF2 file stem under /fonts/lyrics/ (`<stem>-Regular.woff2`, `<stem>-Bold.woff2`); none for Inter. */
  stem?: string;
}

/** Today's lyric font: outputs without `lyricsFontFamily` keep it and render exactly as before. */
export const LYRICS_FONT_DEFAULT = "Inter";
/** Japanese text in a font without Japanese is drawn with this one, in the preview and in libass. */
export const LYRICS_CJK_FALLBACK = "Noto Sans JP";
export const LYRICS_FONT_URL = "/fonts/lyrics";

export const LYRICS_FONTS: readonly LyricsFont[] = [
  // Inter: 2048 / (1984 + 494).
  { family: "Inter", label: "Inter (bawaan)", hint: "Huruf Jepang memakai font cadangan sistem.", japanese: false, assEm: 2048 / 2478 },
  { family: "Noto Sans JP", label: "Noto Sans JP", hint: "Sans serif bersih, huruf Jepang lengkap.", japanese: true, assEm: 1000 / 1448, stem: "NotoSansJP" },
  { family: "M PLUS Rounded 1c", label: "M PLUS Rounded 1c", hint: "Membulat dan ramah, cocok untuk anime.", japanese: true, assEm: 1000 / 1395, stem: "MPLUSRounded1c" },
  { family: "Zen Maru Gothic", label: "Zen Maru Gothic", hint: "Membulat lembut, mudah dibaca.", japanese: true, assEm: 1000 / 1448, stem: "ZenMaruGothic" },
  { family: "Noto Serif JP", label: "Noto Serif JP", hint: "Serif elegan untuk balada.", japanese: true, assEm: 1000 / 1437, stem: "NotoSerifJP" },
  { family: "Poppins", label: "Poppins", hint: "Latin geometris. Huruf Jepang memakai Noto Sans JP.", japanese: false, assEm: 1000 / 1400, stem: "Poppins" },
  { family: "Oswald", label: "Oswald", hint: "Latin tegak dan rapat. Huruf Jepang memakai Noto Sans JP.", japanese: false, assEm: 1000 / 1482, stem: "Oswald" },
];

export const LYRICS_FONT_FAMILIES = LYRICS_FONTS.map((font) => font.family);

/** The font for a stored value; anything unknown (or unset) is the default. */
export function lyricsFont(family: unknown): LyricsFont {
  return LYRICS_FONTS.find((font) => font.family === family) ?? LYRICS_FONTS[0];
}

export function isLyricsFontFamily(value: unknown): value is string {
  return typeof value === "string" && LYRICS_FONT_FAMILIES.includes(value);
}

/** `@font-face` rules (Regular + Bold) for one bundled lyric font; "" for Inter (loaded by the app). */
export function lyricsFontFaceCss(family: string, base = LYRICS_FONT_URL): string {
  const font = lyricsFont(family);
  if (!font.stem || font.family !== family) return "";
  return [400, 700].map((weight) => `@font-face{font-family:'${font.family}';src:url('${base}/${font.stem}-${weight === 700 ? "Bold" : "Regular"}.woff2') format('woff2');font-weight:${weight};font-style:normal;font-display:block}`).join("");
}

/** Families a lyric block in `family` needs: the font, plus the Japanese fallback when it lacks Japanese and the text has some. */
export function lyricsFontsNeeded(family: string, hasJapanese: boolean): string[] {
  const font = lyricsFont(family);
  const out = font.stem ? [font.family] : [];
  if (hasJapanese && !font.japanese && font.family !== LYRICS_FONT_DEFAULT) out.push(LYRICS_CJK_FALLBACK);
  return out;
}

/** CSS font-family list matching what libass draws (the fallback for Japanese runs). */
export function lyricsCssFamily(family: string): string {
  const font = lyricsFont(family);
  if (font.family === LYRICS_FONT_DEFAULT) return "Inter,sans-serif";
  return font.japanese ? `'${font.family}',sans-serif` : `'${font.family}','${LYRICS_CJK_FALLBACK}',sans-serif`;
}
