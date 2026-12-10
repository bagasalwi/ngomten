import { paletteFromLogoPixels, type SetupPalette } from "@ngomten/template-engine";

/**
 * "Dari logo" (Siapkan workspace): a palette read from an uploaded logo. The logo is drawn small
 * on a canvas (same origin, so its pixels can be read) and its opaque pixels go to
 * paletteFromLogoPixels. Null when the logo has no vivid colour or cannot be read.
 */
export async function logoPalette(url: string, size = 96): Promise<SetupPalette["colors"] | null> {
  const image = new Image();
  image.decoding = "async";
  image.src = url;
  await image.decode();
  const scale = Math.min(1, size / Math.max(image.naturalWidth || size, image.naturalHeight || size));
  const width = Math.max(1, Math.round((image.naturalWidth || size) * scale));
  const height = Math.max(1, Math.round((image.naturalHeight || size) * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const pixels: Array<[number, number, number]> = [];
  for (let at = 0; at < data.length; at += 4) if (data[at + 3] >= 200) pixels.push([data[at], data[at + 1], data[at + 2]]);
  return paletteFromLogoPixels(pixels);
}
