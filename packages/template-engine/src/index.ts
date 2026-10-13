export * from "./news-poster";
import { MOKULTUR_NEWS_POSTER_IMAGES } from "./news-poster";
export * from "./single-image";
import { MOKULTUR_SINGLE_IMAGE } from "./single-image";
export * from "./cinema-images";
import { MOKULTUR_CINEMA_IMAGES, MOKULTUR_NOTES_IMAGES } from "./cinema-images";
export * from "./reels-card";
export * from "./timed-text";
export * from "./music-lyrics";
import { MUSIC_LYRICS_ID, MUSIC_LYRICS_SLUG } from "./music-lyrics";
export * from "./highlight";
import { HIGHLIGHT_ID, HIGHLIGHT_SLUG } from "./highlight";
import { REELS_CARD_DEFAULTS, REELS_CARD_ID, REELS_CARD_SLUG } from "./reels-card";
import type { CarouselSlide } from "@mokusocial/shared";
export * from "./classic-white";
export * from "./classic-white-layout";
export * from "./classic-white-reels";
export * from "./news-new";
export * from "./fact-card";
export * from "./image-slide";
import { MOKULTUR_WHITE_IMAGES, MOKULTUR_SPOTLIGHT_IMAGES } from "./classic-white";
import { MOKULTUR_NEWS_NEW_IMAGES } from "./news-new";
import { MOKULTUR_FACT_CARD_IMAGES } from "./fact-card";
export * from "./editorial-designs";
export * from "./editorial-style";
export * from "./template-defaults";
export * from "./brand-kit";
import { POP_CULTURE_REELS } from "./editorial-designs";

export interface SlideTypeDefinition {
  type: string;
  name: string;
  description: string;
  defaultContent: Record<string, unknown>;
  fields: {
    key: string;
    label: string;
    type: "text" | "textarea" | "asset" | "select" | "color";
    required?: boolean;
    options?: string[];
    default?: unknown;
  }[];
}

export interface TemplateDefinition {
  id: string;
  slug: string;
  name: string;
  type: "carousel" | "video";
  renderer: "html" | "remotion";
  dimensions: {
    width: number;
    height: number;
  };
  slideTypes?: Record<string, SlideTypeDefinition>;
}

export const MOKULTUR_EDITORIAL_V1: TemplateDefinition = {
  id: "tmpl_carousel_mokultur_v1",
  slug: "mokultur-editorial-v1",
  name: "Mokultur Editorial V1",
  type: "carousel",
  renderer: "html",
  dimensions: {
    width: 1080,
    height: 1350,
  },
  slideTypes: {
    cover: {
      type: "cover",
      name: "Cover Slide",
      description: "Hero cover slide with title, subtitle, and full poster image",
      defaultContent: {
        title: "Judul Eksplorasi",
        subtitle: "Sebuah telaah mendalam terhadap kultur dan narasi",
        badge: "KULTUR",
        image: "",
      },
      fields: [
        { key: "badge", label: "Category Badge", type: "text", default: "KULTUR" },
        { key: "title", label: "Title", type: "text", required: true },
        { key: "subtitle", label: "Subtitle", type: "textarea", required: false },
        { key: "image", label: "Cover Image", type: "asset" },
      ],
    },
    textImage: {
      type: "textImage",
      name: "Text + Image",
      description: "Editorial slide with heading, body narrative, and featured image",
      defaultContent: {
        heading: "Dinamika Narasi",
        body: "Penjelasan mendalam tentang bagaimana karakter menghadapi ketegangan antara identitas asli dan ekspektasi yang dibebankan.",
        alignment: "left",
        source: "Mokultur Archives",
        image: "",
      },
      fields: [
        { key: "heading", label: "Heading", type: "text", required: true },
        { key: "body", label: "Body Text", type: "textarea", required: true },
        { key: "image", label: "Slide Image", type: "asset" },
        {
          key: "alignment",
          label: "Text Alignment",
          type: "select",
          options: ["left", "right", "center"],
          default: "left",
        },
        { key: "source", label: "Source Attribution", type: "text" },
      ],
    },
    quote: {
      type: "quote",
      name: "Quote Slide",
      description: "Atmospheric typography slide highlighting a key dialogue or thesis",
      defaultContent: {
        quote: "“Apakah ilusi yang kita pertahankan lebih nyata daripada kenyataan yang kita takuti?”",
        author: "Satoshi Kon",
        note: "Perfect Blue (1997)",
      },
      fields: [
        { key: "quote", label: "Quote", type: "textarea", required: true },
        { key: "author", label: "Author / Speaker", type: "text", required: true },
        { key: "note", label: "Context / Work", type: "text" },
      ],
    },
    closing: {
      type: "closing",
      name: "Closing Slide",
      description: "Outro slide with call-to-action and social handle",
      defaultContent: {
        cta: "Simpan dan bagikan jika pembahasan ini membekas untukmu.",
        handle: "@mokultur",
        logo: "MOKULTUR",
      },
      fields: [
        { key: "cta", label: "Call To Action", type: "textarea", required: true },
        { key: "handle", label: "Social Handle", type: "text", default: "@mokultur" },
        { key: "logo", label: "Branding Text", type: "text", default: "MOKULTUR" },
      ],
    },
  },
};

export const MOKULTUR_REEL_V1: TemplateDefinition = {
  id: "tmpl_video_mokultur_v1",
  slug: "mokultur-reel-v1",
  name: "Mokultur Reel V1",
  type: "video",
  renderer: "remotion",
  dimensions: {
    width: 1080,
    height: 1920,
  },
};

export const NEWS_REEL_HEADLINE_ATAS: TemplateDefinition = {
  id: "tmpl_news_headline_atas",
  slug: "berita-headline-atas",
  name: "Berita: Headline Atas (News Reel)",
  type: "video",
  renderer: "remotion",
  dimensions: {
    width: 1080,
    height: 1920,
  },
};

export const NEWS_REEL_BREAKING_BAR: TemplateDefinition = {
  id: "tmpl_news_breaking_bar",
  slug: "breaking-news-bar",
  name: "Berita: Breaking News Bar (TV Style)",
  type: "video",
  renderer: "remotion",
  dimensions: {
    width: 1080,
    height: 1920,
  },
};

export const NEWS_REEL_SPLIT_CARD: TemplateDefinition = {
  id: "tmpl_news_split_card",
  slug: "split-editorial",
  name: "Berita: Split Editorial Card",
  type: "video",
  renderer: "remotion",
  dimensions: {
    width: 1080,
    height: 1920,
  },
};

export const NEWS_REEL_CINEMATIC: TemplateDefinition = {
  id: "tmpl_news_cinematic",
  slug: "fullscreen-cinematic",
  name: "Berita: Fullscreen Cinematic",
  type: "video",
  renderer: "remotion",
  dimensions: {
    width: 1080,
    height: 1920,
  },
};

export const NEWS_POST_PORTRAIT: TemplateDefinition = {
  id: "tmpl_news_post_portrait",
  slug: "berita-post-portrait",
  name: "Berita: Feed Post 4:5 (Gambar)",
  type: "carousel",
  renderer: "html",
  dimensions: {
    width: 1080,
    height: 1350,
  },
};

export interface NewsPresetConfig {
  id: string;
  name: string;
  description: string;
  aspectRatio: "9:16" | "4:5" | "1:1";
  category: string;
  categoryBg: string;
  categoryColor: string;
  headline: string;
  headlineBg?: string;
  headlineColor: string;
  headlineSize?: number;
  headlineLineHeight?: number;
  headlineLetterSpacing?: number;
  subtitle?: string;
  subtitleColor?: string;
  source?: string;
  watermark?: string;
  watermarkScale?: number;
  mediaFit?: "contain" | "cover" | "blur-backdrop";
  mediaScale?: number;
  mediaOffsetY?: number;
  blurIntensity?: number;
  layoutStyle?: "mokultur-reels-card" | "headline-top" | "breaking-bottom" | "split" | "cinematic" | "mokultur-white" | "pop-culture-spotlight" | "culture-collage";
  badgeScale?: number;

  // Universal Customization
  logoType?: "dual" | "mokultur" | "ngobrolin" | "custom" | "none";
  customLogoUrl?: string;
  logoScale?: number;
  logoPosition?: "center" | "left" | "right";
  taglineCopy?: string;
  showSubtitle?: boolean;
  footerType?: "official-socials" | "logo-single" | "text" | "custom" | "none";
  customFooterUrl?: string;
  cardBg?: string;
  cardOffsetY?: number;
}

export const NEWS_PRESETS: NewsPresetConfig[] = [
  { ...REELS_CARD_DEFAULTS, id: REELS_CARD_SLUG, name: "Mokultur Reels Card", description: "Video penuh dengan logo atas dan kartu berwaktu.", headline: "Judul **Reels Card**", aspectRatio: "9:16", mediaFit: "cover", logoType: "dual", logoPosition: "center", footerType: "official-socials", layoutStyle: REELS_CARD_SLUG },
  {
    id: "berita-headline-atas",
    name: "Headline Atas (Klasik)",
    description: "Kategori & judul tebal di atas, video di tengah dengan background blur, rangkuman di bawah.",
    aspectRatio: "9:16",
    category: "BERITA KULTUR",
    categoryBg: "#E53E3E",
    categoryColor: "#FFFFFF",
    headline: "JUDUL BERITA UTAMA YANG MENARIK PERHATIAN",
    headlineBg: "transparent",
    headlineColor: "#FFFFFF",
    headlineSize: 48,
    headlineLineHeight: 1.15,
    headlineLetterSpacing: -0.8,
    subtitle: "Rangkuman informasi penting atau konteks relevan dari sumber terpercaya.",
    subtitleColor: "#E2E8F0",
    source: "Sumber: X / Twitter",
    watermark: "MOKULTUR",
    mediaFit: "blur-backdrop",
    mediaScale: 1.0,
    mediaOffsetY: 0,
    blurIntensity: 25,
    layoutStyle: "headline-top",
    badgeScale: 1.0,
    logoType: "mokultur",
    logoScale: 0.8,
    logoPosition: "right",
    taglineCopy: "MOKULTUR NEWS",
    showSubtitle: true,
    footerType: "text",
    watermarkScale: 1.0,
  },
  {
    id: "breaking-news-bar",
    name: "Breaking News Bar (TV Style)",
    description: "Video di area atas, bar merah menyala dengan teks breaking news dan ticker berjalan di bawah.",
    aspectRatio: "9:16",
    category: "BREAKING NEWS",
    categoryBg: "#DC2626",
    categoryColor: "#FFFFFF",
    headline: "INFORMASI TERKINI DAN PERKEMBANGAN TERBARU",
    headlineBg: "#111827",
    headlineColor: "#F8FAFC",
    headlineSize: 44,
    headlineLineHeight: 1.18,
    headlineLetterSpacing: -0.8,
    subtitle: "Laporan khusus dan perkembangan penting yang sedang berlangsung.",
    subtitleColor: "#CBD5E1",
    source: "Sumber: X / Terverifikasi",
    watermark: "MOKULTUR NEWS",
    mediaFit: "contain",
    mediaScale: 1.0,
    mediaOffsetY: -120,
    blurIntensity: 30,
    layoutStyle: "breaking-bottom",
    badgeScale: 1.0,
    logoType: "mokultur",
    logoScale: 0.8,
    logoPosition: "right",
    taglineCopy: "● LIVE UPDATE",
    showSubtitle: true,
    footerType: "text",
    watermarkScale: 1.0,
  },
  {
    id: "split-editorial",
    name: "Split View Editorial",
    description: "Framing media rapi di setengah atas, kartu editorial gelap berisi ulasan di bawah.",
    aspectRatio: "9:16",
    category: "ANALISIS & TAFSIR",
    categoryBg: "#2563EB",
    categoryColor: "#FFFFFF",
    headline: "EKSPLORASI MENDALAM NARASI & MAKNA VISUAL",
    headlineBg: "transparent",
    headlineColor: "#FFFFFF",
    headlineSize: 60,
    headlineLineHeight: 1.05,
    headlineLetterSpacing: -0.8,
    subtitle: "Kupas tuntas aspek menarik dari dinamika peristiwa dan dampaknya ke kultur.",
    subtitleColor: "#94A3B8",
    source: "Mokultur Arsip",
    watermark: "MOKULTUR",
    mediaFit: "blur-backdrop",
    mediaScale: 1.4,
    mediaOffsetY: -220,
    blurIntensity: 20,
    layoutStyle: "split",
    badgeScale: 1.0,
    logoType: "mokultur",
    logoScale: 0.8,
    logoPosition: "right",
    taglineCopy: "MOKULTUR PERSPEKTIF",
    showSubtitle: true,
    footerType: "text",
    watermarkScale: 1.0,
    cardBg: "#0F172A",
    cardOffsetY: 0,
  },
  {
    id: "fullscreen-cinematic",
    name: "Cinematic Fullscreen",
    description: "Video memenuhi seluruh layar 9:16 dengan gradien gelap halus dan teks mengambang di bawah.",
    aspectRatio: "9:16",
    category: "HIGHLIGHT",
    categoryBg: "#D97706",
    categoryColor: "#FFFFFF",
    headline: "MOMEN SINEMATIK & VISUAL MEMIKAU",
    headlineBg: "transparent",
    headlineColor: "#FFFFFF",
    headlineSize: 46,
    headlineLineHeight: 1.15,
    headlineLetterSpacing: -0.8,
    subtitle: "Simak detail visual dan sorotan penting dalam tayangan ini.",
    subtitleColor: "#F1F5F9",
    source: "Dokumentasi X",
    watermark: "MOKULTUR",
    mediaFit: "cover",
    mediaScale: 1.0,
    mediaOffsetY: 0,
    blurIntensity: 0,
    layoutStyle: "cinematic",
    badgeScale: 1.0,
    logoType: "mokultur",
    logoScale: 0.8,
    logoPosition: "right",
    taglineCopy: "MOKULTUR",
    showSubtitle: true,
    footerType: "official-socials",
    watermarkScale: 1.0,
  },
  {
    id: "mokultur-white",
    name: "Mokultur Classic White",
    description: "Template resmi Mokultur: Logo ganda di atas, video reels tengah berbingkai lengkung, kategori #F1FF32, judul Inter tebal, dan source legalitas.",
    aspectRatio: "9:16",
    category: "Know Your Culture, Anime",
    categoryBg: "#F1FF32",
    categoryColor: "#000000",
    headline: "Dinamika manipulatif siswa teladan **yang pura-pura manis demi validasi sosial. Fall in Love, You False Angels** tayang **2027** oleh studio **MAPPA**",
    headlineBg: "transparent",
    headlineColor: "#000000",
    headlineSize: 64,
    headlineLineHeight: 1.14,
    headlineLetterSpacing: -3,
    subtitle: "",
    subtitleColor: "#475569",
    source: "© COCO UZUKI / KODANSHA / FALL IN LOVE, YOU FALSE ANGELS PRODUCTION COMMITTEE",
    watermark: "MOKULTUR",
    mediaFit: "contain",
    mediaScale: 1.5,
    mediaOffsetY: 0,
    blurIntensity: 0,
    layoutStyle: "mokultur-white",
    badgeScale: 1.0,
    watermarkScale: 1.0,
    logoType: "dual",
    logoScale: 0.8,
    logoPosition: "center",
    taglineCopy: "",
    showSubtitle: false,
    footerType: "official-socials",
  },
];

export const MOKULTUR_WHITE_REEL: TemplateDefinition = {
  id: "tmpl_mokultur_white_reels",
  slug: "mokultur-white",
  name: "Mokultur Classic White (Reels)",
  type: "video",
  renderer: "html",
  dimensions: {
    width: 1080,
    height: 1920,
  },
};

export class TemplateRegistry {
  private templates: Map<string, TemplateDefinition> = new Map([
    [REELS_CARD_SLUG, { id: REELS_CARD_ID, slug: REELS_CARD_SLUG, name: "Mokultur Reels Card", type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } }],
    [MUSIC_LYRICS_SLUG, { id: MUSIC_LYRICS_ID, slug: MUSIC_LYRICS_SLUG, name: "Mokultur Music", type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } }],
    [HIGHLIGHT_SLUG, { id: HIGHLIGHT_ID, slug: HIGHLIGHT_SLUG, name: "Mokultur Highlight", type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } }],
    ["mokultur-white", MOKULTUR_WHITE_REEL],
    ["mokultur-white-images", MOKULTUR_WHITE_IMAGES],
    ["mokultur-news-poster-images", MOKULTUR_NEWS_POSTER_IMAGES],
    ["mokultur-single-image", MOKULTUR_SINGLE_IMAGE],
    ["mokultur-cinema-images", MOKULTUR_CINEMA_IMAGES],
    ["mokultur-notes-images", MOKULTUR_NOTES_IMAGES],
    ["mokultur-spotlight-images", MOKULTUR_SPOTLIGHT_IMAGES],
    ["mokultur-news-new-images", MOKULTUR_NEWS_NEW_IMAGES],
    ["mokultur-fact-card-images", MOKULTUR_FACT_CARD_IMAGES],
    ...POP_CULTURE_REELS.map(p => [p.id, { id: `tmpl_${p.id.replaceAll("-", "_")}_reels`, slug: p.id, name: p.name, type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } } as TemplateDefinition] as [string, TemplateDefinition]),
    ["mokultur-editorial-v1", MOKULTUR_EDITORIAL_V1],
    ["mokultur-reel-v1", MOKULTUR_REEL_V1],
    ["berita-headline-atas", NEWS_REEL_HEADLINE_ATAS],
    ["breaking-news-bar", NEWS_REEL_BREAKING_BAR],
    ["split-editorial", NEWS_REEL_SPLIT_CARD],
    ["fullscreen-cinematic", NEWS_REEL_CINEMATIC],
    ["berita-post-portrait", NEWS_POST_PORTRAIT],
  ]);

  get(slugOrId: string): TemplateDefinition | undefined {
    for (const [slug, tmpl] of this.templates) {
      if (slug === slugOrId || tmpl.id === slugOrId) return tmpl;
    }
    return undefined;
  }

  list(): TemplateDefinition[] {
    return Array.from(this.templates.values());
  }

  createDefaultSlide(
    templateSlug: string,
    slideType: "cover" | "textImage" | "fullImage" | "quote" | "closing",
    position: number
  ): Partial<CarouselSlide> {
    const tmpl = this.get(templateSlug) || MOKULTUR_EDITORIAL_V1;
    const def = tmpl.slideTypes?.[slideType] || MOKULTUR_EDITORIAL_V1.slideTypes![slideType];

    return {
      position,
      templateSlideType: slideType,
      content: { ...def.defaultContent },
      styleOverrides: {},
    };
  }
}

export const templateRegistry = new TemplateRegistry();
