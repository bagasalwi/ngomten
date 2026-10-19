<script lang="ts">
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import HexColorControl from './HexColorControl.svelte';
  import { createEventDispatcher } from 'svelte';
  import { LOGO_CHOICE_LABELS } from '@mokusocial/template-engine';
  export let value: Record<string, any> = {};
  /** Single image template: photo height and photo-to-panel gradient. */
  export let singleImage = false;
  const dispatch = createEventDispatcher<{change: Record<string, any>}>();
  function set(key: string, next: unknown) { dispatch('change', { ...value, [key]: next }); }
  const palettes = [
    { name:'Classic', background:'#FFFFFF', ink:'#151515', accent:'#F1FF32', muted:'#475569' },
    { name:'Cinema', background:'#13151B', ink:'#FAF4E3', accent:'#F1FF32', muted:'#D5D0C3' },
    { name:'Kertas', background:'#F2EDE3', ink:'#22211F', accent:'#DED3BD', muted:'#57534E' },
    { name:'Biru', background:'#EAF0F5', ink:'#142D46', accent:'#BBD4E8', muted:'#3E5A70' },
  ];
</script>

<section class="ins-section design-controls" aria-label="Referensi media dan gaya">
  <div class="ins-heading"><h3>Referensi warna</h3></div>
  <div class="palettes" data-task="warna">
    {#each palettes as palette}
      <button type="button" class="palette" aria-label={`Palet ${palette.name}`} on:click={() => dispatch('change', {...value, backgroundColor:palette.background, headline:{...value.headline,color:palette.ink}, summary:{...value.summary,color:palette.muted}, source:{...value.source,color:palette.muted}, byline:{...value.byline,color:palette.muted}, category:{...value.category,color:palette.ink,backgroundColor:palette.accent}})}>
        <span class="palette__swatch" style:background={palette.background} style:color={palette.ink}><strong>Aa</strong><i style:background={palette.accent}></i></span>{palette.name}
      </button>
    {/each}
  </div>
  <div data-task="warna"><HexColorControl label="Warna kanvas" value={value.backgroundColor || '#FFFFFF'} on:change={e => set('backgroundColor',e.detail)} /></div>
  <label class="ins-label" data-task="media" data-task-adv>Framing gambar<select class="{ui.select}" aria-label="Framing gambar" value={value.mediaFit || 'cover'} on:change={e => set('mediaFit',e.currentTarget.value)}><option value="cover">Isi bingkai (crop)</option><option value="contain">Tampilkan seluruh gambar</option></select></label>
  {#if singleImage}
    <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Tinggi foto</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.photoHeight ?? 58}%</span></span><input type="range" class="{ui.range}" aria-label="Tinggi foto" min="35" max="75" step="1" value={value.photoHeight ?? 58} on:input={e => set('photoHeight',Number(e.currentTarget.value))} /></label>
    <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Gradasi foto ke panel</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.gradientStrength ?? 60}%</span></span><input type="range" class="{ui.range}" aria-label="Gradasi foto ke panel" min="0" max="100" step="5" value={value.gradientStrength ?? 60} on:input={e => set('gradientStrength',Number(e.currentTarget.value))} /></label>
    <label class="ins-label" data-task="sumber" data-task-adv><span class="ins-label-row"><span>Jarak judul ke sumber</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.sourceGap ?? 16} px</span></span><input type="range" class="{ui.range}" aria-label="Jarak judul ke sumber" min="0" max="120" step="2" value={value.sourceGap ?? 16} on:input={e => set('sourceGap',Number(e.currentTarget.value))} /></label>
    <label class="ins-label" data-task="sumber" data-task-adv><span class="ins-label-row"><span>Jarak sumber ke byline</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.bylineGap ?? 56} px</span></span><input type="range" class="{ui.range}" aria-label="Jarak sumber ke byline" min="0" max="240" step="4" value={value.bylineGap ?? 56} on:input={e => set('bylineGap',Number(e.currentTarget.value))} /></label>
    <div class="grid grid-cols-12 gap-x-2 gap-y-2" data-task="logo">
      <div class="col-span-6"><label class="ins-label">Logo<select class="{ui.select}" aria-label="Pilihan logo" value={value.logoVariant || 'mokultur'} on:change={e => set('logoVariant',e.currentTarget.value)}><option value="mokultur">{LOGO_CHOICE_LABELS.mokultur}</option><option value="ngobrolin">{LOGO_CHOICE_LABELS.ngobrolin}</option><option value="dual">{LOGO_CHOICE_LABELS.dual}</option></select></label></div>
      <div class="col-span-6"><label class="ins-label">Letak logo<select class="{ui.select}" aria-label="Letak logo" value={value.logoPlacement || 'inline'} on:change={e => set('logoPlacement',e.currentTarget.value)}><option value="inline">Di samping kategori</option><option value="top">Di atas foto</option></select></label></div>
    </div>
  {/if}
  <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Sudut gambar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.mediaRadius ?? 24} px</span></span><input type="range" class="{ui.range}" aria-label="Sudut gambar" min="0" max="100" value={value.mediaRadius ?? 24} on:input={e => set('mediaRadius',Number(e.currentTarget.value))} /></label>
  <p class="text-muted-foreground text-xs" data-task="warna">Palet mengubah warna halaman ini. Isi dan gambar tetap tersimpan.</p>
</section>

<style>
  .palettes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .5rem; }
  .palette { display: grid; gap: .4rem; padding: 0; border: 0; background: transparent; color: var(--foreground); font-size: .6875rem; font-weight: 600; text-align: center; cursor: pointer; }
  .palette:focus-visible { outline: 2px solid var(--primary); outline-offset: 3px; border-radius: .4rem; }
  .palette__swatch { display: grid; align-content: center; gap: .3rem; height: 3.5rem; padding: .5rem; border: 1px solid var(--border); border-radius: .4rem; }
  .palette__swatch strong { font-size: 1.2rem; }
  .palette__swatch i { height: .35rem; width: 60%; margin: auto; }
</style>
