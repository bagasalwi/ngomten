<script lang="ts">
  import EditorialPreview from '$lib/components/EditorialPreview.svelte';
  import ScaledPreview from '$lib/components/ScaledPreview.svelte';
  import Icon from '$lib/components/Icon.svelte';
  import { imageDesignForTemplate, getBuiltInTemplateDefaults, easyImageTemplate } from '@mokusocial/template-engine';
  export let data;
  $: templates = data.templates || [];
  let filter = 'all';
  $: visible = templates.filter(t => filter === 'all' || t.type === filter);
</script>

<div class="template-page">
  <header>
    <div><h1>Template</h1><p>Pilih komposisi untuk cerita Anda. Sesuaikan teks, gambar, dan gaya di editor konten.</p></div>
    <label>Format<select aria-label="Filter format template" bind:value={filter}><option value="all">Semua format</option><option value="carousel">Gambar & carousel</option><option value="video">Video & reels</option></select></label>
  </header>
  <div class="template-catalog">
    {#each visible as template}
      {@const design = imageDesignForTemplate(template.id)}
      {@const defaults = { ...getBuiltInTemplateDefaults(template.id), ...template.defaultConfig }}
      <article>
        {#if design}
          <div class="catalog-preview" aria-label={`Contoh ${template.name}`}>
            <ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={{design, headline:'Cerita di balik layar', category:'KNOW YOUR CULTURE', summary:'Ruang untuk perspektif, detail, dan cerita pilihan Anda.', facts:'Judul: Pilihan Anda\nFormat: Film / anime', style:{...defaults,...defaults.editorialStyle}}} /></ScaledPreview>
          </div>
        {:else}
          <div class="video-placeholder"><Icon name="film" size={36}/><span>Template video</span><span>{defaults.width || 1080} × {defaults.height || 1920}</span></div>
        {/if}
        <div class="catalog-copy"><h2>{template.name}</h2><p>{template.type === 'carousel' ? 'Gambar & carousel' : 'Video & reels'} · {defaults.width || 1080} × {defaults.height || 1350}</p><a href={design && easyImageTemplate(template.id) ? `/content/new?mode=template&template=${template.id}` : "/content/new"}>Buat konten <Icon name="plus" size={14}/></a></div>
      </article>
    {/each}
  </div>
  {#if !visible.length}<p>Belum ada template untuk format ini.</p>{/if}
</div>

<style>
  .template-page { display:grid;gap:1.5rem;min-width:0; }
  header { display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:1rem; }h1 { font-size:1.75rem;font-weight:800;letter-spacing:-.03em; }header p { margin-top:.5rem;color:var(--dashboard-muted);font-size:.85rem;max-width:65ch; }label{display:grid;gap:.4rem;font-size:.75rem}select{min-height:2.75rem;border:1px solid var(--dashboard-line);border-radius:.5rem;padding:.5rem;background:var(--dashboard-surface);color:var(--dashboard-ink)}
  .template-catalog { display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr));gap:1.5rem; }article { min-width:0;border:1px solid var(--dashboard-line);border-radius:.75rem;overflow:hidden;background:var(--dashboard-surface); }
  .catalog-preview,.video-placeholder { padding:1rem;background:var(--dashboard-surface-alt); }.catalog-preview{pointer-events:none}.video-placeholder{height:332px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1rem;color:var(--dashboard-muted)}
  .catalog-copy{padding:1rem;display:grid;gap:.5rem}h2{font-size:.95rem;font-weight:700} .catalog-copy p{font-size:.75rem;color:var(--dashboard-muted)}a{display:inline-flex;gap:.5rem;align-items:center;min-height:2.75rem;color:var(--dashboard-accent);font-size:.8rem;font-weight:650}a:focus-visible{outline:2px solid var(--dashboard-accent);outline-offset:2px}
</style>
