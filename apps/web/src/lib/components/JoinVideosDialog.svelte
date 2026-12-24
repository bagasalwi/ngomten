<script lang="ts">
  import { onDestroy } from "svelte";
  import { flip } from "svelte/animate";
  import { toast } from "svelte-sonner";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import {
    JOIN_ITEMS_MAX, JOIN_PHOTO_SECONDS, JOIN_TRANSITIONS, JOIN_VIDEOS_MAX, JOIN_VIDEOS_MAX_SECONDS, PHOTO_FITS, PHOTO_MOTIONS,
    joinedLength, joinListProblem, photoFocusMatters,
    type JoinKind, type JoinTransition, type PhotoFit, type PhotoMotion, type PhotoPart,
  } from "@ngomten/shared/src/join-videos";
  import { clockLabel } from "$lib/playback-time";
  import { uploadContentAsset } from "$lib/upload";
  import { uploadLimitError } from "$lib/upload-limits";
  import SizeField from "./editor/SizeField.svelte";
  import JoinPhotoPreview from "./JoinPhotoPreview.svelte";
  import Segmented from "./Segmented.svelte";
  import Icon from "./Icon.svelte";

  /**
   * Gabung video & foto (Gambar / Video in the Reels editor): the content's videos and photos in a
   * chosen order become one new video, made by the worker (POST …/assets/join), which the reel then
   * uses. Rows are dragged by their handle (or moved with the arrow keys on it, or Lebih awal / Lebih
   * akhir inside the row); a photo's row opens its own length, motion, Utuh or Isi penuh and focus
   * point over a moving preview (tahap 3). The parts follow each other with a cut or a fade. One photo
   * alone may become a video (docs/foto-jadi-video.md). The dialog may be closed while it works; the
   * result still arrives.
   */
  let { open = $bindable(false), contentId, videos, photos = [], mainId, onasset, onjoined }: {
    open?: boolean;
    contentId: string;
    /** The content's source videos. */
    videos: any[];
    /** The content's own pictures (no render, cover or video frame). */
    photos?: any[];
    mainId: string | null;
    /** A video or photo uploaded here (for the editor's list). */
    onasset: (asset: any) => void;
    /** The joined video, and the ids it was made of. */
    onjoined: (asset: any, order: string[]) => void;
  } = $props();

  /** One place in the order: the same photo may come twice, each with its own settings. `seconds` unset = Lama tiap foto. */
  type Row = { key: number; id: string; seconds?: number; motion: PhotoMotion; fit: PhotoFit; focusX: number; focusY: number };
  let nextKey = 0;
  const newRow = (id: string, part?: PhotoPart | null): Row => ({
    key: nextKey++, id, seconds: part?.seconds, motion: part?.motion ?? "auto", fit: part?.fit ?? "fit", focusX: part?.focusX ?? 50, focusY: part?.focusY ?? 50,
  });

  let rows: Row[] = $state([]);
  let photoSeconds: number = $state(JOIN_PHOTO_SECONDS.default);
  let transition: JoinTransition = $state("cut");
  /** The row whose settings are open. */
  let openKey: number | null = $state(null);
  let dragKey: number | null = $state(null);
  /** Said to a screen reader after a move. */
  let moved = $state("");
  let uploading = $state(false), joining = $state(false), problem = $state("");
  let fileInput: HTMLInputElement | undefined = $state();
  let listEl: HTMLOListElement | undefined = $state();
  let scroller: HTMLDivElement | undefined = $state();
  /** Width / height of photos whose size the server does not know, measured here. */
  let measured: Record<string, number> = $state({});
  let poll: ReturnType<typeof setTimeout> | undefined;
  /** The editor was closed: its config is old by the time a join answers. */
  let gone = false;
  let stopDrag: (() => void) | null = null;
  onDestroy(() => { gone = true; clearTimeout(poll); stopDrag?.(); });
  let wasOpen = false;
  // Each opening starts from the reel's media; a join still running keeps its list.
  $effect(() => {
    if (open && !wasOpen && !joining) { rows = mainId && byId.has(mainId) ? [newRow(mainId)] : []; problem = ""; openKey = null; moved = ""; }
    wasOpen = open;
  });
  const reduceMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const byId = $derived(new Map([...videos, ...photos].map((asset) => [asset.id, asset])));
  // An upload's id goes in before the editor's list has it; it shows a moment later.
  const chosen = $derived(rows.filter((row) => byId.has(row.id)).map((row) => ({ row, asset: byId.get(row.id) })));
  const isPhoto = (asset: any) => asset?.type === "image";
  const kinds = $derived(chosen.map(({ asset }): JoinKind => (isPhoto(asset) ? "image" : "video")));
  const videoCount = $derived(kinds.filter((kind) => kind === "video").length);
  const hasPhoto = $derived(kinds.includes("image"));
  const onlyPhotos = $derived(chosen.length > 0 && videoCount === 0);
  const photoLength = (row: Row) => row.seconds ?? photoSeconds;
  const lengthOf = (item: { row: Row; asset: any }) => (isPhoto(item.asset) ? photoLength(item.row) : Number(item.asset.duration) || 0);
  const total = $derived(joinedLength(chosen.map(lengthOf), transition));
  const tooLong = $derived(total > JOIN_VIDEOS_MAX_SECONDS);
  const listProblem = $derived(chosen.length ? joinListProblem(kinds) : null);
  const ready = $derived(chosen.length > 0 && !listProblem && !tooLong && !uploading && !joining);
  const full = $derived(rows.length >= JOIN_ITEMS_MAX);
  const label = (asset: any) => asset.originalFilename || (isPhoto(asset) ? "Foto" : "Video");
  const canAdd = (asset: any) => !joining && !full && (isPhoto(asset) || videoCount < JOIN_VIDEOS_MAX);
  const add = (asset: any) => { if (canAdd(asset)) rows = [...rows, newRow(asset.id)]; };
  const drop = (key: number) => { rows = rows.filter((row) => row.key !== key); if (openKey === key) openKey = null; };

  /** The joined video's shape: the first part's (as the worker does), 9:16 until it is known. */
  const frameAspect = $derived.by(() => {
    const first = chosen[0]?.asset;
    const width = Number(first?.width), height = Number(first?.height);
    return width > 0 && height > 0 ? width / height : (first && measured[first.id]) || 9 / 16;
  });
  $effect(() => {
    const first = chosen[0]?.asset;
    if (!first || !isPhoto(first) || Number(first.width) > 0 || measured[first.id] || !first.storageKey) return;
    const img = new Image();
    img.onload = () => { if (img.naturalWidth && img.naturalHeight) measured = { ...measured, [first.id]: img.naturalWidth / img.naturalHeight }; };
    img.src = `/api/storage/${first.storageKey}`;
  });
  /** "Otomatis": in and out by turns among the photos, as the worker does. */
  const autoMotion = $derived.by(() => {
    const turns = new Map<number, "in" | "out">();
    let photo = 0;
    for (const { row, asset } of chosen) if (isPhoto(asset)) turns.set(row.key, photo++ % 2 === 0 ? "in" : "out");
    return turns;
  });
  const moveOf = (row: Row) => (row.motion === "auto" ? (autoMotion.get(row.key) ?? "in") : row.motion);
  const motionLabel = (motion: PhotoMotion) => PHOTO_MOTIONS.find((item) => item.value === motion)?.label ?? "";
  const detail = (item: { row: Row; asset: any }) => isPhoto(item.asset)
    ? ["Foto", clockLabel(photoLength(item.row)), motionLabel(item.row.motion), item.row.fit === "fill" ? "Isi penuh" : ""].filter(Boolean).join(" · ")
    : item.asset.duration ? `Video · ${clockLabel(item.asset.duration)}` : "Video";

  /** The joined video the reel plays now, when its parts are all still here: its order can be opened again. */
  const main = $derived(mainId ? byId.get(mainId) : null);
  const previous = $derived.by(() => {
    const parts = main?.metadata?.joined;
    return Array.isArray(parts) && parts.length && parts.every((part: any) => byId.has(part?.assetId)) ? (parts as Array<{ assetId: string; kind?: string; part?: PhotoPart }>) : null;
  });
  const madeOf = (parts: Array<{ kind?: string }>) => {
    const photoCount = parts.filter((part) => part.kind === "photo").length, videoParts = parts.length - photoCount;
    return [videoParts ? `${videoParts} video` : "", photoCount ? `${photoCount} foto` : ""].filter(Boolean).join(" dan ");
  };
  function usePrevious() {
    if (!previous) return;
    rows = previous.map((part) => newRow(part.assetId, part.part));
    transition = main?.metadata?.transition === "fade" ? "fade" : "cut";
    openKey = null;
  }

  function moveTo(key: number, to: number) {
    const list = chosen.map((item) => item.row);
    const from = list.findIndex((row) => row.key === key);
    if (from < 0 || to < 0 || to >= list.length || from === to) return;
    const [row] = list.splice(from, 1);
    list.splice(to, 0, row);
    rows = [...list, ...rows.filter((item) => !byId.has(item.id))];
  }
  function announce(key: number) {
    const index = chosen.findIndex((item) => item.row.key === key);
    if (index >= 0) moved = `${label(chosen[index].asset)} di urutan ${index + 1} dari ${chosen.length}.`;
  }
  function step(key: number, by: number) {
    const index = chosen.findIndex((item) => item.row.key === key);
    moveTo(key, index + by);
    announce(key);
  }
  function nudge(event: KeyboardEvent, key: number) {
    const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (!by || joining) return;
    event.preventDefault();
    step(key, by);
  }
  /**
   * A press on a row's handle picks the row up; it takes the place whose rows' middles are above the
   * pointer (layout positions, so the moving rows' animation does not disturb it). Near the top or
   * bottom of the scrolling body the list scrolls on its own.
   */
  function grab(event: PointerEvent, key: number) {
    if (joining || event.button > 0 || !listEl) return;
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    openKey = null;
    dragKey = key;
    let lastY = event.clientY, frame = 0;
    const place = () => {
      if (!listEl) return;
      const y = lastY - listEl.getBoundingClientRect().top - listEl.clientTop;
      const items = Array.from(listEl.children) as HTMLElement[];
      const from = chosen.findIndex((item) => item.row.key === key);
      let to = 0;
      items.forEach((item, index) => { if (index !== from && y > item.offsetTop + item.offsetHeight / 2) to++; });
      if (to !== from) moveTo(key, to);
    };
    const tick = () => {
      const box = scroller?.getBoundingClientRect();
      const by = !box ? 0 : lastY < box.top + 40 ? -8 : lastY > box.bottom - 40 ? 8 : 0;
      if (by && scroller) { scroller.scrollTop += by; place(); }
      frame = requestAnimationFrame(tick);
    };
    const move = (e: PointerEvent) => { if (e.pointerId === event.pointerId) { lastY = e.clientY; place(); } };
    const end = () => {
      cancelAnimationFrame(frame);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      stopDrag = null;
      if (dragKey !== null) announce(dragKey);
      dragKey = null;
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
    stopDrag = end;
    frame = requestAnimationFrame(tick);
  }

  async function upload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = "";
    problem = "";
    uploading = true;
    try {
      for (const file of files) {
        const { asset } = await uploadContentAsset(contentId, file, { accept: "video", failure: "File gagal diunggah.", limits: (item) => uploadLimitError([item]) });
        if (asset.type !== "video" && asset.type !== "image") throw new Error("Pilih file video atau foto.");
        onasset(asset);
        if (!full && (asset.type === "image" || videoCount < JOIN_VIDEOS_MAX)) rows = [...rows, newRow(asset.id)];
      }
    } catch (error) {
      problem = error instanceof Error ? error.message : "File gagal diunggah.";
    } finally {
      uploading = false;
    }
  }

  function failed(message: string) { if (gone) return; problem = message; joining = false; if (!open) toast.error(message); }
  async function join() {
    const ids = chosen.map(({ asset }) => asset.id);
    // Each photo's own settings; a length left alone follows Lama tiap foto.
    const parts = chosen.map(({ row, asset }) => (isPhoto(asset)
      ? { motion: row.motion, fit: row.fit, focusX: row.focusX, focusY: row.focusY, ...(row.seconds === undefined ? {} : { seconds: row.seconds }) }
      : null));
    problem = "";
    joining = true;
    openKey = null;
    try {
      const response = await fetch(`/api/content/${encodeURIComponent(contentId)}/assets/join`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetIds: ids, photoSeconds, parts, transition }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) return failed(body.error || body.message || "Video belum bisa dibuat.");
      if (gone) return;
      const started = Date.now();
      const check = async () => {
        try {
          const res = await fetch(`/api/content/${encodeURIComponent(contentId)}/assets/join?jobId=${encodeURIComponent(body.jobId)}`);
          const state = await res.json().catch(() => ({}));
          if (gone) return;
          if (res.ok && state.status === "completed" && state.asset) {
            joining = false;
            open = false;
            onjoined(state.asset, ids);
            return;
          }
          if (state.status === "failed" || res.status === 404) return failed(state.error || "Video belum bisa dibuat. Coba lagi.");
        } catch { /* a dropped connection: asked again below */ }
        if (gone) return;
        if (Date.now() - started > 40 * 60_000) return failed("Pembuatan video terlalu lama. Coba lagi nanti.");
        poll = setTimeout(check, 2000);
      };
      poll = setTimeout(check, 1500);
    } catch {
      failed("Tidak bisa menghubungi server. Coba lagi.");
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>Gabung video & foto</Dialog.Title>
      <Dialog.Description>Diputar sesuai urutan ini dan menjadi satu video baru untuk konten ini. Satu foto saja juga bisa dijadikan video. File aslinya tetap ada.</Dialog.Description>
    </Dialog.Header>
    <div bind:this={scroller} class="grid max-h-[60dvh] gap-4 overflow-y-auto">
      <section class="grid gap-2" aria-labelledby="join-order">
        <div class="flex items-center justify-between gap-2"><h3 id="join-order" class="text-sm font-semibold">Urutan</h3><span class="text-muted-foreground text-xs tabular-nums" data-testid="join-total">Total {clockLabel(total)}</span></div>
        {#if previous && rows.length === 1 && rows[0].id === mainId && !joining}
          <div class="box-note flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="join-previous">
            <span>Video ini dibuat dari {madeOf(previous)}.</span>
            <Button variant="outline" size="sm" onclick={usePrevious}>Ubah susunannya</Button>
          </div>
        {/if}
        {#if chosen.length}
          <span id="join-grip-hint" class="sr-only">Seret, atau tekan panah atas dan bawah.</span>
          <!-- The row being dragged floats above the others (shadow-sm). -->
          <ol bind:this={listEl} class="box-flush relative m-0 list-none divide-y" data-testid="join-order-list">
            {#each chosen as item, index (item.row.key)}
              {@const asset = item.asset}
              {@const row = item.row}
              {@const photo = isPhoto(asset)}
              {@const expanded = openKey === row.key}
              <li animate:flip={{ duration: reduceMotion ? 0 : 160 }} class="bg-card {dragKey === row.key ? 'relative z-10 shadow-sm' : ''}" data-testid="join-row">
                <div class="flex items-center gap-1 py-1 ps-1 pe-1">
                  <button type="button" class="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 grid h-9 w-7 shrink-0 cursor-grab touch-none place-items-center rounded-md outline-none focus-visible:ring-3 active:cursor-grabbing disabled:pointer-events-none disabled:opacity-50"
                    aria-label="Pindahkan {label(asset)}" aria-describedby="join-grip-hint" title="Seret untuk memindah" disabled={joining}
                    onpointerdown={(event) => grab(event, row.key)} onkeydown={(event) => nudge(event, row.key)} data-testid="join-grip"><Icon name="grip" size={16} /></button>
                  <span class="w-4 shrink-0 text-center text-sm font-semibold tabular-nums">{index + 1}</span>
                  <button type="button" class="hover:bg-muted/70 focus-visible:ring-ring/50 flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-start outline-none focus-visible:ring-3"
                    aria-expanded={expanded} aria-controls="join-part-{row.key}" onclick={() => (openKey = expanded ? null : row.key)} data-testid="join-row-open">
                    {#if photo && asset.storageKey}
                      <img src="/api/storage/{asset.storageKey}" alt="" loading="lazy" class="size-8 shrink-0 rounded-sm object-cover" />
                    {:else}
                      <span class="text-muted-foreground grid size-8 shrink-0 place-items-center"><Icon name={photo ? "image" : "film"} size={16} /></span>
                    {/if}
                    <!-- Kind, length and motion under the name, so a phone keeps the name readable. -->
                    <span class="min-w-0 flex-1"><span class="block truncate text-sm">{label(asset)}</span><span class="text-muted-foreground block truncate text-xs tabular-nums">{detail(item)}</span></span>
                    <Icon name="chevron-down" size={14} class="text-muted-foreground shrink-0 transition-transform motion-reduce:transition-none {expanded ? 'rotate-180' : ''}" />
                  </button>
                  <Button variant="ghost" size="icon-sm" aria-label="Keluarkan {label(asset)}" title="Keluarkan" disabled={joining} onclick={() => drop(row.key)}><Icon name="close" size={14} /></Button>
                </div>
                {#if expanded}
                  <div id="join-part-{row.key}" class="grid gap-3 border-t px-3 py-3" data-testid="join-part">
                    {#if photo}
                      <div class="grid gap-3 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:items-start">
                        <div class="mx-auto w-28 sm:w-full">
                          <JoinPhotoPreview src="/api/storage/{asset.storageKey}" {frameAspect} fit={row.fit} motion={moveOf(row)} seconds={photoLength(row)} focusX={row.focusX} focusY={row.focusY}
                            label={label(asset)} disabled={joining} onfocus={(value) => { row.focusX = value.focusX; row.focusY = value.focusY; }} />
                        </div>
                        <div class="grid min-w-0 gap-3">
                          <SizeField label="Lama foto ini" value={photoLength(row)} min={JOIN_PHOTO_SECONDS.min} max={JOIN_PHOTO_SECONDS.max} step={1} unit="dtk" disabled={joining} testid="join-part-seconds" onchange={(next) => (row.seconds = Math.round(next))} />
                          <div class="ins-label">
                            <span id="join-motion-{row.key}">Gerak</span>
                            <Segmented items={PHOTO_MOTIONS} value={row.motion} onselect={(next) => (row.motion = next)} role="radiogroup" labelledby="join-motion-{row.key}" columns={3} disabled={joining} />
                          </div>
                          <div class="ins-label">
                            <span id="join-fit-{row.key}">Tampilan</span>
                            <Segmented items={PHOTO_FITS} value={row.fit} onselect={(next) => (row.fit = next)} role="radiogroup" labelledby="join-fit-{row.key}" fill disabled={joining} />
                          </div>
                          <p class="text-muted-foreground text-xs">
                            {#if photoFocusMatters(row)}Seret gambarnya untuk memilih titik fokus: {moveOf(row) === "still" ? "bagian yang tetap terlihat" : "ke sanalah foto mendekat atau menjauh"}.{:else if row.motion === "pan"}Foto bergeser pelan dari satu sisi ke sisi lain.{:else}Foto tampil utuh dan diam.{/if}
                          </p>
                        </div>
                      </div>
                    {/if}
                    <div class="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" disabled={index === 0 || joining} onclick={() => step(row.key, -1)}><Icon name="arrow-up" size={13} />Lebih awal</Button>
                      <Button variant="outline" size="sm" disabled={index === chosen.length - 1 || joining} onclick={() => step(row.key, 1)}><Icon name="arrow-down" size={13} />Lebih akhir</Button>
                    </div>
                  </div>
                {/if}
              </li>
            {/each}
          </ol>
          <p class="sr-only" role="status">{moved}</p>
        {:else}
          <p class="text-muted-foreground text-sm">Belum ada video atau foto. Pilih atau unggah di bawah.</p>
        {/if}
        <p class="text-muted-foreground text-xs">Yang pertama menentukan ukuran gambarnya. Seret <Icon name="grip" size={12} class="inline align-[-2px]" /> untuk mengubah urutan, dan pilih satu foto untuk mengatur lama, gerak, dan titik fokusnya.</p>
      </section>
      {#if hasPhoto}
        <SizeField label="Lama tiap foto" value={photoSeconds} min={JOIN_PHOTO_SECONDS.min} max={JOIN_PHOTO_SECONDS.max} step={1} unit="dtk" disabled={joining} testid="join-photo-seconds" onchange={(next) => (photoSeconds = Math.round(next))} />
      {/if}
      {#if chosen.length > 1}
        <div class="ins-label">
          <span id="join-transition">Transisi</span>
          <Segmented items={JOIN_TRANSITIONS} value={transition} onselect={(next) => (transition = next)} role="radiogroup" labelledby="join-transition" fill disabled={joining} />
        </div>
      {/if}
      <section class="grid gap-2" aria-labelledby="join-add">
        <h3 id="join-add" class="text-sm font-semibold">Tambah video atau foto</h3>
        <div class="flex flex-wrap gap-2">
          {#each [...videos, ...photos] as asset (asset.id)}
            <Button variant="outline" size="sm" class="max-w-full" disabled={!canAdd(asset)} title="Tambahkan {label(asset)}" onclick={() => add(asset)}><Icon name={isPhoto(asset) ? "image" : "film"} size={13} /><span class="truncate">{label(asset)}</span></Button>
          {/each}
          <Button variant="outline" size="sm" disabled={uploading || joining || full} onclick={() => fileInput?.click()}><Icon name={uploading ? "loader" : "upload"} size={13} class={uploading ? "is-spinning" : ""} />{uploading ? "Mengunggah…" : "Unggah video atau foto"}</Button>
          <input bind:this={fileInput} type="file" multiple class="sr-only" tabindex="-1" aria-hidden="true" accept="video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/webp" onchange={upload} />
        </div>
      </section>
    </div>
    {#if tooLong}<p role="alert" class="text-destructive text-sm">Total maksimal {JOIN_VIDEOS_MAX_SECONDS / 60} menit.</p>{/if}
    <!-- What is still missing (one video alone), not a failure: quiet, beside the button that waits for it. -->
    {#if listProblem}<p class="text-muted-foreground text-sm" data-testid="join-list-problem">{listProblem}</p>{/if}
    {#if problem}<p role="alert" class="text-destructive text-sm">{problem}</p>{/if}
    <p class="text-muted-foreground text-xs" role="status">{joining ? "Membuat video. Dialog ini boleh ditutup, hasilnya tetap masuk ke editor." : ""}</p>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>{joining ? "Tutup" : "Batal"}</Button>
      <Button disabled={!ready} onclick={join} data-testid="join-submit">{#if joining}<Icon name="loader" size={15} class="is-spinning" />Membuat video…{:else}{onlyPhotos ? "Buat video" : "Gabungkan"}{/if}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
