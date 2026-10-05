<script lang="ts">
  import { onMount } from "svelte";
  import Icon from "$lib/components/Icon.svelte";

  export let data;

  let searchTerm = "";
  let selectedFilter = "all";
  let deletingId: string | null = null;
  let isDeletingSelection = false;
  let isLoadingMore = false;
  let hasMore = Boolean(data.hasMore);
  let nextOffset = Number(data.nextOffset || data.contents.length);
  let contentItems = [...data.contents];
  let selectedIds = new Set<string>();
  let loadMoreSentinel: HTMLDivElement;
  let alertMessage = "";

  const filterTabs = [
    { key: "all", label: "All" },
    { key: "draft", label: "Draft" },
    { key: "generated", label: "Generated" },
    { key: "rendered", label: "Rendered" },
  ];

  $: filteredContents = contentItems.filter((content) => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    const matchesSearch = !normalizedSearch
      || content.title.toLowerCase().includes(normalizedSearch)
      || (content.context && content.context.toLowerCase().includes(normalizedSearch));
    const matchesFilter = selectedFilter === "all" || content.stage === selectedFilter;
    return matchesSearch && matchesFilter;
  });

  $: stageCounts = {
    draft: contentItems.filter((content) => content.stage === "draft").length,
    generated: contentItems.filter((content) => content.stage === "generated").length,
    rendered: contentItems.filter((content) => content.stage === "rendered").length,
  };

  function getStageLabel(stage: string) {
    return stage === "rendered" ? "Rendered" : stage === "generated" ? "Generated" : "Draft";
  }

  function getStageIcon(stage: string) {
    return stage === "rendered" ? "flag" : stage === "generated" ? "check-circle" : "edit";
  }

  function formatDate(value: string | Date) {
    return new Date(value).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  }

  async function handleDeleteSingle(id: string, title: string, e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();

    if (!confirm(`Hapus konten "${title}" beserta seluruh output dan file medianya?`)) {
      return;
    }

    deletingId = id;
    try {
      const res = await fetch(`/api/content/${id}`, { method: "DELETE" });
      const result = await res.json();
      if (res.ok && result.success) {
        contentItems = contentItems.filter((content) => content.id !== id);
        selectedIds = new Set([...selectedIds].filter((selectedId) => selectedId !== id));
        alertMessage = `Konten "${title}" berhasil dihapus.`;
        setTimeout(() => (alertMessage = ""), 4000);
      } else {
        alert(result.error || "Gagal menghapus konten.");
      }
    } catch (err: any) {
      alert("Terjadi kesalahan: " + (err.message || "Gagal menghapus konten"));
    } finally {
      deletingId = null;
    }
  }

  function toggleSelected(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selectedIds = next;
  }

  function toggleVisibleSelection() {
    const visibleIds = filteredContents.map((content) => content.id);
    const everyVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
    const next = new Set(selectedIds);
    for (const id of visibleIds) {
      if (everyVisibleSelected) next.delete(id);
      else next.add(id);
    }
    selectedIds = next;
  }

  async function handleBulkDelete() {
    const ids = [...selectedIds];
    if (!ids.length) return;
    if (!confirm(`Hapus ${ids.length} konten terpilih beserta seluruh output dan file medianya?`)) return;

    isDeletingSelection = true;
    const deletedIds: string[] = [];
    try {
      for (const id of ids) {
        const res = await fetch(`/api/content/${id}`, { method: "DELETE" });
        if (res.ok) deletedIds.push(id);
      }
      if (deletedIds.length) {
        const deleted = new Set(deletedIds);
        contentItems = contentItems.filter((content) => !deleted.has(content.id));
        selectedIds = new Set([...selectedIds].filter((id) => !deleted.has(id)));
        alertMessage = `${deletedIds.length} konten berhasil dihapus.`;
        setTimeout(() => (alertMessage = ""), 4000);
      }
      if (deletedIds.length !== ids.length) alert("Sebagian konten gagal dihapus. Silakan coba lagi.");
    } catch (err: any) {
      alert(`Terjadi kesalahan: ${err.message || "Gagal menghapus konten"}`);
    } finally {
      isDeletingSelection = false;
    }
  }

  async function loadMore() {
    if (!hasMore || isLoadingMore) return;
    isLoadingMore = true;
    try {
      const res = await fetch(`/api/content?offset=${nextOffset}&limit=24`);
      if (!res.ok) throw new Error("Gagal memuat content berikutnya.");
      const payload = await res.json();
      const knownIds = new Set(contentItems.map((content) => content.id));
      contentItems = [...contentItems, ...payload.contents.filter((content) => !knownIds.has(content.id))];
      nextOffset = payload.nextOffset;
      hasMore = payload.hasMore;
    } catch (err: any) {
      alertMessage = err.message || "Gagal memuat content berikutnya.";
    } finally {
      isLoadingMore = false;
    }
  }

  onMount(() => {
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) void loadMore(); },
      { rootMargin: "320px 0px" },
    );
    if (loadMoreSentinel) observer.observe(loadMoreSentinel);
    return () => observer.disconnect();
  });
</script>

<svelte:head>
  <title>Content · Mokusocial</title>
</svelte:head>

<div class="content-page">
  <section class="content-hero" aria-labelledby="content-title">
    <div class="content-hero__copy">
      <h1 id="content-title">Content</h1>
      <p>Create, refine, render, and download your work from one editorial line.</p>
    </div>
    <a href="/content/new" class="content-button content-button--primary"><Icon name="plus" size={16} /> Create content</a>
  </section>

  <div class="content-summary" aria-label="Content summary">
    <span><strong>{data.total ?? contentItems.length}</strong> pieces in the line</span>
    <span class="content-summary__divider" aria-hidden="true"></span>
    <span>{stageCounts.draft} draft, {stageCounts.generated} generated, {stageCounts.rendered} rendered</span>
  </div>

  {#if alertMessage}
    <div class="content-alert" role="status" aria-live="polite">
      <span class="content-alert__message"><Icon name="check-circle" size={16} /> {alertMessage}</span>
      <button type="button" on:click={() => (alertMessage = "")} aria-label="Dismiss notification">&times;</button>
    </div>
  {/if}

  <section class="content-toolbar" aria-label="Find content">
    <label class="content-search">
      <span class="visually-hidden">Search content</span>
      <Icon name="search" size={17} />
      <input type="search" bind:value={searchTerm} placeholder="Search title or context" />
      {#if searchTerm}<button type="button" class="content-search__clear" on:click={() => (searchTerm = "")} aria-label="Clear search">&times;</button>{/if}
    </label>
    <div class="content-filters" role="group" aria-label="Filter by stage">
      {#each filterTabs as tab}
        <button
          type="button"
          aria-pressed={selectedFilter === tab.key}
          class:content-filter--active={selectedFilter === tab.key}
          class="content-filter"
          on:click={() => (selectedFilter = tab.key)}
        >
          {tab.label}
          <span>{tab.key === "all" ? data.total ?? contentItems.length : stageCounts[tab.key]}</span>
        </button>
      {/each}
    </div>
  </section>

  <div class="content-layout">
    <section class="content-results" aria-labelledby="results-title">
      <div class="content-results__heading">
        <div>
          <h2 id="results-title">Work in progress</h2>
          <p>{filteredContents.length} loaded {filteredContents.length === 1 ? "piece" : "pieces"}</p>
        </div>
        {#if selectedIds.size > 0}
          <div class="content-bulk-actions" aria-label="Bulk content actions">
            <span>{selectedIds.size} selected</span>
            <button type="button" on:click={handleBulkDelete} disabled={isDeletingSelection} class="content-bulk-delete">
              <Icon name={isDeletingSelection ? "refresh" : "trash"} size={15} class={isDeletingSelection ? "content-delete__loading" : ""} />
              {isDeletingSelection ? "Deleting…" : "Delete selected"}
            </button>
          </div>
        {:else if searchTerm || selectedFilter !== "all"}
          <button type="button" class="content-reset" on:click={() => { searchTerm = ""; selectedFilter = "all"; }}>Reset view</button>
        {/if}
      </div>

      {#if filteredContents.length === 0}
        <div class="content-empty">
          <span class="content-empty__mark"><Icon name="content" size={22} /></span>
          <h3>{searchTerm || selectedFilter !== "all" ? "No matching content" : "Start your first piece"}</h3>
          <p>{searchTerm || selectedFilter !== "all" ? "Try a different search or stage." : "Add a source, then generate and render from one workspace."}</p>
          {#if !searchTerm && selectedFilter === "all"}
            <a href="/content/new" class="content-button content-button--primary">Create content</a>
          {:else}
            <button type="button" class="content-button content-button--quiet" on:click={() => { searchTerm = ""; selectedFilter = "all"; }}>Show all content</button>
          {/if}
        </div>
      {:else}
        <div class="content-selection-bar">
          <label><input type="checkbox" checked={filteredContents.length > 0 && filteredContents.every((content) => selectedIds.has(content.id))} on:change={toggleVisibleSelection} /> Select loaded view</label>
          <span>{hasMore ? "Scroll to load more" : "All content loaded"}</span>
        </div>
        <div class="content-list">
          {#each filteredContents as content (content.id)}
            <article class="content-item">
              <label class="content-select"><input type="checkbox" checked={selectedIds.has(content.id)} on:change={() => toggleSelected(content.id)} aria-label={`Select ${content.title}`} /></label>
              <span class="content-item__marker" aria-hidden="true"><Icon name={getStageIcon(content.stage)} size={17} /></span>
              <div class="content-item__main">
                <div class="content-item__meta">
                  <span class="content-source">{content.sourceType}</span>
                  <span class="content-status content-status--{content.stage}"><Icon name={getStageIcon(content.stage)} size={12} /> {getStageLabel(content.stage)}</span>
                </div>
                <a href="/content/{content.id}" class="content-item__title">{content.title}</a>
                {#if content.context}<p class="content-item__context">{content.context}</p>{/if}
                <div class="content-item__footer">
                  <span>{content.outputCount ? `${content.renderedCount} of ${content.outputCount} rendered` : "Caption workflow"}</span>
                  <time datetime={new Date(content.updatedAt || content.createdAt).toISOString()}>{formatDate(content.updatedAt || content.createdAt)}</time>
                </div>
              </div>
              <div class="content-item__actions">
                <a href="/content/{content.id}" class="content-open">Open studio <span aria-hidden="true">↗</span></a>
                <button
                  type="button"
                  class="content-delete"
                  on:click={(e) => handleDeleteSingle(content.id, content.title, e)}
                  disabled={deletingId === content.id}
                  aria-busy={deletingId === content.id}
                  title="Delete content"
                  aria-label={`Delete ${content.title}`}
                >
                  <Icon name={deletingId === content.id ? "refresh" : "trash"} size={16} class={deletingId === content.id ? "content-delete__loading" : ""} />
                </button>
              </div>
            </article>
          {/each}
        </div>
        {#if hasMore}
          <div bind:this={loadMoreSentinel} class="content-load-more" aria-live="polite">
            <span class:content-delete__loading={isLoadingMore}><Icon name={isLoadingMore ? "refresh" : "clock"} size={15} /></span>
            <p>{isLoadingMore ? "Loading more content…" : "Keep scrolling to load more"}</p>
            <button type="button" on:click={loadMore} disabled={isLoadingMore}>{isLoadingMore ? "Loading…" : "Load more"}</button>
          </div>
        {/if}
      {/if}
    </section>

    <aside class="content-aside">
      <section class="workflow-card" aria-labelledby="workflow-title">
        <div class="workflow-card__heading">
          <div>
            <h2 id="workflow-title">Production flow</h2>
            <p>Move each piece forward when it is ready.</p>
          </div>
          <span>5 steps</span>
        </div>
        <ol class="workflow-list">
          <li><b>01</b><span><strong>Add a source</strong><small>X, upload, or text</small></span></li>
          <li><b>02</b><span><strong>Generate a caption</strong><small>Give the story a voice</small></span></li>
          <li><b>03</b><span><strong>Review the output</strong><small>Make the final call</small></span></li>
          <li><b>04</b><span><strong>Render the format</strong><small>Reel or carousel</small></span></li>
          <li><b>05</b><span><strong>Download the files</strong><small>Ready for handoff</small></span></li>
        </ol>
      </section>

      <section class="new-content-card" aria-labelledby="new-content-title">
        <span class="new-content-card__mark"><Icon name="plus" size={18} /></span>
        <h2 id="new-content-title">Start something new</h2>
        <p>Bring in a source and turn it into a publish-ready piece.</p>
        <a href="/content/new" class="content-button content-button--quiet">Create a piece <span aria-hidden="true">↗</span></a>
      </section>
    </aside>
  </div>
</div>

<style>
  .content-page {
    --content-radius: 0.9rem;
    min-width: 0;
    color: var(--dashboard-ink);
  }

  .content-page h1,
  .content-page h2,
  .content-page h3,
  .content-page p {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .content-page h1,
  .content-page h2,
  .content-page h3 {
    font-style: normal;
    letter-spacing: -0.035em;
  }

  .content-page :where(a, button, input):focus-visible {
    outline: 2px solid var(--dashboard-focus);
    outline-offset: 3px;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .content-hero {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 2rem;
    padding: 0.4rem 0 1.35rem;
  }

  .content-hero__copy { max-width: 42rem; }
  .content-hero h1 { font-size: clamp(2rem, 4vw, 3.5rem); font-weight: 800; line-height: 0.98; }
  .content-hero p { margin-top: 0.7rem; color: var(--dashboard-ink-soft); font-size: 0.95rem; line-height: 1.5; }

  .content-button {
    min-height: 2.75rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    border: 1px solid transparent;
    border-radius: 0.55rem;
    padding: 0.65rem 0.9rem;
    font-size: 0.75rem;
    font-weight: 800;
    line-height: 1;
    text-decoration: none;
    white-space: nowrap;
    transition: transform 160ms ease, background-color 160ms ease, border-color 160ms ease, color 160ms ease;
  }

  .content-button:hover { transform: translateY(-1px); }
  .content-button:active { transform: translateY(1px); }
  .content-button--primary { background: var(--dashboard-accent); color: var(--dashboard-accent-ink); }
  .content-button--primary:hover { background: var(--dashboard-accent-ink); color: var(--dashboard-accent); }
  .content-button--quiet { border-color: var(--dashboard-line-strong); background: var(--dashboard-surface); color: var(--dashboard-ink); }
  .content-button--quiet:hover { border-color: var(--dashboard-ink); background: var(--dashboard-surface-alt); }

  .content-summary {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.7rem;
    padding: 0.8rem 0;
    border-top: 1px solid var(--dashboard-line);
    border-bottom: 1px solid var(--dashboard-line);
    color: var(--dashboard-muted);
    font-family: var(--font-mono);
    font-size: 0.62rem;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  .content-summary strong { color: var(--dashboard-ink); font-size: 0.78rem; }
  .content-summary__divider { width: 0.25rem; height: 0.25rem; border-radius: 50%; background: var(--dashboard-accent); }

  .content-alert {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-top: 0.85rem;
    padding: 0.75rem 0.9rem;
    border: 1px solid var(--dashboard-status-rendered);
    border-radius: 0.65rem;
    background: var(--dashboard-surface);
    color: var(--dashboard-status-rendered);
    font-size: 0.75rem;
    font-weight: 800;
  }

  .content-alert__message { display: flex; align-items: center; gap: 0.5rem; min-width: 0; }
  .content-alert button { min-width: 2.25rem; min-height: 2.25rem; border: 0; background: transparent; color: inherit; cursor: pointer; font-size: 1.25rem; line-height: 1; }

  .content-toolbar {
    display: grid;
    grid-template-columns: minmax(14rem, 1fr) auto;
    gap: 0.75rem;
    align-items: center;
    margin-top: 1.05rem;
    padding: 0.75rem;
    border: 1px solid var(--dashboard-line);
    border-radius: var(--content-radius);
    background: var(--dashboard-surface);
  }

  .content-search {
    min-height: 2.75rem;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
    border: 1px solid var(--dashboard-line);
    border-radius: 0.55rem;
    padding: 0 0.75rem;
    color: var(--dashboard-muted);
    background: var(--dashboard-surface-alt);
  }

  .content-search input {
    width: 100%;
    min-width: 0;
    min-height: 2.5rem;
    border: 0;
    outline: 2px solid transparent;
    background: transparent;
    color: var(--dashboard-ink);
    font: inherit;
    font-size: 0.8rem;
  }

  .content-search input::placeholder { color: var(--dashboard-muted); }
  .content-search:focus-within { border-color: var(--dashboard-line-strong); }
  .content-search__clear { min-width: 2.75rem; min-height: 2.75rem; border: 0; background: transparent; color: var(--dashboard-muted); cursor: pointer; font-size: 1.15rem; line-height: 1; }
  .content-search__clear:hover { color: var(--dashboard-ink); }

  .content-filters { display: flex; flex-wrap: wrap; justify-content: end; gap: 0.35rem; }
  .content-filter {
    min-height: 2.75rem;
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    border: 1px solid transparent;
    border-radius: 0.5rem;
    padding: 0.55rem 0.7rem;
    background: transparent;
    color: var(--dashboard-muted);
    cursor: pointer;
    font: inherit;
    font-size: 0.72rem;
    font-weight: 800;
    white-space: nowrap;
  }

  .content-filter span { min-width: 1.15rem; padding: 0.15rem 0.25rem; border-radius: 0.25rem; background: var(--dashboard-surface-alt); color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.58rem; text-align: center; }
  .content-filter:hover { border-color: var(--dashboard-line); color: var(--dashboard-ink); }
  .content-filter--active { border-color: var(--dashboard-accent); background: var(--dashboard-accent); color: var(--dashboard-accent-ink); }
  .content-filter--active span { background: var(--dashboard-accent-ink); color: var(--dashboard-accent); }

  .content-layout { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(17rem, 0.75fr); gap: 0.75rem; margin-top: 0.75rem; }
  .content-results,
  .workflow-card,
  .new-content-card { min-width: 0; border: 1px solid var(--dashboard-line); border-radius: var(--content-radius); background: var(--dashboard-surface); }
  .content-results { padding: clamp(1rem, 2vw, 1.35rem); }

  .content-results__heading { display: flex; align-items: end; justify-content: space-between; gap: 1rem; padding-bottom: 0.95rem; border-bottom: 1px solid var(--dashboard-line); }
  .content-results__heading h2 { font-size: 1.15rem; line-height: 1; }
  .content-results__heading p { margin-top: 0.35rem; color: var(--dashboard-muted); font-size: 0.72rem; }
  .content-bulk-actions { display: flex; align-items: center; flex-wrap: wrap; justify-content: end; gap: 0.55rem; color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.62rem; }
  .content-bulk-delete { min-height: 2.75rem; display: inline-flex; align-items: center; gap: 0.45rem; border: 1px solid var(--dashboard-accent); border-radius: 0.5rem; padding: 0.5rem 0.7rem; background: var(--dashboard-accent); color: var(--dashboard-accent-ink); cursor: pointer; font: inherit; font-size: 0.68rem; font-weight: 800; white-space: nowrap; }
  .content-bulk-delete:disabled { cursor: not-allowed; opacity: 0.6; }
  .content-reset { min-height: 2.75rem; border: 0; background: transparent; color: var(--dashboard-accent); cursor: pointer; font: inherit; font-size: 0.7rem; font-weight: 800; white-space: nowrap; }
  .content-reset:hover { text-decoration: underline; text-underline-offset: 0.2rem; }

  .content-list { display: grid; }
  .content-selection-bar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.85rem 0; border-bottom: 1px solid var(--dashboard-line); color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.62rem; }
  .content-selection-bar label { display: inline-flex; min-height: 2rem; align-items: center; gap: 0.5rem; color: var(--dashboard-ink-soft); cursor: pointer; }
  .content-selection-bar input,
  .content-select input { width: 1rem; height: 1rem; accent-color: var(--dashboard-accent); cursor: pointer; }
  .content-item { display: grid; grid-template-columns: 1rem 2.25rem minmax(0, 1fr) auto; gap: 0.85rem; align-items: start; padding: 1rem 0; border-bottom: 1px solid var(--dashboard-line); }
  .content-item:has(.content-select input:checked) { background: var(--dashboard-surface-alt); box-shadow: 0 0 0 0.45rem var(--dashboard-surface-alt); }
  .content-select { min-height: 2.25rem; display: grid; place-items: center; }
  .content-item:last-child { padding-bottom: 0.25rem; border-bottom: 0; }
  .content-item__marker { display: grid; width: 2.25rem; height: 2.25rem; place-items: center; border-radius: 0.55rem; background: var(--dashboard-accent-soft); color: var(--dashboard-accent); }
  .content-item__main { min-width: 0; }
  .content-item__meta { display: flex; align-items: center; flex-wrap: wrap; gap: 0.45rem; }
  .content-source,
  .content-status { display: inline-flex; min-height: 1.55rem; align-items: center; gap: 0.3rem; border: 1px solid var(--dashboard-line-strong); border-radius: 0.25rem; padding: 0.25rem 0.4rem; font-family: var(--font-mono); font-size: 0.57rem; font-weight: 800; letter-spacing: 0.04em; line-height: 1; text-transform: uppercase; }
  .content-source { color: var(--dashboard-muted); }
  .content-status--draft { color: var(--dashboard-muted); }
  .content-status--generated { border-color: var(--dashboard-status-generated); color: var(--dashboard-status-generated); }
  .content-status--rendered { border-color: var(--dashboard-status-rendered); color: var(--dashboard-status-rendered); }
  .content-item__title { display: block; margin-top: 0.55rem; color: var(--dashboard-ink); font-size: 1rem; font-weight: 800; line-height: 1.25; text-decoration: none; }
  .content-item__title:hover { color: var(--dashboard-accent); }
  .content-item__context { margin-top: 0.35rem !important; color: var(--dashboard-muted); font-size: 0.75rem; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .content-item__footer { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem 0.9rem; margin-top: 0.7rem; color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.59rem; }
  .content-item__footer time { color: var(--dashboard-ink-soft); }
  .content-item__actions { display: flex; align-items: center; gap: 0.35rem; padding-top: 0.05rem; }
  .content-open { min-height: 2.75rem; display: inline-flex; align-items: center; color: var(--dashboard-ink-soft); font-size: 0.68rem; font-weight: 800; text-decoration: none; white-space: nowrap; }
  .content-open:hover { color: var(--dashboard-accent); }
  .content-delete { min-width: 2.75rem; min-height: 2.75rem; display: grid; place-items: center; border: 1px solid transparent; border-radius: 0.5rem; background: transparent; color: var(--dashboard-muted); cursor: pointer; }
  .content-delete:hover { border-color: var(--dashboard-line); background: var(--dashboard-surface-alt); color: var(--dashboard-accent); }
  .content-delete:disabled { cursor: not-allowed; opacity: 0.55; }
  .content-delete__loading { animation: content-spin 900ms linear infinite; }
  @keyframes content-spin { to { transform: rotate(360deg); } }

  .content-load-more { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 0.6rem; padding: 1.1rem 0 0.25rem; color: var(--dashboard-muted); font-size: 0.7rem; }
  .content-load-more > span { display: grid; place-items: center; color: var(--dashboard-accent); }
  .content-load-more p { margin: 0; }
  .content-load-more button { min-height: 2.75rem; border: 1px solid var(--dashboard-line-strong); border-radius: 0.5rem; padding: 0.45rem 0.7rem; background: var(--dashboard-surface); color: var(--dashboard-ink); cursor: pointer; font: inherit; font-size: 0.68rem; font-weight: 800; }
  .content-load-more button:disabled { cursor: wait; opacity: 0.65; }

  .content-empty { display: grid; justify-items: center; gap: 0.55rem; padding: 4rem 1rem 3rem; text-align: center; }
  .content-empty__mark,
  .new-content-card__mark { display: grid; place-items: center; border-radius: 50%; background: var(--dashboard-accent-soft); color: var(--dashboard-accent); }
  .content-empty__mark { width: 3rem; height: 3rem; }
  .content-empty h3 { font-size: 1.05rem; }
  .content-empty p { max-width: 23rem; color: var(--dashboard-muted); font-size: 0.78rem; line-height: 1.45; }
  .content-empty .content-button { margin-top: 0.45rem; }

  .content-aside { display: grid; align-content: start; gap: 0.75rem; }
  .workflow-card,
  .new-content-card { padding: clamp(1rem, 2vw, 1.25rem); }
  .workflow-card__heading { display: flex; justify-content: space-between; gap: 1rem; padding-bottom: 0.85rem; border-bottom: 1px solid var(--dashboard-line); }
  .workflow-card__heading h2,
  .new-content-card h2 { font-size: 1.05rem; line-height: 1.1; }
  .workflow-card__heading p { margin-top: 0.4rem; color: var(--dashboard-muted); font-size: 0.72rem; line-height: 1.4; }
  .workflow-card__heading > span { color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.6rem; white-space: nowrap; }
  .workflow-list { display: grid; gap: 0; margin: 0; padding: 0.75rem 0 0; list-style: none; }
  .workflow-list li { display: grid; grid-template-columns: 2rem minmax(0, 1fr); gap: 0.6rem; padding: 0.55rem 0; border-bottom: 1px solid var(--dashboard-line); }
  .workflow-list li:last-child { border-bottom: 0; padding-bottom: 0; }
  .workflow-list b { color: var(--dashboard-accent); font-family: var(--font-mono); font-size: 0.6rem; }
  .workflow-list span { display: grid; gap: 0.18rem; }
  .workflow-list strong { font-size: 0.75rem; line-height: 1.2; }
  .workflow-list small { color: var(--dashboard-muted); font-size: 0.65rem; line-height: 1.3; }

  .new-content-card { display: grid; justify-items: start; gap: 0.6rem; background: var(--dashboard-focus-surface); color: var(--dashboard-focus-ink); }
  .new-content-card__mark { width: 2.5rem; height: 2.5rem; background: var(--dashboard-on-ink-accent); color: var(--dashboard-focus-surface); }
  .new-content-card p { max-width: 22rem; color: var(--dashboard-on-ink-muted); font-size: 0.76rem; line-height: 1.45; }
  .new-content-card .content-button--quiet { margin-top: 0.2rem; border-color: var(--dashboard-on-ink-muted); background: transparent; color: var(--dashboard-focus-ink); }
  .new-content-card .content-button--quiet:hover { border-color: var(--dashboard-on-ink-accent); color: var(--dashboard-on-ink-accent); }

  @media (max-width: 980px) {
    .content-layout { grid-template-columns: minmax(0, 1fr); }
    .content-aside { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (max-width: 760px) {
    .content-hero { align-items: start; flex-direction: column; gap: 1rem; }
    .content-hero .content-button { width: 100%; }
    .content-toolbar { grid-template-columns: minmax(0, 1fr); }
    .content-filters { justify-content: start; }
  }

  @media (max-width: 560px) {
    .content-hero h1 { font-size: clamp(2rem, 12vw, 3.2rem); }
    .content-summary { align-items: start; flex-direction: column; gap: 0.35rem; }
    .content-summary__divider { display: none; }
    .content-results__heading { align-items: start; flex-direction: column; }
    .content-bulk-actions { justify-content: start; }
    .content-selection-bar { align-items: start; flex-direction: column; gap: 0.4rem; }
    .content-item { grid-template-columns: 1rem 2.25rem minmax(0, 1fr); gap: 0.7rem; }
    .content-item__actions { grid-column: 3; width: 100%; justify-content: space-between; padding-top: 0; }
    .content-open { min-height: 2.75rem; }
    .content-aside { grid-template-columns: minmax(0, 1fr); }
  }

  @media (max-width: 380px) {
    .content-results { padding: 0.85rem; }
    .content-filter { flex: 1 1 calc(50% - 0.35rem); justify-content: center; }
  }

  @media (prefers-reduced-motion: reduce) {
    .content-button,
    .content-delete__loading { animation: none; transition: none; }
  }
</style>
