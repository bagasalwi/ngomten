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

<div class="page-header mb-3">
  <div class="row align-items-center g-3">
    <div class="col">
      <h1 id="assets-title" class="page-title">Asset library</h1>
      <p class="text-secondary mb-0">Source files and completed render outputs kept in one local inventory.</p>
    </div>
    <div class="col-auto">
      <span class="badge bg-secondary-lt fs-5 fw-normal"><Icon name="assets" size={16} class="me-1" /><strong>{totalStorageCount}</strong>&nbsp;files · <strong>{formatBytes(totalStorageBytes)}</strong></span>
    </div>
  </div>
</div>

<div class="row row-cards g-2 mb-3" aria-label="Asset summary">
  {#each [[totalStorageCount, "available"], [formatBytes(totalStorageBytes), "total size"], [renderedCount, "rendered"], [localCount, "source & local"]] as [value, label]}
    <div class="col-6 col-md-3"><div class="card card-sm"><div class="card-body py-2"><div class="h3 mb-0 tabular-nums">{value}</div><div class="text-secondary small">{label}</div></div></div></div>
  {/each}
  {#if totalStorageCount !== assets.length}
    <div class="col-6 col-md-3"><div class="card card-sm border-danger"><div class="card-body py-2"><div class="h3 mb-0 text-danger tabular-nums">{assets.length - totalStorageCount}</div><div class="text-secondary small">missing records</div></div></div></div>
  {/if}
</div>

<section class="card" aria-labelledby="assets-results-title">
  <div class="card-header flex-wrap gap-2">
    <div>
      <h2 id="assets-results-title" class="card-title mb-0">Storage inventory</h2>
      <div class="text-secondary small">{filteredAssets.length} files shown</div>
    </div>
    <div class="card-actions d-flex flex-wrap gap-2 ms-auto" role="group" aria-label="Filter assets">
      {#if data.canDeleteRendered && (renderedFileCount > 0 || renderedAssetCount > 0)}
        <button type="button" class="btn btn-outline-danger btn-sm" on:click={deleteAllRendered} disabled={deletingAllRendered || Boolean(deletingId)}>
          <Icon name={deletingAllRendered ? "refresh" : "trash"} size={15} class={deletingAllRendered ? "is-spinning me-1" : "me-1"} />
          {deletingAllRendered ? "Deleting…" : `Delete all rendered (${renderedFileCount})`}
        </button>
      {/if}
      <div class="btn-group">
        {#each [{ id: "all", label: "All" }, { id: "rendered", label: "Rendered" }, { id: "local", label: "Source & local" }, { id: "missing", label: "Missing" }] as option}
          <button type="button" class="btn btn-outline-secondary btn-sm" class:active={filter === option.id} aria-pressed={filter === option.id} on:click={() => (filter = option.id)}>{option.label}</button>
        {/each}
      </div>
    </div>
  </div>
  {#if filteredAssets.length === 0}
    <div class="empty">
      <div class="empty-icon"><Icon name="assets" size={28} /></div>
      <p class="empty-title">No matching files</p>
      <p class="empty-subtitle text-secondary">Try another storage filter.</p>
    </div>
  {:else}
    <div class="card-body">
      <div class="row row-cards g-2">
        {#each filteredAssets as asset (asset.id)}
          <div class="col-6 col-md-4 col-lg-3 col-xxl-2">
            <article class="card card-sm h-100" class:opacity-50={!asset.isStored}>
              <div class="ratio ratio-4x3 asset-preview bg-surface-secondary">
                <div class="d-flex align-items-center justify-content-center text-secondary">
                  {#if asset.isStored && asset.type === "image"}<img src="/api/storage/{asset.storageKey}" alt={asset.originalFilename || "Asset"} loading="lazy" class="w-100 h-100 object-cover" />
                  {:else if asset.type === "video"}<Icon name="film" size={28} />
                  {:else}<Icon name="assets" size={28} />{/if}
                </div>
                <span class="badge position-absolute top-0 start-0 m-2 w-auto h-auto {asset.isStored ? 'bg-green-lt' : 'bg-red-lt'}">{asset.isStored ? "Stored" : "Missing"}</span>
              </div>
              <div class="card-body d-flex flex-column gap-1 p-2">
                <div class="d-flex justify-content-between text-secondary small text-uppercase"><span class:text-green={asset.role === "render"} class="fw-bold">{asset.role === "render" ? "Rendered" : asset.role}</span><span>{asset.type}</span></div>
                <strong class="text-truncate" title={asset.originalFilename || asset.id}>{asset.originalFilename || asset.id}</strong>
                <span class="text-secondary small">{asset.isStored ? `${formatBytes(asset.sizeBytes)} · ` : ""}{formatDate(asset.createdAt)}</span>
                <div class="btn-list flex-nowrap mt-auto pt-1">
                  {#if asset.isStored}<a class="btn btn-sm btn-outline-secondary flex-fill" href="/api/storage/{asset.storageKey}?download=1&amp;filename={encodeURIComponent(asset.originalFilename || asset.id)}" download={asset.originalFilename || asset.id} aria-label={`Download ${asset.originalFilename || asset.id}`}><Icon name="download" size={15} class="me-1" />Download</a>{/if}
                  <button type="button" class="btn btn-sm btn-outline-danger flex-fill" on:click={() => deleteAsset(asset)} disabled={deletingAllRendered || deletingId === asset.id} aria-label={`Delete ${asset.originalFilename || asset.id}`}><Icon name={deletingId === asset.id ? "refresh" : "trash"} size={15} class={deletingId === asset.id ? "is-spinning me-1" : "me-1"} />Delete</button>
                </div>
              </div>
            </article>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</section>

<style>
  .asset-preview { overflow: hidden; border-radius: var(--tblr-card-border-radius, .5rem) var(--tblr-card-border-radius, .5rem) 0 0; border-bottom: 1px solid var(--tblr-border-color); }
  .object-cover { object-fit: cover; }
</style>
