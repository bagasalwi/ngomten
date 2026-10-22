<script lang="ts">
  import { goto } from "$app/navigation";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import PostComposer from "$lib/components/publish/PostComposer.svelte";
  import { CHUNKED_FROM_BYTES, uploadInPieces } from "$lib/chunked-upload";
  import type { MediaFacts } from "@mokusocial/shared/src/social-limits";

  type Facts = MediaFacts & { storageKey: string; name?: string };
  let { data } = $props();

  // --- media ---
  let source = $state<"content" | "upload">(untrack(() => (data.selected ? "content" : data.outputs.length ? "content" : "upload")));
  let uploads = $state<Facts[]>([]);
  let uploading = $state(0);
  /** Percent of the large file being sent in pieces (null when none). */
  let uploadPercent = $state<number | null>(null);
  let pickerOpen = $state(false);
  const files = $derived<Facts[]>(source === "content" ? (data.selected?.files || []) : uploads);

  async function addFiles(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    for (const file of Array.from(input.files || []).slice(0, 20 - uploads.length)) {
      uploading++;
      try {
        // Big files go up in pieces first (Cloudflare refuses one request over 100 MB).
        let response: Response;
        if (file.size > CHUNKED_FROM_BYTES) {
          uploadPercent = 0;
          const uploadId = await uploadInPieces(file, (sent, total) => { uploadPercent = Math.floor((sent / total) * 100); });
          response = await fetch("/api/social/uploads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uploadId }) });
        } else {
          response = await fetch("/api/social/uploads", { method: "POST", body: file });
        }
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "File gagal diunggah.");
        uploads = [...uploads, { ...body.upload, name: file.name }];
      } catch (error) {
        toast.error(`${file.name}: ${error instanceof Error ? error.message : "gagal diunggah"}`);
      } finally { uploading--; uploadPercent = null; }
    }
    input.value = "";
  }

  const payload = () => (source === "content" ? { outputId: data.selected?.outputId } : { uploads: uploads.map((u) => ({ storageKey: u.storageKey, mimeType: u.mimeType })) });
  const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);
  const factText = (file: Facts) => [file.width && file.height ? `${file.width}×${file.height}` : "", file.duration ? `${Math.round(file.duration)} dtk` : "", sizeText(file.bytes)].filter(Boolean).join(" · ");
</script>

<svelte:head><title>Buat post · Mokusocial</title></svelte:head>

{#snippet mediaCard()}
          <div class="bg-muted grid h-9 grid-cols-2 rounded-lg p-[3px] sm:w-80" role="radiogroup" aria-label="Sumber media">
            {#each [["content", "Dari konten"], ["upload", "Unggah"]] as const as [id, label] (id)}
              <button type="button" role="radio" aria-checked={source === id} onclick={() => (source = id)} class="text-muted-foreground aria-checked:bg-background aria-checked:text-foreground rounded-md text-sm font-medium aria-checked:shadow-sm">{label}</button>
            {/each}
          </div>
          {#if source === "content"}
            {#if data.selected}
              <div class="flex items-center gap-3 rounded-lg border p-3">
                <Icon name={data.selected.kind === "video" ? "video" : data.selected.kind === "carousel" ? "carousel" : "image"} size={18} />
                <span class="grid min-w-0 flex-1"><span class="truncate text-sm font-medium">{data.selected.name}</span><span class="text-muted-foreground truncate text-xs">{data.selected.files.length === 1 && files[0] ? factText(files[0]) : `${data.selected.files.length} file`}</span></span>
                <Button variant="outline" size="sm" onclick={() => (pickerOpen = true)}>Ganti</Button>
              </div>
            {:else if data.outputs.length}
              <Button variant="outline" class="w-fit" onclick={() => (pickerOpen = true)}><Icon name="content" />Pilih hasil render</Button>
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
          {/if}
          {#if files.length && (source === "upload" || files.length > 1)}
            <ul class="grid gap-2">
              {#each files as file, index (file.storageKey)}
                <li class="flex items-center gap-3 text-sm">
                  <span class="text-muted-foreground w-5 text-xs tabular-nums">{index + 1}</span>
                  <span class="min-w-0 flex-1 truncate">{file.name || file.storageKey.split("/").pop()}</span>
                  <span class="text-muted-foreground text-xs tabular-nums">{factText(file)}</span>
                  {#if source === "upload"}<Button variant="ghost" size="icon-sm" aria-label="Hapus file" onclick={() => (uploads = uploads.filter((u) => u.storageKey !== file.storageKey))}><Icon name="close" size={14} /></Button>{/if}
                </li>
              {/each}
            </ul>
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

  <PostComposer accounts={data.accounts as any} {files} media={mediaCard} {payload} caption={data.selected?.caption || ""} captionKey={data.selected?.outputId || ""} busy={uploading > 0}
    onCreated={(post) => goto(`/posts?created=${post.id}`)} />
</div>

<Dialog.Root bind:open={pickerOpen}>
  <Dialog.Content class="max-h-[85vh] overflow-y-auto sm:max-w-lg">
    <Dialog.Header><Dialog.Title>Pilih hasil render</Dialog.Title><Dialog.Description>Konten terbaru yang sudah dirender.</Dialog.Description></Dialog.Header>
    <ul class="grid gap-1">
      {#each data.outputs as output (output.outputId)}
        <li>
          <button type="button" class="hover:bg-muted flex w-full items-center gap-3 rounded-lg p-2 text-start" onclick={() => { pickerOpen = false; source = "content"; void goto(`/posts/new?output=${output.outputId}`, { replaceState: true, noScroll: true }); }}>
            {#if output.thumbAssetId}<img src="/api/assets/{output.thumbAssetId}/thumbnail" alt="" class="h-12 w-10 shrink-0 rounded-md border object-cover" loading="lazy" />{:else}<span class="bg-muted h-12 w-10 shrink-0 rounded-md border"></span>{/if}
            <span class="grid min-w-0 flex-1"><span class="truncate text-sm font-medium">{output.title}</span><span class="text-muted-foreground truncate text-xs">{output.name}{output.stale ? " · render lama" : ""}</span></span>
            <Icon name={output.kind === "video" ? "video" : output.kind === "carousel" ? "carousel" : "image"} size={16} />
          </button>
        </li>
      {/each}
    </ul>
  </Dialog.Content>
</Dialog.Root>
