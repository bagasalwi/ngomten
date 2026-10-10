<script lang="ts">
  import HexColorControl from './HexColorControl.svelte';
  import { createEventDispatcher } from 'svelte';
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

<section class="design-controls" aria-label="Referensi media dan gaya">
  <h3>Referensi warna</h3>
  <div class="palettes">
    {#each palettes as palette}
      <button type="button" aria-label={`Palet ${palette.name}`} on:click={() => dispatch('change', {...value, backgroundColor:palette.background, headline:{...value.headline,color:palette.ink}, summary:{...value.summary,color:palette.muted}, source:{...value.source,color:palette.muted}, byline:{...value.byline,color:palette.muted}, category:{...value.category,color:palette.ink,backgroundColor:palette.accent}})}>
        <span class="swatch" style:background={palette.background} style:color={palette.ink}><strong>Aa</strong><i style:background={palette.accent}></i></span>{palette.name}
      </button>
    {/each}
  </div>
  <HexColorControl label="Warna kanvas" value={value.backgroundColor || '#FFFFFF'} on:change={e => set('backgroundColor',e.detail)} />
  <label>Framing gambar<select aria-label="Framing gambar" value={value.mediaFit || 'cover'} on:change={e => set('mediaFit',e.currentTarget.value)}><option value="cover">Isi bingkai (crop)</option><option value="contain">Tampilkan seluruh gambar</option></select></label>
  {#if singleImage}
    <label>Tinggi foto <span>{value.photoHeight ?? 58}%</span><input type="range" aria-label="Tinggi foto" min="35" max="75" step="1" value={value.photoHeight ?? 58} on:input={e => set('photoHeight',Number(e.currentTarget.value))} /></label>
    <label>Gradasi foto ke panel <span>{value.gradientStrength ?? 60}%</span><input type="range" aria-label="Gradasi foto ke panel" min="0" max="100" step="5" value={value.gradientStrength ?? 60} on:input={e => set('gradientStrength',Number(e.currentTarget.value))} /></label>
    <label>Jarak judul ke sumber <span>{value.sourceGap ?? 16} px</span><input type="range" aria-label="Jarak judul ke sumber" min="0" max="120" step="2" value={value.sourceGap ?? 16} on:input={e => set('sourceGap',Number(e.currentTarget.value))} /></label>
    <label>Jarak sumber ke byline <span>{value.bylineGap ?? 56} px</span><input type="range" aria-label="Jarak sumber ke byline" min="0" max="240" step="4" value={value.bylineGap ?? 56} on:input={e => set('bylineGap',Number(e.currentTarget.value))} /></label>
    <div class="pair">
      <label>Logo<select aria-label="Pilihan logo" value={value.logoVariant || 'mokultur'} on:change={e => set('logoVariant',e.currentTarget.value)}><option value="mokultur">Mokultur</option><option value="ngobrolin">Ngobrolin Kultur</option><option value="dual">Mokultur + Ngobrolin</option></select></label>
      <label>Letak logo<select aria-label="Letak logo" value={value.logoPlacement || 'inline'} on:change={e => set('logoPlacement',e.currentTarget.value)}><option value="inline">Di samping kategori</option><option value="top">Di atas foto</option></select></label>
    </div>
  {/if}
  <label>Sudut gambar <span>{value.mediaRadius ?? 24} px</span><input type="range" aria-label="Sudut gambar" min="0" max="100" value={value.mediaRadius ?? 24} on:input={e => set('mediaRadius',Number(e.currentTarget.value))} /></label>
  <p>Palet mengubah warna halaman ini. Isi dan gambar tetap tersimpan.</p>
</section>

<style>
  .design-controls { display: grid; gap: 1rem; padding-bottom: 1rem; border-bottom: 1px solid var(--dashboard-line); font-size: .75rem; }
  h3 { font-weight: 700; }.palettes { display:grid; grid-template-columns:repeat(4,minmax(0,1fr));gap:.5rem; }
  button { display:grid;gap:.4rem;text-align:center;font-size:.65rem; }button:focus-visible { outline:2px solid var(--dashboard-accent);outline-offset:3px; }
  .swatch { display:grid;align-content:center;gap:.3rem;height:3.5rem;padding:.5rem;border:1px solid var(--dashboard-line);border-radius:.4rem; }.swatch strong{font-size:1.2rem}.swatch i{height:.35rem;width:60%;margin:auto}
  label { display:grid;gap:.4rem; }input,select { width:100%;min-width:0;min-height:2.75rem;border:1px solid var(--dashboard-line);border-radius:.5rem;background:var(--dashboard-surface);color:var(--dashboard-ink);padding:.4rem; }input[type=range]{padding:0;accent-color:var(--dashboard-accent);border:0}
  p { color:var(--dashboard-muted);line-height:1.5; }
  .pair { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem; }
</style>
