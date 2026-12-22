<script lang="ts">
  import { untrack } from "svelte";
  import { goto, invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import LinkTabs from "$lib/components/LinkTabs.svelte";
  import AssetCard from "$lib/components/assets/AssetCard.svelte";
  import AssetDetailDialog from "$lib/components/assets/AssetDetailDialog.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button, buttonVariants } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { cn } from "$lib/utils.js";
  import { uploadLibraryFile } from "$lib/upload";
  import { formatBytes, formatSeconds, formatShortDay, fromContentAsset, fromLibraryAsset, isRenderFile, typeLabel, type AssetFile } from "$lib/asset-files";

  let { data } = $props();
  const tab = $derived(data.tab as "content" | "library" | "trash");
  const files = $derived<AssetFile[]>(tab === "library" ? data.items.map(fromLibraryAsset) : tab === "content" ? data.assets.map(fromContentAsset) : []);
  const folders = $derived<Array<{ name: string; files: number }>>(data.library.folders);
  const days = $derived(data.trash.days);

  // --- Filters live in the URL: ?tab=&filter=&type=&folder=&sort=&q=&page= ---
  type Query = { tab: string; filter: string; type: string; folder: string; sort: string; q: string; page: number };
  function href(change: Partial<Query> = {}) {
    const next: Query = { tab: data.tab, filter: data.filter, type: data.type, folder: data.folder, sort: data.sort, q: data.q, page: 1, ...change };
    const params = new URLSearchParams();
    if (next.tab !== "content") params.set("tab", next.tab);
    if (next.tab === "content" && next.filter !== "all") params.set("filter", next.filter);
    if (next.tab === "library" && next.folder) params.set("folder", next.folder);
    if (next.tab !== "trash") {
      if (next.type !== "all") params.set("type", next.type);
      if (next.sort !== "newest") params.set("sort", next.sort);
      if (next.q.trim()) params.set("q", next.q.trim());
      if (next.page > 1) params.set("page", String(next.page));
    }
    const query = params.toString();
    return `/assets${query ? `?${query}` : ""}`;
  }
  const filterTo = (change: Partial<Query>) => goto(href(change), { noScroll: true, keepFocus: true });

  const tabs = $derived([
    { href: href({ tab: "content", q: "", type: "all", sort: "newest" }), label: `File konten · ${data.totalAssetCount}`, active: tab === "content" },
    { href: href({ tab: "library", q: "", type: "all", sort: "newest" }), label: `Pustaka · ${data.library.files}`, active: tab === "library" },
    { href: href({ tab: "trash" }), label: `Tempat sampah${data.trash.files ? ` · ${data.trash.files}` : ""}`, active: tab === "trash" },
  ]);
  const roleFilters = $derived([{ id: "all", label: "Semua" }, { id: "rendered", label: "Hasil render" }, { id: "local", label: "Sumber" }, { id: "missing", label: `Hilang${data.missingCount ? ` · ${data.missingCount}` : ""}` }]
    .map((option) => ({ href: href({ filter: option.id }), label: option.label, active: data.filter === option.id })));
  const typeOptions = [{ key: "all", label: "Semua jenis" }, { key: "image", label: "Gambar" }, { key: "video", label: "Video" }];
  const sortOptions = [{ key: "newest", label: "Terbaru" }, { key: "oldest", label: "Terlama" }, { key: "largest", label: "Terbesar" }, { key: "name", label: "Nama A–Z" }];
  const isFiltered = $derived(Boolean(data.q) || data.type !== "all" || (tab === "content" && data.filter !== "all") || (tab === "library" && Boolean(data.folder)));

  let searchTerm = $state(untrack(() => data.q || ""));
  let searchTimer: ReturnType<typeof setTimeout>;
  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (searchTerm.trim() === (data.q || "")) return;
      void goto(href({ q: searchTerm }), { keepFocus: true, noScroll: true, replaceState: true });
    }, 300);
  }
  // Another tab starts with an empty search box.
  $effect(() => { const q = data.q || ""; untrack(() => { if (searchTerm.trim() !== q) searchTerm = q; }); });

  // --- Selection: a navigation keeps only the checked files that are still listed. ---
  let selected = $state(new Set<string>());
  $effect.pre(() => {
    const listed = new Set(files.map((file) => file.key));
    untrack(() => { if ([...selected].some((key) => !listed.has(key))) selected = new Set([...selected].filter((key) => listed.has(key))); });
  });
  const selectedFiles = $derived(files.filter((file) => selected.has(file.key)));
  const allSelected = $derived(files.length > 0 && files.every((file) => selected.has(file.key)));
  function toggle(file: AssetFile, checked: boolean) {
    const next = new Set(selected);
    if (checked) next.add(file.key); else next.delete(file.key);
    selected = next;
  }
  const toggleAll = () => (selected = allSelected ? new Set() : new Set(files.map((file) => file.key)));
  const idsOf = (list: AssetFile[]) => ({ ids: list.filter((file) => file.source === "content").map((file) => file.id), libraryIds: list.filter((file) => file.source === "library").map((file) => file.id) });
  const zipHref = $derived.by(() => {
    const { ids, libraryIds } = idsOf(selectedFiles.filter((file) => file.isStored));
    const params = new URLSearchParams();
    if (ids.length) params.set("ids", ids.join(","));
    if (libraryIds.length) params.set("library", libraryIds.join(","));
    return `/api/assets/download?${params}`;
  });

  async function call(path: string, method: string, body?: unknown) {
    const response = await fetch(path, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, result };
  }
  let busyKey = $state("");
  let working = $state(false);

  // --- Detail ---
  let detailOpen = $state(false);
  let detailKey = $state("");
  const detailFile = $derived(files.find((file) => file.key === detailKey) ?? null);
  function openDetail(file: AssetFile) { detailKey = file.key; detailOpen = true; }

  // --- Hapus → Tempat sampah: says first which designs still use the files; the toast's Urungkan restores. ---
  async function removeFiles(list: AssetFile[]) {
    if (!list.length || working) return;
    working = true;
    try {
      const target = idsOf(list);
      const one = list.length === 1 ? list[0] : null;
      const sources = list.filter((file) => file.source === "content" && !isRenderFile(file));
      let inUse: Array<{ id: string; name: string; uses: Array<{ outputName: string; where: string }> }> = [];
      if (sources.length) {
        const checked = await call("/api/assets/bulk", "POST", { action: "check", ids: sources.map((file) => file.id) });
        if (checked.ok && Array.isArray(checked.result.inUse)) inUse = checked.result.inUse;
      }
      const usedBy = inUse.length === 1 ? `Masih dipakai di ${inUse[0].uses.map((use) => `${use.outputName} (${use.where.toLowerCase()})`).join(", ")}. ` : inUse.length ? `${inUse.length} file masih dipakai desain. ` : "";
      const confirmed = await confirmAction({
        title: one ? `Hapus “${one.name}”?` : `Hapus ${list.length} file?`,
        description: `${usedBy}${usedBy ? "Desain itu kehilangan filenya sampai dipulihkan. " : ""}${one ? "File ini" : "Filenya"} dipindahkan ke Tempat sampah dan bisa dipulihkan selama ${days} hari.`,
        confirmLabel: inUse.length ? "Tetap hapus" : "Hapus", destructive: true,
      });
      if (!confirmed) return;
      const { ok, result } = await call("/api/assets/bulk", "POST", { action: "delete", ...target, force: true });
      if (!ok) throw new Error(result.error || "File belum bisa dihapus. Coba lagi.");
      detailOpen = false;
      selected = new Set();
      await invalidateAll();
      toast(one ? `“${one.name}” dipindahkan ke Tempat sampah` : `${result.deleted} file dipindahkan ke Tempat sampah`, {
        description: `Bisa dipulihkan selama ${days} hari.`, duration: 10_000,
        action: { label: "Urungkan", onClick: () => void restore(list.map((file) => ({ id: file.id, name: file.name }))) },
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "File belum bisa dihapus. Coba lagi.");
    } finally {
      working = false;
    }
  }

  /** Pulihkan: the files go back where they were. */
  async function restore(entries: Array<{ id: string; name: string }>) {
    let done = 0;
    let failure = "";
    for (const entry of entries) {
      const { ok, result } = await call(`/api/assets/trash/${encodeURIComponent(entry.id)}`, "POST");
      if (ok) done += 1; else failure = result.error || "File belum bisa dipulihkan.";
    }
    await invalidateAll();
    if (done) toast.success(done === 1 && entries.length === 1 ? `“${entries[0].name}” dipulihkan.` : `${done} file dipulihkan.`);
    if (failure) toast.error(failure);
  }

  async function purge(entry: { id: string; name: string }) {
    if (!(await confirmAction({ title: `Hapus permanen “${entry.name}”?`, description: "File ini dihapus dari storage sekarang dan tidak bisa dipulihkan.", confirmLabel: "Hapus permanen", destructive: true }))) return;
    busyKey = entry.id;
    const { ok, result } = await call(`/api/assets/trash/${encodeURIComponent(entry.id)}`, "DELETE");
    busyKey = "";
    if (!ok) return void toast.error(result.error || "File belum bisa dihapus permanen.");
    await invalidateAll();
    toast.success(`File dihapus permanen (${formatBytes(result.bytes || 0)}).`);
  }

  async function emptyTrash() {
    if (!(await confirmAction({ title: "Kosongkan Tempat sampah?", description: `${data.trash.files} file (${formatBytes(data.trash.bytes)}) dihapus dari storage sekarang. Tindakan ini tidak bisa dibatalkan.`, confirmLabel: "Kosongkan", destructive: true }))) return;
    working = true;
    const { ok, result } = await call("/api/assets/trash", "DELETE");
    working = false;
    if (!ok) return void toast.error(result.error || "Tempat sampah belum bisa dikosongkan.");
    await invalidateAll();
    toast.success(`${result.files} file dihapus permanen (${formatBytes(result.bytes || 0)}).`);
  }

  // --- Ganti nama / Pindahkan ke koleksi: one small dialog with one field. ---
  let nameDialog = $state<{ mode: "rename" | "move"; files: AssetFile[]; value: string } | null>(null);
  let nameDialogOpen = $state(false);
  function askRename(file: AssetFile) { nameDialog = { mode: "rename", files: [file], value: file.name }; nameDialogOpen = true; }
  function askMove(list: AssetFile[]) {
    const library = list.filter((file) => file.source === "library");
    if (!library.length) return;
    nameDialog = { mode: "move", files: library, value: library.length === 1 ? library[0].folder || "" : "" };
    nameDialogOpen = true;
  }
  async function submitName(event: SubmitEvent) {
    event.preventDefault();
    if (!nameDialog || working) return;
    const { mode, files: list, value } = nameDialog;
    working = true;
    try {
      if (mode === "rename") {
        const file = list[0];
        if (!value.trim()) throw new Error("Nama tidak boleh kosong.");
        const { ok, result } = await call(file.source === "library" ? `/api/library/${file.id}` : `/api/assets/${file.id}`, "PATCH", { name: value });
        if (!ok) throw new Error(result.error || "Nama belum bisa diganti. Coba lagi.");
        toast.success("Nama diganti.");
      } else {
        const { ok, result } = await call("/api/assets/bulk", "POST", { action: "move", libraryIds: list.map((file) => file.id), folder: value.trim() || null });
        if (!ok) throw new Error(result.error || "File belum bisa dipindahkan. Coba lagi.");
        toast.success(result.folder ? `${result.moved} file masuk koleksi “${result.folder}”.` : `${result.moved} file keluar dari koleksinya.`);
        selected = new Set();
      }
      nameDialogOpen = false;
      await invalidateAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Perubahan belum tersimpan. Coba lagi.");
    } finally {
      working = false;
    }
  }

  /** Simpan ke Pustaka: a content's source image or video also becomes a Pustaka file. */
  async function saveToLibrary(file: AssetFile) {
    busyKey = file.key;
    const { ok, result } = await call("/api/library/from-asset", "POST", { assetId: file.id });
    busyKey = "";
    if (!ok) return void toast.error(result.error || "File belum bisa disimpan ke Pustaka.");
    await invalidateAll();
    toast.success(result.reused ? "File ini sudah ada di Pustaka." : "Disimpan ke Pustaka.", { action: { label: "Buka Pustaka", onClick: () => void goto(href({ tab: "library", q: "", type: "all", folder: "" })) } });
  }

  // --- Unggah ke Pustaka: the button, or files dropped on the dashed tile. ---
  let fileInput = $state<HTMLInputElement | null>(null);
  let uploading = $state(0);
  let dragging = $state(false);
  async function uploadFiles(list: FileList | File[] | null | undefined) {
    const chosen = [...(list || [])];
    if (!chosen.length || uploading) return;
    const folder = tab === "library" && data.folder && data.folder !== "-" ? data.folder : null;
    let added = 0;
    let reused = 0;
    let failure = "";
    uploading = chosen.length;
    for (const file of chosen) {
      try {
        const result = await uploadLibraryFile(file, { folder });
        if (result.reused) reused += 1; else added += 1;
      } catch (error) {
        failure = error instanceof Error && error.message ? error.message : "File gagal diunggah.";
      }
      uploading -= 1;
    }
    uploading = 0;
    if (fileInput) fileInput.value = "";
    await invalidateAll();
    if (added) toast.success(`${added} file ditambahkan ke Pustaka${folder ? `, koleksi “${folder}”` : ""}.`);
    if (reused) toast(`${reused} file sudah ada di Pustaka, tidak diunggah lagi.`);
    if (failure) toast.error(failure);
    if (tab !== "library" && (added || reused)) await goto(href({ tab: "library", q: "", type: "all", folder: "" }));
  }

  // --- Video sumber besar: old source videos that can be made lighter (the worker's media.slim job). ---
  const heavyVideos = $derived(data.heavy?.videos || []);
  const heavyWaiting = $derived(heavyVideos.filter((video: any) => !video.queued));
  let slimming = $state<string | null>(null);
  async function slim(ids: string[]) {
    if (ids.length > 1 && !(await confirmAction({ title: `Perkecil ${ids.length} video?`, description: "Setiap video diganti versi 720p yang lebih ringan. Desain tetap memakai videonya dan bisa dirender ulang, dengan kualitas 720p.", confirmLabel: "Perkecil" }))) return;
    slimming = ids.length > 1 ? "all" : ids[0];
    try {
      const { ok, result } = await call("/api/assets/slim", "POST", { assetIds: ids });
      if (!ok) throw new Error(result.error || "Video belum bisa diperkecil. Coba lagi.");
      toast.success(result.queued ? `${result.queued} video masuk antrean. Selesai dalam beberapa menit.` : "Video ini sudah ada di antrean.");
      await invalidateAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Video belum bisa diperkecil. Coba lagi.");
    } finally {
      slimming = null;
    }
  }

  // --- Hapus semua hasil render: the App Admin's cleanup of the whole disk (permanent, not Tempat sampah). ---
  let deletingAllRendered = $state(false);
  async function deleteAllRendered() {
    if (!data.canDeleteRendered || !data.renderedFileCount) return;
    if (!(await confirmAction({
      title: "Hapus semua hasil render?",
      description: `${data.renderedFileCount} file hasil render (${formatBytes(data.renderedFileBytes)}) di semua workspace dihapus dari storage. Tindakan ini tidak bisa dibatalkan.`,
      confirmLabel: "Hapus semua", destructive: true,
    }))) return;
    deletingAllRendered = true;
    try {
      const { ok, result } = await call("/api/assets/rendered", "DELETE");
      if (!ok) throw new Error(result.error || "Gagal menghapus file hasil render.");
      await invalidateAll();
      const done = `${result.deletedFileCount || 0} file dihapus (${formatBytes(result.deletedBytes || 0)}).`;
      if (result.failedCount) toast.warning(`${done} ${result.failedCount} file tidak bisa dihapus.`);
      else toast.success(done);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menghapus file hasil render.");
    } finally {
      deletingAllRendered = false;
    }
  }

  const totalBytes = $derived((data.totalStorageBytes || 0) + data.library.bytes + data.trash.bytes);
  const summary = $derived([
    { label: "Total storage", value: formatBytes(totalBytes), hint: `${(data.totalStorageCount || 0) + data.library.files} file aktif` },
    { label: "Sumber konten", value: data.localCount || 0, hint: "gambar dan video unggahan" },
    { label: "Hasil render", value: data.renderedCount || 0, hint: "siap diunduh" },
    { label: "Pustaka", value: data.library.files, hint: data.library.files ? formatBytes(data.library.bytes) : "belum ada file" },
  ]);
</script>

<svelte:head><title>Aset · Ngomten</title></svelte:head>

<input bind:this={fileInput} type="file" class="hidden" multiple accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm" onchange={(event) => void uploadFiles(event.currentTarget.files)} data-testid="library-file-input" />

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Aset" description="Semua file workspace: sumber dan hasil render tiap konten, plus Pustaka untuk file yang dipakai berulang.">
    {#snippet actions()}
      <Button onclick={() => fileInput?.click()} disabled={uploading > 0} data-testid="library-upload">
        <Icon name={uploading ? "loader" : "upload"} size={16} class={uploading ? "animate-spin" : ""} />{uploading ? `Mengunggah ${uploading}…` : "Unggah ke Pustaka"}
      </Button>
    {/snippet}
  </PageHeader>

  <div class="grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="Ringkasan aset" role="group">
    {#each summary as item (item.label)}
      <div class="bg-card grid gap-0.5 rounded-xl border px-4 py-3">
        <span class="text-muted-foreground text-xs">{item.label}</span>
        <span class="text-xl font-semibold tabular-nums">{item.value}</span>
        <span class="text-muted-foreground truncate text-xs">{item.hint}</span>
      </div>
    {/each}
  </div>

  <LinkTabs label="Bagian aset" items={tabs} class="max-sm:w-full" />

  {#if tab === "content" && heavyVideos.length && !isFiltered && data.page === 1}
    <Card.Root class="gap-0 py-0" role="region" aria-labelledby="heavy-videos-title">
      <Card.Header class="flex flex-wrap items-center gap-3 border-b py-4">
        <div class="grid gap-1">
          <Card.Title id="heavy-videos-title" class="text-base">Video sumber besar</Card.Title>
          <Card.Description>Video dari konten lebih dari 30 hari lalu, total {formatBytes(data.heavy.totalBytes)}. Perkecil ke 720p untuk menghemat ruang; desain tetap memakai videonya dan masih bisa dirender ulang.</Card.Description>
        </div>
        {#if heavyWaiting.length > 1}
          <Button variant="outline" size="sm" class="ml-auto" onclick={() => slim(heavyWaiting.map((video: any) => video.id))} disabled={slimming !== null}>
            <Icon name={slimming === "all" ? "loader" : "minus"} class={slimming === "all" ? "animate-spin" : ""} />Perkecil semua ({heavyWaiting.length})
          </Button>
        {/if}
      </Card.Header>
      <ul class="divide-y">
        {#each heavyVideos.slice(0, 12) as video (video.id)}
          <li class="flex flex-wrap items-center gap-3 px-6 py-3">
            <Icon name="film" size={18} class="text-muted-foreground shrink-0" />
            <div class="grid min-w-0 flex-1 gap-0.5">
              <a href="/content/{video.contentId}" class="truncate text-sm font-medium hover:underline">{video.contentTitle}</a>
              <span class="text-muted-foreground text-xs tabular-nums">{formatBytes(video.size)}{video.width && video.height ? ` · ${video.width}×${video.height}` : ""}{video.duration ? ` · ${formatSeconds(video.duration)}` : ""}{video.note ? ` · ${video.note}` : ""}</span>
            </div>
            {#if video.queued}
              <Badge variant="secondary">Dalam antrean</Badge>
            {:else}
              <Button variant="outline" size="sm" onclick={() => slim([video.id])} disabled={slimming !== null}>
                <Icon name={slimming === video.id ? "loader" : "minus"} class={slimming === video.id ? "animate-spin" : ""} />Perkecil ke 720p
              </Button>
            {/if}
          </li>
        {/each}
      </ul>
      {#if heavyVideos.length > 12}<p class="text-muted-foreground border-t px-6 py-3 text-xs">{heavyVideos.length - 12} video lain ikut diperkecil dengan "Perkecil semua".</p>{/if}
    </Card.Root>
  {/if}

  {#if tab === "trash"}
    <section class="grid gap-3" aria-labelledby="trash-title">
      <div class="flex flex-wrap items-center gap-3">
        <div class="grid gap-0.5">
          <h2 id="trash-title" class="text-base font-semibold">Tempat sampah</h2>
          <p class="text-muted-foreground text-sm">File yang dihapus tetap tersimpan {days} hari, lalu terhapus permanen. {data.trash.files ? `Sekarang ${data.trash.files} file, ${formatBytes(data.trash.bytes)}.` : ""}</p>
        </div>
        {#if data.canPurge && data.trash.files > 0}
          <Button variant="outline" size="sm" class="text-destructive hover:text-destructive ms-auto" onclick={emptyTrash} disabled={working} data-testid="trash-empty"><Icon name="trash" />Kosongkan</Button>
        {/if}
      </div>
      {#if data.trashed.length === 0}
        <Empty.Root class="bg-card rounded-lg border">
          <Empty.Header>
            <Empty.Media variant="icon"><Icon name="trash" /></Empty.Media>
            <Empty.Title>Tempat sampah kosong</Empty.Title>
            <Empty.Description>File yang dihapus dari Aset muncul di sini dan bisa dipulihkan selama {days} hari.</Empty.Description>
          </Empty.Header>
        </Empty.Root>
      {:else}
        <ul class="bg-card divide-y rounded-lg border" data-testid="trash-list">
          {#each data.trashed as entry (entry.id)}
            <li class="flex flex-wrap items-center gap-3 px-4 py-3">
              <span class="bg-muted text-muted-foreground grid size-11 shrink-0 place-items-center overflow-hidden rounded-md border">
                {#if entry.type === "image"}<img src="/api/storage/{entry.storageKey}" alt="" loading="lazy" class="size-full object-cover" />{:else}<Icon name={entry.type === "video" ? "film" : entry.type === "audio" ? "music" : "assets"} size={18} />{/if}
              </span>
              <div class="grid min-w-0 flex-1 basis-48 gap-0.5">
                <strong class="truncate text-sm font-medium" title={entry.name}>{entry.name}</strong>
                <span class="text-muted-foreground truncate text-xs">{entry.kind === "library" ? "Pustaka" : entry.contentTitle || "Kontennya sudah dihapus"} · {typeLabel(entry.type)} · <span class="tabular-nums">{formatBytes(entry.sizeBytes)}</span></span>
                <span class="text-muted-foreground text-xs">Dihapus {formatShortDay(entry.deletedAt)}{entry.deletedByName ? ` oleh ${entry.deletedByName}` : ""} · terhapus permanen {formatShortDay(entry.purgeAt)}</span>
              </div>
              <div class="flex items-center gap-1">
                {#if entry.restorable}
                  <Button variant="outline" size="sm" onclick={() => void restore([{ id: entry.id, name: entry.name }])} data-testid="trash-restore"><Icon name="undo" />Pulihkan</Button>
                {:else}
                  <span class="text-muted-foreground text-xs">Tidak bisa dipulihkan</span>
                {/if}
                {#if data.canPurge}
                  <Button variant="ghost" size="icon-sm" class="text-muted-foreground hover:text-destructive" onclick={() => void purge(entry)} disabled={busyKey === entry.id} aria-label={`Hapus permanen ${entry.name}`} title="Hapus permanen"><Icon name={busyKey === entry.id ? "loader" : "trash"} class={busyKey === entry.id ? "animate-spin" : ""} /></Button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {:else}
    <section class="flex flex-wrap items-center gap-2" aria-label="Cari dan saring aset">
      <div class="relative min-w-0 basis-full md:basis-72">
        <Label class="sr-only" for="asset-search">Cari file</Label>
        <Icon name="search" size={16} class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />
        <Input id="asset-search" type="search" bind:value={searchTerm} oninput={onSearchInput} placeholder={tab === "library" ? "Cari nama file…" : "Cari nama file atau judul konten…"} autocomplete="off" class="bg-background h-9 pr-9 pl-8 [&::-webkit-search-cancel-button]:hidden" />
        {#if searchTerm}
          <Button variant="ghost" size="icon-sm" class="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2" onclick={() => { searchTerm = ""; onSearchInput(); }} aria-label="Hapus pencarian"><Icon name="close" size={14} /></Button>
        {/if}
      </div>

      <DropdownMenu.Root>
        <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "sm", class: cn("h-9 border-dashed", data.type !== "all" && "border-solid") })} data-testid="filter-type">
          <Icon name={data.type === "video" ? "film" : "image"} size={15} />{data.type === "all" ? "Jenis" : typeOptions.find((option) => option.key === data.type)?.label}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="start" class="w-44">
          <DropdownMenu.Label>Jenis file</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={data.type} onValueChange={(value) => filterTo({ type: value })}>
            {#each typeOptions as option (option.key)}<DropdownMenu.RadioItem value={option.key}>{option.label}</DropdownMenu.RadioItem>{/each}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Root>

      {#if tab === "library"}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "sm", class: cn("h-9 max-w-52 border-dashed", data.folder && "border-solid") })} data-testid="filter-folder">
            <Icon name="folder" size={15} /><span class="truncate">{!data.folder ? "Koleksi" : data.folder === "-" ? "Tanpa koleksi" : data.folder}</span>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="start" class="max-h-80 w-56 overflow-y-auto">
            <DropdownMenu.Label>Koleksi</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={data.folder} onValueChange={(value) => filterTo({ folder: value })}>
              <DropdownMenu.RadioItem value="">Semua koleksi</DropdownMenu.RadioItem>
              {#each folders as folder (folder.name)}<DropdownMenu.RadioItem value={folder.name}><span class="min-w-0 flex-1 truncate">{folder.name}</span><span class="text-muted-foreground text-xs tabular-nums">{folder.files}</span></DropdownMenu.RadioItem>{/each}
              <DropdownMenu.RadioItem value="-">Tanpa koleksi</DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      {/if}

      <DropdownMenu.Root>
        <DropdownMenu.Trigger class={buttonVariants({ variant: "outline", size: "sm", class: "h-9" })} aria-label={`Urutkan: ${sortOptions.find((option) => option.key === data.sort)?.label}`} data-testid="sort">
          <Icon name="arrow-down" size={15} /><span class="max-sm:hidden">{sortOptions.find((option) => option.key === data.sort)?.label}</span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="start" class="w-44">
          <DropdownMenu.Label>Urutkan</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={data.sort} onValueChange={(value) => filterTo({ sort: value })}>
            {#each sortOptions as option (option.key)}<DropdownMenu.RadioItem value={option.key}>{option.label}</DropdownMenu.RadioItem>{/each}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Root>

      {#if isFiltered}<Button variant="ghost" size="sm" class="h-9" href={href({ q: "", type: "all", filter: "all", folder: "" })}>Hapus filter</Button>{/if}
      {#if tab === "content"}<LinkTabs label="Saring peran file" items={roleFilters} class="max-md:basis-full md:ms-auto" />{/if}
    </section>

    {#if selected.size > 0}
      <div class="bg-muted/60 flex min-h-11 flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 text-sm" role="toolbar" aria-label="Aksi untuk file terpilih" data-testid="asset-bulk">
        <span class="font-medium tabular-nums">{selected.size} dipilih</span>
        <Button variant="ghost" size="sm" onclick={() => (selected = new Set())}>Batal</Button>
        <span class="ms-auto flex flex-wrap items-center gap-2">
          {#if selectedFiles.some((file) => file.isStored)}
            <a href={zipHref} download class={buttonVariants({ variant: "outline", size: "sm" })} title="Satu ZIP berisi file yang dipilih"><Icon name="download" size={15} />Unduh ZIP</a>
          {/if}
          {#if tab === "library"}<Button variant="outline" size="sm" onclick={() => askMove(selectedFiles)}><Icon name="folder" size={15} />Koleksi</Button>{/if}
          <Button variant="outline" size="sm" class="text-destructive hover:text-destructive" onclick={() => void removeFiles(selectedFiles)} disabled={working} data-testid="bulk-delete"><Icon name="trash" size={15} />Hapus</Button>
        </span>
      </div>
    {/if}

    {#if files.length === 0 && !(tab === "library" && !isFiltered)}
      <Empty.Root class="bg-card rounded-lg border">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="assets" /></Empty.Media>
          <Empty.Title>{isFiltered ? "Tidak ada file yang cocok" : "Belum ada file"}</Empty.Title>
          <Empty.Description>{isFiltered ? "Ubah kata pencarian atau hapus filter." : "File sumber dan hasil render muncul di sini setelah ada konten."}</Empty.Description>
        </Empty.Header>
        {#if isFiltered}<Empty.Content><Button variant="outline" href={href({ q: "", type: "all", filter: "all", folder: "" })}>Hapus filter</Button></Empty.Content>{/if}
      </Empty.Root>
    {:else}
      <div class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6" data-testid="asset-grid">
        {#if tab === "library"}
          <button type="button" onclick={() => fileInput?.click()} disabled={uploading > 0}
            ondragover={(event) => { event.preventDefault(); dragging = true; }} ondragleave={() => (dragging = false)}
            ondrop={(event) => { event.preventDefault(); dragging = false; void uploadFiles(event.dataTransfer?.files); }}
            class={cn("text-muted-foreground hover:text-foreground hover:border-foreground/40 focus-visible:ring-ring/50 grid min-h-44 place-content-center justify-items-center gap-2 rounded-xl border border-dashed p-4 text-center text-sm outline-none focus-visible:ring-[3px]", dragging && "border-foreground bg-muted text-foreground")}>
            <Icon name={uploading ? "loader" : "upload"} size={22} class={uploading ? "animate-spin" : ""} />
            <span class="text-foreground font-medium">{uploading ? `Mengunggah ${uploading} file…` : "Unggah file"}</span>
            <span class="text-xs">{data.folder && data.folder !== "-" ? `Masuk koleksi “${data.folder}”. ` : ""}Gambar sampai 20 MB, video sampai 95 MB. Bisa juga seret ke sini.</span>
          </button>
        {/if}
        {#each files as file (file.key)}
          <AssetCard {file} selected={selected.has(file.key)} busy={busyKey === file.key}
            onselect={(checked) => toggle(file, checked)} onopen={() => openDetail(file)} onrename={() => askRename(file)}
            onmove={file.source === "library" ? () => askMove([file]) : undefined}
            onsave={file.source === "content" && file.isStored && !isRenderFile(file) && (file.type === "image" || file.type === "video") ? () => void saveToLibrary(file) : undefined}
            ondelete={() => void removeFiles([file])} />
        {/each}
      </div>
      {#if tab === "library" && files.length === 0}
        <p class="text-muted-foreground text-sm">Pustaka menyimpan file yang dipakai berulang, seperti logo partner, stiker, dan b-roll. File di sini bisa dipilih dari pemilih gambar di editor mana pun.</p>
      {/if}
    {/if}

    <div class="flex flex-wrap items-center gap-3 text-sm">
      {#if files.length}
        <label class="flex items-center gap-2"><Checkbox bind:checked={() => allSelected, () => toggleAll()} aria-label="Pilih semua yang tampil" /><span class="text-muted-foreground">Pilih semua yang tampil</span></label>
      {/if}
      <span class="text-muted-foreground tabular-nums">{files.length} dari {data.total} file{tab === "content" ? " · total storage diperbarui tiap menit" : ""}</span>
      {#if tab === "content" && data.canDeleteRendered && data.renderedFileCount > 0}
        <Button variant="ghost" size="sm" class="text-destructive hover:text-destructive" onclick={deleteAllRendered} disabled={deletingAllRendered}>
          <Icon name={deletingAllRendered ? "loader" : "trash"} class={deletingAllRendered ? "animate-spin" : ""} />{deletingAllRendered ? "Menghapus…" : `Hapus semua hasil render (${data.renderedFileCount})`}
        </Button>
      {/if}
      {#if data.pages > 1}
        <nav class="ms-auto flex items-center gap-2" aria-label="Halaman aset">
          <span class="text-muted-foreground tabular-nums">Halaman {data.page} dari {data.pages}</span>
          <Button variant="outline" size="sm" href={href({ page: data.page - 1 })} disabled={data.page <= 1}>Sebelumnya</Button>
          <Button variant="outline" size="sm" href={href({ page: data.page + 1 })} disabled={data.page >= data.pages}>Berikutnya</Button>
        </nav>
      {/if}
    </div>
  {/if}
</div>

<AssetDetailDialog bind:open={detailOpen} file={detailFile} onrename={askRename} onmove={(file) => askMove([file])} onsave={(file) => void saveToLibrary(file)} ondelete={(file) => void removeFiles([file])} />

<Dialog.Root bind:open={nameDialogOpen}>
  <Dialog.Content class="sm:max-w-sm">
    {#if nameDialog}
      <form class="grid gap-4" onsubmit={submitName}>
        <Dialog.Header>
          <Dialog.Title>{nameDialog.mode === "rename" ? "Ganti nama" : nameDialog.files.length === 1 ? "Pindahkan ke koleksi" : `Pindahkan ${nameDialog.files.length} file ke koleksi`}</Dialog.Title>
          <Dialog.Description>{nameDialog.mode === "rename" ? "Nama ini tampil di daftar dan dipakai saat file diunduh. Filenya sendiri tidak berubah." : "Pilih koleksi yang ada atau ketik nama baru. Kosongkan untuk mengeluarkan dari koleksi."}</Dialog.Description>
        </Dialog.Header>
        <div class="grid gap-1.5">
          <Label for="asset-name-field">{nameDialog.mode === "rename" ? "Nama file" : "Koleksi"}</Label>
          <Input id="asset-name-field" bind:value={nameDialog.value} maxlength={nameDialog.mode === "rename" ? 200 : 80} list={nameDialog.mode === "move" ? "asset-folders" : undefined} autocomplete="off" required={nameDialog.mode === "rename"} class="h-9" />
          {#if nameDialog.mode === "move"}<datalist id="asset-folders">{#each folders as folder (folder.name)}<option value={folder.name}></option>{/each}</datalist>{/if}
        </div>
        <Dialog.Footer>
          <Button type="button" variant="ghost" onclick={() => (nameDialogOpen = false)}>Batal</Button>
          <Button type="submit" disabled={working}>{nameDialog.mode === "rename" ? "Simpan" : "Pindahkan"}</Button>
        </Dialog.Footer>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>
