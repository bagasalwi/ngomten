<script lang="ts">
  import HexColorControl from './HexColorControl.svelte';
  import { createEventDispatcher } from 'svelte';
  export let value: Record<string, any> = {};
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
      <button type="button" aria-label={`Palet ${palette.name}`} on:click={() => dispatch('change', {...value, backgroundColor:palette.background, headline:{...value.headline,color:palette.ink}, summary:{...value.summary,color:palette.muted}, source:{...value.source,color:palette.muted}, category:{...value.category,color:palette.ink,backgroundColor:palette.accent}})}>
        <span class="swatch" style:background={palette.background} style:color={palette.ink}><strong>Aa</strong><i style:background={palette.accent}></i></span>{palette.name}
      </button>
    {/each}
  </div>
  <HexColorControl label="Warna kanvas" value={value.backgroundColor || '#FFFFFF'} on:change={e => set('backgroundColor',e.detail)} />
  <label>Framing gambar<select aria-label="Framing gambar" value={value.mediaFit || 'cover'} on:change={e => set('mediaFit',e.currentTarget.value)}><option value="cover">Isi bingkai (crop)</option><option value="contain">Tampilkan seluruh gambar</option></select></label>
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
</style>
