<script lang="ts">
  /**
   * The Ngomten mark: three fanned cards (a post, a carousel, a Reels) with a geometric "n" on the
   * front card. The back cards are always Kuning and Oranye; the front card takes the text colour
   * and the "n" the page colour (`--mark-n`, default `--background`; set it where the mark sits on
   * an inverted panel). Drawn by scripts/brand/ngomten-logo.py; the files for other uses are in
   * static/brand/.
   */
  let { class: className = "", title = "", tight = false }: { class?: string; title?: string; /** Cropped to the drawing, for a lockup beside the name; the square box is for icons. */ tight?: boolean } = $props();
</script>

<svg xmlns="http://www.w3.org/2000/svg" viewBox={tight ? "-3.4 0.1 64.1 67.7" : "-5.2 0.1 67.7 67.7"} class={className} role={title ? "img" : undefined} aria-label={title || undefined} aria-hidden={title ? undefined : "true"}>
  <rect x="6" y="7" width="40" height="54" rx="6" fill="#FFC53D" transform="rotate(-18 26 34)" />
  <rect x="10" y="7" width="40" height="54" rx="6" fill="#FF7A45" transform="rotate(-8 30 34)" />
  <g transform="rotate(6 36 34)">
    <rect x="16" y="7" width="40" height="54" rx="6" fill="currentColor" />
    <path d="M26,49V29Q26,21 34,21H38Q46,21 46,29V49H40V30Q40,27 37,27H35Q32,27 32,30V49Z" fill="var(--mark-n, var(--background, #fff))" />
  </g>
</svg>
