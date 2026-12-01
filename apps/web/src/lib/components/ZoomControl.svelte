<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { PREVIEW_ZOOM_STEPS, previewZoom, stepPreviewZoom, zoomLabel } from "$lib/preview-zoom";
  import Icon from "./Icon.svelte";

  /**
   * Zoom of the canvas in the content editors: − and + step through Pas, 150%, 200%, 300%; the
   * label in the middle goes back to Pas. Ctrl + scroll over the canvas does the same.
   */
  const last = PREVIEW_ZOOM_STEPS[PREVIEW_ZOOM_STEPS.length - 1];
</script>

<div class="zoom-control" role="group" aria-label="Zoom kanvas">
  <button type="button" class={buttonVariants({ variant: "outline", size: "icon-sm" })} aria-label="Perkecil tampilan" title="Perkecil tampilan" disabled={$previewZoom <= 1}
    onclick={() => previewZoom.update((zoom) => stepPreviewZoom(zoom, -1))}><Icon name="minus" size={14} /></button>
  <button type="button" class={buttonVariants({ variant: "ghost", size: "sm", class: "zoom-control__label" })} title={$previewZoom > 1 ? "Kembali ke Pas (seluruh desain terlihat)" : "Seluruh desain terlihat"}
    aria-label={$previewZoom > 1 ? `Zoom ${zoomLabel($previewZoom)}, kembali ke Pas` : "Zoom: Pas"} onclick={() => previewZoom.set(1)}>{zoomLabel($previewZoom)}</button>
  <button type="button" class={buttonVariants({ variant: "outline", size: "icon-sm" })} aria-label="Perbesar tampilan" title="Perbesar tampilan (Ctrl + scroll)" disabled={$previewZoom >= last}
    onclick={() => previewZoom.update((zoom) => stepPreviewZoom(zoom, 1))}><Icon name="plus" size={14} /></button>
</div>

<style>
  .zoom-control { display: inline-flex; flex-shrink: 0; align-items: center; gap: .125rem; }
  .zoom-control :global(.zoom-control__label) { min-width: 3.25rem; padding-inline: .375rem; font-variant-numeric: tabular-nums; }
  /* In a column beside the canvas (the tools' "narrow" float): + over the level over −. */
  :global([data-tools-float="narrow"]) .zoom-control { flex-direction: column-reverse; }
  :global([data-tools-float="narrow"]) .zoom-control :global(.zoom-control__label) { min-width: 0; width: 100%; padding-inline: 0; font-size: .6875rem; }
  /* Phones: the same 44px as the ratio buttons beside it. */
  @media (max-width: 767px) {
    .zoom-control :global(button) { min-width: 2.75rem; min-height: 2.75rem; }
  }
</style>
