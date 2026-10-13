import { expect, test } from "bun:test";
import {
  HIGHLIGHT_DEFAULTS, HIGHLIGHT_ID, HIGHLIGHT_SLUG, HIGHLIGHT_FIELDS, resolveHighlight, validateHighlight, renderHighlightHtml,
  highlightHeadlineHtml, highlightVideoFilter, highlightFrameHeight, isHighlight,
  templateRegistry, getBuiltInTemplateDefaults, templateIdForSlug, validateTemplateDefaultConfig, pickTemplateDefaultConfig,
  applyBrandKit, brandKitFamilyFor, DEFAULT_BRAND_KIT, isReelsCard, isMusicLyrics, REELS_CARD_DEFAULTS, validateReelsCard,
} from "../packages/template-engine/src";
import { mokulturImageInput, mokulturUrlAssets } from "./helpers/mokultur-brand";
import { highlightFfmpegArgs } from "../apps/video-renderer/src/highlight";
import { withSubtitleFilter } from "../apps/video-renderer/src/subtitles";
import { VIDEO_OUTPUT_TEMPLATES, templatesForFormat } from "../apps/web/src/lib/output-formats";
import { suggestHighlightLabel } from "../apps/web/src/lib/server/label-suggest";

const example = resolveHighlight({ headline: "Salah Satu Lagu Terbaik\nTHIS IS SO PEAK 🔥🥶", labelLine1: "Frederic", labelLine2: "Oddloop", partnerLogoUrl: "/api/storage/branding/logo_1_podium.png" });

test("registered as a fixed 9:16 video template with coded defaults; other templates untouched", () => {
  expect(templateRegistry.get(HIGHLIGHT_SLUG)).toMatchObject({ id: HIGHLIGHT_ID, name: "Highlight", type: "video", dimensions: { width: 1080, height: 1920 } });
  expect(templateRegistry.get(HIGHLIGHT_ID)).toEqual(templateRegistry.get(HIGHLIGHT_SLUG));
  expect(templateIdForSlug(HIGHLIGHT_SLUG)).toBe(HIGHLIGHT_ID);
  expect([isHighlight(HIGHLIGHT_ID), isHighlight(HIGHLIGHT_SLUG), isHighlight("mokultur-reels-card"), isReelsCard(HIGHLIGHT_ID), isMusicLyrics(HIGHLIGHT_ID)]).toEqual([true, true, false, false, false]);
  const defaults = getBuiltInTemplateDefaults(HIGHLIGHT_ID);
  expect(defaults).toMatchObject({ layoutStyle: HIGHLIGHT_SLUG, aspectRatio: "9:16", canvasBg: "#FFFFFF", headlineBoxColor: "#F1FF32", frameTop: 420, frameHeight: 608, logoType: "dual", footerType: "none", partnerLogoUrl: "" });
  // Headline and label text are per output.
  expect(defaults.headline).toBeUndefined();
  expect(defaults.labelLine1).toBeUndefined();
  expect(validateTemplateDefaultConfig({ ...defaults })).toBeNull();
  expect(validateHighlight(HIGHLIGHT_DEFAULTS)).toBeNull();
  expect(validateReelsCard(REELS_CARD_DEFAULTS)).toBeNull();
  expect(VIDEO_OUTPUT_TEMPLATES.some(t => t.id === HIGHLIGHT_ID)).toBe(true);
  expect(templatesForFormat("video").some(t => t.id === HIGHLIGHT_ID)).toBe(true);
});

test("saved defaults keep the design and the partner logo, never the headline/label text or framing", () => {
  const picked = pickTemplateDefaultConfig({ ...example, headlineSize: 60, mediaOffsetX: 40, mediaDuration: 12 });
  expect(picked).toMatchObject({ headlineSize: 60, partnerLogoUrl: "/api/storage/branding/logo_1_podium.png", headlineBoxColor: "#F1FF32", labelBarColor: "#F1FF32", layoutStyle: HIGHLIGHT_SLUG });
  for (const key of ["headline", "labelLine1", "labelLine2", "mediaOffsetX", "mediaDuration"]) expect(picked[key]).toBeUndefined();
  expect(validateTemplateDefaultConfig({ ...picked })).toBeNull();
  expect(validateTemplateDefaultConfig({ ...picked, partnerLogoUrl: "https://evil.example/logo.png" })).toContain("Logo partner");
});

test("validation: ranges, colours, text limits, branding URLs and geometry", () => {
  expect(validateHighlight(example)).toBeNull();
  for (const [patch, message] of [
    [{ headlineSize: 500 }, "Ukuran"], [{ headlineBoxColor: "yellow" }, "hex"], [{ headlineAlign: "justify" }, "pilihan"],
    [{ labelShadow: "yes" }, "tidak valid"], [{ headline: "x".repeat(401) }, "Judul"], [{ labelLine1: "x".repeat(81) }, "Label"],
    [{ labelLine2: 5 }, "Label"], [{ partnerLogoUrl: "/api/storage/branding/../secret.png" }, "Logo partner"],
    [{ partnerLogoUrl: "http://127.0.0.1/private.png" }, "Logo partner"], [{ aspectRatio: "4:5" }, "1080 × 1920"],
    [{ frameTop: 1500, frameHeight: 608 }, "Bingkai"], [{ headlineWidth: 1000, headlineX: 100 }, "Judul keluar"],
    [{ labelY: 600 }, "Label"], [{ mediaScale: 0.5 }, "Zoom"], [{ logoType: "custom" }, "pilihan"],
  ] as const) expect(validateHighlight({ ...example, ...patch })).toContain(message);
  expect(validateHighlight({ ...example, partnerLogoUrl: "" })).toBeNull();
  expect(validateHighlight(example, 0)).toContain("Durasi");
  expect(validateHighlight([])).not.toBeNull();
  expect(highlightFrameHeight({ frameHeight: 607 })).toBe(608);
});

test("headline: escaped, **bold**, one box fragment per typed line, blank lines collapse", () => {
  expect(highlightHeadlineHtml("Salah Satu Lagu Terbaik\n\n  THIS IS SO PEAK 🔥🥶  \n")).toBe("Salah Satu Lagu Terbaik<br>THIS IS SO PEAK 🔥🥶");
  expect(highlightHeadlineHtml("A **<b>bold</b>** & \"q\"", 900)).toBe('A <strong style="font-weight:900">&lt;b&gt;bold&lt;/b&gt;</strong> &amp; &quot;q&quot;');
  const html = renderHighlightHtml({ ...example, headline: "<img src=x onerror=alert(1)>\n**Peak**" });
  expect(html).not.toContain("<img src=x");
  expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;<br><strong");
  // Script-free overlay; per-line boxes come from box-decoration-break on one inline span.
  expect(html).not.toContain("<script");
  expect(html).toMatch(/id="hl-headline-text" style="background:#F1FF32;padding:6px 18px;border-radius:0px;-webkit-box-decoration-break:clone;box-decoration-break:clone;"/);
  expect(renderHighlightHtml({ ...example, headlineBox: false })).not.toContain("box-decoration-break");
  expect(renderHighlightHtml({ ...example, headline: "" })).not.toContain("hl-headline");
});

test("overlay: three logos in order, label with bar inside the frame corner, escaped text, optional mask and footer", () => {
  const html = renderHighlightHtml(example, mokulturUrlAssets());
  const order = ["logo-mokultur.png", "logo-ngobrolin.png", "/api/storage/branding/logo_1_podium.png"].map(src => html.indexOf(src));
  expect(order.every(index => index > 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(html).toContain(`top:${420 + 32}px`);
  expect(html).toContain("Frederic<br>Oddloop");
  expect(html).toContain("background:#F1FF32\"></div>");
  expect(renderHighlightHtml({ ...example, logoType: "none", partnerLogoUrl: "" })).not.toContain("<img");
  expect(renderHighlightHtml({ ...example, logoType: "ngobrolin" }, mokulturUrlAssets())).toContain("logo-ngobrolin.png");
  expect(renderHighlightHtml({ ...example, logoType: "ngobrolin" }, mokulturUrlAssets())).not.toContain("logo-mokultur.png");
  expect(renderHighlightHtml({ ...example, partnerLogoUrl: "" }, { ...mokulturUrlAssets(), primaryLogo: "m", secondaryLogo: "n", socialFooter: "f", font: "x", partner: "data:image/png;base64,AA" })).toContain('src="data:image/png;base64,AA"');
  expect(renderHighlightHtml({ ...example, labelLine1: "", labelLine2: "" })).not.toContain("hl-label");
  expect(renderHighlightHtml({ ...example, labelLine1: "<Ado>" })).toContain("&lt;Ado&gt;");
  expect(renderHighlightHtml(example)).not.toContain("hl-frame-mask");
  expect(renderHighlightHtml({ ...example, frameRadius: 24 })).toContain("box-shadow:0 0 0 48px #FFFFFF");
  expect(renderHighlightHtml(example)).not.toContain("hl-footer");
  expect(renderHighlightHtml({ ...example, footerType: "official-socials" }, mokulturUrlAssets())).toContain("footer-mokultur.png");
  expect(() => renderHighlightHtml({ ...example, frameTop: 1800 })).toThrow("Bingkai");
});

test("ffmpeg graph: canvas, media covering the 16:9 frame, overlay PNG, ends in [out] for subtitles", () => {
  const filter = highlightVideoFilter(example, 12);
  expect(filter).toBe([
    "[0:v]setpts=PTS-STARTPTS,setsar=1,fps=30,scale=1080:608:force_original_aspect_ratio=increase:force_divisible_by=2:flags=lanczos[fg]",
    "color=c=0x000000:s=1080x608:r=30:d=12[fb]",
    "[fb][fg]overlay=x=(W-w)/2+0:y=(H-h)/2+0:shortest=1[framed]",
    "color=c=0xFFFFFF:s=1080x1920:r=30:d=12[bg]",
    "[bg][framed]overlay=0:420:shortest=1[media]",
    "[media][1:v]overlay=0:0:eof_action=repeat[out]",
  ].join(";"));
  expect(highlightVideoFilter({ ...example, mediaScale: 1.5, mediaOffsetX: -40, mediaOffsetY: 25, canvasBg: "#101010" }, 5)).toContain("scale=1620:912:");
  expect(highlightVideoFilter({ ...example, mediaOffsetX: -40, mediaOffsetY: 25 }, 5)).toContain("overlay=x=(W-w)/2+-40:y=(H-h)/2+25");
  const video = highlightFfmpegArgs("in.mp4", true, "overlay.png", "out.mp4", example, 12, 20, "medium");
  expect(video.slice(video.indexOf("-map"), video.indexOf("-map") + 4)).toEqual(["-map", "[out]", "-map", "0:a?"]);
  const photo = highlightFfmpegArgs("in.jpg", false, "overlay.png", "out.mp4", example, 10, 20, "medium");
  expect(photo).toContain("-loop");
  expect(photo).toContain("2:a");
  // Auto subtitles append after [out] like every other layout.
  const withSubs = withSubtitleFilter(video, "subtitles=x.ass");
  expect(withSubs[withSubs.indexOf("-filter_complex") + 1]).toContain("subtitles=x.ass");
});

test("brand kit: category colours → boxes, label bar and text; background → canvas; custom kit logo → partner", () => {
  expect(brandKitFamilyFor({ type: "video", templateId: HIGHLIGHT_ID })).toBe("highlight");
  expect(brandKitFamilyFor({ type: "video", config: { layoutStyle: HIGHLIGHT_SLUG } })).toBe("highlight");
  const kit = { ...DEFAULT_BRAND_KIT, categoryBackground: "#00E5FF", categoryText: "#101010", background: "#F3F0E9", headlineFont: "georgia" as const, bodyFont: "arial" as const, logo: { variant: "mokultur" as const } };
  const next = applyBrandKit("highlight", example, kit);
  expect(next).toMatchObject({ headlineBoxColor: "#00E5FF", labelBarColor: "#00E5FF", headlineColor: "#101010", canvasBg: "#F3F0E9", headlineFont: "Georgia", labelFont: "Arial", logoType: "mokultur" });
  // Content and framing untouched; result stays valid.
  for (const key of ["headline", "labelLine1", "labelLine2", "partnerLogoUrl", "mediaScale", "frameTop", "labelColor"]) expect(next[key]).toEqual(example[key]);
  expect(validateHighlight(next)).toBeNull();
  // The default Mokultur kit keeps the neon boxes (its accent is the editorial red).
  expect(applyBrandKit("highlight", example, DEFAULT_BRAND_KIT).headlineBoxColor).toBe("#F1FF32");
  const custom = applyBrandKit("highlight", example, { ...DEFAULT_BRAND_KIT, logo: { variant: "custom", customUrl: "/api/storage/branding/logo_kit.png" } });
  expect(custom).toMatchObject({ partnerLogoUrl: "/api/storage/branding/logo_kit.png", logoType: "dual" });
  expect(validateHighlight(custom)).toBeNull();
  expect(HIGHLIGHT_FIELDS.find(f => f.key === "headlineBoxColor")?.default).toBe("#F1FF32");
});

test("label suggestion: confirmed song first, then AI, then title heuristic within the time limit", async () => {
  const context = async () => ({ title: "Frederic - Oddloop (Official Video)", filename: "clip.mp4" });
  expect(await suggestHighlightLabel({ knownSongs: async () => [{ title: "", artist: "x", source: "music" }, { title: "オドループ", artist: "フレデリック", source: "lyrics" }], context, identify: async () => { throw new Error("must not run"); } }))
    .toEqual({ line1: "フレデリック", line2: "オドループ", source: "lyrics" });
  expect(await suggestHighlightLabel({ knownSongs: async () => [], context, identify: async () => ({ title: "Oddloop", artist: "Frederic", confidence: 0.9, method: "ai" }) }))
    .toEqual({ line1: "Frederic", line2: "Oddloop", source: "ai", confidence: 0.9 });
  // Identification failing or hanging falls back to the source title.
  expect(await suggestHighlightLabel({ knownSongs: async () => { throw new Error("db"); }, context, identify: async () => null }))
    .toMatchObject({ line1: "Frederic", line2: "Oddloop", source: "heuristic" });
  const started = Date.now();
  expect(await suggestHighlightLabel({ knownSongs: async () => [], context, identify: () => new Promise(() => {}), timeoutMs: 50 }))
    .toMatchObject({ line1: "Frederic", source: "heuristic" });
  expect(Date.now() - started).toBeLessThan(2000);
  expect(await suggestHighlightLabel({ knownSongs: async () => [], context: async () => ({ title: "Momen terbaik konser" }), identify: async () => null })).toBeNull();
});
