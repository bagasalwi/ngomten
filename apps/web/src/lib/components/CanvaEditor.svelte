<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { workspaceHeight } from "$lib/workspace-height";
  import { REELS_CARD_DEFAULTS, isReelsCard, validateReelsCard, resolveReelsCard } from "@mokusocial/template-engine";
  import ReelsCardControls from "./ReelsCardControls.svelte";
  import ReelsCardPreview from "./ReelsCardPreview.svelte";
  import { MUSIC_LYRICS_DEFAULTS, isMusicLyrics, validateMusicLyrics, resolveMusicLyrics } from "@mokusocial/template-engine";
  import MusicLyricsPanel from "./MusicLyricsPanel.svelte";
  import MusicLyricsControls from "./MusicLyricsControls.svelte";
  import MusicLyricsPreview from "./MusicLyricsPreview.svelte";
  import { HIGHLIGHT_DEFAULTS, isHighlight, validateHighlight, resolveHighlight } from "@mokusocial/template-engine";
  import HighlightPanel from "./HighlightPanel.svelte";
  import HighlightControls from "./HighlightControls.svelte";
  import HighlightPreview from "./HighlightPreview.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { CLASSIC_WHITE_VARIANTS, POP_CULTURE_REELS, getBuiltInTemplateDefaults, isPopCultureReel, templateIdForSlug } from "@mokusocial/template-engine";
  import EditorialPreview from "./EditorialPreview.svelte";
  import ScaledPreview from "./ScaledPreview.svelte";
  import EditorialStyleControls from "./EditorialStyleControls.svelte";
  import { capitalizeWords } from "$lib/text";
  import StudioShell from "./StudioShell.svelte";
  import MoreMenu from "./MoreMenu.svelte";
  import BrandKitApply from "./BrandKitApply.svelte";
  import { applyBrandKit, revertBrandKit, type BrandKitRecord } from "@mokusocial/template-engine";
  import type { OutputRenderState } from "$lib/workflow";
  import { previewMuted } from "$lib/preview-sound";
  import { isRenderedRole } from "$lib/asset-roles";
  import CoverPicker from "./CoverPicker.svelte";
  import SubtitleControls from "./SubtitleControls.svelte";
  import SubtitleOverlay from "./SubtitleOverlay.svelte";
  import { subtitleBlock } from "$lib/subtitles";

  const sourceLabelByType: Record<string, string> = {
    x: "X / Twitter", youtube: "YouTube", tiktok: "TikTok", facebook: "Facebook", upload: "Upload",
  };

  export let templates: any[] = [];
  export let content: any;
  export let output: any;
  export let assets: any[] = [];
  export let captions: any[] = [];
  export let caption: any = null;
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

  // Presets
  const presets = [
    { ...REELS_CARD_DEFAULTS, id: "mokultur-reels-card", name: "Mokultur Reels Card", icon: "film", desc: "Video penuh, logo atas, kartu tampil 5 detik pertama.", variantId: "classic" },
    { ...MUSIC_LYRICS_DEFAULTS, id: "mokultur-music-lyrics", name: "Mokultur Music", icon: "music", desc: "Klip musik dengan lirik tersinkron otomatis, romaji, terjemahan, dan kredit lagu.", variantId: "classic" },
    { ...HIGHLIGHT_DEFAULTS, id: "mokultur-highlight", name: "Mokultur Highlight", icon: "film", desc: "Kanvas putih, logo + partner, judul berkotak per baris, video 16:9 dengan label artis/lagu.", variantId: "classic" },
    {
      id: "mokultur-white",
      templateId: "tmpl_mokultur_white_reels",
      name: CLASSIC_WHITE_VARIANTS.find((variant) => variant.id === "classic")?.name || "Mokultur Classic White",
      icon: "film",
      desc: "Template resmi Mokultur: Dual logo atas, 16:9 reels tengah, badge #F1FF32, judul Inter bold.",
      category: "Know Your Culture, Anime",
      categoryBg: "#F1FF32",
      categoryColor: "#000000",
      headlineBg: "transparent",
      headlineColor: "#000000",
      headlineSize: 64,
      headlineLineHeight: 1.14,
      headlineLetterSpacing: -3,
      subtitleColor: "#475569",
      layoutStyle: "mokultur-white",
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
      category: "BERITA KULTUR",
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
      taglineCopy: "MOKULTUR NEWS",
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
      taglineCopy: "MOKULTUR PERSPEKTIF",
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
      taglineCopy: "MOKULTUR",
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

  const initialDefaults = getBuiltInTemplateDefaults(output?.templateId || output?.config?.layoutStyle || "mokultur-white");

  // Editor State
  let config: Record<string, any> = {
    aspectRatio: output?.config?.aspectRatio || "9:16",
    layoutStyle: output?.config?.layoutStyle || "mokultur-white",
    category: output?.config?.category || "Know Your Culture, Anime",
    categoryBg: output?.config?.categoryBg || (output?.config?.layoutStyle === "mokultur-white" ? "#F1FF32" : "#F1FF32"),
    categoryColor: output?.config?.categoryColor || "#000000",
    headline:
      output?.config?.headline &&
      !output?.config?.headline.includes("he said the word") &&
      !output?.config?.headline.includes("🗣") &&
      output?.config?.headline !== "JUDUL BERITA UTAMA"
        ? output.config.headline
        : (caption?.structuredContent?.headline ||
           captions?.[0]?.structuredContent?.headline ||
           output?.config?.headline ||
           output?.name ||
           content?.title ||
           "JUDUL BERITA UTAMA"),
    headlineBg: output?.config?.headlineBg || "transparent",
    headlineColor: output?.config?.headlineColor || (output?.config?.layoutStyle === "mokultur-white" ? "#000000" : "#FFFFFF"),
    headlineSize: output?.config?.headlineSize ?? initialDefaults.headlineSize ?? 48,
    headlineLineHeight: output?.config?.headlineLineHeight !== undefined ? Number(output?.config?.headlineLineHeight) : Number(initialDefaults.headlineLineHeight ?? 1.15),
    headlineLetterSpacing: output?.config?.headlineLetterSpacing !== undefined ? Number(output?.config?.headlineLetterSpacing) : Number(initialDefaults.headlineLetterSpacing ?? -0.8),
    subtitle: output?.config?.subtitle || content?.context || content?.sourceText || "",
    subtitleColor: output?.config?.subtitleColor || (output?.config?.layoutStyle === "mokultur-white" ? "#475569" : "#E2E8F0"),
    source:
      output?.config?.source && !output?.config?.source.includes("Sumber: @")
        ? output.config.source
        : (caption?.structuredContent?.copyright?.[0] ||
           captions?.[0]?.structuredContent?.copyright?.[0] ||
           output?.config?.source ||
           `Sumber: ${sourceLabelByType[content?.sourceType] || "Materi pengguna"}`),
    watermark: output?.config?.watermark || "@mokultur",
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
    exportQuality: output?.config?.exportQuality || { crf: 20, preset: "medium" },
    subtitles: output?.config?.subtitles || { enabled: false, style: {}, offsetSeconds: 0 },

    // Universal Logo, Copy & Footer State
    logoType: output?.config?.logoType || (output?.config?.layoutStyle === "mokultur-white" ? "dual" : "mokultur"),
    customLogoUrl: output?.config?.customLogoUrl || "",
    logoPosition: output?.config?.logoPosition || (output?.config?.layoutStyle === "mokultur-white" ? "center" : "right"),
    taglineCopy: output?.config?.taglineCopy !== undefined ? output?.config?.taglineCopy : (output?.config?.layoutStyle === "breaking-bottom" ? "● LIVE UPDATE" : output?.config?.layoutStyle === "split" ? "MOKULTUR PERSPEKTIF" : output?.config?.layoutStyle === "headline-top" ? "MOKULTUR NEWS" : ""),
    showSubtitle: isPopCultureReel(String(output?.config?.layoutStyle || initialDefaults.layoutStyle || "")) ? true : (output?.config?.showSubtitle !== undefined ? output?.config?.showSubtitle : (output?.config?.layoutStyle !== "mokultur-white")),
    footerType: output?.config?.footerType || (output?.config?.layoutStyle === "mokultur-white" ? "official-socials" : "text"),
    customFooterUrl: output?.config?.customFooterUrl || "",
    variantId: "classic",
    secondaryImage: output?.config?.secondaryImage || "",
    cropX: output?.config?.cropX ?? 50,
    cropY: output?.config?.cropY ?? 50,
    secondaryCropX: output?.config?.secondaryCropX ?? 50,
    secondaryCropY: output?.config?.secondaryCropY ?? 50,
  };

  if (output?.config?.cover) config.cover = output.config.cover;
  if (isReelsCard(output?.templateId) || isReelsCard(output?.config?.layoutStyle)) {
    config = { ...config, ...resolveReelsCard({ ...initialDefaults, ...output?.config }) };
  }
  if (isMusicLyrics(output?.templateId) || isMusicLyrics(output?.config?.layoutStyle)) {
    config = { ...config, ...resolveMusicLyrics({ ...initialDefaults, ...output?.config }) };
  }
  if (isHighlight(output?.templateId) || isHighlight(output?.config?.layoutStyle)) {
    // Generic fallbacks above (footer "text", logo "mokultur"…) do not apply to this layout.
    config = { ...config, ...resolveHighlight({ ...initialDefaults, ...output?.config }) };
  }
  let cardPreviewIssue = "";
  // Auto subtitles: resolved lines (edited copy or transcript) and the row being edited.
  let subtitleLines: any[] = [];
  let pinnedSubtitle: any = null;
  let saveError = "";
  let activeTemplateId = output?.templateId || templateIdForSlug(config.layoutStyle) || "tmpl_mokultur_white_reels";

  // Video frames (role "frame") are cover candidates, not media for the reel itself.
  $: sourceAssets = (assets || []).filter((a) => !isRenderedRole(a.role) && a.role !== "frame");
  $: coverImageAssets = (assets || []).filter((a) => a.type === "image" && !isRenderedRole(a.role));
  $: previewBadge = (config.category || "KULTUR").split(/[,/]/).map((value: string) => value.trim()).find(Boolean) || "KULTUR";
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
  $: dimensionLabel = config.aspectRatio === "9:16" ? "1080 × 1920" : config.aspectRatio === "4:5" ? "1080 × 1350" : "1080 × 1080";
  $: renderFormat = `${renderedVideoAsset?.mimeType === "video/webm" ? "WebM" : "MP4"} ${renderedVideoAsset?.width && renderedVideoAsset?.height ? `${renderedVideoAsset.width} × ${renderedVideoAsset.height}` : dimensionLabel}`;
  function isActivePreset(p: any) {
    return config.layoutStyle === p.layoutStyle && (p.variantId ? config.variantId === p.variantId : !config.variantId || config.variantId === "classic");
  }
  $: activePresetName = presets.find((p) => isActivePreset(p))?.name || presets.find((p) => p.layoutStyle === config.layoutStyle)?.name || "Template";
  function exportDetailLabel(crf: number) {
    if (crf <= 18) return "Sangat tajam";
    if (crf <= 21) return "Tajam";
    if (crf <= 24) return "Seimbang";
    return "Ringan";
  }
  let studioElement: HTMLElement | undefined;
  /** Desktop inspector shows Teks and Media & Gaya side by side. */
  let split = false;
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
  $: if (videoEl) videoEl.muted = $previewMuted;
  let classicTime = 0;
  let classicDuration = 0;
  let headlineInputEl: HTMLTextAreaElement | null = null;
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
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", type);
      const res = await fetch("/api/branding/upload", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || "Gagal mengunggah file gambar");
      }
      const data = await res.json();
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
    const clr = color || (config.layoutStyle === "mokultur-white" ? "#000000" : "#FFFFFF");
    return escaped.replace(/\*\*([^*]+)\*\*/g, `<strong class="font-bold" style="color: ${clr}; font-family: 'Inter', sans-serif; font-weight: 700;">$1</strong>`);
  }

  function toggleBoldSelection() {
    if (!headlineInputEl) return;
    const start = headlineInputEl.selectionStart || 0;
    const end = headlineInputEl.selectionEnd || 0;
    const val = config.headline || "";
    if (start !== end) {
      const selected = val.slice(start, end);
      config.headline = val.slice(0, start) + `**${selected}**` + val.slice(end);
    } else {
      config.headline = val + " **teks tebal**";
    }
    triggerAutoSave();
  }

  function applyPreset(preset: typeof presets[0]) {
    activeTemplateId = (preset as any).templateId || templateIdForSlug((preset as any).layoutStyle) || activeTemplateId;
    if (isReelsCard(preset.layoutStyle)) {
      const stored = templates.find(t => t.id === activeTemplateId)?.defaultConfig || {};
      config = { ...config, ...REELS_CARD_DEFAULTS, ...stored,
        headline: config.headline, category: config.category, subtitle: config.subtitle, source: config.source,
        mediaAssetId: config.mediaAssetId, watermark: config.watermark,
      };
      triggerAutoSave();
      return;
    }
    if (isMusicLyrics(preset.layoutStyle)) {
      const stored = templates.find(t => t.id === activeTemplateId)?.defaultConfig || {};
      // Song, credit and lyrics stay with this output when switching back and forth.
      const keep = Object.fromEntries(["songTitle", "songArtist", "songAlbum", "creditLine", "lyrics", "lyricsOffsetSeconds", "badge"].filter(key => config[key] !== undefined).map(key => [key, config[key]]));
      config = { ...config, ...MUSIC_LYRICS_DEFAULTS, ...stored, ...keep, mediaAssetId: config.mediaAssetId, variantId: "classic" };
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
    if (preset.layoutStyle === "mokultur-white" && aiCopyright && (!config.source || config.source.includes("Sumber:") || config.source.startsWith("@"))) {
      config.source = aiCopyright;
    }
    if (aiHeadline && (!config.headline || config.headline === "JUDUL BERITA UTAMA" || config.headline.includes("he said the word") || config.headline.includes("🗣"))) {
      config.headline = aiHeadline;
    }
    triggerAutoSave();
  }

  onMount(() => {
    let changed = false;
    if (
      config.layoutStyle === "mokultur-white" &&
      aiCopyright &&
      (!config.source || config.source.includes("Sumber:") || config.source.startsWith("@") || config.source === "MOKULTUR")
    ) {
      config.source = aiCopyright;
      changed = true;
    }
    if (
      aiHeadline &&
      (!config.headline ||
       config.headline === "JUDUL BERITA UTAMA" ||
       config.headline === content?.title ||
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

  async function togglePlayVideo() {
    if (!videoEl) return;
    if (videoEl.paused) {
      try { await videoEl.play(); isPlaying = true; }
      catch { playbackError = "File video tidak ditemukan atau tidak bisa diputar. Periksa media di tab Sumber."; }
    } else {
      videoEl.pause();
      isPlaying = false;
    }
  }

  let saveTimeout: any = null;
  function triggerAutoSave() {
    clearTimeout(saveTimeout);
    if (isReelsCard(config.layoutStyle)) {
      saveError = validateReelsCard(config) || "";
      if (saveError) return;
    }
    if (isMusicLyrics(config.layoutStyle)) {
      saveError = validateMusicLyrics(config) || "";
      if (saveError) return;
    }
    if (isHighlight(config.layoutStyle)) {
      saveError = validateHighlight(config) || "";
      if (saveError) return;
    }
    saveTimeout = setTimeout(async () => {
      isSaving = true;
      try {
        await onSave(config, activeTemplateId);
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

  /** Saves pending edits, then renders. Exported so the mobile dock can call it. */
  export async function renderSavedOutput() {
    if (isReelsCard(config.layoutStyle)) {
      const issue = validateReelsCard(config) || cardPreviewIssue;
      if (issue) { saveError = issue; return; }
      clearTimeout(saveTimeout);
      try { await onSave(config, activeTemplateId); saveError = ""; }
      catch (error) { saveError = error instanceof Error ? error.message : "Simpan gagal."; return; }
    }
    if (isMusicLyrics(config.layoutStyle)) {
      const issue = validateMusicLyrics(config, { forRender: true }) || cardPreviewIssue;
      if (issue) { saveError = issue; return; }
      clearTimeout(saveTimeout);
      try { await onSave(config, activeTemplateId); saveError = ""; }
      catch (error) { saveError = error instanceof Error ? error.message : "Simpan gagal."; return; }
    }
    if (isHighlight(config.layoutStyle)) {
      const issue = validateHighlight(config) || cardPreviewIssue;
      if (issue) { saveError = issue; return; }
      clearTimeout(saveTimeout);
      try { await onSave(config, activeTemplateId); saveError = ""; }
      catch (error) { saveError = error instanceof Error ? error.message : "Simpan gagal."; return; }
    }
    await onRender();
  }

  async function saveAsDefault() {
    if (!onSaveDefault || !activeTemplateId) return;
    if (!window.confirm("Simpan desain saat ini sebagai default template untuk output baru?")) return;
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

  // Pre-defined color palette
  const colorPalette = [
    { name: "Mokultur Neon Lime", hex: "#F1FF32" },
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

<StudioShell
  label="Studio reels"
  tabs={inspectorTabs}
  bind:activeTab={activeToolTab}
  bind:split
  templateTab="presets"
  editTab="content"
  stageWidth="narrow"
  bind:element={studioElement}
  previewClass="canva-preview-panel"
>
  <svelte:fragment slot="template">
    <button type="button" class="studio-template-button" on:click={() => (activeToolTab = "presets")} aria-label={`Template: ${activePresetName}. Buka pilihan template`}>
      <Icon name="templates" size={16} />
      <span>{activePresetName}</span>
      <Icon name="chevron-down" size={14} />
    </button>
  </svelte:fragment>

  <svelte:fragment slot="format">
    <div class="seg" role="group" aria-label="Rasio video">
      {#each aspectOptions as option}
        <button
          type="button"
          aria-pressed={config.aspectRatio === option.value}
          disabled={option.value !== "9:16" && (isReelsCard(config.layoutStyle) || isMusicLyrics(config.layoutStyle) || isHighlight(config.layoutStyle))}
          title={option.hint}
          on:click={() => { config.aspectRatio = option.value; triggerAutoSave(); }}
        >{option.value}</button>
      {/each}
    </div>
  </svelte:fragment>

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
    <MoreMenu label="Opsi studio reels">
        {#if fullscreenAvailable}
          <button type="button" role="menuitem" on:click={toggleFullscreen}><Icon name="maximize" size={16} />{isFullscreen ? "Keluar layar penuh" : "Layar penuh"}</button>
        {/if}
        {#if content?.sourceUrl && isVideo}
          <button type="button" role="menuitem" on:click={checkBetterSource}><Icon name="search" size={16} />Cek kualitas sumber</button>
        {/if}
        <button type="button" role="menuitem" on:click={() => brandKitPicker.show()}><Icon name="palette" size={16} />Terapkan brand kit…</button>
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
        <button type="button" class="btn btn-sm btn-outline-secondary" aria-label="Tutup pesan" on:click={() => (playbackError = "")}><Icon name="close" size={14} /></button>
      </div>
    {/if}
    {#if defaultSaveSuccess}<p role="status" class="studio-notice" data-tone="success">Default template tersimpan untuk output baru.</p>{/if}
    {#if defaultSaveError}<p role="alert" class="studio-notice" data-tone="error">{defaultSaveError}</p>{/if}
    {#if upgradeMessage}<p role="status" class="studio-notice">{upgradeMessage}</p>{/if}
    <BrandKitApply bind:this={brandKitPicker} apply={applyBrandKitToVideo} />
    {#if renderMessage}<p role="status" class="studio-notice studio-render-message" aria-live="polite">{renderMessage}</p>{/if}
    {#if pendingRender}
      <div class="studio-notice" data-tone="error" aria-live="polite">
        <span>Hasil render belum tersimpan ke Mokusocial. Unduh file ini agar tidak hilang.</span>
        <button type="button" class="btn btn-sm btn-outline-secondary" on:click={() => onDownloadPendingRender?.()} disabled={isRendering || !onDownloadPendingRender}><Icon name="download" size={14} />Unduh ke perangkat</button>
      </div>
    {/if}
  </svelte:fragment>

  <svelte:fragment slot="inspector">
    {#if activeToolTab === "presets"}
      <div class="ins-stack">
        <div class="ins-section">
          <div class="ins-heading"><h3>Template reels</h3><span class="form-hint">{presets.length} pilihan</span></div>
          <p class="form-hint">Mengganti template mempertahankan judul, kategori, sumber, dan media.</p>
          <div class="d-grid gap-2">
            {#each presets as p}
              <button type="button" class="choice" aria-pressed={isActivePreset(p)} on:click={() => applyPreset(p)}>
                <span class="preset-icon" aria-hidden="true">
                  {#if isReelsCard(p.id)}
                    <span class="preset-mini"><span class="preset-mini__badge"></span><span class="preset-mini__card"></span></span>
                  {:else if isHighlight(p.id)}
                    <span class="preset-mini preset-mini--highlight"><span class="preset-mini__line"></span><span class="preset-mini__line preset-mini__line--short"></span><span class="preset-mini__video"></span></span>
                  {:else}<Icon name={p.icon} size={20} />{/if}
                </span>
                <span class="min-w-0 flex-fill"><strong>{p.name}</strong><small>{p.desc}</small></span>
                {#if isActivePreset(p)}<Icon name="check-circle" size={18} />{/if}
              </button>
            {/each}
          </div>
        </div>
      </div>

    {:else}
      <div class="inspector-panels" class:ins-split={split}>
      <div class="ins-stack" class:ins-split__col={split} hidden={!split && activeToolTab !== "content"}>
        {#if split}<h3 class="ins-split__title">Teks</h3>{/if}
        {#if isMusicLyrics(config.layoutStyle)}
          <MusicLyricsPanel value={config} outputId={output?.id} save={() => { clearTimeout(saveTimeout); return onSave(config, activeTemplateId); }} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else if isHighlight(config.layoutStyle)}
          <HighlightPanel value={config} outputId={output?.id} {aiHeadline} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else}
        <section class="ins-section" aria-labelledby="reels-headline-heading">
          <div class="ins-heading">
            <h3 id="reels-headline-heading">Judul</h3>
            <span class="d-flex gap-2">
              <button type="button" class="btn btn-sm btn-outline-secondary title-case-button" title="Besarkan huruf awal setiap kata" on:click={() => { const next = capitalizeWords(config.headline || ""); if (next !== config.headline) { config.headline = next; triggerAutoSave(); } }}>Aa Kapital</button>
              <button type="button" class="btn btn-sm btn-outline-secondary" on:click={toggleBoldSelection} title="Tebalkan kata yang dipilih dengan **kata**"><strong>B</strong> Tebalkan</button>
            </span>
          </div>
          <textarea
            bind:this={headlineInputEl}
            rows="3"
            aria-labelledby="reels-headline-heading"
            bind:value={config.headline}
            on:input={triggerAutoSave}
            placeholder="Contoh: Momen puncak TYBW: **Ichigo & Aizen**"
            class="form-control fw-semibold"
          ></textarea>
          <p class="form-hint">Pilih kata lalu tekan Tebalkan, atau tulis **kata**.</p>
          {#if aiHeadline && aiHeadline !== config.headline}
            <button type="button" class="btn btn-outline-secondary w-100 justify-content-between text-start ins-suggestion" on:click={() => { config.headline = aiHeadline; triggerAutoSave(); }}>
              <span>Saran AI: {aiHeadline}</span><strong>Pakai</strong>
            </button>
          {/if}
          <label class="ins-label">
            <span class="ins-label-row"><span>Ukuran judul</span><span class="badge bg-secondary-lt tabular-nums">{config.headlineSize}px</span></span>
            <input type="range" min="36" max="90" step="2" bind:value={config.headlineSize} on:input={triggerAutoSave} class="form-range" />
          </label>
          <div class="ins-label">
            <span id="reels-headline-color">Warna judul</span>
            <div class="seg" role="group" aria-labelledby="reels-headline-color">
              {#each headlineColors as color}
                <button type="button" aria-pressed={config.headlineColor === color.hex} on:click={() => { config.headlineColor = color.hex; triggerAutoSave(); }}>
                  <span class="color-dot" style:background={color.hex}></span>{color.name}
                </button>
              {/each}
            </div>
          </div>
          <details class="ins-details">
            <summary>Lanjutan</summary>
            <div>
              <label class="ins-label">
                <span class="ins-label-row"><span>Jarak baris</span><span class="badge bg-secondary-lt tabular-nums">{Number(config.headlineLineHeight || 1.14).toFixed(2)}</span></span>
                <input type="range" min="0.85" max="1.60" step="0.02" bind:value={config.headlineLineHeight} on:input={triggerAutoSave} class="form-range" />
              </label>
              <label class="ins-label">
                <span class="ins-label-row"><span>Jarak huruf</span><span class="badge bg-secondary-lt tabular-nums">{Number(config.headlineLetterSpacing !== undefined ? config.headlineLetterSpacing : -0.8).toFixed(1)}px</span></span>
                <input type="range" min="-3.0" max="4.0" step="0.1" bind:value={config.headlineLetterSpacing} on:input={triggerAutoSave} class="form-range" />
              </label>
            </div>
          </details>
        </section>

        <section class="ins-section">
          <div class="ins-heading">
            <h3>Kategori</h3>
            <span class="badge-preview" style="background-color: {config.categoryBg || '#F1FF32'}; color: {config.categoryColor || '#000000'};">{previewBadge}</span>
          </div>
          <input type="text" aria-label="Kategori" bind:value={config.category} on:input={triggerAutoSave} placeholder="Contoh: Know Your Culture, Anime" class="form-control fw-semibold" />
          <p class="form-hint">Pisahkan dengan koma. Setiap kategori tampil sebagai badge sendiri. Warna badge ada di Media &amp; Gaya.</p>
        </section>

        <section class="ins-section">
          <label class="ins-check"><input type="checkbox" bind:checked={config.showSubtitle} on:change={triggerAutoSave} />Tampilkan rangkuman</label>
          {#if config.showSubtitle}
            <textarea rows="3" aria-label="Rangkuman" bind:value={config.subtitle} on:input={triggerAutoSave} placeholder="Rangkuman narasi atau kutipan penting…" class="form-control"></textarea>
          {/if}
        </section>

        <section class="ins-section">
          <div class="ins-heading"><h3>Sumber &amp; tagline</h3></div>
          <label class="ins-label">Sumber / hak cipta
            <input type="text" bind:value={config.source} on:input={triggerAutoSave} placeholder="Contoh: © Tite Kubo / Shueisha / Pierrot" class="form-control" />
          </label>
          {#if aiCopyright && aiCopyright !== config.source}
            <button type="button" class="btn btn-outline-secondary w-100 justify-content-between text-start ins-suggestion" on:click={() => { config.source = aiCopyright; triggerAutoSave(); }}>
              <span>Saran AI: {aiCopyright}</span><strong>Pakai</strong>
            </button>
          {/if}
          <label class="ins-label">Tagline redaksi
            <input type="text" bind:value={config.taglineCopy} on:input={triggerAutoSave} placeholder="Contoh: MOKULTUR NEWS" class="form-control" />
            <span class="form-hint">Teks kecil pada bar berita, bila template memakainya.</span>
          </label>
        </section>
        {/if}
      </div>


      <div class="ins-stack reels-media-panel" class:ins-split__col={split} hidden={!split && activeToolTab !== "media"}>
        {#if split}<h3 class="ins-split__title">Media &amp; Gaya</h3>{/if}
        {#if isReelsCard(config.layoutStyle)}
          <ReelsCardControls value={config} section="timing" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <section class="ins-section">
            <div class="ins-heading">
              <h3>Bingkai video</h3>
              <button type="button" class="btn btn-sm btn-outline-secondary" title="Kembalikan ukuran dan posisi video" disabled={config.mediaScale === 1 && !config.mediaOffsetX && !config.mediaOffsetY} on:click={() => { config.mediaScale = 1; config.mediaOffsetX = 0; config.mediaOffsetY = 0; triggerAutoSave(); }}><Icon name="refresh" size={13} />Reset</button>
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
                <span class="ins-label-row"><span>Kekuatan blur latar</span><span class="badge bg-secondary-lt tabular-nums">{config.blurIntensity}px</span></span>
                <input type="range" min="0" max="40" step="1" value={config.blurIntensity} on:input={(e) => { config.blurIntensity = e.currentTarget.valueAsNumber; triggerAutoSave(); }} class="form-range" />
              </label>
            {/if}
            <label class="ins-label">
              <span class="ins-label-row"><span>Ukuran video</span><span class="badge bg-secondary-lt tabular-nums">{Math.round((config.mediaScale ?? 1) * 100)}%</span></span>
              <input type="range" min="0.35" max="2" step="0.05" value={config.mediaScale ?? 1} on:input={(e) => { config.mediaScale = e.currentTarget.valueAsNumber; triggerAutoSave(); }} class="form-range" />
            </label>
            <label class="ins-label">
              <span class="ins-label-row"><span>Posisi horizontal</span><span class="badge bg-secondary-lt tabular-nums">{config.mediaOffsetX > 0 ? `+${config.mediaOffsetX}` : config.mediaOffsetX || 0}px</span></span>
              <input type="range" min="-540" max="540" step="5" value={config.mediaOffsetX || 0} on:input={(e) => { config.mediaOffsetX = e.currentTarget.valueAsNumber; triggerAutoSave(); }} class="form-range" />
            </label>
            <label class="ins-label">
              <span class="ins-label-row"><span>Posisi vertikal</span><span class="badge bg-secondary-lt tabular-nums">{config.mediaOffsetY > 0 ? `+${config.mediaOffsetY}` : config.mediaOffsetY || 0}px</span></span>
              <input type="range" min="-960" max="960" step="5" value={config.mediaOffsetY || 0} on:input={(e) => { config.mediaOffsetY = e.currentTarget.valueAsNumber; triggerAutoSave(); }} class="form-range" />
            </label>
            <p class="form-hint">Atau geser video, kartu, dan logo langsung di preview.</p>
          </section>
          <ReelsCardControls value={config} section="media" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <ReelsCardControls value={config} section="style" on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {/if}
        {#if isMusicLyrics(config.layoutStyle)}
          <MusicLyricsControls value={config} section="media" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <MusicLyricsControls value={config} section="style" on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {/if}
        {#if isHighlight(config.layoutStyle)}
          <HighlightControls value={config} section="media" on:change={e => { config = e.detail; triggerAutoSave(); }} />
          <HighlightControls value={config} section="style" on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {/if}

        <section class="ins-section reels-media">
          <div class="ins-heading"><h3>Media sumber</h3><span class="form-hint">{sourceAssets.length} file</span></div>
          {#if sourceAssets.length === 0}
            <p class="form-hint">Belum ada media. Tambahkan link atau unggah file di tab Sumber.</p>
          {:else}
            <div class="asset-choices">
              {#each sourceAssets as a}
                <button type="button" class="choice" aria-pressed={currentAsset?.id === a.id} on:click={() => { config.mediaAssetId = a.id; triggerAutoSave(); }}>
                  <Icon name={a.type === 'video' ? 'film' : 'image'} size={18} />
                  <span class="min-w-0 flex-fill"><strong>{a.originalFilename || a.id}</strong><small>{a.type === 'video' ? 'Video' : 'Gambar'}{a.width ? ` · ${a.width}×${a.height}` : ''}{a.duration ? ` · ${Math.round(a.duration)} dtk` : ''}</small></span>
                </button>
              {/each}
            </div>
          {/if}
          {#if isPopCultureReel(config.layoutStyle)}
            <label class="ins-label">Foto inset (opsional)
              <select bind:value={config.secondaryImage} on:change={triggerAutoSave} class="form-select">
                <option value="">Tanpa inset</option>
                {#each sourceAssets.filter(a => a.type === 'image') as asset}<option value={asset.id}>{asset.originalFilename || asset.id}</option>{/each}
              </select>
            </label>
            {#each ['cropX', 'cropY', ...(config.secondaryImage ? ['secondaryCropX', 'secondaryCropY'] : [])] as key}
              <label class="ins-label">
                <span class="ins-label-row"><span>{key.startsWith('secondary') ? 'Inset' : 'Media utama'}: posisi {key.endsWith('X') ? 'horizontal' : 'vertikal'}</span><span class="badge bg-secondary-lt tabular-nums">{(config as any)[key]}%</span></span>
                <input type="range" min="0" max="100" value={(config as any)[key]} on:input={(e) => { (config as any)[key] = Number(e.currentTarget.value); triggerAutoSave(); }} class="form-range" />
              </label>
            {/each}
          {/if}
        </section>

        <CoverPicker value={config.cover} videoSrc={isVideo && currentAsset ? `/api/storage/${currentAsset.storageKey}` : ""} duration={currentAsset?.duration || 0} contentId={content?.id || ""}
          imageAssets={coverImageAssets} renderedCover={renderedCoverAsset}
          on:change={(event) => { config.cover = event.detail; triggerAutoSave(); }} />

        {#if !isReelsCard(config.layoutStyle) && !isPopCultureReel(config.layoutStyle) && !isMusicLyrics(config.layoutStyle) && !isHighlight(config.layoutStyle)}
          <section class="ins-section">
            <div class="ins-heading">
              <h3>Bingkai video</h3>
              <button type="button" class="btn btn-sm btn-outline-secondary" title="Kembalikan ukuran dan posisi video" on:click={() => { config.mediaScale = Number(initialDefaults.mediaScale ?? 1); config.mediaOffsetY = Number(initialDefaults.mediaOffsetY ?? 0); triggerAutoSave(); }}><Icon name="refresh" size={13} />Reset</button>
            </div>
            <!-- Classic White always renders on a white canvas, so it has no backdrop choice. -->
            {#if config.layoutStyle !== "mokultur-white"}
              <div class="ins-label">
                <span id="reels-media-fit">Latar</span>
                <div class="seg" role="group" aria-labelledby="reels-media-fit">
                  {#each mediaFitOptions as option}
                    <button type="button" aria-pressed={config.mediaFit === option.value} title={option.hint} on:click={() => { config.mediaFit = option.value; triggerAutoSave(); }}>{option.label}</button>
                  {/each}
                </div>
              </div>
            {/if}
            {#if config.mediaFit === "cover" && config.layoutStyle !== "mokultur-white"}
              <p class="form-hint">Mode Penuh memenuhi seluruh layar. Pilih Blur atau Polos untuk mengatur ukuran dan posisi video.</p>
            {:else}
            <label class="ins-label">
              <span class="ins-label-row"><span>Posisi vertikal</span><span class="badge bg-secondary-lt tabular-nums">{config.mediaOffsetY > 0 ? `+${config.mediaOffsetY}` : config.mediaOffsetY}px</span></span>
              <input type="range" min="-250" max="250" step="5" bind:value={config.mediaOffsetY} on:input={triggerAutoSave} class="form-range" />
            </label>
            <label class="ins-label">
              <span class="ins-label-row"><span>Ukuran video</span><span class="badge bg-secondary-lt tabular-nums">{Math.round((config.mediaScale || 1.0) * 100)}%</span></span>
              <input type="range" min="0.5" max="1.5" step="0.05" bind:value={config.mediaScale} on:input={triggerAutoSave} class="form-range" />
            </label>
            {/if}
            {#if config.mediaFit === "blur-backdrop" && config.layoutStyle !== "mokultur-white"}
              <label class="ins-label">
                <span class="ins-label-row"><span>Kekuatan blur latar</span><span class="badge bg-secondary-lt tabular-nums">{config.blurIntensity}px</span></span>
                <input type="range" min="5" max="40" step="1" bind:value={config.blurIntensity} on:input={triggerAutoSave} class="form-range" />
              </label>
            {/if}
          </section>

          <section class="ins-section">
            <div class="ins-heading"><h3>Badge kategori</h3><span class="badge-preview" style="background-color: {config.categoryBg || '#F1FF32'}; color: {config.categoryColor || '#000000'};">{previewBadge}</span></div>
            <div class="ins-label">
              <span class="ins-label-row"><span>Warna latar</span><span class="badge bg-secondary-lt tabular-nums">{config.categoryBg}</span></span>
              <div class="swatches" role="group" aria-label="Warna latar badge">
                {#each colorPalette as col}
                  <button type="button" class="swatch" aria-label={col.name} aria-pressed={config.categoryBg === col.hex} title={col.name} on:click={() => { config.categoryBg = col.hex; triggerAutoSave(); }}><span style:background={col.hex}></span></button>
                {/each}
                <input type="color" class="swatch-input" aria-label="Warna latar badge lain" bind:value={config.categoryBg} on:input={triggerAutoSave} />
              </div>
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
              <span class="ins-label-row"><span>Ukuran badge</span><span class="badge bg-secondary-lt tabular-nums">{Math.round((config.badgeScale || 1.0) * 100)}%</span></span>
              <input type="range" min="0.35" max="1.5" step="0.05" bind:value={config.badgeScale} on:input={triggerAutoSave} class="form-range" />
            </label>
          </section>

          {#if config.layoutStyle === "split"}
            <section class="ins-section">
              <div class="ins-heading"><h3>Kartu editorial</h3><span class="badge bg-secondary-lt tabular-nums">{config.cardBg || "#0F172A"}</span></div>
              <div class="swatches" role="group" aria-label="Warna kartu editorial">
                {#each ["#0F172A", "#111827", "#1E293B", "#312E81", "#3F1D2E"] as cardColor}
                  <button type="button" class="swatch" aria-label={`Warna kartu ${cardColor}`} aria-pressed={config.cardBg === cardColor} on:click={() => { config.cardBg = cardColor; triggerAutoSave(); }}><span style:background={cardColor}></span></button>
                {/each}
                <input type="color" class="swatch-input" bind:value={config.cardBg} aria-label="Warna kartu editorial lain" on:input={triggerAutoSave} />
              </div>
              <label class="ins-label">
                <span class="ins-label-row"><span>Posisi vertikal kartu</span><span class="badge bg-secondary-lt tabular-nums">{Number(config.cardOffsetY || 0)}px</span></span>
                <input type="range" min="-120" max="120" step="4" bind:value={config.cardOffsetY} on:input={triggerAutoSave} class="form-range" />
                <span class="form-hint">Nilai positif menurunkan kartu.</span>
              </label>
            </section>
          {/if}

          <section class="ins-section">
            <div class="ins-heading"><h3>Logo</h3></div>
            <label class="ins-label">Logo atas
              <select class="form-select" bind:value={config.logoType} on:change={triggerAutoSave}>
                <option value="dual">Mokultur + Ngobrolin</option>
                <option value="mokultur">Mokultur</option>
                <option value="ngobrolin">Ngobrolin Kultur</option>
                <option value="custom">Unggah logo sendiri</option>
                <option value="none">Tanpa logo</option>
              </select>
            </label>
            {#if config.logoType === "custom"}
              <div class="upload-box">
                {#if config.customLogoUrl}
                  <img src={config.customLogoUrl} alt="Logo terpasang" class="h-8 max-w-[120px] object-contain" />
                  <button type="button" class="btn btn-sm btn-outline-secondary" on:click={() => { config.customLogoUrl = ""; triggerAutoSave(); }}>Hapus</button>
                {/if}
                <label class="btn btn-sm btn-outline-secondary cursor-pointer">
                  <Icon name="image" size={14} />{isUploadingBranding ? "Mengunggah…" : config.customLogoUrl ? "Ganti logo" : "Pilih file logo"}
                  <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" on:change={(e) => handleBrandingUpload(e, "logo")} class="visually-hidden" />
                </label>
                <span class="form-hint">PNG transparan atau WebP.</span>
              </div>
              {#if brandingUploadError}<p class="form-hint" role="alert">{brandingUploadError}</p>{/if}
            {/if}
            {#if config.logoType !== "none"}
              <label class="ins-label">
                <span class="ins-label-row"><span>Ukuran logo</span><span class="badge bg-secondary-lt tabular-nums">{Math.round((config.logoScale || 0.8) * 100)}%</span></span>
                <input type="range" min="0.4" max="1.6" step="0.05" bind:value={config.logoScale} on:input={triggerAutoSave} class="form-range" />
              </label>
              <div class="ins-label">
                <span id="reels-logo-position">Posisi logo</span>
                <div class="seg" role="group" aria-labelledby="reels-logo-position">
                  {#each [{ value: "left", label: "Kiri" }, { value: "center", label: "Tengah" }, { value: "right", label: "Kanan" }] as position}
                    <button type="button" aria-pressed={config.logoPosition === position.value} on:click={() => { config.logoPosition = position.value; triggerAutoSave(); }}>{position.label}</button>
                  {/each}
                </div>
              </div>
            {/if}
          </section>

          <section class="ins-section">
            <div class="ins-heading"><h3>Footer</h3></div>
            <label class="ins-label">Isi footer
              <select class="form-select" bind:value={config.footerType} on:change={triggerAutoSave}>
                <option value="official-socials">Gambar media sosial resmi</option>
                <option value="logo-single">Logo Mokultur</option>
                <option value="text">Teks watermark</option>
                <option value="custom">Unggah gambar sendiri</option>
                <option value="none">Tanpa footer</option>
              </select>
            </label>
            {#if config.footerType === "text"}
              <label class="ins-label">Teks watermark
                <input type="text" bind:value={config.watermark} on:input={triggerAutoSave} placeholder="@mokultur" class="form-control" />
              </label>
            {/if}
            {#if config.footerType === "custom"}
              <div class="upload-box">
                <label class="btn btn-sm btn-outline-secondary cursor-pointer">
                  <Icon name="image" size={14} />{config.customFooterUrl ? "Ganti gambar footer" : "Pilih gambar footer"}
                  <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" on:change={(e) => handleBrandingUpload(e, "footer")} class="visually-hidden" />
                </label>
              </div>
            {/if}
            {#if config.footerType !== "none"}
              <label class="ins-label">
                <span class="ins-label-row"><span>Ukuran footer</span><span class="badge bg-secondary-lt tabular-nums">{Math.round((config.watermarkScale || 1.0) * 100)}%</span></span>
                <input type="range" min="0.4" max="1.8" step="0.05" bind:value={config.watermarkScale} on:input={triggerAutoSave} class="form-range" />
              </label>
            {/if}
          </section>
        {/if}

        {#if isPopCultureReel(config.layoutStyle)}
          <section class="ins-section">
            <EditorialStyleControls value={config.editorialStyle} showSource={true} showSourceInput={false} source={config.source} on:change={(event) => { config.editorialStyle = event.detail; triggerAutoSave(); }} />
          </section>
        {/if}

        <!-- Music Lyrics shows lyrics as its own timed text; auto subtitles are for every other layout. -->
        {#if !isMusicLyrics(config.layoutStyle)}
          <SubtitleControls value={config.subtitles} contentId={content.id} assetId={currentAsset?.id ?? null} {isVideo} bind:lines={subtitleLines}
            on:change={e => { config.subtitles = e.detail; triggerAutoSave(); }} on:focusline={e => (pinnedSubtitle = e.detail)} />
        {/if}

        {#if !isReelsCard(config.layoutStyle) && !isHighlight(config.layoutStyle)}
          <details class="ins-details">
            <summary>Lanjutan · kualitas ekspor</summary>
            <div>
              <label class="ins-label">Kecepatan encoding
                <select bind:value={config.exportQuality.preset} on:change={triggerAutoSave} class="form-select">
                  <option value="fast">Cepat</option>
                  <option value="medium">Seimbang</option>
                  <option value="slow">Kualitas lebih tinggi</option>
                </select>
              </label>
              <label class="ins-label">
                <span class="ins-label-row"><span>Detail gambar</span><span class="badge bg-secondary-lt tabular-nums">{exportDetailLabel(config.exportQuality.crf)}</span></span>
                <input type="range" min="16" max="28" step="1" value={44 - Number(config.exportQuality.crf)} on:input={(e) => { config.exportQuality.crf = 44 - Number(e.currentTarget.value); triggerAutoSave(); }} class="form-range" aria-label="Detail gambar" />
                <span class="form-hint">Geser ke kanan untuk detail lebih tajam. File menjadi lebih besar.</span>
              </label>
            </div>
          </details>
        {/if}
      </div>
      </div>
    {/if}
  </svelte:fragment>

  <svelte:fragment slot="preview">
    <div class="reels-preview-heading">
      {#if renderState === "rendered"}
        <span class="render-chip" data-state="rendered" title={`Render siap · ${renderFormat}`}><Icon name="check-circle" size={14} />Render siap</span>
      {:else if renderState === "stale"}
        <span class="render-chip" data-state="stale" title="Desain berubah sejak render terakhir"><Icon name="refresh" size={14} />Perlu render ulang</span>
      {:else if renderState === "rendering"}
        <span class="render-chip" data-state="rendering">Merender…</span>
      {:else if renderState === "failed"}
        <span class="render-chip" data-state="failed">Render gagal</span>
      {:else}
        <span class="reels-preview-dimensions">{dimensionLabel}</span>
      {/if}
      {#if config.aspectRatio === "9:16"}
        <button type="button" class="btn btn-sm btn-outline-secondary reels-ruler" aria-pressed={showSafeZone} aria-label="Ruler caption" title="Tampilkan area aman tombol dan caption Instagram" on:click={() => (showSafeZone = !showSafeZone)}>
          <Icon name="safe-zone" size={14} /><span>Ruler caption</span>
        </button>
      {/if}
    </div>

    {#if isVideo && currentAsset && !isReelsCard(config.layoutStyle) && !isMusicLyrics(config.layoutStyle) && !isHighlight(config.layoutStyle) && config.layoutStyle !== "mokultur-white"}
      <div class="reels-play-row">
        <button type="button" on:click={togglePlayVideo} class="btn btn-sm btn-outline-secondary">
          <Icon name={isPlaying ? "pause" : "play"} size={14} />
          <span>{isPlaying ? 'Pause' : 'Putar Video'}</span>
        </button>
        <button type="button" class="btn btn-sm btn-outline-secondary" aria-label={$previewMuted ? "Nyalakan suara preview" : "Matikan suara preview"} aria-pressed={$previewMuted} title={$previewMuted ? "Suara mati · klik untuk menyalakan" : "Suara nyala · klik untuk mematikan"} on:click={() => previewMuted.update(m => !m)}><Icon name={$previewMuted ? "volume-off" : "volume"} size={14} /></button>
        <span class="form-hint tabular-nums">{currentAsset.duration ? `${Math.round(currentAsset.duration)} dtk · ` : ''}{currentAsset.width}×{currentAsset.height}</span>
      </div>
    {/if}


        {#if isReelsCard(config.layoutStyle)}
          <ReelsCardPreview {config} asset={currentAsset} {showSafeZone} on:validation={e => cardPreviewIssue = e.detail} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else if isMusicLyrics(config.layoutStyle)}
          <MusicLyricsPreview {config} asset={currentAsset} {showSafeZone} on:validation={e => cardPreviewIssue = e.detail} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else if isHighlight(config.layoutStyle)}
          <HighlightPreview {config} asset={currentAsset} {showSafeZone} on:validation={e => cardPreviewIssue = e.detail} on:change={e => { config = e.detail; triggerAutoSave(); }} />
        {:else}
        <!-- Interactive Canvas Container (Simulating 1080x1920 or 1080x1350) -->
        <ScaledPreview
          ratio={config.aspectRatio === '9:16' ? '9 / 16' : config.aspectRatio === '4:5' ? '4 / 5' : '1 / 1'}
          baseWidth={360}
          fitPanel={true}
          class="canva-preview-canvas preview-host {config.layoutStyle === 'mokultur-white' ? 'preview-host--light' : 'preview-host--dark'}"
        >
        <!-- 1. Background Layer (Blurred Mirror or Dark Canvas) -->
        {#if isPopCultureReel(config.layoutStyle)}
          <EditorialPreview input={{
            design: config.layoutStyle,
            headline: config.headline, category: config.category, summary: config.showSubtitle ? config.subtitle : "", source: config.source,
            imageUrl: currentAsset && !isVideo ? `/api/storage/${currentAsset.storageKey}` : undefined,
            videoUrl: currentAsset && isVideo ? `/api/storage/${currentAsset.storageKey}` : undefined,
            secondaryImageUrl: sourceAssets.find(a => a.id === config.secondaryImage) ? `/api/storage/${sourceAssets.find(a => a.id === config.secondaryImage).storageKey}` : undefined,
            cropX: config.cropX, cropY: config.cropY, secondaryCropX: config.secondaryCropX, secondaryCropY: config.secondaryCropY,
            style: { ...config, ...(config.editorialStyle || {}) },
          }} />
        {:else if currentAsset}
          {#if config.mediaFit === "blur-backdrop" && config.layoutStyle !== "mokultur-white"}
            <div class="absolute inset-0 overflow-hidden pointer-events-none">
              {#if isVideo}
                <video
                  src="/api/storage/{currentAsset.storageKey}"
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
          {:else if config.mediaFit === "cover" && config.layoutStyle !== "mokultur-white"}
            <div class="absolute inset-0 overflow-hidden pointer-events-none">
              {#if isVideo}
                <video
                  src="/api/storage/{currentAsset.storageKey}"
                  class="w-full h-full object-cover"
                  muted
                  playsinline
                  loop
                  autoplay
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
            <div class="absolute inset-0 {config.layoutStyle === 'mokultur-white' ? 'bg-white' : 'bg-[#0D0F14]'}"></div>
          {/if}

          <!-- 2. Foreground Media Layer (Positioned and Scaled) -->
          {#if config.layoutStyle === "mokultur-white"}
            {@const vTop = (360 + Math.round(config.mediaOffsetY || 0)) / 3}
            {@const vWidth = Math.min(1050, Math.round(1008 * (config.mediaScale || 1))) / 3}
            {@const vHeight = Math.min(650, Math.round(570 * (config.mediaScale || 1))) / 3}
            <div
              class="absolute left-1/2 -translate-x-1/2 flex items-center justify-center pointer-events-auto overflow-hidden border border-black/10 bg-black"
              data-classic-media style="top: {vTop}px; width: {vWidth}px; height: {vHeight}px; border-radius: {44 / 3}px;"
            >
              {#if isVideo}
                <video
                  bind:this={videoEl}
                  src="/api/storage/{currentAsset.storageKey}"
                  class="w-full h-full object-cover"
                  playsinline
                  controls={false}
                  loop
                  on:loadedmetadata={() => { classicDuration = videoEl?.duration || 0; classicTime = 0; }}
                  on:timeupdate={() => classicTime = videoEl?.currentTime || 0}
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
              <!-- Play overlay trigger -->
              {#if isVideo}
                <button
                  type="button"
                  on:click={togglePlayVideo}
                  aria-label={isPlaying ? 'Jeda video di kanvas' : 'Putar video di kanvas'}
                  class="absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/10 transition-colors group cursor-pointer"
                >
                  <div class="w-10 h-10 rounded-full bg-black/60 backdrop-blur text-white flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Icon name={isPlaying ? "pause" : "play"} size={16} />
                  </div>
                </button>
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
                <video
                  bind:this={videoEl}
                  src="/api/storage/{currentAsset.storageKey}"
                  class="max-w-full max-h-full object-contain rounded-lg shadow-2xl transition-transform"
                  style={config.layoutStyle === "split" ? `width: ${splitPreviewMediaWidth}px; transform: none;` : `transform: scale(${config.mediaScale});`}
                  playsinline
                  controls={false}
                  loop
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
          {#if config.layoutStyle === "mokultur-white"}
            {@const vTop = (360 + Math.round(config.mediaOffsetY || 0)) / 3}
            {@const vWidth = Math.min(1050, Math.round(1008 * (config.mediaScale || 1))) / 3}
            {@const vHeight = Math.min(650, Math.round(570 * (config.mediaScale || 1))) / 3}
            <div class="absolute inset-0 bg-white"></div>
            <div class="absolute left-1/2 -translate-x-1/2 flex flex-col items-center justify-center gap-1 border border-dashed border-neutral-400 bg-neutral-100 text-neutral-500 text-center" style="top: {vTop}px; width: {vWidth}px; height: {vHeight}px; border-radius: {44 / 3}px;">
              <Icon name="film" size={20} />
              <span class="text-[9px] font-semibold">Belum ada media</span>
            </div>
          {:else}
            <div class="absolute inset-0 bg-[#0D0F14] flex flex-col items-center justify-center text-slate-500 p-6 text-center">
              <div class="mb-3 text-slate-500">
                <Icon name="film" size={36} />
              </div>
              <span class="text-xs">Belum ada media. Tambahkan di tab Sumber.</span>
            </div>
          {/if}
        {/if}

        <!-- 3. Dynamic News Overlay Layer -->
        {#if isPopCultureReel(config.layoutStyle)}
          <!-- Shared preview includes the editorial overlay. -->
        {:else if config.layoutStyle === "mokultur-white"}
          {@const logoH = Math.round(48 * (config.logoScale || 0.8)) / 3}
          {@const bScale = config.badgeScale || 1.0}
          {@const vTop = (360 + Math.round(config.mediaOffsetY || 0)) / 3}
          {@const vHeight = Math.min(650, Math.round(570 * (config.mediaScale || 1))) / 3}
          {@const textTop = vTop + vHeight + 8}
          {@const wmH = Math.round(28 * (config.watermarkScale || 1)) / 3}

          <!-- Top Logo (Dual / Single / Custom / None) -->
          {#if config.logoType !== "none"}
            <div style="top: {70 / 3}px;" class="absolute inset-x-0 z-20 flex items-center {config.logoPosition === 'left' ? 'justify-start' : config.logoPosition === 'right' ? 'justify-end' : 'justify-center'} pointer-events-none transition-all">
              {#if config.logoType === "dual"}
                <div class="flex items-center" style="gap: {16 / 3}px;">
                  <img src="/logos/logo-mokultur.png" alt="Mokultur" class="object-contain transition-all" style="height: {logoH}px;" />
                  <img src="/logos/logo-ngobrolin.png" alt="Ngobrolin Kultur" class="object-contain transition-all" style="height: {logoH}px;" />
                </div>
              {:else if config.logoType === "mokultur"}
                <img src="/logos/logo-mokultur.png" alt="Mokultur" class="object-contain transition-all" style="height: {logoH}px;" />
              {:else if config.logoType === "ngobrolin"}
                <img src="/logos/logo-ngobrolin.png" alt="Ngobrolin Kultur" class="object-contain transition-all" style="height: {logoH}px;" />
              {:else if config.logoType === "custom" && config.customLogoUrl}
                <img src={config.customLogoUrl} alt="Custom Logo" class="object-contain transition-all" style="height: {logoH}px;" />
              {/if}
            </div>
          {/if}

          <!-- Below Video Section: Category Badges + Inter Headline + Source (Rapat & Rapi) -->
          <div
            class="absolute z-20 flex flex-col items-center text-center gap-1 pointer-events-none"
            data-classic-copy style="top: {textTop}px; left: {50 / 3}px; right: {50 / 3}px; font-family: Inter, sans-serif;"
          >
            <!-- Category Pills in #F1FF32 (Pill Standar, Bersih Tanpa Shadow / Bukan Italic) -->
            <div class="flex items-center justify-center flex-wrap" style="gap: {8 / 3}px;">
              {#each (config.category || "Know Your Culture, Anime").split(/[,/]/) as cat}
                {#if cat.trim()}
                  <span
                    class="rounded-full font-bold inline-block"
                    style="background-color: {config.categoryBg || '#F1FF32'}; color: {config.categoryColor || '#000000'}; font-size: {Math.round(26 * bScale) / 3}px; line-height: 1.2; padding: {Math.max(3, Math.round(7 * bScale)) / 3}px {Math.max(12, Math.round(24 * bScale)) / 3}px;"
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
                style="color: {config.headlineColor || '#000000'}; font-size: {(config.headlineSize || 64) / 3}px; line-height: {config.headlineLineHeight || 1.14}; letter-spacing: {(config.headlineLetterSpacing !== undefined ? Number(config.headlineLetterSpacing) : -0.8) / 3}px; font-weight: 400; overflow-wrap: anywhere;"
              >
                {@html renderHeadlineHtml(config.headline, config.headlineColor)}
              </h1>
            </div>

            {#if config.showSubtitle && config.subtitle}
              <p class="text-[8px] font-medium max-w-[320px] text-center" style="line-height: 1.35; color: {config.subtitleColor || '#475569'};">
                {config.subtitle}
              </p>
            {/if}

            <!-- Source / Legal line (Based on AI Copyright) -->
            {#if config.source}
              <div class="font-['Inter'] font-extrabold uppercase text-center" style="font-size: {16 / 3}px; color: #111827; letter-spacing: {0.8 / 3}px; max-width: {940 / 3}px; margin-top: {2 / 3}px; overflow-wrap: anywhere;">
                {config.source}
              </div>
            {/if}
          </div>

          <!-- Bottom Footer Branding (Gambar Footer Mokultur Scalable / Logo / Text) -->
          {#if config.footerType !== "none"}
            <div class="absolute bottom-4 inset-x-0 z-20 flex items-center justify-center pointer-events-none text-center">
              {#if config.footerType === "official-socials"}
                <img src="/logos/footer-mokultur.png" alt="Mokultur Footer" class="object-contain transition-all" style="height: {wmH}px;" />
              {:else if config.footerType === "logo-single"}
                <img src="/logos/logo-mokultur.png" alt="Mokultur Logo" class="object-contain transition-all" style="height: {wmH}px;" />
              {:else if config.footerType === "custom" && config.customFooterUrl}
                <img src={config.customFooterUrl} alt="Custom Footer" class="object-contain transition-all" style="height: {wmH}px;" />
              {:else if config.footerType === "text"}
                <span class="font-mono font-black text-slate-500 tracking-widest text-[8px] uppercase">{config.watermark || '@mokultur'}</span>
              {/if}
            </div>
          {/if}

        {:else if config.layoutStyle === "breaking-bottom"}
          {@const logoH = Math.round(16 * (config.logoScale || 0.8))}
          {@const bScale = config.badgeScale || 1.0}

          <!-- Top Right Logo or Watermark -->
          {#if config.logoType !== "none"}
            <div class="absolute top-4 right-4 z-20 flex items-center justify-end pointer-events-none transition-all">
              {#if config.logoType === "dual"}
                <div class="flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2 py-1 rounded border border-white/10">
                  <img src="/logos/logo-mokultur.png" alt="Mokultur" class="object-contain" style="height: {logoH}px;" />
                  <img src="/logos/logo-ngobrolin.png" alt="Ngobrolin" class="object-contain" style="height: {logoH}px;" />
                </div>
              {:else if config.logoType === "mokultur"}
                <div class="bg-black/60 backdrop-blur-md px-2 py-1 rounded border border-white/10">
                  <img src="/logos/logo-mokultur.png" alt="Mokultur" class="object-contain" style="height: {logoH}px;" />
                </div>
              {:else if config.logoType === "ngobrolin"}
                <div class="bg-black/60 backdrop-blur-md px-2 py-1 rounded border border-white/10">
                  <img src="/logos/logo-ngobrolin.png" alt="Ngobrolin" class="object-contain" style="height: {logoH}px;" />
                </div>
              {:else if config.logoType === "custom" && config.customLogoUrl}
                <div class="bg-black/60 backdrop-blur-md px-2 py-1 rounded border border-white/10">
                  <img src={config.customLogoUrl} alt="Logo" class="object-contain" style="height: {logoH}px;" />
                </div>
              {:else if config.watermark}
                <div class="bg-black/60 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-black text-white tracking-widest border border-white/10">
                  {config.watermark}
                </div>
              {/if}
            </div>
          {:else if config.watermark}
            <div class="absolute top-4 right-4 z-20 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-black text-white tracking-widest border border-white/10">
              {config.watermark}
            </div>
          {/if}

          <!-- Bottom Breaking News Bar -->
          <div class="absolute bottom-4 left-3 right-3 z-20 flex flex-col">
            <div class="self-start flex items-center gap-1 flex-wrap z-10 -mb-[1px]">
              {#each (config.category || "BREAKING NEWS").split(/[,/]/) as cat}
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
              <span class="text-truncate">{config.source}</span>
              <span class="text-red-400 font-bold flex items-center gap-1.5 font-mono">
                <span class="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
                <span>{config.taglineCopy || "LIVE UPDATE"}</span>
              </span>
            </div>
          </div>

        {:else if config.layoutStyle === "split"}
          {@const logoH = Math.round(16 * (config.logoScale || 0.8))}
          {@const bScale = config.badgeScale || 1.0}

          <!-- Split View Top Bar -->
          <div class="absolute top-5 left-[13px] right-[13px] z-20 flex items-center justify-between pointer-events-none">
            <div class="flex items-center gap-1 flex-wrap">
              {#each (config.category || "PERSPEKTIF").split(/[,/]/) as cat}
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
            {#if config.logoType !== "none"}
              {#if config.logoType === "dual"}
                <div class="flex items-center gap-1.5">
                  <img src="/logos/logo-mokultur.png" alt="Mokultur" class="object-contain" style="height: {logoH}px;" />
                  <img src="/logos/logo-ngobrolin.png" alt="Ngobrolin" class="object-contain" style="height: {logoH}px;" />
                </div>
              {:else if config.logoType === "mokultur"}
                <img src="/logos/logo-mokultur.png" alt="Mokultur" class="object-contain" style="height: {logoH}px;" />
              {:else if config.logoType === "ngobrolin"}
                <img src="/logos/logo-ngobrolin.png" alt="Ngobrolin" class="object-contain" style="height: {logoH}px;" />
              {:else if config.logoType === "custom" && config.customLogoUrl}
                <img src={config.customLogoUrl} alt="Logo" class="object-contain" style="height: {logoH}px;" />
              {:else if config.watermark}
                <span class="text-[10px] font-black tracking-widest text-slate-400">{config.watermark}</span>
              {/if}
            {:else if config.watermark}
              <span class="text-[10px] font-black tracking-widest text-slate-400">{config.watermark}</span>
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
              <span class="text-truncate">{config.source}</span>
              <span class="font-bold text-slate-300">{config.taglineCopy || "MOKULTUR PERSPEKTIF"}</span>
            </div>
          </div>

          <!-- Optional Bottom Footer Branding for Split -->
          {#if config.footerType !== "none" && config.footerType !== "text"}
            {@const wmH = Math.round(9.5 * (config.watermarkScale || 1.0))}
            <div class="absolute bottom-2 inset-x-0 z-20 flex items-center justify-center pointer-events-none text-center">
              {#if config.footerType === "official-socials"}
                <img src="/logos/footer-mokultur.png" alt="Footer" class="object-contain invert opacity-90" style="height: {wmH}px;" />
              {:else if config.footerType === "logo-single"}
                <img src="/logos/logo-mokultur.png" alt="Logo" class="object-contain" style="height: {wmH}px;" />
              {:else if config.footerType === "custom" && config.customFooterUrl}
                <img src={config.customFooterUrl} alt="Footer" class="object-contain" style="height: {wmH}px;" />
              {/if}
            </div>
          {/if}

        {:else if config.layoutStyle === "cinematic"}
          {@const logoH = Math.round(16 * (config.logoScale || 0.8))}
          {@const bScale = config.badgeScale || 1.0}
          {@const wmH = Math.round(9.5 * (config.watermarkScale || 1.0))}

          <!-- Cinematic Logo or Watermark -->
          {#if config.logoType !== "none"}
            <div class="absolute top-4 right-4 z-20 pointer-events-none">
              {#if config.logoType === "dual"}
                <div class="flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2 py-1 rounded border border-white/10">
                  <img src="/logos/logo-mokultur.png" alt="Mokultur" class="object-contain" style="height: {logoH}px;" />
                  <img src="/logos/logo-ngobrolin.png" alt="Ngobrolin" class="object-contain" style="height: {logoH}px;" />
                </div>
              {:else if config.logoType === "mokultur"}
                <div class="bg-black/60 backdrop-blur-md px-2 py-1 rounded border border-white/10">
                  <img src="/logos/logo-mokultur.png" alt="Mokultur" class="object-contain" style="height: {logoH}px;" />
                </div>
              {:else if config.logoType === "ngobrolin"}
                <div class="bg-black/60 backdrop-blur-md px-2 py-1 rounded border border-white/10">
                  <img src="/logos/logo-ngobrolin.png" alt="Ngobrolin" class="object-contain" style="height: {logoH}px;" />
                </div>
              {:else if config.logoType === "custom" && config.customLogoUrl}
                <div class="bg-black/60 backdrop-blur-md px-2 py-1 rounded border border-white/10">
                  <img src={config.customLogoUrl} alt="Logo" class="object-contain" style="height: {logoH}px;" />
                </div>
              {:else if config.watermark}
                <div class="bg-black/60 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-black text-white tracking-widest">
                  {config.watermark}
                </div>
              {/if}
            </div>
          {:else if config.watermark}
            <div class="absolute top-4 right-4 z-20 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-black text-white tracking-widest">
              {config.watermark}
            </div>
          {/if}

          <div class="absolute bottom-0 inset-x-0 h-48 bg-gradient-to-t from-black via-black/70 to-transparent pointer-events-none z-10"></div>
          <div
            class="absolute left-4 right-4 z-20 space-y-1.5 transition-all"
            style="bottom: {config.footerType !== 'none' ? '36px' : '16px'};"
          >
            <div class="flex items-center gap-1 flex-wrap">
              {#each (config.category || "CINEMATIC").split(/[,/]/) as cat}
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
            <div class="text-[9px] font-mono drop-shadow pt-1 text-truncate" style="color: #94A3B8;">
              {config.source}
            </div>
          </div>

          <!-- Bottom Footer Branding for Cinematic -->
          {#if config.footerType !== "none"}
            <div class="absolute bottom-2 inset-x-0 z-20 flex items-center justify-center pointer-events-none text-center">
              {#if config.footerType === "official-socials"}
                <img src="/logos/footer-mokultur.png" alt="Footer" class="object-contain invert opacity-90" style="height: {wmH}px;" />
              {:else if config.footerType === "logo-single"}
                <img src="/logos/logo-mokultur.png" alt="Logo" class="object-contain" style="height: {wmH}px;" />
              {:else if config.footerType === "custom" && config.customFooterUrl}
                <img src={config.customFooterUrl} alt="Footer" class="object-contain" style="height: {wmH}px;" />
              {:else if config.footerType === "text"}
                <span class="font-mono font-black text-slate-400 tracking-widest text-[8px] uppercase">{config.watermark || '@mokultur'}</span>
              {/if}
            </div>
          {/if}

        {:else}
          {@const logoH = Math.round(16 * (config.logoScale || 0.8))}
          {@const bScale = config.badgeScale || 1.0}
          {@const wmH = Math.round(9.5 * (config.watermarkScale || 1.0))}

          <!-- Top Section -->
          <div class="absolute top-4 left-3 right-3 z-20 space-y-2 pointer-events-none">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-1 flex-wrap">
                {#each (config.category || "HEADLINE").split(/[,/]/) as cat}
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
              {#if config.logoType !== "none"}
                {#if config.logoType === "dual"}
                  <div class="flex items-center gap-1.5">
                    <img src="/logos/logo-mokultur.png" alt="Mokultur" class="object-contain" style="height: {logoH}px;" />
                    <img src="/logos/logo-ngobrolin.png" alt="Ngobrolin" class="object-contain" style="height: {logoH}px;" />
                  </div>
                {:else if config.logoType === "mokultur"}
                  <img src="/logos/logo-mokultur.png" alt="Mokultur" class="object-contain" style="height: {logoH}px;" />
                {:else if config.logoType === "ngobrolin"}
                  <img src="/logos/logo-ngobrolin.png" alt="Ngobrolin" class="object-contain" style="height: {logoH}px;" />
                {:else if config.logoType === "custom" && config.customLogoUrl}
                  <img src={config.customLogoUrl} alt="Logo" class="object-contain" style="height: {logoH}px;" />
                {:else if config.watermark}
                  <span class="text-[10px] font-black tracking-widest text-slate-300 drop-shadow">{config.watermark}</span>
                {/if}
              {:else if config.watermark}
                <span class="text-[10px] font-black tracking-widest text-slate-300 drop-shadow">{config.watermark}</span>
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
              <span class="text-truncate">{config.source}</span>
              <span class="font-bold text-slate-200">{config.taglineCopy || "MOKULTUR NEWS"}</span>
            </div>
          </div>

          <!-- Optional Bottom Footer Branding -->
          {#if config.footerType !== "none" && config.footerType !== "text"}
            <div class="absolute bottom-2 inset-x-0 z-20 flex items-center justify-center pointer-events-none text-center">
              {#if config.footerType === "official-socials"}
                <img src="/logos/footer-mokultur.png" alt="Footer" class="object-contain invert opacity-90" style="height: {wmH}px;" />
              {:else if config.footerType === "logo-single"}
                <img src="/logos/logo-mokultur.png" alt="Logo" class="object-contain" style="height: {wmH}px;" />
              {:else if config.footerType === "custom" && config.customFooterUrl}
                <img src={config.customFooterUrl} alt="Footer" class="object-contain" style="height: {wmH}px;" />
              {/if}
            </div>
          {/if}
        {/if}

        <!-- 4. Safe Zone Guide Overlay (Visualizing Instagram Reels Native Icons) -->
        {#if showSafeZone && config.aspectRatio === "9:16"}
          <div class="absolute inset-0 pointer-events-none z-30 border-2 border-dashed border-amber-400/50 flex flex-col justify-between p-2">
            <!-- Top App Bar Danger Zone -->
            <div class="h-14 border-b border-amber-400/40 bg-amber-500/10 flex items-center justify-center">
              <span class="text-[9px] font-bold text-amber-300 uppercase tracking-wider">IG Top Bar / Status Area</span>
            </div>

            <div class="flex-1 flex justify-end items-center pr-1">
              <!-- Right Side Native Buttons Danger Zone -->
              <div class="w-12 h-44 border border-amber-400/40 bg-amber-500/10 rounded flex flex-col items-center justify-around text-[8px] font-bold text-amber-300 text-center p-1">
                <span class="flex flex-col items-center gap-0.5"><Icon name="heart" size={11} /> Like</span>
                <span class="flex flex-col items-center gap-0.5"><Icon name="comment" size={11} /> Komen</span>
                <span class="flex flex-col items-center gap-0.5"><Icon name="send" size={11} /> Share</span>
                <span class="flex flex-col items-center gap-0.5"><Icon name="music" size={11} /> Audio</span>
              </div>
            </div>

            <div class="absolute left-2 top-[28%] bottom-[38%] w-14 border-l border-dashed border-amber-300/70">
              <span class="absolute -top-3 left-1 whitespace-nowrap bg-black/70 px-1 text-[8px] font-bold text-amber-200">28% MULAI REEL</span>
              <span class="absolute top-1/2 left-1 -translate-y-1/2 whitespace-nowrap bg-black/70 px-1 text-[8px] font-bold text-amber-200">AREA REEL + TEKS</span>
              <span class="absolute -bottom-3 left-1 whitespace-nowrap bg-black/70 px-1 text-[8px] font-bold text-amber-200">62% AKHIRI REEL</span>
            </div>

            <div class="absolute left-16 right-16 top-[28%] bottom-[38%] border-y border-dashed border-amber-300/60 bg-amber-400/5 flex items-center justify-center px-6 text-center">
              <span class="bg-black/70 px-2 py-1 text-[9px] font-bold text-amber-100">Posisi terbaik: fokus reel dan teks utama di area ini.</span>
            </div>

            <!-- Bottom Caption & Audio Danger Zone -->
            <div class="h-20 border-t border-amber-400/40 bg-amber-500/10 flex items-center justify-center">
              <span class="text-[9px] font-bold text-amber-300 uppercase tracking-wider">IG Caption & Audio Title Area</span>
            </div>
          </div>
        {/if}
      </ScaledPreview>
      {#if config.layoutStyle === 'mokultur-white' && isVideo && currentAsset}
        <div class="classic-scrubber playback-bar">
          <button type="button" on:click={togglePlayVideo} class="btn btn-sm btn-outline-secondary" aria-label={isPlaying ? "Pause" : "Putar Video"} title={isPlaying ? "Pause" : "Putar video"}><Icon name={isPlaying ? "pause" : "play"} size={14} /></button>
          <button type="button" class="btn btn-sm btn-outline-secondary" aria-label={$previewMuted ? "Nyalakan suara preview" : "Matikan suara preview"} aria-pressed={$previewMuted} title={$previewMuted ? "Suara mati · klik untuk menyalakan" : "Suara nyala · klik untuk mematikan"} on:click={() => previewMuted.update(m => !m)}><Icon name={$previewMuted ? "volume-off" : "volume"} size={14} /></button>
          <button type="button" class="btn btn-sm btn-outline-secondary" aria-label="Awal video" title="Kembali ke awal video" on:click={() => { if (videoEl) videoEl.currentTime = 0; classicTime = 0; }}><Icon name="refresh" size={14} /></button>
          <label class="playback-bar__range"><span class="visually-hidden">Posisi playback</span><input aria-label="Posisi playback" type="range" min="0" max={classicDuration || 1} step={1 / 30} value={classicTime} disabled={!classicDuration} on:input={e => { if (videoEl) videoEl.currentTime = e.currentTarget.valueAsNumber; classicTime = e.currentTarget.valueAsNumber; }} /></label>
          <output class="playback-bar__time">{classicTime.toFixed(1)} / {classicDuration.toFixed(1)} dtk</output>
        </div>
      {/if}
      {/if}
      {#if isVideo && !isMusicLyrics(config.layoutStyle)}<SubtitleOverlay block={subtitleBlock(config.subtitles)} lines={subtitleLines} video={videoEl} pinned={pinnedSubtitle} />{/if}
  </svelte:fragment>
</StudioShell>

<style>
  .reels-preview-heading { display: flex; min-width: 0; align-items: center; justify-content: space-between; gap: .5rem; }
  .reels-preview-heading :global(.render-chip) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .reels-preview-dimensions { color: var(--tblr-secondary-color); font-size: .75rem; font-variant-numeric: tabular-nums; font-weight: 650; }
  .reels-play-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: .5rem .75rem; }
  .preset-mini { position: relative; display: block; width: 1.5rem; height: 2.5rem; overflow: hidden; border-radius: .125rem; background: #404040; }
  .preset-mini__badge { position: absolute; top: .25rem; right: .375rem; left: .375rem; height: .25rem; background: #F1FF32; }
  .preset-mini__card { position: absolute; right: .125rem; bottom: .375rem; left: .125rem; height: .75rem; border-radius: .25rem; background: #fff; }
  .preset-mini--highlight { display: flex; flex-direction: column; align-items: center; gap: .125rem; padding-top: .4rem; background: #fff; box-shadow: inset 0 0 0 1px var(--tblr-border-color); }
  .preset-mini__line { width: 1.125rem; height: .2rem; background: #F1FF32; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .25); }
  .preset-mini__line--short { width: .75rem; }
  .preset-mini__video { width: 100%; height: .85rem; margin-top: .125rem; background: #404040; }
  .asset-choices { display: grid; grid-template-columns: minmax(0, 1fr); gap: .5rem; }
  @media (min-width: 576px) { .asset-choices { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .preset-icon { display: inline-grid; width: 2.5rem; height: 2.5rem; flex-shrink: 0; place-items: center; border-radius: .6rem; background: var(--tblr-bg-surface-secondary); color: var(--tblr-body-color); }
  .badge-preview { max-width: 9rem; overflow: hidden; padding: .2rem .6rem; border-radius: 999px; font-size: .75rem; font-weight: 750; text-overflow: ellipsis; white-space: nowrap; }
  .upload-box { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem; padding: .75rem; border: 1px dashed var(--tblr-border-color-active); border-radius: .75rem; }
  /* Phones: one row of playback buttons; the scrubber needs a wider screen. */
  @media (max-width: 767px) {
    .reels-ruler span { display: none; }
    .reels-play-row,
    :global(.canva-preview-panel .playback-bar__range),
    :global(.canva-preview-panel .playback-bar__time) { display: none; }
  }

  @font-face {
    font-family: Inter;
    src: url('/fonts/InterVariable.woff2') format('woff2');
    font-weight: 100 900;
    font-display: swap;
  }
</style>
