<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import LinkTabs from "$lib/components/LinkTabs.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { confirmAction } from "$lib/confirm.svelte";
  import { cn } from "$lib/utils.js";

  let { data } = $props();
  const filter = $derived(data.filter || "all");
  let deletingId = $state<string | null>(null);
  let deletingAllRendered = $state(false);
  const assets = $derived([...(data.assets || [])]);
  const renderedAssetCount = $derived(data.renderedAssetCount || 0);
  const renderedFileCount = $derived(data.renderedFileCount || 0);
  const renderedFileBytes = $derived(data.renderedFileBytes || 0);

  const formatDate = (value: string | Date) => new Date(value).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let value = bytes / 1024;
    let index = 0;
    while (value >= 1024 && index < units.length - 1) { value /= 1024; index += 1; }
    return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
  };
  const roleLabel = (role: string) => role === "render" ? "Hasil render" : role === "cover" ? "Cover" : role === "source" ? "Sumber" : role;

  const summary = $derived([
    { value: data.totalStorageCount || 0, label: "tersedia" },
    { value: formatBytes(data.totalStorageBytes || 0), label: "total ukuran" },
    { value: data.renderedCount || 0, label: "hasil render" },
    { value: data.localCount || 0, label: "sumber & lokal" },
  ]);
  const filters = $derived([{ id: "all", label: "Semua" }, { id: "rendered", label: "Hasil render" }, { id: "local", label: "Sumber & lokal" }, { id: "missing", label: "Hilang" }]
    .map((option) => ({ href: `?filter=${option.id}`, label: option.label, active: filter === option.id })));

  async function deleteAsset(asset: any) {
    const name = asset.originalFilename || asset.id;
    if (!(await confirmAction({ title: "Hapus file ini?", description: `"${name}" dihapus dari storage.`, confirmLabel: "Hapus", destructive: true }))) return;
    deletingId = asset.id;
    try {
      const response = await fetch(`/api/assets/${asset.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json()).error || "Gagal menghapus asset.");
      await invalidateAll();
      toast.success("File dihapus.");
    } catch (err: any) {
      toast.error(err.message || "Gagal menghapus asset.");
    } finally {
      deletingId = null;
    }
  }

  async function deleteAllRendered() {
    if (!data.canDeleteRendered || (renderedFileCount === 0 && renderedAssetCount === 0)) return;
    const confirmed = await confirmAction({
      title: "Hapus semua hasil render?",
      description: `${renderedFileCount} file hasil render (${formatBytes(renderedFileBytes)}) dihapus dari storage. Tindakan ini tidak bisa dibatalkan.`,
      confirmLabel: "Hapus semua",
      destructive: true,
    });
    if (!confirmed) return;
    deletingAllRendered = true;
    try {
      const response = await fetch("/api/assets/rendered", { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Gagal menghapus file hasil render.");
      await invalidateAll();
      const done = `${result.deletedFileCount || 0} file dihapus (${formatBytes(result.deletedBytes || 0)}).`;
      if (result.failedCount) toast.warning(`${done} ${result.failedCount} file tidak bisa dihapus.`);
      else toast.success(done);
    } catch (err: any) {
      toast.error(err.message || "Gagal menghapus file hasil render.");
    } finally {
      deletingAllRendered = false;
    }
  }
</script>

<svelte:head><title>Aset · Mokusocial</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Pustaka aset" description="File sumber dan hasil render tersimpan di satu tempat.">
    {#snippet actions()}
      <Badge variant="secondary" class="gap-1.5 text-sm font-normal"><Icon name="assets" size={14} /><strong class="font-semibold">{data.totalStorageCount || 0}</strong> file · <strong class="font-semibold">{formatBytes(data.totalStorageBytes || 0)}</strong></Badge>
    {/snippet}
  </PageHeader>

  <div class="grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="Ringkasan aset" role="group">
    {#each summary as item (item.label)}
      <div class="bg-card rounded-xl border px-4 py-3"><div class="text-xl font-semibold tabular-nums">{item.value}</div><div class="text-muted-foreground text-xs">{item.label}</div></div>
    {/each}
    {#if data.missingCount > 0}
      <div class="bg-card border-destructive/50 rounded-xl border px-4 py-3"><div class="text-destructive text-xl font-semibold tabular-nums">{data.missingCount}</div><div class="text-muted-foreground text-xs">data tanpa file</div></div>
    {/if}
  </div>

  <Card.Root class="gap-0 py-0" role="region" aria-labelledby="assets-results-title">
    <Card.Header class="flex flex-wrap items-center gap-3 border-b py-4">
      <div class="grid gap-1">
        <Card.Title id="assets-results-title" class="text-base">Isi storage</Card.Title>
        <Card.Description>{assets.length} dari {data.total} file ditampilkan · Total storage diperbarui tiap menit</Card.Description>
      </div>
      <div class="ml-auto flex flex-wrap items-center gap-2">
        {#if data.canDeleteRendered && (renderedFileCount > 0 || renderedAssetCount > 0)}
          <Button variant="outline" size="sm" class="text-destructive hover:text-destructive" onclick={deleteAllRendered} disabled={deletingAllRendered || Boolean(deletingId)}>
            <Icon name={deletingAllRendered ? "loader" : "trash"} class={deletingAllRendered ? "animate-spin" : ""} />
            {deletingAllRendered ? "Menghapus…" : `Hapus semua hasil render (${renderedFileCount})`}
          </Button>
        {/if}
        <LinkTabs label="Saring aset" items={filters} class="max-sm:w-full" />
      </div>
    </Card.Header>

    {#if assets.length === 0}
      <Empty.Root class="border-0">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="assets" /></Empty.Media>
          <Empty.Title>Tidak ada file yang cocok</Empty.Title>
          <Empty.Description>Coba filter lain.</Empty.Description>
        </Empty.Header>
      </Empty.Root>
    {:else}
      <div class="grid grid-cols-2 gap-3 p-4 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {#each assets as asset (asset.id)}
          {@const name = asset.originalFilename || asset.id}
          <article class={cn("bg-card flex flex-col overflow-hidden rounded-xl border", !asset.isStored && "opacity-50")}>
            <div class="bg-muted text-muted-foreground relative grid aspect-[4/3] place-items-center overflow-hidden border-b">
              {#if asset.isStored && asset.type === "image"}<img src="/api/storage/{asset.storageKey}" alt={name} loading="lazy" class="size-full object-cover" />
              {:else if asset.type === "video"}<Icon name="film" size={28} />
              {:else}<Icon name="assets" size={28} />{/if}
              <Badge variant="outline" class={cn("bg-background/90 absolute top-2 left-2 backdrop-blur", !asset.isStored && "text-destructive border-destructive/40")}>{asset.isStored ? "Tersimpan" : "Hilang"}</Badge>
            </div>
            <div class="flex flex-1 flex-col gap-1 p-3">
              <div class="text-muted-foreground flex justify-between text-[0.6875rem] font-medium tracking-wide uppercase">
                <span class={asset.role === "render" || asset.role === "cover" ? "text-emerald-700 dark:text-emerald-400" : ""}>{roleLabel(asset.role)}</span><span>{asset.type}</span>
              </div>
              <strong class="truncate text-sm font-medium" title={name}>{name}</strong>
              <span class="text-muted-foreground text-xs">{asset.isStored ? `${formatBytes(asset.sizeBytes)} · ` : ""}{formatDate(asset.createdAt)}</span>
              <div class="mt-auto flex gap-2 pt-2">
                {#if asset.isStored}
                  <Button variant="outline" size="sm" class="flex-1" href="/api/storage/{asset.storageKey}?download=1&filename={encodeURIComponent(name)}" download={name} aria-label={`Unduh ${name}`}><Icon name="download" /><span class="max-sm:sr-only">Unduh</span></Button>
                {/if}
                <Button variant="outline" size="sm" class="text-destructive hover:text-destructive flex-1" onclick={() => deleteAsset(asset)} disabled={deletingAllRendered || deletingId === asset.id} aria-label={`Hapus ${name}`}>
                  <Icon name={deletingId === asset.id ? "loader" : "trash"} class={deletingId === asset.id ? "animate-spin" : ""} /><span class="max-sm:sr-only">Hapus</span>
                </Button>
              </div>
            </div>
          </article>
        {/each}
      </div>
    {/if}

    {#if data.pages > 1}
      <div class="flex items-center justify-between border-t px-6 py-3">
        <span class="text-muted-foreground text-sm">Halaman {data.page} dari {data.pages}</span>
        <nav class="flex gap-2" aria-label="Halaman aset">
          {#if data.page > 1}<Button variant="outline" size="sm" href={`?filter=${filter}&page=${data.page - 1}`}>Sebelumnya</Button>{/if}
          {#if data.page < data.pages}<Button variant="outline" size="sm" href={`?filter=${filter}&page=${data.page + 1}`}>Berikutnya</Button>{/if}
        </nav>
      </div>
    {/if}
  </Card.Root>
</div>
