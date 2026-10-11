import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";

/** Bundled static Inter TTFs (SIL OFL 1.1, see fonts/Inter-LICENSE.txt). */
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
 * libass cannot read .woff2, so this holds static Inter TTFs (Regular, SemiBold, Bold,
 * ExtraBold, Black); system fontconfig still supplies fallbacks such as Japanese glyphs.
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
