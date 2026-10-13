/**
 * Overlay HTML (transparent PNG source) and the ffmpeg composition for the flat news layouts:
 * Mokultur Classic White ("mokultur-white"), headline-top, breaking-bottom, split and cinematic.
 * Pure functions, no database: renderVideo() and the tests call the same code.
 */
import fsSync from "node:fs";
import path from "node:path";
import { classicWhiteMediaOffsetX, classicWhiteOffset, classicWhiteShiftCss, classicWhiteSourceType, isPopCultureReel, getBuiltInTemplateDefaults } from "../../../packages/template-engine/src/index";

let cachedMokulturLogoDataUri: string | null = null;
let cachedNgobrolinLogoDataUri: string | null = null;
let cachedFooterLogoDataUri: string | null = null;

/**
 * Render inputs for the flat news layouts, with the same fallbacks renderVideo() always used.
 * Classic White also gets its element offsets and source size (0 / 1 when unset).
 */
export function resolveNewsRender(config: Record<string, any>, outputName?: string | null, templateId?: string | null) {
  const builtInDefaults = getBuiltInTemplateDefaults(config.layoutStyle || templateId || undefined);
  const layoutStyle = config.layoutStyle || "headline-top";
  const headline = config.headline || outputName || "Mokultur Reel";
  const category = config.category || "BERITA KULTUR";
  const categoryBg = config.categoryBg || (layoutStyle === "mokultur-white" ? "#F1FF32" : "#E53E3E");
  const categoryColor = config.categoryColor || (layoutStyle === "mokultur-white" ? "#000000" : "#FFFFFF");
  const headlineBg = config.headlineBg || "transparent";
  const headlineColor = config.headlineColor || (layoutStyle === "mokultur-white" ? "#000000" : "#FFFFFF");
  const headlineSize = config.headlineSize ?? builtInDefaults.headlineSize ?? (layoutStyle === "mokultur-white" ? 64 : 48);
  const headlineLineHeight = config.headlineLineHeight !== undefined ? Number(config.headlineLineHeight) : Number(builtInDefaults.headlineLineHeight ?? (layoutStyle === "mokultur-white" ? 1.14 : 1.15));
  const headlineLetterSpacing = config.headlineLetterSpacing !== undefined ? Number(config.headlineLetterSpacing) : Number(builtInDefaults.headlineLetterSpacing ?? -0.8);
  const subtitle = config.subtitle || "";
  const subtitleColor = config.subtitleColor || (layoutStyle === "mokultur-white" ? "#475569" : "#E2E8F0");
  const source = config.source || "@mokultur";
  const watermark = config.watermark || "MOKULTUR";
  const mediaFit = config.mediaFit || builtInDefaults.mediaFit || (layoutStyle === "mokultur-white" ? "contain" : "blur-backdrop");
  const mediaScale = config.mediaScale !== undefined ? config.mediaScale : Number(builtInDefaults.mediaScale ?? 1.0);
  const mediaOffsetY = config.mediaOffsetY !== undefined ? config.mediaOffsetY : 0;
  const blurIntensity = config.blurIntensity !== undefined ? config.blurIntensity : 25;
  const logoScale = config.logoScale !== undefined ? config.logoScale : 0.8;
  const badgeScale = config.badgeScale !== undefined ? config.badgeScale : 1.0;
  const watermarkScale = config.watermarkScale !== undefined ? config.watermarkScale : 1.0;

  // Universal Customization Fields
  const logoType = config.logoType || (layoutStyle === "mokultur-white" ? "dual" : "mokultur");
  const customLogoUrl = config.customLogoUrl || "";
  const logoPosition = config.logoPosition || (layoutStyle === "mokultur-white" ? "center" : "right");
  const taglineCopy = config.taglineCopy !== undefined ? config.taglineCopy : "";
  const showSubtitle = config.showSubtitle !== undefined ? config.showSubtitle : (layoutStyle !== "mokultur-white");
  const footerType = config.footerType || (layoutStyle === "mokultur-white" ? "official-socials" : "text");
  const customFooterUrl = config.customFooterUrl || "";
  const cardBg = config.cardBg || builtInDefaults.cardBg || "#0F172A";
  const cardOffsetY = Math.max(-240, Math.min(240, Number(config.cardOffsetY ?? builtInDefaults.cardOffsetY ?? 0)));

  const targetW = Math.min(Math.round(1008 * mediaScale), 1050);
  const targetH = Math.min(Math.round(570 * mediaScale), 650);
  // 360px = 120px * 3 (matching CanvaEditor 360x640 preview at 1080x1920)
  const videoTop = 360 + Math.round(mediaOffsetY || 0);

  const width = isPopCultureReel(layoutStyle) ? 1080 : config.width || 1080;
  const height = isPopCultureReel(layoutStyle) ? 1920 : config.height || 1920;

  // Classic White: elements moved or resized in the editor (all 0 / 1 for older outputs).
  const classic = layoutStyle === "mokultur-white";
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
    builtInDefaults, layoutStyle, headline, category, categoryBg, categoryColor, headlineBg, headlineColor, headlineSize,
    headlineLineHeight, headlineLetterSpacing, subtitle, subtitleColor, source, watermark, mediaFit, mediaScale, mediaOffsetY,
    blurIntensity, logoScale, badgeScale, watermarkScale, logoType, customLogoUrl, logoPosition, taglineCopy, showSubtitle,
    footerType, customFooterUrl, cardBg, cardOffsetY, targetW, targetH, videoTop, width, height, ...layout,
  };
}
export type NewsRender = ReturnType<typeof resolveNewsRender>;

/** generateNewsOverlayHtml() options for a resolved render. */
export function newsOverlayOptions(r: NewsRender, customLogoDataUri = "", customFooterDataUri = ""): Parameters<typeof generateNewsOverlayHtml>[0] {
  return {
    width: r.width,
    height: r.height,
    category: r.category,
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

export function getMokulturLogos(): { mokultur: string; ngobrolin: string; footer: string } {
  if (!cachedMokulturLogoDataUri) {
    const candidates = [
      path.resolve(__dirname, "../../web/static/logos/logo-mokultur.png"),
      path.resolve(process.cwd(), "apps/web/static/logos/logo-mokultur.png"),
      "/home/bagas/www/mokusocial/apps/web/static/logos/logo-mokultur.png",
    ];
    const found = candidates.find((p) => fsSync.existsSync(p));
    if (found) {
      cachedMokulturLogoDataUri = `data:image/png;base64,${fsSync.readFileSync(found).toString("base64")}`;
    } else {
      cachedMokulturLogoDataUri = "";
    }
  }
  if (!cachedNgobrolinLogoDataUri) {
    const candidates = [
      path.resolve(__dirname, "../../web/static/logos/logo-ngobrolin.png"),
      path.resolve(process.cwd(), "apps/web/static/logos/logo-ngobrolin.png"),
      "/home/bagas/www/mokusocial/apps/web/static/logos/logo-ngobrolin.png",
    ];
    const found = candidates.find((p) => fsSync.existsSync(p));
    if (found) {
      cachedNgobrolinLogoDataUri = `data:image/png;base64,${fsSync.readFileSync(found).toString("base64")}`;
    } else {
      cachedNgobrolinLogoDataUri = "";
    }
  }
  if (!cachedFooterLogoDataUri) {
    const candidates = [
      path.resolve(__dirname, "../../web/static/logos/footer-mokultur.png"),
      path.resolve(process.cwd(), "apps/web/static/logos/footer-mokultur.png"),
      "/home/bagas/www/mokusocial/apps/web/static/logos/footer-mokultur.png",
    ];
    const found = candidates.find((p) => fsSync.existsSync(p));
    if (found) {
      cachedFooterLogoDataUri = `data:image/png;base64,${fsSync.readFileSync(found).toString("base64")}`;
    } else {
      cachedFooterLogoDataUri = "";
    }
  }
  return {
    mokultur: cachedMokulturLogoDataUri || "",
    ngobrolin: cachedNgobrolinLogoDataUri || "",
    footer: cachedFooterLogoDataUri || "",
  };
}

export function generateNewsOverlayHtml(opts: {
  width: number;
  height: number;
  category: string;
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
}): string {
  const {
    width,
    height,
    category,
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
    logoType = (layoutStyle === "mokultur-white" ? "dual" : "mokultur"),
    customLogoDataUri = "",
    logoScale = 0.8,
    logoPosition = (layoutStyle === "mokultur-white" ? "center" : "right"),
    taglineCopy = "",
    showSubtitle = (layoutStyle !== "mokultur-white"),
    footerType = (layoutStyle === "mokultur-white" ? "official-socials" : "text"),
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
  } = opts;

  const { mokultur: logoMokulturData, ngobrolin: logoNgobrolinData, footer: footerLogoData } = getMokulturLogos();

  // Helper 1: Dynamic Markdown Bold Parser
  const parsedHeadline = escapeHtml(headline).replace(
    /\*\*([^*]+)\*\*/g,
    `<strong style="font-weight: 700; color: ${headlineColor || (layoutStyle === 'mokultur-white' ? '#000000' : '#FFFFFF')};">$1</strong>`
  );

  // Helper 2: Category Badges Resolver (Multi-pill)
  const rawCategories = (category || "BERITA KULTUR").split(/[,/]/);
  const bScale = Number(badgeScale) || 1.0;
  const badgeFontSize = Math.round(26 * bScale);
  const badgePadY = Math.max(3, Math.round(7 * bScale));
  const badgePadX = Math.max(12, Math.round(24 * bScale));
  const categoryBadgesHtml = rawCategories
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

  // Helper 3: Logo Resolver
  const resolveLogoHtml = (pos: "center" | "left" | "right" = "center", extraCss: string = "") => {
    if (logoType === "none") return "";
    const logoH = Math.round(48 * (logoScale || 0.8));
    const justify = pos === "center" ? "center" : pos === "left" ? "flex-start" : "flex-end";
    if (logoType === "dual") {
      return `
        <div style="display: flex; justify-content: ${justify}; align-items: center; gap: 16px; ${extraCss}">
          <img src="${logoMokulturData}" style="height: ${logoH}px; object-fit: contain;" />
          <img src="${logoNgobrolinData}" style="height: ${logoH}px; object-fit: contain;" />
        </div>
      `;
    }
    let src = logoMokulturData;
    if (logoType === "ngobrolin") src = logoNgobrolinData;
    else if (logoType === "custom" && customLogoDataUri) src = customLogoDataUri;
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
    const isDarkLayout = layoutStyle !== "mokultur-white";
    const invertFilter = (isDarkLayout && footerType === "official-socials") ? "filter: brightness(0) invert(1); opacity: 0.92;" : "";
    if (footerType === "official-socials") {
      return `
        <div style="display: flex; justify-content: center; align-items: center; ${extraCss}">
          <img src="${footerLogoData || logoMokulturData}" style="height: ${wmH}px; object-fit: contain; ${invertFilter}" />
        </div>
      `;
    }
    if (footerType === "logo-single") {
      return `
        <div style="display: flex; justify-content: center; align-items: center; ${extraCss}">
          <img src="${logoMokulturData}" style="height: ${wmH}px; object-fit: contain;" />
        </div>
      `;
    }
    if (footerType === "custom") {
      const src = customFooterDataUri || footerLogoData || logoMokulturData;
      return `
        <div style="display: flex; justify-content: center; align-items: center; ${extraCss}">
          <img src="${src}" style="height: ${wmH}px; object-fit: contain;" />
        </div>
      `;
    }
    // Text watermark
    return `
      <div style="display: flex; justify-content: center; align-items: center; font-family: 'JetBrains Mono', 'Inter', monospace; font-weight: 900; font-size: ${Math.round(20 * (watermarkScale || 1.0))}px; letter-spacing: 2px; color: ${isDarkLayout ? '#CBD5E1' : '#64748B'}; text-transform: uppercase; ${extraCss}">
        ${escapeHtml(watermark || "@mokultur")}
      </div>
    `;
  };

  let bodyContent = "";

  if (layoutStyle === "mokultur-white") {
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
      <div style="position: absolute; top: 70px; left: 0; right: 0;${classicWhiteShiftCss(logoOffsetX, logoOffsetY)}">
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
        <div style="display: flex; justify-content: center; gap: 8px; flex-wrap: wrap;${classicWhiteShiftCss(badgeOffsetX, badgeOffsetY)}">
          ${categoryBadgesHtml}
        </div>

        <!-- Headline: Inter Font Besar Proporsional dengan Line-height Rapat -->
        <h1 style="margin: 0; font-family: 'Inter', sans-serif; font-size: ${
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
        <div style="font-family: 'Inter', sans-serif; font-size: ${sourceType.fontSize}px; font-weight: 800; color: #111827; text-transform: uppercase; letter-spacing: ${sourceType.letterSpacing}px; text-align: center; max-width: 940px; margin-top: 2px;${classicWhiteShiftCss(sourceOffsetX, sourceOffsetY)}">
          ${escapeHtml(source)}
        </div>
      </div>

      <!-- Footer Branding Image / Watermark -->
      <div style="position: absolute; bottom: 50px; left: 0; right: 0;${classicWhiteShiftCss(footerOffsetX, footerOffsetY)}">
        ${resolveFooterHtml()}
      </div>
    `;
  } else if (layoutStyle === "breaking-bottom") {
    bodyContent = `
      <!-- Top Logo / Watermark -->
      <div style="position: absolute; top: 70px; right: 50px;">
        ${resolveLogoHtml("right", "background: rgba(0,0,0,0.65); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 16px;") || (watermark ? `<div style="background: rgba(0,0,0,0.65); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 10px 20px; color: #FFFFFF; font-weight: 900; font-size: 20px; letter-spacing: 2px;">${escapeHtml(watermark)}</div>` : '')}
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
          <span style="font-weight: 700; color: #E2E8F0;">${escapeHtml(taglineCopy || "MOKULTUR PERSPEKTIF")}</span>
        </div>
      </div>
      ${footerType !== 'none' && footerType !== 'text' ? `<div style="position: absolute; bottom: 35px; left: 0; right: 0;">${resolveFooterHtml()}</div>` : ''}
    `;
  } else if (layoutStyle === "cinematic") {
    bodyContent = `
      <div style="position: absolute; top: 70px; right: 50px;">
        ${resolveLogoHtml("right", "background: rgba(0,0,0,0.6); backdrop-filter: blur(8px); border-radius: 8px; padding: 8px 18px;") || (watermark ? `<div style="background: rgba(0,0,0,0.6); backdrop-filter: blur(8px); border-radius: 8px; padding: 8px 18px; color: #FFFFFF; font-weight: 900; font-size: 20px; letter-spacing: 2px;">${escapeHtml(watermark)}</div>` : '')}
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
          <span style="font-weight: 700; color: #E2E8F0;">${escapeHtml(taglineCopy || "MOKULTUR NEWS")}</span>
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
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Nunito+Sans:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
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
