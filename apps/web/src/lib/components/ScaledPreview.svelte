<script lang="ts">
  import { onMount } from "svelte";
  import { previewScale, PREVIEW_BASE_WIDTH } from "$lib/preview-scale";

  /** Rasio kanvas, mis. "9 / 16", "4 / 5", "1 / 1" */
  export let ratio = "4 / 5";
  export let baseWidth = PREVIEW_BASE_WIDTH;
  /**
   * Jika diisi, tinggi preview dibatasi ke `innerHeight - viewportOffset` px
   * mulai lebar layar `fitFrom`. Dipakai agar preview + kontrol muat satu layar di desktop.
   */
  export let viewportOffset: number | null = null;
  export let fitFrom = 1024;
  /** Skala aktif, bisa di-bind oleh parent */
  export let scale = 1;
  let className = "";
  export { className as class };

  let outer: HTMLDivElement;
  let measured = false;
  let containerWidth = 0;
  let maxHeight: number | undefined;

  $: [rw, rh] = ratio.split("/").map((n) => Number(n.trim()));
  $: baseHeight = Math.round(baseWidth * ((rh || 1) / (rw || 1)));
  $: if (measured) scale = previewScale(containerWidth, baseWidth, maxHeight, baseHeight);

  function measureViewport() {
    maxHeight = viewportOffset !== null && window.innerWidth >= fitFrom
      ? window.innerHeight - viewportOffset
      : undefined;
  }

  onMount(() => {
    measureViewport();
    containerWidth = outer.parentElement?.clientWidth ?? outer.clientWidth;
    measured = true;
    // Amati parent: lebar outer sendiri ikut berubah dengan skala.
    const target = outer.parentElement ?? outer;
    const ro = new ResizeObserver(([entry]) => { containerWidth = entry.contentRect.width; });
    ro.observe(target);
    window.addEventListener("resize", measureViewport);
    return () => { ro.disconnect(); window.removeEventListener("resize", measureViewport); };
  });
</script>

<!-- Outer = ukuran tampil (logis × skala); inner = kanvas logis yang diskalakan -->
<div
  bind:this={outer}
  class="relative mx-auto shrink-0"
  style="width: {baseWidth * scale}px; max-width: 100%; height: {baseHeight * scale}px; visibility: {measured ? 'visible' : 'hidden'};"
>
  <div
    class="absolute left-0 top-0 origin-top-left {className}"
    style="width: {baseWidth}px; height: {baseHeight}px; transform: scale({scale});"
  >
    <slot />
  </div>
</div>
