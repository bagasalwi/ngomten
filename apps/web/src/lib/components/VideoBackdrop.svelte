<script lang="ts">
  import { onMount } from "svelte";

  /**
   * The moving blurred background of the reels and music previews, drawn from the video that
   * already plays in the preview instead of decoding the same file a second time. Frames are
   * scaled down to a small canvas (object-fit: cover, centred) about 10 times a second, and the
   * caller's CSS blur goes on top; under a strong blur the low resolution does not show. A weak
   * blur needs more detail, so the canvas grows (and follows every frame) as the blur gets smaller.
   */
  export let video: HTMLVideoElement | null | undefined;
  /** CSS blur radius (px of the 1080-wide stage) the caller puts on this canvas. */
  export let blur = 20;
  export let style = "";

  let canvas: HTMLCanvasElement;
  $: width = Math.min(720, Math.max(192, Math.ceil(2160 / Math.max(1, blur))));
  $: interval = blur < 4 ? 0 : 100;

  onMount(() => {
    const ctx = canvas.getContext("2d");
    let frame = 0, last = 0, dirty = true, drawnWidth = 0;
    let source: HTMLVideoElement | null | undefined = null;
    const mark = () => { dirty = true; };
    const clear = () => { ctx?.clearRect(0, 0, canvas.width, canvas.height); dirty = true; };
    const watch = (next: HTMLVideoElement | null | undefined) => {
      for (const type of ["loadeddata", "seeked", "pause", "resize"]) { source?.removeEventListener(type, mark); next?.addEventListener(type, mark); }
      source?.removeEventListener("emptied", clear);
      next?.addEventListener("emptied", clear);
      source = next;
      dirty = true;
    };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (video !== source) watch(video);
      if (!ctx || !source || source.readyState < 2 || !source.videoWidth) return;
      if (!dirty && width === drawnWidth && (source.paused || now - last < interval)) return;
      // `width` pixels wide, the box's aspect (layout size, unaffected by the stage's scale).
      const w = width, h = Math.max(1, Math.round((width * (canvas.offsetHeight || 1920)) / (canvas.offsetWidth || 1080)));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const scale = Math.max(w / source.videoWidth, h / source.videoHeight);
      const sw = w / scale, sh = h / scale;
      ctx.drawImage(source, (source.videoWidth - sw) / 2, (source.videoHeight - sh) / 2, sw, sh, 0, 0, w, h);
      last = now;
      drawnWidth = w;
      dirty = false;
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); watch(null); };
  });
</script>

<canvas bind:this={canvas} aria-hidden="true" {style}></canvas>
