import type { TemplateDefinition } from "./index";

export type ClassicWhiteVariant = "classic" | "headline-first" | "photo-focus" | "editorial-summary";

export const CLASSIC_WHITE_VARIANTS = [
  { id: "classic", name: "Classic White", mediaShare: 0.46, showSubtitle: false },
  { id: "headline-first", name: "Classic White — Headline First", mediaShare: 0.4, showSubtitle: false },
  { id: "photo-focus", name: "Classic White — Photo Focus", mediaShare: 0.56, showSubtitle: false },
  { id: "editorial-summary", name: "Classic White — Editorial Summary", mediaShare: 0.36, showSubtitle: true },
] as const satisfies ReadonlyArray<{
  id: ClassicWhiteVariant;
  name: string;
  mediaShare: number;
  showSubtitle: boolean;
}>;

export function getClassicWhiteVariant(id?: string) {
  return CLASSIC_WHITE_VARIANTS.find((variant) => variant.id === id) ?? CLASSIC_WHITE_VARIANTS[0];
}

export const MOKULTUR_WHITE_IMAGES: TemplateDefinition = {
  id: "tmpl_mokultur_white_images",
  slug: "mokultur-white-images",
  name: "Classic White (Images)",
  type: "carousel",
  renderer: "html",
  dimensions: { width: 1080, height: 1350 },
  slideTypes: {
    cover: {
      type: "cover",
      name: "Classic White Cover",
      description: "Classic White hero image with category, headline, and source credit.",
      defaultContent: { badge: "KULTUR", title: "Judul Berita", image: "", source: "" },
      fields: [
        { key: "badge", label: "Category Badge", type: "text", default: "KULTUR" },
        { key: "title", label: "Headline", type: "textarea", required: true },
        { key: "image", label: "Image", type: "asset", required: true },
        { key: "source", label: "Source Attribution", type: "text" },
      ],
    },
    textImage: {
      type: "textImage",
      name: "Classic White Editorial",
      description: "Classic White image with an editorial explanation and source credit.",
      defaultContent: { badge: "KULTUR", heading: "Dinamika Narasi", body: "", image: "", source: "" },
      fields: [
        { key: "badge", label: "Category Badge", type: "text", default: "KULTUR" },
        { key: "heading", label: "Heading", type: "text", required: true },
        { key: "body", label: "Summary", type: "textarea" },
        { key: "image", label: "Image", type: "asset", required: true },
        { key: "source", label: "Source Attribution", type: "text" },
      ],
    },
    fullImage: {
      type: "fullImage",
      name: "Full Image",
      description: "Full-bleed image slide with an optional headline or source overlay.",
      defaultContent: { image: "", cropX: 50, cropY: 50, overlay: "none", headline: "", source: "" },
      fields: [
        { key: "image", label: "Image", type: "asset", required: true },
        { key: "overlay", label: "Overlay", type: "select", options: ["none", "headline", "credit", "headline-credit"], default: "none" },
        { key: "headline", label: "Headline", type: "text" },
        { key: "source", label: "Source Attribution", type: "text" },
      ],
    },
  },
};

/** Cover, text + photo and full image: the pages every image design shares. */
export const IMAGE_BASE_SLIDE_TYPES = MOKULTUR_WHITE_IMAGES.slideTypes!;

const asset = (key: string, label: string, required = false) => ({ key, label, type: "asset" as const, ...(required ? { required: true } : {}) });
/** Classic White's extra page layouts (see classic-layouts.ts); the other designs keep the base three. */
export const CLASSIC_PAGE_SLIDE_TYPES: NonNullable<TemplateDefinition["slideTypes"]> = {
  twoImage: { type: "twoImage", name: "Dua foto", description: "Two stacked photos with a short title.", defaultContent: { badge: "KULTUR", heading: "", image: "", secondaryImage: "", source: "" }, fields: [{ key: "heading", label: "Heading", type: "text" }, asset("image", "Foto 1", true), asset("secondaryImage", "Foto 2"), { key: "source", label: "Source Attribution", type: "text" }] },
  grid4: { type: "grid4", name: "Grid 4 foto", description: "Four photos in a 2×2 grid with a short title.", defaultContent: { badge: "KULTUR", heading: "", image: "", secondaryImage: "", tertiaryImage: "", quaternaryImage: "", source: "" }, fields: [{ key: "heading", label: "Heading", type: "text" }, asset("image", "Foto 1", true), asset("secondaryImage", "Foto 2"), asset("tertiaryImage", "Foto 3"), asset("quaternaryImage", "Foto 4"), { key: "source", label: "Source Attribution", type: "text" }] },
  imageCaption: { type: "imageCaption", name: "Foto + caption", description: "One large photo with a caption under it.", defaultContent: { heading: "", body: "", image: "", source: "" }, fields: [asset("image", "Foto", true), { key: "heading", label: "Heading", type: "text" }, { key: "body", label: "Caption", type: "textarea" }, { key: "source", label: "Source Attribution", type: "text" }] },
  quote: { type: "quote", name: "Kutipan", description: "A large quote with who said it.", defaultContent: { quote: "", author: "", note: "", image: "", source: "" }, fields: [{ key: "quote", label: "Quote", type: "textarea", required: true }, { key: "author", label: "Speaker", type: "text" }, { key: "note", label: "Context", type: "text" }, asset("image", "Foto pembicara"), { key: "source", label: "Source Attribution", type: "text" }] },
  textOnly: { type: "textOnly", name: "Teks saja", description: "A title and paragraphs or points, no photo.", defaultContent: { badge: "KULTUR", heading: "", body: "", source: "" }, fields: [{ key: "heading", label: "Heading", type: "text" }, { key: "body", label: "Body", type: "textarea" }, { key: "source", label: "Source Attribution", type: "text" }] },
  closing: { type: "closing", name: "Penutup", description: "Logo, a call to action and the handle.", defaultContent: { cta: "Ikuti untuk kabar berikutnya", handle: "" }, fields: [{ key: "cta", label: "Call to action", type: "text" }, { key: "handle", label: "Handle", type: "text" }] },
};

export const MOKULTUR_SPOTLIGHT_IMAGES: TemplateDefinition = {
  ...MOKULTUR_WHITE_IMAGES,
  id: "tmpl_mokultur_spotlight_images",
  slug: "mokultur-spotlight-images",
  name: "Pop Culture Spotlight (Images)",
  slideTypes: Object.fromEntries(Object.entries(IMAGE_BASE_SLIDE_TYPES).map(([key, value]) => [key, {
    ...value,
    fields: [...value.fields, { key: "secondaryImage", label: "Foto inset (opsional)", type: "asset" as const }],
  }])),
};

// Classic White alone gets the extra layouts. The templates above spread it, so they set
// IMAGE_BASE_SLIDE_TYPES themselves; this replaces only Classic White's own list.
MOKULTUR_WHITE_IMAGES.slideTypes = { ...IMAGE_BASE_SLIDE_TYPES, ...CLASSIC_PAGE_SLIDE_TYPES };
