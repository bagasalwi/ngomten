<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { workspaceHeight } from "$lib/workspace-height";
  import { REELS_CARD_DEFAULTS, isReelsCard, validateReelsCard, resolveReelsCard } from "@mokusocial/template-engine";
  import ReelsCardControls from "./ReelsCardControls.svelte";
  import ReelsCardPreview from "./ReelsCardPreview.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { CLASSIC_WHITE_VARIANTS, POP_CULTURE_REELS, getBuiltInTemplateDefaults, isPopCultureReel, templateIdForSlug } from "@mokusocial/template-engine";
  import EditorialPreview from "./EditorialPreview.svelte";
  import ScaledPreview from "./ScaledPreview.svelte";
  import EditorialStyleControls from "./EditorialStyleControls.svelte";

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
  export let onUploadPendingRender: (() => Promise<void>) | null = null;
  export let onOpenPublishing: (() => void) | null = null;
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

  if (isReelsCard(output?.templateId) || isReelsCard(output?.config?.layoutStyle)) {
    config = { ...config, ...resolveReelsCard({ ...initialDefaults, ...output?.config }) };
  }
  let cardPreviewIssue = "";
  let saveError = "";
  let activeTemplateId = output?.templateId || templateIdForSlug(config.layoutStyle) || "tmpl_mokultur_white_reels";

  $: sourceAssets = (assets || []).filter((a) => a.role !== "render");
  $: previewBadge = (config.category || "KULTUR").split(/[,/]/).map((value) => value.trim()).find(Boolean) || "KULTUR";
  $: renderedVideoAsset = (assets || []).find((a) => a.outputId === output?.id && a.role === "render" && (!output?.activeRenderId || a.renderId === output.activeRenderId) && (a.type === "video" || a.mimeType?.includes("video")));

  // Select first media asset if not selected
  $: if (!config.mediaAssetId && sourceAssets.length > 0) {
    const defaultAsset = sourceAssets.find((a) => a.type === "video") || sourceAssets[0];
    if (defaultAsset) config.mediaAssetId = defaultAsset.id;
  }

  $: currentAsset = sourceAssets.find((a) => a.id === config.mediaAssetId) || sourceAssets[0] || null;
  $: isVideo = currentAsset ? currentAsset.type === "video" || currentAsset.mimeType?.includes("video") || currentAsset.originalFilename?.endsWith(".mp4") : false;

  // Active Tool Panel Tab
  let activeToolTab: "presets" | "content" | "media" | "style" = "content";
  let studioElement: HTMLDivElement;
  let isFullscreen = false;
  let fullscreenAvailable = false;
  let fullscreenError = "";
  async function toggleFullscreen() {
    fullscreenError = "";
    try {
      if (document.fullscreenElement === studioElement) await document.exitFullscreen();
      else await studioElement.requestFullscreen();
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
  let desktopWorkspace = false;
  onMount(() => {
    const query = window.matchMedia('(min-width: 1200px) and (min-height: 680px)');
    const update = () => {
      desktopWorkspace = query.matches;
      if (desktopWorkspace && activeToolTab === 'media') activeToolTab = 'content';
    };
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  });
  let showSafeZone = false;
  let isPlaying = false;
  let videoEl: HTMLVideoElement | null = null;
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
      catch { saveError = "Video tidak dapat diputar. Periksa media lalu coba lagi."; }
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

  async function renderSavedOutput() {
    if (isReelsCard(config.layoutStyle)) {
      const issue = validateReelsCard(config) || cardPreviewIssue;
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
    { name: "Hitam Solid", hex: "#000000" },
  ];
</script>

<div class="reels-studio space-y-6" bind:this={studioElement} use:workspaceHeight>
  <div class="reels-toolbar-stack space-y-3">
  {#if fullscreenError}<p role="alert" class="text-sm text-red-700 dark:text-red-300">{fullscreenError}</p>{/if}
  {#if saveError}<p role="alert" class="text-sm text-red-700 dark:text-red-300">{saveError}</p>{/if}
  <!-- Top Editor Bar -->
  <div class="reels-toolbar flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-4 shadow-xs">
    <div class="flex items-center gap-3">
      <div class="w-10 h-10 rounded-xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center text-lg font-bold shadow-md">
        <Icon name="templates" size={20} />
      </div>
      <div>
        <div class="flex items-center gap-2">
          <h2 class="text-base font-black text-neutral-900 dark:text-white tracking-tight">Studio Reels</h2>

          {#if isSaving}
            <span class="text-[10px] text-neutral-500 dark:text-slate-400 animate-pulse">Menyimpan...</span>
          {:else if saveSuccess}
            <span class="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
              <Icon name="check" size={11} />
              <span>Tersimpan</span>
            </span>
          {/if}
        </div>
        <p class="reels-toolbar-description text-xs text-neutral-600 dark:text-slate-400 mt-0.5">Atur teks dan media, lalu render video.</p>
        <select aria-label="Template Reels" class="reels-template-select" value={presets.findIndex(p => p.layoutStyle === config.layoutStyle)} on:change={e => { const preset = presets[Number(e.currentTarget.value)]; if (preset) applyPreset(preset); }}>
          {#each presets as preset, index}<option value={index}>{preset.name}</option>{/each}
        </select>
      </div>
    </div>

    <!-- Aspect Ratio & Actions -->
    <div class="flex items-center gap-2.5 flex-wrap">
      <!-- Aspect Ratio Switcher -->
      <div class="bg-neutral-100 dark:bg-[#0B0D11] p-1 rounded-xl border border-neutral-200 dark:border-white/10 flex items-center gap-1">
        <button
          type="button"
          on:click={() => { config.aspectRatio = "9:16"; triggerAutoSave(); }}
          class="px-3 py-1.5 rounded-lg text-xs font-bold transition-all {config.aspectRatio === '9:16' ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm' : 'text-neutral-600 hover:text-black dark:text-slate-400 dark:hover:text-white'}"
        >
          9:16 (Reel)
        </button>
        <button
          type="button"
          disabled={isReelsCard(config.layoutStyle)}
          on:click={() => { config.aspectRatio = "4:5"; triggerAutoSave(); }}
          class="px-3 py-1.5 rounded-lg text-xs font-bold transition-all {config.aspectRatio === '4:5' ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm' : 'text-neutral-600 hover:text-black dark:text-slate-400 dark:hover:text-white'}"
        >
          4:5 (Post)
        </button>
        <button
          type="button"
          disabled={isReelsCard(config.layoutStyle)}
          on:click={() => { config.aspectRatio = "1:1"; triggerAutoSave(); }}
          class="px-3 py-1.5 rounded-lg text-xs font-bold transition-all {config.aspectRatio === '1:1' ? 'bg-black text-white dark:bg-white dark:text-black shadow-sm' : 'text-neutral-600 hover:text-black dark:text-slate-400 dark:hover:text-white'}"
        >
          1:1 (Square)
        </button>
      </div>
    </div>

    <div class="flex items-center gap-2.5">
      <button
        type="button"
        on:click={triggerAutoSave}
        disabled={isSaving}
        class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/10 dark:hover:bg-white/15 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition-all shadow-xs disabled:opacity-50"
      >
        <Icon name="save" size={13} />
        <span>Simpan Desain</span>
      </button>

      {#if userRole === "admin" && onSaveDefault}
        <button
          type="button"
          on:click={saveAsDefault}
          disabled={isSavingDefault}
          class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/10 dark:hover:bg-white/15 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition-all shadow-xs disabled:opacity-50"
        >
          <Icon name="save" size={13} />
          <span>{isSavingDefault ? "Menyimpan default..." : "Simpan sebagai default"}</span>
        </button>
      {/if}

      <button
        type="button"
        on:click={renderSavedOutput}
        disabled={isRendering}
        class="bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-2 transition-all shadow-xs disabled:opacity-50"
      >
        {#if isRendering}
          <div class="w-3.5 h-3.5 border-2 border-neutral-400 border-t-white dark:border-t-black rounded-full animate-spin"></div>
          <span>Rendering MP4...</span>
        {:else}
          <Icon name="film" size={14} />
          <span>Render Video 1080x1920</span>
        {/if}
      </button>
    </div>
  </div>

  {#if defaultSaveSuccess}
    <div class="rounded-xl border border-emerald-700/30 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-300/30 dark:bg-emerald-950/30 dark:text-emerald-100" role="status">Default template tersimpan untuk output baru.</div>
  {/if}
  {#if defaultSaveError}
    <div class="rounded-xl border border-red-700/30 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-300/30 dark:bg-red-950/30 dark:text-red-100" role="alert">{defaultSaveError}</div>
  {/if}

  {#if renderMessage}
    <div class="bg-neutral-100 dark:bg-white/5 border border-neutral-200 dark:border-white/10 text-neutral-900 dark:text-white p-3 rounded-xl text-xs flex items-center gap-2">
      <div class="w-2 h-2 rounded-full bg-black dark:bg-white animate-ping"></div>
      <span>{renderMessage}</span>
    </div>
  {/if}

  </div>
  <div class="reels-workspace grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
    <!-- LEFT 5 COLS: Controls & Styling Toolset -->
    <div class="reels-controls lg:col-span-5 space-y-4">
      <div class="reels-primary">
      <!-- Toolset Navigation Tabs -->
      <div class="reels-tool-tabs flex items-center gap-1 bg-neutral-100 dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 p-1.5 rounded-xl text-xs font-bold">
        <button
          type="button"
          aria-pressed={activeToolTab === "presets"}
          on:click={() => (activeToolTab = "presets")}
          class="flex-1 py-2 rounded-lg text-center transition-all flex items-center justify-center gap-1.5 {activeToolTab === 'presets' ? 'bg-white text-black dark:bg-white dark:text-black shadow-xs border border-neutral-200/80 dark:border-transparent' : 'text-neutral-600 hover:text-black dark:text-slate-400 dark:hover:text-white'}"
        >
          <Icon name="columns" size={13} />
          <span>Template</span>
        </button>
        <button
          type="button"
          aria-pressed={activeToolTab === "content"}
          on:click={() => (activeToolTab = "content")}
          class="flex-1 py-2 rounded-lg text-center transition-all flex items-center justify-center gap-1.5 {activeToolTab === 'content' ? 'bg-white text-black dark:bg-white dark:text-black shadow-xs border border-neutral-200/80 dark:border-transparent' : 'text-neutral-600 hover:text-black dark:text-slate-400 dark:hover:text-white'}"
        >
          <Icon name="captions" size={13} />
          <span>Teks & Copy</span>
        </button>
        <button
          type="button"
          aria-pressed={activeToolTab === "media"}
          on:click={() => (activeToolTab = "media")}
          class="reels-media-tab flex-1 py-2 rounded-lg text-center transition-all flex items-center justify-center gap-1.5 {activeToolTab === 'media' ? 'bg-white text-black dark:bg-white dark:text-black shadow-xs border border-neutral-200/80 dark:border-transparent' : 'text-neutral-600 hover:text-black dark:text-slate-400 dark:hover:text-white'}"
        >
          <Icon name="film" size={13} />
          <span>Media & Blur</span>
        </button>
        {#if isReelsCard(config.layoutStyle)}
          <button type="button" on:click={() => activeToolTab = 'style'} aria-pressed={activeToolTab === 'style'} class="flex-1 min-h-11 rounded-lg px-2 {activeToolTab === 'style' ? 'bg-black text-white dark:bg-white dark:text-black' : ''}">Gaya</button>
        {/if}
      </div>

      <div class="reels-primary-body" hidden={activeToolTab === "media" && !desktopWorkspace}>
      <!-- TAB 1: PRESETS -->
      {#if activeToolTab === "presets"}
        <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Template Berita Cepat (1-Click)</span>
            <span class="text-[10px] text-neutral-500 dark:text-slate-400 font-mono">Pilih tata letak</span>
          </div>

          <div class="grid grid-cols-1 gap-3">
            {#each presets as p}
              <button
                type="button"
                on:click={() => applyPreset(p)}
                class="w-full p-4 rounded-xl border text-left transition-all relative group flex items-center gap-4 {
                  config.layoutStyle === p.layoutStyle && ((p as any).variantId ? config.variantId === (p as any).variantId : !(config as any).variantId || (config as any).variantId === 'classic')
                    ? 'border-black dark:border-white bg-neutral-100/90 dark:bg-white/[0.08] ring-1.5 ring-black dark:ring-white shadow-sm'
                    : 'border-neutral-200 dark:border-white/10 bg-white dark:bg-[#0B0D11] hover:border-neutral-400 dark:hover:border-white/20 hover:bg-neutral-50/70 dark:hover:bg-white/[0.02]'
                }"
              >
                <div class="p-3 rounded-xl flex items-center justify-center shrink-0 transition-colors {
                  config.layoutStyle === p.layoutStyle && ((p as any).variantId ? config.variantId === (p as any).variantId : !(config as any).variantId || (config as any).variantId === 'classic')
                    ? 'bg-black text-white dark:bg-white dark:text-black shadow-xs'
                    : 'bg-neutral-100 dark:bg-white/5 text-neutral-700 dark:text-slate-300 group-hover:text-black dark:group-hover:text-white'
                }">
                  {#if isReelsCard(p.id)}
                    <span class="relative block w-7 h-12 bg-neutral-700 rounded-sm overflow-hidden" aria-hidden="true"><span class="absolute top-1 left-2 right-2 h-1 bg-[#F1FF32]"></span><span class="absolute bottom-2 left-0.5 right-0.5 h-4 rounded bg-white"><span class="block mt-1 mx-1 h-0.5 bg-black"></span><span class="block mt-1 mx-1 h-0.5 bg-black"></span></span></span>
                  {:else}<Icon name={p.icon} size={22} />{/if}
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-bold text-neutral-900 dark:text-white truncate">{p.name}</span>
                    {#if config.layoutStyle === p.layoutStyle && ((p as any).variantId ? config.variantId === (p as any).variantId : !(config as any).variantId || (config as any).variantId === 'classic')}
                      <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-black text-white dark:bg-white dark:text-black uppercase font-mono shrink-0 shadow-xs">
                        <span class="w-1.5 h-1.5 rounded-full bg-white dark:bg-black inline-block"></span>
                        <span>Aktif</span>
                      </span>
                    {/if}
                  </div>
                  <p class="text-[11px] text-neutral-600 dark:text-slate-400 mt-1 leading-relaxed">{p.desc}</p>
                </div>
              </button>
            {/each}
          </div>
        </div>

      {:else if activeToolTab === "style"}
        <ReelsCardControls value={config} section="style" on:change={e => { config = e.detail; triggerAutoSave(); }} />
      <!-- TAB 2: CONTENT & TEXTS -->
      {:else if activeToolTab === "content" || activeToolTab === "media"}
        <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-5 space-y-5 shadow-sm">
          <!-- 3. Judul Berita Utama (Headline) -->
          <div class="space-y-3 pb-4 border-b border-neutral-100 dark:border-white/10">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <Icon name="newspaper" size={14} />
                <span>Judul Berita Utama (Inter Font)</span>
              </span>
              <button
                type="button"
                on:click={toggleBoldSelection}
                class="px-2 py-0.5 rounded bg-neutral-100 hover:bg-black hover:text-white dark:bg-white/10 dark:hover:bg-white dark:hover:text-black text-[10px] font-black text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 transition-colors"
                title="Beri tanda tebal pada kata terpilih (**kata**)"
              >
                B Tebalkan Teks
              </button>
            </div>

            <textarea
              bind:this={headlineInputEl}
              rows="3"
              bind:value={config.headline}
              on:input={triggerAutoSave}
              placeholder="Gunakan **kata** untuk teks tebal. Contoh: Momen puncak TYBW: **Ichigo & Aizen**"
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-lg p-2.5 text-neutral-900 dark:text-white font-bold leading-snug font-['Inter'] text-xs focus:outline-none focus:border-black dark:focus:border-white"
            ></textarea>

            {#if aiHeadline}
              <button
                type="button"
                on:click={() => { config.headline = aiHeadline; triggerAutoSave(); }}
                class="w-full text-left p-2 rounded-lg bg-black/5 dark:bg-white/5 border border-neutral-300 dark:border-white/20 text-neutral-800 dark:text-neutral-200 hover:bg-black/10 dark:hover:bg-white/10 text-[11px] font-mono flex items-center justify-between transition-colors group cursor-pointer"
                title="Terapkan judul hasil generate AI"
              >
                <div class="truncate mr-2">
                  <span class="text-[9px] uppercase font-bold block text-neutral-500 dark:text-neutral-400">Judul Terdeteksi dari AI:</span>
                  <span class="truncate block text-black dark:text-white font-bold">{aiHeadline}</span>
                </div>
                <span class="px-2.5 py-1 rounded bg-black text-white dark:bg-white dark:text-black text-[10px] font-bold shrink-0 transition-colors">
                  Terapkan Judul
                </span>
              </button>
            {/if}

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <div>
                <div class="flex items-center justify-between mb-1">
                  <span class="text-[11px] text-neutral-700 dark:text-slate-300 font-semibold">Ukuran Font</span>
                  <span class="text-xs font-mono text-black dark:text-white font-bold">{config.headlineSize}px</span>
                </div>
                <input
                  type="range"
                  min="36"
                  max="90"
                  step="2"
                  bind:value={config.headlineSize}
                  on:input={triggerAutoSave}
                  class="w-full accent-black dark:accent-white"
                />
              </div>

              <div>
                <div class="flex items-center justify-between mb-1">
                  <span class="text-[11px] text-neutral-700 dark:text-slate-300 font-semibold">Line Height</span>
                  <span class="text-xs font-mono text-black dark:text-white font-bold">{Number(config.headlineLineHeight || 1.14).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.85"
                  max="1.60"
                  step="0.02"
                  bind:value={config.headlineLineHeight}
                  on:input={triggerAutoSave}
                  class="w-full accent-black dark:accent-white"
                />
              </div>

              <div>
                <div class="flex items-center justify-between mb-1">
                  <span class="text-[11px] text-neutral-700 dark:text-slate-300 font-semibold">Letter Spacing</span>
                  <span class="text-xs font-mono text-black dark:text-white font-bold">{Number(config.headlineLetterSpacing !== undefined ? config.headlineLetterSpacing : -0.8).toFixed(1)}px</span>
                </div>
                <input
                  type="range"
                  min="-3.0"
                  max="4.0"
                  step="0.1"
                  bind:value={config.headlineLetterSpacing}
                  on:input={triggerAutoSave}
                  class="w-full accent-black dark:accent-white"
                />
              </div>
            </div>

            <div class="flex items-center justify-between pt-1">
              <label class="block text-[11px] text-neutral-700 dark:text-slate-300 font-semibold">Warna Judul</label>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  on:click={() => { config.headlineColor = '#000000'; triggerAutoSave(); }}
                  class="px-2.5 py-1 rounded text-[10px] font-bold border {config.headlineColor === '#000000' ? 'bg-black text-white border-black dark:bg-white dark:text-black' : 'bg-white text-black border-neutral-300 dark:border-white/20'}"
                >
                  Hitam
                </button>
                <button
                  type="button"
                  on:click={() => { config.headlineColor = '#FFFFFF'; triggerAutoSave(); }}
                  class="px-2.5 py-1 rounded text-[10px] font-bold border {config.headlineColor === '#FFFFFF' ? 'bg-black text-white border-black dark:bg-white dark:text-black' : 'bg-neutral-100 text-neutral-800 border-neutral-300 dark:bg-white/10 dark:text-white dark:border-white/20'}"
                >
                  Putih
                </button>
                <button
                  type="button"
                  on:click={() => { config.headlineColor = '#F1FF32'; triggerAutoSave(); }}
                  class="px-2.5 py-1 rounded text-[10px] font-bold border {config.headlineColor === '#F1FF32' ? 'bg-[#F1FF32] text-black border-[#F1FF32]' : 'bg-[#F1FF32]/20 text-neutral-800 dark:text-[#F1FF32] border-[#F1FF32]/30'}"
                >
                  Neon
                </button>
              </div>
            </div>
          </div>

          <!-- 2. Kategori & Badge -->
          <div class="space-y-3 pb-4 border-b border-neutral-100 dark:border-white/10">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <Icon name="columns" size={14} />
                <span>Kategori & Badge Pill</span>
              </span>
              <div class="flex items-center gap-1.5">
                <!-- Live Mini Preview Pill -->
                <span
                  class="px-2 py-0.5 rounded-full font-bold text-[9px] transition-colors border border-black/10 shadow-sm"
                  style="background-color: {config.categoryBg || '#F1FF32'}; color: {config.categoryColor || '#000000'};"
                >
                  {previewBadge}
                </span>
                <span class="text-[10px] text-neutral-500 dark:text-slate-400 font-mono">Pisah koma</span>
              </div>
            </div>

            <div>
              <input
                type="text"
                bind:value={config.category}
                on:input={triggerAutoSave}
                placeholder="e.g. Know Your Culture, Anime"
                class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-lg p-2.5 text-neutral-900 dark:text-white font-bold text-xs focus:outline-none focus:border-black dark:focus:border-white"
              />
            </div>

            <!-- Color Controls: Background & Text & Size -->
            <div class="space-y-3 bg-neutral-50/80 dark:bg-[#0B0D11]/60 p-3 rounded-xl border border-neutral-200 dark:border-white/5">
              <!-- Warna Latar Badge -->
              <div>
                <div class="flex items-center justify-between mb-1.5">
                  <label class="text-[11px] font-semibold text-neutral-700 dark:text-slate-300">Warna Latar Badge</label>
                  <div class="flex items-center gap-1.5">
                    <span class="text-[10px] font-mono text-slate-400">{config.categoryBg}</span>
                    <input
                      type="color"
                      bind:value={config.categoryBg}
                      on:input={triggerAutoSave}
                      class="w-5 h-5 rounded border border-white/20 cursor-pointer bg-transparent p-0"
                      title="Pilih warna latar kustom"
                    />
                  </div>
                </div>
                <div class="flex items-center gap-1.5 flex-wrap">
                  {#each colorPalette as col}
                    <button
                      type="button"
                      on:click={() => { config.categoryBg = col.hex; triggerAutoSave(); }}
                      class="w-5 h-5 rounded-full border border-white/20 transition-transform {config.categoryBg === col.hex ? 'scale-125 ring-2 ring-white' : 'hover:scale-110'}"
                      style="background-color: {col.hex};"
                      title={col.name}
                    ></button>
                  {/each}
                </div>
              </div>

              <!-- Warna Teks Badge -->
              <div class="pt-2 border-t border-neutral-200/60 dark:border-white/5">
                <div class="flex items-center justify-between mb-1.5">
                  <label class="text-[11px] font-semibold text-neutral-700 dark:text-slate-300">Warna Teks Badge</label>
                  <div class="flex items-center gap-1.5">
                    <span class="text-[10px] font-mono text-neutral-500 dark:text-slate-400">{config.categoryColor || '#000000'}</span>
                    <input
                      type="color"
                      bind:value={config.categoryColor}
                      on:input={triggerAutoSave}
                      class="w-5 h-5 rounded border border-neutral-300 dark:border-white/20 cursor-pointer bg-transparent p-0"
                      title="Pilih warna teks kustom"
                    />
                  </div>
                </div>
                <div class="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    on:click={() => { config.categoryColor = '#000000'; triggerAutoSave(); }}
                    class="px-2.5 py-1 rounded text-[10px] font-bold border flex items-center gap-1 {config.categoryColor === '#000000' ? 'bg-black text-white border-black dark:bg-white dark:text-black' : 'bg-neutral-100 text-neutral-800 border-neutral-300 dark:bg-black dark:text-white dark:border-white/20'}"
                  >
                    <span class="w-2 h-2 rounded-full bg-black border border-white/30"></span>
                    <span>Hitam</span>
                  </button>
                  <button
                    type="button"
                    on:click={() => { config.categoryColor = '#FFFFFF'; triggerAutoSave(); }}
                    class="px-2.5 py-1 rounded text-[10px] font-bold border flex items-center gap-1 {config.categoryColor === '#FFFFFF' ? 'bg-black text-white border-black dark:bg-white dark:text-black' : 'bg-neutral-100 text-neutral-800 border-neutral-300 dark:bg-white/10 dark:text-white dark:border-white/20'}"
                  >
                    <span class="w-2 h-2 rounded-full bg-white border border-neutral-300"></span>
                    <span>Putih</span>
                  </button>
                  <button
                    type="button"
                    on:click={() => { config.categoryColor = '#F1FF32'; triggerAutoSave(); }}
                    class="px-2.5 py-1 rounded text-[10px] font-bold border flex items-center gap-1 {config.categoryColor === '#F1FF32' ? 'bg-[#F1FF32] text-black border-[#F1FF32]' : 'bg-[#F1FF32]/20 text-neutral-800 dark:text-[#F1FF32] border-[#F1FF32]/30'}"
                  >
                    <span class="w-2 h-2 rounded-full bg-[#F1FF32]"></span>
                    <span>Neon</span>
                  </button>
                  <button
                    type="button"
                    on:click={() => { config.categoryColor = '#334155'; triggerAutoSave(); }}
                    class="px-2.5 py-1 rounded text-[10px] font-bold border flex items-center gap-1 {config.categoryColor === '#334155' ? 'bg-slate-700 text-white border-slate-500' : 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-slate-800 dark:text-slate-300 dark:border-white/10'}"
                  >
                    <span class="w-2 h-2 rounded-full bg-[#334155]"></span>
                    <span>Slate</span>
                  </button>
                </div>
              </div>

              <!-- Ukuran Badge Slider -->
              <div class="pt-2 border-t border-neutral-200/60 dark:border-white/5">
                <div class="flex items-center justify-between mb-1">
                  <label class="text-[11px] font-semibold text-neutral-700 dark:text-slate-300">Ukuran Badge</label>
                  <span class="text-[10px] font-mono text-black dark:text-white font-bold">{Math.round((config.badgeScale || 1.0) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.35"
                  max="1.5"
                  step="0.05"
                  bind:value={config.badgeScale}
                  on:input={triggerAutoSave}
                  class="w-full accent-black dark:accent-white"
                />
              </div>
            </div>
          </div>

          {#if config.layoutStyle === "split"}
            <div class="space-y-3 border-b border-neutral-100 pb-4 dark:border-white/10">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-neutral-900 dark:text-white">Warna kartu editorial</span>
                <span class="font-mono text-[10px] text-neutral-500 dark:text-slate-400">{config.cardBg || "#0F172A"}</span>
              </div>
              <div class="flex items-center gap-2">
                <input type="color" bind:value={config.cardBg} aria-label="Warna kartu editorial" on:input={triggerAutoSave} class="h-11 w-12 rounded-lg border border-neutral-300 bg-transparent p-1 dark:border-white/20" />
                <input type="text" bind:value={config.cardBg} aria-label="Kode warna kartu editorial" on:input={triggerAutoSave} class="min-h-11 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-neutral-50 px-3 font-mono text-sm uppercase dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" />
              </div>
              <div class="flex flex-wrap gap-1.5">
                {#each ["#0F172A", "#111827", "#1E293B", "#312E81", "#3F1D2E"] as cardColor}
                  <button type="button" aria-label={`Gunakan warna kartu ${cardColor}`} title={cardColor} on:click={() => { config.cardBg = cardColor; triggerAutoSave(); }} class="h-7 w-7 rounded-full border border-white/30 {config.cardBg === cardColor ? 'ring-2 ring-black dark:ring-white' : ''}" style={`background-color: ${cardColor}`}></button>
                {/each}
              </div>
              <div class="border-t border-neutral-200 pt-3 dark:border-white/10">
                <div class="mb-1.5 flex items-center justify-between gap-3">
                  <label for="split-card-offset" class="text-[11px] font-semibold text-neutral-700 dark:text-slate-300">Posisi vertikal kartu</label>
                  <div class="flex items-center gap-2">
                    <span class="text-[10px] font-mono text-black dark:text-white">{Number(config.cardOffsetY || 0)}px</span>
                    <button type="button" on:click={() => { config.cardOffsetY = 0; triggerAutoSave(); }} class="min-h-11 rounded-lg border border-neutral-300 px-2 text-[10px] font-bold text-neutral-700 hover:bg-neutral-100 dark:border-white/20 dark:text-slate-200 dark:hover:bg-white/10">Reset</button>
                  </div>
                </div>
                <input id="split-card-offset" type="range" min="-120" max="120" step="4" bind:value={config.cardOffsetY} on:input={triggerAutoSave} class="w-full accent-black dark:accent-white" />
                <p class="mt-1 text-[10px] text-neutral-500 dark:text-slate-400">Nilai positif menurunkan kartu.</p>
              </div>
            </div>
          {/if}

          <!-- 4. Rangkuman / Subtitle (Opsional) -->
          <div class="space-y-3 pb-4 border-b border-neutral-100 dark:border-white/10">
            <div class="flex items-center justify-between">
              <label class="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  bind:checked={config.showSubtitle}
                  on:change={triggerAutoSave}
                  class="rounded accent-black dark:accent-white"
                />
                <span class="text-xs font-bold text-neutral-900 dark:text-white">Tampilkan Rangkuman / Subtitle</span>
              </label>
              <span class="text-[10px] text-neutral-500 dark:text-slate-400 font-mono">Opsional</span>
            </div>

            {#if config.showSubtitle}
              <textarea
                rows="2"
                bind:value={config.subtitle}
                on:input={triggerAutoSave}
                placeholder="Rangkuman narasi atau kutipan penting..."
                class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-lg p-2.5 text-neutral-900 dark:text-slate-200 text-xs leading-relaxed focus:outline-none focus:border-black dark:focus:border-white"
              ></textarea>
            {/if}
          </div>

          <!-- 5. Sumber & Tagline Redaksi -->
          <div class="space-y-3 pb-4 border-b border-neutral-100 dark:border-white/10">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <Icon name="check" size={14} />
                <span>Hak Cipta & Tagline Redaksi</span>
              </span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] font-semibold text-neutral-700 dark:text-slate-300 mb-1">Sumber Post / Copyright</label>
                <input
                  type="text"
                  bind:value={config.source}
                  on:input={triggerAutoSave}
                  placeholder="e.g. © Tite Kubo / Shueisha / Pierrot"
                  class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-lg p-2 text-neutral-900 dark:text-white font-mono text-[11px] focus:outline-none focus:border-black dark:focus:border-white"
                />
                {#if aiCopyright}
                  <button
                    type="button"
                    on:click={() => { config.source = aiCopyright; triggerAutoSave(); }}
                    class="mt-1 w-full text-left px-2 py-1 rounded bg-black/5 dark:bg-white/5 border border-neutral-300 dark:border-white/20 text-neutral-800 dark:text-neutral-200 text-[10px] font-mono flex items-center justify-between"
                  >
                    <span class="truncate">Gunakan AI: {aiCopyright}</span>
                    <span class="font-bold underline ml-1 shrink-0">Terapkan</span>
                  </button>
                {/if}
              </div>

              <div>
                <label class="block text-[11px] font-semibold text-neutral-700 dark:text-slate-300 mb-1">Tagline / Ticker Redaksi</label>
                <input
                  type="text"
                  bind:value={config.taglineCopy}
                  on:input={triggerAutoSave}
                  placeholder="e.g. ● LIVE UPDATE, MOKULTUR NEWS"
                  class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-lg p-2 text-neutral-900 dark:text-white font-bold text-[11px] focus:outline-none focus:border-black dark:focus:border-white"
                />
                <span class="text-[9px] text-neutral-500 dark:text-slate-400 mt-1 block">Teks bar berita/ticker pada template</span>
              </div>
            </div>
          </div>

          {#if isPopCultureReel(config.layoutStyle)}
            <div class="border-t border-neutral-100 pt-4 dark:border-white/10">
              <EditorialStyleControls value={config.editorialStyle} showSource={true} showSourceInput={false} source={config.source} on:change={(event) => { config.editorialStyle = event.detail; triggerAutoSave(); }} />
            </div>
          {/if}

          <!-- 6. Footer Branding -->
          <div class="space-y-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <Icon name="sparkles" size={14} />
                <span>Footer Branding & Media Sosial</span>
              </span>
              <span class="text-[10px] font-mono text-black dark:text-white font-bold">{Math.round((config.watermarkScale || 1.0) * 100)}%</span>
            </div>

            <!-- Footer Mode Selector -->
            <div class="grid grid-cols-3 sm:grid-cols-5 gap-1.5 text-[10px] font-bold">
              <button
                type="button"
                on:click={() => { config.footerType = "official-socials"; triggerAutoSave(); }}
                class="py-1.5 px-1 rounded-lg border text-center transition-all {config.footerType === 'official-socials' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-slate-300'}"
              >
                Gambar Resmi
              </button>
              <button
                type="button"
                on:click={() => { config.footerType = "logo-single"; triggerAutoSave(); }}
                class="py-1.5 px-1 rounded-lg border text-center transition-all {config.footerType === 'logo-single' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-slate-300'}"
              >
                Logo Mokultur
              </button>
              <button
                type="button"
                on:click={() => { config.footerType = "text"; triggerAutoSave(); }}
                class="py-1.5 px-1 rounded-lg border text-center transition-all {config.footerType === 'text' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-slate-300'}"
              >
                Teks Watermark
              </button>
              <button
                type="button"
                on:click={() => { config.footerType = "custom"; triggerAutoSave(); }}
                class="py-1.5 px-1 rounded-lg border text-center transition-all {config.footerType === 'custom' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-slate-300'}"
              >
                Upload Kustom
              </button>
              <button
                type="button"
                on:click={() => { config.footerType = "none"; triggerAutoSave(); }}
                class="py-1.5 px-1 rounded-lg border text-center transition-all {config.footerType === 'none' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-slate-300'}"
              >
                Sembunyikan
              </button>
            </div>

            {#if config.footerType === "text"}
              <div>
                <label class="block text-[11px] font-semibold text-neutral-700 dark:text-slate-300 mb-1">Teks Watermark</label>
                <input
                  type="text"
                  bind:value={config.watermark}
                  on:input={triggerAutoSave}
                  placeholder="@mokultur"
                  class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-lg p-2 text-neutral-900 dark:text-white font-mono text-[11px] focus:outline-none focus:border-black dark:focus:border-white"
                />
              </div>
            {/if}

            {#if config.footerType === "custom"}
              <div class="p-3 rounded-xl bg-neutral-50 dark:bg-white/5 border border-neutral-200 dark:border-white/20 space-y-2">
                <label class="block w-full cursor-pointer">
                  <div class="w-full py-2 px-3 rounded-lg border border-dashed border-neutral-300 dark:border-white/20 hover:border-black dark:hover:border-white text-center text-neutral-600 dark:text-slate-300 text-xs flex items-center justify-center gap-2 bg-neutral-50 dark:bg-[#0B0D11]/60">
                    <Icon name="upload" size={13} />
                    <span>{config.customFooterUrl ? "Ganti File Footer" : "Pilih File Gambar Footer"}</span>
                  </div>
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg,image/svg+xml"
                    on:change={(e) => handleBrandingUpload(e, "footer")}
                    class="hidden"
                  />
                </label>
              </div>
            {/if}

            {#if config.footerType !== "none"}
              <div>
                <input
                  type="range"
                  min="0.4"
                  max="1.8"
                  step="0.05"
                  bind:value={config.watermarkScale}
                  on:input={triggerAutoSave}
                  class="w-full accent-black dark:accent-white"
                />
                <div class="flex justify-between text-[10px] text-neutral-500 dark:text-slate-400">
                  <span>Kecil (40%)</span>
                  <span>Standar (100%)</span>
                  <span>Besar (180%)</span>
                </div>
              </div>
            {/if}
          </div>
          <!-- 1. Brand & Logo -->
          <div class="space-y-3 pb-4 border-b border-neutral-100 dark:border-white/10">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <Icon name="film" size={14} />
                <span>Brand & Logo</span>
              </span>
              <span class="text-[10px] text-neutral-500 dark:text-slate-400 font-mono">Header Branding</span>
            </div>

            <!-- Logo Preset Selector -->
            <div>
              <label class="block text-[11px] font-semibold text-neutral-700 dark:text-slate-300 mb-1.5">Pilihan Logo</label>
              <div class="grid grid-cols-3 gap-1.5 text-[11px]">
                <button
                  type="button"
                  on:click={() => { config.logoType = "dual"; triggerAutoSave(); }}
                  class="py-1.5 px-2 rounded-lg border text-center font-bold transition-all {config.logoType === 'dual' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-slate-300 hover:border-neutral-400 dark:hover:border-white/20'}"
                >
                  Dual Logo
                </button>
                <button
                  type="button"
                  on:click={() => { config.logoType = "mokultur"; triggerAutoSave(); }}
                  class="py-1.5 px-2 rounded-lg border text-center font-bold transition-all {config.logoType === 'mokultur' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-slate-300 hover:border-neutral-400 dark:hover:border-white/20'}"
                >
                  Mokultur
                </button>
                <button
                  type="button"
                  on:click={() => { config.logoType = "ngobrolin"; triggerAutoSave(); }}
                  class="py-1.5 px-2 rounded-lg border text-center font-bold transition-all {config.logoType === 'ngobrolin' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-slate-300 hover:border-neutral-400 dark:hover:border-white/20'}"
                >
                  Ngobrolin
                </button>
                <button
                  type="button"
                  on:click={() => { config.logoType = "custom"; triggerAutoSave(); }}
                  class="py-1.5 px-2 rounded-lg border text-center font-bold transition-all {config.logoType === 'custom' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-slate-300 hover:border-neutral-400 dark:hover:border-white/20'}"
                >
                  Upload Kustom
                </button>
                <button
                  type="button"
                  on:click={() => { config.logoType = "none"; triggerAutoSave(); }}
                  class="py-1.5 px-2 rounded-lg border text-center font-bold transition-all {config.logoType === 'none' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/5 text-neutral-700 dark:text-slate-300 hover:border-neutral-400 dark:hover:border-white/20'}"
                >
                  Sembunyikan
                </button>
              </div>
            </div>

            <!-- Custom Logo Upload Box (when custom is active) -->
            {#if config.logoType === "custom"}
              <div class="p-3 rounded-xl bg-neutral-50 dark:bg-white/5 border border-neutral-200 dark:border-white/20 space-y-2">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] font-bold text-neutral-900 dark:text-white">Unggah Logo Sendiri (PNG Transparan / WebP)</span>
                  {#if config.customLogoUrl}
                    <button
                      type="button"
                      on:click={() => { config.customLogoUrl = ""; triggerAutoSave(); }}
                      class="text-[10px] text-red-500 hover:underline font-bold"
                    >
                      Hapus
                    </button>
                  {/if}
                </div>
                {#if config.customLogoUrl}
                  <div class="flex items-center gap-3 p-2 bg-white dark:bg-[#0B0D11] rounded-lg border border-neutral-200 dark:border-white/10">
                    <img src={config.customLogoUrl} alt="Custom Logo" class="h-8 max-w-[120px] object-contain" />
                    <span class="text-[10px] text-neutral-600 dark:text-slate-400 truncate flex-1">Logo Kustom Terpasang</span>
                  </div>
                {/if}

                <label class="block w-full cursor-pointer">
                  <div class="w-full py-2 px-3 rounded-lg border border-dashed border-neutral-300 dark:border-white/20 hover:border-black dark:hover:border-white text-center text-neutral-600 dark:text-slate-300 text-xs flex items-center justify-center gap-2 bg-neutral-50 dark:bg-[#0B0D11]/60">
                    {#if isUploadingBranding}
                      <div class="w-3.5 h-3.5 border-2 border-neutral-400 dark:border-white/30 border-t-black dark:border-t-white rounded-full animate-spin"></div>
                      <span>Mengunggah Logo...</span>
                    {:else}
                      <Icon name="upload" size={13} />
                      <span>{config.customLogoUrl ? "Ganti File Logo" : "Pilih File Logo dari Perangkat"}</span>
                    {/if}
                  </div>
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg,image/svg+xml"
                    on:change={(e) => handleBrandingUpload(e, "logo")}
                    class="hidden"
                  />
                </label>
                {#if brandingUploadError}
                  <p class="text-[10px] text-red-400">{brandingUploadError}</p>
                {/if}
              </div>
            {/if}

            {#if config.logoType !== "none"}
              <!-- Logo Scale & Position -->
              <div class="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div class="flex items-center justify-between mb-1">
                    <label class="text-[11px] font-semibold text-neutral-700 dark:text-slate-300">Ukuran Logo</label>
                    <span class="text-[10px] font-mono text-black dark:text-white font-bold">{Math.round((config.logoScale || 0.8) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.4"
                    max="1.6"
                    step="0.05"
                    bind:value={config.logoScale}
                    on:input={triggerAutoSave}
                    class="w-full accent-black dark:accent-white"
                  />
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-neutral-700 dark:text-slate-300 mb-1">Posisi Logo</label>
                  <div class="grid grid-cols-3 gap-1 text-[10px] font-bold">
                    <button
                      type="button"
                      on:click={() => { config.logoPosition = "left"; triggerAutoSave(); }}
                      class="py-1 rounded border {config.logoPosition === 'left' ? 'bg-black dark:bg-white text-white dark:text-black border-black dark:border-white' : 'bg-neutral-100 dark:bg-white/5 border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-slate-300'}"
                    >
                      Kiri
                    </button>
                    <button
                      type="button"
                      on:click={() => { config.logoPosition = "center"; triggerAutoSave(); }}
                      class="py-1 rounded border {config.logoPosition === 'center' ? 'bg-black dark:bg-white text-white dark:text-black border-black dark:border-white' : 'bg-neutral-100 dark:bg-white/5 border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-slate-300'}"
                    >
                      Tengah
                    </button>
                    <button
                      type="button"
                      on:click={() => { config.logoPosition = "right"; triggerAutoSave(); }}
                      class="py-1 rounded border {config.logoPosition === 'right' ? 'bg-black dark:bg-white text-white dark:text-black border-black dark:border-white' : 'bg-neutral-100 dark:bg-white/5 border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-slate-300'}"
                    >
                      Kanan
                    </button>
                  </div>
                </div>
              </div>
            {/if}
          </div>

        </div>

      {/if}
      </div>
      </div>
      <!-- Media stays beside text on desktop; the same panel is tabbed on mobile. -->
      <div class="reels-media" hidden={activeToolTab !== 'media' && !desktopWorkspace}>
        <h3 class="reels-media-heading">Media &amp; Blur</h3>
        <div class="reels-media-body space-y-4">
      {#if isReelsCard(config.layoutStyle)}
        <ReelsCardControls value={config} section="timing" on:change={e => { config = e.detail; triggerAutoSave(); }} />
      {/if}

        {#if isReelsCard(config.layoutStyle)}<ReelsCardControls value={config} section="media" on:change={e => { config = e.detail; triggerAutoSave(); }} />{/if}
        <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
          <div class="space-y-4 text-xs">
            <!-- Asset Selector -->
            <div>
              <label class="block font-semibold text-neutral-700 dark:text-slate-300 mb-1.5">Pilih Media dari Postingan X</label>
              {#if assets.length === 0}
                <p class="text-xs text-neutral-500 dark:text-slate-400">Belum ada media terdownload. Masukkan link X di tab Source.</p>
              {:else}
                <div class="grid grid-cols-2 gap-2">
                  {#each assets as a}
                    <button
                      type="button"
                      on:click={() => { config.mediaAssetId = a.id; triggerAutoSave(); }}
                      class="p-2 rounded-lg border text-left flex items-center gap-2 transition-all {config.mediaAssetId === a.id ? 'border-black dark:border-white bg-neutral-100 dark:bg-white/10 ring-1 ring-black dark:ring-white' : 'border-neutral-200 dark:border-white/10 bg-white dark:bg-[#0B0D11] hover:border-neutral-400 dark:hover:border-white/20'}"
                    >
                      <div class="p-1 rounded bg-neutral-100 dark:bg-white/5 text-neutral-600 dark:text-slate-400">
                        <Icon name={a.type === 'video' ? 'film' : 'assets'} size={14} />
                      </div>
                      <div class="truncate">
                        <div class="text-[11px] font-bold text-neutral-900 dark:text-white truncate">{a.originalFilename || a.id}</div>
                        <div class="text-[9px] text-neutral-500 dark:text-slate-400 uppercase">{a.type} {a.width ? `• ${a.width}x${a.height}` : ''}</div>
                      </div>
                    </button>
                  {/each}
                </div>
              {/if}
            </div>

            <!-- Framing Mode -->
            <div>
              <label class="block font-semibold text-neutral-700 dark:text-slate-300 mb-1.5">Mode Tampilan Background</label>
              <div class="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  on:click={() => { config.mediaFit = "blur-backdrop"; triggerAutoSave(); }}
                  class="p-2.5 rounded-lg border text-center font-bold text-xs {config.mediaFit === 'blur-backdrop' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#0B0D11] text-neutral-700 dark:text-slate-400 hover:border-neutral-400'}"
                >
                  Blurred Mirror
                </button>
                <button
                  type="button"
                  on:click={() => { config.mediaFit = "contain"; triggerAutoSave(); }}
                  class="p-2.5 rounded-lg border text-center font-bold text-xs {config.mediaFit === 'contain' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#0B0D11] text-neutral-700 dark:text-slate-400 hover:border-neutral-400'}"
                >
                  Solid Canvas
                </button>
                <button
                  type="button"
                  on:click={() => { config.mediaFit = "cover"; triggerAutoSave(); }}
                  class="p-2.5 rounded-lg border text-center font-bold text-xs {config.mediaFit === 'cover' ? 'border-black dark:border-white bg-black dark:bg-white text-white dark:text-black shadow-xs' : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#0B0D11] text-neutral-700 dark:text-slate-400 hover:border-neutral-400'}"
                >
                  Full Screen
                </button>
              </div>
            </div>

            <!-- Sliders: Zoom & Position -->
            <div>
              <div class="flex justify-between mb-1">
                <span class="font-semibold text-neutral-700 dark:text-slate-300">Posisi Vertikal Video (Y-Offset)</span>
                <span class="text-black dark:text-white font-mono font-bold">{config.mediaOffsetY > 0 ? `+${config.mediaOffsetY}` : config.mediaOffsetY}px</span>
              </div>
              <input
                type="range"
                min="-250"
                max="250"
                step="5"
                bind:value={config.mediaOffsetY}
                on:input={triggerAutoSave}
                class="w-full accent-black dark:accent-white"
              />
              <div class="flex justify-between text-[10px] text-neutral-500 dark:text-slate-400 mt-0.5">
                <span>Lebih Atas (-250px)</span>
                <span>Tengah (0px)</span>
                <span>Lebih Bawah (+250px)</span>
              </div>
            </div>

            <div>
              <div class="flex justify-between mb-1">
                <span class="font-semibold text-neutral-700 dark:text-slate-300">Ukuran / Skala Video</span>
                <span class="text-black dark:text-white font-mono font-bold">{Math.round((config.mediaScale || 1.0) * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="1.5"
                step="0.05"
                bind:value={config.mediaScale}
                on:input={triggerAutoSave}
                class="w-full accent-black dark:accent-white"
              />
              <div class="flex justify-between text-[10px] text-neutral-500 dark:text-slate-400 mt-0.5">
                <span>Kecil (50%)</span>
                <span>Normal (100%)</span>
                <span>Besar (150%)</span>
              </div>
            </div>

            {#if config.layoutStyle === "mokultur-white"}
              <div class="pt-2 border-t border-neutral-100 dark:border-white/10">
                <div class="flex justify-between mb-1">
                  <span class="font-semibold text-neutral-700 dark:text-slate-300">Ukuran Logo Atas</span>
                  <span class="text-black dark:text-white font-mono font-bold">{Math.round((config.logoScale || 0.8) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.4"
                  max="1.5"
                  step="0.05"
                  bind:value={config.logoScale}
                  on:input={triggerAutoSave}
                  class="w-full accent-black dark:accent-white"
                />
              </div>
            {/if}

            {#if config.mediaFit === "blur-backdrop"}
              <div>
                <div class="flex justify-between mb-1">
                  <span class="font-semibold text-neutral-700 dark:text-slate-300">Intensitas Blur Background</span>
                  <span class="text-neutral-500 dark:text-slate-400 font-mono">{config.blurIntensity}px</span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="40"
                  step="5"
                  bind:value={config.blurIntensity}
                  on:input={triggerAutoSave}
                  class="w-full accent-black dark:accent-white"
                />
              </div>
            {/if}

            <div class="pt-2 border-t border-neutral-100 dark:border-white/10 space-y-2">
              <div class="font-semibold text-neutral-700 dark:text-slate-300">Kualitas Export Video</div>
              <label class="block text-xs text-neutral-600 dark:text-slate-400">
                Preset encoding
                <select bind:value={config.exportQuality.preset} on:change={triggerAutoSave} class="mt-1 w-full rounded border p-2 bg-white text-black dark:bg-slate-900 dark:text-white">
                  <option value="fast">Cepat</option>
                  <option value="medium">Seimbang</option>
                  <option value="slow">Kualitas lebih tinggi</option>
                </select>
              </label>
              <label class="block text-xs text-neutral-600 dark:text-slate-400">
                Detail (CRF {config.exportQuality.crf})
                <input type="range" min="16" max="28" step="1" bind:value={config.exportQuality.crf} on:input={triggerAutoSave} class="w-full accent-black dark:accent-white" />
                <span class="text-[10px]">Angka lebih kecil menyimpan lebih banyak detail dan menghasilkan file lebih besar.</span>
              </label>
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>

    <!-- CENTER & RIGHT 7 COLS: Live Interactive Canvas Preview Card -->
    <div class="reels-preview order-first min-w-0 lg:order-none lg:col-span-7 lg:self-stretch">
      <div data-preview-panel data-fit-container class="canva-preview-panel bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-3 sm:p-4 shadow-xs gap-3 flex flex-col items-stretch">
        <!-- Live Preview Card Header -->
        <div class="reels-preview-heading w-full flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400 border-b border-neutral-100 dark:border-white/10 pb-3">
          <div class="flex items-center gap-2">
            <span class="font-bold uppercase tracking-wider text-neutral-900 dark:text-white">Live Render</span>

          </div>
          <div class="flex items-center gap-2">
            {#if fullscreenAvailable}
              <button type="button" class="reels-fullscreen min-h-11 rounded-lg border border-neutral-300 px-2.5 text-[10px] font-bold text-neutral-700 hover:bg-neutral-100 dark:border-white/20 dark:text-slate-200 dark:hover:bg-white/10" aria-pressed={isFullscreen} on:click={toggleFullscreen}>{isFullscreen ? 'Kembali' : 'Layar penuh'}</button>
            {/if}
            {#if config.aspectRatio === "9:16"}
              <button
                type="button"
                aria-pressed={showSafeZone}
                on:click={() => (showSafeZone = !showSafeZone)}
                class="min-h-11 rounded-lg border border-neutral-300 px-2.5 text-[10px] font-bold text-neutral-700 hover:bg-neutral-100 dark:border-white/20 dark:text-slate-200 dark:hover:bg-white/10"
              >
                {showSafeZone ? "Sembunyikan ruler" : "Ruler caption"}
              </button>
            {/if}
            <span class="reels-preview-dimensions font-mono text-neutral-500 dark:text-neutral-400 font-semibold">{config.aspectRatio === '9:16' ? '1080 × 1920 (9:16)' : config.aspectRatio === '4:5' ? '1080 × 1350 (4:5)' : '1080 × 1080 (1:1)'}</span>
          </div>
        </div>

        <!-- Media Player & Play Control -->
        {#if isVideo && currentAsset && !isReelsCard(config.layoutStyle)}
          <div class="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              on:click={togglePlayVideo}
              class="min-h-11 px-4 py-1.5 rounded-full text-xs font-extrabold bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <Icon name={isPlaying ? "pause" : "play"} size={13} class="text-white dark:text-black" />
              <span>{isPlaying ? 'Pause' : 'Putar Video'}</span>
            </button>
            <span class="text-xs text-neutral-500 dark:text-slate-400 font-mono">
              {currentAsset.duration ? `${Math.round(currentAsset.duration)}s` : ''} • {currentAsset.width}x{currentAsset.height}
            </span>
            {#if content?.sourceUrl}
              <button type="button" on:click={checkBetterSource} class="rounded border border-neutral-300 px-2 py-1 text-[10px] font-semibold hover:bg-neutral-50 dark:border-white/20 dark:hover:bg-white/10">
                Cek kualitas sumber
              </button>
            {/if}
          </div>
          {#if upgradeMessage}<div class="text-xs text-neutral-500 dark:text-slate-400">{upgradeMessage}</div>{/if}
        {/if}

        {#if isPopCultureReel(config.layoutStyle)}
          <div class="w-full max-w-sm space-y-2 rounded-xl border border-neutral-200 p-3 dark:border-white/10">
            <label class="block text-xs">Foto inset (opsional)
              <select bind:value={config.secondaryImage} on:change={triggerAutoSave} class="w-full rounded border p-2 bg-white text-black">
                <option value="">Tanpa inset</option>
                {#each sourceAssets.filter(a => a.type === 'image') as asset}<option value={asset.id}>{asset.originalFilename || asset.id}</option>{/each}
              </select>
            </label>
            {#each ['cropX', 'cropY', ...(config.secondaryImage ? ['secondaryCropX', 'secondaryCropY'] : [])] as key}
              <label class="block text-xs">{key.startsWith('secondary') ? 'Inset' : 'Media utama'} — posisi {key.endsWith('X') ? 'horizontal' : 'vertikal'}
                <input type="range" min="0" max="100" value={(config as any)[key]} on:input={(e) => { (config as any)[key] = Number(e.currentTarget.value); triggerAutoSave(); }} class="w-full" />
              </label>
            {/each}
          </div>
        {/if}
        {#if isReelsCard(config.layoutStyle)}
          <ReelsCardPreview {config} asset={currentAsset} {showSafeZone} on:validation={e => cardPreviewIssue = e.detail} />
        {:else}
        <!-- Interactive Canvas Container (Simulating 1080x1920 or 1080x1350) -->
        <ScaledPreview
          ratio={config.aspectRatio === '9:16' ? '9 / 16' : config.aspectRatio === '4:5' ? '4 / 5' : '1 / 1'}
          baseWidth={360}
          fitPanel={true}
          class="canva-preview-canvas overflow-hidden rounded-2xl shadow-xl border border-neutral-300 dark:border-white/20 {config.layoutStyle === 'mokultur-white' ? 'bg-white' : 'bg-black'} select-none"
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
          <!-- Empty Canvas Placeholder -->
          <div class="absolute inset-0 bg-[#0D0F14] flex flex-col items-center justify-center text-slate-500 p-6 text-center">
            <div class="mb-3 text-slate-500">
              <Icon name="assets" size={36} />
            </div>
            <span class="text-xs">Pilih media dari aset atau unggah video/foto</span>
          </div>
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
              <span class="truncate">{config.source}</span>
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
              <span class="truncate">{config.source}</span>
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
            <div class="text-[9px] font-mono drop-shadow pt-1 truncate" style="color: #94A3B8;">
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
              <span class="truncate">{config.source}</span>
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
        <div class="w-full space-y-2">
          <div class="flex flex-wrap justify-center gap-2 items-center text-xs text-neutral-600 dark:text-slate-300">
            <button type="button" class="min-h-11 px-3 rounded-lg border border-neutral-300 dark:border-white/20 hover:bg-neutral-100 dark:hover:bg-white/10" on:click={() => { if (videoEl) videoEl.currentTime = 0; classicTime = 0; }}>Awal video</button>
            <output class="tabular-nums">{classicTime.toFixed(1)} / {classicDuration.toFixed(1)} dtk</output>
          </div>
          <label class="block text-xs text-neutral-600 dark:text-slate-300">Posisi playback<input aria-label="Posisi playback" class="w-full min-h-11 accent-black dark:accent-white" type="range" min="0" max={classicDuration || 1} step={1 / 30} value={classicTime} disabled={!classicDuration} on:input={e => { if (videoEl) videoEl.currentTime = e.currentTarget.valueAsNumber; classicTime = e.currentTarget.valueAsNumber; }} /></label>
        </div>
      {/if}
      {/if}
      </div>
    </div>
      <!-- Render Status & Output Player (satu baris di bawah preview, tanpa pemutar besar) -->
      <div class="reels-results mt-4 w-full space-y-3">
      {#if pendingRender}
        <div class="w-full rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#12151C]" aria-live="polite">
          <p class="text-xs font-bold text-neutral-900 dark:text-white">Render selesai di perangkat</p>
          <p class="mt-1 text-[11px] leading-relaxed text-neutral-500 dark:text-slate-400">Pilih apakah file diunduh atau disimpan sebagai aset render Mokusocial.</p>
          <div class="mt-3 grid grid-cols-2 gap-2">
            <button type="button" on:click={() => onDownloadPendingRender?.()} disabled={isRendering || !onDownloadPendingRender} class="min-h-11 rounded-xl border border-neutral-300 px-3 text-xs font-bold text-neutral-800 hover:bg-neutral-100 disabled:opacity-50 dark:border-white/20 dark:text-white dark:hover:bg-white/10"><Icon name="download" size={14} /> Unduh ke perangkat</button>
            <button type="button" on:click={() => onUploadPendingRender?.()} disabled={isRendering || !onUploadPendingRender} class="min-h-11 rounded-xl bg-black px-3 text-xs font-bold text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-neutral-200"><Icon name="upload" size={14} /> Upload ke Mokusocial</button>
          </div>
        </div>
      {/if}
      {#if output?.status === "rendered" || renderedVideoAsset}
        <div class="w-full p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <Icon name="check-circle" size={16} class="shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span class="text-xs font-bold text-neutral-900 dark:text-white">Render siap ({renderedVideoAsset?.mimeType === "video/webm" ? "WebM" : "MP4"} 1080x1920)</span>
            <span class="flex-1"></span>
            <div class="flex items-center gap-2">
            {#if renderedVideoAsset}
              <a
                href="/api/storage/{renderedVideoAsset.storageKey}?download=1&amp;filename={encodeURIComponent(renderedVideoAsset.originalFilename || 'video.mp4')}"
                download={renderedVideoAsset.originalFilename || "news-reel.mp4"}
                class="px-2.5 py-1 rounded bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 font-bold text-[11px] flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Icon name="download" size={13} />
                <span>Unduh {renderedVideoAsset.mimeType === "video/webm" ? "WebM" : "MP4"}</span>
              </a>
            {/if}
            {#if onOpenPublishing}
              <button type="button" on:click={onOpenPublishing} class="min-h-9 rounded-lg border border-neutral-300 px-2.5 text-[11px] font-bold text-neutral-800 hover:bg-neutral-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10"><Icon name="upload" size={13} /> Upload / publish</button>
            {/if}
            </div>
          </div>

        </div>
      {/if}
      </div>
</div>
</div>

<style>
  .reels-primary-body[hidden] { display: none; }
  .reels-media[hidden] { display: none; }
  .reels-media-heading { display: none; }
  .reels-template-select { max-width: 15rem; width: 100%; min-height: 2rem; margin-top: .25rem; border: 1px solid var(--dashboard-line); border-radius: .375rem; background: var(--dashboard-surface); color: var(--dashboard-ink); font-size: .75rem; padding-inline: .375rem; }
  .reels-primary-body { padding-top: 1rem; }
  .reels-studio:fullscreen { box-sizing: border-box; width: 100%; height: 100dvh !important; padding: .75rem; background: var(--dashboard-bg); overflow: auto; }
  .reels-results { grid-column: 1 / -1; order: -1; }
  @media (min-width: 1024px) {
    .reels-results { order: 1; }
  }
  @media (min-width: 1200px) and (min-height: 680px) {
    .reels-studio { height: var(--workspace-height); min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) clamp(320px, 28vw, 420px); grid-template-rows: auto minmax(0, 1fr) auto; gap: .75rem; }
    .reels-toolbar-stack { grid-column: 1 / 3; grid-row: 1; min-width: 0; max-height: min(12rem, 30dvh); overflow-y: auto; }
    .reels-primary { grid-column: 1; grid-row: 2; }
    .reels-media { grid-column: 2; grid-row: 2; }
    .reels-studio > :global(*) { margin-block: 0; }
    .reels-toolbar { flex-direction: row; flex-wrap: wrap; padding: .75rem; gap: .75rem; flex-shrink: 0; }
    .reels-toolbar-description { display: none; }
    .reels-toolbar > div:first-child > div:last-child { display: flex; align-items: center; gap: .75rem; }
    .reels-toolbar > div:first-child > div:first-child { display: none; }
    .reels-template-select { margin: 0; min-height: 2rem !important; }
    .reels-toolbar h2 { font-size: .875rem; }
    .reels-workspace { display: contents; }
    .reels-controls { display: contents; }
    .reels-primary, .reels-media { min-width: 0; min-height: 0; display: flex; flex-direction: column; border: 1px solid var(--dashboard-line); border-radius: .75rem; background: var(--dashboard-surface); overflow: hidden; }
    .reels-media[hidden] { display: flex; }
    .reels-primary-body[hidden] { display: block; }
    .reels-controls > * { margin: 0; }
    .reels-tool-tabs { flex-shrink: 0; border: 0; border-bottom: 1px solid var(--dashboard-line); border-radius: 0; padding: .375rem; }
    .reels-tool-tabs button { min-height: 2.75rem; }
    .reels-media-tab { display: none; }
    .reels-media-heading { display: flex; align-items: center; min-height: 3.5rem; padding: .75rem 1rem; font-size: .75rem; font-weight: 700; border-bottom: 1px solid var(--dashboard-line); }
    .reels-primary-body, .reels-media-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; padding: .75rem; }
    .reels-primary-body > :global(div), .reels-media-body > :global(div) { padding: .25rem; border: 0; box-shadow: none; border-radius: 0; }
    .reels-preview { grid-column: 3; grid-row: 1 / 4; order: 0; display: flex; flex-direction: column; min-height: 0; gap: .75rem; }
    .reels-preview-heading { flex-wrap: nowrap; padding-bottom: .5rem; }
    .reels-preview-heading button { min-height: 2rem; }
    .reels-preview-dimensions { display: none; }
    .canva-preview-panel :global(button) { min-height: 2rem; }
    .canva-preview-panel :global(input[type="range"]) { min-height: 1.5rem; }
    .canva-preview-panel :global(.reels-playback-meta) { display: none; }
    .canva-preview-panel { flex: 1; min-height: 0; overflow-y: auto; gap: .5rem; padding: .75rem; }
    .reels-results { grid-column: 1 / 3; grid-row: 3; max-height: 7rem; overflow-y: auto; margin: 0; }
    .reels-results > div { padding: .5rem .75rem; border-radius: .75rem; }
    .reels-results:empty { display: none; }
  }

  @font-face {
    font-family: Inter;
    src: url('/fonts/InterVariable.woff2') format('woff2');
    font-weight: 100 900;
    font-display: swap;
  }
</style>
