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
  /**
   * Zoom ceiling (1 = `baseWidth` logical pixels). Left out, the editor's canvas (fitPanel) grows
   * with its stage up to FIT_MAX and every other preview stays at its logical size.
   */
  export let maxScale: number | undefined = undefined;
  const FIT_MAX = 1.5;
  /** Room a side of the canvas (px) from which the editor's tools float beside it in rows. */
  const FLOAT_WIDE = 184;
  let className = "";
  export { className as class };

  let outer: HTMLDivElement;
  let measured = false;
  let containerWidth = 0;
  let maxHeight: number | undefined;
  let fittedToPanel = false;
  /** Width kept free beside the canvas for tools floating there as a column (px, both sides together). */
  let sideRoom = 0;

  $: [rw, rh] = ratio.split("/").map((n) => Number(n.trim()));
  $: baseHeight = Math.round(baseWidth * ((rh || 1) / (rw || 1)));
  $: ceiling = maxScale ?? (fitPanel ? FIT_MAX : 1);
  $: if (measured) scale = fittedToPanel
    ? Math.min(ceiling, (containerWidth - sideRoom) / baseWidth, Math.max(1, maxHeight ?? baseHeight) / baseHeight)
    : maxScale !== undefined && maxScale !== 1 ? Math.min(maxScale, containerWidth / baseWidth) : previewScale(containerWidth, baseWidth, maxHeight, baseHeight);

  // Whether the tools fit beside the canvas depends on its frame and ceiling, not only on the panel.
  let remeasure: (() => void) | null = null;
  $: if (measured && remeasure) { void baseHeight; void ceiling; remeasure(); }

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
          let float = "";
          let reserved = 0;
          let dock: HTMLElement[] = [];
          if (fittedToPanel) {
            const shown = Array.from(panel.children).filter((el): el is HTMLElement => el instanceof HTMLElement && el !== outer && el.getClientRects().length > 0);
            // The tools (`data-preview-float`: the least room beside the canvas they need) and the
            // selected element's size bar (`data-preview-aside`) may leave the flow; see below.
            const tools = shown.filter(el => el.hasAttribute('data-preview-float'));
            const asides = shown.filter(el => el.hasAttribute('data-preview-aside'));
            // Absolutely positioned overlays (e.g. a status chip) take no layout space.
            const flow = shown.filter(el => !tools.includes(el) && !asides.includes(el) && getComputedStyle(el).position !== 'absolute');
            const gap = parseFloat(style.rowGap) || 0;
            const frame = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
            const tall = (el: HTMLElement) => { const css = getComputedStyle(el); return el.getBoundingClientRect().height + parseFloat(css.marginTop) + parseFloat(css.marginBottom); };
            const chrome = (els: HTMLElement[]) => els.reduce((height, el) => height + tall(el) + gap, frame);
            // Use document position so normal scrolling never resizes a non-sticky card.
            const panelTop = Math.max(0, panel.getBoundingClientRect().top + window.scrollY);
            const reservedTop = panelTop < window.innerHeight * 0.6 ? panelTop : 80;
            const boundedWorkspace = declaredBound || (panel.hasAttribute('data-fit-container')
              && window.matchMedia('(min-width: 1200px) and (min-height: 680px)').matches);
            const room = boundedWorkspace ? panel.getBoundingClientRect().height : window.innerHeight - reservedTop - 16;
            // With `--tools-float: 1` on the panel, the tools sit beside the canvas instead of in a
            // row above it: "wide" (rows) when the canvas at its largest leaves FLOAT_WIDE px a side,
            // else "narrow" (a column of icons, for tools that give their least width). The answer
            // comes from the panel's size and what stays under the canvas, never from where the tools
            // are now or from a selection, so it cannot flip while editing.
            if (tools.length && style.getPropertyValue('--tools-float').trim() === '1') {
              const fit = (width: number, els: HTMLElement[]) => Math.min(ceiling, width / baseWidth, Math.max(1, Math.floor(room - chrome(els))) / baseHeight);
              const least = Math.max(...tools.map(el => Number(el.getAttribute('data-preview-float')) || FLOAT_WIDE));
              let floated = fit(containerWidth, flow);
              if ((containerWidth - baseWidth * floated) / 2 >= FLOAT_WIDE) float = "wide";
              else if (least < FLOAT_WIDE) {
                // A column a side: the canvas gives up their width, and floats only if it still comes out larger than under a row of tools.
                floated = fit(containerWidth - least * 2, flow);
                if (floated > fit(containerWidth, [...flow, ...tools])) { float = "narrow"; reserved = least * 2; }
              }
              if (float) panel.style.setProperty('--float-side', `${Math.floor((containerWidth - baseWidth * floated) / 2) - 8}px`);
            }
            // Beside the canvas ("wide") the size bar floats too; else it keeps its row under the canvas.
            const counted = float === "wide" ? flow : float ? [...flow, ...asides] : [...flow, ...asides, ...tools];
            maxHeight = Math.floor(room - chrome(counted));
            // What sits under the canvas, for the panel's dock band (its first row and its height).
            dock = counted.filter(el => !tools.includes(el) && (outer.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
            const dockHeight = dock.reduce((height, el, index) => { const css = getComputedStyle(el); return height + el.getBoundingClientRect().height + parseFloat(css.marginBottom) + (index ? parseFloat(css.marginTop) + gap : 0); }, parseFloat(style.paddingBottom));
            panel.style.setProperty('--dock-h', `${Math.round(dockHeight)}px`);
          } else maxHeight = undefined;
          // The marks the panel styles by. A changed mark moves margins, which no observer reports.
          let changed = panel.getAttribute('data-tools-float') !== (float || null) || panel.hasAttribute('data-has-dock') !== dock.length > 0;
          if (float) panel.setAttribute('data-tools-float', float); else panel.removeAttribute('data-tools-float');
          panel.toggleAttribute('data-has-dock', dock.length > 0);
          for (const el of Array.from(panel.children)) {
            const mark = el === dock[0] ? "first" : dock.includes(el as HTMLElement) ? "row" : null;
            if (el.getAttribute('data-dock') === mark) continue;
            if (mark) el.setAttribute('data-dock', mark); else el.removeAttribute('data-dock');
            changed = true;
          }
          sideRoom = reserved;
          measured = true;
          if (changed) schedule();
        };
        const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
        remeasure = schedule;
        const ro = new ResizeObserver(schedule);
        const observe = () => { ro.disconnect(); ro.observe(panel); ro.observe(document.body); for (const child of Array.from(panel.children)) if (child !== outer) ro.observe(child); schedule(); };
        const mutations = new MutationObserver(observe);
        mutations.observe(panel, { childList: true });
        observe();
        window.addEventListener('resize', schedule);

        return () => { remeasure = null; ro.disconnect(); mutations.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('resize', schedule); };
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
