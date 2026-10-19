<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";

  /**
   * Where an image sits in its frame: drag it (mouse or finger) or use the arrow keys to move the
   * focus point, and zoom when the template supports it. `x`/`y` are the CSS object-position
   * percentages the templates use (cropX / cropY), `zoom` a factor (1–2.5) or undefined.
   */
  let {
    src,
    x = 50,
    y = 50,
    zoom = undefined,
    aspect = 4 / 5,
    label = "Gambar",
    disabled = false,
    onChange,
  }: {
    src: string;
    x?: number;
    y?: number;
    zoom?: number;
    aspect?: number;
    label?: string;
    disabled?: boolean;
    onChange: (value: { x: number; y: number; zoom?: number }) => void;
  } = $props();

  const clamp = (value: number) => Math.round(Math.min(100, Math.max(0, value)));
  const emit = (patch: { x?: number; y?: number; zoom?: number }) =>
    onChange({ x: patch.x ?? x, y: patch.y ?? y, ...(zoom === undefined ? {} : { zoom: patch.zoom ?? zoom }) });

  function start(event: PointerEvent) {
    if (disabled || event.button > 0) return;
    const pad = event.currentTarget as HTMLElement;
    pad.setPointerCapture(event.pointerId);
    const rect = pad.getBoundingClientRect();
    const from = { px: event.clientX, py: event.clientY, x, y };
    // Dragging the picture right shows more of its left side: the focus moves the other way.
    const move = (e: PointerEvent) => emit({ x: clamp(from.x - ((e.clientX - from.px) / rect.width) * 100), y: clamp(from.y - ((e.clientY - from.py) / rect.height) * 100) });
    const end = () => { pad.removeEventListener("pointermove", move); pad.removeEventListener("pointerup", end); pad.removeEventListener("pointercancel", end); };
    pad.addEventListener("pointermove", move);
    pad.addEventListener("pointerup", end);
    pad.addEventListener("pointercancel", end);
  }

  function key(event: KeyboardEvent) {
    const step = event.shiftKey ? 10 : 2;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[event.key];
    if (!d || disabled) return;
    event.preventDefault();
    emit({ x: clamp(x + d[0]), y: clamp(y + d[1]) });
  }
</script>

<div class="grid gap-2">
  <div class="ins-label-row">
    <span class="ins-title">Atur posisi</span>
    <Button variant="outline" size="sm" {disabled} onclick={() => emit({ x: 50, y: 50, zoom: zoom === undefined ? undefined : 1 })}><Icon name="refresh" size={13} />Reset</Button>
  </div>
  <div
    class="focus-pad bg-muted relative mx-auto w-full max-w-56 sm:max-w-none cursor-grab touch-none overflow-hidden rounded-lg select-none active:cursor-grabbing focus-visible:ring-ring/50 outline-none focus-visible:ring-3"
    style:aspect-ratio={aspect}
    role="slider"
    tabindex={disabled ? -1 : 0}
    aria-label={`Posisi ${label.toLowerCase()}. Seret atau pakai tombol panah.`}
    aria-valuetext={`${x}% horizontal, ${y}% vertikal`}
    aria-valuenow={x}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-disabled={disabled}
    onpointerdown={start}
    onkeydown={key}
  >
    <img {src} alt="" draggable="false" class="pointer-events-none size-full object-cover" style:object-position={`${x}% ${y}%`} style:transform={zoom ? `scale(${zoom})` : undefined} style:transform-origin={`${x}% ${y}%`} />
    <span class="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white"><Icon name="move" size={12} />Seret untuk menggeser</span>
  </div>
  {#if zoom !== undefined}
    <label class="ins-label">
      <span class="ins-label-row"><span>Zoom</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(zoom * 100)}%</span></span>
      <input type="range" class={ui.range} min="100" max="250" step="5" {disabled} value={Math.round(zoom * 100)} oninput={(e) => emit({ zoom: Number(e.currentTarget.value) / 100 })} />
    </label>
  {/if}
</div>
