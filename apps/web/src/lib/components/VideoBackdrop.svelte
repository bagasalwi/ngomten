<script lang="ts">
  import { onMount } from "svelte";

  /**
   * The moving blurred background of the reels and music previews, drawn from the video that
   * already plays in the preview instead of decoding the same file a second time. Frames are
   * scaled down to a small canvas (object-fit: cover, centred) and the caller's CSS blur goes on
   * top; under a strong blur the low resolution does not show. A weak blur needs more detail, so
   * the canvas grows (and is sampled more often) as the blur gets smaller.
   */
  export let video: HTMLVideoElement | null | undefined;
  /** CSS blur radius (px of the 1080-wide stage) the caller puts on this canvas. */
  export let blur = 20;
  export let style = "";

  let canvas: HTMLCanvasElement;
  $: width = Math.min(720, Math.max(192, Math.ceil(2160 / Math.max(1, blur))));
  /**
   * Copying a video frame to a canvas is costly (Firefox reads hardware-decoded frames back from
   * the GPU each time), so a playing video is sampled about 3 times a second, 10 under a weak blur
   * where the detail shows. Paused, it draws once after a seek or a change and then stops.
   */
  $: interval = blur < 4 ? 100 : 333;
  let kick = () => {};
  $: width, video, kick();

  onMount(() => {
    const ctx = canvas.getContext("2d");
    let frame = 0, timer: ReturnType<typeof setTimeout> | 0 = 0, last = 0, dirty = true, drawnWidth = 0;
    let source: HTMLVideoElement | null | undefined = null;
    const mark = () => { dirty = true; if (timer) { clearTimeout(timer); timer = 0; } kick(); };
    const clear = () => { ctx?.clearRect(0, 0, canvas.width, canvas.height); dirty = true; };
    const watch = (next: HTMLVideoElement | null | undefined) => {
      for (const type of ["loadeddata", "seeked", "pause", "play", "resize"]) { source?.removeEventListener(type, mark); next?.addEventListener(type, mark); }
      source?.removeEventListener("emptied", clear);
      next?.addEventListener("emptied", clear);
      source = next;
      dirty = true;
    };
    const draw = (now: number) => {
      frame = 0;
      if (video !== source) watch(video);
      if (!ctx || !source || source.readyState < 2 || !source.videoWidth) return;
      // Keep sampling only while the video plays and the tab is visible.
      const live = !source.paused && !source.ended && !document.hidden;
      if (!dirty && width === drawnWidth && (!live || now - last < interval - 20)) { if (live) frame = requestAnimationFrame(draw); return; }
      // Wake up for the next sample only, not on every frame in between.
      if (live) timer = setTimeout(() => { timer = 0; kick(); }, interval);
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
    kick = () => { if (!frame && !timer) frame = requestAnimationFrame(draw); };
    const onVisible = () => { if (!document.hidden) kick(); };
    document.addEventListener("visibilitychange", onVisible);
    kick();
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); frame = -1; kick = () => {}; document.removeEventListener("visibilitychange", onVisible); watch(null); };
  });
</script>

<canvas bind:this={canvas} aria-hidden="true" {style}></canvas>
