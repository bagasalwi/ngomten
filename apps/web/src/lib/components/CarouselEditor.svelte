<script lang="ts">
  import SizeField from "./editor/SizeField.svelte";
  import { designHeadline } from "@ngomten/caption-engine/src/headline-marks";
  import { pageLookForNewPage } from "$lib/page-look";
  import ZoomControl from "./ZoomControl.svelte";
  import { previewZoom } from "$lib/preview-zoom";
  // Each editor opens with the whole design in view (the zoom is for this visit only).
  previewZoom.set(1);
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import { onDestroy, onMount, tick } from "svelte";
  import { createPageThumbnails } from "$lib/page-thumbnails";
  import { previewDocumentHtml } from "$lib/preview-document";
  import { invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { getBuiltInTemplateDefaults, IMAGE_DESIGNS, LAYERS_TEMPLATE_ID, layerDocPage, layerDocPages, layerDocSize, layerDocExtraFields, layersOfTask, normalizeLayerDoc, type LayerDoc, templateRegistry, imageDesignForTemplate, mergeSlideStyle, RANKING_FORMATS, rankingContentIssue, defaultTitleSize, resolveEditorialStyles, resolveRankingStyle, slideEditorialCopy } from "@ngomten/template-engine";
  import RankingListEditor from "./RankingListEditor.svelte";
  import RankingStyleControls from "./RankingStyleControls.svelte";
  import type { OutputRenderState } from "$lib/workflow";
  import StudioShell from "./StudioShell.svelte";
  import type { EditorChromeItem, EditorNote } from "$lib/editor-layout";
  import BrandKitApply from "./BrandKitApply.svelte";
  import { applyBrandKit, applyBrandKitToSlideStyle, revertBrandKit, type BrandKitRecord } from "@ngomten/template-engine";
  import ScaledPreview from "./ScaledPreview.svelte";
  import LayerTemplatePreview from "./builder/LayerTemplatePreview.svelte";
  import LayerAdjustPanel from "./builder/LayerAdjustPanel.svelte";
  import LayerElementControls from "./builder/LayerElementControls.svelte";
  import LayerCanvas from "./builder/LayerCanvas.svelte";
  import LayerList from "./builder/LayerList.svelte";
  import { PREVIEW_LAYER_EVENT } from "$lib/preview-tasks";
  import EditorialPreview from "./EditorialPreview.svelte";
  import ImageSlotBar from "./ImageSlotBar.svelte";
  import ImagePicker from "./editor/ImagePicker.svelte";
  import { findWebImages, importWebImage } from "$lib/image-search";
  import { importLibraryImage, type LibraryImage } from "$lib/asset-library";
  import type { FoundImage } from "@ngomten/shared";
  import TitleField from "./editor/TitleField.svelte";
  import TextStylesField from "./editor/TextStylesField.svelte";
  import { PHOTO_TITLE_RANGE, TITLE_COLORS, type TextLook } from "$lib/text-styles";
  import { titleIdeasFor } from "$lib/title-ideas";
  import AddSlideGallery from "./editor/AddSlideGallery.svelte";
  import { inView } from "$lib/in-view";
  import { EditHistory, historyKey, outsideTextInput, takenBack } from "$lib/editor-history";
  import { dropIndex, lookOnto, movePage, orderToRestore, pageBefore, pickPages, resolvePageId, singleSteps, type PageEdit } from "$lib/page-strip";
  import { pressStart, pressTravel, type Pressed } from "$lib/press-drag";
  import { SLIDE_LAYOUTS, SLIDE_TYPE_LABELS } from "$lib/slide-layouts";
  import { toast } from "svelte-sonner";
  import { confirmAction } from "$lib/confirm.svelte";
  import TemplateGallery from "./TemplateGallery.svelte";
  import { sourceRequest } from "$lib/source-suggestion";
  import { frequentTemplateIds, orderByUsage, type TemplateUsage } from "$lib/template-usage";
  import { pickerImages, cropKeys } from "$lib/picker-images";
  import { createImageSlots, revealSlotControl } from "$lib/image-slots";
  import { slideSlotTarget, uploadContentImage, uploadFooterImage, withCustomFooter } from "$lib/slide-image-slots";
  import { uploadContentAsset } from "$lib/upload";
  import { parseSlideSlot, slideSlotId, type SlideSlotKey } from "@ngomten/template-engine";
  import TweetCardFields from "./TweetCardFields.svelte";
  import CarouselDesignControls from "./CarouselDesignControls.svelte";
  import EditorialStyleControls from "./EditorialStyleControls.svelte";
  import Icon from "./Icon.svelte";
  import { editorialInputFor, slideImageUrl as imageUrlOf } from "$lib/editorial-input";
  import MediaPanel, { type MediaSlot } from "./editor/MediaPanel.svelte";
  import { isRenderedRole } from "$lib/asset-roles";
  import { CLEAN_FIELD_LABELS, CLEAN_PHOTO_KEYS, CLEAN_PHOTO_LIMIT, EVENT_STATS_MAX, STIKER_FIELD_LABELS, PHOTO_SPLIT, PHOTO_SPLIT_MESSAGE, cleanLayoutFor, cleanPhotoArea, cleanPhotoGrid, cleanTextDefaults, isCleanEventPage, isCleanPhotoPage, isExtraPageType, stikerLayoutFor, stikerPageTextDefaults, stikerTextDefaults, photoArrangeOf, photoSplitOf, type CleanPhotoArrange, type CleanPhotoPage } from "@ngomten/template-engine";
  import { TITLE_SIZE_LIMIT, arcadeTextDefaults, cahayaLayoutFor, cahayaTextDefaults, familyPageEditor, familyTakesCredit, familyTemplate, pageContext } from "@ngomten/template-engine";
  import FamilyFields from "./editor/FamilyFields.svelte";
  import { brandLabel, BINCANG_FIELD_LABELS, BINCANG_ITEM_PHOTOS, isBincangFotoLayout, isReelsCoverTemplate, bincangHeadlineSize, bincangItemPhoto, bincangLayoutFor, bincangPhotoAspect, bincangTitlePx, BINCANG_LAYOUTS, BINCANG_PAGE_LAYOUTS, BINCANG_TITLE_FONTS, BINCANG_PHOTO_SIZE, type BincangItemPhoto, type BincangLayout } from "@ngomten/template-engine";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  // The workspace brand's texts for the first-generation carousel preview (image-renderer/src/templates/editorial-v1.ts).
  const workspaceBrand = useWorkspaceBrand();

  /** Page data; slides and assets are updated optimistically through this binding. */
  export let data: any;
  export let output: any;
  export let templates: any[] = [];
  /** The workspace's template builder designs (single images can switch to them). */
  export let layerTemplates: Array<{ id: string; name: string; doc: LayerDoc; updatedAt?: string | Date }> = [];
  /** Outputs per template in this workspace lately: "Sering dipakai" come first in the Template panel. */
  export let templateUsage: TemplateUsage = {};
  export let captions: any[] = [];
  /** The website the content came from (Draft sumber), e.g. "Variety": offered as every page's Sumber. */
  export let articleSource = "";
  export let userRole = "editor";
  export let renderState: OutputRenderState = "idle";
  export let renderMessage = "";
  export let pendingRender = false;
  export let isRendering = false;
  export let onDownloadPendingRender: (() => Promise<void>) | null = null;
  export let onSaveOutputConfig: (config: any, templateId?: string, outputName?: string) => Promise<void>;
  export let onSaveTemplateDefault: (templateId: string, config: any) => Promise<void>;

  const LIGHT_TEMPLATES = ["tmpl_classic_white_images", "tmpl_news_new_images", "tmpl_fact_card_images"];
  /** A page with a light ground: the box behind it is light too, so no dark line shows at its edge. */
  const isLightPage = (output: any, slide: any) => LIGHT_TEMPLATES.includes(output?.templateId)
    || (cahayaLayoutFor(output?.templateId) !== undefined && mergeSlideStyle(output?.config, slide?.styleOverrides).chTheme === "terang");

  $: assets = data.assets || [];
  $: currentSlides = (data.slides || []).filter((s: any) => s.outputId === output.id).sort((a: any, b: any) => a.position - b.position);
  $: imageAssets = assets.filter((asset: any) => asset.type === "image" && !isRenderedRole(asset.role));
  $: design = imageDesignForTemplate(output?.templateId);
  $: supportsFullImage = ["classic", "spotlight", "cinema", "notes", "news-poster", "single-image"].includes(design || "");
  $: isSingleImage = design === "single-image";
  $: isQuoteCard = design === "quote-card";
  $: isTweetCard = design === "tweet-card";
  $: isBincang = design === "bincang";
  // The Stiker kit: its own field names per layout (mkLayout) and design controls.
  $: isStiker = design === "stiker";
  $: mkLayout = isStiker ? stikerLayoutFor(output?.templateId) : undefined;
  $: mkFields = mkLayout ? STIKER_FIELD_LABELS[mkLayout] : undefined;
  // Cahaya (dark or light, one photo and a line of light) and Arcade (the pixel game look): the same.
  $: isCahaya = design === "cahaya";
  $: isArcade = design === "arcade";
  $: family = familyTemplate(output?.templateId);
  /** What the open page takes from its carousel: its number, how many there are, the Panorama photo it shares. */
  $: familyPlace = family && currentSlide ? pageContext(design || undefined, currentSlides, slideIndex, output?.config) : null;
  /** The open page's fields, rows, photos and arrangements (family-fields.ts). */
  $: familyPage = family && currentSlide ? familyPageEditor(family, currentSlide.templateSlideType, mergeSlideStyle(output?.config, currentSlide.styleOverrides), familyPlace?.panorama?.part) : null;
  $: lightFields = familyPage?.fields;
  // Kutipan + Gambar and Judul Foto: their own field names, a second picture beside the first (Kutipan).
  $: isClean = design === "clean";
  $: cleanLayout = isClean ? cleanLayoutFor(output?.templateId) : undefined;
  $: cleanFields = cleanLayout ? CLEAN_FIELD_LABELS[cleanLayout] : undefined;
  // Their picture pages ("Gambar saja", "Teks + gambar"): pictures sharing the page by a split.
  // Pages Kutipan + Gambar, Judul Foto, Bincang and the Stiker kit add from "Tambah halaman"
  // (extra-page-types.ts), each drawn in its design's own look; the controls below are the same for all.
  $: extraPages = isClean || isBincang || isStiker;
  $: extraPageType = extraPages && isExtraPageType(currentSlide?.templateSlideType) ? currentSlide.templateSlideType : null;
  $: cleanPhotoPage = extraPages && isCleanPhotoPage(currentSlide?.templateSlideType) ? currentSlide.templateSlideType as CleanPhotoPage : null;
  /** The picture keys a clean picture page fills, in order (an emptied middle one closes up). */
  $: cleanPhotoFilled = cleanPhotoPage ? CLEAN_PHOTO_KEYS.slice(0, CLEAN_PHOTO_LIMIT[cleanPhotoPage]).filter((key) => Boolean(currentSlide?.content?.[key])) : [];
  $: cleanPhotoCount = Math.max(1, cleanPhotoFilled.length);
  $: cleanPhotoArrange = photoArrangeOf(currentSlide?.content?.photoArrange, cleanPhotoCount, cleanPhotoPage);
  $: cleanPhotoSplit = photoSplitOf(currentSlide?.content?.photoSplit);
  // "Produk": a product photo with its name, a short description and a price line.
  $: cleanProductPage = extraPages && currentSlide?.templateSlideType === "product";
  // Event pages (Sampul event, Momen, Angka event, Sorotan, Rundown).
  $: cleanEventPage = extraPages && isCleanEventPage(currentSlide?.templateSlideType) ? currentSlide.templateSlideType : null;
  /** Angka event's numbers as stored (value + label rows). */
  $: eventStats = (Array.isArray(currentSlide?.content?.stats) ? currentSlide.content.stats : []) as Array<{ value?: string; label?: string }>;
  function setEventStats(next: Array<{ value?: string; label?: string }>) {
    if (!currentSlide) return;
    currentSlide.content = { ...currentSlide.content, stats: next.slice(0, EVENT_STATS_MAX).map((stat) => ({ value: String(stat.value || ""), label: String(stat.label || "") })) };
    void handleUpdateSlideContent();
  }
  /** Kutipan pages that draw their text between curly marks ("Tanda kutip" turns them off). */
  $: cleanQuotePage = ["cover", "textImage"].includes(currentSlide?.templateSlideType)
    && ((isClean && (ownLookStyle?.cleanLayout || cleanLayout) === "kutipan") || (isBincang && nkLayout === "kutipan"));
  $: quoteMarksOn = (ownLookStyle ?? { ...(output?.config?.editorialStyle || {}), ...(currentSlide?.styleOverrides || {}) }).quoteMarks !== false;
  /** The cover's field names: Bincang foto layouts, the Stiker kit or the clean pair, else the generic ones. */
  $: coverFields = nkFields || mkFields || cleanFields || lightFields;
  /** Designs with their own field names (no "Tipografi judul" for Bincang, which sizes its titles itself). */
  $: ownTitleType = isBincang || isStiker || isClean || isCahaya || isArcade;
  /**
   * The Stiker kit and the clean pair draw their own look but let everything be changed: their
   * controls work on the page style as stored (the template's editorialStyle under the page's own
   * keys), not on resolveEditorialStyles' generic defaults, and start from the design's own values.
   */
  $: ownLookCustom = isStiker || isClean || isCahaya || isArcade;
  $: ownLookStyle = ownLookCustom && output && currentSlide ? (() => {
    const { editorialStyle: _nested, ...page } = { ...(output.config?.editorialStyle || {}), ...(currentSlide.styleOverrides || {}), ...(currentSlide.styleOverrides?.editorialStyle || {}) };
    // A plain copy: nested parts (headline…) of reactive page data cannot be structured-cloned on save.
    return JSON.parse(JSON.stringify(page)) as Record<string, any>;
  })() : null;
  $: ownLookDefaults = ownLookStyle
    ? isCahaya ? cahayaTextDefaults(ownLookStyle, family?.design === "cahaya" ? family.layout : "berita", currentSlide?.templateSlideType)
      : isArcade ? arcadeTextDefaults(ownLookStyle, currentSlide?.templateSlideType)
      : isClean ? cleanTextDefaults(cleanLayout || "kutipan", $workspaceBrand.highlight || undefined, currentSlide?.templateSlideType)
      : extraPageType ? stikerPageTextDefaults(ownLookStyle, mkLayout || "berita", extraPageType)
      : stikerTextDefaults(ownLookStyle, mkLayout || "berita", currentSlide?.templateSlideType)
    : null;
  /** The style the design controls edit: the stored page style for the kit and clean designs. */
  $: pageControls = ownLookStyle || currentEditorialControls;
  // Bincang's Figma photo templates: their own field names, photo frames and item arrangements.
  // A page may take another Bincang layout than its carousel (styleOverrides.nkLayout).
  $: nkOutputLayout = isBincang ? bincangLayoutFor(output?.templateId) : undefined;
  $: nkLayout = isBincang ? ((BINCANG_LAYOUTS as readonly string[]).includes(currentSlide?.styleOverrides?.nkLayout) ? currentSlide.styleOverrides.nkLayout as BincangLayout : nkOutputLayout) : undefined;
  /** A carousel page drawn as a single post (Kabar, Fakta…): its heading/body are that post's title and second text. */
  $: nkSinglePage = Boolean(nkLayout && !["carousel", "carousel-foto"].includes(nkLayout) && currentSlide?.templateSlideType === "textImage");
  $: nkNumbered = Boolean(nkLayout && ["carousel", "carousel-foto"].includes(nkLayout) && currentSlide?.templateSlideType === "textImage");
  // The extra pages (Gambar saja, Produk, event pages…) have their own fields and photo controls.
  $: nkTakesExtra = !extraPageType && (nkNumbered || ["kabar", "berita-atas", "fakta-angka"].includes(nkLayout || ""));
  $: nkPhotoSized = !extraPageType && Boolean(nkLayout) && ((nkNumbered && nkItemPhoto !== "penuh") || ["kabar", "berita-atas", "fakta-angka", "reels-kenapa"].includes(nkLayout || ""));
  function setPageStyle(patch: Record<string, unknown>) {
    if (!currentSlide) return;
    const next: Record<string, unknown> = { ...(currentSlide.styleOverrides || {}), ...patch };
    for (const key of Object.keys(patch)) if (patch[key] === undefined) delete next[key];
    void handleUpdateSlideStyle(next);
  }
  $: nkFoto = isBincangFotoLayout(nkLayout) ? nkLayout : null;
  $: nkFields = nkFoto ? BINCANG_FIELD_LABELS[nkFoto] : undefined;
  $: nkItemPhoto = nkFoto === "carousel-foto" && currentSlide?.templateSlideType === "textImage" ? bincangItemPhoto(currentSlide.content?.nkPhoto, slideIndex + 1) : undefined;
  // Template builder design: its copy of the document lives in the output config.
  $: isLayers = design === "layers";
  // Tata letak: a change to this content's own copy of the design shows at once (the draft) and is
  // saved a moment later; the server takes the copy only with config.editLayerDoc.
  let layerDocDraft: LayerDoc | null = null;
  let layerDocRevision = 0;
  let layerDocTimer: ReturnType<typeof setTimeout> | undefined;
  let layerDocFlush: (() => Promise<void>) | null = null;
  function setOwnLayerDoc(next: LayerDoc) {
    history.record(templateStateNow());
    layerDocDraft = next;
    const revision = ++layerDocRevision;
    const run = async () => {
      clearTimeout(layerDocTimer);
      layerDocFlush = null;
      try {
        await saveConfig({ ...(output.config || {}), layerDoc: next, editLayerDoc: true }, LAYERS_TEMPLATE_ID);
        markOutputEdited();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Perubahan desain belum tersimpan. Coba lagi.");
      } finally {
        if (revision === layerDocRevision) layerDocDraft = null;
      }
    };
    clearTimeout(layerDocTimer);
    layerDocFlush = run;
    layerDocTimer = setTimeout(run, 500);
  }
  // A click on an element of the design in the preview: its panel opens (studio-task) with that element's controls open.
  const LAYER_ELEMENT_TASKS = ["kartu", "media", "judul", "teks", "sumber", "kategori", "logo", "footer"] as const;
  let selectedLayer = { id: "", at: 0 };
  onMount(() => {
    const onLayer = (event: Event) => { selectedLayer = { id: String((event as CustomEvent).detail || ""), at: selectedLayer.at + 1 }; };
    window.addEventListener(PREVIEW_LAYER_EVENT, onLayer);
    return () => window.removeEventListener(PREVIEW_LAYER_EVENT, onLayer);
  });
  /** "Kembalikan ke template" and "Pakai versi terbaru" both replace this content's own copy of the design: ask first. */
  async function resetOwnLayerDoc(latest = false) {
    if (!(await confirmAction(latest
      ? { title: "Pakai versi terbaru template?", description: "Desain konten ini diganti dengan versi template yang sekarang. Posisi, ukuran, font, warna, dan kaca yang Anda ubah untuk konten ini hilang. Teks dan foto tetap.", confirmLabel: "Pakai versi terbaru" }
      : { title: "Kembalikan desain ke template?", description: "Posisi, ukuran, font, warna, dan kaca yang Anda ubah untuk konten ini kembali seperti di template. Teks dan foto tetap.", confirmLabel: "Kembalikan" }))) return;
    const undoPoint = templateStateNow();
    clearTimeout(layerDocTimer);
    layerDocFlush = null;
    layerDocRevision += 1;
    layerDocDraft = null;
    await refreshLayerDesign(undoPoint);
  }
  $: previewOutput = layerDocDraft && output ? { ...output, config: { ...(output.config || {}), layerDoc: layerDocDraft } } : output;
  $: layerDoc = isLayers ? (() => { const parsed = normalizeLayerDoc(layerDocDraft ?? output?.config?.layerDoc); return "doc" in parsed ? parsed.doc : null; })() : null;
  $: layerSize = layerDoc ? layerDocSize(layerDoc) : null;
  $: layerSource = isLayers ? layerTemplates.find((item) => item.id === output?.config?.layerTemplateId) ?? null : null;
  /** The saved template differs from this output's copy (it was edited after this content was made). */
  $: layerOutdated = Boolean(layerSource && layerDoc && JSON.stringify(layerSource.doc) !== JSON.stringify(layerDoc));
  /** One page only: no "Tambah halaman", no page moves. */
  $: singlePage = isComposition || (isLayers && currentImageMode === "single");
  /** The builder design's pages, and the one the open slide shows. */
  $: layerPages = layerDoc ? layerDocPages(layerDoc) : [];
  $: currentLayerPage = layerDoc && currentSlide ? layerDocPage(layerDoc, currentSlide.content?.layerPage) : null;
  $: currentUserName = $page.data?.user?.name || $page.data?.user?.username || "";
  // Single image: a cover without a byline yet starts with the signed-in user's name.
  $: if (isSingleImage && currentSlide?.templateSlideType === "cover" && currentSlide.content.author === undefined && currentUserName) {
    currentSlide.content = { ...currentSlide.content, author: currentUserName, bylinePrefix: currentSlide.content.bylinePrefix ?? "Oleh" };
    void handleUpdateSlideContent();
  }
  // Ranking List: one image whose rows live in the cover content (no extra pages), 4:5 or 9:16.
  $: isRanking = design === "ranking-list";
  $: isComposition = output?.templateId === "tmpl_news_new_images" || isRanking;
  $: rankingStyle = isRanking && currentSlide ? mergeSlideStyle(output?.config, currentSlide.styleOverrides) : {};
  $: rankingFormat = RANKING_FORMATS[resolveRankingStyle(rankingStyle).format];
  $: templateSize = templateRegistry.get(output?.templateId || "")?.dimensions;
  $: canvasRatio = isRanking ? `${rankingFormat.width} / ${rankingFormat.height}` : layerSize ? `${layerSize.width} / ${layerSize.height}` : templateSize && templateSize.height !== 1350 ? `${templateSize.width} / ${templateSize.height}` : "4 / 5";
  /** What blocks the render (rows, values), then what does not fit in the preview. */
  $: rankingIssue = isRanking && currentSlide ? rankingContentIssue(currentSlide.content, rankingStyle) || layoutIssue : "";
  let layoutIssue = "";
  $: if (!isRanking) layoutIssue = "";
  // Image slots: click an image in the preview, paste (Ctrl+V / Cmd+V) or drop an image on it.
  // Ranking List: a still or title logo per row (RankingListEditor handles them). Every other
  // design: the page's image, inset, sources and custom footer, `slides.<slideId>.<key>`, with
  // their controls in Media & Gaya (data-slot-control).
  const imageSlots = createImageSlots();
  $: slotController = design ? imageSlots : null;
  // Another template, or a page the selected slot is not on, starts without a selection.
  $: keepSlotFor(selectedSlideId, design);
  function keepSlotFor(slideId: string, _design: unknown) {
    const target = parseSlideSlot($imageSlots.selected);
    if (!target?.slideId || target.slideId !== slideId) imageSlots.clear();
  }
  /** The selected slide slot's key when it is on the shown page (highlights its control). */
  $: activeSlotKey = (() => {
    const target = isRanking ? null : slideSlotTarget($imageSlots.selected || "", currentSlide?.id);
    return target && target.slideId === currentSlide?.id ? target.key : "";
  })();
  // The slide designs' paste handlers; Ranking List's editor registers its own while it is shown.
  let releaseSlideSlots = () => {};
  $: registerSlideSlots(Boolean(design) && !isRanking);
  function registerSlideSlots(on: boolean) {
    releaseSlideSlots();
    releaseSlideSlots = on ? imageSlots.handle({ assign: assignSlideSlot, pick: pickSlideSlot }) : () => {};
  }
  onMount(() => {
    const stop = imageSlots.onSelect(async (slot, origin) => {
      if (!slot || origin !== "preview") return;
      // Ranking List: a slot clicked in the preview shows its row, in the Teks panel.
      if (isRanking) { if (activePanel === "template" || activePanel !== "text") activePanel = "text"; return; }
      // Its page and its control in Media & Gaya.
      const target = slideSlotTarget(slot, currentSlide?.id);
      if (!target) return;
      if (target.slideId !== selectedSlideId && currentSlides.some((item: any) => item.id === target.slideId)) selectedSlideId = target.slideId;
      if (activePanel === "template" || activePanel !== "design") activePanel = "design";
      // An image goes straight to the picker (a footer keeps the bar's upload button).
      if (target.key !== "footer") { openAssetPicker(target.key); return; }
      await tick();
      const control = document.querySelector<HTMLElement>(`.carousel-media-controls [data-slot-control="${target.key}"]`);
      if (control) revealSlotControl(control);
    });
    window.addEventListener("message", onPhotoSplitMessage);
    return () => { stop(); releaseSlideSlots(); window.removeEventListener("message", onPhotoSplitMessage); };
  });
  $: currentImageMode = output?.config?.imageMode === "single" ? "single" : "carousel";
  $: frequentIds = frequentTemplateIds(templateUsage);
  $: carouselTemplateOptions = orderByUsage(IMAGE_DESIGNS
    .filter((definition) => definition.allowedModes.includes(currentImageMode as any) && (!isReelsCoverTemplate(definition.id) || definition.id === output?.templateId))
    .flatMap((definition) => {
      const template = templates.find((item) => item.id === definition.id && item.isActive && item.type === "carousel");
      return template ? [{ ...template, label: definition.name }] : [];
    })
    // Builder designs, as "layer:<id>" (one bank id renders them all).
    .concat(layerTemplates.filter((item) => currentImageMode === "single" || (item.doc.pages?.length ?? 0) > 0)
      .map((item) => ({ id: `layer:${item.id}`, label: item.name, doc: item.doc, defaultConfig: {} }))), (template) => template.id, templateUsage);
  // The Template panel's cards (TemplateGallery): the same options under the names people see.
  $: templateGalleryItems = carouselTemplateOptions.map((template) => ({ id: template.id, name: template.label, doc: "doc" in template ? (template as any).doc as LayerDoc : undefined }));
  $: selectedTemplateValue = isLayers ? `layer:${output?.config?.layerTemplateId || ""}` : output?.templateId || "";
  $: activeTemplateLabel = carouselTemplateOptions.find((t) => t.id === selectedTemplateValue)?.label || (isLayers ? output?.config?.layerTemplateName || "Template buatan" : "Template");

  // --- Slide selection ---
  let selectedSlideId = "";
  /** Where the open page stands: when it is removed, the page that takes its place opens (or the last). */
  let openPlace = 0;
  $: {
    const place = currentSlides.findIndex((slide: any) => slide.id === selectedSlideId);
    if (place >= 0) openPlace = place;
    else if (currentSlides.length > 0) selectedSlideId = currentSlides[Math.min(openPlace, currentSlides.length - 1)].id;
  }
  $: currentSlide = currentSlides.find((s: any) => s.id === selectedSlideId);
  $: slideIndex = currentSlides.findIndex((slide: any) => slide.id === selectedSlideId);
  $: currentEditorialControls = output && currentSlide
    ? {
        ...resolveEditorialStyles({
          ...(output.config || {}),
          ...(output.config?.editorialStyle || {}),
          ...(currentSlide.styleOverrides || {}),
          ...(currentSlide.styleOverrides?.editorialStyle || {}),
        }, design || "classic"),
        variantId: currentSlide.styleOverrides?.variantId || output.config?.variantId,
        ...(nkTitleSize ? { headline: { ...resolveEditorialStyles({ ...(output.config?.editorialStyle || {}), ...(currentSlide.styleOverrides || {}) }, design || "classic").headline, fontSize: nkTitleSize.value, autoFit: nkTitleSize.auto } } : {}),
      }
    : {};
  // Bincang draws its own titles: the size is the page's (headline.fontSize) or the frame's, and
  // palette or logo changes must not save another design's default size with the page.
  $: nkTitleDefault = isBincang && nkLayout && currentSlide ? bincangHeadlineSize(nkLayout, currentSlide.templateSlideType, nkItemPhoto) : 0;
  $: nkTitleStyle = { ...(output?.config?.editorialStyle?.headline || {}), ...(currentSlide?.styleOverrides?.headline || {}) };
  $: nkTitleSize = nkTitleDefault ? { value: bincangTitlePx({ headline: nkTitleStyle }, nkTitleDefault), min: Math.round(nkTitleDefault * 0.5), max: Math.round(nkTitleDefault * 1.5), auto: nkTitleStyle.autoFit !== false } : undefined;
  // Every other design: the title's size is up front too (it was a px field under Opsi lanjutan,
  // where it stays for exact values). The page's headline style over the design's own defaults.
  $: plainTitle = design && !isBincang && !isLayers && currentSlide ? { ...((ownLookDefaults as any)?.headline || {}), ...((pageControls as any)?.headline || {}) } : null;
  // Most pages and templates store no size: the slider starts at the one the design draws.
  $: plainSize = plainTitle ? Number(plainTitle.fontSize) || defaultTitleSize(design, currentSlide?.templateSlideType || "cover", currentSlide?.content?.pageLayout === true) || 0 : 0;
  $: titleSize = nkTitleSize ?? (plainTitle && plainSize > 0
    ? { value: Math.round(plainSize), min: 24, max: isCahaya || isArcade ? TITLE_SIZE_LIMIT : 140, step: 2, auto: plainTitle.autoFit !== false }
    : undefined);
  // The cover's and the text pages' title fields: where typography is offered (the same rule as their
  // Opsi lanjutan). Every title field that carries Opsi lanjutan carries the size too: the px field
  // under Lanjutan is hidden once the slider shows (showHeadlineSize).
  $: coverTitleSize = nkTitleSize ?? (design && !isLayers && (!ownTitleType || ownLookCustom) ? titleSize : undefined);
  function setNkTitle(patch: Record<string, unknown>) {
    if (!currentSlide) return;
    const styleOverrides = currentSlide.styleOverrides || {};
    // Over the template's own title style: a page's headline replaces it as a whole when it is drawn.
    void handleUpdateSlideStyle({ ...styleOverrides, headline: { ...nkTitleStyle, ...patch } });
  }

  // The size, colour chips and saved styles every title field of a page shows. Bincang draws its own
  // colours and spacing, and the Tweet card's colours are its theme's: those two have the size alone.
  $: titleLook = titleSize ? {
    size: titleSize,
    onSize: (fontSize: number) => setNkTitle({ fontSize }),
    onAuto: (autoFit: boolean) => setNkTitle({ autoFit }),
    ...(plainTitle && !isTweetCard ? { colors: TITLE_COLORS, color: String(plainTitle.color || ""), onColor: (color: string) => setNkTitle({ color }) } : {}),
  } : {};
  $: titleStyleLook = { headlineSize: plainSize, headlineColor: String(plainTitle?.color || ""), headlineLineHeight: Number(plainTitle?.lineHeight), headlineLetterSpacing: Number(plainTitle?.letterSpacing) };
  const useTitleStyle = (look: TextLook) => setNkTitle({ fontSize: look.headlineSize, lineHeight: look.headlineLineHeight, letterSpacing: look.headlineLetterSpacing, ...(look.headlineColor ? { color: look.headlineColor } : {}) });

  function selectAdjacentSlide(offset: number) {
    const next = currentSlides[slideIndex + offset];
    if (next) selectedSlideId = next.id;
  }

  // --- Undo / redo: one history for this output: its pages' texts, photos and looks, the pages
  // themselves (their order, a page added, a page removed; page-strip.ts) and its design (the
  // template, a brand kit, a builder design's own copy). Whatever changes any of these records the
  // state before it: trackPage for one page, setPagesAsStep for several, templateStateNow for the design. ---
  type PageSnapshot = { slideId: string; content: Record<string, any>; styleOverrides: Record<string, any> };
  type SingleStep = ReturnType<typeof singleSteps>[number];
  const history = new EditHistory<PageEdit>();
  /** A page that was removed and brought back has a new id: its older undo points find it here. */
  const pageAliases = new Map<string, string>();
  const pageNow = (id: string) => currentSlides.find((item: any) => item.id === resolvePageId(pageAliases, id));
  const orderNow = (): string[] => currentSlides.map((slide: any) => slide.id);
  /** The design in use (its template, settings and a change to a builder design still on its way) and each page's own look: the undo point of whatever changes the design. */
  const templateStateNow = (): Extract<PageEdit, { kind: "template" }> => ({ kind: "template", config: clone({ ...(output?.config || {}), ...(layerDocDraft ? { layerDoc: layerDocDraft, layerDocEdited: true } : {}) }), templateId: output?.templateId || "", name: output?.name,
    pageStyles: currentSlides.map((slide: any) => ({ id: slide.id as string, styleOverrides: clone(slide.styleOverrides) })) });
  /** What undo needs to bring a page back: its kind, text, look and the pages before it. */
  const removedEntry = (slide: any): Extract<PageEdit, { kind: "removed" }> => ({
    kind: "removed", oldId: slide.id, before: orderNow().slice(0, Math.max(0, orderNow().indexOf(slide.id))),
    page: { templateSlideType: slide.templateSlideType, content: clone(slide.content), styleOverrides: clone(slide.styleOverrides) },
  });
  const historyState = history.state;
  const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value ?? {}));
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
  const snapshotOf = (slide: any): PageSnapshot => ({ slideId: slide.id, content: clone(slide.content), styleOverrides: clone(slide.styleOverrides) });
  /** Each page's last saved state: the undo point for whatever change comes next. */
  const lastKnown = new Map<string, PageSnapshot>();
  const knowPages = () => { for (const slide of currentSlides) lastKnown.set(slide.id, snapshotOf(slide)); };
  let applyingHistory = false;
  let historyOutput = "";
  $: if ((output?.id || "") !== historyOutput) { historyOutput = output?.id || ""; history.clear(); lastKnown.clear(); pageAliases.clear(); }
  $: if (currentSlide && !lastKnown.has(currentSlide.id)) lastKnown.set(currentSlide.id, snapshotOf(currentSlide));
  /** Called with a page's new state once it is saved: the previous one becomes an undo point. */
  function trackPage(slideId: string, next: { content?: Record<string, any>; styleOverrides?: Record<string, any> }) {
    const slide = currentSlides.find((item: any) => item.id === slideId);
    if (!slide) return;
    const before = lastKnown.get(slideId) ?? snapshotOf(slide);
    const after: PageSnapshot = { slideId, content: next.content ? clone(next.content) : before.content, styleOverrides: next.styleOverrides ? clone(next.styleOverrides) : before.styleOverrides };
    if (!applyingHistory && JSON.stringify(before) !== JSON.stringify(after)) history.record({ kind: "page", ...before });
    lastKnown.set(slideId, after);
  }
  /** What went wrong, in our words: a request that never arrived says "Failed to fetch" in the browser's. */
  const reason = (error: unknown, fallback: string) => (error instanceof Error && error.message && !(error instanceof TypeError) ? error.message : fallback);
  // One thing at a time: a step reads the state the one before it left (the design, the pages), and
  // that state arrives only after its save and the reload that follows. Whatever changes the pages
  // or the design waits in the same line as Ctrl+Z, so a key pressed while a page is still being
  // removed acts after it, on it, and not on the change before.
  let turns: Promise<unknown> = Promise.resolve();
  function inTurn<T>(task: () => Promise<T>): Promise<T> {
    const run = turns.then(tick).then(task);
    turns = run.catch(() => undefined);
    return run;
  }
  const applyHistory = (direction: "undo" | "redo"): Promise<void> => inTurn(() => runHistory(direction));
  async function runHistory(direction: "undo" | "redo"): Promise<void> {
    // The step for the other direction is known only once this one is done: it is filled in as it goes.
    const back: Extract<PageEdit, { kind: "batch" }> = { kind: "batch", steps: [] };
    const target = history[direction](() => back);
    if (!target) return;
    const left = singleSteps(target);
    const page = left.length === 1 && left[0].kind === "page" ? pageNow(left[0].slideId) : null;
    if (page) selectedSlideId = page.id;
    applyingHistory = true;
    try {
      // Several steps done as one go back last first.
      while (left.length) {
        const undone = await applyPageStep(left[left.length - 1]);
        left.pop();
        if (undone) back.steps.push(undone);
        await tick();
      }
    } catch (error) {
      // Refused: what is left of the step waits where it was, so the same key tries it again.
      history.putBack(direction, left.length === 1 ? left[0] : { kind: "batch", steps: left }, back.steps.length ? undefined : back);
      toast.error(reason(error, direction === "undo" ? "Urungkan belum tersimpan. Coba lagi." : "Ulangi belum tersimpan. Coba lagi."));
      return;
    } finally {
      applyingHistory = false;
    }
    // Nothing was left to do (a notice's Urungkan had done it already): the step before it, then.
    if (!back.steps.length) { history.drop(back); await runHistory(direction); }
  }

  /** Does one step and returns the step that takes it back (null: nothing was left to do). Throws when it is not stored; the pages are then as they were. */
  async function applyPageStep(target: SingleStep): Promise<PageEdit | null> {
    if (target.kind === "page") {
      // A page's text and look: shown at once, taken back when it is not stored.
      const slide = pageNow(target.slideId);
      if (!slide) return null;
      const url = `/api/slides/${slide.id}`, before = snapshotOf(slide), waiting = unsaved.has(url);
      const show = (state: PageSnapshot) => {
        const content = clone(state.content), styleOverrides = clone(state.styleOverrides);
        data = { ...data, slides: (data.slides || []).map((item: any) => (item.id === slide.id ? { ...item, content, styleOverrides } : item)) };
        lastKnown.set(slide.id, { slideId: slide.id, content: clone(content), styleOverrides: clone(styleOverrides) });
      };
      show(target);
      slideSaveStatus = "saving";
      const response = await send(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: target.content, styleOverrides: target.styleOverrides }) }).catch(() => null);
      if (!response?.ok) {
        show(before);
        if (!waiting) unsaved.delete(url);
        slideSaveStatus = unsaved.size ? "error" : "idle";
        throw new Error("Perubahan halaman belum tersimpan. Coba lagi.");
      }
      markOutputEdited();
      slideSaveStatus = "saved";
      window.setTimeout(() => { if (slideSaveStatus === "saved") slideSaveStatus = "idle"; }, 2000);
      return { kind: "page", ...before };
    }
    if (target.kind === "template") return applyDesignStep(target);
    if (target.kind === "removed" && target.done) return null;
    if (target.kind === "added" && (!pageNow(target.slideId) || currentSlides.length <= 1)) return null;
    // From here the pages are read from the server again: what is typed has to be there first.
    await storeTyped();
    if (target.kind === "order") {
      const now = orderNow(), wanted = orderToRestore(target.slideIds, now, pageAliases);
      if (same(wanted, now)) return null;
      await saveOrder(wanted);
      return { kind: "order", slideIds: now };
    }
    if (target.kind === "removed") {
      const id = await restoreSlide(target);
      target.done = true;
      pageAliases.set(target.oldId, id);
      selectedSlideId = id;
      return { kind: "added", slideId: id };
    }
    const entry = removedEntry(pageNow(target.slideId));
    await removeSlide(entry.oldId);
    return entry;
  }

  /** The design going back (or forward again): the template with its settings, a builder design's own copy, then each page's own look. */
  async function applyDesignStep(target: Extract<PageEdit, { kind: "template" }>): Promise<PageEdit | null> {
    if (layerDocFlush) await layerDocFlush();
    await tick();
    const now = templateStateNow();
    const looksOf = (state: typeof target) => state.pageStyles.flatMap((page) => { const slide = pageNow(page.id); return slide && !same(slide.styleOverrides, page.styleOverrides) ? [{ id: slide.id as string, styleOverrides: page.styleOverrides }] : []; });
    const saveDesign = (state: typeof target) => saveConfig(takenBack(state.config), state.templateId === output?.templateId ? undefined : state.templateId, state.name === output?.name ? undefined : state.name);
    const sameDesign = now.templateId === target.templateId && same(now.config, target.config);
    // Already taken back from a notice's Urungkan: this step is spent.
    if (sameDesign && !looksOf(target).length) return null;
    if (!sameDesign) { await storeTyped(); await saveDesign(target); await tick(); }
    try { await setPageStyles(looksOf(target)); }
    catch (error) {
      // Not half a design: what did get through goes back to how it was.
      await setPageStyles(looksOf(now)).catch(() => undefined);
      if (!sameDesign) await saveDesign(now).catch(() => undefined);
      throw error;
    }
    carouselTemplateMessage = "";
    markOutputEdited();
    await tick();
    knowPages();
    return now;
  }

  /**
   * Changes several pages (their look, their texts) as one undo step, shown once saved. Returns the
   * step (for the notice's Urungkan), or null when nothing changed.
   */
  const setPagesAsStep = (pages: Array<{ id: string; content?: Record<string, any>; styleOverrides?: Record<string, any> }>, failure: string): Promise<PageEdit | null> => inTurn(async () => {
    const steps: PageEdit[] = [];
    const saved = new Map<string, Record<string, any>>();
    let failed = false;
    for (const { id, ...patch } of pages) {
      const slide = currentSlides.find((item: any) => item.id === id);
      if (!slide || Object.entries(patch).every(([key, value]) => same(slide[key], value))) continue;
      const url = `/api/slides/${id}`, waiting = unsaved.has(url);
      const response = await send(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) }).catch(() => null);
      // Not shown when it is not stored, so nothing on the screen is waiting for it.
      if (!response?.ok) { if (!waiting) unsaved.delete(url); failed = true; break; }
      steps.push({ kind: "page", ...snapshotOf(slide) });
      saved.set(id, patch);
      lastKnown.set(id, snapshotOf({ ...slide, ...patch }));
    }
    if (saved.size) {
      data = { ...data, slides: (data.slides || []).map((slide: any) => (saved.has(slide.id) ? { ...slide, ...saved.get(slide.id) } : slide)) };
      markOutputEdited();
    }
    // What was saved before a failure is still one step, so it can be taken back.
    const entry: PageEdit | null = steps.length ? { kind: "batch", steps } : null;
    if (entry) history.record(entry, true);
    if (failed) throw new Error(failure);
    return entry;
  });
  /** Urungkan in a notice: the step itself while it is still the last one. */
  const undoStepAction = (entry: PageEdit | null) => (entry ? { action: { label: "Urungkan", onClick: () => {
    if (history.peek() === entry) void applyHistory("undo");
    else toast.info("Sudah ada perubahan lain sesudahnya. Pakai Ctrl+Z untuk mundur selangkah demi selangkah.");
  } } } : {});

  // Salin gaya / Tempel gaya: the open page's look, onto the picked pages (or the open one).
  let copiedLook: { type: string; styleOverrides: Record<string, any> } | null = null;
  $: canCopyLook = Boolean(currentSlide) && !isLayers && !isRanking && !isComposition;
  function copyLook() {
    if (!currentSlide || !canCopyLook) return;
    copiedLook = { type: currentSlide.templateSlideType, styleOverrides: clone(currentSlide.styleOverrides) };
    toast(`Gaya halaman ${slideIndex + 1} disalin`, { description: currentSlides.length > 1 ? "Pilih halaman lain, lalu Tempel gaya (Ctrl+Alt+V)." : undefined });
  }
  async function pasteLook() {
    if (!copiedLook || !canCopyLook || applyingBranding) return;
    const look = copiedLook;
    const targets = currentSlides.filter((slide: any) => (pickedIds.length ? pickedIds.includes(slide.id) : slide.id === selectedSlideId));
    applyingBranding = true;
    try {
      const entry = await setPagesAsStep(targets.map((slide: any) => ({ id: slide.id, styleOverrides: lookOnto(look.styleOverrides, slide.styleOverrides, slide.templateSlideType === look.type) })), "Gaya belum tersimpan di semua halaman. Coba lagi.");
      if (entry) toast.success(targets.length > 1 ? `Gaya ditempel di ${targets.length} halaman` : "Gaya ditempel", undoStepAction(entry));
      else toast.info("Gayanya sudah sama.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gaya belum tersimpan di semua halaman. Coba lagi.");
    } finally {
      applyingBranding = false;
    }
  }

  /** Keys on the editor (not in a field or a dialog): ← → change page, Ctrl+Z / Ctrl+Shift+Z undo / redo, Ctrl+D duplicates. */
  function onEditorKey(event: KeyboardEvent) {
    if (!outsideTextInput(event)) return;
    const change = historyKey(event);
    if (change) { event.preventDefault(); void applyHistory(change); return; }
    if ((event.ctrlKey || event.metaKey) && event.altKey && (event.key.toLowerCase() === "c" || event.key.toLowerCase() === "v")) {
      if (canCopyLook) { event.preventDefault(); if (event.key.toLowerCase() === "c") copyLook(); else void pasteLook(); }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "d") {
      if (currentSlide && !singlePage) { event.preventDefault(); void handleDuplicateSlide(currentSlide.id); }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "ArrowLeft") { event.preventDefault(); selectAdjacentSlide(-1); }
    else if (event.key === "ArrowRight") { event.preventDefault(); selectAdjacentSlide(1); }
  }

  // Filmstrip: each thumbnail is a live document, so only the cards near the strip's view get one.
  // Page pictures for the strip: drawn from each visible page's document, redrawn when it changes.
  const thumbnails = createPageThumbnails();
  const thumbUrls = thumbnails.urls;
  onDestroy(() => thumbnails.destroy());
  // A design change still waiting for its moment is saved when the editor closes.
  onDestroy(() => { if (layerDocFlush) void layerDocFlush(); });
  $: thumbCanvas = isRanking ? { width: rankingFormat.width, height: rankingFormat.height } : layerSize ? layerSize : templateSize && templateSize.height !== 1350 ? templateSize : { width: 1080, height: 1350 };
  $: if (design && output) {
    const known = new Set(currentSlides.map((slide: any) => slide.id));
    for (const id of $thumbUrls.keys()) if (!known.has(id)) thumbnails.forget(id);
    for (const slide of currentSlides) if (visibleThumbs.has(slide.id)) thumbnails.request(slide.id, previewDocumentHtml(editorialInput(slide), $workspaceBrand), thumbCanvas.width, thumbCanvas.height);
  }
  let visibleThumbs = new Set<string>();
  function setThumbVisible(id: string, visible: boolean) {
    if (visible === visibleThumbs.has(id)) return;
    const next = new Set(visibleThumbs);
    if (visible) next.add(id); else next.delete(id);
    visibleThumbs = next;
  }

  function slideTypeLabel(type: string) {
    return SLIDE_TYPE_LABELS[type] || type;
  }
  /** A slide's label: its builder page design's name, else its layout. */
  $: slideLabel = (slide: any) => layerDoc ? layerDocPage(layerDoc, slide?.content?.layerPage).name : slideTypeLabel(slide?.templateSlideType);

  function slideImageUrl(slide: any): string {
    const value = slide?.content?.image;
    if (!value) return "";
    if (String(value).startsWith("http") || String(value).startsWith("/")) return value;
    const asset = assets.find((item: any) => item.id === value);
    return asset ? `/api/storage/${asset.storageKey}` : "";
  }

  /** A page's texts under the names the canvas looks for (typing in place finds the panel field by them). */
  function canvasTexts(slide: any): Record<string, unknown> {
    const input = editorialInput(slide) as Record<string, any>;
    const extras = Object.fromEntries(Object.entries(slide?.content || {}).filter(([key]) => /^extra[1-8]$/.test(key)));
    return { headline: input.headline, category: input.category, source: input.source, subtitle: input.summary, ...extras };
  }
  function editorialInput(slide: any) {
    // Slide position for designs that number their slides (Bincang carousel: "2/5", "01").
    const index = currentSlides.findIndex((item: any) => item.id === slide.id);
    // A page drawn outside the strip (a template or page card) keeps its own content.
    const { content, ...place } = index < 0 ? { content: slide.content } : pageContext(design || undefined, currentSlides, index, previewOutput?.config);
    return { ...editorialInputFor(design!, index < 0 ? slide : { ...slide, content }, previewOutput, assets), slideNumber: index + 1, slideCount: currentSlides.length, ...place };
  }

  // --- Inspector ---
  let activePanel = "text";
  /** Desktop inspector shows Teks and Media & Gaya side by side. */
  const inspectorTabs = [
    { id: "template", label: "Template" },
    { id: "text", label: "Teks" },
    { id: "design", label: "Media & Gaya" },
  ];
  /** The canvas' size cap (1 = 360 px wide); it never grows past the stage. Besar fills the stage on a laptop. */
  let carouselZoom = 1.5;

  // --- Saving ---
  let slideSaveStatus: "idle" | "saving" | "saved" | "error" = "idle";
  let slideContentSave: Promise<unknown> = Promise.resolve();
  let slideSaveRevision = 0;

  /** Page saves that did not reach the server (by address); a later save of the same page clears it. */
  const unsaved = new Set<string>();
  /**
   * The one queue for this editor's writes (pages, their looks, the output's design): each runs after
   * the one before it, so they are stored in the order they were made and a render waits for all of them.
   */
  function queued<T>(task: () => Promise<T>, key = ""): Promise<T> {
    const run = slideContentSave.catch(() => undefined).then(task);
    slideContentSave = run;
    if (key) void run.then(() => unsaved.delete(key), () => unsaved.add(key));
    return run;
  }
  /** A write to the server, through the queue. A page PATCH that fails is remembered until that page is saved or deleted. */
  function send(url: string, init: RequestInit): Promise<Response> {
    const run = queued(() => fetch(url, init));
    const page = init.method === "PATCH" || init.method === "DELETE";
    if (page) void run.then((response) => { if (response.ok) unsaved.delete(url); else if (init.method === "PATCH") unsaved.add(url); }, () => { if (init.method === "PATCH") unsaved.add(url); });
    return run;
  }
  const saveConfig = (...args: Parameters<typeof onSaveOutputConfig>) => queued(() => onSaveOutputConfig(...args));

  /** Every queued write done, and what did not get through sent once more (not for pages in `leaving`). True when all of it is stored. */
  async function storeRest(leaving: string[] = []): Promise<boolean> {
    await slideContentSave.catch(() => undefined);
    const waiting = () => [...unsaved].filter((url) => !leaving.some((id) => url === `/api/slides/${id}`));
    for (const url of waiting()) {
      const slide = currentSlides.find((item: any) => url === `/api/slides/${item.id}`);
      // A page that is gone has nothing left to save.
      if (!slide) { unsaved.delete(url); continue; }
      await send(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: slide.content, styleOverrides: slide.styleOverrides || {} }) }).catch(() => null);
    }
    if (!unsaved.size && slideSaveStatus === "error") { markOutputEdited(); slideSaveStatus = "saved"; }
    return waiting().length === 0;
  }
  /** "Simpan lagi" in the note about a save that failed. */
  async function saveAgain() {
    if (!(await storeRest())) toast.error("Masih belum tersimpan. Periksa koneksi, lalu coba lagi.");
  }
  /** Before the pages are read from the server again: what is typed has to be there, or its older text would come back. */
  async function storeTyped(leaving: string[] = []): Promise<void> {
    if (!(await storeRest(leaving))) throw new Error("Perubahan terakhir belum tersimpan. Periksa koneksi, lalu coba lagi.");
  }

  /**
   * Resolves once every queued write is done: true when all of it is stored, false when a page
   * could not be saved (the page then refuses to render what is not on the server).
   */
  export async function pendingSave(): Promise<boolean> {
    // A design change still waiting for its moment is saved now.
    if (layerDocFlush) await layerDocFlush();
    return storeRest();
  }

  /** The server moves a rendered output back to "ready" on every slide edit; mirror it so the stale state shows immediately. */
  function markOutputEdited() {
    if (output?.status !== "rendered") return;
    data = { ...data, outputs: (data.outputs || []).map((item: any) => item.id === output.id ? { ...item, status: "ready" } : item) };
  }

  /** "Kapital": capitalizes the first letter of every word in a title field. */

  function updateSlideField(key: string, value: string) {
    if (!currentSlide) return;
    currentSlide.content = { ...currentSlide.content, [key]: value };
    void handleUpdateSlideContent();
  }

  async function handleUpdateSlideContent() {
    if (!currentSlide) return;
    const nextContent = { ...currentSlide.content };
    const slideId = currentSlide.id;
    trackPage(slideId, { content: nextContent });
    data = { ...data, slides: (data.slides || []).map((slide: any) => slide.id === slideId ? { ...slide, content: nextContent } : slide) };
    const revision = ++slideSaveRevision;
    slideSaveStatus = "saving";
    slideContentSave = queued(async () => {
      const response = await fetch(`/api/slides/${slideId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: nextContent }),
      });
      if (!response.ok) throw new Error("Gagal menyimpan isi halaman");
      // The save changed the caption's "Sumber gambar" line (a web picture was put in or taken out).
      const saved = await response.json().catch(() => null);
      if (saved?.caption?.id) data = { ...data, captions: (data.captions || []).map((caption: any) => caption.id === saved.caption.id ? saved.caption : caption) };
    }, `/api/slides/${slideId}`);
    try {
      await slideContentSave;
      markOutputEdited();
      if (revision === slideSaveRevision) slideSaveStatus = "saved";
      window.setTimeout(() => { if (revision === slideSaveRevision && slideSaveStatus === "saved") slideSaveStatus = "idle"; }, 2000);
    } catch {
      if (revision === slideSaveRevision) slideSaveStatus = "error";
    }
  }

  async function handleUpdateSlideStyle(styleOverrides: any) {
    if (!currentSlide) return;
    const slideId = currentSlide.id;
    trackPage(slideId, { styleOverrides });
    data = { ...data, slides: (data.slides || []).map((slide: any) => slide.id === slideId ? { ...slide, styleOverrides } : slide) };
    // JSON, not structuredClone: nested parts of the page data are reactive proxies, which it refuses.
    const patch = clone(styleOverrides);
    const revision = ++slideSaveRevision;
    slideSaveStatus = "saving";
    slideContentSave = queued(async () => {
      const response = await fetch(`/api/slides/${slideId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ styleOverrides: patch }),
      });
      if (!response.ok) throw new Error("Gaya halaman gagal disimpan");
    }, `/api/slides/${slideId}`);
    try { await slideContentSave; markOutputEdited(); if (revision === slideSaveRevision) slideSaveStatus = "saved"; }
    catch { if (revision === slideSaveRevision) slideSaveStatus = "error"; }
  }

  function swapNewsNewImages(left: "image" | "secondaryImage" | "tertiaryImage", right: "image" | "secondaryImage" | "tertiaryImage") {
    if (!currentSlide) return;
    const cropPrefix = (key: typeof left) => key === "image" ? "" : key.replace("Image", "");
    const leftPrefix = cropPrefix(left);
    const rightPrefix = cropPrefix(right);
    [currentSlide.content[left], currentSlide.content[right]] = [currentSlide.content[right] || "", currentSlide.content[left] || ""];
    for (const axis of ["CropX", "CropY"]) {
      const leftKey = `${leftPrefix}${leftPrefix ? axis : axis.charAt(0).toLowerCase() + axis.slice(1)}`;
      const rightKey = `${rightPrefix}${rightPrefix ? axis : axis.charAt(0).toLowerCase() + axis.slice(1)}`;
      [currentSlide.content[leftKey], currentSlide.content[rightKey]] = [currentSlide.content[rightKey] ?? 50, currentSlide.content[leftKey] ?? 50];
    }
    void handleUpdateSlideContent();
  }

  // --- Slide structure ---
  // --- "Tambah halaman": a gallery of the layouts this template offers ---
  let addSlideOpen = false;
  let addingSlide = false;
  // Only the layouts the template knows, as the server checks them (contentEngine.addSlide): a
  // template with a cover only (Tweet, Kartu Fakta) offers no page to add.
  $: templateSlideTypes = templateRegistry.get(output?.templateId || "editorial-v1")?.slideTypes || {};
  $: addSlideLayouts = SLIDE_LAYOUTS.filter((layout) => (layout.type !== "fullImage" || supportsFullImage) && layout.type in templateSlideTypes);
  $: canAddPage = !singlePage && (isLayers ? layerPages.length > 0 : addSlideLayouts.length > 0);
  // One page and no way to add another (Kutipan, Tweet, Kartu Fakta, Ranking List, a single image):
  // a strip of one thumbnail says nothing, and the canvas takes its room.
  $: showFilmstrip = currentSlides.length > 1 || canAddPage;
  // Previews only while the gallery is open: each is a live document.
  // Builder designs: one choice per page design of the template.
  $: addSlideChoices = addSlideOpen && isLayers ? layerPages.map((page) => ({
    type: `layer:${page.id}`, label: page.name, description: "Desain halaman dari template",
    input: currentSlide ? editorialInput({ id: `preview-${page.id || "main"}`, templateSlideType: "cover", content: { ...currentSlide.content, layerPage: page.id }, styleOverrides: {} }) : null,
  })) : addSlideOpen ? addSlideLayouts.map((layout) => ({
    type: layout.type, label: layout.label, description: layout.description, group: layout.group,
    // Each picture shows the look the new page will get (newPageLook), not the open page's own sizes and colours.
    input: design && currentSlide ? editorialInput({ id: `preview-${layout.type}`, templateSlideType: layout.type, content: previewSeed(layout.seed(currentSlide.content || {}), layout.type), styleOverrides: newPageLook(currentSlide.styleOverrides) ?? (currentSlide.styleOverrides || {}) }) : null,
  })) : [];

  /** Gallery pictures only: sample words where the new page starts empty, so each layout reads as itself. */
  function previewSeed(content: Record<string, any>, type = "") {
    return {
      ...content,
      // Picture pages show their split with the open page's photo twice.
      ...(isCleanPhotoPage(type) && content.image && !content.secondaryImage ? { secondaryImage: content.image } : {}),
      // Rekap foto shows its mosaic: the open page's photo in all four places.
      ...(type === "eventRecap" && content.image ? { tertiaryImage: content.tertiaryImage || content.image, quaternaryImage: content.quaternaryImage || content.image, heading: content.heading || "Rekap malam **konser**" } : {}),
      ...("heading" in content && !content.heading ? { heading: "Judul halaman" } : {}),
      ...("body" in content && !content.body ? { body: "Isi singkat halaman ini, satu atau dua kalimat." } : {}),
      ...("quote" in content && !content.quote ? { quote: "Kutipan singkat tampil di sini", author: "Nama" } : {}),
      // The clean design's own pages read as themselves (after the generic words above).
      ...(type === "textPhotos" && !content.heading ? { heading: "Teks singkat di atas **gambar**" } : {}),
      ...(type === "eventCover" ? { heading: content.heading || "Nama **Event** 2026", eventDate: content.eventDate || "1–3 November", eventPlace: content.eventPlace || "Nama venue" } : {}),
      ...(type === "eventMoment" ? { momentLabel: content.momentLabel || "Hari 1 · 19.40", heading: content.heading || "Momen paling **seru** hari ini." } : {}),
      ...(type === "eventStats" ? { heading: content.heading || "Hari pertama dalam **angka**", stats: [{ value: "12.400", label: "pengunjung" }, { value: "86", label: "booth" }], body: "" } : {}),
      ...(type === "eventSpotlight" ? { image: content.image || currentSlide?.content?.image || "", heading: content.heading || "Nama cosplayer", body: content.body || "Cosplay karakter dari judul favorit.", handle: content.handle || "@akun" } : {}),
      ...(type === "eventRundown" ? { heading: content.heading || "Rundown hari 1", body: content.body || "10.00 Pintu dibuka\n13.00 Lomba cosplay\n16.00 Meet & greet\n19.00 Konser penutup" } : {}),
      ...(type === "product" ? { image: content.image || currentSlide?.content?.image || "", heading: content.heading || "Nama produk", body: content.body || "Deskripsi singkat produk, satu atau dua kalimat.", productInfo: content.productInfo || "Rp 249.000" } : {}),
    };
  }

  const newPageLook = (styleOverrides: Record<string, any> | undefined) => pageLookForNewPage(design, styleOverrides);
  const jsonHeaders = { "Content-Type": "application/json" };
  /** A page more on the server; its id, or why there is none. */
  async function postPage(url: string, failure: string, body?: object): Promise<string> {
    const response = await send(url, { method: "POST", ...(body ? { headers: jsonHeaders, body: JSON.stringify(body) } : {}) });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.slide?.id) throw new Error(payload?.message || payload?.error || failure);
    return payload.slide.id as string;
  }
  async function handleAddSlide(slideType: string) {
    const layout = SLIDE_LAYOUTS.find((item) => item.type === slideType);
    addingSlide = true;
    try {
      await inTurn(async () => {
        await storeTyped();
        // Kutipan + Gambar and Judul Foto: the new page starts with the open page's look (logo, colours,
        // frames, corners), without its title size and element positions. The Stiker kit: its page
        // choices and fonts (kitLookForNewPage), since its text sizes and colours suit one kind of page.
        const look = newPageLook(currentSlide?.styleOverrides);
        const id = await postPage(`/api/outputs/${output.id}/slides`, "Halaman belum bisa ditambahkan. Coba lagi.", {
          ...(slideType.startsWith("layer:")
            // A builder page keeps the category and source of the open page; the title starts empty.
            ? { templateSlideType: "cover", content: { badge: currentSlide?.content?.badge || "", source: currentSlide?.content?.source || "", title: "", subtitle: "", image: "", cropX: 50, cropY: 50, layerPage: slideType.slice(6) } }
            : { templateSlideType: slideType, content: layout ? layout.seed(currentSlide?.content || {}) : {} }),
          insertAfterSlideId: selectedSlideId || undefined,
          ...(look && Object.keys(look).length ? { styleOverrides: look } : {}),
        });
        addSlideOpen = false;
        await invalidateAll();
        selectedSlideId = id;
        history.record({ kind: "added", slideId: id }, true);
      });
    } catch (error) {
      toast.error(reason(error, "Halaman belum bisa ditambahkan. Coba lagi."));
    } finally {
      addingSlide = false;
    }
  }

  async function handleDuplicateSlide(slideId: string) {
    try {
      await inTurn(async () => {
        await storeTyped();
        const id = await postPage(`/api/slides/${slideId}/duplicate`, "Halaman gagal diduplikat. Coba lagi.");
        await invalidateAll();
        selectedSlideId = id;
        history.record({ kind: "added", slideId: id }, true);
      });
    } catch (error) {
      toast.error(reason(error, "Halaman gagal diduplikat. Coba lagi."));
    }
  }

  let deletingSlideId = "";
  async function handleDeleteSlide(slideId: string) {
    if (deletingSlideId || currentSlides.length <= 1) return;
    deletingSlideId = slideId;
    try {
      // Undo over confirm (DESIGN.md, Destructive actions): the page goes at once; Ctrl + Z or the
      // notice's Urungkan brings it back where it was, with its text, pictures and look.
      await inTurn(async () => {
        const index = currentSlides.findIndex((slide: any) => slide.id === slideId);
        if (index < 0 || currentSlides.length <= 1) return;
        await storeTyped([slideId]);
        const entry = removedEntry(currentSlides[index]);
        await removeSlide(slideId);
        history.record(entry, true);
        toast(`Halaman ${index + 1} dihapus`, { action: { label: "Urungkan", onClick: () => { void undoRemoval(entry); } } });
      });
    } catch (error) {
      toast.error(reason(error, "Halaman gagal dihapus. Coba lagi."));
    } finally {
      deletingSlideId = "";
    }
  }

  /** Removes a page and shows the pages that are left. */
  async function removeSlide(slideId: string) {
    const res = await send(`/api/slides/${slideId}`, { method: "DELETE" });
    if (!res.ok) {
      const result = await res.json().catch(() => ({}));
      throw new Error(result.error || "Halaman gagal dihapus. Coba lagi.");
    }
    await invalidateAll();
  }
  /** Urungkan in the notice of a delete: the same step as Ctrl + Z while it is the last one, else only these pages come back. */
  async function undoRemoval(entry: PageEdit) {
    if (history.peek() === entry) { await applyHistory("undo"); return; }
    await inTurn(async () => {
      applyingHistory = true;
      try { for (const step of singleSteps(entry).reverse()) { await applyPageStep(step); await tick(); } }
      catch (error) { toast.error(reason(error, "Halaman tidak bisa dikembalikan. Coba lagi.")); }
      finally { applyingHistory = false; }
    });
  }

  // Several pages picked in the strip (Ctrl or Shift + click): duplicate or delete them together.
  let pickedIds: string[] = [];
  let pickAnchor = "";
  $: {
    const here = new Set(currentSlides.map((slide: any) => slide.id));
    const kept = pickedIds.filter((id) => here.has(id));
    // The open page is always among the picked ones; opening another page some other way starts over.
    const next = selectedSlideId && !kept.includes(selectedSlideId) ? [selectedSlideId] : kept;
    if (next.length !== pickedIds.length || next.some((id, index) => id !== pickedIds[index])) pickedIds = next;
  }
  function pickPage(event: MouseEvent, id: string) {
    const mode = singlePage ? "one" : event.shiftKey ? "range" : event.ctrlKey || event.metaKey ? "toggle" : "one";
    const next = pickPages(pickedIds.length ? pickedIds : [selectedSlideId], orderNow(), id, pickAnchor || selectedSlideId, mode);
    pickedIds = next.selection;
    pickAnchor = next.anchor;
    selectedSlideId = next.selection.includes(id) ? id : next.selection.includes(selectedSlideId) ? selectedSlideId : next.selection[0];
  }
  let pickBusy = false;
  async function deletePicked() {
    if (pickBusy) return;
    pickBusy = true;
    const steps: PageEdit[] = [];
    try {
      await inTurn(async () => {
        const ids = orderNow().filter((id) => pickedIds.includes(id));
        if (ids.length < 2 || ids.length >= currentSlides.length) return;
        await storeTyped(ids);
        try {
          for (const id of ids) {
            const slide = currentSlides.find((item: any) => item.id === id);
            if (!slide) continue;
            // Taken where the page is now, after the ones before it went: undo puts them back last first.
            const entry = removedEntry(slide);
            await removeSlide(id);
            steps.push(entry);
            await tick();
          }
        } finally {
          // What went before a failure is still one step.
          if (steps.length) {
            const entry: PageEdit = { kind: "batch", steps };
            history.record(entry, true);
            toast(steps.length > 1 ? `${steps.length} halaman dihapus` : "Halaman dihapus", { action: { label: "Urungkan", onClick: () => { void undoRemoval(entry); } } });
          }
        }
      });
    } catch (error) {
      toast.error(reason(error, "Halaman gagal dihapus. Coba lagi."));
    } finally {
      pickBusy = false;
    }
  }
  async function duplicatePicked() {
    if (pickBusy) return;
    pickBusy = true;
    const made: string[] = [];
    try {
      await inTurn(async () => {
        const ids = orderNow().filter((id) => pickedIds.includes(id));
        if (ids.length < 2) return;
        await storeTyped();
        // Together after the last page picked, in the same order (one page: right after it).
        try { for (const id of ids) made.push(await postPage(`/api/slides/${id}/duplicate`, "Halaman gagal diduplikat. Coba lagi.", { insertAfterSlideId: made.at(-1) ?? ids[ids.length - 1] })); }
        finally {
          await invalidateAll();
          if (made.length) history.record({ kind: "batch", steps: made.map((slideId) => ({ kind: "added", slideId })) }, true);
          await tick();
        }
      });
    } catch (error) {
      toast.error(reason(error, "Halaman gagal diduplikat. Coba lagi."));
    } finally {
      pickBusy = false;
    }
    if (!made.length) return;
    pickedIds = made;
    pickAnchor = made[0];
    selectedSlideId = made[0];
    toast(`${made.length} halaman diduplikat`);
  }

  /** The page is added again where it was, as it was (one request, so all of it or nothing). Its new id. */
  async function restoreSlide(step: Extract<PageEdit, { kind: "removed" }>): Promise<string> {
    const after = pageBefore(step.before, orderNow(), pageAliases);
    const id = await postPage(`/api/outputs/${output.id}/slides`, "Halaman tidak bisa dikembalikan. Coba lagi.", { ...step.page, ...(after ? { insertAfterSlideId: after } : {}), restore: true });
    await invalidateAll();
    toast("Halaman dikembalikan.", { id: "page-restored" });
    return id;
  }

  /** Saves pages' own looks (styleOverrides) and shows what is stored; throws when one is not. */
  async function setPageStyles(pages: Array<{ id: string; styleOverrides: Record<string, any> }>) {
    const saved = new Map<string, Record<string, any>>();
    for (const page of pages) {
      const url = `/api/slides/${page.id}`, waiting = unsaved.has(url);
      const response = await send(url, { method: "PATCH", headers: jsonHeaders, body: JSON.stringify({ styleOverrides: page.styleOverrides }) }).catch(() => null);
      if (!response?.ok) { if (!waiting) unsaved.delete(url); break; }
      saved.set(page.id, page.styleOverrides);
    }
    if (saved.size) data = { ...data, slides: (data.slides || []).map((slide: any) => (saved.has(slide.id) ? { ...slide, styleOverrides: saved.get(slide.id) } : slide)) };
    if (saved.size < pages.length) throw new Error("Gaya halaman gagal disimpan. Coba lagi.");
  }

  /** Shows the pages in this order at once, then saves it. */
  async function saveOrder(ids: string[]) {
    const place = new Map(ids.map((id, index) => [id, index + 1]));
    data = { ...data, slides: (data.slides || []).map((slide: any) => (place.has(slide.id) ? { ...slide, position: place.get(slide.id) } : slide)) };
    const response = await send(`/api/outputs/${output.id}/slides/reorder`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slideIds: ids }) });
    await invalidateAll();
    if (!response.ok) throw new Error("Urutan halaman gagal disimpan. Coba lagi.");
  }
  /** A new order of the pages (a drag in the strip, the move buttons): one undo step. */
  async function reorderSlides(ids: string[]) {
    if (same(ids, orderNow())) return;
    try {
      await inTurn(async () => {
        // Pages that came or went while this waited keep their place after the ones named.
        const before = orderNow(), wanted = orderToRestore(ids, before, pageAliases);
        if (same(wanted, before)) return;
        await storeTyped();
        await saveOrder(wanted);
        history.record({ kind: "order", slideIds: before }, true);
      });
    } catch (error) {
      toast.error(reason(error, "Urutan halaman gagal disimpan. Coba lagi."));
    }
  }
  const handleMoveSlide = (index: number, direction: "up" | "down") => reorderSlides(movePage(orderNow(), index, direction === "up" ? index - 1 : index + 1));

  // The strip: a page is dragged to its new place with a mouse or a pen (a finger scrolls the
  // strip; the ‹ › buttons above the preview move a page there), or moved with Alt + ← →.
  let stripList: HTMLDivElement;
  let stripDrag: Pressed<{ from: number; to: number; mark: number }> | null = null;
  function startStripDrag(event: PointerEvent, index: number) {
    if (event.button !== 0 || event.pointerType === "touch" || singlePage || currentSlides.length < 2 || !stripList) return;
    // No preventDefault: the press still focuses the page's button, and a press that does not travel is a click.
    stripDrag = pressStart({ pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, currentTarget: event.currentTarget }, stripList, { from: index, to: index, mark: 0 }, stripList.getBoundingClientRect().width);
  }
  function moveStripDrag(event: PointerEvent) {
    if (!stripDrag || !pressTravel(stripDrag, event)) return;
    const bounds = stripList.getBoundingClientRect();
    // Near an end the strip scrolls on, so a page can go further than what is in view.
    if (event.clientX < bounds.left + 32) stripList.scrollLeft -= 14;
    else if (event.clientX > bounds.right - 32) stripList.scrollLeft += 14;
    const cards = Array.from(stripList.querySelectorAll<HTMLElement>(".carousel-slide-card")).map((card) => { const rect = card.getBoundingClientRect(); return { left: rect.left, width: rect.width }; });
    const to = dropIndex(cards, event.clientX, stripDrag.from);
    const others = cards.filter((_, index) => index !== stripDrag!.from);
    const gap = cards.length > 1 ? Math.max(0, cards[1].left - cards[0].left - cards[0].width) : 0;
    const edge = to < others.length ? others[to].left - gap / 2 : others[others.length - 1].left + others[others.length - 1].width + gap / 2;
    stripDrag = { ...stripDrag, to, mark: edge - bounds.left + stripList.scrollLeft };
  }
  function endStripDrag(event: PointerEvent) {
    if (!stripDrag || event.pointerId !== stripDrag.pointerId) return;
    const done = stripDrag;
    stripDrag = null;
    if (done.moved && event.type === "pointerup" && done.to !== done.from) void reorderSlides(movePage(orderNow(), done.from, done.to));
  }
  function stripKey(event: KeyboardEvent, index: number) {
    if (!event.altKey || event.ctrlKey || event.metaKey || singlePage) return;
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    void reorderSlides(movePage(orderNow(), index, index + step));
  }

  // --- Template ---
  let isChangingCarouselTemplate = false;
  let carouselTemplateMessage = "";
  let carouselTemplateError = false;

  async function selectCarouselTemplate(nextTemplateId: string) {
    if (isChangingCarouselTemplate || !nextTemplateId || nextTemplateId === selectedTemplateValue) return;
    const template = carouselTemplateOptions.find((item) => item.id === nextTemplateId);
    if (!template) return;
    const layerTemplateId = nextTemplateId.startsWith("layer:") ? nextTemplateId.slice(6) : "";
    isChangingCarouselTemplate = true;
    carouselTemplateMessage = "";
    carouselTemplateError = false;
    try {
      await inTurn(async () => {
        // A change to a builder design that was still on its way is saved first: it is part of what Ctrl+Z brings back.
        if (layerDocFlush) { await layerDocFlush(); await tick(); }
        await storeTyped();
        const currentConfig = output.config || {};
        const generatedOutputNames = [...IMAGE_DESIGNS.map((definition) => definition.name), ...layerTemplates.map((item) => item.name), currentConfig.layerTemplateName]
          .filter(Boolean).flatMap((name) => [`Gambar Tunggal: ${name}`, `Carousel: ${name}`]);
        const nextOutputName = generatedOutputNames.includes(output.name)
          ? `${currentImageMode === "single" ? "Gambar Tunggal" : "Carousel"}: ${template.label}`
          : undefined;
        const preservedConfig = Object.fromEntries(
          ["imageMode", "variantId", "sourceAssetIds", "aiSynced"].filter((key) => currentConfig[key] !== undefined).map((key) => [key, currentConfig[key]])
        );
        // Each page's own look belongs to the template it was made in (its layout keys would even keep
        // the old layout): the pages start from the new template, and Urungkan puts their look back.
        const undoPoint = templateStateNow();
        const looks = undoPoint.pageStyles.filter((page) => Object.keys(page.styleOverrides).length);
        try {
          await setPageStyles(looks.map(({ id }) => ({ id, styleOverrides: {} })));
          // A builder design: the server copies the document from the workspace's template.
          if (layerTemplateId) await saveConfig({ ...preservedConfig, imageTemplateId: LAYERS_TEMPLATE_ID, layerTemplateId, autoGenerated: false }, LAYERS_TEMPLATE_ID, nextOutputName);
          else await saveConfig({
            ...getBuiltInTemplateDefaults(nextTemplateId),
            ...(template.defaultConfig || {}),
            ...preservedConfig,
            imageTemplateId: nextTemplateId,
            autoGenerated: false,
          }, nextTemplateId, nextOutputName);
        } catch (error) {
          // The switch did not happen: the pages keep the look they had.
          await tick();
          await setPageStyles(looks.filter((page) => !same(pageNow(page.id)?.styleOverrides, page.styleOverrides))).catch(() => undefined);
          throw error;
        }
        history.record(undoPoint, true);
        await tick();
        knowPages();
        carouselTemplateMessage = `Template diubah ke ${template.label}. Isi halaman tetap tersimpan.`;
        toast(`Template diganti ke ${template.label}`, { description: "Teks dan gambar tetap. Gaya mengikuti template baru.", ...undoStepAction(undoPoint) });
      });
    } catch (error) {
      carouselTemplateError = true;
      carouselTemplateMessage = reason(error, "Gagal mengganti template.");
    } finally {
      isChangingCarouselTemplate = false;
    }
  }

  /** Builder designs: take the template's latest saved version (texts and images stay). */
  let refreshingLayer = false;
  async function refreshLayerDesign(undoPoint: PageEdit) {
    if (!isLayers || refreshingLayer) return;
    refreshingLayer = true;
    try {
      await inTurn(async () => {
        await storeTyped();
        await saveConfig({ ...(output.config || {}), refreshLayerDoc: true }, LAYERS_TEMPLATE_ID);
        history.record(undoPoint, true);
        toast("Desain kembali ke versi terbaru template.", undoStepAction(undoPoint));
      });
    } catch (error) {
      toast.error(reason(error, "Desain gagal diperbarui."));
    } finally {
      refreshingLayer = false;
    }
  }

  let isSavingCarouselDefault = false;
  async function saveCarouselDefault() {
    if (!output?.templateId || !currentSlide) return;
    // A builder design is saved as the builder template it came from (the page decides where: templateDefaultTarget).
    const description = isLayers && layerSource
      ? `Desain konten ini disimpan sebagai template “${layerSource.name}”. Konten baru yang memakai template itu mengikuti desain ini; konten yang sudah ada tidak berubah.`
      : "Gaya halaman ini dipakai untuk konten baru yang memakai template ini.";
    if (!(await confirmAction({ title: "Jadikan default template?", description, confirmLabel: "Simpan default" }))) return;
    isSavingCarouselDefault = true;
    try {
      if (isLayers) {
        await pendingSave();
        await onSaveTemplateDefault(output.templateId, { ...(output.config || {}), layerDoc: layerDoc ?? output.config?.layerDoc });
        toast.success("Default template tersimpan untuk konten baru.");
        return;
      }
      // Page styles live on the slide as editorial keys (headline, byline, backgroundColor…);
      // the template default only keeps them under editorialStyle, so nest them there.
      const { variantId, editorialStyle: nestedStyle, ...pageStyle } = currentSlide.styleOverrides || {};
      const config = output.config || {};
      await onSaveTemplateDefault(output.templateId, {
        ...config,
        ...(variantId ? { variantId } : {}),
        editorialStyle: { ...(config.editorialStyle || {}), ...(nestedStyle || {}), ...pageStyle },
      });
      toast.success("Default template tersimpan untuk konten baru.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan default. Coba lagi.");
    } finally {
      isSavingCarouselDefault = false;
    }
  }

  // --- Brand kit: output editorialStyle plus every page that has its own style; one undo ---
  let brandKitPicker: BrandKitApply;
  async function saveSlideStyles(styles: Map<string, any>) {
    data = { ...data, slides: (data.slides || []).map((slide: any) => styles.has(slide.id) ? { ...slide, styleOverrides: styles.get(slide.id) } : slide) };
    slideContentSave = queued(async () => {
      for (const [slideId, styleOverrides] of styles) {
        const response = await fetch(`/api/slides/${slideId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ styleOverrides }) });
        if (!response.ok) throw new Error("Gaya halaman gagal disimpan");
      }
    });
    await slideContentSave;
  }
  const applyBrandKitToCarousel = (kit: BrandKitRecord) => inTurn(async () => {
    await storeTyped();
    const undoPoint = templateStateNow();
    const beforeConfig = output.config || {};
    const afterConfig = { ...beforeConfig, editorialStyle: applyBrandKit("editorial", beforeConfig.editorialStyle || {}, kit.config, { design }) };
    // Pages without their own style inherit the output's editorialStyle, so they need no write.
    const pages = currentSlides.filter((slide: any) => Object.keys(slide.styleOverrides || {}).some((key) => key !== "variantId"));
    const before = new Map<string, any>(pages.map((slide: any) => [slide.id, slide.styleOverrides]));
    const after = new Map<string, any>(pages.map((slide: any) => [slide.id, applyBrandKitToSlideStyle(beforeConfig.editorialStyle, slide.styleOverrides, kit.config, design)]));
    await saveSlideStyles(after);
    await saveConfig(afterConfig);
    history.record(undoPoint, true);
    await tick();
    knowPages();
    return async () => {
      // Still the last change: the same step as Ctrl+Z. Later ones are kept: only the kit goes.
      if (history.peek() === undoPoint) return applyHistory("undo");
      return inTurn(async () => {
        const current = new Map<string, any>(currentSlides.filter((slide: any) => after.has(slide.id)).map((slide: any) => [slide.id, revertBrandKit(slide.styleOverrides || {}, before.get(slide.id), after.get(slide.id))]));
        const step = templateStateNow();
        await saveSlideStyles(current);
        await saveConfig(revertBrandKit(output.config || {}, beforeConfig, afterConfig));
        history.record(step, true);
        await tick();
        knowPages();
      });
    };
  });

  // --- Image picker (one for every slot of the page) ---
  let showAssetPickerModal = false;
  let assetPickerSlot = "image";
  $: pickerList = pickerImages(imageAssets);
  $: pickerCropKeys = cropKeys(assetPickerSlot);
  $: pickerCrop = currentSlide?.content?.[assetPickerSlot]
    ? { x: Number(currentSlide.content[pickerCropKeys.x] ?? 50), y: Number(currentSlide.content[pickerCropKeys.y] ?? 50) }
    : null;
  $: pickerTitle = design === "news-new"
    ? `${assetPickerSlot === "image" ? "Gambar 1" : assetPickerSlot === "secondaryImage" ? "Gambar 2" : "Gambar 3"} · halaman ${slideIndex + 1}`
    : `Pilih gambar untuk halaman ${slideIndex + 1}`;

  // --- Gambar panel: the page's photos and how they share the photo area ---
  $: mediaLayoutValue = ["classic", "spotlight", "cinema", "notes", "news-poster"].includes(design || "") && ["cover", "textImage"].includes(currentSlide?.templateSlideType)
    ? ((design === "spotlight" ? ["split-x", "split-y"] : ["split-x", "split-y", "circle"]).includes(currentSlide?.content?.mediaLayout) ? currentSlide.content.mediaLayout : "single")
    : null;
  // Width ÷ height of each photo's frame, so the focus pad shows the real crop.
  function slotAspect(key: string): number {
    const framed = familyPage?.photos.find((photo) => photo.key === key);
    if (framed) return framed.aspect;
    const photo = currentLayerPage?.layers.find((l) => l.type === "image" && !l.hidden && l.media === key);
    if (photo) return photo.w / photo.h;
    if (cleanPhotoPage) {
      // The picture's cell in the page's grid (an empty slot takes the next cell); Bincang's pictures run
      // full bleed, the Stiker kit's fill the page under its logo (stiker-pages.ts).
      const titled = Boolean(String(currentSlide?.content?.heading || "").trim());
      const area = isBincang
        ? { width: cleanPhotoPage === "textPhotos" ? 920 : 1080, height: cleanPhotoPage === "photos" || (cleanPhotoPage === "eventRecap" && !titled) ? 1440 : 1000 }
        : isStiker ? { width: 910, height: cleanPhotoPage === "photos" || !titled ? 1040 : cleanPhotoPage === "eventRecap" ? 900 : 940 }
        : cleanPhotoArea(cleanPhotoPage);
      const at = cleanPhotoFilled.indexOf(key as (typeof CLEAN_PHOTO_KEYS)[number]);
      const count = at < 0 ? Math.min(cleanPhotoFilled.length + 1, CLEAN_PHOTO_LIMIT[cleanPhotoPage]) : cleanPhotoCount;
      const cell = cleanPhotoGrid(count, photoArrangeOf(currentSlide?.content?.photoArrange, count, cleanPhotoPage), cleanPhotoSplit).cells[at < 0 ? count - 1 : at];
      return cell ? (area.width * cell.w) / (area.height * cell.h) : 4 / 5;
    }
    // "Produk" and the event pages: the photo over the texts, full bleed or beside them (export px).
    if (cleanProductPage) return isBincang ? 1080 / 900 : isStiker ? 910 / 680 : 908 / 700;
    if (cleanEventPage === "eventCover") return isBincang || isStiker ? 1080 / 1440 : 908 / 640;
    if (cleanEventPage === "eventMoment") return isBincang ? 1080 / 900 : isStiker ? 920 / 700 : 908 / 760;
    // Sorotan: Bincang's speech bubble (its body, without the tail), the kit's and Kutipan's portrait column.
    if (cleanEventPage === "eventSpotlight") return isBincang ? 760 / 570 : isStiker ? 448 / 1040 : 486 / 1000;
    if (nkFoto) return bincangPhotoAspect(nkFoto, currentSlide?.templateSlideType, nkItemPhoto);
    const type = currentSlide?.templateSlideType;
    if (type === "fullImage") return 4 / 5;
    if (type === "twoImage") return 982 / 430;
    if (type === "grid4") return 485 / 400;
    if (type === "quote") return 1;
    if (key === "secondaryImage" && (mediaLayoutValue === "circle" || design === "spotlight")) return 1;
    // The design's photo box (width ÷ height), halved for a split.
    const box = design === "classic" ? 982 / 700 : design === "cinema" ? 961 / 691 : design === "notes" ? 961 / 497 : design === "news-poster" ? 1080 / 810 : 1080 / 865;
    return mediaLayoutValue === "split-x" ? box / 2 : mediaLayoutValue === "split-y" ? box * 2 : box;
  }
  const PAGE_PHOTOS: Record<string, Array<{ key: string; label: string; removable?: boolean }>> = {
    twoImage: [{ key: "image", label: "Foto atas" }, { key: "secondaryImage", label: "Foto bawah" }],
    grid4: [{ key: "image", label: "Foto 1" }, { key: "secondaryImage", label: "Foto 2" }, { key: "tertiaryImage", label: "Foto 3" }, { key: "quaternaryImage", label: "Foto 4" }],
    imageCaption: [{ key: "image", label: "Foto" }],
    product: [{ key: "image", label: "Foto produk" }],
    eventCover: [{ key: "image", label: "Foto event" }], eventMoment: [{ key: "image", label: "Foto momen" }],
    eventSpotlight: [{ key: "image", label: "Foto (potret)" }], eventStats: [], eventRundown: [],
    quote: [{ key: "image", label: "Foto pembicara (opsional)", removable: true }],
    textOnly: [], closing: [],
  };
  // Older Editorial V1 quote/closing slides keep the design's own photo; gallery pages are marked pageLayout.
  // The Stiker kit's claim card and CTA page draw no photo.
  $: pagePhotos = currentSlide && isStiker && ["quote", "closing"].includes(currentSlide.templateSlideType) ? []
    : currentSlide && (design === "classic" || currentSlide.content?.pageLayout === true || !["quote", "closing"].includes(currentSlide.templateSlideType))
    ? PAGE_PHOTOS[currentSlide.templateSlideType] : undefined;
  // Builder designs: one slot per image their photo layers show.
  $: layerSlotDefs = currentLayerPage ? (["image", "secondaryImage", "tertiaryImage"] as const).filter((key) => currentLayerPage!.layers.some((l) => l.type === "image" && !l.hidden && l.media === key))
    .map((key) => ({ key, label: key === "image" ? "Foto utama" : key === "secondaryImage" ? "Foto kedua" : "Foto ketiga", removable: key !== "image" })) : null;
  // Builder designs: the design's own texts this page asks for (a list's rows, a date, a label).
  $: layerExtraFields = layerDoc && currentSlide ? layerDocExtraFields(layerDoc, currentSlide.content?.layerPage) : [];
  // Bincang foto: Dulu vs sekarang and the two-photo item take a second photo.
  $: nkSlotDefs = !nkFoto || !currentSlide || extraPageType ? null
    : nkFoto === "dulu-sekarang" ? [{ key: "image", label: "Foto dulu (atas)" }, { key: "secondaryImage", label: "Foto sekarang (bawah)" }]
    : nkItemPhoto === "dua" ? [{ key: "image", label: "Foto kiri" }, { key: "secondaryImage", label: "Foto kanan" }]
    : [{ key: "image", label: "Foto" }];
  $: cleanPhotoSlotDefs = cleanPhotoPage ? CLEAN_PHOTO_KEYS.slice(0, CLEAN_PHOTO_LIMIT[cleanPhotoPage])
    .filter((key, index, keys) => cleanPhotoFilled.includes(key) || key === keys.find((other) => !cleanPhotoFilled.includes(other)))
    .map((key) => ({ key, label: `Gambar ${CLEAN_PHOTO_KEYS.indexOf(key) + 1}${key !== "image" && !cleanPhotoFilled.includes(key) ? " (opsional)" : ""}` })) : null;
  $: mediaSlotDefs = !currentSlide ? [] : familyPage?.photos ?? layerSlotDefs ?? nkSlotDefs ?? cleanPhotoSlotDefs ?? pagePhotos ?? [
    { key: "image", label: currentSlide.templateSlideType === "fullImage" ? "Foto penuh" : mediaLayoutValue === "split-x" || mediaLayoutValue === "split-y" ? "Foto 1" : "Foto utama" },
    ...(cleanLayout === "kutipan" && currentSlide.templateSlideType !== "fullImage" ? [{ key: "secondaryImage", label: "Gambar 2 (opsional, di samping gambar 1)" }]
      : mediaLayoutValue === "split-x" || mediaLayoutValue === "split-y" ? [{ key: "secondaryImage", label: "Foto 2" }]
      : mediaLayoutValue === "circle" ? [{ key: "secondaryImage", label: "Foto bulat" }]
      : design === "spotlight" && currentSlide.templateSlideType !== "fullImage" ? [{ key: "secondaryImage", label: "Foto inset (opsional)" }] : []),
  ];
  $: mediaSlots = mediaSlotDefs.map((slot): MediaSlot => {
    const keys = cropKeys(slot.key);
    return { ...slot, url: imageUrlOf(currentSlide?.content?.[slot.key], assets), x: Number(currentSlide?.content?.[keys.x] ?? 50), y: Number(currentSlide?.content?.[keys.y] ?? 50), aspect: slotAspect(slot.key),
      // The clean design (and the extra pages in Bincang) zoom each picture from its focus point.
      ...(isClean || extraPageType ? { zoom: Number(currentSlide?.content?.[keys.zoom] ?? 1) || 1 } : {}) };
  });
  function setSlideContent(patch: Record<string, unknown>) {
    if (!currentSlide) return;
    Object.assign(currentSlide.content, patch);
    void handleUpdateSlideContent();
  }
  /** "Ambil tweet": the tweet's photos join the content images, its fields go on the page. */
  function applyTweet(patch: Record<string, unknown>, added: any[]) {
    if (added.length) data = { ...data, assets: [...added, ...(data.assets || []).filter((asset: any) => !added.some((item) => item.id === asset.id))] };
    setSlideContent(patch);
  }
  // Logo and footer: the open page's choice copied to every page of this output.
  const BRANDING_KEYS = ["logoVisible", "logoVariant", "logoPosition", "logoScale", "carouselIcon", "footerType", "footerText", "footerScale", "footerAlign", "customFooterUrl"];
  let applyingBranding = false;
  /**
   * Kit and clean carousels: this page's look (type, colours, logo, picture) on every page. Pages of
   * another kind (an isi page after the cover) keep their own title size and element positions.
   */
  async function applyLookToAll() {
    if (!currentSlide || !ownLookStyle) return;
    const look: Record<string, any> = { ...(currentSlide.styleOverrides || {}) };
    const kind = currentSlide.templateSlideType;
    applyingBranding = true;
    try {
      const others = currentSlides.filter((slide: any) => slide.id !== currentSlide.id);
      const entry = await setPagesAsStep(others.map((slide: any) => ({ id: slide.id, styleOverrides: lookOnto(look, slide.styleOverrides, slide.templateSlideType === kind) })), "Gaya belum tersimpan di semua halaman. Coba lagi.");
      toast.success(`Gaya dipakai di ${others.length + 1} halaman`, undoStepAction(entry));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gaya belum tersimpan di semua halaman. Coba lagi.");
    } finally {
      applyingBranding = false;
    }
  }

  async function applyBrandingToAll() {
    if (!currentSlide) return;
    const source = currentEditorialControls as Record<string, any>;
    const picked = Object.fromEntries(BRANDING_KEYS.filter((key) => source?.[key] !== undefined).map((key) => [key, source[key]]));
    applyingBranding = true;
    try {
      const others = currentSlides.filter((slide: any) => slide.id !== currentSlide.id);
      const entry = await setPagesAsStep(others.map((slide: any) => ({ id: slide.id, styleOverrides: { ...(slide.styleOverrides || {}), ...picked } })), "Logo dan footer belum tersimpan di semua halaman. Coba lagi.");
      toast.success(`Logo dan footer dipakai di ${others.length + 1} halaman`, undoStepAction(entry));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Logo dan footer belum tersimpan di semua halaman. Coba lagi.");
    } finally {
      applyingBranding = false;
    }
  }

  // The article's site name as the Sumber of every page that shows one (not quote or closing pages).
  const slideTakesSource = (slide: any) => familyTakesCredit(output?.templateId, slide.templateSlideType) && !["quote", "closing"].includes(slide.templateSlideType) && slide.templateSlideType !== "fullImage";
  let applyingSource = false;
  /** Puts one source line on every page that shows a source, as one undo step. */
  async function applySourceToAll(value: string = articleSource) {
    if (!value) return;
    applyingSource = true;
    try {
      const pages = currentSlides.filter((slide: any) => slideTakesSource(slide) && slide.content?.source !== value);
      const entry = await setPagesAsStep(pages.map((slide: any) => ({ id: slide.id, content: { ...(slide.content || {}), source: value } })), "Sumber belum tersimpan di semua halaman. Coba lagi.");
      if (entry) toast.success(pages.length > 1 ? `Sumber "${value}" dipakai di ${pages.length} halaman` : `Sumber diperbarui: ${value}`, undoStepAction(entry));
    } catch (error) {
      toast.error(reason(error, "Sumber belum tersimpan di semua halaman. Coba lagi."));
    } finally {
      applyingSource = false;
    }
  }

  // A new caption with a copyright line: offer it for the pages (they are written by hand, so no auto-fill).
  let lastCaptionId: string = captions?.[0]?.id || "";
  $: if (captions?.[0]?.id && captions[0].id !== lastCaptionId) {
    lastCaptionId = captions[0].id;
    const line = captions[0].structuredContent?.copyright?.[0];
    const pages = currentSlides.filter(slideTakesSource);
    if (line && pages.some((slide: any) => slide.content?.source !== line)) {
      toast(`Saran sumber dari caption: ${line}`, { duration: 10000, action: { label: pages.length > 1 ? "Pakai di semua halaman" : "Pakai", onClick: () => void applySourceToAll(line) } });
    }
  }
  // A copyright suggestion picked in the caption panel.
  onMount(() => sourceRequest.subscribe((request) => {
    if (!request) return;
    sourceRequest.set(null);
    void applySourceToAll(request.text);
  }));

  function focusSlot(key: string, x: number, y: number, zoom?: number) {
    const keys = cropKeys(key);
    setSlideContent({ [keys.x]: x, [keys.y]: y, ...(zoom === undefined ? {} : { [keys.zoom]: zoom > 1 ? Math.round(zoom * 100) / 100 : undefined }) });
  }
  /**
   * "Tanda kutip" on a Kutipan page: the clean design saves it like its other controls (the stored page
   * style); Bincang with its page's own keys. Both on a plain copy (reactive nested parts cannot be cloned).
   */
  function setQuoteMarks(on: boolean) {
    const base = ownLookCustom ? pageControls : JSON.parse(JSON.stringify(currentSlide?.styleOverrides || {}));
    const { quoteMarks: _was, ...rest } = (base || {}) as Record<string, any>;
    void handleUpdateSlideStyle(on ? rest : { ...rest, quoteMarks: false });
  }
  /** A picture page's split, from the panel's slider or the line dragged in the preview. */
  function setPhotoSplit(value: number) {
    const split = photoSplitOf(value);
    if (split !== cleanPhotoSplit) setSlideContent({ photoSplit: split });
  }
  /** The preview's split line: a message from one of this editor's preview frames, for the open page. */
  function onPhotoSplitMessage(event: MessageEvent) {
    const message = event.data as { type?: unknown; slide?: unknown; split?: unknown } | null;
    if (!message || message.type !== PHOTO_SPLIT_MESSAGE || !cleanPhotoPage || message.slide !== currentSlide?.id || typeof message.split !== "number") return;
    const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>("iframe.editorial-preview-frame"));
    if (!frames.some((frame) => frame.contentWindow === event.source)) return;
    setPhotoSplit(message.split);
  }

  function openAssetPicker(slot = "image") {
    assetPickerSlot = slot;
    showAssetPickerModal = true;
  }

  async function pickAsset(id: string) {
    if (!currentSlide) return;
    currentSlide.content[assetPickerSlot] = id;
    await handleUpdateSlideContent();
  }

  async function uploadPickerAsset(file: File) {
    if (!currentSlide) return;
    const asset = await uploadContentImage(output.contentId, file);
    data = { ...data, assets: [asset, ...(data.assets || []).filter((item: any) => item.id !== asset.id)] };
    await pickAsset(asset.id);
  }

  // "Cari gambar dengan AI": pictures from the web for the open page (its title and the line under
  // it are what the AI reads first). The picked one joins the content's images and fills the slot.
  /** The open page's first filled text among `keys` (a cover has title/subtitle, an isi page heading/body, a quote page quote/author). */
  const pageWords = (keys: string[]) => String(keys.map((key) => currentSlide?.content?.[key]).find((value) => typeof value === "string" && value.trim()) || "");
  /** The same for Ranking's rows: the picked picture joins the content (the row takes it). */
  const rankingSearch = {
    find: (query: string | null) => findWebImages(output.contentId, { query: query || undefined, title: pageWords(["title", "listTitle"]) }),
    take: async (image: FoundImage) => {
      const asset = await importWebImage(output.contentId, image);
      data = { ...data, assets: [asset, ...(data.assets || []).filter((item: any) => item.id !== asset.id)] };
      return asset;
    },
  };
  const imageSearch = {
    find: (query: string | null) => findWebImages(output.contentId, { query: query || undefined, title: pageWords(["title", "heading", "quote", "headline"]), subtitle: pageWords(["subtitle", "body", "source", "author"]) }),
    use: async (image: FoundImage) => {
      const asset = await importWebImage(output.contentId, image);
      data = { ...data, assets: [asset, ...(data.assets || []).filter((item: any) => item.id !== asset.id)] };
      await pickAsset(asset.id);
    },
  };

  // "Pustaka" in the picker: the workspace's picture is copied into the content, then used like an upload.
  async function takeLibraryImage(image: LibraryImage) {
    const asset = await importLibraryImage(output.contentId, image.id);
    data = { ...data, assets: [asset, ...(data.assets || []).filter((item: any) => item.id !== asset.id)] };
    return asset;
  }
  const rankingLibrary = { take: takeLibraryImage };
  const libraryImages = { use: async (image: LibraryImage) => { await pickAsset((await takeLibraryImage(image)).id); } };

  function cropPickerAsset(value: { x: number; y: number }) {
    if (!currentSlide) return;
    currentSlide.content[pickerCropKeys.x] = value.x;
    currentSlide.content[pickerCropKeys.y] = value.y;
    void handleUpdateSlideContent();
  }

  /** Ranking List: a still uploaded from the row picker becomes a content image. */
  async function uploadRankingImage(file: File) {
    const payload = await uploadContentAsset(output.contentId, file, { failure: "Gagal mengunggah gambar." });
    data = { ...data, assets: [payload.asset, ...(data.assets || []).filter((asset: any) => asset.id !== payload.asset.id)] };
    return payload.asset;
  }

  // --- Image slots of the slide designs (paste, drop, the bar's picker) ---
  const slideById = (id: string) => (data.slides || []).find((slide: any) => slide.id === id);

  /** Writes a slide's content or style by id (optimistic, after earlier edits); throws when it is not stored. */
  async function saveSlide(slideId: string, patch: { content?: Record<string, any>; styleOverrides?: Record<string, any> }) {
    trackPage(slideId, patch);
    data = { ...data, slides: (data.slides || []).map((slide: any) => slide.id === slideId ? { ...slide, ...patch } : slide) };
    const revision = ++slideSaveRevision;
    slideSaveStatus = "saving";
    slideContentSave = queued(async () => {
      const response = await fetch(`/api/slides/${slideId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      if (!response.ok) throw new Error("Gambar sudah terunggah, tetapi halaman belum tersimpan. Coba lagi.");
    }, `/api/slides/${slideId}`);
    try {
      await slideContentSave;
      markOutputEdited();
      if (revision === slideSaveRevision) slideSaveStatus = "saved";
    } catch (error) {
      if (revision === slideSaveRevision) slideSaveStatus = "error";
      throw error;
    }
  }

  /**
   * A pasted or dropped image into a page's slot: a content image into its key (like choosing it
   * in the panel: crop and focus stay), or a custom footer into its style. The page is found by id,
   * so an upload that ends after switching pages still lands on its own page.
   */
  async function assignSlideSlot(slot: string, file: File) {
    const target = slideSlotTarget(slot, currentSlide?.id);
    const gone = "Halaman ini sudah tidak ada. Klik gambar lain di pratinjau.";
    if (!target || !slideById(target.slideId)) throw new Error(gone);
    if (target.key === "footer") {
      const url = await uploadFooterImage(file);
      const slide = slideById(target.slideId);
      if (!slide) throw new Error(gone);
      await saveSlide(target.slideId, { styleOverrides: withCustomFooter(slide.styleOverrides, url) });
      return;
    }
    const asset = await uploadContentImage(output.contentId, file);
    data = { ...data, assets: [asset, ...(data.assets || []).filter((item: any) => item.id !== asset.id)] };
    const slide = slideById(target.slideId);
    if (!slide) throw new Error(gone);
    await saveSlide(target.slideId, { content: { ...slide.content, [target.key]: asset.id } });
  }

  /** The bar's "Pilih gambar": the asset picker for that key; a footer opens a file chooser. */
  let footerPickInput: HTMLInputElement;
  let footerPickSlot = "";
  function pickSlideSlot(slot: string) {
    const target = slideSlotTarget(slot, currentSlide?.id);
    if (!target || !slideById(target.slideId)) return;
    if (target.slideId !== selectedSlideId) selectedSlideId = target.slideId;
    if (target.key === "footer") { footerPickSlot = slot; footerPickInput?.click(); return; }
    openAssetPicker(target.key);
  }
  function pickedFooter(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file && footerPickSlot) void imageSlots.paste([file], { slot: footerPickSlot, source: "drop" });
  }

  /** A slot's control in the panel: selects it (outline in the preview) and opens the picker. */
  function chooseSlotImage(key: SlideSlotKey) {
    if (!currentSlide) return;
    imageSlots.select(slideSlotId(currentSlide.id, key), "panel");
    openAssetPicker(key);
  }

  function assetName(id: string | undefined, empty: string) {
    return imageAssets.find((asset: any) => asset.id === id)?.originalFilename || empty;
  }

  // --- The header's "⋯" and chip (StudioShell): what this editor adds to them. ---
  /** What acts on the open page is beside the pages; only a phone, which has no page bar, finds it here. */
  $: pageMenu = !canAddPage || !currentSlide ? [] : [
    { group: "Halaman", phone: true, label: "Duplikat halaman ini", icon: "copy", onSelect: () => void handleDuplicateSlide(currentSlide.id) },
    ...(currentSlides.length > 1 ? [
      { group: "Halaman", phone: true, label: "Geser ke kiri", icon: "chevron-left", disabled: slideIndex <= 0, onSelect: () => void handleMoveSlide(slideIndex, "up") },
      { group: "Halaman", phone: true, label: "Geser ke kanan", icon: "chevron-right", disabled: slideIndex >= currentSlides.length - 1, onSelect: () => void handleMoveSlide(slideIndex, "down") },
      { group: "Halaman", phone: true, label: "Hapus halaman ini", icon: "trash", disabled: Boolean(deletingSlideId), onSelect: () => void handleDeleteSlide(currentSlide.id) },
      ...(canCopyLook ? [
        { group: "Halaman", label: "Salin gaya halaman ini", icon: "copy", title: "Ctrl+Alt+C", onSelect: copyLook },
        ...(copiedLook ? [{ group: "Halaman", label: `Tempel gaya${pickedIds.length > 1 ? ` ke ${pickedIds.length} halaman` : ""}`, icon: "palette", title: "Ctrl+Alt+V", disabled: applyingBranding, onSelect: () => void pasteLook() }] : []),
      ] : []),
    ] : []),
  ];
  $: studioMenu = [
    ...pageMenu,
    ...(isLayers
      ? (userRole === "admin" && layerSource ? [{ group: "Desain", label: `Edit template “${layerSource.name}”`, icon: "edit", href: `/templates/builder/${layerSource.id}` }] : [])
      : [{ group: "Desain", label: "Terapkan brand kit…", icon: "palette", onSelect: () => void brandKitPicker.show() }]),
    ...(userRole === "admin" && (!isLayers || layerSource) ? [{ group: "Desain", label: isSavingCarouselDefault ? "Menyimpan default…" : "Jadikan default template", icon: "templates", disabled: isSavingCarouselDefault, onSelect: () => void saveCarouselDefault() }] : []),
  ] as EditorChromeItem[];
  $: studioNotes = [
    ...(pendingRender ? [{ id: "pending-render", tone: "error", urgent: true, title: "Hasil render belum tersimpan ke Ngomten", text: `${renderMessage ? `${renderMessage} ` : ""}Download file ini agar tidak hilang.`, action: { label: "Download ke perangkat", disabled: isRendering || !onDownloadPendingRender, onSelect: () => onDownloadPendingRender?.() } }]
      : renderMessage && !isRendering ? [{ id: "render", tone: "error", urgent: true, title: "Render belum berhasil", text: renderMessage, testid: "render-note" }] : []),
    ...(slideSaveStatus === "error" ? [{ id: "save", tone: "error", title: "Perubahan belum tersimpan", text: "Periksa koneksi, lalu simpan lagi.", action: { label: "Simpan lagi", onSelect: () => void saveAgain() }, testid: "save-note" }] : []),
    ...(rankingIssue ? [{ id: "ranking", tone: "check", title: rankingIssue, testid: "ranking-issue" }] : []),
  ] as EditorNote[];
</script>

<svelte:window on:keydown={onEditorKey} />

<StudioShell mediaLabel="Gambar" imageTask={design && !isRanking ? () => openAssetPicker("image") : null} label={currentImageMode === "single" ? "Studio gambar" : "Studio carousel"} tabs={inspectorTabs} bind:activeTab={activePanel} templateTab="template" editTab="text" stageWidth="wide" previewClass="carousel-artboard" menu={studioMenu} notes={studioNotes}>
  <!-- The Template view: the frame every page of this template is drawn in (pages are chosen in the strip under the canvas). -->
  <svelte:fragment slot="format">
    <span class="text-muted-foreground text-xs tabular-nums">{isRanking ? `${rankingFormat.width} × ${rankingFormat.height}` : layerSize ? `${layerSize.width} × ${layerSize.height}` : templateSize ? `${templateSize.width} × ${templateSize.height}` : "1080 × 1350"}</span>
  </svelte:fragment>

  <svelte:fragment slot="status">
    <span class="studio-save" data-state={slideSaveStatus === "saved" ? "saved" : slideSaveStatus === "error" ? "error" : "idle"} aria-live="polite">
      {#if slideSaveStatus === "saving"}Menyimpan…{:else if slideSaveStatus === "saved"}<Icon name="check" size={13} />Tersimpan otomatis{:else if slideSaveStatus === "error"}Perubahan belum tersimpan{:else}Tersimpan otomatis{/if}
    </span>
  </svelte:fragment>

  <svelte:fragment slot="history">
    <div class="flex gap-1" role="group" aria-label="Riwayat perubahan">
      <button type="button" class="{buttonVariants({ variant: "outline", size: "icon" })}" on:click={() => applyHistory("undo")} disabled={!$historyState.canUndo} aria-label="Urungkan" title="Urungkan (Ctrl+Z)"><Icon name="undo" size={16} /></button>
      <button type="button" class="{buttonVariants({ variant: "outline", size: "icon" })}" on:click={() => applyHistory("redo")} disabled={!$historyState.canRedo} aria-label="Ulangi" title="Ulangi (Ctrl+Shift+Z)"><Icon name="redo" size={16} /></button>
    </div>
  </svelte:fragment>

  <svelte:fragment slot="action">
    <slot name="action" />
  </svelte:fragment>

  <svelte:fragment slot="dialogs">
    <BrandKitApply bind:this={brandKitPicker} apply={applyBrandKitToCarousel} />
  </svelte:fragment>

  <svelte:fragment slot="preview">
    <!-- Beside the canvas when it leaves room (data-preview-float): the render state at the start, the canvas size and zoom at the end. -->
    <div class="carousel-preview-heading" data-preview-float>
      <div class="carousel-preview-start">
        <span class="carousel-preview-title">Halaman {slideIndex + 1}{currentSlide ? ` · ${slideLabel(currentSlide)}` : ""}</span>
        {#if renderState === "rendered"}
          <span class="render-chip" data-state="rendered"><Icon name="check-circle" size={14} />Render siap</span>
        {:else if renderState === "stale"}
          <span class="render-chip" data-state="stale"><Icon name="refresh" size={14} />Desain berubah · render ulang</span>
        {:else if renderState === "rendering"}
          <span class="render-chip" data-state="rendering">Merender…</span>
        {/if}
      </div>
      <div class="carousel-preview-tools">
        <label class="carousel-zoom"><span class="sr-only">Ukuran kanvas</span>
          <select aria-label="Ukuran kanvas" title="Ukuran kanvas" bind:value={carouselZoom} class="{ui.select}">
            <option value={0.75}>Kecil</option>
            <option value={1}>Sedang</option>
            <option value={1.5}>Besar</option>
          </select>
        </label>
        <ZoomControl />
      </div>
    </div>
    <ScaledPreview ratio={canvasRatio} maxScale={carouselZoom} fitPanel={true} fitFrom={1200} class="carousel-preview preview-host {isLightPage(output, currentSlide) ? 'preview-host--light' : 'preview-host--dark'}">
      {#if currentSlide}
        {#if design}
          <div class="absolute inset-0">
            <EditorialPreview input={editorialInput(currentSlide)} slots={slotController} on:layoutissue={(event) => (layoutIssue = event.detail)} />
            {#if isLayers && layerDoc && layerSize}
              <!-- The canvas of a builder design: its elements are picked and dragged on the preview (pictures keep their own click: pick, paste). -->
              <div class="layer-canvas-host" style="width:{layerSize.width}px;height:{layerSize.height}px;transform:scale({360 / layerSize.width});">
                <LayerCanvas doc={layerDoc} pageId={currentSlide?.content?.layerPage || ""} config={canvasTexts(currentSlide)} exclude={["image"]} onchange={setOwnLayerDoc} />
              </div>
            {/if}
          </div>
        {:else if currentSlide.templateSlideType === "cover"}
          <div class="flex items-center justify-between text-[11px] font-bold tracking-widest text-slate-400 border-b border-white/10 pb-3">
            <span class="bg-[#F1FF32] text-black font-bold px-2 py-0.5 rounded text-[10px]">{currentSlide.content.badge || brandLabel($workspaceBrand, "BERITA")}</span>
            <span>{$workspaceBrand.watermark}</span>
          </div>
          <div class="my-auto space-y-3">
            <div class="w-10 h-1 bg-[#F1FF32]"></div>
            <h2 class="text-xl font-black leading-tight text-white">{currentSlide.content.title || "Judul Eksplorasi"}</h2>
            <p class="text-xs text-slate-300 leading-relaxed">{currentSlide.content.subtitle || "Subtitle"}</p>
          </div>
          <div class="flex items-center justify-between text-[10px] text-slate-500 border-t border-white/10 pt-3">
            <span>Geser untuk telaah &rarr;</span>
            <span>01 / {String(currentSlides.length).padStart(2, "0")}</span>
          </div>
        {:else if currentSlide.templateSlideType === "textImage"}
          <div class="flex items-center justify-between text-[11px] font-bold tracking-widest text-slate-400 border-b border-white/10 pb-3">
            <span>{brandLabel($workspaceBrand, "TAFSIR")}</span>
            <span>{String(currentSlide.position).padStart(2, "0")} / {String(currentSlides.length).padStart(2, "0")}</span>
          </div>
          <div class="my-auto space-y-3">
            <h3 class="text-base font-extrabold text-white">{currentSlide.content.heading || "Heading"}</h3>
            {#if slideImageUrl(currentSlide)}
              <div class="h-28 rounded-lg overflow-hidden border border-white/10">
                <img src={slideImageUrl(currentSlide)} alt="" class="w-full h-full object-cover" />
              </div>
            {/if}
            <p class="text-[11px] text-slate-300 leading-relaxed line-clamp-4">{currentSlide.content.body || "Body narrative..."}</p>
          </div>
          <div class="flex items-center justify-between text-[10px] text-slate-500 border-t border-white/10 pt-3">
            <span>{currentSlide.content.source || [$workspaceBrand.name, "Arsip"].filter(Boolean).join(" ")}</span>
            <span>{$workspaceBrand.instagram}</span>
          </div>
        {:else if currentSlide.templateSlideType === "quote"}
          <div class="flex items-center justify-between text-[11px] font-bold tracking-widest text-slate-400 border-b border-white/10 pb-3">
            <span>SOROTAN</span>
            <span>{String(currentSlide.position).padStart(2, "0")} / {String(currentSlides.length).padStart(2, "0")}</span>
          </div>
          <div class="my-auto text-center space-y-3 px-4">
            <div class="text-4xl text-[#F1FF32] font-serif leading-none">“</div>
            <blockquote class="text-sm font-semibold italic text-slate-100">{currentSlide.content.quote || "Kutipan..."}</blockquote>
            <div class="text-xs font-bold text-white">{currentSlide.content.author || "Author"}</div>
            <div class="text-[10px] text-slate-400">{currentSlide.content.note || ""}</div>
          </div>
          <div class="flex items-center justify-between text-[10px] text-slate-500 border-t border-white/10 pt-3">
            <span>{brandLabel($workspaceBrand, "PERSPEKTIF")}</span>
            <span>{$workspaceBrand.instagram}</span>
          </div>
        {:else if currentSlide.templateSlideType === "closing"}
          <div class="flex items-center justify-between text-[11px] font-bold tracking-widest text-slate-400 border-b border-white/10 pb-3">
            <span>EPILOG</span>
            <span>{String(currentSlide.position).padStart(2, "0")} / {String(currentSlides.length).padStart(2, "0")}</span>
          </div>
          <div class="my-auto text-center space-y-4 px-4">
            <div class="text-2xl font-black tracking-widest text-white border-b-2 border-[#F1FF32] pb-2 inline-block">{currentSlide.content.logo || $workspaceBrand.watermark}</div>
            <p class="text-xs text-slate-300">{currentSlide.content.cta || ($workspaceBrand.instagram ? `Follow ${$workspaceBrand.instagram}` : "")}</p>
            <div class="inline-block bg-white/10 px-3 py-1 rounded-full text-xs font-bold">{currentSlide.content.handle || $workspaceBrand.instagram}</div>
          </div>
          <div class="flex items-center justify-between text-[10px] text-slate-500 border-t border-white/10 pt-3">
            <span>Simpan & Bagikan</span>
            <span>{$workspaceBrand.watermark ? `© ${$workspaceBrand.watermark}` : ""}</span>
          </div>
        {/if}
      {/if}
    </ScaledPreview>
    {#if design && currentSlide}<ImageSlotBar controller={imageSlots} />{/if}
  </svelte:fragment>

  <svelte:fragment slot="filmstrip">
    {#if showFilmstrip}
    <div class="carousel-filmstrip" aria-label={isComposition ? "Komposisi" : `Halaman carousel (${currentSlides.length})`}>
      {#if !singlePage && currentSlide}
        <!-- Which page is open and what can be done with it, right above the pages (not on phones: the "…" menu holds these). -->
        <div class="carousel-page-bar">
          <span class="carousel-page-bar__title"><strong>Halaman {slideIndex + 1} / {currentSlides.length}</strong> · {slideLabel(currentSlide)}</span>
          <div class="carousel-slide-actions" role="group" aria-label="Atur halaman aktif">
          <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={() => handleMoveSlide(slideIndex, "up")} disabled={slideIndex <= 0} aria-label={`Pindahkan halaman ${slideIndex + 1} sebelumnya`} title="Geser ke kiri"><Icon name="chevron-left" size={15} /></button>
          <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={() => handleDuplicateSlide(currentSlide.id)} aria-label={`Duplikat halaman ${slideIndex + 1}`} title="Duplikat (Ctrl+D)"><Icon name="copy" size={14} /></button>
          <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={() => handleDeleteSlide(currentSlide.id)} disabled={currentSlides.length <= 1 || Boolean(deletingSlideId)} aria-label={`Hapus halaman ${slideIndex + 1}`} title="Hapus"><Icon name="trash" size={14} /></button>
          <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" on:click={() => handleMoveSlide(slideIndex, "down")} disabled={slideIndex >= currentSlides.length - 1} aria-label={`Pindahkan halaman ${slideIndex + 1} berikutnya`} title="Geser ke kanan"><Icon name="chevron-right" size={15} /></button>
          </div>
        </div>
      {/if}
      {#if pickedIds.length > 1}
        <div class="carousel-pick-bar" role="group" aria-label="Halaman yang dipilih" data-testid="page-pick-bar">
          <span class="carousel-pick-bar__count" role="status">{pickedIds.length} halaman dipilih</span>
{#if copiedLook && canCopyLook}<button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} disabled={applyingBranding} title="Tempel gaya yang disalin (Ctrl+Alt+V)" on:click={pasteLook}><Icon name="palette" size={14} />Tempel gaya</button>{/if}
          <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} disabled={pickBusy} on:click={duplicatePicked}><Icon name="copy" size={14} />Duplikat</button>
          <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} disabled={pickBusy || pickedIds.length >= currentSlides.length} title={pickedIds.length >= currentSlides.length ? "Sisakan satu halaman" : undefined} on:click={deletePicked}><Icon name="trash" size={14} />Hapus</button>
          <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} on:click={() => { pickedIds = [selectedSlideId]; pickAnchor = selectedSlideId; }}>Batal</button>
        </div>
      {/if}
      <div bind:this={stripList} class="carousel-slide-list" class:is-sorting={stripDrag?.moved} role="list" data-in-view-root on:dragstart|preventDefault>
        {#each currentSlides as s, idx (s.id)}
          <div class="carousel-slide-card" class:is-selected={selectedSlideId === s.id} class:is-picked={pickedIds.length > 1 && pickedIds.includes(s.id)} class:is-dragging={stripDrag?.moved && stripDrag.from === idx} role="listitem" data-testid="page-card">
            <button type="button" class="carousel-slide-select" aria-label={`Pilih halaman ${idx + 1}`} aria-pressed={selectedSlideId === s.id} title={singlePage || currentSlides.length < 2 ? undefined : "Seret untuk memindahkan (atau Alt + ← →). Ctrl + klik atau Shift + klik untuk memilih beberapa halaman."}
              on:click={(e) => pickPage(e, s.id)} on:pointerdown={(e) => startStripDrag(e, idx)} on:pointermove={moveStripDrag} on:pointerup={endStripDrag} on:pointercancel={endStripDrag} on:keydown={(e) => stripKey(e, idx)}>
              <div class="carousel-slide-card__thumb" class:is-light={isLightPage(output, s)} style:aspect-ratio={canvasRatio} use:inView={{ onChange: (visible) => setThumbVisible(s.id, visible) }}>
                {#if design && $thumbUrls.get(s.id)}
                  <img src={$thumbUrls.get(s.id)} alt="" class="carousel-thumbnail-image" />
                {:else if slideImageUrl(s)}
                  <img src={slideImageUrl(s)} alt="" />
                {:else}
                  <Icon name={s.templateSlideType === "fullImage" ? "image" : "assets"} size={18} />
                {/if}
                <span class="carousel-slide-card__number" aria-hidden="true">{idx + 1}</span>
              </div>
              <span class="carousel-slide-card__label">{slideLabel(s)}</span>
            </button>
          </div>
        {/each}
        {#if stripDrag?.moved && stripDrag.to !== stripDrag.from}<div class="carousel-drop-mark" aria-hidden="true" data-testid="page-drop-mark" style="left:{stripDrag.mark}px"></div>{/if}
        {#if canAddPage}
          <div class="carousel-add-tile" role="listitem">
            <button type="button" class="carousel-slide-select" aria-label="Tambah halaman" on:click={() => (addSlideOpen = true)}>
              <span class="carousel-add-tile__box" style:aspect-ratio={canvasRatio}><Icon name="plus" size={18} /></span>
              <span class="carousel-slide-card__label">Tambah</span>
            </button>
          </div>
        {/if}
      </div>
    </div>
    {/if}
  </svelte:fragment>

  <svelte:fragment slot="inspector">
    {#if activePanel === "template"}
      <section class="ins-section carousel-template-panel" aria-labelledby="carousel-template-heading">
        <div class="ins-heading"><h3 id="carousel-template-heading">Template {currentImageMode === "single" ? "gambar" : "carousel"}</h3><span class="text-muted-foreground text-xs">{carouselTemplateOptions.length} template</span></div>
        <p class="text-muted-foreground text-xs">Mengganti template tidak menghapus teks, gambar, atau urutan halaman.</p>
        {#if layerOutdated}
          <div class="layer-refresh" role="status">
            <span>Template “{layerSource?.name}” sudah diubah sejak konten ini dibuat.</span>
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} disabled={refreshingLayer} on:click={() => resetOwnLayerDoc(true)}><Icon name="refresh" size={14} />Pakai versi terbaru</button>
          </div>
        {/if}
        {#if isChangingCarouselTemplate}<p class="text-muted-foreground text-xs" role="status"><Icon name="refresh" size={12} class="is-spinning" /> Menerapkan template…</p>{/if}
        {#if carouselTemplateMessage}<p class="text-muted-foreground text-xs" class:text-destructive={carouselTemplateError} role="status">{carouselTemplateMessage}</p>{/if}
        <TemplateGallery items={templateGalleryItems} activeId={selectedTemplateValue} {frequentIds} ratio="4 / 5" busy={isChangingCarouselTemplate} onPick={(item) => selectCarouselTemplate(item.id)}>
          {#snippet art(item)}
            {#if item.doc}<LayerTemplatePreview doc={item.doc} baseWidth={120} />{:else}<ScaledPreview baseWidth={120} ratio="4 / 5"><EditorialPreview input={{...editorialInput(currentSlide || {content:{title:'Judul cerita Anda'}}), design:imageDesignForTemplate(item.id)!, style:{...getBuiltInTemplateDefaults(item.id), ...getBuiltInTemplateDefaults(item.id).editorialStyle as object}}} /></ScaledPreview>{/if}
          {/snippet}
        </TemplateGallery>
      </section>

    {:else if currentSlide}
      <div class="inspector-panels">
        <div class="ins-stack carousel-text-fields" hidden={activePanel !== "text"}>
          {#if isRanking}
            <RankingListEditor content={currentSlide.content} {imageAssets} maxRows={rankingFormat.maxRows} uploadImage={uploadRankingImage} webImages={rankingSearch} libraryImages={rankingLibrary} slots={slotController}
              on:change={(event) => { currentSlide.content = event.detail; void handleUpdateSlideContent(); }} />
          {:else}
          {#if isLayers && layerPages.length > 1}
            <section class="ins-section" data-task="warna">
              <label for="slide-layer-page" class="ins-label">Desain halaman
                <select id="slide-layer-page" class={ui.select} value={currentSlide.content.layerPage || ""} on:change={(event) => updateSlideField("layerPage", event.currentTarget.value)}>
                  {#each layerPages as page (page.id)}<option value={page.id}>{page.name}</option>{/each}
                </select>
              </label>
            </section>
          {/if}
          <section class="ins-section">
            <div class="ins-heading"><h3>Teks halaman {slideIndex + 1}</h3><span class="text-muted-foreground text-xs">{slideLabel(currentSlide)}</span></div>
            <!-- The title card's "Opsi lanjutan": the headline typography of this page. -->
            {#snippet titleStyles()}
              <TextStylesField look={titleStyleLook} range={PHOTO_TITLE_RANGE} ownColor onuse={useTitleStyle} />
            {/snippet}
            {#snippet titleAdvanced()}
              <EditorialStyleControls headlineOnly showDecorations={true} adaptiveHeadline={false} showHeadlineSize={!titleSize} showHeadlineColor={!isTweetCard}
                showEmphasis={ownLookCustom || output?.templateId === "tmpl_news_poster_images" || isSingleImage || (currentEditorialControls as any)?.headline?.emphasisBackgroundEnabled}
                baseStyles={ownLookDefaults || {}}
                value={pageControls} on:change={(event) => handleUpdateSlideStyle(event.detail)} />
            {/snippet}
            {#if currentSlide.templateSlideType === "cover" && isTweetCard}
              <TweetCardFields content={currentSlide.content} contentId={output.contentId} sourceUrl={data.content?.sourceUrl || ""}
                onField={(key, value) => updateSlideField(key, value)} onApply={applyTweet} />
              <TitleField id="slide-field-2" label="Teks tweet" value={currentSlide.content.title || ""} onChange={(next) => updateSlideField("title", next)}
                maxLength={1000} rows={5} emphasis="huruf tebal" hint="Enter untuk baris baru. @akun, #tagar, dan link otomatis biru seperti di X."
                advanced={titleAdvanced} {...titleLook} />
            {:else if currentSlide.templateSlideType === "cover"}
              {#if !cleanFields || cleanFields.badge}
              <label for="slide-field-1" class="ins-label" data-task="kategori">{coverFields?.badge || (isComposition ? "Kategori berita" : "Kategori")}
                <input id="slide-field-1" type="text" value={currentSlide.content.badge || ""} on:input={(event) => updateSlideField("badge", event.currentTarget.value)} placeholder={coverFields ? coverFields.badgePlaceholder || "" : isComposition ? "Contoh: Anime News" : "Contoh: Film, Anime"} class="{ui.input}" />
                {#if !ownTitleType}<span class="text-muted-foreground text-xs">Pisahkan dengan koma. Setiap kategori menjadi badge sendiri.</span>{/if}
              </label>
              {/if}
              <TitleField
                id="slide-field-2"
                label={coverFields?.title || "Judul"}
                value={currentSlide.content.title || ""}
                onChange={(next) => updateSlideField("title", next)}
                maxLength={200}
                emphasis="huruf tebal berwarna penekanan"
                hint="Enter untuk baris baru. Pilih kata lalu Tebalkan."
                suggestion={slideIndex === 0 && captions?.[0]?.generationMetadata?.usedAI !== false ? designHeadline(captions?.[0]?.structuredContent) : ""}
                ideas={slideIndex === 0 ? titleIdeasFor(output?.id, { maxLength: 120 }) : undefined}
                advanced={design && !isLayers && (!ownTitleType || ownLookCustom) ? titleAdvanced : undefined}
                {...(coverTitleSize ? titleLook : {})} styles={coverTitleSize && plainTitle ? titleStyles : undefined}
              />
              <!-- Kutipan + Gambar: curly marks around the text, or the text as typed. -->
              {#if cleanQuotePage}<label class="ins-check" data-task="judul"><input type="checkbox" checked={quoteMarksOn} on:change={(event) => setQuoteMarks(event.currentTarget.checked)} />Pakai tanda kutip (“ ”)</label>{/if}
              {#if output?.templateId === "tmpl_fact_card_images"}
                <label for="fact-rows" class="ins-label" data-task="teks">Fakta singkat
                  <textarea id="fact-rows" rows="4" value={currentSlide.content.facts || ""} on:input={(event) => updateSlideField("facts", event.currentTarget.value)} placeholder={"Judul: Edge of Tomorrow\nSutradara: Doug Liman\nTayang: Netflix"} class="{ui.textarea}"></textarea>
                  <span class="text-muted-foreground text-xs">Satu baris per fakta, format Label: Isi. Maksimal 4 baris tampil.</span>
                </label>
              {/if}
              {#each layerExtraFields as field (field.bind)}
                <label for="slide-extra-{field.bind}" class="ins-label" data-task="teks">{field.label}
                  <textarea id="slide-extra-{field.bind}" rows="1" maxlength="200" value={currentSlide.content[field.bind] || ""} on:input={(event) => updateSlideField(field.bind, event.currentTarget.value)} placeholder={field.sample} class="{ui.textarea}"></textarea>
                </label>
              {/each}
              {#if layerExtraFields.length}<p class="text-muted-foreground text-xs" data-task="teks">Kolom yang dikosongkan menampilkan teks contoh dari template.</p>{/if}
              {#if !coverFields || coverFields.subtitle}
              <label for="slide-field-3" class="ins-label" data-task="teks">{coverFields?.subtitle || (isComposition ? "Ringkasan" : "Subjudul")}
                <textarea id="slide-field-3" rows={mkLayout === "ulasan" || lightFields?.subtitleLong ? 4 : 2} value={currentSlide.content.subtitle || ""} on:input={(event) => updateSlideField("subtitle", event.currentTarget.value)} placeholder={coverFields?.subtitlePlaceholder || ""} class="{ui.textarea}"></textarea>
              </label>
              {/if}
            {:else if currentSlide.templateSlideType === "textImage"}
              {#if nkSinglePage}
                <label for="slide-field-4b" class="ins-label" data-task="kategori">{nkFields?.badge || "Label"}
                  <input id="slide-field-4b" type="text" value={currentSlide.content.badge || ""} on:input={(event) => updateSlideField("badge", event.currentTarget.value)} placeholder={nkFields?.badgePlaceholder || ""} class="{ui.input}" />
                </label>
              {/if}
              {#if lightFields?.badge}
                <label for="slide-field-4c" class="ins-label" data-task="kategori">{lightFields.badge}
                  <input id="slide-field-4c" type="text" maxlength="60" value={currentSlide.content.badge || ""} on:input={(event) => updateSlideField("badge", event.currentTarget.value)} placeholder={lightFields.badgePlaceholder || ""} class="{ui.input}" />
                </label>
              {/if}
              <TitleField id="slide-field-4" label={nkSinglePage ? nkFields?.title || "Judul" : isStiker ? "Nama item atau poin" : lightFields?.title || "Judul halaman"} rows={2} maxLength={160}
                ideas={nkSinglePage ? titleIdeasFor(output?.id, { maxLength: 120 }) : undefined}
                value={currentSlide.content.heading || ""} onChange={(next) => updateSlideField("heading", next)}
                emphasis="huruf tebal" advanced={design && (!ownTitleType || ownLookCustom) ? titleAdvanced : undefined}
                {...(coverTitleSize ? titleLook : {})} styles={coverTitleSize && plainTitle ? titleStyles : undefined} />
              <!-- Kutipan + Gambar: curly marks around the text, or the text as typed. -->
              {#if cleanQuotePage}<label class="ins-check" data-task="judul"><input type="checkbox" checked={quoteMarksOn} on:change={(event) => setQuoteMarks(event.currentTarget.checked)} />Pakai tanda kutip (“ ”)</label>{/if}
              {#if !lightFields || lightFields.subtitle}
              <label for="slide-field-5" class="ins-label" data-task="teks">{nkSinglePage ? nkFields?.subtitle || "Teks kedua" : isStiker ? "Isi (maks. 3 baris)" : lightFields?.subtitle || "Isi"}
                <textarea id="slide-field-5" rows={lightFields && !lightFields.subtitleLong ? 2 : 5} value={currentSlide.content.body || ""} on:input={(event) => updateSlideField("body", event.currentTarget.value)} placeholder={lightFields?.subtitlePlaceholder || ""} class="{ui.textarea}"></textarea>
              </label>
              {/if}
            {:else if currentSlide.templateSlideType === "fullImage"}
              <p class="text-muted-foreground text-xs" data-task="media">Foto penuh 4:5 tanpa layout editorial. Overlay, logo, dan footer mati sampai Anda membutuhkannya.</p>
              <div class="grid gap-2">
                <label class="ins-check" data-task="logo"><input type="checkbox" checked={currentSlide.content.showLogo === true} on:change={(event) => setSlideContent({ showLogo: event.currentTarget.checked })} />Tampilkan logo</label>
                <label class="ins-check" data-task="footer"><input type="checkbox" checked={currentSlide.content.showFooter === true} on:change={(event) => setSlideContent({ showFooter: event.currentTarget.checked })} />Tampilkan footer</label>
              </div>
              <label class="ins-label" data-task="judul">Overlay
                <select value={currentSlide.content.overlay || "none"} on:change={(event) => updateSlideField("overlay", event.currentTarget.value)} class="{ui.select}">
                  <option value="none">Tanpa overlay</option>
                  <option value="headline">Judul</option>
                  <option value="credit">Kredit sumber</option>
                  <option value="headline-credit">Judul + kredit</option>
                </select>
              </label>
              {#if ["headline", "headline-credit"].includes(currentSlide.content.overlay || "none")}
                <TitleField id="slide-overlay-headline" label="Judul overlay" rows={2} maxLength={160} boldButton={false}
                  value={currentSlide.content.headline || ""} onChange={(next) => updateSlideField("headline", next)} />
              {/if}
            {:else if currentSlide.templateSlideType === "quote"}
              <TitleField id="slide-field-7" label="Kutipan" rows={3} maxLength={220}
                value={currentSlide.content.quote || ""} onChange={(next) => updateSlideField("quote", next)} advanced={design && (!ownTitleType || ownLookCustom) ? titleAdvanced : undefined}
                {...(coverTitleSize ? titleLook : {})} styles={coverTitleSize && plainTitle ? titleStyles : undefined} />
              <!-- The Stiker kit's claim card shows only the quote and one line under it. -->
              {#if nkFoto !== "carousel-foto" && !isStiker}
              <label for="slide-field-8" class="ins-label" data-task="teks">Pembicara
                <input id="slide-field-8" type="text" value={currentSlide.content.author || ""} on:input={(event) => updateSlideField("author", event.currentTarget.value)} class="{ui.input}" />
              </label>
              {/if}
              <label for="slide-field-9" class="ins-label" data-task="teks">{nkFoto === "carousel-foto" ? "Pembuka" : isStiker ? "Pembicara / konteks (opsional)" : "Konteks / judul karya"}
                <input id="slide-field-9" type="text" value={currentSlide.content.note || ""} on:input={(event) => updateSlideField("note", event.currentTarget.value)} placeholder={nkFoto === "carousel-foto" ? "Tahukah kamu?" : ""} class="{ui.input}" />
              </label>
            {:else if currentSlide.templateSlideType === "closing"}
              <TitleField id="slide-field-10" label={isStiker || family ? "Judul penutup" : "Ajakan"} rows={2} maxLength={120}
                value={currentSlide.content.cta || ""} onChange={(next) => updateSlideField("cta", next)} advanced={design && (!ownTitleType || ownLookCustom) ? titleAdvanced : undefined}
                {...(coverTitleSize ? titleLook : {})} styles={coverTitleSize && plainTitle ? titleStyles : undefined} />
              {#if familyPage}
                <!-- Cahaya and Arcade: the accounts, large, and on some pages a note at the bottom. -->
                <label for="slide-field-11" class="ins-label" data-task="teks">Akun (satu per baris)
                  <textarea id="slide-field-11" rows="2" maxlength="120" value={currentSlide.content.handle || ""} on:input={(event) => updateSlideField("handle", event.currentTarget.value)} placeholder={$workspaceBrand.instagram || "@akunanda"} class="{ui.textarea}"></textarea>
                  <span class="text-muted-foreground text-xs">Kosongkan untuk memakai akun Instagram workspace.</span>
                </label>
                {#if lightFields?.source}
                <label for="slide-closing-note" class="ins-label" data-task="teks">{lightFields.source}
                  <textarea id="slide-closing-note" rows="2" maxlength="160" value={currentSlide.content.source || ""} on:input={(event) => updateSlideField("source", event.currentTarget.value)} placeholder={$workspaceBrand.tiktok ? `Di TikTok: ${$workspaceBrand.tiktok}` : lightFields.sourcePlaceholder || ""} class="{ui.textarea}"></textarea>
                </label>
                {/if}
              {:else}
              <label for="slide-field-11" class="ins-label" data-task="teks">{ownTitleType ? "Tombol" : "Akun media sosial"}
                <input id="slide-field-11" type="text" value={currentSlide.content.handle || ""} on:input={(event) => updateSlideField("handle", event.currentTarget.value)} placeholder={isStiker ? "Follow @akunanda" : isBincang ? "Simpan & bagikan" : "@akun"} class="{ui.input}" />
              </label>
              {/if}
            {:else if currentSlide.templateSlideType === "textPhotos" || currentSlide.templateSlideType === "eventRecap"}
              <label for="slide-photos-badge" class="ins-label" data-task="kategori">{currentSlide.templateSlideType === "eventRecap" ? "Label (opsional)" : "Kategori (opsional)"}
                <input id="slide-photos-badge" type="text" value={currentSlide.content.badge || ""} on:input={(event) => updateSlideField("badge", event.currentTarget.value)} placeholder={currentSlide.templateSlideType === "eventRecap" ? "Rekap" : "Contoh: Kata Mereka"} class="{ui.input}" />
              </label>
              <TitleField id="slide-photos-text" label={currentSlide.templateSlideType === "eventRecap" ? "Judul (opsional)" : "Teks di atas gambar"} rows={currentSlide.templateSlideType === "eventRecap" ? 2 : 3} maxLength={currentSlide.templateSlideType === "eventRecap" ? 110 : 220}
                value={currentSlide.content.heading || ""} onChange={(next) => updateSlideField("heading", next)}
                emphasis="huruf tebal" hint={currentSlide.templateSlideType === "eventRecap" ? "Contoh: Malam terakhir Kultur Fest. Kosongkan supaya fotonya lebih besar; kredit fotografer di Sumber." : "Enter untuk baris baru. Pilih kata lalu Tebalkan."}
                advanced={design && !isBincang ? titleAdvanced : undefined} {...titleLook} styles={plainTitle && titleSize ? titleStyles : undefined} />
            {:else if cleanEventPage}
              {#if cleanEventPage === "eventMoment"}
                <label for="slide-event-label" class="ins-label" data-task="kategori">Label momen
                  <input id="slide-event-label" type="text" maxlength="60" value={currentSlide.content.momentLabel || ""} on:input={(event) => updateSlideField("momentLabel", event.currentTarget.value)} placeholder="Hari 1 · 19.40 · Main Stage" class="{ui.input}" />
                  <span class="text-muted-foreground text-xs">Tampil di pojok kiri bawah foto. Kosongkan kalau tidak perlu.</span>
                </label>
                <TitleField id="slide-event-text" label="Cerita momen" rows={3} maxLength={200}
                  value={currentSlide.content.heading || ""} onChange={(next) => updateSlideField("heading", next)}
                  emphasis="huruf tebal" hint="Satu atau dua kalimat."
                  advanced={design && !isBincang ? titleAdvanced : undefined} {...titleLook} styles={plainTitle && titleSize ? titleStyles : undefined} />
              {:else}
                <label for="slide-event-badge" class="ins-label" data-task="kategori">{cleanEventPage === "eventCover" ? "Label di foto" : "Label (opsional)"}
                  <input id="slide-event-badge" type="text" maxlength="40" value={currentSlide.content.badge || ""} on:input={(event) => updateSlideField("badge", event.currentTarget.value)} placeholder={cleanEventPage === "eventCover" ? "Liputan" : cleanEventPage === "eventSpotlight" ? "Cosplayer" : "Hari 1"} class="{ui.input}" />
                  {#if cleanEventPage === "eventCover"}<span class="text-muted-foreground text-xs">Tampil dengan titik merah di pojok foto, seperti siaran langsung.</span>{/if}
                </label>
                <TitleField id="slide-event-name" label={cleanEventPage === "eventCover" ? "Nama event" : cleanEventPage === "eventSpotlight" ? "Nama" : "Judul"} rows={2} maxLength={cleanEventPage === "eventSpotlight" ? 60 : 110}
                  value={currentSlide.content.heading || ""} onChange={(next) => updateSlideField("heading", next)}
                  emphasis="huruf tebal" hint={cleanEventPage === "eventCover" ? "Contoh: Kultur Fest 2026: Tiga Hari Penuh Cosplay." : cleanEventPage === "eventStats" ? "Contoh: Hari pertama dalam angka." : cleanEventPage === "eventRundown" ? "Contoh: Rundown Minggu." : "Nama panggung atau nama asli."}
                  advanced={design && !isBincang ? titleAdvanced : undefined} {...titleLook} styles={plainTitle && titleSize ? titleStyles : undefined} />
                {#if cleanEventPage === "eventCover"}
                  <label for="slide-event-date" class="ins-label" data-task="teks">Tanggal
                    <input id="slide-event-date" type="text" maxlength="60" value={currentSlide.content.eventDate || ""} on:input={(event) => updateSlideField("eventDate", event.currentTarget.value)} placeholder="1–3 November 2026" class="{ui.input}" />
                  </label>
                  <label for="slide-event-place" class="ins-label" data-task="teks">Lokasi
                    <input id="slide-event-place" type="text" maxlength="70" value={currentSlide.content.eventPlace || ""} on:input={(event) => updateSlideField("eventPlace", event.currentTarget.value)} placeholder="JIExpo Kemayoran, Jakarta" class="{ui.input}" />
                  </label>
                {:else if cleanEventPage === "eventStats"}
                  <div class="ins-label" data-task="teks">
                    <span class="ins-label-row"><span>Angka</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{eventStats.length}/{EVENT_STATS_MAX}</span></span>
                    {#each eventStats as stat, index (index)}
                      <div class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2">
                        <input type="text" maxlength="12" class="{ui.input}" aria-label={`Angka ${index + 1}`} value={stat.value || ""} placeholder="12.400" on:input={(event) => setEventStats(eventStats.map((item, i) => i === index ? { ...item, value: event.currentTarget.value } : item))} />
                        <input type="text" maxlength="40" class="{ui.input}" aria-label={`Keterangan angka ${index + 1}`} value={stat.label || ""} placeholder="pengunjung" on:input={(event) => setEventStats(eventStats.map((item, i) => i === index ? { ...item, label: event.currentTarget.value } : item))} />
                        <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label={`Hapus angka ${index + 1}`} on:click={() => setEventStats(eventStats.filter((_, i) => i !== index))}><Icon name="close" size={15} /></button>
                      </div>
                    {/each}
                    {#if eventStats.length < EVENT_STATS_MAX}
                      <button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "justify-self-start" })} on:click={() => setEventStats([...eventStats, { value: "", label: "" }])}><Icon name="plus" size={14} />Tambah angka</button>
                    {/if}
                    <span class="text-muted-foreground text-xs">Angka pendek lebih kuat: 12.400, 86, 6 jam.</span>
                  </div>
                  <label for="slide-event-note" class="ins-label" data-task="teks">Catatan (opsional)
                    <textarea id="slide-event-note" rows="2" maxlength="160" value={currentSlide.content.body || ""} on:input={(event) => updateSlideField("body", event.currentTarget.value)} placeholder="Angka sementara dari panitia." class="{ui.textarea}"></textarea>
                  </label>
                {:else if cleanEventPage === "eventSpotlight"}
                  <label for="slide-event-desc" class="ins-label" data-task="teks">Keterangan
                    <textarea id="slide-event-desc" rows="3" maxlength="200" value={currentSlide.content.body || ""} on:input={(event) => updateSlideField("body", event.currentTarget.value)} placeholder="Cosplay Mihono Bourbon dari Umamusume." class="{ui.textarea}"></textarea>
                  </label>
                  <label for="slide-event-handle" class="ins-label" data-task="teks">Akun (opsional)
                    <input id="slide-event-handle" type="text" maxlength="40" value={currentSlide.content.handle || ""} on:input={(event) => updateSlideField("handle", event.currentTarget.value)} placeholder="@akun" class="{ui.input}" />
                  </label>
                {:else if cleanEventPage === "eventRundown"}
                  <label for="slide-event-rows" class="ins-label" data-task="teks">Acara
                    <textarea id="slide-event-rows" rows="7" value={currentSlide.content.body || ""} on:input={(event) => updateSlideField("body", event.currentTarget.value)} placeholder={"10.00 Pintu dibuka\n13.00–15.00 Lomba cosplay\n19.00 Konser penutup"} class="{ui.textarea}"></textarea>
                    <span class="text-muted-foreground text-xs">Satu baris per acara, mulai dengan jam (10.00 atau 13.00–15.00). Maksimal 10 baris.</span>
                  </label>
                {/if}
              {/if}
            {:else if currentSlide.templateSlideType === "product"}
              <label for="slide-product-badge" class="ins-label" data-task="kategori">Kategori (opsional)
                <input id="slide-product-badge" type="text" value={currentSlide.content.badge || ""} on:input={(event) => updateSlideField("badge", event.currentTarget.value)} placeholder="Contoh: Merch" class="{ui.input}" />
              </label>
              <TitleField id="slide-product-name" label="Nama produk" rows={2} maxLength={90}
                value={currentSlide.content.heading || ""} onChange={(next) => updateSlideField("heading", next)}
                emphasis="huruf tebal" hint="Contoh: Figure Ichigo Kurosaki 1/7."
                advanced={design && !isBincang ? titleAdvanced : undefined} {...titleLook} styles={plainTitle && titleSize ? titleStyles : undefined} />
              <label for="slide-product-desc" class="ins-label" data-task="teks">Deskripsi singkat
                <textarea id="slide-product-desc" rows="3" maxlength="240" value={currentSlide.content.body || ""} on:input={(event) => updateSlideField("body", event.currentTarget.value)} placeholder="Satu atau dua kalimat: ukuran, bahan, isi paket." class="{ui.textarea}"></textarea>
                <span class="text-muted-foreground text-xs">Makin panjang deskripsinya, makin kecil fotonya.</span>
              </label>
              <label for="slide-product-info" class="ins-label" data-task="teks">Harga / info (opsional)
                <input id="slide-product-info" type="text" maxlength="80" value={currentSlide.content.productInfo || ""} on:input={(event) => updateSlideField("productInfo", event.currentTarget.value)} placeholder="Rp 249.000 · Pre-order sampai 30 Nov" class="{ui.input}" />
                <span class="text-muted-foreground text-xs">Tampil di kotak warna penekanan di bawah deskripsi.</span>
              </label>
            {:else if currentSlide.templateSlideType === "photos"}
              <p class="text-muted-foreground text-xs" data-task="judul">Halaman ini hanya gambar, tanpa teks. Pilih satu atau dua gambar di Gambar, lalu seret garis di antara keduanya pada pratinjau untuk mengatur ukurannya.</p>
            {:else if ["twoImage", "grid4", "imageCaption", "textOnly"].includes(currentSlide.templateSlideType)}
              {#if currentSlide.templateSlideType !== "imageCaption"}
                <label for="slide-page-badge" class="ins-label" data-task="kategori">Kategori
                  <input id="slide-page-badge" type="text" value={currentSlide.content.badge || ""} on:input={(event) => updateSlideField("badge", event.currentTarget.value)} placeholder="Contoh: Film, Anime" class="{ui.input}" />
                </label>
              {/if}
              <TitleField id="slide-page-heading" label={currentSlide.templateSlideType === "imageCaption" ? "Judul (opsional)" : "Judul halaman"} rows={2} maxLength={160}
                value={currentSlide.content.heading || ""} onChange={(next) => updateSlideField("heading", next)} advanced={design ? titleAdvanced : undefined} {...titleLook} styles={plainTitle && titleSize ? titleStyles : undefined} />
              {#if currentSlide.templateSlideType === "imageCaption" || currentSlide.templateSlideType === "textOnly"}
                <label for="slide-page-body" class="ins-label" data-task="teks">{currentSlide.templateSlideType === "imageCaption" ? "Caption" : "Isi"}
                  <textarea id="slide-page-body" rows={currentSlide.templateSlideType === "textOnly" ? 7 : 3} value={currentSlide.content.body || ""} on:input={(event) => updateSlideField("body", event.currentTarget.value)} class="{ui.textarea}"></textarea>
                  {#if currentSlide.templateSlideType === "textOnly"}<span class="text-muted-foreground text-xs">Satu paragraf per baris. Awali baris dengan "- " untuk poin.</span>{/if}
                </label>
              {/if}
            {/if}
          </section>

          {#if isBincang}
            <!-- Bincang: this page's own layout, number, extra paragraph and title face. -->
            <section class="ins-section" data-task="teks">
              <div class="ins-heading"><h3>Halaman ini</h3></div>
              {#if currentImageMode === "carousel" && !extraPageType}
                <label for="nk-page-layout" class="ins-label">Desain halaman
                  <select id="nk-page-layout" class={ui.select} value={currentSlide.styleOverrides?.nkLayout || ""} on:change={(event) => setPageStyle({ nkLayout: event.currentTarget.value || undefined })}>
                    <option value="">Ikuti carousel</option>
                    {#each BINCANG_PAGE_LAYOUTS as option (option.id)}<option value={option.id}>{option.name}</option>{/each}
                  </select>
                  <span class="text-muted-foreground text-xs">Campur desain dalam satu carousel: halaman ini memakai susunan template lain, teksnya tetap.</span>
                </label>
              {/if}
              {#if nkNumbered}
                <label for="nk-page-number" class="ins-label">Nomor
                  <input id="nk-page-number" type="text" maxlength="12" value={currentSlide.content.nkNumber || ""} on:input={(event) => updateSlideField("nkNumber", event.currentTarget.value)} placeholder={String(Math.max(1, slideIndex)).padStart(2, "0")} class={ui.input} />
                </label>
              {/if}
              {#if nkTakesExtra}
                <label for="nk-page-extra" class="ins-label">Teks tambahan
                  <textarea id="nk-page-extra" rows="3" maxlength="600" value={currentSlide.content.nkExtra || ""} on:input={(event) => updateSlideField("nkExtra", event.currentTarget.value)} placeholder="Paragraf lain di bawah teks halaman (opsional)" class={ui.textarea}></textarea>
                </label>
              {/if}
              <label for="nk-title-font" class="ins-label">Font judul
                <select id="nk-title-font" class={ui.select} value={currentSlide.styleOverrides?.nkTitleFont || "auto"} on:change={(event) => setPageStyle({ nkTitleFont: event.currentTarget.value === "auto" ? undefined : event.currentTarget.value })}>
                  {#each Object.entries(BINCANG_TITLE_FONTS) as [id, name] (id)}<option value={id}>{name}</option>{/each}
                </select>
              </label>
            </section>
          {/if}

          {#if familyPage}
            <!-- Cahaya and Arcade: this page's arrangement, its number or score, and its rows. -->
            <FamilyFields editor={familyPage} content={currentSlide.content} numberPlaceholder={currentSlide.templateSlideType === "textImage" && familyPage.kind !== "angka" && familyPage.kind !== "stage-data" ? String(familyPlace?.itemNumber || 1) : ""}
              onfield={updateSlideField} onrows={(rows) => setSlideContent({ stats: rows })} onpage={(key, value) => setPageStyle({ [key]: value })} />
          {/if}

          {#if isSingleImage && currentSlide.templateSlideType === "cover"}
            <section class="ins-section" data-task="teks">
              <div class="ins-heading">
                <h3>Byline</h3>
                <label class="ins-check"><input type="checkbox" checked={currentSlide.content.showByline !== false} on:change={(event) => { currentSlide.content = { ...currentSlide.content, showByline: event.currentTarget.checked }; void handleUpdateSlideContent(); }} />Tampilkan</label>
              </div>
              {#if currentSlide.content.showByline !== false}
                <div class="byline-fields">
                  <label for="slide-byline-prefix" class="ins-label">Awalan
                    <input id="slide-byline-prefix" type="text" value={currentSlide.content.bylinePrefix ?? "Oleh"} on:input={(event) => updateSlideField("bylinePrefix", event.currentTarget.value)} placeholder="Oleh" class="{ui.input}" />
                  </label>
                  <label for="slide-byline-author" class="ins-label">Nama penulis
                    <input id="slide-byline-author" type="text" value={currentSlide.content.author || ""} on:input={(event) => updateSlideField("author", event.currentTarget.value)} placeholder="Nama penulis" class="{ui.input}" />
                  </label>
                </div>
                {#if currentUserName && currentSlide.content.author !== currentUserName}
                  <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between py-2 text-start whitespace-normal ins-suggestion" })} on:click={() => updateSlideField("author", currentUserName)}><span>Nama akun: {currentUserName}</span><strong>Pakai</strong></button>
                {/if}
              {/if}
            </section>
          {/if}

          <!-- Tweet: the card credits the account itself (no source line). -->
          {#if !isTweetCard && !(mkFields && currentSlide.templateSlideType === "cover" && !mkFields.source) && !(lightFields && !lightFields.source) && currentSlide.templateSlideType !== "quote" && currentSlide.templateSlideType !== "closing" && (currentSlide.templateSlideType !== "fullImage" || ["credit", "headline-credit"].includes(currentSlide.content.overlay || "none"))}
            <section class="ins-section" data-task="sumber">
              <label for="slide-field-6" class="ins-label">{lightFields ? lightFields.source : (mkFields || cleanFields) && currentSlide.templateSlideType === "cover" ? (mkFields || cleanFields)?.source : "Sumber / kredit"}
                <input id="slide-field-6" type="text" value={currentSlide.content.source || ""} on:input={(event) => updateSlideField("source", event.currentTarget.value)} placeholder={lightFields ? lightFields.sourcePlaceholder || "" : (mkFields || cleanFields) && currentSlide.templateSlideType === "cover" ? (mkFields || cleanFields)?.sourcePlaceholder || "" : "Nama situs atau © pemilik karya, mis. Dexerto"} class="{ui.input}" />
              </label>
              {#if captions?.[0]?.structuredContent?.copyright?.[0] && currentSlides.some((slide: any) => slideTakesSource(slide) && slide.content?.source !== captions[0].structuredContent.copyright[0])}
                <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between py-2 text-start whitespace-normal ins-suggestion" })} disabled={applyingSource} on:click={() => applySourceToAll(captions[0].structuredContent.copyright[0])}>
                  <span>Saran AI: {captions[0].structuredContent.copyright[0]}</span><strong>{applyingSource ? "Menerapkan…" : currentSlides.filter(slideTakesSource).length > 1 ? "Pakai di semua halaman" : "Pakai"}</strong>
                </button>
              {/if}
              {#if articleSource && currentSlides.some((slide: any) => slideTakesSource(slide) && slide.content?.source !== articleSource)}
                <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between py-2 text-start whitespace-normal ins-suggestion" })} disabled={applyingSource} on:click={() => applySourceToAll()}>
                  <span>Sumber artikel: {articleSource}</span><strong>{applyingSource ? "Menerapkan…" : currentSlides.filter(slideTakesSource).length > 1 ? "Pakai di semua halaman" : "Pakai"}</strong>
                </button>
              {/if}
            </section>
          {/if}
          {/if}
        </div>



      <div class="ins-stack carousel-media-controls" hidden={activePanel !== "design"}>
        {#if isRanking}
          <p class="text-muted-foreground text-xs mb-0">Gambar setiap baris dipilih di Baris, pada daftar baris.</p>
          <RankingStyleControls value={rankingStyle} brand={$workspaceBrand} rowCount={Array.isArray(currentSlide.content.rows) ? currentSlide.content.rows.length : 4}
            on:change={(event) => handleUpdateSlideStyle({ ...(currentSlide.styleOverrides || {}), ...event.detail })} />
        {:else}
        {#if design}
          <section class="ins-section" data-task="media" data-image-slot-keep data-slot-active={activeSlotKey || undefined}>
            {#if design === "news-new"}<div class="ins-heading"><h3>Media halaman {slideIndex + 1}</h3></div>{/if}            {#if design === "news-new"}
              {#each [
                { key: "image", label: "Gambar 1", empty: "Pilih gambar utama" },
                { key: "secondaryImage", label: "Gambar 2", empty: "Tanpa gambar kedua" },
                { key: "tertiaryImage", label: "Gambar 3", empty: "Tanpa gambar ketiga" },
              ] as slot, slotIndex}
                <div class="media-slot" data-slot-control={slot.key}>
                  <div class="ins-label-row"><span class="ins-label">{slot.label}</span>
                    <span class="flex gap-1">
                      {#if slotIndex > 0}<button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" aria-label={`Pindahkan ${slot.label} ke kiri`} on:click={() => swapNewsNewImages(slot.key as any, slotIndex === 1 ? "image" : "secondaryImage")}><Icon name="chevron-left" size={14} /></button>{/if}
                      {#if slotIndex < 2}<button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" aria-label={`Pindahkan ${slot.label} ke kanan`} on:click={() => swapNewsNewImages(slot.key as any, slotIndex === 0 ? "secondaryImage" : "tertiaryImage")}><Icon name="chevron-right" size={14} /></button>{/if}
                    </span>
                  </div>
                  <button type="button" class="choice media-slot-button" aria-pressed={activeSlotKey === slot.key} on:click={() => chooseSlotImage(slot.key as SlideSlotKey)}>
                    <Icon name="image" size={16} /><span class="min-w-0 flex-1 truncate">{assetName(currentSlide.content[slot.key], slot.empty)}</span><Icon name="chevron-right" size={14} />
                  </button>
                  {#if currentSlide.content[slot.key]}
                    {#each ["X", "Y"] as axis}
                      {@const cropKey = `${slot.key === "image" ? "crop" : slot.key.replace("Image", "Crop")}${axis}`}
                      <SizeField label={`Posisi ${axis === "X" ? "horizontal" : "vertikal"}`} value={currentSlide.content[cropKey] ?? 50} min={0} max={100} unit="%" onchange={(next) => { currentSlide.content[cropKey] = next; handleUpdateSlideContent(); }} />
                    {/each}
                  {/if}
                </div>
              {/each}
              <p class="text-muted-foreground text-xs">Satu gambar memenuhi area atas, dua gambar terbagi dua kolom, tiga gambar memakai satu panel besar dan dua panel bertumpuk.</p>
            {:else}
              {#if nkItemPhoto}
                <div class="ins-label">
                  <span id="nk-item-photo">Susunan gambar</span>
                  <div class="seg" role="group" aria-labelledby="nk-item-photo">
                    {#each Object.entries(BINCANG_ITEM_PHOTOS) as [id, name] (id)}
                      <button type="button" aria-pressed={nkItemPhoto === id} on:click={() => setSlideContent({ nkPhoto: id as BincangItemPhoto })}>{name}</button>
                    {/each}
                  </div>
                </div>
              {/if}
              {#if nkPhotoSized}
                <SizeField label="Ukuran foto" value={Number(currentSlide.styleOverrides?.nkPhotoSize ?? 100)} min={BINCANG_PHOTO_SIZE.min} max={BINCANG_PHOTO_SIZE.max} step={5} unit="%" release hint="Foto lebih tinggi atau lebih pendek; teks di bawahnya ikut bergeser." onchange={(next) => setPageStyle({ nkPhotoSize: next === 100 ? undefined : next })} />
              {/if}
              {#if cleanPhotoPage && cleanPhotoFilled.length >= 2}
                <!-- Clean picture pages: how the pictures share the page; the line in the preview drags too. -->
                <div class="ins-label">
                  <span id="clean-photo-arrange">Susunan gambar</span>
                  <div class="seg" role="group" aria-labelledby="clean-photo-arrange">
                    {#each [...(cleanPhotoPage === "eventRecap" && cleanPhotoFilled.length >= 3 ? [{ id: "mosaic", name: "Mosaik" }] : []), { id: "rows", name: "Atas–bawah" }, { id: "grid", name: cleanPhotoFilled.length === 2 ? "Kiri–kanan" : "Grid" }] as option (option.id)}
                      <button type="button" aria-pressed={cleanPhotoArrange === option.id} on:click={() => setSlideContent({ photoArrange: option.id as CleanPhotoArrange })}>{option.name}</button>
                    {/each}
                  </div>
                </div>
                <SizeField label={cleanPhotoArrange === "mosaic" ? (cleanPhotoGrid(cleanPhotoCount, "mosaic", cleanPhotoSplit).axis === "x" ? "Lebar foto utama" : "Tinggi foto utama") : cleanPhotoGrid(cleanPhotoCount, cleanPhotoArrange, cleanPhotoSplit).axis === "x" ? "Lebar gambar kiri" : cleanPhotoArrange === "rows" ? "Tinggi gambar atas" : "Tinggi baris atas"} name="Pembagian gambar" value={cleanPhotoSplit} min={PHOTO_SPLIT.min} max={PHOTO_SPLIT.max} unit="%" release hint="Atau seret garis di antara gambar pada pratinjau." onchange={(next) => setPhotoSplit(next)} />
              {/if}
              <MediaPanel title={isLayers ? "Foto" : `Gambar halaman ${slideIndex + 1}`} empty={familyPlace?.panorama?.part === "kanan" ? `Halaman ini berbagi satu foto lebar dengan halaman ${familyPlace.panorama.owner + 1}. Ganti fotonya di sana.` : family ? "Halaman ini tanpa foto." : undefined} slots={mediaSlots} layout={isLayers ? undefined : mediaLayoutValue}
                layouts={design === "spotlight" ? ["single", "split-x", "split-y"] : undefined}
                circlePosition={currentSlide.content.circlePosition || "bottom-right"}
                fit={(pageControls as any)?.mediaFit === "contain" ? "contain" : "cover"}
                radius={Number((pageControls as any)?.mediaRadius ?? (design === "classic" ? 32 : 0))}
                onPick={(key) => openAssetPicker(key)}
                onRemove={(key) => setSlideContent({ [key]: "" })}
                onFocus={focusSlot}
                onLayout={(layout) => setSlideContent({ mediaLayout: layout })}
                onCirclePosition={(position) => setSlideContent({ circlePosition: position })}
                onFit={currentSlide.templateSlideType === "fullImage" || isLayers || isBincang ? undefined : (fit) => handleUpdateSlideStyle({ ...pageControls, mediaFit: fit })}
                onRadius={currentSlide.templateSlideType === "fullImage" || isLayers || ownLookCustom || isBincang || isQuoteCard || isTweetCard ? undefined : (radius) => handleUpdateSlideStyle({ ...pageControls, mediaRadius: radius })} />
            {/if}
          </section>

          {#if currentSlide.templateSlideType !== "fullImage" && !isLayers}
            <section class="ins-section">
              <CarouselDesignControls value={pageControls} pageColor={ownLookDefaults?.backgroundColor || "#FFFFFF"} canvasHeight={templateSize?.height || 1350} singleImage={isSingleImage} quoteCard={isQuoteCard} tweetCard={isTweetCard} bincang={isBincang} bincangLabel={Boolean(nkFoto) && nkFoto !== "carousel-foto"} stiker={isStiker} stikerLayout={mkLayout || ""} cahaya={isCahaya} arcade={isArcade} pose={familyPage?.pose ?? null} clean={isClean} photoPage={Boolean(cleanPhotoPage || cleanProductPage || cleanEventPage)} on:change={(event) => handleUpdateSlideStyle(event.detail)} />
            </section>
          {/if}
        {/if}

        {#if isLayers}
          <!-- A builder design draws its own look: warna, huruf and posisi are edited in the template. -->
          <section class="ins-section" data-task="warna">
            <div class="ins-heading"><h3>Desain</h3></div>
            <p class="text-muted-foreground text-xs">Desain dari template buatan “{output?.config?.layerTemplateName || "Template buatan"}”{output?.config?.layerDocEdited ? ", sudah diubah untuk konten ini" : ""}. Posisi, ukuran, font, warna, dan kaca diatur di Tata letak.</p>
            {#if layerOutdated}<button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "justify-self-start" })} disabled={refreshingLayer} on:click={() => resetOwnLayerDoc(true)}><Icon name="refresh" size={14} />Pakai versi terbaru template</button>{/if}
            {#if userRole === "admin" && layerSource}<a class={buttonVariants({ variant: "outline", size: "sm", class: "justify-self-start" })} href={`/templates/builder/${layerSource.id}`}><Icon name="edit" size={14} />Edit template</a>{/if}
          </section>
          {#if layerDoc}
            {#each LAYER_ELEMENT_TASKS as elementTask (elementTask)}
              {#if layersOfTask(layerDoc, currentSlide?.content?.layerPage || "", elementTask).length}
                <section class="ins-section" data-task={elementTask}>
                  <div class="ins-heading"><h3>{elementTask === "kartu" ? "Kartu" : "Tampilan elemen"}</h3></div>
                  <p class="text-muted-foreground text-xs">Klik elemen di pratinjau untuk membuka pengaturannya. Hanya desain konten ini yang berubah.</p>
                  <LayerElementControls doc={layerDoc} base={layerSource?.doc ?? null} pageId={currentSlide?.content?.layerPage || ""} task={elementTask} selectedId={selectedLayer.id} selectedAt={selectedLayer.at} onchange={setOwnLayerDoc} />
                </section>
              {/if}
            {/each}
          {/if}
          {#if layerDoc}
            <section class="ins-section" data-task="tataletak">
              <div class="ins-heading"><h3>Tata letak</h3></div>
              <p class="text-muted-foreground text-xs">Mengubah desain konten ini saja. Template “{output?.config?.layerTemplateName || "Template buatan"}” dan konten lain tidak ikut berubah.</p>
              <LayerAdjustPanel doc={layerDoc} pageId={currentSlide?.content?.layerPage || ""} onchange={setOwnLayerDoc} />
              <LayerList doc={layerDoc} pageId={currentSlide?.content?.layerPage || ""} onchange={setOwnLayerDoc} />
              <div class="flex flex-wrap gap-2">
                <a class={buttonVariants({ variant: "outline", size: "sm" })} href={`/content/${output.contentId}/design/${output.id}`} data-testid="edit-own-design"><Icon name="edit" size={14} />Edit desain konten ini</a>
                {#if output?.config?.layerDocEdited && layerSource}<button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} disabled={refreshingLayer} on:click={() => resetOwnLayerDoc()}><Icon name="undo" size={14} />Kembalikan ke template</button>{/if}
              </div>
              <p class="text-muted-foreground text-xs">“Edit desain konten ini” membuka semua pengaturan (seret, font, warna tiap elemen), paling nyaman di komputer.</p>
            </section>
          {/if}
        {:else if ownLookCustom}
        <section class="ins-section" data-slot-active={activeSlotKey || undefined}>
          <EditorialStyleControls
            showEmphasis={true}
            showDecorations={true}
            showHeadline={false}
            baseStyles={ownLookDefaults || {}}
            value={pageControls}
            showSourceInput={false}
            showCategory={true}
            showSummary={true}
            summaryFont={true}
            showLogo={currentSlide.templateSlideType !== "fullImage"}
            logoDesign={design || ""}
            showFooter={false}
            adaptiveHeadline={false}
            on:change={(event) => handleUpdateSlideStyle(event.detail)}
          />
          {#if currentSlides.length > 1}
            <button type="button" data-task="warna" class={buttonVariants({ variant: "outline", size: "sm", class: "mt-3 w-full" })} disabled={applyingBranding} on:click={applyLookToAll}>
              <Icon name="copy" size={14} />{applyingBranding ? "Menerapkan…" : "Terapkan gaya ini ke semua halaman"}
            </button>
          {/if}
        </section>
        {:else if !isBincang}
        <!-- Bincang draws from its own keys only (palette, logo, label, title font, photo size): none of these controls reach it. -->
        <section class="ins-section" data-slot-active={activeSlotKey || undefined}>
          <EditorialStyleControls
            showEmphasis={output?.templateId === "tmpl_news_poster_images" || isSingleImage || (currentEditorialControls as any)?.headline?.emphasisBackgroundEnabled}
            showDecorations={true}
            showHeadline={!design}
            value={currentEditorialControls}
            source={currentSlide.content.source || ""}
            showSourceInput={false}
            showCategory={currentSlide.templateSlideType !== "fullImage" && !isQuoteCard && !isTweetCard}
            showSummary={currentSlide.templateSlideType !== "fullImage" && output?.templateId !== "tmpl_fact_card_images" && !isQuoteCard && !isTweetCard}
            showLogo={currentSlide.templateSlideType !== "fullImage"}
            logoDesign={design || ""}
            showByline={isSingleImage}
            showFooter={currentSlide.templateSlideType !== "fullImage"}
            adaptiveHeadline={false}
            on:change={(event) => handleUpdateSlideStyle(event.detail)}
          />
          {#if currentSlide.templateSlideType !== "fullImage" && currentSlides.length > 1}
            <button type="button" data-task="logo footer" class={buttonVariants({ variant: "outline", size: "sm", class: "mt-3 w-full" })} disabled={applyingBranding} on:click={applyBrandingToAll}>
              <Icon name="copy" size={14} />{applyingBranding ? "Menerapkan…" : "Terapkan logo & footer ke semua halaman"}
            </button>
          {/if}
        </section>
        {/if}
        {/if}
      </div>
      </div>
    {/if}
  </svelte:fragment>
</StudioShell>

<AddSlideGallery bind:open={addSlideOpen} choices={addSlideChoices} ratio={canvasRatio} busy={addingSlide} onPick={(type) => void handleAddSlide(type)} />

<!-- The image bar's "Unggah footer" for a custom-footer slot (same checks and messages as a paste). -->
<input bind:this={footerPickInput} type="file" class="sr-only" tabindex="-1" aria-hidden="true" accept="image/png,image/jpeg,image/webp" on:change={pickedFooter} />

<ImagePicker
  bind:open={showAssetPickerModal}
  title={pickerTitle}
  images={pickerList}
  selectedId={currentSlide?.content?.[assetPickerSlot] || ""}
  onPick={pickAsset}
  onUpload={uploadPickerAsset}
  onRemove={assetPickerSlot !== "image" ? () => pickAsset("") : undefined}
  removeLabel={assetPickerSlot === "secondaryImage" && design === "spotlight" ? "Tanpa foto inset" : "Tanpa gambar"}
  crop={pickerCrop}
  onCrop={cropPickerAsset}
  cropAspect={slotAspect(assetPickerSlot)}
  emptyText="Belum ada gambar. Unggah gambar untuk mulai memakai halaman ini."
  search={imageSearch}
  library={libraryImages}
/>

<style>
  /* Export pixels over the 360 px preview; only the canvas's own elements take the pointer. */
  .layer-canvas-host { position: absolute; left: 0; top: 0; transform-origin: top left; pointer-events: none; }
  .byline-fields { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: .75rem; }
  .carousel-preview-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; }
  .carousel-preview-start { display: flex; min-width: 0; flex: 1; flex-wrap: wrap; align-items: center; gap: .5rem; }
  .carousel-preview-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: .5rem; }
  .carousel-preview-title { flex: 1; min-width: 0; overflow: hidden; color: var(--foreground); font-size: .8125rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
  .carousel-zoom select { width: auto; min-width: 6rem; padding-block: .4rem; font-size: .8125rem; }

  /* Filmstrip: one horizontal strip under the canvas at every size. */
  .carousel-filmstrip { min-width: 0; }
  /* Cards follow the stage's width (a quarter of it, within limits) and scroll sideways. */
  .carousel-slide-list { display: grid; grid-auto-flow: column; grid-auto-columns: clamp(4.25rem, 22%, 6.5rem); gap: .5rem; overflow-x: auto; padding: 2px 2px .4rem; scroll-snap-type: x proximity; scrollbar-width: thin; }
  .carousel-slide-card { display: grid; align-content: start; min-width: 0; padding: .25rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--card); scroll-snap-align: start; }
  .carousel-slide-card.is-selected { border-color: var(--foreground); box-shadow: inset 0 0 0 1px var(--foreground); }
  /* Several pages picked: each has a ring; the bar above the strip acts on all of them. */
  .carousel-slide-card.is-picked { border-color: var(--primary); box-shadow: inset 0 0 0 1px var(--primary), 0 0 0 2px color-mix(in oklab, var(--primary) 25%, transparent); }
  .carousel-pick-bar { display: flex; flex-wrap: wrap; align-items: center; gap: .375rem; margin-bottom: .5rem; padding: .375rem .5rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--card); }
  .carousel-pick-bar__count { flex: 1; min-width: 6rem; font-size: .8125rem; font-weight: 600; }
  /* A page being dragged to a new place: it fades where it was, a line shows where it lands. */
  .carousel-slide-list { position: relative; }
  .carousel-slide-list.is-sorting { cursor: grabbing; scroll-snap-type: none; user-select: none; }
  .carousel-slide-list.is-sorting .carousel-slide-select { cursor: grabbing; }
  .carousel-slide-card.is-dragging { opacity: .45; }
  .carousel-drop-mark { position: absolute; top: 2px; bottom: .4rem; z-index: 2; width: 3px; margin-left: -1.5px; border-radius: 2px; background: var(--primary); pointer-events: none; }
  .carousel-slide-select { display: grid; gap: .3rem; width: 100%; text-align: left; border-radius: .45rem; }
  .carousel-slide-select:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .carousel-slide-card__thumb { position: relative; display: grid; place-items: center; overflow: hidden; border-radius: .4rem; background: var(--muted); }
  .carousel-slide-card__thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .carousel-thumbnail { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
  .carousel-slide-card__number { position: absolute; top: .2rem; left: .2rem; min-width: 1.15rem; padding: .05rem .3rem; border-radius: .3rem; background: rgb(0 0 0 / .72); color: #fff; font-size: .6875rem; font-variant-numeric: tabular-nums; font-weight: 700; line-height: 1.3; text-align: center; }
  .carousel-slide-card__label { overflow: hidden; padding-inline: .15rem; color: var(--foreground); font-size: .6875rem; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
  .carousel-slide-actions { display: flex; flex-shrink: 0; gap: .25rem; }
  /* The open page's name and its actions, above the strip (from 768 px; phones name the page in the preview header). */
  .carousel-page-bar { display: none; }
  @media (min-width: 768px) {
    .carousel-page-bar { display: flex; min-width: 0; align-items: center; justify-content: space-between; gap: .5rem; margin-bottom: .5rem; }
    .carousel-page-bar__title { min-width: 0; overflow: hidden; color: var(--muted-foreground); font-size: .8125rem; font-variant-numeric: tabular-nums; text-overflow: ellipsis; white-space: nowrap; }
    .carousel-page-bar__title strong { color: var(--foreground); font-weight: 650; }
    .carousel-preview-title { display: none; }
  }
  .carousel-slide-actions :global(button) { padding-inline: .5rem; }
  /* Always in view at the end of the strip, whatever the scroll. */
  .carousel-add-tile { display: grid; align-content: start; min-width: 0; padding: .25rem; border: 1px dashed var(--border); border-radius: var(--radius); scroll-snap-align: start; position: sticky; right: 0; z-index: 1; background: var(--background); }
  .carousel-add-tile:hover { border-style: solid; background: var(--card); }
  .carousel-add-tile__box { display: grid; place-items: center; border-radius: .4rem; color: var(--foreground); }

  /* Phones: a compact strip so the sticky stage leaves room for editing. */
  @media (max-width: 767px) {
    .carousel-preview-heading :global(.render-chip), .carousel-zoom { display: none; }
    .carousel-slide-list { grid-auto-columns: 3.5rem; gap: .35rem; padding-bottom: .15rem; }
    .carousel-slide-card, .carousel-add-tile { padding: .15rem; }
    .carousel-slide-card__label, .carousel-slide-actions { display: none; }
  }
  .media-slot { display: grid; gap: .5rem; scroll-margin: 1rem; }
  .media-slot-button { width: 100%; }
  /* The control of the image slot selected in the preview: ink (DESIGN.md: selected states are ink). */
  .media-slot-button[aria-pressed="true"] { border-color: var(--foreground); box-shadow: inset 0 0 0 1px var(--foreground); }
  .ins-section[data-slot-active="image"] :global([data-slot-control="image"]),
  .ins-section[data-slot-active="secondaryImage"] :global([data-slot-control="secondaryImage"]),
  .ins-section[data-slot-active="tertiaryImage"] :global([data-slot-control="tertiaryImage"]),
  .ins-section[data-slot-active="footer"] :global([data-slot-control="footer"]) { border-radius: .65rem; box-shadow: 0 0 0 .25rem var(--card), 0 0 0 calc(.25rem + 2px) var(--foreground); }
  :global([data-slot-control="footer"]) { scroll-margin: 1rem; }
  /* Phones (the page scrolls): the preview stays stuck under the app bar; scroll a control in below it. */
  @media (max-width: 767px) {
    .media-slot, :global([data-slot-control="footer"]) { scroll-margin-top: calc(min(46dvh, 27rem) + 6rem); }
  }

  .layer-refresh { display: grid; gap: .5rem; padding: .75rem; border: 1px solid var(--border); border-radius: var(--radius); background: color-mix(in oklab, var(--muted) 40%, transparent); font-size: .8125rem; }
  .layer-refresh button { justify-self: start; }
</style>
