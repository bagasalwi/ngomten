<script lang="ts">
  import { onMount } from "svelte";
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import Icon from "$lib/components/Icon.svelte";
  import QuickActions from "$lib/components/QuickActions.svelte";

  export let data;

  const stageTabs = [
    { key: "all", label: "Semua" },
    { key: "draft", label: "Draft" },
    { key: "generated", label: "Siap render" },
    { key: "rendered", label: "Rendered" },
  ] as const;
  const stageLabel: Record<string, string> = { draft: "Draft", generated: "Generated", rendered: "Rendered" };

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

<div class="content-page">
  <header class="content-head">
    <div>
      <h1>Konten</h1>
      <p>{data.counts.all} konten · {data.counts.draft} draft · {data.counts.generated} siap render · {data.counts.rendered} rendered</p>
    </div>
    <a href="/content/new" class="ui-button ui-button--primary" aria-keyshortcuts="N"><Icon name="plus" size={16} />Buat konten</a>
  </header>

  <QuickActions variant="compact" label="Buat cepat" />

  <section class="content-toolbar" aria-label="Cari dan saring konten">
    <label class="content-search">
      <span class="sr-only">Cari konten</span>
      <Icon name="search" size={17} />
      <input id="content-search" bind:this={searchInput} type="search" bind:value={searchTerm} on:input={onSearchInput} placeholder="Cari judul atau konteks" aria-keyshortcuts="/" autocomplete="off" />
      {#if searchTerm}
        <button type="button" class="content-search__clear" on:click={() => { searchTerm = ""; onSearchInput(); searchInput?.focus(); }} aria-label="Hapus pencarian"><Icon name="close" size={16} /></button>
      {:else}
        <kbd class="ui-kbd content-search__kbd" aria-hidden="true">/</kbd>
      {/if}
    </label>
    <nav class="stage-tabs" aria-label="Saring tahap">
      {#each stageTabs as tab}
        <a href={listUrl(tab.key, data.q || "")} data-sveltekit-noscroll data-sveltekit-keepfocus aria-current={data.stage === tab.key ? "page" : undefined} class="stage-tab">
          {tab.label}<span>{data.counts[tab.key]}</span>
        </a>
      {/each}
    </nav>
  </section>

  {#if notice}
    <div class="content-notice" data-tone={notice.tone} role={notice.tone === "error" ? "alert" : "status"}>
      <span><Icon name={notice.tone === "error" ? "alert-triangle" : "check-circle"} size={16} />{notice.text}</span>
      <button type="button" on:click={() => (notice = null)} aria-label="Tutup pesan"><Icon name="close" size={16} /></button>
    </div>
  {/if}

  <section class="ui-panel" aria-labelledby="results-title">
    <div class="ui-panel__head results-head">
      <h2 id="results-title">
        {#if data.q}Hasil untuk "{data.q}"{:else if data.stage !== "all"}{stageTabs.find((tab) => tab.key === data.stage)?.label}{:else}Semua konten{/if}
        <span class="results-count">{data.total}</span>
      </h2>
      {#if selectedIds.size > 0}
        <div class="bulk-actions">
          <span>{selectedIds.size} dipilih</span>
          <button type="button" class="ui-button ui-button--danger" on:click={deleteSelected} disabled={isDeletingSelection}>
            <Icon name="trash" size={15} />{isDeletingSelection ? "Menghapus…" : "Hapus"}
          </button>
        </div>
      {:else if isFiltered}
        <button type="button" class="ui-link reset-link" on:click={clearFilters}>Tampilkan semua</button>
      {/if}
    </div>

    {#if contentItems.length === 0}
      <div class="ui-empty">
        {#if isFiltered}
          <h3>{data.q ? "Tidak ada yang cocok" : "Tahap ini kosong"}</h3>
          <p>{data.q ? "Coba kata lain atau pilih tahap berbeda." : "Belum ada konten di tahap ini. Pilih tahap lain untuk melihatnya."}</p>
          <button type="button" class="ui-button ui-button--quiet" on:click={clearFilters}>Tampilkan semua konten</button>
        {:else}
          <h3>Belum ada konten</h3>
          <p>Tempel link, unggah media, atau tulis naskah. Caption dan template disiapkan setelahnya.</p>
          <a href="/content/new" class="ui-button ui-button--primary"><Icon name="plus" size={16} />Buat konten pertama</a>
        {/if}
      </div>
    {:else}
      <div class="select-bar">
        <label><input type="checkbox" checked={allLoadedSelected} on:change={toggleAllLoaded} />Pilih semua yang tampil</label>
      </div>
      <ul class="content-list">
        {#each contentItems as content (content.id)}
          <li class="content-item" class:is-selected={selectedIds.has(content.id)}>
            <label class="content-item__select"><input type="checkbox" checked={selectedIds.has(content.id)} on:change={() => toggleSelected(content.id)} aria-label={`Pilih ${content.title}`} /></label>
            <a href="/content/{content.id}" class="content-item__main">
              <strong>{content.title}</strong>
              {#if content.context}<span class="content-item__context">{content.context}</span>{/if}
              <small>
                <span class="content-item__source">{content.sourceType}</span>
                · {content.outputCount ? `${content.renderedCount}/${content.outputCount} output rendered` : "Belum ada output"}
                · <time datetime={new Date(content.updatedAt || content.createdAt).toISOString()}>{formatDate(content.updatedAt || content.createdAt)}</time>
              </small>
            </a>
            <span class="ui-status" data-stage={content.stage}>{stageLabel[content.stage] || content.stage}</span>
            <button type="button" class="content-item__delete" on:click={() => deleteOne(content.id, content.title)} disabled={deletingId === content.id} aria-label={`Hapus ${content.title}`} title="Hapus konten">
              <Icon name={deletingId === content.id ? "refresh" : "trash"} size={16} class={deletingId === content.id ? "is-spinning" : ""} />
            </button>
          </li>
        {/each}
      </ul>
      {#if hasMore}
        <div bind:this={loadMoreSentinel} class="load-more" aria-live="polite">
          <button type="button" class="ui-button ui-button--quiet" on:click={loadMore} disabled={isLoadingMore}>{isLoadingMore ? "Memuat…" : "Muat lagi"}</button>
        </div>
      {/if}
    {/if}
  </section>
</div>

<style>
  .content-page { display: grid; gap: 1.25rem; min-width: 0; color: var(--dashboard-ink); }
  /* Grid items default to min-width:auto; let scrolling rows shrink instead of widening the page. */
  .content-page > * { min-width: 0; }
  .content-page h1, .content-page h2, .content-page p { margin: 0; }

  .content-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem 2rem; flex-wrap: wrap; }
  .content-head h1 { font-size: 2rem; font-weight: 800; letter-spacing: -.03em; line-height: 1.1; }
  .content-head p { margin-top: .375rem; color: var(--dashboard-ink-soft); font-size: .9375rem; font-variant-numeric: tabular-nums; }

  .content-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
  .content-search { display: flex; flex: 1 1 18rem; min-width: 0; min-height: 2.75rem; align-items: center; gap: .5rem; padding: 0 .375rem 0 .75rem; border: 1px solid var(--dashboard-line-strong); border-radius: .625rem; background: var(--dashboard-surface); color: var(--dashboard-muted); }
  .content-search:focus-within { border-color: var(--dashboard-ink); outline: 2px solid var(--dashboard-focus); outline-offset: 1px; }
  .content-search input { flex: 1; min-width: 0; min-height: 2.5rem; border: 0; background: transparent; color: var(--dashboard-ink); font: inherit; font-size: .9375rem; outline: none; }
  .content-search input::placeholder { color: var(--dashboard-muted); }
  .content-search input::-webkit-search-cancel-button { display: none; }
  .content-search__clear { display: grid; width: 2.25rem; height: 2.25rem; place-items: center; border: 0; border-radius: .5rem; background: transparent; color: var(--dashboard-muted); cursor: pointer; }
  .content-search__clear:hover { background: var(--dashboard-surface-alt); color: var(--dashboard-ink); }
  .content-search__kbd { margin-right: .25rem; }

  .stage-tabs { display: flex; gap: .25rem; padding: .25rem; border: 1px solid var(--dashboard-line); border-radius: .75rem; background: var(--dashboard-surface); overflow-x: auto; }
  .stage-tab { display: inline-flex; min-height: 2.25rem; align-items: center; gap: .5rem; padding: .375rem .75rem; border-radius: .5rem; color: var(--dashboard-ink-soft); font-size: .8125rem; font-weight: 700; text-decoration: none; white-space: nowrap; }
  .stage-tab span { color: var(--dashboard-muted); font-size: .75rem; font-variant-numeric: tabular-nums; }
  .stage-tab:hover { background: var(--dashboard-surface-alt); color: var(--dashboard-ink); }
  .stage-tab[aria-current="page"] { background: var(--dashboard-ink); color: var(--dashboard-surface); }
  .stage-tab[aria-current="page"] span { color: color-mix(in srgb, var(--dashboard-surface) 75%, transparent); }
  .stage-tab:focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: 1px; }

  .content-notice { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .5rem .5rem .5rem 1rem; border: 1px solid color-mix(in srgb, var(--dashboard-status-rendered) 45%, transparent); border-radius: .75rem; background: var(--dashboard-surface); color: var(--dashboard-status-rendered); font-size: .875rem; font-weight: 650; }
  .content-notice[data-tone="error"] { border-color: var(--dashboard-accent); color: var(--dashboard-accent); }
  .content-notice > span { display: inline-flex; align-items: center; gap: .5rem; }
  .content-notice button { display: grid; width: 2.25rem; height: 2.25rem; place-items: center; border: 0; border-radius: .5rem; background: transparent; color: inherit; cursor: pointer; }

  .results-head h2 { display: inline-flex; align-items: baseline; gap: .5rem; min-width: 0; overflow-wrap: anywhere; }
  .results-count { color: var(--dashboard-muted); font-size: .875rem; font-weight: 600; font-variant-numeric: tabular-nums; }
  .reset-link { border: 0; background: none; cursor: pointer; }
  .bulk-actions { display: flex; align-items: center; gap: .75rem; color: var(--dashboard-ink-soft); font-size: .8125rem; font-weight: 650; }

  .select-bar { padding: .5rem 1.25rem; border-bottom: 1px solid var(--dashboard-line); }
  .select-bar label { display: inline-flex; min-height: 2.25rem; align-items: center; gap: .625rem; color: var(--dashboard-muted); font-size: .8125rem; cursor: pointer; }
  input[type="checkbox"] { width: 1.05rem; height: 1.05rem; accent-color: var(--dashboard-accent); cursor: pointer; }

  .content-list { margin: 0; padding: 0; list-style: none; }
  .content-item { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: .75rem; padding: .25rem .5rem .25rem 1.25rem; }
  .content-item + .content-item { border-top: 1px solid var(--dashboard-line); }
  .content-item:hover, .content-item.is-selected { background: var(--dashboard-surface-alt); }
  .content-item__select { display: grid; min-width: 1.75rem; min-height: 2.75rem; place-items: center start; }
  .content-item__main { display: grid; min-width: 0; gap: .25rem; padding: .75rem 0; color: var(--dashboard-ink); text-decoration: none; }
  .content-item__main:focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: 2px; border-radius: .25rem; }
  .content-item__main strong { font-size: .9375rem; font-weight: 700; line-height: 1.3; }
  .content-item__main:hover strong { color: var(--dashboard-accent); }
  .content-item__context { display: -webkit-box; overflow: hidden; color: var(--dashboard-ink-soft); font-size: .8125rem; line-height: 1.45; -webkit-line-clamp: 1; line-clamp: 1; -webkit-box-orient: vertical; max-width: 70ch; }
  .content-item__main small { color: var(--dashboard-muted); font-size: .75rem; }
  .content-item__source { text-transform: capitalize; }
  .content-item__delete { display: grid; width: 2.75rem; height: 2.75rem; place-items: center; border: 0; border-radius: .5rem; background: transparent; color: var(--dashboard-muted); cursor: pointer; }
  .content-item__delete:hover { background: var(--dashboard-accent-soft); color: var(--dashboard-accent); }
  .content-item__delete:focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: -2px; }
  .content-item__delete:disabled { cursor: wait; opacity: .6; }
  .content-item__delete :global(.is-spinning) { animation: spin 900ms linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .load-more { display: flex; justify-content: center; padding: 1rem; border-top: 1px solid var(--dashboard-line); }

  @media (max-width: 640px) {
    .content-head h1 { font-size: 1.625rem; }
    .content-head .ui-button { width: 100%; }
    .content-search__kbd { display: none; }
    .stage-tabs { width: 100%; }
    .stage-tab { flex: 1 0 auto; justify-content: center; }
    .content-item { grid-template-columns: auto minmax(0, 1fr) auto; padding-left: 1rem; }
    .content-item .ui-status { grid-column: 2; grid-row: 2; justify-self: start; margin: -.5rem 0 .75rem; }
    .content-item__delete { grid-column: 3; grid-row: 1 / span 2; }
  }
  @media (hover: none) { .content-search__kbd { display: none; } }
  @media (prefers-reduced-motion: reduce) { .content-item__delete :global(.is-spinning) { animation: none; } }
</style>
