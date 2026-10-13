<script lang="ts">
  import type { Box } from "$lib/element-edit";
  /**
   * Selection outline with four corner handles (and an optional bottom-edge handle), drawn in a
   * preview stage that uses export pixels (1080 × 1920, shown at about a third).
   */
  export let box: Box;
  /** Lower-case element name for the handles' labels, e.g. "judul". */
  export let label: string;
  /** A corner handle is being dragged. */
  export let active = false;
  /** Bottom-edge handle (export px from the stage's left), e.g. the Highlight frame height. */
  export let edge: { left: number; label: string } | null = null;
  export let onStart: (event: PointerEvent, mode: "corner" | "frame") => void;
  export let onMove: (event: PointerEvent) => void;
  export let onEnd: (event: PointerEvent) => void;
  export let onKey: (event: KeyboardEvent) => void = () => {};
  /** Dark canvas (video under the element): the ink outline gets a white halo so it stays visible. */
  export let halo = false;
  const corners = ["nw", "ne", "sw", "se"] as const;
</script>

<div class="sel-box" class:sel-box--halo={halo} aria-hidden="true" style="left:{box.left}px;top:{box.top}px;width:{box.width}px;height:{box.height}px"></div>
{#each corners as corner (corner)}
  <button type="button" class="sel-handle sel-handle--{corner}" class:is-active={active} aria-label={`Ubah ukuran ${label}: tarik sudut, atau tekan + dan −`}
    style="left:{box.left + (corner.includes('e') ? box.width : 0)}px;top:{box.top + (corner.includes('s') ? box.height : 0)}px"
    on:pointerdown={e => onStart(e, 'corner')} on:pointermove={onMove} on:pointerup={onEnd} on:pointercancel={onEnd} on:keydown={onKey}></button>
{/each}
{#if edge}
  <button type="button" class="sel-handle sel-handle--edge" aria-label={edge.label}
    style="left:{edge.left}px;top:{box.top + box.height}px"
    on:pointerdown={e => onStart(e, 'frame')} on:pointermove={onMove} on:pointerup={onEnd} on:pointercancel={onEnd}></button>
{/if}

<style>
  /* Solid ink outline plus corner handles (export px; the stage is shown at about 1/3). */
  .sel-box { position: absolute; outline: 5px solid rgba(17, 17, 15, .85); outline-offset: 8px; pointer-events: none; }
  .sel-box--halo { box-shadow: 0 0 0 4px rgba(255, 255, 255, .9); filter: drop-shadow(0 0 4px rgba(255, 255, 255, .9)); }
  .sel-handle {
    position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; padding: 0;
    border: 5px solid #11110F; border-radius: 10px; background: #FFFFFF; touch-action: none; pointer-events: auto;
  }
  /* A larger invisible hit area than the visible square, for fingers. */
  .sel-handle::before { content: ""; position: absolute; inset: -40px; }
  .sel-handle--nw, .sel-handle--se { cursor: nwse-resize; }
  .sel-handle--ne, .sel-handle--sw { cursor: nesw-resize; }
  .sel-handle--edge { width: 120px; height: 36px; margin: -18px 0 0 -60px; border-radius: 18px; cursor: ns-resize; }
  .sel-handle:focus-visible { outline: 6px solid #B7442B; outline-offset: 6px; }
  .sel-handle.is-active { background: #F1FF32; }
</style>
