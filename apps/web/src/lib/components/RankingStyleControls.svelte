<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  /**
   * Ranking List look (Media & Gaya): format, header logos and fonts, row spacing, the darkening
   * and desaturation of the stills, the value's look (and outline thickness), the footer and the colours. Emits `change` with a patch
   * of the flat `ranking*` style keys; the page merges it into the page style.
   */
  import { createEventDispatcher } from "svelte";
  import { RANKING_FORMATS, RANKING_STYLE_KEYS as K, resolveRankingStyle, type RankingFormat, type WorkspaceBrand } from "@mokusocial/template-engine";
  import HexColorControl from "./HexColorControl.svelte";
  import EditorialFooterControls from "./EditorialFooterControls.svelte";

  /** The merged page style (template default + page). */
  export let value: Record<string, any> = {};
  export let brand: WorkspaceBrand | undefined = undefined;
  /** Rows in the list: 4:5 is offered only while they fit. */
  export let rowCount = 0;
  const dispatch = createEventDispatcher<{ change: Record<string, any> }>();
  $: style = resolveRankingStyle(value, brand);
  const set = (key: string, next: unknown) => dispatch("change", { [key]: next });
  const formats = Object.entries(RANKING_FORMATS) as Array<[RankingFormat, (typeof RANKING_FORMATS)[RankingFormat]]>;
</script>

<section class="ins-section rk-style" aria-labelledby="rk-style-format">
  <div class="ins-heading"><h3 id="rk-style-format">Format</h3><span class="text-muted-foreground text-xs tabular-nums">{RANKING_FORMATS[style.format].width} × {RANKING_FORMATS[style.format].height}</span></div>
  <div class="seg" role="group" aria-labelledby="rk-style-format">
    {#each formats as [id, format] (id)}
      <button type="button" aria-pressed={style.format === id} on:click={() => set(K.format, id)}>{format.label}</button>
    {/each}
  </div>
  <p class="text-muted-foreground text-xs mb-0">4:5 memuat 2–6 baris, 9:16 sampai 8 baris.{#if style.format === "9:16" && rowCount > RANKING_FORMATS["4:5"].maxRows} Kurangi baris ke 6 sebelum kembali ke 4:5.{/if}</p>
</section>

<section class="ins-section rk-style" data-task="judul" data-task-adv aria-labelledby="rk-style-header">
  <div class="ins-heading"><h3 id="rk-style-header">Header</h3></div>
  <div class="ins-label" role="group" aria-labelledby="rk-style-logos">
    <span id="rk-style-logos">Logo brand</span>
    <div class="seg" role="group" aria-labelledby="rk-style-logos">
      <button type="button" aria-pressed={style.logos === "dual"} on:click={() => set(K.logos, "dual")}>Keduanya</button>
      <button type="button" aria-pressed={style.logos === "mokultur"} on:click={() => set(K.logos, "mokultur")}>Logo utama</button>
      <button type="button" aria-pressed={style.logos === "none"} on:click={() => set(K.logos, "none")}>Tanpa</button>
    </div>
  </div>
  <div class="ins-label" role="group" aria-labelledby="rk-style-title-font">
    <span id="rk-style-title-font">Huruf judul</span>
    <div class="seg" role="group" aria-labelledby="rk-style-title-font">
      <button type="button" aria-pressed={style.titleFont === "condensed"} style:font-family="'Barlow Condensed',sans-serif" on:click={() => set(K.titleFont, "condensed")}>Condensed</button>
      <button type="button" aria-pressed={style.titleFont === "sans"} on:click={() => set(K.titleFont, "sans")}>Sans tebal</button>
      <button type="button" aria-pressed={style.titleFont === "rounded"} on:click={() => set(K.titleFont, "rounded")}>Bulat</button>
    </div>
  </div>
  <label class="flex items-center gap-2 rk-style__switch"><input class="{ui.switch}" type="checkbox" role="switch" checked={style.titleUppercase} on:change={(e) => set(K.titleUppercase, e.currentTarget.checked)} /><span class="text-sm">Judul huruf kapital</span></label>
</section>

<section class="ins-section rk-style" aria-labelledby="rk-style-rows">
  <div class="ins-heading"><h3 id="rk-style-rows">Baris</h3></div>
  <label class="ins-label"><span class="ins-label-row"><span>Jarak antarbaris</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{style.rowGap} px</span></span>
    <input type="range" class="{ui.range}" min="0" max="48" step="2" value={style.rowGap} on:input={(e) => set(K.rowGap, Number(e.currentTarget.value))} />
  </label>
  <label class="ins-label"><span class="ins-label-row"><span>Gelap di kiri</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{style.darken}%</span></span>
    <input type="range" class="{ui.range}" min="0" max="100" step="5" value={style.darken} on:input={(e) => set(K.darken, Number(e.currentTarget.value))} />
  </label>
  <label class="ins-label"><span class="ins-label-row"><span>Pudar warna di kiri</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{style.desaturate}%</span></span>
    <input type="range" class="{ui.range}" min="0" max="100" step="5" value={style.desaturate} on:input={(e) => set(K.desaturate, Number(e.currentTarget.value))} />
  </label>
  <label class="flex items-center gap-2 rk-style__switch"><input class="{ui.switch}" type="checkbox" role="switch" checked={style.rowBorder} on:change={(e) => set(K.rowBorder, e.currentTarget.checked)} /><span class="text-sm">Garis tepi baris</span></label>
</section>

<section class="ins-section rk-style" aria-labelledby="rk-style-value">
  <div class="ins-heading"><h3 id="rk-style-value">Angka</h3></div>
  <div class="seg" role="group" aria-label="Gaya angka">
    <button type="button" aria-pressed={style.valueStyle === "outline"} on:click={() => set(K.valueStyle, "outline")}>Garis luar</button>
    <button type="button" aria-pressed={style.valueStyle === "filled"} on:click={() => set(K.valueStyle, "filled")}>Isi penuh</button>
  </div>
  <div class="seg" role="group" aria-label="Huruf angka">
    <button type="button" aria-pressed={style.valueFont === "rounded"} style:font-family="'Lilita One',sans-serif" on:click={() => set(K.valueFont, "rounded")}>Bulat</button>
    <button type="button" aria-pressed={style.valueFont === "condensed"} style:font-family="'Barlow Condensed',sans-serif" on:click={() => set(K.valueFont, "condensed")}>Condensed</button>
    <button type="button" aria-pressed={style.valueFont === "sans"} on:click={() => set(K.valueFont, "sans")}>Sans</button>
  </div>
  {#if style.valueStyle === "outline"}
    <label class="ins-label"><span class="ins-label-row"><span>Tebal garis angka</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{style.valueStroke}</span></span>
      <input type="range" class="{ui.range}" min="1" max="12" step="0.5" value={style.valueStroke} aria-label="Tebal garis angka" on:input={(e) => set(K.valueStroke, Number(e.currentTarget.value))} />
    </label>
  {/if}
</section>

<section class="ins-section rk-style" data-task="footer" aria-labelledby="rk-style-footer">
  <div class="ins-heading"><h3 id="rk-style-footer">Footer</h3></div>
  <EditorialFooterControls {value} on:change={(e) => dispatch("change", e.detail)} />
</section>

<section class="ins-section rk-style" data-task="warna" aria-labelledby="rk-style-colors">
  <div class="ins-heading"><h3 id="rk-style-colors">Warna</h3></div>
  <div class="rk-style__colors">
    <HexColorControl label="Latar" value={style.background} on:change={(e) => set(K.background, e.detail)} />
    <HexColorControl label="Angka" value={style.valueColor} on:change={(e) => set(K.valueColor, e.detail)} />
    <HexColorControl label="Aksen" value={style.accentColor} on:change={(e) => set(K.accent, e.detail)} />
  </div>
  {#if style.accent}
    <button type="button" class={buttonVariants({ variant: "ghost", class: "rk-style__reset" })} on:click={() => set(K.accent, "")}>Aksen ikuti warna brand</button>
  {:else}
    <p class="text-muted-foreground text-xs mb-0">Aksen (subjudul, tanda •, kata **tebal**) mengikuti warna sorotan brand.</p>
  {/if}
</section>

<style>
  .rk-style { display: grid; gap: .75rem; min-width: 0; }
  .rk-style :global(.seg button) { min-height: 2.75rem; }
  .rk-style__switch { display: flex; align-items: center; gap: .5rem; min-height: 2.75rem; margin: 0; font-size: .8125rem; }
  .rk-style__colors { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr)); gap: .75rem; }
  .rk-style__reset { justify-self: start; min-height: 2.75rem; }
</style>
