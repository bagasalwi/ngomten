import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";

/**
 * Bundled static TTFs (SIL OFL 1.1, see fonts/*-LICENSE.txt): Inter, plus the Music lyric fonts
 * (fonts/LYRICS-FONTS.txt) that the editor preview loads as WOFF2 built from the same files.
 */
export const BUNDLED_LIBASS_FONTS_DIR = fileURLToPath(new URL("../fonts", import.meta.url));

let cached: Promise<string | undefined> | undefined;

async function hasFontFiles(dir: string): Promise<boolean> {
  try {
    return (await fs.readdir(dir)).some(name => /\.(ttf|otf|ttc)$/i.test(name));
  } catch {
    return false;
  }
}

/**
 * Directory of fonts libass should load when burning ASS subtitles/lyrics
 * (pass to `assFilter(path, fontsDir)` from @mokusocial/template-engine).
 * libass cannot read .woff2 and handles variable fonts poorly, so this holds static TTFs: Inter
 * (Regular, SemiBold, Bold, ExtraBold, Black) and Regular + Bold of each lyric font. Fonts here
 * are matched by name only; glyphs a font lacks (Japanese in Inter) still come from fontconfig.
 * `LIBASS_FONTS_DIR` overrides the bundled directory. Returns undefined when no font
 * files are found, so libass falls back to system fonts instead of failing the render.
 */
export function getLibassFontsDir(): Promise<string | undefined> {
  cached ??= (async () => {
    for (const dir of [process.env.LIBASS_FONTS_DIR, BUNDLED_LIBASS_FONTS_DIR]) {
      if (dir && await hasFontFiles(dir)) return dir;
    }
    console.warn("[libass-fonts] No TTF/OTF fonts found; libass will use system fonts.");
    return undefined;
  })();
  return cached;
}
