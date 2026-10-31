import type { PickerImage } from "$lib/components/editor/ImagePicker.svelte";

/** Content image assets as ImagePicker entries (video frames are labelled as such). */
export function pickerImages(assets: any[]): PickerImage[] {
  return (assets || []).map((asset) => ({
    id: asset.id,
    url: `/api/storage/${asset.storageKey}`,
    label: asset.role === "frame" ? "Frame video" : asset.originalFilename || "Gambar",
  }));
}

/** The content fields holding a slot's focus point and zoom: image → cropX/cropY/cropZoom, secondaryImage → secondaryCropX/… */
export function cropKeys(key: string): { x: string; y: string; zoom: string } {
  const prefix = key === "image" ? "crop" : key.replace("Image", "Crop");
  return { x: `${prefix}X`, y: `${prefix}Y`, zoom: `${prefix}Zoom` };
}
