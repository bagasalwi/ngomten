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

<svelte:head><title>Template · Mokusocial</title></svelte:head>

<div class="page-header mb-3">
  <div class="row align-items-end g-3">
    <div class="col">
      <h1 class="page-title">Template</h1>
      <p class="text-secondary mb-0">Pilih komposisi untuk cerita Anda. Sesuaikan teks, gambar, dan gaya di editor konten.</p>
    </div>
    <div class="col-12 col-sm-auto">
      <a class="btn btn-outline-secondary w-100" href="/templates/brand-kits"><Icon name="palette" size={16} class="me-1" />Brand kit</a>
    </div>
    <div class="col-12 col-sm-auto">
      <label class="form-label" for="template-filter">Format</label>
      <select id="template-filter" class="form-select" aria-label="Filter format template" bind:value={filter}>
        <option value="all">Semua format</option>
        <option value="carousel">Gambar & carousel</option>
        <option value="video">Video & reels</option>
      </select>
    </div>
  </div>
</div>

<div class="row row-cards g-3">
  {#each visible as template (template.id)}
    {@const design = imageDesignForTemplate(template.id)}
    {@const defaults = { ...getBuiltInTemplateDefaults(template.id), ...template.defaultConfig }}
    <div class="col-sm-6 col-lg-4 col-xl-3">
      <article class="card h-100">
        {#if design}
          <div class="card-body bg-surface-secondary catalog-preview" aria-label={`Contoh ${template.name}`}>
            <ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={{design, headline:'Cerita di balik layar', category:'KNOW YOUR CULTURE', summary:'Ruang untuk perspektif, detail, dan cerita pilihan Anda.', facts:'Judul: Pilihan Anda\nFormat: Film / anime', style:{...defaults,...defaults.editorialStyle}}} /></ScaledPreview>
          </div>
        {:else}
          <div class="card-body bg-surface-secondary video-placeholder text-secondary">
            <Icon name="film" size={36} />
            <span>Template video</span>
            <span class="small">{defaults.width || 1080} × {defaults.height || 1920}</span>
          </div>
        {/if}
        <div class="card-body">
          <h2 class="card-title mb-1">{template.name}</h2>
          <p class="text-secondary small mb-0">{template.type === 'carousel' ? 'Gambar & carousel' : 'Video & reels'} · {defaults.width || 1080} × {defaults.height || 1350}</p>
        </div>
        <div class="card-footer">
          <a class="btn btn-outline-primary w-100" href={design && easyImageTemplate(template.id) ? `/content/new?mode=template&template=${template.id}` : "/content/new"}>Buat konten <Icon name="plus" size={14} class="ms-1" /></a>
        </div>
      </article>
    </div>
  {/each}
</div>
{#if !visible.length}
  <div class="card"><div class="empty"><p class="empty-title">Belum ada template untuk format ini.</p></div></div>
{/if}

<style>
  .catalog-preview { pointer-events: none; }
  .video-placeholder { height: 332px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .75rem; }
</style>
