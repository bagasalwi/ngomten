<script lang="ts">
  import { CATEGORY_THEMES, type CategoryTheme } from "$lib/category-themes";

  /**
   * "Tema kategori": a badge look in one tap (colours and corner). The controls under it stay for
   * exact values; a badge that matches no theme reads "Kustom".
   */
  let { active = undefined, themes = CATEGORY_THEMES, onpick }: { active?: string; themes?: CategoryTheme[]; onpick: (theme: CategoryTheme) => void } = $props();
</script>

<fieldset class="min-w-0">
  <legend class="ins-title mb-2">Tema kategori <span class="text-muted-foreground font-normal">· {themes.find((theme) => theme.id === active)?.name || "Kustom"}</span></legend>
  <div class="category-themes">
    {#each themes as theme (theme.id)}
      <button type="button" class="category-theme" aria-label={`Tema kategori ${theme.name}`} aria-pressed={active === theme.id} onclick={() => onpick(theme)}>
        <span class="category-theme-sample"><span style:color={theme.color} style:background-color={theme.backgroundEnabled ? theme.backgroundColor : "transparent"} style:border-radius={`${theme.backgroundRadius / 3}px`}>KATEGORI</span></span>
        <span>{theme.name}</span>
      </button>
    {/each}
  </div>
  <p class="text-muted-foreground mt-2 text-xs">Tema mengatur warna dan bentuk. Sesuaikan lagi lewat kontrol di bawah.</p>
</fieldset>

<style>
  fieldset { margin: 0; padding: 0; border: 0; }
  legend { float: none; width: auto; font-size: .8125rem; }
  .category-themes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
  .category-theme { display: grid; justify-items: center; gap: .35rem; min-width: 0; min-height: 44px; padding: .5rem; border: 1px solid var(--border); border-radius: calc(var(--radius) * 1.4); color: var(--foreground); background: var(--card); font-size: .75rem; font-weight: 600; cursor: pointer; }
  .category-theme:hover { border-color: var(--primary); }
  .category-theme[aria-pressed=true] { border-color: var(--foreground); outline: 1px solid var(--foreground); }
  .category-theme:focus-visible { outline: 2px solid var(--primary); outline-offset: 3px; }
  .category-theme-sample { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 36px; background: #E8E5DF; border-radius: .25rem; }
  .category-theme-sample > span { padding: .3rem .45rem; font-size: 10px; font-weight: 700; }
</style>
