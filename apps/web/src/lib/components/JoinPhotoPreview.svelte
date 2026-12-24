<script lang="ts">
  import { photoFocusMatters, type PhotoFit } from "@ngomten/shared/src/join-videos";
  import Icon from "./Icon.svelte";

  /**
   * One photo of Gabung video & foto as it will move (tahap 3): in the joined video's shape, whole
   * over its blur or cropped to fill, zooming toward its focus, sliding across or standing still,
   * over its own seconds and again. Where the focus matters it is set here: drag the picture (mouse
   * or finger) or use the arrow keys. A CSS look at what ffmpeg draws (`photoClipFilter`), not a render.
   */
  let { src, frameAspect, fit, motion, seconds, focusX, focusY, label = "Foto", disabled = false, onfocus }: {
    src: string;
    /** Width / height of the joined video. */
    frameAspect: number;
    fit: PhotoFit;
    /** "auto" decided already: in or out. */
    motion: "in" | "out" | "pan" | "still";
    seconds: number;
    focusX: number;
    focusY: number;
    label?: string;
    disabled?: boolean;
    onfocus: (value: { focusX: number; focusY: number }) => void;
  } = $props();

  let photoAspect = $state(0);
  let dragging = $state(false);
  const sameShape = $derived(!photoAspect || Math.abs(photoAspect - frameAspect) < 0.01);
  /** Isi penuh with room to travel: the picture itself slides (object-position), as ffmpeg's crop does. */
  const slideAxis = $derived(fit === "fill" && motion === "pan" && !sameShape ? (photoAspect > frameAspect ? "x" : "y") : null);
  const focusMatters = $derived(photoFocusMatters({ fit, motion }));
  const animation = $derived(dragging || motion === "still" ? "none" : slideAxis ? "none" : `jp-${motion} ${seconds}s linear infinite`);
  const pictureAnimation = $derived(!dragging && slideAxis ? `jp-slide-${slideAxis} ${seconds}s linear infinite` : "none");
  const clamp = (value: number) => Math.round(Math.min(100, Math.max(0, value)));

  function start(event: PointerEvent) {
    if (disabled || !focusMatters || event.button > 0) return;
    const pad = event.currentTarget as HTMLElement;
    pad.setPointerCapture(event.pointerId);
    const rect = pad.getBoundingClientRect();
    const from = { px: event.clientX, py: event.clientY, x: focusX, y: focusY };
    dragging = true;
    // Dragging the picture right shows more of its left side: the focus moves the other way.
    const move = (e: PointerEvent) => onfocus({ focusX: clamp(from.x - ((e.clientX - from.px) / rect.width) * 100), focusY: clamp(from.y - ((e.clientY - from.py) / rect.height) * 100) });
    const end = () => { dragging = false; pad.removeEventListener("pointermove", move); pad.removeEventListener("pointerup", end); pad.removeEventListener("pointercancel", end); };
    pad.addEventListener("pointermove", move);
    pad.addEventListener("pointerup", end);
    pad.addEventListener("pointercancel", end);
  }
  function key(event: KeyboardEvent) {
    const step = event.shiftKey ? 10 : 2;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[event.key];
    if (!d || disabled || !focusMatters) return;
    event.preventDefault();
    onfocus({ focusX: clamp(focusX + d[0]), focusY: clamp(focusY + d[1]) });
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class={["jp bg-muted relative w-full overflow-hidden rounded-lg select-none", { "touch-none": focusMatters, "cursor-grab active:cursor-grabbing": focusMatters && !disabled }]}
  style:aspect-ratio={frameAspect} data-testid="join-photo-preview"
  role={focusMatters ? "slider" : "img"} tabindex={focusMatters && !disabled ? 0 : undefined}
  aria-label={focusMatters ? `Titik fokus ${label}. Seret atau pakai tombol panah.` : `Pratinjau ${label}`}
  aria-valuetext={focusMatters ? `${focusX}% horizontal, ${focusY}% vertikal` : undefined}
  aria-valuenow={focusMatters ? focusX : undefined} aria-valuemin={focusMatters ? 0 : undefined} aria-valuemax={focusMatters ? 100 : undefined}
  onpointerdown={start} onkeydown={key}>
  <div class="jp-move absolute inset-0" style:animation={animation} style:transform-origin="{motion === 'pan' ? 50 : focusX}% {focusY}%">
    {#if fit === "fit"}
      <img {src} alt="" draggable="false" class="jp-blur pointer-events-none absolute inset-0 size-full object-cover" />
      <img {src} alt="" draggable="false" class="pointer-events-none absolute inset-0 size-full object-contain" onload={(e) => { const img = e.currentTarget as HTMLImageElement; photoAspect = img.naturalWidth / img.naturalHeight; }} />
    {:else}
      <img {src} alt="" draggable="false" class="pointer-events-none absolute inset-0 size-full object-cover" style:object-position="{focusX}% {focusY}%" style:animation={pictureAnimation} style:--jp-fx="{focusX}%" style:--jp-fy="{focusY}%"
        onload={(e) => { const img = e.currentTarget as HTMLImageElement; photoAspect = img.naturalWidth / img.naturalHeight; }} />
    {/if}
  </div>
  {#if focusMatters && !disabled}<span class="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white"><Icon name="move" size={11} />Fokus</span>{/if}
</div>

<style>
  .jp-blur { filter: blur(10px); transform: scale(1.1); }
  /* The same amounts as the renderer: 8% zoom, a slide across a picture 15% larger. */
  @keyframes -global-jp-in { from { transform: scale(1); } to { transform: scale(1.08); } }
  @keyframes -global-jp-out { from { transform: scale(1.08); } to { transform: scale(1); } }
  @keyframes -global-jp-pan { from { transform: scale(1.15) translateX(6.52%); } to { transform: scale(1.15) translateX(-6.52%); } }
  @keyframes -global-jp-slide-x { from { object-position: 0% var(--jp-fy); } to { object-position: 100% var(--jp-fy); } }
  @keyframes -global-jp-slide-y { from { object-position: var(--jp-fx) 0%; } to { object-position: var(--jp-fx) 100%; } }
  @media (prefers-reduced-motion: reduce) {
    .jp-move, .jp-move img { animation: none !important; }
  }
</style>
