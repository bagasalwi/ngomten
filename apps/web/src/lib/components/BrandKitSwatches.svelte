<script lang="ts">
  import type { BrandKit } from "@mokusocial/template-engine";
  import { fontLabel, fontStack } from "$lib/brand-kits";

  export let kit: BrandKit;
  /** Hide the font line, e.g. in tight pickers. */
  export let showFonts = true;

  $: swatches = [
    { label: "Latar", color: kit.background },
    { label: "Judul", color: kit.ink },
    { label: "Aksen", color: kit.accent },
    { label: "Teks pendukung", color: kit.mutedText },
  ];
</script>

<div class="kit-swatches">
  <span class="kit-sample" style:background={kit.background} style:color={kit.ink} aria-hidden="true">
    <span class="kit-chip" style:background={kit.categoryBackground} style:color={kit.categoryText} style:border-radius={`${Math.min(kit.categoryRadius, 12) / 2}px`} style:font-family={fontStack(kit.bodyFont)}>Kategori</span>
    <strong style:font-family={fontStack(kit.headlineFont)}>Aa <em style:color={kit.accent}>Bb</em></strong>
  </span>
  <ul class="kit-dots" aria-label="Warna brand kit">
    {#each swatches as swatch}
      <li title={`${swatch.label} ${swatch.color}`}><span class="kit-dot" style:background={swatch.color}></span><span class="visually-hidden">{swatch.label} {swatch.color}</span></li>
    {/each}
  </ul>
  {#if showFonts}
    <p class="kit-fonts">Judul {fontLabel(kit.headlineFont)} · Teks {fontLabel(kit.bodyFont)}</p>
  {/if}
</div>

<style>
  .kit-swatches { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem; min-width: 0; }
  /* Brand colours are content, so they paint the sample only; the chrome stays on Tabler tokens. */
  .kit-sample { display: inline-flex; align-items: center; gap: .5rem; min-height: 2.25rem; padding: .35rem .6rem; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius); }
  .kit-sample strong { font-size: 1rem; line-height: 1; }
  .kit-sample em { font-style: normal; }
  .kit-chip { padding: .1rem .4rem; font-size: .625rem; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; }
  .kit-dots { display: flex; gap: .25rem; margin: 0; padding: 0; list-style: none; }
  .kit-dot { display: block; width: 1.25rem; height: 1.25rem; border: 1px solid var(--tblr-border-color-active); border-radius: 50%; }
  .kit-fonts { flex-basis: 100%; margin: 0; color: var(--tblr-secondary-color); font-size: .75rem; }
</style>
