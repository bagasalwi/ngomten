<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { createEventDispatcher } from "svelte";
  import { dropPiece, MEDIA_PIECES_MAX, mediaPieces, movePiece, NO_MEDIA_CUT, REELS_TRIM_MIN, REEL_MAX_SECONDS, reelKeptRange, reelsCardRange, resolveReelsCard, sourceSecond, splitPiece, type PiecesPatch } from "@ngomten/template-engine";
  import { clockLabel, secondsLabel } from "$lib/playback-time";
  import TimeField from "./editor/TimeField.svelte";
  import { reelsPreviewSeek, reelsPreviewTime } from "$lib/card-reels-edit";
  import Icon from "./Icon.svelte";

  /**
   * Potong video of a reel, whatever its design: the part of the source video the reel uses, in the video's own
   * seconds (Mulai / Selesai, or "Sampai akhir video"). "Mulai di sini" / "Akhiri di sini" take the
   * preview's playhead; the video track of the timeline drags the same ends. "Belah di sini" (Belah
   * klip) makes two pieces at the playhead; the list then orders and drops them. Card and insert
   * seconds stay the video's, so trimming never moves them. Emits `change` (config).
   */
  export let value: Record<string, any>;
  /** The source video's length in seconds (0 = unknown, the controls wait). */
  export let duration = 0;
  /** Reels Card (a card and inserts timed in the video's seconds); false for every other design. */
  export let card = true;
  /** The design renders 180 seconds at most: a longer part is cut there. */
  export let capped = false;
  /** The preview has a playhead to cut at (the pop culture reels play their video inside their own document). */
  export let playhead = true;
  const dispatch = createEventDispatcher<{ change: Record<string, any> }>();
  $: c = resolveReelsCard(value);
  /** Reels Card reads the first REEL_MAX_SECONDS of its video (its preview, its checks and its render): nothing later can be picked. */
  $: length = card ? Math.min(duration, REEL_MAX_SECONDS) : duration;
  $: range = capped ? reelKeptRange(c, length) : reelsCardRange(c, length);
  $: overlong = capped && c.mediaTrimEnd === null && length - range.start > REEL_MAX_SECONDS;
  $: pieces = mediaPieces(c, length);
  $: trimmed = range.start > 0 || c.mediaTrimEnd !== null || pieces.length > 1;
  $: splitHere = playhead ? splitPiece(c, $reelsPreviewTime, length) : null;
  const apply = (patch: PiecesPatch | null) => { if (patch) update({ ...patch }); };
  function update(patch: Record<string, any>) { dispatch("change", { ...value, ...patch }); }
  function setStart(start: number) {
    const end = c.mediaTrimEnd === null ? length : c.mediaTrimEnd;
    update({ mediaTrimStart: Math.max(0, Math.min(Math.round(start * 10) / 10, end - REELS_TRIM_MIN)) });
  }
  function setEnd(end: number | null) {
    if (end === null || end >= length - 0.05) return update({ mediaTrimEnd: null });
    update({ mediaTrimEnd: Math.min(length, Math.max(Math.round(end * 10) / 10, c.mediaTrimStart + REELS_TRIM_MIN)) });
  }
  /** "Sampai akhir video" unticked: the end stays where it is, now as a second that can be changed. */
  const openEnd = () => update({ mediaTrimEnd: Math.min(length, Math.round(range.end * 10) / 10) });
</script>

<section class="ins-section" data-task="media" aria-labelledby="reels-trim-heading">
  <div class="ins-heading">
    <h3 id="reels-trim-heading">Potong video</h3>
    {#if duration > 0}<span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })} data-testid="trim-result">Hasil {secondsLabel(range.duration)}</span>{/if}
  </div>
  {#if duration > 0}
    {#if pieces.length > 1}
      <!-- Susunan: the pieces in the order they play. -->
      <ol class="m-0 grid list-none gap-1.5 p-0" aria-label="Bagian video, sesuai urutan tayang" data-testid="piece-list">
        {#each pieces as piece, index (`${piece.start}-${piece.end}`)}
          <li class="flex items-center gap-2 rounded-md border py-1 ps-3 pe-1">
            <span class="font-semibold tabular-nums">{index + 1}</span>
            <button type="button" class="min-w-0 flex-1 truncate text-start text-sm tabular-nums" title="Lihat bagian ini" on:click={() => reelsPreviewSeek.set(piece.start)}>{clockLabel(piece.start)} – {clockLabel(piece.end)}</button>
            <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label="Putar bagian {index + 1} lebih awal" title="Lebih awal" disabled={index === 0} on:click={() => apply(movePiece(c, index, -1, length))}><Icon name="arrow-up" size={14} /></button>
            <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label="Putar bagian {index + 1} lebih akhir" title="Lebih akhir" disabled={index === pieces.length - 1} on:click={() => apply(movePiece(c, index, 1, length))}><Icon name="arrow-down" size={14} /></button>
            <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label="Buang bagian {index + 1}" title="Buang" on:click={() => apply(dropPiece(c, index, length))}><Icon name="trash" size={14} /></button>
          </li>
        {/each}
      </ol>
    {:else}
    <div class="grid grid-cols-12 gap-x-2 gap-y-2">
      <div class="col-span-6"><TimeField label="Mulai" value={range.start} max={Math.max(0, length - REELS_TRIM_MIN)} testid="trim-start" onchange={setStart} /></div>
      <div class="col-span-6"><TimeField label="Selesai" value={range.end} min={range.start + REELS_TRIM_MIN} max={length} disabled={c.mediaTrimEnd === null} testid="trim-end" onchange={setEnd} /></div>
      <label class="ins-check col-span-12"><input type="checkbox" checked={c.mediaTrimEnd === null} on:change={(e) => (e.currentTarget.checked ? setEnd(null) : openEnd())} />{length < duration ? "Sampai batas Reels" : "Sampai akhir video"} ({clockLabel(length)})</label>
    </div>
    {/if}
    <div class="flex flex-wrap items-center gap-2">
      {#if playhead}<button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="split-here" disabled={!splitHere} title={pieces.length >= MEDIA_PIECES_MAX ? `Paling banyak ${MEDIA_PIECES_MAX} bagian` : "Belah video di posisi putar (S)"} on:click={() => apply(splitHere)}><Icon name="scissors" size={13} />Belah di sini ({clockLabel($reelsPreviewTime)})</button>{/if}
      {#if playhead && pieces.length < 2}<button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="trim-start-here" title="Potong dari posisi playhead" on:click={() => setStart($reelsPreviewTime)}><Icon name="chevron-right" size={13} />Mulai di sini ({clockLabel($reelsPreviewTime)})</button>
      <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="trim-end-here" title="Potong sampai posisi playhead" on:click={() => setEnd($reelsPreviewTime)}><Icon name="chevron-left" size={13} />Akhiri di sini</button>{/if}
      {#if trimmed}<button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} data-testid="trim-reset" on:click={() => update({ ...NO_MEDIA_CUT })}><Icon name="refresh" size={13} />Pakai seluruh video</button>{/if}
      {#if playhead}<button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} title="Lihat awal potongan" on:click={() => reelsPreviewSeek.set(sourceSecond(0, range))}><Icon name="eye" size={13} />Lihat</button>{/if}
    </div>
    {#if length < duration}<p class="text-xs">Video ini {clockLabel(duration)}, sedangkan Reels Card hanya memakai {REEL_MAX_SECONDS / 60} menit pertamanya.</p>{/if}
    {#if overlong}<p class="text-xs">Reels paling lama 180 detik, jadi video ini dipakai sampai {clockLabel(range.end)}. Atur Selesai kalau mau berhenti lebih awal.</p>{/if}
    <p class="text-muted-foreground text-xs">{playhead ? "Bagian yang dibuang tampak redup di timeline; tarik ujung klip video di sana untuk memotong, atau belah lalu buang bagian tengahnya. " : ""}{card ? "Detik kartu dan sisipan tetap mengikuti detik video." : "Subtitle, lirik, dan kartu tetap di tempatnya di video."}</p>
  {:else}
    <p class="text-muted-foreground text-xs">Potong video tersedia setelah durasi video terbaca (pilih video sebagai media utama).</p>
  {/if}
</section>
