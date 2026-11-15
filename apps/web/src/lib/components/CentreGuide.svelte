<script lang="ts">
  /**
   * The centre line of a preview stage drawn in export pixels, shown while the dragged element's
   * middle sits on it (`onCentreLine`). The same red line as the guides of the builder canvas.
   */
  let { width = 1080 }: { width?: number } = $props();
</script>

<div class="centre-guide" aria-hidden="true" data-testid="centre-guide" style:left="{width / 2}px"></div>

<style>
  .centre-guide { position: absolute; top: 0; bottom: 0; width: 3px; margin-left: -1.5px; background: #e11d48; pointer-events: none; }
</style>
