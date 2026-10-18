<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge, { TONE_FROM_COLOR } from "$lib/components/StatusBadge.svelte";
  import ContentThumb from "$lib/components/ContentThumb.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { cn } from "$lib/utils.js";
  import { workflowStageLabel } from "$lib/workflow";

  let { data } = $props();

  const stageTabs = [
    { key: "all", label: "Semua" },
    { key: "draft", label: "Draft" },
    { key: "generated", label: "Siap render" },
    { key: "rendered", label: "Dirender" },
  ] as const;
  const stageLabel: Record<string, string> = workflowStageLabel;
  const stageColor: Record<string, string> = { draft: "secondary", generated: "blue", rendered: "green" };

  let searchTerm = $state(untrack(() => data.q || ""));
  let searchInput = $state<HTMLInputElement | null>(null);
  // Every navigation (stage, search, after delete) replaces the loaded page; "Muat lagi" appends to it.
  let contentItems = $derived<any[]>([...data.contents]);
  let hasMore = $derived(Boolean(data.hasMore));
  let nextOffset = $derived(Number(data.nextOffset || data.contents.length));
  let selectedIds = $state(new Set<string>());
  let deletingId = $state<string | null>(null);
  let isDeletingSelection = $state(false);
  let isLoadingMore = $state(false);
  let loadMoreSentinel = $state<HTMLDivElement | null>(null);

  // A navigation keeps only the selected rows that are still listed.
  $effect.pre(() => {
    const listed = new Set(data.contents.map((content: any) => content.id));
    untrack(() => {
      if ([...selectedIds].some((id) => !listed.has(id))) selectedIds = new Set([...selectedIds].filter((id) => listed.has(id)));
    });
  });

  const isFiltered = $derived(data.stage !== "all" || Boolean(data.q));
  const allLoadedSelected = $derived(contentItems.length > 0 && contentItems.every((content) => selectedIds.has(content.id)));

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

  /** "18 Okt" this year, "18 Okt 2025" before: the year only when it says something. */
  const thisYear = new Date().toLocaleDateString("id-ID", { year: "numeric", timeZone: "Asia/Jakarta" });
  function formatDate(value: string | Date) {
    const date = new Date(value);
    const sameYear = date.toLocaleDateString("id-ID", { year: "numeric", timeZone: "Asia/Jakarta" }) === thisYear;
    return date.toLocaleDateString("id-ID", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone: "Asia/Jakarta" });
  }

  async function deleteOne(id: string, title: string) {
    const confirmed = await confirmAction({
      title: "Hapus konten ini?",
      description: `Hapus konten "${title}" beserta seluruh output dan file medianya?`,
      confirmLabel: "Hapus",
      destructive: true,
    });
    if (!confirmed) return;
    deletingId = id;
    try {
      const res = await fetch(`/api/content/${id}`, { method: "DELETE" });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) throw new Error(result.error || "Gagal menghapus konten.");
      toast.success(`Konten "${title}" dihapus.`);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus konten.");
    } finally {
      deletingId = null;
    }
  }

  function toggleSelected(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    selectedIds = next;
  }

  function toggleAllLoaded() {
    selectedIds = allLoadedSelected ? new Set() : new Set(contentItems.map((content) => content.id));
  }

  async function deleteSelected() {
    const ids = [...selectedIds];
    if (!ids.length) return;
    const confirmed = await confirmAction({
      title: `Hapus ${ids.length} konten?`,
      description: `Hapus ${ids.length} konten terpilih beserta seluruh output dan file medianya?`,
      confirmLabel: "Hapus",
      destructive: true,
    });
    if (!confirmed) return;
    isDeletingSelection = true;
    const results = await Promise.allSettled(ids.map(async (id) => {
      const res = await fetch(`/api/content/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(id);
    }));
    const failed = results.filter((result) => result.status === "rejected").length;
    selectedIds = new Set();
    isDeletingSelection = false;
    if (failed) toast.error(`${ids.length - failed} konten dihapus, ${failed} gagal. Coba hapus lagi yang tersisa.`);
    else toast.success(`${ids.length} konten dihapus.`);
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
      toast.error(err instanceof Error ? err.message : "Gagal memuat konten berikutnya.");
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
    return () => { observer.disconnect(); unsubscribe(); clearTimeout(searchTimer); };
  });
</script>

<svelte:head>
  <title>Konten · Mokusocial</title>
</svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Konten">
    {#snippet description()}
      <span class="tabular-nums">{data.counts.all} konten · {data.counts.draft} draft · {data.counts.generated} siap render · {data.counts.rendered} dirender</span>
    {/snippet}
    {#snippet actions()}
      <!-- Phones already have "+" in the top bar and "Buat" in the bottom nav. -->
      <Button href="/content/new" class="max-sm:hidden" aria-keyshortcuts="N"><Icon name="plus" size={16} />Buat konten</Button>
    {/snippet}
  </PageHeader>

  <section class="flex flex-col gap-2 md:flex-row md:items-center" aria-label="Cari dan saring konten">
    <div class="relative min-w-0 md:flex-1">
      <Label class="sr-only" for="content-search">Cari konten</Label>
      <Icon name="search" size={18} class="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" />
      <Input id="content-search" bind:ref={searchInput} type="search" bind:value={searchTerm} oninput={onSearchInput} placeholder="Cari judul atau konteks" aria-keyshortcuts="/" autocomplete="off" class="bg-background pr-11 pl-10 [&::-webkit-search-cancel-button]:hidden" />
      {#if searchTerm}
        <Button variant="ghost" size="icon-sm" class="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2" onclick={() => { searchTerm = ""; onSearchInput(); searchInput?.focus(); }} aria-label="Hapus pencarian"><Icon name="close" size={16} /></Button>
      {:else}
        <Kbd class="absolute top-1/2 right-3 -translate-y-1/2 max-md:hidden" aria-hidden="true">/</Kbd>
      {/if}
    </div>
    <nav class="bg-muted text-foreground/70 flex h-9 max-w-full items-center overflow-x-auto rounded-lg p-[3px] [scrollbar-width:none] max-md:w-full" aria-label="Saring tahap">
      {#each stageTabs as tab (tab.key)}
        {@const active = data.stage === tab.key}
        <a href={listUrl(tab.key, data.q || "")} data-sveltekit-noscroll data-sveltekit-keepfocus aria-current={active ? "page" : undefined} data-active={active || undefined}
          class="data-active:bg-background data-active:text-foreground focus-visible:ring-ring/50 hover:text-foreground inline-flex h-full shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap no-underline outline-none focus-visible:ring-[3px] data-active:shadow-sm max-md:flex-1">
          {tab.label}<span class="bg-foreground/10 rounded-full px-1.5 text-xs tabular-nums">{data.counts[tab.key]}</span>
        </a>
      {/each}
    </nav>
  </section>

  <Card.Root class="gap-0 py-0" role="region" aria-labelledby="results-title">
    <Card.Header class="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b py-3">
      <h2 id="results-title" class="flex min-w-0 items-baseline gap-2 text-base font-medium">
        <span class="truncate">{#if data.q}Hasil untuk "{data.q}"{:else if data.stage !== "all"}{stageTabs.find((tab) => tab.key === data.stage)?.label}{:else}Semua konten{/if}</span>
        <span class="text-muted-foreground font-normal tabular-nums">{data.total}</span>
      </h2>
      <div class="flex items-center gap-2">
        {#if selectedIds.size > 0}
          <span class="text-muted-foreground text-sm">{selectedIds.size} dipilih</span>
          <Button variant="outline" size="sm" class="text-destructive hover:text-destructive" onclick={deleteSelected} disabled={isDeletingSelection}>
            <Icon name="trash" size={15} />{isDeletingSelection ? "Menghapus…" : "Hapus"}
          </Button>
        {:else if isFiltered}
          <Button variant="ghost" size="sm" onclick={clearFilters}>Tampilkan semua</Button>
        {/if}
      </div>
    </Card.Header>

    {#if contentItems.length === 0}
      <Empty.Root class="border-0">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="content" /></Empty.Media>
          {#if isFiltered}
            <Empty.Title>{data.q ? "Tidak ada yang cocok" : "Tahap ini kosong"}</Empty.Title>
            <Empty.Description>{data.q ? "Coba kata lain atau pilih tahap berbeda." : "Belum ada konten di tahap ini. Pilih tahap lain untuk melihatnya."}</Empty.Description>
          {:else}
            <Empty.Title>Belum ada konten</Empty.Title>
            <Empty.Description>Tempel link, unggah media, atau tulis naskah. Caption dan template disiapkan setelahnya.</Empty.Description>
          {/if}
        </Empty.Header>
        <Empty.Content>
          {#if isFiltered}
            <Button variant="outline" onclick={clearFilters}>Tampilkan semua konten</Button>
          {:else}
            <Button href="/content/new"><Icon name="plus" size={16} />Buat konten pertama</Button>
          {/if}
        </Empty.Content>
      </Empty.Root>
    {:else}
      <div class="flex items-center gap-3 border-b px-4 py-2 sm:px-6">
        <Checkbox id="content-select-all" class="after:-inset-[14px]" bind:checked={() => allLoadedSelected, () => toggleAllLoaded()} />
        <Label for="content-select-all" class="text-muted-foreground min-h-9 font-normal">Pilih semua yang tampil</Label>
      </div>
      <ul class="divide-y">
        {#each contentItems as content (content.id)}
          {@const selected = selectedIds.has(content.id)}
          <li class={cn("grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:px-6", selected && "bg-muted/50")}>
            <Checkbox class="after:-inset-[14px]" bind:checked={() => selected, () => toggleSelected(content.id)} aria-label={`Pilih ${content.title}`} />
            <a href="/content/{content.id}" class="group flex min-w-0 items-center gap-3 no-underline">
              <ContentThumb assetId={content.thumbAssetId} sourceType={content.sourceType || ""} />
              <span class="grid min-w-0 gap-0.5">
                <strong class="group-hover:text-primary text-sm font-medium group-hover:underline max-sm:line-clamp-2 sm:truncate">{content.title}</strong>
                {#if content.context}<span class="text-muted-foreground max-w-[70ch] truncate text-sm max-sm:hidden">{content.context}</span>{/if}
                <small class="text-muted-foreground text-xs">
                  <span class="capitalize">{content.sourceType}</span>
                  {#if content.createdBy?.startsWith("srcmon:")}· <span title="Dibuat otomatis dari Sumber otomatis">Otomatis</span>{/if}
                  · {content.outputCount ? `${content.renderedCount}/${content.outputCount} output dirender` : "Belum ada output"}
                  · <time datetime={new Date(content.updatedAt || content.createdAt).toISOString()}>{formatDate(content.updatedAt || content.createdAt)}</time>
                </small>
              </span>
            </a>
            <StatusBadge tone={TONE_FROM_COLOR[stageColor[content.stage] || "secondary"]} label={stageLabel[content.stage] || content.stage} class="max-sm:col-start-2 max-sm:justify-self-start" />
            <!-- Delete is a quiet secondary action; it only turns red when pointed at. -->
            <Button variant="ghost" size="icon" class="text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:text-destructive max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1" onclick={() => deleteOne(content.id, content.title)} disabled={deletingId === content.id} aria-label={`Hapus ${content.title}`} title="Hapus konten">
              <Icon name={deletingId === content.id ? "refresh" : "trash"} size={16} class={deletingId === content.id ? "animate-spin" : ""} />
            </Button>
          </li>
        {/each}
      </ul>
      {#if hasMore}
        <div bind:this={loadMoreSentinel} class="flex justify-center border-t px-6 py-3" aria-live="polite">
          <Button variant="outline" onclick={loadMore} disabled={isLoadingMore}>{isLoadingMore ? "Memuat…" : "Muat lagi"}</Button>
        </div>
      {/if}
    {/if}
  </Card.Root>
</div>
