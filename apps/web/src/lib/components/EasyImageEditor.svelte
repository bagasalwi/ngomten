<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import { parseSlideSlot, slideSlotId } from "@mokusocial/template-engine";
  import { slideSlotTarget, uploadContentImage, uploadFooterImage, withCustomFooter } from "$lib/slide-image-slots";
  import { IMAGE_DESIGNS, RANKING_FORMATS, easyFieldsFor, easyFieldsForSlide, easySlideKey, imageDesignForTemplate, mergeSlideStyle, rankingContentIssue, resolveRankingStyle, slideTextKeys, type EasyField } from "@mokusocial/template-engine";
  import RankingListEditor from "./RankingListEditor.svelte";
  import EasyFields from "./EasyFields.svelte";
  import EasyCaption from "./EasyCaption.svelte";
  import { editorialInputFor } from "$lib/editorial-input";
  import EditorialPreview from "./EditorialPreview.svelte";
  import ScaledPreview from "./ScaledPreview.svelte";
  import ImageSlotBar from "./ImageSlotBar.svelte";
  import { createImageSlots, revealSlotControl } from "$lib/image-slots";
  import Icon from "./Icon.svelte";
  import MoreMenu from "./MoreMenu.svelte";
  import BrandKitApply from "./BrandKitApply.svelte";
  import { applyBrandKitToSlideStyle, revertBrandKit, type BrandKitRecord } from "@mokusocial/template-engine";
  import { isRenderedRole } from "$lib/asset-roles";

  /**
   * Easy mode for image outputs: the template's easy fields (EASY_FIELDS: gambar, kategori,
   * judul, sumber…) over its own layout, one page at a time, plus an AI caption. Writes the same
   * slides the full editor uses, so switching modes never loses anything. Style (colours,
   * footer, fonts) stays on the template default and brand; "Edit lanjutan" changes it.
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
  $: slides = (data.slides || []).filter((item: any) => item.outputId === output.id).sort((a: any, b: any) => a.position - b.position);
  /** The page being edited (carousels have several); the first page is the cover. */
  let slideIndex = 0;
  $: if (slideIndex >= slides.length && slides.length) slideIndex = 0;
  $: slide = slides[slideIndex];
  $: c = slide?.content || {};
  $: spec = easyFieldsFor(output?.templateId, "carousel");
  $: fields = easyFieldsForSlide(spec.fields, slide?.templateSlideType);
  $: titleKey = slideTextKeys(slide?.templateSlideType).headline;
  $: keyFor = (field: EasyField) => easySlideKey(field, slide?.templateSlideType);
  $: previewInput = slide ? { ...editorialInputFor(design, slide, output, assets), ...(String(c[titleKey] || "").trim() ? {} : { headline: "Tulis judul di sini" }) } : null;
  $: cover = slides[0];
  $: coverTitle = cover ? String(cover.content?.[slideTextKeys(cover.templateSlideType).headline] || "").trim() : "";
  // Ranking List: the rows decide (and the preview reports texts that do not fit); 4:5 or 9:16.
  $: isRanking = design === "ranking-list";
  $: rankingStyle = isRanking && cover ? mergeSlideStyle(output?.config, cover.styleOverrides) : {};
  $: rankingFormat = RANKING_FORMATS[resolveRankingStyle(rankingStyle).format];
  let layoutIssue = "";
  // Image slots: click an image in the preview, paste (Ctrl+V / Cmd+V) or drop an image on it.
  // Ranking List: its rows' stills (RankingListEditor). Other designs: the page's image, inset,
  // sources and custom footer (`slides.<slideId>.<key>`), the image field showing the main one.
  const imageSlots = createImageSlots();
  $: slotController = design ? imageSlots : null;
  // Another page starts without a selection, unless the selected slot is on it. (The id, not the
  // slide object: that changes with every edit, which must keep the selection.)
  $: shownSlideId = slide?.id as string | undefined;
  $: keepSlotFor(shownSlideId, design);
  function keepSlotFor(slideId: string | undefined, _design: unknown) {
    const target = parseSlideSlot($imageSlots.selected);
    if (!target?.slideId || target.slideId !== slideId) imageSlots.clear();
  }
  $: activeSlotKey = (() => {
    const target = isRanking ? null : slideSlotTarget($imageSlots.selected || "", slide?.id);
    return target && target.slideId === slide?.id ? target.key : "";
  })();
  let releaseSlideSlots = () => {};
  $: registerSlideSlots(Boolean(design) && !isRanking);
  function registerSlideSlots(on: boolean) {
    releaseSlideSlots();
    releaseSlideSlots = on ? imageSlots.handle({ assign: assignSlideSlot, pick: pickSlideSlot }) : () => {};
  }
  let imageField: HTMLElement;
  onMount(() => {
    // A preview click on the main image shows the image field.
    const stop = imageSlots.onSelect(async (slot, origin) => {
      const target = slot && origin === "preview" && !isRanking ? slideSlotTarget(slot, slide?.id) : null;
      if (target?.key !== "image") return;
      await tick();
      if (imageField) revealSlotControl(imageField);
    });
    return () => { stop(); releaseSlideSlots(); };
  });
  $: blockReason = !cover ? "Slide belum tersedia." : isRanking ? (!coverTitle ? "Isi judul dulu sebelum render." : rankingContentIssue(cover.content, rankingStyle) || layoutIssue) : spec.fields.some((field) => field.kind === "image") && !cover.content?.image ? "Pilih gambar dulu sebelum render." : !coverTitle ? "Isi judul dulu sebelum render." : "";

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

  function patchLocal(next: Record<string, any>, slideId: string = slide.id) {
    data = { ...data, slides: (data.slides || []).map((item: any) => item.id === slideId ? { ...item, ...next } : item) };
    if (output?.status === "rendered") data = { ...data, outputs: (data.outputs || []).map((item: any) => item.id === output.id ? { ...item, status: "ready" } : item) };
  }

  let pending: Record<string, any> | null = null;
  /** The slide the pending patch belongs to; a patch for another page flushes it first. */
  let pendingSlideId = "";
  function queue(patch: Record<string, any>, delay = 400, slideId: string = slide?.id) {
    if (!slideId) return;
    if (pending && pendingSlideId !== slideId) flush();
    pendingSlideId = slideId;
    pending = { ...(pending || {}), ...patch };
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, delay);
  }
  function flush() {
    if (!pending || !pendingSlideId) return;
    const body = pending;
    const slideId = pendingSlideId;
    pending = null;
    saveStatus = "saving";
    saveChain = saveChain.catch(() => undefined).then(async () => {
      const response = await fetch(`/api/slides/${slideId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error("Gagal menyimpan");
    });
    saveChain.then(() => { saveStatus = "saved"; setTimeout(() => { if (saveStatus === "saved") saveStatus = "idle"; }, 1500); }, () => { saveStatus = "error"; });
  }

  function setField(key: string, value: unknown, delay = 400) {
    applyPatch({ [key]: value }, delay);
  }
  function applyPatch(patch: Record<string, unknown>, delay = 400) {
    if (!slide) return;
    const content = { ...slide.content, ...patch };
    patchLocal({ content });
    queue({ content }, delay);
    if (slideIndex === 0 && titleKey in patch) syncContentTitle(String(patch[titleKey] ?? ""));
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

  // --- Image slots of the slide designs (paste, drop, the bar's picker) ---
  /**
   * A pasted or dropped image into a page's slot: a content image into its key (as the image field
   * does: the focus stays), or a custom footer into the page's style. Saved at once, by page id.
   */
  async function assignSlideSlot(slot: string, file: File) {
    const target = slideSlotTarget(slot, slide?.id);
    const gone = "Halaman ini sudah tidak ada. Klik gambar lain di preview.";
    const find = () => (data.slides || []).find((item: any) => item.id === target?.slideId);
    if (!target || !find()) throw new Error(gone);
    let patch: Record<string, any>;
    if (target.key === "footer") {
      const url = await uploadFooterImage(file);
      const item = find();
      if (!item) throw new Error(gone);
      patch = { styleOverrides: withCustomFooter(item.styleOverrides, url) };
    } else {
      const asset = await uploadContentImage(output.contentId, file);
      data = { ...data, assets: [asset, ...(data.assets || []).filter((item: any) => item.id !== asset.id)] };
      const item = find();
      if (!item) throw new Error(gone);
      patch = { content: { ...item.content, [target.key]: asset.id } };
    }
    patchLocal(patch, target.slideId);
    queue(patch, 0, target.slideId);
    clearTimeout(saveTimer);
    flush();
    await saveChain.catch(() => { throw new Error("Gambar sudah terunggah, tetapi halaman belum tersimpan. Coba lagi."); });
  }
  /** The bar's "Pilih gambar" / "Unggah footer": a file chooser, then the same checks as a paste. */
  let pickInput: HTMLInputElement;
  let pickSlot = "";
  function pickSlideSlot(slot: string) {
    pickSlot = slot;
    pickInput?.click();
  }
  function picked(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file && pickSlot) void imageSlots.paste([file], { slot: pickSlot, source: "drop" });
  }
  /** The image field's own controls select the main image slot (outlined in the preview). */
  function selectImageSlot() {
    if (slide && !isRanking) imageSlots.select(slideSlotId(slide.id, "image"), "panel");
  }

  /** Ranking List rows: a still uploaded from a row becomes a content image. */
  async function uploadRankingImage(file: File) {
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`/api/content/${output.contentId}/assets`, { method: "POST", body: form });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || payload.message || "Gagal mengunggah gambar.");
    data = { ...data, assets: [payload.asset, ...(data.assets || []).filter((asset: any) => asset.id !== payload.asset.id)] };
    return payload.asset;
  }

  // --- AI caption ---
  let latestCaption: any = (data.captions || [])[0] || null;
  let isGenerating = false;
  let captionError = "";
  /** The engine falls back to a fixed template when the AI provider fails; say so instead of passing it off as AI. */
  $: aiUnavailable = latestCaption?.generationMetadata?.usedAI === false;
  $: suggestion = aiUnavailable ? {} : latestCaption?.structuredContent || {};
  $: suggestedTitle = String(suggestion.headline || "").trim();
  $: suggestedSource = String(suggestion.copyright?.[0] || "").trim();

  async function generateCaption() {
    isGenerating = true;
    captionError = "";
    const first = cover?.content || {};
    const imageName = imageAssets.find((asset: any) => asset.id === first.image)?.originalFilename;
    // The title is the story; category and credit steer the AI as notes, so they are not echoed into the caption.
    const context = coverTitle.replace(/\*\*/g, "").trim() || (imageName ? `Gambar: ${imageName}` : "");
    const customNotes = [
      first.badge?.trim() && `Kategori konten: ${first.badge}.`,
      first.source?.trim() && `Kredit visual: ${first.source}.`,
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
    // Clipboard access can be blocked; the caption stays visible to copy by hand.
    await navigator.clipboard.writeText(latestCaption.renderedContent).catch(() => undefined);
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
        <ScaledPreview baseWidth={360} ratio={isRanking ? `${rankingFormat.width} / ${rankingFormat.height}` : "4 / 5"}><EditorialPreview input={previewInput} slots={slotController} on:layoutissue={(event) => (layoutIssue = event.detail)} /></ScaledPreview>
      </div>
      {#if slotController}<ImageSlotBar controller={imageSlots} />{/if}
      <input bind:this={pickInput} type="file" class="visually-hidden" tabindex="-1" aria-hidden="true" accept="image/png,image/jpeg,image/webp" on:change={picked} />
    {/if}
  </div>

  <div class="easy-form">
    <div class="easy-action">
      <div class="easy-action__slot"><slot name="action" /></div>
      {#if blockReason}<p class="easy-hint">{blockReason}</p>{/if}
    </div>

    {#if slides.length > 1}
      <div class="easy-pages">
        <span class="easy-pages__label" id="easy-pages-label">Halaman</span>
        <div class="seg easy-pages__seg" role="group" aria-labelledby="easy-pages-label">
          {#each slides as item, index (item.id)}
            <button type="button" aria-pressed={slideIndex === index} aria-label={`Halaman ${index + 1}`} on:click={() => { void pendingSave(); slideIndex = index; }}>{index + 1}</button>
          {/each}
        </div>
      </div>
    {/if}
    {#if slide}
      {#key slide.id}
      <EasyFields {fields} values={c} {keyFor} idPrefix="easy-image" placeholders={userName ? { author: userName } : {}} suggestions={slideIndex === 0 ? { headline: suggestedTitle, copyright: suggestedSource } : {}}
        on:change={(event) => applyPatch(event.detail, Object.keys(event.detail).some((key) => key.startsWith("show")) ? 0 : 400)}>
        <section slot="image" class="easy-field" class:is-slot={activeSlotKey === "image"} aria-labelledby="easy-image" bind:this={imageField} data-image-slot-keep data-slot-control="image">
          <div class="easy-label"><h3 id="easy-image">Gambar</h3>{#if c.image}<span class="easy-hint">Klik gambar lain untuk mengganti</span>{/if}</div>
          {#if !isRanking}<p class="easy-hint easy-hint--keys">Atau klik gambar di preview, lalu tempel dengan Ctrl+V.</p>{/if}
          <div class="easy-images">
            <button type="button" class="easy-upload" on:click={() => { selectImageSlot(); uploadInput.click(); }} disabled={isUploading}>
              <Icon name={isUploading ? "refresh" : "plus"} size={18} /><span>{isUploading ? "Mengunggah…" : "Unggah"}</span>
            </button>
            {#each imageAssets as asset (asset.id)}
              <button type="button" class="easy-thumb" aria-pressed={c.image === asset.id} aria-label={`Pakai ${asset.originalFilename || "gambar"}`} on:click={() => { selectImageSlot(); setField("image", asset.id, 0); }}>
                <img src={`/api/storage/${asset.storageKey}`} alt="" />
              </button>
            {/each}
          </div>
          <input bind:this={uploadInput} type="file" accept="image/png,image/jpeg,image/webp" class="visually-hidden" on:change={upload} />
          {#if uploadError}<p class="easy-error" role="alert">{uploadError}</p>{/if}
          {#if c.image && !isRanking}
            <label class="easy-range">
              <span>Posisi gambar</span>
              <input type="range" min="0" max="100" value={c.cropY ?? 50} on:input={(event) => setField("cropY", Number(event.currentTarget.value))} aria-label="Posisi vertikal gambar" />
            </label>
          {/if}
        </section>
        <section slot="ranking" class="easy-field" aria-label="Baris ranking">
          <RankingListEditor compact showHeader={false} idPrefix="easy-ranking" content={c} {imageAssets} maxRows={rankingFormat.maxRows} uploadImage={uploadRankingImage} slots={slotController}
            on:change={(event) => applyPatch({ rows: event.detail.rows, valueType: event.detail.valueType, sortMode: event.detail.sortMode })} />
          <p class="easy-hint">Logo judul, kredit, fokus gambar dan format 9:16 ada di Edit lanjutan.</p>
        </section>
      </EasyFields>
      {/key}

      <EasyCaption caption={latestCaption} busy={isGenerating} error={captionError} onCopy={copyCaption} onRegenerate={generateCaption} />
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
  .easy-field { display: grid; gap: .5rem; min-width: 0; scroll-margin: 1rem; }
  /* The field of the image slot selected in the preview: ink (DESIGN.md: selected states are ink). */
  .easy-field.is-slot { margin: -.5rem; padding: .5rem; border-radius: .75rem; box-shadow: 0 0 0 2px var(--tblr-body-color); }
  @media (hover: none) and (pointer: coarse) { .easy-hint--keys { display: none; } }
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
  /* Selected in ink (DESIGN.md: The One Voice Rule). */
  .easy-thumb[aria-pressed="true"] { border-color: var(--tblr-body-color); }
  .easy-upload:focus-visible, .easy-thumb:focus-visible { outline: 2px solid var(--tblr-primary); outline-offset: 2px; }
  .easy-range { display: grid; gap: .25rem; color: var(--tblr-secondary-color); font-size: .75rem; }
  .easy-range input { width: 100%; min-height: 2.25rem; accent-color: var(--tblr-primary); }
  .easy-pages { display: grid; gap: .4rem; }
  .easy-pages__label { font-size: .875rem; font-weight: 700; }
  .easy-pages__seg { justify-self: start; max-width: 100%; grid-auto-columns: minmax(2.75rem, max-content); overflow-x: auto; }
  .easy-pages__seg button { min-height: 2.75rem; }

  @media (max-width: 900px) {
    .easy { grid-template-columns: minmax(0, 1fr); }
    .easy-preview { position: static; }
  }
</style>
