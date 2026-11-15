<script lang="ts">
  import TimeWindowFields from "./TimeWindowFields.svelte";
  import { INSERT_PRESETS, insertPresetPatch, type InsertPresetId } from "$lib/insert-presets";
  import ImageSearch from "./editor/ImageSearch.svelte";
  import { findWebImages, importWebImage } from "$lib/image-search";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher, onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { REELS_CAPTION_ZONE, REELS_INSERT_MAX, newReelsInsert, reelsInserts, resolveReelsCard, validateReelsInsert, type ReelsInsert } from "@mokusocial/template-engine";
  import FocusPad from "./editor/FocusPad.svelte";
  import { uploadContentAsset } from "$lib/upload";
  import { uploadLimitError } from "$lib/upload-limits";
  import { transferImages } from "$lib/image-slots";
  import { requestPartTask } from "$lib/editor-tasks";
  import { insertIdOf, insertPartId, reelsCardSelection, reelsPreviewSeek, reelsPreviewTime } from "$lib/card-reels-edit";
  import Icon from "./Icon.svelte";

  /**
   * Sisipan gambar of a Reels Card: photos of the content shown over the video from one second to
   * another (a screenshot of the post, a poster, a face). Each row edits one insert's seconds, size
   * and look; the position is dragged in the preview (or typed under X / Y). "Tambah gambar" picks
   * one of the content's images or uploads a new one; an image pasted with Ctrl+V anywhere in the
   * editor (no text field focused, no dialog open) or taken with "Tempel gambar" (the clipboard
   * permission) becomes an insert too. Emits `change` (config) and `asset` (a new media row, for
   * the editor's list).
   */
  export let value: Record<string, any>;
  export let contentId: string;
  /** The content's images (render files excluded). */
  export let assets: any[] = [];
  /** The video's length in seconds, when known (0 = unknown). */
  export let duration = 0;
  const dispatch = createEventDispatcher<{ change: Record<string, any>; asset: any }>();
  $: c = resolveReelsCard(value);
  $: inserts = reelsInserts(c);
  $: images = assets.filter((asset) => asset.type === "image");
  $: selectedId = insertIdOf($reelsCardSelection);
  /** The picker is open to add an insert (true) or to replace the image of one (its id). */
  let picking: boolean | string = false;
  let uploading = false;
  let message = "";
  /** "Cari gambar dengan AI" is open in the picker. */
  let searching = false;
  const webSearch = {
    find: (query: string | null) => findWebImages(contentId, { query: query || undefined, title: String(value?.headline || ""), subtitle: String(value?.source || "") }),
    use: async (image: import("@mokusocial/shared").FoundImage) => {
      const asset = await importWebImage(contentId, image);
      dispatch("asset", asset);
      choose(asset);
      message = "Gambar dari web dipakai sebagai sisipan.";
    },
  };
  let section: HTMLElement;
  /** "Tempel gambar": the browser can hand over the clipboard's image (Chrome, Safari; asks once). */
  let canReadClipboard = false;
  onMount(() => {
    canReadClipboard = typeof navigator !== "undefined" && typeof navigator.clipboard?.read === "function";
    // Ctrl+V / ⌘V with an image: not in a text field (that paste is the field's), not while a
    // dialog is open (ImagePicker takes its own), nothing else once handled.
    const onPaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || inserts.length >= REELS_INSERT_MAX && typeof picking !== "string") return;
      const target = event.target as HTMLElement | null;
      if (isTextField(target) || isTextField(document.activeElement as HTMLElement | null)) return;
      if (document.querySelector('dialog[open], [role="dialog"]')) return;
      const files = transferImages(event.clipboardData);
      if (!files.length) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void addFile(files[0], "clipboard");
    };
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
  });
  const isTextField = (el: HTMLElement | null) => !!el && (el.tagName === "TEXTAREA" || el.isContentEditable || (el.tagName === "INPUT" && !["checkbox", "radio", "file", "range", "button", "submit"].includes((el as HTMLInputElement).type)));

  const assetOf = (id: string) => images.find((asset) => asset.id === id);
  const thumb = (asset: any) => (asset?.storageKey ? `/api/storage/${asset.storageKey}` : "");
  const seconds = (v: number) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : 0);
  const num = (event: Event) => (event.currentTarget as HTMLInputElement).valueAsNumber;

  function commit(next: ReelsInsert[]) { dispatch("change", { ...value, inserts: next }); }
  function update(id: string, patch: Partial<ReelsInsert>) { commit(inserts.map((insert) => (insert.id === id ? { ...insert, ...patch } : insert))); }
  function choose(asset: any) {
    if (typeof picking === "string") {
      update(picking, { assetId: asset.id });
      picking = false;
      return;
    }
    if (inserts.length >= REELS_INSERT_MAX) return;
    const insert = newReelsInsert(asset.id, $reelsPreviewTime);
    commit([...inserts, insert]);
    picking = false;
    reelsCardSelection.set(insertPartId(insert.id));
    reelsPreviewSeek.set(insert.start);
  }
  function remove(id: string) {
    commit(inserts.filter((insert) => insert.id !== id));
    if (selectedId === id) reelsCardSelection.set(null);
  }
  /** A copy right after the original, starting where it ends (or at its start when it runs to the end). */
  function duplicate(insert: ReelsInsert) {
    if (inserts.length >= REELS_INSERT_MAX) return;
    const copy: ReelsInsert = { ...insert, id: newReelsInsert(insert.assetId).id, start: insert.duration === null ? insert.start : Math.min(180, Math.round((insert.start + insert.duration) * 10) / 10) };
    const index = inserts.findIndex((item) => item.id === insert.id);
    commit([...inserts.slice(0, index + 1), copy, ...inserts.slice(index + 1)]);
    reelsCardSelection.set(insertPartId(copy.id));
    reelsPreviewSeek.set(copy.start);
  }
  /** The drawn height: the set one, else from the image's ratio (3:4 when unknown). */
  const drawnHeight = (insert: ReelsInsert) => insert.height ?? Math.round(insert.width / (assetOf(insert.assetId)?.width && assetOf(insert.assetId)?.height ? assetOf(insert.assetId).width / assetOf(insert.assetId).height : 4 / 3));
  /** Posisi cepat: clear of the logo row at the top and of the caption zone at the bottom; 40 px from the sides. */
  function place(insert: ReelsInsert, where: "left" | "center" | "right" | "top" | "middle" | "bottom") {
    const h = drawnHeight(insert);
    const patch = where === "left" ? { x: 40 } : where === "right" ? { x: 1080 - 40 - insert.width } : where === "center" ? { x: Math.round((1080 - insert.width) / 2) }
      : where === "top" ? { y: 260 } : where === "middle" ? { y: Math.round((1920 - h) / 2) } : { y: Math.max(260, 1920 - REELS_CAPTION_ZONE - 40 - h) };
    update(insert.id, patch);
  }
  /** Preset: a ready size, place and frame in one click (insert-presets.ts); the picture and its time stay. */
  function usePreset(insert: ReelsInsert, id: InsertPresetId) {
    const asset = assetOf(insert.assetId);
    update(insert.id, insertPresetPatch(id, asset?.width && asset?.height ? asset.width / asset.height : 0));
    see({ ...insert });
  }
  /** Earlier in the list draws under a later one; "Ke depan" moves an insert one step later. */
  function reorder(id: string, direction: 1 | -1) {
    const index = inserts.findIndex((insert) => insert.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= inserts.length) return;
    const next = [...inserts];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  }
  function see(insert: ReelsInsert) {
    reelsCardSelection.set(insertPartId(insert.id));
    reelsPreviewSeek.set(insert.start);
  }
  async function upload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) await addFile(file, "file");
  }
  /**
   * A file becomes an asset of the content and then an insert (or the replacement image while the
   * picker asks for one). A pasted image has no name of its own: it is called tempel-<time>.
   */
  async function addFile(file: File, source: "file" | "clipboard") {
    if (uploading) return;
    const named = source === "clipboard" && (!file.name || /^(image|blob)\.(png|jpe?g|webp|gif)$/i.test(file.name))
      ? new File([file], `tempel-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${(file.type.split("/")[1] || "png").replace("jpeg", "jpg")}`, { type: file.type })
      : file;
    message = "";
    uploading = true;
    try {
      const body = await uploadContentAsset(contentId, named, { failure: "Gambar gagal diunggah.", limits: (ready) => uploadLimitError([ready]) });
      dispatch("asset", body.asset);
      const replacing = typeof picking === "string";
      choose(body.asset);
      // A paste from another task: show this one, so the new insert's row is in view.
      if (source === "clipboard") requestPartTask(section, "insert");
      const where = replacing ? "dipakai sebagai gambar pengganti" : `jadi sisipan di detik ${seconds($reelsPreviewTime)}`;
      message = source === "clipboard" ? `Gambar dari clipboard ${where}.` : body.reused ? "Gambar ini sudah ada di konten, dipakai sebagai sisipan." : "Gambar terunggah.";
      if (source === "clipboard") toast.success(message);
    } catch (error) {
      message = error instanceof Error ? error.message : "Gambar gagal diunggah.";
      if (source === "clipboard") toast.error(message);
    } finally {
      uploading = false;
    }
  }
  /** "Tempel gambar": the clipboard's image through the permission dialog (phones have no Ctrl+V). */
  async function pasteFromClipboard() {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (!type) continue;
        const blob = await item.getType(type);
        await addFile(new File([blob], "image.png", { type }), "clipboard");
        return;
      }
      message = "Tidak ada gambar di clipboard. Salin gambarnya dulu (atau tangkap layar), lalu coba lagi.";
    } catch {
      message = "Clipboard tidak bisa dibaca di sini. Tekan Ctrl+V di editor, atau unggah gambarnya.";
    }
  }
</script>

<section class="ins-section" data-task="sisipan" aria-labelledby="reels-inserts-heading" bind:this={section}>
  <div class="ins-heading"><h3 id="reels-inserts-heading">Sisipan gambar</h3><span class="text-muted-foreground text-xs tabular-nums">{inserts.length}/{REELS_INSERT_MAX}</span></div>
  <p class="text-muted-foreground text-xs">Foto yang muncul di atas video pada detik tertentu: tangkapan layar postingan, poster, atau wajah. Geser dan ubah ukurannya langsung di preview; detiknya di sini. Gambar yang ditempel dengan <kbd class="kbd">Ctrl</kbd>+<kbd class="kbd">V</kbd> langsung jadi sisipan di detik playhead.</p>

  {#each inserts as insert, index (insert.id)}
    {@const asset = assetOf(insert.assetId)}
    {@const issue = validateReelsInsert(insert, index, duration || undefined)}
    <!-- svelte-ignore a11y-no-static-element-interactions -->
    <article class="insert-row" class:is-selected={selectedId === insert.id} data-testid="insert-row" on:focusin={() => reelsCardSelection.set(insertPartId(insert.id))}>
      <div class="insert-row__head">
        {#if asset}<img src={thumb(asset)} alt="" class="insert-row__thumb" loading="lazy" />{:else}<span class="insert-row__thumb insert-row__thumb--missing"><Icon name="image" size={16} /></span>{/if}
        <div class="min-w-0 flex-1">
          <strong class="block truncate text-sm">{asset?.originalFilename || (asset ? "Gambar" : "Gambar tidak ada di konten ini")}</strong>
          <span class="text-muted-foreground text-xs tabular-nums">Detik {seconds(insert.start)}{insert.duration === null ? " sampai akhir" : ` – ${seconds(insert.start + insert.duration)}`} · {insert.width} px</span>
        </div>
        <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} title="Lihat di preview" on:click={() => see(insert)}><Icon name="eye" size={13} />Lihat</button>
      </div>
      <div class="grid grid-cols-12 gap-x-2 gap-y-2">
        <div class="col-span-12"><TimeWindowFields start={insert.start} duration={insert.duration} fallback={3} onchange={(next) => update(insert.id, { start: next.start, duration: next.duration })} /></div>
        <div class="col-span-6"><label class="ins-label">Lebar (px)<input type="number" class={ui.input} min="80" max="1080" step="10" value={insert.width} on:input={(e) => update(insert.id, { width: Math.round(num(e)) })} /></label></div>
        <div class="col-span-6"><label class="ins-label">Tinggi (px)<input type="number" class={ui.input} min="80" max="1920" step="10" disabled={insert.height === null} value={insert.height ?? Math.round(insert.width * 0.75)} on:input={(e) => update(insert.id, { height: Math.round(num(e)) })} /></label></div>
        <label class="ins-check col-span-12"><input type="checkbox" checked={insert.height === null} on:change={(e) => update(insert.id, { height: e.currentTarget.checked ? null : Math.round(insert.width * 0.75) })} />Tinggi mengikuti gambar</label>
        <div class="col-span-12 ins-label">
          <span id="insert-preset-{insert.id}">Preset</span>
          <div class="flex flex-wrap gap-1.5" role="group" aria-labelledby="insert-preset-{insert.id}">
            {#each INSERT_PRESETS as preset (preset.id)}
              <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="insert-preset-{preset.id}" title={preset.hint} on:click={() => usePreset(insert, preset.id)}>{preset.label}</button>
            {/each}
          </div>
        </div>
        <div class="col-span-12 ins-label">
          <span id="insert-place-{insert.id}">Posisi cepat</span>
          <div class="flex flex-wrap gap-1.5" role="group" aria-labelledby="insert-place-{insert.id}">
            <div class="seg" role="group" aria-label="Horizontal">
              <button type="button" data-testid="place-left" on:click={() => place(insert, "left")}>Kiri</button>
              <button type="button" data-testid="place-center" on:click={() => place(insert, "center")}>Tengah</button>
              <button type="button" data-testid="place-right" on:click={() => place(insert, "right")}>Kanan</button>
            </div>
            <div class="seg" role="group" aria-label="Vertikal">
              <button type="button" data-testid="place-top" on:click={() => place(insert, "top")}>Atas</button>
              <button type="button" data-testid="place-middle" on:click={() => place(insert, "middle")}>Tengah</button>
              <button type="button" data-testid="place-bottom" on:click={() => place(insert, "bottom")}>Bawah</button>
            </div>
          </div>
        </div>
        <details class="ins-details col-span-12" data-task-adv>
          <summary>Posisi &amp; gaya</summary>
          <div class="grid grid-cols-12 gap-x-2 gap-y-2">
            <div class="col-span-6"><label class="ins-label">Geser horizontal (px)<input type="number" class={ui.input} min="-1080" max="1080" step="10" value={insert.x} on:input={(e) => update(insert.id, { x: Math.round(num(e)) })} /></label></div>
            <div class="col-span-6"><label class="ins-label">Jarak atas (px)<input type="number" class={ui.input} min="-1920" max="1920" step="10" value={insert.y} on:input={(e) => update(insert.id, { y: Math.round(num(e)) })} /></label></div>
            <div class="col-span-6"><label class="ins-label">Radius (px)<input type="number" class={ui.input} min="0" max="200" step="2" value={insert.radius} on:input={(e) => update(insert.id, { radius: Math.round(num(e)) })} /></label></div>
            <label class="ins-check col-span-6"><input type="checkbox" checked={insert.shadow} on:change={(e) => update(insert.id, { shadow: e.currentTarget.checked })} />Bayangan</label>
            <label class="ins-check col-span-6"><input type="checkbox" checked={insert.fade} on:change={(e) => update(insert.id, { fade: e.currentTarget.checked })} />Memudar</label>
            <label class="ins-check col-span-6"><input type="checkbox" checked={insert.slide ?? false} data-testid="insert-slide" on:change={(e) => update(insert.id, { slide: e.currentTarget.checked })} />Masuk dari bawah</label>
            {#if insert.height !== null && asset}
              <div class="col-span-12" data-testid="insert-focus">
                <FocusPad src={thumb(asset)} x={insert.focusX ?? 50} y={insert.focusY ?? 50} aspect={insert.width / insert.height} label="Fokus gambar (bagian yang dipertahankan saat dipotong)" onChange={(v) => update(insert.id, { focusX: v.x, focusY: v.y })} />
              </div>
            {/if}
          </div>
        </details>
      </div>
      {#if issue}<p class="text-destructive text-xs" role="alert">{issue}</p>{/if}
      <div class="insert-row__actions">
        <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} data-testid="duplicate-insert" disabled={inserts.length >= REELS_INSERT_MAX} title="Salinan dengan waktu, ukuran dan posisi yang sama, mulai saat yang ini selesai" on:click={() => duplicate(insert)}><Icon name="copy" size={13} />Duplikat</button>
        <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} on:click={() => (picking = insert.id)}>Ganti gambar</button>
        {#if inserts.length > 1}
          <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} disabled={index === 0} title="Digambar di bawah sisipan sebelumnya" on:click={() => reorder(insert.id, -1)}>Ke belakang</button>
          <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} disabled={index === inserts.length - 1} title="Digambar di atas sisipan berikutnya" on:click={() => reorder(insert.id, 1)}>Ke depan</button>
        {/if}
        <button type="button" class={buttonVariants({ variant: "ghost", size: "sm", class: "ms-auto text-destructive" })} data-testid="remove-insert" on:click={() => remove(insert.id)}><Icon name="trash" size={13} />Hapus</button>
      </div>
    </article>
  {/each}

  {#if picking !== false}
    <div class="insert-picker" role="group" aria-labelledby="insert-picker-heading">
      <div class="ins-heading"><h4 id="insert-picker-heading" class="text-sm font-semibold">{typeof picking === "string" ? "Ganti dengan" : "Pilih gambar"}</h4><button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} on:click={() => (picking = false)}>Batal</button></div>
      {#if searching}
        <!-- "Cari gambar dengan AI": the picked picture joins the content and becomes the insert (or the replacement). -->
        <ImageSearch search={webSearch} onBack={() => (searching = false)} onTaken={() => (searching = false)} />
      {:else}
      {#if images.length}
        <div class="asset-choices">
          {#each images as asset (asset.id)}
            <button type="button" class="choice" data-testid="insert-choice" on:click={() => choose(asset)}>
              <img src={thumb(asset)} alt="" class="choice__thumb" loading="lazy" />
              <span class="min-w-0 flex-1"><strong>{asset.originalFilename || asset.id}</strong><small>{asset.width ? `${asset.width}×${asset.height}` : "Gambar"}</small></span>
            </button>
          {/each}
        </div>
      {:else}<p class="text-muted-foreground text-xs">Belum ada gambar di konten ini. Unggah satu di bawah.</p>{/if}
      <div class="flex flex-wrap items-center gap-2">
        <label class={buttonVariants({ variant: "outline", size: "sm", class: "mb-0" })}>
          <Icon name="upload" size={14} />{uploading ? "Mengunggah…" : "Unggah gambar"}
          <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" disabled={uploading} on:change={upload} />
        </label>
        {#if canReadClipboard}
          <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="paste-insert" disabled={uploading} on:click={pasteFromClipboard}><Icon name="clipboard-paste" size={14} />Tempel gambar</button>
        {/if}
        <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="insert-search" disabled={uploading || !contentId} on:click={() => (searching = true)}><Icon name="sparkles" size={14} />Cari gambar dengan AI</button>
        <span class="text-muted-foreground text-xs">Atau tekan Ctrl+V.</span>
      </div>
      {/if}
    </div>
  {:else}
    <div class="flex flex-wrap items-center gap-2">
      <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="add-insert" disabled={inserts.length >= REELS_INSERT_MAX} on:click={() => (picking = true)}>
        <Icon name="plus" size={14} />Tambah gambar
      </button>
      {#if canReadClipboard && inserts.length < REELS_INSERT_MAX}
        <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} data-testid="paste-insert" disabled={uploading} on:click={pasteFromClipboard}><Icon name="clipboard-paste" size={14} />{uploading ? "Mengunggah…" : "Tempel gambar"}</button>
      {/if}
    </div>
  {/if}
  {#if message}<p class="text-muted-foreground text-xs" role="status">{message}</p>{/if}
  {#if inserts.length >= REELS_INSERT_MAX}<p class="text-muted-foreground text-xs">Sudah {REELS_INSERT_MAX} sisipan, yang paling banyak untuk satu reel.</p>{/if}
</section>

<style>
  .insert-row { display: grid; gap: .6rem; padding: .75rem; border: 1px solid var(--border); border-radius: .75rem; }
  .insert-row.is-selected { border-color: color-mix(in oklab, var(--primary) 60%, var(--border)); box-shadow: 0 0 0 2px color-mix(in oklab, var(--primary) 18%, transparent); }
  .insert-row__head { display: flex; align-items: center; gap: .6rem; }
  .insert-row__thumb { flex: none; width: 2.75rem; height: 2.75rem; border-radius: .5rem; object-fit: cover; background: var(--muted); }
  .insert-row__thumb--missing { display: grid; place-items: center; color: var(--muted-foreground); border: 1px dashed var(--border); }
  .insert-row__actions { display: flex; flex-wrap: wrap; gap: .25rem; }
  .insert-picker { display: grid; gap: .6rem; padding: .75rem; border: 1px dashed color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); border-radius: .75rem; }
  .kbd { padding: 0 .3rem; border: 1px solid var(--border); border-bottom-width: 2px; border-radius: .3rem; background: var(--muted); font: 600 .7rem/1.4 ui-monospace, monospace; color: var(--foreground); }
  .asset-choices { display: grid; grid-template-columns: minmax(0, 1fr); gap: .5rem; }
  .choice__thumb { flex: none; width: 2.25rem; height: 2.25rem; border-radius: .4rem; object-fit: cover; background: var(--muted); }
</style>
