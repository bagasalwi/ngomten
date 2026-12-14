/**
 * Overlay HTML (transparent PNG source) and the ffmpeg composition for the flat news layouts:
 * Classic White ("classic-white"), headline-top, breaking-bottom, split and cinematic.
 * Pure functions, no database: renderVideo() and the tests call the same code. Logos, the social
 * footer and the brand texts come from the output's workspace brand (BrandAssets); an element the
 * brand has nothing for is left out.
 */
import {
  classicWhiteFrame, classicWhiteMediaOffsetX, classicWhiteOffset, classicWhiteShiftCss, classicWhiteSourceType, isPopCultureReel, getBuiltInTemplateDefaults,
  EMPTY_BRAND, brandAssets, brandLabel, brandLogos, brandSocialFooterHtml, dropUnsafeColors, safeCssColor, type BrandAssets, type WorkspaceBrand,
} from "../../../packages/template-engine/src/index";

/**
 * Render inputs for the flat news layouts, with the same fallbacks renderVideo() always used.
 * Classic White also gets its element offsets and source size (0 / 1 when unset).
 */
export function resolveNewsRender(rawConfig: Record<string, any>, outputName?: string | null, templateId?: string | null, brand: WorkspaceBrand = EMPTY_BRAND) {
  // Colours that are not hex fall back to the layout's own (they end up in the overlay HTML).
  const config = dropUnsafeColors(rawConfig);
  const builtInDefaults = getBuiltInTemplateDefaults(config.layoutStyle || templateId || undefined);
  const layoutStyle = config.layoutStyle || "headline-top";
  const headline = config.headline || outputName || [brand.name, "Reel"].filter(Boolean).join(" ");
  const category = config.category || "BERITA KULTUR";
  // "Tampilkan badge" off in the editor: the design is drawn without its category badge.
  const showCategory = config.showCategory !== false;
  const categoryBg = config.categoryBg || (layoutStyle === "classic-white" ? "#F1FF32" : "#E53E3E");
  const categoryColor = config.categoryColor || (layoutStyle === "classic-white" ? "#000000" : "#FFFFFF");
  const headlineBg = config.headlineBg || "transparent";
  const headlineColor = config.headlineColor || (layoutStyle === "classic-white" ? "#000000" : "#FFFFFF");
  const headlineSize = config.headlineSize ?? builtInDefaults.headlineSize ?? (layoutStyle === "classic-white" ? 64 : 48);
  const headlineLineHeight = config.headlineLineHeight !== undefined ? Number(config.headlineLineHeight) : Number(builtInDefaults.headlineLineHeight ?? (layoutStyle === "classic-white" ? 1.14 : 1.15));
  const headlineLetterSpacing = config.headlineLetterSpacing !== undefined ? Number(config.headlineLetterSpacing) : Number(builtInDefaults.headlineLetterSpacing ?? -0.8);
  const subtitle = config.subtitle || "";
  const subtitleColor = config.subtitleColor || (layoutStyle === "classic-white" ? "#475569" : "#E2E8F0");
  const source = config.source || brand.instagram;
  const watermark = config.watermark || brand.watermark;
  const mediaFit = config.mediaFit || builtInDefaults.mediaFit || (layoutStyle === "classic-white" ? "contain" : "blur-backdrop");
  const mediaScale = config.mediaScale !== undefined ? config.mediaScale : Number(builtInDefaults.mediaScale ?? 1.0);
  const mediaOffsetY = config.mediaOffsetY !== undefined ? config.mediaOffsetY : 0;
  const blurIntensity = config.blurIntensity !== undefined ? config.blurIntensity : 25;
  const logoScale = config.logoScale !== undefined ? config.logoScale : 0.8;
  const badgeScale = config.badgeScale !== undefined ? config.badgeScale : 1.0;
  const watermarkScale = config.watermarkScale !== undefined ? config.watermarkScale : 1.0;

  // Universal Customization Fields
  const logoType = config.logoType || (layoutStyle === "classic-white" ? "dual" : "mokultur");
  const customLogoUrl = config.customLogoUrl || "";
  const logoPosition = config.logoPosition || (layoutStyle === "classic-white" ? "center" : "right");
  const taglineCopy = config.taglineCopy !== undefined ? config.taglineCopy : "";
  const showSubtitle = config.showSubtitle !== undefined ? config.showSubtitle : (layoutStyle !== "classic-white");
  const footerType = config.footerType || (layoutStyle === "classic-white" ? "official-socials" : "text");
  const customFooterUrl = config.customFooterUrl || "";
  const cardBg = config.cardBg || builtInDefaults.cardBg || "#0F172A";
  const cardOffsetY = Math.max(-240, Math.min(240, Number(config.cardOffsetY ?? builtInDefaults.cardOffsetY ?? 0)));

  const targetW = Math.min(Math.round(1008 * mediaScale), 1050);
  const targetH = Math.min(Math.round(570 * mediaScale), 650);
  // 360px = 120px * 3 (matching CanvaEditor 360x640 preview at 1080x1920); Classic White's 4:5
  // frame starts the video higher (classicWhiteFrame).
  const classicFrame = layoutStyle === "classic-white" && config.aspectRatio === "4:5" ? classicWhiteFrame(config) : null;
  const videoTop = (classicFrame ? classicFrame.mediaTop : 360) + Math.round(mediaOffsetY || 0);

  // Numbers only: the size also goes into the ffmpeg graph (color=…:s=WxH).
  const size = (value: unknown, fallback: number) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Math.round(Number(value)) : fallback);
  // Rasio video in the editor: Classic White's 4:5 is rendered at 1080 × 1350 (an output's stored
  // 1080 × 1920, copied from the template when it was made, does not win over the chosen ratio).
  // Everything else keeps reading config.width / height exactly as before.
  const width = isPopCultureReel(layoutStyle) ? 1080 : classicFrame ? classicFrame.width : size(config.width, 1080);
  const height = isPopCultureReel(layoutStyle) ? 1920 : classicFrame ? classicFrame.height : size(config.height, 1920);

  // Classic White: elements moved or resized in the editor (all 0 / 1 for older outputs).
  const classic = layoutStyle === "classic-white";
  const offset = (key: string) => (classic ? classicWhiteOffset(config, key) : 0);
  const layout = {
    mediaOffsetX: classic ? classicWhiteMediaOffsetX(config, targetW, width) : 0,
    logoOffsetX: offset("logoOffsetX"), logoOffsetY: offset("logoOffsetY"),
    badgeOffsetX: offset("badgeOffsetX"), badgeOffsetY: offset("badgeOffsetY"),
    headlineOffsetX: offset("headlineOffsetX"), headlineOffsetY: offset("headlineOffsetY"),
    sourceOffsetX: offset("sourceOffsetX"), sourceOffsetY: offset("sourceOffsetY"),
    footerOffsetX: offset("footerOffsetX"), footerOffsetY: offset("footerOffsetY"),
    sourceScale: classic ? Number(config.sourceScale ?? 1) || 1 : 1,
  };

  return {
    builtInDefaults, layoutStyle, headline, category, showCategory, categoryBg, categoryColor, headlineBg, headlineColor, headlineSize,
    headlineLineHeight, headlineLetterSpacing, subtitle, subtitleColor, source, watermark, mediaFit, mediaScale, mediaOffsetY,
    blurIntensity, logoScale, badgeScale, watermarkScale, logoType, customLogoUrl, logoPosition, taglineCopy, showSubtitle,
    footerType, customFooterUrl, cardBg, cardOffsetY, targetW, targetH, videoTop, width, height, ...layout,
  };
}
export type NewsRender = ReturnType<typeof resolveNewsRender>;

/** generateNewsOverlayHtml() options for a resolved render; `assets` are the workspace brand's images. */
export function newsOverlayOptions(r: NewsRender, customLogoDataUri = "", customFooterDataUri = "", assets: BrandAssets = brandAssets()): Parameters<typeof generateNewsOverlayHtml>[0] {
  return {
    brandAssets: assets,
    width: r.width,
    height: r.height,
    category: r.category,
    showCategory: r.showCategory,
    categoryBg: r.categoryBg,
    categoryColor: r.categoryColor,
    headline: r.headline,
    headlineBg: r.headlineBg,
    headlineColor: r.headlineColor,
    headlineSize: r.headlineSize,
    headlineLineHeight: r.headlineLineHeight,
    headlineLetterSpacing: r.headlineLetterSpacing,
    subtitle: r.subtitle,
    subtitleColor: r.subtitleColor,
    source: r.source,
    watermark: r.watermark,
    watermarkScale: r.watermarkScale,
    layoutStyle: r.layoutStyle,
    logoType: r.logoType,
    customLogoDataUri,
    logoScale: r.logoScale,
    logoPosition: r.logoPosition,
    taglineCopy: r.taglineCopy,
    showSubtitle: r.showSubtitle,
    footerType: r.footerType,
    customFooterDataUri,
    cardBg: r.cardBg,
    cardOffsetY: r.cardOffsetY,
    badgeScale: r.badgeScale,
    videoTop: r.videoTop,
    videoWidth: r.targetW,
    videoHeight: r.targetH,
    mediaOffsetX: r.mediaOffsetX,
    logoOffsetX: r.logoOffsetX, logoOffsetY: r.logoOffsetY,
    badgeOffsetX: r.badgeOffsetX, badgeOffsetY: r.badgeOffsetY,
    headlineOffsetX: r.headlineOffsetX, headlineOffsetY: r.headlineOffsetY,
    sourceOffsetX: r.sourceOffsetX, sourceOffsetY: r.sourceOffsetY,
    footerOffsetX: r.footerOffsetX, footerOffsetY: r.footerOffsetY,
    sourceScale: r.sourceScale,
  };
}

/**
 * Classic White ffmpeg graph: white canvas, the clip cropped to fill the frame at its position,
 * then the overlay. `photoDuration` bounds the canvas for a looped still image.
 * The horizontal offset is only written when the video was moved sideways.
 */
export function classicWhiteFilter(r: Pick<NewsRender, "width" | "height" | "targetW" | "targetH" | "videoTop" | "mediaOffsetX">, photoDuration?: number): string {
  const x = r.mediaOffsetX ? `(W-w)/2+(${r.mediaOffsetX})` : "(W-w)/2";
  return [
    `color=c=0xFFFFFF:s=${r.width}x${r.height}:r=30${photoDuration !== undefined ? `:d=${photoDuration}` : ""}[whitebg]`,
    `[0:v]scale=w=${r.targetW}:h=${r.targetH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${r.targetW}:${r.targetH}[scaled]`,
    `[whitebg][scaled]overlay=${x}:${r.videoTop}[comp]`,
    `[comp][1:v]overlay=0:0[out]`,
  ].join(";");
}

export function hexToRgba(value: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(value || "");
  if (!match) return `rgba(15, 23, 42, ${alpha})`;
  const number = Number.parseInt(match[1], 16);
  return `rgba(${number >> 16}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`;
}

const OVERLAY_NUMBER_KEYS = [
  "headlineLineHeight", "headlineLetterSpacing", "logoScale", "cardOffsetY", "badgeScale", "watermarkScale", "videoTop", "videoWidth", "videoHeight",
  "mediaOffsetX", "logoOffsetX", "logoOffsetY", "badgeOffsetX", "badgeOffsetY", "headlineOffsetX", "headlineOffsetY", "sourceOffsetX", "sourceOffsetY",
  "footerOffsetX", "footerOffsetY", "sourceScale",
] as const;

/**
 * The overlay options as the HTML may take them: colours hex (else the layout's colour), sizes and
 * offsets numbers (else the default). Empty and missing values keep their meaning ("not set").
 */
export function safeNewsOverlayOptions<T extends Record<string, any>>(opts: T): T {
  const white = opts.layoutStyle === "classic-white";
  const color = (value: unknown, fallback: string) => (value === undefined || value === "" ? value : safeCssColor(value, fallback));
  const number = (value: unknown) => (value === undefined || value === null || value === "" || !Number.isFinite(Number(value)) ? undefined : Number(value));
  const safe: Record<string, any> = {
    ...opts,
    categoryBg: color(opts.categoryBg, white ? "#F1FF32" : "#E53E3E"),
    categoryColor: color(opts.categoryColor, white ? "#000000" : "#FFFFFF"),
    headlineBg: color(opts.headlineBg, "transparent"),
    headlineColor: color(opts.headlineColor, white ? "#000000" : "#FFFFFF"),
    subtitleColor: color(opts.subtitleColor, white ? "#475569" : "#E2E8F0"),
    cardBg: color(opts.cardBg, "#0F172A"),
    width: number(opts.width) ?? 1080,
    height: number(opts.height) ?? 1920,
    headlineSize: number(opts.headlineSize) ?? (white ? 64 : 48),
  };
  for (const key of OVERLAY_NUMBER_KEYS) if (key in opts) safe[key] = number(opts[key]);
  return safe as T;
}

export function generateNewsOverlayHtml(input: {
  /** The workspace brand's logos and social footer (data URIs in the renderer) and its texts. */
  brandAssets?: BrandAssets;
  width: number;
  height: number;
  category: string;
  /** False leaves the category badge out. */
  showCategory?: boolean;
  categoryBg: string;
  categoryColor: string;
  headline: string;
  headlineBg: string;
  headlineColor: string;
  headlineSize: number;
  headlineLineHeight?: number;
  headlineLetterSpacing?: number;
  subtitle: string;
  subtitleColor: string;
  source: string;
  watermark: string;
  layoutStyle: string;
  logoType?: "dual" | "mokultur" | "ngobrolin" | "custom" | "none";
  customLogoDataUri?: string;
  logoScale?: number;
  logoPosition?: "center" | "left" | "right";
  taglineCopy?: string;
  showSubtitle?: boolean;
  footerType?: "official-socials" | "logo-single" | "text" | "custom" | "none";
  customFooterDataUri?: string;
  cardBg?: string;
  cardOffsetY?: number;
  badgeScale?: number;
  watermarkScale?: number;
  videoTop?: number;
  videoWidth?: number;
  videoHeight?: number;
  /** Classic White only: element offsets (export px) and the source line size. */
  mediaOffsetX?: number;
  logoOffsetX?: number; logoOffsetY?: number;
  badgeOffsetX?: number; badgeOffsetY?: number;
  headlineOffsetX?: number; headlineOffsetY?: number;
  sourceOffsetX?: number; sourceOffsetY?: number;
  footerOffsetX?: number; footerOffsetY?: number;
  sourceScale?: number;
  /**
   * Origin of the self-hosted fonts (/fonts/google/news-overlay.css). Previews leave it empty (the
   * app serves them); the renderer, whose page is about:blank, passes RENDER_ASSET_ORIGIN.
   */
  fontOrigin?: string;
  /**
   * Editor previews only (the Android app): data-preview-task on the Classic White parts (logo,
   * kategori, judul, sumber, footer) so a tap selects them. Attributes only, the pixels stay the same.
   */
  hitTargets?: boolean;
}): string {
  // Defense in depth: resolveNewsRender already checked the config, but previews call this directly.
  const opts = safeNewsOverlayOptions(input);
  const hit = (task: string) => (input.hitTargets ? ` data-preview-task="${task}"` : "");
  const fontOrigin = opts.fontOrigin ?? "";
  const {
    width,
    height,
    category,
    showCategory = true,
    categoryBg,
    categoryColor,
    headline,
    headlineBg,
    headlineColor,
    headlineSize,
    headlineLineHeight = 1.14,
    headlineLetterSpacing = -0.8,
    subtitle,
    subtitleColor,
    source,
    watermark,
    layoutStyle,
    logoType = (layoutStyle === "classic-white" ? "dual" : "mokultur"),
    customLogoDataUri = "",
    logoScale = 0.8,
    logoPosition = (layoutStyle === "classic-white" ? "center" : "right"),
    taglineCopy = "",
    showSubtitle = (layoutStyle !== "classic-white"),
    footerType = (layoutStyle === "classic-white" ? "official-socials" : "text"),
    customFooterDataUri = "",
    cardBg = "#0F172A",
    cardOffsetY = 0,
    badgeScale = 1.0,
    watermarkScale = 1.0,
    videoTop = 360,
    videoWidth = 1008,
    videoHeight = 570,
    mediaOffsetX = 0,
    logoOffsetX = 0, logoOffsetY = 0,
    badgeOffsetX = 0, badgeOffsetY = 0,
    headlineOffsetX = 0, headlineOffsetY = 0,
    sourceOffsetX = 0, sourceOffsetY = 0,
    footerOffsetX = 0, footerOffsetY = 0,
    sourceScale = 1,
    brandAssets: assets = brandAssets(),
  } = opts;
  const brand = assets.brand;

  // Helper 1: Dynamic Markdown Bold Parser
  const parsedHeadline = escapeHtml(headline).replace(
    /\*\*([^*]+)\*\*/g,
    `<strong style="font-weight: 700; color: ${headlineColor || (layoutStyle === 'classic-white' ? '#000000' : '#FFFFFF')};">$1</strong>`
  );

  // Helper 2: Category Badges Resolver (Multi-pill)
  const rawCategories = (category || "BERITA KULTUR").split(/[,/]/);
  const bScale = Number(badgeScale) || 1.0;
  const badgeFontSize = Math.round(26 * bScale);
  const badgePadY = Math.max(3, Math.round(7 * bScale));
  const badgePadX = Math.max(12, Math.round(24 * bScale));
  const categoryBadgesHtml = !showCategory ? "" : rawCategories
    .map((c) => c.trim())
    .filter(Boolean)
    .map(
      (c) =>
        `<span style="background: ${categoryBg || "#F1FF32"}; color: ${
          categoryColor || "#000000"
        }; font-weight: 700; font-style: normal; text-transform: none; font-size: ${badgeFontSize}px; padding: ${badgePadY}px ${badgePadX}px; border-radius: 9999px; display: inline-block; line-height: 1.2;">${escapeHtml(
          c
        )}</span>`
    )
    .join(" ");

  // Helper 3: Logo Resolver (brandLogos maps logoType onto the brand; missing logos are skipped)
  // onDark: the logo sits in a dark glass box, so it draws the brand's dark-background version.
  const resolveLogoHtml = (pos: "center" | "left" | "right" = "center", extraCss: string = "", onDark = false) => {
    const logos = brandLogos(assets, logoType, customLogoDataUri, onDark);
    if (!logos.length) return "";
    const logoH = Math.round(48 * (logoScale || 0.8));
    const justify = pos === "center" ? "center" : pos === "left" ? "flex-start" : "flex-end";
    if (logos.length === 2) {
      return `
        <div style="display: flex; justify-content: ${justify}; align-items: center; gap: 16px; ${extraCss}">
          <img src="${logos[0].src}" style="height: ${logoH}px; object-fit: contain;" />
          <img src="${logos[1].src}" style="height: ${logoH}px; object-fit: contain;" />
        </div>
      `;
    }
    const src = logos[0].src;
    return `
      <div style="display: flex; justify-content: ${justify}; align-items: center; ${extraCss}">
        <img src="${src}" style="height: ${logoH}px; object-fit: contain;" />
      </div>
    `;
  };

  // Helper 4: Footer Resolver
  const resolveFooterHtml = (extraCss: string = "") => {
    if (footerType === "none") return "";
    const wmH = Math.round(28 * (watermarkScale || 1.0));
    const isDarkLayout = layoutStyle !== "classic-white";
    const invertFilter = (isDarkLayout && footerType === "official-socials") ? "filter: brightness(0) invert(1); opacity: 0.92;" : "";
    // Without a footer image the social footer is drawn from the brand's handles.
    const socialsHtml = () => {
      const socials = brandSocialFooterHtml(brand, { fontSize: `${Math.round(wmH * 0.75)}px`, color: isDarkLayout ? "#FFFFFF" : "#000000" });
      return socials ? `
        <div style="display: flex; justify-content: center; align-items: center; ${extraCss}">${socials}</div>
      ` : "";
    };
    if (footerType === "official-socials") {
      if (!assets.socialFooter) return socialsHtml();
      return `
        <div style="display: flex; justify-content: center; align-items: center; ${extraCss}">
          <img src="${assets.socialFooter}" style="height: ${wmH}px; object-fit: contain; ${invertFilter}" />
        </div>
      `;
    }
    if (footerType === "logo-single") {
      if (!assets.primaryLogo) return "";
      return `
        <div style="display: flex; justify-content: center; align-items: center; ${extraCss}">
          <img src="${assets.primaryLogo}" style="height: ${wmH}px; object-fit: contain;" />
        </div>
      `;
    }
    if (footerType === "custom") {
      const src = customFooterDataUri || assets.socialFooter || assets.primaryLogo;
      if (!src) return socialsHtml();
      return `
        <div style="display: flex; justify-content: center; align-items: center; ${extraCss}">
          <img src="${src}" style="height: ${wmH}px; object-fit: contain;" />
        </div>
      `;
    }
    // Text watermark
    const text = watermark || brand.instagram;
    if (!text) return "";
    return `
      <div style="display: flex; justify-content: center; align-items: center; font-family: 'JetBrains Mono', 'Inter', monospace; font-weight: 900; font-size: ${Math.round(20 * (watermarkScale || 1.0))}px; letter-spacing: 2px; color: ${isDarkLayout ? '#CBD5E1' : '#64748B'}; text-transform: uppercase; ${extraCss}">
        ${escapeHtml(text)}
      </div>
    `;
  };

  let bodyContent = "";

  if (layoutStyle === "classic-white") {
    const vW = videoWidth || 1008;
    const vH = videoHeight || 570;
    const vTop = videoTop !== undefined ? videoTop : 360;
    const vLeft = Math.round((width - vW) / 2) + mediaOffsetX;
    // Moved elements get a transform; unmoved ones keep their markup byte for byte.
    const headlineShift = classicWhiteShiftCss(headlineOffsetX, headlineOffsetY);
    const sourceType = classicWhiteSourceType({ sourceScale });
    const cornerRadius = 44;
    const belowVideoTop = vTop + vH + 24;

    bodyContent = `
      <!-- Top Logo (Centered / Scaled) -->
      <div${hit("logo")} style="position: absolute; top: 70px; left: 0; right: 0;${classicWhiteShiftCss(logoOffsetX, logoOffsetY)}">
        ${resolveLogoHtml(logoPosition || "center")}
      </div>

      <!-- Video Container Frame (Rounded Corners & Subtle Border matching Canva Editor) -->
      <svg style="position: absolute; left: ${vLeft}px; top: ${vTop}px; width: ${vW}px; height: ${vH}px; pointer-events: none;" viewBox="0 0 ${vW} ${vH}">
        <defs>
          <mask id="video-corner-cut">
            <rect width="${vW}" height="${vH}" fill="white" />
            <rect width="${vW}" height="${vH}" rx="${cornerRadius}" fill="black" />
          </mask>
        </defs>
        <!-- Mask out the 4 sharp corners of the rectangular video with canvas white -->
        <rect width="${vW}" height="${vH}" fill="#FFFFFF" mask="url(#video-corner-cut)" />
        <!-- Clean rounded border matching Canva Editor (border border-black/5) -->
        <rect x="1.5" y="1.5" width="${vW - 3}" height="${vH - 3}" rx="${cornerRadius}" fill="none" stroke="rgba(0,0,0,0.12)" stroke-width="3" />
      </svg>

      <!-- Below Video Section: Badges, Headline, AI Source (Rapat & Rapi) -->
      <div style="position: absolute; top: ${belowVideoTop}px; left: 50px; right: 50px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px;">
        <!-- Category Badges (Pill Standar, Bersih Tanpa Shadow) -->
        <div${hit("kategori")} style="display: flex; justify-content: center; gap: 8px; flex-wrap: wrap;${classicWhiteShiftCss(badgeOffsetX, badgeOffsetY)}">
          ${categoryBadgesHtml}
        </div>

        <!-- Headline: Inter Font Besar Proporsional dengan Line-height Rapat -->
        <h1${hit("judul")} style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${
          headlineSize ? Math.round(headlineSize * 1.0) : 64
        }px; font-weight: 400; color: ${headlineColor || '#000000'}; line-height: ${headlineLineHeight || 1.14}; text-align: center; letter-spacing: ${headlineLetterSpacing !== undefined ? headlineLetterSpacing : -0.8}px; max-width: 980px;${headlineShift}">
          ${parsedHeadline}
        </h1>

        ${
          showSubtitle && subtitle
            ? `<p style="margin: 0; font-size: 24px; font-weight: 500; color: ${subtitleColor || '#475569'}; line-height: 1.35; max-width: 960px;${headlineShift}">${escapeHtml(subtitle)}</p>`
            : ""
        }

        <!-- Source Attribution / Copyright (Based on AI) -->
        <div${hit("sumber")} style="font-family: 'Inter', sans-serif; font-size: ${sourceType.fontSize}px; font-weight: 800; color: #111827; text-transform: uppercase; letter-spacing: ${sourceType.letterSpacing}px; text-align: center; max-width: 940px; margin-top: 2px;${classicWhiteShiftCss(sourceOffsetX, sourceOffsetY)}">
          ${escapeHtml(source)}
        </div>
      </div>

      <!-- Footer Branding Image / Watermark -->
      <div${hit("footer")} style="position: absolute; bottom: 50px; left: 0; right: 0;${classicWhiteShiftCss(footerOffsetX, footerOffsetY)}">
        ${resolveFooterHtml()}
      </div>
    `;
  } else if (layoutStyle === "breaking-bottom") {
    bodyContent = `
      <!-- Top Logo / Watermark -->
      <div style="position: absolute; top: 70px; right: 50px;">
        ${resolveLogoHtml("right", "background: rgba(0,0,0,0.65); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 16px;", true) || (watermark ? `<div style="background: rgba(0,0,0,0.65); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 10px 20px; color: #FFFFFF; font-weight: 900; font-size: 20px; letter-spacing: 2px;">${escapeHtml(watermark)}</div>` : '')}
      </div>

      <!-- Bottom Breaking News Bar -->
      <div style="position: absolute; bottom: 80px; left: 40px; right: 40px; display: flex; flex-direction: column;">
        <div style="align-self: flex-start; margin-bottom: -1px; z-index: 2;">
          ${categoryBadgesHtml}
        </div>
        <div style="background: rgba(11, 13, 17, 0.94); backdrop-filter: blur(16px); border: 2px solid ${categoryBg}; border-radius: 0 16px 0 0; padding: 26px 30px; box-shadow: 0 -8px 30px rgba(0,0,0,0.7);">
          <h1 style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${headlineSize}px; font-weight: 800; color: ${headlineColor}; line-height: ${headlineLineHeight || 1.18}; text-transform: uppercase; letter-spacing: ${headlineLetterSpacing !== undefined ? headlineLetterSpacing : -0.8}px;">
            ${parsedHeadline}
          </h1>
          ${
            showSubtitle && subtitle
              ? `<p style="margin: 14px 0 0 0; font-size: 22px; font-weight: 500; color: ${subtitleColor}; line-height: 1.4;">${escapeHtml(subtitle)}</p>`
              : ""
          }
        </div>
        <div style="background: #1E293B; border-radius: 0 0 16px 16px; padding: 14px 26px; display: flex; justify-content: space-between; align-items: center; font-size: 20px; font-family: 'JetBrains Mono', monospace; color: #CBD5E1;">
          <span>${escapeHtml(source)}</span>
          <span style="font-weight: 700; color: #EF4444; display: flex; align-items: center; gap: 8px;">
            <span style="width: 10px; height: 10px; border-radius: 50%; background: #EF4444; display: inline-block;"></span>
            <span>${escapeHtml(taglineCopy || "LIVE UPDATE")}</span>
          </span>
        </div>
      </div>
    `;
  } else if (layoutStyle === "split") {
    bodyContent = `
      <div style="position: absolute; top: 60px; left: 40px; right: 40px; display: flex; justify-content: space-between; align-items: center;">
        <div>
          ${categoryBadgesHtml}
        </div>
        <div>
          ${resolveLogoHtml(logoPosition || "right") || (watermark ? `<div style="color: #94A3B8; font-weight: 900; font-size: 22px; letter-spacing: 2px;">${escapeHtml(watermark)}</div>` : '')}
        </div>
      </div>

      <div style="position: absolute; bottom: ${(footerType !== 'none' && footerType !== 'text' ? 115 : 80) - cardOffsetY}px; left: 40px; right: 40px; background: ${hexToRgba(cardBg, 0.95)}; backdrop-filter: blur(20px); border: 1px solid rgba(255,255,255,0.12); border-radius: 24px; padding: 36px 32px; box-shadow: 0 12px 40px rgba(0,0,0,0.8);">
        <h1 style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${headlineSize}px; font-weight: 800; color: ${headlineColor}; line-height: ${headlineLineHeight || 1.18}; text-transform: uppercase; letter-spacing: ${headlineLetterSpacing !== undefined ? headlineLetterSpacing : -0.8}px;">
          ${parsedHeadline}
        </h1>
        ${
          showSubtitle && subtitle
            ? `<p style="margin: 20px 0 0 0; font-size: 24px; font-weight: 400; color: ${subtitleColor}; line-height: 1.5;">${escapeHtml(subtitle)}</p>`
            : ""
        }
        <div style="margin-top: 24px; padding-top: 18px; border-top: 1px solid rgba(255,255,255,0.1); display: flex; justify-content: space-between; align-items: center; font-family: 'JetBrains Mono', monospace; font-size: 19px; color: #94A3B8;">
          <span>${escapeHtml(source)}</span>
          <span style="font-weight: 700; color: #E2E8F0;">${escapeHtml(taglineCopy || brandLabel(brand, "PERSPEKTIF"))}</span>
        </div>
      </div>
      ${footerType !== 'none' && footerType !== 'text' ? `<div style="position: absolute; bottom: 35px; left: 0; right: 0;">${resolveFooterHtml()}</div>` : ''}
    `;
  } else if (layoutStyle === "cinematic") {
    bodyContent = `
      <div style="position: absolute; top: 70px; right: 50px;">
        ${resolveLogoHtml("right", "background: rgba(0,0,0,0.6); backdrop-filter: blur(8px); border-radius: 8px; padding: 8px 18px;", true) || (watermark ? `<div style="background: rgba(0,0,0,0.6); backdrop-filter: blur(8px); border-radius: 8px; padding: 8px 18px; color: #FFFFFF; font-weight: 900; font-size: 20px; letter-spacing: 2px;">${escapeHtml(watermark)}</div>` : '')}
      </div>

      <div style="position: absolute; bottom: 0; left: 0; right: 0; height: 600px; background: linear-gradient(to top, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.65) 60%, transparent 100%); pointer-events: none;"></div>

      <div style="position: absolute; bottom: ${footerType !== 'none' ? '120px' : '70px'}; left: 50px; right: 50px; display: flex; flex-direction: column; gap: 14px;">
        <div style="align-self: flex-start;">
          ${categoryBadgesHtml}
        </div>
        <h1 style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${headlineSize}px; font-weight: 900; color: ${headlineColor}; line-height: ${headlineLineHeight || 1.15}; text-transform: uppercase; text-shadow: 0 4px 20px rgba(0,0,0,0.9); letter-spacing: ${headlineLetterSpacing !== undefined ? headlineLetterSpacing : -0.8}px;">
          ${parsedHeadline}
        </h1>
        ${
          showSubtitle && subtitle
            ? `<p style="margin: 0; font-size: 23px; font-weight: 500; color: ${subtitleColor}; line-height: 1.4; text-shadow: 0 2px 10px rgba(0,0,0,0.9);">${escapeHtml(subtitle)}</p>`
            : ""
        }
        <div style="margin-top: 4px; font-size: 19px; font-family: 'JetBrains Mono', monospace; color: #CBD5E1; text-shadow: 0 2px 8px rgba(0,0,0,0.9);">
          ${escapeHtml(source)}
        </div>
      </div>
      ${footerType !== 'none' ? `<div style="position: absolute; bottom: 42px; left: 0; right: 0;">${resolveFooterHtml()}</div>` : ''}
    `;
  } else {
    // Default: headline-top (Classic News Reel)
    const hlBgStyle = headlineBg && headlineBg !== "transparent"
      ? `background: ${headlineBg}; padding: 12px 20px; border-radius: 12px; display: inline-block;`
      : "";

    bodyContent = `
      <!-- Top Section -->
      <div style="position: absolute; top: 70px; left: 45px; right: 45px; display: flex; flex-direction: column; gap: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            ${categoryBadgesHtml}
          </div>
          <div>
            ${resolveLogoHtml(logoPosition || "right") || (watermark ? `<div style="color: #94A3B8; font-weight: 900; font-size: 22px; letter-spacing: 2px;">${escapeHtml(watermark)}</div>` : '')}
          </div>
        </div>

        <div style="${hlBgStyle}">
          <h1 style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${headlineSize}px; font-weight: 900; color: ${headlineColor}; line-height: ${headlineLineHeight || 1.15}; text-transform: uppercase; text-shadow: 0 4px 18px rgba(0,0,0,0.85); letter-spacing: ${headlineLetterSpacing !== undefined ? headlineLetterSpacing : -0.8}px;">
            ${parsedHeadline}
          </h1>
        </div>
      </div>

      <!-- Bottom Section -->
      <div style="position: absolute; bottom: ${footerType !== 'none' && footerType !== 'text' ? '100px' : '80px'}; left: 45px; right: 45px; background: rgba(11, 13, 17, 0.88); backdrop-filter: blur(16px); border: 1px solid rgba(255,255,255,0.12); border-radius: 18px; padding: 22px 26px; box-shadow: 0 10px 30px rgba(0,0,0,0.7);">
        ${
          showSubtitle && subtitle
            ? `<p style="margin: 0 0 14px 0; font-size: 23px; font-weight: 500; color: ${subtitleColor}; line-height: 1.4;">${escapeHtml(subtitle)}</p>`
            : ""
        }
        <div style="display: flex; justify-content: space-between; align-items: center; font-family: 'JetBrains Mono', monospace; font-size: 19px; color: #94A3B8; border-top: ${showSubtitle && subtitle ? '1px solid rgba(255,255,255,0.1)' : 'none'}; padding-top: ${showSubtitle && subtitle ? '12px' : '0'};">
          <span>${escapeHtml(source)}</span>
          <span style="font-weight: 700; color: #E2E8F0;">${escapeHtml(taglineCopy || brand.tagline)}</span>
        </div>
      </div>
      ${footerType !== 'none' && footerType !== 'text' ? `<div style="position: absolute; bottom: 35px; left: 0; right: 0;">${resolveFooterHtml()}</div>` : ''}
    `;
  }

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <link href="${fontOrigin}/fonts/google/news-overlay.css" rel="stylesheet">
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: ${width}px;
      height: ${height}px;
      background: transparent !important;
      overflow: hidden;
      font-family: 'Nunito Sans', -apple-system, BlinkMacSystemFont, sans-serif;
    }
  </style>
</head>
<body>
  ${bodyContent}
</body>
</html>
  `;
}

export function escapeHtml(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
