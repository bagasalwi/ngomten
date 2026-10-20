<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge, { TONE_FROM_COLOR } from "$lib/components/StatusBadge.svelte";
  import ContentThumb from "$lib/components/ContentThumb.svelte";
  import * as Table from "$lib/components/ui/table/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { cn } from "$lib/utils.js";
  import { workflowStageLabel } from "$lib/workflow";

  let { data } = $props();

  const stageTabs = [
    { key: "all", label: "Semua", short: "Semua" },
    { key: "draft", label: "Draft", short: "Draft" },
    { key: "generated", label: "Siap render", short: "Siap" },
    { key: "rendered", label: "Dirender", short: "Selesai" },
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

  type Download = { outputId: string; name: string; kind: "video" | "carousel" | "image"; stale: boolean; files: number; href: string };
  /** "Video MP4", "Carousel · 8 PNG (ZIP)", "Gambar PNG". */
  function downloadLabel(download: Download) {
    if (download.kind === "video") return "Video MP4";
    if (download.kind === "carousel") return `Carousel · ${download.files} PNG (ZIP)`;
    return "Gambar PNG";
  }
  const downloadIcon = (download: Download) => (download.kind === "video" ? "video" : download.kind === "carousel" ? "carousel" : "image");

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

<div data-slot="page" class="grid gap-4">
  <PageHeader title="Konten" description="Semua yang Anda buat dari link, unggahan, atau naskah, beserta hasil render-nya.">
    {#snippet actions()}
      <!-- Phones already have "+" in the top bar and "Buat" in the bottom nav. -->
      <Button href="/content/new" class="max-sm:hidden" aria-keyshortcuts="N"><Icon name="plus" size={16} />Buat konten</Button>
    {/snippet}
  </PageHeader>

  <!-- Toolbar: search and the stage filter (shadcn data table). -->
  <section class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between" aria-label="Cari dan saring konten">
    <div class="relative min-w-0 md:w-80 lg:w-96">
      <Label class="sr-only" for="content-search">Cari konten</Label>
      <Icon name="search" size={16} class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />
      <Input id="content-search" bind:ref={searchInput} type="search" bind:value={searchTerm} oninput={onSearchInput} placeholder="Cari judul atau konteks…" aria-keyshortcuts="/" autocomplete="off" class="bg-background h-9 pr-10 pl-8 [&::-webkit-search-cancel-button]:hidden" />
      {#if searchTerm}
        <Button variant="ghost" size="icon-sm" class="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2" onclick={() => { searchTerm = ""; onSearchInput(); searchInput?.focus(); }} aria-label="Hapus pencarian"><Icon name="close" size={14} /></Button>
      {:else}
        <Kbd class="absolute top-1/2 right-2.5 -translate-y-1/2 max-md:hidden" aria-hidden="true">/</Kbd>
      {/if}
    </div>
    <nav class="bg-muted text-muted-foreground grid h-9 grid-cols-4 items-center rounded-lg p-[3px] md:inline-flex" aria-label="Saring tahap">
      {#each stageTabs as tab (tab.key)}
        {@const active = data.stage === tab.key}
        <a href={listUrl(tab.key, data.q || "")} data-sveltekit-noscroll data-sveltekit-keepfocus aria-current={active ? "page" : undefined} data-active={active || undefined}
          aria-label={`${tab.label}, ${data.counts[tab.key]} konten`}
          class="data-active:bg-background data-active:text-foreground focus-visible:ring-ring/50 hover:text-foreground inline-flex h-full min-w-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap no-underline outline-none focus-visible:ring-[3px] data-active:shadow-sm">
          <span class="truncate"><span class="sm:hidden">{tab.short}</span><span class="max-sm:hidden">{tab.label}</span></span>
          <span class="tabular-nums text-xs opacity-70 max-sm:hidden">{data.counts[tab.key]}</span>
        </a>
      {/each}
    </nav>
  </section>

  {#if selectedIds.size > 0}
    <!-- Bulk actions for the checked rows. -->
    <div class="bg-muted/60 flex min-h-11 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm" role="toolbar" aria-label="Aksi untuk konten terpilih">
      <span class="font-medium tabular-nums">{selectedIds.size} dipilih</span>
      <Button variant="ghost" size="sm" onclick={() => (selectedIds = new Set())}>Batal</Button>
      <Button variant="outline" size="sm" class="text-destructive hover:text-destructive ms-auto" onclick={deleteSelected} disabled={isDeletingSelection}>
        <Icon name="trash" size={15} />{isDeletingSelection ? "Menghapus…" : "Hapus"}
      </Button>
    </div>
  {/if}

  <div class="bg-card overflow-hidden rounded-lg border" role="region" aria-labelledby="results-title">
    <h2 id="results-title" class="sr-only">{#if data.q}Hasil untuk "{data.q}"{:else}{stageTabs.find((tab) => tab.key === data.stage)?.label} konten{/if}, {data.total}</h2>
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
      <Table.Root class="table-fixed">
        <Table.Header class="bg-muted/40">
          <Table.Row class="hover:bg-transparent">
            <Table.Head class="w-10 ps-3"><Checkbox class="after:-inset-[14px]" bind:checked={() => allLoadedSelected, () => toggleAllLoaded()} aria-label="Pilih semua yang tampil" /></Table.Head>
            <Table.Head>Konten</Table.Head>
            <Table.Head class="w-32 max-md:hidden">Tahap</Table.Head>
            <Table.Head class="w-28 max-lg:hidden">Output</Table.Head>
            <Table.Head class="w-24 max-lg:hidden">Diperbarui</Table.Head>
            <Table.Head class="w-[5.5rem] pe-3 text-end sm:w-40"><span class="sr-only">Aksi</span></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each contentItems as content (content.id)}
            {@const selected = selectedIds.has(content.id)}
            {@const downloads = (content.downloads || []) as Download[]}
            {@const updated = new Date(content.updatedAt || content.createdAt)}
            <Table.Row data-state={selected ? "selected" : undefined}>
              <Table.Cell class="ps-3"><Checkbox class="after:-inset-[14px]" bind:checked={() => selected, () => toggleSelected(content.id)} aria-label={`Pilih ${content.title}`} /></Table.Cell>
              <Table.Cell class="py-2.5 whitespace-normal">
                <a href="/content/{content.id}" class="group flex min-w-0 items-center gap-3 no-underline">
                  <ContentThumb assetId={content.thumbAssetId} sourceType={content.sourceType || ""} />
                  <span class="grid min-w-0 gap-0.5">
                    <strong class="text-foreground line-clamp-2 text-sm font-medium group-hover:underline md:line-clamp-1">{content.title}</strong>
                    <span class="text-muted-foreground truncate text-[13px] max-sm:hidden">
                      <span class="capitalize">{content.sourceType}</span>{#if content.createdBy?.startsWith("srcmon:")}{" · "}<span title="Dibuat otomatis dari Sumber otomatis">Otomatis</span>{/if}{#if content.context}{" · "}{content.context}{/if}
                    </span>
                    <span class="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs sm:hidden">
                      <StatusBadge tone={TONE_FROM_COLOR[stageColor[content.stage] || "secondary"]} label={stageLabel[content.stage] || content.stage} />
                      <span class="capitalize">{content.sourceType}</span>
                      <span aria-hidden="true">·</span>
                      <time datetime={updated.toISOString()}>{formatDate(updated)}</time>
                    </span>
                    <span class="text-muted-foreground flex items-center gap-1.5 text-xs max-sm:hidden lg:hidden">
                      <StatusBadge tone={TONE_FROM_COLOR[stageColor[content.stage] || "secondary"]} label={stageLabel[content.stage] || content.stage} class="md:hidden" />
                      <time datetime={updated.toISOString()}>{formatDate(updated)}</time>
                    </span>
                  </span>
                </a>
              </Table.Cell>
              <Table.Cell class="max-md:hidden"><StatusBadge tone={TONE_FROM_COLOR[stageColor[content.stage] || "secondary"]} label={stageLabel[content.stage] || content.stage} /></Table.Cell>
              <Table.Cell class="text-muted-foreground tabular-nums max-lg:hidden">
                {#if content.outputCount}<span class="text-foreground">{content.renderedCount}</span>/{content.outputCount} dirender{:else}Belum ada{/if}
              </Table.Cell>
              <Table.Cell class="text-muted-foreground max-lg:hidden"><time datetime={updated.toISOString()}>{formatDate(updated)}</time></Table.Cell>
              <Table.Cell class="pe-3">
                <div class="flex items-center justify-end gap-1">
                  {#if downloads.length === 1}
                    <a href={downloads[0].href} download class={buttonVariants({ variant: "outline", size: "sm", class: "relative max-sm:size-9 max-sm:px-0" })} title={downloads[0].stale ? `Download ${downloadLabel(downloads[0])} · render lama: desainnya sudah diubah sejak dirender` : `Download ${downloadLabel(downloads[0])}`} aria-label={`Download ${downloadLabel(downloads[0])}${downloads[0].stale ? " (render lama)" : ""}: ${content.title}`}>
                      <Icon name="download" size={15} /><span class="max-sm:hidden">Download</span>
                      {#if downloads[0].stale}<span class="bg-amber-500 absolute top-1 right-1 size-1.5 rounded-full" aria-hidden="true"></span>{/if}
                    </a>
                  {:else if downloads.length > 1}
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger data-download-menu class={buttonVariants({ variant: "outline", size: "sm", class: "max-sm:size-9 max-sm:px-0" })} aria-label={`Download hasil render: ${content.title}`}>
                        <Icon name="download" size={15} /><span class="max-sm:hidden">Download</span><span class="text-muted-foreground tabular-nums text-xs max-sm:hidden">{downloads.length}</span>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Content align="end" class="w-72">
                        <DropdownMenu.Label>Hasil render</DropdownMenu.Label>
                        {#each downloads as download (download.outputId)}
                          <DropdownMenu.Item>
                            {#snippet child({ props })}
                              <a {...props} href={download.href} download>
                                <Icon name={downloadIcon(download)} />
                                <span class="grid min-w-0 flex-1"><span class="truncate">{download.name}</span><span class="text-muted-foreground text-xs">{downloadLabel(download)}{#if download.stale} · <span class="text-amber-600 dark:text-amber-400">render lama</span>{/if}</span></span>
                              </a>
                            {/snippet}
                          </DropdownMenu.Item>
                        {/each}
                      </DropdownMenu.Content>
                    </DropdownMenu.Root>
                  {/if}
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon", class: "text-muted-foreground size-9" })} aria-label={`Opsi ${content.title}`} disabled={deletingId === content.id}>
                      <Icon name={deletingId === content.id ? "refresh" : "more"} size={16} class={deletingId === content.id ? "animate-spin" : ""} />
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content align="end" class="w-48">
                      <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href="/content/{content.id}"><Icon name="pen" />Buka editor</a>{/snippet}</DropdownMenu.Item>
                      {#if content.sourceUrl}
                        <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={content.sourceUrl} target="_blank" rel="noreferrer"><Icon name="external-link" />Buka sumber asli</a>{/snippet}</DropdownMenu.Item>
                      {/if}
                      <DropdownMenu.Separator />
                      <DropdownMenu.Item variant="destructive" onSelect={() => deleteOne(content.id, content.title)}><Icon name="trash" />Hapus</DropdownMenu.Item>
                    </DropdownMenu.Content>
                  </DropdownMenu.Root>
                </div>
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
      <div bind:this={loadMoreSentinel} class="text-muted-foreground flex min-h-12 items-center justify-between gap-3 border-t px-3 py-2 text-sm" aria-live="polite">
        <span class="tabular-nums">{contentItems.length} dari {data.total} konten{#if isFiltered} · <button type="button" class="hover:text-foreground underline underline-offset-4" onclick={clearFilters}>tampilkan semua</button>{/if}</span>
        {#if hasMore}<Button variant="outline" size="sm" onclick={loadMore} disabled={isLoadingMore}>{isLoadingMore ? "Memuat…" : "Muat lagi"}</Button>{/if}
      </div>
    {/if}
  </div>
</div>
