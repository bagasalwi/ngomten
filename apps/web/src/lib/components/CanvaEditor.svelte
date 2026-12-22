<script lang="ts">
  import TimeWindowFields from "./TimeWindowFields.svelte";
  import PlaybackBar from "./PlaybackBar.svelte";
  import ZoomControl from "./ZoomControl.svelte";
  import { previewZoom } from "$lib/preview-zoom";
  // Each editor opens with the whole design in view (the zoom is for this visit only).
  previewZoom.set(1);
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import { playableVideoSrc } from "$lib/playable-video";
  import { onMount, onDestroy } from "svelte";
  import { EditHistory, historyKey, outsideTextInput } from "$lib/editor-history";
  import { workspaceHeight } from "$lib/workspace-height";
  import { REELS_CARD_DEFAULTS, TWEET_THEMES, isReelsCard, isReelsCoverTemplate, validateReelsCard, resolveReelsCard } from "@ngomten/template-engine";
  import ReelsCardControls from "./ReelsCardControls.svelte";
  import ReelsInsertsPanel from "./ReelsInsertsPanel.svelte";
  import ReelsTrimControls from "./ReelsTrimControls.svelte";
  import TweetCardFields from "./TweetCardFields.svelte";
  import ReelsCardPreview from "./ReelsCardPreview.svelte";
  import ReelsTimeline from "./ReelsTimeline.svelte";
  import { keptRange as keptRangeOf, mediaPieces, NO_MEDIA_CUT, pickMediaCut, piecesPatch, reelKeptRange } from "@ngomten/template-engine";
  import { videoPeaks } from "$lib/video-peaks";
  import JoinVideosDialog from "./JoinVideosDialog.svelte";
  import ReelAudioControls from "./ReelAudioControls.svelte";
  import { previewSound } from "$lib/preview-sound";
  import { resolveReelAudio, reelAudioUntouched } from "@ngomten/template-engine/src/reel-audio";
  import { frameClock, inKept, intoKept, keptPlayer, reelClock, sourceClock } from "$lib/kept-playback";
  import { reelsPreviewSeek, reelsPreviewTime } from "$lib/card-reels-edit";
  import { MUSIC_LYRICS_DEFAULTS, isMusicLyrics, validateMusicLyrics, resolveMusicLyrics } from "@ngomten/template-engine";
  import MusicLyricsPanel from "./MusicLyricsPanel.svelte";
  import MusicLyricsControls from "./MusicLyricsControls.svelte";
  import MusicLyricsPreview from "./MusicLyricsPreview.svelte";
  import { MUSIC_LAYOUTS, MUSIC_LAYOUT_DEFAULTS, MUSIC_OUTPUT_KEYS, isMusicLayout, musicLayoutOf, resolveMusicLayout, validateMusicLayout } from "@ngomten/template-engine";
  import MusicLayoutPanel from "./MusicLayoutPanel.svelte";
  import MusicLayoutControls from "./MusicLayoutControls.svelte";
  import MusicLayoutPreview from "./MusicLayoutPreview.svelte";
  import { HIGHLIGHT_DEFAULTS, isHighlight, validateHighlight, resolveHighlight } from "@ngomten/template-engine";
  import HighlightPanel from "./HighlightPanel.svelte";
  import HighlightControls from "./HighlightControls.svelte";
  import HighlightPreview from "./HighlightPreview.svelte";
  import { REELS_DESIGNS, REELS_DESIGN_DEFAULTS, REELS_OUTPUT_KEYS, REELS_TEXT_LIMITS, isReelsCompare, isReelsDesign, reelsDesignOf, resolveReelsDesign, validateReelsDesign } from "@ngomten/template-engine";
  import ReelsDesignPanel from "./ReelsDesignPanel.svelte";
  import ReelsDesignControls from "./ReelsDesignControls.svelte";
  import ReelsDesignPreview from "./ReelsDesignPreview.svelte";
  import CompareMediaPicker from "./CompareMediaPicker.svelte";
  import ImagePicker from "./editor/ImagePicker.svelte";
  import TitleField from "./editor/TitleField.svelte";
  import { titleIdeasFor } from "$lib/title-ideas";
  import TemplatePreview from "./TemplatePreview.svelte";
  import LayerTemplatePreview from "./builder/LayerTemplatePreview.svelte";
  import LayersReelPreview from "./builder/LayersReelPreview.svelte";
  import CleanReelPreview from "./CleanReelPreview.svelte";
  import CleanReelPanel from "./CleanReelPanel.svelte";
  import { CLEAN_REELS_ID, CLEAN_REELS_SLUG, CLEAN_REEL_DEFAULTS, CLEAN_REEL_FORMATS, isCleanReel } from "@ngomten/template-engine";
  import { LAYERS_REEL_STYLE, LAYERS_REEL_TEMPLATE_ID, isExtraBinding, isLayersReel, layersOfTask, layersReelCard, layerDocExtraFields, layerDocPages, layerDocSize, normalizeLayerDoc, type LayerDoc } from "@ngomten/template-engine";
  import { toast } from "svelte-sonner";
  import { confirmAction } from "$lib/confirm.svelte";
  import HexColorControl from "./HexColorControl.svelte";
  import TemplateGallery from "./TemplateGallery.svelte";
  import { applyPlaybackKey, keyTargetOf, playbackKey } from "$lib/editor-keys";
  import { findWebImages, importWebImage } from "$lib/image-search";
  import { importLibraryImage } from "$lib/asset-library";
  import { sourceRequest } from "$lib/source-suggestion";
  import { frequentTemplateIds, orderByUsage, type TemplateUsage } from "$lib/template-usage";
  import { pickerImages } from "$lib/picker-images";
  import { uploadLimitError } from "$lib/upload-limits";
  import { uploadBrandingImage, uploadContentAsset } from "$lib/upload";
  import ClassicWhiteEditLayer from "./ClassicWhiteEditLayer.svelte";
  import LayerAdjustPanel from "./builder/LayerAdjustPanel.svelte";
  import LayerElementControls from "./builder/LayerElementControls.svelte";
  import LayerList from "./builder/LayerList.svelte";
  import { PREVIEW_LAYER_EVENT } from "$lib/preview-tasks";
  import SelectionBar from "./SelectionBar.svelte";
  import { CLASSIC_WHITE_FORMATS, CLASSIC_WHITE_LAYOUT_KEYS, classicWhiteCopyTop, classicWhiteFrame, classicWhiteMediaBox, classicWhiteOffset, classicWhiteSourceType, type ClassicWhitePart } from "@ngomten/template-engine";
  import { classicWhiteMoved, classicWhiteResetPositions, classicWhiteSelection, classicWhiteShownSize, classicWhiteSizeSpec, classicWhiteStepPatch } from "$lib/classic-white-edit";
  import { reelsCardSelection } from "$lib/card-reels-edit";
  import { displaySize } from "$lib/element-edit";
  import Icon from "$lib/components/Icon.svelte";
  import { CLASSIC_WHITE_VARIANTS, POP_CULTURE_REELS, getBuiltInTemplateDefaults, isPopCultureReel, templateIdForSlug } from "@ngomten/template-engine";
  import EditorialPreview from "./EditorialPreview.svelte";
  import ScaledPreview from "./ScaledPreview.svelte";
  import SafeZoneOverlay from "./editor/SafeZoneOverlay.svelte";
  import { SAFE_ZONES, chooseSafeZone, loadSafeZonePlatform, safeZonePlatform } from "$lib/reels-safe-zone";
  import { TEXT_STYLE_MAX, TEXT_STYLE_NAME_MAX, addTextStyle, applyTextStyle, normalizeTextStyles, removeTextStyle, textStyleOf, usesTextStyle, type TextStyle } from "$lib/text-styles";
  import EditorialStyleControls from "./EditorialStyleControls.svelte";
  import { capitalizeWords } from "$lib/text";
  import StudioShell from "./StudioShell.svelte";
  import MoreMenu from "./MoreMenu.svelte";
  import BrandKitApply from "./BrandKitApply.svelte";
  import { applyBrandKit, revertBrandKit, type BrandKitRecord } from "@ngomten/template-engine";
  import {
    REELS_CARD_ID, MUSIC_LYRICS_ID, HIGHLIGHT_ID, LOGO_CHOICE_LABELS, FOOTER_CHOICE_LABELS, brandAssets, brandCategory, brandGaps,
    brandHandleLine, brandLabel, brandLogos, brandSocialFooterHtml, brandTemplateDefaults, resolveTemplateConfig,
  } from "@ngomten/template-engine";
  import { get } from "svelte/store";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import type { OutputRenderState } from "$lib/workflow";
  import { previewGain, previewMuted, setPreviewSound } from "$lib/preview-sound";
  import { isRenderedRole } from "$lib/asset-roles";
  import CoverPicker from "./CoverPicker.svelte";
  import SubtitleControls from "./SubtitleControls.svelte";
  import SubtitleOverlay from "./SubtitleOverlay.svelte";
  import { subtitleBlock } from "$lib/subtitles";

  const sourceLabelByType: Record<string, string> = {
    x: "X / Twitter", youtube: "YouTube", tiktok: "TikTok", facebook: "Facebook", upload: "Upload",
  };

  export let templates: any[] = [];
  /** Outputs per template in this workspace lately: "Sering dipakai" come first among the reels templates. */
  export let templateUsage: TemplateUsage = {};
  /** The workspace's template builder designs; the 9:16 ones can dress a reel. */
  export let layerTemplates: Array<{ id: string; name: string; doc: LayerDoc }> = [];
  export let content: any;
  export let output: any;
  export let assets: any[] = [];
  export let captions: any[] = [];
  export let caption: any = null;
  /** The imported post's credit ("Sumber: X / @AnimeZoneg6"), offered under Sumber to confirm. */
  export let sourceCredit = "";
  export let onSave: (config: any, templateId?: string) => Promise<void>;
  export let onRender: () => Promise<void>;
  export let isRendering: boolean = false;
  export let renderMessage: string = "";
  export let pendingRender: { type: "video" | "carousel" } | null = null;
  export let onDownloadPendingRender: (() => Promise<void>) | null = null;
  /** Render state of this output, used for the preview status chip. */
  export let renderState: OutputRenderState = "idle";
  export let userRole: string = "editor";
  export let onSaveDefault: ((templateId: string, config: any) => Promise<void>) | null = null;
  let upgradeMessage = "";

  async function checkBetterSource() {
    upgradeMessage = "Memeriksa sumber terbaik...";
    try {
      const response = await fetch(`/api/content/${content.id}/media/upgrade`, { method: "POST" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || body.error || "Pengecekan gagal");
      upgradeMessage = "Pengecekan dijadwalkan. Muat ulang aset setelah selesai.";
    } catch (error) {
      upgradeMessage = error instanceof Error ? error.message : "Pengecekan gagal";
    }
  }

  // The workspace brand: logos, handles and texts for presets, defaults and the preview.
  // `brand` is the value when the editor opens (initial texts); `liveBrand` follows changes.
  const workspaceBrandStore = useWorkspaceBrand();
  const brand = get(workspaceBrandStore);
  $: liveBrand = $workspaceBrandStore;
  $: editorBrandAssets = brandAssets(liveBrand);
  $: missingBrand = brandGaps(liveBrand);
  /** The workspace's name for a template (its display name or the bank name), else `fallback`. */
  const templateName = (id: string | undefined, fallback: string) => templates.find((template) => template.id === id)?.name || fallback;

  // Presets
  const presets = [
    { ...REELS_CARD_DEFAULTS, ...brandTemplateDefaults("reels-card", brand), id: "reels-card", name: templateName(REELS_CARD_ID, "Reels Card"), icon: "film", desc: "Video penuh, logo atas, kartu tampil 5 detik pertama.", variantId: "classic" },
    { ...MUSIC_LYRICS_DEFAULTS, ...brandTemplateDefaults("song-lyrics", brand), id: "song-lyrics", name: templateName(MUSIC_LYRICS_ID, "Music"), icon: "music", desc: "Klip musik dengan lirik tersinkron otomatis, romaji, terjemahan, dan kredit lagu.", variantId: "classic" },
    ...MUSIC_LAYOUTS.map((layout): Record<string, any> => ({ ...MUSIC_LAYOUT_DEFAULTS[layout.kind], layoutStyle: layout.slug, ...brandTemplateDefaults(layout.slug, brand), id: layout.slug, name: templateName(layout.id, layout.name), icon: "music", desc: layout.desc, variantId: "classic" })),
    ...REELS_DESIGNS.map((design): Record<string, any> => ({ ...REELS_DESIGN_DEFAULTS[design.kind], ...brandTemplateDefaults(design.slug, brand), id: design.slug, name: templateName(design.id, design.name), icon: design.kind === "compare" ? "columns" : design.kind === "facts" ? "newspaper" : "message", desc: design.desc, variantId: "classic" })),
    // Kutipan + Gambar as a reel: one page, the quote above the framed video (clean-reels.ts).
    { ...CLEAN_REEL_DEFAULTS, id: CLEAN_REELS_SLUG, templateId: CLEAN_REELS_ID, name: templateName(CLEAN_REELS_ID, "Kutipan + Gambar"), icon: "film", desc: "Halaman putih, kutipan di atas video berbingkai, keterangan dan kredit di bawahnya." },
    { ...HIGHLIGHT_DEFAULTS, id: "highlight-reels", name: templateName(HIGHLIGHT_ID, "Highlight"), icon: "film", desc: "Kanvas putih, logo + partner, judul berkotak per baris, video 16:9 dengan label artis/lagu.", variantId: "classic" },
    {
      id: "classic-white",
      templateId: "tmpl_classic_white_reels",
      name: templateName("tmpl_classic_white_reels", CLASSIC_WHITE_VARIANTS.find((variant) => variant.id === "classic")?.name || "Classic White"),
      icon: "film",
      desc: "Logo brand di atas, video 16:9 di tengah, badge kategori, judul Inter tebal, dan sumber.",
      category: brandCategory(brand, "Anime"),
      categoryBg: "#F1FF32",
      categoryColor: "#000000",
      headlineBg: "transparent",
      headlineColor: "#000000",
      headlineSize: 64,
      headlineLineHeight: 1.14,
      headlineLetterSpacing: -3,
      subtitleColor: "#475569",
      layoutStyle: "classic-white",
      mediaFit: "contain",
      mediaScale: 1.5,
      mediaOffsetY: 0,
      logoType: "dual",
      logoScale: 0.8,
      logoPosition: "center",
      badgeScale: 1.0,
      taglineCopy: "",
      showSubtitle: false,
      footerType: "official-socials",
      watermarkScale: 1.0,
      blurIntensity: 0,
      variantId: "classic",
    },
    ...POP_CULTURE_REELS.map(p => ({
      ...p, icon: "film", category: "Pop culture",
      categoryBg: "#F1FF32", categoryColor: "#000000", headlineBg: "transparent",
      headlineColor: "#faf4e3", headlineSize: 66, headlineLineHeight: 1.1,
      headlineLetterSpacing: -0.8, subtitleColor: "#faf4e3", layoutStyle: p.id,
      mediaFit: "cover", mediaScale: 1, mediaOffsetY: 0, logoType: "mokultur",
      logoScale: 1, logoPosition: "left", badgeScale: 1, taglineCopy: "",
      showSubtitle: true, footerType: "none", watermarkScale: 1, blurIntensity: 0, variantId: "classic",
    })),
    {
      id: "berita-headline-atas",
      name: "Headline Atas (Klasik)",
      icon: "newspaper",
      desc: "Kategori & judul tebal di atas, video di tengah dengan background blur, rangkuman di bawah.",
      category: "BERITA",
      categoryBg: "#F1FF32",
      categoryColor: "#000000",
      headlineBg: "transparent",
      headlineColor: "#FFFFFF",
      headlineSize: 48,
      headlineLineHeight: 1.15,
      headlineLetterSpacing: -0.8,
      subtitleColor: "#E2E8F0",
      layoutStyle: "headline-top",
      mediaFit: "blur-backdrop",
      mediaScale: 1.0,
      mediaOffsetY: 0,
      logoType: "mokultur",
      logoScale: 0.8,
      logoPosition: "right",
      badgeScale: 1.0,
      taglineCopy: brand.tagline,
      showSubtitle: true,
      footerType: "text",
      watermarkScale: 1.0,
      blurIntensity: 25,
    },
    {
      id: "breaking-news-bar",
      name: "Breaking News Bar (TV)",
      icon: "siren",
      desc: "Video di area atas, bar merah dengan teks breaking news dan ticker di bawah.",
      category: "BREAKING NEWS",
      categoryBg: "#DC2626",
      categoryColor: "#FFFFFF",
      headlineBg: "#111827",
      headlineColor: "#F8FAFC",
      headlineSize: 42,
      headlineLineHeight: 1.18,
      headlineLetterSpacing: -0.8,
      subtitleColor: "#CBD5E1",
      layoutStyle: "breaking-bottom",
      mediaFit: "contain",
      mediaScale: 1.0,
      mediaOffsetY: -100,
      logoType: "mokultur",
      logoScale: 0.8,
      logoPosition: "right",
      badgeScale: 1.0,
      taglineCopy: "● LIVE UPDATE",
      showSubtitle: true,
      footerType: "text",
      watermarkScale: 1.0,
      blurIntensity: 30,
    },
    {
      id: "split-editorial",
      templateId: "tmpl_news_split_card",
      name: "Split Editorial",
      icon: "columns",
      desc: "Framing media rapi di setengah atas, kartu editorial gelap berisi ulasan di bawah.",
      category: "ANALISIS & TAFSIR",
      categoryBg: "#2563EB",
      categoryColor: "#FFFFFF",
      headlineBg: "transparent",
      headlineColor: "#FFFFFF",
      headlineSize: 60,
      headlineLineHeight: 1.05,
      headlineLetterSpacing: -0.8,
      subtitleColor: "#94A3B8",
      layoutStyle: "split",
      mediaFit: "blur-backdrop",
      mediaScale: 1.4,
      mediaOffsetY: -180,
      logoType: "mokultur",
      logoScale: 0.8,
      logoPosition: "right",
      badgeScale: 1.0,
      taglineCopy: brandLabel(brand, "PERSPEKTIF"),
      showSubtitle: true,
      footerType: "text",
      watermarkScale: 1.0,
      blurIntensity: 20,
      cardBg: "#0F172A",
      cardOffsetY: 0,
    },
    {
      id: "fullscreen-cinematic",
      name: "Cinematic Fullscreen",
      icon: "film",
      desc: "Video memenuhi seluruh layar 9:16 dengan gradien gelap halus dan teks mengambang di bawah.",
      category: "HIGHLIGHT",
      categoryBg: "#D97706",
      categoryColor: "#FFFFFF",
      headlineBg: "transparent",
      headlineColor: "#FFFFFF",
      headlineSize: 46,
      headlineLineHeight: 1.15,
      headlineLetterSpacing: -0.8,
      subtitleColor: "#F1F5F9",
      layoutStyle: "cinematic",
      mediaFit: "cover",
      mediaScale: 1.0,
      mediaOffsetY: 0,
      logoType: "mokultur",
      logoScale: 0.8,
      logoPosition: "right",
      badgeScale: 1.0,
      taglineCopy: brand.watermark,
      showSubtitle: true,
      footerType: "official-socials",
      watermarkScale: 1.0,
      blurIntensity: 0,
    },
  ];

  $: aiHeadline =
    caption?.structuredContent?.headline ||
    captions?.[0]?.structuredContent?.headline ||
    "";

  $: aiCopyright =
    caption?.structuredContent?.copyright?.[0] ||
    captions?.[0]?.structuredContent?.copyright?.[0] ||
    "";

  // Code defaults plus the brand's texts, as new outputs get them (resolveTemplateConfig).
  const initialDefaults = resolveTemplateConfig(output?.templateId || output?.config?.layoutStyle || "classic-white", undefined, undefined, brand);

  // The saved headline and source are text; anything else (an old style object) reads as unset.
  const savedHeadline = typeof output?.config?.headline === "string" ? output.config.headline : "";
  const savedSource = typeof output?.config?.source === "string" ? output.config.source : "";

  // Editor State
  let config: Record<string, any> = {
    aspectRatio: output?.config?.aspectRatio || "9:16",
    layoutStyle: output?.config?.layoutStyle || "classic-white",
    category: output?.config?.category || brandCategory(brand, "Anime"),
    categoryBg: output?.config?.categoryBg || (output?.config?.layoutStyle === "classic-white" ? "#F1FF32" : "#F1FF32"),
    categoryColor: output?.config?.categoryColor || "#000000",
    headline:
      savedHeadline &&
      !savedHeadline.includes("he said the word") &&
      !savedHeadline.includes("🗣") &&
      savedHeadline !== "JUDUL BERITA UTAMA"
        ? savedHeadline
        : (caption?.structuredContent?.headline ||
           captions?.[0]?.structuredContent?.headline ||
           savedHeadline ||
           output?.name ||
           content?.title ||
           "JUDUL BERITA UTAMA"),
    headlineBg: output?.config?.headlineBg || "transparent",
    headlineColor: output?.config?.headlineColor || (output?.config?.layoutStyle === "classic-white" ? "#000000" : "#FFFFFF"),
    headlineSize: output?.config?.headlineSize ?? initialDefaults.headlineSize ?? 48,
    headlineLineHeight: output?.config?.headlineLineHeight !== undefined ? Number(output?.config?.headlineLineHeight) : Number(initialDefaults.headlineLineHeight ?? 1.15),
    headlineLetterSpacing: output?.config?.headlineLetterSpacing !== undefined ? Number(output?.config?.headlineLetterSpacing) : Number(initialDefaults.headlineLetterSpacing ?? -0.8),
    subtitle: output?.config?.subtitle || content?.context || content?.sourceText || "",
    subtitleColor: output?.config?.subtitleColor || (output?.config?.layoutStyle === "classic-white" ? "#475569" : "#E2E8F0"),
    source:
      savedSource && !savedSource.includes("Sumber: @")
        ? savedSource
        : (caption?.structuredContent?.copyright?.[0] ||
           captions?.[0]?.structuredContent?.copyright?.[0] ||
           savedSource ||
           `Sumber: ${sourceLabelByType[content?.sourceType] || "Materi pengguna"}`),
    watermark: output?.config?.watermark || brand.instagram,
    mediaAssetId: output?.config?.mediaAssetId || "",
    mediaFit: output?.config?.mediaFit || initialDefaults.mediaFit || "blur-backdrop",
    mediaScale: output?.config?.mediaScale !== undefined ? output?.config?.mediaScale : Number(initialDefaults.mediaScale ?? 1.0),
    mediaOffsetY: output?.config?.mediaOffsetY !== undefined ? output?.config?.mediaOffsetY : 0,
    logoScale: output?.config?.logoScale !== undefined ? output?.config?.logoScale : 0.8,
    badgeScale: output?.config?.badgeScale !== undefined ? output?.config?.badgeScale : 1.0,
    watermarkScale: output?.config?.watermarkScale !== undefined ? output?.config?.watermarkScale : 1.0,
    blurIntensity: output?.config?.blurIntensity !== undefined ? output?.config?.blurIntensity : 0,
    cardBg: output?.config?.cardBg || (initialDefaults.cardBg as string) || "",
    cardOffsetY: output?.config?.cardOffsetY !== undefined ? Number(output?.config?.cardOffsetY) : Number(initialDefaults.cardOffsetY ?? 0),
    editorialStyle: output?.config?.editorialStyle || {},
    // veryfast is the renderer's own default (media-processing/quality.ts): seeding "medium" here made
    // every edited video render 2.5× slower than an untouched one (234 outputs by 4 Nov 2026).
    exportQuality: output?.config?.exportQuality || { crf: 20, preset: "veryfast" },
    subtitles: output?.config?.subtitles || { enabled: false, style: {}, offsetSeconds: 0 },

    // Universal Logo, Copy & Footer State
    logoType: output?.config?.logoType || (output?.config?.layoutStyle === "classic-white" ? "dual" : "mokultur"),
    customLogoUrl: output?.config?.customLogoUrl || "",
    logoPosition: output?.config?.logoPosition || (output?.config?.layoutStyle === "classic-white" ? "center" : "right"),
    taglineCopy: output?.config?.taglineCopy !== undefined ? output?.config?.taglineCopy : (output?.config?.layoutStyle === "breaking-bottom" ? "● LIVE UPDATE" : output?.config?.layoutStyle === "split" ? brandLabel(brand, "PERSPEKTIF") : output?.config?.layoutStyle === "headline-top" ? brand.tagline : ""),
    showSubtitle: isPopCultureReel(String(output?.config?.layoutStyle || initialDefaults.layoutStyle || "")) ? true : (output?.config?.showSubtitle !== undefined ? output?.config?.showSubtitle : (output?.config?.layoutStyle !== "classic-white")),
    footerType: output?.config?.footerType || (output?.config?.layoutStyle === "classic-white" ? "official-socials" : "text"),
    customFooterUrl: output?.config?.customFooterUrl || "",
    variantId: "classic",
    secondaryImage: output?.config?.secondaryImage || "",
    cropX: output?.config?.cropX ?? 50,
    cropY: output?.config?.cropY ?? 50,
    secondaryCropX: output?.config?.secondaryCropX ?? 50,
    secondaryCropY: output?.config?.secondaryCropY ?? 50,
    // Classic White element positions and the source size, only when this output has them.
    ...Object.fromEntries(CLASSIC_WHITE_LAYOUT_KEYS.filter((key) => output?.config?.[key] !== undefined).map((key) => [key, output.config[key]])),
  };

  if (output?.config?.cover) config.cover = output.config.cover;
  if (isReelsCard(output?.templateId) || isReelsCard(output?.config?.layoutStyle)) {
    config = { ...config, ...resolveReelsCard({ ...initialDefaults, ...output?.config }, brand) };
  }
  if (isMusicLyrics(output?.templateId) || isMusicLyrics(output?.config?.layoutStyle)) {
    config = { ...config, ...resolveMusicLyrics({ ...initialDefaults, ...output?.config }, brand) };
  }
  if (isMusicLayout(output?.templateId) || isMusicLayout(output?.config?.layoutStyle)) {
    config = { ...config, ...resolveMusicLayout({ ...initialDefaults, ...output?.config }, isMusicLayout(output?.templateId) ? output.templateId : output?.config?.layoutStyle, brand) };
  }
  if (isHighlight(output?.templateId) || isHighlight(output?.config?.layoutStyle)) {
    // Generic fallbacks above (footer "text", main logo…) do not apply to this layout.
    config = { ...config, ...resolveHighlight({ ...initialDefaults, ...output?.config }) };
  }
  if (isReelsDesign(output?.templateId) || isReelsDesign(output?.config?.layoutStyle)) {
    // Reels Quote / Compare / Facts: their own texts and design; the generic fallbacks above do not apply.
    config = { ...config, ...resolveReelsDesign({ ...initialDefaults, ...output?.config }, isReelsDesign(output?.templateId) ? output.templateId : output?.config?.layoutStyle, brand) };
  }
  if (isLayersReel(output?.templateId) || isLayersReel(output?.config?.layoutStyle)) {
    // Template builder reels: their copy of the design, its photos and the video's focus point.
    // Everything listed here is sent back on every save (the server stores the config as sent), so a
    // key missing from this list would be lost the first time the reel is saved after a reload:
    // the design's own texts (extra1 … extra8), its third photo, and the mark of a changed design.
    const keys = ["layerTemplateId", "layerTemplateName", "layerDoc", "layerDocEdited", "width", "height", "image", "secondaryImage", "tertiaryImage", "imageCropX", "imageCropY", "secondaryImageCropX", "secondaryImageCropY", "tertiaryImageCropX", "tertiaryImageCropY", "mediaFocusX", "mediaFocusY", "mediaDuration", "layerCardStart", "layerCardDuration",
      ...Object.keys(output?.config || {}).filter(isExtraBinding)];
    config = { ...config, ...Object.fromEntries(keys.filter((key) => output?.config?.[key] !== undefined).map((key) => [key, output.config[key]])) };
  }
  // Potong video stays with the reel, whatever its template: without this a reopened editor would
  // show the whole video and lose the cut on its next save.
  config = { ...config, ...pickMediaCut(output?.config), ...(output?.config?.audio ? { audio: output.config.audio } : {}) };
  let cardPreviewIssue = "";
  // Auto subtitles: resolved lines (edited copy or transcript) and the row being edited.
  let subtitleLines: any[] = [];
  let pinnedSubtitle: any = null;
  let saveError = "";
  let activeTemplateId = output?.templateId || templateIdForSlug(config.layoutStyle) || "tmpl_classic_white_reels";

  // Media added in this editor (Compare's media B: uploads and imported links) until the page reloads.
  let addedAssets: any[] = [];
  // Main media can be uploaded right here (video or image), like Media B.
  let mediaInput: HTMLInputElement;
  /** Another main media: the cut (Potong video) belonged to the old one's seconds. */
  function useMainMedia(assetId: string) {
    const other = assetId !== currentAsset?.id;
    config = { ...config, mediaAssetId: assetId, ...(other && Object.keys(pickMediaCut(config)).length ? NO_MEDIA_CUT : {}) };
    triggerAutoSave();
  }
  let mediaUploading = false;
  let joinOpen = false;
  $: sourceVideos = sourceAssets.filter((a) => a.type === "video");
  /** Gabung video is done: the reel uses the new video. Its first seconds are the first video's, so when that was the reel's own its cut goes on, with the rest after it. */
  function useJoinedVideo(asset: any, order: string[]) {
    addedAssets = [...addedAssets.filter((a) => a.id !== asset.id), asset];
    const second = Number(asset.metadata?.joined?.[1]?.start) || 0, total = Number(asset.duration) || 0;
    const cut = order[0] === currentAsset?.id && second && total && (Number(config.mediaTrimStart) > 0 || config.mediaTrimEnd != null || config.mediaPieces?.length)
      ? piecesPatch([...mediaPieces(config, second), { start: second, end: total }], total) : NO_MEDIA_CUT;
    config = { ...config, mediaAssetId: asset.id, ...cut };
    triggerAutoSave();
    toast.success("Video gabungan dipakai di reels ini.", config.subtitles?.enabled && !config.subtitles?.lines?.length ? { description: "Subtitle otomatis perlu dibuat ulang untuk video ini." } : undefined);
  }
  let mediaMessage = "";
  async function uploadMainMedia(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || !content?.id) return;
    mediaMessage = uploadLimitError([file]) || "";
    if (mediaMessage) return;
    mediaUploading = true;
    try {
      const body = await uploadContentAsset(content.id, file, { accept: "video", failure: "Media gagal diunggah." });
      addedAssets = [...addedAssets.filter((a) => a.id !== body.asset.id), body.asset];
      useMainMedia(body.asset.id);
      mediaMessage = body.reused ? "File ini sudah ada di konten, dipakai sebagai media." : "Media terunggah dan dipakai.";
    } catch (error) {
      mediaMessage = error instanceof Error ? error.message : "Media gagal diunggah.";
    } finally {
      mediaUploading = false;
    }
  }
  // The inset photo of the pop-culture reels: the shared image picker, with its focus point.
  let insetPickerOpen = false;
  async function uploadInset(file: File) {
    if (!content?.id) throw new Error("Konten belum tersedia.");
    const body = await uploadContentAsset(content.id, file, { failure: "Gambar gagal diunggah." });
    addedAssets = [...addedAssets.filter((a) => a.id !== body.asset.id), body.asset];
    config.secondaryImage = body.asset.id;
    triggerAutoSave();
  }
  /** "Cari gambar dengan AI" in the inset picker: the picked picture joins the content and fills the inset. */
  async function useWebInset(image: import("@ngomten/shared").FoundImage) {
    const asset = await importWebImage(content.id, image);
    addedAssets = [...addedAssets.filter((a) => a.id !== asset.id), asset];
    config.secondaryImage = asset.id;
    triggerAutoSave();
  }
  /** "Pustaka": the workspace's picture is copied into the content and becomes the inset. */
  async function useLibraryInset(image: import("$lib/asset-library").LibraryImage) {
    const asset = await importLibraryImage(content.id, image.id);
    addedAssets = [...addedAssets.filter((a) => a.id !== asset.id), asset];
    config.secondaryImage = asset.id;
    triggerAutoSave();
  }
  $: allAssets = [...(assets || []), ...addedAssets.filter((added) => !(assets || []).some((a) => a.id === added.id))];
  // Video frames (role "frame") are cover candidates, not media for the reel itself.
  $: sourceAssets = allAssets.filter((a) => !isRenderedRole(a.role) && a.role !== "frame" && a.type !== "audio");
  // Compare's media B may also be a video frame.
  $: secondaryChoices = allAssets.filter((a) => !isRenderedRole(a.role));
  $: secondaryAsset = isReelsCompare(config.layoutStyle) ? secondaryChoices.find((a) => a.id === config.secondaryAssetId) || null : null;
  $: coverImageAssets = (assets || []).filter((a) => a.type === "image" && !isRenderedRole(a.role));
  // Cover designs (Bincang's Reels covers) the workspace has switched on.
  $: coverTemplates = (templates || []).filter((template: any) => template.isActive && isReelsCoverTemplate(template.id)).map((template: any) => ({ id: template.id, name: template.name }));
  $: previewBadge = (config.category || "BERITA").split(/[,/]/).map((value: string) => value.trim()).find(Boolean) || "BERITA";
  $: renderedVideoAsset = (assets || []).find((a) => a.outputId === output?.id && a.role === "render" && (!output?.activeRenderId || a.renderId === output.activeRenderId) && (a.type === "video" || a.mimeType?.includes("video")));
  $: renderedCoverAsset = renderedVideoAsset ? (assets || []).find((a) => a.outputId === output?.id && a.role === "cover" && a.renderId === renderedVideoAsset.renderId) || null : null;

  // Select first media asset if not selected
  $: if (!config.mediaAssetId && sourceAssets.length > 0) {
    const defaultAsset = sourceAssets.find((a) => a.type === "video") || sourceAssets[0];
    if (defaultAsset) config.mediaAssetId = defaultAsset.id;
  }

  $: currentAsset = sourceAssets.find((a) => a.id === config.mediaAssetId) || sourceAssets[0] || null;
  $: isVideo = currentAsset ? currentAsset.type === "video" || currentAsset.mimeType?.includes("video") || currentAsset.originalFilename?.endsWith(".mp4") : false;

  // Active inspector section. Both studios use Template / Teks / Media & Gaya.
  let activeToolTab = "content";
  const inspectorTabs = [
    { id: "presets", label: "Template" },
    { id: "content", label: "Teks" },
    { id: "media", label: "Media & Gaya" },
  ];
  const aspectOptions = [
    { value: "9:16", hint: "Reels / Story · 1080 × 1920" },
    { value: "4:5", hint: "Feed post · 1080 × 1350" },
    { value: "1:1", hint: "Persegi · 1080 × 1080" },
  ];
  const mediaFitOptions = [
    { value: "blur-backdrop", label: "Blur", hint: "Video utuh dengan latar blur dari video yang sama" },
    { value: "contain", label: "Polos", hint: "Video utuh di atas latar warna polos" },
    { value: "cover", label: "Penuh", hint: "Video memenuhi seluruh layar, sisi luar terpotong" },
  ];
  const headlineColors = [
    { name: "Hitam", hex: "#000000" },
    { name: "Putih", hex: "#FFFFFF" },
    { name: "Neon", hex: "#F1FF32" },
  ];
  const badgeTextColors = [
    { name: "Hitam", hex: "#000000" },
    { name: "Putih", hex: "#FFFFFF" },
    { name: "Neon", hex: "#F1FF32" },
    { name: "Slate", hex: "#334155" },
  ];
  /**
   * The frames the current template renders (the others are disabled with the reason): Kutipan +
   * Gambar and Classic White 9:16 or 4:5, everything else 9:16 only.
   */
  function aspectFormats(layoutStyle: string, layers: boolean): readonly string[] {
    if (isCleanReel(layoutStyle)) return CLEAN_REEL_FORMATS;
    // Classic White is rendered in 9:16 and 4:5. Every other reel is rendered 9:16 only (the news
    // reels' 4:5 and 1:1 buttons used to change the preview and nothing else).
    if (layoutStyle === "classic-white" && !layers) return CLASSIC_WHITE_FORMATS;
    return ["9:16"];
  }
  $: aspectAllowed = aspectFormats(config.layoutStyle, layersReel);
  // A ratio the template does not render (e.g. 1:1 kept from a news reel) shows as its first frame.
  $: if (config.aspectRatio && !aspectAllowed.includes(config.aspectRatio)) config.aspectRatio = aspectAllowed[0];
  $: dimensionLabel = config.aspectRatio === "9:16" ? "1080 × 1920" : config.aspectRatio === "4:5" ? "1080 × 1350" : "1080 × 1080";
  $: renderFormat = `${renderedVideoAsset?.mimeType === "video/webm" ? "WebM" : "MP4"} ${renderedVideoAsset?.width && renderedVideoAsset?.height ? `${renderedVideoAsset.width} × ${renderedVideoAsset.height}` : dimensionLabel}`;
  function isActivePreset(p: any) {
    return config.layoutStyle === p.layoutStyle && (p.variantId ? config.variantId === p.variantId : !config.variantId || config.variantId === "classic");
  }
  // The template switcher offers the workspace's enabled templates (and always the current one).
  const presetTemplateId = (p: any): string | undefined => p.templateId || templateIdForSlug(p.id) || templateIdForSlug(p.layoutStyle);
  $: knowsEnabled = templates.some((template) => typeof template?.isActive === "boolean");
  $: enabledTemplateIds = new Set(templates.filter((template) => template?.isActive).map((template) => template.id));
  // The gallery draws each template with this content's own words and picture.
  $: presetImage = currentAsset?.type === "image" ? currentAsset : allAssets.find((a) => a.type === "image" && !isRenderedRole(a.role));
  $: presetSample = { headline: config.headline || "", category: config.category || "", source: config.source || "", imageUrl: presetImage ? `/api/storage/${presetImage.storageKey}` : undefined };
  $: frequentIds = frequentTemplateIds(templateUsage);
  $: visiblePresets = orderByUsage(presets.filter((p) => !knowsEnabled || config.layoutStyle === p.layoutStyle || enabledTemplateIds.has(presetTemplateId(p) || "")), (p) => presetTemplateId(p), templateUsage);
  // The Template panel (TemplateGallery): builder designs for reels and the built-in templates as one list.
  type GalleryItem = { id: string; name: string; desc?: string; layer?: { id: string; name: string; doc: LayerDoc }; preset?: any };
  let galleryItems: GalleryItem[] = [];
  $: galleryItems = [
    ...reelLayerTemplates.map((template): GalleryItem => ({ id: `layer:${template.id}`, name: template.name, desc: "Desain dari template builder", layer: template })),
    ...visiblePresets.map((preset): GalleryItem => ({ id: presetTemplateId(preset) || preset.id, name: preset.name, desc: preset.desc, preset })),
  ];
  $: galleryActive = layersReel ? `layer:${config.layerTemplateId || ""}` : (() => { const preset = visiblePresets.find((p) => config.layoutStyle === p.layoutStyle && isActivePreset(p)); return preset ? presetTemplateId(preset) || preset.id : ""; })();
  $: activePresetName = isLayersReel(config.layoutStyle) ? config.layerTemplateName || "Template buatan"
    : presets.find((p) => isActivePreset(p))?.name || presets.find((p) => p.layoutStyle === config.layoutStyle)?.name || "Template";
  // Template builder designs for reels: 9:16 ones; the video goes in their video layer (or fills the canvas).
  $: reelLayerTemplates = layerTemplates.filter((template) => template.doc.format === "9:16");
  $: layersReel = isLayersReel(config.layoutStyle);
  $: layersReelSource = layersReel ? layerTemplates.find((template) => template.id === config.layerTemplateId) ?? null : null;
  $: layersReelOutdated = Boolean(layersReelSource && JSON.stringify(layersReelSource.doc) !== JSON.stringify(config.layerDoc));
  /** Photo layers of the design (besides the video), picked from this content's images. */
  // The design's own texts this reel asks for (a list's rows, a date, a label): config.extra1 … extra8.
  $: layersReelExtras = layersReel && config.layerDoc ? (() => { const parsed = normalizeLayerDoc(config.layerDoc); return "doc" in parsed ? layerDocExtraFields(parsed.doc) : []; })() : [];
  $: layersReelPhotos = layersReel && config.layerDoc ? (["image", "secondaryImage", "tertiaryImage"] as const).filter((key) => (layerDocPages(config.layerDoc as LayerDoc)[0]?.layers || []).some((l: any) => l.type === "image" && !l.hidden && l.media === key)) : [];
  function applyLayerReel(template: { id: string; name: string; doc: LayerDoc }) {
    const before = { config: JSON.parse(JSON.stringify(config)), templateId: activeTemplateId };
    activeTemplateId = LAYERS_REEL_TEMPLATE_ID;
    const size = layerDocSize(template.doc);
    // The server copies the design from the workspace's template; the copy here shows it at once.
    config = { ...config, layoutStyle: LAYERS_REEL_STYLE, variantId: "classic", layerTemplateId: template.id, layerTemplateName: template.name, layerDoc: template.doc, aspectRatio: "9:16", width: size.width, height: size.height };
    triggerAutoSave();
    toast(`Template diganti ke ${template.name}`, {
      description: "Teks dan media tetap tersimpan. Gaya mengikuti template baru.",
      action: { label: "Urungkan", onClick: () => { config = before.config; activeTemplateId = before.templateId; triggerAutoSave(); } },
    });
  }
  async function refreshLayersReel() {
    if (!layersReelSource) return;
    clearTimeout(saveTimeout);
    // The server copies the template's latest version (config.refreshLayerDoc is never stored).
    try {
      const { editLayerDoc: _edit, layerDocEdited: _edited, ...rest } = config;
      await onSave({ ...rest, refreshLayerDoc: true }, activeTemplateId);
      config = { ...rest, layerDoc: layersReelSource.doc };
      toast("Desain kembali ke versi terbaru template.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Desain gagal diperbarui.");
    }
  }
  // Tata letak: this content's own copy of the design, changed part by part. The server takes the
  // copy only with config.editLayerDoc (never stored); layerDocEdited marks that it left the template's.
  $: layersReelDoc = layersReel && config.layerDoc ? (() => { const parsed = normalizeLayerDoc(config.layerDoc); return "doc" in parsed ? parsed.doc : null; })() : null;
  function setLayersReelDoc(next: LayerDoc) {
    config = { ...config, layerDoc: next, editLayerDoc: true, layerDocEdited: true };
    triggerAutoSave();
  }
  // A click on an element of the design in the preview: its panel opens (studio-task) with that element's controls open.
  const LAYER_ELEMENT_TASKS = ["kartu", "media", "judul", "teks", "sumber", "kategori", "logo", "footer"] as const;
  let selectedLayer = { id: "", at: 0 };
  onMount(() => {
    const onLayer = (event: Event) => { selectedLayer = { id: String((event as CustomEvent).detail || ""), at: selectedLayer.at + 1 }; };
    window.addEventListener(PREVIEW_LAYER_EVENT, onLayer);
    return () => window.removeEventListener(PREVIEW_LAYER_EVENT, onLayer);
  });
  async function resetLayersReel() {
    if (!(await confirmAction({ title: "Kembalikan desain ke template?", description: "Posisi, ukuran, font, warna, dan kaca yang Anda ubah untuk konten ini kembali seperti di template. Judul, kategori, sumber, dan media tetap.", confirmLabel: "Kembalikan" }))) return;
    await refreshLayersReel();
  }
  /** "Pakai versi terbaru template": asks first when this content has its own edits of the design. */
  async function useLatestLayersReel() {
    if (config.layerDocEdited && !(await confirmAction({ title: "Pakai versi terbaru template?", description: "Desain konten ini diganti dengan versi template yang sekarang. Posisi, ukuran, font, warna, dan kaca yang Anda ubah untuk konten ini hilang. Judul, kategori, sumber, dan media tetap.", confirmLabel: "Pakai versi terbaru" }))) return;
    await refreshLayersReel();
  }
  function exportDetailLabel(crf: number) {
    if (crf <= 18) return "Sangat tajam";
    if (crf <= 21) return "Tajam";
    if (crf <= 24) return "Seimbang";
    return "Ringan";
  }
  let studioElement: HTMLElement | undefined;
  /** Desktop inspector shows Teks and Media & Gaya side by side. */
  let playbackError = "";
  let isFullscreen = false;
  let fullscreenAvailable = false;
  let fullscreenError = "";
  async function toggleFullscreen() {
    fullscreenError = "";
    try {
      if (document.fullscreenElement === studioElement) await document.exitFullscreen();
      else await studioElement?.requestFullscreen();
    } catch {
      fullscreenError = "Layar penuh belum tersedia. Coba kembali melalui tombol Layar penuh.";
    }
  }
  onMount(() => {
    fullscreenAvailable = document.fullscreenEnabled;
    const update = () => isFullscreen = document.fullscreenElement === studioElement;
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  });
  let showSafeZone = false;
  let isPlaying = false;
  let videoEl: HTMLVideoElement | null = null;
  // Preview sound follows this device; the rendered file always keeps its audio.
  $: setPreviewSound(videoEl, $previewMuted, $previewGain);
  let classicTime = 0;
  let classicDuration = 0;
  // A small H.264 preview copy can finish loading metadata before hydration attaches on:loadedmetadata.
  $: if (videoEl && videoEl.readyState >= 1 && !classicDuration) classicDuration = videoEl.duration || 0;
  // Classic White: config plus the values of an element being dragged or resized in the preview.
  let cwLive: Record<string, number> = {};
  $: cw = { ...config, ...cwLive };
  $: isClassicWhite = config.layoutStyle === "classic-white";
  // Classic White and the four news reels: drawn by the news overlay, with the general Logo, Badge and Footer controls.
  $: isNewsFamily = !layersReel && !isReelsCard(config.layoutStyle) && !isPopCultureReel(config.layoutStyle) && !isMusicLyrics(config.layoutStyle) && !isMusicLayout(config.layoutStyle) && !isHighlight(config.layoutStyle) && !isReelsDesign(config.layoutStyle) && !isCleanReel(config.layoutStyle);
  // --- Potong video in Classic White and the news reels, whose video plays right here: the preview
  // plays only the kept part, the timeline under it drags its ends, the render cuts the same seconds.
  // (The other designs do the same in their own previews: VideoTimeline.)
  $: classicRange = isNewsFamily && isVideo && classicDuration > 0 ? keptRangeOf(config, classicDuration) : null;
  const classicPlayer = keptPlayer();
  function onClassicTime() {
    if (!videoEl) return;
    // Playback stays inside the kept part (and loops there, as the whole video does), piece after piece.
    const to = classicRange && !videoEl.paused ? classicPlayer.next(videoEl.currentTime, classicRange, classicDuration) : null;
    if (to !== null) seekClassic(to);
    else classicTime = videoEl.currentTime || 0;
  }
  function seekClassic(seconds: number) {
    classicTime = classicRange ? intoKept(seconds, classicRange) : seconds;
    if (classicRange) classicPlayer.moved(classicTime, classicRange);
    if (videoEl) videoEl.currentTime = classicTime;
  }
  // A reel in pieces opens at the piece that plays first, which need not be the earliest.
  let classicOpened = "";
  $: if (videoEl && classicRange && currentAsset && classicOpened !== currentAsset.id && videoEl.readyState >= 1) { classicOpened = currentAsset.id; if (classicRange.trimmed) seekClassic(sourceClock(0, classicRange)); }
  // A new cut while paused: the playhead moves into it.
  $: if (videoEl && classicRange?.trimmed && videoEl.paused && videoEl.readyState >= 1 && !inKept(videoEl.currentTime, classicRange)) seekClassic(videoEl.currentTime);
  // The kept part for what sits outside the previews (the cover's frame picker); null while the whole video is used.
  $: keptRange = (() => {
    const cut = isVideo ? reelKeptRange(config, Number(currentAsset?.duration) || 0) : null;
    return cut?.trimmed ? cut : null;
  })();
  // The trim panel's "Mulai di sini", "Akhiri di sini" and "Lihat" read and move this playhead.
  $: if (isNewsFamily) reelsPreviewTime.set(classicTime);
  $: if (isNewsFamily && $reelsPreviewSeek !== null) { seekClassic($reelsPreviewSeek); reelsPreviewSeek.set(null); }
  // The video's audio wave for the timeline, fetched once per video.
  let classicPeaks: number[] | null = null, classicPeaksStep = 0.05, classicPeaksFor = "";
  $: if (isNewsFamily && isVideo && currentAsset?.id && content?.id && classicPeaksFor !== currentAsset.id) loadClassicPeaks(currentAsset.id);
  async function loadClassicPeaks(assetId: string) {
    classicPeaksFor = assetId;
    classicPeaks = null;
    const found = await videoPeaks(content.id, assetId);
    if (classicPeaksFor !== assetId || !found) return;
    ({ peaks: classicPeaks, step: classicPeaksStep } = found);
  }
  // Audio: the playback bar plays the reel's sound; the video's loudness lets the music step back.
  $: songs = allAssets.filter((a) => a.type === "audio");
  $: reelAudio = resolveReelAudio(config.audio);
  $: song = reelAudio.music ? songs.find((a) => a.id === reelAudio.music?.assetId) : null;
  let soundPeaks: { asset: string; peaks: import("$lib/video-peaks").VideoPeaks | null } = { asset: "", peaks: null };
  $: if (reelAudio.music?.duck && isVideo && currentAsset?.id && content?.id && soundPeaks.asset !== currentAsset.id) loadSoundPeaks(currentAsset.id);
  async function loadSoundPeaks(asset: string) {
    soundPeaks = { asset, peaks: null };
    const peaks = await videoPeaks(content.id, asset);
    if (soundPeaks.asset === asset) soundPeaks = { asset, peaks };
  }
  $: previewSound.set(reelAudioUntouched(reelAudio) ? null : {
    audio: reelAudio, peaks: soundPeaks.asset === currentAsset?.id ? soundPeaks.peaks : null,
    music: song ? { src: `/api/storage/${song.storageKey}`, name: song.originalFilename || "Musik", seconds: Number(song.duration) || 0 } : null,
  });
  onDestroy(() => previewSound.set(null));
  $: if (!isClassicWhite && Object.keys(cwLive).length) cwLive = {};
  $: cwMedia = classicWhiteMediaBox(cw);
  // The frame being edited (9:16, or 4:5 for a feed video): the footer hangs from its bottom.
  $: cwFrame = classicWhiteFrame(cw);
  $: cwSelected = isClassicWhite ? $classicWhiteSelection : null;
  $: cwSelSpec = cwSelected ? classicWhiteSizeSpec(cwSelected) : null;
  $: cwSelValue = cwSelected ? classicWhiteShownSize(config, cwSelected) : 0;
  /** An element's offset as a transform in preview pixels (a third of export pixels). */
  function cwShift(part: "logo" | "badge" | "headline" | "source" | "footer", view: Record<string, any>): string {
    const x = classicWhiteOffset(view, `${part}OffsetX`), y = classicWhiteOffset(view, `${part}OffsetY`);
    return x || y ? `transform: translate(${x / 3}px, ${y / 3}px);` : "";
  }
  /** Focusing an inspector field selects its element in the preview (Classic White; the card in Reels Card). */
  function selectClassic(part: ClassicWhitePart) {
    if (isClassicWhite) classicWhiteSelection.set(part);
    else if (isReelsCard(config.layoutStyle)) reelsCardSelection.set("card");
  }
  function stepClassic(direction: 1 | -1) {
    if (!cwSelected) return;
    const patch = classicWhiteStepPatch(config, cwSelected, direction);
    if (patch) { config = { ...config, ...patch }; triggerAutoSave(); }
  }
  let isSaving = false;
  let saveSuccess = false;
  let isUploadingBranding = false;
  let brandingUploadError = "";
  let isSavingDefault = false;
  let defaultSaveSuccess = false;
  let defaultSaveError = "";

  async function handleBrandingUpload(event: Event, type: "logo" | "footer") {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];
    isUploadingBranding = true;
    brandingUploadError = "";
    try {
      const data = await uploadBrandingImage(file, type, { failure: "Gagal mengunggah file gambar" });
      if (type === "logo") {
        config.customLogoUrl = `/api/storage/${data.storageKey}`;
        config.logoType = "custom";
      } else {
        config.customFooterUrl = `/api/storage/${data.storageKey}`;
        config.footerType = "custom";
      }
      triggerAutoSave();
    } catch (err: any) {
      brandingUploadError = err.message || "Gagal upload";
    } finally {
      isUploadingBranding = false;
      input.value = "";
    }
  }

  function renderHeadlineHtml(text: string, color?: string): string {
    if (!text) return "";
    const escaped = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    // The colour goes into a style attribute of {@html}: hex only, else the layout's colour.
    const fallback = config.layoutStyle === "classic-white" ? "#000000" : "#FFFFFF";
    const clr = typeof color === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color) ? color : fallback;
    return escaped.replace(/\*\*([^*]+)\*\*/g, `<strong class="font-bold" style="color: ${clr}; font-family: 'Inter', sans-serif; font-weight: 700;">$1</strong>`);
  }

  /** A template from the gallery: applied at once, with a toast to undo it. */
  function applyPreset(preset: typeof presets[0]) {
    const before = { config: JSON.parse(JSON.stringify(config)), templateId: activeTemplateId };
    applyPresetNow(preset);
    toast(`Template diganti ke ${preset.name}`, {
      description: "Teks dan media tetap tersimpan. Gaya mengikuti template baru.",
      action: { label: "Urungkan", onClick: () => { config = before.config; activeTemplateId = before.templateId; triggerAutoSave(); } },
    });
  }
  function applyPresetNow(preset: typeof presets[0]) {
    // The same lookup the gallery uses: the news reels' layoutStyle is not their slug.
    activeTemplateId = presetTemplateId(preset) || activeTemplateId;
    if (isReelsCard(preset.layoutStyle)) {
      const stored = templates.find(t => t.id === activeTemplateId)?.defaultConfig || {};
      config = { ...config, ...REELS_CARD_DEFAULTS, ...stored,
        headline: config.headline, category: config.category, subtitle: config.subtitle, source: config.source,
        mediaAssetId: config.mediaAssetId, watermark: config.watermark,
        // The cut stays with the video; Reels Card reads the first 180 seconds of it only.
        ...((config.mediaTrimEnd ?? 0) <= 180 && (config.mediaTrimStart ?? 0) < 179 ? pickMediaCut(config) : {}),
      };
      triggerAutoSave();
      return;
    }
    if (isMusicLyrics(preset.layoutStyle)) {
      const stored = templates.find(t => t.id === activeTemplateId)?.defaultConfig || {};
      // Song, credit and lyrics stay with this output when switching back and forth.
      const keep = Object.fromEntries(["songTitle", "songArtist", "songAlbum", "creditLine", "lyrics", "lyricsOffsetSeconds", "badge"].filter(key => config[key] !== undefined).map(key => [key, config[key]]));
      config = { ...config, ...MUSIC_LYRICS_DEFAULTS, ...brandTemplateDefaults("song-lyrics", brand), ...stored, ...keep, mediaAssetId: config.mediaAssetId, variantId: "classic" };
      triggerAutoSave();
      return;
    }
    if (isMusicLayout(preset.layoutStyle)) {
      const layout = musicLayoutOf(preset.layoutStyle)!;
      const stored = templates.find(t => t.id === activeTemplateId)?.defaultConfig || {};
      // Song, credit, lyrics and the per-output texts stay with this output across music designs.
      const keep = Object.fromEntries([...MUSIC_OUTPUT_KEYS, "lyricsKaraokeRomanized"].filter(key => config[key] !== undefined).map(key => [key, config[key]]));
      config = { ...config, ...MUSIC_LAYOUT_DEFAULTS[layout.kind], ...brandTemplateDefaults(layout.slug, brand), ...stored, ...keep, mediaAssetId: config.mediaAssetId, variantId: "classic" };
      triggerAutoSave();
      return;
    }
    if (isReelsDesign(preset.layoutStyle)) {
      const design = reelsDesignOf(preset.layoutStyle)!;
      const stored = templates.find(t => t.id === activeTemplateId)?.defaultConfig || {};
      // Quotes, media B, headlines and facts stay with this output across these designs.
      const keys = [...new Set(Object.values(REELS_OUTPUT_KEYS).flat())];
      const keep = Object.fromEntries(keys.filter(key => config[key] !== undefined && (key !== "headline" || String(config[key]).length <= REELS_TEXT_LIMITS.headline)).map(key => [key, config[key]]));
      config = { ...config, ...REELS_DESIGN_DEFAULTS[design.kind], ...brandTemplateDefaults(design.slug, brand), ...stored, ...keep, layoutStyle: design.slug, mediaAssetId: config.mediaAssetId, variantId: "classic" };
      triggerAutoSave();
      return;
    }
    if (isCleanReel(preset.layoutStyle)) {
      const stored = templates.find(t => t.id === activeTemplateId)?.defaultConfig || {};
      // The quote, caption, credit, category and media stay with this output.
      config = { ...config, ...CLEAN_REEL_DEFAULTS, ...stored,
        headline: config.headline, category: config.category, subtitle: config.subtitle, source: config.source,
        mediaAssetId: config.mediaAssetId, layoutStyle: CLEAN_REELS_SLUG, variantId: "classic" };
      triggerAutoSave();
      return;
    }
    if (isHighlight(preset.layoutStyle)) {
      const stored = templates.find(t => t.id === activeTemplateId)?.defaultConfig || {};
      // Headline, label, source and media stay with this output when switching back and forth.
      const keep = Object.fromEntries(["labelLine1", "labelLine2"].filter(key => config[key] !== undefined).map(key => [key, config[key]]));
      config = { ...config, ...HIGHLIGHT_DEFAULTS, ...stored, ...keep,
        headline: config.headline, source: config.source, mediaAssetId: config.mediaAssetId, variantId: "classic" };
      triggerAutoSave();
      return;
    }
    config.layoutStyle = preset.layoutStyle;
    config.variantId = (preset as any).variantId || "classic";
    if (!config.category) config.category = preset.category;
    config.categoryBg = preset.categoryBg;
    config.categoryColor = preset.categoryColor;
    config.headlineBg = preset.headlineBg;
    config.headlineColor = preset.headlineColor;
    config.headlineSize = preset.headlineSize;
    if ((preset as any).headlineLineHeight !== undefined) {
      config.headlineLineHeight = (preset as any).headlineLineHeight;
    }
    if ((preset as any).headlineLetterSpacing !== undefined) {
      config.headlineLetterSpacing = (preset as any).headlineLetterSpacing;
    }
    config.subtitleColor = preset.subtitleColor;
    config.mediaFit = preset.mediaFit;
    // Preserve existing media/crop edits when switching designs.
    if ((preset as any).logoType !== undefined) {
      config.logoType = (preset as any).logoType;
    }
    if ((preset as any).logoScale !== undefined) {
      config.logoScale = (preset as any).logoScale;
    }
    if ((preset as any).logoPosition !== undefined) {
      config.logoPosition = (preset as any).logoPosition;
    }
    if ((preset as any).badgeScale !== undefined) {
      config.badgeScale = (preset as any).badgeScale;
    }
    if ((preset as any).taglineCopy !== undefined) {
      config.taglineCopy = (preset as any).taglineCopy;
    }
    if ((preset as any).showSubtitle !== undefined) {
      config.showSubtitle = (preset as any).showSubtitle;
    }
    if ((preset as any).footerType !== undefined) {
      config.footerType = (preset as any).footerType;
    }
    if ((preset as any).watermarkScale !== undefined) {
      config.watermarkScale = (preset as any).watermarkScale;
    }
    config.blurIntensity = preset.blurIntensity;
    if ((preset as any).cardBg !== undefined) config.cardBg = (preset as any).cardBg;
    if ((preset as any).cardOffsetY !== undefined) config.cardOffsetY = (preset as any).cardOffsetY;
    if (preset.layoutStyle === "classic-white" && aiCopyright && (!config.source || config.source.includes("Sumber:") || config.source.startsWith("@"))) {
      config.source = aiCopyright;
    }
    if (aiHeadline && (!config.headline || config.headline === "JUDUL BERITA UTAMA" || config.headline.includes("he said the word") || config.headline.includes("🗣"))) {
      config.headline = aiHeadline;
    }
    triggerAutoSave();
  }

  onMount(() => {
    let changed = false;
    // Reels Quote / Compare / Facts keep their own texts (no caption headline or copyright fill-in).
    if (isReelsDesign(config.layoutStyle)) return;
    if (
      config.layoutStyle === "classic-white" &&
      aiCopyright &&
      (!config.source || config.source.includes("Sumber:") || config.source.startsWith("@") || (Boolean(brand.watermark) && config.source === brand.watermark))
    ) {
      config.source = aiCopyright;
      changed = true;
    }
    if (
      aiHeadline &&
      (!config.headline ||
       config.headline === "JUDUL BERITA UTAMA" ||
       // The title seeded at creation; since titles follow headlines (0045), not once a person edited it.
       (config.headline === content?.title && output?.config?.autoGenerated !== false) ||
       config.headline === content?.context ||
       config.headline.includes("he said the word") ||
       config.headline.includes("🗣"))
    ) {
      config.headline = aiHeadline;
      changed = true;
    }
    if (changed) {
      triggerAutoSave();
    }
  });

  /** Puts a source line in the design and says so, with Urungkan (a suggestion, a new caption). */
  function useSource(text: string, message = "Sumber diperbarui") {
    if (!text || text === config.source) return;
    const previous = config.source;
    config.source = text;
    triggerAutoSave();
    toast.success(`${message}: ${text}`, { action: { label: "Urungkan", onClick: () => { config.source = previous; triggerAutoSave(); } } });
  }
  // A new caption: the server already wrote its copyright line into this output's source
  // (captionSyncedConfig), so the open editor follows, or its next save would put the old one back.
  let lastCaptionId: string = captions?.[0]?.id || "";
  $: if (captions?.[0]?.id && captions[0].id !== lastCaptionId) {
    lastCaptionId = captions[0].id;
    const line = captions[0].structuredContent?.copyright?.[0];
    if (line && !isReelsDesign(config.layoutStyle)) useSource(line, "Sumber ikut diperbarui dari caption");
  }
  // A copyright suggestion picked in the caption panel.
  onMount(() => sourceRequest.subscribe((request) => {
    if (!request) return;
    sourceRequest.set(null);
    useSource(request.text);
  }));

  async function togglePlayVideo() {
    if (!videoEl) return;
    if (videoEl.paused) {
      try { await videoEl.play(); isPlaying = true; }
      catch { playbackError = "File video tidak ditemukan atau tidak bisa diputar. Periksa media di Gambar / Video."; }
    } else {
      videoEl.pause();
      isPlaying = false;
    }
  }

  let saveTimeout: any = null;
  // --- Undo / redo: the output's config as it was before each saved change (typing shares one point) ---
  // A point is the config with its template: undoing a template switch brings the template back too
  // (the old settings were once saved under the new template).
  type DesignPoint = { config: Record<string, any>; templateId: string };
  const configHistory = new EditHistory<DesignPoint>();
  const configHistoryState = configHistory.state;
  let configKnown = "";
  let applyingConfigHistory = false;
  const designPoint = (): string => JSON.stringify({ config, templateId: activeTemplateId });
  onMount(() => { configKnown = designPoint(); });
  // The ruler's guide (Instagram or TikTok) as chosen last on this device.
  onMount(loadSafeZonePlatform);

  // Gaya tersimpan: the title's size, colour and spacing under a name, shared by the workspace (text-styles.ts).
  let textStyles: TextStyle[] = [];
  let namingStyle = false;
  let styleName = "";
  onMount(() => {
    fetch("/api/text-styles").then((res) => (res.ok ? res.json() : null)).then((body) => { textStyles = normalizeTextStyles(body); }).catch(() => undefined);
  });
  /** Shows the new list at once and saves it; back to the previous one when saving fails. */
  async function storeTextStyles(next: TextStyle[]): Promise<boolean> {
    const previous = textStyles;
    textStyles = next;
    try {
      const res = await fetch("/api/text-styles", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ styles: next }) });
      if (!res.ok) throw new Error();
      textStyles = normalizeTextStyles(await res.json());
      return true;
    } catch {
      textStyles = previous;
      toast.error("Gaya belum tersimpan. Coba lagi.");
      return false;
    }
  }
  function useTextStyle(style: TextStyle) {
    config = { ...config, ...applyTextStyle(style) };
    triggerAutoSave();
  }
  async function saveTextStyle() {
    const style = textStyleOf(config, styleName);
    if (!style) return;
    const known = textStyles.some((item) => item.name.toLowerCase() === style.name.toLowerCase());
    const next = addTextStyle(textStyles, style);
    if (next === textStyles) { toast.info(`Sudah ada ${TEXT_STYLE_MAX} gaya. Hapus satu dulu.`); return; }
    if (await storeTextStyles(next)) {
      namingStyle = false;
      styleName = "";
      toast.success(known ? `Gaya "${style.name}" diperbarui` : `Gaya "${style.name}" disimpan untuk workspace ini`);
    }
  }
  async function dropTextStyle(style: TextStyle) {
    const before = textStyles;
    if (await storeTextStyles(removeTextStyle(textStyles, style.id))) {
      toast(`Gaya "${style.name}" dihapus`, { action: { label: "Urungkan", onClick: () => { void storeTextStyles(before); } } });
    }
  }
  const focusOnMount = (node: HTMLInputElement) => { node.focus(); };
  function trackConfig() {
    const now = designPoint();
    if (!configKnown) { configKnown = now; return; }
    if (now === configKnown) return;
    if (!applyingConfigHistory) configHistory.record(JSON.parse(configKnown));
    configKnown = now;
  }
  function applyConfigHistory(direction: "undo" | "redo") {
    const current = (): DesignPoint => JSON.parse(designPoint());
    const target = direction === "undo" ? configHistory.undo(current) : configHistory.redo(current);
    if (!target) return;
    applyingConfigHistory = true;
    try {
      config = { ...target.config };
      activeTemplateId = target.templateId || activeTemplateId;
      configKnown = designPoint();
      triggerAutoSave();
    } finally {
      applyingConfigHistory = false;
    }
  }
  /** Keys on the editor (not in a field or a dialog): Ctrl+Z / Ctrl+Shift+Z undo / redo the design. */
  function onEditorKey(event: KeyboardEvent) {
    // Playback: Space or K, the arrows, J and L, Home ($lib/editor-keys). Not over a dialog.
    // A key something already used (an arrow that nudged the selected element) is not a playback key too.
    const playback = event.defaultPrevented ? null : playbackKey(event, keyTargetOf(event.target));
    if (playback && !document.querySelector("[role='dialog'], [role='alertdialog']")) {
      const stage = document.querySelector(".canva-preview-panel");
      if (stage && applyPlaybackKey(stage, playback)) { event.preventDefault(); return; }
    }
    if (!outsideTextInput(event)) return;
    const change = historyKey(event);
    if (change) { event.preventDefault(); applyConfigHistory(change); }
  }

  $: isTweetCardStyle = isReelsCard(config.layoutStyle) && config.cardStyle === "tweet";
  /**
   * Reels Card's style. Tweet keeps the card's place but lowers it when it sits high (a tweet card
   * is taller) and starts the text at an X-like size; the editorial fields stay for switching back.
   */
  function setCardStyle(style: "editorial" | "tweet") {
    if (style === "tweet" && config.cardStyle !== "tweet") {
      config = { ...config, cardStyle: "tweet", cardBottom: Math.min(Number(config.cardBottom ?? 245), 860), headlineSize: Math.min(Number(config.headlineSize || 64), 46) };
    } else {
      config = { ...config, cardStyle: style };
    }
    triggerAutoSave();
  }

  /** What stops this design from being saved (or, with forRender, rendered), else "". */
  function designIssue(forRender = false): string {
    const style = config.layoutStyle;
    if (isReelsCard(style)) return validateReelsCard(config) || "";
    if (isMusicLyrics(style)) return validateMusicLyrics(config, forRender ? { forRender: true } : undefined) || "";
    if (isMusicLayout(style)) return validateMusicLayout(config, forRender ? { forRender: true } : undefined) || "";
    if (isHighlight(style)) return validateHighlight(config) || "";
    if (isReelsDesign(style)) return validateReelsDesign(config, forRender ? { forRender: true } : undefined) || "";
    return "";
  }
  /** The save that is on its way to the server, if any: a render waits for it. */
  let saveInFlight: Promise<void> | null = null;
  /** Stores the design as it is now. Saves run one after another, so the last one sent is the last one stored. */
  function saveNow(): Promise<void> {
    clearTimeout(saveTimeout);
    const run = (saveInFlight ?? Promise.resolve()).catch(() => undefined).then(() => onSave(config, activeTemplateId));
    const tracked = run.finally(() => { if (saveInFlight === tracked) saveInFlight = null; });
    saveInFlight = tracked;
    return tracked;
  }
  function triggerAutoSave() {
    clearTimeout(saveTimeout);
    trackConfig();
    saveError = designIssue();
    if (saveError) return;
    saveTimeout = setTimeout(async () => {
      isSaving = true;
      try {
        await saveNow();
        saveError = "";
        saveSuccess = true;
        setTimeout(() => (saveSuccess = false), 2000);
      } catch (err) {
        saveError = err instanceof Error ? err.message : "Perubahan belum tersimpan. Coba lagi.";
        console.error(err);
      } finally {
        isSaving = false;
      }
    }, 500);
  }

  onDestroy(() => clearTimeout(saveTimeout));

  // Brand kit: applied through the same autosave; the picker keeps one undo.
  let brandKitPicker: BrandKitApply;
  async function applyBrandKitToVideo(kit: BrandKitRecord) {
    const before = config;
    const after = applyBrandKit(isReelsCard(config.layoutStyle) ? "reels-card" : isHighlight(config.layoutStyle) ? "highlight" : "video", config, kit.config);
    config = after;
    triggerAutoSave();
    return () => { config = revertBrandKit(config, before, after); triggerAutoSave(); };
  }

  /**
   * Saves the design as it is on screen, then renders: every layout, so a render never runs on the
   * settings from before the last change (Classic White, the news layouts and Kutipan used to render
   * without saving first). Exported so the mobile dock can call it.
   */
  export async function renderSavedOutput() {
    // The preview's own finding counts for the designs whose preview reports one (it may be left over from another design).
    const style = config.layoutStyle;
    const previewReports = isReelsCard(style) || isMusicLyrics(style) || isMusicLayout(style) || isHighlight(style) || isReelsDesign(style);
    const issue = designIssue(true) || (previewReports ? cardPreviewIssue : "");
    if (issue) { saveError = issue; return; }
    isSaving = true;
    try { await saveNow(); saveError = ""; }
    catch (error) { saveError = error instanceof Error ? error.message : "Perubahan belum tersimpan, jadi render belum dimulai. Coba lagi."; return; }
    finally { isSaving = false; }
    await onRender();
  }

  async function saveAsDefault() {
    if (!onSaveDefault || !activeTemplateId) return;
    // A builder design is saved as the builder template it came from (the page decides where: templateDefaultTarget).
    const description = layersReel && layersReelSource
      ? `Desain konten ini disimpan sebagai template “${layersReelSource.name}”. Konten baru yang memakai template itu mengikuti desain ini; konten yang sudah ada tidak berubah.`
      : "Desain ini dipakai untuk konten baru yang memakai template ini.";
    if (!(await confirmAction({ title: "Jadikan default template?", description, confirmLabel: "Simpan default" }))) return;
    isSavingDefault = true;
    defaultSaveError = "";
    defaultSaveSuccess = false;
    try {
      await onSaveDefault(activeTemplateId, config);
      defaultSaveSuccess = true;
      setTimeout(() => (defaultSaveSuccess = false), 3000);
    } catch (error) {
      defaultSaveError = error instanceof Error ? error.message : "Gagal menyimpan default.";
    } finally {
      isSavingDefault = false;
    }
  }

  // Pre-defined color palette: the brand's colours first, then the template palette.
  const colorPalette = [
    ...[{ name: "Sorotan brand", hex: brand.highlight }, { name: "Aksen brand", hex: brand.accent }, { name: "Tinta brand", hex: brand.ink }]
      .filter((swatch) => swatch.hex && !["#F1FF32", "#000000"].includes(swatch.hex)),
    { name: "Neon Lime", hex: "#F1FF32" },
    { name: "Hitam Pekat", hex: "#000000" },
    { name: "Putih Bersih", hex: "#FFFFFF" },
    { name: "Abu Slate", hex: "#334155" },
    { name: "Biru Analisis", hex: "#2563EB" },
    { name: "Kuning Sorotan", hex: "#D97706" },
    { name: "Hijau Update", hex: "#059669" },
    { name: "Ungu Sinema", hex: "#7C3AED" },
    { name: "Charcoal Gelap", hex: "#1E293B" },
  ];
</script>

<svelte:head>
  {#if isClassicWhite}
    <!-- Classic White badges use the renderer's Nunito Sans so the preview wraps like the video. -->
    <link rel="stylesheet" href="/fonts/google/nunito-sans-700.css" />
  {/if}
</svelte:head>

<svelte:window on:keydown={onEditorKey} />

<StudioShell
  label="Studio reels"
  tabs={inspectorTabs}
  bind:activeTab={activeToolTab}
  templateTab="presets"
  editTab="content"
  stageWidth="narrow"
  bind:element={studioElement}
  previewClass="canva-preview-panel"
>
  <svelte:fragment slot="status">
    {#if isSaving}
      <span class="studio-save" data-state="saving" aria-live="polite">Menyimpan…</span>
    {:else if saveError}
      <span class="studio-save" data-state="error" aria-live="polite">Belum tersimpan</span>
    {:else if saveSuccess}
      <span class="studio-save" data-state="saved" aria-live="polite"><Icon name="check" size={13} />Tersimpan</span>
    {:else}
      <span class="studio-save" data-state="idle">Tersimpan otomatis</span>
    {/if}
  </svelte:fragment>

  <svelte:fragment slot="menu">
    <div class="flex gap-1" role="group" aria-label="Riwayat perubahan">
      <button type="button" class="{buttonVariants({ variant: "outline", size: "icon" })}" on:click={() => applyConfigHistory("undo")} disabled={!$configHistoryState.canUndo} aria-label="Urungkan" title="Urungkan (Ctrl+Z)"><Icon name="undo" size={16} /></button>
      <button type="button" class="{buttonVariants({ variant: "outline", size: "icon" })}" on:click={() => applyConfigHistory("redo")} disabled={!$configHistoryState.canRedo} aria-label="Ulangi" title="Ulangi (Ctrl+Shift+Z)"><Icon name="redo" size={16} /></button>
    </div>
    <MoreMenu label="Opsi studio reels">
        {#if fullscreenAvailable}
          <button type="button" role="menuitem" on:click={toggleFullscreen}><Icon name="maximize" size={16} />{isFullscreen ? "Keluar layar penuh" : "Layar penuh"}</button>
        {/if}
        {#if content?.sourceUrl && isVideo}
          <button type="button" role="menuitem" on:click={checkBetterSource}><Icon name="search" size={16} />Cek kualitas sumber</button>
        {/if}
        {#if !isReelsDesign(config.layoutStyle) && !layersReel}
          <button type="button" role="menuitem" on:click={() => brandKitPicker.show()}><Icon name="palette" size={16} />Terapkan brand kit…</button>
        {/if}
        {#if isClassicWhite}
          <button type="button" role="menuitem" title="Kembalikan logo, video, badge, judul, sumber, dan footer ke posisi awal" disabled={!classicWhiteMoved(config, Number(initialDefaults.mediaOffsetY ?? 0))} on:click={() => { config = { ...config, ...classicWhiteResetPositions(Number(initialDefaults.mediaOffsetY ?? 0)) }; triggerAutoSave(); }}><Icon name="refresh" size={16} />Kembalikan posisi elemen</button>
        {/if}
        {#if renderedCoverAsset}
          <a role="menuitem" href="/api/storage/{renderedCoverAsset.storageKey}?download=1&filename={encodeURIComponent(renderedCoverAsset.originalFilename || 'cover.jpg')}" download={renderedCoverAsset.originalFilename || "cover.jpg"}><Icon name="image" size={16} />Unduh cover<small>JPEG</small></a>
        {/if}
        {#if userRole === "admin" && onSaveDefault}
          <hr />
          <button type="button" role="menuitem" disabled={isSavingDefault} on:click={saveAsDefault}><Icon name="templates" size={16} />{isSavingDefault ? "Menyimpan default…" : "Jadikan default template"}</button>
        {/if}
      </MoreMenu>
  </svelte:fragment>

  <svelte:fragment slot="action">
    <slot name="action" render={renderSavedOutput} />
  </svelte:fragment>

  <svelte:fragment slot="notices">
    {#if fullscreenError}<p role="alert" class="studio-notice" data-tone="error">{fullscreenError}</p>{/if}
    {#if saveError}<p role="alert" class="studio-notice" data-tone="error">{saveError}</p>{/if}
    {#if playbackError}
      <div role="alert" class="studio-notice" data-tone="error">
        <span>{playbackError}</span>
        <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" aria-label="Tutup pesan" on:click={() => (playbackError = "")}><Icon name="close" size={14} /></button>
      </div>
    {/if}
    {#if defaultSaveSuccess}<p role="status" class="studio-notice" data-tone="success">Default template tersimpan untuk konten baru.</p>{/if}
    {#if defaultSaveError}<p role="alert" class="studio-notice" data-tone="error">{defaultSaveError}</p>{/if}
    {#if upgradeMessage}<p role="status" class="studio-notice">{upgradeMessage}</p>{/if}
    <BrandKitApply bind:this={brandKitPicker} apply={applyBrandKitToVideo} />
    {#if renderMessage}<p role="status" class="studio-notice studio-render-message" aria-live="polite">{renderMessage}</p>{/if}
    {#if pendingRender}
      <div class="studio-notice" data-tone="error" aria-live="polite">
        <span>Hasil render belum tersimpan ke Ngomten. Unduh file ini agar tidak hilang.</span>
        <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={() => onDownloadPendingRender?.()} disabled={isRendering || !onDownloadPendingRender}><Icon name="download" size={14} />Unduh ke perangkat</button>
      </div>
    {/if}
  </svelte:fragment>

  <svelte:fragment slot="inspector">
    {#if activeToolTab === "presets"}
      <div class="ins-stack">
        <div class="ins-section">
          <div class="ins-heading"><h3>Template reels</h3><span class="text-muted-foreground text-xs">{galleryItems.length} template</span></div>
          <p class="text-muted-foreground text-xs">Contoh memakai judul dan gambarmu. Mengganti template menyimpan teks dan media; gaya mengikuti template baru.</p>
          <TemplateGallery items={galleryItems} activeId={galleryActive} {frequentIds} ratio="9 / 16" onPick={(item) => item.layer ? applyLayerReel(item.layer) : item.preset && applyPreset(item.preset)}>
            {#snippet art(item)}
              {#if item.layer}
                <LayerTemplatePreview doc={item.layer.doc} baseWidth={150} />
              {:else}
                {@const tpl = templates.find((t) => t.id === presetTemplateId(item.preset))}
                {#if tpl}<TemplatePreview template={tpl} baseWidth={150} sample={presetSample} />{:else}<span class="preset-icon"><Icon name={item.preset.icon} size={20} /></span>{/if}
              {/if}
            {/snippet}
          </TemplateGallery>
        </div>
      </div>

    {:else}
      <div class="inspector-panels">
      <div class="ins-stack" hidden={activeToolTab !== "content"}>
        {#if isMusicLyrics(config.layoutStyle)}
          <MusicLyricsPanel value={config} outputId={output?.id} save={saveNow} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else if isMusicLayout(config.layoutStyle)}
          <MusicLayoutPanel value={config} outputId={output?.id} save={saveNow} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else if isHighlight(config.layoutStyle)}
          <HighlightPanel value={config} outputId={output?.id} {aiHeadline} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else if isCleanReel(config.layoutStyle)}
          <CleanReelPanel value={config} {aiHeadline} media={currentAsset ? { width: currentAsset.width, height: currentAsset.height } : null} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else if isReelsDesign(config.layoutStyle)}
          <ReelsDesignPanel value={config} outputId={output?.id} contentId={content?.id} assetId={currentAsset?.id ?? null} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else}
        {#if isReelsCard(config.layoutStyle)}
          <!-- Reels Card: the editorial card, or a post from X as the card (the video stays behind it). -->
          <section class="ins-section" data-task="kartu" on:focusin={() => reelsCardSelection.set("card")}>
            <div class="ins-heading"><h3>Gaya kartu</h3></div>
            <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Gaya kartu">
              {#each [{ id: "editorial", label: "Editorial", hint: "Badge, judul, sumber, footer" }, { id: "tweet", label: "Tweet", hint: "Post asli dari X" }] as option (option.id)}
                <button type="button" role="radio" aria-checked={(config.cardStyle || "editorial") === option.id}
                  class={buttonVariants({ variant: (config.cardStyle || "editorial") === option.id ? "default" : "outline", class: "h-auto flex-col items-start gap-0.5 py-2 text-start" })}
                  on:click={() => setCardStyle(option.id === "tweet" ? "tweet" : "editorial")}>
                  <strong>{option.label}</strong><span class="text-xs font-normal opacity-80">{option.hint}</span>
                </button>
              {/each}
            </div>
            {#if isTweetCardStyle}
              <TweetCardFields content={config} contentId={content?.id || ""} sourceUrl={content?.sourceUrl || ""} photos={false}
                onField={(key, value) => { config = { ...config, [key]: value }; triggerAutoSave(); }}
                onApply={(patch) => { const { title, image, ...fields } = patch; config = { ...config, ...fields, headline: String(title ?? config.headline ?? "") }; triggerAutoSave(); }} />
              <div class="grid grid-cols-2 gap-2">
                <label class="ins-label">Tema kartu
                  <select class={ui.select} value={config.tweetTheme || "light"} on:change={(e) => { config = { ...config, tweetTheme: e.currentTarget.value }; triggerAutoSave(); }}>
                    {#each Object.entries(TWEET_THEMES) as [id, theme] (id)}<option value={id}>{theme.label}</option>{/each}
                  </select>
                </label>
                <label class="ins-check self-end pb-2"><input type="checkbox" checked={config.tweetStats !== false} on:change={(e) => { config = { ...config, tweetStats: e.currentTarget.checked }; triggerAutoSave(); }} />Balasan, repost, suka</label>
              </div>
            {/if}
          </section>
        {/if}
        <section class="ins-section" aria-labelledby="reels-headline-heading" on:focusin={() => selectClassic("headline")}>
          <h3 id="reels-headline-heading" class="sr-only">Judul</h3>
          <TitleField
            id="reels-headline"
            label={isTweetCardStyle ? "Teks tweet" : undefined}
            value={config.headline || ""}
            onChange={(next) => { config.headline = next; triggerAutoSave(); }}
            maxLength={isTweetCardStyle ? 1000 : REELS_TEXT_LIMITS.headline}
            placeholder="Contoh: Momen puncak TYBW: **Ichigo & Aizen**"
            emphasis="huruf tebal"
            suggestion={isTweetCardStyle ? "" : aiHeadline || ""}
            ideas={isTweetCardStyle ? undefined : titleIdeasFor(output?.id, { maxLength: 120 })}
            size={layersReel ? undefined : { value: Number(config.headlineSize || 64), min: 36, max: 90, step: 2 }}
            onSize={(next) => { config.headlineSize = next; triggerAutoSave(); }}
            colors={layersReel || isTweetCardStyle ? undefined : headlineColors}
            color={config.headlineColor || ""}
            onColor={(hex) => { config.headlineColor = hex; triggerAutoSave(); }}
          />
          {#if !layersReel && !isTweetCardStyle}
            <!-- Gaya tersimpan: one click gives the title a saved size, colour and spacing; shared by the workspace. -->
            <div class="ins-label" data-task="judul" data-testid="text-styles">
              <span id="title-styles-label">Gaya tersimpan</span>
              <div class="title-styles" role="group" aria-labelledby="title-styles-label">
                {#each textStyles as style (style.id)}
                  {@const on = usesTextStyle(config, style)}
                  <span class="title-style">
                    <button type="button" class={buttonVariants({ variant: on ? "secondary" : "outline", size: "sm" })} aria-pressed={on} title={`${style.headlineSize} px · ${style.headlineColor || "warna template"} · jarak baris ${style.headlineLineHeight}`} on:click={() => useTextStyle(style)}>{style.name}</button>
                    <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label={`Hapus gaya ${style.name}`} title="Hapus gaya ini (untuk semua anggota workspace)" on:click={() => dropTextStyle(style)}><Icon name="close" size={12} /></button>
                  </span>
                {/each}
                {#if !namingStyle}
                  <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} disabled={textStyles.length >= TEXT_STYLE_MAX && !textStyles.some((style) => usesTextStyle(config, style))} title={textStyles.length >= TEXT_STYLE_MAX ? `Sudah ada ${TEXT_STYLE_MAX} gaya` : "Simpan ukuran, warna, dan jarak judul ini dengan sebuah nama"} on:click={() => (namingStyle = true)}><Icon name="plus" size={14} />Simpan gaya ini</button>
                {/if}
              </div>
              {#if namingStyle}
                <form class="title-style-form" on:submit|preventDefault={saveTextStyle}>
                  <input type="text" class={ui.input} aria-label="Nama gaya" maxlength={TEXT_STYLE_NAME_MAX} placeholder="Contoh: Judul besar kuning" bind:value={styleName} use:focusOnMount />
                  <button type="submit" class={buttonVariants({ size: "sm" })} disabled={!styleName.trim()}>Simpan</button>
                  <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} on:click={() => { namingStyle = false; styleName = ""; }}>Batal</button>
                </form>
                <p class="text-muted-foreground mb-0 text-xs">Nama yang sudah ada akan diperbarui. Gaya tersimpan dipakai bersama satu workspace.</p>
              {:else if !textStyles.length}
                <p class="text-muted-foreground mb-0 text-xs">Belum ada. Atur ukuran dan warna judul, lalu simpan supaya bisa dipakai lagi di konten lain.</p>
              {/if}
            </div>
          {/if}
          <!-- Template builder reels: size, colour and spacing come from the design. -->
          <details class="ins-details" data-task="judul" data-task-adv hidden={layersReel}>
            <summary>Lanjutan</summary>
            <div>
              {#if !isTweetCardStyle}
                <!-- Hitam, Putih and Neon sit beside the title field; any other colour is chosen here. -->
                <HexColorControl label="Warna judul lain" value={config.headlineColor || "#000000"} on:change={(e) => { config.headlineColor = e.detail; triggerAutoSave(); }} />
              {/if}
              <label class="ins-label">
                <span class="ins-label-row"><span>Jarak baris</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Number(config.headlineLineHeight || 1.14).toFixed(2)}</span></span>
                <input type="range" min="0.85" max="1.60" step="0.02" bind:value={config.headlineLineHeight} on:input={triggerAutoSave} class="{ui.range}" />
              </label>
              <label class="ins-label">
                <span class="ins-label-row"><span>Jarak huruf</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Number(config.headlineLetterSpacing !== undefined ? config.headlineLetterSpacing : -0.8).toFixed(1)}px</span></span>
                <input type="range" min="-3.0" max="4.0" step="0.1" bind:value={config.headlineLetterSpacing} on:input={triggerAutoSave} class="{ui.range}" />
              </label>
            </div>
          </details>
        </section>

        {#if !isTweetCardStyle}
        <!-- Kategori and Sumber also show under Judul: the three texts changed on almost every reel (206 of 228 edits in a month) are one panel. -->
        <section class="ins-section" data-task="kategori" on:focusin={() => selectClassic("badge")}>
          <div class="ins-heading">
            <h3>Kategori</h3>
            <span class="badge-preview" style="background-color: {config.categoryBg || '#F1FF32'}; color: {config.categoryColor || '#000000'};">{previewBadge}</span>
          </div>
          <input type="text" aria-label="Kategori" bind:value={config.category} on:input={triggerAutoSave} placeholder={`Contoh: ${brandCategory(liveBrand, "Anime")}`} class="{ui.input} font-semibold" />
          <p class="text-muted-foreground text-xs">Pisahkan dengan koma. Setiap kategori tampil sebagai badge sendiri. Warna badge ada di Opsi lanjutan.</p>
          {#if isNewsFamily}
            <label class="ins-check"><input type="checkbox" checked={config.showCategory !== false} on:change={(e) => { config.showCategory = e.currentTarget.checked; triggerAutoSave(); }} />Tampilkan badge</label>
          {/if}
        </section>

        <section class="ins-section" data-task="teks" on:focusin={() => selectClassic("headline")}>
          <label class="ins-check"><input type="checkbox" bind:checked={config.showSubtitle} on:change={triggerAutoSave} />Tampilkan rangkuman</label>
          {#if config.showSubtitle}
            <textarea rows="3" aria-label="Rangkuman" bind:value={config.subtitle} on:input={triggerAutoSave} placeholder="Rangkuman narasi atau kutipan penting…" class="{ui.textarea}"></textarea>
          {/if}
        </section>

        {#if layersReelExtras.length}
          <section class="ins-section" data-task="teks">
            <div class="ins-heading"><h3>Teks template</h3></div>
            {#each layersReelExtras as field (field.bind)}
              <label class="ins-label">{field.label}
                <textarea rows="1" maxlength="200" value={config[field.bind] || ""} on:input={(e) => { config[field.bind] = e.currentTarget.value; triggerAutoSave(); }} placeholder={field.sample} class="{ui.textarea}"></textarea>
              </label>
            {/each}
            <p class="text-muted-foreground text-xs">Kolom yang dikosongkan menampilkan teks contoh dari template.</p>
          </section>
        {/if}

        <section class="ins-section" data-task="sumber" on:focusin={() => selectClassic("source")}>
          <div class="ins-heading"><h3>Sumber &amp; tagline</h3></div>
          <label class="ins-label">Sumber / kredit
            <input type="text" bind:value={config.source} on:input={triggerAutoSave} placeholder="Contoh: © Tite Kubo / Shueisha / Pierrot" class="{ui.input}" data-testid="output-source" />
          </label>
          {#if sourceCredit && config.source !== sourceCredit}
            <!-- From the imported post (the account the video came from): a suggestion, never written by itself. -->
            <p class="text-muted-foreground text-xs">Saran dari post: <span class="text-foreground font-medium">{sourceCredit}</span>
              <button type="button" class="text-primary -my-2.5 inline-flex min-h-9 items-center px-1 font-medium underline-offset-2 hover:underline" on:click={() => { config.source = sourceCredit; triggerAutoSave(); }}>Pakai</button></p>
          {/if}
          {#if isClassicWhite}
            <label class="ins-label">
              <span class="ins-label-row"><span>Ukuran sumber</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round((Number(config.sourceScale) || 1) * 100)}%</span></span>
              <input type="range" min="0.5" max="2.5" step="0.05" value={Number(config.sourceScale) || 1} on:input={(e) => { config.sourceScale = e.currentTarget.valueAsNumber; triggerAutoSave(); }} class="{ui.range}" />
            </label>
          {/if}
          {#if aiCopyright && aiCopyright !== config.source}
            <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between py-2 text-start whitespace-normal ins-suggestion" })} on:click={() => useSource(aiCopyright)}>
              <span>Saran AI: {aiCopyright}</span><strong>Pakai</strong>
            </button>
          {/if}
          <label class="ins-label">Tagline redaksi
            <input type="text" bind:value={config.taglineCopy} on:input={triggerAutoSave} placeholder={`Contoh: ${liveBrand.tagline || "BERITA TERKINI"}`} class="{ui.input}" />
            <span class="text-muted-foreground text-xs">Teks kecil pada bar berita, bila template memakainya.</span>
          </label>
        </section>
        {/if}
        {/if}
      </div>


      <div class="ins-stack reels-media-panel" hidden={activeToolTab !== "media"}>
        {#if isReelsCard(config.layoutStyle)}
          <ReelsCardControls value={config} section="timing" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <ReelsCardControls value={config} section="logo-timing" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <section class="ins-section" data-task="media" data-task-adv on:focusin={() => reelsCardSelection.set("media")}>
            <div class="ins-heading">
              <h3>Bingkai video</h3>
              <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" title="Kembalikan ukuran dan posisi video" disabled={config.mediaScale === 1 && !config.mediaOffsetX && !config.mediaOffsetY} on:click={() => { config.mediaScale = 1; config.mediaOffsetX = 0; config.mediaOffsetY = 0; triggerAutoSave(); }}><Icon name="refresh" size={13} />Reset</button>
            </div>
            <div class="ins-label">
              <span id="reels-card-media-fit">Latar</span>
              <div class="seg" role="group" aria-labelledby="reels-card-media-fit">
                {#each mediaFitOptions as option}
                  <button type="button" aria-pressed={config.mediaFit === option.value} title={option.hint} on:click={() => { config.mediaFit = option.value; triggerAutoSave(); }}>{option.label}</button>
                {/each}
              </div>
            </div>
            {#if config.mediaFit === "blur-backdrop"}
              <label class="ins-label">
                <span class="ins-label-row"><span>Kekuatan blur latar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{config.blurIntensity}px</span></span>
                <input type="range" min="0" max="40" step="1" value={config.blurIntensity} on:input={(e) => { config.blurIntensity = e.currentTarget.valueAsNumber; triggerAutoSave(); }} class="{ui.range}" />
              </label>
            {/if}
            <label class="ins-label">
              <span class="ins-label-row"><span>Ukuran video</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round((config.mediaScale ?? 1) * 100)}%</span></span>
              <input type="range" min="0.35" max="2" step="0.05" value={config.mediaScale ?? 1} on:input={(e) => { config.mediaScale = e.currentTarget.valueAsNumber; triggerAutoSave(); }} class="{ui.range}" />
            </label>
            <label class="ins-label">
              <span class="ins-label-row"><span>Posisi horizontal</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{config.mediaOffsetX > 0 ? `+${config.mediaOffsetX}` : config.mediaOffsetX || 0}px</span></span>
              <input type="range" min="-540" max="540" step="5" value={config.mediaOffsetX || 0} on:input={(e) => { config.mediaOffsetX = e.currentTarget.valueAsNumber; triggerAutoSave(); }} class="{ui.range}" />
            </label>
            <label class="ins-label">
              <span class="ins-label-row"><span>Posisi vertikal</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{config.mediaOffsetY > 0 ? `+${config.mediaOffsetY}` : config.mediaOffsetY || 0}px</span></span>
              <input type="range" min="-960" max="960" step="5" value={config.mediaOffsetY || 0} on:input={(e) => { config.mediaOffsetY = e.currentTarget.valueAsNumber; triggerAutoSave(); }} class="{ui.range}" />
            </label>
            <p class="text-muted-foreground text-xs">Atau geser video, kartu, dan logo langsung di preview.</p>
          </section>
          <!-- Potong video: the part of the source video the reel uses (video media only). -->
          {#if currentAsset?.type === "video"}
            <ReelsTrimControls value={config} duration={Number(currentAsset?.duration) || 0} on:change={e => { config = e.detail; triggerAutoSave(); }} />
          {/if}
          <!-- Sisipan gambar: photos over the video at chosen seconds (their images are the content's assets). -->
          <ReelsInsertsPanel value={config} contentId={content?.id || ""} assets={allAssets.filter((a) => a.type === "image" && !isRenderedRole(a.role))} duration={Number(currentAsset?.duration) || 0}
            on:change={e => { config = e.detail; triggerAutoSave(); }} on:asset={e => { addedAssets = [...addedAssets.filter((a) => a.id !== e.detail.id), e.detail]; }} />
          <ReelsCardControls value={config} section="media" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <ReelsCardControls value={config} section="style" on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {/if}
        {#if isMusicLyrics(config.layoutStyle)}
          <MusicLyricsControls value={config} section="media" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <MusicLyricsControls value={config} section="style" on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {/if}
        {#if isMusicLayout(config.layoutStyle)}
          <MusicLayoutControls value={config} section="media" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <MusicLayoutControls value={config} section="style" on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {/if}
        {#if isHighlight(config.layoutStyle)}
          <HighlightControls value={config} section="media" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <HighlightControls value={config} section="style" on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {/if}
        {#if isReelsDesign(config.layoutStyle)}
          {#if isReelsCompare(config.layoutStyle)}
            <CompareMediaPicker value={config} contentId={content?.id || ""} assets={secondaryChoices} mainAssetId={currentAsset?.id ?? null}
              on:change={e => { config = e.detail; triggerAutoSave(); }} on:asset={e => { addedAssets = [...addedAssets.filter((a) => a.id !== e.detail.id), e.detail]; }} />
          {/if}
          <ReelsDesignControls value={config} section="media" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <ReelsDesignControls value={config} section="style" on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {/if}

        <section class="ins-section reels-media relative" data-task="media" data-task-image>
          <div class="ins-heading"><h3>{isReelsCompare(config.layoutStyle) ? "Media A" : "Media sumber"}</h3><span class="text-muted-foreground text-xs">{sourceAssets.length} file</span></div>
          <button type="button" class={buttonVariants({ variant: "outline", class: "justify-self-start" })} disabled={mediaUploading} on:click={() => mediaInput?.click()}>
            <Icon name={mediaUploading ? "loader" : "upload"} size={15} class={mediaUploading ? "is-spinning" : ""} />{mediaUploading ? "Mengunggah…" : "Unggah video atau gambar"}
          </button>
          {#if isVideo}<button type="button" class={buttonVariants({ variant: "outline", class: "justify-self-start" })} aria-haspopup="dialog" on:click={() => (joinOpen = true)}><Icon name="film" size={15} />Gabung video</button>{/if}
          <input bind:this={mediaInput} type="file" class="sr-only" tabindex="-1" aria-hidden="true" accept="video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/webp" on:change={uploadMainMedia} />
          {#if mediaMessage}<p class="text-muted-foreground text-xs" role="status">{mediaMessage}</p>{/if}
          {#if sourceAssets.length === 0}
            <p class="text-muted-foreground text-xs">Belum ada media. Unggah video atau gambar di sini.</p>
          {:else}
            <div class="asset-choices">
              {#each sourceAssets as a}
                <button type="button" class="choice" aria-pressed={currentAsset?.id === a.id} on:click={() => useMainMedia(a.id)}>
                  <Icon name={a.type === 'video' ? 'film' : 'image'} size={18} />
                  <span class="min-w-0 flex-1"><strong>{a.originalFilename || a.id}</strong><small>{a.type === 'video' ? 'Video' : 'Gambar'}{a.width ? ` · ${a.width}×${a.height}` : ''}{a.duration ? ` · ${Math.round(a.duration)} dtk` : ''}</small></span>
                </button>
              {/each}
            </div>
          {/if}
          {#if isPopCultureReel(config.layoutStyle)}
            <div class="ins-label">
              <span>Foto inset (opsional)</span>
              <button type="button" class="choice" aria-haspopup="dialog" on:click={() => (insetPickerOpen = true)}>
                <Icon name="image" size={16} /><span class="min-w-0 flex-1 truncate">{sourceAssets.find((a) => a.id === config.secondaryImage)?.originalFilename || (config.secondaryImage ? "Gambar" : "Tanpa inset")}</span><Icon name="chevron-right" size={14} />
              </button>
            </div>
            {#each ['cropX', 'cropY', ...(config.secondaryImage ? ['secondaryCropX', 'secondaryCropY'] : [])] as key}
              <label class="ins-label">
                <span class="ins-label-row"><span>{key.startsWith('secondary') ? 'Inset' : 'Media utama'}: posisi {key.endsWith('X') ? 'horizontal' : 'vertikal'}</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{(config as any)[key]}%</span></span>
                <input type="range" min="0" max="100" value={(config as any)[key]} on:input={(e) => { (config as any)[key] = Number(e.currentTarget.value); triggerAutoSave(); }} class="{ui.range}" />
              </label>
            {/each}
          {/if}
        </section>

        <!-- Potong video: the part of the source video the reel uses (Reels Card has the block with its own fields above). -->
        {#if isVideo && currentAsset && !isReelsCard(config.layoutStyle)}
          <ReelsTrimControls card={false} capped={!isNewsFamily && !isPopCultureReel(config.layoutStyle)} playhead={!isPopCultureReel(config.layoutStyle)} value={config} duration={(isNewsFamily ? classicDuration : 0) || Number(currentAsset?.duration) || 0} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {/if}

        <CoverPicker value={config.cover} videoSrc={isVideo && currentAsset ? playableVideoSrc(currentAsset) : ""} duration={currentAsset?.duration || 0} range={keptRange} contentId={content?.id || ""}
          imageAssets={coverImageAssets} renderedCover={renderedCoverAsset}
          coverTemplates={coverTemplates} sourceAsset={currentAsset ? { id: currentAsset.id, type: currentAsset.type } : null} contentTitle={content?.title || ""}
          on:change={(event) => { config.cover = event.detail; triggerAutoSave(); }} />

        {#if layersReel}
          <section class="ins-section" data-task="media" data-task-adv>
            <div class="ins-heading"><h3>Desain</h3></div>
            <p class="text-muted-foreground text-xs">Desain dari template buatan “{config.layerTemplateName || "Template buatan"}”{config.layerDocEdited ? ", sudah diubah untuk konten ini" : ""}. Posisi, ukuran, font, warna, dan kaca diatur di Tata letak. Video mengisi kotak Video di template.</p>
            {#if layersReelOutdated}<button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "justify-self-start" })} on:click={useLatestLayersReel}><Icon name="refresh" size={14} />Pakai versi terbaru template</button>{/if}
            {#if userRole === "admin" && layersReelSource}<a class={buttonVariants({ variant: "outline", size: "sm", class: "justify-self-start" })} href={`/templates/builder/${layersReelSource.id}`}><Icon name="edit" size={14} />Edit template</a>{/if}
            {#each [["mediaFocusX", "Fokus video horizontal"], ["mediaFocusY", "Fokus video vertikal"]] as [key, label] (key)}
              <label class="ins-label">
                <span class="ins-label-row"><span>{label}</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(Number(config[key] ?? 50))}%</span></span>
                <input type="range" min="0" max="100" value={Number(config[key] ?? 50)} on:input={(e) => { config[key] = e.currentTarget.valueAsNumber; triggerAutoSave(); }} class="{ui.range}" />
              </label>
            {/each}
          </section>
          {#if layersReelDoc}
            <section class="ins-section" data-task="tataletak">
              <div class="ins-heading"><h3>Tata letak</h3></div>
              <p class="text-muted-foreground text-xs">Mengubah desain konten ini saja. Template “{config.layerTemplateName || "Template buatan"}” dan konten lain tidak ikut berubah.</p>
              <LayerAdjustPanel doc={layersReelDoc} onchange={setLayersReelDoc} />
              <LayerList doc={layersReelDoc} onchange={setLayersReelDoc} />
              <div class="flex flex-wrap gap-2">
                <a class={buttonVariants({ variant: "outline", size: "sm" })} href={`/content/${content.id}/design/${output.id}`} data-testid="edit-own-design"><Icon name="edit" size={14} />Edit desain konten ini</a>
                {#if config.layerDocEdited && layersReelSource}<button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} on:click={resetLayersReel}><Icon name="undo" size={14} />Kembalikan ke template</button>{/if}
              </div>
              <p class="text-muted-foreground text-xs">“Edit desain konten ini” membuka semua pengaturan (seret, font, warna tiap elemen), paling nyaman di komputer.</p>
            </section>
          {/if}
          {#if layersReelDoc}
            {#each LAYER_ELEMENT_TASKS as elementTask (elementTask)}
              {#if layersOfTask(layersReelDoc, "", elementTask).length}
                <section class="ins-section" data-task={elementTask}>
                  <div class="ins-heading"><h3>{elementTask === "kartu" ? "Kartu" : "Tampilan elemen"}</h3></div>
                  <p class="text-muted-foreground text-xs">Klik elemen di preview untuk membuka pengaturannya. Hanya desain konten ini yang berubah.</p>
                  <LayerElementControls doc={layersReelDoc} base={layersReelSource?.doc ?? null} task={elementTask} selectedId={selectedLayer.id} selectedAt={selectedLayer.at} onchange={setLayersReelDoc} />
                  {#if elementTask === "kartu" && layersReelCard(layersReelDoc).length}
                    <!-- Waktu kartu: the floating card's own time, with the fields Reels Card uses. -->
                    {@const untilEnd = config.layerCardDuration == null}
                    {@const videoLength = isVideo ? reelKeptRange(config, Number(currentAsset?.duration) || 0).end : Number(currentAsset?.duration) || 0}
                    <div class="grid gap-3 border-t pt-3" data-testid="card-time">
                      <span class="ins-title">Waktu kartu</span>
                      <TimeWindowFields start={Number(config.layerCardStart) || 0} duration={untilEnd ? null : Number(config.layerCardDuration) || 5} fallback={5} checkboxClass={ui.checkbox}
                        onchange={(next) => { config.layerCardStart = next.start; config.layerCardDuration = next.duration; triggerAutoSave(); }} />
                      {#if videoLength && (Number(config.layerCardStart) || 0) >= videoLength}
                        <p role="alert" class="text-destructive mb-0 text-xs">Mulai kartu melewati akhir video (detik {Math.round(videoLength)}), jadi kartu tidak akan tampil.</p>
                      {:else}
                        <p class={ui.hint}>Di luar waktu ini kartu tidak tampil di video. Saat preview dijeda, kartu tetap terlihat pudar supaya bisa diklik.</p>
                      {/if}
                    </div>
                  {/if}
                </section>
              {/if}
            {/each}
          {/if}
          {#each layersReelPhotos as key (key)}
            <section class="ins-section" data-task="media">
              <label class="ins-label">{key === "image" ? "Foto di template" : key === "secondaryImage" ? "Foto kedua di template" : "Foto ketiga di template"}
                <select class={ui.select} value={config[key] || ""} on:change={(e) => { config[key] = e.currentTarget.value; triggerAutoSave(); }}>
                  <option value="">Tanpa foto</option>
                  {#each allAssets.filter((a) => a.type === "image" && !isRenderedRole(a.role)) as a (a.id)}<option value={a.id}>{a.originalFilename || a.id}</option>{/each}
                </select>
              </label>
            </section>
          {/each}
        {/if}
        {#if isNewsFamily}
          {#if isClassicWhite}
            <!-- "Kembalikan posisi elemen" is in the studio menu (⋯): it concerns every part, not one task. -->
          {/if}
          <section class="ins-section" data-task="media" data-task-adv on:focusin={() => selectClassic("media")}>
            <div class="ins-heading">
              <h3>Bingkai video</h3>
              <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" title="Kembalikan ukuran dan posisi video" on:click={() => { config.mediaScale = Number(initialDefaults.mediaScale ?? 1); config.mediaOffsetY = Number(initialDefaults.mediaOffsetY ?? 0); if (isClassicWhite) config.mediaOffsetX = 0; triggerAutoSave(); }}><Icon name="refresh" size={13} />Reset</button>
            </div>
            <!-- Classic White always renders on a white canvas, so it has no backdrop choice. -->
            {#if config.layoutStyle !== "classic-white"}
              <div class="ins-label">
                <span id="reels-media-fit">Latar</span>
                <div class="seg" role="group" aria-labelledby="reels-media-fit">
                  {#each mediaFitOptions as option}
                    <button type="button" aria-pressed={config.mediaFit === option.value} title={option.hint} on:click={() => { config.mediaFit = option.value; triggerAutoSave(); }}>{option.label}</button>
                  {/each}
                </div>
              </div>
            {/if}
            {#if config.mediaFit === "cover" && config.layoutStyle !== "classic-white"}
              <p class="text-muted-foreground text-xs">Mode Penuh memenuhi seluruh layar. Pilih Blur atau Polos untuk mengatur ukuran dan posisi video.</p>
            {:else}
            <label class="ins-label">
              <span class="ins-label-row"><span>Posisi vertikal</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{config.mediaOffsetY > 0 ? `+${config.mediaOffsetY}` : config.mediaOffsetY}px</span></span>
              <!-- Classic White: the whole canvas height the video can be dragged over. -->
              <input type="range" min={isClassicWhite ? -360 : -250} max={isClassicWhite ? classicWhiteFrame(config).height - classicWhiteFrame(config).mediaTop - classicWhiteMediaBox(config).height : 250} step="5" bind:value={config.mediaOffsetY} on:input={triggerAutoSave} class="{ui.range}" />
            </label>
            <label class="ins-label">
              <span class="ins-label-row"><span>Ukuran video</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round((config.mediaScale || 1.0) * 100)}%</span></span>
              <input type="range" min="0.5" max="1.5" step="0.05" bind:value={config.mediaScale} on:input={triggerAutoSave} class="{ui.range}" />
            </label>
            {/if}
            {#if config.mediaFit === "blur-backdrop" && config.layoutStyle !== "classic-white"}
              <label class="ins-label">
                <span class="ins-label-row"><span>Kekuatan blur latar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{config.blurIntensity}px</span></span>
                <input type="range" min="5" max="40" step="1" bind:value={config.blurIntensity} on:input={triggerAutoSave} class="{ui.range}" />
              </label>
            {/if}
          </section>

          <section class="ins-section" data-task="kategori" data-task-adv on:focusin={() => selectClassic("badge")}>
            <div class="ins-heading"><h3>Badge kategori</h3><span class="badge-preview" style="background-color: {config.categoryBg || '#F1FF32'}; color: {config.categoryColor || '#000000'};">{previewBadge}</span></div>
            <div class="ins-label">
              <span class="ins-label-row"><span>Warna latar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{config.categoryBg}</span></span>
              <div class="swatches" role="group" aria-label="Warna latar badge">
                {#each colorPalette as col}
                  <button type="button" class="swatch" aria-label={col.name} aria-pressed={config.categoryBg === col.hex} title={col.name} on:click={() => { config.categoryBg = col.hex; triggerAutoSave(); }}><span style:background={col.hex}></span></button>
                {/each}
              </div>
              <HexColorControl label="Warna latar lain" value={config.categoryBg || "#F1FF32"} on:change={(e) => { config.categoryBg = e.detail; triggerAutoSave(); }} />
            </div>
            <div class="ins-label">
              <span id="reels-badge-text">Warna teks</span>
              <div class="seg" role="group" aria-labelledby="reels-badge-text">
                {#each badgeTextColors as color}
                  <button type="button" aria-pressed={config.categoryColor === color.hex} on:click={() => { config.categoryColor = color.hex; triggerAutoSave(); }}><span class="color-dot" style:background={color.hex}></span>{color.name}</button>
                {/each}
              </div>
            </div>
            <label class="ins-label">
              <span class="ins-label-row"><span>Ukuran badge</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round((config.badgeScale || 1.0) * 100)}%</span></span>
              <input type="range" min="0.35" max="1.5" step="0.05" bind:value={config.badgeScale} on:input={triggerAutoSave} class="{ui.range}" />
            </label>
          </section>

          {#if config.layoutStyle === "split"}
            <section class="ins-section" data-task="kartu">
              <div class="ins-heading"><h3>Kartu editorial</h3><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{config.cardBg || "#0F172A"}</span></div>
              <div class="swatches" role="group" aria-label="Warna kartu editorial">
                {#each ["#0F172A", "#111827", "#1E293B", "#312E81", "#3F1D2E"] as cardColor}
                  <button type="button" class="swatch" aria-label={`Warna kartu ${cardColor}`} aria-pressed={config.cardBg === cardColor} on:click={() => { config.cardBg = cardColor; triggerAutoSave(); }}><span style:background={cardColor}></span></button>
                {/each}
              </div>
              <HexColorControl label="Warna kartu lain" value={config.cardBg || "#0F172A"} on:change={(e) => { config.cardBg = e.detail; triggerAutoSave(); }} />
              <label class="ins-label">
                <span class="ins-label-row"><span>Posisi vertikal kartu</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Number(config.cardOffsetY || 0)}px</span></span>
                <input type="range" min="-120" max="120" step="4" bind:value={config.cardOffsetY} on:input={triggerAutoSave} class="{ui.range}" />
                <span class="text-muted-foreground text-xs">Nilai positif menurunkan kartu.</span>
              </label>
            </section>
          {/if}

          <section class="ins-section" on:focusin={() => selectClassic("logo")}>
            <div class="ins-heading"><h3>Logo</h3></div>
            <div class="grid gap-3" data-task="logo">
              <label class="ins-label">Pilihan logo
                <select class="{ui.select}" bind:value={config.logoType} on:change={triggerAutoSave}>
                  <option value="dual">{LOGO_CHOICE_LABELS.dual}</option>
                  <option value="mokultur">{LOGO_CHOICE_LABELS.mokultur}</option>
                  <option value="ngobrolin">{LOGO_CHOICE_LABELS.ngobrolin}</option>
                  <option value="custom">Unggah logo sendiri</option>
                  <option value="none">{LOGO_CHOICE_LABELS.none}</option>
                </select>
              </label>
              {#if missingBrand.length}
                <p class="text-muted-foreground text-xs brand-hint" role="note">Brand workspace belum lengkap ({missingBrand.join(" dan ")}), jadi bagian itu tidak tampil. Isi di <a href="/brand">halaman Brand</a> (admin workspace).</p>
              {/if}
              {#if config.logoType === "custom"}
                <div class="upload-box">
                  {#if config.customLogoUrl}
                    <img src={config.customLogoUrl} alt="Logo terpasang" class="h-8 max-w-[120px] object-contain" />
                    <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={() => { config.customLogoUrl = ""; triggerAutoSave(); }}>Hapus</button>
                  {/if}
                  <label class={buttonVariants({ variant: "outline", size: "sm", class: "cursor-pointer" })}>
                    <Icon name="image" size={14} />{isUploadingBranding ? "Mengunggah…" : config.customLogoUrl ? "Ganti logo" : "Pilih file logo"}
                    <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" on:change={(e) => handleBrandingUpload(e, "logo")} class="sr-only" />
                  </label>
                  <span class="text-muted-foreground text-xs">PNG transparan atau WebP.</span>
                </div>
                {#if brandingUploadError}<p class="text-destructive text-xs" role="alert">{brandingUploadError}</p>{/if}
              {/if}
            </div>
            {#if config.logoType !== "none"}
              <div class="grid gap-3" data-task="logo" data-task-adv>
              <label class="ins-label">
                <span class="ins-label-row"><span>Ukuran logo</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round((config.logoScale || 0.8) * 100)}%</span></span>
                <input type="range" min="0.4" max="1.6" step="0.05" bind:value={config.logoScale} on:input={triggerAutoSave} class="{ui.range}" />
              </label>
              <div class="ins-label">
                <span id="reels-logo-position">Posisi logo</span>
                <div class="seg" role="group" aria-labelledby="reels-logo-position">
                  {#each [{ value: "left", label: "Kiri" }, { value: "center", label: "Tengah" }, { value: "right", label: "Kanan" }] as position}
                    <button type="button" aria-pressed={config.logoPosition === position.value} on:click={() => { config.logoPosition = position.value; triggerAutoSave(); }}>{position.label}</button>
                  {/each}
                </div>
              </div>
              </div>
            {/if}
          </section>

          <section class="ins-section" on:focusin={() => selectClassic("footer")}>
            <div class="ins-heading"><h3>Footer</h3></div>
            <div class="grid gap-3" data-task="footer">
              <label class="ins-label">Isi footer
                <select class="{ui.select}" bind:value={config.footerType} on:change={triggerAutoSave}>
                  <option value="official-socials">{FOOTER_CHOICE_LABELS["official-socials"]}</option>
                  <option value="logo-single">{FOOTER_CHOICE_LABELS["logo-single"]}</option>
                  <option value="text">Teks watermark</option>
                  <option value="custom">Unggah gambar sendiri</option>
                  <option value="none">Tanpa footer</option>
                </select>
              </label>
              {#if config.footerType === "text"}
                <label class="ins-label">Teks watermark
                  <input type="text" bind:value={config.watermark} on:input={triggerAutoSave} placeholder={liveBrand.instagram || "@akun"} class="{ui.input}" />
                </label>
              {/if}
              {#if config.footerType === "custom"}
                <div class="upload-box">
                  <label class={buttonVariants({ variant: "outline", size: "sm", class: "cursor-pointer" })}>
                    <Icon name="image" size={14} />{config.customFooterUrl ? "Ganti gambar footer" : "Pilih gambar footer"}
                    <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" on:change={(e) => handleBrandingUpload(e, "footer")} class="sr-only" />
                  </label>
                </div>
              {/if}
            </div>
            {#if config.footerType !== "none"}
              <div class="grid gap-3" data-task="footer" data-task-adv>
              <label class="ins-label">
                <span class="ins-label-row"><span>Ukuran footer</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round((config.watermarkScale || 1.0) * 100)}%</span></span>
                <input type="range" min="0.4" max="1.8" step="0.05" bind:value={config.watermarkScale} on:input={triggerAutoSave} class="{ui.range}" />
              </label>
              </div>
            {/if}
          </section>
        {/if}

        {#if isPopCultureReel(config.layoutStyle)}
          <section class="ins-section">
            <EditorialStyleControls value={config.editorialStyle} showSource={true} showSourceInput={false} source={config.source} on:change={(event) => { config.editorialStyle = event.detail; triggerAutoSave(); }} />
          </section>
        {/if}

        <!-- Music Lyrics shows lyrics as its own timed text; auto subtitles are for every other layout. -->
        {#if currentAsset}
          <ReelAudioControls value={config.audio} contentId={content?.id || ""} {songs} hasVideo={isVideo} onasset={(asset) => (addedAssets = [...addedAssets.filter((a) => a.id !== asset.id), asset])}
            onchange={(audio) => { config = { ...config, audio }; triggerAutoSave(); }} />
        {/if}
        {#if !isMusicLyrics(config.layoutStyle) && !isMusicLayout(config.layoutStyle)}
          <SubtitleControls value={config.subtitles} contentId={content.id} assetId={currentAsset?.id ?? null} {isVideo} bind:lines={subtitleLines}
            time={isPopCultureReel(config.layoutStyle) ? null : $reelsPreviewTime} onSeek={!isPopCultureReel(config.layoutStyle) ? (seconds) => reelsPreviewSeek.set(seconds) : null}
            on:change={e => { config.subtitles = e.detail; triggerAutoSave(); }} on:focusline={e => (pinnedSubtitle = e.detail)} />
        {/if}

        {#if !isReelsCard(config.layoutStyle) && !isHighlight(config.layoutStyle)}
          <details class="ins-details" data-task="ekspor" open>
            <summary>Kualitas ekspor</summary>
            <div>
              <label class="ins-label">Kecepatan encoding
                <select bind:value={config.exportQuality.preset} on:change={triggerAutoSave} class="{ui.select}">
                  <option value="veryfast">Cepat (disarankan)</option>
                  <option value="fast">Agak cepat</option>
                  <option value="medium">Seimbang (± 2,5× lebih lama)</option>
                  <option value="slow">Kualitas lebih tinggi (paling lama)</option>
                </select>
              </label>
              <label class="ins-label">
                <span class="ins-label-row"><span>Detail gambar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{exportDetailLabel(config.exportQuality.crf)}</span></span>
                <input type="range" min="16" max="28" step="1" value={44 - Number(config.exportQuality.crf)} on:input={(e) => { config.exportQuality.crf = 44 - Number(e.currentTarget.value); triggerAutoSave(); }} class="{ui.range}" aria-label="Detail gambar" />
                <span class="text-muted-foreground text-xs">Geser ke kanan untuk detail lebih tajam. File menjadi lebih besar.</span>
              </label>
            </div>
          </details>
        {/if}
      </div>
      </div>
    {/if}
  </svelte:fragment>

  <svelte:fragment slot="preview">
    <!-- The tools float beside the canvas when it leaves room (data-preview-float: from 52 px a side,
         as a column of icons): the frame and its guides at the start, the render state and zoom at the end. -->
    <div class="reels-preview-heading" data-preview-float="52">
      <div class="reels-preview-tools reels-preview-tools--start">
        <!-- The frame right on the preview when the template renders more than one (e.g. Kutipan + Gambar 9:16 · 4:5). -->
        {#if aspectAllowed.length > 1}
          <div class="seg reels-preview-ratio" role="group" aria-label="Rasio video di preview">
            {#each aspectOptions.filter((option) => aspectAllowed.includes(option.value)) as option (option.value)}
              <button type="button" aria-pressed={config.aspectRatio === option.value} title={option.hint} on:click={() => { config.aspectRatio = option.value; triggerAutoSave(); }}>{option.value}</button>
            {/each}
          </div>
        {/if}
        {#if config.aspectRatio === "9:16"}
          <button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "reels-ruler" })} aria-pressed={showSafeZone} aria-label="Ruler caption" title="Tampilkan area aman tombol dan caption (Instagram atau TikTok)" on:click={() => (showSafeZone = !showSafeZone)}>
            <Icon name="safe-zone" size={14} /><span>Ruler caption</span>
          </button>
          {#if showSafeZone}
            <div class="seg reels-preview-zone" role="group" aria-label="Area aman untuk">
              {#each ["instagram", "tiktok"] as const as platform (platform)}
                <button type="button" aria-pressed={$safeZonePlatform === platform} aria-label={SAFE_ZONES[platform].label} title={SAFE_ZONES[platform].estimate ? "Perkiraan: TikTok tidak menerbitkan angka tetap untuk posting biasa" : "Area yang ditutup tombol dan caption Instagram"} on:click={() => chooseSafeZone(platform)}><span class="reels-zone-name">{SAFE_ZONES[platform].label}</span><span class="reels-zone-short" aria-hidden="true">{platform === "instagram" ? "IG" : "TT"}</span></button>
              {/each}
            </div>
          {/if}
        {/if}
      </div>
      <div class="reels-preview-tools">
        {#if renderState === "rendered"}
          <span class="render-chip" data-state="rendered" title={`Render siap · ${renderFormat}`}><Icon name="check-circle" size={14} /><span>Render siap</span></span>
        {:else if renderState === "stale"}
          <span class="render-chip" data-state="stale" title="Desain berubah sejak render terakhir"><Icon name="refresh" size={14} /><span>Perlu render ulang</span></span>
        {:else if renderState === "rendering"}
          <span class="render-chip" data-state="rendering" title="Merender…"><Icon name="loader" size={14} /><span>Merender…</span></span>
        {:else if renderState === "failed"}
          <span class="render-chip" data-state="failed" title="Render gagal"><Icon name="x-circle" size={14} /><span>Render gagal</span></span>
        {:else}
          <span class="reels-preview-dimensions">{dimensionLabel}</span>
        {/if}
        <ZoomControl />
      </div>
    </div>



        {#if isReelsCard(config.layoutStyle)}
          <ReelsCardPreview {config} asset={currentAsset} assets={allAssets} contentId={content?.id || ""} subtitles={subtitleLines} subtitleBlock={subtitleBlock(config.subtitles)} {showSafeZone}
            on:validation={e => cardPreviewIssue = e.detail} on:change={e => { config = e.detail; triggerAutoSave(); }}
            on:subtitles={e => { config.subtitles = e.detail; triggerAutoSave(); }} on:subtitlefocus={e => (pinnedSubtitle = e.detail)} />
        {:else if isMusicLyrics(config.layoutStyle)}
          <MusicLyricsPreview {config} asset={currentAsset} {showSafeZone} on:validation={e => cardPreviewIssue = e.detail} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else if isMusicLayout(config.layoutStyle)}
          <MusicLayoutPreview {config} asset={currentAsset} {showSafeZone} on:validation={e => cardPreviewIssue = e.detail} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else if isHighlight(config.layoutStyle)}
          <HighlightPreview {config} asset={currentAsset} {showSafeZone} on:validation={e => cardPreviewIssue = e.detail} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else if isCleanReel(config.layoutStyle)}
          <CleanReelPreview {config} asset={currentAsset} {showSafeZone} onvalidation={(issue) => (cardPreviewIssue = issue)} onchange={(patch) => { config = { ...config, ...patch }; triggerAutoSave(); }} />
        {:else if layersReel}
          <LayersReelPreview {config} asset={currentAsset} assets={allAssets} {showSafeZone} onvalidation={(issue) => (cardPreviewIssue = issue)} onchange={(patch) => { config = { ...config, ...patch }; triggerAutoSave(); }} ondocchange={setLayersReelDoc} />
        {:else if isReelsDesign(config.layoutStyle)}
          <ReelsDesignPreview {config} asset={currentAsset} secondary={secondaryAsset} {showSafeZone} on:validation={e => cardPreviewIssue = e.detail} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else}
        <!-- Interactive Canvas Container (Simulating 1080x1920 or 1080x1350) -->
        <ScaledPreview
          ratio={config.aspectRatio === '9:16' ? '9 / 16' : config.aspectRatio === '4:5' ? '4 / 5' : '1 / 1'}
          baseWidth={360}
          fitPanel={true}
          class="canva-preview-canvas preview-host {config.layoutStyle === 'classic-white' ? 'preview-host--light' : 'preview-host--dark'}"
        >
        <!-- 1. Background Layer (Blurred Mirror or Dark Canvas) -->
        {#if isPopCultureReel(config.layoutStyle)}
          <EditorialPreview input={{
            design: config.layoutStyle,
            headline: config.headline, category: config.category, summary: config.showSubtitle ? config.subtitle : "", source: config.source,
            imageUrl: currentAsset && !isVideo ? `/api/storage/${currentAsset.storageKey}` : undefined,
            // The design's own document plays the video: a media fragment shows it from the cut.
            videoUrl: currentAsset && isVideo ? `/api/storage/${currentAsset.storageKey}${keptRange ? `#t=${keptRange.start},${keptRange.end}` : ""}` : undefined,
            secondaryImageUrl: sourceAssets.find(a => a.id === config.secondaryImage) ? `/api/storage/${sourceAssets.find(a => a.id === config.secondaryImage).storageKey}` : undefined,
            cropX: config.cropX, cropY: config.cropY, secondaryCropX: config.secondaryCropX, secondaryCropY: config.secondaryCropY,
            style: { ...config, ...(config.editorialStyle || {}) },
          }} tasks />
        {:else if currentAsset}
          {#if config.mediaFit === "blur-backdrop" && config.layoutStyle !== "classic-white"}
            <div class="absolute inset-0 overflow-hidden pointer-events-none">
              {#if isVideo}
                <!-- The preview of the source video; its words are the design's subtitles, not a track. -->
                <!-- svelte-ignore a11y_media_has_caption -->
                <video
                  src={playableVideoSrc(currentAsset)}
                  class="w-full h-full object-cover scale-125 opacity-70"
                  style="filter: blur({config.blurIntensity * 0.4}px);"
                  muted
                  playsinline
                  loop
                  autoplay
                ></video>
              {:else}
                <img
                  src="/api/storage/{currentAsset.storageKey}"
                  alt="bg"
                  class="w-full h-full object-cover scale-125 opacity-70"
                  style="filter: blur({config.blurIntensity * 0.4}px);"
                />
              {/if}
              <div class="absolute inset-0 bg-black/30"></div>
            </div>
          {:else if config.mediaFit === "cover" && config.layoutStyle !== "classic-white"}
            <div class="absolute inset-0 overflow-hidden pointer-events-none">
              {#if isVideo}
                <!-- The preview of the source video; its words are the design's subtitles, not a track. -->
                <!-- svelte-ignore a11y_media_has_caption -->
                <video
                  bind:this={videoEl}
                  src={playableVideoSrc(currentAsset)}
                  class="w-full h-full object-cover"
                  playsinline
                  controls={false}
                  loop
                  on:loadedmetadata={() => { classicDuration = videoEl?.duration || 0; classicTime = 0; }}
                  use:frameClock={onClassicTime} on:timeupdate={onClassicTime}
                  on:seeked={() => classicTime = videoEl?.currentTime || 0}
                  on:play={() => (isPlaying = true)}
                  on:pause={() => (isPlaying = false)}
                ></video>
              {:else}
                <img
                  src="/api/storage/{currentAsset.storageKey}"
                  alt="bg"
                  class="w-full h-full object-cover"
                />
              {/if}
            </div>
          {:else}
            <!-- Solid Canvas Background -->
            <div class="absolute inset-0 {config.layoutStyle === 'classic-white' ? 'bg-white' : 'bg-[#0D0F14]'}"></div>
          {/if}

          <!-- 2. Foreground Media Layer (Positioned and Scaled) -->
          {#if config.layoutStyle === "classic-white"}
            <!-- Same frame as the renderer's ffmpeg overlay and SVG mask (classicWhiteMediaBox), at a third. -->
            <div
              class="absolute flex items-center justify-center overflow-hidden bg-black"
              data-classic-media style="left: {cwMedia.left / 3}px; top: {cwMedia.top / 3}px; width: {cwMedia.width / 3}px; height: {cwMedia.height / 3}px; border-radius: {44 / 3}px;"
            >
              {#if isVideo}
                <!-- The preview of the source video; its words are the design's subtitles, not a track. -->
                <!-- svelte-ignore a11y_media_has_caption -->
                <video
                  bind:this={videoEl}
                  src={playableVideoSrc(currentAsset)}
                  class="w-full h-full object-cover"
                  playsinline
                  controls={false}
                  loop
                  on:loadedmetadata={() => { classicDuration = videoEl?.duration || 0; classicTime = 0; }}
                  use:frameClock={onClassicTime} on:timeupdate={onClassicTime}
                  on:seeked={() => classicTime = videoEl?.currentTime || 0}
                  on:play={() => (isPlaying = true)}
                  on:pause={() => (isPlaying = false)}
                ></video>
              {:else}
                <img
                  src="/api/storage/{currentAsset.storageKey}"
                  alt="media"
                  class="w-full h-full object-cover"
                />
              {/if}
              <!-- The renderer's 3 px, 12% black stroke drawn over the clip (not a border around it). -->
              <div aria-hidden="true" class="absolute inset-0 pointer-events-none" style="border-radius: inherit; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.12);"></div>
              <!-- Play state; the edit layer above takes the click (play/pause) and the drag. -->
              {#if isVideo}
                <div aria-hidden="true" data-cw-play class="absolute inset-0 flex items-center justify-center bg-black/20 pointer-events-none">
                  <div class="w-10 h-10 rounded-full bg-black/60 backdrop-blur text-white flex items-center justify-center">
                    <Icon name={isPlaying ? "pause" : "play"} size={16} />
                  </div>
                </div>
              {/if}
            </div>
          {:else if config.mediaFit !== "cover"}
            {@const splitPreviewMediaWidth = config.layoutStyle === "split"
              ? Math.min(350, Math.round(Math.min((Number(currentAsset.width) || 1080) * Number(config.mediaScale || 1), 1080) / 3))
              : 0}
            <div
              class="absolute inset-0 flex items-center justify-center pointer-events-auto"
              style="transform: translateY({config.mediaOffsetY * 0.33}px);"
            >
              {#if isVideo}
                <!-- The preview of the source video; its words are the design's subtitles, not a track. -->
                <!-- svelte-ignore a11y_media_has_caption -->
                <video
                  bind:this={videoEl}
                  src={playableVideoSrc(currentAsset)}
                  class="max-w-full max-h-full object-contain rounded-lg shadow-2xl transition-transform"
                  style={config.layoutStyle === "split" ? `width: ${splitPreviewMediaWidth}px; transform: none;` : `transform: scale(${config.mediaScale});`}
                  playsinline
                  controls={false}
                  loop
                  on:loadedmetadata={() => { classicDuration = videoEl?.duration || 0; classicTime = 0; }}
                  use:frameClock={onClassicTime} on:timeupdate={onClassicTime}
                  on:seeked={() => classicTime = videoEl?.currentTime || 0}
                  on:play={() => (isPlaying = true)}
                  on:pause={() => (isPlaying = false)}
                ></video>
              {:else}
                <img
                  src="/api/storage/{currentAsset.storageKey}"
                  alt="media"
                  class="max-w-full max-h-full object-contain rounded-lg shadow-2xl transition-transform"
                  style={config.layoutStyle === "split" ? `width: ${splitPreviewMediaWidth}px; transform: none;` : `transform: scale(${config.mediaScale});`}
                />
              {/if}
            </div>
          {/if}
        {:else}
          <!-- Empty media: keep the template visible and mark only the media slot. -->
          {#if config.layoutStyle === "classic-white"}
            <div class="absolute inset-0 bg-white"></div>
            <div class="absolute flex flex-col items-center justify-center gap-1 border border-dashed border-neutral-400 bg-neutral-100 text-neutral-500 text-center" data-classic-media style="left: {cwMedia.left / 3}px; top: {cwMedia.top / 3}px; width: {cwMedia.width / 3}px; height: {cwMedia.height / 3}px; border-radius: {44 / 3}px;">
              <Icon name="film" size={20} />
              <span class="text-[9px] font-semibold">Belum ada media</span>
            </div>
          {:else}
            <div class="absolute inset-0 bg-[#0D0F14] flex flex-col items-center justify-center text-slate-500 p-6 text-center">
              <div class="mb-3 text-slate-500">
                <Icon name="film" size={36} />
              </div>
              <span class="text-xs">Belum ada media. Tambahkan di Gambar / Video.</span>
            </div>
          {/if}
        {/if}

        <!-- 3. Dynamic News Overlay Layer -->
        {#if isPopCultureReel(config.layoutStyle)}
          <!-- Shared preview includes the editorial overlay. -->
        {:else if config.layoutStyle === "classic-white"}
          <!-- Mirrors generateNewsOverlayHtml (apps/video-renderer/src/news-overlay.ts) at a third.
               Text uses the renderer's metrics: Inter without optical sizing, badges in Nunito Sans.
               cw = config plus the values of an element being dragged or resized. -->
          {@const logoH = Math.round(48 * (cw.logoScale || 0.8)) / 3}
          {@const bScale = Number(cw.badgeScale) || 1.0}
          {@const textTop = classicWhiteCopyTop(cw) / 3}
          {@const wmH = Math.round(28 * (cw.watermarkScale || 1)) / 3}
          {@const sourceType = classicWhiteSourceType(cw)}

          {@const cwLogos = brandLogos(editorBrandAssets, cw.logoType, cw.customLogoUrl)}

          <!-- Top Logo: the brand's logos for logoType (brandLogos, as the renderer) -->
          {#if cwLogos.length}
            <div style="top: {70 / 3}px; left: 0; width: 360px; {cwShift('logo', cw)}" data-cw-part="logo" class="absolute z-20 flex items-center {cw.logoPosition === 'left' ? 'justify-start' : cw.logoPosition === 'right' ? 'justify-end' : 'justify-center'} pointer-events-none">
              <div class="flex items-center" style="gap: {16 / 3}px;">
                {#each cwLogos as logo}<img src={logo.src} alt={logo.alt} class="object-contain" style="height: {logoH}px;" />{/each}
              </div>
            </div>
          {/if}

          <!-- Below Video Section: Category Badges + Inter Headline + Source (Rapat & Rapi) -->
          <div
            class="absolute z-20 flex flex-col items-center text-center gap-1 pointer-events-none"
            data-classic-copy style="top: {textTop}px; left: {50 / 3}px; width: {980 / 3}px; font-family: Inter, sans-serif; font-optical-sizing: none;"
          >
            <!-- Category Pills in #F1FF32 (Pill Standar, Bersih Tanpa Shadow / Bukan Italic) -->
            <div class="flex items-center justify-center flex-wrap" data-cw-part="badge" style="gap: {8 / 3}px; {cwShift('badge', cw)}">
              {#each (config.showCategory === false ? "" : cw.category || "BERITA").split(/[,/]/) as cat}
                {#if cat.trim()}
                  <span
                    class="rounded-full font-bold inline-block"
                    style="font-family: 'Nunito Sans', sans-serif; background-color: {cw.categoryBg || '#F1FF32'}; color: {cw.categoryColor || '#000000'}; font-size: {Math.round(26 * bScale) / 3}px; line-height: 1.2; padding: {Math.max(3, Math.round(7 * bScale)) / 3}px {Math.max(12, Math.round(24 * bScale)) / 3}px;"
                  >
                    {cat.trim()}
                  </span>
                {/if}
              {/each}
            </div>

            <!-- Inter Headline: Besar Proporsional dengan Line-height Rapat -->
            <div class="w-full text-center">
              <h1
                class="font-['Inter'] text-center tracking-tight"
                data-cw-part="headline"
                style="margin: 0; color: {cw.headlineColor || '#000000'}; font-size: {(cw.headlineSize || 64) / 3}px; line-height: {cw.headlineLineHeight || 1.14}; letter-spacing: {(cw.headlineLetterSpacing !== undefined ? Number(cw.headlineLetterSpacing) : -0.8) / 3}px; font-weight: 400; overflow-wrap: anywhere; {cwShift('headline', cw)}"
              >
                {@html renderHeadlineHtml(cw.headline, cw.headlineColor)}
              </h1>
            </div>

            <!-- The summary moves with the headline. -->
            {#if cw.showSubtitle && cw.subtitle}
              <p class="text-[8px] font-medium max-w-[320px] text-center" style="line-height: 1.35; color: {cw.subtitleColor || '#475569'}; {cwShift('headline', cw)}">
                {cw.subtitle}
              </p>
            {/if}

            <!-- Source / Legal line (Based on AI Copyright); empty renders as the brand's Instagram handle, like the video. -->
            <div class="font-['Inter'] font-extrabold uppercase text-center" data-cw-part="source" style="font-size: {sourceType.fontSize / 3}px; line-height: normal; color: #111827; letter-spacing: {sourceType.letterSpacing / 3}px; max-width: {940 / 3}px; margin-top: {2 / 3}px; overflow-wrap: anywhere; {cwShift('source', cw)}">
              {cw.source || liveBrand.instagram}
            </div>
          </div>

          <!-- Bottom Footer: the brand's social footer image (or its handles), main logo, upload or text -->
          {#if cw.footerType !== "none"}
            <!-- 50 px above the bottom of the canvas (1920 px, or 1350 px in the 4:5 frame; the full box, not the bordered frame). -->
            <div class="absolute z-20 flex items-end justify-center pointer-events-none text-center" data-cw-part="footer" style="left: 0; top: 0; width: 360px; height: {cwFrame.height / 3}px; padding-bottom: {50 / 3}px; {cwShift('footer', cw)}">
              {#if cw.footerType === "official-socials"}
                {#if editorBrandAssets.socialFooter}
                  <img src={editorBrandAssets.socialFooter} alt={brandHandleLine(liveBrand)} class="object-contain" style="height: {wmH}px;" />
                {:else}
                  {@html brandSocialFooterHtml(liveBrand, { fontSize: `${(wmH * 0.75).toFixed(2)}px`, color: "#000000" })}
                {/if}
              {:else if cw.footerType === "logo-single"}
                {#if editorBrandAssets.primaryLogo}<img src={editorBrandAssets.primaryLogo} alt={liveBrand.primaryLogoName || liveBrand.name} class="object-contain" style="height: {wmH}px;" />{/if}
              {:else if cw.footerType === "custom" && cw.customFooterUrl}
                <img src={cw.customFooterUrl} alt="Custom Footer" class="object-contain" style="height: {wmH}px;" />
              {:else if cw.footerType === "text"}
                <span class="font-mono font-black uppercase" style="font-size: {Math.round(20 * (cw.watermarkScale || 1)) / 3}px; letter-spacing: {2 / 3}px; color: #64748B;">{cw.watermark || liveBrand.watermark || liveBrand.instagram}</span>
              {/if}
            </div>
          {/if}

          <ClassicWhiteEditLayer config={config} frameHeight={cwFrame.height} bind:live={cwLive} on:change={e => { config = e.detail; triggerAutoSave(); }} on:activate={togglePlayVideo} />

        {:else if config.layoutStyle === "breaking-bottom"}
          {@const logoH = Math.round(16 * (config.logoScale || 0.8))}
          {@const bScale = config.badgeScale || 1.0}

          {@const darkLogos = brandLogos(editorBrandAssets, config.logoType, config.customLogoUrl)}
          {@const markText = config.watermark || liveBrand.watermark}

          <!-- Top Right Logo or Watermark -->
          {#if darkLogos.length}
            <div class="absolute top-4 right-4 z-20 flex items-center justify-end pointer-events-none transition-all">
              <div class="flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2 py-1 rounded border border-white/10">
                {#each darkLogos as logo}<img src={logo.src} alt={logo.alt} class="object-contain" style="height: {logoH}px;" />{/each}
              </div>
            </div>
          {:else if markText}
            <div class="absolute top-4 right-4 z-20 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-black text-white tracking-widest border border-white/10">
              {markText}
            </div>
          {/if}

          <!-- Bottom Breaking News Bar -->
          <div class="absolute bottom-4 left-3 right-3 z-20 flex flex-col">
            <div class="self-start flex items-center gap-1 flex-wrap z-10 -mb-[1px]">
              {#each (config.showCategory === false ? "" : config.category || "BERITA").split(/[,/]/) as cat}
                {#if cat.trim()}
                  <span
                    class="rounded-t-lg font-black uppercase tracking-wider inline-block leading-none transition-all"
                    style="background-color: {config.categoryBg || '#F1FF32'}; color: {config.categoryColor || '#000000'}; font-size: {Math.max(7, Math.round(9 * bScale))}px; padding: {Math.max(3, Math.round(4 * bScale))}px {Math.max(6, Math.round(10 * bScale))}px;"
                  >
                    {cat.trim()}
                  </span>
                {/if}
              {/each}
            </div>
            <div class="bg-[#0B0D11]/95 backdrop-blur-md p-3.5 rounded-tr-xl border border-white/10 shadow-2xl">
              <h1
                class="font-['Inter'] font-black uppercase line-clamp-3"
                style="color: {config.headlineColor || '#FFFFFF'}; font-size: {Math.max(12, Math.round((config.headlineSize || 52) * 0.33))}px; line-height: {config.headlineLineHeight || 1.18}; letter-spacing: {(config.headlineLetterSpacing !== undefined ? Number(config.headlineLetterSpacing) : -0.8) * 0.33}px;"
              >
                {@html renderHeadlineHtml(config.headline, config.headlineColor)}
              </h1>
              {#if config.showSubtitle && config.subtitle}
                <p class="text-[10px] mt-1.5 leading-snug line-clamp-2" style="color: {config.subtitleColor || '#CBD5E1'};">
                  {config.subtitle}
                </p>
              {/if}
            </div>
            <div class="bg-[#1E293B] px-3 py-1.5 rounded-b-xl flex items-center justify-between text-[9px] font-mono text-slate-300">
              <span class="truncate">{config.source}</span>
              <span class="text-red-400 font-bold flex items-center gap-1.5 font-mono">
                <span class="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
                <span>{config.taglineCopy || "LIVE UPDATE"}</span>
              </span>
            </div>
          </div>

        {:else if config.layoutStyle === "split"}
          {@const logoH = Math.round(16 * (config.logoScale || 0.8))}
          {@const splitLogos = brandLogos(editorBrandAssets, config.logoType, config.customLogoUrl)}
          {@const bScale = config.badgeScale || 1.0}

          <!-- Split View Top Bar -->
          <div class="absolute top-5 left-[13px] right-[13px] z-20 flex items-center justify-between pointer-events-none">
            <div class="flex items-center gap-1 flex-wrap">
              {#each (config.showCategory === false ? "" : config.category || "BERITA").split(/[,/]/) as cat}
                {#if cat.trim()}
                  <span
                    class="rounded-full font-black uppercase tracking-wider inline-block leading-none transition-all"
                    style="background-color: {config.categoryBg || '#F1FF32'}; color: {config.categoryColor || '#000000'}; font-size: {Math.max(6.5, Math.round(8.5 * bScale))}px; padding: {Math.max(2, Math.round(3 * bScale))}px {Math.max(5, Math.round(8 * bScale))}px;"
                  >
                    {cat.trim()}
                  </span>
                {/if}
              {/each}
            </div>

            <!-- Logo or Watermark -->
            {#if splitLogos.length}
              <div class="flex items-center gap-1.5">
                {#each splitLogos as logo}<img src={logo.src} alt={logo.alt} class="object-contain" style="height: {logoH}px;" />{/each}
              </div>
            {:else if config.watermark || liveBrand.watermark}
              <span class="text-[10px] font-black tracking-widest text-slate-400">{config.watermark || liveBrand.watermark}</span>
            {/if}
          </div>

          <div
            class="absolute left-[13px] right-[13px] z-20 backdrop-blur-md p-3 rounded-lg border border-white/10 shadow-2xl space-y-2 transition-all"
            style={`background-color: ${/^#[0-9a-f]{6}$/i.test(config.cardBg || "") ? config.cardBg : "#0F172A"}F2; bottom: ${((config.footerType !== 'none' && config.footerType !== 'text' ? 115 : 80) - Number(config.cardOffsetY || 0)) / 3}px;`}
          >
            <h1
              class="font-['Inter'] font-black uppercase"
              style="color: {config.headlineColor || '#FFFFFF'}; font-size: {Math.max(12, Math.round((config.headlineSize || 48) * 0.33))}px; line-height: {config.headlineLineHeight || 1.18}; letter-spacing: {(config.headlineLetterSpacing !== undefined ? Number(config.headlineLetterSpacing) : -0.8) * 0.33}px;"
            >
              {@html renderHeadlineHtml(config.headline, config.headlineColor)}
            </h1>
            {#if config.showSubtitle && config.subtitle}
              <p class="text-[10px] leading-relaxed line-clamp-3" style="color: {config.subtitleColor || '#94A3B8'};">
                {config.subtitle}
              </p>
            {/if}
            <div class="flex items-center justify-between pt-2 border-t border-white/10 text-[9px] text-slate-400 font-mono">
              <span class="truncate">{config.source}</span>
              <span class="font-bold text-slate-300">{config.taglineCopy || brandLabel(liveBrand, "PERSPEKTIF")}</span>
            </div>
          </div>

          <!-- Optional Bottom Footer Branding for Split -->
          {#if config.footerType !== "none" && config.footerType !== "text"}
            {@const wmH = Math.round(9.5 * (config.watermarkScale || 1.0))}
            <div class="absolute bottom-2 inset-x-0 z-20 flex items-center justify-center pointer-events-none text-center">
              {#if config.footerType === "official-socials"}
                {#if editorBrandAssets.socialFooter}
                  <img src={editorBrandAssets.socialFooter} alt={brandHandleLine(liveBrand)} class="object-contain invert opacity-90" style="height: {wmH}px;" />
                {:else}
                  {@html brandSocialFooterHtml(liveBrand, { fontSize: `${(wmH * 0.75).toFixed(2)}px`, color: "#FFFFFF" })}
                {/if}
              {:else if config.footerType === "logo-single"}
                {#if editorBrandAssets.primaryLogo}<img src={editorBrandAssets.primaryLogo} alt="Logo" class="object-contain" style="height: {wmH}px;" />{/if}
              {:else if config.footerType === "custom" && config.customFooterUrl}
                <img src={config.customFooterUrl} alt="Footer" class="object-contain" style="height: {wmH}px;" />
              {/if}
            </div>
          {/if}

        {:else if config.layoutStyle === "cinematic"}
          {@const logoH = Math.round(16 * (config.logoScale || 0.8))}
          {@const bScale = config.badgeScale || 1.0}
          {@const wmH = Math.round(9.5 * (config.watermarkScale || 1.0))}

          {@const cineLogos = brandLogos(editorBrandAssets, config.logoType, config.customLogoUrl)}

          <!-- Cinematic Logo or Watermark -->
          {#if cineLogos.length}
            <div class="absolute top-4 right-4 z-20 pointer-events-none">
              <div class="flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2 py-1 rounded border border-white/10">
                {#each cineLogos as logo}<img src={logo.src} alt={logo.alt} class="object-contain" style="height: {logoH}px;" />{/each}
              </div>
            </div>
          {:else if config.watermark || liveBrand.watermark}
            <div class="absolute top-4 right-4 z-20 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-black text-white tracking-widest">
              {config.watermark || liveBrand.watermark}
            </div>
          {/if}

          <div class="absolute bottom-0 inset-x-0 h-48 bg-gradient-to-t from-black via-black/70 to-transparent pointer-events-none z-10"></div>
          <div
            class="absolute left-4 right-4 z-20 space-y-1.5 transition-all"
            style="bottom: {config.footerType !== 'none' ? '36px' : '16px'};"
          >
            <div class="flex items-center gap-1 flex-wrap">
              {#each (config.showCategory === false ? "" : config.category || "BERITA").split(/[,/]/) as cat}
                {#if cat.trim()}
                  <span
                    class="rounded-full font-black uppercase tracking-wider shadow-lg inline-block leading-none transition-all"
                    style="background-color: {config.categoryBg || '#F1FF32'}; color: {config.categoryColor || '#000000'}; font-size: {Math.max(6.5, Math.round(8.5 * bScale))}px; padding: {Math.max(2, Math.round(3 * bScale))}px {Math.max(5, Math.round(8 * bScale))}px;"
                  >
                    {cat.trim()}
                  </span>
                {/if}
              {/each}
            </div>
            <h1
              class="font-['Inter'] font-black uppercase drop-shadow-md"
              style="color: {config.headlineColor || '#FFFFFF'}; font-size: {Math.max(12, Math.round((config.headlineSize || 56) * 0.33))}px; line-height: {config.headlineLineHeight || 1.15}; letter-spacing: {(config.headlineLetterSpacing !== undefined ? Number(config.headlineLetterSpacing) : -0.8) * 0.33}px;"
            >
              {@html renderHeadlineHtml(config.headline, config.headlineColor)}
            </h1>
            {#if config.showSubtitle && config.subtitle}
              <p class="text-[10px] leading-snug drop-shadow line-clamp-2" style="color: {config.subtitleColor || '#E2E8F0'};">
                {config.subtitle}
              </p>
            {/if}
            <div class="text-[9px] font-mono drop-shadow pt-1 truncate" style="color: #94A3B8;">
              {config.source}
            </div>
          </div>

          <!-- Bottom Footer Branding for Cinematic -->
          {#if config.footerType !== "none"}
            <div class="absolute bottom-2 inset-x-0 z-20 flex items-center justify-center pointer-events-none text-center">
              {#if config.footerType === "official-socials"}
                {#if editorBrandAssets.socialFooter}
                  <img src={editorBrandAssets.socialFooter} alt={brandHandleLine(liveBrand)} class="object-contain invert opacity-90" style="height: {wmH}px;" />
                {:else}
                  {@html brandSocialFooterHtml(liveBrand, { fontSize: `${(wmH * 0.75).toFixed(2)}px`, color: "#FFFFFF" })}
                {/if}
              {:else if config.footerType === "logo-single"}
                {#if editorBrandAssets.primaryLogo}<img src={editorBrandAssets.primaryLogo} alt="Logo" class="object-contain" style="height: {wmH}px;" />{/if}
              {:else if config.footerType === "custom" && config.customFooterUrl}
                <img src={config.customFooterUrl} alt="Footer" class="object-contain" style="height: {wmH}px;" />
              {:else if config.footerType === "text"}
                <span class="font-mono font-black text-slate-400 tracking-widest text-[8px] uppercase">{config.watermark || liveBrand.watermark || liveBrand.instagram}</span>
              {/if}
            </div>
          {/if}

        {:else}
          {@const logoH = Math.round(16 * (config.logoScale || 0.8))}
          {@const bScale = config.badgeScale || 1.0}
          {@const wmH = Math.round(9.5 * (config.watermarkScale || 1.0))}
          {@const topLogos = brandLogos(editorBrandAssets, config.logoType, config.customLogoUrl)}

          <!-- Top Section -->
          <div class="absolute top-4 left-3 right-3 z-20 space-y-2 pointer-events-none">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-1 flex-wrap">
                {#each (config.showCategory === false ? "" : config.category || "BERITA").split(/[,/]/) as cat}
                  {#if cat.trim()}
                    <span
                      class="rounded-full font-black uppercase tracking-wider shadow-md inline-block leading-none transition-all"
                      style="background-color: {config.categoryBg || '#F1FF32'}; color: {config.categoryColor || '#000000'}; font-size: {Math.max(6.5, Math.round(8.5 * bScale))}px; padding: {Math.max(2, Math.round(3 * bScale))}px {Math.max(5, Math.round(8 * bScale))}px;"
                    >
                      {cat.trim()}
                    </span>
                  {/if}
                {/each}
              </div>

              <!-- Logo or Watermark -->
              {#if topLogos.length}
                <div class="flex items-center gap-1.5">
                  {#each topLogos as logo}<img src={logo.src} alt={logo.alt} class="object-contain" style="height: {logoH}px;" />{/each}
                </div>
              {:else if config.watermark || liveBrand.watermark}
                <span class="text-[10px] font-black tracking-widest text-slate-300 drop-shadow">{config.watermark || liveBrand.watermark}</span>
              {/if}
            </div>

            <div class="rounded-lg {config.headlineBg && config.headlineBg !== 'transparent' ? 'p-2 bg-black/80' : ''}">
              <h1
                class="font-['Inter'] font-black uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]"
                style="color: {config.headlineColor || '#FFFFFF'}; font-size: {Math.max(12, Math.round((config.headlineSize || 54) * 0.33))}px; line-height: {config.headlineLineHeight || 1.15}; letter-spacing: {(config.headlineLetterSpacing !== undefined ? Number(config.headlineLetterSpacing) : -0.8) * 0.33}px;"
              >
                {@html renderHeadlineHtml(config.headline, config.headlineColor)}
              </h1>
            </div>
          </div>

          <!-- Bottom Section -->
          <div
            class="absolute left-3 right-3 z-20 bg-[#0B0D11]/90 backdrop-blur-md p-3 rounded-xl border border-white/10 shadow-2xl space-y-1.5"
            style="bottom: {config.footerType !== 'none' && config.footerType !== 'text' ? '38px' : '16px'};"
          >
            {#if config.showSubtitle && config.subtitle}
              <p class="text-[10px] leading-snug line-clamp-2" style="color: {config.subtitleColor || '#E2E8F0'};">
                {config.subtitle}
              </p>
            {/if}
            <div class="flex items-center justify-between text-[9px] font-mono text-slate-400 {config.showSubtitle && config.subtitle ? 'pt-1.5 border-t border-white/10' : ''}">
              <span class="truncate">{config.source}</span>
              <span class="font-bold text-slate-200">{config.taglineCopy || liveBrand.tagline}</span>
            </div>
          </div>

          <!-- Optional Bottom Footer Branding -->
          {#if config.footerType !== "none" && config.footerType !== "text"}
            <div class="absolute bottom-2 inset-x-0 z-20 flex items-center justify-center pointer-events-none text-center">
              {#if config.footerType === "official-socials"}
                {#if editorBrandAssets.socialFooter}
                  <img src={editorBrandAssets.socialFooter} alt={brandHandleLine(liveBrand)} class="object-contain invert opacity-90" style="height: {wmH}px;" />
                {:else}
                  {@html brandSocialFooterHtml(liveBrand, { fontSize: `${(wmH * 0.75).toFixed(2)}px`, color: "#FFFFFF" })}
                {/if}
              {:else if config.footerType === "logo-single"}
                {#if editorBrandAssets.primaryLogo}<img src={editorBrandAssets.primaryLogo} alt="Logo" class="object-contain" style="height: {wmH}px;" />{/if}
              {:else if config.footerType === "custom" && config.customFooterUrl}
                <img src={config.customFooterUrl} alt="Footer" class="object-contain" style="height: {wmH}px;" />
              {/if}
            </div>
          {/if}
        {/if}

        <!-- 4. Instagram Reels safe zone ("Ruler caption") -->
        {#if showSafeZone && config.aspectRatio === "9:16"}<SafeZoneOverlay />{/if}
      </ScaledPreview>
      <!-- Pop culture reels draw their video inside the design's own document: nothing to play from here. -->
      {#if isVideo && currentAsset && !isPopCultureReel(config.layoutStyle)}
        <PlaybackBar class="classic-scrubber" playing={isPlaying} time={classicRange ? reelClock(classicTime, classicRange) : classicTime} duration={classicRange?.duration || classicDuration || 1} seekDisabled={!classicDuration}
          pending={classicDuration > 0 ? "" : "Memuat video…"} onToggle={togglePlayVideo} onSeek={(at) => seekClassic(classicRange ? sourceClock(at, classicRange) : at)}>
          <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" aria-label="Awal video" title="Kembali ke awal video" on:click={() => seekClassic(classicRange ? sourceClock(0, classicRange) : 0)}><Icon name="refresh" size={14} /></button>
        </PlaybackBar>
        {#if classicRange}
          <!-- The timeline: the Video row with the kept part and the audio wave; its ends drag the cut. -->
          <ReelsTimeline clips={[]} sourceDuration={classicDuration} cut={config} range={classicRange} peaks={classicPeaks} peaksStep={classicPeaksStep} time={classicTime} selected={null} playing={isPlaying}
            on:seek={(e) => seekClassic(e.detail)} on:trim={(e) => { config = { ...config, ...e.detail }; triggerAutoSave(); }} />
        {/if}
      {/if}
      {#if cwSelected && cwSelSpec}
        <SelectionBar label={cwSelSpec.label} value={displaySize(cwSelSpec, cwSelValue)} atMin={cwSelValue <= cwSelSpec.min} atMax={cwSelValue >= cwSelSpec.max}
          onStep={stepClassic} onDone={() => classicWhiteSelection.set(null)} />
      {/if}
      {/if}
      {#if isVideo && !isMusicLyrics(config.layoutStyle) && !isMusicLayout(config.layoutStyle)}<SubtitleOverlay block={subtitleBlock(config.subtitles)} lines={subtitleLines} video={videoEl} pinned={pinnedSubtitle} />{/if}
  </svelte:fragment>
</StudioShell>

<JoinVideosDialog bind:open={joinOpen} contentId={content?.id || ""} videos={sourceVideos} mainId={currentAsset?.id ?? null}
  onasset={(asset) => (addedAssets = [...addedAssets.filter((a) => a.id !== asset.id), asset])} onjoined={useJoinedVideo} />
<ImagePicker
  bind:open={insetPickerOpen}
  title="Foto inset"
  images={pickerImages(sourceAssets.filter((a) => a.type === "image"))}
  selectedId={config.secondaryImage || ""}
  onPick={(assetId) => { config.secondaryImage = assetId; triggerAutoSave(); }}
  onUpload={uploadInset}
  search={content?.id ? { find: (query) => findWebImages(content.id, { query: query || undefined, title: String(config.headline || ""), subtitle: String(config.source || "") }), use: useWebInset } : null}
  library={content?.id ? { use: useLibraryInset } : null}
  onRemove={() => { config.secondaryImage = ""; triggerAutoSave(); }}
  removeLabel="Tanpa inset"
  crop={config.secondaryImage ? { x: Number(config.secondaryCropX ?? 50), y: Number(config.secondaryCropY ?? 50) } : null}
  onCrop={(value) => { config.secondaryCropX = value.x; config.secondaryCropY = value.y; triggerAutoSave(); }}
  cropAspect={1}
/>

<style>
  .reels-preview-heading { display: flex; min-width: 0; align-items: center; justify-content: space-between; gap: .5rem; container-type: inline-size; }
  .reels-preview-heading :global(.render-chip) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .reels-preview-dimensions { color: color-mix(in oklab, var(--muted-foreground) 80%, var(--foreground)); font-size: .75rem; font-variant-numeric: tabular-nums; font-weight: 650; white-space: nowrap; }
  /* The tools go to a second line when they do not fit (a phone with the ruler's guide choice open). */
  .reels-preview-tools { display: flex; flex: 0 1 auto; flex-wrap: wrap; min-width: 0; align-items: center; justify-content: flex-end; gap: .5rem; }
  .reels-preview-tools--start { justify-content: flex-start; }
  .reels-zone-short { display: none; }
  /* Beside the canvas with little room: one column of icons a side. The state chip keeps its icon
     and colour, the ruler its icon, the guide choice two letters; every name stays in the title. */
  :global([data-tools-float="narrow"]) .reels-preview-tools { flex-direction: column; flex-wrap: nowrap; align-items: flex-end; gap: .375rem; }
  :global([data-tools-float="narrow"]) .reels-preview-tools--start { align-items: flex-start; }
  :global([data-tools-float="narrow"]) .reels-preview-tools :global(.seg) { grid-auto-flow: row; }
  :global([data-tools-float="narrow"]) .reels-preview-tools :global(.seg button + button) { border-top: 1px solid var(--border); border-left: 0; }
  :global([data-tools-float="narrow"]) .reels-preview-tools :global(.seg button) { padding-inline: .3rem; }
  :global([data-tools-float="narrow"]) .reels-preview-dimensions,
  :global([data-tools-float="narrow"]) .reels-zone-name,
  :global([data-tools-float="narrow"]) .reels-ruler span,
  :global([data-tools-float="narrow"]) .reels-preview-tools :global(.render-chip > span) { display: none; }
  :global([data-tools-float="narrow"]) .reels-zone-short { display: inline; }
  :global([data-tools-float="narrow"]) .reels-preview-tools :global(.render-chip) { width: 2rem; min-height: 2rem; justify-content: center; padding: 0; overflow: visible; }
  @media (max-width: 767px) { :global([data-tools-float="narrow"]) .reels-preview-tools :global(.render-chip) { width: 2.75rem; min-height: 2.75rem; } }
  .title-styles { display: flex; flex-wrap: wrap; align-items: center; gap: .375rem; }
  .title-style { display: inline-flex; align-items: center; }
  .title-style-form { display: flex; gap: .375rem; margin-top: .5rem; }
  .title-style-form input { min-width: 0; flex: 1; }
  .reels-preview-zone button { min-height: calc(2rem - 2px); padding: 0 .55rem; font-size: .75rem; }
  /* As tall as the sm buttons beside it (2rem with the 1px border), so the preview keeps its size. */
  .reels-preview-ratio button { min-height: calc(2rem - 2px); padding: 0 .55rem; font-size: .75rem; font-variant-numeric: tabular-nums; }
  /* Phones: the preview's own controls are thumb-sized. */
  @media (max-width: 767px) {
    .reels-preview-ratio button, .reels-preview-zone button { min-width: 2.75rem; min-height: calc(2.75rem - 2px); }
    .reels-preview-tools :global(.reels-ruler) { min-width: 2.75rem; height: 2.75rem; }
    /* The ratio buttons already say the frame: without "1080 × 1920" the tools fit one row and the canvas gets the height. */
    .reels-preview-dimensions { display: none; }
  }
  /* A narrow preview column keeps the header on one row: the ruler shows its icon only, the size is left out. */
  @container (max-width: 389px) { .reels-ruler span, .reels-preview-dimensions { display: none; } }
  .preset-mini { position: relative; display: block; width: 1.5rem; height: 2.5rem; overflow: hidden; border-radius: .125rem; background: #404040; }
  .preset-mini__badge { position: absolute; top: .25rem; right: .375rem; left: .375rem; height: .25rem; background: #F1FF32; }
  .preset-mini__card { position: absolute; right: .125rem; bottom: .375rem; left: .125rem; height: .75rem; border-radius: .25rem; background: #fff; }
  .preset-mini--highlight { display: flex; flex-direction: column; align-items: center; gap: .125rem; padding-top: .4rem; background: #fff; box-shadow: inset 0 0 0 1px var(--border); }
  .preset-mini__line { width: 1.125rem; height: .2rem; background: #F1FF32; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .25); }
  .preset-mini__line--short { width: .75rem; }
  .preset-mini__video { width: 100%; height: .85rem; margin-top: .125rem; background: #404040; }
  .asset-choices { display: grid; grid-template-columns: minmax(0, 1fr); gap: .5rem; }
  @media (min-width: 576px) { .asset-choices { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .preset-icon { display: inline-grid; width: 2.5rem; height: 2.5rem; flex-shrink: 0; place-items: center; border-radius: .6rem; background: var(--muted); color: var(--foreground); }
  .badge-preview { max-width: 9rem; overflow: hidden; padding: .2rem .6rem; border-radius: 999px; font-size: .75rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
  .upload-box { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem; padding: .75rem; border: 1px dashed color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); border-radius: .75rem; }
  /* Phones: one row of playback buttons and the scrubber; the time readout needs a wider screen. */
  @media (max-width: 767px) {
    .reels-ruler span { display: none; }
    :global(.canva-preview-panel .playback-bar__time) { display: none; }
  }

  @font-face {
    font-family: Inter;
    src: url('/fonts/InterVariable.woff2') format('woff2');
    font-weight: 100 900;
    font-display: swap;
  }
</style>
