export const PREVIEW_BASE_WIDTH = 360;

/** Skala kanvas logis ke lebar container. Tidak pernah membesar melebihi 1. */
export function previewScale(containerWidth: number, baseWidth = PREVIEW_BASE_WIDTH): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return 1;
  return Math.min(1, containerWidth / baseWidth);
}
