<script lang="ts">
  import { outputBaseName as baseNameOf } from "$lib/output-name";

  import EmptyState from "$lib/components/EmptyState.svelte";
  import CaptionPanel from "$lib/components/caption/CaptionPanel.svelte";
  import { blockingIssues, publishReadiness, type ReadinessIssue } from "$lib/output-readiness";
  import { contentOriginFromMetadata, sourceCreditSuggestion, sourcePostFromMetadata } from "@ngomten/shared/src/source-post";
  import { IMAGE_DESIGNS, isReelsCoverTemplate, otherRatio, photoReelDesign, type LayerDoc, type OutputRatio } from "@ngomten/template-engine";
  import { templateDefaultTarget } from "$lib/template-default-target";
  import { afterNavigate, goto, invalidateAll, replaceState } from "$app/navigation";
  import { page, updated } from "$app/stores";
  import { toast } from "svelte-sonner";
  import { onDestroy, onMount, setContext, tick, untrack } from "svelte";
  import { EDITOR_CHROME_CONTEXT, type EditorChrome, type EditorChromeItem, type EditorNote } from "$lib/editor-layout";
  import { copyText } from "$lib/copy-text";
  import { autoPickedGeneration, firstCaptionReviewed, loadFirstCaptionReviewed } from "$lib/first-caption.svelte";
  import { frequentTemplateIds } from "$lib/template-usage";
  import { writable } from "svelte/store";
  import type CanvaEditorType from "$lib/components/CanvaEditor.svelte";
  import type CarouselEditorType from "$lib/components/CarouselEditor.svelte";
  import OutputPrimaryAction from "$lib/components/OutputPrimaryAction.svelte";
  import PublishDialog from "$lib/components/publish/PublishDialog.svelte";
  import ShareRenderDialog from "$lib/components/publish/ShareRenderDialog.svelte";
  import RenderResultDialog from "$lib/components/RenderResultDialog.svelte";
  import MarkPostedDialog from "$lib/components/publish/MarkPostedDialog.svelte";
  import PublicationBadge from "$lib/components/publish/PublicationBadge.svelte";
  import DownloadsDialog from "$lib/components/publish/DownloadsDialog.svelte";
  import { downloadLabel, freshnessMessage, type DownloadEntry } from "$lib/downloads";
  import { activityDetails, activityOf, actorLabel, changeLines, isUndoable } from "$lib/activity";
  import { confirmAction } from "$lib/confirm.svelte";
  import { displayTitle } from "@ngomten/shared/src/content-title";
  import { shareStem } from "$lib/share-render";
  import { INSTAGRAM_CAROUSELS_PAUSED } from "@ngomten/shared/src/social-limits";
  import ContentBriefCard from "$lib/components/ContentBriefCard.svelte";
  import SourceAskCard from "$lib/components/SourceAskCard.svelte";
  import FailureDetail from "$lib/components/FailureDetail.svelte";
  import { failureText } from "$lib/failure-text";
  import ContentHeader from "$lib/components/ContentHeader.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { cn } from "$lib/utils.js";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as Tabs from "$lib/components/ui/tabs/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import Icon from "$lib/components/Icon.svelte";
  import TemplatePreview from "$lib/components/TemplatePreview.svelte";
  import LayerTemplatePreview from "$lib/components/builder/LayerTemplatePreview.svelte";
  import { isRenderedRole } from "$lib/asset-roles";
  const RENDER_TONE: Record<string, StatusTone> = { rendered: "success", stale: "warning", rendering: "info", idle: "info", failed: "danger" };
  import { getOutputRenderState, getWorkflowProgress, isContentProcessing, outputStatusLabel, workflowStageLabel, type WorkflowStage } from "$lib/workflow";
  import { renderClientCarousel, renderClientVideo } from "$lib/client-renderer";
  import type { ClientRenderManifest } from "@ngomten/shared";

  let { data = $bindable() } = $props();
  // The full-page editor's header: title, output, and this content's menu.
  const editorChrome = writable<EditorChrome>({ title: "", subtitle: "", backHref: "/content", onCaption: null, items: [] });
  setContext(EDITOR_CHROME_CONTEXT, editorChrome);
  /** Ringkasan dan riwayat, and Sumber, open as dialogs over the editor (the "⋯" menu). */
  let infoDialog: "overview" | "source" | null = $state(null);
  let overviewTab = $state("summary");

  const NEW_OUTPUT_NAMES = { video: "Instagram Reel", carousel: "Instagram Carousel", single: "Gambar Tunggal" } as const;
  let isRetryingPreparation = $state(false);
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
        // The worker reports the encode's position: a long video shows how far it is.
        const progress = Number(payload.renderProgress?.[serverRenderOutputId] || 0);
        if (renderedOutput?.status === "rendering" && progress > 0) {
          renderStatusMessage = `${renderedOutput.type === "video" ? "Merender video" : "Merender carousel"} di server… ${progress}%`;
        }
        if (renderedOutput?.status === "rendered" || renderedOutput?.status === "failed") {
          renderStatusMessage = renderedOutput.status === "rendered"
            ? ""
            : `Render ${renderedOutput.type === "video" ? "video" : "carousel"} gagal. Coba render lagi; kalau tetap gagal, hubungi admin.`;
          serverRenderOutputId = null;
          isRendering = false;
          renderingOutputId = "";
        } else if (renderedOutput && renderedOutput.status !== "rendering") {
          // Stopped somewhere else (Batalkan in another tab, or by an agent): nothing is running any more.
          renderStatusMessage = "";
          serverRenderOutputId = null;
          isRendering = false;
          renderingOutputId = "";
        }
      }
    } catch {
      // A transient polling failure should be retried on the next tick.
    } finally {
      pollInFlight = false;
    }
  }

  onMount(() => {
    if (new URLSearchParams(window.location.search).get("existing") === "1") toast("Sumber ini sudah punya konten", { description: "Konten yang ada dibuka tanpa membuat duplikat.", duration: 8000 });
    const runningVideo = outputs.find((output: any) => output.type === "video" && output.status === "rendering");
    if (runningVideo) {
      serverRenderOutputId = runningVideo.id;
      renderingOutputId = runningVideo.id;
      isRendering = true;
      renderStatusMessage = "Video sedang dirender di server…";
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
      if (!response.ok) throw new Error("Gagal menjadwalkan ulang. Coba sekali lagi.");
      await invalidateAll();
    } catch (error: any) {
      toast.error(error?.message || "Gagal menjadwalkan ulang. Coba sekali lagi.");
    } finally {
      isRetryingPreparation = false;
    }
  }

  // --- Outputs ---
  let selectedOutputId = $state("");

  function renderFilesFor(output: any, allAssets: any[]) {
    if (!output) return [];
    const renders = allAssets.filter((asset) => asset.outputId === output.id && asset.role === "render");
    // Legacy renders have no active render id: use the newest render batch only.
    const renderId = output.activeRenderId || renders[0]?.renderId;
    const active = renders.filter((asset) => !renderId || asset.renderId === renderId);
    const ordered = [...active].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    return output.type === "video" ? ordered.slice(0, 1) : ordered;
  }


  /** An output's name, following the template it uses now when the name is an automatic one ($lib/output-name). */
  const outputBaseName = (output: any): string => baseNameOf(output, templates);


  function outputMeta(output: any, slides: any[] = []): string {
    if (output.type === "video") return `Reel · ${output.config?.aspectRatio || "9:16"}`;
    const slideCount = slides.filter((slide: any) => slide.outputId === output.id).length;
    // A single image with pages added counts its pages like a carousel.
    return output.config?.imageMode === "single" && slideCount <= 1 ? "Gambar · 4:5" : `Carousel · ${slideCount} halaman`;
  }

  function outputState(output: any) {
    return outputStates.get(output.id) || "idle";
  }

  // The address follows the open output, so a reload or a shared link opens the same one.
  let routerReady = $state(false);
  // afterNavigate, not onMount: on the first load the page mounts before the router has its root,
  // and replaceState then throws.
  afterNavigate(() => { routerReady = true; });

  let showOutputSheet = $state(false);
  function selectOutput(id: string) {
    selectedOutputId = id;
    showOutputSheet = false;
  }

  // --- Create output modal ---
  let showCreateOutputModal = $state(false);
  let newOutputType: "carousel" | "video" | "single" = $state("video");
  let newOutputName = $state("");
  let newOutputTemplate = $state("tmpl_classic_white_reels");
  let isCreatingOutput = $state(false);
  let createOutputError = $state("");

  function openCreateOutput() {
    showOutputSheet = false;
    createOutputError = "";
    showCreateOutputModal = true;
  }

  async function handleCreateOutput() {
    isCreatingOutput = true;
    createOutputError = "";
    try {
      const res = await fetch(`/api/content/${content.id}/outputs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: newOutputType === "video" ? "video" : "carousel",
          ...(newOutputType === "video" ? {} : { imageMode: newOutputType }),
          name: newOutputName.trim() || NEW_OUTPUT_NAMES[newOutputType],
          templateId: newOutputTemplate,
        }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Desain gagal dibuat. Coba lagi.");
      const { output } = await res.json();
      showCreateOutputModal = false;
      newOutputName = "";
      await invalidateAll();
      selectedOutputId = output.id;
      infoDialog = null;
    } catch (error) {
      createOutputError = error instanceof Error ? error.message : "Desain gagal dibuat. Coba lagi.";
    } finally {
      isCreatingOutput = false;
    }
  }

  // --- Saving designs ---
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
    if (!response.ok) throw new Error(payload.error || "Desain gagal disimpan.");
    await invalidateAll();
  }

  // A design from the bank saves its settings as the template's default; a builder design saves
  // this content's own design as the builder template it came from (templateDefaultTarget).
  async function handleSaveTemplateDefault(templateId: string, config: any) {
    const target = templateDefaultTarget(templateId, config, data.layerTemplates || []);
    if (target.kind === "error") throw new Error(target.error);
    const response = target.kind === "layer"
      ? await fetch(`/api/layer-templates/${target.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: target.name, doc: target.doc }) })
      : await fetch(`/api/templates/${target.id}/default-config`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ config: target.config }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Default template gagal disimpan.");
    await invalidateAll();
  }

  // --- Rendering ---
  let canvaEditor: any = $state();
  let carouselEditor: any = $state();
  // The editors come as their own chunks (+page.ts loads the kinds this content has); a kind that
  // appears after the load (an output added, or made by the worker) is fetched here.
  let lazyCanvaEditor = $state<typeof CanvaEditorType | null>(null);
  let lazyCarouselEditor = $state<typeof CarouselEditorType | null>(null);
  const CanvaEditor = $derived(data.CanvaEditor ?? lazyCanvaEditor);
  const CarouselEditor = $derived(data.CarouselEditor ?? lazyCarouselEditor);
  $effect(() => {
    if (currentOutput?.type === "video" && !CanvaEditor) void import("$lib/components/CanvaEditor.svelte").then((module) => { lazyCanvaEditor = module.default; });
    if (currentOutput?.type === "carousel" && !CarouselEditor) void import("$lib/components/CarouselEditor.svelte").then((module) => { lazyCarouselEditor = module.default; });
  });
  // One editor for everyone: "Mode mudah" and "Edit lanjutan" were merged (the redesign keeps the
  // simple tasks up front and the technical settings behind "Lanjutan" sections).
  let isRendering = $state(false);
  let renderingOutputId = $state("");
  let renderStatusMessage = $state("");
  let renderHeartbeatTimer: number | undefined;
  let serverRenderOutputId: string | null = $state(null);
  // Hasil render: the finished file opened in the editor (the video plays, images are shown).
  let resultOpen = $state(false);
  let pendingClientRender: { manifest: ClientRenderManifest; artifacts: Blob[] } | null = $state(null);

  /** One entry point for every render button: saves pending edits first. */
  async function runRender() {
    if (!currentOutput || isRendering) return;
    if (currentOutput.type === "video" && canvaEditor) return canvaEditor.renderSavedOutput();
    // Photo: every queued save first, and what did not get through once more; a page that cannot be saved is never rendered as it was before.
    if (currentOutput.type === "carousel" && carouselEditor && !(await carouselEditor.pendingSave())) {
      toast.error("Perubahan terakhir belum tersimpan, jadi render belum dimulai. Periksa koneksi, lalu render lagi.");
      return;
    }
    return handleRenderOutput();
  }

  // The updated store must have a subscriber before check() (SvelteKit throws otherwise).
  const stopUpdated = updated.subscribe(() => undefined);
  onDestroy(stopUpdated);
  /** A newer build was deployed since this tab loaded (a failed check never blocks a render). */
  async function appIsOutdated(): Promise<boolean> {
    try { return await updated.check(); } catch { return false; }
  }

  async function handleRenderOutput() {
    if (!currentOutput) return;
    // Images and client videos are drawn by this tab's code: after a deploy, an old tab would draw
    // with the previous renderer (a fix would not apply). Reload first.
    if (await appIsOutdated()) {
      toast.error("Ngomten baru saja diperbarui. Muat ulang halaman ini dulu supaya render memakai versi terbaru.", { action: { label: "Muat ulang", onClick: () => location.reload() }, duration: 15000 });
      return;
    }
    isRendering = true;
    renderingOutputId = currentOutput.id;
    renderStatusMessage = "Menyiapkan render…";

    let keepServerRender = false;
    try {
      const res = await fetch(`/api/outputs/${currentOutput.id}/render`, { method: "POST" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.error || "Render belum bisa dimulai.");
      }

      const payload = await res.json();
      if (payload.mode === "server") {
        serverRenderOutputId = currentOutput.id;
        renderStatusMessage = currentOutput.type === "video" ? "Video sedang dirender di server…" : "Carousel sedang dirender di server…";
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
        renderedArtifacts = await renderClientCarousel(manifest, (progress) => {
          renderStatusMessage = progress.message || `Merender halaman ${progress.completed} dari ${progress.total}…`;
        });
      } else {
        renderedArtifacts = [await renderClientVideo(manifest, (progress) => {
          renderStatusMessage = progress.message || `Merender video… ${progress.completed}%`;
        })];
      }
      pendingClientRender = { manifest, artifacts: renderedArtifacts };
      // Store the result right away so Download is always one tap away.
      await uploadPendingRender();
    } catch (err: any) {
      renderStatusMessage = `Render gagal: ${err?.message || "terjadi kesalahan"}. Coba lagi.`;
    } finally {
      if (!pendingClientRender && renderHeartbeatTimer) {
        window.clearInterval(renderHeartbeatTimer);
        renderHeartbeatTimer = undefined;
      }
      isRendering = keepServerRender;
      if (!keepServerRender) renderingOutputId = "";
    }
  }

  /** Batalkan: stops the video render the server is working on (or takes it off the queue). */
  async function cancelServerRender() {
    const outputId = serverRenderOutputId;
    if (!outputId) return;
    try {
      const response = await fetch(`/api/outputs/${outputId}/render`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Render belum bisa dibatalkan.");
      serverRenderOutputId = null;
      isRendering = false;
      renderingOutputId = "";
      renderStatusMessage = "";
      toast("Render dibatalkan. Desain tidak berubah.");
      await refreshContentState();
    } catch (error: any) {
      toast.error(error?.message || "Render belum bisa dibatalkan. Coba lagi.");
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
    renderStatusMessage = "";
    toast.success("File tersimpan di perangkat.");
  }

  async function uploadPendingRender() {
    if (!pendingClientRender) return;
    const { manifest, artifacts } = pendingClientRender;
    try {
      for (let index = 0; index < artifacts.length; index += 1) {
        renderStatusMessage = manifest.type === "carousel" ? `Menyimpan halaman ${index + 1} dari ${artifacts.length}…` : "Menyimpan video…";
        const artifact = artifacts[index];
        const upload = await fetch(`/api/renders/${manifest.renderId}`, {
          method: "POST",
          headers: manifest.type === "carousel"
            ? { "Content-Type": "image/png", "X-Artifact-Kind": "slide", "X-Artifact-Position": String(index + 1) }
            : { "Content-Type": artifact.type, "X-Artifact-Kind": "video" },
          body: artifact,
        });
        if (!upload.ok) throw new Error((await upload.json().catch(() => ({}))).message || "Penyimpanan gagal");
      }
      const complete = await fetch(`/api/renders/${manifest.renderId}/complete`, { method: "POST" });
      if (!complete.ok) throw new Error((await complete.json().catch(() => ({}))).message || "Render belum bisa diselesaikan");
      renderStatusMessage = "";
      await invalidateAll();
      pendingClientRender = null;
      if (renderHeartbeatTimer) window.clearInterval(renderHeartbeatTimer);
      renderHeartbeatTimer = undefined;
    } catch (err: any) {
      renderStatusMessage = `Render selesai, tetapi belum tersimpan: ${err?.message || "koneksi terputus"}.`;
    }
  }

  // --- Caption --- (the panel and its state: CaptionPanel, $lib/caption-panel.svelte.ts)
  let activeCaptionIndex = $state(0);
  let copyFeedback = $state(false);
  // Publikasikan: the composer in a dialog, for the selected output's render.
  let publishOpen = $state(false);
  // Posting by hand: Simpan / Bagikan (share sheet or files) and Tandai sudah diposting.
  let shareDialog = $state<ReturnType<typeof ShareRenderDialog>>();
  let markOpen = $state(false);
  const setPublications = (publications: any[]) => { data = { ...data, publications }; };
  /** A download is when a post goes out by hand: offer to record it. */
  const offerMark = () => toast("Download dimulai", { description: "Sudah diposting? Tandai supaya tercatat di Konten.", duration: 20_000, action: { label: "Tandai sudah diposting", onClick: () => (markOpen = true) } });
  // Download (0044): the server records downloads through /api/outputs/<id>/download; files fetched
  // one by one (carousel PNGs) and Simpan / Bagikan are recorded with POST …/downloads.
  let downloadsOpen = $state(false);
  const setDownloads = (downloads: DownloadEntry[]) => { data = { ...data, downloads }; };
  async function recordDownload(channel: "web" | "share") {
    if (!currentOutput) return;
    const response = await fetch(`/api/content/${content.id}/downloads`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outputId: currentOutput.id, channel }), keepalive: true }).catch(() => null);
    const result = response?.ok ? await response.json().catch(() => null) : null;
    if (result?.downloads) setDownloads(result.downloads);
  }
  let downloadRefresh: ReturnType<typeof setTimeout> | undefined;
  /** After a download from the toolbar: record what the server cannot see, then show "Di-download". */
  function afterDownload(via: "link" | "files") {
    offerMark();
    if (via === "files") void recordDownload("web");
    else { clearTimeout(downloadRefresh); downloadRefresh = setTimeout(() => void refreshContentState(), 1500); }
  }

  /** Salin caption: the button beside the panel's Desain | Caption switch. */
  async function copyCaption() {
    if (!currentCaption) return;
    if (await copyText(currentCaption.renderedContent)) {
      copyFeedback = true;
      setTimeout(() => (copyFeedback = false), 2500);
    } else {
      toast.error("Caption tidak bisa disalin otomatis", { description: "Browser menolak akses clipboard. Buka Caption, lalu pilih teksnya dan salin manual.", action: { label: "Buka Caption", onClick: openCaption } });
    }
  }
  onMount(loadFirstCaptionReviewed);


  // --- Header ---
  const stages: WorkflowStage[] = ["draft", "generated", "rendered"];
  let idCopied = $state(false);
  async function copyContentId() {
    try { await navigator.clipboard.writeText(content.id); idCopied = true; setTimeout(() => (idCopied = false), 2000); } catch { /* ignore */ }
  }

  // Riwayat aktivitas: words per event, who did it, values before → after, and Urungkan.
  let undoing = $state("");
  const undoneSet = $derived(new Set<string>(data.activity?.undone || []));
  async function undoActivity(log: any, force = false) {
    undoing = log.id;
    try {
      const response = await fetch(`/api/content/${content.id}/activity/${log.id}/undo${force ? "?force=1" : ""}`, { method: "POST" });
      const result = await response.json().catch(() => ({}));
      if (response.status === 409 && !force && /force=1/.test(result.message || "")) {
        const again = await confirmAction({ title: "Sudah diubah lagi sejak itu", description: "Perubahan yang lebih baru akan ditimpa dengan nilai sebelum aktivitas ini. Tetap urungkan?", confirmLabel: "Tetap urungkan", destructive: true });
        if (again) await undoActivity(log, true);
        return;
      }
      if (!response.ok) throw new Error(result.message || "Belum bisa diurungkan. Coba lagi.");
      toast.success("Perubahan diurungkan.");
      await invalidateAll();
      await refreshContentState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Belum bisa diurungkan. Coba lagi.");
    } finally {
      undoing = "";
    }
  }

  function onWindowKeydown(event: KeyboardEvent) {
    // Ctrl/Cmd+Enter renders the open output (the editors handle their own keys).
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && currentOutput && !isRendering && !document.querySelector("[role='dialog']")) {
      event.preventDefault();
      void runRender();
      return;
    }
    if (event.key !== "Escape") return;
    if (showCreateOutputModal) showCreateOutputModal = false;
    else if (showOutputSheet) showOutputSheet = false;
  }

  const sourceLabel: Record<string, string> = { x: "X / Twitter", youtube: "YouTube", tiktok: "TikTok", facebook: "Facebook", upload: "Unggahan", text: "Teks" };
  /** Duplikat: the same design, texts and pages as a second output; `ratio` puts it in the design's other frame. */
  let duplicateOpen = $state(false);
  async function duplicateCurrentOutput(ratio?: OutputRatio) {
    if (!currentOutput) return;
    duplicateOpen = false;
    try {
      // The copy is made from what is stored: pending edits go first.
      if (currentOutput.type === "carousel") await carouselEditor?.pendingSave();
      const response = await fetch(`/api/outputs/${currentOutput.id}/duplicate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ratio ? { ratio } : {}) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || result.message || "Desain belum bisa diduplikat. Coba lagi.");
      await invalidateAll();
      selectedOutputId = result.output.id;
      toast.success(`"${result.output.name}" dibuat`, { description: ratio ? `Salinan ${ratio}. Periksa posisinya, lalu render.` : "Salinan belum dirender. Ubah sesuka Anda; desain asli tidak ikut berubah." });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Desain belum bisa diduplikat. Coba lagi.");
    }
  }
  /** Jadikan video: this photo design's first page as a Reel, with the content's video in its photo spot. */
  async function photoToVideo() {
    if (!currentOutput) return;
    try {
      // The reel copies what is stored: pending edits go first.
      if (currentOutput.type === "carousel") await carouselEditor?.pendingSave();
      const response = await fetch(`/api/outputs/${currentOutput.id}/video`, { method: "POST" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || result.message || "Video belum bisa dibuat dari desain ini. Coba lagi.");
      await invalidateAll();
      selectedOutputId = result.output.id;
      toast.success(`"${result.output.name}" dibuat`, { description: "Desainnya sama dengan desain foto, dengan video di tempat fotonya. Pilih bagian videonya di Media, lalu render." });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Video belum bisa dibuat dari desain ini. Coba lagi.");
    }
  }
  /** The full-page editor shows the caption as a task in its rail, so the design stays in view. */
  function openCaption() {
    if (fullEditor) document.querySelector("section.studio")?.dispatchEvent(new CustomEvent("studio-task", { detail: "caption" }));
    else document.getElementById("content-caption")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  let content = $derived(data.content);
  // --- Buat ulang (files removed with Hapus file) ---
  let regenerating = $state(false);
  const formatPurgeDay = (value: string | Date) => new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  async function regenerateFiles() {
    regenerating = true;
    try {
      const response = await fetch("/api/content/files/regenerate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [content.id] }) });
      const result = await response.json().catch(() => ({}));
      const row = result.results?.[0];
      if (!response.ok || !row?.ok) throw new Error(row?.error || result.message || result.error || "Buat ulang belum bisa dimulai.");
      toast.success("Konten dibuat ulang", { description: "Media di-download lagi dari link-nya, lalu dirender ulang. Butuh beberapa menit; halaman ini bisa ditutup.", duration: 10_000 });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      regenerating = false;
    }
  }
  /** What Hapus file (or Setelah tayang) took away, in words. */
  const purged = $derived.by(() => {
    const purge = (content.mediaPurge || {}) as { lost?: string[]; scope?: string; auto?: boolean };
    const lost = Array.isArray(purge.lost) ? purge.lost.length : 0;
    return {
      title: purge.scope === "videos" ? "Hasil render dan video sumber sudah dihapus" : "File konten ini sudah dihapus",
      text: `Dihapus ${purge.auto ? "otomatis setelah tayang, " : ""}${content.mediaPurgedAt ? formatPurgeDay(content.mediaPurgedAt) : ""}. Caption, desain, dan halaman masih ada. ${content.sourceUrl ? "Buat ulang men-download lagi media dari link-nya, lalu merender ulang desain yang tadinya sudah dirender." : "Konten ini tidak punya link sumber."}${lost ? ` ${lost} file unggahan tidak bisa dibuat ulang; unggah lagi di editor.` : ""}`,
    };
  });
  const captionNeedsContext = $derived(["youtube", "tiktok", "facebook"].includes(content.sourceType) && !content.sourceText && !content.context);
  // --- Arsip: this content left the Konten list (by hand, or Setelah tayang). ---
  let unarchiving = $state(false);
  async function unarchive() {
    unarchiving = true;
    try {
      const response = await fetch("/api/content/archive", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [content.id], archived: false }) });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Belum berhasil. Coba lagi.");
      await invalidateAll();
      toast.success("Konten dikeluarkan dari Arsip.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      unarchiving = false;
    }
  }
  /** The name to show: the title, or "X Post 1890…" while the content has none (0045). */
  let contentTitle = $derived(displayTitle(content));

  // Ganti nama: a name a person gives stays; "Ikuti judul video" lets it follow the headline again.
  let renameOpen = $state(false);
  let renameValue = $state("");
  let renaming = $state(false);
  function openRename() {
    renameValue = content.title || "";
    renameOpen = true;
  }
  async function saveTitle(title: string | null) {
    renaming = true;
    try {
      const response = await fetch(`/api/content/${content.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Nama belum tersimpan. Coba lagi.");
      data = { ...data, content: { ...data.content, ...result.content } };
      renameOpen = false;
      toast.success(title === null ? "Nama konten mengikuti judul video lagi." : "Nama konten diganti.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nama belum tersimpan. Coba lagi.");
    } finally {
      renaming = false;
    }
  }

  let outputs = $derived(data.outputs || []);
  let assets = $derived(data.assets || []);
  let captions = $derived(data.captions || []);
  // Caption pertama = "Tampilkan 3 pilihan": the newest caption is still the automatic pick and
  // nobody chose between its options yet (the count on the panel's Caption switch says so).
  let pendingFirstCaption = $derived((() => {
    if (data.firstCaption !== "choose") return 0;
    const generationId = autoPickedGeneration(captions[0]);
    return generationId && !firstCaptionReviewed(generationId) ? Number((captions[0].generationMetadata as any)?.variant?.of) || 0 : 0;
  })());
  let auditLogs = $derived(data.auditLogs || []);
  // Why it could not be prepared: the audit entry the worker wrote, in our words (failure-text.ts).
  const failure = $derived.by(() => {
    const importing = content.contentStatus === "ingest_failed";
    const entry = auditLogs.find((log: any) => log.eventType === (importing ? "content.import_failed" : "content.processing_failed"));
    return failureText((entry as any)?.details?.message, { sourceType: content.sourceType, importing });
  });
  let templates = $derived(data.templates || []);
  // Video templates for a reel; image templates that allow the chosen mode for carousel / single image.
  // Reels covers are chosen in the Reels editor's Cover panel, never as an output.
  /** "Sering dipakai" in this workspace: first in Tambah desain (the server already ordered them). */
  let frequentIds = $derived(frequentTemplateIds(data.templateUsage));
  let availableTemplates = $derived(templates.filter((template) => template.isActive && !isReelsCoverTemplate(template.id) && (newOutputType === "video"
    ? template.type === "video"
    : template.type === "carousel" && ((IMAGE_DESIGNS.find((design) => design.id === template.id)?.allowedModes as readonly string[] | undefined) ?? ["carousel"]).includes(newOutputType))));
  // Builder designs: any as a single image, multi-page ones as carousels ("layer:<id>").
  let availableLayerChoices = $derived((data.layerTemplates || [])
    .filter((template: any) => newOutputType === "video" ? template.doc.format === "9:16" : newOutputType === "single" || (template.doc.pages?.length ?? 0) > 0)
    .map((template: any) => ({ id: `layer:${template.id}`, name: template.name, doc: template.doc as LayerDoc })));
  let newOutputImage = $derived(assets.find((asset: any) => asset.type === "image" && !isRenderedRole(asset.role)));
  let newOutputSample = $derived({ headline: content?.title || "", imageUrl: newOutputImage ? `/api/storage/${newOutputImage.storageKey}` : undefined });
  $effect.pre(() => {
    if ((availableTemplates.length > 0 || availableLayerChoices.length > 0) && !availableTemplates.some((template) => template.id === newOutputTemplate) && !availableLayerChoices.some((choice: { id: string }) => choice.id === newOutputTemplate)) {
      newOutputTemplate = availableLayerChoices[0]?.id ?? availableTemplates[0].id;
    }
  });
  let workflow = $derived(getWorkflowProgress(content, outputs));
  let isAutoProcessing = $derived(isContentProcessing(content, outputs));
  // ?output=<id> opens a specific output, e.g. the first one requested on /content/new.
  $effect.pre(() => {
    if (!selectedOutputId && outputs.length > 0) selectedOutputId = (outputs.find((o) => o.id === $page.url.searchParams.get("output")) || outputs[0]).id;
  });
  let currentOutput = $derived(outputs.find((o) => o.id === selectedOutputId));
  let currentRenderAssets = $derived(renderFilesFor(currentOutput, assets));
  let currentRenderFiles = $derived(currentRenderAssets.map((asset, index) => {
    const filename = asset.originalFilename || (currentOutput?.type === "video"
      ? `${currentOutput.name}.${asset.mimeType === "video/webm" ? "webm" : "mp4"}`
      : `slide-${String(index + 1).padStart(2, "0")}.png`);
    return { href: `/api/storage/${asset.storageKey}?download=1&filename=${encodeURIComponent(filename)}`, filename };
  }));
  /** The same files to look at in the editor (Hasil render), not as downloads. */
  let currentResultFiles = $derived(currentRenderAssets.map((asset, index) => ({ src: `/api/storage/${asset.storageKey}`, name: currentRenderFiles[index]?.filename || "" })));
  /** The frame the selected output's design can also be rendered in (most designs: none). */
  let currentOtherRatio = $derived(currentOutput ? otherRatio(currentOutput, (data.slides || []).filter((slide: any) => slide.outputId === currentOutput.id).sort((a: any, b: any) => a.position - b.position)[0]?.styleOverrides) : null);
  /** Batalkan is offered for a video the server is rendering. */
  let cancelRender = $derived(serverRenderOutputId && serverRenderOutputId === currentOutput?.id && currentOutput?.type === "video" ? cancelServerRender : undefined);
  let currentCoverAsset = $derived(currentOutput?.type === "video" && currentRenderAssets[0]
    ? assets.find((asset) => asset.outputId === currentOutput.id && asset.role === "cover" && asset.renderId === currentRenderAssets[0].renderId)
    : null);
  let currentCoverFile = $derived(currentCoverAsset
    ? { href: `/api/outputs/${currentOutput!.id}/download?part=cover`, filename: currentCoverAsset.originalFilename || "cover.jpg" }
    : null);
  let currentRenderState = $derived(getOutputRenderState(currentOutput, currentRenderFiles.length > 0, isRendering && renderingOutputId === currentOutput?.id));
  let currentFormatLabel = $derived(currentOutput?.type === "video"
    ? (currentRenderAssets[0]?.mimeType === "video/webm" ? "WebM" : "MP4")
    : currentRenderFiles.length > 1 ? `${currentRenderFiles.length} PNG` : "PNG");
  let currentShareKind = $derived<"video" | "carousel" | "image">(currentOutput?.type === "video" ? "video"
    : currentRenderAssets.length <= 1 ? "image" : "carousel");
  // Instagram carousels are paused: a carousel's main action is saving / sharing it (Publikasikan stays in the menu).
  let shareFirst = $derived(currentShareKind === "carousel" && INSTAGRAM_CAROUSELS_PAUSED);
  let currentPublications = $derived((data.publications || []).filter((row: any) => row.outputId === currentOutput?.id));
  let allDownloads = $derived((data.downloads || []) as DownloadEntry[]);
  /** This output's downloads, newest first; the newest says whether the file is still the current render. */
  let currentDownloads = $derived(allDownloads.filter((row) => row.outputId === currentOutput?.id));
  let latestDownload = $derived(currentDownloads[0] ?? null);
  let downloadChanged = $derived(latestDownload ? latestDownload.freshness === "edited" || latestDownload.freshness === "rerendered" : false);
  let currentRenderLabel = $derived(currentOutput?.type === "video"
    ? "Render video"
    : currentOutput?.config?.imageMode === "single" ? "Render gambar" : "Render carousel");
  /** Outputs with the same name get a number, oldest first, so they can be told apart. */
  let outputLabels = $derived((() => {
    const labels = new Map<string, string>();
    const oldestFirst = [...outputs].reverse();
    const seen = new Map<string, number>();
    const totals = new Map<string, number>();
    oldestFirst.forEach((output) => totals.set(outputBaseName(output), (totals.get(outputBaseName(output)) || 0) + 1));
    oldestFirst.forEach((output) => {
      const base = outputBaseName(output);
      const count = (seen.get(base) || 0) + 1;
      seen.set(base, count);
      labels.set(output.id, (totals.get(base) || 0) > 1 ? `${base} #${count}` : base);
    });
    return labels;
  })());
  let outputStates = $derived(new Map(outputs.map((output) => [
    output.id,
    getOutputRenderState(output, renderFilesFor(output, assets).length > 0, isRendering && renderingOutputId === output.id),
  ])));
  let outputMetas = $derived(new Map(outputs.map((output) => [output.id, outputMeta(output, data.slides || [])])));
  // Keeps ?output= on the open output. It reads the address bar, not $page, without tracking:
  // replaceState updates the page store, and a tracked read re-ran this effect in a loop after a
  // client-side navigation (effect_update_depth_exceeded), which froze the editor preview.
  $effect.pre(() => {
    const id = selectedOutputId;
    if (!routerReady || !id) return;
    untrack(() => {
      const url = new URL(window.location.href);
      if (url.searchParams.get("output") === id) return;
      url.searchParams.set("output", id);
      replaceState(url, $page.state);
    });
  });
  let currentCaption = $derived(captions[activeCaptionIndex] || null);
  // Real text before posting (P0-3): no sample headline or credit, a headline where the design shows
  // one, a written caption. Listed in the notice; Render always runs (Bagas: "Tetap bisa dirender"),
  // Publikasikan waits (the post API refuses the same).
  let currentSlides = $derived((data.slides || []).filter((slide: any) => slide.outputId === currentOutput?.id));
  // "Asal konten": AI and fan content must say so; an imported post's origin warns until settled.
  let originInfo = $derived((() => {
    const rows = (data.metadata || []) as any[];
    const origin = contentOriginFromMetadata(rows);
    return { origin: origin?.origin ?? null, confirmed: origin?.confirmed ?? false, fromPost: Boolean(sourcePostFromMetadata(rows)) };
  })());
  let publishIssues = $derived(currentOutput ? publishReadiness(currentOutput, currentSlides, currentCaption?.renderedContent ?? "", originInfo) : []);
  let publishBlocking = $derived(blockingIssues(publishIssues));
  let renderBlocked = $derived(isAutoProcessing);
  let renderBlockedReason = $derived(isAutoProcessing ? "Tunggu sampai sumber selesai diproses" : "");
  const ISSUE_ACTIONS: Record<ReadinessIssue["task"], string> = { judul: "Isi judul", sumber: "Perbaiki sumber", caption: "Buka Caption" };
  /** Opens the editor task that holds the field (the Caption task for the caption). */
  function openIssue(issue: ReadinessIssue) {
    if (issue.task === "caption") return openCaption();
    document.querySelector("section.studio")?.dispatchEvent(new CustomEvent("studio-task", { detail: issue.task }));
  }
  let stageIndex = $derived(stages.indexOf(workflow.stage));
  /** In Layar penuh a dialog would open behind the design: leave it first. */
  const overDesign = (open: () => void) => () => { if (document.fullscreenElement) void document.exitFullscreen(); open(); };
  /**
   * The page's lines of the editor's one "⋯" (and of ContentHeader, before there is a design). What is done
   * with the finished file is under Download ▾ (OutputPrimaryAction); Caption and Salin caption are in the panel.
   */
  let contentMenuItems = $derived<EditorChromeItem[]>([
    { group: "Konten", label: "Ringkasan dan riwayat", icon: "info", testid: "content-summary", onSelect: overDesign(() => { overviewTab = "summary"; infoDialog = "overview"; }) },
    { group: "Konten", label: "Sumber", icon: "sources", testid: "content-source", onSelect: overDesign(() => (infoDialog = "source")) },
    { group: "Konten", label: "Ganti nama", icon: "pen", testid: "rename", onSelect: overDesign(openRename) },
    ...(outputs.length > 1 ? [{ group: "Desain", label: `Ganti desain (${outputs.length})`, icon: "assets", testid: "switch-output", onSelect: overDesign(() => (showOutputSheet = true)) }] : []),
    { group: "Desain", label: "Tambah desain", icon: "plus", testid: "add-output", onSelect: overDesign(openCreateOutput) },
    ...(currentOutput ? [{ group: "Desain", label: currentOtherRatio ? `Duplikat, juga sebagai ${currentOtherRatio}` : "Duplikat", icon: "copy", testid: "duplicate-output", onSelect: overDesign(() => { if (currentOtherRatio) duplicateOpen = true; else void duplicateCurrentOutput(); }) }] : []),
    // A photo design with a main photo, in a content with a video: the same design as a Reel.
    ...(currentOutput?.type === "carousel" && photoReelDesign(currentOutput.templateId) && assets.some((asset: any) => asset.type === "video" && !isRenderedRole(asset.role))
      ? [{ group: "Desain", label: "Jadikan video", icon: "film", testid: "photo-to-video", onSelect: overDesign(() => void photoToVideo()) }] : []),
  ]);
  /** Everything the page has to say about this content, for the header's chip: each with its own button. */
  let askOpen = $state(false);
  let contentNotes = $derived.by((): EditorNote[] => {
    const notes: EditorNote[] = [];
    if (isAutoProcessing) notes.push({ id: "processing", tone: "busy", short: "Menyiapkan konten…", title: "Menyiapkan konten…", text: "Sumber sedang diproses dan caption AI sedang dibuat. Halaman ini memperbarui diri begitu media siap." });
    else if (content.contentStatus === "ingest_failed" && content.sourceUrl) {
      notes.push({ id: "source", tone: "error", urgent: true, title: "Media dari link belum ada", text: failure.text, detail: failure.detail, action: { label: "Unggah sendiri atau coba lagi", testid: "source-ask-open", onSelect: overDesign(() => (askOpen = true)) } });
    } else if (["ingest_failed", "processing_failed"].includes(content.contentStatus)) {
      notes.push({ id: "failed", tone: "error", urgent: true, title: content.contentStatus === "ingest_failed" ? "Sumber belum berhasil diimpor" : "Konten belum berhasil diproses", text: failure.text, detail: failure.detail, action: { label: isRetryingPreparation ? "Menjadwalkan…" : "Coba lagi", disabled: isRetryingPreparation, onSelect: () => void retryPreparation() } });
    } else if (content.contentStatus === "caption_failed") {
      notes.push({ id: "caption", tone: "check", title: "Caption AI belum berhasil dibuat", text: captionNeedsContext ? "Deskripsi video tidak tersedia. Tambahkan konteks di Caption untuk membuat caption." : "Desain tetap bisa dikerjakan. Coba lagi untuk mengisi judul dan hak cipta dari AI.",
        action: captionNeedsContext ? { label: "Tambah konteks", onSelect: openCaption } : { label: isRetryingPreparation ? "Menjadwalkan…" : "Buat caption lagi", disabled: isRetryingPreparation, onSelect: () => void retryPreparation() } });
    }
    if (content.mediaPurgedAt) notes.push({ id: "purged", tone: "check", testid: "files-purged", title: purged.title, text: purged.text, action: { label: regenerating ? "Menjadwalkan…" : "Buat ulang", disabled: regenerating, testid: "regenerate-content", onSelect: () => void regenerateFiles() } });
    if (currentOutput && latestDownload && downloadChanged) {
      notes.push({ id: "changed", tone: "check", testid: "download-changed", title: "Versi yang di-download sudah berbeda", text: `${downloadLabel(latestDownload)}. ${freshnessMessage(latestDownload.freshness)} File yang sudah di-download atau diposting tidak ikut berubah.`, action: { label: "Lihat riwayat", onSelect: overDesign(() => (downloadsOpen = true)) } });
    }
    if (content.archivedAt) notes.push({ id: "archived", tone: "info", testid: "content-archived", short: "Di Arsip", title: "Konten ini di Arsip", text: content.archivedBy === "system" ? "Dipindahkan otomatis setelah tayang." : undefined, action: { label: "Keluarkan dari Arsip", disabled: unarchiving, onSelect: () => void unarchive() } });
    return notes;
  });
  $effect.pre(() => {
    editorChrome.set({
      title: contentTitle,
      subtitle: currentOutput ? String(outputLabels.get(currentOutput.id) || currentOutput.name || "") : "",
      backHref: "/content",
      onCaption: openCaption,
      captionPanel: currentOutput ? captionPanel : null,
      // For Salin caption beside the panel's switch: the caption's first line, in every task.
      caption: currentOutput ? {
        text: (currentCaption?.renderedContent || "").split("\n").find((line: string) => line.trim())?.trim() || "",
        copied: copyFeedback,
        pending: pendingFirstCaption,
        onCopy: () => void copyCaption(),
      } : null,
      badge: currentOutput && (currentPublications.length || currentDownloads.length) ? postedBadge : null,
      // What is left before Publikasikan: the header's chip, each line with the task that fixes it.
      checks: currentOutput && !isAutoProcessing && publishIssues.length ? {
        blocking: publishBlocking.length > 0,
        items: publishIssues.map((issue) => ({ message: issue.message, action: ISSUE_ACTIONS[issue.task], onOpen: () => openIssue(issue) })),
      } : null,
      notes: contentNotes,
      items: contentMenuItems,
    });
  });
  /** The full-page editor draws its own header; the page's header, tabs and caption card step aside. */
  let fullEditor = $derived(!!currentOutput);
</script>

<svelte:head>
  <title>{contentTitle || "Konten"} · Ngomten</title>
</svelte:head>

<svelte:window onkeydown={onWindowKeydown} />

{#snippet templateChoice(template: any)}
  <button type="button" class="box-pick box-flush flex flex-col" aria-pressed={newOutputTemplate === template.id} aria-label={`Template ${template.name}`} onclick={() => (newOutputTemplate = template.id)}>
    <span class="pointer-events-none block w-full overflow-hidden bg-muted" aria-hidden="true" inert><TemplatePreview {template} baseWidth={170} sample={newOutputSample} /></span>
    <span class="p-3 text-xs font-semibold">{template.name}{#if frequentIds.includes(template.id)}<span class="text-muted-foreground block text-[11px] font-normal">Sering dipakai</span>{/if}</span>
  </button>
{/snippet}

<!-- One status, as in Konten: where it is live or scheduled, else who downloaded it. -->
{#snippet postedBadge()}
  {#if currentPublications.length}
    <PublicationBadge publications={currentPublications} onclick={() => (markOpen = true)} />
  {:else if latestDownload}
    <button type="button" class="inline-flex shrink-0 items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&>*]:hover:bg-muted"
      data-testid="downloaded-badge" data-freshness={latestDownload.freshness} onclick={() => (downloadsOpen = true)}
      title={[downloadLabel(latestDownload), freshnessMessage(latestDownload.freshness), latestDownload.note ? `Catatan: ${latestDownload.note}` : ""].filter(Boolean).join(" · ")}
      aria-label={`${downloadLabel(latestDownload)}${downloadChanged ? ", versinya sudah berbeda" : ""}. Lihat riwayat download`}>
      <StatusBadge tone={downloadChanged ? "warning" : "success"} label={downloadLabel(latestDownload)} class="tabular-nums" />
    </button>
  {/if}
{/snippet}

{#snippet captionPanel()}
  <CaptionPanel {content} {captions} metadata={data.metadata || []} captionTrigger={data.captionTrigger || ""} initial={data.captionPanel} {fullEditor} firstCaption={data.firstCaption} webSearch={data.webSearchRoute} canConfigureAi={Boolean($page.data.isAppAdmin)} bind:activeCaptionIndex onRefresh={() => invalidateAll()} onOpen={openCaption} />
{/snippet}

<div class="editor-page">
  {#if !fullEditor}
    <ContentHeader title={contentTitle} subtitle={isAutoProcessing ? "Menyiapkan konten…" : "Belum ada desain"} items={contentMenuItems}>
      {#snippet status()}{workflowStageLabel[workflow.stage]}{/snippet}
    </ContentHeader>
  {/if}

  <!-- Before there is a design the notices stand on the page; the editor keeps them in its header's chip. -->
  {#if !fullEditor}
    {#each contentNotes as note (note.id)}
      {#if note.id === "source"}
        <!-- Any link that gave nothing: say why, and offer the way on (upload the media, or try the link again). -->
        <SourceAskCard contentId={content.id} reason={failure.text} detail={failure.detail} context={content.context} />
      {:else}
        <Alert.Root variant={note.tone === "error" ? "destructive" : "default"} role={note.tone === "busy" ? "status" : undefined} data-testid={note.testid}>
          <Icon name={note.tone === "busy" ? "loader" : note.tone === "error" ? "x-circle" : note.tone === "info" ? "archive" : "alert-triangle"} class={note.tone === "busy" ? "animate-spin" : ""} />
          <Alert.Title>{note.title}</Alert.Title>
          <Alert.Description>
            {#if note.text}<p>{note.text}</p>{/if}
            {#if note.detail}<FailureDetail detail={note.detail} />{/if}
            {#if note.action}<Button variant="outline" size="sm" class="mt-2" data-testid={note.action.testid} onclick={note.action.onSelect} disabled={note.action.disabled}>{note.action.label}</Button>{/if}
          </Alert.Description>
        </Alert.Root>
      {/if}
    {/each}
  {/if}

  {#if currentOutput}
    {#if (currentOutput.type === "carousel" && !CarouselEditor) || (currentOutput.type === "video" && !CanvaEditor)}
      <div class="box-flush text-muted-foreground flex items-center justify-center gap-2 p-12 text-sm" role="status" aria-busy="true"><Icon name="loader" class="animate-spin" />Memuat editor…</div>
    {:else if currentOutput.type === "carousel" && CarouselEditor}
      {#key currentOutput.id}
        <CarouselEditor
          templateUsage={data.templateUsage || {}}
          bind:this={carouselEditor}
          bind:data
          output={currentOutput}
          articleSource={data.articleSource?.name || ""}
          {templates}
          layerTemplates={data.layerTemplates || []}
          {captions}
          userRole={$page.data.workspaceRole === "admin" ? "admin" : "editor"}
          renderState={currentRenderState}
          renderMessage={renderStatusMessage}
          pendingRender={!!pendingClientRender}
          {isRendering}
          onDownloadPendingRender={downloadPendingRender}
          onSaveOutputConfig={handleSaveOutputConfig}
          onSaveTemplateDefault={handleSaveTemplateDefault}
        >
          <svelte:fragment slot="action">
            <OutputPrimaryAction state={currentRenderState} renderLabel={currentRenderLabel} files={currentRenderFiles} formatLabel={currentFormatLabel} progress={renderStatusMessage} blocked={renderBlocked} blockedReason={renderBlockedReason} onRender={runRender} onPublish={overDesign(() => (publishOpen = true))} onShare={overDesign(() => shareDialog?.start())} onMarkPosted={overDesign(() => (markOpen = true))} {shareFirst} onDownload={afterDownload} onCancel={cancelRender} onPreview={currentResultFiles.length ? overDesign(() => (resultOpen = true)) : undefined} previewLabel="Lihat hasil" downloadHref={currentOutput ? `/api/outputs/${currentOutput.id}/download` : ""} primaryAction={data.primaryActionAfterRender || "download"} />
          </svelte:fragment>
        </CarouselEditor>
      {/key}
    {:else if currentOutput.type === "video" && CanvaEditor}
      {#key currentOutput.id}
        <CanvaEditor
          templateUsage={data.templateUsage || {}}
          bind:this={canvaEditor}
          {templates}
          layerTemplates={data.layerTemplates || []}
          {content}
          output={currentOutput}
          {assets}
          {captions}
          caption={currentCaption}
          sourceCredit={sourceCreditSuggestion(sourcePostFromMetadata((data.metadata || []) as any))}
          onSave={handleSaveOutputConfig}
          onSaveDefault={handleSaveTemplateDefault}
          onOpenOutput={selectOutput}
          userRole={$page.data.workspaceRole === "admin" ? "admin" : "editor"}
          onRender={handleRenderOutput}
          {isRendering}
          renderState={currentRenderState}
          renderMessage={renderStatusMessage}
          pendingRender={pendingClientRender ? { type: pendingClientRender.manifest.type } : null}
          onDownloadPendingRender={downloadPendingRender}
        >
          <svelte:fragment slot="action" let:render>
            <OutputPrimaryAction state={currentRenderState} renderLabel={currentRenderLabel} files={currentRenderFiles} coverFile={currentCoverFile} formatLabel={currentFormatLabel} progress={renderStatusMessage} blocked={renderBlocked} blockedReason={renderBlockedReason} onRender={render} onPublish={overDesign(() => (publishOpen = true))} onShare={overDesign(() => shareDialog?.start())} onMarkPosted={overDesign(() => (markOpen = true))} {shareFirst} onDownload={afterDownload} onCancel={cancelRender} onPreview={currentResultFiles.length ? overDesign(() => (resultOpen = true)) : undefined} previewLabel="Putar hasil" downloadHref={currentOutput ? `/api/outputs/${currentOutput.id}/download` : ""} primaryAction={data.primaryActionAfterRender || "download"} />
          </svelte:fragment>
        </CanvaEditor>
      {/key}
    {/if}
  {:else}
    <!-- No output yet: what to make next, and the caption (it can be written before the design). -->
    <div class="no-output">
      <EmptyState card class="no-output__empty" icon="templates" text={isAutoProcessing ? "Desain dibuat otomatis setelah sumber selesai diproses." : "Belum ada desain di konten ini."}>
        {#if !isAutoProcessing}<Button onclick={openCreateOutput}><Icon name="plus" />Tambah desain</Button>{/if}
      </EmptyState>
      <section id="content-caption" class="no-output__caption" aria-label="Caption">{@render captionPanel()}</section>
    </div>
  {/if}
</div>

<!-- Ganti nama: the content's own name (Konten, file names); locked until "Ikuti judul video". -->
<Dialog.Root bind:open={renameOpen}>
  <Dialog.Content class="sm:max-w-md" data-testid="rename-dialog">
    <Dialog.Header>
      <Dialog.Title>Ganti nama</Dialog.Title>
      <Dialog.Description>{content.titleLocked ? "Nama ini diberi manual dan tidak berubah saat judul video diubah." : "Saat ini nama mengikuti judul video. Nama yang Anda tulis tidak ikut berubah lagi."}</Dialog.Description>
    </Dialog.Header>
    <form class="grid gap-4" onsubmit={(event) => { event.preventDefault(); if (renameValue.trim()) void saveTitle(renameValue.trim()); }}>
      <div class="grid gap-2">
        <Label for="content-rename">Nama konten</Label>
        <Input id="content-rename" bind:value={renameValue} maxlength={512} placeholder={contentTitle} required />
      </div>
      <Dialog.Footer class="gap-2">
        {#if content.titleLocked}<Button type="button" variant="ghost" disabled={renaming} onclick={() => void saveTitle(null)}>Ikuti judul video</Button>{/if}
        <Button type="submit" disabled={renaming || !renameValue.trim() || renameValue.trim() === content.title}>{renaming ? "Menyimpan…" : "Simpan"}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>

{#if currentOutput && currentResultFiles.length}
  <RenderResultDialog bind:open={resultOpen} kind={currentOutput.type === "video" ? "video" : "images"} files={currentResultFiles} outdated={currentRenderState === "stale"} />
{/if}
<DownloadsDialog bind:open={downloadsOpen} contentId={content.id} downloads={allDownloads} outputNames={outputLabels} onChange={setDownloads} />

{#if currentOutput}
  <PublishDialog bind:open={publishOpen} outputId={currentOutput.id} caption={currentCaption?.renderedContent || ""} onShare={() => shareDialog?.start()} />
  <ShareRenderDialog bind:this={shareDialog} kind={currentShareKind} stem={shareStem(contentTitle, currentOutput.name, currentShareKind)} files={currentRenderAssets}
    cover={currentCoverAsset || null} caption={currentCaption?.renderedContent || ""} onMarkPosted={() => (markOpen = true)} onShared={(via) => void recordDownload(via === "share" ? "share" : "web")} />
  <MarkPostedDialog bind:open={markOpen} outputId={currentOutput.id} publications={currentPublications} caption={currentCaption?.renderedContent || ""} onChange={setPublications} />
{/if}

<!-- Ringkasan dan riwayat, and Sumber: dialogs from the "⋯" menu, over the design. -->
<Dialog.Root open={infoDialog === "overview"} onOpenChange={(open) => { if (!open) infoDialog = null; }}>
  <Dialog.Content class="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-xl" data-testid="summary-dialog">
    <Dialog.Header>
      <Dialog.Title>Ringkasan dan riwayat</Dialog.Title>
      <Dialog.Description class="line-clamp-2">{contentTitle}</Dialog.Description>
    </Dialog.Header>
    <Tabs.Root bind:value={overviewTab}>
      <Tabs.List class="w-full"><Tabs.Trigger value="summary">Ringkasan</Tabs.Trigger><Tabs.Trigger value="activity">Riwayat{auditLogs.length ? ` (${auditLogs.length})` : ""}</Tabs.Trigger></Tabs.List>
      <Tabs.Content value="summary" class="grid gap-5 pt-3">
        <ol class="flex flex-wrap items-center gap-1.5" aria-label={`Tahap: ${workflowStageLabel[workflow.stage]}`}>
          {#each stages as stage, index (stage)}
            {#if index > 0}<li class="bg-border h-px w-3" aria-hidden="true"></li>{/if}
            <li aria-current={index === stageIndex ? "step" : undefined}
              class={cn("inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium", index === stageIndex ? (stage === "rendered" ? "border-emerald-600/40 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400" : "border-foreground text-foreground") : index < stageIndex ? "text-foreground" : "text-muted-foreground border-dashed")}>
              <Icon name={index < stageIndex ? "check" : stage === "rendered" ? "flag" : "clock"} size={13} />{workflowStageLabel[stage]}
            </li>
          {/each}
        </ol>
        <section class="grid gap-1.5" aria-labelledby="overview-context">
          <h3 id="overview-context" class="text-sm font-medium">Konteks editorial</h3>
          <p class="text-muted-foreground text-sm whitespace-pre-wrap">{content.context || "Belum ada konteks editorial."}</p>
        </section>
        <section class="grid gap-2" aria-labelledby="overview-outputs">
          <h3 id="overview-outputs" class="text-sm font-medium">Desain <span class="text-muted-foreground font-normal tabular-nums">· {workflow.renderedCount} dari {workflow.outputCount} dirender</span></h3>
          {#if outputs.length === 0}
            <p class="text-muted-foreground text-sm">Belum ada desain.</p>
          {:else}
            <ul class="box-flush divide-y">
              {#each outputs as out (out.id)}
                {@const state = outputStates.get(out.id) || "idle"}
                <li>
                  <button type="button" class="hover:bg-muted flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-sm" onclick={() => { selectOutput(out.id); infoDialog = null; }}>
                    <span class="min-w-0 truncate">{outputLabels.get(out.id)}</span>
                    <StatusBadge tone={RENDER_TONE[state] || "neutral"} label={outputStatusLabel[state]} />
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
        </section>
        <div class="flex flex-wrap justify-end gap-2">
          {#if allDownloads.length}<Button variant="outline" data-testid="downloads-menu" onclick={() => { infoDialog = null; downloadsOpen = true; }}><Icon name="download" />Riwayat download ({allDownloads.length})</Button>{/if}
          <Button variant="outline" onclick={copyContentId}><Icon name="copy" />{idCopied ? "ID tersalin" : "Salin ID konten"}</Button>
        </div>
      </Tabs.Content>
      <Tabs.Content value="activity" class="pt-3">
        {#if auditLogs.length}
          <ol class="grid">
            {#each auditLogs as log (log.id)}
              {@const activity = activityOf(log.eventType)}
              {@const details = activityDetails(log.details)}
              {@const lines = changeLines(log.eventType, details)}
              {@const undone = undoneSet.has(log.id)}
              <li class="flex items-start gap-3 border-b py-2.5 last:border-b-0" data-testid="activity-entry" data-event={log.eventType}>
                <span class="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full"><Icon name={activity.icon} size={15} /></span>
                <div class="grid min-w-0 flex-1 gap-0.5">
                  <span class="flex flex-wrap items-center gap-2 text-sm font-medium">{activity.label}{#if undone}<StatusBadge tone="neutral" label="Diurungkan" />{/if}</span>
                  {#each lines as line (line)}<span class="text-muted-foreground text-xs break-words">{line}</span>{/each}
                  <span class="text-muted-foreground text-xs"><time datetime={new Date(log.createdAt).toISOString()}>{new Date(log.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</time> · {actorLabel(log, data.activity?.actorNames || {})}</span>
                </div>
                {#if isUndoable(log.eventType) && !undone && (lines.length || !log.eventType.endsWith("fields_changed"))}
                  <Button variant="ghost" size="sm" class="shrink-0" data-testid="undo-activity" disabled={undoing === log.id} onclick={() => void undoActivity(log)}><Icon name="undo" size={14} />Urungkan</Button>
                {/if}
              </li>
            {/each}
          </ol>
        {/if}
      </Tabs.Content>
    </Tabs.Root>
  </Dialog.Content>
</Dialog.Root>

<!-- Duplikat: the same size, or the design's other frame. -->
<Dialog.Root bind:open={duplicateOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Duplikat desain</Dialog.Title>
      <Dialog.Description>Teks, gambar, dan halamannya ikut. Desain yang sekarang tidak berubah.</Dialog.Description>
    </Dialog.Header>
    <div class="grid gap-2">
      <Button variant="outline" class="h-auto min-h-14 justify-start gap-3 py-2.5 text-start whitespace-normal" data-testid="duplicate-same" onclick={() => void duplicateCurrentOutput()}><Icon name="copy" size={18} /><span class="grid gap-0.5">Ukuran yang sama<span class="text-muted-foreground text-xs font-normal">Untuk membuat versi lain dari desain ini</span></span></Button>
      {#if currentOtherRatio}<Button variant="outline" class="h-auto min-h-14 justify-start gap-3 py-2.5 text-start whitespace-normal" data-testid="duplicate-output-ratio" onclick={() => void duplicateCurrentOutput(currentOtherRatio!)}><Icon name="copy" size={18} /><span class="grid gap-0.5">Sebagai {currentOtherRatio}<span class="text-muted-foreground text-xs font-normal">Elemennya ditata ulang untuk ukuran itu; periksa posisinya, lalu render</span></span></Button>{/if}
    </div>
  </Dialog.Content>
</Dialog.Root>

<!-- A link that gave no media, while there already is a design: the same card, over it. -->
{#if fullEditor}
  <Dialog.Root bind:open={askOpen}>
    <Dialog.Content class="max-h-[90dvh] overflow-y-auto p-0 sm:max-w-xl">
      <Dialog.Title class="sr-only">Apa isi kontennya?</Dialog.Title>
      <SourceAskCard contentId={content.id} reason={failure.text} detail={failure.detail} context={content.context} />
    </Dialog.Content>
  </Dialog.Root>
{/if}

<Dialog.Root open={infoDialog === "source"} onOpenChange={(open) => { if (!open) infoDialog = null; }}>
  <Dialog.Content class="max-h-[90dvh] gap-5 overflow-y-auto sm:max-w-2xl">
    <Dialog.Header>
      <Dialog.Title>Sumber</Dialog.Title>
      <Dialog.Description>Asal konten ini dan media yang tersimpan.</Dialog.Description>
    </Dialog.Header>
    {#if data.brief || data.articleSource}
      <ContentBriefCard brief={data.brief} contentId={content.id} articleUrl={data.articleSource?.url || ""} onQueued={() => void refreshContentState()} />
    {/if}
    <dl class="grid gap-2 sm:grid-cols-2">
      <div class="bg-muted/60 grid gap-0.5 rounded-lg px-3 py-2.5"><dt class="text-muted-foreground text-xs">Platform</dt><dd class="text-sm font-medium">{sourceLabel[content.sourceType] || content.sourceType}</dd></div>
      <div class="bg-muted/60 grid gap-0.5 rounded-lg px-3 py-2.5"><dt class="text-muted-foreground text-xs">ID postingan</dt><dd class="text-sm font-medium tabular-nums">{content.sourceExternalId || "—"}</dd></div>
      {#if content.sourceUrl}
        <div class="bg-muted/60 grid min-w-0 gap-0.5 rounded-lg px-3 py-2.5 sm:col-span-2">
          <dt class="text-muted-foreground text-xs">Link</dt>
          <dd class="min-w-0"><a href={content.sourceUrl} target="_blank" rel="noreferrer" class="inline-flex max-w-full items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"><span class="truncate">{content.sourceUrl}</span><Icon name="external-link" size={13} class="shrink-0" /></a></dd>
        </div>
      {/if}
    </dl>
    {#if content.sourceText}
      <section class="grid gap-1.5" aria-labelledby="source-text">
        <h3 id="source-text" class="text-sm font-medium">Teks dari sumber</h3>
        <p class="box-note max-h-60 overflow-y-auto whitespace-pre-wrap">{content.sourceText}</p>
      </section>
    {/if}
    <section class="grid gap-2" aria-labelledby="source-media">
      <h3 id="source-media" class="text-sm font-medium">Media <span class="text-muted-foreground font-normal tabular-nums">· {assets.length}</span></h3>
      {#if assets.length === 0}
        <p class="text-muted-foreground text-sm">Belum ada media yang di-download.</p>
      {:else}
        <ul class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {#each assets as asset (asset.id)}
            <li class="box-flush min-w-0">
              <div class="bg-muted text-muted-foreground grid aspect-video place-items-center overflow-hidden">
                {#if asset.type === "image"}<img src="/api/storage/{asset.storageKey}" alt={asset.originalFilename || "Media"} loading="lazy" class="size-full object-cover" />{:else}<Icon name={asset.type === "audio" ? "music" : "film"} size={24} />{/if}
              </div>
              <div class="grid gap-0.5 p-3">
                <strong class="truncate text-xs font-medium" title={asset.originalFilename || asset.id}>{asset.originalFilename || asset.id}</strong>
                <span class="text-muted-foreground text-xs">{asset.role === "render" ? "Hasil render" : asset.role === "cover" ? "Cover" : asset.role === "frame" ? "Frame video" : asset.role === "music" ? "Musik" : "Sumber"} · {asset.width && asset.height ? `${asset.width}×${asset.height}` : asset.type === "audio" ? "audio" : asset.type}</span>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={showOutputSheet}>
  <Dialog.Content class="max-h-[85vh] overflow-y-auto sm:max-w-lg">
    <Dialog.Header><Dialog.Title>Pilih desain</Dialog.Title></Dialog.Header>
    <div class="grid gap-2">
      {#each outputs as out (out.id)}
        {@const state = outputStates.get(out.id) || "idle"}
        <button type="button" class="box-pick output-choice" aria-pressed={selectedOutputId === out.id} onclick={() => selectOutput(out.id)}>
          <Icon name={out.type === "carousel" ? "assets" : "film"} size={18} />
          <span class="output-pill__text min-w-0 flex-1"><strong>{outputLabels.get(out.id)}</strong><small>{outputMetas.get(out.id)} · {outputStatusLabel[state]}</small></span>
          <span class="output-dot" data-state={state} aria-hidden="true"></span>
        </button>
      {/each}
    </div>
    <Dialog.Footer><Button variant="outline" class="w-full" onclick={openCreateOutput}><Icon name="plus" />Tambah desain</Button></Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Create output -->
<Dialog.Root bind:open={showCreateOutputModal}>
  <Dialog.Content class="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
    <form class="grid gap-4" onsubmit={(event) => { event.preventDefault(); void handleCreateOutput(); }}>
      <Dialog.Header><Dialog.Title>Tambah desain</Dialog.Title></Dialog.Header>
      <div class="grid gap-2">
        <span class="text-sm font-medium" id="new-output-type">Jenis</span>
        <div class="grid grid-cols-3 gap-2" role="group" aria-labelledby="new-output-type">
          {#each [{ id: "video", label: "Reels", icon: "film" }, { id: "carousel", label: "Carousel", icon: "assets" }, { id: "single", label: "Gambar tunggal", icon: "image" }] as kind (kind.id)}
            <button type="button" class="box-pick flex flex-col items-center justify-center gap-1.5 text-center! text-xs font-medium sm:flex-row sm:text-sm" aria-pressed={newOutputType === kind.id} onclick={() => (newOutputType = kind.id as typeof newOutputType)}><Icon name={kind.icon} size={16} />{kind.label}</button>
          {/each}
        </div>
      </div>
      <div class="grid gap-2">
        <span class="text-sm font-medium" id="new-output-template">Template</span>
        {#if availableTemplates.length > 0 || availableLayerChoices.length > 0}
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-3" role="group" aria-labelledby="new-output-template">
            {#each availableTemplates.filter((template) => frequentIds.includes(template.id)) as template (template.id)}{@render templateChoice(template)}{/each}
            {#each availableLayerChoices as choice (choice.id)}
              <button type="button" class="box-pick box-flush flex flex-col" aria-pressed={newOutputTemplate === choice.id} aria-label={`Template ${choice.name}`} onclick={() => (newOutputTemplate = choice.id)}>
                <span class="pointer-events-none block w-full overflow-hidden bg-muted" aria-hidden="true" inert><LayerTemplatePreview doc={choice.doc} baseWidth={170} /></span>
                <span class="p-3 text-xs font-semibold">{choice.name}<span class="text-muted-foreground block text-[11px] font-normal">Template buatan</span></span>
              </button>
            {/each}
            {#each availableTemplates.filter((template) => !frequentIds.includes(template.id)) as template (template.id)}{@render templateChoice(template)}{/each}
          </div>
          <p class="text-muted-foreground text-xs">Pratinjau memakai judul dan gambar konten ini.</p>
        {:else}
          <p class="text-muted-foreground text-sm">Belum ada template untuk jenis ini di workspace. Admin bisa menambahkannya di halaman Template.</p>
        {/if}
      </div>
      <div class="grid gap-2">
        <Label for="new-output-name">Nama (opsional)</Label>
        <Input id="new-output-name" bind:value={newOutputName} placeholder={NEW_OUTPUT_NAMES[newOutputType]} />
      </div>
      {#if createOutputError}<p class="text-destructive text-xs" role="alert">{createOutputError}</p>{/if}
      <Dialog.Footer>
        <Button type="button" variant="outline" onclick={() => (showCreateOutputModal = false)}>Batal</Button>
        <Button type="submit" disabled={isCreatingOutput || availableTemplates.length === 0}>{isCreatingOutput ? "Membuat…" : "Buat desain"}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>

<style>
  /* One content: the editor (StudioShell draws its own header) or, before any output, ContentHeader,
     the empty state and the caption. Dialogs (Ringkasan, Sumber, Riwayat) use Tailwind utilities. */
  .editor-page { display: flex; min-width: 0; flex-direction: column; gap: .875rem; color: var(--foreground); }
  .editor-page :global(:where(a, button, input, textarea, select):focus-visible) { outline: 2px solid var(--ring); outline-offset: 2px; }
  .editor-page :global(input), .editor-page :global(textarea), .editor-page :global(select) { caret-color: var(--foreground); }
  .editor-page :global(::selection) { background: color-mix(in oklab, var(--primary) 18%, transparent); color: var(--foreground); }
  .editor-page :global(button:disabled) { cursor: not-allowed; }

  /* No output yet: the empty state beside the caption on wide screens, above it on phones. */
  .no-output { display: grid; min-width: 0; gap: 1rem; align-items: start; }
  @media (min-width: 1024px) { .no-output { grid-template-columns: minmax(0, 1fr) minmax(0, 36rem); } .no-output :global(.no-output__empty) { position: sticky; top: 1rem; } }
  .no-output__caption { min-width: 0; scroll-margin-top: 1rem; }

  /* Output list in "Pilih desain". */
  .output-choice { display: flex; width: 100%; min-height: 3rem; align-items: center; gap: .65rem; }
  .output-pill__text { display: grid; min-width: 0; line-height: 1.2; }
  .output-pill__text strong { overflow: hidden; font-size: .8125rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
  .output-pill__text small { overflow: hidden; color: var(--muted-foreground); font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; }
  .output-dot { width: .6rem; height: .6rem; flex-shrink: 0; border-radius: 999px; background: color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); }
  /* DESIGN.md status colours: success, warning, info, danger. */
  .output-dot[data-state="rendered"] { background: #10B981; }
  .output-dot[data-state="stale"] { background: #F59E0B; }
  .output-dot[data-state="rendering"] { background: #3B82F6; animation: dot-pulse 1.2s ease-in-out infinite; }
  .output-dot[data-state="failed"] { background: #EF4444; }
  @keyframes dot-pulse { 50% { opacity: .35; } }

  @media (prefers-reduced-motion: reduce) { .output-dot { animation: none !important; } }
</style>
