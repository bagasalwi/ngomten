export const PREVIEW_BASE_WIDTH = 360;

/**
 * Skala kanvas logis ke ruang yang tersedia. Tidak pernah membesar melebihi 1.
 * `maxHeight` (opsional) membatasi tinggi hasil, dipakai agar preview muat satu layar.
 */
export function previewScale(
  containerWidth: number,
  baseWidth = PREVIEW_BASE_WIDTH,
  maxHeight?: number,
  baseHeight?: number,
): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return 1;
  let scale = Math.min(1, containerWidth / baseWidth);
  if (maxHeight && baseHeight && Number.isFinite(maxHeight) && maxHeight > 0) {
    // Batas bawah 0.5 supaya preview tidak jadi terlalu kecil di layar pendek.
    scale = Math.min(scale, Math.max(0.5, maxHeight / baseHeight));
  }
  return scale;
}
