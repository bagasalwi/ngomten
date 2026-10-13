/**
 * Inputs for the Mokultur render-parity baseline (tests/fixtures/mokultur_brand_baseline.json).
 * Pure data: the recorder (tests/helpers/record-mokultur-baseline.ts) renders every case through
 * the template and renderer code, and tests/mokultur_brand_parity.test.ts renders the same cases
 * again and compares. Every case covers something brand-dependent: logo choices, footers, empty
 * text fallbacks (watermark, tagline, source, category, byline) and the three ways an image is
 * drawn (live preview, client render manifest, server renderer).
 */
import { getBuiltInTemplateDefaults, mergeSlideStyle, resolveTemplateConfig } from "../../packages/template-engine/src";

/** Template defaults for a template id or slug; the recorder used the code defaults, the parity test adds the workspace brand. */
export type TemplateDefaults = (templateIdOrSlug: string) => Record<string, any>;

export const LOGO_TYPES = ["dual", "mokultur", "ngobrolin", "none", "custom"] as const;
export const FOOTER_TYPES = ["official-socials", "logo-single", "text", "custom", "none"] as const;
export const CUSTOM_LOGO = "/api/storage/branding/logo_case.png";
export const CUSTOM_FOOTER = "/api/storage/branding/footer_case.png";
export const CUSTOM_LOGO_DATA = "data:image/png;base64,Q1VTVE9NTE9HTw==";
export const CUSTOM_FOOTER_DATA = "data:image/png;base64,Q1VTVE9NRk9PVEVS";

const HEADLINE = "Dinamika manipulatif siswa teladan **yang pura-pura manis** demi validasi sosial";

/** Flat news layouts (video-renderer/news-overlay.ts). */
export function newsCases(defaults: TemplateDefaults = (id) => resolveTemplateConfig(id)): Array<{ name: string; config: Record<string, any>; outputName?: string; templateId?: string; customLogo: string; customFooter: string }> {
  const cases: ReturnType<typeof newsCases> = [];
  const layouts: Array<[string, string]> = [
    ["mokultur-white", "tmpl_mokultur_white_reels"], ["headline-top", "tmpl_news_headline_atas"], ["breaking-bottom", "tmpl_news_breaking_bar"],
    ["split", "tmpl_news_split_card"], ["cinematic", "tmpl_news_cinematic"],
  ];
  for (const [layoutStyle, templateId] of layouts) {
    const base = { ...defaults(templateId), layoutStyle, headline: HEADLINE, category: "Know Your Culture, Anime", source: "© COCO UZUKI / KODANSHA", subtitle: "Rangkuman singkat.", showSubtitle: true };
    for (const logoType of LOGO_TYPES) {
      for (const footerType of FOOTER_TYPES) {
        cases.push({
          name: `news/${layoutStyle}/${logoType}/${footerType}`,
          config: { ...base, logoType, footerType, ...(logoType === "custom" ? { customLogoUrl: CUSTOM_LOGO } : {}), ...(footerType === "custom" ? { customFooterUrl: CUSTOM_FOOTER } : {}) },
          outputName: "Output", templateId,
          customLogo: logoType === "custom" ? CUSTOM_LOGO_DATA : "", customFooter: footerType === "custom" ? CUSTOM_FOOTER_DATA : "",
        });
      }
    }
    // Empty copy: every fallback (watermark, tagline, source, category, headline from the output name).
    cases.push({ name: `news/${layoutStyle}/empty-copy`, config: { layoutStyle, headline: "", category: "", source: "", watermark: "", taglineCopy: "" }, outputName: "Nama output", templateId, customLogo: "", customFooter: "" });
    cases.push({ name: `news/${layoutStyle}/bare`, config: { layoutStyle }, outputName: "", templateId: undefined, customLogo: "", customFooter: "" });
    cases.push({ name: `news/${layoutStyle}/template-defaults`, config: { ...defaults(templateId), headline: HEADLINE }, outputName: "Output", templateId, customLogo: "", customFooter: "" });
  }
  // Classic White moved and resized (element offsets).
  cases.push({ name: "news/mokultur-white/moved", config: { ...defaults("mokultur-white"), headline: HEADLINE, logoOffsetX: -280, logoOffsetY: 40, footerOffsetY: -80, sourceScale: 1.6, mediaOffsetX: 20, mediaScale: 1 }, outputName: "Output", templateId: "tmpl_mokultur_white_reels", customLogo: "", customFooter: "" });
  return cases;
}

/** Reels Card: logo and footer choices, each capture layer. */
export function reelsCardCases(): Array<{ name: string; config: Record<string, any>; layer: "all" | "logo" | "card" }> {
  const cases: ReturnType<typeof reelsCardCases> = [];
  for (const logoType of LOGO_TYPES) {
    for (const footerType of FOOTER_TYPES) {
      cases.push({
        name: `reels/${logoType}/${footerType}`, layer: "all",
        config: { headline: HEADLINE, category: "Know Your Culture, Music", source: "© Label", showSource: true, logoType, footerType, watermark: footerType === "text" ? "@mokultur" : undefined, ...(logoType === "custom" ? { customLogoUrl: CUSTOM_LOGO } : {}), ...(footerType === "custom" ? { customFooterUrl: CUSTOM_FOOTER } : {}) },
      });
    }
  }
  cases.push({ name: "reels/text-footer-empty", layer: "all", config: { headline: HEADLINE, footerType: "text" } });
  cases.push({ name: "reels/layer-logo", layer: "logo", config: { headline: HEADLINE } });
  cases.push({ name: "reels/layer-card", layer: "card", config: { headline: HEADLINE } });
  return cases;
}

export function musicCases(): Array<{ name: string; config: Record<string, any> }> {
  const cases: ReturnType<typeof musicCases> = [];
  for (const logoType of ["dual", "mokultur", "ngobrolin", "none"]) {
    for (const footerType of ["official-socials", "logo-single", "none"]) {
      cases.push({ name: `music/${logoType}/${footerType}`, config: { songTitle: "Sparkle", songArtist: "RADWIMPS", songAlbum: "Your Name", creditLine: "© RADWIMPS · Lirik: LRCLIB", logoType, footerType } });
    }
  }
  cases.push({ name: "music/default-badge-empty-song", config: { creditLine: "© X" } });
  return cases;
}

export function highlightCases(): Array<{ name: string; config: Record<string, any> }> {
  const cases: ReturnType<typeof highlightCases> = [];
  for (const logoType of ["dual", "mokultur", "ngobrolin", "none"]) {
    for (const footerType of ["none", "official-socials", "logo-single"]) {
      for (const partner of [false, true]) {
        cases.push({ name: `highlight/${logoType}/${footerType}/${partner ? "partner" : "solo"}`, config: { headline: "Salah Satu Lagu Terbaik\nTHIS IS SO PEAK", labelLine1: "Frederic", labelLine2: "Oddloop", logoType, footerType, partnerLogoUrl: partner ? CUSTOM_LOGO : "" } });
      }
    }
  }
  return cases;
}

/** Pop-culture reels drawn by the editorial composition (overlay for the renderer, full page for previews). */
export function popCultureCases(defaults: TemplateDefaults = (id) => getBuiltInTemplateDefaults(id)): Array<{ name: string; design: "pop-culture-spotlight" | "culture-collage"; config: Record<string, any> }> {
  const cases: ReturnType<typeof popCultureCases> = [];
  for (const design of ["pop-culture-spotlight", "culture-collage"] as const) {
    const base = defaults(design);
    cases.push({ name: `pop/${design}/defaults`, design, config: { ...base, headline: HEADLINE, category: "Pop culture", subtitle: "Ringkasan", source: "© Studio" } });
    cases.push({ name: `pop/${design}/no-logo`, design, config: { ...base, headline: HEADLINE, editorialStyle: { logoVisible: false } } });
    cases.push({ name: `pop/${design}/logo-right`, design, config: { ...base, headline: HEADLINE, category: "", editorialStyle: { logoPosition: "right", logoScale: 1.4 } } });
  }
  return cases;
}

export const IMAGE_TEMPLATES: Array<[string, string]> = [
  ["single-image", "tmpl_mokultur_single_image"], ["news-poster", "tmpl_mokultur_news_poster_images"], ["classic", "tmpl_mokultur_white_images"],
  ["spotlight", "tmpl_mokultur_spotlight_images"], ["news-new", "tmpl_mokultur_news_new_images"], ["fact-card", "tmpl_mokultur_fact_card_images"],
  ["cinema", "tmpl_mokultur_cinema_images"], ["notes", "tmpl_mokultur_notes_images"],
];

const STYLE_VARIANTS: Array<[string, Record<string, any>]> = [
  ["defaults", {}],
  ["socials", { footerType: "official-socials" }],
  ["logo-single", { footerType: "logo-single" }],
  ["text-default", { footerType: "text" }],
  ["text-custom", { footerType: "text", footerText: "@akun" }],
  ["custom-footer", { footerType: "custom", customFooterUrl: CUSTOM_FOOTER }],
  ["no-footer", { footerType: "none" }],
  ["no-logo", { logoVisible: false }],
  ["second-logo", { logoVariant: "ngobrolin" }],
  ["both-logos", { logoVariant: "dual" }],
  ["both-logos-top", { logoVariant: "dual", logoPlacement: "top" }],
  ["logo-center", { logoPosition: "center", logoScale: 1.3 }],
];

const FULL_CONTENT = { badge: "KNOW YOUR CULTURE", title: HEADLINE, subtitle: "Ringkasan singkat.", source: "© Studio", facts: "Judul: Pilihan\nStudio: MAPPA", author: "Redaksi", image: "img1", secondaryImage: "img2", tertiaryImage: "img3" };
const EMPTY_CONTENT = { image: "img1" };

/** Image designs: every style variant with full and empty copy, plus a full-image slide. */
export function imageCases(defaults: TemplateDefaults = (id) => resolveTemplateConfig(id)): Array<{ name: string; design: string; templateId: string; slideType: string; content: Record<string, any>; style: Record<string, any> }> {
  const cases: ReturnType<typeof imageCases> = [];
  for (const [design, templateId] of IMAGE_TEMPLATES) {
    const config = defaults(templateId);
    for (const [variant, overrides] of STYLE_VARIANTS) {
      for (const [copy, content] of [["full", FULL_CONTENT], ["empty", EMPTY_CONTENT]] as const) {
        cases.push({ name: `image/${design}/${variant}/${copy}`, design, templateId, slideType: "cover", content, style: mergeSlideStyle(config, { editorialStyle: overrides }) });
      }
    }
    cases.push({ name: `image/${design}/full-image-slide`, design, templateId, slideType: "fullImage", content: { image: "img1", overlay: "headline-credit", headline: HEADLINE, source: "© Studio" }, style: mergeSlideStyle(config, {}) });
  }
  return cases;
}

/** The two pre-editorial carousel templates (image-renderer/src/templates). */
export function legacySlideCases(): Array<{ name: string; slideType: string; data: Record<string, any> }> {
  const cases: ReturnType<typeof legacySlideCases> = [];
  for (const slideType of ["cover", "textImage", "quote", "closing"]) {
    cases.push({ name: `legacy/${slideType}/empty`, slideType, data: {} });
    cases.push({ name: `legacy/${slideType}/full`, slideType, data: { badge: "BADGE", title: "Judul", subtitle: "Sub", heading: "Heading", body: "Isi", source: "Sumber", quote: "Kutipan", author: "Penulis", note: "Catatan", cta: "Ajakan", handle: "@akun", logo: "LOGO" } });
  }
  return cases;
}
