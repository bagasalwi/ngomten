<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { REELS_TRIM_MIN, reelKeptRange, reelsCardRange, resolveReelsCard } from "@ngomten/template-engine";
  import { reelsPreviewSeek, reelsPreviewTime } from "$lib/card-reels-edit";
  import Icon from "./Icon.svelte";

  /**
   * Potong video of a reel, whatever its design: the part of the source video the reel uses, in the video's own
   * seconds (Dari / Sampai, or "Sampai akhir video"). "Mulai di sini" / "Akhiri di sini" take the
   * preview's playhead; the video track of the timeline drags the same ends. Card and insert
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
  $: range = capped ? reelKeptRange(c, duration) : reelsCardRange(c, duration);
  $: overlong = capped && c.mediaTrimEnd === null && duration - range.start > 180;
  $: trimmed = range.start > 0 || c.mediaTrimEnd !== null;
  const seconds = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
  const num = (event: Event) => (event.currentTarget as HTMLInputElement).valueAsNumber;
  function update(patch: Record<string, any>) { dispatch("change", { ...value, ...patch }); }
  function setStart(start: number) {
    const end = c.mediaTrimEnd === null ? duration : c.mediaTrimEnd;
    update({ mediaTrimStart: Math.max(0, Math.min(Math.round(start * 10) / 10, end - REELS_TRIM_MIN)) });
  }
  function setEnd(end: number | null) {
    if (end === null || end >= duration - 0.05) return update({ mediaTrimEnd: null });
    update({ mediaTrimEnd: Math.min(duration, Math.max(Math.round(end * 10) / 10, c.mediaTrimStart + REELS_TRIM_MIN)) });
  }
</script>

<section class="ins-section" data-task="media" aria-labelledby="reels-trim-heading">
  <div class="ins-heading">
    <h3 id="reels-trim-heading">Potong video</h3>
    {#if duration > 0}<span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })} data-testid="trim-result">Hasil {seconds(range.duration)} dtk</span>{/if}
  </div>
  {#if duration > 0}
    <div class="grid grid-cols-12 gap-x-2 gap-y-2">
      <div class="col-span-6"><label class="ins-label">Dari (detik)<input type="number" class={ui.input} min="0" max={Math.max(0, duration - REELS_TRIM_MIN)} step="0.1" value={range.start} data-testid="trim-start" on:change={(e) => setStart(num(e))} /></label></div>
      <div class="col-span-6"><label class="ins-label">Sampai (detik)<input type="number" class={ui.input} min={REELS_TRIM_MIN} max={duration} step="0.1" disabled={c.mediaTrimEnd === null} value={range.end} data-testid="trim-end" on:change={(e) => setEnd(num(e))} /></label></div>
      <label class="ins-check col-span-12"><input type="checkbox" checked={c.mediaTrimEnd === null} on:change={(e) => setEnd(e.currentTarget.checked ? null : Math.min(duration, range.start + Math.max(REELS_TRIM_MIN, Math.round((range.end - range.start) * 10) / 10)))} />Sampai akhir video ({seconds(duration)} dtk)</label>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      {#if playhead}<button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="trim-start-here" title="Potong dari posisi playhead" on:click={() => setStart($reelsPreviewTime)}><Icon name="chevron-right" size={13} />Mulai di sini ({seconds($reelsPreviewTime)})</button>
      <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} data-testid="trim-end-here" title="Potong sampai posisi playhead" on:click={() => setEnd($reelsPreviewTime)}><Icon name="chevron-left" size={13} />Akhiri di sini</button>{/if}
      {#if trimmed}<button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} data-testid="trim-reset" on:click={() => update({ mediaTrimStart: 0, mediaTrimEnd: null })}><Icon name="refresh" size={13} />Pakai seluruh video</button>{/if}
      {#if playhead}<button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} title="Lihat awal potongan" on:click={() => reelsPreviewSeek.set(range.start)}><Icon name="eye" size={13} />Lihat</button>{/if}
    </div>
    {#if overlong}<p class="text-xs">Reels paling lama 180 detik, jadi video ini dipakai sampai detik {seconds(range.end)}. Atur Sampai kalau mau berhenti lebih awal.</p>{/if}
    <p class="text-muted-foreground text-xs">{playhead ? "Bagian yang dibuang tampak redup di timeline; tarik ujung klip video di sana untuk memotong. " : ""}{card ? "Detik kartu dan sisipan tetap mengikuti detik video." : "Subtitle, lirik, dan kartu tetap di tempatnya di video."}</p>
  {:else}
    <p class="text-muted-foreground text-xs">Potong video tersedia setelah durasi video terbaca (pilih video sebagai media utama).</p>
  {/if}
</section>
