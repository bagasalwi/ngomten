<script lang="ts">
  import type { Snippet } from "svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { playbackLabel } from "$lib/playback-time";
  import { previewMuted } from "$lib/preview-sound";
  import Icon from "./Icon.svelte";

  /**
   * The playback bar under every reel preview: play or pause, the preview's sound, the position
   * slider and the clock ("0:04,2 / 0:31,0"). One component, so every design plays, scrubs and
   * reads the same; the keyboard shortcuts (editor-keys.ts) find the play button by its label and
   * the slider by its class. A design's own buttons ("Lihat kartu", "Awal video") go in as children.
   */
  let {
    playing, time, duration, min = 0, shownTime, shownDuration, disabled = false, seekDisabled = false, sound = true,
    pending = "", note = "", status = "", class: klass = "", onToggle, onSeek, children,
  }: {
    playing: boolean;
    /** The position, in the slider's seconds (min … duration). */
    time: number;
    /** The slider's end, and the length the clock shows unless `shownDuration` says otherwise. */
    duration: number;
    /** The slider's start: a cut video starts at its kept part. */
    min?: number;
    /** What the clock shows when it differs from the slider (a cut video counts from its kept part). */
    shownTime?: number;
    shownDuration?: number;
    /** No media yet: the play button is off. */
    disabled?: boolean;
    seekDisabled?: boolean;
    /** The sound button (a still has no sound to mute). */
    sound?: boolean;
    /** Shown instead of the clock while there is nothing to count yet ("Memuat video…"). */
    pending?: string;
    /** After the clock ("hasil 0:07,5"). */
    note?: string;
    /** What the position means for the design ("Kartu terlihat"): the clock's tooltip, read out too. */
    status?: string;
    class?: string;
    onToggle: () => void;
    onSeek: (seconds: number) => void;
    children?: Snippet;
  } = $props();

  const clock = $derived(playbackLabel(shownTime ?? time, shownDuration ?? duration));
</script>

<div class={["playback-bar", klass]}>
  <button type="button" aria-label={playing ? "Pause" : "Putar Video"} title={playing ? "Jeda" : "Putar video"} class={buttonVariants({ variant: "outline", size: "sm", class: "reels-play-toggle" })} onclick={onToggle} {disabled}>
    <Icon name={playing ? "pause" : "play"} size={14} />
  </button>
  {#if sound}
    <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} aria-label={$previewMuted ? "Nyalakan suara preview" : "Matikan suara preview"} aria-pressed={$previewMuted}
      title={$previewMuted ? "Suara mati: klik untuk menyalakan" : "Suara nyala: klik untuk mematikan"} onclick={() => previewMuted.update((muted) => !muted)}>
      <Icon name={$previewMuted ? "volume-off" : "volume"} size={14} />
    </button>
  {/if}
  {@render children?.()}
  <label class="playback-bar__range"><span class="sr-only">Posisi playback</span><input aria-label="Posisi playback" type="range" {min} max={duration} step={1 / 30} value={time} disabled={seekDisabled} oninput={(e) => onSeek(e.currentTarget.valueAsNumber)} /></label>
  {#if pending}
    <output class="playback-bar__time" aria-live="polite">{pending}</output>
  {:else}
    <output class="playback-bar__time" title={status || undefined}>{clock}{#if note}{" · "}{note}{/if}{#if status}<span class="sr-only"> · {status}</span>{/if}</output>
  {/if}
</div>
