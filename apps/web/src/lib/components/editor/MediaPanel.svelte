<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { cn } from "$lib/utils.js";
  import FocusPad from "./FocusPad.svelte";

  type Layout = "single" | "split-x" | "split-y" | "circle";
  type CirclePosition = "top-right" | "bottom-right" | "bottom-left";
  /** `zoom`: the design zooms this picture (1–2.5); left out, the focus pad shows no zoom. */
  export type MediaSlot = { key: string; label: string; url: string; x: number; y: number; aspect: number; removable?: boolean; zoom?: number };

  /**
   * The rail's "Gambar": the page's photos (replace, remove, focus), how they share the photo area,
   * and the framing under "Opsi lanjutan".
   */
  let {
    title = "Gambar",
    slots,
    layout = null,
    layouts = undefined,
    circlePosition = "bottom-right",
    fit = "cover",
    radius = 32,
    onPick,
    onRemove,
    onFocus,
    onLayout,
    onCirclePosition,
    onFit,
    onRadius,
  }: {
    title?: string;
    slots: MediaSlot[];
    /** null: this page has one fixed photo area (no layout choice). */
    layout?: Layout | null;
    /** The shapes this design offers (all four when left out). */
    layouts?: Layout[];
    circlePosition?: CirclePosition;
    fit?: "cover" | "contain";
    radius?: number;
    onPick: (key: string) => void;
    onRemove: (key: string) => void;
    onFocus: (key: string, x: number, y: number, zoom?: number) => void;
    onLayout?: (layout: Layout) => void;
    onCirclePosition?: (position: CirclePosition) => void;
    onFit?: (fit: "cover" | "contain") => void;
    onRadius?: (radius: number) => void;
  } = $props();

  const LAYOUTS: Array<{ id: Layout; label: string }> = [
    { id: "single", label: "Satu foto" },
    { id: "split-x", label: "Kiri–kanan" },
    { id: "split-y", label: "Atas–bawah" },
    { id: "circle", label: "Foto bulat" },
  ];
  const POSITIONS: Array<{ id: CirclePosition; label: string }> = [
    { id: "top-right", label: "Kanan atas" },
    { id: "bottom-right", label: "Kanan bawah" },
    { id: "bottom-left", label: "Kiri bawah" },
  ];
</script>

<div class="grid gap-3" data-task-image>
  <div class="ins-heading"><h3>{title}</h3></div>

  {#if layout && onLayout}
    <div class="ins-label" role="group" aria-label="Bentuk area foto">
      <span>Bentuk area foto</span>
      <div class="grid gap-2" style:grid-template-columns="repeat({layouts?.length ?? 4}, minmax(0, 1fr))">
        {#each LAYOUTS.filter((option) => !layouts || layouts.includes(option.id)) as option (option.id)}
          <button type="button" class={cn("layout-choice", layout === option.id && "is-on")} aria-pressed={layout === option.id} onclick={() => onLayout(option.id)}>
            <span class="layout-icon layout-icon--{option.id}" aria-hidden="true"><i></i><i></i></span>
            <span>{option.label}</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}

  {#if !slots.length}
    <p class="text-muted-foreground text-xs">Halaman ini tanpa foto. Pilih layout lain lewat "Tambah halaman" kalau butuh foto.</p>
  {/if}

  {#each slots as slot (slot.key)}
    <div class="grid gap-2 rounded-lg border p-3">
      <div class="flex items-center gap-3">
        <span class="bg-muted relative size-12 shrink-0 overflow-hidden rounded-md">
          {#if slot.url}<img src={slot.url} alt="" class="absolute inset-0 size-full object-cover" style:object-position="{slot.x}% {slot.y}%" />{:else}<Icon name="image" size={18} class="text-muted-foreground absolute top-1/2 left-1/2 -translate-1/2" />{/if}
        </span>
        <span class="min-w-0 flex-1">
          <strong class="block text-sm font-medium">{slot.label}</strong>
          <span class="text-muted-foreground text-xs">{slot.url ? slot.zoom !== undefined ? "Seret untuk menggeser, zoom untuk memperbesar." : "Geser titik untuk mengatur fokus." : "Belum ada foto."}</span>
        </span>
        <span class="flex shrink-0 gap-1.5">
          <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={() => onPick(slot.key)}>{slot.url ? "Ganti" : "Pilih"}</button>
          {#if slot.url && (slot.removable ?? slot.key !== "image")}
            <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label={`Hapus ${slot.label}`} onclick={() => onRemove(slot.key)}><Icon name="close" size={15} /></button>
          {/if}
        </span>
      </div>
      {#if slot.url}
        <!-- At most about 14rem tall, whatever the frame's shape. -->
        <div class="mx-auto w-full" style:max-width="min(100%, {Math.round(224 * slot.aspect)}px)">
          <FocusPad src={slot.url} x={slot.x} y={slot.y} zoom={slot.zoom} aspect={slot.aspect} label={`Fokus ${slot.label}`} onChange={(value) => onFocus(slot.key, value.x, value.y, value.zoom)} />
        </div>
      {/if}
    </div>
  {/each}

  {#if layout === "circle" && onCirclePosition}
    <label class="ins-label">Posisi foto bulat
      <select class={ui.select} value={circlePosition} onchange={(event) => onCirclePosition(event.currentTarget.value as CirclePosition)}>
        {#each POSITIONS as option (option.id)}<option value={option.id}>{option.label}</option>{/each}
      </select>
    </label>
  {/if}

  {#if onFit || onRadius}
    <details class="ins-details media-advanced">
      <summary>Opsi lanjutan</summary>
      <div>
        {#if onFit}
          <label class="ins-label">Framing foto
            <select class={ui.select} value={fit} onchange={(event) => onFit(event.currentTarget.value as "cover" | "contain")}>
              <option value="cover">Isi penuh (dipotong)</option>
              <option value="contain">Utuh (tanpa potong)</option>
            </select>
          </label>
        {/if}
        {#if onRadius}
          <label class="ins-label">
            <span class="ins-label-row"><span>Sudut gambar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{radius}px</span></span>
            <input type="range" class={ui.range} min="0" max="80" step="2" value={radius} oninput={(event) => onRadius(Number(event.currentTarget.value))} />
          </label>
        {/if}
      </div>
    </details>
  {/if}
</div>

<style>
  .layout-choice { display: grid; justify-items: center; gap: .35rem; padding: .5rem .25rem; border: 1px solid var(--border); border-radius: .6rem; background: var(--background); color: var(--foreground); font-size: .6875rem; font-weight: 500; line-height: 1.2; text-align: center; cursor: pointer; }
  .layout-choice:hover { border-color: var(--foreground); }
  .layout-choice.is-on { border-color: var(--foreground); box-shadow: inset 0 0 0 1px var(--foreground); }
  /* Small drawings of each arrangement. */
  .layout-icon { position: relative; display: grid; width: 2rem; height: 1.5rem; gap: 2px; }
  .layout-icon i { display: block; border-radius: 2px; background: currentColor; opacity: .55; }
  .layout-icon--single i:last-child { display: none; }
  .layout-icon--split-x { grid-template-columns: 1fr 1fr; }
  .layout-icon--split-y { grid-template-rows: 1fr 1fr; }
  .layout-icon--circle i:last-child { position: absolute; right: 2px; bottom: 2px; width: .7rem; height: .7rem; border: 1.5px solid var(--background); border-radius: 50%; opacity: 1; }
</style>
