/**
 * Directory of fonts libass should load when burning ASS subtitles/lyrics
 * (pass to `assFilter(path, fontsDir)` from @mokusocial/template-engine).
 * libass cannot read .woff2, so this must hold TTF/OTF files (Inter at minimum);
 * system fontconfig still supplies fallbacks such as Japanese glyphs.
 *
 * Contract owned by the subtitles track: until it ships the Inter TTF this returns
 * undefined and libass falls back to system fonts.
 */
export async function getLibassFontsDir(): Promise<string | undefined> {
  return undefined;
}
