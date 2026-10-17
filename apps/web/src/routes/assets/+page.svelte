<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import Icon from "$lib/components/Icon.svelte";
  export let data;
  $: filter = data.filter || "all";
  let deletingId: string | null = null;
  let deletingAllRendered = false;
  $: assets = [...(data.assets || [])];
  $: totalStorageCount = data.totalStorageCount || 0;
  $: totalStorageBytes = data.totalStorageBytes || 0;
  $: renderedCount = data.renderedCount || 0;
  $: renderedAssetCount = data.renderedAssetCount || 0;
  $: localCount = data.localCount || 0;
  $: renderedFileCount = data.renderedFileCount || 0;
  $: renderedFileBytes = data.renderedFileBytes || 0;
  $: filteredAssets = assets;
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
      await invalidateAll();
    } catch (err: any) {
      alert(err.message || "Gagal menghapus asset.");
    } finally {
      deletingId = null;
    }
  }

  async function deleteAllRendered() {
    if (!data.canDeleteRendered || (renderedFileCount === 0 && renderedAssetCount === 0)) return;
    const confirmed = confirm(`Hapus semua ${renderedFileCount} file hasil render (${formatBytes(renderedFileBytes)}) dari storage? Tindakan ini tidak bisa dibatalkan.`);
    if (!confirmed) return;

    deletingAllRendered = true;
    try {
      const response = await fetch("/api/assets/rendered", { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Gagal menghapus file hasil render.");

      await invalidateAll();

      const summary = `${result.deletedFileCount || 0} files deleted (${formatBytes(result.deletedBytes || 0)}).`;
      alert(result.failedCount ? `${summary} ${result.failedCount} files could not be deleted.` : summary);
    } catch (err: any) {
      alert(err.message || "Gagal menghapus file hasil render.");
    } finally {
      deletingAllRendered = false;
    }
  }
</script>

<svelte:head><title>Aset · Mokusocial</title></svelte:head>

<div class="page-header mb-4">
  <div class="row align-items-center g-3">
    <div class="col">
      <h1 id="assets-title" class="page-title">Pustaka aset</h1>
      <p class="text-muted-foreground mb-0">File sumber dan hasil render tersimpan di satu tempat.</p>
    </div>
    <div class="col-auto">
      <span class="badge bg-secondary-lt fs-5 fw-normal"><Icon name="assets" size={16} class="me-1" /><strong>{totalStorageCount}</strong>&nbsp;file · <strong>{formatBytes(totalStorageBytes)}</strong></span>
    </div>
  </div>
</div>

<div class="row row-cards g-2 mb-4" aria-label="Ringkasan aset">
  {#each [[totalStorageCount, "tersedia"], [formatBytes(totalStorageBytes), "total ukuran"], [renderedCount, "hasil render"], [localCount, "sumber & lokal"]] as [value, label]}
    <div class="col-6 col-md-3"><div class="card card-sm"><div class="card-body py-2"><div class="h3 mb-0 tabular-nums">{value}</div><div class="text-muted-foreground small">{label}</div></div></div></div>
  {/each}
  {#if data.missingCount > 0}
    <div class="col-6 col-md-3"><div class="card card-sm border-danger"><div class="card-body py-2"><div class="h3 mb-0 text-danger tabular-nums">{data.missingCount}</div><div class="text-muted-foreground small">data tanpa file</div></div></div></div>
  {/if}
</div>

<section class="card" aria-labelledby="assets-results-title">
  <div class="card-header flex-wrap gap-2">
    <div>
      <h2 id="assets-results-title" class="card-title mb-0">Isi storage</h2>
      <div class="text-muted-foreground small">{filteredAssets.length} dari {data.total} file ditampilkan · Total storage diperbarui tiap menit</div>
    </div>
    <div class="card-actions d-flex flex-wrap gap-2 ms-auto" role="group" aria-label="Saring aset">
      {#if data.canDeleteRendered && (renderedFileCount > 0 || renderedAssetCount > 0)}
        <button type="button" class="btn btn-outline-danger btn-sm" on:click={deleteAllRendered} disabled={deletingAllRendered || Boolean(deletingId)}>
          <Icon name={deletingAllRendered ? "refresh" : "trash"} size={15} class={deletingAllRendered ? "is-spinning me-1" : "me-1"} />
          {deletingAllRendered ? "Menghapus…" : `Hapus semua hasil render (${renderedFileCount})`}
        </button>
      {/if}
      <div class="btn-group">
        {#each [{ id: "all", label: "Semua" }, { id: "rendered", label: "Hasil render" }, { id: "local", label: "Sumber & lokal" }, { id: "missing", label: "Hilang" }] as option}
          <a class="btn btn-outline-secondary btn-sm" class:active={filter === option.id} aria-current={filter === option.id ? "page" : undefined} href={`?filter=${option.id}`}>{option.label}</a>
        {/each}
      </div>
    </div>
  </div>
  {#if filteredAssets.length === 0}
    <div class="empty">
      <div class="empty-icon"><Icon name="assets" size={28} /></div>
      <p class="empty-title">Tidak ada file yang cocok</p>
      <p class="empty-subtitle text-muted-foreground">Coba filter lain.</p>
    </div>
  {:else}
    <div class="card-body">
      <div class="row row-cards g-2">
        {#each filteredAssets as asset (asset.id)}
          <div class="col-6 col-md-4 col-lg-3 col-xxl-2">
            <article class="card card-sm h-full" class:opacity-50={!asset.isStored}>
              <div class="ratio ratio-4x3 asset-preview bg-surface-secondary">
                <div class="d-flex align-items-center justify-content-center text-muted-foreground">
                  {#if asset.isStored && asset.type === "image"}<img src="/api/storage/{asset.storageKey}" alt={asset.originalFilename || "Asset"} loading="lazy" class="w-full h-full object-cover" />
                  {:else if asset.type === "video"}<Icon name="film" size={28} />
                  {:else}<Icon name="assets" size={28} />{/if}
                </div>
                <span class="badge position-absolute top-0 start-0 m-2 w-auto h-auto {asset.isStored ? 'bg-green-lt' : 'bg-red-lt'}">{asset.isStored ? "Tersimpan" : "Hilang"}</span>
              </div>
              <div class="card-body d-flex flex-column gap-1 p-2">
                <div class="d-flex justify-content-between text-muted-foreground small text-uppercase"><span class:text-green={asset.role === "render" || asset.role === "cover"} class="fw-bold">{asset.role === "render" ? "Hasil render" : asset.role === "cover" ? "Cover" : asset.role === "source" ? "Sumber" : asset.role}</span><span>{asset.type}</span></div>
                <strong class="text-truncate" title={asset.originalFilename || asset.id}>{asset.originalFilename || asset.id}</strong>
                <span class="text-muted-foreground small">{asset.isStored ? `${formatBytes(asset.sizeBytes)} · ` : ""}{formatDate(asset.createdAt)}</span>
                <div class="btn-list flex-nowrap mt-auto pt-1">
                  {#if asset.isStored}<a class="btn btn-sm btn-outline-secondary flex-fill" href="/api/storage/{asset.storageKey}?download=1&amp;filename={encodeURIComponent(asset.originalFilename || asset.id)}" download={asset.originalFilename || asset.id} aria-label={`Unduh ${asset.originalFilename || asset.id}`}><Icon name="download" size={15} class="me-1" />Unduh</a>{/if}
                  <button type="button" class="btn btn-sm btn-outline-danger flex-fill" on:click={() => deleteAsset(asset)} disabled={deletingAllRendered || deletingId === asset.id} aria-label={`Hapus ${asset.originalFilename || asset.id}`}><Icon name={deletingId === asset.id ? "refresh" : "trash"} size={15} class={deletingId === asset.id ? "is-spinning me-1" : "me-1"} />Hapus</button>
                </div>
              </div>
            </article>
          </div>
        {/each}
      </div>
    </div>
  {/if}
  {#if data.pages > 1}
    <div class="card-footer d-flex align-items-center justify-content-between">
      <span class="text-muted-foreground small">Halaman {data.page} dari {data.pages}</span>
      <nav class="btn-list" aria-label="Halaman aset">
        {#if data.page > 1}<a class="btn btn-outline-secondary btn-sm" href={`?filter=${filter}&page=${data.page - 1}`}>Sebelumnya</a>{/if}
        {#if data.page < data.pages}<a class="btn btn-outline-secondary btn-sm" href={`?filter=${filter}&page=${data.page + 1}`}>Berikutnya</a>{/if}
      </nav>
    </div>
  {/if}
</section>

<style>
  .asset-preview { overflow: hidden; border-radius: var(--tblr-card-border-radius, .5rem) var(--tblr-card-border-radius, .5rem) 0 0; border-bottom: 1px solid var(--tblr-border-color); }
  .object-cover { object-fit: cover; }
</style>
