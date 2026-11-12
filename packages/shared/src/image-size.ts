/**
 * "Cari gambar": which loaded pictures the picker offers and which it marks HD. Pure and without
 * imports (the picker runs in the browser; the shared index also holds server-only modules).
 */

/** A loaded picture worth offering: not a thumbnail, and not a banner or a strip. */
export function worthOffering(size: { width: number; height: number }): boolean {
  const ratio = size.width / Math.max(size.height, 1);
  return size.width >= 400 && size.height >= 300 && ratio <= 2.5 && ratio >= 0.4;
}

/** Wide enough to fill a 1080 px design without being enlarged. */
export function isHdImage(size: { width: number; height: number }): boolean {
  return size.width >= 1080;
}
