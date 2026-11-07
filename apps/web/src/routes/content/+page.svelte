<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge, { TONE_FROM_COLOR } from "$lib/components/StatusBadge.svelte";
  // Publikasi column ("Tayang · Instagram (manual)"); the editor's badge uses the same summary.
  import { publicationState } from "$lib/publication-summary";
  import ContentThumb from "$lib/components/ContentThumb.svelte";
  import * as Table from "$lib/components/ui/table/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Kbd } from "$lib/components/ui/kbd/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { cn } from "$lib/utils.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { workflowStageLabel } from "$lib/workflow";
  import { freshnessMessage, type DownloadFreshness } from "$lib/downloads";

  let { data } = $props();

  const stageTabs = [
    { key: "all", label: "Semua", short: "Semua" },
    { key: "draft", label: "Draft", short: "Draft" },
    { key: "generated", label: "Siap render", short: "Siap" },
    { key: "rendered", label: "Dirender", short: "Selesai" },
  ] as const;
  /** Daur ulang: a new draft from this content (designs, media, identity), then straight to its editor. */
  let recyclingId = $state("");
  async function recycle(content: any) {
    recyclingId = content.id;
    try {
      const response = await fetch(`/api/content/${content.id}/recycle`, { method: "POST" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Konten belum bisa didaur ulang. Coba lagi.");
      toast.success("Draft daur ulang dibuat. Buat caption baru di Caption.");
      await goto(`/content/${result.contentId}${result.outputId ? `?output=${result.outputId}` : ""}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Konten belum bisa didaur ulang. Coba lagi.");
    } finally {
      recyclingId = "";
    }
  }

  const kindOptions = [
    { key: "all", label: "Semua jenis", icon: "content" },
    { key: "reel", label: "Reel", icon: "video" },
    { key: "carousel", label: "Carousel", icon: "carousel" },
    { key: "image", label: "Gambar", icon: "image" },
    { key: "recycle", label: "Siap daur ulang", icon: "recycle" },
    // Sample text left as if final, no headline, or no caption yet (Render waits for these).
    { key: "incomplete", label: "Perlu dilengkapi", icon: "alert-triangle" },
  ] as const;
  /** Unduhan: everything, never downloaded (still to post), or already taken out. */
  const downloadedOptions = [
    { key: "all", label: "Semua unduhan" },
    { key: "no", label: "Belum diunduh" },
    { key: "yes", label: "Sudah diunduh" },
  ] as const;
  const sortOptions = [
    { key: "newest", label: "Terbaru dibuat" },
    { key: "oldest", label: "Terlama dibuat" },
    { key: "updated", label: "Baru diperbarui" },
  ] as const;
  const stageLabel: Record<string, string> = workflowStageLabel;
  const stageColor: Record<string, string> = { draft: "secondary", generated: "blue", rendered: "green" };
  const stageTone = (stage: string) => TONE_FROM_COLOR[stageColor[stage] || "secondary"];

  let searchTerm = $state(untrack(() => data.q || ""));
  let searchInput = $state<HTMLInputElement | null>(null);
  // Every navigation (filters, search, after delete) replaces the loaded page; "Muat lagi" appends to it.
  let contentItems = $derived<any[]>([...data.contents]);
  let hasMore = $derived(Boolean(data.hasMore));
  let nextOffset = $derived(Number(data.nextOffset || data.contents.length));
  let selectedIds = $state(new Set<string>());
  let isLoadingMore = $state(false);
  let loadMoreSentinel = $state<HTMLDivElement | null>(null);
  /** Table or thumbnail grid; the server reads the same cookie, so the first paint is right. */
  let view = $state<"table" | "grid">(untrack(() => (data.view === "grid" ? "grid" : "table")));
  /** Grid thumbnails that failed to load show the source icon instead. */
  let brokenThumbs = $state(new Set<string>());

  // A navigation keeps only the selected rows that are still listed.
  $effect.pre(() => {
    const listed = new Set(data.contents.map((content: any) => content.id));
    untrack(() => {
      if ([...selectedIds].some((id) => !listed.has(id))) selectedIds = new Set([...selectedIds].filter((id) => listed.has(id)));
    });
  });

  const isFiltered = $derived(data.stage !== "all" || data.kind !== "all" || data.downloaded !== "all" || Boolean(data.q));
  const visibleItems = $derived(contentItems.filter((content) => !hiddenIds.has(content.id)));
  const allLoadedSelected = $derived(visibleItems.length > 0 && visibleItems.every((content) => selectedIds.has(content.id)));
  const selectedDownloadable = $derived(visibleItems.filter((content) => selectedIds.has(content.id) && content.downloads?.length));
  const bulkDownloadHref = $derived(`/api/content/download?ids=${selectedDownloadable.map((content) => encodeURIComponent(content.id)).join(",")}`);

  type Filters = { stage: string; kind: string; sort: string; q: string; downloaded: string };
  function listUrl(change: Partial<Filters> = {}) {
    const next: Filters = { stage: data.stage, kind: data.kind, sort: data.sort, q: data.q || "", downloaded: data.downloaded, ...change };
    const params = new URLSearchParams();
    if (next.stage !== "all") params.set("stage", next.stage);
    if (next.kind !== "all") params.set("kind", next.kind);
    if (next.downloaded !== "all") params.set("downloaded", next.downloaded === "yes" ? "true" : "false");
    if (next.sort !== "newest") params.set("sort", next.sort);
    if (next.q.trim()) params.set("q", next.q.trim());
    if (data.trash) params.set("trash", "1");
    const query = params.toString();
    return `/content${query ? `?${query}` : ""}`;
  }
  const filterTo = (change: Partial<Filters>) => goto(listUrl(change), { noScroll: true, keepFocus: true });

  let searchTimer: ReturnType<typeof setTimeout>;
  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (searchTerm.trim() === (data.q || "")) return;
      void goto(listUrl({ q: searchTerm }), { keepFocus: true, noScroll: true, replaceState: true });
    }, 300);
  }

  function clearFilters() {
    searchTerm = "";
    void goto(listUrl({ stage: "all", kind: "all", downloaded: "all", q: "" }), { noScroll: true });
  }

  function setView(next: "table" | "grid") {
    view = next;
    document.cookie = `mokusocial_content_view=${next}; path=/content; max-age=31536000; samesite=lax`;
  }

  /** "18 Okt" this year, "18 Okt 2025" before: the year only when it says something. */
  const thisYear = new Date().toLocaleDateString("id-ID", { year: "numeric", timeZone: "Asia/Jakarta" });
  function formatDate(value: string | Date) {
    const date = new Date(value);
    const sameYear = date.toLocaleDateString("id-ID", { year: "numeric", timeZone: "Asia/Jakarta" }) === thisYear;
    return date.toLocaleDateString("id-ID", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone: "Asia/Jakarta" });
  }

  // --- Hapus → Tempat sampah (0045): confirm first; "Urungkan" in the toast restores. ---
  let hiddenIds = $state(new Set<string>());
  const itemOf = (id: string) => contentItems.find((content) => content.id === id);
  const nameOf = (id: string) => itemOf(id)?.displayTitle || "Konten";
  /** Downloaded or live: the server refuses these without force, so the dialog says it first. */
  const inUse = (content: any) => Boolean(content?.downloaded) || publicationState(content?.publication)?.label === "Tayang";
  const hide = (ids: string[]) => {
    hiddenIds = new Set([...hiddenIds, ...ids]);
    selectedIds = new Set([...selectedIds].filter((id) => !ids.includes(id)));
  };
  const unhide = (ids: string[]) => { hiddenIds = new Set([...hiddenIds].filter((id) => !ids.includes(id))); };

  async function sendDelete(ids: string[], options: { force: (id: string) => boolean; hard?: boolean }) {
    const results = await Promise.all(ids.map(async (id) => {
      const params = new URLSearchParams();
      if (options.force(id)) params.set("force", "1");
      if (options.hard) params.set("hard", "1");
      const res = await fetch(`/api/content/${id}${params.size ? `?${params}` : ""}`, { method: "DELETE" }).catch(() => null);
      return { id, status: res?.status ?? 0 };
    }));
    return { done: results.filter((row) => row.status === 200).map((row) => row.id), inUse: results.filter((row) => row.status === 409).map((row) => row.id), failed: results.filter((row) => row.status !== 200 && row.status !== 409).map((row) => row.id) };
  }

  async function deleteContents(ids: string[]) {
    if (!ids.length) return;
    const warned = ids.filter((id) => inUse(itemOf(id)));
    const one = ids.length === 1;
    const confirmed = await confirmAction({
      title: one ? `Hapus "${nameOf(ids[0])}"?` : `Hapus ${ids.length} konten?`,
      description: [
        `${one ? "Konten ini" : "Kontennya"} dipindahkan ke Tempat sampah dan bisa dipulihkan selama ${data.trashDays} hari.`,
        warned.length ? (one ? "Konten ini sudah diunduh atau diposting." : `${warned.length} di antaranya sudah diunduh atau diposting.`) : "",
      ].filter(Boolean).join(" "),
      confirmLabel: warned.length ? "Tetap hapus" : "Hapus",
      destructive: true,
    });
    if (!confirmed) return;
    hide(ids);
    let result = await sendDelete(ids, { force: (id) => warned.includes(id) });
    // Downloaded or posted since the list loaded: ask once more for those.
    if (result.inUse.length) {
      const again = await confirmAction({
        title: result.inUse.length === 1 ? `"${nameOf(result.inUse[0])}" sudah diunduh atau diposting` : `${result.inUse.length} konten sudah diunduh atau diposting`,
        description: "Tetap pindahkan ke Tempat sampah? Bisa dipulihkan selama " + data.trashDays + " hari.",
        confirmLabel: "Tetap hapus",
        destructive: true,
      });
      if (again) {
        const forced = await sendDelete(result.inUse, { force: () => true });
        result = { done: [...result.done, ...forced.done], inUse: forced.inUse, failed: [...result.failed, ...forced.failed] };
      }
    }
    const kept = [...result.inUse, ...result.failed];
    unhide(kept);
    if (result.failed.length) toast.error(result.done.length ? `${result.done.length} konten dihapus, ${result.failed.length} gagal. Coba lagi.` : "Konten gagal dihapus. Coba lagi.");
    if (result.done.length) {
      const deleted = result.done;
      toast(deleted.length === 1 ? `"${nameOf(deleted[0])}" dipindahkan ke Tempat sampah` : `${deleted.length} konten dipindahkan ke Tempat sampah`, {
        description: `Bisa dipulihkan selama ${data.trashDays} hari.`,
        duration: 10_000,
        action: { label: "Urungkan", onClick: () => void restoreContents(deleted) },
      });
    }
    await invalidateAll();
    unhide(result.done);
  }

  /** Pulihkan: out of Tempat sampah, back in Konten. */
  async function restoreContents(ids: string[]) {
    if (!ids.length) return;
    if (data.trash) hide(ids);
    const results = await Promise.all(ids.map((id) => fetch(`/api/content/${id}/restore`, { method: "POST" }).then((res) => res.ok, () => false)));
    const restored = ids.filter((_, index) => results[index]);
    if (restored.length < ids.length) toast.error(restored.length ? `${restored.length} konten dipulihkan, ${ids.length - restored.length} gagal.` : "Konten gagal dipulihkan. Coba lagi.");
    if (restored.length) toast.success(restored.length === 1 ? "Konten dipulihkan." : `${restored.length} konten dipulihkan.`);
    await invalidateAll();
    unhide(ids);
  }

  /** Hapus permanen (admins): from Tempat sampah, with outputs and files; cannot be undone. */
  async function purgeContents(ids: string[]) {
    if (!ids.length) return;
    const one = ids.length === 1;
    const confirmed = await confirmAction({
      title: one ? `Hapus permanen "${nameOf(ids[0])}"?` : `Hapus permanen ${ids.length} konten?`,
      description: "Semua output, caption, dan file medianya ikut terhapus. Tidak bisa dikembalikan.",
      confirmLabel: "Hapus permanen",
      destructive: true,
    });
    if (!confirmed) return;
    hide(ids);
    const result = await sendDelete(ids, { force: () => true, hard: true });
    unhide([...result.inUse, ...result.failed]);
    if (result.failed.length || result.inUse.length) toast.error("Sebagian konten gagal dihapus permanen. Coba lagi.");
    if (result.done.length) toast.success(result.done.length === 1 ? "Konten dihapus permanen." : `${result.done.length} konten dihapus permanen.`);
    await invalidateAll();
    unhide(result.done);
  }

  /** "Terhapus permanen 7 Des": the day the worker purges it. */
  const purgeDate = (deletedAt: string | Date) => formatDate(new Date(new Date(deletedAt).getTime() + data.trashDays * 86_400_000));

  function toggleSelected(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    selectedIds = next;
  }

  function toggleAllLoaded() {
    selectedIds = allLoadedSelected ? new Set() : new Set(visibleItems.map((content) => content.id));
  }

  async function loadMore() {
    if (!hasMore || isLoadingMore) return;
    isLoadingMore = true;
    try {
      const params = new URLSearchParams({ offset: String(nextOffset), limit: "24" });
      if (data.stage !== "all") params.set("stage", data.stage);
      if (data.kind !== "all") params.set("kind", data.kind);
      if (data.downloaded !== "all") params.set("downloaded", data.downloaded === "yes" ? "true" : "false");
      if (data.sort !== "newest") params.set("sort", data.sort);
      if (data.q) params.set("q", data.q);
      if (data.trash) params.set("trash", "1");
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
  /** The server records a download when the file is fetched: refresh so "Diunduh" shows. */
  let downloadRefresh: ReturnType<typeof setTimeout> | undefined;
  function afterDownload() {
    clearTimeout(downloadRefresh);
    downloadRefresh = setTimeout(() => void invalidateAll(), 1500);
  }
  type Downloaded = { count: number; at: string; label: string; freshness: DownloadFreshness; note: string | null } | null;
  /** "Diunduh", amber when the file is no longer what the output renders now. */
  const downloadedTone = (downloaded: NonNullable<Downloaded>) => (downloaded.freshness === "current" || downloaded.freshness === "unknown" ? "success" : "warning");
  const downloadedTitle = (downloaded: NonNullable<Downloaded>) => [downloaded.label, downloaded.count > 1 ? `${downloaded.count}× diunduh` : "", freshnessMessage(downloaded.freshness), downloaded.note ? `Catatan: ${downloaded.note}` : ""].filter(Boolean).join(" · ");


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

{#snippet downloadButton(content: any, compact = false)}
  {@const downloads = (content.downloads || []) as Download[]}
  {#if data.trash}
    <Button variant="outline" size="sm" class={compact ? "h-8 px-2" : ""} data-testid="restore-button" onclick={() => void restoreContents([content.id])} aria-label={`Pulihkan ${content.displayTitle}`}><Icon name="undo" size={15} />{#if !compact}<span class="max-sm:hidden">Pulihkan</span>{/if}</Button>
  {:else if downloads.length === 1}
    <a href={downloads[0].href} download data-testid="download" onclick={afterDownload} class={buttonVariants({ variant: "outline", size: "sm", class: cn("relative", compact ? "size-8 px-0" : "max-sm:size-9 max-sm:px-0") })}
      title={downloads[0].stale ? `Download ${downloadLabel(downloads[0])} · render lama: desainnya sudah diubah sejak dirender` : `Download ${downloadLabel(downloads[0])}`}
      aria-label={`Download ${downloadLabel(downloads[0])}${downloads[0].stale ? " (render lama)" : ""}: ${content.displayTitle}`}>
      <Icon name="download" size={15} />{#if !compact}<span class="max-sm:hidden">Download</span>{/if}
      {#if downloads[0].stale}<span class="absolute top-1 right-1 size-1.5 rounded-full bg-amber-500" aria-hidden="true"></span>{/if}
    </a>
  {:else if downloads.length > 1}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger data-download-menu data-testid="download" class={buttonVariants({ variant: "outline", size: "sm", class: compact ? "size-8 px-0" : "max-sm:size-9 max-sm:px-0" })} aria-label={`Download hasil render: ${content.displayTitle}`}>
        <Icon name="download" size={15} />{#if !compact}<span class="max-sm:hidden">Download</span><span class="text-muted-foreground text-xs tabular-nums max-sm:hidden">{downloads.length}</span>{/if}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" class="w-72">
        <DropdownMenu.Label>Hasil render</DropdownMenu.Label>
        {#each downloads as download (download.outputId)}
          <DropdownMenu.Item>
            {#snippet child({ props })}
              <a {...props} href={download.href} download onclick={afterDownload}>
                <Icon name={downloadIcon(download)} />
                <span class="grid min-w-0 flex-1"><span class="truncate">{download.name}</span><span class="text-muted-foreground text-xs">{downloadLabel(download)}{#if download.stale} · <span class="text-amber-600 dark:text-amber-400">render lama</span>{/if}</span></span>
              </a>
            {/snippet}
          </DropdownMenu.Item>
        {/each}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/if}
{/snippet}

{#snippet rowMenu(content: any, compact = false)}
  <DropdownMenu.Root>
    <DropdownMenu.Trigger class={buttonVariants({ variant: "ghost", size: "icon", class: cn("text-muted-foreground", compact ? "size-8" : "size-9") })} aria-label={`Opsi ${content.displayTitle}`}>
      <Icon name="more" size={16} />
    </DropdownMenu.Trigger>
    <DropdownMenu.Content align="end" class="w-48">
      {#if data.trash}
        <DropdownMenu.Item data-testid="restore" onSelect={() => void restoreContents([content.id])}><Icon name="undo" />Pulihkan</DropdownMenu.Item>
        {#if content.sourceUrl}
          <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={content.sourceUrl} target="_blank" rel="noreferrer"><Icon name="external-link" />Buka sumber asli</a>{/snippet}</DropdownMenu.Item>
        {/if}
        {#if data.canPurge}
          <DropdownMenu.Separator />
          <DropdownMenu.Item variant="destructive" data-testid="purge" onSelect={() => void purgeContents([content.id])}><Icon name="trash" />Hapus permanen</DropdownMenu.Item>
        {/if}
      {:else}
        <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href="/content/{content.id}"><Icon name="pen" />Buka editor</a>{/snippet}</DropdownMenu.Item>
        {#if content.sourceUrl}
          <DropdownMenu.Item>{#snippet child({ props })}<a {...props} href={content.sourceUrl} target="_blank" rel="noreferrer"><Icon name="external-link" />Buka sumber asli</a>{/snippet}</DropdownMenu.Item>
        {/if}
        <DropdownMenu.Item onSelect={() => void recycle(content)} disabled={recyclingId === content.id}><Icon name="recycle" />Daur ulang</DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item variant="destructive" data-testid="delete" onSelect={() => void deleteContents([content.id])}><Icon name="trash" />Hapus</DropdownMenu.Item>
      {/if}
    </DropdownMenu.Content>
  </DropdownMenu.Root>
{/snippet}

{#snippet deletedLine(content: any)}
  {`Dihapus ${formatDate(content.deletedAt)}${content.deletedByName ? ` oleh ${content.deletedByName}` : ""} · terhapus permanen ${purgeDate(content.deletedAt)}`}
{/snippet}

{#snippet downloadedBadge(downloaded: NonNullable<Downloaded>, extra = "")}
  <span title={downloadedTitle(downloaded)} data-testid="downloaded-badge"><StatusBadge tone={downloadedTone(downloaded)} label={downloaded.freshness === "current" || downloaded.freshness === "unknown" ? "Diunduh" : "Diunduh · versi lama"} class={extra} /></span>
{/snippet}

{#snippet publicationCell(content: any)}
  {@const state = publicationState(content.publication)}
  {@const downloaded = content.downloaded as Downloaded}
  {#if state}
    <span class="grid justify-items-start gap-0.5" title={state.detail}>
      <StatusBadge tone={state.tone} label={state.label} />
      {#if state.detail}<span class="text-muted-foreground max-w-full truncate text-xs">{state.detail}</span>{/if}
      {#if downloaded}{@render downloadedBadge(downloaded)}{/if}
    </span>
  {:else if downloaded}
    <span class="grid justify-items-start gap-0.5">
      {@render downloadedBadge(downloaded)}
      <span class="text-muted-foreground max-w-full truncate text-xs" title={downloadedTitle(downloaded)}>{downloaded.label.replace(/^Diunduh /, "")}</span>
    </span>
  {:else}
    <span class="text-muted-foreground" aria-label="Belum dipublikasikan atau diunduh">—</span>
  {/if}
{/snippet}

<div data-slot="page" class="grid gap-4">
  <PageHeader title={data.trash ? "Tempat sampah" : "Konten"} description={data.trash ? `Konten yang dihapus. Pulihkan sebelum ${data.trashDays} hari; setelah itu terhapus permanen bersama file medianya.` : "Semua yang Anda buat dari link, unggahan, atau naskah, beserta hasil render-nya."}>
    {#snippet actions()}
      {#if data.trash}
        <Button variant="outline" href="/content"><Icon name="arrow-left" size={16} />Kembali ke Konten</Button>
      {:else}
        <Button variant="outline" href="/content?trash=1" data-testid="open-trash" aria-label="Tempat sampah"><Icon name="trash" size={16} /><span class="max-sm:hidden">Tempat sampah</span></Button>
        <!-- Phones already have "+" in the top bar and "Buat" in the bottom nav. -->
        <Button href="/content/new" class="max-sm:hidden" aria-keyshortcuts="N"><Icon name="plus" size={16} />Buat konten</Button>
      {/if}
    {/snippet}
  </PageHeader>

  <!-- Toolbar: search, kind, sort and view on one side, the stage filter on the other. -->
  <section class="flex flex-wrap items-center gap-2" aria-label="Cari dan saring konten">
    <div class="relative min-w-0 basis-full md:basis-72 lg:basis-80">
      <Label class="sr-only" for="content-search">Cari konten</Label>
      <Icon name="search" size={16} class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />
      <Input id="content-search" bind:ref={searchInput} type="search" bind:value={searchTerm} oninput={onSearchInput} placeholder="Cari judul atau konteks…" aria-keyshortcuts="/" autocomplete="off" class="bg-background h-9 pr-10 pl-8 [&::-webkit-search-cancel-button]:hidden" />
      {#if searchTerm}
        <Button variant="ghost" size="icon-sm" class="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2" onclick={() => { searchTerm = ""; onSearchInput(); searchInput?.focus(); }} aria-label="Hapus pencarian"><Icon name="close" size={14} /></Button>
      {:else}
        <Kbd class="absolute top-1/2 right-2.5 -translate-y-1/2 max-md:hidden" aria-hidden="true">/</Kbd>
      {/if}
    </div>

    {#if !data.trash}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "sm", class: cn("h-9 border-dashed", data.kind !== "all" && "border-solid") })}>
        <Icon name={kindOptions.find((option) => option.key === data.kind)?.icon || "content"} size={15} />
        {data.kind === "all" ? "Jenis" : kindOptions.find((option) => option.key === data.kind)?.label}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-48">
        <DropdownMenu.Label>Jenis output</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.kind} onValueChange={(value) => filterTo({ kind: value })}>
          {#each kindOptions as option (option.key)}<DropdownMenu.RadioItem value={option.key}>{option.label}</DropdownMenu.RadioItem>{/each}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>

    <DropdownMenu.Root>
      <DropdownMenu.Trigger data-testid="filter-downloaded" class={buttonVariants({ variant: "outline", size: "sm", class: cn("h-9 border-dashed", data.downloaded !== "all" && "border-solid") })}>
        <Icon name="download" size={15} />
        {data.downloaded === "all" ? "Unduhan" : downloadedOptions.find((option) => option.key === data.downloaded)?.label}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-48">
        <DropdownMenu.Label>Unduhan</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.downloaded} onValueChange={(value) => filterTo({ downloaded: value })}>
          {#each downloadedOptions as option (option.key)}<DropdownMenu.RadioItem value={option.key}>{option.label}</DropdownMenu.RadioItem>{/each}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
    {/if}

    <DropdownMenu.Root>
      <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "sm", class: "h-9" })} aria-label={`Urutkan: ${sortOptions.find((option) => option.key === data.sort)?.label}`}>
        <Icon name="arrow-down" size={15} /><span class="max-sm:hidden">{sortOptions.find((option) => option.key === data.sort)?.label}</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-48">
        <DropdownMenu.Label>Urutkan</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={data.sort} onValueChange={(value) => filterTo({ sort: value })}>
          {#each sortOptions as option (option.key)}<DropdownMenu.RadioItem value={option.key}>{option.label}</DropdownMenu.RadioItem>{/each}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>

    <div class="bg-muted inline-flex h-9 items-center rounded-lg p-[3px]" role="group" aria-label="Tampilan">
      {#each [["table", "Tabel", "menu"], ["grid", "Grid", "dashboard"]] as const as [key, label, icon] (key)}
        <button type="button" onclick={() => setView(key)} aria-pressed={view === key} title={`Tampilan ${label.toLowerCase()}`} aria-label={`Tampilan ${label.toLowerCase()}`}
          class="text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground focus-visible:ring-ring/50 inline-flex h-full w-8 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] aria-pressed:shadow-sm">
          <Icon name={icon} size={15} />
        </button>
      {/each}
    </div>

    {#if !data.trash}
    <nav class="bg-muted text-muted-foreground grid h-9 basis-full grid-cols-4 items-center rounded-lg p-[3px] md:ms-auto md:inline-flex md:basis-auto" aria-label="Saring tahap">
      {#each stageTabs as tab (tab.key)}
        {@const active = data.stage === tab.key}
        <a href={listUrl({ stage: tab.key })} data-sveltekit-noscroll data-sveltekit-keepfocus aria-current={active ? "page" : undefined} data-active={active || undefined}
          aria-label={`${tab.label}, ${data.counts[tab.key]} konten`}
          class="data-active:bg-background data-active:text-foreground focus-visible:ring-ring/50 hover:text-foreground inline-flex h-full min-w-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap no-underline outline-none focus-visible:ring-[3px] data-active:shadow-sm">
          <span class="truncate"><span class="sm:hidden">{tab.short}</span><span class="max-sm:hidden">{tab.label}</span></span>
          <span class="text-xs tabular-nums opacity-70 max-sm:hidden">{data.counts[tab.key]}</span>
        </a>
      {/each}
    </nav>
    {/if}
  </section>

  {#if selectedIds.size > 0}
    <!-- Bulk actions for the checked rows. -->
    <div class="bg-muted/60 flex min-h-11 flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 text-sm" role="toolbar" aria-label="Aksi untuk konten terpilih">
      <span class="font-medium tabular-nums">{selectedIds.size} dipilih</span>
      <Button variant="ghost" size="sm" onclick={() => (selectedIds = new Set())}>Batal</Button>
      <span class="ms-auto flex items-center gap-2">
        {#if data.trash}
          <Button variant="outline" size="sm" onclick={() => void restoreContents([...selectedIds])}><Icon name="undo" size={15} />Pulihkan</Button>
          {#if data.canPurge}<Button variant="outline" size="sm" class="text-destructive hover:text-destructive" onclick={() => void purgeContents([...selectedIds])}><Icon name="trash" size={15} />Hapus permanen</Button>{/if}
        {:else if selectedDownloadable.length}
          <a href={bulkDownloadHref} download onclick={afterDownload} class={buttonVariants({ variant: "outline", size: "sm" })} title="Satu ZIP: folder per konten berisi hasil render-nya">
            <Icon name="download" size={15} />Download{#if selectedDownloadable.length < selectedIds.size}<span class="text-muted-foreground tabular-nums">{selectedDownloadable.length} dari {selectedIds.size}</span>{:else} ZIP{/if}
          </a>
        {:else}
          <Button variant="outline" size="sm" disabled title="Belum ada yang dirender di pilihan ini"><Icon name="download" size={15} />Download</Button>
        {/if}
        {#if !data.trash}
          <Button variant="outline" size="sm" class="text-destructive hover:text-destructive" onclick={() => void deleteContents([...selectedIds])}>
            <Icon name="trash" size={15} />Hapus
          </Button>
        {/if}
      </span>
    </div>
  {/if}

  <div class={cn(view === "table" && "bg-card overflow-hidden rounded-lg border")} role="region" aria-labelledby="results-title">
    <h2 id="results-title" class="sr-only">{#if data.q}Hasil untuk "{data.q}"{:else}{stageTabs.find((tab) => tab.key === data.stage)?.label} konten{/if}, {data.total}</h2>
    {#if visibleItems.length === 0}
      <Empty.Root class={cn(view === "grid" && "bg-card rounded-lg border")}>
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name={data.trash ? "trash" : "content"} /></Empty.Media>
          {#if data.trash && !data.q}
            <Empty.Title>Tempat sampah kosong</Empty.Title>
            <Empty.Description>Konten yang dihapus ada di sini selama {data.trashDays} hari sebelum terhapus permanen.</Empty.Description>
          {:else if isFiltered}
            <Empty.Title>{data.q ? "Tidak ada yang cocok" : "Tidak ada konten di saringan ini"}</Empty.Title>
            <Empty.Description>{data.q ? "Coba kata lain, atau ubah tahap dan jenisnya." : "Pilih tahap atau jenis lain untuk melihat konten."}</Empty.Description>
          {:else}
            <Empty.Title>Belum ada konten</Empty.Title>
            <Empty.Description>Tempel link, unggah media, atau tulis naskah. Caption dan template disiapkan setelahnya.</Empty.Description>
          {/if}
        </Empty.Header>
        <Empty.Content>
          {#if data.trash}
            <Button variant="outline" href="/content">Kembali ke Konten</Button>
          {:else if isFiltered}
            <Button variant="outline" onclick={clearFilters}>Tampilkan semua konten</Button>
          {:else}
            <Button href="/content/new"><Icon name="plus" size={16} />Buat konten pertama</Button>
          {/if}
        </Empty.Content>
      </Empty.Root>
    {:else if view === "grid"}
      <div class="mb-2 flex items-center gap-2 px-1">
        <Checkbox id="content-select-all" class="after:-inset-[14px]" bind:checked={() => allLoadedSelected, () => toggleAllLoaded()} />
        <Label for="content-select-all" class="text-muted-foreground font-normal">Pilih semua yang tampil</Label>
      </div>
      <ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5" aria-label="Konten">
        {#each visibleItems as content (content.id)}
          {@const selected = selectedIds.has(content.id)}
          {@const updated = new Date(content.updatedAt || content.createdAt)}
          {@const live = publicationState(content.publication)}
          <li class={cn("bg-card group/card relative flex flex-col overflow-hidden rounded-lg border transition-shadow hover:shadow-sm", selected && "ring-ring ring-2")} data-state={selected ? "selected" : undefined}>
            <a href={data.trash ? undefined : `/content/${content.id}`} class="bg-muted relative block aspect-[4/5] overflow-hidden" tabindex="-1" aria-hidden="true">
              {#if content.thumbAssetId && !brokenThumbs.has(content.thumbAssetId)}
                <img class="size-full object-cover transition-transform duration-300 group-hover/card:scale-[1.02]" src="/api/assets/{content.thumbAssetId}/thumbnail" alt="" loading="lazy" decoding="async" onerror={() => (brokenThumbs = new Set([...brokenThumbs, content.thumbAssetId]))} />
              {:else}
                <span class="text-muted-foreground grid size-full place-items-center"><ContentThumb sourceType={content.sourceType || ""} /></span>
              {/if}
              <span class="absolute bottom-2 left-2 flex flex-wrap gap-1">
                <StatusBadge tone={stageTone(content.stage)} label={stageLabel[content.stage] || content.stage} class="bg-background/90 backdrop-blur" />
                {#if live}<StatusBadge tone={live.tone} label={live.label} class="bg-background/90 backdrop-blur" />{/if}
                {#if content.downloaded}{@render downloadedBadge(content.downloaded, "bg-background/90 backdrop-blur")}{/if}
              </span>
            </a>
            <span class="bg-background ring-border absolute top-2 left-2 grid size-7 place-items-center rounded-md shadow-sm ring-1">
              <Checkbox class="after:-inset-[10px]" bind:checked={() => selected, () => toggleSelected(content.id)} aria-label={`Pilih ${content.displayTitle}`} />
            </span>
            <div class="flex flex-1 flex-col gap-1 p-3">
              <a href={data.trash ? undefined : `/content/${content.id}`} class="text-foreground line-clamp-2 text-sm font-medium no-underline hover:underline">{content.displayTitle}</a>
              {#if data.trash && content.deletedAt}<span class="text-muted-foreground text-xs">{@render deletedLine(content)}</span>{/if}
              <span class="text-muted-foreground text-xs">
                <span class="capitalize">{content.sourceType}</span> · <time datetime={updated.toISOString()}>{formatDate(updated)}</time>
                {#if content.outputCount} · {content.renderedCount}/{content.outputCount}{/if}
              </span>
              <div class="mt-auto flex items-center justify-end gap-1 pt-1">
                {@render downloadButton(content, true)}
                {@render rowMenu(content, true)}
              </div>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <Table.Root class="table-fixed">
        <Table.Header class="bg-muted/40">
          <Table.Row class="hover:bg-transparent">
            <Table.Head class="w-10 ps-3"><Checkbox class="after:-inset-[14px]" bind:checked={() => allLoadedSelected, () => toggleAllLoaded()} aria-label="Pilih semua yang tampil" /></Table.Head>
            <Table.Head>Konten</Table.Head>
            <Table.Head class="w-32 max-md:hidden">Tahap</Table.Head>
            <Table.Head class="w-28 max-lg:hidden">Output</Table.Head>
            <Table.Head class="w-36 max-xl:hidden">Publikasi / unduhan</Table.Head>
            <Table.Head class="w-24 max-lg:hidden">{data.sort === "updated" ? "Diperbarui" : "Dibuat"}</Table.Head>
            <Table.Head class="w-[5.5rem] pe-3 text-end sm:w-40"><span class="sr-only">Aksi</span></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each visibleItems as content (content.id)}
            {@const selected = selectedIds.has(content.id)}
            {@const when = new Date(data.sort === "updated" ? content.updatedAt || content.createdAt : content.createdAt)}
            <Table.Row data-state={selected ? "selected" : undefined}>
              <Table.Cell class="ps-3"><Checkbox class="after:-inset-[14px]" bind:checked={() => selected, () => toggleSelected(content.id)} aria-label={`Pilih ${content.displayTitle}`} /></Table.Cell>
              <Table.Cell class="py-2.5 whitespace-normal">
                <a href={data.trash ? undefined : `/content/${content.id}`} class="group flex min-w-0 items-center gap-3 no-underline">
                  <ContentThumb assetId={content.thumbAssetId} sourceType={content.sourceType || ""} />
                  <span class="grid min-w-0 gap-0.5">
                    <strong class="text-foreground line-clamp-2 text-sm font-medium group-hover:underline md:line-clamp-1">{content.displayTitle}</strong>
                    {#if data.trash && content.deletedAt}<span class="text-muted-foreground truncate text-xs" data-testid="deleted-line">{@render deletedLine(content)}</span>{/if}
                    <span class="text-muted-foreground truncate text-[13px] max-sm:hidden">
                      <span class="capitalize">{content.sourceType}</span>{#if content.createdBy?.startsWith("srcmon:") || content.createdBy?.startsWith("weekly-releases:")}{" · "}<span title={content.createdBy?.startsWith("weekly-releases:") ? "Dibuat otomatis: Rilis minggu ini" : "Dibuat otomatis dari Sumber otomatis"}>Otomatis</span>{/if}{#if content.context}{" · "}{content.context}{/if}
                    </span>
                    <span class="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs sm:hidden">
                      <StatusBadge tone={stageTone(content.stage)} label={stageLabel[content.stage] || content.stage} />
                      {#if content.downloaded}{@render downloadedBadge(content.downloaded)}{/if}
                      <span class="capitalize">{content.sourceType}</span>
                      <span aria-hidden="true">·</span>
                      <time datetime={when.toISOString()}>{formatDate(when)}</time>
                    </span>
                    <span class="text-muted-foreground flex items-center gap-1.5 text-xs max-sm:hidden lg:hidden">
                      <StatusBadge tone={stageTone(content.stage)} label={stageLabel[content.stage] || content.stage} class="md:hidden" />
                      <time datetime={when.toISOString()}>{formatDate(when)}</time>
                    </span>
                  </span>
                </a>
              </Table.Cell>
              <Table.Cell class="max-md:hidden">
                <span class="grid justify-items-start gap-1">
                  <StatusBadge tone={stageTone(content.stage)} label={stageLabel[content.stage] || content.stage} />
                  <!-- Below xl the Publikasi / unduhan column is hidden: the download shows here. -->
                  {#if content.downloaded}<span class="xl:hidden">{@render downloadedBadge(content.downloaded)}</span>{/if}
                </span>
              </Table.Cell>
              <Table.Cell class="text-muted-foreground tabular-nums max-lg:hidden">
                {#if content.outputCount}<span class="text-foreground">{content.renderedCount}</span>/{content.outputCount} dirender{:else}Belum ada{/if}
              </Table.Cell>
              <Table.Cell class="max-xl:hidden">{@render publicationCell(content)}</Table.Cell>
              <Table.Cell class="text-muted-foreground max-lg:hidden"><time datetime={when.toISOString()}>{formatDate(when)}</time></Table.Cell>
              <Table.Cell class="pe-3">
                <div class="flex items-center justify-end gap-1">
                  {@render downloadButton(content)}
                  {@render rowMenu(content)}
                </div>
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {/if}
    {#if visibleItems.length}
      <div bind:this={loadMoreSentinel} class={cn("text-muted-foreground flex min-h-12 items-center justify-between gap-3 px-3 py-2 text-sm", view === "table" ? "border-t" : "mt-3")} aria-live="polite">
        <span class="tabular-nums">{visibleItems.length} dari {data.total - (contentItems.length - visibleItems.length)} konten{#if isFiltered} · <button type="button" class="hover:text-foreground underline underline-offset-4" onclick={clearFilters}>tampilkan semua</button>{/if}</span>
        {#if hasMore}<Button variant="outline" size="sm" onclick={loadMore} disabled={isLoadingMore}>{isLoadingMore ? "Memuat…" : "Muat lagi"}</Button>{/if}
      </div>
    {/if}
  </div>
</div>
