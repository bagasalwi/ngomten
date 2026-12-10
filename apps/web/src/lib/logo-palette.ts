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

async function drawLogo(url: string, longest: number) {
  const image = new Image();
  image.decoding = "async";
  image.src = url;
  await image.decode();
  const natural = Math.max(image.naturalWidth || longest, image.naturalHeight || longest);
  const scale = Math.min(longest / natural, 1) || 1;
  const width = Math.max(1, Math.round((image.naturalWidth || longest) * scale));
  const height = Math.max(1, Math.round((image.naturalHeight || longest) * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas tidak tersedia.");
  context.drawImage(image, 0, 0, width, height);
  return { canvas, context, width, height };
}

const channel = (value: number) => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminanceOf = (r: number, g: number, b: number) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

/**
 * How a logo reads on a dark page. "hilang": a logo with a transparent background whose own
 * colours are mostly too dark to see on near-black (it needs a version for dark backgrounds);
 * "terlihat": it shows; null when it cannot be read. A logo without transparency carries its own
 * background, so it always counts as "terlihat".
 */
export async function logoOnDark(url: string): Promise<"hilang" | "terlihat" | null> {
  try {
    const { context, width, height } = await drawLogo(url, 96);
    const { data } = context.getImageData(0, 0, width, height);
    let opaque = 0, transparent = 0, hidden = 0;
    const page = luminanceOf(23, 23, 23);
    for (let at = 0; at < data.length; at += 4) {
      if (data[at + 3] < 40) { transparent++; continue; }
      if (data[at + 3] < 200) continue;
      opaque++;
      const lum = luminanceOf(data[at], data[at + 1], data[at + 2]);
      if ((Math.max(lum, page) + 0.05) / (Math.min(lum, page) + 0.05) < 2.2) hidden++;
    }
    if (!opaque) return null;
    if (transparent / (data.length / 4) < 0.08) return "terlihat";
    return hidden / opaque > 0.6 ? "hilang" : "terlihat";
  } catch {
    return null;
  }
}

/**
 * A version of a logo for dark backgrounds, as a PNG file: the parts that would vanish on a dark
 * page (dark colours) turn white, every other colour and the transparency stay. A one-colour dark
 * logo becomes white; a colourful logo keeps its colours and only its dark outline or text lightens.
 */
export async function lightLogoFile(url: string, name = "logo-terang.png"): Promise<File> {
  const { canvas, context, width, height } = await drawLogo(url, 1200);
  const pixels = context.getImageData(0, 0, width, height);
  const page = luminanceOf(23, 23, 23);
  const { data } = pixels;
  for (let at = 0; at < data.length; at += 4) {
    if (!data[at + 3]) continue;
    const lum = luminanceOf(data[at], data[at + 1], data[at + 2]);
    if ((Math.max(lum, page) + 0.05) / (Math.min(lum, page) + 0.05) < 2.2) { data[at] = 255; data[at + 1] = 255; data[at + 2] = 255; }
  }
  context.putImageData(pixels, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Versi terang gagal dibuat.");
  return new File([blob], name, { type: "image/png" });
}
