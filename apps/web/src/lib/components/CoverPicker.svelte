<script lang="ts">
  import { clockLabel } from "$lib/playback-time";
  import ImageSearch from "./editor/ImageSearch.svelte";
  import { findWebImages, importWebImage } from "$lib/image-search";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { MAX_COVER_SECONDS, resolveCoverConfig, type OutputCoverConfig } from "@ngomten/shared/src/output-cover";
  import Icon from "./Icon.svelte";
  import { uploadContentAsset } from "$lib/upload";
  import ScaledPreview from "./ScaledPreview.svelte";
  import EditorialPreview from "./EditorialPreview.svelte";
  import { STIKER_FIELD_LABELS, STIKER_RUBRIKS, BINCANG_FIELD_LABELS, bincangLayoutFor, familyPageEditor, familyTemplate, reelsCoverDesign, reelsCoverNeedsPhoto, reelsCoverStyle, type BincangFotoLayout } from "@ngomten/template-engine";

  /** `output.config.cover`; missing means automatic. */
  export let value: unknown = undefined;
  /** Source video URL for the frame preview; empty when the main media is not a video. */
  export let videoSrc = "";
  /** Known source duration in seconds (from the asset), refined once the preview loads. */
  export let duration = 0;
  /** Potong video: the kept part of the source video (seconds); frames are picked inside it. */
  export let range: { start: number; end: number } | null = null;
  export let contentId = "";
  /** Image assets of this content that can serve as an uploaded cover. */
  export let imageAssets: Array<{ id: string; storageKey: string; originalFilename?: string | null }> = [];
  /** Cover JPEG of the active render, if any. */
  export let renderedCover: { storageKey: string; originalFilename?: string | null } | null = null;
  /** Cover designs active in the workspace (Bincang's Reels covers); none hides "Desain". */
  export let coverTemplates: Array<{ id: string; name: string; logoScale?: number }> = [];
  /** The Reel's main media (its source video frames feed a design's photo). */
  export let sourceAsset: { id: string; type: string } | null = null;
  /** The content's title: a new design starts with it. */
  export let contentTitle = "";

  const dispatch = createEventDispatcher<{ change: OutputCoverConfig }>();
  $: modes = [
    { id: "auto", label: "Otomatis" },
    { id: "frame", label: "Pilih frame" },
    { id: "upload", label: "Unggah" },
    ...(coverTemplates.length || cover.mode === "design" ? [{ id: "design", label: "Desain" }] : []),
  ] as Array<{ id: OutputCoverConfig["mode"]; label: string }>;

  $: cover = resolveCoverConfig(value);
  $: hasVideo = Boolean(videoSrc);
  $: minSeconds = range?.start ?? 0;
  $: maxSeconds = range ? range.end : Math.min(Math.max(previewDuration || duration || 0, 0), MAX_COVER_SECONDS);
  $: frameTime = cover.mode === "frame" ? Math.max(minSeconds, Math.min(cover.timeSeconds || 0, maxSeconds || MAX_COVER_SECONDS)) : 0;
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

  function setMode(mode: OutputCoverConfig["mode"]) {
    if (mode === cover.mode && !pendingUploadMode) return;
    uploadError = "";
    pendingUploadMode = false;
    if (mode === "frame") dispatch("change", { mode, timeSeconds: Number(Math.max(minSeconds, previewTime).toFixed(2)) });
    else if (mode === "upload") {
      const assetId = coverAsset?.id || imageAssets[0]?.id;
      // Without an image yet, wait for the upload before saving the mode.
      if (assetId) dispatch("change", { mode, assetId });
      else pendingUploadMode = true;
    } else if (mode === "design") {
      dispatch("change", {
        mode, templateId: coverTemplates[0]?.id, ...coverLogo(coverTemplates[0]?.id), title: contentTitle.slice(0, 120), badge: "", subtitle: "",
        ...(sourceAsset ? { assetId: sourceAsset.id } : imageAssets[0] ? { assetId: imageAssets[0].id } : {}),
        ...(sourceAsset?.type === "video" ? { timeSeconds: Number(Math.max(minSeconds, previewTime).toFixed(2)) } : {}),
      });
    } else dispatch("change", { mode: "auto" });
  }

  /** The logo at the size the workspace gave this cover design (Template → Ukuran logo). */
  const coverLogo = (templateId: string | undefined) => ({ logoScale: coverTemplates.find((template) => template.id === templateId)?.logoScale });

  // --- Desain: a cover template with its texts; the photo is a frame of the source video or an image ---
  function setDesign(patch: Partial<OutputCoverConfig>) {
    dispatch("change", { ...cover, ...patch, mode: "design" });
  }
  $: designLayout = cover.mode === "design" ? (bincangLayoutFor(cover.templateId) as BincangFotoLayout | undefined) : undefined;
  /** Bincang's covers, the Stiker kit's (its rubrik tag is chosen per cover), Cahaya's (dark or light) or Arcade's. */
  $: designKind = cover.mode === "design" && cover.templateId ? reelsCoverDesign(cover.templateId) : "bincang";
  $: designFamily = cover.mode === "design" ? familyTemplate(cover.templateId) : null;
  /** Off for a cover the mascot fills. */
  $: designPhoto = !(cover.mode === "design" && cover.templateId) || reelsCoverNeedsPhoto(cover.templateId);
  $: designFields = designFamily ? familyPageEditor(designFamily, "cover", null).fields : designKind === "stiker" ? STIKER_FIELD_LABELS.reels : designLayout ? BINCANG_FIELD_LABELS[designLayout] : undefined;
  $: designStyle = (() => { try { return cover.mode === "design" && cover.templateId ? reelsCoverStyle(cover.templateId, cover.rubrik, cover.theme, cover.logoScale) : null; } catch { return null; } })();
  $: designOnVideo = cover.mode === "design" && designPhoto && Boolean(sourceAsset && sourceAsset.type === "video" && cover.assetId === sourceAsset.id && videoSrc);
  $: designImage = cover.mode === "design" && !designOnVideo ? imageAssets.find((asset) => asset.id === cover.assetId) : undefined;
  // The photo comes straight from the source video: any second of it, cut or not.
  $: designMax = Math.max(previewDuration || duration || 0, 0);
  $: designTime = cover.mode === "design" ? Math.min(cover.timeSeconds || 0, designMax || MAX_COVER_SECONDS) : 0;
  /** The preview's photo: a still of the source video at the chosen time, or the image. */
  let designFrameUrl = "";
  let designVideo: HTMLVideoElement | null = null;
  $: if (designVideo && designOnVideo && Math.abs(designVideo.currentTime - designTime) > 0.05) designVideo.currentTime = designTime;
  function captureFrame() {
    if (!designVideo || !designVideo.videoWidth) return;
    const scale = Math.min(1, 1080 / designVideo.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(designVideo.videoWidth * scale);
    canvas.height = Math.round(designVideo.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(designVideo, 0, 0, canvas.width, canvas.height);
    try { designFrameUrl = canvas.toDataURL("image/jpeg", 0.82); } catch { designFrameUrl = ""; }
  }
  $: designPhotoUrl = designOnVideo ? designFrameUrl : designImage ? `/api/storage/${designImage.storageKey}` : "";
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
      const body = await uploadContentAsset(contentId, file, { failure: "Gambar cover gagal diunggah." });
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

  /** "Cari gambar dengan AI" for the cover: the picked picture joins the content and becomes the cover. */
  let searching = false;
  const webSearch = {
    find: (query: string | null) => findWebImages(contentId, { query: query || undefined, title: contentTitle }),
    use: async (image: import("@ngomten/shared").FoundImage) => {
      const asset = await importWebImage(contentId, image);
      uploaded = asset;
      pendingUploadMode = false;
      dispatch("change", { mode: "upload", assetId: asset.id });
    },
  };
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
      {#if activeMode === "design" && designStyle}
        <ScaledPreview ratio="1080 / 1920"><EditorialPreview input={{ design: designKind, slideType: "cover", headline: cover.title || "", category: cover.badge || "", summary: cover.subtitle || "", imageUrl: designPhotoUrl || undefined, style: designStyle }} /></ScaledPreview>
        {#if designOnVideo}
          <video bind:this={designVideo} src={videoSrc} muted playsinline preload="auto" class="cover-picker__capture" aria-hidden="true"
            on:loadedmetadata={() => { previewDuration = designVideo?.duration || 0; if (designVideo) designVideo.currentTime = designTime; }} on:seeked={captureFrame} on:loadeddata={captureFrame}></video>
        {/if}
      {:else if activeMode === "frame" && hasVideo}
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
      {#if activeMode === "design"}
        <label class="ins-label">Desain
          <select class="{ui.select}" value={cover.templateId || ""} on:change={(event) => setDesign({ templateId: event.currentTarget.value, ...coverLogo(event.currentTarget.value) })}>
            {#each coverTemplates as template (template.id)}<option value={template.id}>{template.name}</option>{/each}
            {#if cover.templateId && !coverTemplates.some((template) => template.id === cover.templateId)}<option value={cover.templateId} disabled>Desain tidak aktif</option>{/if}
          </select>
        </label>
        <label class="ins-label">{designFields?.title || "Judul"}
          <textarea class="{ui.textarea}" rows="2" maxlength="300" value={cover.title || ""} on:input={(event) => setDesign({ title: event.currentTarget.value })}></textarea>
          <span class="text-muted-foreground text-xs">{designKind === "stiker" ? "Stiker kuning paling atas. Satu kata di antara **dua bintang** jadi blok kuning." : designFamily ? "Tulis satu kata kunci di antara **dua bintang** supaya menonjol." : "Tulis satu kata di antara **dua bintang** supaya tampil miring dan berwarna."}</span>
        </label>
        {#if !designFields || designFields.badge}
          <label class="ins-label">{designFields?.badge || "Label"}
            <input class="{ui.input}" maxlength="60" value={cover.badge || ""} placeholder={designFields?.badgePlaceholder || ""} on:input={(event) => setDesign({ badge: event.currentTarget.value })} />
          </label>
        {/if}
        {#if designFields?.subtitle}
          <label class="ins-label">{designFields.subtitle}
            <input class="{ui.input}" maxlength="300" value={cover.subtitle || ""} placeholder={designFields.subtitlePlaceholder || ""} on:input={(event) => setDesign({ subtitle: event.currentTarget.value })} />
          </label>
        {/if}
        {#if designKind === "stiker"}
          <label class="ins-label">Rubrik
            <select class="{ui.select}" value={cover.rubrik || "berita"} on:change={(event) => setDesign({ rubrik: event.currentTarget.value })}>
              {#each Object.entries(STIKER_RUBRIKS) as [id, rubrik] (id)}<option value={id}>{rubrik.name}</option>{/each}
            </select>
          </label>
        {/if}
        {#if designKind === "cahaya"}
          <label class="ins-label">Tema
            <select class="{ui.select}" value={cover.theme || "gelap"} on:change={(event) => setDesign({ theme: event.currentTarget.value === "terang" ? "terang" : "gelap" })}><option value="gelap">Gelap</option><option value="terang">Terang</option></select>
          </label>
        {/if}
        {#if designPhoto}
        <label class="ins-label">Foto
          <select class="{ui.select}" value={cover.assetId || ""} on:change={(event) => setDesign({ assetId: event.currentTarget.value || undefined, ...(event.currentTarget.value === sourceAsset?.id && sourceAsset?.type === "video" ? { timeSeconds: designTime } : {}) })}>
            {#if sourceAsset?.type === "video" && videoSrc}<option value={sourceAsset.id}>Frame dari video sumber</option>{/if}
            {#each imageAssets as asset (asset.id)}<option value={asset.id}>{asset.originalFilename || asset.id}</option>{/each}
            {#if !cover.assetId}<option value="" disabled>Frame video hasil render</option>{/if}
          </select>
        </label>
        {:else}
          <p class="text-muted-foreground text-xs">Desain ini memakai maskot dari Brand → Identitas, tanpa foto.</p>
        {/if}
        {#if designOnVideo}
          <label class="ins-label">
            <span class="ins-label-row"><span>Waktu frame</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{clockLabel(designTime)}</span></span>
            <input type="range" class="{ui.range}" aria-label="Waktu frame foto cover" min="0" max={designMax || 1} step="0.1" value={designTime} disabled={!designMax}
              on:input={(event) => { if (designVideo) designVideo.currentTime = event.currentTarget.valueAsNumber; }}
              on:change={(event) => setDesign({ timeSeconds: Number(event.currentTarget.valueAsNumber.toFixed(2)) })} />
          </label>
        {/if}
        <p class="text-muted-foreground text-xs">Cover dibuat saat video dirender (JPEG 1080 × 1920).</p>
      {:else if activeMode === "auto"}
        <p class="text-muted-foreground text-xs">Frame pertama video hasil render dipakai sebagai cover.</p>
      {:else if activeMode === "frame"}
        <label class="ins-label">
          <span class="ins-label-row"><span>Waktu frame</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{clockLabel(previewEl ? previewTime : frameTime)}</span></span>
          <input type="range" class="{ui.range}" aria-label="Waktu frame cover" min={minSeconds} max={maxSeconds || 1} step="0.1" value={frameTime} disabled={!maxSeconds} on:input={scrub} on:change={commitFrame} />
        </label>
        <p class="text-muted-foreground text-xs">Pratinjau dari video sumber. Cover diambil dari video hasil render, di gambar yang sama.</p>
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
        {#if searching}
          <ImageSearch search={webSearch} onBack={() => (searching = false)} onTaken={() => (searching = false)} />
        {:else if contentId}
          <button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "justify-self-start" })} data-testid="cover-search" disabled={isUploading} on:click={() => (searching = true)}><Icon name="sparkles" size={14} />Cari gambar dengan AI</button>
        {/if}
        <p class="text-muted-foreground text-xs">Gambar dipotong ke 9:16 dari tengah.</p>
        {#if uploadError}<p class="text-destructive text-xs" role="alert">{uploadError}</p>{/if}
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
  .cover-picker:has(.cover-picker__frame :global(iframe)) { grid-template-columns: 9rem minmax(0, 1fr); }
  .cover-picker__capture { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
  .cover-picker__empty { display: grid; height: 100%; place-items: center; color: var(--muted-foreground); }
  .cover-picker__controls { display: grid; gap: .6rem; min-width: 0; }
  .cover-picker__upload { gap: .4rem; justify-self: start; cursor: pointer; }
  .cover-picker__download { gap: .35rem; justify-self: start; }
  @media (max-width: 767.98px) { .cover-picker__upload, .cover-picker :global(button) { min-height: 2.75rem; } }
</style>
