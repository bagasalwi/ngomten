<script lang="ts">

  import WorkIdentityFields from "$lib/components/WorkIdentityFields.svelte";
  import { workIdentityFromMetadata, type WorkIdentity } from "@mokusocial/shared/src/work-identity";
  import { IMAGE_DESIGNS, isReelsCoverTemplate, type LayerDoc } from "@mokusocial/template-engine";
  import { afterNavigate, goto, invalidateAll, replaceState } from "$app/navigation";
  import { page, updated } from "$app/stores";
  import { toast } from "svelte-sonner";
  import { onDestroy, onMount, setContext, tick, untrack } from "svelte";
  import { EDITOR_CHROME_CONTEXT, type EditorChrome } from "$lib/editor-layout";
  import { requestSource } from "$lib/source-suggestion";
  import { frequentTemplateIds } from "$lib/template-usage";
  import { writable } from "svelte/store";
  import type CanvaEditorType from "$lib/components/CanvaEditor.svelte";
  import type CarouselEditorType from "$lib/components/CarouselEditor.svelte";
  import OutputPrimaryAction from "$lib/components/OutputPrimaryAction.svelte";
  import PublishDialog from "$lib/components/publish/PublishDialog.svelte";
  import ShareRenderDialog from "$lib/components/publish/ShareRenderDialog.svelte";
  import MarkPostedDialog from "$lib/components/publish/MarkPostedDialog.svelte";
  import PublicationBadge from "$lib/components/publish/PublicationBadge.svelte";
  import { shareStem } from "$lib/share-render";
  import { INSTAGRAM_CAROUSELS_PAUSED } from "@mokusocial/shared/src/social-limits";
  import ContentBriefCard from "$lib/components/ContentBriefCard.svelte";
  import ContentHeader from "$lib/components/ContentHeader.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { cn } from "$lib/utils.js";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import Icon from "$lib/components/Icon.svelte";
  import TemplatePreview from "$lib/components/TemplatePreview.svelte";
  import LayerTemplatePreview from "$lib/components/builder/LayerTemplatePreview.svelte";
  import { isRenderedRole } from "$lib/asset-roles";
  const RENDER_TONE: Record<string, StatusTone> = { rendered: "success", stale: "warning", rendering: "info", idle: "info", failed: "danger" };
  import { getOutputRenderState, getWorkflowProgress, isContentProcessing, outputStatusLabel, workflowStageLabel, type WorkflowStage } from "$lib/workflow";
  import { renderClientCarousel, renderClientVideo } from "$lib/client-renderer";
  import type { ClientRenderManifest } from "@mokusocial/shared";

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


  function outputBaseName(output: any): string {
    const imageTemplate = IMAGE_DESIGNS.find((definition) => definition.id === output?.templateId);
    if (!imageTemplate || !/^(Gambar Tunggal|Carousel): /.test(output?.name || "")) return output?.name || "";
    const modeLabel = output?.config?.imageMode === "single" ? "Gambar Tunggal" : "Carousel";
    return `${modeLabel}: ${imageTemplate.name}`;
  }


  function outputMeta(output: any, slides: any[] = []): string {
    if (output.type === "video") return `Reel · ${output.config?.aspectRatio || "9:16"}`;
    const slideCount = slides.filter((slide: any) => slide.outputId === output.id).length;
    return output.config?.imageMode === "single" ? "Gambar · 4:5" : `Carousel · ${slideCount} halaman`;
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
  let newOutputTemplate = $state("tmpl_mokultur_white_reels");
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

  async function handleSaveTemplateDefault(templateId: string, config: any) {
    const response = await fetch(`/api/templates/${templateId}/default-config`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config }),
    });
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
  let serverRenderOutputId: string | null = null;
  let pendingClientRender: { manifest: ClientRenderManifest; artifacts: Blob[] } | null = $state(null);

  /** One entry point for every render button: saves pending edits first. */
  async function runRender() {
    if (!currentOutput || isRendering) return;
    if (currentOutput.type === "video" && canvaEditor) return canvaEditor.renderSavedOutput();
    if (currentOutput.type === "carousel") await carouselEditor?.pendingSave();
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
      renderStatusMessage = "Mokusocial baru saja diperbarui. Muat ulang halaman ini, lalu render lagi.";
      toast.error("Mokusocial baru saja diperbarui. Muat ulang halaman ini dulu supaya render memakai versi terbaru.", { action: { label: "Muat ulang", onClick: () => location.reload() }, duration: 15000 });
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
        throw new Error(err.message || "Render belum bisa dimulai.");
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

  // --- Caption ---
  let captionContext = $state(data.content?.context || data.content?.sourceText || "");
  // The workspace caption profile's trigger, then the title.
  let captionTrigger = $state(`${data.captionTrigger || "CAPTION"} ${data.content?.title || ""}`);
  let captionCustomNotes = $state("");
  let captionEditorialPrimary = $state(false);
  let workIdentity: WorkIdentity = $state(workIdentityFromMetadata(data.metadata || []));
  /** "Identitas Anime / Film" starts folded once a title is known; its summary line says what is set. */
  let identityOpen = $state(!workIdentityFromMetadata(data.metadata || []).title);
  const identityTypeLabel: Record<string, string> = { anime: "Anime", film: "Film", general: "Berita / topik umum" };
  let identitySummary = $derived(workIdentity.title?.trim()
    ? [workIdentity.title.trim(), identityTypeLabel[workIdentity.entityType] || "", workIdentity.season || ""].filter(Boolean).join(" · ")
    : "Belum diisi");
  let identityContentId = $state(data.content.id);
  let identitySaving = $state(false);
  let identityMessage = $state("");
  let identityError = $state(false);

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

  let isGeneratingCaption = $state(false);
  let captionError = $state("");
  let activeCaptionIndex = $state(0);
  let isEditingCaption = $state(false);
  let editableCaptionText = $state("");
  let copyFeedback = $state(false);
  // Publikasikan: the composer in a dialog, for the selected output's render.
  let publishOpen = $state(false);
  // Posting by hand: Simpan / Bagikan (share sheet or files) and Tandai sudah diposting.
  let shareDialog = $state<ReturnType<typeof ShareRenderDialog>>();
  let markOpen = $state(false);
  const setPublications = (publications: any[]) => { data = { ...data, publications }; };
  /** A download is when a post goes out by hand: offer to record it. */
  const offerMark = () => toast("Download dimulai", { description: "Sudah diposting? Tandai supaya tercatat di Konten.", duration: 20_000, action: { label: "Tandai sudah diposting", onClick: () => (markOpen = true) } });

  async function copyCaption() {
    if (!currentCaption) return;
    try {
      await navigator.clipboard.writeText(currentCaption.renderedContent);
      copyFeedback = true;
      setTimeout(() => (copyFeedback = false), 2500);
    } catch {
      // Clipboard access can be blocked; the caption stays visible to copy manually.
    }
  }


  async function handleGenerateCaption() {
    if (!await saveIdentity()) return;
    isGeneratingCaption = true;
    captionError = "";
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
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Caption belum berhasil dibuat. Coba lagi.");
      await invalidateAll();
      activeCaptionIndex = 0;
    } catch (error) {
      captionError = error instanceof Error ? error.message : "Caption belum berhasil dibuat. Coba lagi.";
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

  const originLabel: Record<string, { label: string; tone: string }> = {
    verified: { label: "Terverifikasi", tone: "ok" },
    grounded_source: { label: "Dari teks sumber", tone: "ok" },
    web_grounded: { label: "Pencarian web", tone: "ok" },
    research_unverified: { label: "Riset, belum pasti", tone: "warn" },
    editorial_fallback: { label: "Tidak terverifikasi", tone: "warn" },
  };
  function sourceName(source?: string, status?: string) {
    if (status === "verified") return source === "knowledge_base" ? "Basis data internal" : source === "jikan" ? "MyAnimeList" : "Input manual";
    return originLabel[status || ""]?.label || "Tidak terverifikasi";
  }

  async function applyCopyrightSuggestion(line: string) {
    if (!currentCaption || currentCaption.renderedContent.includes(line)) return;
    const text = currentCaption.renderedContent;
    const marker = "This content is for informational and entertainment purposes only.";
    const at = text.indexOf(marker);
    const next = at >= 0 ? `${text.slice(0, at)}${line}\n\n${text.slice(at)}` : `${text}\n\n${line}`;
    await fetch(`/api/captions/${currentCaption.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ renderedContent: next }),
    });
    // The open design takes the same line as its source credit (the editor shows a toast with Urungkan).
    if (fullEditor) requestSource(line);
    await invalidateAll();
  }

  // --- Header ---
  const stages: WorkflowStage[] = ["draft", "generated", "rendered"];
  let idCopied = $state(false);
  async function copyContentId() {
    try { await navigator.clipboard.writeText(content.id); idCopied = true; setTimeout(() => (idCopied = false), 2000); } catch { /* ignore */ }
  }

  /** Riwayat aktivitas: what each recorded event means, in words. */
  const ACTIVITY: Record<string, { label: string; icon: string }> = {
    "content.created": { label: "Konten dibuat", icon: "plus" },
    "content.prepared": { label: "Sumber selesai diproses", icon: "check" },
    "content.import_failed": { label: "Impor sumber gagal", icon: "x-circle" },
    "content.processing_failed": { label: "Pemrosesan gagal", icon: "x-circle" },
    "content.recycled": { label: "Dibuat dari daur ulang", icon: "recycle" },
    "content.approved": { label: "Disetujui", icon: "check-circle" },
    "content.posted_manually": { label: "Ditandai sudah diposting", icon: "check-circle" },
    "content.manual_post_removed": { label: "Tanda posting dihapus", icon: "x-circle" },
  };
  const activityOf = (eventType: string) => ACTIVITY[eventType] || { label: eventType, icon: "activity" };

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
  const captionPresets = [
    { label: "Berita cepat", text: "Fokus pada poin berita terbaru, berikan ringkasan penting, dan ajak audiens memberikan opini." },
    { label: "Ulasan sinema", text: "Bahas detail visual, atmosfer melankolis, dan refleksi filosofis terhadap karya." },
    { label: "Diskusi komunitas", text: "Tulis dengan gaya santai tapi kritis, soroti pro-kontra di komunitas." },
  ];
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

  /** The full-page editor shows the caption as a task in its rail, so the design stays in view. */
  function openCaption() {
    if (fullEditor) document.querySelector("section.studio")?.dispatchEvent(new CustomEvent("studio-task", { detail: "caption" }));
    else document.getElementById("content-caption")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  let content = $derived(data.content);
  let outputs = $derived(data.outputs || []);
  let assets = $derived(data.assets || []);
  let captions = $derived(data.captions || []);
  let auditLogs = $derived(data.auditLogs || []);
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
  let currentCoverAsset = $derived(currentOutput?.type === "video" && currentRenderAssets[0]
    ? assets.find((asset) => asset.outputId === currentOutput.id && asset.role === "cover" && asset.renderId === currentRenderAssets[0].renderId)
    : null);
  let currentCoverFile = $derived(currentCoverAsset
    ? { href: `/api/storage/${currentCoverAsset.storageKey}?download=1&filename=${encodeURIComponent(currentCoverAsset.originalFilename || "cover.jpg")}`, filename: currentCoverAsset.originalFilename || "cover.jpg" }
    : null);
  let currentRenderState = $derived(getOutputRenderState(currentOutput, currentRenderFiles.length > 0, isRendering && renderingOutputId === currentOutput?.id));
  let currentFormatLabel = $derived(currentOutput?.type === "video"
    ? (currentRenderAssets[0]?.mimeType === "video/webm" ? "WebM" : "MP4")
    : currentRenderFiles.length > 1 ? `${currentRenderFiles.length} PNG` : "PNG");
  let currentShareKind = $derived<"video" | "carousel" | "image">(currentOutput?.type === "video" ? "video"
    : currentOutput?.config?.imageMode === "single" || currentRenderAssets.length <= 1 ? "image" : "carousel");
  // Instagram carousels are paused: a carousel's main action is saving / sharing it (Publikasikan stays in the menu).
  let shareFirst = $derived(currentShareKind === "carousel" && INSTAGRAM_CAROUSELS_PAUSED);
  let currentPublications = $derived((data.publications || []).filter((row: any) => row.outputId === currentOutput?.id));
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
  $effect.pre(() => {
    if (data.content.id !== identityContentId) {
      workIdentity = workIdentityFromMetadata(data.metadata || []);
      identityContentId = data.content.id;
      identityMessage = "";
    }
  });
  let currentCaption = $derived(captions[activeCaptionIndex] || null);
  $effect.pre(() => {
    if (currentCaption && !isEditingCaption) editableCaptionText = currentCaption.renderedContent;
  });
  $effect.pre(() => {
    if (!captionContext && data.content) captionContext = data.content.context || data.content.sourceText || "";
  });
  $effect.pre(() => {
    if (!captionTrigger && data.content) captionTrigger = `${data.captionTrigger || "CAPTION"} ${data.content.title || ""}`;
  });
  // --- Caption fact sources ---
  let captionMeta = $derived((currentCaption?.generationMetadata || null) as any);
  let factRows = $derived(captionMeta?.metadataProvenance
    ? ([["title", "Anime/Film"], ["studio", "Studio"], ["genreStatus", "Genre/Status"], ["release", "Release"], ["copyright", "Hak cipta"]] as const).map(([key, label]) => {
        const p = captionMeta.metadataProvenance[key] || {};
        const value = key === "copyright" ? String(p.value || "").split(" | ").join(", ") : p.value;
        return { label, value, origin: key === "copyright" && !p.value ? "Tidak ditulis" : sourceName(p.source, p.status), tone: originLabel[p.status]?.tone || "warn", url: p.sourceUrl };
      })
    : []);
  let stageIndex = $derived(stages.indexOf(workflow.stage));
  /** The Konten menu: the editor's header and, before there is an output, the page's own header. */
  let contentMenuItems = $derived([
        { label: "Caption", icon: "captions", onSelect: openCaption },
        { label: "Sumber", icon: "sources", onSelect: () => (infoDialog = "source") },
        ...(outputs.length > 1 ? [{ label: `Ganti output (${outputs.length})`, icon: "assets", onSelect: () => (showOutputSheet = true) }] : []),
        { label: "Render ulang", icon: "refresh", onSelect: () => void runRender() },
        // Publish the rendered output in a dialog (the composer opens with it and the caption filled in).
        ...(currentRenderFiles.length && currentOutput ? [{ label: "Publikasikan", icon: "send", onSelect: () => { publishOpen = true; } }] : []),
        // On phones Publikasikan is the only header button; the download stays one tap away here.
        ...(currentRenderFiles.length && currentOutput ? [{ label: "Unduh hasil render", icon: "download", onSelect: () => { window.location.href = `/api/outputs/${currentOutput!.id}/download`; offerMark(); } }] : []),
        ...(currentRenderFiles.length && currentOutput ? [
          { label: "Simpan / bagikan", icon: "share", onSelect: () => shareDialog?.start() },
          { label: "Tandai sudah diposting", icon: "check-circle", onSelect: () => { markOpen = true; } },
        ] : []),
        { label: "Tambah output", icon: "plus", onSelect: openCreateOutput },
        ...(currentCaption ? [{ label: copyFeedback ? "Caption tersalin" : "Salin caption", icon: "copy", onSelect: copyCaption }] : []),
        { label: "Daur ulang jadi draft baru", icon: "recycle", onSelect: () => void recycleContent() },
        { label: "Ringkasan konten", icon: "info", onSelect: () => (infoDialog = "overview") },
        { label: "Riwayat aktivitas", icon: "clock", onSelect: () => (infoDialog = "activity") },
  ]);
  $effect.pre(() => {
    editorChrome.set({
      title: content.title,
      subtitle: currentOutput ? String(outputLabels.get(currentOutput.id) || currentOutput.name || "") : "",
      backHref: "/content",
      onCaption: openCaption,
      captionPanel: currentOutput ? captionPanel : null,
      badge: currentOutput && currentPublications.length ? postedBadge : null,
      items: contentMenuItems,
    });
  });
  /** The full-page editor draws its own header; the page's header, tabs and caption card step aside. */
  let fullEditor = $derived(!!currentOutput);
</script>

<svelte:head>
  <title>{content?.title || "Konten"} · Mokusocial</title>
</svelte:head>

<svelte:window onkeydown={onWindowKeydown} />

{#snippet templateChoice(template: any)}
  <button type="button" class={["grid content-start gap-1.5 rounded-xl border bg-card p-1.5 text-left", newOutputTemplate === template.id ? "border-foreground ring-1 ring-foreground" : "border-border hover:border-foreground/40"]} aria-pressed={newOutputTemplate === template.id} aria-label={`Template ${template.name}`} onclick={() => (newOutputTemplate = template.id)}>
    <span class="pointer-events-none block overflow-hidden rounded-lg bg-muted" aria-hidden="true" inert><TemplatePreview {template} baseWidth={170} sample={newOutputSample} /></span>
    <span class="px-1 pb-0.5 text-xs font-semibold">{template.name}{#if frequentIds.includes(template.id)}<span class="text-muted-foreground block text-[11px] font-normal">Sering dipakai</span>{/if}</span>
  </button>
{/snippet}

{#snippet postedBadge()}<PublicationBadge publications={currentPublications} onclick={() => (markOpen = true)} />{/snippet}

{#snippet captionPanel()}
    <div class="editor-stack">
      <section class="editor-card" aria-labelledby="caption-engine-heading">
        <div class="editor-card__head">
          <div>
            <h2 id="caption-engine-heading">Buat caption dengan AI</h2>
            <p class="text-muted-foreground mt-1 text-xs">Caption dibuat dari konteks editorial di bawah, memakai model yang dipilih di Pengaturan.</p>
          </div>
        </div>

        <details class="details-card identity-card group" bind:open={identityOpen}>
          <summary>
            <Icon name="chevron-right" size={15} class="shrink-0 transition-transform group-open:rotate-90" />
            <span class="identity-card__label">Identitas Anime / Film</span>
            <span class="identity-card__summary" class:is-empty={!workIdentity.title?.trim()}>{identitySummary}</span>
          </summary>
          <div class="grid gap-4 px-3 pb-3">
            <WorkIdentityFields bind:value={workIdentity} legend={false} disabled={identitySaving || isGeneratingCaption} />
            <div class="flex flex-wrap items-center gap-4">
              <Button variant="outline" size="sm" onclick={saveIdentity} disabled={identitySaving || isGeneratingCaption}>{identitySaving ? "Menyimpan…" : "Simpan identitas"}</Button>
              {#if identityMessage}<p class={identityError ? "text-destructive text-xs" : "text-muted-foreground text-xs"} role="status">{identityMessage}</p>{/if}
            </div>
          </div>
        </details>

        <div class="grid gap-2">
          <Label for="caption-context">Konteks &amp; sudut pandang editorial</Label>
          <Textarea id="caption-context" rows={3} bind:value={captionContext} placeholder="Contoh: sudut pandang pemberitaan, analisis fenomena, konteks audiens…" />
        </div>
        <div class="flex items-center gap-2"><Checkbox id="caption-editorial-primary" bind:checked={captionEditorialPrimary} /><Label for="caption-editorial-primary" class="font-normal">Utamakan konteks ini sebagai arah caption</Label></div>

        <div class="grid gap-2">
          <Label for="caption-notes">Catatan tambahan</Label>
          <div class="flex flex-wrap gap-2" role="group" aria-label="Contoh catatan">
            {#each captionPresets as preset}
              <Button variant="outline" size="sm" onclick={() => (captionCustomNotes = preset.text)}><Icon name="plus" size={13} />{preset.label}</Button>
            {/each}
          </div>
          <Textarea id="caption-notes" rows={3} bind:value={captionCustomNotes} placeholder="Misalnya: gaya bahasa santai, poin yang harus ditekankan, atau ajakan interaksi tertentu." />
        </div>

        <details class="details-card group">
          <summary><Icon name="chevron-right" size={15} class="transition-transform group-open:rotate-90" />Lanjutan</summary>
          <div class="grid gap-2 px-3 pb-3">
            <Label for="caption-trigger">Kata pemicu caption</Label>
            <Input id="caption-trigger" bind:value={captionTrigger} />
            <span class="text-muted-foreground text-xs">Penanda yang dipakai sistem untuk memulai caption. Huruf besar dan kecil dianggap sama.</span>
          </div>
        </details>

        {#if captionError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{captionError}</Alert.Description></Alert.Root>{/if}
        <div class="editor-card__foot">
          <Button class="max-sm:w-full" onclick={handleGenerateCaption} disabled={isGeneratingCaption}>
            {#if isGeneratingCaption}<Icon name="loader" class="animate-spin" /><span>Membuat caption…</span>{:else}<Icon name="sparkles" /><span>{captions.length ? "Buat caption baru" : "Buat caption"}</span>{/if}
          </Button>
        </div>
      </section>

      {#if captions.length > 0 && currentCaption}
        <section class="editor-card" aria-labelledby="caption-version-heading">
          <div class="editor-card__head">
            <div>
              <h2 id="caption-version-heading">Caption versi {captions.length - activeCaptionIndex}</h2>
              <p class="text-muted-foreground mt-1 text-xs">{new Date(currentCaption.createdAt).toLocaleString("id-ID")}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              {#if captions.length > 1}
                <Label class="sr-only" for="caption-version">Pilih versi caption</Label>
                <NativeSelect.Root id="caption-version" size="sm" class="min-w-28" bind:value={activeCaptionIndex} disabled={isEditingCaption}>
                  {#each captions as caption, index}<NativeSelect.Option value={index}>Versi {captions.length - index}</NativeSelect.Option>{/each}
                </NativeSelect.Root>
              {/if}
              {#if isEditingCaption}
                <Button size="sm" onclick={handleSaveCaptionEdit}>Simpan perubahan</Button>
                <Button variant="outline" size="sm" onclick={() => (isEditingCaption = false)}>Batal</Button>
              {:else}
                <Button variant="outline" size="sm" onclick={() => (isEditingCaption = true)}><Icon name="edit" />Ubah</Button>
                <Button variant="outline" size="sm" onclick={copyCaption}><Icon name="copy" />{copyFeedback ? "Tersalin" : "Salin"}</Button>
              {/if}
            </div>
          </div>
          {#if isEditingCaption}
            <Textarea bind:value={editableCaptionText} rows={16} aria-label="Isi caption" class="caption-text" />
          {:else}
            <p class="caption-text caption-text--full">{currentCaption.renderedContent}</p>
          {/if}
        </section>

        {#if captionMeta}
          <section class="editor-card" aria-labelledby="caption-facts-heading">
            <div class="editor-card__head">
              <div>
                <h2 id="caption-facts-heading">Sumber fakta</h2>
                <p class="text-muted-foreground mt-1 text-xs">{captionMeta.model ? `Dibuat dengan ${captionMeta.model}` : "Asal setiap data teknis di caption ini"}{captionMeta.webSources?.length ? ` · ${captionMeta.webSources.length} sumber dari pencarian web` : ""}</p>
              </div>
            </div>
            <dl class="fact-list">
              {#each factRows as row}
                <div class="fact-row">
                  <dt>{row.label}</dt>
                  <dd>
                    <span class="fact-value">{row.value || "Tidak ada"}</span>
                    <span class="fact-origin" data-tone={row.tone}>
                      {#if row.url}<a href={row.url} target="_blank" rel="noreferrer">{row.origin}<Icon name="external-link" size={11} /></a>{:else}{row.origin}{/if}
                    </span>
                  </dd>
                </div>
              {/each}
            </dl>
            {#if captionMeta.copyrightSuggestions?.length}
              <div class="grid gap-2">
                <span class="text-sm font-medium">Saran hak cipta (belum ada sumber, cek dulu sebelum dipakai)</span>
                {#each captionMeta.copyrightSuggestions as suggestion}
                  <Button variant="outline" class="h-auto min-h-9 w-full justify-between py-2 text-left whitespace-normal" disabled={currentCaption.renderedContent.includes(suggestion)} onclick={() => applyCopyrightSuggestion(suggestion)}>
                    <span>{suggestion}</span><strong class="shrink-0">{currentCaption.renderedContent.includes(suggestion) ? "Terpakai" : "Pakai"}</strong>
                  </Button>
                {/each}
              </div>
            {/if}
            {#if captionMeta.webSources?.length}
              <details class="details-card group">
                <summary><Icon name="chevron-right" size={15} class="transition-transform group-open:rotate-90" />Hasil pencarian yang dipakai</summary>
                <div class="grid gap-2 px-3 pb-3">
                  <ul class="web-sources">
                    {#each captionMeta.webSources as source}
                      <li><a href={source.uri} target="_blank" rel="noreferrer">{source.title}<Icon name="external-link" size={11} /></a></li>
                    {/each}
                  </ul>
                  {#if captionMeta.webQueries?.length}<p class="text-muted-foreground text-xs">Kata kunci: {captionMeta.webQueries.join(" · ")}</p>{/if}
                </div>
              </details>
            {/if}
          </section>
        {/if}
      {/if}
    </div>
{/snippet}

<div class="editor-page">
  {#if !fullEditor}
    <ContentHeader title={content.title} subtitle={isAutoProcessing ? "Menyiapkan konten…" : "Belum ada output"} items={contentMenuItems}>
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
  {:else if ["ingest_failed", "processing_failed"].includes(content.contentStatus)}
    <Alert.Root variant="destructive">
      <Icon name="x-circle" />
      <Alert.Title>{content.contentStatus === "ingest_failed" ? "Sumber belum berhasil diimpor" : "Konten belum berhasil diproses"}</Alert.Title>
      <Alert.Description>
        <p>{auditLogs.find((entry: any) => entry.eventType === (content.contentStatus === "ingest_failed" ? "content.import_failed" : "content.processing_failed"))?.details?.message || "Pastikan link mengarah ke video publik yang masih tersedia, lalu coba lagi."}</p>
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
            <OutputPrimaryAction state={currentRenderState} renderLabel={currentRenderLabel} files={currentRenderFiles} formatLabel={currentFormatLabel} progress={renderStatusMessage} blocked={isAutoProcessing} blockedReason="Tunggu sampai sumber selesai diproses" onRender={runRender} onPublish={() => (publishOpen = true)} onShare={() => shareDialog?.start()} {shareFirst} onDownload={offerMark} />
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
            <OutputPrimaryAction state={currentRenderState} renderLabel={currentRenderLabel} files={currentRenderFiles} coverFile={currentCoverFile} formatLabel={currentFormatLabel} progress={renderStatusMessage} blocked={isAutoProcessing} blockedReason="Tunggu sampai sumber selesai diproses" onRender={render} onPublish={() => (publishOpen = true)} onShare={() => shareDialog?.start()} {shareFirst} onDownload={offerMark} />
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

{#if currentOutput}
  <PublishDialog bind:open={publishOpen} outputId={currentOutput.id} caption={currentCaption?.renderedContent || ""} onShare={() => shareDialog?.start()} />
  <ShareRenderDialog bind:this={shareDialog} kind={currentShareKind} stem={shareStem(content.title, currentOutput.name, currentShareKind)} files={currentRenderAssets}
    cover={currentCoverAsset || null} caption={currentCaption?.renderedContent || ""} onMarkPosted={() => (markOpen = true)} />
  <MarkPostedDialog bind:open={markOpen} outputId={currentOutput.id} publications={currentPublications} caption={currentCaption?.renderedContent || ""} onChange={setPublications} />
{/if}

<!-- Ringkasan konten, Sumber and Riwayat aktivitas: dialogs from the Konten menu, over the design. -->
<Dialog.Root open={infoDialog === "overview"} onOpenChange={(open) => { if (!open) infoDialog = null; }}>
  <Dialog.Content class="max-h-[90dvh] gap-5 overflow-y-auto sm:max-w-xl">
    <Dialog.Header>
      <Dialog.Title>Ringkasan konten</Dialog.Title>
      <Dialog.Description class="line-clamp-2">{content.title}</Dialog.Description>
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
                {#if asset.type === "image"}<img src="/api/storage/{asset.storageKey}" alt={asset.originalFilename || "Media"} loading="lazy" class="size-full object-cover" />{:else}<Icon name="film" size={24} />{/if}
              </div>
              <div class="grid gap-0.5 px-2.5 py-2">
                <strong class="truncate text-xs font-medium" title={asset.originalFilename || asset.id}>{asset.originalFilename || asset.id}</strong>
                <span class="text-muted-foreground text-xs">{asset.role === "render" ? "Hasil render" : asset.role === "cover" ? "Cover" : asset.role === "frame" ? "Frame video" : "Sumber"} · {asset.width && asset.height ? `${asset.width}×${asset.height}` : asset.type}</span>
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
          <li class="flex items-start gap-3 border-b py-2.5 last:border-b-0">
            <span class="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full"><Icon name={activity.icon} size={15} /></span>
            <div class="grid min-w-0 flex-1 gap-0.5">
              <span class="text-sm font-medium">{activity.label}</span>
              <span class="text-muted-foreground text-xs"><time datetime={new Date(log.createdAt).toISOString()}>{new Date(log.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</time> · <code class="font-mono">{log.eventType}</code></span>
            </div>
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
          {#each [{ id: "video", label: "Reel / video", icon: "film" }, { id: "carousel", label: "Carousel", icon: "assets" }, { id: "single", label: "Gambar tunggal", icon: "image" }] as kind (kind.id)}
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
          <p class="text-muted-foreground text-sm">Belum ada template aktif untuk jenis ini. Aktifkan di Bank template.</p>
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
  .output-choice { display: flex; width: 100%; min-height: 3rem; align-items: center; gap: .65rem; padding: .5rem .75rem; border: 1px solid var(--border); border-radius: .75rem; background: var(--card); text-align: left; }
  .output-choice:hover { background: var(--muted); }
  .output-choice[aria-pressed="true"] { border-color: var(--foreground); box-shadow: inset 0 0 0 1px var(--foreground); }
  .output-pill__text { display: grid; min-width: 0; line-height: 1.2; }
  .output-pill__text strong { overflow: hidden; font-size: .8125rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
  .output-pill__text small { overflow: hidden; color: var(--muted-foreground); font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; }
  .output-dot { width: .6rem; height: .6rem; flex-shrink: 0; border-radius: 999px; background: color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); }
  .output-dot[data-state="rendered"] { background: light-dark(#047857, #34d399); }
  .output-dot[data-state="stale"] { background: #C98A1E; }
  .output-dot[data-state="rendering"] { background: light-dark(#2563eb, #60a5fa); animation: dot-pulse 1.2s ease-in-out infinite; }
  .output-dot[data-state="failed"] { background: var(--destructive); }
  @keyframes dot-pulse { 50% { opacity: .35; } }

  /* Caption panel (the editor's Caption task, or beside the empty state). */
  .caption-text { color: var(--foreground); font-size: .875rem; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
  .caption-text--full { padding: 1rem; border: 1px solid var(--border); border-radius: .75rem; background: var(--muted); }
  .editor-stack { display: grid; gap: 1rem; }
  .editor-card { display: grid; gap: 1rem; padding: 1.25rem; border: 1px solid var(--border); border-radius: 1rem; background: var(--card); }
  .editor-card__head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: .75rem; }
  .editor-card__head h2 { color: var(--foreground); font-size: 1rem; font-weight: 700; letter-spacing: -.01em; }
  .editor-card__foot { display: flex; justify-content: flex-end; }
  @media (max-width: 640px) { .editor-card { padding: 1rem; } }

  .fact-list { display: grid; gap: .35rem; }
  .fact-row { display: grid; grid-template-columns: 7.5rem minmax(0, 1fr); gap: .75rem; align-items: baseline; padding: .55rem .75rem; border-radius: .65rem; background: var(--muted); }
  .fact-row dt { color: var(--muted-foreground); font-size: .75rem; font-weight: 650; }
  .fact-row dd { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25rem .75rem; min-width: 0; }
  .fact-value { min-width: 0; color: var(--foreground); font-size: .875rem; font-weight: 650; overflow-wrap: anywhere; }
  .fact-origin { flex-shrink: 0; font-size: .75rem; font-weight: 650; }
  .fact-origin[data-tone="ok"] { color: light-dark(#047857, #34d399); }
  .fact-origin[data-tone="warn"] { color: light-dark(#8A5A12, #F2C46D); }
  .fact-origin a { display: inline-flex; align-items: center; gap: .2rem; color: inherit; text-decoration: underline; text-underline-offset: 2px; }
  .web-sources { display: grid; gap: .3rem; }
  .web-sources a { display: inline-flex; align-items: center; gap: .3rem; color: var(--foreground); font-size: .8125rem; text-decoration: underline; text-underline-offset: 2px; }
  @media (max-width: 480px) { .fact-row { grid-template-columns: minmax(0, 1fr); gap: .15rem; } }

  .details-card { border: 1px solid var(--border); border-radius: .75rem; }
  .details-card > summary { display: flex; min-height: 2.75rem; align-items: center; gap: .4rem; padding-inline: .75rem; cursor: pointer; font-size: .875rem; font-weight: 600; list-style: none; }
  .details-card > summary::-webkit-details-marker { display: none; }
  /* Identitas Anime / Film: the summary line names the work, so a folded card still says what is set. */
  .identity-card > summary { flex-wrap: wrap; row-gap: 0; padding-block: .5rem; }
  .identity-card__summary { flex-basis: 100%; min-width: 0; padding-left: 1.4rem; overflow: hidden; color: var(--muted-foreground); font-size: .75rem; font-weight: 400; text-overflow: ellipsis; white-space: nowrap; }
  .identity-card__summary.is-empty { font-style: italic; }
  .identity-card[open] .identity-card__summary { display: none; }

  @media (prefers-reduced-motion: reduce) { .output-dot { animation: none !important; } }
</style>
