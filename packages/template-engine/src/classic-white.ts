import type { TemplateDefinition } from "./index";

export type ClassicWhiteVariant = "classic" | "headline-first" | "photo-focus" | "editorial-summary";

export const CLASSIC_WHITE_VARIANTS = [
  { id: "classic", name: "Mokultur Classic White", mediaShare: 0.46, showSubtitle: false },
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
  name: "Mokultur Classic White (Images)",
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

export const MOKULTUR_SPOTLIGHT_IMAGES: TemplateDefinition = {
  ...MOKULTUR_WHITE_IMAGES,
  id: "tmpl_mokultur_spotlight_images",
  slug: "mokultur-spotlight-images",
  name: "Mokultur Pop Culture Spotlight (Images)",
  slideTypes: Object.fromEntries(Object.entries(MOKULTUR_WHITE_IMAGES.slideTypes!).map(([key, value]) => [key, {
    ...value,
    fields: [...value.fields, { key: "secondaryImage", label: "Foto inset (opsional)", type: "asset" as const }],
  }])),
};
