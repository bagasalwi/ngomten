<script lang="ts">
  import { workspaceHeight } from "$lib/workspace-height";
  import WorkIdentityFields from "$lib/components/WorkIdentityFields.svelte";
  import { workIdentityFromMetadata, type WorkIdentity } from "@mokusocial/shared/src/work-identity";
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import ScaledPreview from "$lib/components/ScaledPreview.svelte";
  import { getBuiltInTemplateDefaults, IMAGE_DESIGNS, imageDesignForTemplate, renderFullImageHtml, resolveEditorialStyles, slideEditorialCopy } from "@mokusocial/template-engine";
  import { invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { onMount } from "svelte";
  import CanvaEditor from "$lib/components/CanvaEditor.svelte";
  import CarouselDesignControls from "$lib/components/CarouselDesignControls.svelte";
  import EditorialStyleControls from "$lib/components/EditorialStyleControls.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { getWorkflowProgress, workflowStageLabel } from "$lib/workflow";
  import { renderClientCarousel, renderClientVideo } from "$lib/client-renderer";
  import type { ClientRenderManifest } from "@mokusocial/shared";

  export let data;
  let activeTab: "outputs" | "caption" | "overview" | "source" | "publishing" | "activity" = "outputs";

  $: content = data.content;
  $: outputs = data.outputs || [];
  $: assets = data.assets || [];
  $: captions = data.captions || [];
  $: metadata = data.metadata || [];
  $: approvals = data.approvals || [];
  $: publications = data.publications || [];
  $: auditLogs = data.auditLogs || [];
  $: templates = data.templates || [];
  $: availableTemplates = templates.filter((template) => template.isActive && template.type === newOutputType);
  $: currentImageMode = currentOutput?.config?.imageMode === "single" ? "single" : "carousel";
  $: carouselTemplateOptions = IMAGE_DESIGNS
    .filter((definition) => definition.allowedModes.includes(currentImageMode))
    .flatMap((definition) => {
      const template = templates.find((item) => item.id === definition.id && item.isActive && item.type === "carousel");
      return template ? [{ ...template, label: definition.name }] : [];
    });
  $: if (availableTemplates.length > 0 && !availableTemplates.some((template) => template.id === newOutputTemplate)) {
    newOutputTemplate = availableTemplates[0].id;
  }
  $: socialAccounts = data.socialAccounts || [];
  $: workflow = getWorkflowProgress(content, outputs);
  $: isAutoProcessing = ["draft", "ingesting", "ingested", "preparing"].includes(content?.contentStatus);
  let existingSourceNotice = false;
  let isRetryingPreparation = false;
  let pollInFlight = false;

  async function refreshContentState() {
    if (pollInFlight) return;
    pollInFlight = true;
    try {
      // Refresh this page's data directly. This avoids relying solely on
      // invalidateAll(), which can leave the hydrated page showing the
      // initial preparing state when a worker finishes during navigation/HMR.
      const response = await fetch(`/api/content/${content.id}`, { cache: "no-store" });
      if (!response.ok) return;
      const payload = await response.json();
      data = { ...data, ...payload };
      if (serverRenderOutputId) {
        const renderedOutput = payload.outputs?.find((output: any) => output.id === serverRenderOutputId);
        if (renderedOutput?.status === "rendered" || renderedOutput?.status === "failed") {
          renderStatusMessage = renderedOutput.status === "rendered"
            ? "Video MP4 siap diunduh."
            : "Render video gagal. Coba lagi atau periksa Jobs untuk detailnya.";
          serverRenderOutputId = null;
          isRendering = false;
        }
      }
    } catch {
      // A transient polling failure should be retried on the next tick.
    } finally {
      pollInFlight = false;
    }
  }

  onMount(() => {
    existingSourceNotice = new URLSearchParams(window.location.search).get("existing") === "1";
    const runningVideo = outputs.find((output: any) => output.type === "video" && output.status === "rendering");
    if (runningVideo) {
      serverRenderOutputId = runningVideo.id;
      isRendering = true;
      renderStatusMessage = "Video MP4 sedang dirender…";
    }
    void refreshContentState();
    const refreshTimer = window.setInterval(async () => {
      if (!isAutoProcessing && !serverRenderOutputId) return;
      await refreshContentState();
    }, 2000);
    return () => window.clearInterval(refreshTimer);
  });

  async function retryPreparation() {
    isRetryingPreparation = true;
    try {
      const response = await fetch(`/api/content/${content.id}/process`, { method: "POST" });
      if (!response.ok) throw new Error("Retry gagal dijadwalkan.");
      await invalidateAll();
    } catch (error: any) {
      renderStatusMessage = error?.message || "Retry gagal dijadwalkan.";
    } finally {
      isRetryingPreparation = false;
    }
  }

  // Selected output in Outputs tab
  let selectedOutputId: string = "";
  $: {
    if (!selectedOutputId && outputs.length > 0) {
      selectedOutputId = outputs[0].id;
    }
  }

  $: currentOutput = outputs.find((o) => o.id === selectedOutputId);
  $: currentRenderAsset = assets.find((asset) => asset.outputId === currentOutput?.id && asset.role === "render" && (!currentOutput?.activeRenderId || asset.renderId === currentOutput.activeRenderId));
  $: currentSlides = (data.slides || []).filter((s) => s.outputId === selectedOutputId).sort((a, b) => a.position - b.position);
  $: imageAssets = assets.filter((asset) => asset.type === "image" && asset.role !== "render");
  $: supportsFullImage = ["classic", "spotlight", "cinema", "notes", "news-poster"].includes(imageDesignForTemplate(currentOutput?.templateId) || "");

  // Selected slide in Carousel Studio
  let selectedSlideId: string = "";
  $: {
    if (!selectedSlideId && currentSlides.length > 0) {
      selectedSlideId = currentSlides[0].id;
    } else if (selectedSlideId && !currentSlides.some((s) => s.id === selectedSlideId) && currentSlides.length > 0) {
      selectedSlideId = currentSlides[0].id;
    }
  }
  $: currentSlide = currentSlides.find((s) => s.id === selectedSlideId);
  $: currentEditorialControls = currentOutput && currentSlide
    ? {
        ...resolveEditorialStyles({
          ...(currentOutput.config || {}),
          ...(currentOutput.config?.editorialStyle || {}),
          ...(currentSlide.styleOverrides || {}),
          ...(currentSlide.styleOverrides?.editorialStyle || {}),
        }, imageDesignForTemplate(currentOutput.templateId) || "classic"),
        variantId: currentSlide.styleOverrides?.variantId || currentOutput.config?.variantId,
      }
    : {};

  function slideImageUrl(slide: any): string {
    const value = slide?.content?.image;
    if (!value) return "";
    if (String(value).startsWith("http") || String(value).startsWith("/")) return value;
    const asset = assets.find((item) => item.id === value);
    return asset ? `/api/storage/${asset.storageKey}` : value;
  }

  let carouselPanel: "text" | "design" | "template" = "text";
  let carouselZoom = 1;
  let wideInspector = false;
  onMount(() => {
    const query = window.matchMedia('(min-width: 1200px) and (min-height: 680px)');
    const update = () => wideInspector = query.matches;
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  });
  $: slideIndex = currentSlides.findIndex(slide => slide.id === selectedSlideId);
  function selectAdjacentSlide(offset: number) {
    const next = currentSlides[slideIndex + offset];
    if (next) selectedSlideId = next.id;
  }
  function editorialInput(slide: any) {
    return {
      design: imageDesignForTemplate(currentOutput?.templateId)!, slideType: slide.templateSlideType,
      ...slideEditorialCopy(slide.templateSlideType, slide.content),
      category: slide.content.badge,
      source: slide.content.source, facts: slide.content.facts, imageUrl: slideImageUrl(slide),
      secondaryImageUrl: slideImageUrl({ content: { image: slide.content.secondaryImage } }),
      tertiaryImageUrl: slideImageUrl({ content: { image: slide.content.tertiaryImage } }),
      cropX: slide.content.cropX, cropY: slide.content.cropY,
      secondaryCropX: slide.content.secondaryCropX, secondaryCropY: slide.content.secondaryCropY,
      tertiaryCropX: slide.content.tertiaryCropX, tertiaryCropY: slide.content.tertiaryCropY,
      style: { ...currentOutput?.config, ...currentOutput?.config?.editorialStyle, ...slide.styleOverrides, ...slide.styleOverrides?.editorialStyle },
      overlay: slide.content.overlay,
    };
  }

  function outputDisplayName(output: any): string {
    const imageTemplate = IMAGE_DESIGNS.find((definition) => definition.id === output?.templateId);
    if (!imageTemplate || !/^(Gambar Tunggal|Carousel): /.test(output?.name || "")) return output?.name || "";
    const modeLabel = output?.config?.imageMode === "single" ? "Gambar Tunggal" : "Carousel";
    return `${modeLabel}: ${imageTemplate.name}`;
  }

  // Modal States
  let showCreateOutputModal = false;
  let newOutputType: "carousel" | "video" = "video";
  let newOutputName = "";
  let newOutputTemplate = "tmpl_mokultur_white_reels";

  let showAssetPickerModal = false;
  let assetPickerSlot = "image";
  let assetUploadInput: HTMLInputElement;
  let isUploadingAsset = false;
  let assetUploadError = "";
  let isRendering = false;
  let renderStatusMessage = "";
  let renderHeartbeatTimer: number | undefined;
  let serverRenderOutputId: string | null = null;
  let pendingClientRender: { manifest: ClientRenderManifest; artifacts: Blob[] } | null = null;
  let slideSaveStatus: "idle" | "saving" | "saved" | "error" = "idle";
  let isSavingCarouselDefault = false;
  let carouselDefaultMessage = "";
  let isChangingCarouselTemplate = false;
  let carouselTemplateMessage = "";
  let carouselTemplateError = false;

  // Caption Tab States
  let captionContext = data.content?.context || data.content?.sourceText || "";
  let captionTrigger = `MOKULTUR CAPTION ${data.content?.title || ""}`;
  let captionCustomNotes = "";
  let captionEditorialPrimary = false;
  let workIdentity: WorkIdentity = workIdentityFromMetadata(data.metadata || []);
  let identityContentId = data.content.id;
  let identitySaving = false;
  let identityMessage = "";
  let identityError = false;
  $: if (data.content.id !== identityContentId) {
    workIdentity = workIdentityFromMetadata(data.metadata || []);
    identityContentId = data.content.id;
    identityMessage = "";
  }

  async function saveIdentity() {
    identitySaving = true;
    identityError = false;
    identityMessage = "";
    try {
      const response = await fetch(`/api/content/${content.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workIdentity }),
      });
      if (!response.ok) throw new Error("Identitas gagal disimpan. Coba lagi.");
      identityMessage = "Identitas tersimpan";
      return true;
    } catch (error) {
      identityError = true;
      identityMessage = error instanceof Error ? error.message : "Identitas gagal disimpan.";
      return false;
    } finally { identitySaving = false; }
  }
  let isGeneratingCaption = false;
  let activeCaptionIndex = 0;
  $: currentCaption = captions[activeCaptionIndex] || null;
  let isEditingCaption = false;
  let editableCaptionText = "";
  let copyFeedback = false;

  async function copyCaption() {
    if (!currentCaption) return;
    try {
      await navigator.clipboard.writeText(currentCaption.renderedContent);
      copyFeedback = true;
      setTimeout(() => (copyFeedback = false), 2500);
    } catch {
      // ignore
    }
  }

  $: if (currentCaption && !isEditingCaption) {
    editableCaptionText = currentCaption.renderedContent;
  }
  $: if (!captionContext && data.content) {
    captionContext = data.content.context || data.content.sourceText || "";
  }
  $: if (!captionTrigger && data.content) {
    captionTrigger = `MOKULTUR CAPTION ${data.content.title || ""}`;
  }

  async function handleSaveOutputConfig(newConfig: any, templateId?: string, outputName?: string) {
    if (!currentOutput) return;
    const response = await fetch(`/api/outputs/${currentOutput.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        config: newConfig,
        ...(templateId ? { templateId } : {}),
        ...(outputName ? { name: outputName } : {}),
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Gagal menyimpan desain.");
    await invalidateAll();
  }

  async function handleCarouselTemplateChange(event: Event) {
    if (!currentOutput) return;
    await selectCarouselTemplate((event.currentTarget as HTMLSelectElement).value);
  }

  async function selectCarouselTemplate(nextTemplateId: string) {
    if (!currentOutput || isChangingCarouselTemplate) return;
    if (!nextTemplateId || nextTemplateId === currentOutput.templateId) return;

    const template = carouselTemplateOptions.find((item) => item.id === nextTemplateId);
    if (!template) return;

    const currentConfig = currentOutput.config || {};
    const generatedOutputNames = IMAGE_DESIGNS.flatMap((definition) => [
      `Gambar Tunggal: ${definition.name}`,
      `Carousel: ${definition.name}`,
    ]);
    const nextOutputName = generatedOutputNames.includes(currentOutput.name)
      ? `${currentImageMode === "single" ? "Gambar Tunggal" : "Carousel"}: ${template.label}`
      : undefined;
    const preservedConfig = Object.fromEntries(
      ["imageMode", "variantId", "sourceAssetIds", "aiSynced"]
        .filter((key) => currentConfig[key] !== undefined)
        .map((key) => [key, currentConfig[key]])
    );

    isChangingCarouselTemplate = true;
    carouselTemplateMessage = "";
    carouselTemplateError = false;
    try {
      await slideContentSave;
      await handleSaveOutputConfig({
        ...getBuiltInTemplateDefaults(nextTemplateId),
        ...(template.defaultConfig || {}),
        ...preservedConfig,
        imageTemplateId: nextTemplateId,
        autoGenerated: false,
      }, nextTemplateId, nextOutputName);
      carouselTemplateMessage = `Template diubah ke ${template.label}. Konten slide tetap tersimpan.`;
    } catch (error) {

      carouselTemplateError = true;
      carouselTemplateMessage = error instanceof Error ? error.message : "Gagal mengganti template.";
    } finally {
      isChangingCarouselTemplate = false;
    }
  }

  async function handleSaveTemplateDefault(templateId: string, config: any) {
    const response = await fetch(`/api/templates/${templateId}/default-config`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Gagal menyimpan default template.");
    await invalidateAll();
  }

  async function saveCarouselDefault() {
    if (!currentOutput?.templateId || !currentSlide) return;
    if (!window.confirm("Simpan gaya carousel ini sebagai default template untuk output baru?")) return;
    isSavingCarouselDefault = true;
    carouselDefaultMessage = "";
    try {
      await handleSaveTemplateDefault(currentOutput.templateId, {
        ...(currentOutput.config || {}),
        ...(currentSlide.styleOverrides || {}),
      });
      carouselDefaultMessage = "Default carousel tersimpan.";
    } catch (error) {
      carouselDefaultMessage = error instanceof Error ? error.message : "Gagal menyimpan default carousel.";
    } finally {
      isSavingCarouselDefault = false;
    }
  }

  // Publishing Tab States
  let publishPlatform: "instagram" | "facebook" | "tiktok" = "instagram";
  let publishAccountId: string = "";
  let isPublishing = false;
  let publishError = "";
  let publishSuccess = "";
  let inviteCollab = true;
  let collabAccount = "ngobrolinkultur";

  // Auto-initialize collab account from IG social account metadata if available
  $: {
    const igAcc = socialAccounts.find((a) => a.platform === "instagram");
    const defaultCollab = (igAcc?.metadata as any)?.defaultCollaborators?.[0];
    if (defaultCollab && collabAccount === "ngobrolinkultur") {
      collabAccount = defaultCollab;
    }
  }

  async function handleQuickPublish(platform: "instagram" | "facebook" | "tiktok") {
    publishPlatform = platform;
    await handlePublish();
  }

  $: isApproved = approvals.length > 0;

  // Status Badge Class
  function getStatusClass(status: string) {
    switch (status) {
      case "draft": return "badge-draft";
      case "ingested": return "badge-ingested";
      case "rendered": return "badge-rendered";
      case "caption_ready": return "badge-rendered";
      case "caption_failed": return "badge-failed";
      case "approved": return "badge-approved";
      case "published": return "badge-published";
      case "failed": return "badge-failed";
      default: return "badge-draft";
    }
  }

  // --- Output & Slide Actions ---
  async function handleCreateOutput() {
    if (!newOutputName) {
      newOutputName = newOutputType === "carousel" ? "Instagram Carousel" : "Instagram Reel";
    }

    const res = await fetch(`/api/content/${content.id}/outputs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: newOutputType,
        name: newOutputName,
        templateId: newOutputTemplate,
      }),
    });

    if (res.ok) {
      const { output } = await res.json();
      showCreateOutputModal = false;
      newOutputName = "";
      await invalidateAll();
      selectedOutputId = output.id;
    }
  }

  function openAssetPicker(slot = "image") {
    assetPickerSlot = slot;
    assetUploadError = "";
    showAssetPickerModal = true;
  }

  async function uploadContentAsset(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !currentSlide) return;
    isUploadingAsset = true;
    assetUploadError = "";
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(`/api/content/${content.id}/assets`, { method: "POST", body: formData });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Gagal mengunggah gambar.");
      const nextAsset = payload.asset;
      data = { ...data, assets: [nextAsset, ...(data.assets || []).filter((asset) => asset.id !== nextAsset.id)] };
      currentSlide.content[assetPickerSlot] = nextAsset.id;
      await handleUpdateSlideContent();
      showAssetPickerModal = false;
    } catch (error) {
      assetUploadError = error instanceof Error ? error.message : "Gagal mengunggah gambar.";
    } finally {
      isUploadingAsset = false;
      input.value = "";
    }
  }

  async function handleAddSlide(slideType: "textImage" | "fullImage" | "quote" | "closing") {
    if (!currentOutput) return;
    const seededContent = slideType === "fullImage"
      ? { image: currentSlide?.content?.image || "", cropX: 50, cropY: 50, overlay: "none", headline: "", source: "" }
      : {};
    const res = await fetch(`/api/outputs/${currentOutput.id}/slides`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateSlideType: slideType, content: seededContent, insertAfterSlideId: selectedSlideId || undefined }),
    });
    if (res.ok) {
      const { slide } = await res.json();
      await invalidateAll();
      selectedSlideId = slide.id;
    }
  }

  async function handleDuplicateSlide(slideId: string) {
    const res = await fetch(`/api/slides/${slideId}/duplicate`, { method: "POST" });
    if (res.ok) {
      const { slide } = await res.json();
      await invalidateAll();
      selectedSlideId = slide.id;
    }
  }

  let deletingSlideId = "";
  async function handleDeleteSlide(slideId: string) {
    if (deletingSlideId) return;
    if (currentSlides.length <= 1) {
      alert("A carousel output must have at least 1 slide.");
      return;
    }
    deletingSlideId = slideId;
    try {
      await slideContentSave;
      const res = await fetch(`/api/slides/${slideId}`, { method: "DELETE" });
      if (!res.ok) {
        const result = await res.json().catch(() => ({}));
        throw new Error(result.error || "Slide gagal dihapus. Coba lagi.");
      }
      await invalidateAll();
    } catch (error) {
      renderStatusMessage = error instanceof Error ? error.message : "Slide gagal dihapus. Coba lagi.";
    } finally {
      deletingSlideId = "";
    }
  }

  async function handleMoveSlide(index: number, direction: "up" | "down") {
    if (!currentOutput) return;
    const newSlides = [...currentSlides];
    const targetIdx = direction === "up" ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= newSlides.length) return;

    const temp = newSlides[index];
    newSlides[index] = newSlides[targetIdx];
    newSlides[targetIdx] = temp;

    const slideIds = newSlides.map((s) => s.id);
    await fetch(`/api/outputs/${currentOutput.id}/slides/reorder`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slideIds }),
    });
    await invalidateAll();
  }

  let slideContentSave = Promise.resolve();
  let slideSaveRevision = 0;

  function updateSlideField(key: string, value: string) {
    if (!currentSlide) return;
    currentSlide.content = { ...currentSlide.content, [key]: value };
    void handleUpdateSlideContent();
  }

  async function handleUpdateSlideContent() {
    if (!currentSlide) return;
    const nextContent = { ...currentSlide.content };
    const slideId = currentSlide.id;
    data = {
      ...data,
      slides: (data.slides || []).map((slide) => slide.id === slideId ? { ...slide, content: nextContent } : slide),
    };
    const revision = ++slideSaveRevision;
    slideSaveStatus = "saving";
    slideContentSave = slideContentSave.catch(() => undefined).then(async () => {
      const response = await fetch(`/api/slides/${slideId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: nextContent }),
      });
      if (!response.ok) throw new Error("Gagal menyimpan isi slide");
    });
    try {
      await slideContentSave;
      if (revision === slideSaveRevision) slideSaveStatus = "saved";
      window.setTimeout(() => { if (revision === slideSaveRevision && slideSaveStatus === "saved") slideSaveStatus = "idle"; }, 2000);
    } catch {
      if (revision === slideSaveRevision) slideSaveStatus = "error";
    }
  }

  async function handleUpdateSlideStyle(styleOverrides: any) {
    if (!currentSlide) return;
    const slideId = currentSlide.id;
    data = { ...data, slides: (data.slides || []).map(slide => slide.id === slideId ? { ...slide, styleOverrides } : slide) };
    const patch = structuredClone(styleOverrides);
    const revision = ++slideSaveRevision;
    slideSaveStatus = "saving";
    slideContentSave = slideContentSave.catch(() => undefined).then(async () => {
      const response = await fetch(`/api/slides/${slideId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ styleOverrides: patch }),
      });
      if (!response.ok) throw new Error("Gagal menyimpan gaya slide");
    });
    try { await slideContentSave; if (revision === slideSaveRevision) slideSaveStatus = "saved"; }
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

  async function handleRenderOutput() {
    if (!currentOutput) return;
    isRendering = true;
    renderStatusMessage = `Memulai render ${currentOutput.type}...`;

    let keepRenderLease = false;
    let keepServerRender = false;
    try {
      if (currentOutput.type === "carousel") await slideContentSave;
      const res = await fetch(`/api/outputs/${currentOutput.id}/render`, {
        method: "POST",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        renderStatusMessage = `Render gagal dijadwalkan: ${err.message || "Unknown error"}`;
        isRendering = false;
        return;
      }

      const payload = await res.json();
      if (payload.mode === "server") {
        serverRenderOutputId = currentOutput.id;
        renderStatusMessage = "Video MP4 sedang dirender…";
        keepServerRender = true;
        void refreshContentState();
        return;
      }
      const manifest = payload.manifest as ClientRenderManifest;
      renderHeartbeatTimer = window.setInterval(() => {
        void fetch(`/api/renders/${manifest.renderId}/heartbeat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ progress: 1 }),
        });
      }, 30_000);
      let renderedArtifacts: Blob[];
      if (manifest.type === "carousel") {
        const blobs = await renderClientCarousel(manifest, (progress) => {
          renderStatusMessage = progress.message || `${progress.phase}: ${progress.completed}/${progress.total}`;
        });
        renderedArtifacts = blobs;
      } else {
        const blob = await renderClientVideo(manifest, (progress) => {
          renderStatusMessage = progress.message || `${progress.phase}: ${progress.completed}%`;
        });
        renderedArtifacts = [blob];
      }
      pendingClientRender = { manifest, artifacts: renderedArtifacts };
      keepRenderLease = true;
      renderStatusMessage = "Render selesai di perangkat. Pilih Download atau Upload.";
    } catch (err: any) {
      renderStatusMessage = `Render failed: ${err.message}`;
    } finally {
      if (!keepRenderLease) {
        if (renderHeartbeatTimer) window.clearInterval(renderHeartbeatTimer);
        renderHeartbeatTimer = undefined;
      }
      isRendering = keepServerRender;
      if (!keepRenderLease && !keepServerRender) setTimeout(() => (renderStatusMessage = ""), 6000);
    }
  }

  async function discardPendingRender() {
    if (!pendingClientRender) return;
    await fetch(`/api/renders/${pendingClientRender.manifest.renderId}/cancel`, { method: "POST" }).catch(() => undefined);
    if (renderHeartbeatTimer) window.clearInterval(renderHeartbeatTimer);
    renderHeartbeatTimer = undefined;
    pendingClientRender = null;
  }

  async function downloadPendingRender() {
    if (!pendingClientRender) return;
    const { manifest, artifacts } = pendingClientRender;
    artifacts.forEach((artifact, index) => {
      const url = URL.createObjectURL(artifact);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = manifest.type === "video"
        ? `render-${manifest.outputId}.${artifact.type === "video/webm" ? "webm" : "mp4"}`
        : `slide-${String(index + 1).padStart(2, "0")}.png`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    await discardPendingRender();
    renderStatusMessage = "File berhasil diunduh.";
  }

  async function uploadPendingRender() {
    if (!pendingClientRender) return;
    const { manifest, artifacts } = pendingClientRender;
    isRendering = true;
    try {
      for (let index = 0; index < artifacts.length; index += 1) {
        renderStatusMessage = manifest.type === "carousel" ? `Uploading slide ${index + 1} of ${artifacts.length}…` : "Uploading video…";
        const artifact = artifacts[index];
        const upload = await fetch(`/api/renders/${manifest.renderId}`, {
          method: "POST",
          headers: manifest.type === "carousel"
            ? { "Content-Type": "image/png", "X-Artifact-Kind": "slide", "X-Artifact-Position": String(index + 1) }
            : { "Content-Type": artifact.type, "X-Artifact-Kind": "video" },
          body: artifact,
        });
        if (!upload.ok) throw new Error((await upload.json().catch(() => ({}))).message || "Upload failed");
      }
      const complete = await fetch(`/api/renders/${manifest.renderId}/complete`, { method: "POST" });
      if (!complete.ok) throw new Error((await complete.json().catch(() => ({}))).message || "Render completion failed");
      renderStatusMessage = "Upload selesai. File siap digunakan di Mokusocial.";
      await invalidateAll();
      pendingClientRender = null;
      if (renderHeartbeatTimer) window.clearInterval(renderHeartbeatTimer);
      renderHeartbeatTimer = undefined;
    } catch (err: any) {
      renderStatusMessage = `Upload gagal: ${err.message}`;
    } finally {
      isRendering = false;
    }
  }

  // --- Caption Actions ---
  async function handleGenerateCaption() {
    if (!await saveIdentity()) return;
    isGeneratingCaption = true;
    try {
      const res = await fetch(`/api/content/${content.id}/captions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: captionContext,
          trigger: captionTrigger,
          customNotes: captionCustomNotes,
          additionalInstruction: captionEditorialPrimary
            ? "Editorial Context & Angle adalah referensi utama. Gunakan sekitar 80% arah kreatif caption dari context tersebut; jangan menambahkan detail yang tidak tersedia di context atau verified facts."
            : undefined,

        }),
      });
      if (res.ok) {
        await invalidateAll();
        activeCaptionIndex = 0;
      }
    } finally {
      isGeneratingCaption = false;
    }
  }

  async function handleSaveCaptionEdit() {
    if (!currentCaption) return;
    await fetch(`/api/captions/${currentCaption.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ renderedContent: editableCaptionText }),
    });
    isEditingCaption = false;
    await invalidateAll();
  }

  // --- Approval & Publishing Actions ---
  async function handleApprove() {
    const res = await fetch(`/api/content/${content.id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        outputId: currentOutput?.id,
        captionId: currentCaption?.id,
        approvedBy: "Chief Editor",
      }),
    });
    if (res.ok) {
      await invalidateAll();
    }
  }

  async function handlePublish() {
    if (!currentOutput) {
      alert("Please select an output to publish.");
      return;
    }
    const account = socialAccounts.find((a) => a.platform === publishPlatform) || socialAccounts[0];
    if (!account) {
      alert(`No social account configured for platform ${publishPlatform}`);
      return;
    }

    isPublishing = true;
    publishError = "";

    try {
      // 1. Create publication record
      const createRes = await fetch(`/api/content/${content.id}/publications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          outputId: currentOutput.id,
          captionId: currentCaption?.id,
          socialAccountId: account.id,
          platform: publishPlatform,
          settings: {
            collaborators: (publishPlatform === "instagram" && inviteCollab && collabAccount?.trim())
              ? [collabAccount.trim().replace(/^@/, "")]
              : [],
            shareToFeed: true,
          },
        }),
      });

      if (!createRes.ok) {
        throw new Error("Failed to create publication record");
      }

      const { publication } = await createRes.json();

      // 2. Trigger execute publish (checks Section 58 safety rule!)
      const pubRes = await fetch(`/api/publications/${publication.id}/publish`, {
        method: "POST",
      });

      const pubJson = await pubRes.json();
      if (!pubJson.success) {
        throw new Error(pubJson.error || "Publishing execution failed");
      }

      publishSuccess = `Berhasil diposting ke ${publishPlatform.toUpperCase()}! Post ID: ${pubJson.publication?.externalPostId || 'OK'}`;
      setTimeout(() => (publishSuccess = ""), 6000);
      await invalidateAll();
    } catch (err: any) {
      publishError = err.message || "Failed to publish";
    } finally {
      isPublishing = false;
    }
  }
</script>

<svelte:head>
  <title>{content?.title || "Content editor"} · Mokusocial</title>
</svelte:head>

<div class="editor-page space-y-6" class:editor-page--studio={activeTab === "outputs" && !!currentOutput} use:workspaceHeight>
  <!-- Notifications -->
  {#if existingSourceNotice}
    <div class="editor-notice flex items-start justify-between gap-4 rounded-xl border border-neutral-300 bg-neutral-100 p-4 text-sm text-neutral-800 dark:border-white/20 dark:bg-white/10 dark:text-slate-200" role="status">
      <span>Source ini sudah memiliki content. Workspace existing dibuka tanpa membuat duplikat.</span>
      <button type="button" on:click={() => (existingSourceNotice = false)} class="btn-icon shrink-0 text-neutral-500 hover:text-black dark:hover:text-white" aria-label="Tutup pemberitahuan">&times;</button>
    </div>
  {/if}

  {#if isAutoProcessing}
    <div class="editor-notice editor-notice--processing flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-4 text-sm text-neutral-700 dark:border-white/10 dark:bg-[#12151C] dark:text-slate-300" role="status" aria-live="polite">
      <span class="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"></span>
      <div>
        <p class="font-semibold text-neutral-900 dark:text-white">Menyiapkan content…</p>
        <p class="mt-0.5 text-xs text-neutral-500 dark:text-slate-400">Source sedang diproses, AI Caption dibuat, dan Studio &amp; Reels akan muncul otomatis jika video ditemukan.</p>
      </div>
    </div>
  {:else if ["ingest_failed", "processing_failed"].includes(content.contentStatus)}
    <div class="editor-notice editor-notice--error flex flex-col gap-3 rounded-xl border border-neutral-300 bg-neutral-100 p-4 text-sm text-neutral-800 dark:border-white/20 dark:bg-white/10 dark:text-slate-200 sm:flex-row sm:items-center sm:justify-between" role="alert">
      <div>
        <p class="font-semibold text-neutral-900 dark:text-white">{content.contentStatus === "ingest_failed" ? "Source belum berhasil diimpor." : "Content belum berhasil diproses."}</p>
        <p class="mt-0.5 text-xs text-neutral-600 dark:text-slate-400">{auditLogs.find((entry: any) => entry.eventType === (content.contentStatus === "ingest_failed" ? "content.import_failed" : "content.processing_failed"))?.details?.message || "Periksa apakah link menuju video publik yang masih tersedia, lalu coba lagi."}</p>
      </div>
      <button type="button" on:click={retryPreparation} disabled={isRetryingPreparation} class="btn-primary min-h-11 justify-center shrink-0 text-sm disabled:opacity-[0.55]">
        {isRetryingPreparation ? "Menjadwalkan…" : "Coba lagi"}
      </button>
    </div>
  {:else if content.contentStatus === "caption_failed"}
    <div class="editor-notice editor-notice--error flex flex-col gap-3 rounded-xl border border-neutral-300 bg-neutral-100 p-4 text-sm text-neutral-800 dark:border-white/20 dark:bg-white/10 dark:text-slate-200 sm:flex-row sm:items-center sm:justify-between" role="alert">
      <div>
        <p class="font-semibold text-neutral-900 dark:text-white">AI Caption belum berhasil dibuat.</p>
        <p class="mt-0.5 text-xs text-neutral-600 dark:text-slate-400">{["youtube", "tiktok", "facebook"].includes(content.sourceType) && !content.sourceText && !content.context ? "Deskripsi video tidak tersedia. Tambahkan konteks di tab Caption untuk membuat caption." : "Studio tetap tersedia untuk source video. Coba ulang untuk menyinkronkan headline dan copyright AI."}</p>
      </div>
      {#if ["youtube", "tiktok", "facebook"].includes(content.sourceType) && !content.sourceText && !content.context}
        <button type="button" on:click={() => (activeTab = "caption")} class="btn-primary min-h-11 justify-center shrink-0 text-sm">Tambah konteks</button>
      {:else}
        <button type="button" on:click={retryPreparation} disabled={isRetryingPreparation} class="btn-primary min-h-11 justify-center shrink-0 text-sm disabled:opacity-[0.55]">
          {isRetryingPreparation ? "Menjadwalkan…" : "Retry AI Caption"}
        </button>
      {/if}
    </div>
  {/if}

  <div class="editor-navigation space-y-6">
  <!-- Content Workspace Header -->
  <div class="editor-header bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-4 sm:p-6 shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
    <div class="editor-header__copy space-y-2">
      <div class="editor-header__meta flex items-center gap-2 flex-wrap">
        <a href="/content" class="editor-back text-xs text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white font-medium transition-colors flex items-center gap-1">
          <span>&larr; Content</span>
        </a>
        <span class="text-xs text-neutral-300 dark:text-neutral-700">/</span>
        <span class="text-xs font-mono text-neutral-500 dark:text-neutral-400 font-semibold truncate max-w-[9rem] sm:max-w-none" title={content.id}>{content.id}</span>
        <span class="editor-chip inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-neutral-100 dark:bg-white/5 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-white/10">
          {content.sourceType}
        </span>
        <span class="editor-stage workflow-stage workflow-stage-{workflow.stage}"><Icon name={workflow.stage === 'rendered' ? 'flag' : workflow.stage === 'generated' ? 'check-circle' : 'edit'} size={14} />{workflowStageLabel[workflow.stage]}</span>
      </div>
      <h1 class="text-2xl lg:text-3xl font-black text-neutral-900 dark:text-white tracking-tight leading-tight">{content.title}</h1>
      {#if content.sourceUrl}
        <p class="text-xs font-mono text-neutral-500 dark:text-neutral-400 truncate max-w-2xl">
          Source: <a href={content.sourceUrl} target="_blank" rel="noreferrer" class="text-neutral-800 dark:text-neutral-300 underline hover:text-black dark:hover:text-white transition-colors">{content.sourceUrl}</a>
        </p>
      {/if}
    </div>

    <div class="editor-header__actions flex items-center gap-2 flex-wrap shrink-0">
      <button on:click={() => (showCreateOutputModal = true)} class="editor-button editor-button--secondary bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-2 transition-all">
        <Icon name="plus" size={14} />
        <span>Output Baru</span>
      </button>
    </div>
  </div>

  <!-- Workspace Navigation Tabs -->
  <div class="editor-tabs flex items-center gap-1.5 border-b border-neutral-200 dark:border-white/10 pb-px overflow-x-auto" role="tablist" aria-label="Content workspace sections">
    {#each [
      { id: 'outputs', label: `Design (${outputs.length})`, icon: 'templates' },
      { id: 'caption', label: `Caption (${captions.length})`, icon: 'captions' },
      { id: 'overview', label: 'Details', icon: 'dashboard' },
      { id: 'source', label: 'Source & assets', icon: 'inbox' },
      { id: 'activity', label: `Activity (${auditLogs.length})`, icon: 'clock' }
    ] as tab}
      <button
        class="editor-tab px-4 py-2.5 text-xs font-bold transition-all border-b flex items-center gap-2 whitespace-nowrap rounded-t-lg {
          activeTab === tab.id
            ? 'border-black dark:border-white text-black dark:text-white bg-neutral-100 dark:bg-white/[0.08]'
            : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-50 dark:hover:bg-white/[0.02]'
        }"
        role="tab"
        aria-selected={activeTab === tab.id}
        on:click={() => (activeTab = tab.id as any)}
      >
        <Icon name={tab.icon} size={14} class="opacity-80" />
        <span>{tab.label}</span>
      </button>
    {/each}
  </div>
  </div>

  {#if currentOutput}
    <div class="editor-action-dock fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200 bg-white/95 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] backdrop-blur dark:border-white/10 dark:bg-[#121214]/95 md:hidden">
      <div class="flex w-full min-w-0 gap-2 px-1">
        {#if currentOutput.status === "rendered" && currentRenderAsset}
          <a href="/api/storage/{currentRenderAsset.storageKey}?download=1&amp;filename={encodeURIComponent(currentRenderAsset.originalFilename || currentOutput.name)}" download={currentRenderAsset.originalFilename || currentOutput.name} class="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white"><Icon name="download" size={17} />Download</a>
        {:else}
          <button type="button" on:click={handleRenderOutput} disabled={isRendering || isAutoProcessing} class="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-black px-4 text-sm font-bold text-white disabled:opacity-50 dark:bg-white dark:text-black">
            <Icon name={isRendering ? "refresh" : "assets"} size={17} class={isRendering ? "animate-spin" : ""} />{isRendering ? "Rendering…" : "Render output"}
          </button>
        {/if}
        <button type="button" on:click={() => (showCreateOutputModal = true)} class="flex min-h-12 w-12 items-center justify-center rounded-xl border border-neutral-300 text-neutral-800 dark:border-white/20 dark:text-white" aria-label="Create output"><Icon name="plus" size={18} /></button>
      </div>
    </div>
  {/if}

  <!-- TAB CONTENT -->

  <!-- 1. OVERVIEW TAB -->
  {#if activeTab === "overview"}
    <div class="space-y-6">
      <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-3 shadow-xs">
          <span class="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Context & Concept</span>
          <p class="text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed whitespace-pre-line font-medium">
            {content.context || "Belum ada editorial context yang didefinisikan."}
          </p>
        </div>

        <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-3 shadow-xs">
          <span class="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Multi-Format Outputs</span>
          <div class="space-y-2">
            {#if outputs.length === 0}
              <p class="text-xs text-neutral-400">Belum ada output yang dibuat.</p>
            {:else}
              {#each outputs as out}
                <div class="flex items-center justify-between text-xs p-2.5 rounded-xl bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200/60 dark:border-white/5">
                  <span class="font-bold text-neutral-900 dark:text-white truncate mr-2">{outputDisplayName(out)}</span>
                  <span class="uppercase text-[10px] px-2 py-0.5 rounded font-bold shrink-0 {getStatusClass(out.status)}">{out.status}</span>
                </div>
              {/each}
            {/if}
          </div>
        </div>

        <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-3 shadow-xs">
          <span class="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Render progress</span>
          <div class="text-xs space-y-2.5">
            <div class="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-[#0B0D11]">
              <span class="text-neutral-500 dark:text-neutral-400 font-medium">Outputs ready:</span>
              <span class="font-bold text-neutral-900 dark:text-white">{workflow.renderedCount} of {workflow.outputCount}</span>
            </div>
            <p class="text-neutral-500 dark:text-neutral-400">A green flag means every current output is ready to download.</p>
          </div>
        </div>
      </div>
    </div>

  <!-- 2. SOURCE TAB -->
  {:else if activeTab === "source"}
    <div class="space-y-6">
      <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-4 shadow-xs">
        <h3 class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Source Information</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div class="p-3 rounded-xl bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200/60 dark:border-white/5">
            <span class="text-neutral-500 dark:text-neutral-400 block mb-1 text-[11px] font-semibold">Platform Asal</span>
            <span class="font-mono text-neutral-900 dark:text-white uppercase font-bold text-sm">{content.sourceType}</span>
          </div>
          <div class="p-3 rounded-xl bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200/60 dark:border-white/5">
            <span class="text-neutral-500 dark:text-neutral-400 block mb-1 text-[11px] font-semibold">External Post ID</span>
            <span class="font-mono text-neutral-900 dark:text-white font-bold text-sm truncate block">{content.sourceExternalId || "N/A"}</span>
          </div>
        </div>

        {#if content.sourceText}
          <div class="border-t border-neutral-200 dark:border-white/10 pt-4 space-y-2">
            <span class="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">Ingested Source Text</span>
            <div class="bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-4 text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed font-mono whitespace-pre-wrap">
              {content.sourceText}
            </div>
          </div>
        {/if}
      </div>

      <!-- Ingested Media Assets -->
      <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 shadow-xs space-y-4">
        <h3 class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Source Media Assets ({assets.length})</h3>
        {#if assets.length === 0}
          <p class="text-xs text-neutral-400 py-4">Belum ada media asset yang diunduh.</p>
        {:else}
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {#each assets as asset}
              <div class="border border-neutral-200 dark:border-white/10 rounded-xl overflow-hidden bg-neutral-50 dark:bg-[#0B0D11] group shadow-2xs hover:border-black dark:hover:border-white transition-all">
                <div class="h-32 bg-neutral-200 dark:bg-black/40 flex items-center justify-center overflow-hidden">
                  {#if asset.type === "image"}
                    <img src="/api/storage/{asset.storageKey}" alt={asset.originalFilename || "Asset"} class="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                  {:else}
                    <Icon name="film" size={28} class="text-neutral-400 dark:text-neutral-500 group-hover:text-black dark:group-hover:text-white transition-colors" />
                  {/if}
                </div>
                <div class="p-2.5 text-[10px] space-y-1">
                  <div class="font-mono truncate text-neutral-900 dark:text-white font-bold">{asset.originalFilename || asset.id}</div>
                  <div class="flex items-center justify-between text-neutral-500 dark:text-neutral-400 font-medium">
                    <span class="uppercase font-bold">{asset.role}</span>
                    <span>{asset.width && asset.height ? `${asset.width}x${asset.height}` : asset.type}</span>
                  </div>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>

  <!-- 3. OUTPUTS TAB (CAROUSEL & VIDEO STUDIOS) -->
  {:else if activeTab === "outputs"}
    <div class="outputs-workspace space-y-6">
      <!-- Output Selector Tabs -->
      <div class="output-selector flex items-center justify-between border-b border-neutral-200 dark:border-white/10 pb-3 gap-2">
        <div class="flex min-w-0 items-center gap-2 overflow-x-auto">
          {#each outputs as out}
            <button
              type="button"
              aria-pressed={selectedOutputId === out.id}
              class="btn-compact shrink-0 whitespace-nowrap rounded-xl text-xs font-bold transition-all {
                selectedOutputId === out.id
                  ? 'bg-black text-white dark:bg-white dark:text-black shadow-xs'
                  : 'bg-white dark:bg-[#12151C] text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white border border-neutral-200 dark:border-white/10 hover:bg-neutral-50 dark:hover:bg-white/5'
              }"
              on:click={() => (selectedOutputId = out.id)}
            >
              <Icon name={out.type === 'carousel' ? 'assets' : 'film'} size={13} class={selectedOutputId === out.id ? 'text-white dark:text-black' : 'text-neutral-400 dark:text-neutral-500'} />
              <span>{outputDisplayName(out)}</span>
              <span class="text-[10px] uppercase px-1.5 py-0.5 rounded font-bold {getStatusClass(out.status)}">{out.status}</span>
            </button>
          {/each}
        </div>

        {#if currentCaption}<button type="button" class="carousel-add output-copy-caption" on:click={copyCaption}><Icon name="copy" size={13} /><span>{copyFeedback ? 'Tersalin' : 'Salin caption'}</span></button>{/if}
        <button type="button" on:click={() => (showCreateOutputModal = true)} class="btn-compact bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold rounded-xl transition-all shrink-0">
          <Icon name="plus" size={13} />
          <span>Add Output</span>
        </button>
      </div>

      {#if currentOutput}
        <!-- CAROUSEL STUDIO -->
        {#if currentOutput.type === "carousel"}
          <div class="carousel-studio">
            <div class="carousel-toolbar">
              <div class="carousel-toolbar__title"><strong>{currentImageMode === 'single' ? 'Studio gambar' : 'Studio carousel'}</strong><span>1080 × 1350 px</span></div>
              <div class="carousel-toolbar__actions">
                <button type="button" class="carousel-add carousel-template-shortcut" on:click={() => carouselPanel = 'template'}><Icon name="templates" size={14} /><span>{carouselTemplateOptions.find(t => t.id === currentOutput.templateId)?.label || 'Template'}</span></button>
                <button type="button" class="carousel-add" aria-label="Halaman sebelumnya" disabled={slideIndex <= 0} on:click={() => selectAdjacentSlide(-1)}><Icon name="chevron-left" size={16} /></button>
                <span class="text-xs tabular-nums" aria-live="polite">{Math.max(0, slideIndex + 1)} / {currentSlides.length}</span>
                <button type="button" class="carousel-add" aria-label="Halaman berikutnya" disabled={slideIndex >= currentSlides.length - 1} on:click={() => selectAdjacentSlide(1)}><Icon name="chevron-right" size={16} /></button>
                <button type="button" class="carousel-add" aria-label="Hapus slide aktif" disabled={!currentSlide || currentSlides.length <= 1 || Boolean(deletingSlideId)} on:click={() => currentSlide && handleDeleteSlide(currentSlide.id)}><Icon name="trash" size={16} /><span>{deletingSlideId ? 'Menghapus…' : 'Hapus slide'}</span></button>
                <label class="carousel-zoom"><span>Zoom</span><select aria-label="Zoom kanvas" bind:value={carouselZoom}><option value={0.75}>25%</option><option value={1}>33%</option><option value={1.5}>50%</option></select></label>
                      <button type="button" on:click={handleRenderOutput} disabled={isRendering} class="btn-compact shrink-0 bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold rounded-xl transition-all shadow-xs">
                        {#if isRendering}
                          <div class="w-3.5 h-3.5 border-2 border-neutral-400 border-t-white rounded-full animate-spin"></div>
                          <span>Rendering...</span>
                        {:else}
                          <Icon name="assets" size={14} />
                          <span>{currentOutput?.config?.imageMode === 'single' ? 'Render Gambar' : 'Render Carousel'}</span>
                        {/if}
                      </button>
              </div>
            </div>
            {#if renderStatusMessage || slideSaveStatus !== "idle" || pendingClientRender}
            <div class="carousel-feedback">                    {#if renderStatusMessage}
                      <div class="p-3 rounded-xl bg-neutral-100 dark:bg-white/5 border border-neutral-200 dark:border-white/10 text-xs text-center font-mono text-neutral-800 dark:text-neutral-200">
                        {renderStatusMessage}
                      </div>
                    {/if}
                    {#if slideSaveStatus !== "idle"}
                      <p class="text-right text-[11px] font-medium {slideSaveStatus === 'error' ? 'text-red-600 dark:text-red-400' : 'text-neutral-500 dark:text-slate-400'}" aria-live="polite">{slideSaveStatus === "saving" ? "Menyimpan perubahan…" : slideSaveStatus === "saved" ? "Tersimpan otomatis" : "Perubahan belum tersimpan"}</p>
                    {/if}
                    {#if pendingClientRender}
                      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2" aria-label="Pilihan hasil render">
                        <button type="button" on:click={downloadPendingRender} disabled={isRendering} class="min-h-11 rounded-xl border border-neutral-300 dark:border-white/20 px-3 py-2 text-xs font-bold text-neutral-800 dark:text-white hover:bg-neutral-100 dark:hover:bg-white/10 disabled:opacity-50">
                          Download ke perangkat
                        </button>
                        <button type="button" on:click={uploadPendingRender} disabled={isRendering} class="min-h-11 rounded-xl bg-black px-3 py-2 text-xs font-bold text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 disabled:opacity-50">
                          Upload ke Mokusocial
                        </button>
                      </div>
                    {/if}

            </div>
            {/if}
            <div class="carousel-workspace">
              <!-- Left: Carousel Slide List & Actions -->
              <div class="carousel-filmstrip space-y-4">
                <div class="carousel-pages space-y-3">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">{currentOutput?.templateId === 'tmpl_mokultur_news_new_images' ? 'Komposisi' : `Slides (${currentSlides.length})`}</span>
                    <span class="text-[11px] text-neutral-500">{currentSlides.length} frame</span>
                  </div>

                  {#if currentOutput?.templateId !== 'tmpl_mokultur_news_new_images'}
                    <div class="carousel-add-actions" aria-label="Tambah slide">
                      {#if supportsFullImage}
                        <button type="button" class="carousel-add carousel-add--featured" on:click={() => handleAddSlide("fullImage")}>
                          <Icon name="image" size={15} /><span>Full image</span>
                        </button>
                      {/if}
                      <button type="button" class="carousel-add" on:click={() => handleAddSlide("textImage")}>
                        <Icon name="plus" size={14} /><span>Teks + foto</span>
                      </button>
                    </div>
                  {/if}

                  <div class="carousel-slide-list" aria-label="Daftar slide carousel">
                    {#each currentSlides as s, idx}
                      <div class="carousel-slide-card" class:is-selected={selectedSlideId === s.id}>
                        <button type="button" class="carousel-slide-select" aria-label={`Pilih halaman ${idx + 1}`} aria-pressed={selectedSlideId === s.id} on:click={() => selectedSlideId = s.id}>
                        <div class="carousel-slide-card__thumb" class:is-light={['tmpl_mokultur_white_images', 'tmpl_mokultur_news_new_images', 'tmpl_mokultur_fact_card_images'].includes(currentOutput?.templateId)}>
                          {#if imageDesignForTemplate(currentOutput?.templateId)}
                            <div class="carousel-thumbnail" aria-hidden="true" inert><ScaledPreview><EditorialPreview input={editorialInput(s)} /></ScaledPreview></div>
                          {:else if slideImageUrl(s)}
                            <img src={slideImageUrl(s)} alt="" />
                          {:else}
                            <Icon name={s.templateSlideType === "fullImage" ? "image" : "assets"} size={18} />
                          {/if}
                        </div>
                        <div class="carousel-slide-card__copy">
                          <span class="carousel-slide-card__eyebrow">{String(idx + 1).padStart(2, "0")} · {s.templateSlideType === "fullImage" ? "Full image" : s.templateSlideType}</span>
                          <span class="carousel-slide-card__title">{slideEditorialCopy(s.templateSlideType, s.content || {}).headline || (s.templateSlideType === "fullImage" ? "Visual" : "Slide")}</span>
                        </div>
                        </button>
                        {#if currentOutput?.templateId !== 'tmpl_mokultur_news_new_images'}
                        <div class="carousel-slide-card__actions">
                          {#if idx > 0}
                            <button type="button" on:click|stopPropagation={() => handleMoveSlide(idx, "up")} class="btn-icon-sm text-neutral-400 hover:text-black dark:hover:text-white" aria-label={`Pindahkan halaman ${idx + 1} sebelumnya`}>&uarr;</button>
                          {/if}
                          {#if idx < currentSlides.length - 1}
                            <button type="button" on:click|stopPropagation={() => handleMoveSlide(idx, "down")} class="btn-icon-sm text-neutral-400 hover:text-black dark:hover:text-white" aria-label={`Pindahkan halaman ${idx + 1} berikutnya`}>&darr;</button>
                          {/if}
                          <button type="button" on:click|stopPropagation={() => handleDuplicateSlide(s.id)} class="btn-icon-sm text-neutral-400 hover:text-black dark:hover:text-white" aria-label={`Duplikat halaman ${idx + 1}`}><Icon name="copy" size={13} /></button>
                          <button type="button" on:click|stopPropagation={() => handleDeleteSlide(s.id)} class="btn-icon-sm text-neutral-400 hover:text-red-500" disabled={currentSlides.length <= 1 || Boolean(deletingSlideId)} aria-label={`Hapus halaman ${idx + 1}`}>&times;</button>
                        </div>
                        {/if}
                      </div>
                    {/each}
                  </div>
                </div>
              </div>

            <!-- Right 5 Cols: Live Slide Preview in 1080x1350 Mokultur Style -->
            <div class="carousel-preview">
              <div class="carousel-artboard space-y-3" data-preview-panel data-fit-container>
                <div class="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                  <span class="font-bold uppercase tracking-wider text-neutral-900 dark:text-white">Halaman {slideIndex + 1}</span>
                  <span class="font-mono">Preview</span>
                </div>

                <!-- Styled Preview Sandbox -->
                <ScaledPreview ratio="4 / 5" maxScale={carouselZoom} fitPanel={true} fitFrom={1200} class="rounded-xl {['tmpl_mokultur_white_images', 'tmpl_mokultur_news_new_images', 'tmpl_mokultur_fact_card_images'].includes(currentOutput?.templateId) ? 'bg-white text-black' : 'bg-[#0C0E12] text-white'} border border-neutral-200 dark:border-white/10 p-6 flex flex-col justify-between shadow-xl overflow-hidden select-none">
                  {#if currentSlide}
                    {#if imageDesignForTemplate(currentOutput?.templateId)}
                      <div class="absolute inset-0">
                        <EditorialPreview input={editorialInput(currentSlide)} />
                      </div>
                    {:else if currentSlide.templateSlideType === "cover"}
                      <div class="flex items-center justify-between text-[11px] font-bold tracking-widest text-slate-400 border-b border-white/10 pb-3">
                        <span class="bg-[#F1FF32] text-black font-bold px-2 py-0.5 rounded text-[10px]">{currentSlide.content.badge || "MOKULTUR"}</span>
                        <span>MOKULTUR</span>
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
                        <span>MOKULTUR TAFSIR</span>
                        <span>{String(currentSlide.position).padStart(2, "0")} / {String(currentSlides.length).padStart(2, "0")}</span>
                      </div>
                      <div class="my-auto space-y-3">
                        <h3 class="text-base font-extrabold text-white">{currentSlide.content.heading || "Heading"}</h3>
                        {#if slideImageUrl(currentSlide)}
                          <div class="h-28 rounded-lg overflow-hidden border border-white/10">
                            <img src={slideImageUrl(currentSlide)} alt="preview" class="w-full h-full object-cover" />
                          </div>
                        {/if}
                        <p class="text-[11px] text-slate-300 leading-relaxed line-clamp-4">{currentSlide.content.body || "Body narrative..."}</p>
                      </div>
                      <div class="flex items-center justify-between text-[10px] text-slate-500 border-t border-white/10 pt-3">
                        <span>{currentSlide.content.source || "Mokultur Arsip"}</span>
                        <span>@mokultur</span>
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
                        <span>MOKULTUR PERSPEKTIF</span>
                        <span>@mokultur</span>
                      </div>

                    {:else if currentSlide.templateSlideType === "closing"}
                      <div class="flex items-center justify-between text-[11px] font-bold tracking-widest text-slate-400 border-b border-white/10 pb-3">
                        <span>EPILOG</span>
                        <span>{String(currentSlide.position).padStart(2, "0")} / {String(currentSlides.length).padStart(2, "0")}</span>
                      </div>
                      <div class="my-auto text-center space-y-4 px-4">
                        <div class="text-2xl font-black tracking-widest text-white border-b-2 border-[#F1FF32] pb-2 inline-block">MOKULTUR</div>
                        <p class="text-xs text-slate-300">{currentSlide.content.cta || "Follow @mokultur"}</p>
                        <div class="inline-block bg-white/10 px-3 py-1 rounded-full text-xs font-bold">{currentSlide.content.handle || "@mokultur"}</div>
                      </div>
                      <div class="flex items-center justify-between text-[10px] text-slate-500 border-t border-white/10 pt-3">
                        <span>Simpan & Bagikan</span>
                        <span>© MOKULTUR</span>
                      </div>
                    {/if}
                  {/if}
                </ScaledPreview>
              </div>
            </div>
              <div class="carousel-inspector" class:show-template={carouselPanel === "template"}>
                <div class="carousel-inspector-tabs" aria-label="Pengaturan halaman">
                  <button type="button" aria-pressed={carouselPanel === 'template'} on:click={() => carouselPanel = 'template'}>Template</button>
                  <button type="button" aria-pressed={carouselPanel === 'text'} on:click={() => carouselPanel = 'text'}>Teks</button>
                  <button type="button" aria-pressed={carouselPanel === 'design'} on:click={() => carouselPanel = 'design'}>Media &amp; Gaya</button>
                </div>
            <section hidden={carouselPanel !== "template"} class="carousel-template-panel rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#12151C] sm:p-5" aria-labelledby="carousel-template-heading">
              <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div class="max-w-xl">
                  <div class="flex items-center gap-2">
                    <Icon name="assets" size={16} class="text-neutral-700 dark:text-neutral-200" />
                    <h2 id="carousel-template-heading" class="text-sm font-bold text-neutral-950 dark:text-white">Template carousel</h2>
                  </div>
                  <p class="mt-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                    Ganti tampilan tanpa menghapus teks, gambar, atau urutan slide. Hasil render lama perlu dirender ulang.
                  </p>
                </div>

                <label for="carousel-template-select" class="block w-full sm:w-72">
                  <span class="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Pilih template</span>
                  <div class="relative">
                    <select id="carousel-template-select"
                      value={currentOutput.templateId || ""}
                      on:change={handleCarouselTemplateChange}
                      disabled={isChangingCarouselTemplate || carouselTemplateOptions.length < 2}
                      class="min-h-12 w-full rounded-xl border border-neutral-300 bg-neutral-50 px-3.5 py-2.5 text-sm font-semibold text-neutral-950 outline-none transition focus:border-black focus:ring-2 focus:ring-black/10 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-[#0B0D11] dark:text-white dark:focus:border-white dark:focus:ring-white/15"
                    >
                      {#each carouselTemplateOptions as template}
                        <option value={template.id}>{template.label}</option>
                      {/each}
                    </select>
                  </div>
                  {#if isChangingCarouselTemplate}
                    <span class="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-neutral-600 dark:text-neutral-400" role="status">
                      <Icon name="refresh" size={12} class="animate-spin" /> Menerapkan template…
                    </span>
                  {/if}
                </label>
              </div>

              <details class="template-references" open>
                <summary>Referensi template <span>{carouselTemplateOptions.length} desain · klik untuk terapkan</span></summary>
                <div class="template-reference-grid">
                  {#each carouselTemplateOptions as template}
                    <button type="button" class="template-reference" aria-label={`Gunakan ${template.label}`} aria-pressed={currentOutput.templateId === template.id} disabled={isChangingCarouselTemplate} on:click={() => selectCarouselTemplate(template.id)}>
                      <div class="template-reference-art" aria-hidden="true" inert>
                        <ScaledPreview baseWidth={120} ratio="4 / 5"><EditorialPreview input={{...editorialInput(currentSlide || {content:{title:'Judul cerita Anda'}}), design:imageDesignForTemplate(template.id)!, style:{...getBuiltInTemplateDefaults(template.id), ...getBuiltInTemplateDefaults(template.id).editorialStyle as object}}} /></ScaledPreview>
                      </div>
                      <strong>{template.label}</strong>
                    </button>
                  {/each}
                </div>
              </details>
              {#if carouselTemplateMessage}
                <p class="mt-3 text-xs font-medium {carouselTemplateError ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}" role="status">
                  {carouselTemplateMessage}
                </p>
              {/if}
            </section>

              <!-- Center: Slide Form Editor -->
              <div class="carousel-editor space-y-4" hidden={carouselPanel === "template" || (!wideInspector && carouselPanel !== "text")}>
                {#if currentSlide}
                  <div class="carousel-text-fields space-y-4">
                    <div class="flex items-center justify-between border-b border-neutral-200 dark:border-white/10 pb-3">
                      <div>
                          <span class="text-xs text-neutral-500 dark:text-neutral-400 font-mono">Slide {String(currentSlide.position).padStart(2, "0")}</span>
                          <h3 class="text-sm font-bold text-neutral-900 dark:text-white">{currentSlide.templateSlideType === "fullImage" ? "Full image" : `Edit ${currentSlide.templateSlideType}`}</h3>
                      </div>

                    </div>

                  <!-- Template-driven fields -->
                  {#if currentSlide.templateSlideType === "cover"}
                    <div class="space-y-3 text-xs">
                      <div>
                        <label for="slide-field-1" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">{currentOutput?.templateId === 'tmpl_mokultur_news_new_images' ? 'Kategori berita' : 'Badge'}</label>
                        <input id="slide-field-1" type="text" value={currentSlide.content.badge || ""} on:input={(event) => updateSlideField("badge", event.currentTarget.value)} placeholder={currentOutput?.templateId === 'tmpl_mokultur_news_new_images' ? 'Contoh: Anime News' : ''} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white" />
                        <p class="mt-1 text-[10px] text-neutral-500 dark:text-neutral-400">Pisahkan dengan koma untuk beberapa kategori, misalnya Film, Anime. Setiap kategori menjadi badge terpisah.</p>
                      </div>
                      <div>
                        <label for="slide-field-2" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">{currentOutput?.templateId === 'tmpl_mokultur_news_new_images' ? 'Headline' : 'Title'}</label>
                        <textarea id="slide-field-2" rows="3" value={currentSlide.content.title || ""} on:input={(event) => updateSlideField("title", event.currentTarget.value)} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white font-bold focus:outline-none focus:border-black dark:focus:border-white"></textarea>
                        <p class="mt-1 text-[11px] text-neutral-500">Enter untuk baris baru. **Teks** untuk penekanan tebal.</p>
                      </div>
                      {#if currentOutput?.templateId === 'tmpl_mokultur_fact_card_images'}
                      <div>
                        <label for="fact-rows" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Fakta singkat</label>
                        <textarea id="fact-rows" rows="4" value={currentSlide.content.facts || ""} on:input={(event) => updateSlideField("facts", event.currentTarget.value)} placeholder={"Judul: Edge of Tomorrow\nSutradara: Doug Liman\nTayang: Netflix"} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white font-mono"></textarea>
                        <p class="mt-1 text-[10px] text-neutral-500 dark:text-neutral-400">Satu baris per fakta, format <code>Label: Isi</code>. Maksimal 4 baris tampil.</p>
                      </div>
                      {/if}
                      <div>
                        <label for="slide-field-3" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">{currentOutput?.templateId === 'tmpl_mokultur_news_new_images' ? 'Ringkasan' : 'Subtitle'}</label>
                        <textarea id="slide-field-3" rows="2" value={currentSlide.content.subtitle || ""} on:input={(event) => updateSlideField("subtitle", event.currentTarget.value)} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"></textarea>
                      </div>
                    </div>

                  {:else if currentSlide.templateSlideType === "textImage"}
                    <div class="space-y-3 text-xs">
                      <div>
                        <label for="slide-field-4" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Heading</label>
                        <input id="slide-field-4" type="text" value={currentSlide.content.heading || ""} on:input={(event) => updateSlideField("heading", event.currentTarget.value)} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white font-bold focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                      <div>
                        <label for="slide-field-5" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Body Text</label>
                        <textarea id="slide-field-5" rows="4" value={currentSlide.content.body || ""} on:input={(event) => updateSlideField("body", event.currentTarget.value)} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white leading-relaxed focus:outline-none focus:border-black dark:focus:border-white"></textarea>
                      </div>
                      <div>
                        <label for="slide-field-6" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Source Attribution</label>
                        <input id="slide-field-6" type="text" value={currentSlide.content.source || ""} on:input={(event) => updateSlideField("source", event.currentTarget.value)} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                    </div>

                  {:else if currentSlide.templateSlideType === "fullImage"}
                    <div class="space-y-4 text-xs">
                      <div class="rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-white/10 dark:bg-[#0B0D11]">
                        <p class="font-semibold text-neutral-900 dark:text-white">Visual tanpa layout editorial</p>
                        <p class="mt-1 leading-relaxed text-neutral-500 dark:text-neutral-400">Gunakan foto penuh 4:5. Overlay tetap mati sampai Anda membutuhkannya.</p>
                      </div>
                      <label class="block font-semibold text-neutral-700 dark:text-neutral-300">Overlay
                        <select value={currentSlide.content.overlay || ""} on:change={(event) => updateSlideField("overlay", event.currentTarget.value)} class="mt-1.5 w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white">
                          <option value="none">Tanpa overlay</option>
                          <option value="headline">Headline</option>
                          <option value="credit">Kredit sumber</option>
                          <option value="headline-credit">Headline + kredit</option>
                        </select>
                      </label>
                      {#if ["headline", "headline-credit"].includes(currentSlide.content.overlay || "none")}
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300">Headline overlay
                          <textarea rows="2" value={currentSlide.content.headline || ""} on:input={(event) => updateSlideField("headline", event.currentTarget.value)} class="mt-1.5 w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white"></textarea>
                        </label>
                      {/if}
                      {#if ["credit", "headline-credit"].includes(currentSlide.content.overlay || "none")}
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300">Kredit sumber
                          <input type="text" value={currentSlide.content.source || ""} on:input={(event) => updateSlideField("source", event.currentTarget.value)} class="mt-1.5 w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white" />
                        </label>
                      {/if}
                    </div>

                  {:else if currentSlide.templateSlideType === "quote"}
                    <div class="space-y-3 text-xs">
                      <div>
                        <label for="slide-field-7" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Quote</label>
                        <textarea id="slide-field-7" rows="3" value={currentSlide.content.quote || ""} on:input={(event) => updateSlideField("quote", event.currentTarget.value)} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white italic focus:outline-none focus:border-black dark:focus:border-white"></textarea>
                      </div>
                      <div>
                        <label for="slide-field-8" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Author / Speaker</label>
                        <input id="slide-field-8" type="text" value={currentSlide.content.author || ""} on:input={(event) => updateSlideField("author", event.currentTarget.value)} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white font-bold focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                      <div>
                        <label for="slide-field-9" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Context / Work Title</label>
                        <input id="slide-field-9" type="text" value={currentSlide.content.note || ""} on:input={(event) => updateSlideField("note", event.currentTarget.value)} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                    </div>

                  {:else if currentSlide.templateSlideType === "closing"}
                    <div class="space-y-3 text-xs">
                      <div>
                        <label for="slide-field-10" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Call to Action</label>
                        <textarea id="slide-field-10" rows="2" value={currentSlide.content.cta || ""} on:input={(event) => updateSlideField("cta", event.currentTarget.value)} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"></textarea>
                      </div>
                      <div>
                        <label for="slide-field-11" class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Social Handle</label>
                        <input id="slide-field-11" type="text" value={currentSlide.content.handle || ""} on:input={(event) => updateSlideField("handle", event.currentTarget.value)} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                    </div>
                  {/if}
                <div class="border-t border-neutral-200 pt-3 dark:border-white/10">
                  {#if $page.data.user?.role === "admin"}
                    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span class="text-[11px] text-neutral-500 dark:text-slate-400">Gaya ini dipakai untuk output carousel baru.</span>
                      <button type="button" on:click={saveCarouselDefault} disabled={isSavingCarouselDefault} class="min-h-11 rounded-lg border border-neutral-300 px-3 py-2 text-[11px] font-bold text-neutral-900 hover:bg-neutral-50 disabled:opacity-50 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
                        {isSavingCarouselDefault ? "Menyimpan default..." : "Simpan sebagai default"}
                      </button>
                    </div>
                    {#if carouselDefaultMessage}<p class="mb-3 text-[11px] text-neutral-600 dark:text-slate-300" role="status">{carouselDefaultMessage}</p>{/if}
                  {/if}
                  <EditorialStyleControls
                    showEmphasis={currentOutput?.templateId === 'tmpl_mokultur_news_poster_images' || currentEditorialControls?.headline?.emphasisBackgroundEnabled}
                    showDecorations={true}
                    value={currentEditorialControls}
                    source={currentSlide.content.source || ""}
                    sourceSuggestion={captions?.[0]?.structuredContent?.copyright?.[0] || ""}
                    showCategory={currentSlide.templateSlideType !== 'fullImage'}
                    showSummary={currentSlide.templateSlideType !== 'fullImage' && currentOutput?.templateId !== 'tmpl_mokultur_fact_card_images'}
                    showLogo={currentSlide.templateSlideType !== 'fullImage'}
                    adaptiveHeadline={false}
                    on:change={(event) => handleUpdateSlideStyle(event.detail)}
                    on:sourceChange={(event) => { currentSlide.content.source = event.detail; handleUpdateSlideContent(); }}
                    on:applySource={(event) => { currentSlide.content.source = event.detail; handleUpdateSlideContent(); }}
                  />
                </div>
                </div>
              {/if}
            </div>

            {#if currentSlide && imageDesignForTemplate(currentOutput?.templateId)}
              <div class="carousel-media-controls space-y-3" hidden={carouselPanel === "template" || (!wideInspector && carouselPanel !== "design")}>
                <h3 class="carousel-media-heading">Media &amp; Gaya</h3>
                {#if currentSlide.templateSlideType !== 'fullImage'}
                  <CarouselDesignControls value={currentEditorialControls} on:change={(event) => handleUpdateSlideStyle(event.detail)} />
                {/if}
                <div>
                  <p class="text-xs font-bold text-neutral-900 dark:text-white">Media slide</p>
                  <p class="mt-1 text-xs text-neutral-500">Pilih dari library content atau unggah gambar baru untuk slot ini.</p>
                </div>
                {#if imageDesignForTemplate(currentOutput?.templateId) === 'news-new'}
                  {#each [
                    { key: 'image', label: 'Gambar 1', empty: 'Pilih gambar utama' },
                    { key: 'secondaryImage', label: 'Gambar 2', empty: 'Tanpa gambar kedua' },
                    { key: 'tertiaryImage', label: 'Gambar 3', empty: 'Tanpa gambar ketiga' },
                  ] as slot, slotIndex}
                    <div class="space-y-2 rounded-lg border border-neutral-200 p-3 dark:border-white/10">
                      <div class="flex items-center justify-between gap-3">
                        <div class="min-w-0 flex-1">
                          <span class="block text-sm">{slot.label}</span>
                          <button type="button" class="media-slot-button" on:click={() => openAssetPicker(slot.key)}>
                            <Icon name="image" size={15} />
                            <span>{imageAssets.find((asset) => asset.id === currentSlide.content[slot.key])?.originalFilename || slot.empty}</span>
                          </button>
                        </div>
                        <div class="flex gap-1 pt-5">
                          {#if slotIndex > 0}<button type="button" class="min-h-11 min-w-11 rounded border border-neutral-300 font-bold dark:border-white/20" aria-label={`Pindahkan ${slot.label} ke kiri`} on:click={() => swapNewsNewImages(slot.key as any, slotIndex === 1 ? 'image' : 'secondaryImage')}>&larr;</button>{/if}
                          {#if slotIndex < 2}<button type="button" class="min-h-11 min-w-11 rounded border border-neutral-300 font-bold dark:border-white/20" aria-label={`Pindahkan ${slot.label} ke kanan`} on:click={() => swapNewsNewImages(slot.key as any, slotIndex === 0 ? 'secondaryImage' : 'tertiaryImage')}>&rarr;</button>{/if}
                        </div>
                      </div>
                      {#if currentSlide.content[slot.key]}
                        {#each ['X', 'Y'] as axis}
                          {@const cropKey = `${slot.key === 'image' ? 'crop' : slot.key.replace('Image', 'Crop')}${axis}`}
                          <label class="block text-xs">Crop {axis === 'X' ? 'horizontal' : 'vertikal'}
                            <input type="range" min="0" max="100" value={currentSlide.content[cropKey] ?? 50} on:input={(event) => { currentSlide.content[cropKey] = Number(event.currentTarget.value); handleUpdateSlideContent(); }} class="w-full accent-black dark:accent-white" />
                          </label>
                        {/each}
                      {/if}
                    </div>
                  {/each}
                  <p class="text-[11px] leading-relaxed text-neutral-500 dark:text-slate-400">Satu gambar memenuhi area atas, dua gambar terbagi dua kolom, dan tiga gambar memakai satu panel besar dengan dua panel bertumpuk.</p>
                {:else}
                  <div>
                    <span class="block text-sm">Gambar utama</span>
                    <button type="button" class="media-slot-button" on:click={() => openAssetPicker("image")}>
                      <Icon name="image" size={16} />
                      <span>{imageAssets.find((asset) => asset.id === currentSlide.content.image)?.originalFilename || "Pilih atau upload gambar"}</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  </div>
                  {#if imageDesignForTemplate(currentOutput?.templateId) === 'spotlight'}
                    <div>
                      <span class="block text-sm">Foto inset (opsional)</span>
                      <button type="button" class="media-slot-button" on:click={() => openAssetPicker("secondaryImage")}>
                        <Icon name="image" size={16} />
                        <span>{imageAssets.find((asset) => asset.id === currentSlide.content.secondaryImage)?.originalFilename || "Pilih foto inset"}</span>
                      </button>
                    </div>
                  {/if}
                  {#each ['cropX', 'cropY', ...(currentSlide.content.secondaryImage ? ['secondaryCropX', 'secondaryCropY'] : [])] as key}
                    <label class="block text-xs">{key.startsWith('secondary') ? 'Inset' : 'Gambar utama'}: posisi {key.endsWith('X') ? 'horizontal' : 'vertikal'}
                      <input type="range" min="0" max="100" value={currentSlide.content[key] ?? 50} on:input={(e) => { currentSlide.content[key] = Number(e.currentTarget.value); handleUpdateSlideContent(); }} class="w-full" />
                    </label>
                  {/each}
                {/if}
              </div>
            {/if}

              </div>
          </div>
        </div>

        <!-- VIDEO / NEWS STUDIO (Canva-style Editor) -->
        {:else if currentOutput.type === "video"}
          {#key currentOutput.id}
          <CanvaEditor
            {templates}
            {content}
            output={currentOutput}
            {assets}
            {captions}
            caption={currentCaption}
            onSave={handleSaveOutputConfig}
            onSaveDefault={handleSaveTemplateDefault}
            userRole={$page.data.user?.role || "editor"}
            onRender={handleRenderOutput}
            {isRendering}
            renderMessage={renderStatusMessage}
            pendingRender={pendingClientRender ? { type: pendingClientRender.manifest.type } : null}
            onDownloadPendingRender={downloadPendingRender}
            onUploadPendingRender={uploadPendingRender}
            onOpenPublishing={() => (activeTab = "publishing")}
          />
          {/key}
        {/if}

        <!-- Caption preview -->
        {#if currentCaption}
          <div class="output-caption-preview bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-4 shadow-xs">
            <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-neutral-200 dark:border-white/10 pb-3">
              <div class="flex items-center gap-2">
                <Icon name="captions" size={16} class="text-black dark:text-white" />
                <h3 class="text-sm font-bold text-neutral-900 dark:text-white">AI-Generated Caption</h3>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  on:click={copyCaption}
                  class="btn-compact bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold rounded-xl transition-all"
                >
                  <Icon name="copy" size={13} />
                  <span>{copyFeedback ? "✓ Tersalin!" : "Salin Caption"}</span>
                </button>
                <button
                  type="button"
                  on:click={() => (activeTab = "caption")}
                  class="btn-compact px-2 text-xs text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white underline transition-colors"
                >
                  Edit / Regenerate &rarr;
                </button>
              </div>
            </div>

            <div class="bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-4 font-mono text-xs text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
              {currentCaption.renderedContent}
            </div>

          </div>
        {/if}
      {/if}
    </div>

  <!-- 4. CAPTION TAB -->
  {:else if activeTab === "caption"}
    <div class="space-y-6">
      <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-5 shadow-xs">
        <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-white/10 pb-4">
          <div>
            <div class="flex items-center gap-2">
              <h3 class="text-base font-bold text-neutral-900 dark:text-white">MOKULTUR CAPTION Engine</h3>
              <span class="bg-neutral-100 dark:bg-white/10 border border-neutral-200 dark:border-white/20 text-neutral-800 dark:text-neutral-200 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase">
                AI Caption
              </span>
            </div>
            <p class="text-xs text-neutral-500 dark:text-neutral-400 mt-1">Generate caption otomatis berdasarkan Editorial Context & Angle menggunakan provider dan model yang dipilih di Settings.</p>
          </div>

          <button
            on:click={handleGenerateCaption}
            disabled={isGeneratingCaption}
            class="btn-compact w-full sm:w-auto px-4 bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold rounded-xl transition-all shadow-xs shrink-0"
          >
            {#if isGeneratingCaption}
              <div class="w-3.5 h-3.5 border-2 border-neutral-400 border-t-white dark:border-t-black rounded-full animate-spin"></div>
              <span>Generating with AI...</span>
            {:else}
              <Icon name="captions" size={14} />
              <span>Generate Caption AI</span>
            {/if}
          </button>
        </div>

        <div class="rounded-xl border border-neutral-200 p-4 dark:border-white/10 space-y-3">
          <WorkIdentityFields bind:value={workIdentity} disabled={identitySaving || isGeneratingCaption} />
          <div class="flex flex-wrap items-center gap-3">
            <button type="button" on:click={saveIdentity} disabled={identitySaving || isGeneratingCaption} class="carousel-add">{identitySaving ? "Menyimpan…" : "Simpan identitas"}</button>
            {#if identityMessage}<p class="text-xs" class:text-red-600={identityError} role="status">{identityMessage}</p>{/if}
          </div>
        </div>

        <!-- Input controls -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Trigger String (Case Insensitive)</label>
            <input
              type="text"
              bind:value={captionTrigger}
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-3 text-xs text-neutral-900 dark:text-white font-mono focus:outline-none focus:border-black dark:focus:border-white"
            />
          </div>
          <div>
            <label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Editorial Context & Angle (AI Driver)</label>
            <textarea
              rows="2"
              bind:value={captionContext}
              placeholder="Contoh: Sudut pandang pemberitaan, analisis fenomena, konteks audiens..."
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-3 text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
            ></textarea>
            <label class="mt-2 flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/70 px-3 py-2 text-xs text-violet-900 dark:border-violet-400/20 dark:bg-violet-950/20 dark:text-violet-200">
              <input type="checkbox" bind:checked={captionEditorialPrimary} class="h-4 w-4 accent-violet-600" />
              <span><strong>AI Driver 80%</strong> — gunakan Editorial Context &amp; Angle sebagai referensi utama caption.</span>
            </label>
          </div>
        </div>

        <!-- Custom Notes Input -->
        <div class="border-t border-neutral-200 dark:border-white/10 pt-4 space-y-2.5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label class="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
              <Icon name="edit" size={14} class="text-neutral-700 dark:text-neutral-300" />
              <span>Instruksi & Catatan Khusus Caption (Custom Notes)</span>
            </label>
            <div class="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                on:click={() => (captionCustomNotes = "Fokus pada poin berita terbaru, berikan ringkasan penting, dan ajak audiens memberikan opini.")}
                class="btn-compact text-xs bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 border border-neutral-200 dark:border-white/10 rounded-lg text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white font-medium transition-all"
              >
                + Berita Cepat
              </button>
              <button
                type="button"
                on:click={() => (captionCustomNotes = "Bahas detail visual, atmosfer melankolis, dan refleksi filosofis terhadap karya.")}
                class="btn-compact text-xs bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 border border-neutral-200 dark:border-white/10 rounded-lg text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white font-medium transition-all"
              >
                + Sinema Mendalam
              </button>
              <button
                type="button"
                on:click={() => (captionCustomNotes = "Tulis dengan gaya santai tapi kritis, soroti pro-kontra di komunitas.")}
                class="btn-compact text-xs bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 border border-neutral-200 dark:border-white/10 rounded-lg text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white font-medium transition-all"
              >
                + Diskusi Komunitas
              </button>
            </div>
          </div>
          <textarea
            rows="3"
            bind:value={captionCustomNotes}
            placeholder="Tulis instruksi atau catatan khusus Anda di sini (misal: gaya bahasa santai, poin yang harus ditekankan, ajakan interaksi tertentu)..."
            class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-3 text-xs text-neutral-900 dark:text-white leading-relaxed font-mono focus:outline-none focus:border-black dark:focus:border-white"
          ></textarea>
        </div>
      </div>

      <!-- Generated Captions Display -->
      {#if captions.length > 0 && currentCaption}
        <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-5 shadow-xs">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-white/10 pb-3">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span class="text-xs font-bold text-neutral-900 dark:text-white uppercase">Caption Version #{captions.length - activeCaptionIndex}</span>
              <span class="text-[11px] text-neutral-400">{new Date(currentCaption.createdAt).toLocaleString()}</span>
              <span class="bg-neutral-100 dark:bg-white/10 text-neutral-800 dark:text-neutral-200 border border-neutral-200 dark:border-white/20 text-[10px] px-2 py-0.5 rounded font-mono font-bold uppercase">AI Caption</span>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              {#if isEditingCaption}
                <button type="button" on:click={handleSaveCaptionEdit} class="btn-compact bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold rounded-xl transition-all shadow-xs">Save Changes</button>
                <button type="button" on:click={() => (isEditingCaption = false)} class="btn-compact bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold rounded-xl transition-all">Cancel</button>
              {:else}
                <button type="button" on:click={() => (isEditingCaption = true)} class="btn-compact bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold rounded-xl transition-all">Edit Caption</button>
                <button
                  type="button"
                  on:click={copyCaption}
                  class="btn-compact bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold rounded-xl transition-all"
                >
                  <Icon name="copy" size={13} />
                  <span>{copyFeedback ? "✓ Tersalin!" : "Copy Text"}</span>
                </button>
              {/if}
            </div>
          </div>

          {#if isEditingCaption}
            <textarea
              bind:value={editableCaptionText}
              rows="16"
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-4 font-mono text-xs text-neutral-900 dark:text-white leading-relaxed focus:outline-none focus:border-black dark:focus:border-white"
            ></textarea>
          {:else}
            <div class="bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-6 space-y-4 font-mono text-xs text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
              {currentCaption.renderedContent}
            </div>
          {/if}
        </div>
      {/if}
    </div>

  <!-- 5. PUBLISHING TAB -->
  {:else if activeTab === "publishing"}
    <div class="space-y-6">
      <!-- Direct 1-Click Publishing Status (Zero-Approval Mode) -->
      <div class="p-5 rounded-2xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.03] shadow-xs">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3.5">
            <div class="w-8 h-8 rounded-full bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-black text-sm shadow-2xs">
              ✓
            </div>
            <div>
              <h3 class="text-sm font-bold text-neutral-900 dark:text-white">
                Siap Diposting (Zero-Approval Mode)
              </h3>
              <p class="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Output video dan AI caption siap langsung dikirim ke platform media sosial dengan 1 kali klik tanpa approval manual.
              </p>
            </div>
          </div>
        </div>
      </div>

      {#if publishError}
        <div class="bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 p-4 rounded-xl text-xs flex items-center justify-between gap-3 shadow-2xs">
          <span class="min-w-0">{publishError}</span>
          <button type="button" on:click={() => (publishError = "")} class="btn-icon shrink-0 text-neutral-400 hover:text-neutral-700 dark:hover:text-white transition-colors" aria-label="Tutup pemberitahuan error">&times;</button>
        </div>
      {/if}

      <!-- Publish Execution Form -->
      <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-5 shadow-xs">
        <h3 class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Publish Destination</h3>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {#each [
            { id: 'instagram', label: 'Instagram', icon: 'instagram', formats: 'Reels & Carousel' },
            { id: 'facebook', label: 'Facebook', icon: 'facebook', formats: 'Video & Post' },
            { id: 'tiktok', label: 'TikTok', icon: 'tiktok', formats: 'Video Only' }
          ] as dest}
            <button
              type="button"
              aria-pressed={publishPlatform === dest.id}
              class="min-h-11 p-4 rounded-xl border text-left transition-all {
                publishPlatform === dest.id
                  ? 'border-black dark:border-white bg-neutral-100 dark:bg-white/10 ring-1 ring-black dark:ring-white shadow-2xs'
                  : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#0B0D11] hover:border-neutral-400 dark:hover:border-white/20'
              }"
              on:click={() => (publishPlatform = dest.id as any)}
            >
              <div class="flex items-center gap-2 font-bold text-neutral-900 dark:text-white text-sm">
                <Icon
                  name={dest.icon}
                  size={16}
                  class={dest.id === 'instagram' ? 'text-neutral-900 dark:text-white' : dest.id === 'tiktok' ? 'text-neutral-900 dark:text-white' : 'text-neutral-900 dark:text-white'}
                />
                <span>{dest.label}</span>
              </div>
              <p class="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">{dest.formats}</p>
            </button>
          {/each}
        </div>

        <!-- Instagram Collab Option -->
        {#if publishPlatform === "instagram"}
          <div class="p-4 rounded-xl bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 space-y-2">
            <div class="flex items-center justify-between">
              <label class="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  bind:checked={inviteCollab}
                  class="rounded accent-black dark:accent-white w-4 h-4 cursor-pointer"
                />
                <span class="text-xs font-bold text-neutral-900 dark:text-white">Undang Akun Kolaborasi (Instagram Collab Post)</span>
              </label>
              <span class="text-[10px] font-mono text-neutral-500 dark:text-slate-400">Reels Co-Author</span>
            </div>

            {#if inviteCollab}
              <div class="flex items-center gap-2 pt-1">
                <span class="text-xs font-bold text-neutral-500 dark:text-slate-400">@</span>
                <input
                  type="text"
                  bind:value={collabAccount}
                  placeholder="ngobrolinkultur"
                  class="flex-1 px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#12151C] border border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white font-mono focus:outline-hidden focus:ring-1.5 focus:ring-black dark:focus:ring-white"
                />
              </div>
              <p class="text-[10px] text-neutral-500 dark:text-slate-400">
                Instagram akan otomatis mengirimkan undangan co-author ke <strong>@{collabAccount || "ngobrolinkultur"}</strong>. Begitu disetujui, postingan akan muncul di profil kedua akun secara bersamaan.
              </p>
            {/if}
          </div>
        {/if}

        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-neutral-200 dark:border-white/10 pt-4">
          <div class="min-w-0 text-xs text-neutral-500 dark:text-neutral-400">
            Target Output: <span class="text-neutral-900 dark:text-white font-bold">{currentOutput ? outputDisplayName(currentOutput) : "None selected"}</span>
          </div>

          <button
            on:click={handlePublish}
            disabled={isPublishing}
            class="btn-compact px-4 bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold rounded-xl transition-all shadow-xs"
          >
            {#if isPublishing}
              <div class="w-3.5 h-3.5 border-2 border-neutral-400 border-t-white dark:border-t-black rounded-full animate-spin"></div>
              <span>Publishing...</span>
            {:else}
              <Icon name="publishing" size={14} />
              <span>Publish Now</span>
            {/if}
          </button>
        </div>
      </div>

      <!-- Publishing History -->
      <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 shadow-xs space-y-4">
        <h3 class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Publication Records ({publications.length})</h3>
        {#if publications.length === 0}
          <p class="text-xs text-neutral-400 py-4">Belum ada riwayat publikasi.</p>
        {:else}
          <div class="space-y-3">
            {#each publications as pub}
              <div class="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs">
                <div class="min-w-0 [overflow-wrap:anywhere]">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-bold text-neutral-900 dark:text-white uppercase">{pub.platform}</span>
                    <span class="uppercase text-[10px] px-2 py-0.5 rounded font-bold {getStatusClass(pub.status)}">{pub.status}</span>
                    {#if pub.settings?.collaborators?.length}
                      <span class="inline-flex items-center gap-1 text-[10px] font-bold text-neutral-700 dark:text-neutral-300 bg-neutral-200/70 dark:bg-white/10 px-2 py-0.5 rounded-full">
                        🤝 Collab: @{pub.settings.collaborators.join(", @")}
                      </span>
                    {/if}
                  </div>
                  {#if pub.externalPostId}
                    <span class="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 mt-0.5 block">Post ID: {pub.externalPostId}</span>
                  {/if}
                  {#if pub.error}
                    <span class="text-[11px] text-red-500 mt-1 block">{pub.error}</span>
                  {/if}
                </div>
                <span class="text-[10px] text-neutral-400 font-mono">{new Date(pub.createdAt).toLocaleString()}</span>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>

  <!-- 6. ACTIVITY TAB -->
  {:else if activeTab === "activity"}
    <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 shadow-xs space-y-4">
      <h3 class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Audit Trail</h3>
      {#if auditLogs.length === 0}
        <p class="text-xs text-neutral-400 py-4">Belum ada aktivitas yang dicatat.</p>
      {:else}
        <div class="space-y-2.5">
          {#each auditLogs as log}
            <div class="p-3 rounded-xl bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs">
              <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span class="font-mono text-neutral-900 dark:text-white font-bold bg-neutral-200/60 dark:bg-white/10 px-2 py-0.5 rounded text-[11px] [overflow-wrap:anywhere]">{log.eventType}</span>
                <span class="min-w-0 text-neutral-600 dark:text-neutral-300 [overflow-wrap:anywhere]">{log.entityType} ({log.entityId})</span>
              </div>
              <span class="text-[10px] text-neutral-400 font-mono">{new Date(log.createdAt).toLocaleString()}</span>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

<!-- Modal: Create Output Format -->
{#if showCreateOutputModal}
  <div class="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl text-neutral-900 dark:text-white">
      <h3 class="text-base font-bold text-neutral-900 dark:text-white">Create Output Format</h3>

      <div class="space-y-4 text-xs">
        <div>
          <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Output Type</label>
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={newOutputType === 'carousel'}
              class="min-h-11 p-3 rounded-xl border text-center flex items-center justify-center gap-1.5 transition-all {
                newOutputType === 'carousel'
                  ? 'border-black bg-black text-white dark:border-white dark:bg-white dark:text-black font-bold shadow-2xs'
                  : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-black dark:hover:border-white'
              }"
              on:click={() => (newOutputType = 'carousel')}
            >
              <Icon name="assets" size={14} />
              <span>Carousel</span>
            </button>
            <button
              type="button"
              aria-pressed={newOutputType === 'video'}
              class="min-h-11 p-3 rounded-xl border text-center flex items-center justify-center gap-1.5 transition-all {
                newOutputType === 'video'
                  ? 'border-black bg-black text-white dark:border-white dark:bg-white dark:text-black font-bold shadow-2xs'
                  : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-black dark:hover:border-white'
              }"
              on:click={() => (newOutputType = 'video')}
            >
              <Icon name="film" size={14} />
              <span>Video / Reel</span>
            </button>
          </div>
        </div>

        <div>
          <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Output Name</label>
          <input
            type="text"
            bind:value={newOutputName}
            placeholder={newOutputType === 'carousel' ? 'Instagram Carousel' : 'Instagram Reel'}
            class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
          />
        </div>

        <div>
          <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Coded Template</label>
          <select bind:value={newOutputTemplate} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white">
            {#if availableTemplates.length > 0}
              {#each availableTemplates as template}
                <option value={template.id}>{template.name} ({template.dimensions?.width || 1080}x{template.dimensions?.height || (newOutputType === 'carousel' ? 1350 : 1920)})</option>
              {/each}
            {:else}
              <option value={newOutputType === 'carousel' ? 'mokultur-editorial-v1' : 'tmpl_mokultur_white_reels'}>
                {newOutputType === 'carousel' ? 'Mokultur Editorial V1' : 'Mokultur Classic White Reels'}
              </option>
            {/if}
          </select>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-white/10">
        <button type="button" on:click={() => (showCreateOutputModal = false)} class="btn-compact bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold rounded-xl transition-all">Cancel</button>
        <button type="button" on:click={handleCreateOutput} class="btn-compact px-4 bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold rounded-xl transition-all shadow-xs">Create Output</button>
      </div>
    </div>
  </div>
{/if}

<style>
  /* Hallmark · pre-emit critique: P4 H5 E4 S5 R5 V4 */
  /* Hallmark · genre: editorial · macrostructure: workbench · tone: warm operational · anchor hue: terracotta */
  .editor-page {
    min-width: 0;
    color: var(--dashboard-ink);
  }

  /* Dock aksi bawah (md:hidden) tidak boleh menutupi konten terakhir */
  @media (max-width: 767px) {
    .editor-page { padding-bottom: calc(5.5rem + env(safe-area-inset-bottom)); }
  }

  .editor-page h1,
  .editor-page h2,
  .editor-page h3,
  .editor-page p {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .editor-page :where(a, button, input, textarea, select):focus-visible {
    outline: 2px solid var(--dashboard-focus);
    outline-offset: 3px;
  }

  .editor-notice {
    border-color: var(--dashboard-line) !important;
    background: var(--dashboard-surface) !important;
    color: var(--dashboard-ink-soft) !important;
    box-shadow: none;
  }

  .editor-notice--processing { border-color: var(--dashboard-line-strong) !important; }
  .editor-notice--error { border-color: var(--dashboard-accent) !important; }
  .editor-notice button { min-width: 2.75rem; min-height: 2.75rem; }

  .editor-header {
    border-color: var(--dashboard-line) !important;
    background: var(--dashboard-surface) !important;
    box-shadow: var(--dashboard-shadow);
  }

  .editor-header__copy { min-width: 0; max-width: 100%; }
  .editor-header h1 { max-width: 62rem; font-size: clamp(1.65rem, 3vw, 2.7rem); line-height: 1.02; }
  .editor-header__meta { row-gap: 0.45rem; }
  .editor-back { min-height: 2.75rem; padding: 0.5rem 0.2rem; white-space: nowrap; }
  .editor-chip { min-height: 1.8rem; align-items: center; }
  .editor-stage { min-height: 1.8rem; }
  .editor-header__actions { min-height: 2.75rem; }
  .editor-button { min-height: 2.75rem; white-space: nowrap; }

  .editor-tabs {
    scrollbar-width: thin;
    scrollbar-color: var(--dashboard-line-strong) transparent;
  }

  .editor-tab {
    min-height: 2.75rem;
    flex: 0 0 auto;
    border-bottom-width: 2px !important;
    border-color: transparent !important;
    border-radius: 0.55rem 0.55rem 0 0 !important;
    color: var(--dashboard-muted) !important;
    background: transparent !important;
    white-space: nowrap;
  }

  .editor-tab:hover {
    color: var(--dashboard-ink) !important;
    background: var(--dashboard-surface-alt) !important;
  }

  .editor-tab[aria-selected="true"] {
    border-color: var(--dashboard-accent) !important;
    color: var(--dashboard-ink) !important;
    background: var(--dashboard-surface) !important;
  }

  .editor-action-dock {
    border-color: var(--dashboard-line) !important;
    background: color-mix(in srgb, var(--dashboard-surface) 94%, transparent) !important;
  }

  .editor-page :global(input:not([type="range"])),
  .editor-page :global(textarea),
  .editor-page :global(select) {
    min-height: 2.75rem;
    border-color: var(--dashboard-line) !important;
    background: var(--dashboard-surface-alt) !important;
    color: var(--dashboard-ink) !important;
  }

  .editor-page :global(input:not([type="range"]):focus),
  .editor-page :global(textarea:focus),
  .editor-page :global(select:focus) {
    border-color: var(--dashboard-focus) !important;
    box-shadow: 0 0 0 1px var(--dashboard-focus) !important;
    outline: 2px solid transparent;
  }

  /* The workspace still uses Tailwind utility surfaces internally. Map those
     legacy utilities to the shared editorial foundation at the page boundary. */
  .editor-page :global(.bg-white),
  .editor-page :global([class*="bg-[#12151C]"]) {
    background-color: var(--dashboard-surface) !important;
  }

  .editor-page :global(.bg-neutral-50),
  .editor-page :global(.bg-neutral-100),
  .editor-page :global([class*="bg-[#0B0D11]"]) {
    background-color: var(--dashboard-surface-alt) !important;
  }

  .editor-page :global([class*="border-neutral-200"]),
  .editor-page :global([class*="border-neutral-300"]),
  .editor-page :global([class*="border-white"]) {
    border-color: var(--dashboard-line) !important;
  }

  .editor-page :global(.text-neutral-900),
  .editor-page :global(.text-neutral-800),
  .editor-page :global(.text-black) {
    color: var(--dashboard-ink) !important;
  }

  .editor-page :global(.text-neutral-700),
  .editor-page :global(.text-neutral-600) {
    color: var(--dashboard-ink-soft) !important;
  }

  .editor-page :global(.text-neutral-500),
  .editor-page :global(.text-neutral-400) {
    color: var(--dashboard-muted) !important;
  }

  .editor-page :global(button.bg-black) {
    background-color: var(--dashboard-accent) !important;
    color: var(--dashboard-accent-ink) !important;
  }

  .editor-page :global(button.bg-black):hover {
    background-color: var(--dashboard-focus-surface) !important;
    color: var(--dashboard-focus-ink) !important;
  }

  .editor-page :global(input),
  .editor-page :global(textarea),
  .editor-page :global(select) {
    caret-color: var(--dashboard-accent);
  }

  .editor-page :global(::selection) {
    background: var(--dashboard-accent-soft);
    color: var(--dashboard-ink);
  }

  .editor-page :global(button:disabled) {
    cursor: not-allowed;
  }

  /* Hallmark · existing Mokusocial tokens · workspace: pages / canvas / inspector
     Pre-emit critique: philosophy 4, hierarchy 4, execution 4, specificity 4, restraint 5, variety 4. */
  .carousel-studio { display: flex; flex-direction: column; gap: 0; }
  .carousel-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem; border: 1px solid var(--dashboard-line); border-radius: .75rem .75rem 0 0; background: var(--dashboard-surface); }
  .carousel-toolbar__title { display: grid; gap: .25rem; font-size: .875rem; }
  .carousel-toolbar__title span { color: var(--dashboard-muted); font-size: .75rem; }
  .carousel-toolbar__actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
  .carousel-zoom { display: flex; align-items: center; gap: .5rem; font-size: .75rem; }
  .carousel-zoom select { min-height: 2.75rem; background: var(--dashboard-surface); color: var(--dashboard-ink); padding: .5rem; border: 1px solid var(--dashboard-line); border-radius: .5rem; }
  .carousel-feedback:empty { display: none; }
  .carousel-feedback { display: grid; gap: .5rem; padding: .5rem 1rem; border-inline: 1px solid var(--dashboard-line); background: var(--dashboard-surface); }
  .template-references { margin-top: 1rem; border-top: 1px solid var(--dashboard-line); }
  .template-references summary { display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;min-height:2.75rem;cursor:pointer;font-size:.8rem;font-weight:650; }
  .template-references summary span { color:var(--dashboard-muted);font-size:.7rem;font-weight:400; }
  .template-reference-grid { display:grid;grid-template-columns:repeat(auto-fit,minmax(8rem,1fr));gap:.75rem;padding-block:.5rem; }
  .template-reference { display:grid;align-content:start;gap:.65rem;min-width:0;padding:.65rem;border:1px solid var(--dashboard-line);border-radius:.5rem;background:var(--dashboard-surface-alt);text-align:left; }
  .template-reference[aria-pressed="true"] { border-color:var(--dashboard-accent);box-shadow:inset 0 0 0 1px var(--dashboard-accent); }
  .template-reference strong { font-size:.7rem; }
  .template-reference-art { pointer-events:none;min-width:0; }
  .carousel-workspace { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) minmax(0, 2fr); align-items: start; border: 1px solid var(--dashboard-line); border-top: 0; border-radius: 0 0 .75rem .75rem; background: var(--dashboard-surface-alt); min-width: 0; }
  .carousel-filmstrip { min-width: 0; padding: .75rem; }
  .carousel-preview { width: 100%; min-width: 0; position: static; padding: 1.5rem 1rem; }
  .carousel-artboard { width: 100%; min-width: 0; }
  .carousel-inspector { min-width: 0; background: var(--dashboard-surface); border-left: 1px solid var(--dashboard-line); }
  .carousel-inspector-tabs { display: flex; border-bottom: 1px solid var(--dashboard-line); }
  .carousel-inspector-tabs button { flex: 1; min-height: 3rem; font-size: .75rem; font-weight: 600; color: var(--dashboard-muted); }
  .carousel-inspector-tabs button[aria-pressed="true"] { color: var(--dashboard-ink); box-shadow: inset 0 -2px var(--dashboard-accent); }
  .carousel-text-fields, .carousel-media-controls { padding: 1rem; }
  .carousel-editor[hidden], .carousel-media-controls[hidden] { display: none; }
  .carousel-workspace :global(input:not([type="range"])), .carousel-workspace :global(select) { min-height: 2.75rem; }
  .carousel-workspace :global(input), .carousel-workspace :global(textarea), .carousel-workspace :global(select) { max-width: 100%; }
  .carousel-workspace :global(button:focus-visible), .carousel-toolbar :global(button:focus-visible) { outline: 2px solid var(--dashboard-accent); outline-offset: 2px; }
  .carousel-workspace button:disabled, .carousel-toolbar button:disabled { opacity: .4; }

  .carousel-add-actions { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.5rem; }
  .carousel-add, .media-slot-button {
    display: inline-flex;
    min-width: 0;
    min-height: 2.75rem;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    border: 1px solid var(--dashboard-line);
    border-radius: 0.75rem;
    padding: 0.5rem 0.75rem;
    background: var(--dashboard-surface-alt);
    color: var(--dashboard-ink);
    font-size: 0.75rem;
    font-weight: 700;
    transition: background-color 160ms var(--ease-out, ease), border-color 160ms var(--ease-out, ease), transform 160ms var(--ease-out, ease);
  }
  .carousel-add:hover, .media-slot-button:hover { border-color: var(--dashboard-line-strong); background: var(--dashboard-surface); }
  .carousel-add:active, .media-slot-button:active { transform: translateY(1px); }
  .carousel-add--featured { border-color: var(--dashboard-accent); background: var(--dashboard-accent-soft); }
  .carousel-slide-list { display: flex; flex-direction: column; gap: .75rem; }
  .carousel-slide-card { min-width: 0; border: 1px solid var(--dashboard-line); border-radius: .5rem; background: var(--dashboard-surface); overflow: hidden; }
  .carousel-slide-card.is-selected { border-color: var(--dashboard-accent); outline: 1px solid var(--dashboard-accent); }
  .carousel-slide-select { display: block; width: 100%; text-align: left; }
  .carousel-slide-card__thumb { aspect-ratio: 4 / 5; overflow: hidden; background: var(--dashboard-surface-alt); }
  .carousel-slide-card__thumb img { width: 100%; height: 100%; object-fit: cover; }
  .carousel-thumbnail { height: 100%; pointer-events: none; }
  .carousel-slide-card__copy { display: grid; gap: .25rem; padding: .5rem; }
  .carousel-slide-card__eyebrow { color: var(--dashboard-muted); font-size: .625rem; }
  .carousel-slide-card__title { overflow: hidden; font-size: .75rem; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
  .carousel-slide-card__actions { display: flex; flex-wrap: wrap; border-top: 1px solid var(--dashboard-line); }
  .carousel-slide-card__actions button { min-width: 2.75rem; min-height: 2.75rem; flex: 1; }
  .media-slot-button { width: 100%; justify-content: flex-start; margin-top: 0.4rem; text-align: left; }
  .media-slot-button span { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .media-slot-button span[aria-hidden="true"] { flex: 0 0 auto; }

  .asset-picker { width: min(42rem, 100%); max-height: min(46rem, 92dvh); display: flex; flex-direction: column; padding: 1.25rem; border: 1px solid var(--dashboard-line); border-radius: 1rem; background: var(--dashboard-surface); color: var(--dashboard-ink); box-shadow: var(--dashboard-shadow); }
  .asset-picker__upload { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.75rem; border: 1px dashed var(--dashboard-line-strong); border-radius: 0.85rem; background: var(--dashboard-surface-alt); }
  .asset-picker__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr)); gap: 0.65rem; overflow-y: auto; padding: 0.2rem; }
  .asset-picker__asset { overflow: hidden; border: 1px solid var(--dashboard-line); border-radius: 0.75rem; background: var(--dashboard-surface-alt); text-align: left; }
  .asset-picker__asset:hover, .asset-picker__asset.is-selected { border-color: var(--dashboard-accent); }
  .asset-picker__asset img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: var(--dashboard-focus-surface); }
  .asset-picker__asset span { display: block; overflow: hidden; padding: 0.45rem; color: var(--dashboard-ink); font-size: 0.6875rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }

  @media (min-width: 1101px) {
    .carousel-slide-list { max-height: 42rem; overflow-y: auto; padding: 2px; }
    .carousel-inspector { max-height: 48rem; overflow-y: auto; }
  }
  @media (max-width: 1100px) {
    .carousel-workspace { grid-template-columns: minmax(0, 1fr) minmax(16rem, 20rem); }
    .carousel-filmstrip { grid-column: 1 / -1; border-bottom: 1px solid var(--dashboard-line); }
    .carousel-pages { display: grid; gap: .75rem; }
    .carousel-add-actions { display: flex; flex-wrap: wrap; }
    .carousel-slide-list { flex-direction: row; overflow-x: auto; padding: 2px; }
    .carousel-slide-card { flex: 0 0 7rem; }
  }
  @media (max-width: 760px) {
    .carousel-workspace { grid-template-columns: minmax(0, 1fr); }
    .carousel-preview { padding: 1rem; }
    .carousel-inspector { border-left: 0; border-top: 1px solid var(--dashboard-line); }
    .carousel-toolbar__actions { width: 100%; }
    .carousel-toolbar__actions > button:last-child { margin-left: auto; }
  }

  @media (max-width: 640px) {
    .editor-header { padding: 1rem !important; }
    .editor-header__actions { width: 100%; }
    .editor-button { width: 100%; justify-content: center; }
    .editor-tabs { margin-inline: -0.25rem; padding-inline: 0.25rem; }
    .carousel-slide-list { display: flex; overflow-x: auto; padding-bottom: 0.2rem; scroll-snap-type: x proximity; }
    .carousel-add-actions { grid-template-columns: minmax(0, 1fr); }
    .asset-picker { padding: 1rem; }
    .asset-picker__upload { align-items: flex-start; flex-direction: column; }
  }
  .carousel-template-panel[hidden] { display: none; }
  .carousel-media-heading { display: none; }
  .output-copy-caption { margin-left: auto; flex-shrink: 0; }
  @media (min-width: 1200px) and (min-height: 680px) {
    .editor-page--studio { height: var(--workspace-height); min-height: 0; display: flex; flex-direction: column; gap: .5rem; }
    .editor-page--studio > * { margin-block: 0; flex-shrink: 0; }
    .editor-page--studio .editor-navigation { display: flex; align-items: center; gap: .75rem; }
    .editor-page--studio .editor-navigation > * { margin-block: 0; }
    .editor-page--studio .editor-header { flex: 1; min-width: 0; padding: .25rem .75rem !important; gap: .75rem; }
    .editor-page--studio .editor-header__copy { min-width: 0; display: flex; align-items: center; gap: 1rem; }
    .editor-page--studio .editor-header__copy h1 { margin-top: 0; font-size: 1rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .editor-page--studio .editor-header__copy > p { display: none; }
    .editor-page--studio .editor-tabs { min-height: 2.75rem; flex-shrink: 0; }
    .editor-page--studio .editor-header__actions { display: none; }
    .editor-page--studio .editor-header__meta > span:not(.editor-stage) { display: none; }
    .editor-page--studio .editor-tab { padding-inline: .75rem; }
    .editor-page--studio .outputs-workspace { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: .5rem; }
    .outputs-workspace > :global(*) { margin-block: 0; }
    .output-selector { padding-bottom: .5rem; flex-shrink: 0; }
    .outputs-workspace > :global(.reels-studio) { height: auto; flex: 1; min-height: 0; }
    .output-caption-preview { display: none; }
    .carousel-studio { flex: 1; min-height: 0; }
    .carousel-toolbar { padding: .5rem .75rem; gap: .5rem; flex-shrink: 0; }
    .carousel-toolbar__title { gap: 0; }
    .carousel-toolbar__title span { font-size: .625rem; }
    .carousel-feedback { max-height: 8rem; overflow-y: auto; flex-shrink: 0; }
    .carousel-workspace { flex: 1; min-height: 0; grid-template-columns: 140px minmax(240px, 320px) minmax(0, 1fr); align-items: stretch; }
    .carousel-filmstrip { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: .5rem; }
    .carousel-slide-list { max-height: none; overflow: visible; gap: .5rem; }
    .carousel-slide-card__thumb { max-height: 110px; }
    .carousel-slide-card__actions button { min-width: 1.75rem; min-height: 2rem; }
    .carousel-preview { min-height: 0; padding: .75rem; }
    .carousel-artboard { height: 100%; min-height: 0; display: flex; flex-direction: column; gap: .75rem; overflow-y: auto; }
    .carousel-artboard > :global(*) { margin-block: 0; }
    .carousel-inspector { display: flex; flex-direction: column; min-height: 0; max-height: none; overflow: hidden; }
    .carousel-inspector-tabs { flex-shrink: 0; }
    .carousel-editor, .carousel-media-controls, .carousel-template-panel { min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
    .carousel-template-panel { padding: 1rem; border: 0; border-radius: 0; margin: 0; box-shadow: none; }
    .carousel-template-panel > div:first-child { flex-direction: column; align-items: stretch; }
    .carousel-template-panel label { width: 100%; }
    .carousel-template-shortcut { max-width: 12rem; }
    .carousel-template-shortcut span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  }
  @media (min-width: 1200px) and (min-height: 680px) {
    .carousel-inspector:not(.show-template) { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
    .carousel-inspector:not(.show-template) .carousel-inspector-tabs { grid-column: 1 / -1; }
    .carousel-inspector:not(.show-template) .carousel-editor[hidden], .carousel-inspector:not(.show-template) .carousel-media-controls[hidden] { display: block; }
    .carousel-inspector:not(.show-template) .carousel-media-controls { border-left: 1px solid var(--dashboard-line); }
    .carousel-media-heading { display: block; font-size: .875rem; font-weight: 700; }
  }

</style>

<!-- Modal: Asset Picker -->
{#if showAssetPickerModal}
  <div class="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 backdrop-blur-sm sm:items-center sm:p-4" role="presentation">
    <div class="asset-picker gap-4" role="dialog" aria-modal="true" aria-labelledby="asset-picker-title">
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">Library content</p>
          <h3 id="asset-picker-title" class="mt-1 text-base font-bold">Pilih gambar untuk slide</h3>
        </div>
        <button type="button" on:click={() => (showAssetPickerModal = false)} class="min-h-11 min-w-11 rounded-xl border border-neutral-200 text-neutral-700 hover:bg-neutral-100" aria-label="Tutup pemilih gambar">&times;</button>
      </div>
      <div class="asset-picker__upload">
        <div>
          <p class="text-sm font-bold">Upload gambar baru</p>
          <p class="mt-1 text-xs text-neutral-500">JPG, PNG, atau WebP · maksimal 20 MB</p>
        </div>
        <button type="button" class="carousel-add carousel-add--featured" disabled={isUploadingAsset} on:click={() => assetUploadInput?.click()}>
          <Icon name="upload" size={15} /><span>{isUploadingAsset ? "Mengunggah…" : "Upload gambar"}</span>
        </button>
        <input bind:this={assetUploadInput} class="sr-only" type="file" accept="image/png,image/jpeg,image/webp" on:change={uploadContentAsset} />
      </div>
      {#if assetUploadError}<p class="text-xs font-medium text-red-700" role="alert">{assetUploadError}</p>{/if}
      {#if imageAssets.length === 0}
        <p class="py-8 text-center text-sm text-neutral-500">Belum ada gambar. Upload untuk mulai memakai gambar pada slide ini.</p>
      {:else}
        <div class="asset-picker__grid" aria-label="Daftar gambar content">
          {#each imageAssets as ast}
            <button
              type="button"
              class:is-selected={currentSlide?.content?.[assetPickerSlot] === ast.id}
              class="asset-picker__asset"
              on:click={() => {
                if (currentSlide) {
                  currentSlide.content[assetPickerSlot] = ast.id;
                  void handleUpdateSlideContent();
                }
                showAssetPickerModal = false;
              }}
            >
              <img src="/api/storage/{ast.storageKey}" alt={ast.originalFilename || "Gambar content"} />
              <span>{ast.originalFilename || ast.id}</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </div>
{/if}
