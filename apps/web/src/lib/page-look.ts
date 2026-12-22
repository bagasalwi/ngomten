/**
 * The look a page passes on (CarouselEditor's "Tambah halaman" and "Pakai di semua halaman", and the
 * Android app's Tambah halaman through the preview kit). No $lib imports: the kit bundles it.
 */

/** A page's look for a page of another kind: everything but its element positions and title size. */
export function lookForOtherPage(styleOverrides: Record<string, any>): Record<string, any> {
  const look: Record<string, any> = JSON.parse(JSON.stringify(styleOverrides || {}));
  const { elementOffsets: _offsets, ...lookElsewhere } = look;
  const { fontSize: _size, autoFit: _fit, ...headlineElsewhere } = look.headline || {};
  if (look.headline) lookElsewhere.headline = headlineElsewhere;
  return lookElsewhere;
}

/**
 * What a new Stiker kit page takes from the open one: theme, rubrik, logo, emphasis, corners, the
 * rubrik tag as styled, and each text's font and emphasis (not its size or colour: a Berita cover's
 * white title on a photo would vanish on a kertas page).
 */
const KIT_PAGE_KEYS = ["mkTheme", "mkRubrik", "mkRubrikName", "mkLogo", "mkEmphasis", "categoryVisible", "backgroundColor", "logoVisible", "logoScale", "logoPosition", "mediaRadius", "mediaFit", "category"];
// Not the emphasis colour either: a yellow word chosen for a photo is unreadable on kertas.
const KIT_TEXT_KEYS = ["fontFamily", "emphasisBackgroundEnabled", "emphasisBackgroundColor", "emphasisWeight"];
export function kitLookForNewPage(styleOverrides: Record<string, any>, keys: readonly string[] = KIT_PAGE_KEYS): Record<string, any> {
  const from: Record<string, any> = JSON.parse(JSON.stringify(styleOverrides || {}));
  const look: Record<string, any> = Object.fromEntries(keys.filter((key) => from[key] !== undefined).map((key) => [key, from[key]]));
  for (const part of ["headline", "summary", "source"]) {
    const kept = Object.fromEntries(KIT_TEXT_KEYS.filter((key) => from[part]?.[key] !== undefined).map((key) => [key, from[part][key]]));
    if (Object.keys(kept).length) look[part] = kept;
  }
  return look;
}

/** What a new Cahaya page takes from the open one: the same idea, without its arrangement (chPage). */
const CAHAYA_PAGE_KEYS = ["chTheme", "chRubrik", "chRubrikName", "chLogo", "categoryVisible", "logoVisible", "logoScale", "logoPosition", "mediaFit"];
/** And a new Arcade page (its arrangement is arPage). */
const ARCADE_PAGE_KEYS = ["arRubrik", "arRubrikName", "categoryVisible", "logoVisible", "logoScale", "logoPosition", "mediaFit"];

/**
 * The page style a page added after the open one starts with (null: none, the template's look):
 * Kutipan + Gambar and Judul Foto take the open page's look without its title size and positions,
 * the Stiker kit, Cahaya and Arcade their page choices and fonts.
 */
export function pageLookForNewPage(design: string | null | undefined, styleOverrides: Record<string, any> | null | undefined): Record<string, any> | null {
  if (!styleOverrides) return null;
  return design === "clean" ? lookForOtherPage(styleOverrides) : design === "stiker" ? kitLookForNewPage(styleOverrides) : design === "cahaya" ? kitLookForNewPage(styleOverrides, CAHAYA_PAGE_KEYS)
    : design === "arcade" ? kitLookForNewPage(styleOverrides, ARCADE_PAGE_KEYS) : null;
}
