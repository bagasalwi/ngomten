<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  export let data;
  let filter = "all";
  let deletingId: string | null = null;
  let deletingAllRendered = false;
  let assets = [...(data.assets || [])];
  let totalStorageCount = data.totalStorageCount || 0;
  let totalStorageBytes = data.totalStorageBytes || 0;
  let renderedCount = data.renderedCount || 0;
  let renderedAssetCount = data.renderedAssetCount || 0;
  let localCount = data.localCount || 0;
  let renderedFileCount = data.renderedFileCount || 0;
  let renderedFileBytes = data.renderedFileBytes || 0;
  $: filteredAssets = assets.filter((asset) => filter === "rendered" ? asset.role === "render" : filter === "local" ? asset.role !== "render" : filter === "missing" ? !asset.isStored : true);
  const formatDate = (value: string | Date) => new Date(value).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let value = bytes / 1024;
    let index = 0;
    while (value >= 1024 && index < units.length - 1) { value /= 1024; index += 1; }
    return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
  };

  async function deleteAsset(asset: any) {
    if (!confirm(`Hapus file "${asset.originalFilename || asset.id}" dari storage?`)) return;
    deletingId = asset.id;
    try {
      const response = await fetch(`/api/assets/${asset.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json()).error || "Gagal menghapus asset.");
      assets = assets.filter((item) => item.id !== asset.id);
      if (asset.isStored) {
        totalStorageCount -= 1;
        totalStorageBytes -= asset.sizeBytes || 0;
        if (asset.role === "render") renderedCount -= 1;
        else localCount -= 1;
      }
    } catch (err: any) {
      alert(err.message || "Gagal menghapus asset.");
    } finally {
      deletingId = null;
    }
  }

  async function deleteAllRendered() {
    if (!data.canDeleteRendered || (renderedFileCount === 0 && renderedAssetCount === 0)) return;
    const confirmed = confirm(`Delete all ${renderedFileCount} rendered files (${formatBytes(renderedFileBytes)}) from local storage? This cannot be undone.`);
    if (!confirmed) return;

    deletingAllRendered = true;
    try {
      const response = await fetch("/api/assets/rendered", { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Failed to delete rendered files.");

      const deletedIds = new Set<string>(result.deletedAssetIds || []);
      const removedAssets = assets.filter((asset) => deletedIds.has(asset.id));
      assets = assets.filter((asset) => !deletedIds.has(asset.id));
      const removedStoredAssets = removedAssets.filter((asset) => asset.isStored);
      totalStorageCount = Math.max(0, totalStorageCount - removedStoredAssets.length);
      totalStorageBytes = Math.max(0, totalStorageBytes - removedStoredAssets.reduce((total, asset) => total + (asset.sizeBytes || 0), 0));
      renderedCount = Math.max(0, renderedCount - removedStoredAssets.filter((asset) => asset.role === "render").length);
      renderedAssetCount = Math.max(0, renderedAssetCount - removedAssets.filter((asset) => asset.role === "render").length);
      renderedFileCount = Math.max(0, renderedFileCount - (result.deletedFileCount || 0));
      renderedFileBytes = Math.max(0, renderedFileBytes - (result.deletedBytes || 0));

      const summary = `${result.deletedFileCount || 0} files deleted (${formatBytes(result.deletedBytes || 0)}).`;
      alert(result.failedCount ? `${summary} ${result.failedCount} files could not be deleted.` : summary);
    } catch (err: any) {
      alert(err.message || "Failed to delete rendered files.");
    } finally {
      deletingAllRendered = false;
    }
  }
</script>

<svelte:head><title>Assets · Mokusocial</title></svelte:head>

<div class="assets-page">
  <section class="assets-hero" aria-labelledby="assets-title">
    <div><h1 id="assets-title">Asset library</h1><p>Source files and completed render outputs kept in one local inventory.</p></div>
    <div class="assets-total"><Icon name="assets" size={18} /><span><strong>{totalStorageCount}</strong> files · <strong>{formatBytes(totalStorageBytes)}</strong></span></div>
  </section>

  <section class="assets-summary" aria-label="Asset summary">
    <span><strong>{totalStorageCount}</strong> available</span><span><strong>{formatBytes(totalStorageBytes)}</strong> total size</span><span><strong>{renderedCount}</strong> rendered</span><span><strong>{localCount}</strong> source &amp; local</span>
    {#if totalStorageCount !== assets.length}<span><strong>{assets.length - totalStorageCount}</strong> missing records</span>{/if}
  </section>

  <section class="assets-panel" aria-labelledby="assets-results-title">
      <div class="assets-panel__heading">
      <div><h2 id="assets-results-title">Storage inventory</h2><p>{filteredAssets.length} files shown</p></div>
      <div class="assets-filters" role="group" aria-label="Filter assets">
        {#if data.canDeleteRendered && (renderedFileCount > 0 || renderedAssetCount > 0)}
          <button type="button" class="assets-delete-all" on:click={deleteAllRendered} disabled={deletingAllRendered || Boolean(deletingId)}>
            <Icon name={deletingAllRendered ? "refresh" : "trash"} size={15} class={deletingAllRendered ? "asset-card__deleting" : ""} />
            {deletingAllRendered ? "Deleting…" : `Delete all rendered (${renderedFileCount})`}
          </button>
        {/if}
        {#each [{ id: "all", label: "All" }, { id: "rendered", label: "Rendered" }, { id: "local", label: "Source & local" }, { id: "missing", label: "Missing" }] as option}
          <button type="button" class:assets-filter--active={filter === option.id} class="assets-filter" aria-pressed={filter === option.id} on:click={() => (filter = option.id)}>{option.label}</button>
        {/each}
      </div>
    </div>
    {#if filteredAssets.length === 0}
      <div class="assets-empty"><Icon name="assets" size={22} /><h3>No matching files</h3><p>Try another storage filter.</p></div>
    {:else}
      <div class="assets-grid">
        {#each filteredAssets as asset (asset.id)}
          <article class:asset-card--missing={!asset.isStored} class="asset-card">
            <div class="asset-card__preview">
              {#if asset.isStored && asset.type === "image"}<img src="/api/storage/{asset.storageKey}" alt={asset.originalFilename || "Asset"} loading="lazy" />
              {:else if asset.type === "video"}<Icon name="film" size={28} />
              {:else}<Icon name="assets" size={28} />{/if}
              <span class:asset-card__state--missing={!asset.isStored} class="asset-card__state">{asset.isStored ? "Stored" : "Missing"}</span>
            </div>
            <div class="asset-card__body">
              <div class="asset-card__meta"><span class:asset-card__role--render={asset.role === "render"} class="asset-card__role">{asset.role === "render" ? "Rendered" : asset.role}</span><span>{asset.type}</span></div>
              <strong title={asset.originalFilename || asset.id}>{asset.originalFilename || asset.id}</strong><span class="asset-card__date">{asset.isStored ? `${formatBytes(asset.sizeBytes)} · ` : ""}{formatDate(asset.createdAt)}</span>
              <div class="asset-card__actions">
                {#if asset.isStored}<a href="/api/storage/{asset.storageKey}?download=1&amp;filename={encodeURIComponent(asset.originalFilename || asset.id)}" download={asset.originalFilename || asset.id} aria-label={`Download ${asset.originalFilename || asset.id}`}><Icon name="download" size={15} /> Download</a>{/if}
                <button type="button" on:click={() => deleteAsset(asset)} disabled={deletingAllRendered || deletingId === asset.id} aria-label={`Delete ${asset.originalFilename || asset.id}`}><Icon name={deletingId === asset.id ? "refresh" : "trash"} size={15} class={deletingId === asset.id ? "asset-card__deleting" : ""} /> Delete</button>
              </div>
            </div>
          </article>
        {/each}
      </div>
    {/if}
  </section>
</div>

<style>
  .assets-page { min-width: 0; color: var(--dashboard-ink); }
  .assets-page h1, .assets-page h2, .assets-page h3, .assets-page p { margin: 0; overflow-wrap: anywhere; }
  .assets-page :where(button):focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: 3px; }
  .assets-hero { display: flex; align-items: end; justify-content: space-between; gap: 1.5rem; padding: .35rem 0 1.25rem; }
  .assets-hero h1 { font-size: clamp(2rem, 4vw, 3.5rem); font-weight: 800; letter-spacing: -.04em; line-height: .98; }
  .assets-hero p { max-width: 42rem; margin-top: .7rem; color: var(--dashboard-ink-soft); font-size: .92rem; line-height: 1.5; }
  .assets-total { min-height: 2.75rem; display: inline-flex; align-items: center; gap: .5rem; border: 1px solid var(--dashboard-line); border-radius: .55rem; padding: .6rem .8rem; background: var(--dashboard-surface); color: var(--dashboard-ink-soft); font-family: var(--font-mono); font-size: .67rem; white-space: nowrap; }
  .assets-total svg { color: var(--dashboard-accent); }.assets-total strong, .assets-summary strong { color: var(--dashboard-ink); }
  .assets-summary { display: flex; flex-wrap: wrap; gap: .5rem 1.25rem; padding: .8rem 0; border-top: 1px solid var(--dashboard-line); border-bottom: 1px solid var(--dashboard-line); color: var(--dashboard-muted); font-family: var(--font-mono); font-size: .62rem; text-transform: uppercase; }
  .assets-panel { margin-top: .8rem; border: 1px solid var(--dashboard-line); border-radius: .9rem; padding: clamp(1rem,2vw,1.35rem); background: var(--dashboard-surface); }
  .assets-panel__heading { display: flex; align-items: end; justify-content: space-between; gap: 1rem; padding-bottom: .9rem; border-bottom: 1px solid var(--dashboard-line); }.assets-panel__heading h2 { font-size: 1.12rem; letter-spacing: -.025em; }.assets-panel__heading p { margin-top: .35rem; color: var(--dashboard-muted); font-size: .72rem; }
  .assets-filters { display: flex; flex-wrap: wrap; justify-content: end; gap: .35rem; }.assets-filter { min-height: 2.5rem; border: 1px solid transparent; border-radius: .5rem; padding: .45rem .65rem; background: transparent; color: var(--dashboard-muted); cursor: pointer; font: inherit; font-size: .68rem; font-weight: 800; white-space: nowrap; }.assets-filter:hover { border-color: var(--dashboard-line); color: var(--dashboard-ink); }.assets-filter--active { border-color: var(--dashboard-accent); background: var(--dashboard-accent); color: var(--dashboard-accent-ink); }
  .assets-delete-all { min-height: 2.5rem; display: inline-flex; align-items: center; justify-content: center; gap: .3rem; border: 1px solid var(--dashboard-accent); border-radius: .5rem; padding: .45rem .65rem; background: var(--dashboard-accent-soft); color: var(--dashboard-accent); cursor: pointer; font: inherit; font-size: .68rem; font-weight: 800; white-space: nowrap; }.assets-delete-all:disabled { cursor: wait; opacity: .6; }
  .assets-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(10.5rem,1fr)); gap: .75rem; padding-top: 1rem; }.asset-card { min-width: 0; overflow: hidden; border: 1px solid var(--dashboard-line); border-radius: .7rem; background: var(--dashboard-surface-alt); }.asset-card--missing { opacity: .7; }
  .asset-card__preview { position: relative; display: grid; min-height: 8.5rem; place-items: center; overflow: hidden; border-bottom: 1px solid var(--dashboard-line); background: var(--dashboard-surface); color: var(--dashboard-muted); }.asset-card__preview img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .asset-card__state { position: absolute; top: .5rem; left: .5rem; border: 1px solid var(--dashboard-line); border-radius: .3rem; padding: .22rem .35rem; background: var(--dashboard-surface); color: var(--dashboard-status-rendered); font-family: var(--font-mono); font-size: .52rem; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; }.asset-card__state--missing { color: var(--dashboard-accent); }
  .asset-card__body { display: grid; gap: .45rem; padding: .7rem; }.asset-card__meta { display: flex; align-items: center; justify-content: space-between; gap: .35rem; color: var(--dashboard-muted); font-family: var(--font-mono); font-size: .54rem; text-transform: uppercase; }.asset-card__role { color: var(--dashboard-ink-soft); font-weight: 800; }.asset-card__role--render { color: var(--dashboard-status-rendered); }.asset-card__body strong { overflow: hidden; color: var(--dashboard-ink); font-size: .72rem; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }.asset-card__date { color: var(--dashboard-muted); font-family: var(--font-mono); font-size: .56rem; }
  .asset-card__actions { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: .35rem; padding-top: .15rem; }.asset-card__actions a, .asset-card__actions button { min-height: 2.4rem; display: inline-flex; align-items: center; justify-content: center; gap: .3rem; border: 1px solid var(--dashboard-line-strong); border-radius: .45rem; padding: .4rem; background: var(--dashboard-surface); color: var(--dashboard-ink-soft); cursor: pointer; font: inherit; font-size: .6rem; font-weight: 800; text-decoration: none; white-space: nowrap; }.asset-card__actions a:hover { border-color: var(--dashboard-ink); color: var(--dashboard-ink); }.asset-card__actions button { border-color: transparent; background: var(--dashboard-accent-soft); color: var(--dashboard-accent); }.asset-card__actions button:hover { border-color: var(--dashboard-accent); }.asset-card__actions button:disabled { cursor: wait; opacity: .6; }.asset-card__deleting { animation: asset-spin 900ms linear infinite; }@keyframes asset-spin { to { transform: rotate(360deg); } }
  .assets-empty { display: grid; justify-items: center; gap: .5rem; padding: 4rem 1rem; color: var(--dashboard-muted); text-align: center; }.assets-empty svg { color: var(--dashboard-accent); }.assets-empty h3 { color: var(--dashboard-ink); font-size: 1rem; }.assets-empty p { font-size: .75rem; }
  @media(max-width:640px){.assets-hero,.assets-panel__heading{align-items:start;flex-direction:column}.assets-total{width:100%;justify-content:center}.assets-filters{justify-content:start}.assets-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:360px){.assets-grid{grid-template-columns:minmax(0,1fr)}}
</style>
