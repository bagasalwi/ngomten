<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  /**
   * Ranking List content: the header texts, the value options and the rows (add, remove, move up
   * and down or drag, a still per row with its focus and zoom, a text or logo title, the two pill
   * parts, the value and the credit). Emits `change` with the whole slide content; the page saves it.
   * `compact` (easy mode) keeps the header to the value type and each row to its still, title,
   * pill and value; the rest stays in "Edit lanjutan".
   * `slots` (the preview's image slots): a still or logo clicked in the preview highlights and
   * opens its row here, the row's image buttons select it, and pasted or dropped images land here.
   */
  import { createEventDispatcher, onMount, tick } from "svelte";
  import {
    RANKING_MIN_ROWS, RANKING_TEXT_LIMITS, RANKING_TITLE_FONTS, RANKING_VALUE_TYPES,
    formatRankingValue, newRankingRow, normalizeRankingContent, orderedRankingRows, parseRankingSlot, rankingSlotId, rankingSubtitleParts,
    type RankingContent, type RankingRow,
  } from "@mokusocial/template-engine";
  import { modal } from "$lib/modal";
  import { revealSlotControl, type ImageSlotController } from "$lib/image-slots";
  import Icon from "./Icon.svelte";

  export let content: Record<string, any> = {};
  /** The content's images (uploads, source images, video frames). */
  export let imageAssets: any[] = [];
  /** Rows the current format holds (6 for 4:5, 8 for 9:16). */
  export let maxRows = 6;
  export let compact = false;
  export let idPrefix = "ranking";
  export let disabled = false;
  /** Uploads a content image and returns its asset (the page adds it to its assets). */
  export let uploadImage: ((file: File) => Promise<any>) | null = null;
  /** Shows the header fields (the full editor); easy mode has its own title and subtitle fields. */
  export let showHeader = true;
  /** The preview's image slots (rows.<index>.still / .logo), or null. */
  export let slots: ImageSlotController | null = null;

  const dispatch = createEventDispatcher<{ change: Record<string, any> }>();
  $: list = normalizeRankingContent(content);
  $: rows = list.rows;
  $: display = orderedRankingRows(list);
  $: placeOf = new Map(display.map((row, place) => [row.id, place]));
  $: autoSorted = list.sortMode === "value" && (list.valueType === "score" || list.valueType === "text");
  $: parts = rankingSubtitleParts(list.subtitle);

  function emit(next: Partial<RankingContent>) {
    dispatch("change", { ...content, ...list, ...next });
  }
  function setRows(next: RankingRow[]) { emit({ rows: next }); }
  function patchRow(index: number, next: Partial<RankingRow>) {
    setRows(rows.map((row, i) => (i === index ? { ...row, ...next } : row)));
  }
  function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= rows.length) return;
    slots?.clear();
    const next = [...rows];
    [next[index], next[target]] = [next[target], next[index]];
    setRows(next);
  }
  function remove(index: number) {
    if (rows.length <= RANKING_MIN_ROWS) return;
    if (openRow === rows[index].id) openRow = "";
    slots?.clear();
    setRows(rows.filter((_, i) => i !== index));
  }
  function add() {
    if (rows.length >= maxRows) return;
    const last = rows[rows.length - 1];
    // A new row takes the previous row's look (font, pill labels) so a list stays uniform.
    const row = newRankingRow({ titleFont: last?.titleFont || "serif", pillLeft: last?.pillLeft || "", showPillLeft: last?.showPillLeft ?? true, showPillRight: last?.showPillRight ?? true });
    openRow = row.id;
    setRows([...rows, row]);
  }

  // --- Subtitle parts ---
  function setParts(next: string[]) { emit({ subtitle: next.join(" • ") }); }
  function setPart(index: number, value: string) {
    // A typed separator would split the part; keep it as one part.
    setParts(parts.map((part, i) => (i === index ? value.replace(/[•|]/g, " ") : part)));
  }

  // --- Expanded row ---
  let openRow = "";
  $: if (!openRow && rows.length && !compact) openRow = rows[0].id;

  // --- Drag to reorder (pointer devices; the arrows do the same on touch) ---
  let dragFrom = -1;
  let dragOver = -1;
  function drop(index: number) {
    if (dragFrom < 0 || dragFrom === index) { dragFrom = dragOver = -1; return; }
    slots?.clear();
    const next = [...rows];
    const [moved] = next.splice(dragFrom, 1);
    next.splice(index, 0, moved);
    dragFrom = dragOver = -1;
    setRows(next);
  }

  // --- Images ---
  const urlOf = (reference: string) => {
    if (!reference) return "";
    if (reference.startsWith("/") || reference.startsWith("http")) return reference;
    const asset = imageAssets.find((item: any) => item.id === reference);
    return asset ? `/api/storage/${asset.storageKey}` : "";
  };
  const nameOf = (reference: string) => imageAssets.find((item: any) => item.id === reference)?.originalFilename || (reference ? "Gambar" : "");
  let pickerRow = -1;
  let uploading = false;
  let uploadError = "";
  let uploadInput: HTMLInputElement;
  async function uploadStill(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !uploadImage || pickerRow < 0) return;
    uploading = true;
    uploadError = "";
    try {
      const asset = await uploadImage(file);
      patchRow(pickerRow, { image: asset.id });
      pickerRow = -1;
    } catch (error) {
      uploadError = error instanceof Error ? error.message : "Gagal mengunggah gambar.";
    } finally {
      uploading = false;
      input.value = "";
    }
  }

  // Drag on the still to move its focus point.
  let panFrame = 0;
  function startPan(event: PointerEvent, index: number) {
    const pad = event.currentTarget as HTMLElement;
    const row = rows[index];
    if (!row.image) return;
    pad.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY, cropX: row.cropX, cropY: row.cropY };
    const rect = pad.getBoundingClientRect();
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(panFrame);
      panFrame = requestAnimationFrame(() => {
        const clamp = (value: number) => Math.round(Math.min(100, Math.max(0, value)));
        patchRow(index, { cropX: clamp(start.cropX - ((e.clientX - start.x) / rect.width) * 100), cropY: clamp(start.cropY - ((e.clientY - start.y) / rect.height) * 100) });
      });
    };
    const end = () => { pad.removeEventListener("pointermove", move); pad.removeEventListener("pointerup", end); pad.removeEventListener("pointercancel", end); };
    pad.addEventListener("pointermove", move);
    pad.addEventListener("pointerup", end);
    pad.addEventListener("pointercancel", end);
  }
  function panKey(event: KeyboardEvent, index: number) {
    const step = event.shiftKey ? 10 : 2;
    const row = rows[index];
    const by: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const delta = by[event.key];
    if (!delta) return;
    event.preventDefault();
    patchRow(index, { cropX: Math.min(100, Math.max(0, row.cropX + delta[0])), cropY: Math.min(100, Math.max(0, row.cropY + delta[1])) });
  }

  // --- Title logo (transparent PNG through the branding upload) ---
  let logoBusy = -1;
  let logoError = "";
  /** Stores a title logo in the workspace branding; returns its /api/storage URL. */
  async function uploadLogoFile(file: File): Promise<string> {
    const form = new FormData();
    form.append("file", file);
    form.append("category", "ranking-logo");
    const response = await fetch("/api/branding/upload", { method: "POST", body: form });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.url) throw new Error(payload.message || payload.error || "Logo gagal diunggah.");
    return payload.url;
  }
  async function uploadLogo(event: Event, index: number) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || index < 0) return;
    logoBusy = index;
    logoError = "";
    const rowId = rows[index]?.id;
    try {
      const url = await uploadLogoFile(file);
      patchRowById(rowId, { titleMode: "logo", titleLogo: url });
    } catch (error) {
      logoError = error instanceof Error ? error.message : "Logo gagal diunggah.";
    } finally {
      logoBusy = -1;
      input.value = "";
    }
  }

  // --- Image slots (preview click, paste, drop) ---
  /** Patch a row by id: an upload may finish after rows moved. */
  function patchRowById(rowId: string | undefined, next: Partial<RankingRow>) {
    const index = rows.findIndex((row) => row.id === rowId);
    if (index < 0) throw new Error("Baris ini sudah dihapus.");
    patchRow(index, next);
  }
  $: slotState = $slots;
  $: activeSlot = slotState?.selected ? parseRankingSlot(slotState.selected) : null;
  let root: HTMLElement;
  let logoPickRow = -1;
  let logoPickInput: HTMLInputElement;
  function selectSlot(index: number, part: "still" | "logo") {
    slots?.select(rankingSlotId(index, part), "panel");
  }
  /** Upload a pasted or dropped image into a row: a still to the content's images, a logo to the branding. */
  async function assignSlot(slot: string, file: File) {
    const target = parseRankingSlot(slot);
    const rowId = target ? rows[target.index]?.id : undefined;
    if (!target || !rowId) throw new Error("Baris ini sudah tidak ada. Pilih gambar lain di preview.");
    if (target.part === "still") {
      if (!uploadImage) throw new Error("Gambar tidak bisa diunggah di sini.");
      const asset = await uploadImage(file);
      patchRowById(rowId, { image: asset.id, cropX: 50, cropY: 50, zoom: 1 });
      if (rows[pickerRow]?.id === rowId) pickerRow = -1;
    } else {
      logoBusy = target.index;
      try {
        patchRowById(rowId, { titleMode: "logo", titleLogo: await uploadLogoFile(file) });
      } finally {
        logoBusy = -1;
      }
    }
  }
  function pickSlot(slot: string) {
    const target = parseRankingSlot(slot);
    if (!target || !rows[target.index]) return;
    if (target.part === "still") { uploadError = ""; pickerRow = target.index; }
    else { logoError = ""; logoPickRow = target.index; logoPickInput?.click(); }
  }
  onMount(() => {
    if (!slots) return;
    const release = slots.handle({ assign: assignSlot, pick: pickSlot });
    // A slot clicked in the preview: open (full editor) and show its row.
    const stop = slots.onSelect(async (slot, origin) => {
      const target = slot ? parseRankingSlot(slot) : null;
      if (!target || origin !== "preview" || !rows[target.index]) return;
      if (!compact) openRow = rows[target.index].id;
      await tick();
      const row = root?.querySelector<HTMLElement>(`[data-row-index="${target.index}"]`);
      if (row) revealSlotControl(row);
    });
    return () => { release(); stop(); };
  });

  const valueText = (row: RankingRow & { index: number }) => {
    const parts = formatRankingValue(list, row, placeOf.get(row.id) ?? row.index, rows.length);
    return `${parts.prefix}${parts.main}${parts.suffix}`;
  };
  const id = (suffix: string) => `${idPrefix}-${suffix}`;
</script>

<div class="rk" class:rk--compact={compact} bind:this={root}>
  {#if showHeader && !compact}
    <section class="ins-section rk-group" aria-labelledby={id("header")}>
      <div class="ins-heading"><h3 id={id("header")}>Judul daftar</h3></div>
      <label class="ins-label" for={id("title")}>Judul
        <textarea id={id("title")} rows="2" class="{ui.textarea} font-semibold" maxlength={RANKING_TEXT_LIMITS.title} {disabled} value={list.title} placeholder="WEEKLY ANIME RATING" on:input={(e) => emit({ title: e.currentTarget.value })}></textarea>
        <span class="text-muted-foreground text-xs">Tulis **kata** untuk warna aksen. Teks mengecil otomatis agar muat.</span>
      </label>
      <div class="ins-label" role="group" aria-labelledby={id("parts-label")}>
        <span id={id("parts-label")}>Subjudul</span>
        {#each parts as part, index (index)}
          <div class="rk-part">
            <input type="text" class="{ui.input}" aria-label={`Bagian subjudul ${index + 1}`} maxlength="40" {disabled} value={part} on:input={(e) => setPart(index, e.currentTarget.value)} />
            <button type="button" class={buttonVariants({ variant: "ghost", class: "rk-icon" })} aria-label={`Hapus bagian subjudul ${index + 1}`} {disabled} on:click={() => setParts(parts.filter((_, i) => i !== index))}><Icon name="trash" size={15} /></button>
          </div>
        {/each}
        <button type="button" class={buttonVariants({ variant: "outline", class: "rk-add" })} disabled={disabled || parts.length >= RANKING_TEXT_LIMITS.subtitleParts} on:click={() => setParts([...parts, "BAGIAN"])}><Icon name="plus" size={14} />Tambah bagian {parts.length >= RANKING_TEXT_LIMITS.subtitleParts ? `(maksimal ${RANKING_TEXT_LIMITS.subtitleParts})` : ""}</button>
        <span class="text-muted-foreground text-xs">Bagian dipisah tanda • berwarna aksen. Kosongkan semua untuk menyembunyikan subjudul.</span>
      </div>
    </section>
  {/if}

  <section class="ins-section rk-group" aria-labelledby={id("value")}>
    <div class="ins-heading"><h3 id={id("value")}>Nilai di kanan</h3></div>
    <div class="seg rk-seg" role="group" aria-label="Jenis nilai">
      {#each RANKING_VALUE_TYPES as type (type.id)}
        <button type="button" aria-pressed={list.valueType === type.id} title={type.hint} {disabled} on:click={() => emit({ valueType: type.id })}>{type.label}</button>
      {/each}
    </div>
    <p class="text-muted-foreground text-xs mb-0">{RANKING_VALUE_TYPES.find((type) => type.id === list.valueType)?.hint}</p>
    {#if !compact && list.valueType === "score"}
      <div class="rk-grid">
        <label class="ins-label" for={id("decimals")}>Desimal
          <select id={id("decimals")} class="{ui.select}" {disabled} value={String(list.scoreDecimals)} on:change={(e) => emit({ scoreDecimals: Number(e.currentTarget.value) })}>
            <option value="0">Tanpa (9)</option><option value="1">Satu (9.6)</option><option value="2">Dua (9.60)</option>
          </select>
        </label>
        <label class="ins-label" for={id("separator")}>Pemisah
          <select id={id("separator")} class="{ui.select}" {disabled} value={list.scoreSeparator} on:change={(e) => emit({ scoreSeparator: e.currentTarget.value === "," ? "," : "." })}>
            <option value=".">Titik (9.6)</option><option value=",">Koma (9,6)</option>
          </select>
        </label>
        <label class="ins-label" for={id("outof")}>Skala
          <select id={id("outof")} class="{ui.select}" {disabled} value={String(list.scoreOutOf)} on:change={(e) => emit({ scoreOutOf: Number(e.currentTarget.value) })}>
            <option value="0">Tanpa</option><option value="5">/5</option><option value="10">/10</option><option value="100">/100</option>
          </select>
        </label>
      </div>
    {:else if !compact && list.valueType === "rank"}
      <div class="rk-grid">
        <label class="ins-label" for={id("rank-start")}>Mulai dari
          <input id={id("rank-start")} type="number" min="1" max="999" class="{ui.input}" {disabled} value={list.rankStart} on:change={(e) => emit({ rankStart: Math.max(1, Math.min(999, Math.round(Number(e.currentTarget.value) || 1))) })} />
        </label>
        <label class="flex items-center gap-2 rk-switch"><input class="{ui.switch}" type="checkbox" role="switch" {disabled} checked={list.rankHash} on:change={(e) => emit({ rankHash: e.currentTarget.checked })} /><span class="text-sm">Pakai tanda #</span></label>
        <label class="flex items-center gap-2 rk-switch"><input class="{ui.switch}" type="checkbox" role="switch" {disabled} checked={list.rankDescending} on:change={(e) => emit({ rankDescending: e.currentTarget.checked })} /><span class="text-sm">Hitung mundur (3, 2, 1)</span></label>
      </div>
    {/if}
    {#if list.valueType === "score" || list.valueType === "text"}
      <div class="ins-label" role="group" aria-labelledby={id("sort-label")}>
        <span id={id("sort-label")}>Urutan baris</span>
        <div class="seg rk-seg" role="group" aria-labelledby={id("sort-label")}>
          <button type="button" aria-pressed={list.sortMode === "manual"} {disabled} on:click={() => emit({ sortMode: "manual" })}>Manual</button>
          <button type="button" aria-pressed={list.sortMode === "value"} {disabled} on:click={() => emit({ sortMode: "value" })}>Nilai tertinggi dulu</button>
        </div>
      </div>
    {/if}
  </section>

  <section class="ins-section rk-group" aria-labelledby={id("rows")}>
    <div class="ins-heading"><h3 id={id("rows")}>Baris</h3><span class="text-muted-foreground text-xs tabular-nums">{rows.length} / {maxRows}</span></div>
    {#if autoSorted}<p class="text-muted-foreground text-xs mb-0">Baris diurutkan otomatis dari nilai tertinggi. Pilih urutan Manual untuk menggeser sendiri.</p>{/if}
    <ol class="rk-rows" data-image-slot-keep>
      <!-- Listed as stored (a value being typed never jumps away); numbered by the row's place in the image. -->
      {#each rows as row, index (row.id)}
        {@const place = placeOf.get(row.id) ?? index}
        {@const shown = display[place]}
        <li class="rk-row" class:is-open={compact || openRow === row.id} class:is-over={dragOver === index && dragFrom !== index} class:is-slot={activeSlot?.index === index} data-row-index={index}
          draggable={!compact && !autoSorted && !disabled ? "true" : "false"}
          on:dragstart={(event) => { dragFrom = index; event.dataTransfer?.setData("text/plain", row.id); }}
          on:dragover|preventDefault={() => (dragOver = index)}
          on:dragleave={() => { if (dragOver === index) dragOver = -1; }}
          on:drop|preventDefault={() => drop(index)}
          on:dragend={() => (dragFrom = dragOver = -1)}>
          <div class="rk-row__head">
            {#if !compact && !autoSorted}<span class="rk-grip" aria-hidden="true" title="Seret untuk memindah"><Icon name="move" size={16} /></span>{/if}
            <button type="button" class="rk-thumb" aria-label={`Pilih gambar baris ${place + 1}`} aria-pressed={slots ? activeSlot?.index === index && activeSlot.part === "still" : undefined} {disabled} on:click={() => { selectSlot(index, "still"); uploadError = ""; pickerRow = index; }}>
              {#if urlOf(row.image)}<img src={urlOf(row.image)} alt="" style:object-position={`${row.cropX}% ${row.cropY}%`} />{:else}<Icon name="image" size={18} />{/if}
            </button>
            {#if compact}
              <span class="rk-row__num tabular-nums">#{place + 1}</span>
            {:else}
              <button type="button" class="rk-row__summary" aria-expanded={openRow === row.id} aria-controls={id(`row-${row.id}`)} on:click={() => (openRow = openRow === row.id ? "" : row.id)}>
                <span class="rk-row__num tabular-nums">{place + 1}</span>
                <span class="rk-row__title">{row.titleMode === "logo" ? (row.titleLogo ? "Logo judul" : "Logo belum diunggah") : row.title || "Judul kosong"}</span>
                {#if shown && list.valueType !== "none"}<span class="rk-row__value tabular-nums">{valueText(shown) || "–"}</span>{/if}
                <Icon name={openRow === row.id ? "chevron-up" : "chevron-down"} size={14} />
              </button>
            {/if}
            <span class="rk-row__tools">
              <button type="button" class={buttonVariants({ variant: "ghost", class: "rk-icon" })} aria-label={`Naikkan baris ${place + 1}`} title="Naikkan" disabled={disabled || autoSorted || index === 0} on:click={() => move(index, -1)}><Icon name="chevron-up" size={15} /></button>
              <button type="button" class={buttonVariants({ variant: "ghost", class: "rk-icon" })} aria-label={`Turunkan baris ${place + 1}`} title="Turunkan" disabled={disabled || autoSorted || index === rows.length - 1} on:click={() => move(index, 1)}><Icon name="chevron-down" size={15} /></button>
              <button type="button" class={buttonVariants({ variant: "ghost", class: "rk-icon rk-danger" })} aria-label={`Hapus baris ${place + 1}`} title={rows.length <= RANKING_MIN_ROWS ? `Minimal ${RANKING_MIN_ROWS} baris` : "Hapus baris"} disabled={disabled || rows.length <= RANKING_MIN_ROWS} on:click={() => remove(index)}><Icon name="trash" size={15} /></button>
            </span>
          </div>

          {#if compact}
            <div class="rk-row__body rk-row__body--compact">
              <input type="text" class="{ui.input} font-semibold" aria-label={`Judul baris ${place + 1}`} placeholder="Judul" maxlength={RANKING_TEXT_LIMITS.rowTitle} disabled={disabled || row.titleMode === "logo"} value={row.titleMode === "logo" ? "Logo judul (Edit lanjutan)" : row.title} on:input={(e) => patchRow(index, { title: e.currentTarget.value })} />
              <div class="rk-grid rk-grid--pill">
                <input type="text" class="{ui.input}" aria-label={`Label kiri baris ${place + 1}`} placeholder="SEASON 1" maxlength={RANKING_TEXT_LIMITS.pill} {disabled} value={row.pillLeft} on:input={(e) => patchRow(index, { pillLeft: e.currentTarget.value })} />
                <input type="text" class="{ui.input}" aria-label={`Label kanan baris ${place + 1}`} placeholder="Episode 1" maxlength={RANKING_TEXT_LIMITS.pill} {disabled} value={row.pillRight} on:input={(e) => patchRow(index, { pillRight: e.currentTarget.value })} />
              </div>
              {#if list.valueType === "score" || list.valueType === "text"}
                <input type="text" class="{ui.input} tabular-nums" aria-label={`Nilai baris ${place + 1}`} placeholder={list.valueType === "score" ? "9.6" : "2,5 JT"} inputmode={list.valueType === "score" ? "decimal" : "text"} maxlength={RANKING_TEXT_LIMITS.value} {disabled} value={row.value} on:input={(e) => patchRow(index, { value: e.currentTarget.value })} />
              {/if}
            </div>
          {:else if openRow === row.id}
            <div class="rk-row__body" id={id(`row-${row.id}`)}>
              <div class="ins-label">
                <span class="ins-label-row"><span>Gambar</span><span class="text-muted-foreground text-xs truncate">{nameOf(row.image) || "Belum dipilih"}</span></span>
                {#if urlOf(row.image)}
                  <div class="rk-pad" role="slider" tabindex="0" aria-label={`Fokus gambar baris ${place + 1}. Seret atau pakai tombol panah.`} aria-valuetext={`${row.cropX}% horizontal, ${row.cropY}% vertikal`} aria-valuenow={row.cropX} aria-valuemin={0} aria-valuemax={100}
                    on:pointerdown={(event) => startPan(event, index)} on:keydown={(event) => panKey(event, index)}>
                    <img src={urlOf(row.image)} alt="" draggable="false" style:object-position={`${row.cropX}% ${row.cropY}%`} style:transform={`scale(${row.zoom})`} style:transform-origin={`${row.cropX}% ${row.cropY}%`} />
                    <span class="rk-pad__hint"><Icon name="move" size={13} />Seret untuk mengatur fokus</span>
                  </div>
                {/if}
                <div class="rk-actions">
                  <button type="button" class="{buttonVariants({ variant: "outline" })}" {disabled} on:click={() => { selectSlot(index, "still"); uploadError = ""; pickerRow = index; }}><Icon name="image" size={15} />{row.image ? "Ganti gambar" : "Pilih gambar"}</button>
                  {#if row.image}<button type="button" class="{buttonVariants({ variant: "ghost" })}" {disabled} on:click={() => patchRow(index, { image: "" })}>Tanpa gambar</button>{/if}
                </div>
              </div>
              {#if row.image}
                <label class="ins-label">
                  <span class="ins-label-row"><span>Zoom</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(row.zoom * 100)}%</span></span>
                  <input type="range" class="{ui.range}" min="100" max="250" step="5" {disabled} value={Math.round(row.zoom * 100)} on:input={(e) => patchRow(index, { zoom: Number(e.currentTarget.value) / 100 })} />
                </label>
              {/if}

              <div class="ins-label" role="group" aria-labelledby={id(`title-mode-${row.id}`)}>
                <span id={id(`title-mode-${row.id}`)}>Judul baris</span>
                <div class="seg rk-seg">
                  <button type="button" aria-pressed={row.titleMode === "text"} {disabled} on:click={() => patchRow(index, { titleMode: "text" })}>Teks</button>
                  <button type="button" aria-pressed={row.titleMode === "logo"} {disabled} on:click={() => patchRow(index, { titleMode: "logo" })}>Logo PNG</button>
                </div>
              </div>
              {#if row.titleMode === "text"}
                <input type="text" class="{ui.input} font-semibold" aria-label={`Judul baris ${place + 1}`} placeholder="Judul" maxlength={RANKING_TEXT_LIMITS.rowTitle} {disabled} value={row.title} on:input={(e) => patchRow(index, { title: e.currentTarget.value })} />
                <div class="seg rk-seg" role="group" aria-label={`Gaya huruf judul baris ${place + 1}`}>
                  {#each RANKING_TITLE_FONTS as font (font.id)}
                    <button type="button" aria-pressed={row.titleFont === font.id} {disabled} style:font-family={font.family} on:click={() => patchRow(index, { titleFont: font.id })}>{font.label}</button>
                  {/each}
                </div>
              {:else}
                <div class="rk-logo">
                  <button type="button" class="rk-logo__preview" aria-label={`Pilih slot logo baris ${place + 1} untuk ditempel`} aria-pressed={slots ? activeSlot?.index === index && activeSlot.part === "logo" : undefined} disabled={disabled || !slots} on:click={() => selectSlot(index, "logo")}>{#if urlOf(row.titleLogo)}<img src={urlOf(row.titleLogo)} alt={`Logo judul baris ${place + 1}`} />{:else}<Icon name="image" size={18} />{/if}</button>
                  <label class={buttonVariants({ variant: "outline", class: "rk-logo__upload" })}>
                    <Icon name={logoBusy === index ? "refresh" : "upload"} size={15} />{logoBusy === index ? "Mengunggah…" : row.titleLogo ? "Ganti logo" : "Unggah logo"}
                    <input type="file" class="sr-only" accept="image/png,image/webp,image/svg+xml" disabled={disabled || logoBusy >= 0} on:change={(event) => uploadLogo(event, index)} />
                  </label>
                </div>
                <input type="text" class="{ui.input}" aria-label={`Teks alternatif logo baris ${place + 1}`} placeholder="Nama judul (untuk teks alternatif)" maxlength={RANKING_TEXT_LIMITS.rowTitle} {disabled} value={row.title} on:input={(e) => patchRow(index, { title: e.currentTarget.value })} />
                <span class="text-muted-foreground text-xs">PNG transparan paling rapi. Logo tersimpan di branding workspace.{#if slots}{" "}Klik kotak logo, lalu tempel dengan Ctrl+V.{/if}</span>
                {#if logoError && logoBusy < 0}<p class="text-destructive text-sm mb-0" role="alert">{logoError}</p>{/if}
              {/if}

              <div class="ins-label" role="group" aria-labelledby={id(`pill-${row.id}`)}>
                <span id={id(`pill-${row.id}`)}>Label pil</span>
                <div class="rk-pill-field">
                  <input type="text" class="{ui.input}" aria-label={`Label kiri baris ${place + 1}`} placeholder="SEASON 1" maxlength={RANKING_TEXT_LIMITS.pill} disabled={disabled || !row.showPillLeft} value={row.pillLeft} on:input={(e) => patchRow(index, { pillLeft: e.currentTarget.value })} />
                  <label class="flex items-center gap-2 rk-switch"><input class="{ui.switch}" type="checkbox" role="switch" aria-label={`Tampilkan label kiri baris ${place + 1}`} {disabled} checked={row.showPillLeft} on:change={(e) => patchRow(index, { showPillLeft: e.currentTarget.checked })} /><span class="text-sm">Isi</span></label>
                </div>
                <div class="rk-pill-field">
                  <input type="text" class="{ui.input}" aria-label={`Label kanan baris ${place + 1}`} placeholder="Episode 1" maxlength={RANKING_TEXT_LIMITS.pill} disabled={disabled || !row.showPillRight} value={row.pillRight} on:input={(e) => patchRow(index, { pillRight: e.currentTarget.value })} />
                  <label class="flex items-center gap-2 rk-switch"><input class="{ui.switch}" type="checkbox" role="switch" aria-label={`Tampilkan label kanan baris ${place + 1}`} {disabled} checked={row.showPillRight} on:change={(e) => patchRow(index, { showPillRight: e.currentTarget.checked })} /><span class="text-sm">Garis</span></label>
                </div>
              </div>

              {#if list.valueType === "score" || list.valueType === "text"}
                <label class="ins-label">Nilai
                  <input type="text" class="{ui.input} tabular-nums" placeholder={list.valueType === "score" ? "9.6" : "2,5 JT"} inputmode={list.valueType === "score" ? "decimal" : "text"} maxlength={RANKING_TEXT_LIMITS.value} {disabled} value={row.value} on:input={(e) => patchRow(index, { value: e.currentTarget.value })} />
                </label>
              {:else if list.valueType === "rank" && shown}
                <p class="text-muted-foreground text-xs mb-0">Peringkat otomatis: <strong>{valueText(shown)}</strong> (urutan baris).</p>
              {/if}
              <label class="ins-label">Kredit (opsional)
                <input type="text" class="{ui.input}" placeholder="@akun atau © Studio" maxlength={RANKING_TEXT_LIMITS.credit} {disabled} value={row.credit} on:input={(e) => patchRow(index, { credit: e.currentTarget.value })} />
                <span class="text-muted-foreground text-xs">Kecil di pojok kanan atas. Diawali @ memakai ikon Instagram.</span>
              </label>
            </div>
          {/if}
        </li>
      {/each}
    </ol>
    <input bind:this={logoPickInput} type="file" class="sr-only" tabindex="-1" aria-hidden="true" accept="image/png,image/webp,image/svg+xml" on:change={(event) => { const index = logoPickRow; logoPickRow = -1; void uploadLogo(event, index); }} />
    {#if logoError && logoBusy < 0 && compact}<p class="text-destructive text-sm mb-0" role="alert">{logoError}</p>{/if}
    <button type="button" class={buttonVariants({ variant: "outline", class: "rk-add" })} disabled={disabled || rows.length >= maxRows} on:click={add}><Icon name="plus" size={14} />Tambah baris</button>
    {#if rows.length >= maxRows}<p class="text-muted-foreground text-xs mb-0">{maxRows === 6 ? "Maksimal 6 baris di format 4:5. Pilih 9:16 di Media & Gaya untuk 8 baris." : `Maksimal ${maxRows} baris.`}</p>{/if}
  </section>
</div>

<dialog class="app-dialog app-dialog--lg app-dialog--sheet" aria-labelledby={id("picker-title")} use:modal={pickerRow >= 0} on:close={() => (pickerRow = -1)}>
  <div class="app-dialog__content rk-picker">
    <div class="app-dialog__header">
      <h3 id={id("picker-title")} class="app-dialog__title">Gambar untuk baris {(placeOf.get(rows[pickerRow]?.id) ?? pickerRow) + 1}</h3>
      <button type="button" class="{buttonVariants({ variant: "ghost", size: "icon-sm" })}" aria-label="Tutup pemilih gambar" on:click={() => (pickerRow = -1)}><Icon name="close" /></button>
    </div>
    <div class="app-dialog__body rk-picker__body">
      {#if uploadImage}
        <div class="rk-picker__upload">
          <div><p class="font-bold mb-0">Unggah gambar baru</p><p class="text-muted-foreground text-xs mb-0">JPG, PNG, atau WebP · maksimal 20 MB{#if slots} · atau salin gambar lalu tekan Ctrl+V{/if}</p></div>
          <button type="button" class="{buttonVariants({ variant: "outline" })}" disabled={uploading} on:click={() => uploadInput?.click()}><Icon name="upload" size={15} />{uploading ? "Mengunggah…" : "Unggah gambar"}</button>
          <input bind:this={uploadInput} class="sr-only" type="file" accept="image/png,image/jpeg,image/webp" on:change={uploadStill} />
        </div>
      {/if}
      {#if uploadError}<p class="text-destructive text-sm mb-0" role="alert">{uploadError}</p>{/if}
      {#if imageAssets.length === 0}
        <p class="py-6 text-center text-muted-foreground mb-0">Belum ada gambar di konten ini. Unggah gambar atau ambil frame dari video.</p>
      {:else}
        <div class="rk-picker__grid" aria-label="Gambar konten">
          {#each imageAssets as asset (asset.id)}
            <button type="button" class="rk-picker__asset" aria-pressed={pickerRow >= 0 && rows[pickerRow]?.image === asset.id} on:click={() => { patchRow(pickerRow, { image: asset.id, cropX: 50, cropY: 50, zoom: 1 }); pickerRow = -1; }}>
              <img src={`/api/storage/${asset.storageKey}`} alt="" />
              <span>{asset.role === "frame" ? "Frame video" : asset.originalFilename || asset.id}</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</dialog>

<style>
  .rk { display: grid; gap: 1.25rem; min-width: 0; }
  .rk-group { display: grid; gap: .75rem; min-width: 0; }
  .rk-seg { max-width: 100%; }
  .rk-seg button { min-height: 2.75rem; }
  .rk-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr)); gap: .5rem .75rem; align-items: end; }
  .rk-grid--pill { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .rk-switch { display: flex; align-items: center; gap: .5rem; min-height: 2.75rem; margin: 0; font-size: .8125rem; }
  .rk-part { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .35rem; }
  .rk-icon { min-width: 2.75rem; min-height: 2.75rem; padding: 0; justify-content: center; }
  .rk-danger:hover:not(:disabled), .rk-danger:focus-visible { color: var(--destructive); }
  .rk-add { width: 100%; min-height: 2.75rem; }
  .rk-rows { display: grid; gap: .5rem; margin: 0; padding: 0; list-style: none; }
  .rk-row { display: grid; gap: .5rem; min-width: 0; padding: .5rem; border: 1px solid var(--border); border-radius: .75rem; background: var(--card); }
  .rk-row.is-open { border-color: color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); }
  /* The row of the image slot selected in the preview: ink (DESIGN.md: selected states are ink). */
  .rk-row.is-slot { border-color: var(--foreground); box-shadow: 0 0 0 1px var(--foreground); }
  .rk-thumb[aria-pressed="true"], .rk-logo__preview[aria-pressed="true"] { border: 2px solid var(--foreground); }
  .rk-row.is-over { border-style: dashed; border-color: var(--foreground); }
  .rk-row__head { display: flex; align-items: center; gap: .4rem; min-width: 0; }
  /* Phones (the page scrolls): the preview stays stuck under the app bar; scroll a row in below it. */
  .rk-row { scroll-margin: 1rem; }
  @media (max-width: 767px) { .rk-row { scroll-margin-top: calc(min(46dvh, 27rem) + 6rem); } }
  .rk-grip { display: none; color: var(--muted-foreground); cursor: grab; }
  @media (hover: hover) and (pointer: fine) { .rk-grip { display: inline-flex; } }
  .rk-thumb { flex: none; display: grid; width: 3.5rem; height: 2.75rem; place-items: center; overflow: hidden; padding: 0; border: 1px solid var(--border); border-radius: .5rem; background: var(--muted); color: var(--muted-foreground); cursor: pointer; }
  .rk-thumb img { width: 100%; height: 100%; object-fit: cover; }
  .rk-thumb:focus-visible, .rk-row__summary:focus-visible, .rk-pad:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .rk-row__summary { flex: 1; display: flex; align-items: center; gap: .5rem; min-width: 0; min-height: 2.75rem; padding: 0 .25rem; border: 0; background: transparent; color: var(--foreground); text-align: left; cursor: pointer; }
  .rk-row__num { flex: none; min-width: 1.5rem; color: var(--muted-foreground); font-size: .75rem; font-weight: 700; }
  .rk--compact .rk-row__num { flex: 1; }
  .rk-row__title { flex: 1; min-width: 0; overflow: hidden; font-size: .8125rem; font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
  .rk-row__value { flex: none; font-size: .8125rem; font-weight: 700; }
  .rk-row__tools { display: inline-flex; flex: none; margin-left: auto; }
  .rk-row__body { display: grid; gap: .75rem; min-width: 0; padding: .25rem .25rem .5rem; }
  .rk-row__body--compact { gap: .5rem; padding: 0; }
  .rk-pad { position: relative; height: 5.5rem; overflow: hidden; border: 1px solid var(--border); border-radius: .5rem; background: #18181b; cursor: grab; touch-action: none; user-select: none; }
  .rk-pad:active { cursor: grabbing; }
  .rk-pad img { width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
  .rk-pad__hint { position: absolute; left: .4rem; bottom: .4rem; display: inline-flex; align-items: center; gap: .25rem; padding: .15rem .45rem; border-radius: 100rem; background: rgba(0, 0, 0, .6); color: #fff; font-size: .6875rem; font-weight: 600; }
  .rk-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
  .rk-actions button, .rk-logo__upload { min-height: 2.75rem; }
  .rk-logo { display: flex; align-items: center; gap: .75rem; }
  .rk-logo__preview { display: grid; width: 6rem; height: 3rem; min-height: 2.75rem; place-items: center; overflow: hidden; padding: 0; border: 1px dashed color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); border-radius: .5rem; background: #1B2A47; color: #fff; cursor: pointer; }
  .rk-logo__preview:disabled { cursor: default; opacity: 1; }
  .rk-logo__preview:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .rk-logo__preview img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .rk-pill-field { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5rem; align-items: center; }
  .rk-picker { max-height: min(46rem, 92dvh); }
  .rk-picker__body { display: flex; min-height: 0; flex-direction: column; gap: 1rem; }
  .rk-picker__upload { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .75rem; padding: .75rem; border: 1px dashed color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); border-radius: .85rem; background: var(--muted); }
  .rk-picker__upload button { min-height: 2.75rem; }
  .rk-picker__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr)); gap: .65rem; overflow-y: auto; padding: .2rem; }
  .rk-picker__asset { overflow: hidden; padding: 0; border: 1px solid var(--border); border-radius: .75rem; background: var(--muted); text-align: left; cursor: pointer; }
  .rk-picker__asset:hover, .rk-picker__asset[aria-pressed="true"] { border-color: var(--foreground); }
  .rk-picker__asset img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: #18181b; }
  .rk-picker__asset span { display: block; overflow: hidden; padding: .45rem; color: var(--foreground); font-size: .75rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
</style>
