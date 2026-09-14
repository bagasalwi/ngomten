<script lang="ts">
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import { imageDesignForTemplate } from "@mokusocial/template-engine";
  import { invalidateAll } from "$app/navigation";
  import { onMount } from "svelte";
  import CanvaEditor from "$lib/components/CanvaEditor.svelte";
  import Icon from "$lib/components/Icon.svelte";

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
  $: socialAccounts = data.socialAccounts || [];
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
    } catch {
      // A transient polling failure should be retried on the next tick.
    } finally {
      pollInFlight = false;
    }
  }

  onMount(() => {
    existingSourceNotice = new URLSearchParams(window.location.search).get("existing") === "1";
    void refreshContentState();
    const refreshTimer = window.setInterval(async () => {
      if (!isAutoProcessing) return;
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
      publishError = error?.message || "Retry gagal dijadwalkan.";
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
  $: canPublish = currentOutput?.status === "rendered";
  $: currentSlides = (data.slides || []).filter((s) => s.outputId === selectedOutputId).sort((a, b) => a.position - b.position);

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

  function slideImageUrl(slide: any): string {
    const value = slide?.content?.image;
    if (!value) return "";
    if (String(value).startsWith("http") || String(value).startsWith("/")) return value;
    const asset = assets.find((item) => item.id === value);
    return asset ? `/api/storage/${asset.storageKey}` : value;
  }

  // Modal States
  let showCreateOutputModal = false;
  let newOutputType: "carousel" | "video" = "video";
  let newOutputName = "";
  let newOutputTemplate = "tmpl_mokultur_white_reels";

  let showAssetPickerModal = false;
  let isRendering = false;
  let renderStatusMessage = "";

  // Caption Tab States
  let captionContext = data.content?.context || data.content?.sourceText || "";
  let captionTrigger = `MOKULTUR CAPTION ${data.content?.title || ""}`;
  let captionCustomNotes = "Fokus pada poin berita terbaru, berikan ringkasan penting, dan ajak audiens memberikan opini.";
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

  async function handleSaveOutputConfig(newConfig: any) {
    if (!currentOutput) return;
    await fetch(`/api/outputs/${currentOutput.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config: newConfig }),
    });
    await invalidateAll();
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

  async function handleAddSlide(slideType: string) {
    if (!currentOutput) return;
    const res = await fetch(`/api/outputs/${currentOutput.id}/slides`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateSlideType: slideType }),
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

  async function handleDeleteSlide(slideId: string) {
    if (currentSlides.length <= 1) {
      alert("A carousel output must have at least 1 slide.");
      return;
    }
    const res = await fetch(`/api/slides/${slideId}`, { method: "DELETE" });
    if (res.ok) {
      await invalidateAll();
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

  async function handleUpdateSlideContent() {
    if (!currentSlide) return;
    await fetch(`/api/slides/${currentSlide.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: currentSlide.content }),
    });
  }

  async function handleRenderOutput() {
    if (!currentOutput) return;
    isRendering = true;
    renderStatusMessage = `Memulai render ${currentOutput.type}...`;

    try {
      const res = await fetch(`/api/outputs/${currentOutput.id}/render`, {
        method: "POST",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        renderStatusMessage = `Render gagal dijadwalkan: ${err.message || "Unknown error"}`;
        isRendering = false;
        return;
      }

      renderStatusMessage = "Sedang memproses video & typography overlay 1080x1920 (FFmpeg)...";

      // Keep polling until the worker reaches a terminal render status.
      while (true) {
        await new Promise((r) => setTimeout(r, 1500));
        const checkRes = await fetch(`/api/outputs/${currentOutput.id}`);
        if (checkRes.ok) {
          const data = await checkRes.json();
          if (data.output?.status === "rendered") {
            renderStatusMessage = "Video MP4 berhasil dirender & siap di-publish!";
            await invalidateAll();
            break;
          } else if (data.output?.status === "failed") {
            renderStatusMessage = "Render video gagal diproses oleh sistem.";
            await invalidateAll();
            break;
          }
        }
      }
    } catch (err: any) {
      renderStatusMessage = `Render failed: ${err.message}`;
    } finally {
      isRendering = false;
      setTimeout(() => (renderStatusMessage = ""), 6000);
    }
  }

  // --- Caption Actions ---
  async function handleGenerateCaption() {
    isGeneratingCaption = true;
    try {
      const res = await fetch(`/api/content/${content.id}/captions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: captionContext,
          trigger: captionTrigger,
          customNotes: captionCustomNotes,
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

<div class="space-y-6">
  <!-- Notifications -->
  {#if existingSourceNotice}
    <div class="flex items-start justify-between gap-4 rounded-xl border border-neutral-300 bg-neutral-100 p-4 text-sm text-neutral-800 dark:border-white/20 dark:bg-white/10 dark:text-slate-200" role="status">
      <span>Source ini sudah memiliki content. Workspace existing dibuka tanpa membuat duplikat.</span>
      <button on:click={() => (existingSourceNotice = false)} class="shrink-0 text-neutral-500 hover:text-black dark:hover:text-white" aria-label="Tutup pemberitahuan">&times;</button>
    </div>
  {/if}

  {#if isAutoProcessing}
    <div class="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-4 text-sm text-neutral-700 dark:border-white/10 dark:bg-[#12151C] dark:text-slate-300" role="status" aria-live="polite">
      <span class="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"></span>
      <div>
        <p class="font-semibold text-neutral-900 dark:text-white">Menyiapkan content…</p>
        <p class="mt-0.5 text-xs text-neutral-500 dark:text-slate-400">Source sedang diproses, AI Caption dibuat, dan Studio &amp; Reels akan muncul otomatis jika video ditemukan.</p>
      </div>
    </div>
  {:else if content.contentStatus === "caption_failed"}
    <div class="flex flex-col gap-3 rounded-xl border border-neutral-300 bg-neutral-100 p-4 text-sm text-neutral-800 dark:border-white/20 dark:bg-white/10 dark:text-slate-200 sm:flex-row sm:items-center sm:justify-between" role="alert">
      <div>
        <p class="font-semibold text-neutral-900 dark:text-white">AI Caption belum berhasil dibuat.</p>
        <p class="mt-0.5 text-xs text-neutral-600 dark:text-slate-400">Studio tetap tersedia untuk source video. Coba ulang untuk menyinkronkan headline dan copyright AI.</p>
      </div>
      <button on:click={retryPreparation} disabled={isRetryingPreparation} class="btn-primary shrink-0 text-sm disabled:opacity-60">
        {isRetryingPreparation ? "Menjadwalkan…" : "Retry AI Caption"}
      </button>
    </div>
  {/if}

  {#if publishSuccess}
    <div class="bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 p-4 rounded-xl text-xs flex items-center justify-between shadow-2xs">
      <div class="flex items-center gap-2">
        <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
        <span class="font-bold">{publishSuccess}</span>
      </div>
      <button on:click={() => (publishSuccess = "")} class="text-neutral-400 hover:text-neutral-700 dark:hover:text-white transition-colors">&times;</button>
    </div>
  {/if}

  {#if publishError}
    <div class="bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 p-4 rounded-xl text-xs flex items-center justify-between shadow-2xs">
      <div class="flex items-center gap-2">
        <span class="w-2 h-2 rounded-full bg-red-500"></span>
        <span class="font-bold">{publishError}</span>
      </div>
      <button on:click={() => (publishError = "")} class="text-neutral-400 hover:text-neutral-700 dark:hover:text-white transition-colors">&times;</button>
    </div>
  {/if}

  <!-- Content Workspace Header -->
  <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
    <div class="space-y-2">
      <div class="flex items-center gap-2 flex-wrap">
        <a href="/content" class="text-xs text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white font-medium transition-colors flex items-center gap-1">
          <span>&larr; Content</span>
        </a>
        <span class="text-xs text-neutral-300 dark:text-neutral-700">/</span>
        <span class="text-xs font-mono text-neutral-500 dark:text-neutral-400 font-semibold">{content.id}</span>
        <span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-neutral-100 dark:bg-white/5 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-white/10">
          {content.sourceType}
        </span>
        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider {getStatusClass(content.contentStatus)}">
          {content.contentStatus}
        </span>
        <span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-neutral-100 dark:bg-white/10 text-neutral-800 dark:text-neutral-200 border border-neutral-300 dark:border-white/20">
          Zero-Approval Ready
        </span>
      </div>
      <h1 class="text-2xl lg:text-3xl font-black text-neutral-900 dark:text-white tracking-tight leading-tight">{content.title}</h1>
      {#if content.sourceUrl}
        <p class="text-xs font-mono text-neutral-500 dark:text-neutral-400 truncate max-w-2xl">
          Source: <a href={content.sourceUrl} target="_blank" rel="noreferrer" class="text-neutral-800 dark:text-neutral-300 underline hover:text-black dark:hover:text-white transition-colors">{content.sourceUrl}</a>
        </p>
      {/if}
    </div>

    <!-- 1-Click Direct Post Actions (No Approval Barrier) -->
    <div class="flex items-center gap-2 flex-wrap shrink-0">
      <button
        on:click={() => handleQuickPublish("instagram")}
        disabled={isPublishing || !canPublish}
        class="bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-2 transition-all shadow-xs disabled:opacity-50"
        title="Post ke Instagram Reels secara instan"
      >
        <Icon name="instagram" size={14} />
        <span>Publish IG</span>
      </button>

      <button
        on:click={() => handleQuickPublish("tiktok")}
        disabled={isPublishing || !canPublish}
        class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/10 dark:hover:bg-white/15 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-2 transition-all disabled:opacity-50"
        title="Post ke TikTok secara instan"
      >
        <Icon name="tiktok" size={14} class="text-neutral-800 dark:text-neutral-200" />
        <span>Publish TikTok</span>
      </button>

      <button
        on:click={() => handleQuickPublish("facebook")}
        disabled={isPublishing || !canPublish}
        class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/10 dark:hover:bg-white/15 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-2 transition-all disabled:opacity-50"
        title="Post ke Facebook secara instan"
      >
        <Icon name="facebook" size={14} class="text-neutral-800 dark:text-neutral-200" />
        <span>Publish FB</span>
      </button>

      <button on:click={() => (showCreateOutputModal = true)} class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-2 transition-all">
        <Icon name="plus" size={14} />
        <span>Output Baru</span>
      </button>
    </div>
  </div>

  <!-- Workspace Navigation Tabs -->
  <div class="flex items-center gap-1.5 border-b border-neutral-200 dark:border-white/10 pb-px overflow-x-auto">
    {#each [
      { id: 'outputs', label: `Studio & Reels (${outputs.length})`, icon: 'templates' },
      { id: 'caption', label: `AI Caption (${captions.length})`, icon: 'captions' },
      { id: 'overview', label: 'Overview', icon: 'dashboard' },
      { id: 'source', label: 'Source & Assets', icon: 'inbox' },
      { id: 'publishing', label: `Publishing (${publications.length})`, icon: 'publishing' },
      { id: 'activity', label: `Activity (${auditLogs.length})`, icon: 'clock' }
    ] as tab}
      <button
        class="px-4 py-2.5 text-xs font-bold transition-all border-b flex items-center gap-2 whitespace-nowrap rounded-t-lg {
          activeTab === tab.id
            ? 'border-black dark:border-white text-black dark:text-white bg-neutral-100 dark:bg-white/[0.08]'
            : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-50 dark:hover:bg-white/[0.02]'
        }"
        on:click={() => (activeTab = tab.id as any)}
      >
        <Icon name={tab.icon} size={14} class="opacity-80" />
        <span>{tab.label}</span>
      </button>
    {/each}
  </div>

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
                  <span class="font-bold text-neutral-900 dark:text-white truncate mr-2">{out.name}</span>
                  <span class="uppercase text-[9px] px-2 py-0.5 rounded font-bold shrink-0 {getStatusClass(out.status)}">{out.status}</span>
                </div>
              {/each}
            {/if}
          </div>
        </div>

        <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-3 shadow-xs">
          <span class="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Publishing Status</span>
          <div class="text-xs space-y-2.5">
            <div class="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-[#0B0D11]">
              <span class="text-neutral-500 dark:text-neutral-400 font-medium">Mode Persetujuan:</span>
              <span class="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                <span>✓ Zero-Approval Ready</span>
              </span>
            </div>
            <div class="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-[#0B0D11]">
              <span class="text-neutral-500 dark:text-neutral-400 font-medium">Rencana Publikasi:</span>
              <span class="font-bold text-neutral-900 dark:text-white font-mono">{publications.length} riwayat</span>
            </div>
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
    <div class="space-y-6">
      <!-- Output Selector Tabs -->
      <div class="flex items-center justify-between border-b border-neutral-200 dark:border-white/10 pb-3 gap-2">
        <div class="flex items-center gap-2 overflow-x-auto">
          {#each outputs as out}
            <button
              class="px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 {
                selectedOutputId === out.id
                  ? 'bg-black text-white dark:bg-white dark:text-black shadow-xs'
                  : 'bg-white dark:bg-[#12151C] text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white border border-neutral-200 dark:border-white/10 hover:bg-neutral-50 dark:hover:bg-white/5'
              }"
              on:click={() => (selectedOutputId = out.id)}
            >
              <Icon name={out.type === 'carousel' ? 'assets' : 'film'} size={13} class={selectedOutputId === out.id ? 'text-white dark:text-black' : 'text-neutral-400 dark:text-neutral-500'} />
              <span>{out.name}</span>
              <span class="text-[9px] uppercase px-1.5 py-0.5 rounded font-bold {getStatusClass(out.status)}">{out.status}</span>
            </button>
          {/each}
        </div>

        <button on:click={() => (showCreateOutputModal = true)} class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition-all shrink-0">
          <Icon name="plus" size={13} />
          <span>Add Output</span>
        </button>
      </div>

      {#if currentOutput}
        <!-- CAROUSEL STUDIO -->
        {#if currentOutput.type === "carousel"}
          <div class="space-y-6">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <!-- Left: Carousel Slide List & Actions -->
              <div class="lg:col-span-3 space-y-4">
                <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-xs">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Slides ({currentSlides.length})</span>
                    <button
                      on:click={handleAddSlide}
                      class="text-[11px] font-bold text-black dark:text-white hover:underline flex items-center gap-1 transition-colors"
                    >
                      <Icon name="plus" size={12} />
                      <span>Slide</span>
                    </button>
                  </div>

                  <div class="space-y-2">
                    {#each currentSlides as s, idx}
                      <div
                        role="button"
                        tabindex="0"
                        class="p-3 rounded-xl border text-xs flex items-center justify-between transition-all cursor-pointer {
                          selectedSlideId === s.id
                            ? 'border-black dark:border-white bg-neutral-100 dark:bg-white/10 font-bold text-black dark:text-white shadow-2xs'
                            : 'border-neutral-200 dark:border-white/5 bg-neutral-50 dark:bg-[#0B0D11] text-neutral-700 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-white/20'
                        }"
                        on:click={() => (selectedSlideId = s.id)}
                        on:keydown={(e) => { if (e.key === 'Enter') selectedSlideId = s.id; }}
                      >
                        <div class="truncate flex-1">
                          <span class="text-neutral-400 font-mono mr-1">#{s.position}</span>
                          <span class="capitalize font-bold">{s.templateSlideType}</span>
                          <div class="text-[11px] text-neutral-500 dark:text-neutral-400 font-normal truncate mt-0.5">
                            {s.content?.title || s.content?.heading || s.content?.quote || s.content?.cta || "Slide"}
                          </div>
                        </div>
                        <div class="flex items-center gap-1">
                          {#if idx > 0}
                            <button type="button" on:click|stopPropagation={() => handleMoveSlide(idx, "up")} class="px-1 text-neutral-400 hover:text-black dark:hover:text-white">&uarr;</button>
                          {/if}
                          {#if idx < currentSlides.length - 1}
                            <button type="button" on:click|stopPropagation={() => handleMoveSlide(idx, "down")} class="px-1 text-neutral-400 hover:text-black dark:hover:text-white">&darr;</button>
                          {/if}
                          <button type="button" on:click|stopPropagation={() => handleDeleteSlide(s.id)} class="px-1 text-neutral-400 hover:text-red-500">&times;</button>
                        </div>
                      </div>
                    {/each}
                  </div>
                </div>
              </div>

              <!-- Center: Slide Form Editor -->
              <div class="lg:col-span-5 space-y-4">
                {#if currentSlide}
                  <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-4 shadow-xs">
                    <div class="flex items-center justify-between border-b border-neutral-200 dark:border-white/10 pb-3">
                      <div>
                        <span class="text-xs text-neutral-500 dark:text-neutral-400 font-mono">Editing Slide #{currentSlide.position}</span>
                        <h3 class="text-sm font-bold text-neutral-900 dark:text-white uppercase tracking-wider">Type: {currentSlide.templateSlideType}</h3>
                      </div>
                      <button on:click={handleRenderOutput} disabled={isRendering} class="bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 transition-all shadow-xs">
                        {#if isRendering}
                          <div class="w-3.5 h-3.5 border-2 border-neutral-400 border-t-white rounded-full animate-spin"></div>
                          <span>Rendering...</span>
                        {:else}
                          <Icon name="assets" size={14} />
                          <span>{currentOutput?.config?.imageMode === 'single' ? 'Render Gambar' : 'Render Carousel'}</span>
                        {/if}
                      </button>
                    </div>

                    {#if renderStatusMessage}
                      <div class="p-3 rounded-xl bg-neutral-100 dark:bg-white/5 border border-neutral-200 dark:border-white/10 text-xs text-center font-mono text-neutral-800 dark:text-neutral-200">
                        {renderStatusMessage}
                      </div>
                    {/if}

                  <!-- Template-driven fields -->
                  {#if currentSlide.templateSlideType === "cover"}
                    <div class="space-y-3 text-xs">
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Badge</label>
                        <input type="text" bind:value={currentSlide.content.badge} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Title</label>
                        <input type="text" bind:value={currentSlide.content.title} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white font-bold focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Subtitle</label>
                        <textarea rows="2" bind:value={currentSlide.content.subtitle} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"></textarea>
                      </div>
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Background Image URL</label>
                        <div class="flex gap-2">
                          <input type="text" bind:value={currentSlide.content.image} on:input={handleUpdateSlideContent} placeholder="https://... or select asset" class="flex-1 bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white font-mono text-[11px] focus:outline-none focus:border-black dark:focus:border-white" />
                          <button type="button" on:click={() => (showAssetPickerModal = true)} class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3 py-2 rounded-xl transition-all">Select Asset</button>
                        </div>
                      </div>
                    </div>

                  {:else if currentSlide.templateSlideType === "textImage"}
                    <div class="space-y-3 text-xs">
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Heading</label>
                        <input type="text" bind:value={currentSlide.content.heading} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white font-bold focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Body Text</label>
                        <textarea rows="4" bind:value={currentSlide.content.body} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white leading-relaxed focus:outline-none focus:border-black dark:focus:border-white"></textarea>
                      </div>
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Slide Image URL</label>
                        <div class="flex gap-2">
                          <input type="text" bind:value={currentSlide.content.image} on:input={handleUpdateSlideContent} placeholder="https://... or select asset" class="flex-1 bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white font-mono text-[11px] focus:outline-none focus:border-black dark:focus:border-white" />
                          <button type="button" on:click={() => (showAssetPickerModal = true)} class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3 py-2 rounded-xl transition-all">Select Asset</button>
                        </div>
                      </div>
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Source Attribution</label>
                        <input type="text" bind:value={currentSlide.content.source} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                    </div>

                  {:else if currentSlide.templateSlideType === "quote"}
                    <div class="space-y-3 text-xs">
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Quote</label>
                        <textarea rows="3" bind:value={currentSlide.content.quote} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white italic focus:outline-none focus:border-black dark:focus:border-white"></textarea>
                      </div>
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Author / Speaker</label>
                        <input type="text" bind:value={currentSlide.content.author} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white font-bold focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Context / Work Title</label>
                        <input type="text" bind:value={currentSlide.content.note} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                    </div>

                  {:else if currentSlide.templateSlideType === "closing"}
                    <div class="space-y-3 text-xs">
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Call to Action</label>
                        <textarea rows="2" bind:value={currentSlide.content.cta} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"></textarea>
                      </div>
                      <div>
                        <label class="block font-semibold text-neutral-700 dark:text-neutral-300 mb-1">Social Handle</label>
                        <input type="text" bind:value={currentSlide.content.handle} on:input={handleUpdateSlideContent} class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-2.5 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white" />
                      </div>
                    </div>
                  {/if}
                </div>
              {/if}
            </div>

            {#if currentSlide && imageDesignForTemplate(currentOutput?.templateId)}
              <div class="lg:col-span-7 rounded-xl border border-neutral-200 p-4 dark:border-white/10 space-y-3">
                <p class="text-xs text-neutral-500">Judul: **tebal** dan *miring*. Pilih aset milik konten ini.</p>
                <label class="block text-sm">Gambar utama
                  <select class="input w-full" bind:value={currentSlide.content.image} on:change={handleUpdateSlideContent}>
                    <option value="">Pilih gambar</option>
                    {#each assets.filter((a: any) => a.type === 'image') as asset}<option value={asset.id}>{asset.originalFilename || asset.id}</option>{/each}
                  </select>
                </label>
                {#if imageDesignForTemplate(currentOutput?.templateId) === 'spotlight'}
                  <label class="block text-sm">Foto inset (opsional)
                    <select class="input w-full" bind:value={currentSlide.content.secondaryImage} on:change={handleUpdateSlideContent}>
                      <option value="">Tanpa inset</option>
                      {#each assets.filter((a: any) => a.type === 'image') as asset}<option value={asset.id}>{asset.originalFilename || asset.id}</option>{/each}
                    </select>
                  </label>
                {/if}
                {#each ['cropX', 'cropY', ...(currentSlide.content.secondaryImage ? ['secondaryCropX', 'secondaryCropY'] : [])] as key}
                  <label class="block text-xs">{key.startsWith('secondary') ? 'Inset' : 'Gambar utama'} — posisi {key.endsWith('X') ? 'horizontal' : 'vertikal'}
                    <input type="range" min="0" max="100" value={currentSlide.content[key] ?? 50} on:input={(e) => { currentSlide.content[key] = Number(e.currentTarget.value); handleUpdateSlideContent(); }} class="w-full" />
                  </label>
                {/each}
              </div>
            {/if}
            <!-- Right 5 Cols: Live Slide Preview in 1080x1350 Mokultur Style -->
            <div class="lg:col-span-5 space-y-4">
              <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-5 shadow-xs space-y-3">
                <div class="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                  <span class="font-bold uppercase tracking-wider text-neutral-900 dark:text-white">Live Render Preview</span>
                  <span class="font-mono">1080 &times; 1350 (4:5)</span>
                </div>

                <!-- Styled Preview Sandbox -->
                <div class="aspect-[4/5] w-full rounded-xl {currentOutput?.templateId === 'tmpl_mokultur_white_images' ? 'bg-white text-black' : 'bg-[#0C0E12] text-white'} border border-neutral-200 dark:border-white/10 p-6 flex flex-col justify-between relative shadow-xl overflow-hidden select-none">
                  {#if currentSlide}
                    {#if imageDesignForTemplate(currentOutput?.templateId)}
                      <div class="absolute inset-0">
                        <EditorialPreview input={{
                          design: imageDesignForTemplate(currentOutput?.templateId)!,
                          headline: currentSlide.content.title || currentSlide.content.heading,
                          category: currentSlide.content.badge, source: currentSlide.content.source,
                          imageUrl: slideImageUrl(currentSlide),
                          secondaryImageUrl: slideImageUrl({ content: { image: currentSlide.content.secondaryImage } }),
                          cropX: currentSlide.content.cropX, cropY: currentSlide.content.cropY,
                          secondaryCropX: currentSlide.content.secondaryCropX, secondaryCropY: currentSlide.content.secondaryCropY,
                        }} />
                      </div>
                    {:else if currentSlide.templateSlideType === "cover"}
                      <div class="flex items-center justify-between text-[11px] font-bold tracking-widest text-slate-400 border-b border-white/10 pb-3">
                        <span class="bg-[#F1FF32] text-black font-bold px-2 py-0.5 rounded text-[9px]">{currentSlide.content.badge || "MOKULTUR"}</span>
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
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- VIDEO / NEWS STUDIO (Canva-style Editor) -->
        {:else if currentOutput.type === "video"}
          <CanvaEditor
            {content}
            output={currentOutput}
            {assets}
            {captions}
            caption={currentCaption}
            onSave={handleSaveOutputConfig}
            onRender={handleRenderOutput}
            {isRendering}
            renderMessage={renderStatusMessage}
          />
        {/if}

        <!-- Integrated AI Caption Preview & Direct 1-Click Publishing -->
        {#if currentCaption}
          <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-4 shadow-xs">
            <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-neutral-200 dark:border-white/10 pb-3">
              <div class="flex items-center gap-2">
                <Icon name="captions" size={16} class="text-black dark:text-white" />
                <h3 class="text-sm font-bold text-neutral-900 dark:text-white">AI-Generated Caption</h3>
                <span class="bg-neutral-100 dark:bg-white/10 border border-neutral-200 dark:border-white/20 text-neutral-800 dark:text-neutral-200 text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase">
                  Siap Posting
                </span>
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  on:click={copyCaption}
                  class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-all"
                >
                  <Icon name="copy" size={13} />
                  <span>{copyFeedback ? "✓ Tersalin!" : "Salin Caption"}</span>
                </button>
                <button
                  type="button"
                  on:click={() => (activeTab = "caption")}
                  class="text-xs text-neutral-500 dark:text-neutral-400 hover:text-black dark:hover:text-white underline ml-2 transition-colors"
                >
                  Edit / Regenerate &rarr;
                </button>
              </div>
            </div>

            <div class="bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 rounded-xl p-4 font-mono text-xs text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
              {currentCaption.renderedContent}
            </div>

            <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2">
              <span class="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Publish langsung ke media sosial tanpa approval:</span>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  on:click={() => handleQuickPublish("instagram")}
                  disabled={isPublishing}
                  class="bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all shadow-xs disabled:opacity-50"
                >
                  <Icon name="instagram" size={13} />
                  <span>Publish ke Instagram</span>
                </button>
                <button
                  type="button"
                  on:click={() => handleQuickPublish("tiktok")}
                  disabled={isPublishing}
                  class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/10 dark:hover:bg-white/15 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all disabled:opacity-50"
                >
                  <Icon name="tiktok" size={13} class="text-neutral-800 dark:text-neutral-200" />
                  <span>Publish ke TikTok</span>
                </button>
                <button
                  type="button"
                  on:click={() => handleQuickPublish("facebook")}
                  disabled={isPublishing}
                  class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/10 dark:hover:bg-white/15 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-all disabled:opacity-50"
                >
                  <Icon name="facebook" size={13} class="text-neutral-800 dark:text-neutral-200" />
                  <span>Publish ke Facebook</span>
                </button>
              </div>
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
            class="bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 transition-all shadow-xs shrink-0 disabled:opacity-50"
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
                class="text-[10px] bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 border border-neutral-200 dark:border-white/10 px-2.5 py-1 rounded-lg text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white font-medium transition-all"
              >
                + Berita Cepat
              </button>
              <button
                type="button"
                on:click={() => (captionCustomNotes = "Bahas detail visual, atmosfer melankolis, dan refleksi filosofis terhadap karya.")}
                class="text-[10px] bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 border border-neutral-200 dark:border-white/10 px-2.5 py-1 rounded-lg text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white font-medium transition-all"
              >
                + Sinema Mendalam
              </button>
              <button
                type="button"
                on:click={() => (captionCustomNotes = "Tulis dengan gaya santai tapi kritis, soroti pro-kontra di komunitas.")}
                class="text-[10px] bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 border border-neutral-200 dark:border-white/10 px-2.5 py-1 rounded-lg text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white font-medium transition-all"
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
          <div class="flex items-center justify-between border-b border-neutral-200 dark:border-white/10 pb-3">
            <div class="flex items-center gap-3">
              <span class="text-xs font-bold text-neutral-900 dark:text-white uppercase">Caption Version #{captions.length - activeCaptionIndex}</span>
              <span class="text-[11px] text-neutral-400">{new Date(currentCaption.createdAt).toLocaleString()}</span>
              <span class="bg-neutral-100 dark:bg-white/10 text-neutral-800 dark:text-neutral-200 border border-neutral-200 dark:border-white/20 text-[10px] px-2 py-0.5 rounded font-mono font-bold uppercase">AI Caption</span>
            </div>

            <div class="flex items-center gap-2">
              {#if isEditingCaption}
                <button on:click={handleSaveCaptionEdit} class="bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold px-3 py-1.5 rounded-xl transition-all shadow-xs">Save Changes</button>
                <button on:click={() => (isEditingCaption = false)} class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3 py-1.5 rounded-xl transition-all">Cancel</button>
              {:else}
                <button on:click={() => (isEditingCaption = true)} class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3 py-1.5 rounded-xl transition-all">Edit Caption</button>
                <button
                  on:click={copyCaption}
                  class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-all"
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
        <div class="bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 p-4 rounded-xl text-xs flex items-center justify-between shadow-2xs">
          <span>{publishError}</span>
          <button on:click={() => (publishError = "")} class="text-neutral-400 hover:text-neutral-700 dark:hover:text-white transition-colors">&times;</button>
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
              class="p-4 rounded-xl border text-left transition-all {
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

        <div class="flex items-center justify-between border-t border-neutral-200 dark:border-white/10 pt-4">
          <div class="text-xs text-neutral-500 dark:text-neutral-400">
            Target Output: <span class="text-neutral-900 dark:text-white font-bold">{currentOutput?.name || "None selected"}</span>
          </div>

          <button
            on:click={handlePublish}
            disabled={isPublishing}
            class="bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 transition-all shadow-xs disabled:opacity-50"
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
              <div class="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 flex items-center justify-between text-xs">
                <div>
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
            <div class="p-3 rounded-xl bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/10 flex items-center justify-between text-xs">
              <div class="flex items-center gap-3">
                <span class="font-mono text-neutral-900 dark:text-white font-bold bg-neutral-200/60 dark:bg-white/10 px-2 py-0.5 rounded text-[11px]">{log.eventType}</span>
                <span class="text-neutral-600 dark:text-neutral-300">{log.entityType} ({log.entityId})</span>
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
              class="p-3 rounded-xl border text-center flex items-center justify-center gap-1.5 transition-all {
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
              class="p-3 rounded-xl border text-center flex items-center justify-center gap-1.5 transition-all {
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
            {#if newOutputType === 'carousel'}
              <option value="mokultur-editorial-v1">Mokultur Editorial V1 (1080x1350)</option>
              <option value="tmpl_mokultur_white_images">Mokultur Classic White Images (1080x1350)</option>
              <option value="tmpl_mokultur_spotlight_images">Pop Culture Spotlight Images (1080x1350)</option>
            {:else}
              <option value="tmpl_mokultur_white_reels">Mokultur Classic White Reels (1080x1920)</option>
              <option value="tmpl_pop_culture_spotlight_reels">Pop Culture Spotlight Reels (1080x1920)</option>
              <option value="tmpl_culture_collage_reels">Culture Collage Reels (1080x1920)</option>
              <option value="berita-headline-atas">Mokultur Headline Atas (Dark)</option>
              <option value="mokultur-reel-v1">Mokultur Reel V1 (1080x1920)</option>
            {/if}
          </select>
        </div>
      </div>

      <div class="flex items-center justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-white/10">
        <button on:click={() => (showCreateOutputModal = false)} class="bg-neutral-100 hover:bg-neutral-200 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white border border-neutral-200 dark:border-white/10 text-xs font-bold px-3.5 py-2 rounded-xl transition-all">Cancel</button>
        <button on:click={handleCreateOutput} class="bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 text-xs font-bold px-4 py-2 rounded-xl transition-all shadow-xs">Create Output</button>
      </div>
    </div>
  </div>
{/if}

<!-- Modal: Asset Picker -->
{#if showAssetPickerModal}
  <div class="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl text-neutral-900 dark:text-white">
      <div class="flex items-center justify-between border-b border-neutral-200 dark:border-white/10 pb-3">
        <h3 class="text-sm font-bold text-neutral-900 dark:text-white">Select Content Asset</h3>
        <button on:click={() => (showAssetPickerModal = false)} class="text-neutral-400 hover:text-black dark:hover:text-white transition-colors">&times;</button>
      </div>

      {#if assets.length === 0}
        <p class="text-xs text-neutral-400 py-8 text-center">No media assets in this content.</p>
      {:else}
        <div class="grid grid-cols-3 gap-3 max-h-80 overflow-y-auto p-1">
          {#each assets as ast}
            <button
              type="button"
              class="border border-neutral-200 dark:border-white/10 rounded-xl overflow-hidden bg-neutral-50 dark:bg-[#0B0D11] hover:border-black dark:hover:border-white transition-all text-left shadow-2xs"
              on:click={() => {
                if (currentSlide) {
                  currentSlide.content.image = `/api/storage/${ast.storageKey}`;
                  handleUpdateSlideContent();
                }
                showAssetPickerModal = false;
              }}
            >
              <div class="h-24 bg-neutral-200 dark:bg-black/40 overflow-hidden">
                <img src="/api/storage/{ast.storageKey}" alt={ast.originalFilename || "Asset"} class="w-full h-full object-cover" />
              </div>
              <div class="p-2 text-[10px] font-mono truncate text-neutral-800 dark:text-neutral-200">
                {ast.originalFilename || ast.id}
              </div>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </div>
{/if}
