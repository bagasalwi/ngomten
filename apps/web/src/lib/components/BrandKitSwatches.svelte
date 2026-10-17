<script lang="ts">
  import type { BrandKit } from "@mokusocial/template-engine";
  import { fontLabel, fontStack } from "$lib/brand-kits";

  let { kit, showFonts = true }: { kit: BrandKit; /** Hide the font line, e.g. in tight pickers. */ showFonts?: boolean } = $props();

  const swatches = $derived([
    { label: "Latar", color: kit.background },
    { label: "Judul", color: kit.ink },
    { label: "Aksen", color: kit.accent },
    { label: "Teks pendukung", color: kit.mutedText },
  ]);
</script>

<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
  <!-- Brand colours are content: they paint the sample only, the chrome stays on the app tokens. -->
  <span class="inline-flex min-h-9 items-center gap-2 rounded-md border px-2.5 py-1.5" style:background={kit.background} style:color={kit.ink} aria-hidden="true">
    <span class="px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wide uppercase" style:background={kit.categoryBackground} style:color={kit.categoryText} style:border-radius={`${Math.min(kit.categoryRadius, 12) / 2}px`} style:font-family={fontStack(kit.bodyFont)}>Kategori</span>
    <strong class="text-base leading-none" style:font-family={fontStack(kit.headlineFont)}>Aa <em class="not-italic" style:color={kit.accent}>Bb</em></strong>
  </span>
  <ul class="m-0 flex list-none gap-1 p-0" aria-label="Warna brand kit">
    {#each swatches as swatch (swatch.label)}
      <li title={`${swatch.label} ${swatch.color}`}><span class="block size-5 rounded-full border border-black/15 dark:border-white/20" style:background={swatch.color}></span><span class="sr-only">{swatch.label} {swatch.color}</span></li>
    {/each}
  </ul>
  {#if showFonts}
    <p class="text-muted-foreground m-0 basis-full text-xs">Judul {fontLabel(kit.headlineFont)} · Teks {fontLabel(kit.bodyFont)}</p>
  {/if}
</div>
