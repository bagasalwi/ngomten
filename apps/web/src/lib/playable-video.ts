/**
 * The storage URL an editor <video> should play for a source asset. HEVC sources get an H.264 copy
 * from the worker (`metadata.browserPreview`, see @mokusocial/media-processing browser-preview);
 * until it exists, or for H.264 sources, the original plays. Renders always read the original.
 */
export function playableVideoKey(asset: { storageKey: string; metadata?: any } | null | undefined): string | undefined {
  if (!asset) return undefined;
  const preview = asset.metadata?.browserPreview;
  return preview?.status === "ready" && typeof preview.storageKey === "string" && preview.storageKey ? preview.storageKey : asset.storageKey;
}

export function playableVideoSrc(asset: { storageKey: string; metadata?: any } | null | undefined): string {
  const key = playableVideoKey(asset);
  return key ? `/api/storage/${key}` : "";
}
