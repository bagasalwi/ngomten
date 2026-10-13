<script lang="ts">
  import { onDestroy } from "svelte";
  import { IMAGE_DESIGNS, imageDesignForTemplate } from "@mokusocial/template-engine";
  import { editorialInputFor } from "$lib/editorial-input";
  import { capitalizeWords } from "$lib/text";
  import EditorialPreview from "./EditorialPreview.svelte";
  import ScaledPreview from "./ScaledPreview.svelte";
  import Icon from "./Icon.svelte";
  import MoreMenu from "./MoreMenu.svelte";
  import BrandKitApply from "./BrandKitApply.svelte";
  import { applyBrandKitToSlideStyle, revertBrandKit, type BrandKitRecord } from "@mokusocial/template-engine";
  import { isRenderedRole } from "$lib/asset-roles";
  import { FOOTER_CHOICE_LABELS } from "@mokusocial/template-engine";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  const workspaceBrand = useWorkspaceBrand();

  /**
   * Easy mode: five fields (gambar, kategori, judul, sumber, byline) over the
   * template's own layout, plus an AI caption. Writes the same slide the full
   * editor uses, so switching modes never loses anything.
   */
  export let data: any;
  export let output: any;
  export let userName = "";
  /** Why rendering is not possible yet; empty when ready. Bound by the page. */
  export let blockReason = "";

  $: design = imageDesignForTemplate(output?.templateId)!;
  $: templateName = IMAGE_DESIGNS.find((item) => item.id === output?.templateId)?.name || "Template";
  $: assets = data.assets || [];
  $: imageAssets = assets.filter((asset: any) => asset.type === "image" && !isRenderedRole(asset.role));
  $: slide = (data.slides || []).filter((item: any) => item.outputId === output.id).sort((a: any, b: any) => a.position - b.position)[0];
  $: c = slide?.content || {};
  $: isSingleImage = design === "single-image";
  $: previewInput = slide ? { ...editorialInputFor(design, slide, output, assets), headline: c.title?.trim() ? c.title : "Tulis judul di sini" } : null;
  $: blockReason = !slide ? "Slide belum tersedia." : !c.image ? "Pilih gambar dulu sebelum render." : !String(c.title || "").trim() ? "Isi judul dulu sebelum render." : "";

  // --- Saving: optimistic, debounced, serialized ---
  let saveStatus: "idle" | "saving" | "saved" | "error" = "idle";
  let saveChain: Promise<unknown> = Promise.resolve();
  let saveTimer: ReturnType<typeof setTimeout>;
  let titleTimer: ReturnType<typeof setTimeout>;
  export function pendingSave() {
    clearTimeout(saveTimer);
    flush();
    return saveChain.catch(() => undefined);
  }

  function patchLocal(next: Record<string, any>) {
    data = { ...data, slides: (data.slides || []).map((item: any) => item.id === slide.id ? { ...item, ...next } : item) };
    if (output?.status === "rendered") data = { ...data, outputs: (data.outputs || []).map((item: any) => item.id === output.id ? { ...item, status: "ready" } : item) };
  }

  let pending: Record<string, any> | null = null;
  function queue(patch: Record<string, any>, delay = 400) {
    pending = { ...(pending || {}), ...patch };
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, delay);
  }
  function flush() {
    if (!pending || !slide) return;
    const body = pending;
    const slideId = slide.id;
    pending = null;
    saveStatus = "saving";
    saveChain = saveChain.catch(() => undefined).then(async () => {
      const response = await fetch(`/api/slides/${slideId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error("Gagal menyimpan");
    });
    saveChain.then(() => { saveStatus = "saved"; setTimeout(() => { if (saveStatus === "saved") saveStatus = "idle"; }, 1500); }, () => { saveStatus = "error"; });
  }

  function setField(key: string, value: unknown, delay = 400) {
    if (!slide) return;
    const content = { ...slide.content, [key]: value };
    patchLocal({ content });
    queue({ content }, delay);
    if (key === "title") syncContentTitle(String(value));
  }

  /** Keep the content list readable: the content takes the slide title. */
  function syncContentTitle(title: string) {
    clearTimeout(titleTimer);
    const clean = title.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, 500);
    if (!clean) return;
    titleTimer = setTimeout(() => {
      void fetch(`/api/content/${output.contentId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: clean }) });
    }, 800);
  }

  function setStyle(key: string, value: unknown) {
    if (!slide) return;
    const styleOverrides = { ...(slide.styleOverrides || {}), [key]: value };
    patchLocal({ styleOverrides });
    queue({ styleOverrides }, 0);
  }

  // --- Brand kit: written to this slide's style through the same debounced save; one undo ---
  let brandKitPicker: BrandKitApply;
  async function applyBrandKitToSlide(kit: BrandKitRecord) {
    if (!slide) throw new Error("Slide belum tersedia.");
    const slideId = slide.id;
    const before = slide.styleOverrides || {};
    const after = applyBrandKitToSlideStyle(output?.config?.editorialStyle, before, kit.config, design);
    patchLocal({ styleOverrides: after });
    queue({ styleOverrides: after }, 0);
    return () => {
      if (slide?.id !== slideId) return;
      const styleOverrides = revertBrandKit(slide.styleOverrides || {}, before, after);
      patchLocal({ styleOverrides });
      queue({ styleOverrides }, 0);
    };
  }

  // --- Image ---
  let uploadInput: HTMLInputElement;
  let isUploading = false;
  let uploadError = "";
  async function upload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    isUploading = true;
    uploadError = "";
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`/api/content/${output.contentId}/assets`, { method: "POST", body: form });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || payload.message || "Gagal mengunggah gambar.");
      data = { ...data, assets: [payload.asset, ...(data.assets || []).filter((asset: any) => asset.id !== payload.asset.id)] };
      setField("image", payload.asset.id, 0);
    } catch (error) {
      uploadError = error instanceof Error ? error.message : "Gagal mengunggah gambar.";
    } finally {
      isUploading = false;
      input.value = "";
    }
  }

  // --- AI caption ---
  let latestCaption: any = (data.captions || [])[0] || null;
  let isGenerating = false;
  let captionError = "";
  let copied = false;
  /** The engine falls back to a fixed template when the AI provider fails; say so instead of passing it off as AI. */
  $: aiUnavailable = latestCaption?.generationMetadata?.usedAI === false;
  $: suggestion = aiUnavailable ? {} : latestCaption?.structuredContent || {};
  $: suggestedTitle = String(suggestion.headline || "").trim();
  $: suggestedSource = String(suggestion.copyright?.[0] || "").trim();

  async function generateCaption() {
    isGenerating = true;
    captionError = "";
    const imageName = imageAssets.find((asset: any) => asset.id === c.image)?.originalFilename;
    // The title is the story; category and credit steer the AI as notes, so they are not echoed into the caption.
    const context = String(c.title || "").replace(/\*\*/g, "").trim() || (imageName ? `Gambar: ${imageName}` : "");
    const customNotes = [
      c.badge?.trim() && `Kategori konten: ${c.badge}.`,
      c.source?.trim() && `Kredit visual: ${c.source}.`,
      "Perkuat cerita dari judul. Jangan menyalin catatan ini sebagai daftar di dalam caption.",
    ].filter(Boolean).join(" ");
    try {
      await pendingSave();
      const response = await fetch(`/api/content/${output.contentId}/captions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ context: context || undefined, customNotes }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || payload.error || "Caption gagal dibuat. Coba lagi.");
      latestCaption = payload.caption;
      data = { ...data, captions: [payload.caption, ...(data.captions || [])] };
    } catch (error) {
      captionError = error instanceof Error ? error.message : "Caption gagal dibuat. Coba lagi.";
    } finally {
      isGenerating = false;
    }
  }

  async function copyCaption() {
    if (!latestCaption?.renderedContent) return;
    await navigator.clipboard.writeText(latestCaption.renderedContent);
    copied = true;
    setTimeout(() => (copied = false), 1600);
  }

  onDestroy(() => { clearTimeout(saveTimer); clearTimeout(titleTimer); flush(); });
</script>

<section class="easy" aria-label="Editor mudah">
  <div class="easy-preview">
    <div class="easy-preview__head">
      <strong>{templateName}</strong>
      <span class="easy-save" data-state={saveStatus}>{saveStatus === "saving" ? "Menyimpan…" : saveStatus === "saved" ? "Tersimpan" : saveStatus === "error" ? "Belum tersimpan" : "Tersimpan otomatis"}</span>
      <MoreMenu label="Opsi gambar"><button type="button" role="menuitem" disabled={!slide} on:click={() => brandKitPicker.show()}><Icon name="palette" size={16} />Terapkan brand kit…</button></MoreMenu>
    </div>
    <BrandKitApply bind:this={brandKitPicker} apply={applyBrandKitToSlide} />
    {#if previewInput}
      <div class="easy-preview__canvas">
        <ScaledPreview baseWidth={360} ratio="4 / 5"><EditorialPreview input={previewInput} /></ScaledPreview>
      </div>
    {/if}
  </div>

  <div class="easy-form">
    <div class="easy-action">
      <div class="easy-action__slot"><slot name="action" /></div>
      {#if blockReason}<p class="easy-hint">{blockReason}</p>{/if}
    </div>

    {#if slide}
      <section class="easy-field" aria-labelledby="easy-image">
        <div class="easy-label"><h3 id="easy-image">Gambar</h3>{#if c.image}<span class="easy-hint">Klik gambar lain untuk mengganti</span>{/if}</div>
        <div class="easy-images">
          <button type="button" class="easy-upload" on:click={() => uploadInput.click()} disabled={isUploading}>
            <Icon name={isUploading ? "refresh" : "plus"} size={18} /><span>{isUploading ? "Mengunggah…" : "Unggah"}</span>
          </button>
          {#each imageAssets as asset (asset.id)}
            <button type="button" class="easy-thumb" aria-pressed={c.image === asset.id} aria-label={`Pakai ${asset.originalFilename || "gambar"}`} on:click={() => setField("image", asset.id, 0)}>
              <img src={`/api/storage/${asset.storageKey}`} alt="" />
            </button>
          {/each}
        </div>
        <input bind:this={uploadInput} type="file" accept="image/png,image/jpeg,image/webp" class="visually-hidden" on:change={upload} />
        {#if uploadError}<p class="easy-error" role="alert">{uploadError}</p>{/if}
        {#if c.image}
          <label class="easy-range">
            <span>Posisi gambar</span>
            <input type="range" min="0" max="100" value={c.cropY ?? 50} on:input={(event) => setField("cropY", Number(event.currentTarget.value))} aria-label="Posisi vertikal gambar" />
          </label>
        {/if}
      </section>

      <label class="easy-field">
        <span class="easy-label"><h3>Kategori</h3><span class="easy-hint">Pisahkan dengan koma</span></span>
        <input class="form-control" type="text" value={c.badge || ""} placeholder="Contoh: Event, Anime" on:input={(event) => setField("badge", event.currentTarget.value)} />
      </label>

      <div class="easy-field">
        <div class="easy-label">
          <label for="easy-title"><h3>Judul</h3></label>
          <button type="button" class="btn btn-sm btn-outline-secondary title-case-button" on:click={() => { const next = capitalizeWords(String(c.title || "")); if (next !== c.title) setField("title", next, 0); }}>Aa Kapital</button>
        </div>
        <textarea id="easy-title" class="form-control fw-semibold" rows="3" value={c.title || ""} placeholder="Tulis judul di sini" on:input={(event) => setField("title", event.currentTarget.value)}></textarea>
        <span class="easy-hint">Tulis **kata** untuk penekanan.</span>
      </div>

      <label class="easy-field">
        <span class="easy-label"><h3>Sumber</h3></span>
        <input class="form-control" type="text" value={c.source || ""} placeholder="© Pemilik karya / sumber media" on:input={(event) => setField("source", event.currentTarget.value)} />
      </label>

      {#if isSingleImage}
        <div class="easy-field">
          <div class="easy-label">
            <h3>Byline</h3>
            <label class="ins-check"><input type="checkbox" checked={c.showByline !== false} on:change={(event) => setField("showByline", event.currentTarget.checked, 0)} />Tampilkan</label>
          </div>
          {#if c.showByline !== false}
            <div class="easy-byline">
              <input class="form-control" type="text" aria-label="Awalan byline" value={c.bylinePrefix ?? "Oleh"} placeholder="Oleh" on:input={(event) => setField("bylinePrefix", event.currentTarget.value)} />
              <input class="form-control" type="text" aria-label="Nama penulis" value={c.author || ""} placeholder={userName || "Nama penulis"} on:input={(event) => setField("author", event.currentTarget.value)} />
            </div>
          {/if}
        </div>
      {/if}

      <label class="easy-field">
        <span class="easy-label"><h3>Footer</h3></span>
        <select class="form-select" value={slide.styleOverrides?.footerType || ""} on:change={(event) => setStyle("footerType", event.currentTarget.value || undefined)}>
          <option value="">Bawaan template</option>
          <option value="official-socials">{FOOTER_CHOICE_LABELS["official-socials"]}</option>
          <option value="logo-single">{FOOTER_CHOICE_LABELS["logo-single"]}</option>
          <option value="text">Teks {$workspaceBrand.instagram || "akun"}</option>
          <option value="none">Tanpa footer</option>
        </select>
      </label>

      <section class="easy-field easy-ai" aria-labelledby="easy-ai-title">
        <div class="easy-label">
          <h3 id="easy-ai-title">Caption AI</h3>
          <button type="button" class="btn btn-outline-secondary easy-ai__button" on:click={generateCaption} disabled={isGenerating || (!String(c.title || "").trim() && !c.image)}>
            <Icon name={isGenerating ? "refresh" : "sparkles"} size={15} class={isGenerating ? "is-spinning" : ""} />{isGenerating ? "Membuat caption…" : latestCaption ? "Buat ulang" : "Generate caption"}
          </button>
        </div>
        {#if !latestCaption && !isGenerating}<p class="easy-hint">AI menulis caption Instagram dari judul, kategori, dan sumber, lalu menyarankan judul dan hak cipta yang lebih kuat.</p>{/if}
        {#if captionError}<p class="easy-error" role="alert">{captionError}</p>{/if}
        {#if latestCaption && aiUnavailable}
          <p class="easy-error" role="alert">AI tidak merespons, jadi caption di bawah memakai templat cadangan. Periksa API key di Settings → AI, lalu klik Buat ulang.</p>
        {/if}
        {#if latestCaption}
          {#if (suggestedTitle && suggestedTitle !== c.title) || (suggestedSource && suggestedSource !== c.source)}
            <div class="easy-suggestions">
              {#if suggestedTitle && suggestedTitle !== c.title}
                <button type="button" class="btn btn-outline-secondary w-100 justify-content-between text-start ins-suggestion" on:click={() => setField("title", suggestedTitle, 0)}><span>Judul: {suggestedTitle}</span><strong>Pakai</strong></button>
              {/if}
              {#if suggestedSource && suggestedSource !== c.source}
                <button type="button" class="btn btn-outline-secondary w-100 justify-content-between text-start ins-suggestion" on:click={() => setField("source", suggestedSource, 0)}><span>Sumber: {suggestedSource}</span><strong>Pakai</strong></button>
              {/if}
            </div>
          {/if}
          <div class="easy-caption">
            <p>{latestCaption.renderedContent}</p>
            <button type="button" class="btn btn-sm btn-outline-secondary" on:click={copyCaption}><Icon name={copied ? "check" : "copy"} size={14} />{copied ? "Tersalin" : "Salin"}</button>
          </div>
        {/if}
      </section>
    {/if}
  </div>
</section>

<style>
  .easy { display: grid; grid-template-columns: minmax(0, 1fr) minmax(20rem, 28rem); gap: 1.25rem; align-items: start; min-width: 0; }
  .easy-preview { position: sticky; top: 5rem; display: grid; gap: .75rem; min-width: 0; padding: 1rem; border: 1px solid var(--tblr-border-color); border-radius: 1rem; background: var(--tblr-bg-surface-secondary); }
  .easy-preview__head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; font-size: .875rem; }
  .easy-preview__canvas { display: flex; justify-content: center; min-width: 0; }
  .easy-save { margin-left: auto; color: var(--tblr-secondary-color); font-size: .75rem; font-weight: 600; }
  .easy-save[data-state="saved"] { color: var(--tblr-green); }
  .easy-save[data-state="error"] { color: var(--tblr-primary); }
  .easy-form { display: grid; gap: 1.25rem; min-width: 0; padding: 1rem 1rem 2.5rem; border: 1px solid var(--tblr-border-color); border-radius: 1rem; background: var(--tblr-bg-surface); }
  .easy-action { display: grid; gap: .5rem; padding-bottom: 1rem; border-bottom: 1px solid var(--tblr-border-color); }
  /* Phones already have the page's bottom dock for render; keep only the hint here. */
  @media (max-width: 767px) { .easy-action__slot { display: none; } .easy-action:not(:has(.easy-hint)) { display: none; } }
  .easy-field { display: grid; gap: .5rem; min-width: 0; }
  .easy-label { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
  .easy-label h3 { margin: 0; font-size: .875rem; font-weight: 750; }
  .easy-hint { margin: 0; color: var(--tblr-secondary-color); font-size: .75rem; line-height: 1.45; }
  .easy-error { margin: 0; color: var(--tblr-primary); font-size: .8125rem; }
  .easy-images { display: flex; gap: .5rem; overflow-x: auto; padding-bottom: .25rem; }
  .easy-upload, .easy-thumb { flex: 0 0 auto; width: 4.5rem; height: 4.5rem; border-radius: .625rem; cursor: pointer; }
  .easy-upload { display: grid; place-content: center; justify-items: center; gap: .125rem; border: 1px dashed var(--tblr-border-color-active); background: var(--tblr-bg-surface-secondary); color: var(--tblr-body-color); font-size: .6875rem; font-weight: 700; }
  .easy-upload:hover { border-color: var(--tblr-body-color); }
  .easy-thumb { overflow: hidden; padding: 0; border: 2px solid transparent; background: var(--tblr-bg-surface-secondary); }
  .easy-thumb img { width: 100%; height: 100%; object-fit: cover; }
  .easy-thumb[aria-pressed="true"] { border-color: var(--tblr-primary); }
  .easy-upload:focus-visible, .easy-thumb:focus-visible { outline: 2px solid var(--tblr-primary); outline-offset: 2px; }
  .easy-range { display: grid; gap: .25rem; color: var(--tblr-secondary-color); font-size: .75rem; }
  .easy-range input { width: 100%; min-height: 2.25rem; accent-color: var(--tblr-primary); }
  .easy-byline { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2.5fr); gap: .5rem; }
  .easy-ai { padding-top: 1rem; border-top: 1px solid var(--tblr-border-color); }
  .easy-ai__button { min-height: 2.5rem; padding-inline: .75rem; }
  .easy-ai__button :global(.is-spinning) { animation: easy-spin 900ms linear infinite; }
  @keyframes easy-spin { to { transform: rotate(360deg); } }
  .easy-suggestions { display: grid; gap: .5rem; }
  .easy-caption { display: grid; gap: .5rem; padding: .75rem; border: 1px solid var(--tblr-border-color); border-radius: .75rem; background: var(--tblr-bg-surface-secondary); }
  .easy-caption p { margin: 0; max-height: 16rem; overflow-y: auto; font-size: .8125rem; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
  .easy-caption button { justify-self: start; }

  @media (max-width: 900px) {
    .easy { grid-template-columns: minmax(0, 1fr); }
    .easy-preview { position: static; }
  }
  @media (prefers-reduced-motion: reduce) { .easy-ai__button :global(.is-spinning) { animation: none; } }
</style>
