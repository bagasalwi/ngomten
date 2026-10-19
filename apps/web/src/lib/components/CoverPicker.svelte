<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { MAX_COVER_SECONDS, resolveCoverConfig, type OutputCoverConfig } from "@mokusocial/shared/src/output-cover";
  import Icon from "./Icon.svelte";

  /** `output.config.cover`; missing means automatic. */
  export let value: unknown = undefined;
  /** Source video URL for the frame preview; empty when the main media is not a video. */
  export let videoSrc = "";
  /** Known source duration in seconds (from the asset), refined once the preview loads. */
  export let duration = 0;
  export let contentId = "";
  /** Image assets of this content that can serve as an uploaded cover. */
  export let imageAssets: Array<{ id: string; storageKey: string; originalFilename?: string | null }> = [];
  /** Cover JPEG of the active render, if any. */
  export let renderedCover: { storageKey: string; originalFilename?: string | null } | null = null;

  const dispatch = createEventDispatcher<{ change: OutputCoverConfig }>();
  const modes = [
    { id: "auto", label: "Otomatis" },
    { id: "frame", label: "Pilih frame" },
    { id: "upload", label: "Unggah" },
  ] as const;

  $: cover = resolveCoverConfig(value);
  $: hasVideo = Boolean(videoSrc);
  $: maxSeconds = Math.min(Math.max(previewDuration || duration || 0, 0), MAX_COVER_SECONDS);
  $: frameTime = cover.mode === "frame" ? Math.min(cover.timeSeconds || 0, maxSeconds || MAX_COVER_SECONDS) : 0;
  /** An image uploaded in this session, shown until page data includes it. */
  let uploaded: { id: string; storageKey: string; originalFilename?: string | null } | null = null;
  $: coverAsset = cover.mode === "upload" ? (imageAssets.find((asset) => asset.id === cover.assetId) || (uploaded?.id === cover.assetId ? uploaded : null)) : null;

  let previewEl: HTMLVideoElement | null = null;
  let previewDuration = 0;
  let previewTime = 0;
  let isUploading = false;
  let uploadError = "";
  /** "Unggah" chosen while no image exists yet: the mode is saved once an image is picked. */
  let pendingUploadMode = false;

  // Keep the preview frame on the chosen time when the mode or saved value changes.
  $: if (previewEl && cover.mode === "frame" && Math.abs(previewEl.currentTime - frameTime) > 0.05) previewEl.currentTime = frameTime;

  function formatTime(seconds: number): string {
    const whole = Math.max(0, seconds);
    const minutes = Math.floor(whole / 60);
    return `${minutes}:${(whole - minutes * 60).toFixed(1).padStart(4, "0")}`;
  }

  function setMode(mode: OutputCoverConfig["mode"]) {
    if (mode === cover.mode && !pendingUploadMode) return;
    uploadError = "";
    pendingUploadMode = false;
    if (mode === "frame") dispatch("change", { mode, timeSeconds: Number(previewTime.toFixed(2)) });
    else if (mode === "upload") {
      const assetId = coverAsset?.id || imageAssets[0]?.id;
      // Without an image yet, wait for the upload before saving the mode.
      if (assetId) dispatch("change", { mode, assetId });
      else pendingUploadMode = true;
    } else dispatch("change", { mode: "auto" });
  }
  $: showUpload = cover.mode === "upload" || pendingUploadMode;
  $: activeMode = pendingUploadMode && cover.mode !== "upload" ? "upload" : cover.mode;

  function scrub(event: Event) {
    const seconds = (event.currentTarget as HTMLInputElement).valueAsNumber;
    previewTime = seconds;
    if (previewEl) previewEl.currentTime = seconds;
  }

  function commitFrame(event: Event) {
    dispatch("change", { mode: "frame", timeSeconds: Number((event.currentTarget as HTMLInputElement).valueAsNumber.toFixed(2)) });
  }

  async function upload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    isUploading = true;
    uploadError = "";
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`/api/content/${contentId}/assets`, { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "Gambar cover gagal diunggah.");
      uploaded = body.asset;
      pendingUploadMode = false;
      dispatch("change", { mode: "upload", assetId: body.asset.id });
    } catch (error) {
      uploadError = error instanceof Error ? error.message : "Gambar cover gagal diunggah.";
    } finally {
      isUploading = false;
      input.value = "";
    }
  }

  function chooseAsset(event: Event) {
    const assetId = (event.currentTarget as HTMLSelectElement).value;
    if (assetId) { pendingUploadMode = false; dispatch("change", { mode: "upload", assetId }); }
  }
</script>

<section class="ins-section" data-task="cover" aria-labelledby="reels-cover-heading">
  <div class="ins-heading"><h3 id="reels-cover-heading">Cover</h3><span class="text-muted-foreground text-xs">JPEG 1080 × 1920</span></div>
  <div class="seg" role="group" aria-label="Sumber cover">
    {#each modes as mode}
      <button type="button" aria-pressed={activeMode === mode.id} disabled={mode.id === "frame" && !hasVideo} title={mode.id === "frame" && !hasVideo ? "Pilih video sebagai media utama untuk memilih frame" : undefined} on:click={() => setMode(mode.id)}>{mode.label}</button>
    {/each}
  </div>

  <div class="cover-picker">
    <div class="cover-picker__frame" aria-hidden={activeMode !== "frame"}>
      {#if activeMode === "frame" && hasVideo}
        <!-- Live frame preview: the source video seeks with the slider. -->
        <video bind:this={previewEl} src={videoSrc} muted playsinline preload="auto" aria-label="Pratinjau frame cover"
          on:loadedmetadata={() => { previewDuration = previewEl?.duration || 0; if (previewEl) previewEl.currentTime = frameTime; previewTime = frameTime; }}></video>
      {:else if activeMode === "upload" && coverAsset}
        <img src="/api/storage/{coverAsset.storageKey}" alt="Gambar cover" />
      {:else if activeMode === "auto" && renderedCover}
        <img src="/api/storage/{renderedCover.storageKey}" alt="Cover hasil render terakhir" />
      {:else}
        <span class="cover-picker__empty"><Icon name="image" size={22} /></span>
      {/if}
    </div>

    <div class="cover-picker__controls">
      {#if activeMode === "auto"}
        <p class="text-muted-foreground text-xs">Frame pertama video hasil render dipakai sebagai cover.</p>
      {:else if activeMode === "frame"}
        <label class="ins-label">
          <span class="ins-label-row"><span>Waktu frame</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{formatTime(previewEl ? previewTime : frameTime)}</span></span>
          <input type="range" class="{ui.range}" aria-label="Waktu frame cover" min="0" max={maxSeconds || 1} step="0.1" value={frameTime} disabled={!maxSeconds} on:input={scrub} on:change={commitFrame} />
        </label>
        <p class="text-muted-foreground text-xs">Pratinjau dari video sumber. Cover diambil dari video hasil render pada detik yang sama.</p>
      {:else if showUpload}
        <label class={buttonVariants({ variant: "outline", class: "cover-picker__upload" })}>
          <Icon name="image" size={15} />{isUploading ? "Mengunggah…" : coverAsset ? "Ganti gambar" : "Unggah gambar"}
          <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" disabled={isUploading || !contentId} on:change={upload} />
        </label>
        {#if imageAssets.length > 0}
          <label class="ins-label">Atau pakai gambar yang ada
            <select class="{ui.select}" value={coverAsset?.id || ""} on:change={chooseAsset}>
              <option value="" disabled>Pilih gambar</option>
              {#each imageAssets as asset (asset.id)}<option value={asset.id}>{asset.originalFilename || asset.id}</option>{/each}
            </select>
          </label>
        {/if}
        <p class="text-muted-foreground text-xs">Gambar dipotong ke 9:16 dari tengah.</p>
        {#if uploadError}<p class="text-muted-foreground text-xs text-destructive" role="alert">{uploadError}</p>{/if}
      {/if}
      {#if renderedCover}
        <a class={buttonVariants({ variant: "outline", size: "sm", class: "cover-picker__download" })} href="/api/storage/{renderedCover.storageKey}?download=1&filename={encodeURIComponent(renderedCover.originalFilename || 'cover.jpg')}" download={renderedCover.originalFilename || "cover.jpg"}><Icon name="download" size={14} />Unduh cover</a>
      {/if}
    </div>
  </div>
</section>

<style>
  .cover-picker { display: grid; grid-template-columns: 6.5rem minmax(0, 1fr); gap: .75rem; align-items: start; }
  .cover-picker__frame { position: relative; overflow: hidden; aspect-ratio: 9 / 16; border: 1px solid var(--border); border-radius: .5rem; background: var(--muted); }
  .cover-picker__frame video, .cover-picker__frame img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .cover-picker__empty { display: grid; height: 100%; place-items: center; color: var(--muted-foreground); }
  .cover-picker__controls { display: grid; gap: .6rem; min-width: 0; }
  .cover-picker__upload { gap: .4rem; justify-self: start; cursor: pointer; }
  .cover-picker__download { gap: .35rem; justify-self: start; }
  @media (max-width: 767.98px) { .cover-picker__upload, .cover-picker :global(button) { min-height: 2.75rem; } }
</style>
