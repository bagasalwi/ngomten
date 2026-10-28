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
  import { writable } from "svelte/store";
  import type CanvaEditorType from "$lib/components/CanvaEditor.svelte";
  import type CarouselEditorType from "$lib/components/CarouselEditor.svelte";
  import OutputPrimaryAction from "$lib/components/OutputPrimaryAction.svelte";
  import PublishDialog from "$lib/components/publish/PublishDialog.svelte";
  import ContentBriefCard from "$lib/components/ContentBriefCard.svelte";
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
  let activeTab: "outputs" | "caption" | "source" | "overview" | "activity" = $state("outputs");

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
      activeTab = "outputs";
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

  const mainTabs = [
    { id: "outputs", label: "Desain" },
    { id: "caption", label: "Caption" },
    { id: "source", label: "Sumber" },
  ] as const;
  async function onMainTabKeydown(event: KeyboardEvent, index: number) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = mainTabs[(index + (event.key === "ArrowRight" ? 1 : -1) + mainTabs.length) % mainTabs.length];
    activeTab = next.id;
    await tick();
    document.getElementById(`content-tab-${next.id}`)?.focus();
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
    else activeTab = "caption";
  }
  let content = $derived(data.content);
  let outputs = $derived(data.outputs || []);
  let assets = $derived(data.assets || []);
  let captions = $derived(data.captions || []);
  let auditLogs = $derived(data.auditLogs || []);
  let templates = $derived(data.templates || []);
  // Video templates for a reel; image templates that allow the chosen mode for carousel / single image.
  // Reels covers are chosen in the Reels editor's Cover panel, never as an output.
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
  $effect.pre(() => {
    editorChrome.set({
      title: content.title,
      subtitle: currentOutput ? String(outputLabels.get(currentOutput.id) || currentOutput.name || "") : "",
      backHref: "/content",
      onCaption: openCaption,
      captionPanel: currentOutput ? captionPanel : null,
      items: [
        { label: "Caption", icon: "captions", onSelect: openCaption },
        { label: "Sumber", icon: "sources", onSelect: () => (activeTab = "source") },
        ...(outputs.length > 1 ? [{ label: `Ganti output (${outputs.length})`, icon: "assets", onSelect: () => (showOutputSheet = true) }] : []),
        { label: "Render ulang", icon: "refresh", onSelect: () => void runRender() },
        // Publish the rendered output in a dialog (the composer opens with it and the caption filled in).
        ...(currentRenderFiles.length && currentOutput ? [{ label: "Publikasikan", icon: "send", onSelect: () => { publishOpen = true; } }] : []),
        // On phones Publikasikan is the only header button; the download stays one tap away here.
        ...(currentRenderFiles.length && currentOutput ? [{ label: "Unduh hasil render", icon: "download", onSelect: () => { window.location.href = `/api/outputs/${currentOutput!.id}/download`; } }] : []),
        { label: "Tambah output", icon: "plus", onSelect: openCreateOutput },
        ...(currentCaption ? [{ label: copyFeedback ? "Caption tersalin" : "Salin caption", icon: "copy", onSelect: copyCaption }] : []),
        { label: "Daur ulang jadi draft baru", icon: "recycle", onSelect: () => void recycleContent() },
        { label: "Ringkasan content", icon: "info", onSelect: () => (activeTab = "overview") },
        { label: "Riwayat aktivitas", icon: "clock", onSelect: () => (activeTab = "activity") },
      ],
    });
  });
  /** The full-page editor draws its own header; the page's header, tabs and caption card step aside. */
  let fullEditor = $derived(activeTab === "outputs" && !!currentOutput);
</script>

<svelte:head>
  <title>{content?.title || "Konten"} · Mokusocial</title>
</svelte:head>

<svelte:window onkeydown={onWindowKeydown} />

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

        {#if captionError}<p class="editor-notice editor-notice--error" role="alert">{captionError}</p>{/if}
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
  <!-- Header: back · title · stage · more -->
  {#if !fullEditor}
  <header class="editor-header">
    <a href="/content" class="editor-back"><Icon name="arrow-left" size={16} /><span>Konten</span></a>
    <h1 class="editor-title" title={content.title}>{content.title}</h1>
    <ol class="stage-stepper" aria-label={`Tahap: ${workflowStageLabel[workflow.stage]}`}>
      {#each stages as stage, index}
        <li class="stage-step" data-stage={stage} class:is-done={index < stageIndex} class:is-current={index === stageIndex} aria-current={index === stageIndex ? "step" : undefined}>
          <span class="stage-step__dot" aria-hidden="true">
            {#if stage === "rendered" && index === stageIndex}<Icon name="flag" size={12} />{:else if index < stageIndex}<Icon name="check" size={12} />{/if}
          </span>
          <span>{workflowStageLabel[stage]}</span>
        </li>
      {/each}
    </ol>
    <div class="editor-header__menu">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Opsi content"><Icon name="more" /></DropdownMenu.Trigger>
        <DropdownMenu.Content align="end" class="min-w-56">
          <DropdownMenu.Item onSelect={copyContentId}><Icon name="copy" />{idCopied ? "ID tersalin" : "Salin ID content"}</DropdownMenu.Item>
          {#if content.sourceUrl}
            <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={content.sourceUrl} target="_blank" rel="noreferrer"><Icon name="external-link" />Buka sumber asli</a>{/snippet}</DropdownMenu.Item>
          {/if}
          <DropdownMenu.Separator />
          <DropdownMenu.Item onSelect={openCreateOutput}><Icon name="plus" />Tambah output</DropdownMenu.Item>
          {#if currentCaption}
            <DropdownMenu.Item onSelect={copyCaption}><Icon name="copy" />{copyFeedback ? "Caption tersalin" : "Salin caption"}</DropdownMenu.Item>
          {/if}
          <DropdownMenu.Separator />
          <DropdownMenu.Item onSelect={() => (activeTab = "overview")}><Icon name="info" />Ringkasan content</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => (activeTab = "activity")}><Icon name="clock" />Riwayat aktivitas<DropdownMenu.Shortcut>{auditLogs.length}</DropdownMenu.Shortcut></DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  </header>
  {/if}

  <!-- Notices: only real states -->
  {#if existingSourceNotice}
    <div class="editor-notice" role="status">
      <span>Sumber ini sudah punya content. Workspace yang ada dibuka tanpa membuat duplikat.</span>
      <Button variant="ghost" size="icon-sm" onclick={() => (existingSourceNotice = false)} aria-label="Tutup pemberitahuan"><Icon name="close" /></Button>
    </div>
  {/if}

  {#if isAutoProcessing}
    <div class="editor-notice editor-notice--processing" role="status" aria-live="polite">
      <span class="editor-spinner" aria-hidden="true"></span>
      <div>
        <p class="editor-notice__title">Menyiapkan content…</p>
        <p class="editor-notice__body">Sumber sedang diproses dan caption AI sedang dibuat. Studio muncul otomatis begitu media siap.</p>
      </div>
    </div>
  {:else if ["ingest_failed", "processing_failed"].includes(content.contentStatus)}
    <div class="editor-notice editor-notice--error" role="alert">
      <div>
        <p class="editor-notice__title">{content.contentStatus === "ingest_failed" ? "Sumber belum berhasil diimpor." : "Content belum berhasil diproses."}</p>
        <p class="editor-notice__body">{auditLogs.find((entry: any) => entry.eventType === (content.contentStatus === "ingest_failed" ? "content.import_failed" : "content.processing_failed"))?.details?.message || "Pastikan link mengarah ke video publik yang masih tersedia, lalu coba lagi."}</p>
      </div>
      <Button variant="outline" size="sm" onclick={retryPreparation} disabled={isRetryingPreparation}>{isRetryingPreparation ? "Menjadwalkan…" : "Coba lagi"}</Button>
    </div>
  {:else if content.contentStatus === "caption_failed"}
    <div class="editor-notice editor-notice--error" role="alert">
      <div>
        <p class="editor-notice__title">Caption AI belum berhasil dibuat.</p>
        <p class="editor-notice__body">{["youtube", "tiktok", "facebook"].includes(content.sourceType) && !content.sourceText && !content.context ? "Deskripsi video tidak tersedia. Tambahkan konteks di tab Caption untuk membuat caption." : "Studio tetap bisa dipakai. Coba lagi untuk mengisi judul dan hak cipta dari AI."}</p>
      </div>
      {#if ["youtube", "tiktok", "facebook"].includes(content.sourceType) && !content.sourceText && !content.context}
        <Button variant="outline" size="sm" onclick={() => (activeTab = "caption")}>Tambah konteks</Button>
      {:else}
        <Button variant="outline" size="sm" onclick={retryPreparation} disabled={isRetryingPreparation}>{isRetryingPreparation ? "Menjadwalkan…" : "Buat caption lagi"}</Button>
      {/if}
    </div>
  {/if}

  {#if !fullEditor}
  <div class="editor-nav">
    {#if activeTab === "overview" || activeTab === "activity"}
      <button type="button" class="editor-subpage-back" onclick={() => (activeTab = "outputs")}><Icon name="arrow-left" size={15} />Kembali ke desain</button>
    {:else}
      <div class="editor-tabs" role="tablist" aria-label="Bagian content">
        {#each mainTabs as tab, index}
          <button
            type="button"
            role="tab"
            id={`content-tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            aria-controls="content-panel"
            tabindex={activeTab === tab.id ? 0 : -1}
            class="editor-tab"
            onclick={() => (activeTab = tab.id)}
            onkeydown={(event) => onMainTabKeydown(event, index)}
          >
            <span>{tab.label}</span>
            {#if tab.id === "outputs" && outputs.length > 1}<span class="editor-tab__count">{outputs.length}</span>{/if}
            {#if tab.id === "caption" && captions.length}<span class="editor-tab__count">{captions.length}</span>{/if}
          </button>
        {/each}
      </div>
    {/if}
    {#if activeTab === "outputs" && outputs.length > 1 && currentOutput}
      <!-- Output switcher: only when there is more than one output to choose from. -->
      {@const state = currentRenderState}
      <button type="button" class="output-chip" aria-haspopup="dialog" onclick={() => (showOutputSheet = true)}>
        <Icon name={currentOutput.type === "carousel" ? "assets" : "film"} size={15} class="output-chip__icon" />
        <span class="output-pill__text"><strong>{outputLabels.get(currentOutput.id)}</strong><small>{outputMetas.get(currentOutput.id)} · {outputStatusLabel[state]}</small></span>
        <span class="output-dot" data-state={state} aria-hidden="true"></span>
        <Icon name="chevron-down" size={15} />
        <span class="sr-only">Ganti output ({outputs.length})</span>
      </button>
    {/if}
  </div>
  {/if}

  <div id="content-panel" role={activeTab === "outputs" || activeTab === "caption" || activeTab === "source" ? "tabpanel" : undefined} aria-labelledby={activeTab === "outputs" || activeTab === "caption" || activeTab === "source" ? `content-tab-${activeTab}` : undefined} class="editor-panel">
  {#if activeTab === "outputs"}
    <div class="outputs-workspace">
      {#if outputs.length === 0}
        <div class="editor-empty">
          <Icon name="templates" size={28} />
          <h2>Belum ada output</h2>
          <p>{isAutoProcessing ? "Output dibuat otomatis setelah sumber selesai diproses." : "Buat reel atau carousel untuk mulai mendesain."}</p>
          {#if !isAutoProcessing}<Button variant="outline" size="sm" onclick={openCreateOutput}><Icon name="plus" />Tambah output</Button>{/if}
        </div>
      {:else}
        {#if currentOutput}
          {#if currentOutput.type === "carousel" && !CarouselEditor}
            <div class="editor-empty" aria-busy="true"><Icon name="loader" size={28} class="animate-spin" /><p>Memuat editor…</p></div>
          {:else if currentOutput.type === "video" && !CanvaEditor}
            <div class="editor-empty" aria-busy="true"><Icon name="loader" size={28} class="animate-spin" /><p>Memuat editor…</p></div>
          {:else if currentOutput.type === "carousel" && CarouselEditor}
            {#key currentOutput.id}
              <CarouselEditor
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
                  <OutputPrimaryAction state={currentRenderState} renderLabel={currentRenderLabel} files={currentRenderFiles} formatLabel={currentFormatLabel} progress={renderStatusMessage} blocked={isAutoProcessing} blockedReason="Tunggu sampai sumber selesai diproses" onRender={runRender} onPublish={() => (publishOpen = true)} />
                </svelte:fragment>
              </CarouselEditor>
            {/key}
          {:else if currentOutput.type === "video" && CanvaEditor}
            {#key currentOutput.id}
              <CanvaEditor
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
                  <OutputPrimaryAction state={currentRenderState} renderLabel={currentRenderLabel} files={currentRenderFiles} coverFile={currentCoverFile} formatLabel={currentFormatLabel} progress={renderStatusMessage} blocked={isAutoProcessing} blockedReason="Tunggu sampai sumber selesai diproses" onRender={render} onPublish={() => (publishOpen = true)} />
                </svelte:fragment>
              </CanvaEditor>
            {/key}
          {/if}

          {#if currentCaption && !fullEditor}
            <section class="output-caption-preview" aria-labelledby="caption-preview-heading">
              <div class="output-caption-preview__head">
                <h2 id="caption-preview-heading">Caption</h2>
                <div class="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onclick={copyCaption}><Icon name="copy" />{copyFeedback ? "Tersalin" : "Salin caption"}</Button>
                  <Button variant="outline" size="sm" onclick={() => (activeTab = "caption")}>Ubah caption</Button>
                </div>
              </div>
              <p class="caption-text">{currentCaption.renderedContent}</p>
            </section>
          {/if}
        {/if}
      {/if}
    </div>

  {:else if activeTab === "caption"}
    {@render captionPanel()}
  {:else if activeTab === "source"}
    <div class="editor-stack">
      {#if data.brief || data.articleSource}
        <ContentBriefCard brief={data.brief} contentId={content.id} articleUrl={data.articleSource?.url || ""} onQueued={() => void refreshContentState()} />
      {/if}
      <section class="editor-card" aria-labelledby="source-heading">
        <div class="editor-card__head"><h2 id="source-heading">Informasi sumber</h2></div>
        <dl class="source-facts">
          <div><dt>Platform</dt><dd>{sourceLabel[content.sourceType] || content.sourceType}</dd></div>
          <div><dt>ID postingan</dt><dd class="tabular-nums">{content.sourceExternalId || "—"}</dd></div>
          {#if content.sourceUrl}
            <div class="sm:col-span-2"><dt>Link</dt><dd><a href={content.sourceUrl} target="_blank" rel="noreferrer" class="source-link">{content.sourceUrl}<Icon name="external-link" size={13} /></a></dd></div>
          {/if}
        </dl>
        {#if content.sourceText}
          <div class="grid gap-2">
            <span class="text-sm font-medium">Teks dari sumber</span>
            <p class="caption-text caption-text--full">{content.sourceText}</p>
          </div>
        {/if}
      </section>

      <section class="editor-card" aria-labelledby="assets-heading">
        <div class="editor-card__head"><h2 id="assets-heading">Media ({assets.length})</h2></div>
        {#if assets.length === 0}
          <p class="text-muted-foreground text-sm">Belum ada media yang diunduh.</p>
        {:else}
          <div class="asset-grid">
            {#each assets as asset}
              <figure class="asset-card">
                <div class="asset-card__media">
                  {#if asset.type === "image"}
                    <img src="/api/storage/{asset.storageKey}" alt={asset.originalFilename || "Media"} loading="lazy" />
                  {:else}
                    <Icon name="film" size={28} />
                  {/if}
                </div>
                <figcaption>
                  <strong>{asset.originalFilename || asset.id}</strong>
                  <span>{asset.role === "render" ? "Hasil render" : asset.role === "cover" ? "Cover" : asset.role === "frame" ? "Frame video" : "Sumber"} · {asset.width && asset.height ? `${asset.width}×${asset.height}` : asset.type}</span>
                </figcaption>
              </figure>
            {/each}
          </div>
        {/if}
      </section>
    </div>

  {:else if activeTab === "overview"}
    <div class="editor-stack">
      <section class="editor-card" aria-labelledby="overview-heading">
        <div class="editor-card__head"><h2 id="overview-heading">Ringkasan content</h2></div>
        <div class="overview-grid">
          <div>
            <h3 class="text-sm font-semibold">Konteks editorial</h3>
            <p class="caption-text">{content.context || "Belum ada konteks editorial."}</p>
          </div>
          <div>
            <h3 class="text-sm font-semibold">Output</h3>
            {#if outputs.length === 0}
              <p class="text-muted-foreground text-sm">Belum ada output.</p>
            {:else}
              <ul class="overview-outputs">
                {#each outputs as out}
                  {@const state = outputStates.get(out.id) || "idle"}
                  <li>
                    <button type="button" onclick={() => { selectOutput(out.id); activeTab = "outputs"; }}>
                      <span class="min-w-0 truncate">{outputLabels.get(out.id)}</span>
                      <StatusBadge tone={RENDER_TONE[state] || "neutral"} label={outputStatusLabel[state]} />
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
          <div>
            <h3 class="text-sm font-semibold">Progres render</h3>
            <p class="overview-progress"><strong>{workflow.renderedCount}</strong> dari {workflow.outputCount} output siap diunduh</p>
            <p class="text-muted-foreground text-xs">Tahap "Dirender" tercapai saat semua output sudah dirender.</p>
          </div>
        </div>
      </section>
    </div>

  {:else if activeTab === "activity"}
    <section class="editor-card" aria-labelledby="activity-heading">
      <div class="editor-card__head"><h2 id="activity-heading">Riwayat aktivitas</h2></div>
      {#if auditLogs.length === 0}
        <p class="text-muted-foreground text-sm">Belum ada aktivitas yang dicatat.</p>
      {:else}
        <ol class="activity-list">
          {#each auditLogs as log}
            <li>
              <code>{log.eventType}</code>
              <span class="text-muted-foreground text-xs">{log.entityType}</span>
              <time datetime={new Date(log.createdAt).toISOString()}>{new Date(log.createdAt).toLocaleString("id-ID")}</time>
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  {/if}
  </div>

</div>

<!-- Output switcher -->
<!-- Full-page editor: the caption opens beside the design instead of replacing it. -->
{#if currentOutput}<PublishDialog bind:open={publishOpen} outputId={currentOutput.id} caption={currentCaption?.renderedContent || ""} />{/if}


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
            {#each availableLayerChoices as choice (choice.id)}
              <button type="button" class={["grid content-start gap-1.5 rounded-xl border bg-card p-1.5 text-left", newOutputTemplate === choice.id ? "border-foreground ring-1 ring-foreground" : "border-border hover:border-foreground/40"]} aria-pressed={newOutputTemplate === choice.id} aria-label={`Template ${choice.name}`} onclick={() => (newOutputTemplate = choice.id)}>
                <span class="pointer-events-none block overflow-hidden rounded-lg bg-muted" aria-hidden="true" inert><LayerTemplatePreview doc={choice.doc} baseWidth={170} /></span>
                <span class="px-1 pb-0.5 text-xs font-semibold">{choice.name}<span class="text-muted-foreground block text-[11px] font-normal">Template buatan</span></span>
              </button>
            {/each}
            {#each availableTemplates as template (template.id)}
              <button type="button" class={["grid content-start gap-1.5 rounded-xl border bg-card p-1.5 text-left", newOutputTemplate === template.id ? "border-foreground ring-1 ring-foreground" : "border-border hover:border-foreground/40"]} aria-pressed={newOutputTemplate === template.id} aria-label={`Template ${template.name}`} onclick={() => (newOutputTemplate = template.id)}>
                <span class="pointer-events-none block overflow-hidden rounded-lg bg-muted" aria-hidden="true" inert><TemplatePreview {template} baseWidth={170} sample={newOutputSample} /></span>
                <span class="px-1 pb-0.5 text-xs font-semibold">{template.name}</span>
              </button>
            {/each}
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
  /* Workbench layout for one content: header, tabs, the editors and the cards around them (shadcn tokens). */
  .editor-page { display: flex; min-width: 0; flex-direction: column; gap: .875rem; color: var(--foreground); }

  .editor-page :global(:where(a, button, input, textarea, select):focus-visible) { outline: 2px solid var(--ring); outline-offset: 2px; }
  .editor-page :global(input), .editor-page :global(textarea), .editor-page :global(select) { caret-color: var(--foreground); }
  .editor-page :global(::selection) { background: color-mix(in oklab, var(--primary) 18%, transparent); color: var(--foreground); }
  .editor-page :global(button:disabled) { cursor: not-allowed; }

  /* Header */
  .editor-header { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: "back . menu" "title title title" "stage stage stage"; align-items: center; gap: .35rem .75rem; }
  .editor-back { grid-area: back; display: inline-flex; min-height: 2.75rem; align-items: center; gap: .35rem; padding-inline: .25rem; color: var(--muted-foreground); font-size: .8125rem; font-weight: 650; text-decoration: none; }
  .editor-back:hover { color: var(--foreground); }
  .editor-title { grid-area: title; display: -webkit-box; overflow: hidden; color: var(--foreground); font-size: clamp(1.35rem, 2.4vw, 1.85rem); font-weight: 850; letter-spacing: -.025em; line-height: 1.12; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; text-wrap: balance; overflow-wrap: anywhere; }
  .editor-header__menu { grid-area: menu; justify-self: end; }
  .stage-stepper { grid-area: stage; display: flex; flex-wrap: wrap; align-items: center; gap: .25rem; }
  .stage-step { display: inline-flex; min-height: 1.85rem; align-items: center; gap: .35rem; padding: .2rem .65rem .2rem .3rem; border-radius: 999px; color: var(--muted-foreground); font-size: .75rem; font-weight: 700; }
  .stage-step + .stage-step::before { content: ""; width: .85rem; height: 1px; margin-right: .3rem; margin-left: -.3rem; background: color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); }
  .stage-step__dot { display: inline-grid; width: 1.25rem; height: 1.25rem; place-items: center; border: 1.5px solid color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); border-radius: 999px; }
  .stage-step.is-done { color: var(--foreground); }
  .stage-step.is-done .stage-step__dot { border-color: var(--foreground); background: var(--foreground); color: var(--card); }
  .stage-step.is-current { background: var(--card); color: var(--foreground); box-shadow: inset 0 0 0 1px var(--border); }
  .stage-step.is-current .stage-step__dot { border-color: var(--foreground); }
  .stage-step.is-current[data-stage="generated"] .stage-step__dot { border-color: light-dark(#2563eb, #60a5fa); background: light-dark(#2563eb, #60a5fa); }
  .stage-step.is-current[data-stage="rendered"] { background: color-mix(in srgb, light-dark(#047857, #34d399) 12%, var(--card)); color: light-dark(#047857, #34d399); box-shadow: inset 0 0 0 1px color-mix(in srgb, light-dark(#047857, #34d399) 35%, transparent); }
  .stage-step.is-current[data-stage="rendered"] .stage-step__dot { border-color: light-dark(#047857, #34d399); background: light-dark(#047857, #34d399); color: #fff; }
  @media (min-width: 900px) {
    .editor-header { grid-template-columns: auto minmax(0, 1fr) auto auto; grid-template-areas: "back title stage menu"; gap: .75rem; }
    .editor-title { -webkit-line-clamp: 1; line-clamp: 1; font-size: clamp(1.15rem, 1.6vw, 1.5rem); }
  }

  /* Notices */
  .editor-notice { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .75rem 1rem; border: 1px solid var(--border); border-radius: .85rem; background: var(--card); color: var(--foreground); font-size: .875rem; }
  .editor-notice--processing { justify-content: flex-start; }
  .editor-notice--error { border-color: color-mix(in oklab, var(--destructive) 50%, var(--border)); }
  .editor-notice__title { color: var(--foreground); font-weight: 700; }
  .editor-notice__body { margin-top: .15rem; color: var(--muted-foreground); font-size: .8125rem; }
  .editor-spinner { width: 1rem; height: 1rem; flex-shrink: 0; border: 2px solid currentColor; border-right-color: transparent; border-radius: 999px; animation: editor-spin .8s linear infinite; }
  @keyframes editor-spin { to { transform: rotate(360deg); } }
  @media (max-width: 640px) { .editor-notice { flex-direction: column; align-items: stretch; } .editor-notice--processing { flex-direction: row; } }

  /* Main tabs */
  .editor-tabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-bottom: 1px solid var(--border); }
  .editor-tab { display: inline-flex; min-height: 2.75rem; align-items: center; justify-content: center; gap: .4rem; color: var(--muted-foreground); font-size: .875rem; font-weight: 700; box-shadow: inset 0 -2px transparent; transition: color 160ms var(--ease-out, ease), box-shadow 160ms var(--ease-out, ease); }
  .editor-tab:hover { color: var(--foreground); }
  .editor-tab[aria-selected="true"] { color: var(--foreground); box-shadow: inset 0 -2px var(--foreground); }
  .editor-tab__count { min-width: 1.35rem; padding: .05rem .35rem; border-radius: 999px; background: var(--muted); color: var(--foreground); font-size: .75rem; font-variant-numeric: tabular-nums; }
  @media (min-width: 768px) { .editor-tabs { display: flex; gap: .25rem; } .editor-tab { padding-inline: 1rem; } }
  .editor-subpage-back { display: inline-flex; min-height: 2.75rem; align-self: flex-start; align-items: center; gap: .4rem; color: var(--foreground); font-size: .875rem; font-weight: 650; }
  .editor-subpage-back:hover { color: var(--foreground); }
  .editor-panel { min-width: 0; }
  .editor-panel:focus { outline: none; }

  .editor-nav { display: grid; min-width: 0; gap: .75rem; }
  .editor-nav .output-chip { justify-self: start; }
  @media (min-width: 1200px) {
    .editor-page { gap: .625rem; }
    .editor-nav { display: flex; align-items: center; gap: 1rem; border-bottom: 1px solid var(--border); }
    .editor-nav .editor-tabs { flex-shrink: 0; border-bottom: 0; }
    .editor-nav .output-chip { align-self: center; }
  }

  /* Layout switch: Klasik / Baru (beta). */

  /* Output switcher (only with 2+ outputs): sized to its content. */
  .outputs-workspace { display: flex; min-width: 0; flex-direction: column; gap: .75rem; }

  /* Phones: less chrome above the preview. The stage shows as one pill next to the back link,
     the tabs and the output switcher share a row. */
  @media (max-width: 575.98px) {
    .editor-header { grid-template-areas: "back stage menu" "title title title"; }
    .stage-stepper { justify-self: center; }
    .stage-step:not(.is-current) { display: none; }
    .stage-step.is-current::before { display: none; }
    .editor-title { font-size: 1.25rem; }
    .editor-nav { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
    .editor-nav .editor-tabs { flex: 1 0 100%; }
    .editor-nav .output-chip { flex: 1 1 0; max-width: none; }
    .editor-nav .output-chip small { display: none; }
    .editor-nav .output-chip { gap: .4rem; padding-inline: .6rem; }
    .editor-nav .output-chip :global(.output-chip__icon) { display: none; }
  }
  .output-chip { display: inline-flex; min-width: 0; max-width: min(24rem, 100%); min-height: 2.75rem; align-self: flex-start; align-items: center; gap: .55rem; padding: .3rem .7rem; border: 1px solid var(--border); border-radius: .75rem; background: var(--card); color: var(--foreground); text-align: left; }
  .output-chip:hover { border-color: color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); }
  .output-pill__text { display: grid; min-width: 0; line-height: 1.2; }
  .output-pill__text strong { overflow: hidden; font-size: .8125rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
  .output-pill__text small { overflow: hidden; color: var(--muted-foreground); font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; }
  .output-dot { width: .6rem; height: .6rem; flex-shrink: 0; border-radius: 999px; background: color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); }
  .output-dot[data-state="rendered"] { background: light-dark(#047857, #34d399); }
  .output-dot[data-state="stale"] { background: #C98A1E; }
  .output-dot[data-state="rendering"] { background: light-dark(#2563eb, #60a5fa); animation: dot-pulse 1.2s ease-in-out infinite; }
  .output-dot[data-state="failed"] { background: var(--destructive); }
  @keyframes dot-pulse { 50% { opacity: .35; } }

  /* Caption preview (hidden on the one-screen desktop workspace) */
  .output-caption-preview { display: grid; gap: .75rem; padding: 1rem; border: 1px solid var(--border); border-radius: 1rem; background: var(--card); }
  .output-caption-preview__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; }
  .output-caption-preview h2 { font-size: .9375rem; font-weight: 700; }
  .output-caption-preview .caption-text { max-height: 12rem; overflow-y: auto; }
  @media (min-width: 1200px) and (min-height: 680px) { .output-caption-preview { display: none; } }
  .caption-text { color: var(--foreground); font-size: .875rem; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
  .caption-text--full { padding: 1rem; border: 1px solid var(--border); border-radius: .75rem; background: var(--muted); }

  /* Cards for caption / source / overview */
  .editor-stack { display: grid; gap: 1rem; }
  .editor-card { display: grid; gap: 1rem; padding: 1.25rem; border: 1px solid var(--border); border-radius: 1rem; background: var(--card); }
  .editor-card__head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: .75rem; }
  .editor-card__head h2 { color: var(--foreground); font-size: 1rem; font-weight: 800; letter-spacing: -.01em; }
  .editor-card__foot { display: flex; justify-content: flex-end; }
  .editor-subcard { display: grid; gap: .75rem; padding: 1rem; border-radius: .85rem; background: var(--muted); }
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
  .source-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: .75rem; }
  .source-facts > div { padding: .75rem; border-radius: .75rem; background: var(--muted); }
  .source-facts dt { color: var(--muted-foreground); font-size: .75rem; font-weight: 650; }
  .source-facts dd { margin-top: .2rem; color: var(--foreground); font-size: .9375rem; font-weight: 700; overflow-wrap: anywhere; }
  .source-link { display: inline-flex; align-items: center; gap: .3rem; color: var(--foreground); font-size: .8125rem; text-decoration: underline; text-underline-offset: 3px; }
  .asset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr)); gap: .75rem; }
  .asset-card { overflow: hidden; border: 1px solid var(--border); border-radius: .75rem; background: var(--muted); }
  .asset-card__media { display: grid; height: 7.5rem; place-items: center; overflow: hidden; color: var(--muted-foreground); background: var(--border); }
  .asset-card__media img { width: 100%; height: 100%; object-fit: cover; }
  .asset-card figcaption { display: grid; gap: .15rem; padding: .55rem .65rem; }
  .asset-card figcaption strong { overflow: hidden; font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; }
  .asset-card figcaption span { color: var(--muted-foreground); font-size: .75rem; }

  .overview-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: 1.25rem; }
  .overview-grid > div { display: grid; align-content: start; gap: .5rem; }
  .overview-outputs { display: grid; gap: .35rem; }
  .overview-outputs button { display: flex; width: 100%; min-height: 2.75rem; align-items: center; justify-content: space-between; gap: .5rem; padding: .4rem .65rem; border-radius: .65rem; background: var(--muted); font-size: .8125rem; font-weight: 650; text-align: left; }
  .overview-progress { color: var(--foreground); font-size: .875rem; }
  .overview-progress strong { color: var(--foreground); font-size: 1.5rem; font-variant-numeric: tabular-nums; }
  .activity-list { display: grid; gap: .4rem; }
  .activity-list li { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem .75rem; padding: .6rem .75rem; border-radius: .65rem; background: var(--muted); font-size: .8125rem; }
  .activity-list code { color: var(--foreground); font-size: .75rem; font-weight: 700; overflow-wrap: anywhere; }
  .activity-list time { margin-left: auto; color: var(--muted-foreground); font-size: .75rem; font-variant-numeric: tabular-nums; }

  .editor-empty { display: grid; justify-items: center; gap: .6rem; padding: 3rem 1rem; border: 1px dashed color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); border-radius: 1rem; color: var(--muted-foreground); text-align: center; }
  .editor-empty h2 { color: var(--foreground); font-size: 1.05rem; font-weight: 800; }
  .editor-empty p { max-width: 28rem; font-size: .875rem; }


  .details-card { border: 1px solid var(--border); border-radius: .75rem; }
  .details-card > summary { display: flex; min-height: 2.75rem; align-items: center; gap: .4rem; padding-inline: .75rem; cursor: pointer; font-size: .875rem; font-weight: 600; list-style: none; }
  .details-card > summary::-webkit-details-marker { display: none; }
  /* Identitas Anime / Film: the summary line names the work, so a folded card still says what is set. */
  .identity-card > summary { flex-wrap: wrap; row-gap: 0; padding-block: .5rem; }
  .identity-card__summary { flex-basis: 100%; min-width: 0; padding-left: 1.4rem; overflow: hidden; color: var(--muted-foreground); font-size: .75rem; font-weight: 400; text-overflow: ellipsis; white-space: nowrap; }
  .identity-card__summary.is-empty { font-style: italic; }
  .identity-card[open] .identity-card__summary { display: none; }
  .output-choice { display: flex; width: 100%; min-height: 3rem; align-items: center; gap: .65rem; padding: .5rem .75rem; border: 1px solid var(--border); border-radius: .75rem; background: var(--card); color: var(--foreground); text-align: left; }
  .output-choice:hover { background: var(--muted); }
  .output-choice[aria-pressed="true"] { border-color: var(--foreground); box-shadow: inset 0 0 0 1px var(--foreground); }
  @media (prefers-reduced-motion: reduce) { .editor-spinner, .output-dot { animation: none !important; } }

</style>
