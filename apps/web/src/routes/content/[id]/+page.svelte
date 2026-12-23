<script lang="ts">
  import { outputBaseName as baseNameOf } from "$lib/output-name";

  import CaptionPanel from "$lib/components/caption/CaptionPanel.svelte";
  import { blockingIssues, publishReadiness, type ReadinessIssue } from "$lib/output-readiness";
  import { contentOriginFromMetadata, sourceCreditSuggestion, sourcePostFromMetadata } from "@ngomten/shared/src/source-post";
  import { IMAGE_DESIGNS, isReelsCoverTemplate, otherRatio, type LayerDoc, type OutputRatio } from "@ngomten/template-engine";
  import { templateDefaultTarget } from "$lib/template-default-target";
  import { afterNavigate, goto, invalidateAll, replaceState } from "$app/navigation";
  import { page, updated } from "$app/stores";
  import { toast } from "svelte-sonner";
  import { onDestroy, onMount, setContext, tick, untrack } from "svelte";
  import { EDITOR_CHROME_CONTEXT, type EditorChrome, type EditorChromeItem } from "$lib/editor-layout";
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
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { cn } from "$lib/utils.js";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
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
  /** Ringkasan, Sumber and Riwayat aktivitas open as dialogs over the editor (the Konten menu). */
  let infoDialog: "overview" | "source" | "activity" | null = $state(null);

  const NEW_OUTPUT_NAMES = { video: "Instagram Reel", carousel: "Instagram Carousel", single: "Gambar Tunggal" } as const;
  let existingSourceNotice = $state(false);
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
    existingSourceNotice = new URLSearchParams(window.location.search).get("existing") === "1";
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
      renderStatusMessage = error?.message || "Gagal menjadwalkan ulang. Coba sekali lagi.";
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
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Output gagal dibuat. Coba lagi.");
      const { output } = await res.json();
      showCreateOutputModal = false;
      newOutputName = "";
      await invalidateAll();
      selectedOutputId = output.id;
      infoDialog = null;
    } catch (error) {
      createOutputError = error instanceof Error ? error.message : "Output gagal dibuat. Coba lagi.";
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
    // Photo: every queued save first; a page that could not be saved is never rendered as it was before.
    if (currentOutput.type === "carousel" && carouselEditor && !(await carouselEditor.pendingSave())) {
      toast.error("Perubahan terakhir belum tersimpan, jadi render belum dimulai. Periksa koneksi, ubah lagi halaman itu, lalu render.");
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
      renderStatusMessage = "Ngomten baru saja diperbarui. Muat ulang halaman ini, lalu render lagi.";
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
    renderStatusMessage = "File tersimpan di perangkat.";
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
  // Unduhan (0044): the server records downloads through /api/outputs/<id>/download; files fetched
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
  /** After a download from the toolbar: record what the server cannot see, then show "Diunduh". */
  function afterDownload(via: "link" | "files") {
    offerMark();
    if (via === "files") void recordDownload("web");
    else { clearTimeout(downloadRefresh); downloadRefresh = setTimeout(() => void refreshContentState(), 1500); }
  }

  /** Salin caption (the button beside the panel's Desain | Caption switch, the Konten menu). `announce`: from a menu that closes, so a toast confirms. */
  async function copyCaption(announce = false) {
    if (!currentCaption) return;
    if (await copyText(currentCaption.renderedContent)) {
      copyFeedback = true;
      setTimeout(() => (copyFeedback = false), 2500);
      if (announce) toast.success("Caption tersalin");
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
  /** Daur ulang: a new draft from this content (designs, media, identity), then its editor. */
  async function recycleContent() {
    try {
      const response = await fetch(`/api/content/${content.id}/recycle`, { method: "POST" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Konten belum bisa didaur ulang. Coba lagi.");
      toast.success("Draft daur ulang dibuat. Buat caption baru di Caption.");
      await goto(`/content/${result.contentId}${result.outputId ? `?output=${result.outputId}` : ""}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Konten belum bisa didaur ulang. Coba lagi.");
    }
  }

  /** Duplikat output: the same design, texts and pages as a second output; `ratio` puts it in the design's other frame. */
  async function duplicateCurrentOutput(ratio?: OutputRatio) {
    if (!currentOutput) return;
    try {
      // The copy is made from what is stored: pending edits go first.
      if (currentOutput.type === "carousel") await carouselEditor?.pendingSave();
      const response = await fetch(`/api/outputs/${currentOutput.id}/duplicate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ratio ? { ratio } : {}) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || result.message || "Output belum bisa diduplikat. Coba lagi.");
      await invalidateAll();
      selectedOutputId = result.output.id;
      toast.success(`"${result.output.name}" dibuat`, { description: ratio ? `Salinan ${ratio}. Periksa posisinya, lalu render.` : "Salinan belum dirender. Ubah sesuka Anda; output asli tidak ikut berubah." });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Output belum bisa diduplikat. Coba lagi.");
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
      toast.success("Konten dibuat ulang", { description: "Media diunduh lagi dari link-nya, lalu dirender ulang. Butuh beberapa menit; halaman ini bisa ditutup.", duration: 10_000 });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      regenerating = false;
    }
  }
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

  // Tandai final: headline, category, source and caption are final (pipelineStage "curated").
  async function setCurated(curated: boolean) {
    try {
      const response = await fetch(`/api/content/${content.id}/curate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ curated }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Belum tersimpan. Coba lagi.");
      data = { ...data, content: { ...data.content, curatedAt: result.curatedAt, curatedBy: result.curatedBy } };
      toast.success(curated ? "Ditandai final." : "Tanda final dihapus.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Belum tersimpan. Coba lagi.");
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
  /** "Sering dipakai" in this workspace: first in Tambah output (the server already ordered them). */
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
  /**
   * The Konten menu: the editor's header and, before there is an output, the page's own header.
   * Three groups, so what only opens something (Buka) is apart from what acts on the output
   * (Render ulang starts a render) and on the content as a whole.
   */
  let contentMenuItems = $derived<EditorChromeItem[]>([
        { group: "Buka", label: "Caption", icon: "captions", onSelect: openCaption },
        { group: "Buka", label: "Sumber", icon: "sources", onSelect: () => (infoDialog = "source") },
        { group: "Buka", label: "Ringkasan konten", icon: "info", onSelect: () => (infoDialog = "overview") },
        { group: "Buka", label: "Riwayat aktivitas", icon: "clock", onSelect: () => (infoDialog = "activity") },
        ...(allDownloads.length ? [{ group: "Buka", label: `Unduhan (${allDownloads.length})`, icon: "download", testid: "downloads-menu", onSelect: () => { downloadsOpen = true; } }] : []),
        ...(outputs.length > 1 ? [{ group: "Output", label: `Ganti output (${outputs.length})`, icon: "assets", onSelect: () => (showOutputSheet = true) }] : []),
        ...(currentOutput ? [{ group: "Output", label: "Render ulang", icon: "refresh", onSelect: () => void runRender() }] : []),
        // Publish the rendered output in a dialog (the composer opens with it and the caption filled in).
        ...(currentRenderFiles.length && currentOutput ? [{ group: "Output", label: "Publikasikan", icon: "send", testid: "publish-menu", onSelect: () => { publishOpen = true; } }] : []),
        // The whole render in one file (a ZIP for slides); the server records the download.
        ...(currentRenderFiles.length && currentOutput ? [{ group: "Output", label: "Unduh hasil render", icon: "download", onSelect: () => { window.location.href = `/api/outputs/${currentOutput!.id}/download`; afterDownload("link"); } }] : []),
        ...(currentRenderFiles.length && currentOutput ? [
          { group: "Output", label: "Simpan / bagikan", icon: "share", onSelect: () => shareDialog?.start() },
          { group: "Output", label: "Tandai sudah diposting", icon: "check-circle", onSelect: () => { markOpen = true; } },
        ] : []),
        { group: "Output", label: "Tambah output", icon: "plus", onSelect: openCreateOutput },
        ...(currentOutput ? [{ group: "Output", label: "Duplikat output", icon: "copy", testid: "duplicate-output", onSelect: () => void duplicateCurrentOutput() }] : []),
        ...(currentOutput && currentOtherRatio ? [{ group: "Output", label: `Duplikat sebagai ${currentOtherRatio}`, icon: "copy", testid: "duplicate-output-ratio", onSelect: () => void duplicateCurrentOutput(currentOtherRatio!) }] : []),
        ...(currentCaption ? [{ group: "Konten", label: "Salin caption", icon: "copy", onSelect: () => void copyCaption(true) }] : []),
        { group: "Konten", label: "Ganti nama", icon: "pen", testid: "rename", onSelect: openRename },
        content.curatedAt
          ? { group: "Konten", label: "Batalkan tanda final", icon: "x-circle", testid: "uncurate", onSelect: () => void setCurated(false) }
          : { group: "Konten", label: "Tandai final", icon: "check-circle", testid: "curate", onSelect: () => void setCurated(true) },
        { group: "Konten", label: "Daur ulang jadi draft baru", icon: "recycle", onSelect: () => void recycleContent() },
  ]);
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
  <button type="button" class={["grid content-start gap-1.5 rounded-xl border bg-card p-1.5 text-left", newOutputTemplate === template.id ? "border-foreground ring-1 ring-foreground" : "border-border hover:border-foreground/40"]} aria-pressed={newOutputTemplate === template.id} aria-label={`Template ${template.name}`} onclick={() => (newOutputTemplate = template.id)}>
    <span class="pointer-events-none block overflow-hidden rounded-lg bg-muted" aria-hidden="true" inert><TemplatePreview {template} baseWidth={170} sample={newOutputSample} /></span>
    <span class="px-1 pb-0.5 text-xs font-semibold">{template.name}{#if frequentIds.includes(template.id)}<span class="text-muted-foreground block text-[11px] font-normal">Sering dipakai</span>{/if}</span>
  </button>
{/snippet}

{#snippet postedBadge()}
  <span class="inline-flex flex-wrap items-center gap-1">
    <PublicationBadge publications={currentPublications} onclick={() => (markOpen = true)} />
    {#if latestDownload}
      <!-- "Diunduh 7 Nov 14.20 oleh @bagas"; amber when the design or render changed since. -->
      <button type="button" class="inline-flex shrink-0 items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&>*]:hover:bg-muted"
        data-testid="downloaded-badge" data-freshness={latestDownload.freshness} onclick={() => (downloadsOpen = true)}
        title={[downloadLabel(latestDownload), freshnessMessage(latestDownload.freshness), latestDownload.note ? `Catatan: ${latestDownload.note}` : ""].filter(Boolean).join(" · ")}
        aria-label={`${downloadLabel(latestDownload)}${downloadChanged ? ", versinya sudah berbeda" : ""}. Lihat unduhan`}>
        <StatusBadge tone={downloadChanged ? "warning" : "success"} label={downloadLabel(latestDownload)} class="tabular-nums" />
      </button>
    {/if}
  </span>
{/snippet}

{#snippet captionPanel()}
  <CaptionPanel {content} {captions} metadata={data.metadata || []} captionTrigger={data.captionTrigger || ""} initial={data.captionPanel} {fullEditor} firstCaption={data.firstCaption} webSearch={data.webSearchRoute} canConfigureAi={Boolean($page.data.isAppAdmin)} bind:activeCaptionIndex onRefresh={() => invalidateAll()} onOpen={openCaption} />
{/snippet}

<div class="editor-page">
  {#if !fullEditor}
    <ContentHeader title={contentTitle} subtitle={isAutoProcessing ? "Menyiapkan konten…" : "Belum ada output"} items={contentMenuItems}>
      {#snippet status()}{workflowStageLabel[workflow.stage]}{/snippet}
    </ContentHeader>
  {/if}

  <!-- Notices: only real states -->
  {#if existingSourceNotice}
    <Alert.Root>
      <Icon name="info" />
      <Alert.Title>Sumber ini sudah punya konten</Alert.Title>
      <Alert.Description>Konten yang ada dibuka tanpa membuat duplikat.</Alert.Description>
      <Alert.Action><Button variant="ghost" size="icon-sm" onclick={() => (existingSourceNotice = false)} aria-label="Tutup pemberitahuan"><Icon name="close" /></Button></Alert.Action>
    </Alert.Root>
  {/if}

  {#if isAutoProcessing}
    <Alert.Root role="status" aria-live="polite">
      <Icon name="loader" class="animate-spin" />
      <Alert.Title>Menyiapkan konten…</Alert.Title>
      <Alert.Description>Sumber sedang diproses dan caption AI sedang dibuat. Studio muncul otomatis begitu media siap.</Alert.Description>
    </Alert.Root>
  {:else if content.contentStatus === "ingest_failed" && content.sourceUrl}
    <!-- Any link that gave nothing: say why, and offer the way on (upload the media, or try the link again). -->
    <SourceAskCard contentId={content.id} reason={failure.text} detail={failure.detail} context={content.context} />
  {:else if ["ingest_failed", "processing_failed"].includes(content.contentStatus)}
    <Alert.Root variant="destructive">
      <Icon name="x-circle" />
      <Alert.Title>{content.contentStatus === "ingest_failed" ? "Sumber belum berhasil diimpor" : "Konten belum berhasil diproses"}</Alert.Title>
      <Alert.Description>
        <p>{failure.text}</p>
        <FailureDetail detail={failure.detail} />
        <Button variant="outline" size="sm" class="mt-2" onclick={retryPreparation} disabled={isRetryingPreparation}>{isRetryingPreparation ? "Menjadwalkan…" : "Coba lagi"}</Button>
      </Alert.Description>
    </Alert.Root>
  {:else if content.contentStatus === "caption_failed"}
    {@const needsContext = ["youtube", "tiktok", "facebook"].includes(content.sourceType) && !content.sourceText && !content.context}
    <Alert.Root variant="destructive">
      <Icon name="x-circle" />
      <Alert.Title>Caption AI belum berhasil dibuat</Alert.Title>
      <Alert.Description>
        <p>{needsContext ? "Deskripsi video tidak tersedia. Tambahkan konteks di Caption untuk membuat caption." : "Studio tetap bisa dipakai. Coba lagi untuk mengisi judul dan hak cipta dari AI."}</p>
        {#if needsContext}
          <Button variant="outline" size="sm" class="mt-2" onclick={openCaption}>Tambah konteks</Button>
        {:else}
          <Button variant="outline" size="sm" class="mt-2" onclick={retryPreparation} disabled={isRetryingPreparation}>{isRetryingPreparation ? "Menjadwalkan…" : "Buat caption lagi"}</Button>
        {/if}
      </Alert.Description>
    </Alert.Root>
  {/if}

  {#if content.archivedAt}
    <div class="bg-muted/40 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-sm" data-testid="content-archived">
      <Icon name="archive" size={16} class="text-muted-foreground shrink-0" />
      <p class="text-muted-foreground min-w-0 flex-1">Konten ini di Arsip{content.archivedBy === "system" ? ", dipindahkan otomatis setelah tayang" : ""}.</p>
      <Button variant="outline" size="sm" onclick={unarchive} disabled={unarchiving}><Icon name="unarchive" size={15} />Keluarkan dari Arsip</Button>
    </div>
  {/if}

  {#if content.mediaPurgedAt}
    <!-- Hapus file: the files are gone, the content is not; Buat ulang fetches from the link and renders again. -->
    {@const purge = (content.mediaPurge || {}) as { lost?: string[]; scope?: string; auto?: boolean }}
    {@const lostCount = Array.isArray(purge.lost) ? purge.lost.length : 0}
    <Alert.Root data-testid="files-purged">
      <Icon name="alert-triangle" />
      <Alert.Title>{purge.scope === "videos" ? "Hasil render dan video sumber sudah dihapus" : "File konten ini sudah dihapus"}</Alert.Title>
      <Alert.Description>
        <p>Dihapus {purge.auto ? "otomatis setelah tayang, " : ""}{formatPurgeDay(content.mediaPurgedAt)}. Caption, desain, dan halaman masih ada. {content.sourceUrl ? "Buat ulang mengunduh lagi media dari link-nya, lalu merender ulang desain yang tadinya sudah dirender." : "Konten ini tidak punya link sumber."}{lostCount ? ` ${lostCount} file unggahan tidak bisa dibuat ulang; unggah lagi di editor.` : ""}</p>
        <Button variant="outline" size="sm" class="mt-2" data-testid="regenerate-content" onclick={regenerateFiles} disabled={regenerating}><Icon name={regenerating ? "loader" : "refresh"} class={regenerating ? "animate-spin" : ""} />{regenerating ? "Menjadwalkan…" : "Buat ulang"}</Button>
      </Alert.Description>
    </Alert.Root>
  {/if}

  {#if currentOutput && latestDownload && downloadChanged}
    <!-- The file someone downloaded (and may have posted) is no longer what this output renders. -->
    <Alert.Root data-testid="download-changed">
      <Icon name="alert-triangle" />
      <Alert.Title>Versi yang diunduh sudah berbeda</Alert.Title>
      <Alert.Description>
        <p>{downloadLabel(latestDownload)}. {freshnessMessage(latestDownload.freshness)} File yang sudah diunduh atau diposting tidak ikut berubah.</p>
        <Button variant="outline" size="sm" class="mt-2" onclick={() => (downloadsOpen = true)}>Lihat unduhan</Button>
      </Alert.Description>
    </Alert.Root>
  {/if}

  {#if currentOutput}
    {#if (currentOutput.type === "carousel" && !CarouselEditor) || (currentOutput.type === "video" && !CanvaEditor)}
      <Empty.Root class="border" aria-busy="true">
        <Empty.Header><Empty.Media variant="icon"><Icon name="loader" class="animate-spin" /></Empty.Media><Empty.Title>Memuat editor…</Empty.Title></Empty.Header>
      </Empty.Root>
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
            <OutputPrimaryAction state={currentRenderState} renderLabel={currentRenderLabel} files={currentRenderFiles} formatLabel={currentFormatLabel} progress={renderStatusMessage} blocked={renderBlocked} blockedReason={renderBlockedReason} onRender={runRender} onPublish={() => (publishOpen = true)} onShare={() => shareDialog?.start()} {shareFirst} onDownload={afterDownload} onCancel={cancelRender} onPreview={currentResultFiles.length ? () => (resultOpen = true) : undefined} previewLabel="Lihat hasil" downloadHref={currentOutput ? `/api/outputs/${currentOutput.id}/download` : ""} primaryAction={data.primaryActionAfterRender || "download"} />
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
          userRole={$page.data.workspaceRole === "admin" ? "admin" : "editor"}
          onRender={handleRenderOutput}
          {isRendering}
          renderState={currentRenderState}
          renderMessage={renderStatusMessage}
          pendingRender={pendingClientRender ? { type: pendingClientRender.manifest.type } : null}
          onDownloadPendingRender={downloadPendingRender}
        >
          <svelte:fragment slot="action" let:render>
            <OutputPrimaryAction state={currentRenderState} renderLabel={currentRenderLabel} files={currentRenderFiles} coverFile={currentCoverFile} formatLabel={currentFormatLabel} progress={renderStatusMessage} blocked={renderBlocked} blockedReason={renderBlockedReason} onRender={render} onPublish={() => (publishOpen = true)} onShare={() => shareDialog?.start()} {shareFirst} onDownload={afterDownload} onCancel={cancelRender} onPreview={currentResultFiles.length ? () => (resultOpen = true) : undefined} previewLabel="Putar hasil" downloadHref={currentOutput ? `/api/outputs/${currentOutput.id}/download` : ""} primaryAction={data.primaryActionAfterRender || "download"} />
          </svelte:fragment>
        </CanvaEditor>
      {/key}
    {/if}
  {:else}
    <!-- No output yet: what to make next, and the caption (it can be written before the design). -->
    <div class="no-output">
      <Empty.Root class="no-output__empty border">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="templates" /></Empty.Media>
          <Empty.Title>Belum ada output</Empty.Title>
          <Empty.Description>{isAutoProcessing ? "Output dibuat otomatis setelah sumber selesai diproses." : "Buat reel, carousel, atau gambar tunggal untuk mulai mendesain."}</Empty.Description>
        </Empty.Header>
        {#if !isAutoProcessing}<Empty.Content><Button onclick={openCreateOutput}><Icon name="plus" />Tambah output</Button></Empty.Content>{/if}
      </Empty.Root>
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

<!-- Ringkasan konten, Sumber and Riwayat aktivitas: dialogs from the Konten menu, over the design. -->
<Dialog.Root open={infoDialog === "overview"} onOpenChange={(open) => { if (!open) infoDialog = null; }}>
  <Dialog.Content class="max-h-[90dvh] gap-5 overflow-y-auto sm:max-w-xl">
    <Dialog.Header>
      <Dialog.Title>Ringkasan konten</Dialog.Title>
      <Dialog.Description class="line-clamp-2">{contentTitle}</Dialog.Description>
    </Dialog.Header>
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
      <h3 id="overview-outputs" class="text-sm font-medium">Output <span class="text-muted-foreground font-normal tabular-nums">· {workflow.renderedCount} dari {workflow.outputCount} dirender</span></h3>
      {#if outputs.length === 0}
        <p class="text-muted-foreground text-sm">Belum ada output.</p>
      {:else}
        <ul class="grid gap-1.5">
          {#each outputs as out (out.id)}
            {@const state = outputStates.get(out.id) || "idle"}
            <li>
              <button type="button" class="hover:bg-muted flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border px-3 text-left text-sm" onclick={() => { selectOutput(out.id); infoDialog = null; }}>
                <span class="min-w-0 truncate">{outputLabels.get(out.id)}</span>
                <StatusBadge tone={RENDER_TONE[state] || "neutral"} label={outputStatusLabel[state]} />
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
    <Dialog.Footer>
      <Button variant="outline" onclick={copyContentId}><Icon name="copy" />{idCopied ? "ID tersalin" : "Salin ID konten"}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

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
        <p class="bg-muted/40 max-h-60 overflow-y-auto rounded-lg border px-3 py-2.5 text-sm whitespace-pre-wrap">{content.sourceText}</p>
      </section>
    {/if}
    <section class="grid gap-2" aria-labelledby="source-media">
      <h3 id="source-media" class="text-sm font-medium">Media <span class="text-muted-foreground font-normal tabular-nums">· {assets.length}</span></h3>
      {#if assets.length === 0}
        <p class="text-muted-foreground text-sm">Belum ada media yang diunduh.</p>
      {:else}
        <ul class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {#each assets as asset (asset.id)}
            <li class="min-w-0 overflow-hidden rounded-lg border">
              <div class="bg-muted text-muted-foreground grid aspect-video place-items-center overflow-hidden">
                {#if asset.type === "image"}<img src="/api/storage/{asset.storageKey}" alt={asset.originalFilename || "Media"} loading="lazy" class="size-full object-cover" />{:else}<Icon name={asset.type === "audio" ? "music" : "film"} size={24} />{/if}
              </div>
              <div class="grid gap-0.5 px-2.5 py-2">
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

<Dialog.Root open={infoDialog === "activity"} onOpenChange={(open) => { if (!open) infoDialog = null; }}>
  <Dialog.Content class="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>Riwayat aktivitas</Dialog.Title>
      <Dialog.Description>{auditLogs.length ? `${auditLogs.length} catatan, terbaru di atas.` : "Belum ada aktivitas yang dicatat."}</Dialog.Description>
    </Dialog.Header>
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
  </Dialog.Content>
</Dialog.Root>


<Dialog.Root bind:open={showOutputSheet}>
  <Dialog.Content class="max-h-[85vh] overflow-y-auto sm:max-w-lg">
    <Dialog.Header><Dialog.Title>Pilih output</Dialog.Title></Dialog.Header>
    <div class="grid gap-2">
      {#each outputs as out (out.id)}
        {@const state = outputStates.get(out.id) || "idle"}
        <button type="button" class="output-choice" aria-pressed={selectedOutputId === out.id} onclick={() => selectOutput(out.id)}>
          <Icon name={out.type === "carousel" ? "assets" : "film"} size={18} />
          <span class="output-pill__text min-w-0 flex-1"><strong>{outputLabels.get(out.id)}</strong><small>{outputMetas.get(out.id)} · {outputStatusLabel[state]}</small></span>
          <span class="output-dot" data-state={state} aria-hidden="true"></span>
        </button>
      {/each}
    </div>
    <Dialog.Footer><Button variant="outline" class="w-full" onclick={openCreateOutput}><Icon name="plus" />Tambah output</Button></Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<!-- Create output -->
<Dialog.Root bind:open={showCreateOutputModal}>
  <Dialog.Content class="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
    <form class="grid gap-4" onsubmit={(event) => { event.preventDefault(); void handleCreateOutput(); }}>
      <Dialog.Header><Dialog.Title>Tambah output</Dialog.Title></Dialog.Header>
      <div class="grid gap-2">
        <span class="text-sm font-medium" id="new-output-type">Jenis</span>
        <div class="grid grid-cols-3 gap-2" role="group" aria-labelledby="new-output-type">
          {#each [{ id: "video", label: "Reels / video", icon: "film" }, { id: "carousel", label: "Carousel", icon: "assets" }, { id: "single", label: "Gambar tunggal", icon: "image" }] as kind (kind.id)}
            <Button variant={newOutputType === kind.id ? "secondary" : "outline"} class={["h-auto min-h-11 flex-col gap-1 py-2 text-xs whitespace-normal sm:flex-row sm:text-sm", newOutputType === kind.id && "ring-foreground ring-1"]} aria-pressed={newOutputType === kind.id} onclick={() => (newOutputType = kind.id as typeof newOutputType)}><Icon name={kind.icon} />{kind.label}</Button>
          {/each}
        </div>
      </div>
      <div class="grid gap-2">
        <span class="text-sm font-medium" id="new-output-template">Template</span>
        {#if availableTemplates.length > 0 || availableLayerChoices.length > 0}
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-3" role="group" aria-labelledby="new-output-template">
            {#each availableTemplates.filter((template) => frequentIds.includes(template.id)) as template (template.id)}{@render templateChoice(template)}{/each}
            {#each availableLayerChoices as choice (choice.id)}
              <button type="button" class={["grid content-start gap-1.5 rounded-xl border bg-card p-1.5 text-left", newOutputTemplate === choice.id ? "border-foreground ring-1 ring-foreground" : "border-border hover:border-foreground/40"]} aria-pressed={newOutputTemplate === choice.id} aria-label={`Template ${choice.name}`} onclick={() => (newOutputTemplate = choice.id)}>
                <span class="pointer-events-none block overflow-hidden rounded-lg bg-muted" aria-hidden="true" inert><LayerTemplatePreview doc={choice.doc} baseWidth={170} /></span>
                <span class="px-1 pb-0.5 text-xs font-semibold">{choice.name}<span class="text-muted-foreground block text-[11px] font-normal">Template buatan</span></span>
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
        <Button type="submit" disabled={isCreatingOutput || availableTemplates.length === 0}>{isCreatingOutput ? "Membuat…" : "Buat output"}</Button>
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

  /* Output list in "Pilih output". */
  .output-choice { display: flex; width: 100%; min-height: 3rem; align-items: center; gap: .65rem; padding: .5rem .75rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--card); text-align: left; }
  .output-choice:hover { background: var(--muted); }
  .output-choice[aria-pressed="true"] { border-color: var(--foreground); box-shadow: inset 0 0 0 1px var(--foreground); }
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
