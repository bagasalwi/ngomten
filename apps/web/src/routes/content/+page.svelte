<script lang="ts">
  import { onMount } from "svelte";
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import Icon from "$lib/components/Icon.svelte";
  import { workflowStageLabel } from "$lib/workflow";
  import ContentThumb from "$lib/components/ContentThumb.svelte";

  export let data;

  const stageTabs = [
    { key: "all", label: "Semua" },
    { key: "draft", label: "Draft" },
    { key: "generated", label: "Siap render" },
    { key: "rendered", label: "Dirender" },
  ] as const;
  const stageLabel: Record<string, string> = workflowStageLabel;
  const stageColor: Record<string, string> = { draft: "secondary", generated: "blue", rendered: "green" };

  let searchTerm = data.q || "";
  let searchInput: HTMLInputElement;
  let contentItems: any[] = [];
  let hasMore = false;
  let nextOffset = 0;
  let selectedIds = new Set<string>();
  let deletingId: string | null = null;
  let isDeletingSelection = false;
  let isLoadingMore = false;
  let loadMoreSentinel: HTMLDivElement;
  let notice: { tone: "success" | "error"; text: string } | null = null;
  let noticeTimer: ReturnType<typeof setTimeout>;

  // Every navigation (stage, search, after delete) replaces the loaded page.
  $: syncFromData(data);
  function syncFromData(next: typeof data) {
    contentItems = [...next.contents];
    hasMore = Boolean(next.hasMore);
    nextOffset = Number(next.nextOffset || next.contents.length);
    selectedIds = new Set([...selectedIds].filter((id) => next.contents.some((content: any) => content.id === id)));
  }

  $: isFiltered = data.stage !== "all" || Boolean(data.q);

  function listUrl(stage: string, q: string) {
    const params = new URLSearchParams();
    if (stage !== "all") params.set("stage", stage);
    if (q.trim()) params.set("q", q.trim());
    const query = params.toString();
    return `/content${query ? `?${query}` : ""}`;
  }

  let searchTimer: ReturnType<typeof setTimeout>;
  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (searchTerm.trim() === (data.q || "")) return;
      void goto(listUrl(data.stage, searchTerm), { keepFocus: true, noScroll: true, replaceState: true });
    }, 300);
  }

  function clearFilters() {
    searchTerm = "";
    void goto("/content", { noScroll: true });
  }

  function showNotice(tone: "success" | "error", text: string) {
    clearTimeout(noticeTimer);
    notice = { tone, text };
    if (tone === "success") noticeTimer = setTimeout(() => (notice = null), 4000);
  }

  function formatDate(value: string | Date) {
    return new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  }

  async function deleteOne(id: string, title: string) {
    if (!confirm(`Hapus konten "${title}" beserta seluruh output dan file medianya?`)) return;
    deletingId = id;
    try {
      const res = await fetch(`/api/content/${id}`, { method: "DELETE" });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) throw new Error(result.error || "Gagal menghapus konten.");
      showNotice("success", `Konten "${title}" dihapus.`);
      await invalidateAll();
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Gagal menghapus konten.");
    } finally {
      deletingId = null;
    }
  }

  function toggleSelected(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    selectedIds = next;
  }

  $: allLoadedSelected = contentItems.length > 0 && contentItems.every((content) => selectedIds.has(content.id));
  function toggleAllLoaded() {
    selectedIds = allLoadedSelected ? new Set() : new Set(contentItems.map((content) => content.id));
  }

  async function deleteSelected() {
    const ids = [...selectedIds];
    if (!ids.length || !confirm(`Hapus ${ids.length} konten terpilih beserta seluruh output dan file medianya?`)) return;
    isDeletingSelection = true;
    const results = await Promise.allSettled(ids.map(async (id) => {
      const res = await fetch(`/api/content/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(id);
    }));
    const failed = results.filter((result) => result.status === "rejected").length;
    selectedIds = new Set();
    isDeletingSelection = false;
    if (failed) showNotice("error", `${ids.length - failed} konten dihapus, ${failed} gagal. Coba hapus lagi yang tersisa.`);
    else showNotice("success", `${ids.length} konten dihapus.`);
    await invalidateAll();
  }

  async function loadMore() {
    if (!hasMore || isLoadingMore) return;
    isLoadingMore = true;
    try {
      const params = new URLSearchParams({ offset: String(nextOffset), limit: "24" });
      if (data.stage !== "all") params.set("stage", data.stage);
      if (data.q) params.set("q", data.q);
      const res = await fetch(`/api/content?${params}`);
      if (!res.ok) throw new Error("Gagal memuat konten berikutnya.");
      const payload = await res.json();
      const known = new Set(contentItems.map((content) => content.id));
      contentItems = [...contentItems, ...payload.contents.filter((content: any) => !known.has(content.id))];
      nextOffset = payload.nextOffset;
      hasMore = payload.hasMore;
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Gagal memuat konten berikutnya.");
    } finally {
      isLoadingMore = false;
    }
  }

  onMount(() => {
    if ($page.url.searchParams.get("focus") === "search") searchInput?.focus();
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) void loadMore(); },
      { rootMargin: "320px 0px" },
    );
    const watch = () => { observer.disconnect(); if (loadMoreSentinel) observer.observe(loadMoreSentinel); };
    watch();
    const unsubscribe = page.subscribe(() => queueMicrotask(watch));
    return () => { observer.disconnect(); unsubscribe(); clearTimeout(searchTimer); clearTimeout(noticeTimer); };
  });
</script>

<svelte:head>
  <title>Konten · Mokusocial</title>
</svelte:head>

<div class="page-header mb-4">
  <div class="row align-items-center g-3">
    <div class="col">
      <h1 class="page-title">Konten</h1>
      <p class="text-muted-foreground mb-0 tabular-nums">{data.counts.all} konten · {data.counts.draft} draft · {data.counts.generated} siap render · {data.counts.rendered} dirender</p>
    </div>
    <!-- Phones already have "+" in the top bar and "Buat" in the bottom nav. -->
    <div class="col-sm-auto d-none d-sm-block">
      <a href="/content/new" class="btn btn-primary w-full" aria-keyshortcuts="N"><Icon name="plus" size={16} class="me-1" />Buat konten</a>
    </div>
  </div>
</div>

<section class="row g-2 align-items-center mb-4" aria-label="Cari dan saring konten">
  <div class="col-12 col-md">
    <label class="visually-hidden" for="content-search">Cari konten</label>
    <div class="input-icon">
      <span class="input-icon-addon"><Icon name="search" size={18} /></span>
      <input id="content-search" bind:this={searchInput} type="search" bind:value={searchTerm} on:input={onSearchInput} placeholder="Cari judul atau konteks" aria-keyshortcuts="/" autocomplete="off" class="form-control" />
      {#if searchTerm}
        <button type="button" class="input-icon-addon btn btn-icon btn-ghost-secondary content-search__clear" on:click={() => { searchTerm = ""; onSearchInput(); searchInput?.focus(); }} aria-label="Hapus pencarian"><Icon name="close" size={16} /></button>
      {:else}
        <span class="input-icon-addon d-none d-md-flex" aria-hidden="true"><kbd>/</kbd></span>
      {/if}
    </div>
  </div>
  <nav class="col-12 col-md-auto" aria-label="Saring tahap">
    <ul class="nav nav-pills nav-fill stage-tabs">
      {#each stageTabs as tab}
        <li class="nav-item">
          <a href={listUrl(tab.key, data.q || "")} data-sveltekit-noscroll data-sveltekit-keepfocus aria-current={data.stage === tab.key ? "page" : undefined} class="nav-link" class:active={data.stage === tab.key}>
            {tab.label}<span class="badge bg-secondary-lt ms-2 tabular-nums">{data.counts[tab.key]}</span>
          </a>
        </li>
      {/each}
    </ul>
  </nav>
</section>

{#if notice}
  <div class="alert alert-dismissible {notice.tone === 'error' ? 'alert-danger' : 'alert-success'}" role={notice.tone === "error" ? "alert" : "status"}>
    <div class="d-flex align-items-center gap-2"><Icon name={notice.tone === "error" ? "alert-triangle" : "check-circle"} size={18} />{notice.text}</div>
    <button type="button" class="btn-close" on:click={() => (notice = null)} aria-label="Tutup pesan"></button>
  </div>
{/if}

<section class="card" aria-labelledby="results-title">
  <div class="card-header">
    <h2 id="results-title" class="card-title d-flex align-items-baseline gap-2">
      {#if data.q}Hasil untuk "{data.q}"{:else if data.stage !== "all"}{stageTabs.find((tab) => tab.key === data.stage)?.label}{:else}Semua konten{/if}
      <span class="text-muted-foreground fw-normal tabular-nums">{data.total}</span>
    </h2>
    <div class="card-actions">
      {#if selectedIds.size > 0}
        <span class="text-muted-foreground me-2">{selectedIds.size} dipilih</span>
        <button type="button" class="btn btn-outline-danger btn-sm" on:click={deleteSelected} disabled={isDeletingSelection}>
          <Icon name="trash" size={15} class="me-1" />{isDeletingSelection ? "Menghapus…" : "Hapus"}
        </button>
      {:else if isFiltered}
        <button type="button" class="btn btn-ghost-secondary btn-sm" on:click={clearFilters}>Tampilkan semua</button>
      {/if}
    </div>
  </div>

  {#if contentItems.length === 0}
    <div class="empty">
      <div class="empty-icon"><Icon name="content" size={28} /></div>
      {#if isFiltered}
        <p class="empty-title">{data.q ? "Tidak ada yang cocok" : "Tahap ini kosong"}</p>
        <p class="empty-subtitle text-muted-foreground">{data.q ? "Coba kata lain atau pilih tahap berbeda." : "Belum ada konten di tahap ini. Pilih tahap lain untuk melihatnya."}</p>
        <div class="empty-action"><button type="button" class="btn btn-outline-secondary" on:click={clearFilters}>Tampilkan semua konten</button></div>
      {:else}
        <p class="empty-title">Belum ada konten</p>
        <p class="empty-subtitle text-muted-foreground">Tempel link, unggah media, atau tulis naskah. Caption dan template disiapkan setelahnya.</p>
        <div class="empty-action"><a href="/content/new" class="btn btn-primary"><Icon name="plus" size={16} class="me-1" />Buat konten pertama</a></div>
      {/if}
    </div>
  {:else}
    <div class="card-body py-2 border-bottom">
      <label class="form-check mb-0"><input type="checkbox" class="form-check-input" checked={allLoadedSelected} on:change={toggleAllLoaded} /><span class="form-check-label text-muted-foreground">Pilih semua yang tampil</span></label>
    </div>
    <ul class="list-group list-group-flush">
      {#each contentItems as content (content.id)}
        <li class="list-group-item content-item" class:active-row={selectedIds.has(content.id)}>
          <input type="checkbox" class="form-check-input flex-shrink-0 m-0" checked={selectedIds.has(content.id)} on:change={() => toggleSelected(content.id)} aria-label={`Pilih ${content.title}`} />
          <a href="/content/{content.id}" class="content-item__main text-reset text-decoration-none">
            <ContentThumb assetId={content.thumbAssetId} sourceType={content.sourceType || ""} />
            <span class="content-item__text">
            <strong class="d-block">{content.title}</strong>
            {#if content.context}<span class="d-block text-muted-foreground small text-truncate">{content.context}</span>{/if}
            <small class="text-muted-foreground">
              <span class="text-capitalize">{content.sourceType}</span>
              {#if content.createdBy?.startsWith("srcmon:")}· <span title="Dibuat otomatis dari Sumber otomatis">Otomatis</span>{/if}
              · {content.outputCount ? `${content.renderedCount}/${content.outputCount} output dirender` : "Belum ada output"}
              · <time datetime={new Date(content.updatedAt || content.createdAt).toISOString()}>{formatDate(content.updatedAt || content.createdAt)}</time>
            </small>
            </span>
          </a>
          <span class="status status-{stageColor[content.stage] || 'secondary'}">{stageLabel[content.stage] || content.stage}</span>
          <button type="button" class="btn btn-icon btn-ghost-secondary content-item__delete" on:click={() => deleteOne(content.id, content.title)} disabled={deletingId === content.id} aria-label={`Hapus ${content.title}`} title="Hapus konten">
            <Icon name={deletingId === content.id ? "refresh" : "trash"} size={16} class={deletingId === content.id ? "is-spinning" : ""} />
          </button>
        </li>
      {/each}
    </ul>
    {#if hasMore}
      <div bind:this={loadMoreSentinel} class="card-footer text-center" aria-live="polite">
        <button type="button" class="btn btn-outline-secondary" on:click={loadMore} disabled={isLoadingMore}>{isLoadingMore ? "Memuat…" : "Muat lagi"}</button>
      </div>
    {/if}
  {/if}
</section>

<style>
  .content-search__clear { pointer-events: auto; }
  /* Stage filter: selected state in ink like every other selected control; terracotta stays on "Buat konten". */
  .stage-tabs { flex-wrap: nowrap; gap: .25rem; overflow-x: auto; scrollbar-width: none; }
  .stage-tabs .nav-link { min-height: 2.25rem; padding: .375rem .75rem; color: var(--tblr-secondary-color); font-weight: 600; white-space: nowrap; }
  .stage-tabs .nav-link:hover { background: var(--tblr-bg-surface-secondary); color: var(--tblr-body-color); }
  .stage-tabs .nav-link.active { background: var(--tblr-body-color); color: var(--tblr-bg-surface); }
  .stage-tabs .nav-link.active .badge { background: color-mix(in srgb, var(--tblr-bg-surface) 18%, transparent) !important; color: inherit !important; }

  .content-item { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: .75rem; padding-block: .625rem; }
  .content-item.active-row { background: var(--tblr-bg-surface-secondary); }
  .content-item__main { display: flex; min-width: 0; align-items: center; gap: .75rem; }
  .content-item__text { display: grid; min-width: 0; gap: .125rem; }
  .content-item__main:hover strong { color: var(--tblr-primary); }
  .content-item__main .small { max-width: 70ch; }
  /* Delete is a quiet secondary action; it only turns red when pointed at. */
  .content-item__delete { color: var(--tblr-secondary-color); }
  .content-item__delete:hover, .content-item__delete:focus-visible { background: var(--tblr-danger-lt); color: var(--tblr-danger); }
  @media (max-width: 575.98px) {
    .content-item { grid-template-columns: auto minmax(0, 1fr) auto; row-gap: .375rem; }
    .content-item .status { grid-column: 2; justify-self: start; }
    .content-item__delete { grid-column: 3; grid-row: 1 / span 2; }
  }
</style>
