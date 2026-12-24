export * from "./news-poster";
import { NEWS_POSTER_IMAGES } from "./news-poster";
export * from "./single-image";
import { SINGLE_IMAGE } from "./single-image";
export * from "./quote-card";
export * from "./tweet-card";
export * from "./share-story";
export * from "./blur-backdrop";
export * from "./bincang";
export * from "./legacy-template-keys";
import { BINCANG_TEMPLATE_DEFINITIONS } from "./bincang";
import { CLEAN_REELS_ID, CLEAN_REELS_SLUG } from "./clean-reels";
export * from "./stiker";
export * from "./stiker-pages";
import { STIKER_TEMPLATE_DEFINITIONS } from "./stiker";
export * from "./cahaya";
import { CAHAYA_TEMPLATE_DEFINITIONS } from "./cahaya";
export * from "./arcade";
import { ARCADE_TEMPLATE_DEFINITIONS } from "./arcade";
export * from "./clean";
export * from "./extra-page-types";
export * from "./clean-reels";
export * from "./design-overrides";
import { CLEAN_TEMPLATE_DEFINITIONS } from "./clean";
import { QUOTE_CARD } from "./quote-card";
import { TWEET_CARD } from "./tweet-card";
export * from "./cinema-images";
import { CINEMA_IMAGES, NOTES_IMAGES } from "./cinema-images";
export * from "./reels-card";
export * from "./video-trim";
export * from "./media-pieces";
export * from "./reel-audio";
export * from "./timed-text";
export * from "./music-lyrics";
export * from "./lyrics-fonts";
export * from "./music-layouts";
export * from "./music-layouts-lyrics";
export * from "./music-layouts-html";
export * from "./music-layouts-filter";
import { MUSIC_LYRICS_ID, MUSIC_LYRICS_SLUG } from "./music-lyrics";
import { MUSIC_LAYOUTS } from "./music-layouts";
export * from "./reels-designs";
export * from "./reels-designs-html";
export * from "./reels-designs-filter";
import { REELS_DESIGNS } from "./reels-designs";
export * from "./highlight";
import { HIGHLIGHT_ID, HIGHLIGHT_SLUG } from "./highlight";
import { REELS_CARD_ID, REELS_CARD_SLUG } from "./reels-card";
import type { CarouselSlide } from "@ngomten/shared";
export * from "./classic-white";
export * from "./classic-white-layout";
export * from "./classic-white-reels";
export * from "./news-new";
export * from "./fact-card";
export * from "./ranking-list";
export * from "./image-slots";
import { RANKING_LIST_TEMPLATE } from "./ranking-list";
import { LAYERS_REEL_TEMPLATE, LAYERS_TEMPLATE } from "./layers";
import { PHOTO_REEL_TEMPLATE } from "./photo-reels";
export * from "./image-slide";
export * from "./families";
export * from "./family-fields";
export * from "./layers";
export * from "./photo-reels";
import { CLASSIC_WHITE_IMAGES, SPOTLIGHT_IMAGES } from "./classic-white";
import { NEWS_NEW_IMAGES } from "./news-new";
import { FACT_CARD_IMAGES } from "./fact-card";
export * from "./editorial-designs";
export * from "./classic-layouts";
export * from "./editorial-style";
export * from "./template-defaults";
export * from "./brand-kit";
export * from "./brand";
export * from "./brand-setup";
export * from "./css-safety";
export * from "./output-frames";
export * from "./glass-presets";
export * from "./creative-presets";
export * from "./design-presets";
export * from "./design-tones";
export * from "./logo-size";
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

export const EDITORIAL_V1: TemplateDefinition = {
  id: "tmpl_carousel_editorial_v1",
  slug: "editorial-v1",
  name: "Editorial V1",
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
        badge: "BERITA",
        image: "",
      },
      fields: [
        { key: "badge", label: "Category Badge", type: "text", default: "BERITA" },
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
        source: "",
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
        handle: "",
        logo: "",
      },
      fields: [
        { key: "cta", label: "Call To Action", type: "textarea", required: true },
        { key: "handle", label: "Social Handle", type: "text", default: "" },
        { key: "logo", label: "Branding Text", type: "text", default: "" },
      ],
    },
  },
};

export const REEL_V1: TemplateDefinition = {
  id: "tmpl_video_reel_v1",
  slug: "reel-v1",
  name: "Reel V1",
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

export const CLASSIC_WHITE_REEL: TemplateDefinition = {
  id: "tmpl_classic_white_reels",
  slug: "classic-white",
  name: "Classic White (Reels)",
  type: "video",
  renderer: "html",
  dimensions: {
    width: 1080,
    height: 1920,
  },
};

export class TemplateRegistry {
  private templates: Map<string, TemplateDefinition> = new Map([
    [REELS_CARD_SLUG, { id: REELS_CARD_ID, slug: REELS_CARD_SLUG, name: "Reels Card", type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } }],
    [MUSIC_LYRICS_SLUG, { id: MUSIC_LYRICS_ID, slug: MUSIC_LYRICS_SLUG, name: "Music", type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } }],
    [HIGHLIGHT_SLUG, { id: HIGHLIGHT_ID, slug: HIGHLIGHT_SLUG, name: "Highlight", type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } }],
    ...MUSIC_LAYOUTS.map((layout) => [layout.slug, { id: layout.id, slug: layout.slug, name: layout.name, type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } } as TemplateDefinition] as [string, TemplateDefinition]),
    ...REELS_DESIGNS.map((design) => [design.slug, { id: design.id, slug: design.slug, name: design.name, type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } } as TemplateDefinition] as [string, TemplateDefinition]),
    ["classic-white", CLASSIC_WHITE_REEL],
    ["classic-white-images", CLASSIC_WHITE_IMAGES],
    ["news-poster-images", NEWS_POSTER_IMAGES],
    ["single-image", SINGLE_IMAGE],
    ["quote-card", QUOTE_CARD],
    ["tweet-card", TWEET_CARD],
    ...BINCANG_TEMPLATE_DEFINITIONS.map((definition) => [definition.slug, definition] as [string, TemplateDefinition]),
    ...STIKER_TEMPLATE_DEFINITIONS.map((definition) => [definition.slug, definition] as [string, TemplateDefinition]),
    ...[...CAHAYA_TEMPLATE_DEFINITIONS, ...ARCADE_TEMPLATE_DEFINITIONS].map((definition) => [definition.slug, definition] as [string, TemplateDefinition]),
    ...CLEAN_TEMPLATE_DEFINITIONS.map((definition) => [definition.slug, definition] as [string, TemplateDefinition]),
    ["cinema-images", CINEMA_IMAGES],
    ["notes-images", NOTES_IMAGES],
    ["spotlight-images", SPOTLIGHT_IMAGES],
    ["news-new-images", NEWS_NEW_IMAGES],
    ["fact-card-images", FACT_CARD_IMAGES],
    [RANKING_LIST_TEMPLATE.slug, RANKING_LIST_TEMPLATE],
    [LAYERS_TEMPLATE.slug, LAYERS_TEMPLATE],
    [LAYERS_REEL_TEMPLATE.slug, LAYERS_REEL_TEMPLATE],
    [PHOTO_REEL_TEMPLATE.slug, PHOTO_REEL_TEMPLATE],
    [CLEAN_REELS_SLUG, { id: CLEAN_REELS_ID, slug: CLEAN_REELS_SLUG, name: "Kutipan + Gambar (Reels)", type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } }],
    ...POP_CULTURE_REELS.map(p => [p.id, { id: `tmpl_${p.id.replaceAll("-", "_")}_reels`, slug: p.id, name: p.name, type: "video", renderer: "html", dimensions: { width: 1080, height: 1920 } } as TemplateDefinition] as [string, TemplateDefinition]),
    ["editorial-v1", EDITORIAL_V1],
    ["reel-v1", REEL_V1],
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
    /** One of the template's slideTypes keys (checked by the caller). */
    slideType: string,
    position: number
  ): Partial<CarouselSlide> {
    const tmpl = this.get(templateSlug) || EDITORIAL_V1;
    const def = tmpl.slideTypes?.[slideType] || EDITORIAL_V1.slideTypes![slideType];

    return {
      position,
      templateSlideType: slideType,
      content: { ...def.defaultContent },
      styleOverrides: {},
    };
  }
}

export const templateRegistry = new TemplateRegistry();
