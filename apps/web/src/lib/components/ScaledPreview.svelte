<script lang="ts">
  import { onMount, tick } from "svelte";
  import { previewScale, PREVIEW_BASE_WIDTH } from "$lib/preview-scale";
  import { panAfterZoom, previewZoom, stepPreviewZoom } from "$lib/preview-zoom";

  /** Rasio kanvas, mis. "9 / 16", "4 / 5", "1 / 1" */
  export let ratio = "4 / 5";
  export let baseWidth = PREVIEW_BASE_WIDTH;
  /**
   * Jika diisi, tinggi preview dibatasi ke `innerHeight - viewportOffset` px
   * mulai lebar layar `fitFrom`. Dipakai agar preview + kontrol muat satu layar di desktop.
   */
  export let viewportOffset: number | null = null;
  export let fitFrom = 1024;
  /** Fit the whole editor panel, including its controls, in the desktop viewport. */
  export let fitPanel = false;
  /** Skala aktif, bisa di-bind oleh parent */
  export let scale = 1;
  /** Optional zoom ceiling for the carousel canvas (1 = 360 logical pixels). */
  export let maxScale = 1;
  let className = "";
  export { className as class };

  let outer: HTMLDivElement;
  let measured = false;
  let containerWidth = 0;
  let maxHeight: number | undefined;
  let fittedToPanel = false;

  $: [rw, rh] = ratio.split("/").map((n) => Number(n.trim()));
  $: baseHeight = Math.round(baseWidth * ((rh || 1) / (rw || 1)));
  $: if (measured) scale = fittedToPanel
    ? Math.min(maxScale, containerWidth / baseWidth, Math.max(1, maxHeight ?? baseHeight) / baseHeight)
    : maxScale !== 1 ? Math.min(maxScale, containerWidth / baseWidth) : previewScale(containerWidth, baseWidth, maxHeight, baseHeight);

  // The editor's canvas (fitPanel) follows the zoom control: the frame keeps its size and the
  // magnified design scrolls inside it. Every other preview always shows the whole design.
  $: zoom = fitPanel ? $previewZoom : 1;
  let shownZoom = 1;
  $: if (outer && zoom !== shownZoom) void rezoom(zoom);
  async function rezoom(next: number) {
    const view = { left: outer.scrollLeft, top: outer.scrollTop, width: outer.clientWidth, height: outer.clientHeight };
    const from = shownZoom;
    shownZoom = next;
    await tick();
    // The middle of what was in view stays in the middle.
    const pan = panAfterZoom(view, from, next);
    outer.scrollTo(pan.left, pan.top);
  }
  /** Ctrl (or ⌘) + scroll over the editor's canvas zooms one step; a pinch sends many events, so steps are spaced. */
  function zoomWheel(node: HTMLElement, enabled: boolean) {
    let last = 0;
    const onWheel = (event: WheelEvent) => {
      if (!enabled || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      if (event.timeStamp - last < 220) return;
      last = event.timeStamp;
      previewZoom.update((current) => stepPreviewZoom(current, event.deltaY < 0 ? 1 : -1));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return { update(next: boolean) { enabled = next; }, destroy() { node.removeEventListener("wheel", onWheel); } };
  }

  function measureViewport() {
    maxHeight = viewportOffset !== null && window.innerWidth >= fitFrom
      ? window.innerHeight - viewportOffset
      : undefined;
  }

  onMount(() => {
    if (fitPanel) {
      const panel = outer.closest<HTMLElement>('[data-preview-panel]');
      if (panel) {
        let frame = 0;
        const measure = () => {
          const style = getComputedStyle(panel);
          containerWidth = panel.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          // A panel with a fixed height opts in through `--fit-bounded: 1`
          // (StudioShell sets it on phones and on the desktop workspace).
          const declaredBound = style.getPropertyValue('--fit-bounded').trim() === '1';
          fittedToPanel = window.innerWidth >= fitFrom || declaredBound;
          if (fittedToPanel) {
            // Absolutely positioned overlays (e.g. a status chip) take no layout space.
            const children = Array.from(panel.children).filter((el): el is HTMLElement => el instanceof HTMLElement && el.getClientRects().length > 0 && getComputedStyle(el).position !== 'absolute');
            const chromeHeight = children.filter(el => el !== outer).reduce((height, el) => {
              const css = getComputedStyle(el);
              return height + el.getBoundingClientRect().height + parseFloat(css.marginTop) + parseFloat(css.marginBottom);
            }, 0) + (parseFloat(style.rowGap) || 0) * Math.max(0, children.length - 1)
              + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
              + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
            // Use document position so normal scrolling never resizes a non-sticky card.
            const panelTop = Math.max(0, panel.getBoundingClientRect().top + window.scrollY);
            const reservedTop = panelTop < window.innerHeight * 0.6 ? panelTop : 80;
            const boundedWorkspace = declaredBound || (panel.hasAttribute('data-fit-container')
              && window.matchMedia('(min-width: 1200px) and (min-height: 680px)').matches);
            const availableHeight = boundedWorkspace
              ? panel.getBoundingClientRect().height - chromeHeight
              : window.innerHeight - reservedTop - 16 - chromeHeight;
            maxHeight = Math.floor(availableHeight);
          } else maxHeight = undefined;
          measured = true;
        };
        const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
        const ro = new ResizeObserver(schedule);
        const observe = () => { ro.disconnect(); ro.observe(panel); ro.observe(document.body); for (const child of Array.from(panel.children)) if (child !== outer) ro.observe(child); schedule(); };
        const mutations = new MutationObserver(observe);
        mutations.observe(panel, { childList: true });
        observe();
        window.addEventListener('resize', schedule);

        return () => { ro.disconnect(); mutations.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('resize', schedule); };
      }
    }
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
  class="scaled-outer"
  class:is-zoomed={shownZoom > 1}
  data-zoom={shownZoom}
  use:zoomWheel={fitPanel}
  style="width: {baseWidth * scale}px; max-width: 100%; height: {baseHeight * scale}px; visibility: {measured ? 'visible' : 'hidden'};"
>
  <div
    class="scaled-inner {className}"
    style="width: {baseWidth}px; height: {baseHeight}px; transform: scale({scale * shownZoom});"
  >
    <slot />
  </div>
</div>

<style>
  .scaled-outer { position: relative; flex-shrink: 0; margin-inline: auto; }
  /* Zoomed in: the frame stays put and the design scrolls inside it. */
  .scaled-outer.is-zoomed { overflow: auto; overscroll-behavior: contain; border-radius: calc(var(--radius) * .8); }
  .scaled-inner { position: absolute; left: 0; top: 0; transform-origin: top left; }
</style>
