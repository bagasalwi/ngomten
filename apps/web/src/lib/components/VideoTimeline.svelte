<script lang="ts">
  import ReelsTimeline from "./ReelsTimeline.svelte";
  import { reelsPreviewSeek, reelsPreviewTime } from "$lib/card-reels-edit";
  import { requestPartTask } from "$lib/editor-tasks";
  import type { KeptRange } from "$lib/kept-playback";
  import type { ClipTiming, TimelineClip } from "$lib/reels-timeline";
  import { videoPeaks, type VideoPeaks } from "$lib/video-peaks";

  /**
   * The timeline of a design that plays one video: its own clips (lyric lines, the floating card),
   * then the Video row with the kept part and the audio wave (Potong video). All seconds are the
   * source video's. It also ties the preview to the Potong video panel: "Mulai di sini" reads the
   * playhead from here and "Lihat" moves it.
   */
  let { asset, contentId = "", clips = [], sourceDuration, range, time, playing, onseek, ontrim, ontiming, onselect }: {
    asset: any;
    contentId?: string;
    clips?: TimelineClip[];
    /** The whole video's length. */
    sourceDuration: number;
    range: KeptRange;
    time: number;
    playing: boolean;
    onseek: (seconds: number) => void;
    /** The cut's ends dragged on the Video row; without it the row only shows the kept part. */
    ontrim: (cut: { mediaTrimStart: number; mediaTrimEnd: number | null }) => void;
    ontiming?: (change: { id: string; timing: ClipTiming }) => void;
    /** A clip was tapped (its part, and an element to open its task from); the Video row opens Gambar / Video by itself. */
    onselect?: (part: string, from: Element | null | undefined) => void;
  } = $props();

  let host: HTMLDivElement | undefined = $state();
  let wave: VideoPeaks | null = $state(null);
  const owner = $derived(contentId || String(asset?.contentId || ""));
  $effect(() => {
    const id = asset?.id;
    wave = null;
    if (!id || !owner) return;
    let current = true;
    void videoPeaks(owner, id).then((found) => { if (current) wave = found; });
    return () => { current = false; };
  });
  $effect(() => { reelsPreviewTime.set(time); });
  $effect(() => {
    if ($reelsPreviewSeek === null) return;
    onseek($reelsPreviewSeek);
    reelsPreviewSeek.set(null);
  });
</script>

<!-- A real box, not display: contents: ScaledPreview counts its height so the timeline stays on screen. -->
<div bind:this={host} class="w-full shrink-0">
  <ReelsTimeline {clips} {sourceDuration} {range} peaks={wave?.peaks ?? null} peaksStep={wave?.step ?? 0.05} {time} selected={null} {playing}
    on:seek={(e) => onseek(e.detail)} on:trim={(e) => ontrim(e.detail)} on:timing={(e) => ontiming?.(e.detail)}
    on:select={(e) => (e.detail === "media" ? requestPartTask(host, "media") : onselect?.(e.detail, host))} />
</div>
