<script lang="ts">
  import { beforeNavigate, goto } from "$app/navigation";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import PostWizard from "$lib/components/publish/PostWizard.svelte";
  import { orderForPosting } from "$lib/publish-outputs";
  import { uploadSocialMedia } from "$lib/upload";
  import { cn } from "$lib/utils.js";
  import type { MediaFacts } from "@ngomten/shared/src/social-limits";

  type Facts = MediaFacts & { storageKey: string; name?: string };
  let { data } = $props();

  // --- media ---
  let source = $state<"content" | "upload">(untrack(() => (data.selected ? "content" : data.outputs.length ? "content" : "upload")));
  let uploads = $state<Facts[]>([]);
  let uploading = $state(0);
  /** Percent of the file being sent (null when none). */
  let uploadPercent = $state<number | null>(null);
  let query = $state("");
  const files = $derived<Facts[]>(source === "content" ? (data.selected?.files || []) : uploads);
  const shown = $derived(orderForPosting(data.outputs, query));
  const selectedRow = $derived(data.outputs.find((output) => output.outputId === data.selected?.outputId) || null);
  const thumbUrl = (id: string | null) => (id ? `/api/assets/${id}/thumbnail` : null);

  async function addFiles(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const picked = Array.from(input.files || []).slice(0, 20 - uploads.length);
    input.value = "";
    for (const file of picked) {
      uploading++;
      try {
        // lib/upload: photos shrunk to JPEG, big files in pieces that resume, progress and "Coba lagi" in the tray.
        uploadPercent = 0;
        const body = await uploadSocialMedia(file, { onProgress: (value) => { uploadPercent = value; } });
        uploads = [...uploads, { ...body.upload, name: file.name }];
      } catch (error) {
        toast.error(`${file.name}: ${error instanceof Error ? error.message : "gagal diunggah"}`);
      } finally { uploading--; uploadPercent = null; }
    }
  }
  function pick(outputId: string) {
    source = "content";
    void goto(`/posts/new?output=${outputId}`, { replaceState: true, noScroll: true, keepFocus: true });
  }

  const payload = () => (source === "content" ? { outputId: data.selected?.outputId } : { uploads: uploads.map((u) => ({ storageKey: u.storageKey, mimeType: u.mimeType })) });
  const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);
  const factText = (file: Facts) => [file.width && file.height ? `${file.width}×${file.height}` : "", file.duration ? `${Math.round(file.duration)} dtk` : "", sizeText(file.bytes)].filter(Boolean).join(" · ");
  const kindText = (kind: string, count: number) => (kind === "video" ? "Video" : kind === "carousel" ? `Carousel · ${count} halaman` : "Gambar");

  // Leaving with choices made asks first (picking another output stays on this page).
  let dirty = $state(false);
  const unsaved = $derived(dirty || uploads.length > 0 || uploading > 0);
  let leaving = false;
  beforeNavigate((navigation) => {
    if (!unsaved || leaving || navigation.to?.url.pathname === "/posts/new") return;
    if (navigation.type === "leave") { navigation.cancel(); return; }
    if (!confirm("Post ini belum dikirim. Tinggalkan halaman ini?")) navigation.cancel();
  });
</script>

<svelte:head><title>Buat post · Ngomten</title></svelte:head>
<svelte:window onbeforeunload={(event) => { if (unsaved && !leaving) event.preventDefault(); }} />

{#snippet mediaCard()}
  <div class="bg-muted grid h-9 grid-cols-2 rounded-lg p-[3px] sm:w-80" role="radiogroup" aria-label="Sumber media">
    {#each [["content", "Dari konten"], ["upload", "Unggah file"]] as const as [id, label] (id)}
      <button type="button" role="radio" aria-checked={source === id} onclick={() => (source = id)} class="text-muted-foreground aria-checked:bg-background aria-checked:text-foreground rounded-md text-sm font-medium aria-checked:shadow-sm">{label}</button>
    {/each}
  </div>
  <!-- Above both sources: a workspace with no usable render opens on Unggah file, and the reason still shows. -->
  {#if data.selectedError}
    <p class="text-destructive flex items-start gap-2 text-sm" role="alert" data-testid="output-error"><Icon name="alert-triangle" size={16} class="mt-0.5 shrink-0" />{data.selectedError}</p>
  {/if}
  {#if source === "content"}
    {#if data.outputs.length}
      <div class="relative">
        <Icon name="search" size={16} class="text-muted-foreground pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
        <Input type="search" bind:value={query} placeholder="Cari judul konten" class="ps-9" aria-label="Cari konten" />
      </div>
      {#if shown.length}
        <ul class="grid max-h-[28rem] grid-cols-2 gap-2 overflow-y-auto p-0.5 @md:grid-cols-3 @2xl:grid-cols-4" aria-label="Hasil render" data-testid="output-cards">
          {#each shown as output (output.outputId)}
            {@const chosen = data.selected?.outputId === output.outputId}
            <li>
              <button type="button" onclick={() => pick(output.outputId)} aria-pressed={chosen}
                class={cn("bg-card hover:bg-muted/40 grid w-full gap-2 rounded-lg border p-2 text-start", chosen && "border-foreground/80 ring-foreground/20 shadow-sm ring-2")}>
                <span class="bg-muted relative block aspect-[4/5] overflow-hidden rounded-md">
                  {#if output.thumbAssetId}<img src={thumbUrl(output.thumbAssetId)} alt="" class="absolute inset-0 size-full object-cover" loading="lazy" />{:else}<Icon name={output.kind === "video" ? "video" : "image"} size={20} class="text-muted-foreground absolute inset-0 m-auto" />{/if}
                  {#if output.posted}<span class="bg-background/90 absolute start-1.5 top-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium">Sudah diposting</span>{/if}
                  {#if chosen}<span class="bg-primary text-primary-foreground absolute end-1.5 top-1.5 grid size-6 place-items-center rounded-full"><Icon name="check" size={14} /></span>{/if}
                </span>
                <span class="grid min-w-0 gap-0.5">
                  <span class="line-clamp-2 text-sm leading-snug font-medium">{output.title || output.name}</span>
                  <span class="text-muted-foreground truncate text-xs">{kindText(output.kind, output.files)}</span>
                  <span class={cn("text-xs", output.stale ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400")}>{output.stale ? "Render lama" : "Siap"}</span>
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="text-muted-foreground text-sm">Tidak ada konten dengan judul itu.</p>
      {/if}
      {#if data.selected && files[0]}
        <p class="text-muted-foreground text-xs" role="status">Dipilih: {data.selected.name} · {data.selected.files.length === 1 ? factText(files[0]) : `${data.selected.files.length} file`}</p>
        {#if data.selected.stale}<p class="text-xs text-amber-700 dark:text-amber-400">Render ini dibuat sebelum perubahan terakhir. Render ulang dulu bila perubahan itu perlu ikut.</p>{/if}
      {/if}
    {:else}
      <p class="text-muted-foreground text-sm">Belum ada konten yang dirender. Unggah file, atau render konten dulu.</p>
    {/if}
  {:else}
    <label class="hover:bg-muted/50 flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center">
      <Icon name="upload" size={20} />
      <span class="text-sm font-medium">{uploading ? (uploadPercent !== null ? `Mengunggah ${uploadPercent}%…` : `Mengunggah ${uploading} file…`) : "Pilih foto atau video"}</span>
      <span class="text-muted-foreground text-xs">JPG, PNG, WebP, MP4, MOV, WebM · beberapa foto = carousel</span>
      <input type="file" class="sr-only" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" onchange={addFiles} />
    </label>
    {#if uploads.length}
      <ul class="grid gap-2">
        {#each uploads as file, index (file.storageKey)}
          <li class="flex items-center gap-3 text-sm">
            <span class="text-muted-foreground w-5 text-xs tabular-nums">{index + 1}</span>
            <span class="min-w-0 flex-1 truncate">{file.name || file.storageKey.split("/").pop()}</span>
            <span class="text-muted-foreground text-xs tabular-nums">{factText(file)}</span>
            <Button variant="ghost" size="icon-sm" aria-label={`Hapus ${file.name || "file"}`} onclick={() => (uploads = uploads.filter((u) => u.storageKey !== file.storageKey))}><Icon name="close" size={14} /></Button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
{/snippet}

<div data-slot="page" class="grid gap-4">
  <div class="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
    <div class="grid gap-0.5">
      <a class="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1.5 text-sm font-medium no-underline" href="/posts"><Icon name="arrow-left" size={15} />Publikasi</a>
      <h1 class="text-2xl font-semibold tracking-tight">Buat post</h1>
    </div>
    <p class="text-muted-foreground max-w-xl text-sm">Post diunggah di latar belakang; statusnya tampil di halaman Publikasi.</p>
  </div>

  <PostWizard accounts={data.accounts as any} {files} media={mediaCard} {payload} caption={data.selected?.caption || ""} captionKey={data.selected?.outputId || ""} busy={uploading > 0}
    storyDefaults={data.storyDefaults} contentThumb={source === "content" ? thumbUrl(selectedRow?.thumbAssetId ?? null) : null} bind:dirty
    onCreated={(post) => { leaving = true; return goto(`/posts?created=${post.id}`); }} />
</div>
