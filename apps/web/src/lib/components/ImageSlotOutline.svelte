<script lang="ts">
  import { ui } from "$lib/ui-classes";
  import type { ImageSlotController } from "$lib/image-slots";
  /**
   * Ink outline over the selected image slot, drawn next to the preview <iframe> in the same
   * (scaled) box: the frame reports the slot's rect and the action scales it to the iframe.
   */
  export let controller: ImageSlotController;
  $: state = $controller;
  $: box = state.selected ? state.box : null;
</script>

{#if box}
  <div class="slot-outline" class:is-busy={state.busy} aria-hidden="true" data-slot-outline={state.selected}
    style="left:{box.left}px;top:{box.top}px;width:{box.width}px;height:{box.height}px">
    {#if state.busy}<span class="{ui.spinnerSm} slot-outline__spinner"></span>{/if}
  </div>
{/if}

<style>
  /* Ink, with a white halo: the slots sit on dark images. */
  .slot-outline { position: absolute; z-index: 2; display: grid; place-items: center; border-radius: 4px; outline: 3px solid #11110F; outline-offset: 1px; box-shadow: 0 0 0 1px #FFFFFF, 0 0 0 7px rgba(255, 255, 255, .9); pointer-events: none; transition: left .12s ease, top .12s ease, width .12s ease, height .12s ease; }
  .slot-outline.is-busy { background: rgba(255, 255, 255, .22); }
  .slot-outline__spinner { color: #FFFFFF; }
  @media (prefers-reduced-motion: reduce) { .slot-outline { transition: none; } }
</style>
