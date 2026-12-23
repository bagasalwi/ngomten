<script lang="ts">
  import type { Snippet } from "svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { playbackLabel } from "$lib/playback-time";
  import { onDestroy } from "svelte";
  import { musicGainAt, musicSecond, sourceGainAt, DUCK_PEAK } from "@ngomten/template-engine/src/reel-audio";
  import { reelsPreviewTime } from "$lib/card-reels-edit";
  import { previewGain, previewMuted, previewSound } from "$lib/preview-sound";
  import Icon from "./Icon.svelte";

  /**
   * The playback bar under every reel preview: play or pause, the preview's sound, the position
   * slider and the clock ("0:04,2 / 0:31,0"). One component, so every design plays, scrubs and
   * reads the same; the keyboard shortcuts (editor-keys.ts) find the play button by its label and
   * the slider by its class. A design's own buttons ("Lihat kartu", "Awal video") go in as children.
   * Being the one part every design shares, it also plays the reel's sound (Audio task): the music
   * beside the video, and the video's volume and fades (previewGain) at the reel's second.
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

  let song: HTMLAudioElement | undefined = $state();
  // The bar's own seconds are the reel's in every design.
  const at = $derived(shownTime ?? time), length = $derived(shownDuration ?? duration);
  $effect(() => {
    const now = $previewSound;
    previewGain.set(now ? sourceGainAt(now.audio, at, length) : 1);
    if (!song || !now?.music || !now.audio.music) return;
    const second = musicSecond(now.audio.music, at, now.music.seconds);
    const loud = (now.peaks?.peaks[Math.floor($reelsPreviewTime / now.peaks.step)] ?? 0) > DUCK_PEAK;
    const gain = musicGainAt(now.audio, at, length, loud);
    song.muted = $previewMuted || gain <= 0;
    song.volume = Math.min(1, gain);
    if (second === null || !playing) { if (!song.paused) song.pause(); }
    // The browser may refuse sound before the first click; playing again after one works.
    else if (song.paused) void song.play().catch(() => undefined);
    if (second !== null && Math.abs(song.currentTime - second) > (playing ? 0.35 : 0.05)) song.currentTime = second;
  });
  onDestroy(() => { song?.pause(); previewGain.set(1); });

  const clock = $derived(playbackLabel(shownTime ?? time, shownDuration ?? duration));
</script>

<div class={["playback-bar", klass]}>
  {#if $previewSound?.music}<audio bind:this={song} src={$previewSound.music.src} preload="auto" data-testid="reel-music"></audio>{/if}
  <button type="button" aria-label={playing ? "Pause" : "Putar Video"} title={playing ? "Jeda" : "Putar video"} class={buttonVariants({ variant: "outline", size: "sm", class: "reels-play-toggle" })} onclick={onToggle} {disabled}>
    <Icon name={playing ? "pause" : "play"} size={14} />
  </button>
  {#if sound || $previewSound?.music}
    <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} aria-label={$previewMuted ? "Nyalakan suara pratinjau" : "Matikan suara pratinjau"} aria-pressed={$previewMuted}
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
