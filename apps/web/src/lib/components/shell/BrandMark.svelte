<script lang="ts">
  /**
   * The Mokusocial mark: an "m" cut from one block with two upright frames (one source, several
   * posts) over the editor's red line. The "m" follows the text colour; the line is always
   * Merah pena (`--brand`). Drawn on a 64 grid; the files for other uses are in static/brand/.
   */
  let { class: className = "", title = "", tight = false }: { class?: string; title?: string; /** Cropped to the drawing (48 × 41), for a lockup beside the name; the square box is for icons. */ tight?: boolean } = $props();
</script>

<svg xmlns="http://www.w3.org/2000/svg" viewBox={tight ? "8 12 48 41" : "0 0 64 64"} class={className} role={title ? "img" : undefined} aria-label={title || undefined} aria-hidden={title ? undefined : "true"}>
  <path fill="currentColor" d="M9 41V16Q9 13 12 13H43A12 12 0 0 1 55 25V41H45.4V27.9A4.3 4.3 0 0 0 36.8 27.9V41H27.2V27.9A4.3 4.3 0 0 0 18.6 27.9V41Z" />
  <rect x="9" y="47" width="46" height="5" rx="2.5" fill="var(--brand, #E5482D)" />
</svg>
