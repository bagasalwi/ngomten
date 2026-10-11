import { EDITORIAL_FONT_OPTIONS, validateBrandKit, type BrandKitRecord } from "@mokusocial/template-engine";

export const fontLabel = (id: string) => EDITORIAL_FONT_OPTIONS.find((font) => font.id === id)?.label || id;
export const fontStack = (id: string) => EDITORIAL_FONT_OPTIONS.find((font) => font.id === id)?.value || EDITORIAL_FONT_OPTIONS[0].value;

export const LOGO_LABELS: Record<string, string> = { mokultur: "Mokultur", ngobrolin: "Ngobrolin Kultur", dual: "Mokultur + Ngobrolin", custom: "Logo unggahan" };
export const FOOTER_LABELS: Record<string, string> = { "official-socials": "Media sosial resmi", "logo-single": "Logo Mokultur", text: "Teks", custom: "Gambar unggahan", none: "Tanpa footer" };

/** Kits for pickers; rows with an invalid config are skipped rather than applied. */
export async function loadBrandKits(fetcher: typeof fetch = fetch): Promise<BrandKitRecord[]> {
  const response = await fetcher("/api/brand-kits");
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Brand kit gagal dimuat.");
  return Array.isArray(body.kits) ? body.kits.filter((kit: any) => kit && typeof kit.id === "string" && !validateBrandKit(kit.config)) : [];
}

/** Uploads a logo or footer through the existing branding endpoint; returns the storage URL kits accept. */
export async function uploadBrandingImage(file: File, category: "logo" | "footer"): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("category", category);
  const response = await fetch("/api/branding/upload", { method: "POST", body: form });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || body.error || "Gagal mengunggah gambar.");
  return `/api/storage/${body.storageKey}`;
}
