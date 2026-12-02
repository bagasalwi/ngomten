/**
 * Gambar tetap in the builder: the calls that turn an upload or a Pustaka picture into a picture
 * of a design (`src` is what the layer stores), and the picture's own size.
 */
export interface DesignImage { src: string; url: string; name: string }
export interface SizedDesignImage extends DesignImage { width: number; height: number }

async function send(init: RequestInit, failure: string): Promise<DesignImage> {
  let response: Response;
  try {
    response = await fetch("/api/design-images", { method: "POST", ...init });
  } catch {
    throw new Error("Koneksi terputus. Coba lagi.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.image?.src) throw new Error(typeof payload?.message === "string" && payload.message ? payload.message : typeof payload?.error === "string" && payload.error ? payload.error : failure);
  return payload.image;
}

export function uploadDesignImage(file: File): Promise<DesignImage> {
  const form = new FormData();
  form.set("file", file);
  return send({ body: form }, "Gambar gagal diunggah. Coba lagi.");
}

export const designImageFromLibrary = (libraryAssetId: string): Promise<DesignImage> =>
  send({ headers: { "Content-Type": "application/json" }, body: JSON.stringify({ libraryAssetId }) }, "Gambar ini belum bisa dipakai. Coba lagi.");

/** The picture with its own width and height (the browser reads them from the file). */
export function sized(image: DesignImage): Promise<SizedDesignImage> {
  return new Promise((resolve, reject) => {
    const probe = new Image();
    probe.onload = () => resolve({ ...image, width: probe.naturalWidth, height: probe.naturalHeight });
    probe.onerror = () => reject(new Error("Gambar tidak dapat dibuka. Coba file lain."));
    probe.src = image.url;
  });
}

/** Uploads the files one after another (the order is the page order of an imported design). */
export async function uploadDesignImages(files: File[]): Promise<SizedDesignImage[]> {
  const images: SizedDesignImage[] = [];
  for (const file of files) images.push(await sized(await uploadDesignImage(file)));
  return images;
}

/** "Poster-Promo_final.png" → "Poster Promo final": the name an imported design starts with. */
export const designNameFromFile = (filename: string) => filename.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Desain impor";
