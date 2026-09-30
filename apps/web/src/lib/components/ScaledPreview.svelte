<script lang="ts">
  import { onMount } from "svelte";
  import { previewScale, PREVIEW_BASE_WIDTH } from "$lib/preview-scale";

  /** Rasio kanvas, mis. "9 / 16", "4 / 5", "1 / 1" */
  export let ratio = "4 / 5";
  export let baseWidth = PREVIEW_BASE_WIDTH;
  /** Skala aktif, bisa di-bind oleh parent untuk kalkulasi drag */
  export let scale = 1;
  let className = "";
  export { className as class };

  let outer: HTMLDivElement;
  let measured = false;

  $: [rw, rh] = ratio.split("/").map((n) => Number(n.trim()));
  $: baseHeight = Math.round(baseWidth * ((rh || 1) / (rw || 1)));

  onMount(() => {
    const update = (width: number) => {
      scale = previewScale(width, baseWidth);
      measured = true;
    };
    update(outer.clientWidth);
    const ro = new ResizeObserver(([entry]) => update(entry.contentRect.width));
    ro.observe(outer);
    return () => ro.disconnect();
  });
</script>

<!-- Outer mengikuti lebar container; tinggi = tinggi logis × skala -->
<div
  bind:this={outer}
  class="relative w-full"
  style="max-width: {baseWidth}px; height: {baseHeight * scale}px; visibility: {measured ? 'visible' : 'hidden'};"
>
  <div
    class="absolute left-0 top-0 origin-top-left {className}"
    style="width: {baseWidth}px; height: {baseHeight}px; transform: scale({scale});"
  >
    <slot />
  </div>
</div>
